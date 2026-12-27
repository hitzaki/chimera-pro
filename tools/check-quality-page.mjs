import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER,url=process.env.CHIMERA_QUALITY_URL??"http://127.0.0.1:5319/";
assert(output&&executablePath,"Set workspace output and existing Chrome executable");await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,viewport:{width:1280,height:900},
 args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[];
const pair=process.env.CHIMERA_QUALITY_PAIR==='bd',players=pair?14:28;
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url,{waitUntil:'networkidle'});
 assert.equal(await page.locator('main section').count(),7);assert.equal(await page.locator('audio').count(),players);
 if(pair)for(const section of await page.locator('main section').all()){
  assert.deepEqual(await section.locator('h3').evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent)),['声音 B','声音 D']);
  assert.deepEqual(await section.locator('audio').evaluateAll(nodes=>nodes.map(n=>n.dataset.key.split(':')[1])),['default','reference-parametric']);
 }
 assert.equal(await page.locator('.model:visible').count(),0);
 await page.locator('audio').nth(0).evaluate(el=>el.play());await page.waitForFunction(()=>document.querySelector('audio').currentTime>.1);
 await page.locator('audio').nth(1).evaluate(el=>el.play());await page.waitForFunction(()=>document.querySelector('audio').paused);
 const first=await page.locator('audio').first().getAttribute('src');assert(first.endsWith('-level.wav'));
 const range=await page.request.get(new URL(first,url).href,{headers:{Range:'bytes=0-15'}});
 assert.equal(range.status(),206);assert.equal((await range.body()).toString('ascii',0,4),'RIFF');
 const outside=await page.request.get(new URL('/..%5coutside.wav',url).href);assert.equal(outside.status(),403);
 await page.getByLabel('按文件 RMS 对齐音量',{exact:true}).uncheck();assert(!(await page.locator('audio').first().getAttribute('src')).endsWith('-level.wav'));
 await page.getByRole('button',{name:'显示声音配置',exact:true}).click();assert.equal(await page.locator('.model:visible').count(),players);
 await page.locator('select').first().selectOption('5');await page.locator('.notes').first().fill('测试记录，不是听感评价');
 await page.getByRole('button',{name:'生成听评记录',exact:true}).click();
 const review=JSON.parse(await page.getByRole('textbox',{name:'听评记录 JSON',exact:true}).inputValue());
 assert.equal(review.votes.filter(v=>v.naturalness===5).length,1);assert(review.votes.some(v=>v.notes==='测试记录，不是听感评价'));
 for(const width of [390,768,1280]){
  await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:resolve(output,`quality-${width}.png`),fullPage:true});
 }
 if(pair){assert.equal(review.votes.length,14);assert(review.votes.every(v=>['default','reference-parametric'].includes(v.profile)));}
 assert.deepEqual(errors,[]);const result={audioPlayers:players,groups:7,pair,errors,checks:['Requested comparison profiles and labels, actual audio playback, single-player focus and raw/RMS level toggle work.','HTTP byte ranges serve WAV headers; traversal outside the artifact directory is rejected.','Review JSON retains entered ratings/notes without claiming an actual listening verdict.','Phone/tablet/desktop layouts do not scroll horizontally.']};
 await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await context.close();}
