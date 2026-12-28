import type { Gesture, Plan, SungNote, Syllable, BodyMix } from "../wasm/types.ts";
import type { RegisterControls } from "../wasm/singing.ts";
import {cleanSingingRelease} from "./release.ts";

export interface PerformanceNote { midi:number|null; beats:number; syllable:string; breath:number; vibrato:number|null; style:number|null; }
export interface Performance {format:"chimera-performance";version:1;name:string;bpm:number;notes:PerformanceNote[];}
export interface RegisterEvent {at:number;controls:RegisterControls;}
export interface PerformancePlan extends Plan {registerEvents:RegisterEvent[]; times:[number,number][]; rows:number[];}

/** Independent sustained notes and intervals, not a borrowed melody. */
export const PRACTICE:Performance={format:"chimera-performance",version:1,name:"声区与换气练习",bpm:72,notes:[
  {midi:57,beats:2,syllable:"ah",breath:1,vibrato:20,style:1},
  {midi:null,beats:1,syllable:"",breath:1,vibrato:0,style:1},
  {midi:57,beats:2,syllable:"ah",breath:0.9,vibrato:20,style:2},
  {midi:null,beats:1,syllable:"",breath:1,vibrato:0,style:2},
  {midi:64,beats:2,syllable:"ah",breath:1,vibrato:30,style:3},
  {midi:57,beats:2,syllable:"-",breath:1,vibrato:15,style:4},
]};
export function parsePerformance(json:string):Performance {
  if(json.length>200000) throw new Error("Performance exceeds 200 KB");
  const p=JSON.parse(json);
  const num=(v:unknown,lo:number,hi:number,path:string)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi) throw new Error(`${path}: expected ${lo}–${hi}`);return v;};
  const fields=(o:unknown,allowed:string[],path:string)=>{if(!o||typeof o!=="object"||Array.isArray(o)) throw new Error(`${path}: expected object`);for(const k of Object.keys(o))if(!allowed.includes(k)) throw new Error(`${path}.${k}: unknown field`);};
  fields(p,["format","version","name","bpm","notes"],"performance");
  if(p.format!=="chimera-performance"||p.version!==1) throw new Error("Unsupported performance format/version");
  if(typeof p.name!=="string"||!p.name.trim()||p.name.length>80)throw new Error("Invalid performance name");
  if(!Array.isArray(p.notes)||!p.notes.length||p.notes.length>256)throw new Error("Expected 1–256 rows");
  let canHold=false;
  const notes=p.notes.map((n:PerformanceNote,i:number)=>{
    fields(n,["midi","beats","syllable","breath","vibrato","style"],`row ${i+1}`);
    const midi=n.midi===null?null:num(n.midi,36,84,"MIDI");
    if(midi!==null&&!Number.isInteger(midi))throw new Error("MIDI must be integer");
    if(typeof n.syllable!=="string"||n.syllable.length>80)throw new Error("Invalid syllable");
    if(midi!==null&&n.syllable==="-"&&!canHold)throw new Error("Melisma requires a preceding voiced note");
    canHold=midi!==null;
    const style=n.style===null?null:num(n.style,0,4,"style");if(style!==null&&!Number.isInteger(style))throw new Error("style must be integer");
    return {midi,beats:num(n.beats,0.25,16,"beats"),syllable:n.syllable,breath:num(n.breath,0.5,1.2,"breath"),vibrato:n.vibrato===null?null:num(n.vibrato,0,80,"vibrato"),style};
  });
  const bpm=num(p.bpm,40,180,"BPM");
  if(notes.reduce((a: number,n:PerformanceNote)=>a+n.beats*60/bpm,0)>300)throw new Error("Performance exceeds five minutes");
  if(notes.every((n:PerformanceNote)=>n.midi===null))throw new Error("Performance has no voiced notes");
  return {format:"chimera-performance",version:1,name:p.name.trim(),bpm,notes};
}

/** Rest boundaries split phrases. Register changes run on the audio clock, not UI timers. */
export function compilePerformance(p:Performance,body:BodyMix,base:RegisterControls,
  syllables:(text:string)=>Syllable[],planSong:(notes:SungNote[],o:{body:BodyMix;bpm:number;t0:number;vibrato:number})=>Plan,defaultVibrato=35,optimizeRelease=true):PerformancePlan {
  const gestures:Gesture[]=[],segments:Plan["segments"]=[],registerEvents:RegisterEvent[]=[],times:[number,number][]=[],rows:number[]=[];
  const beat=60/p.bpm;let t=0.5,end=0.5;
  const vibratoSpans:{start:number;end:number;depth:number}[]=[];
  let phrase:SungNote[]=[],phraseStart=t;
  let phraseDynamics:Gesture[]=[];
  const phraseStarts:number[]=[],releases:{gesture:Gesture;phrase:number}[]=[];
  const flush=()=>{
    if(!phrase.length)return;
    const plan=planSong(phrase,{body,bpm:p.bpm,t0:phraseStart,vibrato:0});
    // Replace the planner's global vibrato with the explicit per-note envelopes.
    const combined={...plan,gestures:[...phraseDynamics,...plan.gestures]};
    const released=optimizeRelease?cleanSingingRelease(combined):combined;
    phraseStarts.push(plan.segments[0]?.t0??phraseStart);
    for(const gesture of released.gestures)if(gesture.label==="phonation release")releases.push({gesture,phrase:phraseStarts.length-1});
    gestures.push(...released.gestures.filter(g=>g.label!=="vibrato"));segments.push(...plan.segments);end=Math.max(end,plan.end);
    phrase=[];phraseDynamics=[];
  };
  for(let i=0;i<p.notes.length;i++) {
    const n=p.notes[i],duration=n.beats*beat;
    if(n.midi===null){flush();t+=duration;end=Math.max(end,t);continue;}
    if(base.physical) {
      const hz=440*2**((n.midi-69)/12);
      if(hz<130||hz>650)throw new Error(`Row ${i+1}: physical source supports 130–650 Hz; transpose this note`);
    }
    let syl:Syllable;
    if(n.syllable==="-") {
      const previous=phrase[phrase.length-1];if(!previous)throw new Error("Melisma cannot follow a rest");
      syl={...previous.syl,text:"-",onset:[],coda:[],melisma:true};
    } else {
      // In the performance format, ah (or an empty lyric) is the sustained
      // exercise vowel, as in the personal-voice preview. An unloaded English
      // dictionary's letter fallback otherwise invents a final /h/ for it.
      const text=n.syllable.trim();
      const read: Syllable[]=!text||text.toLowerCase()==="ah"?
        [{text:text||"ah",onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[],wordEnd:true,phraseEnd:false}]:syllables(text);
      if(read.length!==1)throw new Error(`Row ${i+1}: enter one syllable or '-'`);
      syl={...read[0],phraseEnd:false};
    }
    if(!phrase.length)phraseStart=t;
    phrase.push({midi:n.midi,beats:n.beats,syl});
    times.push([t,t+duration]);rows.push(i);
    registerEvents.push({at:t-0.08,controls:{...base,style:n.style??base.style}});
    // These are extra control gestures, never waveform edits. Respect stop consonants.
    phraseDynamics.push({t0:t,t1:t+duration-0.02,rampIn:Math.min(0.06,duration/4),rampOut:0.04,strength:4,targets:{breath:n.breath},label:"performance dynamics"});
    const vibrato=n.vibrato??defaultVibrato;
    const previous=vibratoSpans.at(-1);
    // A melisma keeps the same voiced gesture across pitch changes. Restarting
    // its delay/fade on every note chopped sustained vibrato into separate bursts.
    if(n.syllable==="-"&&previous&&previous.depth===vibrato&&Math.abs(previous.end-t)<1e-9)previous.end=t+duration;
    else vibratoSpans.push({start:t,end:t+duration,depth:vibrato});
    t+=duration;
  }
  flush();
  const omitted=new Set<Gesture>();
  for(const {gesture,phrase} of releases){
    const next=phraseStarts[phrase+1];
    if(next===undefined)continue;
    const hold=next-0.02-gesture.rampOut;
    if(hold<gesture.t0)omitted.add(gesture);
    else gesture.t1=Math.min(gesture.t1,hold);
  }
  if(omitted.size)for(let i=gestures.length-1;i>=0;i--)if(omitted.has(gestures[i]))gestures.splice(i,1);
  for(const span of vibratoSpans){
    const duration=span.end-span.start;
    if(span.depth>0&&duration>0.3)gestures.push({t0:span.start+0.22,t1:span.end-0.05,rampIn:Math.min(0.3,duration/3),rampOut:0.04,strength:4,targets:{vibrato:span.depth},label:"vibrato"});
  }
  registerEvents.push({at:end+0.3,controls:{...base}});
  return {gestures,segments,end,registerEvents,times,rows};
}
