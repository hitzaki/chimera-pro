import {expect,test} from "bun:test";
import {fitVoiceRange} from "../src/song/voiceRange.ts";
import {initEngine} from "./harness.ts";
await initEngine();
const {TUNES}=await import("../src/song/tunes.ts");
test("physical preset tunes fit by whole octaves without collapsing intervals",()=>{
  for(const tune of TUNES){
    const notes=tune.phrases.flat().map(n=>n[0]+tune.octave.male*12),shift=fitVoiceRange(notes,true);
    expect(shift%12).toBe(0);
    const actual=notes.map(n=>n+shift);
    expect(actual.every(n=>440*2**((n-69)/12)>=130&&440*2**((n-69)/12)<=650)).toBe(true);
    expect(actual.slice(1).map((n,i)=>n-actual[i])).toEqual(notes.slice(1).map((n,i)=>n-notes[i]));
  }
});
test("range fitting preserves valid pitches and surfaces impossible or disabled adaptation",()=>{
  expect(fitVoiceRange([48,57,75],true)).toBe(0);
  expect(fitVoiceRange([45,53],true)).toBe(12);
  expect(fitVoiceRange([62,79],true)).toBe(-12);
  expect(fitVoiceRange([42,54],false)).toBe(0);
  expect(()=>fitVoiceRange([45,53],true,false)).toThrow("130–650");
  expect(()=>fitVoiceRange([36,84],true)).toThrow("130–650");
  expect(()=>fitVoiceRange([NaN],true)).toThrow();
});
