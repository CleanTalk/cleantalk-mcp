// Live check against the CleanTalk cloud through the MCP server. Reads CLEANTALK_AUTH_KEY from the environment. Prints verdicts only, never the key.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
if (!process.env.CLEANTALK_AUTH_KEY) { console.log("no key"); process.exit(0); }
const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/cli.js"], env: process.env });
const client = new Client({ name: "live", version: "0" });
await client.connect(transport);
const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); console.log(name, r.isError ? "ERROR " + r.content[0].text : JSON.stringify(r.structuredContent)); };
await call("check_message", { message: "buy cheap stuff https://bad.example", email: "stop_email@example.com", ip: "91.121.5.5", submit_time_seconds: 1, js_enabled: false });
await call("check_message", { message: "Hello, I would like to ask about your opening hours this week.", email: "jane.doe.1984@gmail.com", ip: "24.16.5.10", name: "Jane", submit_time_seconds: 25, js_enabled: true });
await call("check_newuser", { email: "stop_email@example.com", ip: "91.121.5.5" });
await call("check_bot", { ip: "91.121.5.5", page_url: "https://example.com/" });
await call("spam_check", { ips: ["91.121.5.5", "8.8.8.8"], emails: ["stop_email@example.com"] });
await call("email_check", { emails: ["stop_email@example.com", "nobody.xyz.12345@gmail.com"] });
await client.close();
