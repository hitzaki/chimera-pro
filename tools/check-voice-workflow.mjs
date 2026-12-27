import assert from "node:assert/strict";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const output=process.env.CHIMERA_TEST_OUTPUT,executablePath=process.env.CHIMERA_BROWSER;
assert(output&&executablePath,"Set workspace output and existing browser executable");
await mkdir(output,{recursive:true});
const browser=await chromium.launchPersistentContext(resolve(output,"profile"),{executablePath,headless:true,
  viewport:{width:1440,height:1000},acceptDownloads:true,downloadsPath:output,
  args:["--autoplay-policy=no-user-gesture-required","--disable-crash-reporter","--disable-breakpad"]});
const errors=[],checks=[];
try {
  const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:5317/",{waitUntil:"networkidle"});
  if(await page.locator("html").getAttribute("lang")==="en")await page.locator(".language-switch").click();
  await page.getByRole("radio",{name:"演唱",exact:true}).click();
  await page.getByText("音色档案 · 保存 / 对比 / 导入导出",{exact:true}).click();
  const name=page.getByRole("textbox",{name:"档案名称",exact:true});
  const json=page.getByRole("textbox",{name:"档案 JSON",exact:true});
  await name.fill("浏览器基线");
  await page.getByRole("button",{name:"另存档案",exact:true}).click();
  await page.getByRole("button",{name:"导出到 JSON",exact:true}).click();
  const baseline=JSON.parse(await json.inputValue());assert.equal(baseline.version,1);
  await json.fill('{"version":99}');await page.getByRole("button",{name:"校验并导入档案",exact:true}).click();
  assert(await page.getByRole("alert").count());
  await page.getByRole("button",{name:"载入周杰伦参考档案",exact:true}).click();
  const draft=JSON.parse(await json.inputValue());assert(draft.notes.includes("模型估计"));
  await page.getByRole("button",{name:"校验并导入档案",exact:true}).click();
  await page.getByRole("button",{name:"应用并记住基线",exact:true}).click();
  await page.getByLabel("待演唱的歌词",{exact:true}).fill("");
  await page.locator(".keys .key.white").first().focus();await page.keyboard.down("a");
  await page.waitForFunction(()=>window.__chimeraEngine?.latest?.register?.physical && window.__chimeraEngine.latest.t.outRms>0.001);
  // Telemetry reports actual dimensions, not ratios: the reference uses the adult male body.
  assert.deepEqual(draft.body,{female:0,child:0});
  const expectedBody=draft.settings.structure.map((ratio,i)=>ratio*[1,1,2.25,4.6][i]);
  await page.waitForFunction(expected=>window.__chimeraEngine.latest.singing.body.every((value,i)=>Math.abs(value-expected[i])<0.00001),expectedBody);
  assert(await page.getByRole("button",{name:"应用并记住基线",exact:true}).isDisabled());
  await page.keyboard.up("a");await page.waitForFunction(()=>window.__chimeraEngine.latest.t.gate<0.01);
  await page.getByRole("button",{name:"交换 A / B",exact:true}).click();
  await page.waitForFunction(()=>!window.__chimeraEngine.latest.register.physical);
  await page.getByRole("button",{name:"交换 A / B",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.physical);
  checks.push("Strict import, local save, export, experimental reference, stopped A/B and playing lock reach the real engine.");
  await page.reload({waitUntil:"networkidle"});
  await page.getByText("音色档案 · 保存 / 对比 / 导入导出",{exact:true}).click();
  assert(await page.getByRole("combobox",{name:"本地档案",exact:true}).getByRole("option",{name:draft.name,exact:true}).count());
  await page.getByRole("combobox",{name:"本地档案",exact:true}).selectOption({label:draft.name});
  await page.getByRole("button",{name:"应用并记住基线",exact:true}).click();
  await page.getByText("演唱编排 · 音符 / 换气 / 唱法",{exact:true}).click();
  const score={format:"chimera-performance",version:1,name:"独立元音练习",bpm:180,notes:[1,2,3,4].map(style=>({midi:57,beats:2,syllable:"ah",breath:1,vibrato:0,style}))};
  await page.getByRole("textbox",{name:"演唱编排 JSON",exact:true}).fill(JSON.stringify(score,null,2));
  await page.getByRole("button",{name:"保存编排",exact:true}).click();
  await page.getByRole("button",{name:"播放编排",exact:true}).click();
  const styles=[];
  for(const style of [1,2,3,4]) {
    await page.waitForFunction(s=>window.__chimeraEngine?.latest?.register?.style===s&&window.__chimeraEngine.latest.t.outRms>0.001,style);
    styles.push(await page.evaluate(()=>({style:window.__chimeraEngine.latest.register.style,rms:window.__chimeraEngine.latest.t.outRms,fault:window.__chimeraEngine.latest.register.fault})));
  }
  await page.getByRole("button",{name:"停止编排",exact:true}).click();
  await page.waitForFunction(()=>window.__chimeraEngine.latest.register.style===4&&window.__chimeraEngine.latest.t.gate<0.01);
  assert(styles.every(s=>!s.fault));checks.push("Saved score plays all four registration intents on the actual audio thread; Stop releases and restores the baseline.");
  await page.getByRole("button",{name:"离线生成 WAV",exact:true}).click();
  await page.getByRole("link",{name:"保存 WAV",exact:true}).waitFor({timeout:60000});
  const pending=page.waitForEvent("download");await page.getByRole("link",{name:"保存 WAV",exact:true}).click();
  const download=await pending;const wavPath=resolve(output,"performance.wav");await download.saveAs(wavPath);
  const wav=await readFile(wavPath);assert.equal(wav.toString("ascii",0,4),"RIFF");assert.equal(wav.readUInt32LE(24),48000);assert(wav.length>100000);
  let power=0;for(let i=44;i<wav.length;i+=2)power+=(wav.readInt16LE(i)/32768)**2;
  assert(Math.sqrt(power/((wav.length-44)/2))>0.001);
  checks.push("Independent offline voice creates a finite non-silent 48 kHz PCM WAV, saved inside the workspace.");
  for(const width of [390,768,1440]) {
    await page.setViewportSize({width,height:1000});await page.waitForTimeout(150);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:resolve(output,`workflow-${width}.png`),fullPage:true});
  }
  await page.locator(".language-switch").click();
  assert(await page.getByRole("button",{name:"Play performance",exact:true}).isVisible());
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,"result.json"),JSON.stringify({checks,styles,errors},null,2));console.log(JSON.stringify({checks,styles,errors},null,2));
}finally{await browser.close();}
