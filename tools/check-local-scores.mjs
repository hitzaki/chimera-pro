import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,'Set workspace output and existing browser');await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,'profile'),{executablePath,headless:true,viewport:{width:1440,height:1000},
 args:['--autoplay-policy=no-user-gesture-required','--disable-crash-reporter','--disable-breakpad']});
const errors=[],checks=[];
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.CHIMERA_URL??'http://127.0.0.1:5318/',{waitUntil:'networkidle'});
 if(await page.locator('html').getAttribute('lang')==='en')await page.locator('.language-switch').click();
 await page.getByRole('radio',{name:'演唱',exact:true}).click();
 await page.getByRole('combobox',{name:'选择音色',exact:true}).selectOption('jay');
 await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
 await page.locator('summary').filter({hasText:'演唱编排 ·'}).click();
 const library=page.getByRole('combobox',{name:'本地参考曲谱',exact:true});await library.waitFor();
 await library.selectOption('secret-40-43');await page.getByRole('button',{name:'载入本地曲谱',exact:true}).click();
 const json=page.getByRole('textbox',{name:'演唱编排 JSON',exact:true});
 await page.waitForFunction(()=>document.querySelector('textarea[aria-label="演唱编排 JSON"]').value.includes('本地片段转谱草案'));
 const draft=JSON.parse(await json.inputValue());assert.equal(draft.notes.length,8);assert(draft.notes.every(n=>n.style===null&&n.vibrato===null));
 assert.equal(await page.getByRole('combobox',{name:'选择音色',exact:true}).inputValue(),'jay');
 await page.getByRole('button',{name:'播放编排',exact:true}).click();
 await page.waitForFunction(()=>window.__chimeraEngine?.latest?.register.physical&&window.__chimeraEngine.latest.t.outRms>.001);
 await page.getByRole('button',{name:'停止编排',exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);
 checks.push('The optional workspace-local transcription draft loads eight notes from supplied material and plays on the selected physical voice without changing its profile.');
 const file=page.getByLabel('导入曲谱 JSON',{exact:true});
 await file.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":99}')});
 assert(await page.locator('.local-scores [role="alert"]').count());assert.equal(JSON.parse(await json.inputValue()).name,draft.name);
 const imported={...draft,name:'导入检查片段',notes:[{midi:57,beats:2,syllable:'啊',breath:1,vibrato:null,style:null}]};
 await file.setInputFiles({name:'local.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
 await page.waitForFunction(()=>document.querySelector('textarea[aria-label="演唱编排 JSON"]').value.includes('导入检查片段'));
 assert.equal(await page.locator('.local-scores [role="alert"]').count(),0);
 checks.push('A supplied performance JSON imports atomically; invalid input leaves the current score intact.');
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(output,`scores-${width}.png`),fullPage:true});}
 assert.deepEqual(errors,[]);await writeFile(resolve(output,'result.json'),JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await context.close();}
