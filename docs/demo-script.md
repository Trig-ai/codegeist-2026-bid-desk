# Demo video — 2 minutes 40 seconds, no narration

Rules the video has to satisfy (Devpost, Codegeist 2026): under 5 minutes, public on
YouTube, footage showing the project working, no third-party trademarks or music we have
no rights to, and English (the submission is in English).

This one has **no voice track**: captions, the app's own output and a music bed carry it.
That also means every sentence on screen has to be short enough to read twice.

Record at 1920×1080, 30 fps. Panel shots are captured from the app's own component (see
`docs/preview/`), terminal shots from `node tools/mcp-client.cjs`.

---

## 0:00 – 0:12 — Title

> Bid Desk
> Supplier quotes become one approval decision, on the Jira issue.
> Atlassian Forge · Jira issue panel · Rovo agent · 6 MCP tools

## 0:12 – 0:38 — The trap

Three quotes on one card. The unit prices are large; the landed totals are larger.

> Three suppliers quoted the same bracket.
> The cheapest price per unit is $3.40.
> The order that actually ships is $17,950 — the minimum order is 5,000.
> The cheapest complete total arrives three days after the line restarts.
> Every number needed to see this is already in the quotes.

## 0:38 – 1:34 — The panel

Slow pan down the panel, top to bottom.

> The panel reads the request from the issue.
> It buys on the quantity the supplier will ship, not the quantity requested.
> Tooling and freight are inside the total.
> Required by 15 January. Atlas lands 6 January. Braewood lands the 18th — three days late,
> cheapest total, useless.
> The verdict states the exception, not a preference: $9,380, which is $380 over the
> $9,000 budget.
> And the line the app exists for: Corvus has the lowest unit price but not the lowest
> order.
> Past decisions come with it: Braewood was declined in September for delivering thirteen
> days late.

## 1:34 – 2:05 — The same answer through MCP

Terminal, real session (`node tools/mcp-client.cjs`).

> An MCP client calls the app's six tools: record the request, add three quotes, evaluate.
> Same numbers, because it is the same evaluator.
> Now a quote with a cost missing. The total becomes unknown — not zero, not a guess.
> The tool asks for the field instead.

## 2:05 – 2:28 — The decision lands on the issue

The comment as posted.

> Posting writes the comparison as a structured comment: the verdict, the table, and what
> the numbers do not show.
> The decision is stored against the part number, not the issue, so the next request for
> BR-114 arrives with this history attached.

## 2:28 – 2:40 — Close

> One evaluator behind a Jira panel, a Rovo agent and six MCP tools.
> It does not read PDFs yet, and it does not use the Teamwork Graph — it knows only what
> this app recorded.
> Install link and repository are in the submission.

---

## Recording checklist

- [ ] Captions in English, one idea per caption, minimum 2 s on screen
- [ ] No browser chrome, no notifications, no personal data or tokens on screen
- [ ] Numbers spoken on screen match `node tools/simulate.cjs` output exactly
- [ ] Music we have the rights to (generated for this video), no third-party tracks
- [ ] Under 5:00, uploaded public to YouTube, link copied into Devpost
- [ ] If a deploy happened before recording: replace the panel shots with a screen recording
      of the live issue and keep the same captions
