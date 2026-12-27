import type { BodyMix, HumanArtic, VoiceSource } from "../wasm/types.ts";
import { SINGING_SOURCE, type RegisterControls, type SingingControls, type StructureRatios } from "../wasm/singing.ts";

export interface VoiceProfile {
  format: "chimera-voice";
  version: 1;
  name: string;
  notes: string;
  body: BodyMix;
  settings: {
    register: RegisterControls; controls: SingingControls; structure: StructureRatios;
    macros: Partial<VoiceSource>; vibratoDelay: number | null; vibratoFade: number | null;
  };
  vibrato: number;
}
type Range = readonly [number, number];
export type ArticRanges = Record<keyof HumanArtic, { min: number; max: number }>;
const macroRanges: Record<Exclude<keyof VoiceSource,"voiced">,Range> = {
  f0:[40,2000],glide:[0.002,2],pressure:[2,22],breathiness:[0,1],tension:[0,1],fry:[0,1],
  roughness:[0,1],vibratoDepth:[0,200],vibratoRate:[0,12],drift:[0,30],brightness:[0,1],
};
const sourceRanges: Range[] = [[0.25,0.98],[0.3,0.9],[0,1],[0,0.08],[0,0.06],[0.02,0.3],[0,1],[0,0.04],[0,0.3],[0,0.7]];
function object(value: unknown, path: string): Record<string,unknown> {
  if(!value || typeof value!=="object" || Array.isArray(value)) throw new Error(`${path}: expected object`);
  return value as Record<string,unknown>;
}
function keys(value: Record<string,unknown>, allowed: readonly string[],path: string) {
  for(const key of Object.keys(value)) if(!allowed.includes(key)) throw new Error(`${path}.${key}: unknown field`);
}
function num(value:unknown,[lo,hi]:Range,path:string):number {
  if(typeof value!=="number" || !Number.isFinite(value) || value<lo || value>hi) throw new Error(`${path}: expected ${lo}–${hi}`);
  return value;
}
function optional(value:unknown,range:Range,path:string):number|null {return value===null ? null : num(value,range,path);}
function bool(value:unknown,path:string):boolean {if(typeof value!=="boolean") throw new Error(`${path}: expected boolean`); return value;}
function text(value:unknown,max:number,path:string):string {if(typeof value!=="string" || value.length>max) throw new Error(`${path}: text too long or missing`);return value;}

/** Strict, atomic import. Reject unknown versions, fields and out-of-range values rather than silently changing a voice. */
export function validateProfile(input:unknown,artic:ArticRanges):VoiceProfile {
  const p=object(input,"profile");
  keys(p,["format","version","name","notes","body","settings","vibrato"],"profile");
  if(p.format!=="chimera-voice" || p.version!==1) throw new Error("Unsupported voice profile format/version");
  const name=text(p.name,80,"name").trim();if(!name) throw new Error("name: empty");
  const body=object(p.body,"body");keys(body,["female","child"],"body");
  const s=object(p.settings,"settings");keys(s,["register","controls","structure","macros","vibratoDelay","vibratoFade"],"settings");
  const r=object(s.register,"register");keys(r,["physical","style","weight","adduction","damping","transition","tension"],"register");
  const style=num(r.style,[0,4],"style");if(!Number.isInteger(style)) throw new Error("style: expected integer");
  const register:RegisterControls={physical:bool(r.physical,"physical"),style,weight:num(r.weight,[0,1],"weight"),adduction:num(r.adduction,[0,1],"adduction"),damping:num(r.damping,[0.7,1.3],"damping"),transition:num(r.transition,[0.01,1],"transition"),tension:optional(r.tension,[0.5,6],"Q")};
  const c=object(s.controls,"controls");keys(c,["enabled","source","offsets","attack","release","onsetBreath","glide"],"controls");
  bool(c.enabled,"enabled");
  const source=object(c.source,"source");keys(source,SINGING_SOURCE,"source");
  const cleanSource:SingingControls["source"]={};
  SINGING_SOURCE.forEach((key,i)=>{if(Object.hasOwn(source,key)) cleanSource[key]=optional(source[key],sourceRanges[i],`source.${key}`);});
  const offsets=object(c.offsets,"offsets");keys(offsets,Object.keys(artic),"offsets");
  const cleanOffsets:SingingControls["offsets"]={};
  for(const key of Object.keys(offsets) as (keyof HumanArtic)[]) {
    const limit=(artic[key].max-artic[key].min)*0.15;
    cleanOffsets[key]=num(offsets[key],[-limit,limit],`offsets.${key}`);
  }
  const controls:SingingControls={enabled:false,source:cleanSource,offsets:cleanOffsets,attack:optional(c.attack,[0.005,0.5],"attack"),release:optional(c.release,[0.01,0.8],"release"),onsetBreath:num(c.onsetBreath,[0,1],"onsetBreath"),glide:optional(c.glide,[0.03,0.6],"glide")};
  if(!Array.isArray(s.structure)||s.structure.length!==4) throw new Error("structure: expected four ratios");
  const structure=s.structure.map((v,i)=>num(v,[0.85,1.15],`structure.${i}`)) as StructureRatios;
  const m=object(s.macros,"macros");keys(m,[...Object.keys(macroRanges),"voiced"],"macros");
  const macros:Partial<VoiceSource>={};
  for(const key of Object.keys(macroRanges) as (keyof typeof macroRanges)[]) if(Object.hasOwn(m,key)) macros[key]=num(m[key],macroRanges[key],`macros.${key}`);
  if(Object.hasOwn(m,"voiced")) macros.voiced=bool(m.voiced,"voiced");
  return {format:"chimera-voice",version:1,name,notes:text(p.notes,4000,"notes"),body:{female:num(body.female,[0,1],"female"),child:num(body.child,[0,1],"child")},settings:{register,controls,structure,macros,vibratoDelay:optional(s.vibratoDelay,[0,1],"vibratoDelay"),vibratoFade:optional(s.vibratoFade,[0.01,1],"vibratoFade")},vibrato:num(p.vibrato,[0,80],"vibrato")};
}

export function parseProfile(json:string,artic:ArticRanges):VoiceProfile {
  if(json.length>100_000) throw new Error("Voice profile exceeds 100 KB");
  return validateProfile(JSON.parse(json),artic);
}

export const PROFILE_STORAGE="chimera-pro.voice-profiles.v1";
/** Storage errors are visible to the caller; an invalid entry never reaches the engine. */
export function readProfiles(storage:Pick<Storage,"getItem">,artic:ArticRanges):VoiceProfile[] {
  const raw=storage.getItem(PROFILE_STORAGE);if(!raw) return [];
  if(raw.length>2_000_000) throw new Error("Voice library exceeds 2 MB");
  const profiles:unknown=JSON.parse(raw);
  if(!Array.isArray(profiles)||profiles.length>50) throw new Error("Invalid voice library (maximum 50)");
  return profiles.map(p=>validateProfile(p,artic));
}
export function writeProfiles(storage:Pick<Storage,"setItem">,profiles:VoiceProfile[]) {
  if(profiles.length>50) throw new Error("Maximum 50 voice profiles");
  const json=JSON.stringify(profiles);
  if(json.length>2_000_000)throw new Error("Voice library exceeds 2 MB");
  storage.setItem(PROFILE_STORAGE,json);
}
