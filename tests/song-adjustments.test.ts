import { afterEach,expect,test } from "bun:test";
import { applySong, neutralSong, validateSong, useSongAdjustments, SONG_STORAGE, settingsForSong } from "../src/ui/songAdjustments.ts";
import { validateProfile } from "../src/ui/voiceProfiles.ts";
import reference from "../src/ui/profiles/jay-reference.json";
import { initEngine } from "./harness.ts";
import { compilePerformance,parsePerformance } from "../src/song/performance.ts";
await initEngine();
const {ARTIC_SPECS,lyricsToSyllables,planSong}=await import("../src/wasm/engine.ts");
const originalStorage=globalThis.localStorage;
afterEach(()=>{Object.defineProperty(globalThis,"localStorage",{configurable:true,value:originalStorage});useSongAdjustments.setState({initialized:false,readFailed:false,kept:{},key:"",value:neutralSong(),error:""});});
test("song adjustments leave personal identity and habits immutable and respect limits",()=>{
  const p=validateProfile(reference,ARTIC_SPECS),before=JSON.stringify(p);
  const e=applySong(p,{...neutralSong(),pressure:1.2,vibrato:-10,attack:.1,breathiness:.4,style:2});
  expect(JSON.stringify(p)).toBe(before);expect(e.body).toEqual(p.body);expect(e.settings.structure).toEqual(p.settings.structure);
  expect(e.settings.register.damping).toBe(p.settings.register.damping);expect(e.settings.register.style).toBe(2);
  expect(e.vibrato).toBe(15);expect(e.settings.controls.attack).toBeCloseTo(.14);
  expect(e.settings.macros.pressure).toBeCloseTo(p.settings.macros.pressure!*1.2);
  expect(applySong(p,{...neutralSong(),vibrato:80}).vibrato).toBe(80);
  expect(applySong(p,{...neutralSong(),vibratoOff:true}).vibrato).toBe(0);
  expect(applySong(p,neutralSong())).toEqual(p);
});
test("song settings are isolated by song key and persisted without overwriting broken data",()=>{
  const storage=new Map<string,string>();Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)}});
  useSongAdjustments.getState().select("tune:one");useSongAdjustments.getState().edit({vibrato:-10});
  useSongAdjustments.getState().select("tune:two");expect(useSongAdjustments.getState().value.vibrato).toBe(0);
  expect(settingsForSong("tune:one").vibrato).toBe(-10);expect(useSongAdjustments.getState().key).toBe("tune:two");
  useSongAdjustments.getState().select("tune:one");expect(useSongAdjustments.getState().value.vibrato).toBe(-10);
  storage.set(SONG_STORAGE,"{");useSongAdjustments.setState({initialized:false,kept:{}});
  useSongAdjustments.getState().select("tune:one");useSongAdjustments.getState().edit({vibrato:5});
  expect(storage.get(SONG_STORAGE)).toBe("{");expect(useSongAdjustments.getState().error.length).toBeGreaterThan(0);
});
test("note inheritance uses song defaults while explicit zero vibrato and registration take priority",()=>{
  const p=validateProfile(reference,ARTIC_SPECS);
  const score=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:"exercise",bpm:90,notes:[
    {midi:57,beats:2,syllable:"ah",breath:1,vibrato:null,style:null},
    {midi:57,beats:2,syllable:"ah",breath:1,vibrato:0,style:1},
  ]}));
  const plan=compilePerformance(score,p.body,p.settings.register,t=>lyricsToSyllables(t,"en"),planSong,15);
  expect(plan.registerEvents.slice(0,2).map(e=>e.controls.style)).toEqual([4,1]);
  expect(plan.gestures.filter(g=>g.label==="vibrato").map(g=>g.targets.vibrato)).toEqual([15]);
  expect(()=>validateSong({...neutralSong(),vibrato:NaN})).toThrow();
  expect(()=>validateSong({...neutralSong(),unknown:2})).toThrow();
  const legacy=neutralSong() as Partial<ReturnType<typeof neutralSong>>;delete legacy.autoOctave;
  expect(validateSong(legacy).autoOctave).toBe(true);
  expect(()=>validateSong({...neutralSong(),autoOctave:3})).toThrow();
});
