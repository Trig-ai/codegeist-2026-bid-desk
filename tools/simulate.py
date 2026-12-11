#!/usr/bin/env python3
"""Runs the Bid Desk evaluation outside Jira.

This is a straight port of src/core/evaluate.js and src/core/format.js, used to check
the demo numbers before they appear in a video or a submission. If the two ever
disagree, the JavaScript is the source of truth: fix this file.

    python3 tools/simulate.py
"""

import json
import os
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURES = os.path.join(HERE, "..", "src", "core", "fixtures.json")


def money(currency, value):
    if value is None:
        return "unknown"
    formatted = f"{value:,.0f}" if float(value).is_integer() else f"{value:,.2f}"
    return f"${formatted}" if currency == "USD" else f"{formatted} {currency}"


def add_days(iso, days):
    if not iso or days is None:
        return None
    return (date.fromisoformat(iso) + timedelta(days=int(days))).isoformat()


def normalise(quote, request):
    missing = []
    for key, label in (
        ("unitPrice", "unit price"),
        ("leadDays", "lead time"),
        ("tooling", "tooling cost"),
        ("freight", "freight cost"),
        ("finish", "finish"),
    ):
        if quote.get(key) in (None, ""):
            missing.append(label)

    requested = request["quantity"]
    moq = quote.get("moq")
    buy = moq if (moq is not None and moq > requested) else requested
    forced = buy > requested
    cost_known = all(quote.get(k) is not None for k in ("unitPrice", "tooling", "freight"))
    extended = round(quote["unitPrice"] * buy, 2) if cost_known else None
    landed = round(extended + quote["tooling"] + quote["freight"], 2) if cost_known else None
    per_unit = round(landed / buy, 2) if cost_known and buy else None
    promise = add_days(request["quoteDate"], quote.get("leadDays"))
    late = (date.fromisoformat(promise) - date.fromisoformat(request["requiredBy"])).days if promise else None

    return {
        "vendor": quote["vendor"],
        "unitPrice": quote.get("unitPrice"),
        "moq": moq,
        "buyQty": buy,
        "moqForced": forced,
        "tooling": quote.get("tooling"),
        "freight": quote.get("freight"),
        "leadDays": quote.get("leadDays"),
        "finish": quote.get("finish"),
        "extended": extended,
        "landed": landed,
        "landedPerUnit": per_unit,
        "promiseDate": promise,
        "daysLate": late,
        "missing": missing,
        "costKnown": cost_known,
        "overBudget": None if landed is None else round(landed - request["budget"], 2),
        "fitsDate": None if late is None else late <= 0,
    }


def evaluate(request, quotes, past):
    rows = [normalise(q, request) for q in quotes]
    for row in rows:
        row["flags"] = []
        row["conflicts"] = []
        if row["moqForced"]:
            row["flags"].append(
                f"MOQ {row['moq']:,} forces buying {row['buyQty']:,} units instead of {request['quantity']:,}."
            )
        if row["missing"]:
            row["flags"].append("Quote does not state: " + ", ".join(row["missing"]) + ".")
        if row["daysLate"] is not None and row["daysLate"] > 0:
            row["flags"].append(
                f"Arrives {row['daysLate']} day{'s' if row['daysLate'] != 1 else ''} "
                f"after the required date ({row['promiseDate']})."
            )
        for d in past:
            if d["partNumber"] == request["partNumber"] and d["vendor"] == row["vendor"] and d["outcome"] == "declined":
                row["conflicts"].append(f"{d['vendor']} was declined on {d['date']} ({d['issueKey']}): {d['reason']}")

    priced = sorted([r for r in rows if r["landed"] is not None], key=lambda r: r["landed"])
    clean = [r for r in priced if r["daysLate"] is not None and r["daysLate"] <= 0 and not r["missing"]]
    on_time = [r for r in priced if r["daysLate"] is not None and r["daysLate"] <= 0]

    cur = request.get("currency", "USD")
    if clean:
        best = clean[0]
        over = round(best["landed"] - request["budget"], 2)
        if over <= 0:
            verdict = {
                "status": "approve",
                "vendor": best["vendor"],
                "landed": best["landed"],
                "headline": f"Approve {best['vendor']} at {money(cur, best['landed'])}, "
                f"{money(cur, abs(over))} under budget, arriving {best['promiseDate']}.",
                "reasoning": "Lowest landed cost among quotes that meet the required date and state every cost.",
            }
        else:
            verdict = {
                "status": "budget_exception",
                "vendor": best["vendor"],
                "landed": best["landed"],
                "overBudget": over,
                "headline": f"Approve {best['vendor']} at {money(cur, best['landed'])}, which is "
                f"{money(cur, over)} over the {money(cur, request['budget'])} budget "
                f"({over / request['budget'] * 100:.1f}%).",
                "reasoning": f"It is the only quote that meets {request['requiredBy']} with every cost stated. "
                "The decision is a budget exception, not a cheaper supplier.",
            }
    elif on_time:
        best = on_time[0]
        verdict = {
            "status": "incomplete_quote",
            "vendor": best["vendor"],
            "landed": best["landed"],
            "headline": f"No quote is complete enough to approve. {best['vendor']} is cheapest that can meet the date "
            f"at {money(cur, best['landed'])}, but the quote does not state {', '.join(best['missing'])}.",
            "reasoning": "The total is likely higher than shown. Ask for the missing fields before deciding.",
        }
    else:
        best = priced[0]
        verdict = {
            "status": "schedule_conflict",
            "vendor": best["vendor"],
            "landed": best["landed"],
            "daysLate": best["daysLate"],
            "headline": f"Every quote misses {request['requiredBy']}. The cheapest is {best['vendor']} at "
            f"{money(cur, best['landed'])}, arriving {best['promiseDate']} ({best['daysLate']} days late).",
            "reasoning": "Nothing can meet the date as quoted. Either move the required date or ask the supplier to expedite.",
        }

    by_unit = sorted([r for r in rows if r["unitPrice"] is not None], key=lambda r: r["unitPrice"])[0]
    trap = None
    if len(priced) > 1 and by_unit["vendor"] != verdict["vendor"]:
        trap = (
            f"{by_unit['vendor']} has the lowest unit price ({money(cur, by_unit['unitPrice'])}) but not the lowest "
            f"order ({'unpriced' if by_unit['landed'] is None else money(cur, by_unit['landed'])}). "
            f"{verdict['vendor']} costs {money(cur, verdict['landed'])} for the quantity that will actually ship."
        )

    ordered = []
    for group in (clean, on_time, priced, rows):
        for r in group:
            if r not in ordered:
                ordered.append(r)
    for i, row in enumerate(ordered):
        row["rank"] = i + 1

    return {"status": verdict["status"], "rows": rows, "verdict": verdict, "trap": trap, "currency": cur}


def render(result, issue_key):
    cur = result["currency"]
    v = result["verdict"]
    out = []
    out.append(f"Bid Desk comparison — {issue_key}")
    out.append("")
    out.append("Verdict: " + v["headline"])
    out.append("Reason: " + v["reasoning"])
    out.append("")
    out.append("| Supplier | Unit | Buy qty | Extended | Tooling | Freight | Landed | Arrives |")
    out.append("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in sorted(result["rows"], key=lambda r: r["rank"] or 99):
        arrive = (r["promiseDate"] or "not stated") + (f" (+{r['daysLate']}d)" if r["daysLate"] and r["daysLate"] > 0 else "")
        out.append(
            "| {} | {} | {:,} | {} | {} | {} | {} | {} |".format(
                r["vendor"],
                money(cur, r["unitPrice"]),
                r["buyQty"],
                money(cur, r["extended"]),
                money(cur, r["tooling"]),
                money(cur, r["freight"]),
                money(cur, r["landed"]),
                arrive,
            )
        )
    out.append("")
    if result["trap"]:
        out.append("Lowest unit price is not the lowest order: " + result["trap"])
    for r in result["rows"]:
        for f in r["flags"]:
            if not f.startswith("Quote does not state"):
                out.append(f"{r['vendor']}: {f}")
        if r["missing"]:
            out.append(f"{r['vendor']}: quote does not state {', '.join(r['missing'])}.")
        for f in r["conflicts"]:
            out.append(f)
    return "\n".join(out)


if __name__ == "__main__":
    data = json.load(open(FIXTURES, encoding="utf-8"))
    result = evaluate(data["request"], data["quotes"], data["pastDecisions"])
    print(render(result, data["request"]["issueKey"]))
    print()
    print("status:", result["status"])
