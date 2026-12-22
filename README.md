# Bid Desk

A Jira app for contract-manufacturing purchasing. Supplier quotes become one comparable,
approval-ready decision on the issue where the purchase request already lives.

Built on Atlassian Forge for **Codegeist 2026**, category **Apps for Specialized
Industries**, submitted for the **Best Agents (Rovo)** and **Best app with Atlassian MCP**
bonus prizes.

![The Bid Desk issue panel](docs/preview/panel.png)

## The problem this solves

A purchase request for 2,000 machined brackets gets three quotes:

| Supplier | Unit price | MOQ | Tooling | Freight | Lead time |
| --- | --- | --- | --- | --- | --- |
| Atlas Metal | $3.90 | 2,000 | $1,200 | $380 | 22 days |
| Braewood | $4.35 | 2,000 | none | included | 34 days |
| Corvus | $3.40 | **5,000** | $650 | $300 | 15 days |

The cheapest price per unit is $3.40. The order that actually ships is **$17,950**,
because the minimum order is 5,000 units. The cheapest complete total ($8,700) arrives
three days after the line restarts. The only workable option is $380 over budget.

None of this is hidden in the quotes. It is just not in one place, so it lives in a
spreadsheet next to the Jira issue, and the next person to touch that part number starts
from zero.

Bid Desk does the arithmetic and states what is blocking:

- unit price × the quantity you are forced to buy (MOQ), not the quantity requested
- tooling and freight added, not ignored
- the promise date compared with the required-by date
- a missing field named, and the total reported as unknown rather than zero
- past decisions on the same part number, including why a supplier was declined

It does not choose for you. It tells you the exact overage, the exact delay, and what
would have to change.

## What is in the app

| Surface | Where it appears | Code |
| --- | --- | --- |
| Issue panel | Bid Desk panel on a Jira issue: ranked quotes, verdict, add a quote, post the comparison | `src/ui/index.jsx` |
| Rovo agent | "Bid Desk agent" with six actions it can call | `manifest.yml` → `rovo:agent`, `resource/agent/prompts/bid-desk-agent.md` |
| MCP server | Six tools for Rovo Studio agents and external MCP clients | `manifest.yml` → `rovo:mcp` |

Actions, exposed as MCP tools:

- `get-purchase-request` — the request plus how many quotes and past decisions exist
- `list-supplier-quotes` — raw quotes, blank fields included
- `upsert-purchase-request` — record the request (quantity, budget, required-by)
- `add-supplier-quote` — record one quote; a unit price is required, nothing is estimated
- `evaluate-quotes` — ranking, blockers, verdict, plain-text comparison
- `post-recommendation` — write the comparison as an ADF comment and record the decision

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
forms work and the comment lands on the left. Only the Atlassian host is replaced: storage is
in memory, and the styling approximates Jira.

## Tests

```
npm test
```

72 tests, no Atlassian account needed:

- `tests/evaluate.test.js` — MOQ quantity, landed cost, missing cost → `null`, lateness,
  budget exception, past declines, ranking, labels
- `tests/format.test.js` — the comment is validated against Atlassian's own ADF JSON
  schema (`@atlaskit/adf-schema`, draft-04); table rows are never ragged; no `NaN`,
  `undefined` or `[object Object]` can reach the issue
- `tests/actions.test.js` — request/quote storage, validation refusals, ADF comment,
  decision recorded per part number, the sample data keeps the same story on any date
- `tests/manifest.test.js` — module keys, action→function→export wiring, `rovo:agent` and
  `rovo:mcp` limits, `app.rovo` metadata limits, resource files exist, **the panel mounts itself and imports only
  components that UI Kit 2 actually exports**, and no secret or email is committed
- `tests/forge-deps.test.js` — the storage and Jira defaults the deployed app uses exist in
  the installed Forge packages, and storage keys stay inside Forge's character rules
- `tests/form-errors.test.js` — clicks and types through the real panel; a refused quote is
  explained beside the form, in the form's words
- `tests/mcp.test.js` — a real MCP client over stdio: initialise, tools/list, tools/call,
  error responses

## Deploy it (the part that needs your Atlassian account)

A judge needs an installation link, and the link exists only after a production deploy.

```
npm install -g @forge/cli
forge login                                    # your Atlassian account
forge register bid-desk                        # writes the real app.id into manifest.yml
forge deploy -e production
forge install --upgrade --site <your-site>.atlassian.net --product Jira
```

Then turn on sharing so the judges can install it: developer console → your app →
**Distribution → Sharing**.

For the MCP bonus, a site admin also enables the tools: Atlassian Administration → Apps →
your site → **Connected apps** → Bid Desk → enable the six tools. The endpoint is
`https://mcp.atlassian.com/forge/<appId>`.

Detail, including what to check before recording the demo, is in `docs/setup.md`.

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
docs/                         architecture, setup, judging map, submission text, demo script
```

## Scope, honestly

- Quote intake is manual, or through `add-supplier-quote`. There is no email or PDF parser
  in this version.
- Past decisions are stored per part number in Forge storage. There is no Teamwork Graph
  integration, and the submission does not claim the Teamwork Graph bonus.
- One currency per request. No FX conversion, no price history, no supplier scorecards.
- The panel needs a Forge deploy; the Rovo agent is invisible on sites where Rovo is off.

MIT licensed.
