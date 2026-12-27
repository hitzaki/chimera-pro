import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=process.argv[2];if(!root)throw new Error("Provide a workspace quality-bench directory");
const data=JSON.parse(await readFile(resolve(root,"manifest.json"),"utf8"));
if(process.argv.includes('--bd'))data.displayProfiles=['default','reference-parametric'];
for(const row of data.rows)if(row.id==='stop-end'&&row.text==='cat：词尾塞音释放必须保留')row.text='cat：比较词尾 t 的闭塞与轻释放';
const payload=JSON.stringify(data).replace(/</g,"\\u003c");
await writeFile(resolve(root,"quality.html"),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CHIMERA 歌唱质量对照</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#07121b;color:#e5f0f7}body{max-width:1060px;margin:auto;padding:24px}h1{font-size:25px}p{line-height:1.8;color:#b6cbd9}.toolbar{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:20px 0}button,select,textarea{font:inherit;color:inherit;background:#102633;border:1px solid #4d7186;border-radius:5px;padding:8px}button{cursor:pointer}section{border-top:1px solid #375264;margin-top:24px;padding-top:14px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.voice{padding:14px;border:1px solid #375264;border-radius:8px;background:#0b1e2a}audio{display:block;width:100%;margin:14px 0}.scores{display:flex;gap:10px;flex-wrap:wrap}.scores label{display:flex;gap:5px;align-items:center;font-size:13px}.notes{display:block;margin-top:12px;width:100%;box-sizing:border-box;min-height:56px}textarea#review{box-sizing:border-box;width:100%;height:220px}.model{font-size:13px;color:#b6cbd9;margin-left:12px}.hidden{display:none}small{color:#b6cbd9}h2{font-size:19px}h3{font-size:16px;margin:0}@media(max-width:620px){body{padding:14px}.grid{grid-template-columns:1fr}}
</style><h1>CHIMERA 歌唱质量对照</h1>
<p>这是正在优化版本的诊断试听，普通人自然歌唱与歌手级目标尚未通过听评。材料只有原创短句、固定音高及基础音阶，没有参考歌曲或伴奏。每组使用相同文字和节奏，用于区分声源、档案与规划器的影响。</p>
<div class="toolbar"><label><input id="level" type="checkbox" checked> 按文件 RMS 对齐音量</label><button id="reveal">显示声音配置</button><button id="export">生成听评记录</button></div>
<p><small>先比较同一组里的声音。自然度：1 很机械，5 自然；咬字：1 难以听懂，5 清楚；音准：1 明显漂移，5 稳定。RMS 对齐只改变播放文件的整体增益，原始干声仍保留；这不是响度标准认证。</small></p>
<main></main><section id="review-panel" class="hidden"><h2>听评记录</h2><p>可复制以下 JSON，保存到工作区。记录只保留在当前页面，不自动上传或写入浏览器存储。</p><textarea id="review" readonly aria-label="听评记录 JSON"></textarea></section>
<script id="data" type="application/json">${payload}</script><script>
const data=JSON.parse(document.getElementById('data').textContent),main=document.querySelector('main'),votes=new Map();
const names={default:'默认档案 · 参数化声源','default-physical':'默认档案 · 物理声源','reference-parametric':'参考档案 · 参数化声源',physical:'参考档案 · 物理声源',...(data.voiceNames||{})};
const cases={'flat-clear':'固定音高 · 擦音与鼻音','flat-connect':'固定音高 · 常用中文','scale-clear':'基础音阶 · 中文连音','direct-clear':'直接规划器 · 擦音与鼻音','direct-connect':'直接规划器 · 常用中文','speech-clear':'朗读对照 · 擦音与鼻音','speech-connect':'朗读对照 · 常用中文'};
function el(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
function file(row){const name=document.getElementById('level').checked&&row.previewFile?row.previewFile:row.file;if(!/^[a-z0-9-]+\\.wav$/.test(name))throw Error('Invalid local audio name');return name;}
for(const id of new Set(data.rows.map(r=>r.id))){
 const group=data.rows.filter(r=>r.id===id),section=el('section'),heading=el('h2',cases[id]||id);section.append(heading,el('p',group[0].text));
 const grid=el('div');grid.className='grid';section.append(grid);main.append(section);
 // Keep the user's B/D labels stable when omitting the physical-source pair.
 const choices=data.displayProfiles?data.displayProfiles.map((profile,i)=>({row:group.find(r=>r.profile===profile),letter:['B','D'][i]})):
   [2,0,3,1].filter(i=>i<group.length).map((index,i)=>({row:group[index],letter:String.fromCharCode(65+i)}));
 choices.forEach(({row,letter})=>{
  if(!row)throw Error('Missing comparison profile');
  const key=id+':'+row.profile,card=el('article'),title=el('h3','声音 '+letter);card.className='voice';
  const model=el('span',names[row.profile]||row.profile);model.className='model hidden';title.append(model);
  const audio=el('audio');audio.controls=true;audio.preload='none';audio.src=file(row);audio.dataset.key=key;
  const scores=el('div');scores.className='scores';const vote={id,profile:row.profile,naturalness:null,clarity:null,pitch:null,notes:''};votes.set(key,vote);
  for(const [field,label] of [['naturalness','自然度'],['clarity','咬字'],['pitch','音准']]){
   const wrap=el('label',label),select=el('select');select.setAttribute('aria-label',id+' 声音 '+letter+' '+label);
   for(const v of ['',1,2,3,4,5]){const o=el('option',v===''?'未评分':String(v));o.value=v;select.append(o);}select.onchange=()=>vote[field]=select.value===''?null:Number(select.value);wrap.append(select);scores.append(wrap);
  }
  const notes=el('textarea');notes.className='notes';notes.placeholder='可记录含糊的字、杂音、连音或音高问题';notes.setAttribute('aria-label',id+' 声音 '+letter+' 备注');notes.oninput=()=>vote.notes=notes.value;
  card.append(title,audio,scores,notes);grid.append(card);
 });
}
document.addEventListener('play',event=>{if(event.target instanceof HTMLAudioElement)for(const a of document.querySelectorAll('audio'))if(a!==event.target)a.pause();},true);
document.getElementById('level').onchange=()=>{for(const a of document.querySelectorAll('audio')){const row=data.rows.find(r=>r.id+':'+r.profile===a.dataset.key);a.pause();a.src=file(row);}};
document.getElementById('reveal').onclick=()=>{for(const n of document.querySelectorAll('.model'))n.classList.toggle('hidden');};
document.getElementById('export').onclick=()=>{document.getElementById('review-panel').classList.remove('hidden');document.getElementById('review').value=JSON.stringify({format:'chimera-listening-review',version:1,wasmSha256:data.wasmSha256,createdAt:new Date().toISOString(),votes:[...votes.values()]},null,2);};
</script></html>`,"utf8");
console.log(resolve(root,"quality.html"));
