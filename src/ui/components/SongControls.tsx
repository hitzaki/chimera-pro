import { useEffect } from "react";
import { useSing } from "../singing.ts";
import { useSingingControls } from "../singingControls.ts";
import { useSongAdjustments, applySong, neutralSong } from "../songAdjustments.ts";
import { captureVoice } from "../voiceLibrary.ts";
import { combineProfile } from "../voiceLibraryData.ts";
import { EncoderPages, type EncoderPage, type EncoderSpec } from "./Encoder.tsx";
import { PerformanceEditor } from "./PerformanceEditor.tsx";

export function SongControls({zh,locked}:{zh:boolean;locked:boolean}){
  const song=useSongAdjustments(),sing=useSing();useSingingControls();
  useEffect(()=>{useSongAdjustments.getState().select(`tune:${sing.tune}`);},[sing.tune]);
  const label=(cn:string,en:string)=>zh?cn:en;
  const voice=captureVoice(),base=combineProfile(voice.tone,voice.habit),effective=applySong(base,song.value);
  const dial=(key:Exclude<keyof typeof song.value,"vibratoOff"|"style"|"autoOctave">,cn:string,en:string,min:number,max:number,unit=""):EncoderSpec=>({
    label:label(cn,en),value:song.value[key],min,max,onChange:value=>song.edit({[key]:value}),
    format:v=>({value:(v>0&&key!=="pressure"?"+":"")+v.toFixed(key==="vibrato"?0:2),unit}),
  });
  const pages:EncoderPage[]=[
    {name:label("本曲表现","Song expression"),encoders:[dial("pressure","力度倍率","Breath multiplier",.5,1.5,"×"),dial("vibrato","颤音增减","Vibrato adjustment",-80,80,"cents"),dial("breathiness","气声增减","Breathiness adjustment",-.4,.4),dial("brightness","明亮度增减","Brightness adjustment",-.5,.5)]},
    {name:label("本曲起收音","Song phrasing"),encoders:[dial("attack","起音增减","Attack adjustment",-.1,.3,"s"),dial("release","收音增减","Release adjustment",-.2,.4,"s"),dial("glide","滑音增减","Glide adjustment",-.2,.3,"s"),dial("onsetBreath","起音气声增减","Onset breath adjustment",-1,1)]},
    {name:label("速度与音高","Tempo / pitch"),encoders:[
      {label:label("速度倍率","Tempo multiplier"),value:sing.tempo,min:.5,max:1.5,onChange:sing.setTempo,format:v=>({value:v.toFixed(2),unit:"×"})},
      {label:label("移调","Transpose"),value:sing.key,min:-12,max:12,step:1,onChange:v=>sing.setKey(Math.round(v)),format:v=>({value:String(v),unit:label("半音","semitones")})},
      dial("vibratoRate","颤音速率增减","Vibrato rate adjustment",-2,2,"Hz"),
    ]},
  ];
  const changed=JSON.stringify(song.value)!==JSON.stringify(neutralSong());
  return <div className="song-controls">
    <p className="song-context">{label("仅调整本歌曲，不修改个人音色或习惯。","These adjustments affect this song, not saved voices or habits.")}
      {song.key.startsWith("performance:")&&<span> · {song.key.slice(12)}</span>}
    </p>
    <EncoderPages label={label("本歌曲参数","Song parameters")} pages={pages}/>
    <div className="song-options">
      <label><input type="checkbox" checked={song.value.autoOctave} onChange={e=>song.edit({autoOctave:e.target.checked})}/>{label("预设曲调自动适配物理音域（整八度）","Fit preset tunes to physical range by octaves")}</label>
      <label><input type="checkbox" checked={song.value.vibratoOff} onChange={e=>song.edit({vibratoOff:e.target.checked})}/>{label("本曲关闭默认颤音","Disable default vibrato for this song")}</label>
      <label>{label("本曲默认唱法","Song registration")}<select aria-label={label("本曲默认唱法","Song registration")} value={song.value.style??"inherit"} onChange={e=>song.edit({style:e.target.value==="inherit"?null:Number(e.target.value)})}>
        <option value="inherit">{label("跟随个人习惯","Follow singing habits")}</option>
        {[["自定义组织","Custom tissue"],["胸声取向","Chest-like"],["假声取向","Falsetto-like"],["头声取向","Head-like"],["混声协调","Coordinated blend"]].map(([cn,en],i)=><option key={i} value={i}>{label(cn,en)}</option>)}
      </select></label>
      <button className="chip" disabled={!changed} onClick={song.reset}>{label("重置本曲调整","Reset song adjustments")}</button>
    </div>
    <p className="song-effective" role="status">{label("默认颤音：个人","Default vibrato: habits")} {base.vibrato.toFixed(0)} → {effective.vibrato.toFixed(0)} {label("音分；气压","cents; pressure")} {(effective.settings.macros.pressure??0).toFixed(2)} cmH₂O</p>
    {song.rangeShift!==0&&<p className="song-effective" role="status">{label("本次曲调音域适配：整曲","Octave fitting for this playback:")} {song.rangeShift>0?"+":""}{song.rangeShift} {label("半音，保留音程关系。谱面编排仍按明确音符校验。","semitones; intervals preserved. Authored performances retain explicit score pitches.")}</p>}
    <p className="singing-note">{label("编排中明确指定的音符设置优先；起收音与编排默认值在下次播放生效。", "Explicit note settings take priority. Phrasing and performance defaults apply on the next playback.")}</p>
    {song.error&&<p role="alert">{song.error}</p>}
    <PerformanceEditor zh={zh} locked={locked}/>
  </div>;
}
