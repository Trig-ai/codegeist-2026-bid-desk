# Judging map

Codegeist 2026 scores in two stages: a pass/fail fit check, then five equally weighted
criteria (20% each). This file maps each one to something a judge can open, run or watch —
and says where the app is deliberately not claiming something.

## Stage one — pass or fail

| Requirement | Where it is met |
| --- | --- |
| Built on Atlassian Forge | `manifest.yml`: Jira issue panel, six `action` modules, `rovo:mcp`, `rovo:agent`, Node 24 runtime, Forge storage |
| Integrates an Atlassian product capability | Jira issue context, Jira REST v3 comments, Rovo agent, Atlassian MCP server |
| Installable through an installation link | Production deploy + Distribution sharing; steps in `docs/setup.md` §2–3 |
| Category | Apps for Specialized Industries (contract-manufacturing purchasing) |
| Install instructions for a judge | `docs/setup.md` §4–7, including the two admin switches |

## Stage two — the five criteria

| Criterion | What a judge sees | Where to check it |
| --- | --- | --- |
| **Technological Implementation** — a genuine implementation, not a shallow wrapper | A real calculation chain: MOQ-adjusted quantity → extended cost → landed cost → promise date → ranking → verdict. Missing cost fields are `null`, not zero. Six action handlers behind one storage layer, three surfaces over one evaluator, and a local Forge runtime that runs the same code. | `src/core/evaluate.js`, `src/actions.js`, `tests/`, `node tools/simulate.cjs` |
| **Design** — a complete product experience | The panel answers "what do I do now": ranked rows, a verdict with the exact overage, the reason a supplier is not the answer, the line that stops the cheaper-looking quote from winning, and a button that puts the decision on the issue. Empty state records a real request instead of only loading a demo. | `src/ui/index.jsx`, `docs/preview/panel.png` |
| **Potential Impact** — a credible case for a real audience | The demo request is an ordinary purchasing pattern: three quotes, one trap, one four-day slip, a 4.2% overage. The cost of the mistake is stated in dollars, and the history problem (same part, three months apart) is the reason the app stores decisions per part number. | `docs/submission-devpost.md`, `src/core/fixtures.json` |
| **Innovation/Idea** | Reframing quote comparison as "what blocks the approval" instead of a price table; refusing to rank an incomplete quote; carrying the decline reason into the next request for the same part. | `src/core/evaluate.js` verdict logic |
| **Presentation** — the video demonstrates it end to end | 2:40 video, no narration: the panel, the verdict, a real MCP session over stdio, and the comment that lands on the issue. Numbers in the video are produced by the code in the repository. | `docs/demo-script.md`, video link in the submission |

## Bonus prizes

| Bonus | Condition | Status |
| --- | --- | --- |
| Best Agents — Rovo/Assignable agents | Forge app with a `rovo:agent` module | **Entered.** One agent, six actions, prompt stored as a resource so it can be reviewed |
| Best app with Atlassian MCP | Forge app exposing tools through `rovo:mcp` | **Entered.** One MCP module, six tools, `app.rovo` metadata for the 5 Jan 2027 requirement |
| Best apps with Teamwork Graph integration | Connects to or consumes the Teamwork Graph API | **Not entered.** The app uses its own decision log; claiming TWG would be false |
| Best Marketplace published app | Published or submitted for Marketplace listing | **Not entered.** No listing in this version |

## Known weaknesses a judge may test

- If Rovo is off on the site, the agent is not visible. The panel and MCP tools still work.
- MCP external exposure is off by default and needs a site admin (Preview behaviour). The
  video and `docs/setup.md` show the switch rather than hiding it.
- There is no quote intake from email or PDF. The app is a decision tool, not an intake
  tool, and the submission says so.
- One currency per request.
- The panel's screenshots in `docs/preview/` are painted from the ForgeDoc the component
  renders locally, because a screenshot of a live Jira site needs a deploy. The paint is
  an approximation of the Atlassian design system; the component is the real one.
