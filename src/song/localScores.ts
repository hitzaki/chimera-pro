import {parsePerformance} from "./performance.ts";
export interface LocalScoreEntry {id:string;name:string;path:string;draft:boolean;source:string;menu?:boolean;}
export function parseLocalCatalog(text:string):LocalScoreEntry[]{
  if(text.length>100000)throw Error("Local score catalog too large");
  const data=JSON.parse(text);
  if(data.format!=="chimera-local-scores"||data.version!==1||!Array.isArray(data.items)||data.items.length>100)throw Error("Invalid local score catalog");
  const ids=new Set<string>();
  return data.items.map((r:LocalScoreEntry)=>{
    if(!r||typeof r!=="object"||typeof r.id!=="string"||!r.id||r.id.length>100||ids.has(r.id)||typeof r.name!=="string"||r.name.length>100||
      typeof r.source!=="string"||r.source.length>500||typeof r.draft!=="boolean"||typeof r.path!=="string"||!/^\/shows\/local-scores\/[a-zA-Z0-9_-]+\.json$/.test(r.path)||
      (r.menu!==undefined&&typeof r.menu!=="boolean"))throw Error("Invalid local score entry");
    ids.add(r.id);return {id:r.id,name:r.name,path:r.path,source:r.source,draft:r.draft,menu:r.menu};
  });
}
export async function loadLocalCatalog(signal?:AbortSignal){
  const response=await fetch('/shows/local-scores/catalog.json',{signal,cache:'no-store'});
  if(response.status===404)return [];
  if(!response.ok)throw Error("Local score catalog could not be read");
  return parseLocalCatalog(await response.text());
}
export async function loadLocalScore(entry:LocalScoreEntry){
  // Apply the same-origin path validation even to callers outside the catalog loader.
  parseLocalCatalog(JSON.stringify({format:"chimera-local-scores",version:1,items:[entry]}));
  const response=await fetch(entry.path,{cache:'no-store'});
  if(!response.ok)throw Error("Local score could not be read");
  return parsePerformance(await response.text());
}
