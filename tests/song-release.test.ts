import {expect,test} from "bun:test";
import {cleanSingingRelease,SINGING_RELEASE_TAG} from "../src/song/release.ts";
import type {Plan} from "../src/wasm/types.ts";
import {initEngine,WasmVoice} from "./harness.ts";
await initEngine();
const {planSong,planNoteOn}=await import("../src/wasm/engine.ts");
const plan=(kind="vowel"):Plan=>({end:2,segments:[{ipa:kind==="vowel"?"ɑ":"f",kind,t0:1,t1:2}],gestures:[
  {t0:.5,t1:2.015,rampIn:.04,rampOut:.05,strength:1,targets:{breath:1},label:"breath"},
  {t0:1,t1:1.98,rampIn:.06,rampOut:.04,strength:4,targets:{breath:.9},label:"performance dynamics"},
  {t0:2.06,t1:2.1,rampIn:.15,rampOut:.06,strength:2,targets:{abduction:.22},label:"exhale"},
  {t0:1.22,t1:1.95,rampIn:.3,rampOut:.04,strength:4,targets:{vibrato:35},label:"vibrato"},
]});
test("vowel release coordinates pressure and dynamics without an added exhalation",()=>{
  const original=plan(),copy=structuredClone(original),next=cleanSingingRelease(original);
  expect(next.gestures.some(g=>g.label==="exhale")).toBe(false);
  for(const g of next.gestures.filter(g=>g.targets.breath!==undefined)){
    expect(g.t1).toBe(1.95);expect(g.t1+g.rampOut).toBeLessThanOrEqual(2);
  }
  expect(next.gestures.find(g=>g.label==="vibrato")).toBe(original.gestures.at(-1));
  expect(next.gestures.at(-1)!.targets.closure).toBe(1);
  expect(next.segments).toBe(original.segments);expect(next.end).toBe(original.end);
  expect(original).toEqual(copy);expect(cleanSingingRelease(next)).toEqual(next);
});
test("unknown segment kinds, empty plans and earlier phrase releases stay untouched",()=>{
  const consonant=plan("consonant");expect(cleanSingingRelease(consonant)).toBe(consonant);
  const empty={...plan(),segments:[]};expect(cleanSingingRelease(empty)).toBe(empty);
  const earlier={...plan().gestures[2],t0:.3,t1:.4};
  const p=plan();p.gestures.unshift(earlier);
  expect(cleanSingingRelease(p).gestures[0]).toBe(earlier);
  const short=plan();short.segments[0].t0=1.9;
  expect(cleanSingingRelease(short).gestures[0].t1).toBeCloseTo(1.975,8);
});

for(const midi of [55,57,64])test(`actual vowel release at MIDI ${midi} lowers the high-frequency tail and preserves the held sound`,()=>{
    const before=planSong([{midi,beats:3,syl:{text:"ah",onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[],wordEnd:true,phraseEnd:false}}],
      {body:{female:0,child:0},bpm:120,t0:.5,vibrato:0});
    const after=cleanSingingRelease(before),end=before.segments.at(-1)!.t1;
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
});

test("final nasals retain their gestures; obstruents retain oral articulation and release hold",()=>{
  for(const coda of ["n","m","ŋ","f","s","t","k"]){
    const before=planSong([{midi:57,beats:3,syl:{text:coda,onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[{ipa:coda}],wordEnd:true,phraseEnd:false}}],
      {body:{female:0,child:0},bpm:120,t0:.5,vibrato:0});
    const after=cleanSingingRelease(before),closure=after.gestures.at(-1)!;
    if(["n","m","ŋ"].includes(coda))expect(after.gestures.slice(0,-1)).toEqual(before.gestures);
    else expect(after.gestures.slice(0,-1).filter(g=>g.targets.breath===undefined)).toEqual(before.gestures.filter(g=>g.targets.breath===undefined));
    expect(closure.tag).toBe(SINGING_RELEASE_TAG);
    const begin=closure.t0-closure.rampIn;
    if(["f","s","t","k"].includes(coda)){
      const aspiration=before.gestures.filter(g=>g.targets.abduction!==undefined&&g.label!=="exhale"&&g.t1>=before.segments.at(-1)!.t0);
      if(["t","k"].includes(coda))for(const g of aspiration)expect(begin+1e-9).toBeGreaterThanOrEqual(g.t1);
      else expect(begin).toBeGreaterThanOrEqual(before.segments.at(-1)!.t1-0.015001);
    }
  }
});

test("a new live note releases the ending hold instead of being muted",()=>{
  const syl={text:"ah",onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[],wordEnd:true,phraseEnd:false};
  const plan=cleanSingingRelease(planSong([{midi:57,beats:3,syl}],{body:{female:0,child:0},bpm:120,t0:.5,vibrato:0}));
  const levels=[];
  for(const cancel of [false,true]){
    const voice=new WasmVoice();voice.schedule(plan.gestures,0,true);voice.render(Math.ceil((plan.end+.4)*48000));
    if(cancel)voice.release(SINGING_RELEASE_TAG);
    voice.schedule(planNoteOn(syl,60,{body:{female:0,child:0},vibrato:0,tag:100}),.006);
    const audio=voice.render(12000).subarray(4800);
    levels.push(Math.sqrt(audio.reduce((s,x)=>s+x*x,0)/audio.length));
  }
  expect(levels[1]).toBeGreaterThan(0.01);
  expect(levels[0]).toBeLessThan(levels[1]*0.2);
});

for(const coda of ["f","s","p","t","k","tɕ"])test(`final ${coda} keeps its audible cue and loses the post-release hiss`,()=>{
  const before=planSong([{midi:57,beats:3,syl:{text:coda,onset:[],nucleus:{ipa:"ɑ",stress:1},coda:[{ipa:coda}],wordEnd:true,phraseEnd:false}}],
    {body:{female:0,child:0},bpm:120,t0:.5,vibrato:0});
  const after=cleanSingingRelease(before),end=before.segments.at(-1)!.t1;
  const render=(p:Plan)=>{const voice=new WasmVoice();voice.schedule(p.gestures,0,true);return voice.render(Math.ceil((end+.3)*48000));};
  const a=render(before),b=render(after);
  const lightStop=["p","t","k"].includes(coda);
  const prefix=Math.floor((lightStop?before.segments.at(-1)!.t0:end-.02)*48000);
  expect(a.subarray(0,prefix)).toEqual(b.subarray(0,prefix));
  if(lightStop){
    const window=(audio:Float32Array)=>audio.subarray(Math.floor((end-.025)*48000),Math.floor((end+.04)*48000));
    const rms=(audio:Float32Array)=>Math.sqrt(audio.reduce((sum,x)=>sum+x*x,0)/audio.length);
    const oldRelease=rms(window(a)),newRelease=rms(window(b));
    expect(newRelease).toBeGreaterThan(0.001);
    expect(newRelease).toBeGreaterThan(oldRelease*0.05);
    expect(newRelease).toBeLessThan(oldRelease);
  }
  const highTail=(x:Float32Array)=>{
    let low=0,sum=0,count=0;const coef=1-Math.exp(-2*Math.PI*3000/48000);
    for(let i=0;i<x.length;i++){low+=coef*(x[i]-low);if(i>=(end+.04)*48000&&i<(end+.14)*48000){sum+=(x[i]-low)**2;count++;}}
    return Math.sqrt(sum/count);
  };
  expect(highTail(b)).toBeLessThan(highTail(a)*0.5);
});
