import { create } from "zustand";
import { ARTIC_SPECS, DEFAULT_SOURCE } from "../wasm/engine.ts";
import { engine } from "../audio/AudioEngine.ts";
import { inPlugin } from "../audio/pluginBridge.ts";
import { useStore } from "./store.ts";
import { useSing, stopSinging } from "./singing.ts";
import { useSingingControls } from "./singingControls.ts";
import {browserVoicePreset} from "./voicePresets.ts";
import {useVoiceChoice,readVoiceChoice,VOICE_CHOICE_STORAGE,type VoiceChoice} from "./voiceChoice.ts";
import {useSongAdjustments,neutralSong} from "./songAdjustments.ts";
import { validateProfile } from "./voiceProfiles.ts";
import { splitProfile, combineProfile, readLibrary, writeLibrary, type Timbre, type SingingHabit, type VoiceLibrary } from "./voiceLibraryData.ts";

const basic=browserVoicePreset("latest-d",DEFAULT_SOURCE);
export const naturalHabit=splitProfile(basic,DEFAULT_SOURCE).habit;
naturalHabit.name="自然";naturalHabit.notes="默认颤音和起收音设置。";
export const builtinTones=[
  ...(["male","latest-d"] as const).map(id=>({id,data:splitProfile(browserVoicePreset(id,DEFAULT_SOURCE),DEFAULT_SOURCE).tone})),
];
export const builtinHabits: {id:string;data:SingingHabit}[]=[];
interface State extends VoiceLibrary {initialized:boolean;busy:boolean;error:string;notice:string; blockedStorage:boolean}
export const useVoiceLibrary=create<State>(()=>({tones:[],habits:[],toneId:"latest-d",habitId:"recommended",initialized:false,busy:false,error:"",notice:"",blockedStorage:false}));
export const toneEntries=()=>builtinTones;
export const habitEntries=()=>builtinHabits;
export const selectedTone=()=>toneEntries().find(e=>e.id===useVoiceLibrary.getState().toneId)?.data??builtinTones[0].data;
export const selectedHabit=()=>useVoiceLibrary.getState().habitId==="recommended"?selectedTone().recommended:habitEntries().find(e=>e.id===useVoiceLibrary.getState().habitId)?.data??naturalHabit;
export function captureVoice(){
  const s=useSingingControls.getState(),base=useStore.getState();
  return splitProfile(validateProfile({format:"chimera-voice",version:1,name:"Current",notes:"",body:base.body,
    settings:{register:s.register,controls:s.controls,structure:s.structure,macros:{...base.source,...s.macros},vibratoDelay:s.vibratoDelay,vibratoFade:s.vibratoFade},vibrato:useSing.getState().vibrato},ARTIC_SPECS),DEFAULT_SOURCE);
}
function persist(next:VoiceLibrary){
  if(useVoiceLibrary.getState().blockedStorage)throw new Error("档案库读取失败，为保护原数据暂不写入。请先导出备份或修复浏览器存储。 / Library could not be read; existing data has been preserved.");
  if(!inPlugin)writeLibrary(localStorage,next);
  useVoiceLibrary.setState(next);
}
function library():VoiceLibrary {const {tones,habits,toneId,habitId}=useVoiceLibrary.getState();return {tones,habits,toneId,habitId};}
function install(tone:Timbre,habit:SingingHabit,rebuild:boolean){
  const p=validateProfile(combineProfile(tone,habit),ARTIC_SPECS);
  useSingingControls.getState().edit(structuredClone(p.settings));
  if(rebuild)useStore.getState().setBody(p.body);
  useSing.getState().setVibrato(p.vibrato);
}
function installChosenPreset(id:VoiceChoice){
  const p=browserVoicePreset(id,DEFAULT_SOURCE);
  const key=useSongAdjustments.getState().key;
  useVoiceChoice.setState({id});
  useSongAdjustments.setState({initialized:false,kept:{},value:neutralSong(),error:"",readFailed:false});
  useSongAdjustments.getState().select(key);
  useSingingControls.getState().edit(structuredClone(p.settings));
  useStore.getState().setBody(p.body);
  useSing.getState().setVibrato(p.vibrato);
}
/** Stop score, held notes and tails before any airway rebuild; never silently restart a song. */
export async function stopForVoiceEditor(){
  stopSinging();useStore.setState({heldNotes:[]});useStore.getState().setHold(false);engine.gate(0);
  const deadline=Date.now()+5000;
  while(engine.ctx?.state==="running"&&(engine.latest?.t.gate??0)>0.01){
    if(Date.now()>deadline)throw new Error("尾音尚未结束，请稍后重试。 / Release has not finished; try again.");
    await new Promise(resolve=>setTimeout(resolve,30));
  }
}
async function change(action:()=>void){
  if(useVoiceLibrary.getState().busy)return;
  useVoiceLibrary.setState({busy:true,error:"",notice:""});
  try{await stopForVoiceEditor();if(useStore.getState().mode!=="sing")return;action();useVoiceLibrary.setState({notice:"applied"});}
  catch(e){useVoiceLibrary.setState({error:String(e instanceof Error?e.message:e)});}
  finally{useVoiceLibrary.setState({busy:false});}
}
export async function initializeVoiceLibrary(){
  if(useVoiceLibrary.getState().initialized){
    if(!inPlugin)await change(()=>installChosenPreset(useVoiceChoice.getState().id));
    return;
  }
  useVoiceLibrary.setState({initialized:true});
  if(inPlugin)return; // Host/project owns plugin state; browser library must not overwrite it.
  try{
    const state=readLibrary(localStorage,ARTIC_SPECS,DEFAULT_SOURCE);
    state.toneId=readVoiceChoice(localStorage);state.habitId="recommended";
    useVoiceLibrary.setState(state);
    installChosenPreset(state.toneId as VoiceChoice);
  }catch(e){useVoiceLibrary.setState({error:String(e instanceof Error?e.message:e),blockedStorage:true});installChosenPreset("latest-d");}
}
export const chooseTone=(id:string)=>change(()=>{
  const t=toneEntries().find(e=>e.id===id);if(!t)throw new Error("Unknown voice");
  localStorage.setItem(VOICE_CHOICE_STORAGE,id);
  useVoiceLibrary.setState({toneId:id,habitId:"recommended"});installChosenPreset(id as VoiceChoice);
});
export const chooseHabit=(id:string)=>change(()=>{
  const h=id==="recommended"?selectedTone().recommended:habitEntries().find(e=>e.id===id)?.data;
  if(!h)throw new Error("Unknown singing habit");
  const tone=captureVoice().tone;persist({...library(),habitId:id});install(tone,h,false);
});
export const restorePart=(kind:"tone"|"habit")=>change(()=>{
  const current=captureVoice();install(kind==="tone"?selectedTone():current.tone,kind==="habit"?selectedHabit():current.habit,kind==="tone");
});
export function savePart(kind:"tone"|"habit",name:string,notes:string,update=false){
  if(!name.trim())throw new Error("请填写名称。 / Enter a name.");
  if(name.length>80||notes.length>4000)throw new Error("名称或备注过长。 / Name or notes too long.");
  const state=library(),current=captureVoice();
  const key=kind==="tone"?"tones":"habits",idKey=kind==="tone"?"toneId":"habitId";
  const id=update?state[idKey]:crypto.randomUUID();
  if(update&&!state[key].some(e=>e.id===id))throw new Error("内置档案请另存。 / Save built-in presets as a new copy.");
  if(kind==="tone"){
    const data:Timbre={...current.tone,name:name.trim(),notes,recommended:{...current.habit,name:`${name.trim()} · 推荐习惯`.slice(0,80),notes}};
    state.tones=update?state.tones.map(e=>e.id===id?{id,data}:e):[...state.tones,{id,data}];
  }else{
    const data:SingingHabit={...current.habit,name:name.trim(),notes};
    state.habits=update?state.habits.map(e=>e.id===id?{id,data}:e):[...state.habits,{id,data}];
    // Saving while following a recommendation changes library selection, not the sounding timbre.
  }
  state[idKey]=id;persist(state);
}
export function importParts(parts:{tone?:Timbre;habit?:SingingHabit}){
  const s=library();
  if(parts.tone)s.tones=[...s.tones,{id:crypto.randomUUID(),data:parts.tone}];
  if(parts.habit)s.habits=[...s.habits,{id:crypto.randomUUID(),data:parts.habit}];
  persist(s); // Import stores only; top-left selection is the single place that applies presets.
}
export async function deletePart(kind:"tone"|"habit"){
  const s=library(),id=kind==="tone"?s.toneId:s.habitId;
  await change(()=>{
    if(!(kind==="tone"?s.tones:s.habits).some(e=>e.id===id))throw new Error("Cannot delete built-in preset");
    const current=captureVoice();
    if(kind==="tone"){
      s.tones=s.tones.filter(e=>e.id!==id);s.toneId="male";persist(s);
      install(selectedTone(),s.habitId==="recommended"?selectedTone().recommended:current.habit,true);
    }else{s.habits=s.habits.filter(e=>e.id!==id);s.habitId="recommended";persist(s);install(current.tone,selectedHabit(),false);}
  });
}
