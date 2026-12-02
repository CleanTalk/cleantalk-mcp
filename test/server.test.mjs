// Unit tests: start the MCP server over stdio against a local mock of the CleanTalk APIs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer as createHttp } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

let http, baseUrl, client, transport;
const seen = [];

before(async () => {
  http = createHttp((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url, "http://x");
      seen.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body });
      res.setHeader("Content-Type", "application/json");
      if (url.pathname === "/api2.0") {
        const j = JSON.parse(body);
        if (j.method_name === "check_bot") return res.end(JSON.stringify({ allow: 0, bot_expectation: 0.9, comment: "bot" }));
        const spam = /buy cheap/i.test(j.message ?? "") || j.sender_email === "stop_email@example.com";
        return res.end(JSON.stringify({ allow: spam ? 0 : 1, codes: spam ? "DENIED BL" : "ALLOWED", comment: spam ? "*** Forbidden ***" : "ok", id: "req123", stop_queue: spam ? 1 : 0, inactive: 0, account_status: 1 }));
      }
      if (url.pathname === "/db") {
        const p = new URLSearchParams(body);
        if (url.searchParams.get("method_name") === "email_check") {
          const out = {};
          for (const e of p.get("emails").split(",")) out[e] = { result: e.startsWith("stop_") ? "EXISTS" : "NOT_EXISTS" };
          return res.end(JSON.stringify({ data: out }));
        }
        const out = {};
        for (const r of p.get("records").split(",")) out[r] = { spam_rate: 1, frequency: 7, appears: 1 };
        return res.end(JSON.stringify({ data: out }));
      }
      res.statusCode = 404;
      res.end("{}");
    });
  });
  await new Promise((r) => http.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${http.address().port}`;
  transport = new StdioClientTransport({
    command: process.execPath,
    args: ["dist/cli.js"],
    env: { ...process.env, CLEANTALK_AUTH_KEY: "testkey", CLEANTALK_ENDPOINT: `${baseUrl}/api2.0`, CLEANTALK_DATABASE_ENDPOINT: `${baseUrl}/db` },
  });
  client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
});

after(async () => {
  await client.close();
  http.close();
});

test("lists five tools", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["check_bot", "check_message", "check_newuser", "email_check", "spam_check"]);
  for (const t of tools) assert.ok(t.description.length > 40, `${t.name} has a description`);
});

test("check_message flags spam and passes sender fields", async () => {
  const r = await client.callTool({ name: "check_message", arguments: { message: "buy cheap stuff", email: "stop_email@example.com", ip: "1.2.3.4", user_agent: "UA", referrer: "https://site/", submit_time_seconds: 1, js_enabled: false } });
  assert.equal(r.isError, undefined);
  assert.equal(r.structuredContent.isSpam, true);
  assert.deepEqual(r.structuredContent.codes, ["DENIED", "BL"]);
  assert.equal(r.structuredContent.requestId, "req123");
  const last = JSON.parse(seen.at(-1).body);
  assert.equal(last.method_name, "check_message");
  assert.equal(last.auth_key, "testkey");
  assert.equal(last.sender_ip, "1.2.3.4");
  assert.equal(last.sender_info.USER_AGENT, "UA");
  assert.equal(last.submit_time, 1);
  assert.equal(last.js_on, 0);
  assert.match(last.agent, /^mcp-cleantalk-/);
});

test("check_message allows a normal message", async () => {
  const r = await client.callTool({ name: "check_message", arguments: { message: "Hello, what are your opening hours?", email: "jane@example.org" } });
  assert.equal(r.structuredContent.isSpam, false);
});

test("check_newuser needs email or ip", async () => {
  const r = await client.callTool({ name: "check_newuser", arguments: { name: "Bob" } });
  assert.equal(r.isError, true);
  const ok = await client.callTool({ name: "check_newuser", arguments: { email: "stop_email@example.com" } });
  assert.equal(ok.structuredContent.isSpam, true);
  assert.equal(JSON.parse(seen.at(-1).body).method_name, "check_newuser");
});

test("check_bot returns bot expectation", async () => {
  const r = await client.callTool({ name: "check_bot", arguments: { ip: "5.6.7.8", page_url: "https://site/" } });
  assert.equal(r.structuredContent.isBot, true);
  assert.equal(r.structuredContent.botExpectation, 0.9);
});

test("spam_check posts records and key as query", async () => {
  const r = await client.callTool({ name: "spam_check", arguments: { ips: ["1.1.1.1"], emails: ["a@b.co"] } });
  assert.equal(r.isError, undefined);
  assert.equal(r.structuredContent.records["1.1.1.1"].spam_rate, 1);
  const last = seen.at(-1);
  assert.equal(last.query.method_name, "spam_check");
  assert.equal(last.query.auth_key, "testkey");
  assert.equal(new URLSearchParams(last.body).get("records"), "1.1.1.1,a@b.co");
});

test("spam_check rejects empty input and invalid email", async () => {
  const r = await client.callTool({ name: "spam_check", arguments: {} });
  assert.equal(r.isError, true);
  const bad = await client.callTool({ name: "spam_check", arguments: { emails: ["not-an-email"] } });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /email/i);
});

test("email_check returns per-address results", async () => {
  const r = await client.callTool({ name: "email_check", arguments: { emails: ["stop_email@example.com", "nobody@example.org"] } });
  assert.equal(r.structuredContent.emails["stop_email@example.com"].result, "EXISTS");
  assert.equal(r.structuredContent.emails["nobody@example.org"].result, "NOT_EXISTS");
});

test("tools report a clear error when the key is missing", async () => {
  const t = new StdioClientTransport({ command: process.execPath, args: ["dist/cli.js"], env: { PATH: process.env.PATH }, stderr: "pipe" });
  const c = new Client({ name: "nokey", version: "0" });
  await c.connect(t);
  const r = await c.callTool({ name: "check_message", arguments: { message: "hi" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /CLEANTALK_AUTH_KEY/);
  await c.close();
});
