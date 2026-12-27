import type {Plan} from "../wasm/types.ts";

/** Coordinate breath release on a final vowel. This changes control gestures,
 * never audio gain. Consonant endings retain their own release/aspiration. */
export function cleanVowelRelease<T extends Plan>(plan:T):T {
  const last=plan.segments.at(-1);
  if(!last||last.kind!=="vowel")return plan;
  const fade=Math.min(0.05,(last.t1-last.t0)*0.25);
  const stop=last.t1-fade;
  return {...plan,gestures:plan.gestures.filter(g=>g.label!=="exhale"||g.t0<last.t0).map(g=>{
    if(g.targets.breath===undefined||g.t1<last.t0)return g;
    return {...g,t1:Math.min(g.t1,stop),rampOut:Math.min(g.rampOut,fade)};
  })};
}
