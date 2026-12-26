/** Feature ABI is separate from the unchanged 272-byte gesture format. */
export const SINGING_VERSION = 1;
export const SINGING_SOURCE = ["openQuotient", "skew", "closureSharpness", "abduction", "chink", "amplitude", "effort", "jitter", "shimmer", "diplophonia"] as const;
export type SingingSourceKey = typeof SINGING_SOURCE[number];
export type StructureRatios = [number, number, number, number];
export interface SingingControls {
  enabled: boolean;
  source: Partial<Record<SingingSourceKey, number | null>>;
  offsets: Partial<Record<import("./types.ts").ArticKey, number>>;
  attack: number | null;
  release: number | null;
  onsetBreath: number;
  glide: number | null;
}
export const emptySinging = (): SingingControls => ({ enabled: false, source: {}, offsets: {}, attack: null, release: null, onsetBreath: 0, glide: null });
export const normalStructure = (): StructureRatios => [1, 1, 1, 1];
