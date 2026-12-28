import type {VoiceSource} from "../wasm/types.ts";
import {baseProfile} from "./voiceLibraryData.ts";
import type {VoiceChoice} from "./voiceChoice.ts";
/** Match the controlled parametric profile used for the accepted D samples. */
export function browserVoicePreset(id:VoiceChoice,defaults:VoiceSource){
  const profile=baseProfile(defaults);
  profile.name=id==="male"?"默认男声 · 原版参考":"D · 当前优化";
  if(id==="latest-d"){
    Object.assign(profile.settings.macros,{drift:0,roughness:0,vibratoDepth:0});
    profile.settings.controls.source={jitter:0,shimmer:0};
  }
  return profile;
}
