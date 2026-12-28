# CleanTalk MCP server

<!-- mcp-name: io.github.CleanTalk/cleantalk-mcp -->

[![npm](https://img.shields.io/npm/v/cleantalk-mcp)](https://www.npmjs.com/package/cleantalk-mcp)
[![CI](https://github.com/CleanTalk/cleantalk-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/CleanTalk/cleantalk-mcp/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/cleantalk-mcp)](./LICENSE)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.CleanTalk%2Fcleantalk--mcp-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=cleantalk)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_server-0098FF?logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect/mcp/install?name=cleantalk&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22cleantalk-mcp%22%5D%2C%22env%22%3A%7B%22CLEANTALK_AUTH_KEY%22%3A%22%24%7Binput%3Acleantalk_key%7D%22%7D%7D&inputs=%5B%7B%22id%22%3A%22cleantalk_key%22%2C%22type%22%3A%22promptString%22%2C%22description%22%3A%22CleanTalk%20Anti-Spam%20access%20key%22%2C%22password%22%3Atrue%7D%5D)
[![Add to Cursor](https://img.shields.io/badge/Cursor-Add_server-000000?logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=cleantalk&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImNsZWFudGFsay1tY3AiXSwiZW52Ijp7IkNMRUFOVEFMS19BVVRIX0tFWSI6IllPVVJfQU5USV9TUEFNX0FDQ0VTU19LRVkifX0=)

<a href="https://glama.ai/mcp/servers/CleanTalk/cleantalk-mcp"><img width="380" height="200" src="https://glama.ai/mcp/servers/CleanTalk/cleantalk-mcp/badge" alt="CleanTalk MCP server" /></a>
[![M8ven Score](https://m8ven.ai/badge/mcp/cleantalk-cleantalk-mcp-mfw6hd?v=b9721157e856a66f90a7490328d51c00)](https://m8ven.ai/mcp/cleantalk-cleantalk-mcp-mfw6hd?s=readme)

Let your AI agent check comments, contact forms, sign-ups, emails and IP addresses for spam.
`cleantalk-mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server for the [CleanTalk](https://cleantalk.org/anti-spam-api?utm_source=github&utm_medium=readme&utm_campaign=cleantalk-mcp) cloud: a blocklist built from spam activity on 1,000,000+ websites, email and IP reputation, mailbox verification and behaviour-based bot detection. No CAPTCHA for visitors.

Works with Claude Desktop, Claude Code, Cursor, Windsurf, VS Code Copilot, ChatGPT (developer mode), n8n MCP Client, Lovable, v0 and any other MCP client.

## Tools

| Tool | What it answers | Needs |
|---|---|---|
| `check_message` | Is this comment, review, contact form or chat message spam? Text + sender email/IP. | Anti-Spam key |
| `check_newuser` | Is this sign-up, subscription, order or vote spam? Email and/or IP, no text. | Anti-Spam key |
| `check_bot` | Is this visitor (IP) a bot right now? Returns a 0 to 1 bot probability. | Anti-Spam key |
| `spam_check` | Reputation of up to 100 IPs or emails: spam rate, frequency, network type, disposable email. Read-only. | Block Lists key |
| `email_check` | Do these email addresses really exist? EXISTS / NOT_EXISTS per address. Read-only. | Block Lists key |

`check_message` and `check_newuser` return `isSpam`, `isObviousSpam`, `reason`, `codes` (for example `DENIED BL`, `EMAIL_NOT_EXISTS`, `FAST_SUBMIT`, `STOP_LIST`) and `requestId`, which you can look up in the [CleanTalk dashboard](https://cleantalk.org/my).

## Keys

- **Anti-Spam access key** for `check_message`, `check_newuser`, `check_bot`: [register](https://cleantalk.org/register?platform=api&utm_source=github&utm_medium=readme&utm_campaign=cleantalk-mcp) (free trial, then from $12/year per site), then copy the key from cleantalk.org/my > Services.
- **Block Lists (Database API) key** for `spam_check` and `email_check`: cleantalk.org/my?product_id=2, package from $11/month for 50,000 checks. Optional. Without it the two lookup tools return a clear error, the other three keep working.

## Quick start

### Claude Desktop

Add to `claude_desktop_config.json` (Settings > Developer > Edit Config):

```json
{
  "mcpServers": {
    "cleantalk": {
      "command": "npx",
      "args": ["-y", "cleantalk-mcp"],
      "env": { "CLEANTALK_AUTH_KEY": "your-access-key" }
    }
  }
}
```

### Claude Code

```bash
claude mcp add cleantalk -e CLEANTALK_AUTH_KEY=your-access-key -- npx -y cleantalk-mcp
```

### Cursor / Windsurf

`.cursor/mcp.json` (or `~/.codeium/windsurf/mcp_config.json`):

```json
{
  "mcpServers": {
    "cleantalk": {
      "command": "npx",
      "args": ["-y", "cleantalk-mcp"],
      "env": { "CLEANTALK_AUTH_KEY": "your-access-key" }
    }
  }
}
```

### VS Code (Copilot agent mode)

See [examples/vscode-mcp.json](./examples/vscode-mcp.json): the same command with the key asked at first use.

### Any other client

Run `npx -y cleantalk-mcp` as a stdio server with the `CLEANTALK_AUTH_KEY` environment variable. Optional variables: `CLEANTALK_DATABASE_API_KEY`, `CLEANTALK_TIMEOUT_MS` (default 8000), `CLEANTALK_DATABASE_SESSION_LIMIT` (max spam_check/email_check records per server process, default 10000, 0 = no limit; protects the paid Database API quota from agent loops). Endpoint overrides (`CLEANTALK_ENDPOINT`, `CLEANTALK_DATABASE_ENDPOINT`) must be https, plain http is accepted only for localhost.

## Example prompts

- "Check whether this contact form submission is spam: email ..., IP ..., message ..."
- "Here are 40 new sign-ups from last night as a CSV. Which emails look fake or blocklisted?"
- "Verify that these 15 lead emails exist before I import them into the CRM."
- "The visitor 203.0.113.5 keeps hitting the pricing page. Is it a bot?"
- "Review the comments in the moderation queue and tell me which ones to delete."

## MCP or direct API?

This server is for AI agents and the people working with them: cleaning a lead list, auditing sign-ups, moderating a queue with an assistant, prototyping an anti-spam flow in minutes. For production protection of a live form call CleanTalk directly from the form handler: the [cleantalk-antispam](https://www.npmjs.com/package/cleantalk-antispam) SDK, the [REST API](https://cleantalk.org/help/api-main) or a [CMS plugin](https://cleantalk.org/help/install). A direct call is faster, deterministic and costs one API request; a check through an agent adds an LLM round-trip to every submission.

## Programmatic use

```js
import { createServer } from "cleantalk-mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = createServer({ authKey: process.env.CLEANTALK_AUTH_KEY });
await server.connect(new StdioServerTransport());
```

`createServer(options)` returns a `McpServer` from `@modelcontextprotocol/sdk`, so you can mount it behind Streamable HTTP in your own service.

## Try it online

The server is listed on [Glama](https://glama.ai/mcp/servers/CleanTalk/cleantalk-mcp): browse the five tools and their schemas, check the quality score, and run the server against your key in the [MCP Inspector](https://glama.ai/mcp/inspector) before installing anything.

## Development

```bash
npm install
npm test                       # unit tests against a local mock of the CleanTalk APIs
CLEANTALK_AUTH_KEY=... npm run test:live   # real calls to the CleanTalk cloud
npm run inspect                # MCP Inspector UI
```

## Related

- [CleanTalk for AI agents and developers](https://cleantalk.org/ai-agents): every CleanTalk tool an agent can use on one page: this MCP server, Node.js and PHP SDKs, templates for v0, Lovable and Supabase, Zapier and n8n, direct API.
- [cleantalk-antispam](https://www.npmjs.com/package/cleantalk-antispam): the Node.js / TypeScript SDK this server is built on.
- [cleantalk-bot-detector](https://www.npmjs.com/package/cleantalk-bot-detector): browser script that issues the `event_token` for behaviour-based checks.
- [n8n-nodes-cleantalk](https://www.npmjs.com/package/n8n-nodes-cleantalk): CleanTalk node for n8n.
- [Anti-Spam API reference](https://cleantalk.org/help/api-main), [Spam Check API](https://cleantalk.org/help/api-spam-check), [Email Check API](https://cleantalk.org/help/api-email-check).

## Privacy

The server sends only the fields you pass (message text, email, IP, user agent) to the CleanTalk cloud over HTTPS. Keys are read from environment variables and never logged. `check_message` and `check_newuser` requests are stored in your CleanTalk dashboard for 7 days (45 days on request) for review; `spam_check` and `email_check` are lookups and are not stored.

## License

MIT, CleanTalk Inc.

## Related

- [php-anticrawler](https://github.com/CleanTalk/php-anticrawler) - PHP library that blocks AI crawlers (GPTBot, ClaudeBot), scrapers and bad bots on the server side, no captcha.
