import {expect,test} from "bun:test";
import {PRACTICE,parsePerformance,compilePerformance} from "../src/song/performance.ts";
import {defaultRegister} from "../src/wasm/singing.ts";
import {initEngine,WasmVoice} from "./harness.ts";
await initEngine();
const {lyricsToSyllables,planSong}=await import("../src/wasm/engine.ts");
const body={female:0,child:0};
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
