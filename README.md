# Bid Desk

A Jira app for contract-manufacturing purchasing. Supplier quotes become one comparable, approval-ready decision on the issue where the purchase request already lives.

Built for Codegeist 2026 (Atlassian), category: Apps for Specialized Industries.
Target bonus prizes: Best Agents (Rovo agent) and Best app with Atlassian MCP.

## The problem this solves

A purchase request for a machined part receives three supplier quotes. The cheapest
price per unit is rarely the cheapest order, because MOQ, tooling, freight and lead
time change the total, and the person assembling the request has to hold all of that
in a spreadsheet while the approval sits in Jira.

Bid Desk does the arithmetic and states what is blocking:

- unit price × the quantity you are actually forced to buy (MOQ), not the quantity requested
- tooling and freight added, not ignored
- the promise date compared with the required-by date
- missing quote fields named, not averaged away
- past decisions on the same part number, pulled back in

It does not choose for you. It tells you the exact overage, the exact delay, and what
would need to change.

## What is in the app

| Surface | Where it appears |
| --- | --- |
| Issue panel | Bid Desk panel on a Jira issue: quote table, verdict, two buttons |
| Rovo agent | "Bid Desk" agent with five actions it can call |
| MCP server | Five tools available to Rovo Studio agents and to external MCP clients such as Claude Code |

Actions exposed as MCP tools:

- `get_purchase_request` — spec plus quotes for an issue
- `list_supplier_quotes` — raw quotes as stored
- `add_supplier_quote` — record one supplier quote
- `evaluate_quotes` — ranked comparison, blockers, recommendation
- `post_recommendation` — write the decision comment to Jira and record it

## Demo data

`src/core/fixtures.json` holds one purchase request and three quotes that were built to
reproduce a real trap: the lowest unit price is the most expensive order.

- Atlas Metal: $3.90/unit, MOQ 2,000, tooling $1,200, freight $380, 22 days
- Braewood: $4.35/unit, MOQ 2,000, no tooling, freight included, 34 days
- Corvus: $3.40/unit, MOQ 5,000, tooling $650, freight $300, 15 days, finish unspecified

Request: 2,000 units, budget $9,000, required by 2027-01-20, quote date 2026-12-20.

`tools/simulate.py` runs the same evaluation on that data outside Jira and prints what
the panel and the agent return. Use it to check numbers before recording the demo.

```
python3 tools/simulate.py
```

## Setup

The Forge CLI wires the build for the UI Kit, so create the app from the official
template first and copy this source in. Everything below runs on the machine that will
deploy, with Node.js 22 or newer.

1. Install and sign in

```
npm install -g @forge/cli
forge login
```

2. Create the app from the UI Kit template (this generates the correct build config)

```
forge create
# name: bid-desk
# template: UI Kit
```

3. Copy this repository's files over the generated app

```
cp manifest.yml  <scaffold>/
cp -r src       <scaffold>/
```

4. Install the runtime dependencies

```
cd <scaffold>
npm install @forge/resolver @forge/api @forge/bridge @forge/react react
```

5. Set your own app id. `manifest.yml` ships with a placeholder id; `forge register`
   creates the real one, or copy the `app.id` that `forge create` generated.

6. Deploy to production and install on a site

```
forge deploy -e production
forge install --upgrade --site <your-site>.atlassian.net --product Jira
```

7. Turn on sharing for the judges (developer console → your app → Distribution → Sharing)

8. Optional, for the MCP demo: Atlassian Administration → Apps → your site → Connected
   apps → Bid Desk → enable the tools, then add
   `https://mcp.atlassian.com/forge/<appId>` as a remote MCP server in Claude Code.

Full detail, including the exact permissions and the judge-side setup, is in
`docs/setup.md`.

## Repository layout

```
manifest.yml                 modules: issue panel, 5 actions, MCP server, Rovo agent
src/core/fixtures.json       demo request, quotes and past decisions
src/core/evaluate.js         the comparison and verdict logic (pure, no Forge calls)
src/core/format.js           comment text and ADF conversion
src/actions.js               the five action handlers
src/index.js                 issue panel resolvers
src/ui/index.jsx             UI Kit 2 issue panel
src/prompt.md                Rovo agent prompt
docs/setup.md                deploy, install, sharing, MCP exposure
docs/architecture.md         how the pieces connect, and what is not built
docs/submission-devpost.md   submission text, field by field
docs/demo-script.md          4-minute video, shot by shot
docs/judging-map.md          each judging criterion against what the submission shows
tools/simulate.py            runs the evaluation outside Jira
```

## Scope and honesty

This is a working app, not a slide. What it does not do, and the submission says so:

- Quote ingestion is manual or through `add_supplier_quote`. There is no email or PDF
  parser in this version.
- Past decisions are stored per part number in Forge storage. Teamwork Graph
  integration is not implemented; the app does not claim it.
- Currency handling is single-currency per request.
- Prices are treated as given; there is no supplier price history or index.

Licence: MIT.
