import {afterEach,expect,test} from "bun:test";
import {browserVoicePreset} from "../src/ui/voicePresets.ts";
import {baseProfile} from "../src/ui/voiceLibraryData.ts";
import {readVoiceChoice,VOICE_CHOICE_STORAGE,useVoiceChoice} from "../src/ui/voiceChoice.ts";
import {initEngine} from "./harness.ts";
import {compilePerformance,PRACTICE} from "../src/song/performance.ts";
import {useSongAdjustments,neutralSong,SONG_STORAGE} from "../src/ui/songAdjustments.ts";
await initEngine();
const {DEFAULT_SOURCE,lyricsToSyllables,planSong}=await import("../src/wasm/engine.ts");
afterEach(()=>useVoiceChoice.setState({id:"latest-d"}));
test("reference voice retains the original defaults; D matches the accepted deterministic parametric settings",()=>{
 const reference=browserVoicePreset("male",DEFAULT_SOURCE),base=baseProfile(DEFAULT_SOURCE);
 expect({...reference,name:base.name}).toEqual(base);
 const d=browserVoicePreset("latest-d",DEFAULT_SOURCE);
 expect(d.settings.register.physical).toBe(false);expect(d.body).toEqual({female:0,child:0});
 expect(d.settings.macros).toEqual({...DEFAULT_SOURCE,drift:0,roughness:0,vibratoDepth:0});
 expect(d.settings.controls.source).toEqual({jitter:0,shimmer:0});
 expect(d.settings.structure).toEqual([1,1,1,1]);expect(d.settings.controls.offsets).toEqual({});
});
test("old and unknown stored selections default to D without writing the old archive",()=>{
 for(const value of [null,"jay","female","legacy-0","steady","{"]){
  const seen:string[]=[];
  expect(readVoiceChoice({getItem:key=>{seen.push(key);return value;}})).toBe("latest-d");
  expect(seen).toEqual([VOICE_CHOICE_STORAGE]);
 }
 expect(readVoiceChoice({getItem:()=>"male"})).toBe("male");
});
test("reference performances bypass D release gestures while optimized performances retain them",()=>{
 const body={female:0,child:0},register=browserVoicePreset("male",DEFAULT_SOURCE).settings.register;
 const reference=compilePerformance(PRACTICE,body,register,t=>lyricsToSyllables(t,"en"),planSong,35,false);
 const d=compilePerformance(PRACTICE,body,register,t=>lyricsToSyllables(t,"en"),planSong,35,true);
 expect(reference.gestures.some(g=>g.label==="phonation release")).toBe(false);
 expect(reference.gestures.some(g=>g.label==="exhale")).toBe(true);
 expect(d.gestures.some(g=>g.label==="phonation release")).toBe(true);
 expect(reference.times).toEqual(d.times);expect(reference.segments).toEqual(d.segments);
});
test("reference and D song adjustments use separate stores and ignore the previous archive",()=>{
 const previous=globalThis.localStorage,records=new Map<string,string>([["chimera-pro.song-adjustments.v1","{broken old data}"]]);
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(k:string)=>records.get(k)??null,setItem:(k:string,v:string)=>records.set(k,v)}});
 const fresh=()=>useSongAdjustments.setState({initialized:false,kept:{},readFailed:false,key:"",value:neutralSong(),error:""});
 try{
  fresh();useVoiceChoice.setState({id:"latest-d"});useSongAdjustments.getState().select("tune:sample");useSongAdjustments.getState().edit({pressure:1.2});
  fresh();useVoiceChoice.setState({id:"male"});useSongAdjustments.getState().select("tune:sample");expect(useSongAdjustments.getState().value.pressure).toBe(1);
  useSongAdjustments.getState().edit({pressure:.8});
  fresh();useVoiceChoice.setState({id:"latest-d"});useSongAdjustments.getState().select("tune:sample");expect(useSongAdjustments.getState().value.pressure).toBe(1.2);
  expect(records.has(SONG_STORAGE)).toBe(true);expect(records.has(`${SONG_STORAGE}.reference`)).toBe(true);
  expect(records.get("chimera-pro.song-adjustments.v1")).toBe("{broken old data}");
 }finally{Object.defineProperty(globalThis,"localStorage",{configurable:true,value:previous});fresh();}
});
