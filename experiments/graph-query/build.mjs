#!/usr/bin/env node
// Build the experiment graph. Reads live tools.json, the published hub graph,
// Navigator tasks, and free_tier plus pricing from the hub catalog branch.
// Does not write into the skill release path.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildEvidenceGraph } from "./evidence.mjs";
import { buildRouteIndex } from "./route-index.mjs";
import { stem } from "../../skills/agentready-navigator/scripts/get-route.mjs";

const STOP = new Set(["a", "an", "the", "and", "or", "for", "of", "in", "on", "to", "with", "from", "by", "via", "api", "mcp", "server", "data", "tool", "tools"]);

function tokens(value) {
  return String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STOP.has(token))
    .map((token) => stem(token));
}

function catId(label) {
  return "category:" + String(label).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function authsOf(blob) {
  const auths = [];
  if (/keyless|no api key|without an api key|unauthenticated|no key or registration/i.test(blob)) auths.push("keyless");
  if (/api key/i.test(blob)) auths.push("api_key");
  return auths;
}

function capsOf(tool) {
  const caps = [];
  const text = tool.description || "";
  if (tool.mcp === true) caps.push("mcp");
  if (/\b(REST|HTTP|API)\b/.test(text)) caps.push("rest");
  if (/\bCLI\b/.test(text)) caps.push("cli");
  if (/\bSDK\b/.test(text)) caps.push("sdk");
  return caps;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

function brandTools(brand, tools) {
  const parts = tokens(brand);
  if (!parts.length) return [];
  return tools.filter((tool) => {
    const hay = new Set([...tokens(tool.name), ...tokens(tool.slug)]);
    return parts.every((part) => hay.has(part) || tool.slug.includes(part));
  });
}

export function buildGraph({ tasks, hubEdges, liveTools, catalog }) {
  const catalogBySlug = new Map(catalog.map((tool) => [tool.slug, tool]));
  const nodes = [];
  const edges = [];
  const seen = new Set();
  function addNode(node) {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    nodes.push(node);
  }
  function addEdge(from, rel, to) {
    const key = from + "|" + rel + "|" + to;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push([from, rel, to]);
  }

  for (const task of tasks) {
    addNode({ id: "task:" + task.id, type: "task", label: task.label, task_id: task.id });
  }
  for (const auth of ["keyless", "api_key"]) addNode({ id: "auth:" + auth, type: "auth", label: auth });
  for (const tier of ["yes", "no", "trial", "unknown"]) addNode({ id: "free:" + tier, type: "free_tier", label: tier });
  for (const cap of ["mcp", "rest", "cli", "sdk"]) addNode({ id: "capability:" + cap, type: "capability", label: cap });

  const toolNodes = [];
  for (const tool of [...liveTools].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const extra = catalogBySlug.get(tool.slug) || {};
    const pricing = extra.pricing || "";
    const free = extra.free_tier || null;
    const blob = [tool.description, pricing, free?.limit, free?.signup].filter(Boolean).join("\n");
    const auths = authsOf(blob);
    const caps = capsOf(tool);
    const node = {
      id: "tool:" + tool.slug,
      type: "tool",
      label: tool.name,
      slug: tool.slug,
      category: tool.category,
      mcp: tool.mcp === true,
      auth: auths,
      capabilities: caps,
      ...(free ? { free_tier: { available: free.available, ...(free.signup ? { signup: free.signup } : {}), verified_at: free.verified_at } } : {}),
      text: String(tool.description || "").slice(0, 400),
    };
    addNode(node);
    toolNodes.push(node);
    const category = catId(tool.category || "uncategorized");
    addNode({ id: category, type: "category", label: tool.category || "uncategorized" });
    addEdge(node.id, "in_category", category);
    for (const auth of auths) addEdge(node.id, "has_auth", "auth:" + auth);
    for (const cap of caps) addEdge(node.id, "has_capability", "capability:" + cap);
    if (free && ["yes", "no", "trial", "unknown"].includes(free.available)) {
      addEdge(node.id, "has_free_tier", "free:" + free.available);
    }
  }

  const toolsBySlug = new Map(toolNodes.map((tool) => [tool.slug, tool]));
  const hubSolves = hubEdges.filter((edge) => edge[1] === "solves" && String(edge[2]).startsWith("task:") && toolsBySlug.has(String(edge[0]).slice(5)));
  const taskById = new Map(tasks.map((task) => [task.id, task]));

  function taskTokens(task) {
    return new Set(tokens([task.label, ...(task.aliases || []), ...(task.brands || [])].join(" ")));
  }
  function toolTokens(tool) {
    return new Set(tokens([tool.label, tool.slug, tool.text].join(" ")));
  }
  function overlap(task, tool) {
    const hay = taskTokens(task);
    let n = 0;
    for (const token of toolTokens(tool)) if (hay.has(token)) n += 1;
    return n;
  }

  for (const [from, , to] of hubSolves) {
    const slug = from.slice(5);
    const taskId = to.slice(5);
    const task = taskById.get(taskId);
    const tool = toolsBySlug.get(slug);
    if (!task || !tool) continue;
    addEdge(from, "solves", to);
    if (overlap(task, tool) >= 1) addEdge(from, "solves_clean", to);
  }

  let brandEdges = 0;
  for (const task of tasks) {
    for (const brand of task.brands || []) {
      for (const tool of brandTools(brand, toolNodes)) {
        const before = edges.length;
        addEdge(tool.id, "solves", "task:" + task.id);
        addEdge(tool.id, "solves_clean", "task:" + task.id);
        if (edges.length > before) brandEdges += 1;
      }
    }
  }

  nodes.sort((a, b) => a.id.localeCompare(b.id));
  edges.sort((a, b) => a.join("|").localeCompare(b.join("|")));
  const count = (rel) => edges.filter((edge) => edge[1] === rel).length;
  return {
    schema: "agentready-graph-experiment/1",
    built_at: "2026-12-01",
    sources: {
      tasks: "skills/agentready-navigator/references/tasks.json",
      tools: "https://agentready-tools.com/tools.json",
      tools_fetched: "2026-12-01",
      hub_graph: "https://agentready-tools.com/graph.json solves edges, local graph.json snapshot",
      free_tier_and_pricing: "agentready-tools-hub lib/catalog.json on cursor/free-tier-catalog-6550 (PR 814). Live tools.json has no pricing and no free_tier.",
      live_tool_count: liveTools.length,
      catalog_only_slugs_omitted: catalog.map((tool) => tool.slug).filter((slug) => !toolsBySlug.has(slug)).sort(),
    },
    notes: [
      "Auth is only keyless or api_key, and only when pricing, description, or free_tier text says so.",
      "Capability mcp follows the live mcp flag. rest, cli, and sdk follow those words in the description.",
      "solves is the hub graph plus a brand-name edge from Navigator task brands.",
      "solves_clean keeps a hub edge only when the tool name, slug, or description shares a stemmed token with the task label, aliases, or brands. Brand edges stay.",
      "get-stock-quote has no hub solves edges. Its tool links come from brands only.",
    ],
    counts: {
      nodes: nodes.length,
      edges: edges.length,
      solves: count("solves"),
      solves_clean: count("solves_clean"),
      brand_edge_writes: brandEdges,
      tools_with_free_tier: toolNodes.filter((tool) => tool.free_tier).length,
    },
    nodes,
    edges,
  };
}

function hubView(evidence, hubEdges) {
  const taskIds = new Set(evidence.nodes.filter((node) => node.type === "task").map((node) => node.task_id));
  const toolIds = new Set(evidence.nodes.filter((node) => node.type === "tool").map((node) => node.slug));
  const edges = evidence.edges.filter((edge) => edge.rel !== "solves");
  let solves = 0;
  for (const [from, rel, to] of hubEdges) {
    if (rel !== "solves") continue;
    const slug = String(from).slice(5);
    const taskId = String(to).slice(5);
    if (!toolIds.has(slug) || !taskIds.has(taskId)) continue;
    edges.push({
      from: "tool:" + slug,
      rel: "solves",
      to: "task:" + taskId,
      sources: [{ page: "https://agentready-tools.com/graph.json", field: "solves", evidence: "published graph, full task-page tool list" }],
    });
    solves += 1;
  }
  edges.sort((a, b) => (a.from + a.rel + a.to).localeCompare(b.from + b.rel + b.to));
  return {
    schema: "agentready-hub-graph-view/1",
    built_at: "2026-12-01",
    rule: "solves edges are copied from published graph.json. Property edges match the evidence graph so a filter is not an unfair miss. graph.json itself has no auth, free_tier, or capability edges.",
    counts: { nodes: evidence.nodes.length, edges: edges.length, solves },
    nodes: evidence.nodes,
    edges,
  };
}

async function loadPages(taskDir, bundled) {
  const pages = new Map();
  for (const name of await readdir(taskDir)) {
    if (!name.endsWith(".md")) continue;
    const id = name.slice(0, -3);
    pages.set(id, {
      markdown: await readFile(join(taskDir, name), "utf8"),
      page: "https://agentready-tools.com/task/" + id + ".md",
    });
  }
  if (bundled) {
    pages.set("get-stock-quote", {
      markdown: await readFile(bundled, "utf8"),
      page: "bundled:skills/agentready-navigator/references/local-tasks/get-stock-quote.md",
    });
  }
  return pages;
}

async function main() {
  const tasks = JSON.parse(await readFile(arg("--tasks", new URL("../../skills/agentready-navigator/references/tasks.json", import.meta.url)), "utf8")).tasks;
  const hub = JSON.parse(await readFile(arg("--hub-graph", "/agent/repos/agentready-tools-hub/graph.json"), "utf8"));
  const live = JSON.parse(await readFile(arg("--tools", "/tmp/tools.json"), "utf8"));
  const catalog = JSON.parse(await readFile(arg("--catalog", "/agent/repos/agentready-tools-hub/lib/catalog.json"), "utf8"));
  const leadPath = arg("--lead-tools", "/agent/repos/agentready-tools-hub/data/lead-tools.json");
  const leadTools = JSON.parse(await readFile(leadPath, "utf8")).edges || [];
  const pages = await loadPages(
    arg("--task-dir", "/agent/repos/agentready-tools-hub/task"),
    arg("--bundled-stock", new URL("../../skills/agentready-navigator/references/local-tasks/get-stock-quote.md", import.meta.url).pathname),
  );
  const evidence = buildEvidenceGraph({ tasks, pages, liveTools: live.tools, catalog, leadTools });
  const hubGraph = hubView(evidence, hub.edges);
  const routeIndex = buildRouteIndex({ tasks, pages, liveTools: live.tools, catalog, hubEdges: hub.edges, leadTools });
  const dir = arg("--dir", new URL(".", import.meta.url).pathname);
  await writeFile(join(dir, "graph-evidence.json"), JSON.stringify(evidence));
  await writeFile(join(dir, "graph-hub.json"), JSON.stringify(hubGraph));
  await writeFile(join(dir, "route-index.json"), JSON.stringify(routeIndex));
  const evidenceBytes = Buffer.byteLength(JSON.stringify(evidence));
  const hubViewBytes = Buffer.byteLength(JSON.stringify(hubGraph));
  const publishedBytes = Buffer.byteLength(JSON.stringify(hub));
  console.log(JSON.stringify({
    evidence: evidence.counts,
    evidence_bytes: evidenceBytes,
    hub_view_solves: hubGraph.counts.solves,
    hub_view_bytes: hubViewBytes,
    published_graph_json_bytes: publishedBytes,
    published_counts: hub.counts,
  }, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith("build.mjs")) {
  main();
}
