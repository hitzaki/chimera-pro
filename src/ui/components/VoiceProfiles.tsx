import { useEffect, useState, useRef } from "react";
import { ARTIC_SPECS, DEFAULT_SOURCE } from "../../wasm/engine.ts";
import { parseVoiceDocument, type Timbre, type SingingHabit } from "../voiceLibraryData.ts";
import { useVoiceLibrary, captureVoice, selectedTone, selectedHabit, savePart, importParts, restorePart, deletePart } from "../voiceLibrary.ts";

/** Management is secondary; applying a preset lives in the top-left picker. */
export function VoiceProfiles({zh,locked,kind,newEntry=false}:{zh:boolean;locked:boolean;kind:"tone"|"habit";newEntry?:boolean}) {
  const label=(cn:string,en:string)=>zh?cn:en,s=useVoiceLibrary();
  const data=kind==="tone"?selectedTone():selectedHabit(),id=kind==="tone"?s.toneId:s.habitId;
  const custom=(kind==="tone"?s.tones:s.habits).some(e=>e.id===id);
  const saved=useRef(false);
  const [name,setName]=useState(newEntry?"":data.name),[notes,setNotes]=useState(data.notes);
  const [json,setJson]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
  useEffect(()=>{if(!newEntry||saved.current){setName(data.name);setNotes(data.notes);setNotice("");}},[id,data.name,data.notes,newEntry]);
  const run=(fn:()=>void)=>{try{fn();setError("");}catch(e){setError(String(e instanceof Error?e.message:e));}};
  const title=label(kind==="tone"?"音色":"习惯",kind==="tone"?"voice":"habits");
  const save=(update:boolean)=>run(()=>{saved.current=true;savePart(kind,name,notes,update);setNotice(label("已保存，可在左上角直接选择。","Saved. Available in the top-left selector."));});
  const exported=():Timbre|SingingHabit=>{
    const current=captureVoice(),value=kind==="tone"?current.tone:current.habit;
    return {...value,name:name.trim()||data.name,notes};
  };
  return <div className="voice-profiles">
    <div className="profile-fields">
      <label>{label(`${title}名称`,kind==="tone"?"Voice name":"Habit name")}<input aria-label={label(`${title}名称`,kind==="tone"?"Voice name":"Habit name")} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>{label("备注", "Notes")}<textarea aria-label={label(`${title}备注`,`${title} notes`)} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    </div>
    <div className="profile-actions">
      <button className="chip" disabled={s.busy||locked} onClick={()=>save(false)}>{label(`另存为新${title}`,"Save as new")}</button>
      <button className="chip" disabled={s.busy||locked||!custom} onClick={()=>save(true)}>{label(`保存到当前${title}`,"Save changes")}</button>
      <button className="chip" disabled={s.busy} onClick={()=>void restorePart(kind)}>{label(`恢复已保存的${title}`,"Restore saved settings")}</button>
    </div>
    <details className="profile-management"><summary>{label("档案管理 · 导入 / 导出 / 删除","Manage · import / export / delete")}</summary>
      <p>{label("导入只保存档案，不会改变当前声音；导入后在左上角选择。兼容旧版完整音色档案，会拆分为音色和习惯。","Import stores presets without changing the voice. Select them at the top left. Legacy combined profiles are split into voice and habits.")}</p>
      <div className="profile-actions">
        <button className="chip" onClick={()=>run(()=>setJson(JSON.stringify(exported(),null,2)))}>{label(`导出当前${title}`,"Export current settings")}</button>
        <button className="chip" disabled={s.busy||locked||!custom} onClick={()=>run(()=>{void deletePart(kind);})}>{label(`删除当前${title}`,"Delete selected preset")}</button>
      </div>
      <label>{label("档案内容（JSON）","Profile document (JSON)")}<textarea aria-label={label(`${title}档案内容`,`${title} document`)} spellCheck={false} maxLength={100000} value={json} onChange={e=>setJson(e.target.value)}/></label>
      <button className="chip" onClick={()=>run(()=>{importParts(parseVoiceDocument(json,ARTIC_SPECS,DEFAULT_SOURCE));setNotice(label("已导入，请在左上角选择。","Imported. Select it at the top left."));})}>{label("导入档案","Import presets")}</button>
    </details>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </div>;
}
