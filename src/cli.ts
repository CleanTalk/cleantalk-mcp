#!/usr/bin/env node
/**
 * cleantalk-mcp: stdio entry point.
 *   CLEANTALK_AUTH_KEY=... npx cleantalk-mcp
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer, optionsFromEnv, SERVER_VERSION } from "./index.js";

const arg = process.argv[2];
if (arg === "--version" || arg === "-v") {
  console.log(SERVER_VERSION);
  process.exit(0);
}
if (arg === "--help" || arg === "-h") {
  console.log(`cleantalk-mcp ${SERVER_VERSION}: CleanTalk Anti-Spam MCP server (stdio).

Environment:
  CLEANTALK_AUTH_KEY           Anti-Spam access key (required). https://cleantalk.org/my
  CLEANTALK_DATABASE_API_KEY   Database API key for email_check / spam_check (optional)
  CLEANTALK_TIMEOUT_MS         Request timeout in ms, default 8000
  CLEANTALK_DATABASE_SESSION_LIMIT  Max spam_check/email_check records per process, default 10000 (0 = off)

Tools: check_message, check_newuser, check_bot, spam_check, email_check
Docs:  https://github.com/CleanTalk/cleantalk-mcp`);
  process.exit(0);
}

let options;
try {
  options = optionsFromEnv();
} catch (err) {
  console.error(`cleantalk-mcp: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
if (!options.authKey) {
  console.error("cleantalk-mcp: CLEANTALK_AUTH_KEY is not set. Tools will return an error until the key is configured. Get one at https://cleantalk.org/register?platform=api");
}

const server = createServer(options);
const transport = new StdioServerTransport();
await server.connect(transport);
