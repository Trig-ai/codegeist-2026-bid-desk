# Setup

Everything here runs on the machine that will deploy the app, with Node.js 22 or newer
and a free Atlassian developer account.

## What you need

- Node.js 22+
- `npm install -g @forge/cli`
- An Atlassian account
- A Jira Cloud site where you can install apps (a free developer site is enough:
  https://developer.atlassian.com/platform/forge/developer-sites/)

## Create the scaffold, then copy this source in

The Forge CLI generates the build configuration the UI Kit needs. Start from its
template so the bundler, `package.json` scripts and app id are correct, then replace the
template's source with this repository's files.

```
forge create
# 1. name the app: bid-desk
# 2. choose: UI Kit
# 3. choose: Jira
```

```
cd bid-desk
cp <this repo>/manifest.yml .
cp -r <this repo>/src .
npm install @forge/resolver @forge/api @forge/bridge @forge/react react
```

Open `manifest.yml` and replace `app.id` with the id the scaffold generated. If you did
not keep it, `forge register` in the app directory prints one.

## Check it before deploying

```
forge lint
forge deploy -e development
forge install --upgrade --site <your-site>.atlassian.net --product Jira
```

Open a Jira issue in any project. The Bid Desk panel appears in the issue view sidebar.
Press "Load sample quotes" to write the demo request and three quotes into Forge
storage for that issue, then read the comparison.

## Ship to production and share with judges

Sharing links install the production environment, so deploy there before creating one.

```
forge deploy -e production
forge install --upgrade --site <your-site>.atlassian.net --product Jira
```

Then in the developer console (https://developer.atlassian.com/console/myapps/):

1. Open the app → Distribution → Sharing → Enable sharing.
2. Copy the installation link. That link is what goes in the Devpost submission.

The judge opens the link, installs the app on their own site, opens any Jira issue and
sees the panel. The demo data is written per issue, so their site is unaffected until
they press the button.

## Turn on the MCP tools

The `rovo:mcp` module is Preview. Tools reach external clients like Claude Code only
after a site admin enables them.

1. Atlassian Administration → Apps → Sites → your site → Connected apps.
2. Select the Bid Desk app, open its details, enable the tools.
3. Copy the app id from `manifest.yml` (`app.id` → the UUID after `ari:cloud:ecosystem::app/`).
4. Add the endpoint to your MCP client:

```
claude mcp add --transport http biddesk https://mcp.atlassian.com/forge/<appId>
```

5. In Claude Code, run `/mcp`, complete the OAuth consent for the site, and the five
   Bid Desk tools appear.

Rovo agents inside the site do not need this step: `rovo:agent` and the actions are
available in Rovo Studio as soon as the app is installed, provided Rovo is on for that
site.

## Minimum scope for a judge to see the app work

If an earlier step fails, the submission still stands on the parts that do not depend
on a build:

- The agent and the five actions live in the manifest. A judge with Rovo can call them
  without the UI.
- `tools/simulate.py` reproduces every number in the video from the same fixture file.
- The panel is the only piece that needs the UI Kit build.

## Permissions the app asks for

- `read:jira-work` — read the issue the panel runs on
- `write:jira-work` — post the comparison comment
- `storage:app` — keep the request, quotes and past decisions

No external network calls, no third-party services.
