import { test,expect } from "bun:test";
import { initEngine } from "./harness.ts";
import { splitProfile,combineProfile,baseProfile,parseVoiceDocument,readLibrary,writeLibrary,LIBRARY_STORAGE,toneSound,habitSound } from "../src/ui/voiceLibraryData.ts";
import { PROFILE_STORAGE,validateProfile } from "../src/ui/voiceProfiles.ts";
import reference from "../src/ui/profiles/jay-reference.json";
await initEngine();
const {ARTIC_SPECS,DEFAULT_SOURCE}=await import("../src/wasm/engine.ts");
function parts(){return splitProfile(validateProfile(reference,ARTIC_SPECS),DEFAULT_SOURCE);}

test("a migrated reference retains every audible setting except score-controlled base pitch",()=>{
  const {tone,habit}=parts(),p=combineProfile(tone,habit);
  expect(p.body).toEqual(reference.body);
  expect(p.settings.register).toEqual(reference.settings.register);
  expect(p.settings.controls).toEqual({...reference.settings.controls,enabled:false});
  expect([...p.settings.structure]).toEqual(reference.settings.structure);
  for(const [key,value] of Object.entries(reference.settings.macros))if(key!=="f0")expect(p.settings.macros[key as keyof typeof p.settings.macros]).toEqual(value);
  expect(p.vibrato).toBe(reference.vibrato);
});
test("changing habits cannot replace the timbre's body tissue or source overrides",()=>{
  const {tone,habit}=parts(),before=toneSound(tone);
  const other=structuredClone(habit);other.vibrato=0;other.timing.attack=.2;other.register.style=2;other.macros.pressure=8;
  const result=splitProfile(combineProfile(tone,other),DEFAULT_SOURCE);
  expect(toneSound(result.tone)).toBe(before);
  expect(result.habit.vibrato).toBe(0);expect(result.habit.register.style).toBe(2);
  const newTone=splitProfile(baseProfile(DEFAULT_SOURCE),DEFAULT_SOURCE).tone;
  expect(habitSound(splitProfile(combineProfile(newTone,other),DEFAULT_SOURCE).habit)).toBe(habitSound(other));
});
test("independent documents round-trip, reject cross-domain fields and invalid values",()=>{
  const {tone,habit}=parts();
  expect(parseVoiceDocument(JSON.stringify(tone),ARTIC_SPECS,DEFAULT_SOURCE)).toEqual({tone});
  expect(parseVoiceDocument(JSON.stringify(habit),ARTIC_SPECS,DEFAULT_SOURCE)).toEqual({habit});
  expect(()=>parseVoiceDocument(JSON.stringify({...habit,body:tone.body}),ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
  expect(()=>parseVoiceDocument(JSON.stringify({...tone,register:{...tone.register,style:2}}),ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
  expect(()=>parseVoiceDocument(JSON.stringify({...habit,vibrato:81}),ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
  expect(()=>parseVoiceDocument(JSON.stringify({...habit,version:2}),ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
  expect(()=>parseVoiceDocument(JSON.stringify({...tone,source:null}),ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
});
test("legacy migration is read-only and preserves a linked recommendation plus independent habit",()=>{
  const map=new Map([[PROFILE_STORAGE,JSON.stringify([reference])]]);
  const storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);}};
  const old=map.get(PROFILE_STORAGE),library=readLibrary(storage,ARTIC_SPECS,DEFAULT_SOURCE);
  expect(map.size).toBe(1);expect(library.tones).toHaveLength(1);expect(library.habits).toHaveLength(1);
  expect(library.tones[0].data.recommended).toEqual(library.habits[0].data);
  library.toneId="legacy-0";library.habitId="legacy-0";
  writeLibrary(storage,library);expect(readLibrary(storage,ARTIC_SPECS,DEFAULT_SOURCE)).toEqual(library);
  expect(map.get(PROFILE_STORAGE)).toBe(old);
  const bad=structuredClone(library);bad.tones.push(bad.tones[0]);map.set(LIBRARY_STORAGE,JSON.stringify(bad));
  expect(()=>readLibrary(storage,ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
});
test("storage failures and capacity overflow are visible before overwriting a library",()=>{
  const library={tones:[],habits:[],toneId:"male",habitId:"recommended"};
  expect(()=>writeLibrary({setItem(){throw new Error("quota");}},library)).toThrow("quota");
  const tone=parts().tone;let wrote=false;
  expect(()=>writeLibrary({setItem(){wrote=true;}},{...library,tones:Array.from({length:51},(_,i)=>({id:`t${i}`,data:tone}))})).toThrow();
  expect(wrote).toBe(false);
  expect(()=>readLibrary({getItem:()=>"{"},ARTIC_SPECS,DEFAULT_SOURCE)).toThrow();
});
