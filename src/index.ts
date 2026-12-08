/**
 * CleanTalk MCP server.
 *
 * Gives AI agents (Claude, Cursor, ChatGPT, n8n, Lovable, v0 and any other
 * Model Context Protocol client) five tools backed by the CleanTalk cloud:
 *
 *  - check_message   spam verdict for a comment, review, contact form or chat message
 *  - check_newuser   spam verdict for a sign-up, subscription, order or poll
 *  - check_bot       is this visitor (IP) a bot right now
 *  - spam_check      IP and email reputation from the CleanTalk blocklist database
 *  - email_check     does this email address exist (mailbox verification)
 *
 * API reference: https://cleantalk.org/help/api-main
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createRequire } from "node:module";
import { CleanTalk, CleanTalkError } from "cleantalk-antispam";

export const SERVER_NAME = "cleantalk";
/** Single source of truth for the version: package.json. */
export const SERVER_VERSION: string = (createRequire(import.meta.url)("../package.json") as { version: string }).version;
/** agent / User-Agent sent to CleanTalk, same format as other CleanTalk integrations (no dots). */
export const AGENT = `mcp-cleantalk-${SERVER_VERSION.replace(/\./g, "")}`;
export const DEFAULT_DATABASE_ENDPOINT = "https://api.cleantalk.org/";
export const DEFAULT_TIMEOUT_MS = 8000;
/** Default cap on Database API records (spam_check + email_check) per server process. */
export const DEFAULT_DATABASE_SESSION_LIMIT = 10000;

export interface CleanTalkMcpOptions {
  /** Anti-Spam access key (cleantalk.org/my > Services > Access key). Used by check_message, check_newuser, check_bot, spam_check. */
  authKey?: string;
  /** Database API key (cleantalk.org/my?product_id=2, Block Lists package) for spam_check and email_check. Falls back to authKey, which works only if the account also has the Database API product. */
  databaseKey?: string;
  /** Override for the Anti-Spam API endpoint (tests, proxies). */
  endpoint?: string;
  /** Override for the Database API endpoint (tests, proxies). */
  databaseEndpoint?: string;
  /** Request timeout in milliseconds. Default 8000. */
  timeoutMs?: number;
  /** Max Database API records (spam_check + email_check) per server process, protects the paid quota from agent loops. 0 = no limit. Default 10000. */
  databaseSessionLimit?: number;
  /** Custom fetch implementation. */
  fetch?: typeof fetch;
}

/** Endpoint overrides must be https. Plain http is allowed only for loopback (local tests and proxies). */
export function validateEndpoint(name: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]" || url.hostname === "::1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error(`${name} must use https (got ${url.protocol}//${url.hostname}). Keys are only sent over TLS.`);
  }
  return value;
}

/** Positive integer from an env variable, or the fallback (with a warning on stderr) when the value is missing or invalid. */
function positiveIntFromEnv(name: string, value: string | undefined, fallback: number, allowZero = false): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < (allowZero ? 0 : 1)) {
    console.error(`cleantalk-mcp: ${name}="${value}" is not a ${allowZero ? "non-negative" : "positive"} integer, using default ${fallback}`);
    return fallback;
  }
  return n;
}

/** Read options from environment variables. Never logs the keys. Throws on an insecure endpoint override. */
export function optionsFromEnv(env: NodeJS.ProcessEnv = process.env): CleanTalkMcpOptions {
  return {
    authKey: env.CLEANTALK_AUTH_KEY || env.CLEANTALK_API_KEY || undefined,
    databaseKey: env.CLEANTALK_DATABASE_API_KEY || undefined,
    endpoint: validateEndpoint("CLEANTALK_ENDPOINT", env.CLEANTALK_ENDPOINT),
    databaseEndpoint: validateEndpoint("CLEANTALK_DATABASE_ENDPOINT", env.CLEANTALK_DATABASE_ENDPOINT),
    timeoutMs: positiveIntFromEnv("CLEANTALK_TIMEOUT_MS", env.CLEANTALK_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    databaseSessionLimit: positiveIntFromEnv("CLEANTALK_DATABASE_SESSION_LIMIT", env.CLEANTALK_DATABASE_SESSION_LIMIT, DEFAULT_DATABASE_SESSION_LIMIT, true),
  };
}

const INSTRUCTIONS = `CleanTalk checks user-generated input for spam and verifies emails and IPs against a blocklist built from 1,000,000+ protected websites.

When to call which tool:
- check_message: a visitor sent a comment, review, contact form, support ticket or chat message. Pass the text plus the sender's email and IP when known.
- check_newuser: a visitor registered, subscribed, placed an order or voted (no message text). Pass email and/or IP.
- check_bot: decide whether a visitor is a bot before showing content, decoding contacts or allowing an action. Pass the IP.
- spam_check: look up the reputation of up to 100 IPs or emails at once (spam activity, frequency, network type, disposable email) without recording a request in the CleanTalk dashboard.
- email_check: verify that an email address really exists (mailbox check) before sending mail or trusting a lead.

Results: "allow: 0" or "isSpam: true" means block or send to moderation. codes explain the reason (BL = blocklisted, EMAIL_NOT_EXISTS, FAST_SUBMIT, STOP_LIST, ...). Each check_message / check_newuser call is logged in the CleanTalk dashboard under the returned requestId, so do not call them for test data in bulk. spam_check and email_check are read-only lookups.`;

const ipSchema = z.string().trim().ip({ message: "Expected a single IPv4 or IPv6 address" }).describe("IP address of the visitor, IPv4 or IPv6");
const emailSchema = z.string().trim().email().max(254).describe("Email address of the visitor");

function text(obj: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(obj, null, 2) }], structuredContent: obj as Record<string, unknown> };
}

function errorResult(err: unknown) {
  const message = err instanceof CleanTalkError ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
  return { content: [{ type: "text" as const, text: `CleanTalk error. ${message}` }], isError: true };
}

/** Builds the MCP server. Does not connect a transport. */
export function createServer(options: CleanTalkMcpOptions = optionsFromEnv()): McpServer {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const sessionLimit = options.databaseSessionLimit ?? DEFAULT_DATABASE_SESSION_LIMIT;
  let databaseRecordsUsed = 0;

  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION, title: "CleanTalk Anti-Spam" }, { instructions: INSTRUCTIONS });

  const needAuthKey = (): CleanTalk => {
    if (!options.authKey) {
      throw new Error("CLEANTALK_AUTH_KEY is not set. Get a free access key at https://cleantalk.org/register?platform=api and pass it as the CLEANTALK_AUTH_KEY environment variable of the MCP server.");
    }
    return new CleanTalk({ apiKey: options.authKey, endpoint: options.endpoint, timeoutMs, fetch: fetchImpl, onError: "throw", agent: AGENT });
  };

  /** POST to the Database API. The key and method go in the body, never in the URL (URLs end up in proxy and APM logs). */
  const databaseCall = async (params: Record<string, string>, recordCount: number): Promise<unknown> => {
    const key = options.databaseKey ?? options.authKey;
    if (!key) {
      throw new Error("Set CLEANTALK_DATABASE_API_KEY (or CLEANTALK_AUTH_KEY) to use the CleanTalk Database API. Keys: https://cleantalk.org/my?product_id=2");
    }
    if (sessionLimit > 0 && databaseRecordsUsed + recordCount > sessionLimit) {
      throw new Error(`Database API session limit reached: ${databaseRecordsUsed} of ${sessionLimit} records already checked by this server process. Restart the MCP server or raise CLEANTALK_DATABASE_SESSION_LIMIT (0 = no limit).`);
    }
    const url = new URL(options.databaseEndpoint ?? DEFAULT_DATABASE_ENDPOINT);
    const body = new URLSearchParams({ auth_key: key });
    for (const [k, v] of Object.entries(params)) body.set(k, v);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      databaseRecordsUsed += recordCount;
      const res = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": AGENT }, body, signal: controller.signal });
      const raw = await res.text();
      let json: { data?: unknown; error_message?: string; error_no?: number } = {};
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(`HTTP ${res.status} from CleanTalk Database API, response is not JSON`);
      }
      if (json.error_message) {
        const hint = json.error_no === 6 && !options.databaseKey ? " spam_check and email_check need a Database API key (separate from the Anti-Spam access key). Get it at https://cleantalk.org/my?product_id=2 (Block Lists package) and pass it as CLEANTALK_DATABASE_API_KEY." : "";
        throw new Error(`${json.error_message} (error_no ${json.error_no ?? "?"}).${hint}`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} from CleanTalk Database API`);
      return json.data ?? json;
    } finally {
      clearTimeout(timer);
    }
  };

  const senderFields = {
    email: emailSchema.optional(),
    ip: ipSchema.optional(),
    name: z.string().max(255).optional().describe("Name or nickname the visitor entered"),
    user_agent: z.string().max(1024).optional().describe("User-Agent header of the visitor's browser"),
    referrer: z.string().max(2048).optional().describe("Referer header: the page the form was on"),
    event_token: z.string().max(128).optional().describe("Bot Detector event token (hidden field ct_bot_detector_event_token) if the page loads https://fd.cleantalk.org/ct-bot-detector-wrapper.js"),
    submit_time_seconds: z.number().int().min(0).max(86400).optional().describe("Seconds between page load and form submit, if known (humans take more than ~5 seconds)"),
    js_enabled: z.boolean().optional().describe("Whether JavaScript ran in the visitor's browser, if known"),
  };

  const verdictShape = {
    isSpam: z.boolean().describe("true = spam, block it or send to moderation"),
    isObviousSpam: z.boolean().describe("true = obvious spam, safe to drop without moderation"),
    reason: z.string(),
    codes: z.array(z.string()),
    requestId: z.string().optional().describe("Request id, searchable in the CleanTalk dashboard"),
  };

  const toSubmission = (a: { email?: string; ip?: string; name?: string; user_agent?: string; referrer?: string; event_token?: string; submit_time_seconds?: number; js_enabled?: boolean }) => ({
    email: a.email,
    ip: a.ip,
    name: a.name,
    eventToken: a.event_token,
    submitTimeSeconds: a.submit_time_seconds,
    jsEnabled: a.js_enabled,
    senderInfo: a.user_agent || a.referrer ? { USER_AGENT: a.user_agent, REFFERRER: a.referrer } : undefined,
  });

  server.registerTool(
    "check_message",
    {
      title: "Check a message for spam",
      description: "Spam verdict for a comment, review, contact form, support ticket or chat message. Checks the text (links, stop words, spam templates), the sender's email and IP against the CleanTalk blocklist and behaviour data. Returns isSpam, codes and the request id. Use check_newuser for forms without a message.",
      inputSchema: { message: z.string().min(1).max(50000).describe("The message text written by the visitor"), ...senderFields },
      outputSchema: verdictShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const v = await needAuthKey().checkMessage({ message: args.message, ...toSubmission(args) });
        return text({ isSpam: v.isSpam, isObviousSpam: v.isObviousSpam, reason: v.reason ?? "", codes: v.codes ?? [], requestId: v.requestId });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "check_newuser",
    {
      title: "Check a sign-up for spam",
      description: "Spam verdict for a registration, newsletter subscription, order, booking or poll vote: anything without a message text. Pass at least email or ip. Checks the sender against the CleanTalk blocklist, verifies the email domain and mailbox, and uses behaviour data when an event_token is given.",
      inputSchema: senderFields,
      outputSchema: verdictShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        if (!args.email && !args.ip) return errorResult(new Error("Pass at least email or ip"));
        const v = await needAuthKey().checkNewUser(toSubmission(args));
        return text({ isSpam: v.isSpam, isObviousSpam: v.isObviousSpam, reason: v.reason ?? "", codes: v.codes ?? [], requestId: v.requestId });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "check_bot",
    {
      title: "Is this visitor a bot",
      description: "Decide whether a visitor is a bot right now, by IP address and optional Bot Detector event token. Returns isBot and botExpectation (0 to 1). Use it before showing contacts, granting access or counting a visit.",
      inputSchema: {
        ip: ipSchema,
        event_token: z.string().max(128).optional().describe("Bot Detector event token from the visitor's page, if available"),
        page_url: z.string().max(2048).optional().describe("URL of the page the visitor opened"),
        user_agent: z.string().max(1024).optional(),
        referrer: z.string().max(2048).optional(),
      },
      outputSchema: { isBot: z.boolean(), botExpectation: z.number().describe("Bot probability, 0 to 1"), reason: z.string() },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const v = await needAuthKey().checkBot({ ip: args.ip, eventToken: args.event_token, pageUrl: args.page_url, senderInfo: args.user_agent || args.referrer ? { USER_AGENT: args.user_agent, REFFERRER: args.referrer } : undefined });
        return text({ isBot: v.isBot, botExpectation: v.botExpectation, reason: v.reason ?? "" });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "spam_check",
    {
      title: "IP and email reputation lookup",
      description: "Look up up to 100 IP addresses and/or email addresses in the CleanTalk blocklist database (built from spam activity on 1,000,000+ websites). For each record returns spam_rate (0 or 1), frequency (how many sites saw spam from it), appears (1 = currently in the blocklist), network_type, country, disposable_email, exists, dates. Read-only, nothing is logged in the dashboard. Good for lead lists, user audits and allowlist decisions.",
      inputSchema: {
        ips: z.array(ipSchema).max(100).optional().describe("IP addresses to check"),
        emails: z.array(emailSchema).max(100).optional().describe("Email addresses to check"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const records = [...(args.ips ?? []), ...(args.emails ?? [])];
        if (records.length === 0) return errorResult(new Error("Pass at least one IP or email"));
        if (records.length > 100) return errorResult(new Error("Maximum 100 records per call"));
        const data = await databaseCall({ method_name: "spam_check", records: records.join(",") }, records.length);
        return text({ records: data });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "email_check",
    {
      title: "Verify email addresses exist",
      description: "Check that up to 100 email addresses really exist (mailbox verification via the domain's mail servers). For each address returns EXISTS, NOT_EXISTS, MX_FAIL or MX_ERROR. Read-only. Use it to clean lead lists or reject fake sign-ups before sending email.",
      inputSchema: { emails: z.array(emailSchema).min(1).max(100).describe("Email addresses to verify") },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const data = await databaseCall({ method_name: "email_check", emails: args.emails.join(",") }, args.emails.length);
        return text({ emails: data });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}
