# Devpost submission — field by field

Paste-ready. Three placeholders to replace: **[INSTALL LINK]**, **[VIDEO LINK]**, and the
repository URL if it changes.

- Project name: **Bid Desk**
- Tagline: **Supplier quotes become one approval-ready decision, on the Jira issue.**
- Category: **Apps for Specialized Industries**
- Bonus prizes: **Best Agents — Rovo/Assignable agents**, **Best app with Atlassian MCP**

---

## Short description (project card)

Bid Desk compares supplier quotes on a purchase request and states what blocks the
approval: the exact budget overage, the days late, the minimum order that forces a bigger
purchase, and the fields the supplier never filled in. It runs as a Jira issue panel, a
Rovo agent, and six MCP tools an outside agent can call.

---

## Inspiration

I build purchasing tools for small manufacturers, and the companies I work with do not
lack quotes. They lack a way to compare them.

A request for 2,000 machined brackets gets three quotes. One is $3.40 a unit and looks like
the obvious answer until someone notices the minimum order is 5,000, which turns a $6,800
line into $17,950. Another is the cheapest complete total but arrives three days after the
line restarts. The third is $380 over budget, and that $380 is the only thing standing
between the plant and a stopped line. All of it lives in a spreadsheet next to the Jira
issue, written by whoever had time that week.

So the decision sits in Jira while the reasoning sits in a spreadsheet, and the next person
to touch that part number starts from zero.

## What it does

Bid Desk turns the quotes on a purchase request into one ranked comparison and says out
loud what is wrong with each option.

For the demo request — 2,000 brackets, $9,000 budget, needed in 31 days:

| Supplier | Unit | Buy qty | Extended | Tooling | Freight | Landed | Arrives |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Atlas Metal | $3.90 | 2,000 | $7,800 | $1,200 | $380 | **$9,380** | 9 days early |
| Corvus | $3.40 | 5,000 | $17,000 | $650 | $300 | **$17,950** | 16 days early |
| Braewood | $4.35 | 2,000 | $8,700 | $0 | $0 | **$8,700** | 3 days late |

The verdict:

> Approve Atlas Metal at $9,380, which is $380 over the $9,000 budget (4.2%). It is the
> only quote that meets the required date with every cost stated. The decision is a budget
> exception, not a cheaper supplier.

And the sentence that justifies the app:

> Corvus has the lowest unit price ($3.40) but not the lowest order ($17,950). Atlas Metal
> costs $9,380 for the quantity that will actually ship.

Three surfaces read that same evaluation:

1. **Issue panel.** Ranked quotes with the cost breakdown, a verdict, per-quote notes
   (forced quantity, cost overage, missing finish), past decisions on the same part, and
   two actions: add a quote, post the comparison.
2. **Rovo agent.** "Which quote should we take for PROC-123, and why?" The agent calls
   `evaluate-quotes` before answering, quotes the exact numbers, and will not recommend a
   supplier whose quote is missing a cost field. It will not post to the issue until the
   user says so.
3. **MCP tools.** Six tools over the Atlassian MCP server. An external client can record
   the request, add quotes, evaluate them and post the comparison; the tools answer from
   the same Forge storage the panel reads.

Posting writes a structured comment to the issue and records the decision against the part
number, so the next request for BR-114 arrives with the history attached — including that
Braewood was declined in September for delivering thirteen days late.

## How we built it

- Atlassian Forge, Node 24 runtime, UI Kit 2 for the panel.
- Six `action` modules behind one `rovo:mcp` server and one `rovo:agent`, with `app.rovo`
  metadata so the tools stay discoverable after the January 2027 manifest requirement.
- The action handlers are a factory over `{storage, commenter}`. The Forge runtime injects
  the real Forge storage and the Jira REST comment call; tests and the local harness inject
  an in-memory store. Same handlers, three surfaces, no duplicated logic.
- Forge storage, three key shapes: request per issue, quotes per issue, decisions per part
  number.
- Jira REST v3 for the comment, written as ADF and validated in the test suite against
  Atlassian's own ADF JSON schema, so a comment cannot be rejected for a malformed node.
- A local Forge runtime (`tools/host.cjs`), an MCP server over stdio (`tools/mcp-server.cjs`)
  and a renderer that runs the real panel component outside Atlassian
  (`tools/render-panel.cjs`). That is how the demo was recorded before the deploy existed,
  and how a reviewer can run the whole thing without an account: `npm install` then
  `node tools/simulate.cjs`.

## Challenges we ran into

- **Missing numbers are not zero.** The first version treated an unstated tooling cost as
  $0, which made the least complete quote look cheapest. Landed cost is now `null` when any
  cost field is missing, the quote drops to the bottom of the ranking, and the missing
  field is named.
- **MOQ changes the quantity, not the price.** Comparing unit prices across different
  minimums is comparing different orders. The comparison had to be built on
  `max(requested, MOQ)` before any arithmetic, or every number downstream is wrong.
- **Ordering the list.** Sorting by landed cost puts a late quote at the top. The panel
  orders by whether the quote can be approved, then by cost — the order a buyer reads in.
- **Demo data that rots.** The sample request originally stored fixed dates, so the story
  changed depending on the day it was loaded: on some days the "late" supplier arrived
  early and the verdict flipped. The sample request is now dated the day it is loaded, with
  the required-by date 31 days out, so the same three facts hold whenever a judge tries it.
- **Preview constraints.** MCP tool exposure is off by default per site, and the Rovo agent
  is invisible where Rovo is off. That is why the panel, the agent and the MCP server are
  separate surfaces rather than one path, and why the setup instructions name both switches.

## Accomplishments we are proud of

- The evaluation answers the question a buyer actually asks ("what do I do now?") instead of
  restating the quotes.
- One evaluator, three surfaces, and a test suite that fails if the panel imports a
  component UI Kit does not have — the mistake that would have shipped a panel that does not
  open.
- It tells the truth about incomplete data instead of ranking a guess.
- Every number in the demo can be reproduced from the repository in one command, with no
  Atlassian account.

## What we learned

Rovo's action model fits this problem because the unit of work is already a Jira issue: the
agent does not need a chat session to hold context, it needs a tool that reads the issue's
own data and returns a decision. The hard part of a purchasing agent is not conversation, it
is refusing to answer when the numbers are not there.

## What's next

- Read quotes from email and PDF attachments, with the parsed fields shown for confirmation
  before they are stored.
- Supplier scorecards from delivery history: promise date versus actual arrival.
- Connect the decision log to the Teamwork Graph so context includes Confluence pages and
  other teams' decisions, not only this app's log.
- Marketplace listing once the intake step is real.

## Built with

atlassian-forge, forge-ui-kit, rovo, mcp, jira-rest-api, nodejs, javascript, react

## Links

- Installation link for judges: **[INSTALL LINK]**
- Demo video (YouTube, public): **[VIDEO LINK]**
- Repository: https://github.com/Trig-ai/codegeist-2026-bid-desk

---

## How this meets the main technology requirement

The project is a Forge app. The manifest declares a `jira:issuePanel` module rendered with
UI Kit 2, six `action` modules invoked by a Rovo agent and exposed as tools by a `rovo:mcp`
server, and it uses Forge storage for the request, the quotes and the decision log. It
integrates with Jira in three ways: the issue context the panel is rendered in, the Jira
REST v3 API to write the comparison comment, and Rovo as the agent surface. Nothing is
hosted outside Atlassian: no remote backend, no external database.

## Notes for whoever submits this

- The form asks for a video under 5 minutes; the script in `docs/demo-script.md` runs 2:36.
- Select category **Apps for Specialized Industries** and both bonus prizes: the same
  submission can win one grand prize and one bonus prize.
- The installation link must come from a production deploy (`forge deploy -e production`),
  not a development tunnel.
- Record the panel shot after the deploy if possible: the panel screenshots in this
  repository come from the app's own component rendered locally, which is honest but less
  convincing than the live issue.
