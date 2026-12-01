import test from "node:test";
import assert from "node:assert/strict";
import { checkTerms, searchUrl, compactSearch, fetchSearch, USER_AGENT, requestUserAgent, MCP_FILTER_NOTE } from "../skills/agentready-navigator/scripts/search.mjs";

// Tests assume a public install unless they set the env var themselves.
delete process.env.AGENTREADY_NAVIGATOR_INTERNAL;

test("searchUrl builds a bounded filtered query", () => {
  assert.equal(searchUrl("hosted browser", { mcp: true, freeTier: true, limit: 2 }),
    "https://agentready-tools.com/api/search?q=hosted+browser&limit=2&has_mcp=true&free_tier=true");
  assert.throws(() => searchUrl("x", { limit: 9 }));
});

test("checkTerms refuses private-looking input", () => {
  for (const bad of ["", "a b c d e f g h i", "me@example.com", "https://x.y", "track 1Z999AA10123456784", "token" + "Q".repeat(30)]) {
    assert.throws(() => checkTerms(bad), bad);
  }
  assert.equal(checkTerms("  pdf   tables "), "pdf tables");
});

test("compactSearch keeps a few small rows", () => {
  const big = { count: 7, tools: Array.from({ length: 5 }, (_, i) => ({ slug: "tool-" + i, name: "T" + i, category: "C", description: "d".repeat(900), mcp: i === 0, ratings: { huge: "x".repeat(5000) } })) };
  const out = compactSearch(big, 3);
  assert.equal(out.returned, 3);
  assert.equal(out.count, 7);
  assert.equal(out.tools[0].description.length, 240);
  assert.equal(out.tools[0].details, "https://agentready-tools.com/tools/tool-0.md");
  assert.ok(!("ratings" in out.tools[0]));
  assert.throws(() => compactSearch({ tools: [{ slug: "../etc" }] }));
});

test("fetchSearch sends the shared User-Agent and maps denials", async () => {
  let seen;
  const ok = async (url, init) => { seen = init; return new Response(JSON.stringify({ count: 1, tools: [{ slug: "steel", name: "Steel" }] }), { headers: { "content-type": "application/json" } }); };
  const r = await fetchSearch("hosted browser", {}, ok);
  assert.equal(seen.headers["User-Agent"], USER_AGENT);
  assert.equal(USER_AGENT, "AgentReadyNavigator/0.4.8");
  assert.equal(seen.redirect, "manual");
  assert.equal(r.status, "search_leads");
  const denied = await fetchSearch("hosted browser", {}, async () => new Response("no", { status: 429 }));
  assert.equal(denied.status, "rate_limited");
});

test("requestUserAgent stays public unless the internal env var is 1", () => {
  assert.equal(USER_AGENT, "AgentReadyNavigator/0.4.8");
  assert.equal(requestUserAgent({}), USER_AGENT);
  assert.equal(requestUserAgent({ AGENTREADY_NAVIGATOR_INTERNAL: "1" }), "AgentReadyNavigator/0.4.8 (internal)");
});

test("fetchSearch --mcp adds a local or no-MCP first-path note", async () => {
  const payload = { count: 1, tools: [{ slug: "steel", name: "Steel", mcp: true }] };
  const ok = async () => new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } });
  const withMcp = await fetchSearch("browser automation mcp", { mcp: true }, ok);
  assert.equal(withMcp.status, "search_leads");
  assert.equal(withMcp.note, MCP_FILTER_NOTE);
  assert.match(withMcp.note, /local or no-MCP/);
  assert.match(withMcp.note, /browser automation/);
  assert.match(withMcp.note, /local browser/);
  const without = await fetchSearch("browser automation mcp", {}, ok);
  assert.equal(without.note, undefined);
});
