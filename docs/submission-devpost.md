# Devpost submission — field by field

Everything below is written to paste. Replace the two bracketed placeholders before
submitting.

- Project name: **Bid Desk**
- Tagline: **Supplier quotes become one approval-ready decision on the Jira issue.**
- Category: **Apps for Specialized Industries**
- Bonus prizes entered: **Best Agents — Rovo/Assignable agents**, **Best app with Atlassian MCP**

---

## Short description (for the project card)

Bid Desk compares supplier quotes on a purchase request and states what blocks the
approval: the exact budget overage, the days late, the MOQ that forces a bigger order,
and the fields the supplier never filled in. It runs as a Jira issue panel, a Rovo
agent, and five MCP tools that an outside agent like Claude Code can call.

---

## Inspiration

I build purchasing tools for small manufacturers. The companies I work with do not lack
quotes. They lack a way to compare them.

A request for 2,000 machined brackets gets three quotes. One is $3.40 a unit and looks
like the obvious answer until someone notices the minimum order is 5,000, which turns a
$6,800 line into $17,000. Another is the cheapest total but arrives three days after the
line restarts. The third is $380 over budget, and that $380 is the only thing standing
between the plant and a stopped line. All of this lives in a spreadsheet next to the
Jira issue, written by whoever had time that week.

So the decision sits in Jira while the reasoning sits in a spreadsheet, and the next
person to touch that part number starts from zero.

## What it does

Bid Desk turns the quotes on a purchase request into one comparison, and then says out
loud what is wrong with each option.

For the demo request — 2,000 brackets, $9,000 budget, needed by 20 January:

| Supplier | Unit | Buy qty | Extended | Tooling | Freight | Landed | Arrives |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Atlas Metal | $3.90 | 2,000 | $7,800 | $1,200 | $380 | $9,380 | 11 Jan |
| Corvus | $3.40 | 5,000 | $17,000 | $650 | $300 | $17,950 | 4 Jan |
| Braewood | $4.35 | 2,000 | $8,700 | $0 | $0 | $8,700 | 23 Jan (+3) |

The verdict the app returns:

> Approve Atlas Metal at $9,380, which is $380 over the $9,000 budget (4.2%). It is the
> only quote that meets 20 January with every cost stated. The decision is a budget
> exception, not a cheaper supplier.

And the line that justifies the app:

> Corvus has the lowest unit price ($3.40) but not the lowest order ($17,950). Atlas
> Metal costs $9,380 for the quantity that will actually ship.

Three surfaces read the same evaluation:

1. **Issue panel.** The table, the verdict, and two buttons: load sample data, post the
   comparison to the issue.
2. **Rovo agent.** "Which quote should we take for PROC-123, and why?" The agent calls
   the evaluation tool before answering, quotes the exact numbers, and refuses to
   recommend a supplier when a quote is missing its tooling cost.
3. **MCP tools.** Claude Code connects to `https://mcp.atlassian.com/forge/<appId>` and
   asks "what is blocking PROC-123?" — the tool answers from the same Forge storage the
   panel uses.

Posting the comparison writes a structured comment to the issue and records the decision
against the part number, so the next request for BR-114 arrives with the history
attached. That is how Bid Desk handles context: it does not only see the current request,
it sees what happened the last time this part was bought.

## How we built it

- Atlassian Forge, Node 24 runtime, UI Kit 2 for the panel.
- Five `action` modules behind one `rovo:mcp` server and one `rovo:agent`, with
  `app.rovo` metadata so the tools stay discoverable after the January 2027 manifest
  requirement.
- Forge storage, three key shapes: the request per issue, quotes per issue, decisions
  per part number.
- Jira REST v3 for the comment, written as hand-built ADF (paragraphs and bullet lists
  only, so the comment cannot be rejected for a malformed table node).
- The evaluation is a pure module with no Forge imports. That is deliberate: the panel,
  the Rovo agent and Claude Code all call it, so they cannot drift apart. A Python port
  of the same logic runs outside Jira and reproduces every number in the video.

## Challenges we ran into

- **Missing numbers are not zero.** The first version treated an unstated tooling cost
  as $0, which made the least complete quote look cheapest. Landed cost is now `null`
  when any cost field is missing, and the quote drops to the bottom of the ranking with
  the missing fields named.
- **MOQ changes the quantity, not the price.** Comparing unit prices across different
  minimums is comparing different orders. The comparison had to be built on
  `max(requested, MOQ)` before any arithmetic, or every number downstream is wrong.
- **Ordering the table.** Sorting by landed cost puts a late quote at the top. The table
  is ordered by whether the quote can be approved, then by cost, which is the order a
  buyer reads in.
- **Preview constraints.** `rovo:mcp` tool exposure is off by default per site, and the
  Rovo agent is invisible where Rovo itself is off. That is why the panel and the MCP
  server are separate surfaces rather than one path.

## Accomplishments we are proud of

- The evaluation answers the question a buyer actually asks ("what do I do now?") rather
  than restating the quotes.
- One evaluator, three surfaces, no duplicated logic.
- It tells the truth about incomplete data instead of ranking a guess.
- The demo numbers are reproducible from the repository with one command.

## What we learned

Rovo's action model is a good fit for this problem because the unit of work is already a
Jira issue: the agent does not need a chat session to hold context, it needs a tool that
reads the issue's own data and returns a decision. The hard part of a purchasing agent is
not conversation, it is refusing to answer when the numbers are not there.

## What's next

- Read quotes from email and PDF attachments, with the parsed fields shown for
  confirmation before they are stored.
- Connect decisions to the Teamwork Graph so context includes Confluence pages and
  decisions from other teams, not only this app's log.
- Supplier scorecards from delivery history: promise date versus actual arrival.
- Marketplace listing once the ingest step is real.

## Built with

atlassian-forge, forge-ui-kit, rovo, mcp, jira-rest-api, nodejs, javascript, react

## Links

- Installation link for judges: [INSTALL LINK]
- Demo video (YouTube, public): [VIDEO LINK]
- Repository: [REPO LINK if public]

---

## Notes for the person submitting

- The form asks for a 5-minute video maximum; the script in `docs/demo-script.md` runs
  about 4 minutes.
- Select category **Apps for Specialized Industries** and both bonus prizes. The same
  submission can win one grand prize and one bonus prize.
- The installation link must be a production deploy, not a development tunnel
  (`forge deploy -e production` first).
