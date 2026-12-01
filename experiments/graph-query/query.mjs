// Tiny graph query API. No database. Edges are [from, relation, to].

export function readEdge(edge) {
  if (Array.isArray(edge)) return { from: edge[0], rel: edge[1], to: edge[2], sources: [] };
  return { from: edge.from, rel: edge.rel, to: edge.to, sources: edge.sources || [] };
}

export function neighbors(graph, id, { relations = null, direction = "both" } = {}) {
  const out = [];
  for (const raw of graph.edges) {
    const edge = readEdge(raw);
    if (relations && !relations.includes(edge.rel)) continue;
    if ((direction === "both" || direction === "out") && edge.from === id) out.push({ ...edge, node: edge.to });
    else if ((direction === "both" || direction === "in") && edge.to === id) out.push({ ...edge, node: edge.from });
  }
  return out;
}

export function filterNodes(graph, pred) {
  return graph.nodes.filter((node) => pred(node));
}

// seeds: node ids. hops: max distance. relations: edge types to walk.
// where: optional predicate. Seeds are always returned. Other nodes must pass where.
export function traverse(graph, { seeds, hops = 1, relations = null, where = null } = {}) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const start = [...new Set(seeds || [])].filter((id) => byId.has(id));
  const dist = new Map(start.map((id) => [id, 0]));
  const queue = [...start];
  const edges = [];
  const seenEdges = new Set();
  while (queue.length) {
    const id = queue.shift();
    const d = dist.get(id);
    if (d >= hops) continue;
    for (const step of neighbors(graph, id, { relations })) {
      const key = step.from + "|" + step.rel + "|" + step.to;
      if (!seenEdges.has(key)) {
        seenEdges.add(key);
        edges.push({ from: step.from, rel: step.rel, to: step.to, sources: step.sources || [] });
      }
      if (!dist.has(step.node)) {
        dist.set(step.node, d + 1);
        queue.push(step.node);
      }
    }
  }
  const nodes = [];
  for (const [id, d] of dist) {
    const node = byId.get(id);
    if (d === 0 || !where || where(node)) nodes.push(node);
  }
  nodes.sort((a, b) => a.id.localeCompare(b.id));
  edges.sort((a, b) => (a.from + a.rel + a.to).localeCompare(b.from + b.rel + b.to));
  return { nodes, edges, seeds: start };
}

export function nodeById(graph, id) {
  return graph.nodes.find((node) => node.id === id) || null;
}
