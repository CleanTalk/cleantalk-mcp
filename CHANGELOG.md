# Changelog

## 0.1.2 - 2026-12-08

Hardening after internal code review. No tool or schema changes.

- Database API: `auth_key` and `method_name` are sent in the POST body, not in the URL (keeps keys out of proxy and APM logs).
- IP fields validate a real IPv4/IPv6 address; comma-joined lists are rejected, so the 100-records limit cannot be bypassed.
- `CLEANTALK_ENDPOINT` / `CLEANTALK_DATABASE_ENDPOINT` must be https (http only for localhost); otherwise the server refuses to start.
- `CLEANTALK_TIMEOUT_MS` that is not a positive integer falls back to 8000 with a warning instead of aborting every request.
- Version is read from package.json (`--version`, MCP server info, agent string are always in sync).
- `reason` / `codes` in results are never undefined.
- New `CLEANTALK_DATABASE_SESSION_LIMIT` (default 10000 records per server process) caps spam_check / email_check usage against the paid quota.

## 0.1.1 - 2026-12-07

- Registry name is now `io.github.CleanTalk/cleantalk-mcp` (GitHub organization login is case-sensitive in the MCP Registry). No code changes.

## 0.1.0 - 2026-12-02

First release.

- Tools: check_message, check_newuser, check_bot (Anti-Spam API), spam_check, email_check (Database API).
- stdio transport, works with Claude Desktop, Claude Code, Cursor, Windsurf, VS Code, ChatGPT developer mode, n8n MCP Client and any MCP client.
- Keys via environment variables, never written to logs.
