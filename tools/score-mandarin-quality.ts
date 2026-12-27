/** ASR character and tone-free phone diagnostics, not a human listening verdict. */
import {readFile,writeFile} from "node:fs/promises";
import {resolve,basename} from "node:path";
import {initChimera} from "../src/wasm/chimera.ts";
const dir=process.argv[2],asr=process.argv[3];if(!dir||!asr)throw new Error("Provide workspace bench and ASR directories");
await initChimera(await readFile(new URL("../src/wasm/chimera.wasm",import.meta.url)));
const {MandarinLexicon,lyricsToSyllables}=await import("../src/wasm/engine.ts");
await new MandarinLexicon().load(`${process.env.CHIMERA_URL??"http://127.0.0.1:5318"}/data/mandarin.txt.gz`);
const manifest=JSON.parse(await readFile(resolve(dir,"manifest.json"),"utf8"));
function distance<T>(a:T[],b:T[]){let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){const row=[i+1];for(let j=0;j<b.length;j++)row.push(Math.min(row[j]+1,previous[j+1]+1,previous[j]+(a[i]===b[j]?0:1)));previous=row;}return previous[b.length];}
function phones(text:string){return lyricsToSyllables(text,"en").flatMap(s=>[...s.onset.map(p=>p.ipa+(p.aspirated?"ʰ":"")),s.nucleus.ipa,...s.coda.map(p=>p.ipa)]);}
const rows=[];
for(const row of manifest.rows){
  const transcript=JSON.parse(await readFile(resolve(asr,`${basename(dir)}-${row.file.replace(/\.wav$/,"")}.json`),"utf8"));
  const recognized=transcript.segments.map((s:{text:string})=>s.text).join("").replace(/[^\p{Script=Han}]/gu,"");
  const expectedPhones=phones(row.text),recognizedPhones=phones(recognized);
  rows.push({id:row.id,profile:row.profile,expected:row.text,recognized,
    characterError:distance([...row.text],[...recognized])/[...row.text].length,
    phoneError:expectedPhones.length?distance(expectedPhones,recognizedPhones)/expectedPhones.length:null,
    expectedPhones,recognizedPhones,model:transcript.model,modelSha256:transcript.model_sha256});
}
await writeFile(resolve(asr,"quality-scores.json"),JSON.stringify({description:"Unprompted Mandarin ASR diagnostics. Phones ignore lexical tone because score pitch replaces it. Not naturalness or human intelligibility ratings.",rows},null,2));
console.log(JSON.stringify(rows.map(({id,profile,characterError,phoneError,recognized})=>({id,profile,characterError,phoneError,recognized})),null,2));
