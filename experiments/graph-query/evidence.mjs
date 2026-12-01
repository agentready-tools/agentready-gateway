// Evidence graph. A solves edge exists only when a checked section of a task
// page links /tools/<slug>. The catalog dump section is not evidence.
// Each edge records the page and field it came from.

const CHECKED = new Set([
  "Start here",
  "Run it",
  "Do it now",
  "Do it now (no key)",
  "How to build and install",
]);

const TOOL_LINK = /https:\/\/agentready-tools\.com\/tools\/([a-z0-9-]+)/g;

export function sectionsOf(markdown) {
  const sections = [];
  let current = { heading: "", lines: [] };
  for (const line of String(markdown || "").split("\n")) {
    const heading = line.match(/^## (.+)$/);
    if (heading) {
      if (current.heading || current.lines.length) sections.push(current);
      current = { heading: heading[1].trim(), lines: [] };
    } else current.lines.push(line);
  }
  if (current.heading || current.lines.length) sections.push(current);
  return sections;
}

function authFromText(text) {
  const auths = [];
  if (/\bkeyless\b|\bno key\b|\bunauthenticated\b/i.test(text)) auths.push("keyless");
  if (/\bapi key\b/i.test(text)) auths.push("api_key");
  if (/\baccount sign-in\b|\boauth\b/i.test(text)) auths.push("account");
  return auths;
}

export function checkedToolLinks(markdown, page) {
  const found = [];
  for (const section of sectionsOf(markdown)) {
    if (!CHECKED.has(section.heading)) continue;
    const body = section.lines.join("\n");
    const items = body.split(/\n(?=\d+\. )/);
    for (const item of items) {
      const slugs = [...item.matchAll(TOOL_LINK)].map((match) => match[1]);
      const unique = [...new Set(slugs)];
      for (const slug of unique) {
        found.push({
          slug,
          section: section.heading,
          page,
          auths: authFromText(item),
          evidence: item.replace(/\s+/g, " ").trim().slice(0, 180),
        });
      }
    }
  }
  return found;
}

function source(page, field, evidence) {
  return { page, field, ...(evidence ? { evidence } : {}) };
}

function catId(label) {
  return "category:" + String(label || "uncategorized").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function capsFromDescription(tool) {
  const text = tool.description || "";
  const caps = [];
  if (tool.mcp === true) caps.push({ id: "mcp", evidence: "mcp:true" });
  if (/\bREST\b/.test(text)) caps.push({ id: "rest", evidence: "description contains REST" });
  else if (/\bHTTP\b/.test(text)) caps.push({ id: "rest", evidence: "description contains HTTP" });
  if (/\bCLI\b/.test(text)) caps.push({ id: "cli", evidence: "description contains CLI" });
  if (/\bSDK\b/.test(text)) caps.push({ id: "sdk", evidence: "description contains SDK" });
  return caps;
}

function authsFromRecord(tool, extra) {
  const blob = [tool.description, extra?.pricing, extra?.free_tier?.limit, extra?.free_tier?.signup].filter(Boolean).join("\n");
  const auths = [];
  if (/keyless|no api key|without an api key|unauthenticated|no key or registration/i.test(blob)) {
    auths.push({ id: "keyless", field: extra?.free_tier ? "free_tier+description" : "description_or_pricing" });
  }
  if (/api key/i.test(blob)) auths.push({ id: "api_key", field: "description_or_pricing" });
  return auths;
}

export function buildEvidenceGraph({ tasks, pages, liveTools, catalog, leadTools = [] }) {
  const catalogBySlug = new Map(catalog.map((tool) => [tool.slug, tool]));
  const nodes = [];
  const edges = [];
  const seenNodes = new Set();
  const edgeMap = new Map();

  function addNode(node) {
    if (seenNodes.has(node.id)) return;
    seenNodes.add(node.id);
    nodes.push(node);
  }
  function addEdge(from, rel, to, src) {
    const key = from + "|" + rel + "|" + to;
    if (!edgeMap.has(key)) edgeMap.set(key, { from, rel, to, sources: [] });
    const row = edgeMap.get(key);
    const stamp = JSON.stringify(src);
    if (!row.sources.some((item) => JSON.stringify(item) === stamp)) row.sources.push(src);
  }

  for (const task of tasks) addNode({ id: "task:" + task.id, type: "task", label: task.label, task_id: task.id });
  for (const auth of ["keyless", "api_key", "account"]) addNode({ id: "auth:" + auth, type: "auth", label: auth });
  for (const tier of ["yes", "no", "trial", "unknown"]) addNode({ id: "free:" + tier, type: "free_tier", label: tier });
  for (const cap of ["mcp", "rest", "cli", "sdk"]) addNode({ id: "capability:" + cap, type: "capability", label: cap });

  const toolNodes = new Map();
  for (const tool of [...liveTools].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const extra = catalogBySlug.get(tool.slug) || {};
    const free = extra.free_tier || null;
    const node = {
      id: "tool:" + tool.slug,
      type: "tool",
      label: tool.name,
      slug: tool.slug,
      category: tool.category,
      mcp: tool.mcp === true,
      auth: [],
      capabilities: [],
      ...(free ? { free_tier: { available: free.available, ...(free.signup ? { signup: free.signup } : {}), verified_at: free.verified_at } } : {}),
      text: String(tool.description || "").slice(0, 400),
    };
    addNode(node);
    toolNodes.set(tool.slug, node);
    const category = catId(tool.category);
    addNode({ id: category, type: "category", label: tool.category || "uncategorized" });
    addEdge(node.id, "in_category", category, source("https://agentready-tools.com/tools.json", "category", tool.category));
    for (const cap of capsFromDescription(tool)) {
      node.capabilities.push(cap.id);
      const field = cap.id === "mcp" ? "mcp" : "description";
      addEdge(node.id, "has_capability", "capability:" + cap.id, source("https://agentready-tools.com/tools.json", field, cap.evidence));
    }
    for (const auth of authsFromRecord(tool, extra)) {
      if (!node.auth.includes(auth.id)) node.auth.push(auth.id);
      addEdge(node.id, "has_auth", "auth:" + auth.id, source(
        extra.free_tier ? "hub PR 814 lib/catalog.json" : "https://agentready-tools.com/tools.json",
        auth.field,
        auth.id,
      ));
    }
    if (free && ["yes", "no", "trial", "unknown"].includes(free.available)) {
      addEdge(node.id, "has_free_tier", "free:" + free.available, source(
        "hub PR 814 lib/catalog.json",
        "free_tier",
        free.verified_at || "",
      ));
    }
  }

  const tasksWithChecked = [];
  const tasksWithoutChecked = [];
  const leadsFor = new Map();
  for (const lead of leadTools) {
    if (!leadsFor.has(lead.task)) leadsFor.set(lead.task, []);
    leadsFor.get(lead.task).push(lead);
  }
  for (const task of tasks) {
    const page = pages.get(task.id);
    const links = page ? checkedToolLinks(page.markdown, page.page) : [];
    const linked = new Set();
    for (const link of links) {
      const tool = toolNodes.get(link.slug);
      if (!tool) continue;
      linked.add(link.slug);
      addEdge(tool.id, "solves", "task:" + task.id, source(link.page, link.section, link.slug));
      const lead = (leadsFor.get(task.id) || []).find((row) => row.slug === link.slug);
      if (lead) {
        addEdge(tool.id, "solves", "task:" + task.id, source(lead.page, lead.section, "checked " + lead.checked));
      }
      for (const auth of link.auths) {
        if (!tool.auth.includes(auth)) tool.auth.push(auth);
        addEdge(tool.id, "has_auth", "auth:" + auth, source(link.page, link.section, auth));
      }
    }
    for (const lead of leadsFor.get(task.id) || []) {
      if (linked.has(lead.slug)) continue;
      const tool = toolNodes.get(lead.slug);
      if (!tool) continue;
      linked.add(lead.slug);
      addEdge(tool.id, "solves", "task:" + task.id, source(lead.page, lead.section, "checked " + lead.checked));
    }
    if (linked.size) tasksWithChecked.push(task.id);
    else tasksWithoutChecked.push(task.id);
  }

  for (const edge of edgeMap.values()) edges.push(edge);
  nodes.sort((a, b) => a.id.localeCompare(b.id));
  edges.sort((a, b) => (a.from + a.rel + a.to).localeCompare(b.from + b.rel + b.to));
  const solves = edges.filter((edge) => edge.rel === "solves");
  return {
    schema: "agentready-evidence-graph/1",
    built_at: "2026-12-01",
    rule: "solves edges come only from Start here, Run it, Do it now, or How to build and install links to /tools/<slug>, plus data/lead-tools.json rows. A lead-tool row adds the vendor page and section as a source on that edge. The catalog list on the task page is not an edge. Auth, capability, category, and free_tier edges cite the field they came from. free_tier is the dated catalog object.",
    counts: {
      nodes: nodes.length,
      edges: edges.length,
      solves: solves.length,
      tasks_with_checked_tools: tasksWithChecked.length,
      tasks_without_checked_tools: tasksWithoutChecked.length,
      tools_with_free_tier: [...toolNodes.values()].filter((tool) => tool.free_tier).length,
    },
    tasks_without_checked_tools: tasksWithoutChecked.sort(),
    nodes,
    edges,
  };
}
