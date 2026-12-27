import { useEffect } from "react";
import { useLocale } from "../i18n.ts";
import { useSingingControls } from "../singingControls.ts";
import { useStore } from "../store.ts";
import { useSing } from "../singing.ts";
import { toneSound, habitSound } from "../voiceLibraryData.ts";
import { useVoiceLibrary, initializeVoiceLibrary, toneEntries, habitEntries, selectedTone, selectedHabit, captureVoice, chooseTone, chooseHabit } from "../voiceLibrary.ts";

export function VoicePicker(){
  const zh=useLocale()==="zh-CN",s=useVoiceLibrary();
  useSingingControls();useStore(v=>v.body);useStore(v=>v.source);useSing(v=>v.vibrato);
  useEffect(()=>{void initializeVoiceLibrary();},[]);
  const label=(cn:string,en:string)=>zh?cn:en;
  const current=captureVoice();
  const toneDirty=toneSound(current.tone)!==toneSound(selectedTone());
  const habitDirty=habitSound(current.habit)!==habitSound(selectedHabit());
  const builtin:Record<string,string>=zh?{male:"默认男声",female:"默认女声",child:"默认童声",jay:"周杰伦参考 · 声学拟合 v1",natural:"自然",steady:"平稳"}:
    {male:"Default male",female:"Default female",child:"Default child",jay:"Jay Chou reference · acoustic fit v1",natural:"Natural",steady:"Steady"};
  return <div className="voice-picker">
    <label>{label("音色","Voice")}<select aria-label={label("选择音色","Choose voice")} disabled={s.busy} value={s.toneId} onChange={e=>void chooseTone(e.target.value)}>
      {toneEntries().map(e=><option key={e.id} value={e.id}>{builtin[e.id]??e.data.name}</option>)}
    </select></label>
    <label>{label("演唱习惯","Singing habits")}<select aria-label={label("选择演唱习惯","Choose singing habits")} disabled={s.busy} value={s.habitId} onChange={e=>void chooseHabit(e.target.value)}>
      <option value="recommended">{label("随音色推荐","Voice recommendation")}</option>
      {habitEntries().map(e=><option key={e.id} value={e.id}>{builtin[e.id]??e.data.name}</option>)}
    </select></label>
    <span className="voice-picker-hint">{s.busy?label("正在停止演唱并切换…","Stopping and switching…"):
      toneDirty||habitDirty?label(`${toneDirty?"音色":""}${toneDirty&&habitDirty?"、":""}${habitDirty?"习惯":""}已修改，可在编辑区保存`,`${toneDirty?"Voice":""}${toneDirty&&habitDirty?" / ":""}${habitDirty?"Habits":""} modified; save in the editor`):
      label("选择即应用；切换会停止当前演唱。","Selections apply immediately and stop the current performance.")}</span>
    {s.notice&&<span className="voice-picker-hint" role="status">{label("已应用，可以开始演唱。","Applied. Ready to sing.")}</span>}
    {s.error&&<span className="voice-picker-error" role="alert">{s.error}</span>}
  </div>;
}
