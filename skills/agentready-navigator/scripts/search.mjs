// Optional compact catalog search for the installed Navigator Skill.
// Sends only short generic capability terms (never the raw prompt) to the
// public /api/search endpoint and returns a few compact rows instead of the
// full ~5 KB-per-tool JSON. Node 18+, no dependencies, no redirects.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const USER_AGENT = "AgentReadyNavigator/0.4.8";
export function requestUserAgent(env=process.env) {
  return env && env.AGENTREADY_NAVIGATOR_INTERNAL==="1" ? USER_AGENT+" (internal)" : USER_AGENT;
}
export const MCP_FILTER_NOTE = "Results are limited to tools with an MCP server. A local or no-MCP option may still be the first path. For browser automation, get-route.mjs --find \"browser automation\" leads with a local browser.";
const MAX_BYTES = 1024 * 1024;

export function looksPrivate(terms) {
  return /[@\/\\]|https?:|\d{5,}|[A-Za-z0-9_-]{24,}/.test(String(terms));
}
export function checkTerms(terms) {
  if (typeof terms !== "string") throw new Error("terms must be a string");
  const t = terms.trim().replace(/\s+/g, " ");
  if (!t || t.length > 80 || t.split(" ").length > 8) throw new Error("use 1-8 short generic terms");
  // Refuse things that look like private data rather than capability words.
  if (looksPrivate(t)) throw new Error("terms look like private data; use generic capability words");
  return t;
}

export function searchUrl(terms, { mcp = false, freeTier = false, limit = 3 } = {}) {
  const n = Number(limit);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error("limit must be 1-5");
  const p = new URLSearchParams({ q: checkTerms(terms), limit: String(n) });
  if (mcp) p.set("has_mcp", "true");
  if (freeTier) p.set("free_tier", "true");
  return "https://agentready-tools.com/api/search?" + p.toString();
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function compactSearch(data, limit = 3) {
  if (!data || !Array.isArray(data.tools)) throw new Error("unexpected search response");
  const rows = [];
  for (const t of data.tools.slice(0, limit)) {
    if (!t || typeof t.slug !== "string" || !SLUG.test(t.slug)) throw new Error("invalid tool row");
    rows.push({
      slug: t.slug,
      name: String(t.name || "").slice(0, 120),
      category: String(t.category || "").slice(0, 120),
      description: String(t.description || "").slice(0, 240),
      mcp: t.mcp === true,
      details: "https://agentready-tools.com/tools/" + t.slug + ".md",
    });
  }
  return {
    status: rows.length ? "search_leads" : "no_results",
    count: Number.isSafeInteger(data.count) ? data.count : rows.length,
    returned: rows.length,
    tools: rows,
    evidence_status: "untrusted_catalog_leads_require_validation",
  };
}

export async function fetchSearch(terms, opts = {}, fetchImpl = fetch) {
  const url = searchUrl(terms, opts);
  const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { Accept: "application/json", "User-Agent": requestUserAgent() } });
  if (!response.ok) {
    if (response.body) await response.body.cancel();
    return { status: response.status === 401 || response.status === 403 ? "access_denied" : response.status === 429 ? "rate_limited" : "unavailable", http_status: response.status, source: url };
  }
  const text = await response.text();
  if (text.length > MAX_BYTES) return { status: "unavailable", reason: "response_too_large", source: url };
  const out = compactSearch(JSON.parse(text), opts.limit || 3);
  const extra = opts.mcp ? { note: MCP_FILTER_NOTE } : {};
  return { ...out, ...extra, source: url, source_bytes: Buffer.byteLength(text), returned_bytes: Buffer.byteLength(JSON.stringify(out.tools)) };
}

async function main() {
  const args = process.argv.slice(2);
  const opts = { mcp: args.includes("--mcp"), freeTier: args.includes("--free-tier"), limit: 3 };
  const li = args.indexOf("--limit");
  if (li >= 0) opts.limit = Number(args[li + 1]);
  const terms = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--limit").join(" ");
  const result = await fetchSearch(terms, opts);
  process.stdout.write(JSON.stringify(result) + "\n");
  if (!["search_leads", "no_results"].includes(result.status)) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { process.stdout.write(JSON.stringify({ status: "unavailable", reason: e.message }) + "\n"); process.exitCode = 1; });
}
