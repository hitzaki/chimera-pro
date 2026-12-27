import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ARTIC_KEYS, ARTIC_SPECS } from "../../wasm/engine.ts";
import { useStore } from "../store.ts";
import { useSingingControls } from "../singingControls.ts";
import { toneEntries,habitEntries,useVoiceLibrary,chooseTone,chooseHabit } from "../voiceLibrary.ts";
import { SingingControlsPanel } from "./SingingControls.tsx";
import { AnatomyView } from "./AnatomyView.tsx";
import { engine } from "../../audio/AudioEngine.ts";
import { startVoicePreview,stopSinging } from "../singing.ts";
import { useSongAdjustments } from "../songAdjustments.ts";

export interface EditorRequest {kind:"tone"|"habit";action:"new"|"edit"|"manage"}
export function ProfileDialog({request,zh,onClose}:{request:EditorRequest;zh:boolean;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),state=useVoiceLibrary();
  const alive=useRef(true),[previewing,setPreviewing]=useState(false),[starting,setStarting]=useState(false);
  const offsets=useSingingControls(v=>v.controls.offsets),artic=useStore(v=>v.artic);
  const label=(cn:string,en:string)=>zh?cn:en;
  const preview={...artic};
  for(const key of ARTIC_KEYS)preview[key]=Math.max(ARTIC_SPECS[key].min,Math.min(ARTIC_SPECS[key].max,preview[key]+(offsets[key]??0)));
  useEffect(()=>{
    alive.current=true;
    useSongAdjustments.setState({preview:true});
    if(!ref.current?.open)ref.current?.showModal();
    if(request.action==="manage")ref.current?.querySelectorAll<HTMLDetailsElement>(".profile-management").forEach(d=>d.open=true);
    const timer=setInterval(()=>setPreviewing((engine.latest?.t.gate??0)>.01),150);
    // Removing the dialog closes it. Calling close() in effect cleanup would emit a delayed
    // close event during StrictMode's setup/cleanup rehearsal and dismiss the live editor.
    return()=>{alive.current=false;clearInterval(timer);stopSinging();useSongAdjustments.setState({preview:false});};
  },[request]);
  const title=request.kind==="tone"?label("音色档案","Voice profile"):label("演唱习惯","Singing habits");
  return createPortal(<dialog ref={ref} className="profile-dialog" data-layout="overlay" aria-label={title} tabIndex={-1}
    onCancel={event=>{event.preventDefault();onClose();}}
    onClose={event=>{if(!event.currentTarget.open)onClose();}}>
    <header className="profile-dialog-head"><h2>{request.action==="new"?label("新增","New "):request.action==="manage"?label("管理","Manage "):label("编辑","Edit ")}{title}</h2>
      <button className="chip" onClick={onClose} aria-label={label("关闭档案窗口","Close profile editor")}>{label("完成","Done")}</button>
    </header>
    <div className="profile-dialog-body">
      <p className="profile-editor-help">{label("这里调整个人档案；本歌曲的临时调整仍保留。关闭后保留本次试听设置，点击保存才写入档案。","Edit personal settings here; song adjustments remain separate. Closing keeps unsaved audition settings; Save writes the profile.")}</p>
      <div className="profile-actions"><button className="chip" disabled={starting} onClick={async()=>{
        if(previewing){stopSinging();return;}
        setStarting(true);await useStore.getState().start();
        if(alive.current&&useStore.getState().started)startVoicePreview(useStore.getState().body);
        if(alive.current)setStarting(false);
      }}>{previewing?label("停止试听","Stop preview"):label("试听个人档案 · ah","Preview personal settings · ah")}</button></div>
      {request.action==="manage"&&<label className="profile-editor-help">{label("选择要管理的档案","Select a profile to manage")}<select aria-label={label("管理档案列表","Manage profile list")} disabled={state.busy} value={request.kind==="tone"?state.toneId:state.habitId} onChange={e=>void(request.kind==="tone"?chooseTone(e.target.value):chooseHabit(e.target.value))}>
        {request.kind==="habit"&&<option value="recommended">{label("随音色推荐","Voice recommendation")}</option>}
        {(request.kind==="tone"?toneEntries():habitEntries()).map(e=><option value={e.id} key={e.id}>{e.data.name}</option>)}
      </select></label>}
      {request.kind==="tone"&&<details className="profile-preview" open><summary>{label("器官与结构预览","Organ / anatomy preview")}</summary>
        <p>{previewing?label("试听中：显示引擎实际器官位置。","Preview playing: actual engine articulation."):label("静态预览显示器官偏移与已应用的结构，不是演唱时的实际咬字位置。","Static preview shows organ offsets and applied anatomy, not the constrained articulation during singing.")}</p>
        <AnatomyView previewArtic={previewing?undefined:preview} readOnly/>
      </details>}
      <SingingControlsPanel area={request.kind} newEntry={request.action==="new"}/>
    </div>
  </dialog>,document.body);
}
