import { useEffect } from "react";
import { useLocale } from "../i18n.ts";
import { useVoiceLibrary, initializeVoiceLibrary, chooseTone } from "../voiceLibrary.ts";

export function VoicePicker(){
  const zh=useLocale()==="zh-CN",s=useVoiceLibrary();
  useEffect(()=>{void initializeVoiceLibrary();},[]);
  const label=(cn:string,en:string)=>zh?cn:en;
  return <div className="voice-picker">
    <label>{label("人声","Voice")}<select aria-label={label("选择音色","Choose voice")} disabled={s.busy} value={s.toneId} onChange={e=>void chooseTone(e.target.value)}>
      <option value="male">{label("默认男声 · 原版参考","Default male · original reference")}</option>
      <option value="latest-d">{label("D · 当前优化","D · current optimized voice")}</option>
    </select></label>
    <button className="chip" disabled={s.busy} onClick={()=>void chooseTone(s.toneId)}>{label("恢复所选声音","Restore selected voice")}</button>
    <span className="voice-picker-hint">{s.busy?label("正在停止演唱并切换…","Stopping and switching…"):
      s.toneId==="male"?label("原版参数化男声与原版收声，用于对照。","Original parametric male voice and release, for comparison."):
      label("与最新 D 试听相同的参数化配置，包含收声优化。","The latest D parametric configuration with optimized endings.")}</span>
    {s.notice&&<span className="voice-picker-hint" role="status">{label("已应用，可以开始演唱。","Applied. Ready to sing.")}</span>}
    {s.error&&<span className="voice-picker-error" role="alert">{s.error}</span>}
  </div>;
}
