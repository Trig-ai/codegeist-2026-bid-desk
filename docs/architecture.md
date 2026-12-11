# Architecture

## One sentence

A purchase request lives on a Jira issue; its supplier quotes live in Forge storage;
one evaluator turns them into a ranked comparison with named blockers; three surfaces
(issue panel, Rovo agent, MCP tools) all read that same answer.

## Pieces

```
Jira issue (PROC-123)
  └─ Bid Desk issue panel                UI Kit 2, src/ui/index.jsx
       ├─ invoke getPanelData  ─┐
       ├─ invoke seedDemo       ├─▶ resolvers, src/index.js
       └─ invoke postRecommendation ─┐
                                     │
Rovo agent "Bid Desk agent"          │   Rovo Studio, prompt in manifest.yml
  └─ actions ────────────────────┐   │
                                 ▼   ▼
External MCP client (Claude Code)  5 action handlers, src/actions.js
  └─ mcp.atlassian.com/forge/<id>      │
                                       ├─ Forge storage
                                       │    request:<issueKey>
                                       │    quotes:<issueKey>
                                       │    decision:<partNumber>
                                       ├─ src/core/evaluate.js   pure evaluation
                                       ├─ src/core/format.js     comment text + ADF
                                       └─ Jira REST v3 /issue/<key>/comment
```

## Why the evaluation is a separate module

`src/core/evaluate.js` takes plain objects and returns plain objects. It does not import
Forge, it does not read storage, and it does not format anything for a screen. That
choice makes the judgement testable and identical across the three surfaces: the panel,
the Rovo agent and Claude Code through MCP all receive the same numbers because they
all call the same function.

`tools/simulate.py` is a port of it. Any disagreement between them is a bug in the port;
the JavaScript is the reference.

## The evaluation, in order

1. For each quote, compute the quantity the buyer is forced to take
   (`max(requested quantity, MOQ)`).
2. Compute extended cost on that quantity, add tooling and freight, and call it landed
   cost. If any of unit price, tooling or freight is unstated, landed cost is `null`
   rather than a total that silently treats a missing number as zero.
3. Compute the promise date from the quote date and the supplier's lead time, and the
   number of days past the required-by date.
4. Order the quotes by whether they can be approved: complete and on time first, then
   on time with gaps, then late, then unpriced.
5. Pick the verdict from that order:
   - complete + on time + within budget → `approve`
   - complete + on time + over budget → `budget_exception`, with the overage and the
     percentage stated
   - on time but missing fields → `incomplete_quote`, naming the fields
   - nothing on time → `schedule_conflict`, naming the lateness
   - nothing priced → `blocked`
6. If the lowest unit price belongs to a different supplier than the verdict, state the
   difference. This is the sentence the app exists for.
7. Attach past decisions recorded on the same part number, including declines and their
   reasons.

## Storage

| Key | Shape |
| --- | --- |
| `request:<issueKey>` | part number, quantity, budget, currency, required-by, quote date |
| `quotes:<issueKey>` | array of quotes, one per supplier name (re-adding replaces) |
| `decision:<partNumber>` | last 50 decisions: vendor, issue, date, outcome, reason |

Keying decisions by part number rather than by issue is what lets a request in December
see why a supplier was turned down in September.

## What is not built

Stated plainly, because a submission that hides this will be tested and found out:

- No email or PDF ingestion. Quotes are entered through the panel or `add_supplier_quote`.
- No Teamwork Graph integration. The context is the app's own decision log, not TWG.
  The app does not claim the Teamwork Graph bonus prize.
- Single currency per request. No FX conversion.
- No price history, no supplier scorecards, no RFQ sending.
- No Marketplace listing in this version, so not entered for the Marketplace bonus prize.

## Surfaces and their honest limits

- Panel: shows the table and the verdict, and posts the comment. Requires the UI Kit
  build to have succeeded.
- Rovo agent: works wherever Rovo is enabled on the site. If a judge's site has Rovo off,
  the agent is invisible; the panel and MCP tools still work.
- MCP: requires a site admin to enable tool exposure (Preview behaviour). The video shows
  this step, so the judge can see exactly what it takes.
