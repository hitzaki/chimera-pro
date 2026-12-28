import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath);await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,'profile'),{executablePath,headless:true,viewport:{width:1440,height:1000},args:['--autoplay-policy=no-user-gesture-required','--disable-crash-reporter','--disable-breakpad']});
const errors=[];
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__palateEdges=[];const draw=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){
   if(text==='SOFT PALATE'&&this.canvas.closest?.('dialog')&&window.__palateEdges.length<10){
    window.__palateEdges.push({right:x+this.measureText(text).width,width:this.canvas.getBoundingClientRect().width});
   }
   return draw.call(this,text,x,y,...rest);
  };
 });
 await page.goto(process.env.CHIMERA_URL??'http://127.0.0.1:5318/',{waitUntil:'networkidle'});
 if(await page.locator('html').getAttribute('lang')==='en')await page.locator('.language-switch').click();
 await page.getByRole('radio',{name:'演唱',exact:true}).click();
 const menu=page.locator('select').filter({has:page.locator('option[value^="local:"]')});await menu.waitFor();
 const options=await menu.locator('option').evaluateAll(els=>els.map(o=>({value:o.value,text:o.textContent})));
 const at=options.findIndex(o=>o.value==='song:送别');assert(at>=0&&options[at+1].value.startsWith('local:'));
 const local=options[at+1];assert(local.text.includes('1分钟'));
 await page.getByRole('combobox',{name:'选择音色',exact:true}).selectOption('male');
 await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
 await menu.selectOption(local.value);
 await page.evaluate(()=>{const e=window.__chimeraEngine,original=e.schedule.bind(e);window.__localPlans=[];e.schedule=p=>{window.__localPlans.push(structuredClone(p));return original(p);};});
 await page.getByRole('button',{name:'演唱',exact:true}).click();
 await page.waitForFunction(()=>window.__localPlans.length===1&&window.__chimeraEngine.latest?.t.outRms>.001);
 const run=await page.evaluate(()=>({end:window.__localPlans[0].end,segments:window.__localPlans[0].segments.length,rms:window.__chimeraEngine.latest.t.outRms}));
 assert(run.end>60&&run.end<61);assert(run.segments>100);
 assert.equal(await page.getByRole('combobox',{name:'选择音色',exact:true}).inputValue(),'male');
 assert((await page.getByRole('textbox',{name:'待演唱的歌词',exact:true}).inputValue()).length>30);
 await page.getByRole('button',{name:'停止',exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);
 await page.reload({waitUntil:'networkidle'});assert.equal(await menu.inputValue(),local.value);
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(output,`local-song-${width}.png`),fullPage:true});}
 await page.setViewportSize({width:375,height:812});
 if(await page.locator('html').getAttribute('lang')!=='en')await page.locator('.language-switch').click();
 if(await page.locator('.voice-picker option[value="@edit"]').count()){
  await page.locator('.voice-picker select').first().selectOption('@edit');await page.getByRole('dialog').waitFor();
  await page.waitForFunction(()=>window.__palateEdges.length>0);
  const edges=await page.evaluate(()=>window.__palateEdges);assert(edges.every(e=>e.width>0&&e.right<=e.width-7));
  await page.keyboard.press('Escape');
 }
 assert.deepEqual(errors,[]);await writeFile(resolve(output,'result.json'),JSON.stringify({run,errors,checks:['Local minute entry is immediately after Songbie; plays real audio, retains the voice, shows its words, stops and survives reload.','Phone/tablet/desktop have no horizontal overflow.']},null,2));
 console.log(JSON.stringify({run,errors}));
}finally{await context.close();}
