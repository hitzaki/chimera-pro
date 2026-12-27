import type { VoiceSource } from "../wasm/types.ts";
import { defaultRegister, emptySinging, normalStructure } from "../wasm/singing.ts";
import { validateProfile, readProfiles, type ArticRanges, type VoiceProfile } from "./voiceProfiles.ts";

export const TONE_MACROS = ["voiced", "breathiness", "tension", "fry", "roughness", "brightness"] as const;
export const HABIT_MACROS = ["pressure", "glide", "vibratoDepth", "vibratoRate", "drift"] as const;
type Settings = VoiceProfile["settings"];
export interface SingingHabit {
  format: "chimera-habits"; version: 1; name: string; notes: string;
  register: Pick<Settings["register"], "style" | "transition" | "tension">;
  timing: Pick<Settings["controls"], "attack" | "release" | "onsetBreath" | "glide">;
  macros: Pick<VoiceSource, typeof HABIT_MACROS[number]>;
  vibrato: number; vibratoDelay: number | null; vibratoFade: number | null;
}
export interface Timbre {
  format: "chimera-timbre"; version: 1; name: string; notes: string;
  body: VoiceProfile["body"]; structure: Settings["structure"];
  register: Pick<Settings["register"], "physical" | "weight" | "adduction" | "damping">;
  source: Settings["controls"]["source"]; offsets: Settings["controls"]["offsets"];
  macros: Pick<VoiceSource, typeof TONE_MACROS[number]>;
  recommended: SingingHabit;
}
export interface Entry<T> { id: string; data: T }
export interface VoiceLibrary {
  tones: Entry<Timbre>[]; habits: Entry<SingingHabit>[];
  toneId: string; habitId: string;
}
export const LIBRARY_STORAGE = "chimera-pro.voice-library.v2";
function pick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T,K> {
  return Object.fromEntries(keys.map(key=>[key,value[key]])) as Pick<T,K>;
}
export function baseProfile(source: VoiceSource): VoiceProfile {
  return {format:"chimera-voice",version:1,name:"Default",notes:"",body:{female:0,child:0},
    settings:{register:defaultRegister(),controls:emptySinging(),structure:normalStructure(),macros:{...source},vibratoDelay:null,vibratoFade:null},vibrato:35};
}
export function splitProfile(p: VoiceProfile, defaults: VoiceSource): {tone:Timbre;habit:SingingHabit} {
  const s=p.settings, m={...defaults,...s.macros};
  const habit:SingingHabit={format:"chimera-habits",version:1,name:p.name,notes:p.notes,
    register:pick(s.register,["style","transition","tension"]),
    timing:pick(s.controls,["attack","release","onsetBreath","glide"]),macros:pick(m,HABIT_MACROS),
    vibrato:p.vibrato,vibratoDelay:s.vibratoDelay,vibratoFade:s.vibratoFade};
  const tone:Timbre={format:"chimera-timbre",version:1,name:p.name,notes:p.notes,body:structuredClone(p.body),structure:[...s.structure],
    register:pick(s.register,["physical","weight","adduction","damping"]),source:{...s.controls.source},offsets:{...s.controls.offsets},
    macros:pick(m,TONE_MACROS),recommended:structuredClone(habit)};
  return {tone,habit};
}
export function combineProfile(tone:Timbre,habit:SingingHabit):VoiceProfile {
  return {format:"chimera-voice",version:1,name:tone.name,notes:tone.notes,body:structuredClone(tone.body),
    settings:{register:{...tone.register,...habit.register},structure:[...tone.structure],
      controls:{enabled:false,source:{...tone.source},offsets:{...tone.offsets},...habit.timing},
      macros:{...tone.macros,...habit.macros},vibratoDelay:habit.vibratoDelay,vibratoFade:habit.vibratoFade},vibrato:habit.vibrato};
}
function strict(value:unknown, keys:string[], path:string):Record<string,unknown> {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error(`${path}: expected object`);
  const o=value as Record<string,unknown>;
  if(Object.keys(o).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(o,k)))throw new Error(`${path}: missing or unknown fields`);
  return o;
}
export function validateHabit(input:unknown,artic:ArticRanges,defaults:VoiceSource):SingingHabit {
  const h=strict(input,["format","version","name","notes","register","timing","macros","vibrato","vibratoDelay","vibratoFade"],"habit");
  if(h.format!=="chimera-habits"||h.version!==1)throw new Error("Unsupported singing habit format/version");
  strict(h.register,["style","transition","tension"],"habit.register");
  strict(h.timing,["attack","release","onsetBreath","glide"],"habit.timing");
  strict(h.macros,[...HABIT_MACROS],"habit.macros");
  const t=splitProfile(baseProfile(defaults),defaults).tone;
  const p=combineProfile(t,h as unknown as SingingHabit);p.name=h.name as string;p.notes=h.notes as string;
  return splitProfile(validateProfile(p,artic),defaults).habit;
}
export function validateTimbre(input:unknown,artic:ArticRanges,defaults:VoiceSource):Timbre {
  const t=strict(input,["format","version","name","notes","body","structure","register","source","offsets","macros","recommended"],"timbre");
  if(t.format!=="chimera-timbre"||t.version!==1)throw new Error("Unsupported timbre format/version");
  strict(t.register,["physical","weight","adduction","damping"],"timbre.register");
  strict(t.macros,[...TONE_MACROS],"timbre.macros");
  for(const key of ["source","offsets"]){
    if(!t[key]||typeof t[key]!=="object"||Array.isArray(t[key]))throw new Error(`timbre.${key}: expected object`);
  }
  const habit=validateHabit(t.recommended,artic,defaults);
  const tone=splitProfile(validateProfile(combineProfile(t as unknown as Timbre,habit),artic),defaults).tone;
  tone.recommended=habit;return tone;
}
export function parseVoiceDocument(json:string,artic:ArticRanges,defaults:VoiceSource):{tone?:Timbre;habit?:SingingHabit} {
  if(json.length>100_000)throw new Error("Document exceeds 100 KB");
  const p=JSON.parse(json);
  if(p?.format==="chimera-timbre")return {tone:validateTimbre(p,artic,defaults)};
  if(p?.format==="chimera-habits")return {habit:validateHabit(p,artic,defaults)};
  return splitProfile(validateProfile(p,artic),defaults);
}
/** Read first, validate everything, then expose. Never overwrite the legacy library. */
export function readLibrary(storage:Pick<Storage,"getItem">,artic:ArticRanges,defaults:VoiceSource):VoiceLibrary {
  const raw=storage.getItem(LIBRARY_STORAGE);
  if(!raw){
    const old=readProfiles(storage,artic);
    return {tones:old.map((p,i)=>({id:`legacy-${i}`,data:splitProfile(p,defaults).tone})),
      habits:old.map((p,i)=>({id:`legacy-${i}`,data:splitProfile(p,defaults).habit})),toneId:"male",habitId:"recommended"};
  }
  if(raw.length>2_000_000)throw new Error("Voice library exceeds 2 MB");
  const p=strict(JSON.parse(raw),["tones","habits","toneId","habitId"],"library");
  const entries=<T>(value:unknown,validate:(data:unknown)=>T):Entry<T>[]=>{
    if(!Array.isArray(value)||value.length>50)throw new Error("Maximum 50 entries per library");
    const ids=new Set<string>();return value.map(row=>{
      const e=strict(row,["id","data"],"entry");
      if(typeof e.id!=="string"||!e.id||e.id.length>100||ids.has(e.id)||["male","female","child","jay","natural","steady","recommended"].includes(e.id))throw new Error("Invalid library identifier");
      ids.add(e.id);return {id:e.id,data:validate(e.data)};
    });
  };
  if(typeof p.toneId!=="string"||typeof p.habitId!=="string")throw new Error("Invalid selected voice");
  return {tones:entries(p.tones,v=>validateTimbre(v,artic,defaults)),habits:entries(p.habits,v=>validateHabit(v,artic,defaults)),toneId:p.toneId,habitId:p.habitId};
}
export function writeLibrary(storage:Pick<Storage,"setItem">,library:VoiceLibrary) {
  if(library.tones.length>50||library.habits.length>50)throw new Error("Maximum 50 entries per library");
  const json=JSON.stringify(library);if(json.length>2_000_000)throw new Error("Voice library exceeds 2 MB");
  storage.setItem(LIBRARY_STORAGE,json);
}
export function toneSound(t:Timbre):string {const {name:_,notes:__,recommended:___,...sound}=t;return JSON.stringify(sound);}
export function habitSound(h:SingingHabit):string {const {name:_,notes:__,...sound}=h;return JSON.stringify(sound);}
