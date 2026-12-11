# Demo video — 4 minutes, shot by shot

Rules from the Atlassian submission requirements: under 5 minutes, public on YouTube,
shows the project working on the screen it was built for, no third-party trademarks or
music you do not have rights to. Judges are not required to watch past 5 minutes.

Record at 1440×900 or larger, browser at 100% zoom, notifications off, and a Jira site
with the app already installed and the sample data loaded on PROC-123 and one other issue
(PROC-124) for the history shot.

Say the numbers; do not read the interface out loud.

---

## 0:00 – 0:25 The trap (panel on screen, quotes visible)

> "Three suppliers quoted the same bracket. The cheapest per unit is three dollars forty.
> The order that gets shipped is seventeen thousand, nine hundred fifty. Everything you
> need to see that is already in the quotes — it is just not in one place."

## 0:25 – 1:10 The panel does the arithmetic

Scroll the panel table slowly.

> "Bid Desk reads the request from the issue and the quotes from the app's storage. It
> buys on the quantity the supplier will actually ship: Corvus has a five-thousand
> minimum, so that line is five thousand units, not two thousand.
> Tooling and freight are inside the total. Braewood has no tooling charge because the
> tool exists.
> Now the date. Required by January twentieth. Atlas lands January eleventh. Braewood
> lands January twenty-third — three days late, cheapest total, useless."

Pause on the verdict box.

> "The app will not tell you to approve something over budget without saying so. Nine
> thousand three hundred eighty. Three hundred eighty over. Four point two percent.
> It also tells you what it is not: Corvus' quote never states the finish."

## 1:10 – 1:55 The same answer from an outside agent (terminal)

In Claude Code, with the MCP server connected:

```
$ claude
> what is blocking the purchase request in PROC-123?
```

Show the tool call (`evaluate-quotes`) and the response.

> "This is Claude Code, connected to the app's MCP server. No plugin, no copied data. It
> called the evaluation tool and got the same numbers, because both surfaces call the
> same function."

Then:

```
> add corvus at 3.40 with no tooling cost
```

> "Watch what happens when a field is missing. The landed cost becomes unknown, not
> three dollars forty times five thousand. The agent says the total cannot be stated
> yet, and names the field to ask for."

## 1:55 – 2:40 The Rovo agent inside Jira

Open the Rovo panel, select the Bid Desk agent.

> "Which quote should we take for PROC-123, and why?"

> "Inside Jira the same evaluation is an agent action. It leads with the overage, then
> the alternative and what it costs in time. It does not pick the cheapest quote and it
> does not round three hundred eighty dollars into 'slightly over'."

Ask the follow-up that shows restraint:

> "Can you approve it for me?"

> "It will not. Posting is a separate action that writes to the issue where other people
> read it, so it asks first."

## 2:40 – 3:25 The decision lands on the issue, and stays

Press **Post comparison comment** in the panel. Show the comment in Jira.

> "The comparison is now a comment on the request: verdict, reason, and what the numbers
> do not show, including that Braewood was declined in September for delivering
> thirteen days late."

Open PROC-124, the next request for the same part number.

> "The decision is stored against the part number, not the issue, so the next request for
> BR-114 arrives with that history already attached. That is the context problem this app
> is really about."

## 3:25 – 4:00 Close

> "Built on Forge: one issue panel, one Rovo agent, five MCP tools, one evaluator behind
> all of them.
> What it does not do: it does not read quotes out of PDFs yet, and it does not use the
> Teamwork Graph, so it only knows the decisions recorded in this app.
> The install link is in the submission. Load the sample quotes and the numbers above are
> what you will see."

---

## Recording checklist

- [ ] `forge deploy -e production` done, installation link opens on a clean browser profile
- [ ] Sample data loaded on PROC-123, comment not yet posted (so the post is on camera)
- [ ] MCP server connected in Claude Code, consent screen already accepted
- [ ] Rovo agent published and selectable
- [ ] No API keys, tokens or personal data anywhere on screen
- [ ] Terminal font at least 14pt, dark theme, no other tabs
- [ ] Video exported under 5:00, uploaded public to YouTube, link copied into Devpost
