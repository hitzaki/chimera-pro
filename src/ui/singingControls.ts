import { create } from "zustand";
import { emptySinging, normalStructure, defaultRegister, type RegisterControls, type SingingControls, type StructureRatios } from "../wasm/singing.ts";
import type { Gesture, VoiceSource } from "../wasm/types.ts";

export interface SingingSettings {
  register: RegisterControls;
  controls: SingingControls;
  structure: StructureRatios;
  macros: Partial<VoiceSource>;
  vibratoDelay: number | null;
  vibratoFade: number | null;
  revision: number;
  edit: (patch: Partial<Pick<SingingSettings, "register" | "controls" | "structure" | "macros" | "vibratoDelay" | "vibratoFade">>) => void;
  reset: () => void;
}
export const useSingingControls = create<SingingSettings>((set) => ({
  register: defaultRegister(),
  controls: emptySinging(), structure: normalStructure(), macros: {}, vibratoDelay: null, vibratoFade: null, revision: 0,
  edit: (patch) => set((state) => ({ ...patch, revision: state.revision + 1 })),
  reset: () => set((state) => ({ register:defaultRegister(),controls: emptySinging(), structure: normalStructure(), macros: {}, vibratoDelay: null, vibratoFade: null, revision: state.revision + 1 })),
}));

/** Change only vibrato gestures; note and consonant boundaries remain untouched. */
export function singingGestures(gestures: Gesture[]): Gesture[] {
  const { vibratoDelay, vibratoFade } = useSingingControls.getState();
  if (vibratoDelay === null && vibratoFade === null) return gestures;
  return gestures.map((gesture) => {
    if (gesture.label !== "vibrato") return gesture;
    const vowelStart = gesture.t0 - 0.22;
    const start = Math.min(gesture.t1, vowelStart + (vibratoDelay ?? 0.22));
    return { ...gesture, t0: start, rampIn: Math.min(vibratoFade ?? gesture.rampIn, Math.max(0, gesture.t1 - start)) };
  });
}
