import {expect,test} from "bun:test";
import {initEngine} from "./harness.ts";
import {PRACTICE,compilePerformance} from "../src/song/performance.ts";
import {renderPerformance,encodeWav} from "../src/song/renderPerformance.ts";
import {validateProfile} from "../src/ui/voiceProfiles.ts";
import draft from "../src/ui/profiles/jay-reference.json";
await initEngine();
const {ARTIC_SPECS,lyricsToSyllables,planSong}=await import("../src/wasm/engine.ts");
test("PCM WAV has valid header and bounded signed samples",()=>{
  const v=new DataView(encodeWav(new Float32Array([-2,0,0.5,2]),48000));
  expect(v.getUint32(24,true)).toBe(48000);expect(v.getUint32(40,true)).toBe(8);
  expect(v.getInt16(44,true)).toBe(-32767);expect(v.getInt16(50,true)).toBe(32767);
});
test("offline physical rendering is deterministic, audible and cancellable",async()=>{
  const profile=validateProfile(draft,ARTIC_SPECS);
  const p={...PRACTICE,bpm:180,notes:PRACTICE.notes.slice(0,3)};
  const plan=compilePerformance(p,profile.body,profile.settings.register,t=>lyricsToSyllables(t,"en"),planSong);
  let progress=0;
  const a=await renderPerformance(plan,profile,v=>{progress=v;});
  expect(progress).toBe(1);
  const b=await renderPerformance(plan,profile);
  expect(new Uint8Array(a)).toEqual(new Uint8Array(b));
  const data=new DataView(a);let peak=0;
  for(let i=44;i<a.byteLength;i+=2)peak=Math.max(peak,Math.abs(data.getInt16(i,true)));
  expect(peak).toBeGreaterThan(100);
  const controller=new AbortController();controller.abort();
  await expect(renderPerformance(plan,profile,()=>{},controller.signal)).rejects.toThrow("cancelled");
},20000);
