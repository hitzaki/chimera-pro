import { useEffect,useRef,useState } from "react";
import { PRACTICE,parsePerformance,compilePerformance } from "../../song/performance.ts";
import { renderPerformance } from "../../song/renderPerformance.ts";
import { ARTIC_SPECS,lyricsToSyllables,planSong } from "../../wasm/engine.ts";
import { useSingingControls,singingGestures } from "../singingControls.ts";
import { validateProfile } from "../voiceProfiles.ts";
import { g2p,zh as mandarin } from "../speech.ts";
import { hasHan } from "../../wasm/engine.ts";
import { useStore } from "../store.ts";
import { playPerformance,stopSinging,useSing } from "../singing.ts";
import { applySong,settingsForSong,useSongAdjustments } from "../songAdjustments.ts";
import { LocalScores } from "./LocalScores.tsx";
import {useVoiceChoice} from "../voiceChoice.ts";

const KEPT="chimera-pro.performance.v1";
export function PerformanceEditor({zh,locked}:{zh:boolean;locked:boolean}) {
  const label=(cn:string,en:string)=>zh?cn:en;
  const [json,setJson]=useState(()=>{try{return localStorage.getItem(KEPT)??JSON.stringify(PRACTICE,null,2);}catch{return JSON.stringify(PRACTICE,null,2);}});
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const [starting,setStarting]=useState(false);
  const [rendering,setRendering]=useState(false),[progress,setProgress]=useState(0),[audio,setAudio]=useState("");
  const abort=useRef<AbortController|null>(null);
  useEffect(()=>()=>{abort.current?.abort();},[]);
  useEffect(()=>()=>{if(audio)URL.revokeObjectURL(audio);},[audio]);
  const playing=useSing(s=>s.playing);
  const validate=()=>{const p=parsePerformance(json);setInfo(`${p.name} · ${p.notes.length} · ${p.bpm} BPM`);return p;};
  const run=(f:()=>void)=>{try{f();setError("");}catch(e){setError(e instanceof Error?e.message:String(e));}};
  return <details className="singing-section"><summary>{label("演唱编排 · 音符 / 换气 / 唱法","Performance · notes / rests / registration")}</summary>
    <LocalScores zh={zh} locked={locked||starting} onLoad={text=>{setJson(text);setInfo(label("已载入，可播放、编辑或保存编排。","Loaded. Play, edit or save the performance."));setError("");}}/>
    <p>{label("每行指定 MIDI 音高、拍数、一个音节、气息目标、颤音音分与唱法编号（0 自定、1 胸、2 假、3 头、4 混）。颤音或唱法填 null 时跟随个人习惯与本曲调整，明确数值优先。midi 为 null 表示休止，音节 - 延续元音。","Each row sets MIDI pitch, beats, syllable, breath, vibrato and style (0 custom, 1 chest, 2 falsetto, 3 head, 4 blend). Null vibrato/style inherits habits plus song adjustments; explicit values take priority. Null MIDI is a rest; '-' continues a vowel.")}</p>
    <textarea aria-label={label("演唱编排 JSON","Performance JSON")} rows={12} spellCheck={false} maxLength={200000} value={json} onChange={e=>{setJson(e.target.value);setInfo("");}}/>
    <div className="profile-actions">
      <button className="chip" disabled={locked||starting} onClick={()=>run(()=>setJson(JSON.stringify(PRACTICE,null,2)))}>{label("载入声区练习","Load registration exercise")}</button>
      <button className="chip" onClick={()=>run(()=>{validate();})}>{label("校验编排","Validate performance")}</button>
      <button className="chip" disabled={locked||starting} onClick={()=>run(()=>{const p=validate();useSongAdjustments.getState().select(`performance:${p.name}`);})}>{label("调整本编排的演唱参数","Adjust this performance")}</button>
      <button className="chip" onClick={()=>run(()=>{const p=validate();localStorage.setItem(KEPT,JSON.stringify(p));})}>{label("保存编排","Save performance")}</button>
      <button className="chip" disabled={locked||starting} onClick={async()=>{
        setStarting(true);setError("");
        try{const p=validate();await playPerformance(p,useStore.getState().body,()=>useStore.getState().start());}
        catch(e){setError(e instanceof Error?e.message:String(e));}
        finally{setStarting(false);}
      }}>{label("播放编排","Play performance")}</button>
      <button className="chip" disabled={!playing&&!starting} onClick={()=>stopSinging()}>{label("停止编排","Stop performance")}</button>
      <button className="chip" disabled={rendering||starting} onClick={async()=>{
        setRendering(true);setProgress(0);setError("");abort.current=new AbortController();
        try {
          const p=validate(),s=useSingingControls.getState(),base=useStore.getState(),sing=useSing.getState();
          if(sing.lang==="en")await g2p.load().catch(()=>{});
          if(p.notes.some(n=>hasHan(n.syllable)))await mandarin.load().catch(()=>{});
          const profile=validateProfile(applySong({format:"chimera-voice",version:1,name:p.name,notes:"",body:base.body,settings:{register:s.register,controls:s.controls,structure:s.structure,macros:{...base.source,...s.macros},vibratoDelay:s.vibratoDelay,vibratoFade:s.vibratoFade},vibrato:sing.vibrato},settingsForSong(`performance:${p.name}`)),ARTIC_SPECS);
          const plan=compilePerformance(p,base.body,profile.settings.register,text=>lyricsToSyllables(text,sing.lang,sing.dialect),planSong,profile.vibrato,useVoiceChoice.getState().id!=="male");
          plan.gestures=singingGestures(plan.gestures);
          const wav=await renderPerformance(plan,profile,setProgress,abort.current.signal);
          setAudio(URL.createObjectURL(new Blob([wav],{type:"audio/wav"})));
        }catch(e){setError(e instanceof Error?e.message:String(e));}
        finally{setRendering(false);abort.current=null;}
      }}>{label("离线生成 WAV","Render WAV offline")}</button>
      {rendering&&<button className="chip" onClick={()=>abort.current?.abort()}>{label("取消生成","Cancel render")}</button>}
    </div>
    {rendering&&<p role="status">{Math.round(progress*100)}%</p>}
    {audio&&<><audio aria-label={label("编排试听 WAV","Rendered performance WAV")} controls src={audio}/>
      <a className="chip" href={audio} download="chimera-performance.wav">{label("保存 WAV","Save WAV")}</a></>}
    {info&&<p role="status">{info}</p>}{error&&<p role="alert">{error}</p>}
  </details>;
}
