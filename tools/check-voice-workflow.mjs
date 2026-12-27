import assert from "node:assert/strict";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,"Set workspace output and existing browser executable");
await mkdir(output,{recursive:true});
const reference=JSON.parse(await readFile(new URL("../src/ui/profiles/jay-reference.json",import.meta.url),"utf8"));
const browser=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,
  viewport:{width:1440,height:1000},acceptDownloads:true,downloadsPath:output,
  args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[],checks=[];
try {
  const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(p=>{
    if(!localStorage.getItem("workflow-seeded-v2")){
      localStorage.setItem("chimera-pro.voice-profiles.v1",JSON.stringify([{...p,name:"旧版参考备份"}]));
      localStorage.setItem("workflow-seeded-v2","1");
    }
  },reference);
  await page.goto(process.env.CHIMERA_TEST_URL??"http://127.0.0.1:5318/",{waitUntil:"networkidle"});
  if(await page.locator("html").getAttribute("lang")==="en")await page.locator(".language-switch").click();
  await page.getByRole("radio",{name:"演唱",exact:true}).click();
  const voice=page.getByRole("combobox",{name:"选择音色",exact:true});
  const habit=page.getByRole("combobox",{name:"选择演唱习惯",exact:true});
  const settled=()=>page.waitForFunction(()=>!document.querySelector('.voice-picker select')?.disabled);
  const chooseVoice=async id=>{await voice.selectOption(id);await settled();};
  const chooseHabit=async id=>{await habit.selectOption(id);await settled();};
  const open=async text=>{
    const summary=page.locator("summary").filter({hasText:text});
    if(!await summary.evaluate(el=>el.parentElement.open))await summary.click();
  };
  assert(await voice.getByRole("option",{name:"旧版参考备份",exact:true}).count());
  assert.equal(await page.getByRole("button",{name:"交换 A / B",exact:true}).count(),0);
  await chooseVoice("jay");
  await page.getByLabel("待演唱的歌词",{exact:true}).fill("");
  const sound=async()=>{
    await page.locator(".keys .key.white").first().focus();await page.keyboard.down("a");
    await page.waitForFunction(()=>window.__chimeraEngine?.latest?.t.outRms>0.001);
  };
  await sound();
  const expected=reference.settings.structure.map((v,i)=>v*[1,1,2.25,4.6][i]);
  await page.waitForFunction(expected=>window.__chimeraEngine.latest.register.physical&&window.__chimeraEngine.latest.register.style===4&&window.__chimeraEngine.latest.singing.body.every((v,i)=>Math.abs(v-expected[i])<1e-5),expected);
  // A selector change stops a held note itself, with no manual Stop/import/apply sequence.
  await chooseHabit("steady");await page.keyboard.up("a");
  await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<0.01&&window.__chimeraEngine.latest.register.style===0);
  assert.deepEqual(await page.evaluate(()=>window.__chimeraEngine.latest.singing.body),expected);
  await chooseVoice("female");assert.equal(await habit.inputValue(),"steady");
  await chooseVoice("jay");assert.equal(await habit.inputValue(),"steady");
  checks.push("Direct voice selection reaches the physical engine; independent habits survive voice changes; selection releases a held key.");

  await open("编辑音色 ·");
  await page.getByRole("textbox",{name:"音色名称",exact:true}).fill("我的参考音色");
  await page.getByRole("button",{name:"另存为新音色",exact:true}).click();
  const voiceId=await voice.inputValue();assert(!["male","female","child","jay"].includes(voiceId));
  await open("编辑演唱习惯 ·");
  await page.getByRole("textbox",{name:"习惯名称",exact:true}).fill("我的平稳习惯");
  await page.getByRole("button",{name:"另存为新习惯",exact:true}).click();
  const habitId=await habit.inputValue();
  const editors=page.locator(".singing-editor");
  await editors.nth(0).locator(".profile-management summary").click();
  await page.getByRole("button",{name:"导出当前音色",exact:true}).click();
  const toneJSON=page.getByRole("textbox",{name:"音色档案内容",exact:true});
  const tone=JSON.parse(await toneJSON.inputValue());assert.equal(tone.format,"chimera-timbre");assert.equal(tone.register.physical,true);
  assert(!("vibrato" in tone));assert(!("style" in tone.register));
  await editors.nth(1).locator(".profile-management summary").click();
  await page.getByRole("button",{name:"导出当前习惯",exact:true}).click();
  const habits=JSON.parse(await page.getByRole("textbox",{name:"习惯档案内容",exact:true}).inputValue());
  assert.equal(habits.format,"chimera-habits");assert.equal(habits.vibrato,0);assert(!("body" in habits));
  await toneJSON.fill('{"version":99}');await editors.nth(0).getByRole("button",{name:"导入档案",exact:true}).click();
  assert(await editors.nth(0).getByRole("alert").count());
  await toneJSON.fill(JSON.stringify({...tone,name:"导入音色"}));await editors.nth(0).getByRole("button",{name:"导入档案",exact:true}).click();
  assert.equal(await voice.inputValue(),voiceId);assert.equal(await habit.inputValue(),habitId);
  assert(await voice.getByRole("option",{name:"导入音色",exact:true}).count());
  await page.reload({waitUntil:"networkidle"});
  assert.equal(await voice.inputValue(),voiceId);assert.equal(await habit.inputValue(),habitId);
  await sound();await page.waitForFunction(()=>window.__chimeraEngine.latest.register.physical);
  await page.keyboard.up("a");await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<0.01);
  checks.push("Independent save/export/import and legacy migration work; imported presets do not apply automatically; both selections restore after reload.");
  await chooseHabit("recommended"); // This saved voice recommends the steady settings captured above.
  assert.equal(await voice.inputValue(),voiceId);
  await chooseVoice("jay");
  await open("演唱编排 ·");
  const score={format:"chimera-performance",version:1,name:"独立元音练习",bpm:180,notes:[1,2,3,4].map(style=>({midi:57,beats:2,syllable:"ah",breath:1,vibrato:0,style}))};
  await page.getByRole("textbox",{name:"演唱编排 JSON",exact:true}).fill(JSON.stringify(score));
  await page.getByRole("button",{name:"保存编排",exact:true}).click();
  await page.getByRole("button",{name:"播放编排",exact:true}).click();
  const styles=[];
  for(const style of [1,2,3,4]){
    await page.waitForFunction(s=>window.__chimeraEngine?.latest?.register?.style===s&&window.__chimeraEngine.latest.t.outRms>0.001,style);
    styles.push(await page.evaluate(()=>({style:window.__chimeraEngine.latest.register.style,rms:window.__chimeraEngine.latest.t.outRms,fault:window.__chimeraEngine.latest.register.fault})));
  }
  await page.getByRole("button",{name:"停止编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.style===4&&window.__chimeraEngine.latest.t.gate<0.01);
  assert(styles.every(s=>!s.fault));
  await page.getByRole("button",{name:"播放编排",exact:true}).click();
  await chooseVoice("female");await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<0.01&&!window.__chimeraEngine.latest.register.physical);
  await chooseVoice("jay");
  checks.push("Per-note registration overrides the selected habit; switching voice during playback stops the score and clears its registration events.");
  await page.getByRole("button",{name:"离线生成 WAV",exact:true}).click();
  await page.getByRole("link",{name:"保存 WAV",exact:true}).waitFor({timeout:60000});
  const pending=page.waitForEvent("download");await page.getByRole("link",{name:"保存 WAV",exact:true}).click();
  const download=await pending,wavPath=resolve(output,"performance.wav");await download.saveAs(wavPath);
  const wav=await readFile(wavPath);assert.equal(wav.toString("ascii",0,4),"RIFF");assert.equal(wav.readUInt32LE(24),48000);
  let power=0;for(let i=44;i<wav.length;i+=2)power+=(wav.readInt16LE(i)/32768)**2;
  assert(Math.sqrt(power/((wav.length-44)/2))>0.001);checks.push("Independent offline voice produces a finite non-silent 48 kHz PCM WAV.");
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:1000});await page.waitForTimeout(150);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:resolve(output,`workflow-${width}.png`),fullPage:true});
    for(const editor of await page.locator(".singing-editor").all()){
      await editor.evaluate(el=>{el.open=true;el.querySelectorAll("details").forEach(d=>d.open=true);});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:resolve(output,`editor-${width}-${await editor.locator('summary').first().textContent().then(t=>t.includes('编辑音色')?'voice':'habits')}.png`),fullPage:true});
      await editor.evaluate(el=>{el.open=false;el.querySelectorAll("details").forEach(d=>d.open=false);});
    }
  }
  // Regression: literal range endpoints must survive strict profile validation (0.9 rounding).
  await chooseVoice("male");await open("编辑音色 ·");await open("高级声门参数 ·");
  await page.getByRole("checkbox",{name:"手动 · 开闭时序偏斜",exact:true}).check();
  await page.getByRole("slider",{name:"开闭时序偏斜",exact:true}).focus();await page.keyboard.press("End");
  assert(await voice.isVisible());
  await page.locator(".singing-editor").nth(0).locator(".profile-management summary").click();
  await page.getByRole("button",{name:"导出当前音色",exact:true}).click();
  assert.equal(JSON.parse(await toneJSON.inputValue()).source.skew,.9);
  await page.getByRole("button",{name:"恢复已保存的音色",exact:true}).click();await settled();
  checks.push("Mobile/desktop editors have no horizontal overflow; a manual pulse-skew maximum remains valid and can be restored.");
  await page.locator(".language-switch").click();assert(await page.getByRole("combobox",{name:"Choose voice",exact:true}).isVisible());
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,"result.json"),JSON.stringify({checks,styles,errors},null,2));console.log(JSON.stringify({checks,styles,errors},null,2));
}finally{await browser.close();}
