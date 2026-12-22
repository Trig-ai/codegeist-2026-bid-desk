# Bid Desk

Bid Desk compares supplier quotes on a Jira purchase request. It works out what each order would really cost, which one arrives in time, and what a supplier left out.

It is an Atlassian Forge app, built for Codegeist 2026 in the Apps for Specialized Industries category and entered for the Best Agents (Rovo) bonus.

![Bid Desk on a Jira issue, recommending Atlas Metal at $9,380](docs/preview/jira-panel.png)

**[Install it on your Jira site](docs/setup.md)**. You need to be a site admin. The app comes with a sample request, so you can try it in a minute.

## The problem

A plant needs 2,000 machined brackets and gets three quotes.

| Supplier | Unit price | Minimum order | Tooling | Freight | Lead time |
| --- | --- | --- | --- | --- | --- |
| Atlas Metal | $3.90 | 2,000 | $1,200 | $380 | 22 days |
| Braewood | $4.35 | 2,000 | none | included | 34 days |
| Corvus | $3.40 | 5,000 | $650 | $300 | 15 days |

Corvus has the lowest unit price, but it only sells 5,000 at a time, so the order costs $17,950. Braewood has the lowest total, $8,700, and arrives three days late. Atlas Metal works, for $380 more than the $9,000 budget.

Buyers usually do this in a spreadsheet and paste the answer into Jira. The approver sees a name and a number, and the reasons stay in the spreadsheet.

## What it does

- Prices each order at the quantity that will ship, then adds tooling and freight.
- Compares the arrival date with the date you need the parts.
- Names a missing cost and leaves the total open. A blank is never read as zero.
- Shows earlier decisions on the same part, including why a supplier was declined.
- Posts the table and the reasons to the issue as a comment. It never places an order.

You can use it in three places.

| Where | What you get | Code |
| --- | --- | --- |
| Issue panel | The recommendation, the quote table, a form for new quotes, and a button that posts the comparison | `src/ui/index.jsx` |
| Rovo agent | "Bid Desk agent", which runs the comparison before it answers | `resource/agent/prompts/bid-desk-agent.md` |
| MCP server | The same six actions as tools for outside clients | `manifest.yml`, `rovo:mcp` |

![The Rovo agent recommends Atlas Metal and asks about the $380 exception](docs/preview/rovo-answer.png)

The six actions:

- `get-purchase-request`: the request, and how many quotes and past decisions exist
- `list-supplier-quotes`: the quotes as entered, blanks included
- `upsert-purchase-request`: record the quantity, budget and required date
- `add-supplier-quote`: record one quote. Only the unit price is required
- `evaluate-quotes`: the ranking, what blocks each quote, and the recommendation
- `post-recommendation`: post the comment and save the decision under the part number

## Run it locally in two commands

No Atlassian account, no deploy, no network:

```
npm install
node tools/simulate.cjs
```

`tools/simulate.cjs` runs the real evaluation on the recorded demo data and prints what
the panel and the agent return, followed by the comment the app posts.

```
node tools/host.cjs state PROC-123     # the panel view, as the resolver returns it
node tools/host.cjs comment PROC-123   # post the comparison, print the comment
node tools/host.cjs doc PROC-123       # the ForgeDoc the panel component renders
node tools/preview.cjs                 # write docs/preview/panel.html (open it in a browser)
```

`tools/host.cjs` is a local stand-in for the Forge runtime: it gives the same resolvers a
storage and a Jira comment endpoint. The panel component, the resolvers and the evaluation
are the files that deploy; only `@forge/bridge` is replaced.

### The MCP surface, for real

```
node tools/mcp-server.cjs        # MCP server over stdio (JSON-RPC 2.0, MCP 2025-06-18)
node tools/mcp-client.cjs        # a client that records the request, three quotes,
                                 # evaluates them and posts the comparison
node tools/mcp-client.cjs --pretty
```

The tool list is read from `manifest.yml`, so the local server cannot advertise tools the
Forge app does not expose.

## Click the panel without an Atlassian account

```
node tools/live-panel.cjs      # then open http://127.0.0.1:8770
```

The panel is `src/ui/index.jsx` in the real `@forge/react` reconciler, so the buttons and the
forms work and the comment appears below the panel. Only the Atlassian host is replaced: storage is
in memory, and the styling approximates Jira.

## Tests

```
npm test
```

74 tests, no Atlassian account needed:

- `tests/evaluate.test.js`: MOQ quantity, landed cost, missing cost → `null`, lateness,
  budget exception, past declines, ranking, labels
- `tests/format.test.js`: the comment is validated against Atlassian's own ADF JSON
  schema (`@atlaskit/adf-schema`, draft-04); table rows are never ragged; no `NaN`,
  `undefined` or `[object Object]` can reach the issue
- `tests/actions.test.js`: request/quote storage, validation refusals, ADF comment,
  decision recorded per part number, the sample data keeps the same story on any date
- `tests/manifest.test.js`: module keys, action→function→export wiring, `rovo:agent` and
  `rovo:mcp` limits, `app.rovo` metadata limits, resource files exist, **the panel mounts itself and imports only
  components that UI Kit 2 actually exports**, and no secret or email is committed
- `tests/forge-deps.test.js`: the storage and Jira defaults the deployed app uses exist in
  the installed Forge packages, and storage keys stay inside Forge's character rules
- `tests/form-errors.test.js`: clicks and types through the real panel; a refused quote is
  explained beside the form, in the form's words
- `tests/mcp.test.js`: a real MCP client over stdio: initialise, tools/list, tools/call,
  error responses

## Repository layout

```
manifest.yml                  issue panel, six actions, one MCP server, one Rovo agent
src/core/evaluate.js          the comparison and the verdict (pure, no Forge calls)
src/core/format.js            plain text and ADF comment
src/core/fixtures.json        the recorded demo request and past decisions
src/actions.js                the six action handlers, and the storage they use
src/index.js                  the panel resolvers
src/ui/index.jsx              UI Kit 2 issue panel
resource/agent/prompts/       the Rovo agent prompt
tools/host.cjs                local Forge runtime (storage + comment endpoint)
tools/render-panel.cjs        renders the panel component in Node
tools/ui-paint.cjs            paints the ForgeDoc the component produces
tools/mcp-server.cjs          MCP server over stdio
tools/mcp-client.cjs          scripted MCP session
tools/simulate.cjs            the whole evaluation on the demo data, one command
docs/                         installation and setup, architecture, previews
```

## Limits

- Quote intake is manual, or through `add-supplier-quote`. There is no email or PDF parser
  in this version.
- Past decisions are stored per part number in Forge storage. There is no Teamwork Graph
  integration.
- One currency per request. No FX conversion, no price history, no supplier scorecards.
- The Rovo agent does not appear on sites where Rovo is off.

MIT licensed. See `LICENSE`.
