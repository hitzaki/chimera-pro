import { expect,test } from "bun:test";
import { initEngine } from "./harness.ts";
import { emptySinging,defaultRegister,normalStructure } from "../src/wasm/singing.ts";
import { parseProfile,validateProfile,readProfiles,writeProfiles,PROFILE_STORAGE } from "../src/ui/voiceProfiles.ts";
import jayReference from "../src/ui/profiles/jay-reference.json";
await initEngine();
const {ARTIC_SPECS,DEFAULT_SOURCE}=await import("../src/wasm/engine.ts");
test("acoustically fitted reference satisfies the contract and keeps the coordinated physical source",()=>{
  const p=validateProfile(jayReference,ARTIC_SPECS);
  expect(p.name).toContain("声学拟合");expect(p.notes).toContain("模型估计");
  expect(p.settings.register.physical).toBe(true);
  expect(p.settings.register.style).toBe(4);
});
function profile(){return {format:"chimera-voice",version:1,name:"我的音色",notes:"组织实验",body:{female:0.2,child:0},settings:{register:defaultRegister(),controls:emptySinging(),structure:normalStructure(),macros:{...DEFAULT_SOURCE},vibratoDelay:0.2,vibratoFade:0.3},vibrato:35};}
test("voice profile exchange preserves independent automatic and manual parameters",()=>{
  const original=profile();original.settings.controls.source={openQuotient:0.8,effort:null};original.settings.controls.offsets={velum:0.01};
  const parsed=parseProfile(JSON.stringify(original),ARTIC_SPECS);
  expect(parsed as unknown).toEqual(original);
  parsed.settings.structure[0]=0.9;
  expect(original.settings.structure[0]).toBe(1);
});
test("invalid voice documents cannot reach an engine",()=>{
  for(const mutate of [
    (p:any)=>p.version=2,(p:any)=>p.settings.structure=[1,1],(p:any)=>p.settings.register.style=0.5,
    (p:any)=>p.settings.macros.pressure=999,(p:any)=>p.settings.controls.offsets.velum=99,
    (p:any)=>p.settings.controls.source.unknown=0.2,(p:any)=>p.body.child=NaN,
    (p:any)=>p.settings.register.physical="true",(p:any)=>p.settings.register.tension=Infinity,
    (p:any)=>p.settings.vibratoFade=0,(p:any)=>p.name="",(p:any)=>p.unknown=true,
  ]) {const p=profile();mutate(p);expect(()=>validateProfile(p,ARTIC_SPECS)).toThrow();}
  expect(()=>parseProfile(" ".repeat(100001),ARTIC_SPECS)).toThrow();
});
test("profile library round-trips and reports unavailable or corrupt storage",()=>{
  const data=new Map<string,string>();
  const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
  expect(readProfiles(storage,ARTIC_SPECS)).toEqual([]);
  const p=validateProfile(profile(),ARTIC_SPECS);writeProfiles(storage,[p]);
  expect(readProfiles(storage,ARTIC_SPECS)).toEqual([p]);
  data.set(PROFILE_STORAGE,"broken");expect(()=>readProfiles(storage,ARTIC_SPECS)).toThrow();
  expect(()=>writeProfiles({setItem:()=>{throw new Error("quota");}},[p])).toThrow("quota");
  expect(()=>writeProfiles(storage,Array(51).fill(p))).toThrow();
  const oversized={...p,notes:"x".repeat(50000)};
  expect(()=>writeProfiles(storage,Array(50).fill(oversized))).toThrow("2 MB");
});
