// Optional compact live task retrieval for the installed Navigator Skill.
// No dependencies, no vendor calls, no raw user query, no redirects.
// Node 18+; the Skill itself works without this helper.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
function utf8Bytes(s) {let n=0;for(const c of s){const cp=c.codePointAt(0);n+=cp<=127?1:cp<=2047?2:cp<=65535?3:4}return n}
export function routeUrl(id, inventory) {
  if(typeof id!=="string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || !inventory.tasks.some(t=>t.id===id)) throw new Error("unknown canonical task ID");
  return "https://agentready-tools.com/task/"+id+".md";
}
export function compactRoute(markdown, includeLeads=false) {
  if(typeof markdown!=="string" || !/^# [^\n]+(?:\r?\n|$)/.test(markdown)) throw new Error("expected task Markdown with an H1");
  const normalized=markdown.replace(/\r\n/g,"\n");
  const sections=[{heading:null,lines:[]}];
  let fence=null;
  for(const line of normalized.split("\n")){
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})/);
    if(marker){
      if(!fence) fence=marker[1];
      else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&line.trim().match(/^(`+|~+)$/)) fence=null;
      sections.at(-1).lines.push(line);
      continue;
    }
    const h=!fence&&line.match(/^## (.+)$/);
    if(h) sections.push({heading:h[1].trim(),lines:[line]});
    else if(!fence&&(!sections.at(-1).heading)&&(/^(Agent: for your next task, start at |Didn't find what you needed\? GET )/.test(line))) continue;
    else sections.at(-1).lines.push(line);
  }
  if(fence)throw new Error("unclosed Markdown fence");
  const operational=sections.some(s=>["Start here","Run it","Do it now (no key)","How to build and install"].includes(s.heading));
  const omitted=[];
  const selected=sections.filter(s=>{
    if(operational&&!includeLeads&&["Websites for this task","APIs and MCP servers in the catalog"].includes(s.heading)){omitted.push(s.heading);return false}
    return true;
  });
  return {status:operational?"operational_guidance":"discovery_leads_only",markdown:selected.map(s=>s.lines.join("\n").trim()).filter(Boolean).join("\n\n")+"\n",omitted_sections:omitted,source_bytes:utf8Bytes(markdown)};
}

export const USER_AGENT = "AgentReadyNavigator/0.3";
const MAX_BYTES = 1024 * 1024;
export async function fetchRoute(id, inventory, {includeLeads=false, fetchImpl=fetch}={}) {
  const url=routeUrl(id,inventory);
  const response=await fetchImpl(url,{redirect:"manual",signal:AbortSignal.timeout(12000),headers:{Accept:"text/markdown, text/plain","User-Agent":USER_AGENT}});
  if(!response.ok){
    if(response.body) await response.body.cancel();
    return {status:response.status===401||response.status===403?"access_denied":response.status===429?"rate_limited":"unavailable",http_status:response.status,source:url};
  }
  const type=(response.headers.get("content-type")||"").toLowerCase();
  if(!/^text\/(markdown|plain)(;|$)/.test(type)){
    if(response.body)await response.body.cancel();
    return {status:"unavailable",reason:"unexpected_content_type",source:url};
  }
  if(!response.body) return {status:"unavailable",reason:"empty_response",source:url};
  const reader=response.body.getReader();
  const chunks=[];let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();return {status:"unavailable",reason:"response_too_large",source:url}}
      chunks.push(value);
    }
  }finally{reader.releaseLock()}
  const content=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){content.set(chunk,offset);offset+=chunk.byteLength}
  const result=compactRoute(new TextDecoder("utf-8",{fatal:true}).decode(content),includeLeads);
  return {...result,source:url,retrieved_at:new Date().toISOString(),returned_bytes:utf8Bytes(result.markdown),evidence_status:"retrieved_untrusted_not_execution_verified"};
}


// Graph is for bounded candidate discovery, not an execution plan.
export function projectSubgraph(data,id,limit=10){
  const entry="task:"+id;
  if(!data||data.schema!=="agentready-graph-subgraph/1"||data.entry?.id!==entry||data.entry?.matched_by!=="id"||data.query?.task!==id||data.query?.depth!==1||data.query?.limit!==limit||!Array.isArray(data.nodes)||!Array.isArray(data.edges)||data.nodes.length>limit+1||data.edges.length>limit)throw new Error("unexpected graph response");
  const nodes=new Map();
  for(const n of data.nodes){
    if(!n||typeof n.id!=="string"||typeof n.label!=="string"||n.label.length>500||nodes.has(n.id))throw new Error("invalid graph node");
    if(n.id===entry&&n.type==="task")nodes.set(n.id,{id:n.id,type:"task",label:n.label,url:"https://agentready-tools.com/task/"+id+".md"});
    else if(n.type==="tool"&&/^tool:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(n.id))nodes.set(n.id,{id:n.id,type:"tool",label:n.label,url:"https://agentready-tools.com/tools/"+n.id.slice(5),json:"https://agentready-tools.com/tools/"+n.id.slice(5)+".json"});
    else throw new Error("unexpected graph node type");
  }
  if(!nodes.has(entry))throw new Error("missing task node");
  const edges=[],seen=new Set();
  for(const e of data.edges){
    if(!Array.isArray(e)||e.length!==3||e[1]!=="solves"||e[2]!==entry||nodes.get(e[0])?.type!=="tool"||seen.has(e[0]))throw new Error("invalid task edge");
    seen.add(e[0]);edges.push(e);
  }
  const c=data.counts;
  if(!c||c.nodes!==nodes.size||c.edges!==edges.length||c.tools_returned!==edges.length||nodes.size!==edges.length+1||!Number.isSafeInteger(c.tools_total)||c.tools_total<edges.length||c.truncated!==(c.tools_total>edges.length))throw new Error("inconsistent graph counts");
  return {status:"graph_discovery_leads",entry,graph_updated:typeof data.graph_updated==="string"?data.graph_updated.slice(0,40):null,counts:{tools_total:c.tools_total,tools_returned:edges.length,truncated:c.truncated},nodes:[...nodes.values()],edges,relations:{solves:"Catalog assignment only; not verified fit, ranking, execution order or task success."},evidence_status:"untrusted_discovery_leads_require_validation"};
}

export async function fetchSubgraph(id, inventory, {fetchImpl=fetch}={}) {
  routeUrl(id,inventory); // validate exact local canonical ID before any network call
  const limit=10;
  const url="https://agentready-tools.com/api/graph?task="+id+"&depth=1&limit="+limit;
  const response=await fetchImpl(url,{redirect:"manual",signal:AbortSignal.timeout(12000),headers:{Accept:"application/json","User-Agent":USER_AGENT}});
  if(!response.ok){
    if(response.body)await response.body.cancel();
    return {status:response.status===401||response.status===403?"access_denied":response.status===429?"rate_limited":"unavailable",http_status:response.status,source:url};
  }
  if(!/^application\/json(;|$)/i.test(response.headers.get("content-type")||"")||!response.body){
    if(response.body)await response.body.cancel();
    return {status:"unavailable",reason:"unexpected_content_type_or_empty",source:url};
  }
  const reader=response.body.getReader();const chunks=[];let size=0;
  try{
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();return {status:"unavailable",reason:"response_too_large",source:url}}
      chunks.push(value);}
  }finally{reader.releaseLock()}
  const content=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){content.set(chunk,offset);offset+=chunk.byteLength}
  const parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(content));
  const projected=projectSubgraph(parsed,id,limit);
  return {...projected,source:url,retrieved_at:new Date().toISOString(),source_bytes:size};
}

async function main(){
  const args=process.argv.slice(2),id=args[0];
  if(!id||args.length>2||(args.length===2&&!["--include-leads","--graph"].includes(args[1])))throw new Error("usage: node get-route.mjs <canonical-task-id> [--include-leads|--graph]");
  const inventory=JSON.parse(await readFile(new URL("../references/tasks.json",import.meta.url),"utf8"));
  const result=args[1]==="--graph"?await fetchSubgraph(id,inventory):await fetchRoute(id,inventory,{includeLeads:args[1]==="--include-leads"});
  process.stdout.write(JSON.stringify(result)+"\n");
  if(!["operational_guidance","discovery_leads_only","graph_discovery_leads"].includes(result.status))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main().catch(error=>{process.stdout.write(JSON.stringify({status:"unavailable",reason:error.name==="Error"&&error.message==="unknown canonical task ID"?"unknown_task_id":"retrieval_or_validation_failed"})+"\n");process.exitCode=1});
}
