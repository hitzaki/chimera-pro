import { useEffect, useState } from "react";
import { useLocale } from "../i18n.ts";
import { useSingingControls } from "../singingControls.ts";
import { useStore } from "../store.ts";
import { useSing } from "../singing.ts";
import { toneSound, habitSound } from "../voiceLibraryData.ts";
import { useVoiceLibrary, initializeVoiceLibrary, toneEntries, habitEntries, selectedTone, selectedHabit, captureVoice, chooseTone, chooseHabit } from "../voiceLibrary.ts";
import { stopForVoiceEditor } from "../voiceLibrary.ts";
import { ProfileDialog, type EditorRequest } from "./ProfileDialog.tsx";

export function VoicePicker(){
  const zh=useLocale()==="zh-CN",s=useVoiceLibrary();
  const [editor,setEditor]=useState<EditorRequest|null>(null);
  useSingingControls();useStore(v=>v.body);useStore(v=>v.source);useSing(v=>v.vibrato);
  useEffect(()=>{void initializeVoiceLibrary();},[]);
  const label=(cn:string,en:string)=>zh?cn:en;
  const current=captureVoice();
  const choose=async(kind:"tone"|"habit",value:string)=>{
    if(!value.startsWith("@"))return void(kind==="tone"?chooseTone(value):chooseHabit(value));
    try{await stopForVoiceEditor();setEditor({kind,action:value.slice(1) as EditorRequest["action"]});}
    catch(e){useVoiceLibrary.setState({error:String(e)});}
  };
  const toneDirty=toneSound(current.tone)!==toneSound(selectedTone());
  const habitDirty=habitSound(current.habit)!==habitSound(selectedHabit());
  const builtin:Record<string,string>=zh?{male:"默认男声",female:"默认女声",child:"默认童声",jay:"周杰伦参考 · 声学拟合 v1",natural:"自然",steady:"平稳"}:
    {male:"Default male",female:"Default female",child:"Default child",jay:"Jay Chou reference · acoustic fit v1",natural:"Natural",steady:"Steady"};
  return <div className="voice-picker">
    <label>{label("音色","Voice")}<select aria-label={label("选择音色","Choose voice")} disabled={s.busy} value={s.toneId} onChange={e=>void choose("tone",e.target.value)}>
      {toneEntries().map(e=><option key={e.id} value={e.id}>{builtin[e.id]??e.data.name}</option>)}
      <optgroup label={label("档案操作","Profile actions")}><option value="@new">{label("＋ 新增音色…","＋ New voice…")}</option><option value="@edit">{label("编辑当前音色…","Edit current voice…")}</option><option value="@manage">{label("管理音色档案…","Manage voices…")}</option></optgroup>
    </select></label>
    <label>{label("演唱习惯","Singing habits")}<select aria-label={label("选择演唱习惯","Choose singing habits")} disabled={s.busy} value={s.habitId} onChange={e=>void choose("habit",e.target.value)}>
      <option value="recommended">{label("随音色推荐","Voice recommendation")}</option>
      {habitEntries().map(e=><option key={e.id} value={e.id}>{builtin[e.id]??e.data.name}</option>)}
      <optgroup label={label("档案操作","Profile actions")}><option value="@new">{label("＋ 新增演唱习惯…","＋ New singing habits…")}</option><option value="@edit">{label("编辑当前演唱习惯…","Edit current habits…")}</option><option value="@manage">{label("管理演唱习惯…","Manage singing habits…")}</option></optgroup>
    </select></label>
    <span className="voice-picker-hint">{s.busy?label("正在停止演唱并切换…","Stopping and switching…"):
      toneDirty||habitDirty?label(`${toneDirty?"音色":""}${toneDirty&&habitDirty?"、":""}${habitDirty?"习惯":""}已修改，可从菜单编辑并保存`,`${toneDirty?"Voice":""}${toneDirty&&habitDirty?" / ":""}${habitDirty?"Habits":""} modified; edit and save from the menu`):
      label("选择即应用；切换会停止当前演唱。","Selections apply immediately and stop the current performance.")}</span>
    {s.notice&&<span className="voice-picker-hint" role="status">{label("已应用，可以开始演唱。","Applied. Ready to sing.")}</span>}
    {s.error&&<span className="voice-picker-error" role="alert">{s.error}</span>}
    {editor&&<ProfileDialog request={editor} zh={zh} onClose={()=>setEditor(null)}/>}
  </div>;
}
