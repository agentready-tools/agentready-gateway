// Route index for arm D. Tools, tasks, checked edges, and BM25 stats.
// Provenance is start_here (a checked section or a lead-tool row) or catalog_list
// (the published graph.json task list). The catalog list is stored, not hidden.

import { stem } from "../../skills/agentready-navigator/scripts/get-route.mjs";
import { checkedToolLinks } from "./evidence.mjs";

export function tokenize(value) {
  return String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1)
    .map((token) => stem(token));
}

function addTf(tf, tokens, weight) {
  for (const token of tokens) tf[token] = (tf[token] || 0) + weight;
}

function authsOf(tool, extra) {
  const blob = [tool.description, extra?.pricing, extra?.free_tier?.limit, extra?.free_tier?.signup].filter(Boolean).join("\n");
  const auths = [];
  if (/keyless|no api key|without an api key|unauthenticated|no key or registration/i.test(blob)) auths.push("keyless");
  if (/api key/i.test(blob)) auths.push("api_key");
  return auths;
}

export function buildRouteIndex({ tasks, pages, liveTools, catalog, hubEdges, leadTools = [] }) {
  const catalogBySlug = new Map(catalog.map((tool) => [tool.slug, tool]));
  const toolBySlug = new Map([...liveTools].map((tool) => [tool.slug, tool]));
  const startHere = new Map();
  for (const task of tasks) {
    const page = pages.get(task.id);
    if (!page) continue;
    for (const link of checkedToolLinks(page.markdown, page.page)) {
      startHere.set(task.id + "|" + link.slug, { page: link.page, section: link.section });
    }
  }
  for (const lead of leadTools) {
    const key = lead.task + "|" + lead.slug;
    if (!startHere.has(key)) startHere.set(key, { page: lead.page, section: lead.section });
    else startHere.set(key, { page: lead.page, section: lead.section });
  }

  const edges = [];
  const seen = new Set();
  function addEdge(task, slug, provenance, page, section) {
    const key = task + "|" + slug + "|" + provenance;
    if (seen.has(key)) return;
    if (!toolBySlug.has(slug)) return;
    seen.add(key);
    edges.push({ task, slug, provenance, page, section });
  }
  for (const [key, src] of startHere) {
    const [task, slug] = key.split("|");
    addEdge(task, slug, "start_here", src.page, src.section);
  }
  for (const raw of hubEdges || []) {
    const from = raw.from || raw[0];
    const rel = raw.rel || raw[1];
    const to = raw.to || raw[2];
    if (rel !== "solves") continue;
    const slug = String(from).replace(/^tool:/, "");
    const task = String(to).replace(/^task:/, "");
    if (startHere.has(task + "|" + slug)) continue;
    addEdge(task, slug, "catalog_list", "https://agentready-tools.com/graph.json", "catalog list");
  }

  const docs = [];
  const df = {};
  const tools = [];
  let lengthSum = 0;
  for (const tool of [...toolBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const extra = catalogBySlug.get(tool.slug) || {};
    const tf = {};
    addTf(tf, tokenize(tool.name), 3);
    addTf(tf, tokenize(tool.slug), 2);
    addTf(tf, tokenize(tool.description), 1);
    const dl = Object.values(tf).reduce((sum, n) => sum + n, 0);
    lengthSum += dl;
    for (const term of Object.keys(tf)) df[term] = (df[term] || 0) + 1;
    docs.push({ slug: tool.slug, tf, dl });
    const free = extra.free_tier || null;
    tools.push({
      slug: tool.slug,
      name: tool.name,
      mcp: tool.mcp === true,
      auth: authsOf(tool, extra),
      free_tier: free ? free.available : null,
    });
  }
  const N = docs.length;
  return {
    schema: "agentready-route-index/1",
    built_at: "2026-12-01",
    N,
    avgdl: N ? lengthSum / N : 0,
    df,
    tools,
    tasks: tasks.map((task) => ({ id: task.id, label: task.label })),
    edges,
    docs,
  };
}

export function indexViews(index) {
  const toolBySlug = new Map(index.tools.map((tool) => [tool.slug, tool]));
  const taskById = new Map(index.tasks.map((task) => [task.id, task]));
  const edgesByTool = new Map();
  const edgesByTask = new Map();
  for (const edge of index.edges) {
    if (!edgesByTool.has(edge.slug)) edgesByTool.set(edge.slug, []);
    edgesByTool.get(edge.slug).push(edge);
    if (!edgesByTask.has(edge.task)) edgesByTask.set(edge.task, []);
    edgesByTask.get(edge.task).push(edge);
  }
  return { toolBySlug, taskById, edgesByTool, edgesByTask };
}
