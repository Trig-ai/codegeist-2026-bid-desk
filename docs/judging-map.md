# Judging map

Codegeist 2026 scores every submission on five equally weighted criteria after a
pass/fail check that the project fits the theme and uses Forge. Bonus prizes have their
own eligibility conditions.

## Stage one — pass or fail

| Requirement | Where it is met |
| --- | --- |
| Built on Atlassian Forge | `manifest.yml`, Node 24 runtime, UI Kit 2 panel, Forge storage |
| Integrates at least one Atlassian product capability | Jira issue context and REST v3 comments; Rovo agent and MCP tools |
| Installable by a judge through an installation link | Production deploy plus distribution sharing; steps in `docs/setup.md` |
| Category selected | Apps for Specialized Industries (contract manufacturing purchasing) |

## Stage two — the five criteria

| Criterion | What the judges will see | Where |
| --- | --- | --- |
| **Technological Implementation** — genuine working implementation, not a shallow wrapper | A real calculation chain (MOQ-adjusted quantity, landed cost, promise date), null handling for missing costs, storage keyed by part number, three surfaces over one evaluator | `src/core/evaluate.js`, `src/actions.js` |
| **Design** — complete product experience, not a proof of concept | The panel answers "what do I do now", the comment carries the reasoning into the issue, the agent refuses to invent numbers | `src/ui/index.jsx`, `src/core/format.js` |
| **Potential Impact** — credible case for a real audience | The demo request is a real purchasing pattern: three quotes, one trap, a four-day slip and a 4.2% overage. The buyer is named, the cost of the mistake is in the video | `docs/submission-devpost.md`, demo 0:00–1:10 |
| **Innovation/Idea** | Reframing quote comparison as "what blocks the approval" rather than a price table; and refusing to rank an incomplete quote | `src/core/evaluate.js` verdict logic |
| **Presentation** — video shows it working end to end | Script covers panel, external MCP client, Rovo agent, comment, and the part-number history | `docs/demo-script.md` |

## Bonus prizes

| Bonus | Condition | Status |
| --- | --- | --- |
| Best Agents — Rovo/Assignable agents ($1,500 × 6) | Forge app with a `rovo:agent` module | Met: `rovo:agent` module with prompt, starters, five actions |
| Best app with Atlassian MCP ($1,500 × 6) | Forge app exposing tools through `rovo:mcp` | Met: one `rovo:mcp` module, five tools, `app.rovo` metadata included |
| Best apps with Teamwork Graph integration ($1,500 × 6) | Connects to or consumes the Teamwork Graph API | Not entered. The app uses its own decision log; claiming TWG would be false |
| Best Marketplace published app ($1,500 × 6) | Published to Marketplace or submitted for listing | Not entered in this version |

## Known weaknesses a judge may test

- The panel depends on the UI Kit build. If the build fails on the judge's machine, the
  agent and MCP tools still work but the table is gone. The submission says so.
- Rovo must be enabled on the judge's site for the agent to appear.
- MCP tool exposure is a per-site admin setting in Preview.
- There is no quote ingestion from email or PDF, so the app is a decision tool, not an
  intake tool. This is stated in the submission rather than hidden.
