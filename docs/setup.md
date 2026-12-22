# Setup

## Install Bid Desk on your Jira site

You need to be an admin of a Jira Cloud site.

1. Open the [installation link](https://developer.atlassian.com/console/install/46ae4b7f-413d-4d68-9fdf-2adad58b5945?signature=AYABeJgsZd1oOLdiufw2ukJOCrkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBA6hTAYU5coIP0SeZtBdmtgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9by7QFoYYCUwFL2AIBEIA78AmzTKrT6SIrPOFASwI3YGIl2HRF7tHUb%2BpoVWLOJXDAhw%2FjSpaiBn%2F5TttzNbo%2BknyKm1EH6D%2BJYnAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF%2FzNh4l902j9EvVU%2FHSt%2BtAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMjgB3HJ5iwC4g9IO6AgEQgDv9YC7VnQpjzj9z9EojMxVWbIRGG0rcw1w4rLbikICsmYIxz56CkLuQkNQeETFC1eHMEcVPK3me8wP9ZwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZwyCrO%2FnTRVesS9GOKne20AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzY7qn%2FlzDIwuC%2FGH8CARCAO66LhDYNcbbBLkTr6XrRjI47t4zfrhYC9J6pNswoG4a7iOi7rGTawU9T%2BkoXZacst2j2xBguymil%2FLjVAgAAAAAMAAAQAAAAAAAAAAAAAAAAANABI8h18Sulk0glEiuIjGr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLvQ8Z0Q18lvhvRy3n1Q7%2BnGdrN5KgbV%2BTaonVqW2FjDuwgzS4RDz9CJ31Qhvr%2Fq569aJrhF3Kxfnu1VvDk%2BRy%2Fq68%3D&product=jira).
2. Choose your site, review the permissions, and install.
3. Open any Jira issue. Select the apps button at the top of the issue (four small squares) and choose **Bid Desk**.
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
