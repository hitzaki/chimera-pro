import { chimeraModule } from "../wasm/chimera.ts";
import { scheduleRecords,CONTROL_KEYS } from "../wasm/wire.ts";
import { SINGING_SOURCE } from "../wasm/singing.ts";
import type { VoiceSource } from "../wasm/types.ts";
import type { VoiceProfile } from "../ui/voiceProfiles.ts";
import type { PerformancePlan } from "./performance.ts";

export function encodeWav(samples:Float32Array,rate:number):ArrayBuffer {
  const buffer=new ArrayBuffer(44+samples.length*2),v=new DataView(buffer);
  const text=(at:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i));};
  text(0,"RIFF");v.setUint32(4,buffer.byteLength-8,true);text(8,"WAVEfmt ");
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
  text(36,"data");v.setUint32(40,samples.length*2,true);
  samples.forEach((s,i)=>v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,s))*32767),true));
  return buffer;
}

/** An independent WASM voice: never starts audio or touches the live session's clock/state. */
export async function renderPerformance(plan:PerformancePlan,profile:VoiceProfile,
  progress:(fraction:number)=>void=()=>{},signal?:AbortSignal):Promise<ArrayBuffer> {
  type Fn=(...args:number[])=>number;
  const x=new WebAssembly.Instance(chimeraModule(),{}).exports as unknown as {memory:WebAssembly.Memory}&Record<string,Fn>;
  const fs=48000,h=x.engine_new(fs),s=profile.settings;
  const values=()=>new Float64Array(x.memory.buffer,x.engine_values(h),32).fill(NaN);
  const register=(r:typeof s.register)=>{values().set([r.physical?1:0,r.style,r.weight,r.adduction,r.damping,r.transition,r.tension??NaN]);x.engine_set_register(h);};
  try {
    x.engine_set_body(h,profile.body.female,profile.body.child);
    values().set(s.structure);x.engine_set_singing_structure(h);
    const sourceKeys:(keyof VoiceSource)[]=["f0","glide","pressure","breathiness","tension","fry","roughness","vibratoDepth","vibratoRate","drift","voiced","brightness"];
    const source=values();sourceKeys.forEach((k,i)=>{const val=s.macros[k];if(val!==undefined)source[i]=typeof val==="boolean"?(val?1:0):val;});x.engine_set_source(h);
    const v=values();SINGING_SOURCE.forEach((k,i)=>v[i]=s.controls.source[k]??NaN);
    CONTROL_KEYS.slice(0,17).forEach((k,i)=>v[10+i]=s.controls.offsets[k as keyof typeof s.controls.offsets]??0);
    v[27]=s.controls.attack??NaN;v[28]=s.controls.release??NaN;v[29]=s.controls.onsetBreath;v[30]=s.controls.glide??NaN;
    x.engine_set_singing(h,1);register(s.register);
    scheduleRecords(x,h,plan.gestures,0,true);
    const audio=new Float32Array(Math.ceil((plan.end+0.8)*fs));let event=0;
    for(let offset=0;offset<audio.length;) {
      if(signal?.aborted)throw new Error("Render cancelled");
      const time=offset/fs;
      while(event<plan.registerEvents.length&&plan.registerEvents[event].at<=time+0.5/fs)register(plan.registerEvents[event++].controls);
      const next=plan.registerEvents[event];
      const n=Math.min(128,audio.length-offset,next?Math.max(1,Math.round(next.at*fs)-offset):128);
      const ptr=x.engine_render(h,n),chunk=new Float32Array(x.memory.buffer,ptr,n);
      if(!chunk.every(Number.isFinite))throw new Error("Nonfinite rendered audio");
      audio.set(chunk,offset);offset+=n;
      if(offset%8192<n) {
        if(new Float64Array(x.memory.buffer,x.engine_register_values(h),14)[11]!==0)throw new Error("Physical voice entered numerical protection");
        progress(offset/audio.length);await new Promise<void>(resolve=>setTimeout(resolve,0));
      }
    }
    if(new Float64Array(x.memory.buffer,x.engine_register_values(h),14)[11]!==0)throw new Error("Physical voice entered numerical protection");
    progress(1);return encodeWav(audio,fs);
  } finally {x.engine_free(h);}
}
