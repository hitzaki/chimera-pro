import { expect, test } from "bun:test";
import { wasmModule } from "./harness.ts";

test("register WASM ABI renders and rejects solver changes during a note", () => {
  type Fn = (...args: number[]) => number;
  const x = new WebAssembly.Instance(wasmModule, {}).exports as unknown as {memory:WebAssembly.Memory} & Record<string,Fn>;
  expect(x.chimera_register_version()).toBe(1);
  const h = x.engine_new(48000);
  const values = () => new Float64Array(x.memory.buffer,x.engine_values(h),32).fill(NaN);
  const diagnostic = () => Array.from(new Float64Array(x.memory.buffer,x.engine_register_values(h),14));
  try {
    values(); x.engine_set_singing(h,1);
    // Invalid controls are sanitized at the engine boundary.
    values().set([1,99,NaN,NaN,NaN,NaN,NaN]);
    expect(x.engine_set_register(h)).toBe(0);
    expect(diagnostic()[1]).toBe(4);
    x.engine_set_gate(h,1);
    let power=0;
    for(let i=0;i<500;i++) {
      const ptr=x.engine_render(h,128);
      for(const s of new Float32Array(x.memory.buffer,ptr,128)) {
        if(!Number.isFinite(s)) throw new Error("Nonfinite physical output");
        power+=s*s;
      }
    }
    expect(power/(500*128)).toBeGreaterThan(0.0001);
    expect(diagnostic()[11]).toBe(0);
    values()[0]=0;
    expect(x.engine_set_register(h)).toBe(1);
    expect(diagnostic()[0]).toBe(1);
    x.engine_set_gate(h,0);
    for(let i=0;i<500;i++) x.engine_render(h,128);
    values()[0]=0;
    expect(x.engine_set_register(h)).toBe(0);
    expect(diagnostic()[0]).toBe(0);
  } finally {x.engine_free(h);}
});
