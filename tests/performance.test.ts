import {expect,test} from "bun:test";
import {PRACTICE,parsePerformance,compilePerformance} from "../src/song/performance.ts";
import {defaultRegister} from "../src/wasm/singing.ts";
import {initEngine,WasmVoice} from "./harness.ts";
await initEngine();
const {lyricsToSyllables,planSong}=await import("../src/wasm/engine.ts");
const body={female:0,child:0};

test("exercise ah is a pure vowel without an invented final h or a dictionary dependency",()=>{
  for(const syllable of ["ah","AH","", " ah "]){
    const p=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:"Pure vowel",bpm:120,
      notes:[{midi:57,beats:3,syllable,breath:1,vibrato:0,style:null}]}));
    let dictionaryCalls=0;
    const plan=compilePerformance(p,body,defaultRegister(),()=>{dictionaryCalls++;throw Error("dictionary is absent");},planSong);
    expect(dictionaryCalls).toBe(0);
    expect(plan.segments.map(s=>s.ipa)).toEqual(["ɑ"]);
    expect(plan.gestures.some(g=>g.label==="h")).toBe(false);
  }
  const p=parsePerformance(JSON.stringify({...PRACTICE,notes:[{...PRACTICE.notes[0],syllable:"off"}]}));
  let calls=0;
  compilePerformance(p,body,defaultRegister(),t=>{calls++;return lyricsToSyllables(t,"en");},planSong);
  expect(calls).toBe(1);
});

test("melisma carries vibrato through pitch changes instead of restarting its delay",()=>{
  const p=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:"Sustained vowel",bpm:120,
    notes:[57,59,60].map((midi,i)=>({midi,beats:1,syllable:i?"-":"ah",breath:1,vibrato:null,style:null}))}));
  const plan=compilePerformance(p,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong,35);
  const vibrato=plan.gestures.filter(g=>g.label==="vibrato");
  expect(vibrato).toHaveLength(1);
  expect(vibrato[0].t0).toBeCloseTo(0.72,8);
  expect(vibrato[0].t1).toBeCloseTo(1.95,8);
  expect(vibrato[0].rampIn).toBe(0.3);
  expect(plan.times).toEqual([[0.5,1],[1,1.5],[1.5,2]]);
  // A chain of short notes still carries a long vowel, even when no single
  // note would be long enough to start the vibrato gesture.
  const fast={...p,notes:p.notes.map(n=>({...n,beats:0.5}))};
  const fastPlan=compilePerformance(fast,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong,35);
  const fastVibrato=fastPlan.gestures.filter(g=>g.label==="vibrato");
  expect(fastVibrato).toHaveLength(1);
  expect(fastVibrato[0].t1).toBeCloseTo(1.2,8);
});

test("rests, new syllables and explicit vibrato changes interrupt a carried vibrato",()=>{
  const row=(syllable:string,vibrato:number|null=35,midi:number|null=57)=>({midi,beats:1,syllable,breath:1,vibrato,style:null});
  const p=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:"Explicit phrasing",bpm:100,
    notes:[row("ah"),row("-",0),row("-",20),row("ah",20),row("",0,null),row("ah",20)]}));
  const plan=compilePerformance(p,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong,35);
  const vibrato=plan.gestures.filter(g=>g.label==="vibrato");
  expect(vibrato.map(g=>g.targets.vibrato)).toEqual([35,20,20,20]);
  [0.72,1.92,2.52,3.72].forEach((at,i)=>expect(vibrato[i].t0).toBeCloseTo(at,8));
  expect(vibrato[0].t1).toBeCloseTo(1.05,8);
});
test("authored performance preserves explicit rests, notes and register timing",()=>{
  const p=parsePerformance(JSON.stringify(PRACTICE));
  const plan=compilePerformance(p,body,{...defaultRegister(),physical:true},t=>lyricsToSyllables(t,"en"),planSong);
  expect(plan.rows).toEqual([0,2,4,5]);
  expect(plan.times[1][0]-plan.times[0][1]).toBeCloseTo(60/p.bpm,6);
  expect(plan.registerEvents.map(e=>e.controls.style)).toEqual([1,2,3,4,0]);
  expect(plan.registerEvents.at(-1)!.at).toBeGreaterThan(plan.end);
  expect(plan.gestures.some(g=>g.label==="performance dynamics")).toBe(true);
  expect(plan.gestures.every(g=>Number.isFinite(g.t0)&&g.t1>=g.t0)).toBe(true);
});
test("performance rejects malformed, unsafe and out-of-range input",()=>{
  for(const edit of [
    (p:any)=>p.version=2,(p:any)=>p.notes=[],(p:any)=>p.notes[0].beats=-1,
    (p:any)=>p.notes[0].midi=57.5,(p:any)=>p.notes[0].style=5,(p:any)=>p.bpm=0,
    (p:any)=>p.notes[0].syllable="-",(p:any)=>p.notes[2].syllable="-",
    (p:any)=>p.notes[0].breath=10,(p:any)=>p.notes[0].vibrato=500,
    (p:any)=>p.notes[0].unknown=1,
  ]){const p=structuredClone(PRACTICE);edit(p);expect(()=>parsePerformance(JSON.stringify(p))).toThrow();}
  const low=structuredClone(PRACTICE);low.notes[0].midi=36;
  expect(()=>compilePerformance(low,body,{...defaultRegister(),physical:true},t=>lyricsToSyllables(t,"en"),planSong)).toThrow("130–650");
  const words=structuredClone(PRACTICE);words.notes[0].syllable="hello there";
  expect(()=>compilePerformance(words,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong)).toThrow("one syllable");
});
test("compiled exercise produces sound, silence in rests and release at the end",()=>{
  const plan=compilePerformance(PRACTICE,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong);
  const voice=new WasmVoice();voice.schedule(plan.gestures,0,true);
  const audio=voice.render(Math.ceil((plan.end+1)*48000));
  const rms=(a:number,b:number)=>{
    const part=audio.subarray(Math.floor(a*48000),Math.floor(b*48000));
    return Math.sqrt(part.reduce((n,x)=>n+x*x,0)/part.length);
  };
  expect(rms(0.8,1.3)).toBeGreaterThan(0.001);
  const restStart=plan.times[0][1];
  expect(rms(restStart+0.35,plan.times[1][0]-0.15)).toBeLessThan(0.003);
  expect(rms(plan.end+0.5,plan.end+0.9)).toBeLessThan(0.001);
});

test("ending closure is cleared before the next phrase's actual consonant onset",()=>{
  for(const beats of [0.25,0.5,1,2]){
    const p=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:"Release and next onset",bpm:120,notes:[
      {midi:57,beats:2,syllable:"ah",breath:1,vibrato:0,style:null},
      {midi:null,beats,syllable:"",breath:1,vibrato:0,style:null},
      {midi:60,beats:2,syllable:"la",breath:1,vibrato:0,style:null}]}));
    const plan=compilePerformance(p,body,defaultRegister(),t=>lyricsToSyllables(t,"en"),planSong);
    const next=plan.segments.find(s=>s.ipa==="l")!.t0;
    for(const g of plan.gestures.filter(g=>g.label==="phonation release"&&g.t0<next))expect(g.t1+g.rampOut).toBeLessThanOrEqual(next-0.019999);
  }
});
