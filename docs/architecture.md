# Architecture

## One sentence

A purchase request lives on a Jira issue; its supplier quotes live in Forge storage; one
evaluator turns them into a ranked comparison with named blockers; three surfaces (issue
panel, Rovo agent, MCP tools) all read that same answer.

## Pieces

```
Jira issue (PROC-123)
  └─ Bid Desk issue panel                UI Kit 2, src/ui/index.jsx
       ├─ invoke getPanelData  ─┐
       ├─ invoke saveRequest    │
       ├─ invoke addQuote       ├─▶ resolvers, src/index.js
       ├─ invoke seedDemo       │        └─ actions, src/actions.js
       └─ invoke postRecommendation ─┐
                                     │
Rovo agent "Bid Desk agent"          │   prompt: resource/agent/prompts/bid-desk-agent.md
  └─ six actions ──────────────┐     │
                               ▼     ▼
External MCP client           six action handlers, src/actions.js
  └─ mcp.atlassian.com/forge/<appId>   │
                                       ├─ Forge storage
                                       │    request:<issueKey>
                                       │    quotes:<issueKey>
                                       │    decision:<partNumber>
                                       ├─ src/core/evaluate.js   pure evaluation
                                       ├─ src/core/format.js     plain text + ADF
                                       └─ Jira REST v3 /issue/<key>/comment
```

`src/actions.js` is written as a factory, `createHandlers({storage, commenter})`. The Forge
runtime gets the real dependencies (`forgeDeps()`); tests and `tools/host.cjs` get an
in-memory store and a recording commenter. That is why the panel, the agent and the MCP
tools can be exercised without a deploy, and why the same six handlers serve all three.

## Why the evaluation is a separate module

`src/core/evaluate.js` takes plain objects and returns plain objects. It does not import
Forge, does not read storage, and does not format anything for a screen. The panel, the
Rovo agent and an external MCP client therefore cannot drift apart: they all call one
function, and `tests/evaluate.test.js` pins its behaviour.

## The evaluation, in order

1. For each quote, the quantity the buyer is forced to take: `max(requested, MOQ)`.
2. Extended cost on that quantity, plus tooling and freight, is the landed cost. If unit
   price, tooling or freight is unstated, landed cost is `null`, never a total that treats
   a missing number as zero.
3. The promise date comes from the quote date plus the supplier's lead time; the days late
   come from the required-by date.
4. Quotes are ordered by whether they can be approved: complete and on time first, then on
   time with gaps, then late, then unpriced.
5. The verdict follows that order:
   - complete + on time + within budget → `approve`
   - complete + on time + over budget → `budget_exception`, with the overage and the
     percentage
   - on time but missing fields → `incomplete_quote`, naming the fields
   - nothing on time → `schedule_conflict`, naming the lateness
   - nothing priced → `blocked`
6. If the lowest unit price belongs to a different supplier than the verdict, the
   difference is stated. That sentence is the reason the app exists.
7. Past decisions on the same part number are attached, including the reason a supplier
   was declined. A decision this app recorded itself (`outcome: 'proposed'`) is not shown
   back as history.

## Storage

| Key | Shape |
| --- | --- |
| `request:<issueKey>` | part number, quantity, budget, currency, required-by, quote date |
| `quotes:<issueKey>` | array of quotes, one per supplier name (re-adding replaces) |
| `decision:<partNumber>` | last 50 decisions: vendor, issue, date, outcome, reason |

Keying decisions by part number rather than by issue is what lets a request in December
see why a supplier was turned down in September.

## Rendering the panel outside Atlassian

`tools/render-panel.cjs` bundles `src/ui/index.jsx` with esbuild, aliases `@forge/bridge`
to `tools/shims/forge-bridge.mjs`, and runs the real `@forge/react` reconciler in Node. The
reconciler emits the same ForgeDoc the Atlassian host would receive, which
`tools/ui-paint.cjs` paints as HTML for screenshots and the demo video. The component, its
copy and its numbers are the app's; the paint is an approximation of the Atlassian design
system, and the README says so.

## What is not built

- No email or PDF ingestion. Quotes are entered through the panel or `add-supplier-quote`.
- No Teamwork Graph integration. The context is the app's own decision log. The submission
  does not claim that bonus.
- Single currency per request, no FX.
- No price history, no supplier scorecards, no RFQ sending, no Marketplace listing.

## Surfaces and their limits

- Panel: needs a successful UI Kit build and a deploy.
- Rovo agent: visible only where Rovo is enabled on the site.
- MCP: external exposure is off by default and a site admin turns it on per installation
  (Preview behaviour). `docs/setup.md` gives the clicks.
