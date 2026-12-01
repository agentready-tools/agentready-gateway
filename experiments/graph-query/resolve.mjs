// Resolve a short phrase to seeds, then filter the k-hop subgraph.
// This is the experiment front end. It does not change get-route.mjs.
import { stem } from "../../skills/agentready-navigator/scripts/get-route.mjs";
import { readEdge, traverse } from "./query.mjs";

const STOP = new Set(["a", "an", "the", "and", "or", "for", "of", "in", "on", "to", "with", "from", "by", "via", "my", "our", "your", "tool", "tools", "api", "server"]);

function contentTokens(phrase) {
  return String(phrase || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STOP.has(token))
    .map((token) => stem(token));
}

function fieldTokens(task) {
  return new Set(contentTokens([task.label, ...(task.aliases || []), ...(task.brands || [])].join(" ")));
}

export function extractFilters(phrase) {
  const q = String(phrase || "").toLowerCase();
  const filters = {};
  const dropped = [];
  if (/no credit card|without a credit card/.test(q)) filters.signup = "no credit card";
  if (/without a key|no api key|keyless|without an api key/.test(q)) filters.auth = "keyless";
  if (/not verified|is unknown/.test(q) && /free/.test(q)) filters.free = "unknown";
  else if (/\bfree\b/.test(q)) filters.free = "yes";
  if (/\bmcp\b/.test(q)) filters.capability = "mcp";
  if (/postgres/.test(q)) filters.text = "postgres";
  const alt = q.match(/alternative to ([a-z0-9][a-z0-9 .-]*?) for (.+)/);
  let taskPhrase = phrase;
  if (alt) {
    filters.exclude_name = alt[1].trim();
    taskPhrase = alt[2].trim();
    dropped.push({ reason: "excluded_source", name: filters.exclude_name });
  }
  return { filters, taskPhrase, notes: dropped };
}

export function scoreTasks(phrase, tasks) {
  const tokens = contentTokens(phrase);
  const whole = String(phrase || "").toLowerCase().replace(/\s+/g, " ").trim();
  return tasks.map((task) => {
    const hay = fieldTokens(task);
    const hits = tokens.filter((token) => hay.has(token));
    let score = hits.length;
    const aliasHit = (task.aliases || []).some((alias) => alias.toLowerCase() === whole)
      || (task.brands || []).some((brand) => brand.toLowerCase() === whole);
    if (aliasHit) score += 5;
    return { id: task.id, label: task.label, score, hits: hits.length, alias: aliasHit };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

function toolPasses(tool, filters) {
  if (!filters) return true;
  if (filters.auth && !(tool.auth || []).includes(filters.auth)) return false;
  if (filters.capability && !(tool.capabilities || []).includes(filters.capability)) return false;
  if (filters.free && tool.free_tier?.available !== filters.free) return false;
  if (filters.signup && !String(tool.free_tier?.signup || "").toLowerCase().includes(filters.signup)) return false;
  if (filters.text && !String(tool.text || "").toLowerCase().includes(filters.text) && !String(tool.label || "").toLowerCase().includes(filters.text)) return false;
  if (filters.exclude_name) {
    const name = filters.exclude_name.toLowerCase();
    if (tool.label.toLowerCase().includes(name) || tool.slug.includes(name.replace(/\s+/g, "-"))) return false;
  }
  return true;
}

function failReason(tool, filters) {
  if (filters.auth && !(tool.auth || []).includes(filters.auth)) return "auth";
  if (filters.capability && !(tool.capabilities || []).includes(filters.capability)) return "capability";
  if (filters.free && tool.free_tier?.available !== filters.free) return "free_tier";
  if (filters.signup && !String(tool.free_tier?.signup || "").toLowerCase().includes(filters.signup)) return "signup";
  if (filters.text && !String(tool.text || "").toLowerCase().includes(filters.text) && !String(tool.label || "").toLowerCase().includes(filters.text)) return "text";
  if (filters.exclude_name) {
    const name = filters.exclude_name.toLowerCase();
    if (tool.label.toLowerCase().includes(name) || tool.slug.includes(name.replace(/\s+/g, "-"))) return "excluded_source";
  }
  return null;
}

export function tasksWithoutVerifiedFreeTier(graph, relation) {
  const tools = new Map(graph.nodes.filter((node) => node.type === "tool").map((node) => [node.id, node]));
  const byTask = new Map();
  for (const raw of graph.edges) {
    const { from, rel, to } = readEdge(raw);
    if (rel !== relation || !to.startsWith("task:") || !tools.has(from)) continue;
    if (!byTask.has(to)) byTask.set(to, []);
    byTask.get(to).push(tools.get(from));
  }
  const ids = [];
  let missingOnly = 0;
  for (const [taskId, list] of byTask) {
    const verified = list.some((tool) => tool.free_tier && (tool.free_tier.available === "yes" || tool.free_tier.available === "trial"));
    if (!verified) {
      ids.push(taskId.slice(5));
      if (list.every((tool) => !tool.free_tier)) missingOnly += 1;
    }
  }
  ids.sort();
  return { task_ids: ids, tasks_with_tools: byTask.size, missing_data_only: missingOnly };
}

export function resolvePhrase(graph, tasks, phrase, { relation = "solves", forceTask = null } = {}) {
  const aggregate = /which tasks have no verified free-tier/.test(String(phrase).toLowerCase());
  if (aggregate) {
    const set = tasksWithoutVerifiedFreeTier(graph, relation);
    const taskNodes = graph.nodes.filter((node) => node.type === "task" && set.task_ids.includes(node.task_id));
    return {
      kind: "task_set",
      tasks: taskNodes.map((node) => ({ id: node.task_id, label: node.label })),
      tools: [],
      debug: {
        query: phrase,
        predicate: "no neighboring tool has free_tier.available yes or trial",
        relation,
        ...set,
      },
      agent: { tasks: taskNodes.map((node) => ({ id: node.task_id, label: node.label })), tools: [], kind: "task_set" },
    };
  }

  const { filters, taskPhrase } = extractFilters(phrase);
  const ranked = scoreTasks(taskPhrase, tasks);
  const top = ranked[0];
  const second = ranked[1];
  const tied = top && second && top.score === second.score && top.score > 0;
  const forced = forceTask ? (ranked.find((row) => row.id === forceTask) || { id: forceTask, label: forceTask, score: 0 }) : null;
  const picked = forced || (!top || top.score < 1 || tied ? null : top);
  const seeds = picked ? ["task:" + picked.id] : [];
  const walked = seeds.length
    ? traverse(graph, { seeds, hops: 1, relations: [relation, "has_auth", "has_free_tier", "has_capability"] })
    : { nodes: [], edges: [] };
  const candidates = walked.nodes.filter((node) => node.type === "tool");
  const dropped = [];
  const kept = [];
  for (const tool of candidates) {
    const reason = failReason(tool, filters);
    if (reason) dropped.push({ slug: tool.slug, reason });
    else kept.push(tool);
  }
  kept.sort((a, b) => {
    const as = contentTokens(taskPhrase).filter((token) => contentTokens(a.label + " " + a.slug).includes(token)).length;
    const bs = contentTokens(taskPhrase).filter((token) => contentTokens(b.label + " " + b.slug).includes(token)).length;
    return bs - as || a.slug.localeCompare(b.slug);
  });
  const tasksOut = picked ? [{ id: picked.id, label: picked.label }] : [];
  const toolsOut = kept.map((tool) => ({
    slug: tool.slug,
    name: tool.label,
    auth: tool.auth,
    capabilities: tool.capabilities,
    free_tier: tool.free_tier?.available || null,
  }));
  return {
    kind: "lookup",
    tasks: tasksOut,
    tools: toolsOut,
    debug: {
      query: phrase,
      task_phrase: taskPhrase,
      filters,
      relation,
      tied: Boolean(tied),
      task_scores: ranked.slice(0, 8),
      tools_before_filter: candidates.map((tool) => tool.slug),
      dropped: dropped.slice(0, 24),
      dropped_count: dropped.length,
    },
    agent: { tasks: tasksOut, tools: toolsOut.slice(0, 8) },
  };
}
