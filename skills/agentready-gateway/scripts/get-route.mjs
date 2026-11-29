// Optional compact live task retrieval for the installed Gateway Skill.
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

const MAX_BYTES = 1024 * 1024;
export async function fetchRoute(id, inventory, {includeLeads=false, fetchImpl=fetch}={}) {
  const url=routeUrl(id,inventory);
  const response=await fetchImpl(url,{redirect:"manual",signal:AbortSignal.timeout(12000),headers:{Accept:"text/markdown, text/plain","User-Agent":"AgentReadyGateway/0.2"}});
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

async function main(){
  const args=process.argv.slice(2),id=args[0];
  if(!id||args.length>2||(args.length===2&&args[1]!=="--include-leads"))throw new Error("usage: node get-route.mjs <canonical-task-id> [--include-leads]");
  const inventory=JSON.parse(await readFile(new URL("../references/tasks.json",import.meta.url),"utf8"));
  const result=await fetchRoute(id,inventory,{includeLeads:args[1]==="--include-leads"});
  process.stdout.write(JSON.stringify(result)+"\n");
  if(!["operational_guidance","discovery_leads_only"].includes(result.status))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main().catch(error=>{process.stdout.write(JSON.stringify({status:"unavailable",reason:error.name==="Error"&&error.message==="unknown canonical task ID"?"unknown_task_id":"retrieval_or_validation_failed"})+"\n");process.exitCode=1});
}
