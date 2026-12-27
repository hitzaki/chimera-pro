import assert from "node:assert/strict";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,"Set workspace output and existing Chrome executable");await mkdir(output,{recursive:true});
const context=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,
  viewport:{width:1440,height:1000},downloadsPath:output,acceptDownloads:true,
  args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[],checks=[];
try{
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(process.env.CHIMERA_URL??"http://127.0.0.1:5318/",{waitUntil:"networkidle"});
  if(await page.locator("html").getAttribute("lang")==="en")await page.locator(".language-switch").click();
  await page.getByRole("radio",{name:"演唱",exact:true}).click();
  const voice=page.getByRole("combobox",{name:"选择音色",exact:true}),habit=page.getByRole("combobox",{name:"选择演唱习惯",exact:true});
  const wait=()=>page.waitForFunction(()=>!document.querySelector('.voice-picker select')?.disabled);
  const choose=async(control,id)=>{await control.selectOption(id);await wait();};
  const close=async()=>{await page.getByRole("button",{name:"关闭档案窗口",exact:true}).click();await page.getByRole("dialog").waitFor({state:"detached"});};
  const open=async(control,action="@edit")=>{await control.selectOption(action);await page.getByRole("dialog").waitFor();};
  assert.equal(await page.locator(".right .voice-profiles,.right .singing-editor").count(),0);
  assert.deepEqual(await voice.locator("option").evaluateAll(options=>options.slice(-3).map(o=>o.value)),["@new","@edit","@manage"]);
  await choose(voice,"jay");
  await page.getByRole("slider",{name:"颤音增减",exact:true}).fill("438");
  await page.getByRole("slider",{name:"力度倍率",exact:true}).fill("700");
  assert((await page.locator(".song-effective").textContent()).includes("25 → 15"));
  await open(voice);
  const dialog=page.getByRole("dialog");
  await dialog.locator(".profile-management summary").click();
  await dialog.getByRole("button",{name:"导出当前音色",exact:true}).click();
  const tone=JSON.parse(await dialog.getByRole("textbox",{name:"音色档案内容",exact:true}).inputValue());
  assert.equal(tone.recommended.vibrato,25);assert(Math.abs(tone.recommended.macros.pressure-6.876436999944463)<1e-8);
  await dialog.getByRole("button",{name:"试听个人档案 · ah",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine?.latest?.register.physical&&window.__chimeraEngine.latest.t.outRms>0.001);
  await page.waitForFunction(pressure=>Math.abs(window.__chimeraEngine.latest.t.pLung-pressure)<.3,tone.recommended.macros.pressure);
  const first=await page.evaluate(()=>window.__chimeraEngine.latest.t.pLung);
  assert(Math.abs(first-tone.recommended.macros.pressure)<.3);
  await dialog.getByRole("button",{name:"停止试听",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);
  await dialog.focus();await page.keyboard.press("a");await page.keyboard.press("Space");await page.waitForTimeout(100);
  assert(await page.evaluate(()=>window.__chimeraEngine.latest.t.gate<.01));
  await close();
  assert((await page.locator(".song-effective").textContent()).includes("25 → 15"));
  checks.push("Profile actions are at the bottom of the top-left menus. The right column contains only song controls. Profile audition excludes song adjustments and keyboard shortcuts cannot start the background song.");
  console.log(checks.at(-1));
  await open(voice,"@new");
  await dialog.getByRole("textbox",{name:"音色名称",exact:true}).fill("验收音色");
  await dialog.getByRole("button",{name:"另存为新音色",exact:true}).click();await close();
  assert(!["male","female","child","jay"].includes(await voice.inputValue()));
  await choose(voice,"jay");

  await open(habit,"@new");
  assert.equal(await dialog.getByRole("textbox",{name:"习惯名称",exact:true}).inputValue(),"");
  await dialog.getByRole("textbox",{name:"习惯名称",exact:true}).fill("验收习惯");
  await dialog.getByRole("button",{name:"另存为新习惯",exact:true}).click();await close();
  const habitId=await habit.inputValue();assert(!["recommended","natural","steady"].includes(habitId));
  await choose(voice,"female");assert.equal(await habit.inputValue(),habitId);
  assert((await page.locator(".song-effective").textContent()).includes("25 → 15"));
  await choose(voice,"jay");
  await open(voice,"@manage");
  assert(await dialog.getByRole("textbox",{name:"音色档案内容",exact:true}).isVisible());
  await dialog.getByRole("textbox",{name:"音色档案内容",exact:true}).fill('{"version":99}');
  await dialog.getByRole("button",{name:"导入档案",exact:true}).click();assert(await dialog.getByRole("alert").count());
  await close();
  checks.push("New habit creation, independent habit retention and management/import validation work without changing personal vibrato or pressure through song controls.");
  console.log(checks.at(-1));

  await page.locator(".singing-section > summary").filter({hasText:"演唱编排 ·"}).click();
  const score={format:"chimera-performance",version:1,name:"继承与覆盖验收",bpm:120,notes:[
    {midi:57,beats:2,syllable:"ah",breath:1,vibrato:null,style:null},
    {midi:57,beats:2,syllable:"ah",breath:1,vibrato:0,style:1},
  ]};
  await page.getByRole("textbox",{name:"演唱编排 JSON",exact:true}).fill(JSON.stringify(score));
  await page.getByRole("button",{name:"播放编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.t.outRms>0.001);
  await page.getByRole("button",{name:"停止编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<.01);
  // The performance now has its own adjustment scope, separate from the selected stock tune.
  assert((await page.locator(".song-context").textContent()).includes(score.name));
  await page.getByRole("combobox",{name:"本曲默认唱法",exact:true}).selectOption("2");
  await page.getByRole("slider",{name:"颤音增减",exact:true}).fill("438");
  await page.getByRole("button",{name:"播放编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.style===2&&window.__chimeraEngine.latest.t.outRms>0.001);
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.style===1&&window.__chimeraEngine.latest.t.outRms>0.001);
  await page.getByRole("button",{name:"停止编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.style===2&&window.__chimeraEngine.latest.t.gate<.01);
  await page.getByRole("textbox",{name:"演唱编排 JSON",exact:true}).fill(JSON.stringify({...score,name:"独立离线副本"}));
  await page.getByRole("button",{name:"离线生成 WAV",exact:true}).click();
  const save=page.getByRole("link",{name:"保存 WAV",exact:true});await save.waitFor({timeout:60000});
  const pending=page.waitForEvent("download");await save.click();const download=await pending;
  const file=resolve(output,"inheritance.wav");await download.saveAs(file);const wav=await readFile(file);
  assert.equal(wav.toString("ascii",0,4),"RIFF");assert.equal(wav.readUInt32LE(24),48000);
  let power=0;for(let i=44;i<wav.length;i+=2)power+=(wav.readInt16LE(i)/32768)**2;
  assert(Math.sqrt(power/((wav.length-44)/2))>.001);
  assert((await page.locator(".song-context").textContent()).includes(score.name));
  assert.equal(await page.evaluate(()=>window.__chimeraEngine.latest.register.style),2);
  checks.push("Null note controls inherit song defaults; explicit note controls override them. Realtime register changes and offline 48 kHz WAV both work.");
  await page.reload({waitUntil:"networkidle"});
  assert.equal(await habit.inputValue(),habitId);
  assert((await page.locator(".song-effective").textContent()).includes("25 → 15"));
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:1000});await page.waitForTimeout(100);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:resolve(output,`song-${width}.png`),fullPage:true});
    for(const [control,kind] of [[voice,"voice"],[habit,"habits"]]){
      await open(control);
      assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.screenshot({path:resolve(output,`dialog-${kind}-${width}.png`)});
      await page.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
    }
  }
  await page.locator(".language-switch").click();await open(page.getByRole("combobox",{name:"Choose voice",exact:true}));
  assert(await page.getByRole("dialog",{name:"Voice profile",exact:true}).isVisible());
  assert.deepEqual(errors,[]);checks.push("Selections and song-specific offsets survive reload; Chinese/English profile dialogs fit phone/tablet/desktop and Escape closes them.");
  await writeFile(resolve(output,"result.json"),JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await context.close();}
