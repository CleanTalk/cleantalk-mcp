// Embed the CleanTalk MCP server in your own Node.js process (for example behind Streamable HTTP).
import { createServer } from "cleantalk-mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = createServer({ authKey: process.env.CLEANTALK_AUTH_KEY });
await server.connect(new StdioServerTransport());
