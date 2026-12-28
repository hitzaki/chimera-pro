import {create} from "zustand";
export type VoiceChoice="male"|"latest-d";
export const VOICE_CHOICE_STORAGE="chimera-pro.voice-choice.v3";
export const useVoiceChoice=create<{id:VoiceChoice}>(()=>({id:"latest-d"}));
export function readVoiceChoice(storage:Pick<Storage,"getItem">):VoiceChoice{
  try{const value=storage.getItem(VOICE_CHOICE_STORAGE);return value==="male"?"male":"latest-d";}catch{return "latest-d";}
}
