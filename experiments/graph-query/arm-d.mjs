// Arm D, prototype v2. Constants were chosen before the benchmark rerun.
// BM25 k1/b are the usual Okapi values. RRF k is 60. Property matches add a
// small score. They never drop a tool. The word mcp is not a filter.
// A missing held-out file is skipped. This file does not write held-out queries.

import { findTasks } from "../../skills/agentready-navigator/scripts/get-route.mjs";
import { indexViews, tokenize } from "./route-index.mjs";

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
export const RRF_K = 60;
export const PROPERTY_BOOST = 0.002;
const CATALOG_WEIGHT = 0.5;

export function bm25Rank(index, phrase) {
  const terms = tokenize(phrase);
  const ranked = [];
  for (const doc of index.docs) {
    let score = 0;
    for (const term of terms) {
      const tf = doc.tf[term] || 0;
      if (!tf) continue;
      const df = index.df[term] || 0;
      const idf = Math.log(1 + (index.N - df + 0.5) / (df + 0.5));
      const denom = tf + BM25_K1 * (1 - BM25_B + BM25_B * (doc.dl / (index.avgdl || 1)));
      score += idf * (tf * (BM25_K1 + 1)) / denom;
    }
    if (score > 0) ranked.push({ slug: doc.slug, score });
  }
  ranked.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  return ranked;
}

export function rrf(lists) {
  const scores = new Map();
  for (const list of lists) {
    list.forEach((id, index) => {
      scores.set(id, (scores.get(id) || 0) + 1 / (RRF_K + index + 1));
    });
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

function hints(phrase) {
  const q = String(phrase || "").toLowerCase();
  return {
    mcp: /\bmcp\b/.test(q),
    keyless: /keyless|without a key|no api key|without an api key/.test(q),
    free: /\bfree\b/.test(q) && !/unknown/.test(q),
    exclude: (q.match(/alternative to ([a-z0-9][a-z0-9 .-]*?) for /) || [])[1] || "",
  };
}

function propertyHits(tool, want) {
  let n = 0;
  if (want.mcp && tool.mcp) n += 1;
  if (want.keyless && (tool.auth || []).includes("keyless")) n += 1;
  if (want.free && tool.free_tier === "yes") n += 1;
  return n;
}

function taskRankFromTools(views, toolRank) {
  const acc = new Map();
  for (const row of toolRank.slice(0, 20)) {
    for (const edge of views.edgesByTool.get(row.slug) || []) {
      const weight = edge.provenance === "start_here" ? 1 : CATALOG_WEIGHT;
      acc.set(edge.task, (acc.get(edge.task) || 0) + row.score * weight);
    }
  }
  return [...acc.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}

function cardOf(task, alternates, tools) {
  const card = {
    task: task ? { id: task.id, label: task.label } : null,
    alternates: alternates.slice(0, 2).map((row) => ({ id: row.id, label: row.label })),
    tools: tools.slice(0, 5).map((tool) => ({ slug: tool.slug, name: tool.name })),
  };
  let bytes = Buffer.byteLength(JSON.stringify(card));
  if (bytes > 520) {
    card.tools = card.tools.map((tool) => ({ slug: tool.slug }));
    bytes = Buffer.byteLength(JSON.stringify(card));
  }
  card.bytes = bytes;
  return card;
}

export function answerCard(index, inventory, phrase) {
  const views = indexViews(index);
  const want = hints(phrase);
  let matcher = [];
  try {
    matcher = findTasks(phrase, inventory, 8);
  } catch {
    matcher = [];
  }
  const toolRank = bm25Rank(index, phrase);
  const fromTools = taskRankFromTools(views, toolRank);
  const fused = rrf([matcher.map((row) => row.id), fromTools]);
  const taskIds = fused.map(([id]) => id);
  const pickedId = taskIds[0] || null;
  const picked = pickedId ? views.taskById.get(pickedId) || { id: pickedId, label: pickedId } : null;
  const alternates = taskIds.slice(1, 3).map((id) => views.taskById.get(id) || { id, label: id });

  const bm25Order = toolRank.map((row) => row.slug);
  const linked = pickedId ? (views.edgesByTask.get(pickedId) || []) : [];
  const edgeOrder = linked
    .slice()
    .sort((a, b) => {
      const ap = a.provenance === "start_here" ? 0 : 1;
      const bp = b.provenance === "start_here" ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return bm25Order.indexOf(a.slug) - bm25Order.indexOf(b.slug);
    })
    .map((edge) => edge.slug);
  const pool = new Set([...edgeOrder, ...bm25Order.slice(0, 15)]);
  const fusedTools = rrf([bm25Order.filter((slug) => pool.has(slug)), edgeOrder]);
  const exclude = want.exclude.toLowerCase().replace(/\s+/g, "-");
  const tools = [];
  for (const [slug, score] of fusedTools) {
    const tool = views.toolBySlug.get(slug);
    if (!tool) continue;
    if (exclude && (tool.slug.includes(exclude) || tool.name.toLowerCase().includes(want.exclude.toLowerCase()))) continue;
    tools.push({ ...tool, score: score + propertyHits(tool, want) * PROPERTY_BOOST });
  }
  tools.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  const card = cardOf(picked, alternates, tools);
  return {
    kind: "lookup",
    tasks: picked ? [{ id: picked.id, label: picked.label }] : [],
    tools: tools.slice(0, 5).map((tool) => ({ slug: tool.slug, name: tool.name })),
    agent: { task: card.task, alternates: card.alternates, tools: card.tools },
    bytes: card.bytes,
    debug: {
      matcher: matcher.map((row) => row.id),
      from_tools: fromTools.slice(0, 5),
      fallback: matcher.length === 0 && Boolean(picked),
      hints: want,
    },
  };
}
