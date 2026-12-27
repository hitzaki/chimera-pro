import { useEffect,useState } from "react";
import { parsePerformance } from "../../song/performance.ts";

interface LocalScore {id:string;name:string;path:string;draft:boolean;source:string;}
/** Optional workspace-local repertoire; copyrighted source material never ships in the repository. */
export function LocalScores({zh,locked,onLoad}:{zh:boolean;locked:boolean;onLoad:(json:string)=>void}){
  const label=(cn:string,en:string)=>zh?cn:en;
  const [items,setItems]=useState<LocalScore[]>([]),[selected,setSelected]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch('/shows/local-scores/catalog.json',{signal:controller.signal,cache:'no-store'}).then(async response=>{
      if(response.status===404)return;
      if(!response.ok)throw new Error('Local score catalog could not be read');
      const text=await response.text();if(text.length>100000)throw new Error('Local score catalog too large');
      const data=JSON.parse(text);
      if(data.format!=='chimera-local-scores'||data.version!==1||!Array.isArray(data.items)||data.items.length>100)throw new Error('Invalid local score catalog');
      const ids=new Set<string>();
      const rows=data.items.map((row:unknown)=>{
        if(!row||typeof row!=='object')throw new Error('Invalid local score entry');
        const r=row as LocalScore;
        if(typeof r.id!=='string'||!r.id||r.id.length>100||ids.has(r.id)||typeof r.name!=='string'||r.name.length>100||
          typeof r.source!=='string'||r.source.length>500||typeof r.draft!=='boolean'||typeof r.path!=='string'||!/^\/shows\/local-scores\/[a-zA-Z0-9_-]+\.json$/.test(r.path))throw new Error('Invalid local score entry');
        ids.add(r.id);return {id:r.id,name:r.name,path:r.path,source:r.source,draft:r.draft};
      });
      if(!controller.signal.aborted)setItems(rows);
    }).catch(e=>{if(!controller.signal.aborted)setError(String(e));});
    return()=>controller.abort();
  },[]);
  const importText=(text:string)=>{
    const score=parsePerformance(text);onLoad(JSON.stringify(score,null,2));setError("");
  };
  return <div className="local-scores">
    <p>{label("曲谱只改变歌词、音符和节奏，不改变当前音色。转谱草案需要校对，不能当作官方谱。", "Scores change words, notes and rhythm, not the selected voice. Transcription drafts require checking; they are not official scores.")}</p>
    {items.length>0&&<>
      <label>{label("本地参考曲谱","Local reference scores")}<select aria-label={label("本地参考曲谱","Local reference scores")} disabled={locked||busy} value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">{label("请选择","Choose a score")}</option>
        {items.map(item=><option key={item.id} value={item.id}>{item.name}{item.draft?label("（待校对）"," (draft)"):""}</option>)}
      </select></label>
      <button className="chip" disabled={!selected||locked||busy} onClick={async()=>{
        setBusy(true);setError("");
        try{const item=items.find(i=>i.id===selected)!;const response=await fetch(item.path,{cache:'no-store'});
          if(!response.ok)throw new Error('Local score could not be read');importText(await response.text());}
        catch(e){setError(String(e instanceof Error?e.message:e));}finally{setBusy(false);}
      }}>{label("载入本地曲谱","Load local score")}</button>
      {selected&&<p>{items.find(i=>i.id===selected)?.source}</p>}
    </>}
    <label className="score-file-label">{label("导入曲谱 JSON","Import performance JSON")}<input type="file" accept=".json,application/json" disabled={locked||busy} aria-label={label("导入曲谱 JSON","Import performance JSON")} onChange={async e=>{
      const input=e.currentTarget,file=input.files?.[0];if(!file)return;
      try{if(file.size>200000)throw new Error('Performance exceeds 200 KB');importText(await file.text());}
      catch(error){setError(String(error instanceof Error?error.message:error));}finally{input.value="";}
    }}/></label>
    {error&&<p role="alert">{error}</p>}
  </div>;
}
