/** Basic vowel/scale exercises for a local before/after compiler comparison. */
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {initChimera} from "../src/wasm/chimera.ts";
import {compilePerformance,parsePerformance,type PerformanceNote} from "../src/song/performance.ts";
const [output,beforePath]=process.argv.slice(2);
if(!output||!beforePath)throw Error("Provide a workspace output directory and a baseline performance.ts module or --release/--closure/--consonants/--light-stop");
const lightStopComparison=beforePath==="--light-stop";
const consonantComparison=beforePath==="--consonants"||lightStopComparison;
const closureComparison=beforePath==="--closure"||consonantComparison;
const releaseComparison=beforePath==="--release"||closureComparison;
const dir=resolve(output);await mkdir(dir,{recursive:true});
const baselinePath=releaseComparison?process.argv[4]:beforePath;
if(!baselinePath)throw Error("Release comparison also requires the baseline performance.ts module");
const before=await import(pathToFileURL(resolve(baselinePath)).href) as {compilePerformance:typeof compilePerformance};
const wasm=await readFile(new URL("../src/wasm/chimera.wasm",import.meta.url));await initChimera(wasm);
const {lyricsToSyllables,planSong,DEFAULT_SOURCE,ARTIC_SPECS,EnglishG2P}=await import("../src/wasm/engine.ts");
// Retain the unloaded-dictionary ah from the page the user actually heard.
const oldAh=lyricsToSyllables("ah","en");
if(releaseComparison)await new EnglishG2P().load(`${process.env.CHIMERA_URL??"http://127.0.0.1:5318"}/data/cmudict.txt.gz`);
const {baseProfile}=await import("../src/ui/voiceLibraryData.ts");
const {validateProfile}=await import("../src/ui/voiceProfiles.ts");
const {singingGestures,useSingingControls}=await import("../src/ui/singingControls.ts");
const {renderPerformance}=await import("../src/song/renderPerformance.ts");
const {cleanSingingRelease}=await import("../src/song/release.ts");
const base=baseProfile(DEFAULT_SOURCE);
const reference=validateProfile(JSON.parse(await readFile(new URL("../src/ui/profiles/jay-reference.json",import.meta.url),"utf8")),ARTIC_SPECS);
const profiles=[{id:"default",data:base,compile:before.compilePerformance},
  {id:"reference-parametric",data:base,compile:compilePerformance},
  {id:"default-physical",data:reference,compile:before.compilePerformance},
  {id:"physical",data:reference,compile:compilePerformance}];
const note=(syllable:string,midi:number|null=57,beats=1,vibrato:number|null=35):PerformanceNote=>({syllable,midi,beats,vibrato,breath:1,style:null});
const cases=releaseComparison?[
  {id:"held-vowel",text:consonantComparison?"长元音不变对照：两版音频完全一致":closureComparison?"长元音收声：B 上一版，D 平滑收拢声门；双方已经使用纯元音":"长元音收声：比较最后的漏气；候选同时纠正 ah 发音并协调气息释放",bpm:120,notes:[note("ah",57,3)]},
  {id:"short-vowel",text:"短元音收声：检查是否截断",bpm:120,notes:[note("ah",57,0.5)]},
  {id:"tied-vowel",text:"连续延音收声：保持颤音与前半段音色",bpm:120,notes:[note("ah"),note("-",59),note("-",60)]},
  {id:"nasal-end",text:"man：保留词尾鼻音，去掉额外呼气",bpm:120,notes:[note("man",57,3)]},
  {id:"fricative-end",text:"off：词尾擦音必须保留",bpm:120,notes:[note("off",57,3)]},
  {id:"stop-end",text:"cat：比较词尾 t 的闭塞与轻释放",bpm:120,notes:[note("cat",57,3)]},
  {id:"rest-control",text:"元音、休止、元音：检查换气边界",bpm:100,notes:[note("ah"),note("",null),note("ah")]},
]:[
  {id:"held-control",text:"单个长音：应保持原有表现",bpm:120,notes:[note("ah",57,3)]},
  {id:"tied-flat",text:"三个延音：颤音应连续",bpm:120,notes:[note("ah"),note("-"),note("-")]},
  {id:"tied-scale",text:"基础换音：同一元音保持颤音",bpm:120,notes:[note("ah"),note("-",59),note("-",60)]},
  {id:"fast-scale",text:"快速基础音阶：短音符组成持续元音",bpm:120,notes:[note("ah",57,0.5),...[59,60,62,64,62].map(m=>note("-",m,0.5))]},
  {id:"explicit-off",text:"明确关闭：中间一个音符不颤音",bpm:100,notes:[note("ah"),note("-",57,1,0),note("-")]},
  {id:"new-syllable",text:"重新发音：应保留各音节的颤音起音",bpm:100,notes:[note("ah"),note("ah"),note("ah")]},
  {id:"rest-control",text:"休止：颤音不可跨越换气",bpm:100,notes:[note("ah"),note("-"),note("",null),note("ah")]},
];
const rows=[];
for(const test of cases)for(const choice of profiles){
  const profile=structuredClone(choice.data);
  profile.settings.macros={...profile.settings.macros,drift:0,roughness:0,vibratoDepth:0};
  profile.settings.controls.source={...profile.settings.controls.source,jitter:0,shimmer:0};
  useSingingControls.getState().edit({vibratoDelay:profile.settings.vibratoDelay,vibratoFade:profile.settings.vibratoFade});
  const p=parsePerformance(JSON.stringify({format:"chimera-performance",version:1,name:test.id,bpm:test.bpm,notes:test.notes}));
  const baseline=choice.id==="default"||choice.id==="default-physical";
  let plan=choice.compile(p,profile.body,profile.settings.register,t=>releaseComparison&&baseline&&t==="ah"?structuredClone(oldAh):lyricsToSyllables(t,"en"),planSong,35);
  if(releaseComparison&&!baseline)plan=cleanSingingRelease(plan);
  plan.gestures=singingGestures(plan.gestures);
  const wave=await renderPerformance(plan,profile),pcm=new DataView(wave);
  let sum=0,peak=0;const count=(wave.byteLength-44)/2;
  for(let at=44;at<wave.byteLength;at+=2){const value=pcm.getInt16(at,true)/32768;sum+=value*value;peak=Math.max(peak,Math.abs(value));}
  const rms=Math.sqrt(sum/count),gain=Math.min(.12/Math.max(rms,1e-9),.95/Math.max(peak,1e-9));
  const preview=wave.slice(0),pv=new DataView(preview);
  for(let at=44;at<wave.byteLength;at+=2)pv.setInt16(at,Math.round(pcm.getInt16(at,true)*gain),true);
  const file=`${test.id}-${choice.id}.wav`,previewFile=file.replace(".wav","-level.wav");
  await writeFile(resolve(dir,file),new Uint8Array(wave));await writeFile(resolve(dir,previewFile),new Uint8Array(preview));
  rows.push({id:test.id,profile:choice.id,text:test.text,file,previewFile,seconds:count/48000,rms,peak,previewGain:gain,
    sha256:createHash("sha256").update(new Uint8Array(wave)).digest("hex"),
    soundEnd:plan.segments.at(-1)?.t1,
    vibratoGestures:plan.gestures.filter(g=>g.label==="vibrato"),
    releaseGestures:plan.gestures.filter(g=>g.label==="phonation release")});
  console.log(file);
}
useSingingControls.getState().reset();
for(const id of lightStopComparison?["held-vowel","short-vowel","tied-vowel","nasal-end","rest-control","fricative-end"]:consonantComparison?["held-vowel","short-vowel","tied-vowel","nasal-end","rest-control"]:releaseComparison?[]:["held-control","new-syllable","explicit-off"]){
  for(const [a,b] of [["default","reference-parametric"],["default-physical","physical"]]){
    if(rows.find(r=>r.id===id&&r.profile===a)!.sha256!==rows.find(r=>r.id===id&&r.profile===b)!.sha256)
      throw Error(`Unchanged control audio differs: ${id} ${a}`);
  }
}
await writeFile(resolve(dir,"manifest.json"),JSON.stringify({format:"chimera-singing-quality-bench",version:1,
  displayProfiles:['default','reference-parametric'],
  wasmSha256:createHash("sha256").update(wasm).digest("hex"),baselineCompilerSha256:createHash("sha256").update(await readFile(baselinePath)).digest("hex"),
  description:lightStopComparison?"Same engine, voice and oral closure; final voiceless stops release breath pressure during closure for a lighter burst. Six other controls are byte-identical. No listening verdict assumed.":consonantComparison?"Same engine and voice; shorten post-fricative/stop airflow while keeping the consonant cue. Five non-obstruent controls are byte-identical. No listening verdict assumed.":closureComparison?"Same engine, vowel, voice and vibrato; compare previous pressure-release plans against smooth final fold closure. No listening verdict assumed.":releaseComparison?"Same engine; compare old ah fallback (includes h) against the explicit sustained exercise vowel with coordinated breath release. Other words use the loaded dictionary. No listening verdict assumed.":"Basic sustained-vowel and scale exercises; before/after melisma vibrato continuity. No naturalness verdict assumed.",
  voiceNames:lightStopComparison?{default:"默认参数化声源 · 上一版 D","reference-parametric":"默认参数化声源 · 词尾轻释放",
    "default-physical":"参考物理声源 · 上一版",physical:"参考物理声源 · 词尾轻释放"}:consonantComparison?{default:"默认参数化声源 · 上一版 D","reference-parametric":"默认参数化声源 · 辅音收尾优化",
    "default-physical":"参考物理声源 · 上一版",physical:"参考物理声源 · 辅音收尾优化"}:closureComparison?{default:"默认参数化声源 · 上一版 D","reference-parametric":"默认参数化声源 · 本轮声门闭合",
    "default-physical":"参考物理声源 · 上一版",physical:"参考物理声源 · 本轮声门闭合"}:releaseComparison?{default:"默认参数化声源 · 原 ah（含 h）","reference-parametric":"默认参数化声源 · 纯元音与协调收声",
    "default-physical":"参考物理声源 · 原 ah（含 h）",physical:"参考物理声源 · 纯元音与协调收声"}:{default:"默认参数化声源 · 修复前","reference-parametric":"默认参数化声源 · 延音颤音连续",
    "default-physical":"参考物理声源 · 修复前",physical:"参考物理声源 · 延音颤音连续"},rows},null,2));
