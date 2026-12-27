import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
const output = process.env.CHIMERA_TEST_OUTPUT, executablePath = process.env.CHIMERA_BROWSER;
assert(output && executablePath, "Set CHIMERA_TEST_OUTPUT and CHIMERA_BROWSER.");
await mkdir(output, { recursive: true });
const browser = await chromium.launchPersistentContext(resolve(output, "profile"), {
  executablePath, headless: true, viewport: { width: 1440, height: 1000 },
  args: ["--autoplay-policy=no-user-gesture-required", "--disable-crash-reporter", "--disable-breakpad"],
});
const errors = [], checks = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(process.env.CHIMERA_URL??"http://127.0.0.1:5318/", { waitUntil: "networkidle" });
  if (await page.locator("html").getAttribute("lang") === "en") await page.locator(".language-switch").click();
  await page.getByRole("radio", { name: "演唱", exact: true }).click();
  await page.getByLabel("待演唱的歌词", { exact: true }).fill("");
  await page.getByRole("combobox",{name:"选择音色",exact:true}).selectOption("@edit");
  await page.getByRole("dialog").waitFor();
  await page.getByText("身体结构 · 停播后应用", { exact: true }).click();
  await page.getByRole("slider", { name: "整体尺寸", exact: true }).fill("0");
  await page.getByRole("button", { name: "应用结构", exact: true }).click();
  await page.getByText("身体结构 · 停播后应用", { exact: true }).click();
  await page.getByText("高级声门参数 · 自动 / 手动", { exact: true }).click();
  const automaticDial = page.locator(".singing-override .enc-dial").first();
  await automaticDial.scrollIntoViewIfNeeded();
  const box = await automaticDial.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 30, box.y + 2); await page.mouse.up();
  assert.equal(await page.getByRole("checkbox", { name: "手动 · 开放比例", exact: true }).isChecked(), false);
  await page.getByRole("checkbox", { name: "手动 · 开放比例", exact: true }).check();
  await page.getByRole("slider", { name: "开放比例", exact: true }).fill("800");
  await page.getByRole("button",{name:"试听个人档案 · ah",exact:true}).click();
  await page.waitForFunction(() => window.__chimeraEngine?.latest?.t?.outRms > 0.001);
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.singing.body[0] - 0.85) < 0.001);
  checks.push("Anatomy chosen before audio startup is applied; automatic dials cannot be changed by dragging.");
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.singing.source[0] - 0.834) < 0.001);
  await page.getByRole("slider", { name: "压紧程度", exact: true }).fill("900");
  await page.waitForTimeout(200);
  assert(Math.abs(await page.evaluate(() => window.__chimeraEngine.latest.singing.source[0]) - 0.834) < 0.001);
  checks.push("Manual source parameter reaches the Rust audio engine and survives macro changes.");
  await page.getByRole("checkbox", { name: "手动 · 开放比例", exact: true }).uncheck();
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.singing.source[0] - 0.834) > 0.01);
  checks.push("Auto mode restores the current source mapping.");
  await page.getByText("身体结构 · 停播后应用", { exact: true }).click();
  assert(await page.getByRole("button", { name: "应用结构", exact: true }).isDisabled());
  await page.getByRole("button",{name:"停止试听",exact:true}).click();
  await page.getByRole("button", { name: "应用结构", exact: true }).waitFor();
  await page.getByRole("slider", { name: "整体尺寸", exact: true }).fill("1000");
  await page.getByRole("button", { name: "应用结构", exact: true }).click();
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.singing.body[0] - 1.15) < 0.001);
  checks.push("Anatomy changes are blocked during notes, then rebuild the stopped engine.");
  await page.getByRole("button",{name:"关闭档案窗口",exact:true}).click();
  await page.getByRole("radio", { name: "发声实验", exact: true }).click();
  await page.waitForFunction(() => window.__chimeraEngine.latest.singing.enabled === false && window.__chimeraEngine.latest.singing.body[0] === 1);
  checks.push("Leaving Sing removes overrides and restores the original anatomy.");
  await page.getByRole("radio", { name: "演唱", exact: true }).click();
  await page.waitForFunction(() => Math.abs(window.__chimeraEngine.latest.singing.body[0] - 1.15) < 0.001);
  await page.getByRole("combobox",{name:"选择音色",exact:true}).selectOption("@edit");
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "恢复已保存的音色", exact: true }).click();
  await page.waitForFunction(() => window.__chimeraEngine.latest.singing.body[0] === 1);
  for (const size of [390, 768, 1440]) {
    await page.setViewportSize({ width: size, height: 1000 });
    await page.waitForTimeout(150);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(output, `singing-${size}.png`), fullPage: true });
  }
  checks.push("Singing controls fit phone, tablet and desktop widths.");
  assert.deepEqual(errors, []);
  const result = { checks, errors };
  await writeFile(resolve(output, "result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally { await browser.close(); }
