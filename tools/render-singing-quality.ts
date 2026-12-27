/** Controlled original sentences and basic pitch exercises. No reference song is reconstructed. */
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {initChimera} from "../src/wasm/chimera.ts";
const output=process.argv[2];if(!output)throw new Error("Provide a workspace output directory");
const dir=resolve(output);await mkdir(dir,{recursive:true});
const wasm=await readFile(new URL("../src/wasm/chimera.wasm",import.meta.url));await initChimera(wasm);
const {MandarinLexicon,lyricsToSyllables,planSong,planPhrases,speakPhrases,DEFAULT_SOURCE,ARTIC_SPECS}=await import("../src/wasm/engine.ts");
const {baseProfile}=await import("../src/ui/voiceLibraryData.ts");
const {validateProfile}=await import("../src/ui/voiceProfiles.ts");
const {compilePerformance,parsePerformance}=await import("../src/song/performance.ts");
const {renderPerformance}=await import("../src/song/renderPerformance.ts");
await new MandarinLexicon().load(`${process.env.CHIMERA_URL??"http://127.0.0.1:5318"}/data/mandarin.txt.gz`);
const reference=validateProfile(JSON.parse(await readFile(new URL("../src/ui/profiles/jay-reference.json",import.meta.url),"utf8")),ARTIC_SPECS);
const base=baseProfile(DEFAULT_SOURCE),basePhysical=structuredClone(base),referenceParametric=structuredClone(reference);
basePhysical.settings.register.physical=true;basePhysical.settings.register.style=4;
referenceParametric.settings.register.physical=false;referenceParametric.settings.register.style=0;
const profiles=[{id:"default",data:base},{id:"default-physical",data:basePhysical},
  {id:"reference-parametric",data:referenceParametric},{id:"physical",data:reference}];
const cases=[{id:"flat-clear",text:"清晨风吹过山岗",steps:false},
  {id:"flat-connect",text:"你好今天阳光好",steps:false},{id:"scale-clear",text:"清晨风吹过山岗",steps:true},
  {id:"direct-clear",text:"清晨风吹过山岗",steps:false,direct:true},
  {id:"direct-connect",text:"你好今天阳光好",steps:false,direct:true},
  {id:"speech-clear",text:"清晨风吹过山岗",steps:false,speech:true},
  {id:"speech-connect",text:"你好今天阳光好",steps:false,speech:true}];
const rows=[];
for(const test of cases){
  const syllables=lyricsToSyllables(test.text,"en");
  if(syllables.length!==[...test.text].length)throw new Error(`Unexpected Mandarin syllable count: ${test.id}`);
  for(const profile of profiles){
    const performance=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:test.id,bpm:100,
      notes:[...test.text].map((syllable,i)=>({midi:test.steps?[57,59,60,62,64,62,60,57][i%8]:57,
        beats:1,syllable,breath:1,vibrato:0,style:null}))}));
    const plan=test.speech?{...planPhrases(speakPhrases(test.text,"en"),{body:profile.data.body,f0:220,t0:.5}),registerEvents:[],times:[],rows:[]}:test.direct?{...planSong(performance.notes.map(n=>({midi:n.midi!,beats:n.beats,
      syl:{...lyricsToSyllables(n.syllable,"en")[0],phraseEnd:false}})),{body:profile.data.body,bpm:performance.bpm,t0:.5,vibrato:0}),
      registerEvents:[],times:[],rows:[]}:compilePerformance(performance,profile.data.body,profile.data.settings.register,t=>lyricsToSyllables(t,"en"),planSong,0);
    const started=performanceNow();
    const wave=await renderPerformance(plan,profile.data);
    const name=`${test.id}-${profile.id}.wav`;await writeFile(resolve(dir,name),new Uint8Array(wave));
    const pcm=new DataView(wave);let sum=0,peak=0,nearLimit=0;
    for(let at=44;at<wave.byteLength;at+=2){const v=pcm.getInt16(at,true)/32768;sum+=v*v;peak=Math.max(peak,Math.abs(v));if(Math.abs(v)>.7499)nearLimit++;}
    const count=(wave.byteLength-44)/2;
    const rms=Math.sqrt(sum/count),previewGain=Math.min(.12/Math.max(rms,1e-9),.95/Math.max(peak,1e-9));
    const preview=wave.slice(0),pv=new DataView(preview);
    for(let at=44;at<preview.byteLength;at+=2)pv.setInt16(at,Math.round(pv.getInt16(at,true)*previewGain),true);
    await writeFile(resolve(dir,name.replace('.wav','-level.wav')),new Uint8Array(preview));
    rows.push({id:test.id,profile:profile.id,text:test.text,file:name,seconds:count/48000,
      elapsedSeconds:(performanceNow()-started)/1000,peak,rms,previewGain,previewFile:name.replace('.wav','-level.wav'),nearLimitFraction:nearLimit/count,
      sha256:createHash("sha256").update(new Uint8Array(wave)).digest("hex"),
      syllables:syllables.map(s=>({text:s.text,onset:s.onset,nucleus:s.nucleus,coda:s.coda}))});
    console.log(JSON.stringify({file:name,seconds:count/48000,rms:Math.sqrt(sum/count)}));
  }
}
await writeFile(resolve(dir,"manifest.json"),JSON.stringify({format:"chimera-singing-quality-bench",version:1,
  wasmSha256:createHash("sha256").update(wasm).digest("hex"),
  description:"Original Mandarin sentences on fixed pitch and a basic scale exercise. ASR is a diagnostic, not a listening verdict.",rows},null,2));
function performanceNow(){return globalThis.performance.now();}
