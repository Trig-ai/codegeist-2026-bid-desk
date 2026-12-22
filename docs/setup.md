# Setup

## Install Bid Desk on your Jira site

You need to be an admin of a Jira Cloud site.

1. Open the installation link: **[INSTALL LINK]**
2. Choose your site and Jira, review the permissions, and select **Get it now** or **Install**.
3. Open any Jira issue and add **Bid Desk** from the issue's app menu. Depending on your site it is under the **+** button or **Apps**.
4. Select **Load the sample request instead**.

You should see:

- Approve Atlas Metal at $9,380, which is $380 over the $9,000 budget (4.2%).
- Corvus, the lowest unit price, at $17,950, because it only sells 5,000 at a time.
- Braewood, three days late, with a note about a late delivery in September.

Then try these:

- **Add a quote** with a unit price and no freight. The total stays open and the missing field is named.
- **Post comparison**. A comment with the table and the reasons appears on the issue.
- **Record purchase request** on a new issue, to use your own numbers.

The sample is dated the day you load it, and the parts are needed 31 days later.

## Permissions

| Scope | Why |
| --- | --- |
| `read:jira-work` | Read the issue that the panel is open on |
| `write:jira-work` | Post the comparison as a comment |
| `storage:app` | Keep the request, the quotes and the decisions |

Bid Desk stores no user names or account IDs and sends nothing outside Atlassian.

## Rovo agent

On a site with Rovo turned on, open Rovo chat, choose **Bid Desk agent**, and ask "Which quote should we take for PROC-123, and why?" with your own issue key. The agent does not appear on sites where Rovo is off.

## MCP tools

Tools from Forge apps are off until a site admin turns them on.

1. In Atlassian Administration, open **Apps**, choose your site, then **Connected apps** and **Bid Desk**. Turn on the six tools.
2. Add `https://mcp.atlassian.com/forge/46ae4b7f-413d-4d68-9fdf-2adad58b5945` to your MCP client as a remote server and sign in.
3. Ask what is blocking the purchase request on your issue.

To try the same six tools without an Atlassian account, run `node tools/mcp-client.cjs`.

## Deploy your own copy

Use Node.js 22 or 24.

```
npm install
npm install -g @forge/cli
forge login
forge register bid-desk        # writes your app.id into manifest.yml
forge lint
forge deploy -e production
forge install --site <your-site>.atlassian.net --product Jira -e production
```

`forge logs -e production` shows errors from the panel and the actions.
