import { create } from "zustand";
import type { VoiceProfile } from "./voiceProfiles.ts";
import {useVoiceChoice} from "./voiceChoice.ts";

export interface SongAdjustments {
  pressure: number; breathiness: number; brightness: number;
  vibrato: number; vibratoOff: boolean; vibratoRate: number;
  attack: number; release: number; glide: number; onsetBreath: number;
  style: number | null;
  autoOctave: boolean;
}
export const neutralSong = ():SongAdjustments=>({pressure:1,breathiness:0,brightness:0,vibrato:0,vibratoOff:false,
  vibratoRate:0,attack:0,release:0,glide:0,onsetBreath:0,style:null,autoOctave:true});
const ranges={pressure:[.5,1.5],breathiness:[-.4,.4],brightness:[-.5,.5],vibrato:[-80,80],vibratoRate:[-2,2],
  attack:[-.1,.3],release:[-.2,.4],glide:[-.2,.3],onsetBreath:[-1,1]} as const;
export function validateSong(input:unknown):SongAdjustments {
  if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("Invalid song settings");
  const p=input as Record<string,unknown>,result=neutralSong();
  if(Object.keys(p).some(k=>!Object.hasOwn(result,k)))throw new Error("Unknown song setting");
  for(const [key,[lo,hi]] of Object.entries(ranges)){
    const value=p[key];if(typeof value!=="number"||!Number.isFinite(value)||value<lo||value>hi)throw new Error(`Invalid song ${key}`);
    (result as unknown as Record<string,unknown>)[key]=value;
  }
  if(typeof p.vibratoOff!=="boolean")throw new Error("Invalid song vibrato switch");
  if(p.style!==null&&(typeof p.style!=="number"||!Number.isInteger(p.style)||p.style<0||p.style>4))throw new Error("Invalid song registration");
  if(p.autoOctave!==undefined&&typeof p.autoOctave!=="boolean")throw new Error("Invalid octave fitting switch");
  result.autoOctave=p.autoOctave===undefined?true:p.autoOctave as boolean;
  result.vibratoOff=p.vibratoOff;result.style=p.style as number|null;return result;
}
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export const activeSong=()=>useSongAdjustments.getState().preview?neutralSong():useSongAdjustments.getState().value;
export function songVibrato(base:number,adjustment:SongAdjustments=activeSong()){
  return adjustment.vibratoOff?0:clamp(base+adjustment.vibrato,0,80);
}
/** A derived copy, never write song offsets into the person's profile or saved habits. */
export function applySong(profile:VoiceProfile,a:SongAdjustments):VoiceProfile {
  const p=structuredClone(profile),s=p.settings,m=s.macros,c=s.controls;
  m.pressure=clamp((m.pressure??9)*a.pressure,2,22);
  m.breathiness=clamp((m.breathiness??.2)+a.breathiness,0,1);
  m.brightness=clamp((m.brightness??.5)+a.brightness,0,1);
  m.vibratoRate=clamp((m.vibratoRate??5.5)+a.vibratoRate,0,12);
  // Zero offsets preserve automatic/null behaviour exactly.
  if(a.attack)c.attack=clamp((c.attack??.025)+a.attack,.005,.5);
  if(a.release)c.release=clamp((c.release??.07)+a.release,.01,.8);
  if(a.glide)c.glide=clamp((c.glide??.03)+a.glide,.03,.6);
  c.onsetBreath=clamp(c.onsetBreath+a.onsetBreath,0,1);
  if(a.style!==null)s.register.style=a.style;
  p.vibrato=songVibrato(p.vibrato,a);return p;
}
export const SONG_STORAGE="chimera-pro.song-adjustments.v2";
const storageKey=()=>useVoiceChoice.getState().id==="male"?`${SONG_STORAGE}.reference`:SONG_STORAGE;
export function settingsForSong(key:string):SongAdjustments {
  const kept=useSongAdjustments.getState().kept;
  return Object.hasOwn(kept,key)?structuredClone(kept[key]):neutralSong();
}
interface State {
  key:string;value:SongAdjustments;kept:Record<string,SongAdjustments>;error:string;initialized:boolean;readFailed:boolean;preview:boolean;rangeShift:number;
  select:(key:string)=>void;edit:(patch:Partial<SongAdjustments>)=>void;reset:()=>void;
}
export const useSongAdjustments=create<State>((set,get)=>{
  const persist=(kept:Record<string,SongAdjustments>)=>{
    if(get().readFailed)throw new Error("本曲设置未能读取，已保留原数据。 / Existing song settings could not be read; original data preserved.");
    if(Object.keys(kept).length>200)throw new Error("Maximum 200 song adjustments");
    localStorage.setItem(storageKey(),JSON.stringify(kept));
  };
  return {key:"",value:neutralSong(),kept:{},error:"",initialized:false,readFailed:false,preview:false,rangeShift:0,
    select:key=>{
      if(!key||key.length>200)return;
      let kept=get().kept;
      if(!get().initialized){
        try{
          const raw=localStorage.getItem(storageKey());
          if(raw){
            if(raw.length>500000)throw new Error("Song settings exceed 500 KB");
            const data=JSON.parse(raw);
            if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).length>200)throw new Error("Invalid song settings library");
            kept=Object.fromEntries(Object.entries(data).map(([k,v])=>{
              if(k.length>200||!k)throw new Error("Invalid song key");return [k,validateSong(v)];
            }));
          }
          set({kept,initialized:true});
        }catch(e){set({initialized:true,readFailed:true,error:String(e)});}
      }
      set({key,value:Object.hasOwn(kept,key)?structuredClone(kept[key]):neutralSong(),rangeShift:key===get().key?get().rangeShift:0});
    },
    edit:patch=>{
      try{
        const value=validateSong({...get().value,...patch}),kept={...get().kept,[get().key]:value};
        if(!get().key)throw new Error("Select a song first");persist(kept);set({value,kept,error:""});
      }catch(e){set({error:String(e)});}
    },
    reset:()=>{
      try{const kept={...get().kept};delete kept[get().key];persist(kept);set({kept,value:neutralSong(),error:""});}
      catch(e){set({error:String(e)});}
    },
  };
});
