import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath);await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,'profile'),{executablePath,headless:true,viewport:{width:1440,height:1000},args:['--autoplay-policy=no-user-gesture-required','--disable-crash-reporter','--disable-breakpad']});
const old=JSON.stringify({tones:[],habits:[],toneId:'jay',habitId:'steady'}),errors=[];
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({old})=>{
  if(!localStorage.getItem('two-voice-test-seeded')){
   localStorage.setItem('chimera-pro.voice-library.v2',old);
   localStorage.setItem('chimera-pro.song-adjustments.v1',JSON.stringify({'tune:dreamy':{pressure:1.5,breathiness:.4}}));
   localStorage.removeItem('chimera-pro.voice-choice.v3');
   localStorage.setItem('two-voice-test-seeded','1');
  }
 },{old});
 await page.goto(process.env.CHIMERA_URL??'http://127.0.0.1:5318/',{waitUntil:'networkidle'});
 if(await page.locator('html').getAttribute('lang')==='en')await page.locator('.language-switch').click();
 await page.getByRole('radio',{name:'演唱',exact:true}).click();
 const picker=page.getByRole('combobox',{name:'选择音色',exact:true});
 await page.waitForFunction(()=>document.querySelector('.voice-picker select')?.value==='latest-d');
 assert.deepEqual(await picker.locator('option').evaluateAll(els=>els.map(e=>e.value)),['male','latest-d']);
 assert.equal(await page.getByRole('combobox',{name:'选择演唱习惯',exact:true}).count(),0);
 assert(!(await page.locator('.voice-picker').textContent()).includes('周杰伦'));
 assert.equal(await page.evaluate(()=>localStorage.getItem('chimera-pro.voice-library.v2')),old);
 await page.evaluate(()=>{const e=window.__chimeraEngine,original=e.schedule.bind(e);window.__voicePlans=[];window.__voiceSources=[];window.__voiceControls=[];
  e.schedule=p=>{window.__voicePlans.push(structuredClone(p));return original(p);};
  const source=e.setSource.bind(e),controls=e.setSinging.bind(e);
  e.setSource=p=>{window.__voiceSources.push(structuredClone(p));return source(p);};
  e.setSinging=p=>{window.__voiceControls.push(structuredClone(p));return controls(p);};
 });
 await page.getByRole('button',{name:'演唱',exact:true}).click();
 await page.waitForFunction(()=>window.__voicePlans.length&&window.__chimeraEngine.latest?.t.outRms>.001);
 assert(await page.evaluate(()=>window.__voicePlans.at(-1).gestures.some(g=>g.label==='phonation release')));
 assert.equal(await page.evaluate(()=>window.__chimeraEngine.latest.register.physical),false);
 const optimized=await page.evaluate(()=>({source:window.__voiceSources.at(-1),controls:window.__voiceControls.at(-1)}));
 assert.equal(optimized.source.drift,0);assert.equal(optimized.source.roughness,0);assert.equal(optimized.source.f0,110);
 assert.equal(optimized.controls.source.jitter,0);assert.equal(optimized.controls.source.shimmer,0);
 await picker.selectOption('male');await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
 await page.getByRole('button',{name:'演唱',exact:true}).click();
 await page.waitForFunction(()=>window.__voicePlans.length>=2&&window.__chimeraEngine.latest.t.outRms>.001);
 assert(!(await page.evaluate(()=>window.__voicePlans.at(-1).gestures.some(g=>g.label==='phonation release'))));
 const reference=await page.evaluate(()=>({source:window.__voiceSources.at(-1),controls:window.__voiceControls.at(-1)}));
 assert(reference.source.drift>0&&reference.source.roughness>0);assert.deepEqual(reference.controls.source,{});
 await page.getByRole('button',{name:'停止',exact:true}).click();
 await page.reload({waitUntil:'networkidle'});assert.equal(await picker.inputValue(),'male');
 await picker.selectOption('latest-d');await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
 await page.reload({waitUntil:'networkidle'});assert.equal(await picker.inputValue(),'latest-d');
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(output,`voices-${width}.png`),fullPage:true});}
 assert.deepEqual(errors,[]);await writeFile(resolve(output,'result.json'),JSON.stringify({errors,checks:['Only original male and latest D; legacy Jay/habit selections migrate without deleting the archive.','D schedules its release optimization; original male does not; both play real audio without the physical source.','Both selections persist on reload and fit phone/tablet/desktop.']},null,2));
 console.log('Two-voice migration and actual playback passed.');
}finally{await context.close();}
