import { afterEach, expect, test } from "bun:test";
import { singingGestures, useSingingControls } from "../src/ui/singingControls.ts";
import type { Gesture } from "../src/wasm/types.ts";
afterEach(() => useSingingControls.getState().reset());
const gesture = (label: string, t0 = 0.22, t1 = 1): Gesture => ({ label, t0, t1, rampIn: 0.3, rampOut: 0.06, strength: 4, targets: { vibrato: 35 } });
test("default singing timing preserves the original plan object", () => {
  const original = [gesture("vibrato"), gesture("vowel")];
  expect(singingGestures(original)).toBe(original);
});
test("vibrato timing preserves notes, consonants and original input", () => {
  const original = [gesture("vibrato"), gesture("p"), gesture("ɑ")];
  useSingingControls.getState().edit({ vibratoDelay: 0.4, vibratoFade: 0.1 });
  const next = singingGestures(original);
  expect(next[0].t0).toBe(0.4);
  expect(next[0].rampIn).toBe(0.1);
  expect(next[0].t1).toBe(original[0].t1);
  expect(next[1]).toBe(original[1]);
  expect(next[2]).toBe(original[2]);
  expect(original[0].t0).toBe(0.22);
});
test("a short note never grows a vibrato past its end", () => {
  useSingingControls.getState().edit({ vibratoDelay: 0.9, vibratoFade: 1 });
  const [next] = singingGestures([gesture("vibrato", 0.22, 0.3)]);
  expect(next.t0).toBe(0.3);
  expect(next.rampIn).toBe(0);
});
