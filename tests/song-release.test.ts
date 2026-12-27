import {expect,test} from "bun:test";
import {cleanVowelRelease} from "../src/song/release.ts";
import type {Plan} from "../src/wasm/types.ts";
import {initEngine,WasmVoice} from "./harness.ts";
await initEngine();
const {planSong}=await import("../src/wasm/engine.ts");
const plan=(kind="vowel"):Plan=>({end:2,segments:[{ipa:kind==="vowel"?"ɑ":"f",kind,t0:1,t1:2}],gestures:[
  {t0:.5,t1:2.015,rampIn:.04,rampOut:.05,strength:1,targets:{breath:1},label:"breath"},
  {t0:1,t1:1.98,rampIn:.06,rampOut:.04,strength:4,targets:{breath:.9},label:"performance dynamics"},
  {t0:2.06,t1:2.1,rampIn:.15,rampOut:.06,strength:2,targets:{abduction:.22},label:"exhale"},
  {t0:1.22,t1:1.95,rampIn:.3,rampOut:.04,strength:4,targets:{vibrato:35},label:"vibrato"},
]});
test("vowel release coordinates pressure and dynamics without an added exhalation",()=>{
  const original=plan(),copy=structuredClone(original),next=cleanVowelRelease(original);
  expect(next.gestures.some(g=>g.label==="exhale")).toBe(false);
  for(const g of next.gestures.filter(g=>g.targets.breath!==undefined)){
    expect(g.t1).toBe(1.95);expect(g.t1+g.rampOut).toBeLessThanOrEqual(2);
  }
  expect(next.gestures.at(-1)).toBe(original.gestures.at(-1));
  expect(next.segments).toBe(original.segments);expect(next.end).toBe(original.end);
  expect(original).toEqual(copy);expect(cleanVowelRelease(next)).toEqual(next);
});
test("final consonants, empty plans and earlier phrase releases stay untouched",()=>{
  const consonant=plan("consonant");expect(cleanVowelRelease(consonant)).toBe(consonant);
  const empty={...plan(),segments:[]};expect(cleanVowelRelease(empty)).toBe(empty);
  const earlier={...plan().gestures[2],t0:.3,t1:.4};
  const p=plan();p.gestures.unshift(earlier);
  expect(cleanVowelRelease(p).gestures[0]).toBe(earlier);
  const short=plan();short.segments[0].t0=1.9;
  expect(cleanVowelRelease(short).gestures[0].t1).toBeCloseTo(1.975,8);
});

test("actual vowel release lowers the high-frequency tail and preserves the held sound",()=>{
  for(const midi of [55,57,64]){
    const before=planSong([{midi,beats:3,syl:{text:"ah",onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[],wordEnd:true,phraseEnd:false}}],
      {body:{female:0,child:0},bpm:120,t0:.5,vibrato:0});
    const after=cleanVowelRelease(before),end=before.segments.at(-1)!.t1;
    const render=(p:Plan)=>{const voice=new WasmVoice();voice.schedule(p.gestures,0,true);return voice.render(Math.ceil((end+.5)*48000));};
    const a=render(before),b=render(after);
    expect(a.subarray(0,Math.floor((end-.2)*48000))).toEqual(b.subarray(0,Math.floor((end-.2)*48000)));
    const tail=(x:Float32Array)=>{
      let low=0,sum=0,n=0;const alpha=1-Math.exp(-2*Math.PI*3000/48000);
      for(let i=0;i<x.length;i++){low+=alpha*(x[i]-low);if(i>=(end+.04)*48000&&i<(end+.14)*48000){sum+=(x[i]-low)**2;n++;}}
      return Math.sqrt(sum/n);
    };
    expect(tail(b)).toBeLessThan(tail(a)*0.5);
    const late=b.subarray(Math.floor((end+.3)*48000),Math.floor((end+.4)*48000));
    expect(Math.sqrt(late.reduce((s,x)=>s+x*x,0)/late.length)).toBeLessThan(1e-4);
  }
});
