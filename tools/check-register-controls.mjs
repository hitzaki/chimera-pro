import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const output = process.env.CHIMERA_TEST_OUTPUT, executablePath = process.env.CHIMERA_BROWSER;
assert(output && executablePath, "Set CHIMERA_TEST_OUTPUT and CHIMERA_BROWSER within workspace rules.");
await mkdir(output, { recursive: true });
const browser = await chromium.launchPersistentContext(resolve(output, "profile"), {
  executablePath, headless: true, viewport: { width: 1440, height: 1000 },
  args: ["--autoplay-policy=no-user-gesture-required", "--disable-crash-reporter", "--disable-breakpad"],
});
const errors = [], checks = [], samples = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(process.env.CHIMERA_URL ?? "http://127.0.0.1:5318/", { waitUntil: "networkidle" });
  if (await page.locator("html").getAttribute("lang") === "en") await page.locator(".language-switch").click();
  await page.getByRole("radio", { name: "演唱", exact: true }).click();
  const open=async text=>{
    const summary=page.locator("summary").filter({hasText:text});
    if(!await summary.evaluate(el=>el.parentElement.open))await summary.click();
  };
  await open("编辑音色 ·");await open("声带模型与组织");
  await page.getByLabel("待演唱的歌词", { exact: true }).fill("");
  const model = page.getByRole("combobox", { name: "发声模型", exact: true });
  const style = page.getByRole("combobox", { name: "唱法取向", exact: true });
  await model.selectOption("physical");
  await open("编辑演唱习惯 ·");await open("默认唱法与张力");
  await style.selectOption("1");
  await page.locator(".keys .key.white").first().focus();
  await page.keyboard.down("a");
  await page.waitForFunction(() => window.__chimeraEngine?.latest?.register?.physical && window.__chimeraEngine.latest.t.outRms > 0.001);
  await page.waitForTimeout(1800);
  assert(await model.isDisabled());
  for (const intent of ["1", "2", "3", "4"]) {
    await style.selectOption(intent);
    await page.waitForTimeout(1600);
    const snapshot = await page.evaluate(() => ({...window.__chimeraEngine.latest.register, rms:window.__chimeraEngine.latest.t.outRms,load:window.__chimeraEngine.latest.load}));
    assert(!snapshot.fault && snapshot.measured > 90 && snapshot.rms > 0.001);
    assert(Math.abs(1200 * Math.log2(snapshot.measured/snapshot.target)) < 45);
    samples.push(snapshot);
  }
  assert(samples[0].contact > samples[1].contact + 0.02);
  checks.push("Physical source selected before audio startup, four live intents audible and in tune, distinct contact patterns.");
  checks.push("Model changes locked during held notes; source intent changes remain available.");
  await style.selectOption("0");
  await page.getByRole("checkbox", {name:"手动张力（关闭自动音准）",exact:true}).check();
  await page.getByRole("slider", {name:"张力倍率",exact:true}).fill("0");
  await page.waitForTimeout(600);
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.register.tension - 0.5) < 0.01);
  checks.push("Manual tissue tension reaches the real worklet, bypassing the automatic pitch servo.");
  await page.keyboard.up("a");
  await page.waitForFunction(() => window.__chimeraEngine.latest.t.gate < 0.01);
  await page.getByRole("radio", {name:"发声实验",exact:true}).click();
  await page.waitForFunction(() => !window.__chimeraEngine.latest.register.physical && !window.__chimeraEngine.latest.singing.enabled);
  await page.getByRole("radio", {name:"演唱",exact:true}).click();
  await page.waitForFunction(() => window.__chimeraEngine.latest.register.physical);
  checks.push("Leaving Sing restores the original engine; returning restores experimental settings.");
  await open("编辑音色 ·");await open("声带模型与组织");await open("编辑演唱习惯 ·");
  await page.getByRole("button", {name:"恢复已保存的音色",exact:true}).click();
  await page.getByRole("button", {name:"恢复已保存的习惯",exact:true}).click();
  await page.waitForFunction(() => !window.__chimeraEngine.latest.register.physical);
  assert.equal(await model.inputValue(), "parametric");
  await model.selectOption("physical");
  await open("默认唱法与张力");
  for (const width of [390,768,1440]) {
    await page.setViewportSize({width,height:1000});
    await page.waitForTimeout(150);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({path:resolve(output, `physical-${width}.png`),fullPage:true});
  }
  await page.locator(".language-switch").click();
  assert(await page.getByRole("combobox",{name:"Source model",exact:true}).isVisible());
  assert(await page.getByRole("combobox",{name:"Registration intent",exact:true}).isVisible());
  checks.push("Reset, English labels and phone/tablet/desktop layouts pass.");
  assert.deepEqual(errors, []);
  await writeFile(resolve(output,"result.json"),JSON.stringify({checks,samples,errors},null,2));
  console.log(JSON.stringify({checks,samples,errors},null,2));
} finally { await browser.close(); }
