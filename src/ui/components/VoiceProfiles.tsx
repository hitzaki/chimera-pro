import { useState } from "react";
import { ARTIC_SPECS } from "../../wasm/engine.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { useSingingControls } from "../singingControls.ts";
import { useStore } from "../store.ts";
import { useSing } from "../singing.ts";
import { parseProfile, readProfiles, validateProfile, writeProfiles, type VoiceProfile } from "../voiceProfiles.ts";
import jayReference from "../profiles/jay-reference.json";

export function VoiceProfiles({zh,locked}:{zh:boolean;locked:boolean}) {
  const label=(cn:string,en:string)=>zh?cn:en;
  const [loaded]=useState(()=>{
    try{return {profiles:readProfiles(localStorage,ARTIC_SPECS),error:""};}catch(e){return {profiles:[] as VoiceProfile[],error:String(e)};}
  });
  const [error,setError]=useState(loaded.error);
  const [profiles,setProfiles]=useState<VoiceProfile[]>(loaded.profiles);
  const [selected,setSelected]=useState(-1);
  const [name,setName]=useState("");
  const [notes,setNotes]=useState("");
  const [json,setJson]=useState("");
  const [baseline,setBaseline]=useState<VoiceProfile|null>(null);
  const capture=(title:string):VoiceProfile=>{
    const s=useSingingControls.getState(),base=useStore.getState();
    return validateProfile({format:"chimera-voice",version:1,name:title,notes,body:base.body,
      settings:{register:s.register,controls:s.controls,structure:s.structure,macros:{...base.source,...s.macros},vibratoDelay:s.vibratoDelay,vibratoFade:s.vibratoFade},vibrato:useSing.getState().vibrato},ARTIC_SPECS);
  };
  const run=(action:()=>void)=>{try{action();setError("");}catch(e){setError(String(e instanceof Error?e.message:e));}};
  const persist=(next:VoiceProfile[])=>{writeProfiles(localStorage,next);setProfiles(next);};
  const apply=(p:VoiceProfile)=>{
    if(locked || useSing.getState().playing || useStore.getState().heldNotes.length || (engine.latest?.t.gate??0)>0.01) throw new Error(label("请先停止并等待尾音结束。","Stop and wait for the release first."));
    // Apply complete state with overrides before the body rebuild, so no stale profile leaks through.
    useSingingControls.getState().edit(structuredClone(p.settings));
    useStore.getState().setBody(p.body);
    useSing.getState().setVibrato(p.vibrato);
    setName(p.name);setNotes(p.notes);
  };
  return <details className="singing-section voice-profiles"><summary>{label("音色档案 · 保存 / 对比 / 导入导出","Voice profiles · save / compare / exchange")}</summary>
    <p>{label("档案保存体型、声源、组织、器官偏移与演唱时序；不保存歌词或旋律。应用与对比需停播。","Profiles keep body, source, tissue, articulation offsets and singing timing; lyrics and melodies are separate. Stop before applying or comparing.")}</p>
    <label>{label("档案名称","Profile name")} <input aria-label={label("档案名称","Profile name")} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>{label("调音备注与依据","Tuning notes and evidence")} <textarea aria-label={label("调音备注与依据","Tuning notes and evidence")} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <label>{label("本地档案","Local profiles")} <select aria-label={label("本地档案","Local profiles")} value={selected} onChange={e=>{const index=Number(e.target.value);setSelected(index);if(profiles[index]){setName(profiles[index].name);setNotes(profiles[index].notes);}}}>
      <option value={-1}>{label("请选择","Select a profile")}</option>{profiles.map((p,i)=><option key={i} value={i}>{p.name}</option>)}
    </select></label>
    <div className="profile-actions">
      <button className="chip" onClick={()=>run(()=>{const p=capture(name);persist([...profiles,p]);setSelected(profiles.length);})}>{label("另存档案","Save new profile")}</button>
      <button className="chip" disabled={selected<0} onClick={()=>run(()=>{const next=[...profiles];next[selected]=capture(name);persist(next);})}>{label("覆盖档案","Update profile")}</button>
      <button className="chip" disabled={locked||selected<0} onClick={()=>run(()=>{setBaseline(capture(label("对比基线","Comparison baseline")));apply(profiles[selected]);})}>{label("应用并记住基线","Apply and keep baseline")}</button>
      <button className="chip" disabled={locked||!baseline} onClick={()=>run(()=>{const current=capture(name||label("当前音色","Current voice"));apply(baseline!);setBaseline(current);})}>{label("交换 A / B","Swap A / B")}</button>
      <button className="chip" disabled={selected<0} onClick={()=>run(()=>{persist(profiles.filter((_,i)=>i!==selected));setSelected(-1);})}>{label("删除档案","Delete profile")}</button>
      <button className="chip" onClick={()=>run(()=>setJson(JSON.stringify(capture(name),null,2)))}>{label("导出到 JSON","Export to JSON")}</button>
    </div>
    <label>{label("档案 JSON","Profile JSON")} <textarea aria-label={label("档案 JSON","Profile JSON")} spellCheck={false} maxLength={100000} value={json} onChange={e=>setJson(e.target.value)}/></label>
    <button className="chip" onClick={()=>run(()=>{const p=parseProfile(json,ARTIC_SPECS);persist([...profiles,p]);setSelected(profiles.length);setName(p.name);setNotes(p.notes);})}>{label("校验并导入档案","Validate and import profile")}</button>
    <button className="chip" onClick={()=>run(()=>{const p=validateProfile(jayReference,ARTIC_SPECS);setJson(JSON.stringify(p,null,2));setName(p.name);setNotes(p.notes);})}>{label("载入周杰伦参考档案","Load Jay Chou reference profile")}</button>
    <p>{label("参考档案已用本地分离人声做声学拟合与合成验证。参数是模型估计，不是真人器官实测，听感仍待评。载入后先校验导入，再停播应用。","The reference profile was acoustically fitted and checked against separated local vocals. Values are model estimates, not measured anatomy; listening similarity remains unverified. Validate/import, then apply while stopped.")}</p>
    {error&&<p role="alert">{error}</p>}
  </details>;
}
