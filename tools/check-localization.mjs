import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

// All browser data and artifacts live in the explicitly configured workspace cache.
const output = process.env.CHIMERA_TEST_OUTPUT;
const executablePath = process.env.CHIMERA_BROWSER;
assert(output && executablePath, "Set CHIMERA_TEST_OUTPUT and CHIMERA_BROWSER before running this check.");
await mkdir(output, { recursive: true });
const context = await chromium.launchPersistentContext(resolve(output, "profile"), {
  executablePath, headless: true, viewport: { width: 1440, height: 1000 },
  args: ["--autoplay-policy=no-user-gesture-required", "--disable-crash-reporter", "--disable-breakpad"],
});
const errors = [];
const checks = [];
try {
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    window.__canvasLabels = new Set();
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      window.__canvasLabels.add(text);
      return original.call(this, text, ...args);
    };
  });
  await page.goto(process.env.CHIMERA_TEST_URL ?? "http://127.0.0.1:5317/", { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.removeItem("chimera-pro.ui-language"));
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  await page.getByRole("radio", { name: "发声实验", exact: true }).click();
  await page.getByRole("button", { name: "开始发声", exact: true }).click();
  await page.waitForFunction(() => window.__chimeraEngine?.latest?.t?.outRms > 0.001);
  await page.getByLabel("音高", { exact: true }).press("ArrowRight");
  const pitch = await page.getByLabel("音高", { exact: true }).inputValue();
  await page.getByRole("button", { name: "界面语言", exact: true }).click();
  assert.equal(await page.getByLabel("Pitch", { exact: true }).inputValue(), pitch);
  assert.equal(await page.evaluate(() => window.__chimeraEngine.ctx.state), "running");
  await page.waitForFunction(() => window.__chimeraEngine?.latest?.t?.outRms > 0.001);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal(await page.getByRole("radio", { name: "Play", exact: true }).count(), 1);
  checks.push("Language switching preserves dial value and audio; English persists across reload.");
  await page.getByRole("button", { name: "Interface language", exact: true }).click();
  await page.getByRole("radio", { name: "发声实验", exact: true }).click();
  for (const tab of ["声源", "音色", "音高", "口型", "舌部", "喉部"]) {
    await page.locator(".enc-tab").getByText(tab, { exact: true }).click();
    await page.locator(".parameter-help summary").click();
    assert((await page.locator(".parameter-help dd").count()) > 0);
    await page.locator(".parameter-help summary").click();
  }
  await page.locator(".enc-tab").getByText("声源", { exact: true }).click();
  await page.locator(".organ-guide summary").click();
  assert((await page.locator(".organ-guide-body").innerText()).includes("Shift"));
  await page.locator(".organ-guide summary").click();
  for (const mode of ["朗读", "演唱", "动物声场", "口技节奏", "发声实验"]) {
    await page.getByRole("radio", { name: mode, exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".boot-error").count(), 0);
    await page.screenshot({ path: resolve(output, `mode-${mode}.png`), fullPage: true });
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${mode} overflows on mobile`);
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await page.getByRole("radio", { name: "朗读", exact: true }).click();
  await page.getByLabel("待朗读的文字", { exact: true }).fill("Hello from CHIMERA.");
  await page.locator(".language-switch").click();
  assert.equal(await page.getByLabel("Text to speak", { exact: true }).inputValue(), "Hello from CHIMERA.");
  assert.equal(await page.getByLabel("Text to speak", { exact: true }).getAttribute("lang"), "en");
  await page.locator(".language-switch").click();
  await page.getByRole("radio", { name: "发声实验", exact: true }).click();
  checks.push("Interface language switching preserves entered text and the pronunciation language.");
  checks.push("All five modes render in Chinese; all six parameter groups and organ guide work.");
  await page.waitForFunction(() => window.__canvasLabels.has("软腭"));
  checks.push("Canvas organ names are translated.");
  const literalWord = await page.evaluate(async () => {
    const { label } = await import("/src/ui/render/vector.ts");
    const ctx = document.createElement("canvas").getContext("2d");
    let rendered;
    ctx.fillText = (text) => { rendered = text; };
    label(ctx, "VOICE", 0, 20, { localize: false });
    return rendered;
  });
  assert.equal(literalWord, "VOICE");
  checks.push("User words on the canvas remain verbatim even when they match interface terms.");
  for (const language of ["zh-CN", "en"]) {
    if (await page.locator("html").getAttribute("lang") !== language) await page.locator(".language-switch").click();
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(250);
      const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
      assert(size.scroll <= size.width + 1, `${language} at ${width}px has horizontal overflow: ${size.scroll}`);
      await page.screenshot({ path: resolve(output, `${language}-${width}.png`), fullPage: true });
    }
  }
  await page.locator(".language-switch").click();
  checks.push("Chinese and English have no horizontal page overflow at 390, 768 and 1440px.");
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, "result.json"), JSON.stringify({ checks, errors }, null, 2));
  console.log(JSON.stringify({ checks, errors }, null, 2));
} finally { await context.close(); }
