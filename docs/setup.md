# Setup, deploy, and what a judge has to click

Two different audiences: the developer deploying the app, and the judge installing it.

## 1. What you need

- Node.js 22 or 24 on the machine that deploys (Forge CLI supports those; the app's own
  tests run on any Node 20+).
- A free Atlassian Cloud developer account: https://developer.atlassian.com/cloud/
- A Jira site you administer, e.g. `your-site.atlassian.net`.
- Forge CLI: `npm install -g @forge/cli`

## 2. Deploy

```
npm install                 # app dependencies, also used by the tests
forge login                 # your Atlassian account
forge register bid-desk     # registers the app and writes the real app.id into manifest.yml
forge deploy -e production
forge install --upgrade --site <your-site>.atlassian.net --product Jira
```

`manifest.yml` ships with `app.id: ari:cloud:ecosystem::app/00000000-...`. `forge register`
replaces it; a placeholder cannot deploy.

Check the deploy before sharing anything:

```
npm test                    # 72 tests, no account needed
forge lint                  # needs the login above
forge logs -e production    # after the first panel load, to see resolver errors
```

## 3. Share it with the judges

Developer console (https://developer.atlassian.com/console/myapps/) → your app →
**Distribution → Sharing** → enable. The console then gives you the installation link that
goes into the Devpost submission. The install link is a production link, not a tunnel.

## 4. Load the sample request (30 seconds, for the demo)

1. Open or create a Jira issue in the project you use for purchasing, e.g. `PROC-123`.
2. Open the issue panel and press **Load the sample request instead**.
3. The panel fills with the recorded scenario: three quotes, one trap, one decline.

The sample dates are built from the day it is loaded, so the story is the same whenever
the panel is opened: quotes arrive today, the line needs the parts 31 days from now, and a
supplier whose lead time is 34 days misses that date by three days.

To try the real path instead, press **Record purchase request**, fill in quantity, budget
and the required-by date, then **Add a quote** for each supplier. Leave a field blank if
the supplier did not state it; the app will report the total as unknown rather than guess.

## 5. Enable the MCP tools (for the Best app with Atlassian MCP bonus)

External MCP exposure is off by default, per installation.

1. A site admin opens Atlassian Administration → **Apps** → your site →
   **Connected apps** → **Bid Desk** (the app that declares `rovo:mcp`) → turn on the six
   tools.
2. The endpoint is
   `https://mcp.atlassian.com/forge/<the UUID part of app.id>`.
3. In the MCP client (Claude Code, or any remote MCP client), add that URL as a remote MCP
   server. The client opens an OAuth 2.1 consent screen; pick the site where the app is
   installed and approve.
4. Ask: "What is blocking the purchase request in PROC-123?" The client calls
   `evaluate-quotes` and answers with the same numbers the panel shows.

Without an Atlassian account you can still exercise the same six tools over stdio:

```
node tools/mcp-server.cjs      # server
node tools/mcp-client.cjs      # a scripted client session
```

## 6. Enable the Rovo agent (for the Best Agents bonus)

The `rovo:agent` module is deployed with the app. On a site where Rovo is enabled, open the
Rovo chat panel in Jira, choose **Bid Desk agent**, and ask "Which quote should we take for
PROC-123, and why?". Where Rovo is off for the site, the agent does not appear; the panel
and the MCP tools still work.

## 7. Judge checklist

- [ ] Installation link opens and installs on a Jira site
- [ ] Panel appears on an issue; **Load the sample request instead** fills it
- [ ] The verdict reads: approve Atlas Metal at $9,380, $380 over the $9,000 budget (4.2%)
- [ ] **Post comparison** writes a formatted comment to the issue
- [ ] The comment is recorded against part number BR-114, so a second request for the same
      part shows the history
- [ ] MCP tools answer `evaluate-quotes` with the same numbers (section 5)
