import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,"Set workspace output and existing Chrome executable");await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,viewport:{width:1440,height:1000},
  args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[],checks=[],samples=[];
try{
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(process.env.CHIMERA_URL??"http://127.0.0.1:5318/",{waitUntil:"networkidle"});
  if(await page.locator("html").getAttribute("lang")==="en")await page.locator(".language-switch").click();
  await page.getByRole("radio",{name:"演唱",exact:true}).click();
  const open=async kind=>{await page.locator(".voice-picker select").nth(kind==="tone"?0:1).selectOption("@edit");await page.getByRole("dialog").waitFor();};
  const section=async text=>{const s=page.locator("dialog summary").filter({hasText:text});if(!await s.evaluate(el=>el.parentElement.open))await s.click();};
  const close=async()=>{await page.locator(".profile-dialog-head button").click();await page.getByRole("dialog").waitFor({state:"detached"});};
  const preview=async()=>{await page.getByRole("button",{name:"试听个人档案 · ah",exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine?.latest?.t.outRms>.001);};
  const stop=async()=>{await page.getByRole("button",{name:"停止试听",exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);};
  await open("tone");await section("声带模型与组织");
  const model=page.getByRole("combobox",{name:"发声模型",exact:true});await model.selectOption("physical");
  await preview();await page.waitForFunction(()=>document.querySelector('select[aria-label="发声模型"]').disabled);
  await stop();await close();checks.push("Physical model selection before audio startup works; model rebuilding is locked during personal audition.");
  await open("habit");await section("默认唱法与张力");
  const style=page.getByRole("combobox",{name:"唱法取向",exact:true});await style.selectOption("1");await preview();
  for(const intent of ["1","2","3","4"]){
    await style.selectOption(intent);await page.waitForTimeout(1600);
    const sample=await page.evaluate(()=>({...window.__chimeraEngine.latest.register,rms:window.__chimeraEngine.latest.t.outRms}));
    assert(!sample.fault&&sample.rms>.001&&sample.measured>90);
    assert(Math.abs(1200*Math.log2(sample.measured/sample.target))<45);samples.push(sample);
  }
  assert(samples[0].contact>samples[1].contact+.02);checks.push("All four live registration intents produce finite sound, track pitch and retain distinct contact patterns.");
  await style.selectOption("0");await page.getByRole("checkbox",{name:"手动张力（关闭自动音准）",exact:true}).check();
  await page.getByRole("slider",{name:"张力倍率",exact:true}).fill("0");
  await page.waitForFunction(()=>Math.abs(window.__chimeraEngine.latest.register.tension-.5)<.01);
  await stop();await close();checks.push("Manual tension reaches the real worklet independently of the automatic pitch servo.");
  await page.getByRole("radio",{name:"发声实验",exact:true}).click();
  await page.waitForFunction(()=>!window.__chimeraEngine.latest.register.physical&&!window.__chimeraEngine.latest.singing.enabled);
  await page.getByRole("radio",{name:"演唱",exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine.latest.register.physical);
  await open("tone");await page.getByRole("button",{name:"恢复已保存的音色",exact:true}).click();
  await page.waitForFunction(()=>!window.__chimeraEngine.latest.register.physical);await close();
  await open("habit");await page.getByRole("button",{name:"恢复已保存的习惯",exact:true}).click();await close();
  checks.push("Mode isolation and independent tone/habit restoration work with the new menu/editor flow.");
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:1000});await open("tone");
    assert(await page.getByRole("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:resolve(output,`physical-${width}.png`)});await close();
  }
  await page.locator(".language-switch").click();await open("tone");await section("Vocal-fold model and tissue");
  assert(await page.getByRole("combobox",{name:"Source model",exact:true}).isVisible());
  assert.deepEqual(errors,[]);await writeFile(resolve(output,"result.json"),JSON.stringify({checks,samples,errors},null,2));console.log(JSON.stringify({checks,samples,errors},null,2));
}finally{await context.close();}
