import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,"Set workspace output and existing Chrome executable");await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,viewport:{width:1440,height:1000},
  args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[],checks=[];
try{
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(process.env.CHIMERA_URL??"http://127.0.0.1:5318/",{waitUntil:"networkidle"});
  if(await page.locator("html").getAttribute("lang")==="en")await page.locator(".language-switch").click();
  await page.getByRole("radio",{name:"演唱",exact:true}).click();
  await page.getByRole("combobox",{name:"选择音色",exact:true}).selectOption("jay");
  await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
  await page.getByRole("textbox",{name:"待演唱的歌词",exact:true}).fill("");
  await page.evaluate(()=>{
    const engine=window.__chimeraEngine,original=engine.schedule.bind(engine);
    window.__rangePlans=[];
    engine.schedule=plan=>{window.__rangePlans.push(structuredClone(plan));return original(plan);};
  });
  await page.getByRole("button",{name:"演唱",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest?.t.outRms>.001&&window.__rangePlans.length===1);
  const pitched=await page.evaluate(()=>window.__rangePlans[0].gestures.flatMap(g=>g.targets.f0?[g.targets.f0]:[]));
  assert(pitched.length);assert(pitched.every(hz=>hz>=130&&hz<=650));assert(Math.min(...pitched)>=219);
  assert((await page.locator(".song-effective").allTextContents()).some(t=>t.includes("+12")));
  await page.getByRole("button",{name:"停止",exact:true}).click();await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);
  checks.push("A physical voice receives the default tune an octave higher, preserving pitch intervals instead of clamping low notes; the range shift is visible.");
  await page.getByRole("checkbox",{name:"预设曲调自动适配物理音域（整八度）",exact:true}).uncheck();
  await page.getByRole("button",{name:"演唱",exact:true}).click();
  await page.locator(".song-play-error").waitFor();
  assert((await page.locator(".song-play-error").textContent()).includes("130–650"));
  assert.equal(await page.evaluate(()=>window.__rangePlans.length),1);
  checks.push("With fitting disabled, an out-of-range physical melody shows an error and never reaches the scheduler.");
  await page.getByRole("combobox",{name:"选择音色",exact:true}).selectOption("male");
  await page.waitForFunction(()=>!document.querySelector('.voice-picker select').disabled);
  await page.getByRole("button",{name:"演唱",exact:true}).click();
  await page.waitForFunction(()=>window.__rangePlans.length===2&&window.__chimeraEngine.latest.t.outRms>.001);
  const originalPitch=await page.evaluate(()=>window.__rangePlans[1].gestures.flatMap(g=>g.targets.f0?[g.targets.f0]:[]));
  assert(Math.min(...originalPitch)<130);assert.equal(await page.locator(".song-play-error").count(),0);
  await page.getByRole("button",{name:"停止",exact:true}).click();
  checks.push("The parametric voice retains the original low-pitched score; playback errors clear when the next valid performance starts.");
  assert.deepEqual(errors,[]);await page.screenshot({path:resolve(output,"range-fit.png"),fullPage:true});
  await writeFile(resolve(output,"result.json"),JSON.stringify({checks,physicalPitches:pitched,parametricPitches:originalPitch,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await context.close();}
