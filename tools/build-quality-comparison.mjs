/** Assemble existing, user-local diagnostic renders; never fetch or compose reference music. */
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
const [before,after,output]=process.argv.slice(2);if(!before||!after||!output)throw Error('Provide workspace before/after bench directories and output');
const a=JSON.parse(await readFile(resolve(before,'manifest.json'),'utf8')),b=JSON.parse(await readFile(resolve(after,'manifest.json'),'utf8'));
await mkdir(output,{recursive:true});const rows=[];
const choices=[['default','default',a,before],['reference-parametric','reference-parametric',a,before],
 ['before','physical',a,before],['after','physical',b,after]];
for(const id of new Set(a.rows.map(r=>r.id))){
 for(const [label,profile,data,root] of choices){
  const row=data.rows.find(r=>r.id===id&&r.profile===profile);if(!row)throw Error(`Missing ${id} ${profile}`);
  const original=a.rows.find(r=>r.id===id&&r.profile===profile);
  if(original.text!==row.text)throw Error('Comparison sentences differ');
  const name=`${id}-${label}.wav`,preview=name.replace('.wav','-level.wav');
  for(const file of [row.file,row.previewFile])if(!file||basename(file)!==file||!file.endsWith('.wav'))throw Error('Invalid local WAV name');
  await copyFile(resolve(root,row.file),resolve(output,name));await copyFile(resolve(root,row.previewFile),resolve(output,preview));
  rows.push({...row,profile:label,file:name,previewFile:preview});
 }
}
await writeFile(resolve(output,'manifest.json'),JSON.stringify({format:a.format,version:1,
 wasmSha256:b.wasmSha256,baselineWasmSha256:a.wasmSha256,
 description:'Existing diagnostic renders; source identity and posture revision comparison. No listening verdict assumed.',
 voiceNames:{before:'参考档案 · 物理声源（修复前）',after:'参考档案 · 物理声源（声门平滑修复）'},rows},null,2));
console.log(resolve(output,'manifest.json'));
