import type {Plan} from "../wasm/types.ts";

// Outside the positive live-note tag space. A new note releases this hold first.
export const SINGING_RELEASE_TAG=-1048576;

/** Coordinate pressure release and final fold closure, never audio gain.
 * Consonants keep their articulation and aspiration before the folds close. */
export function cleanSingingRelease<T extends Plan>(plan:T):T {
  const last=plan.segments.at(-1);
  if(!last||!["vowel","nasal","approximant","lateral","fricative","stop","affricate","tap","trill"].includes(last.kind))return plan;
  if(plan.gestures.some(g=>g.label==="phonation release"))return plan;
  const fade=Math.min(0.05,(last.t1-last.t0)*0.25);
  const stop=last.t1-fade;
  const gestures=last.kind!=="vowel"?[...plan.gestures]:plan.gestures.filter(g=>g.label!=="exhale"||g.t0<last.t0).map(g=>{
    if(g.targets.breath===undefined||g.t1<last.t0)return g;
    return {...g,t1:Math.min(g.t1,stop),rampOut:Math.min(g.rampOut,fade)};
  });
  // Pressure can remain below the vibration threshold but still drive noisy
  // airflow through the resting gap. End phonation by bringing the folds
  // together smoothly, rather than leaving that gap open as breath decays.
  // Obstruents first complete their own aspiration/release, including ramps.
  const obstruent=["fricative","stop","affricate"].includes(last.kind);
  const aspirationEnd=obstruent?Math.max(last.t1,...gestures.filter(g=>
    g.targets.abduction!==undefined&&g.label!=="exhale"&&g.t1>=last.t0
  ).map(g=>g.t1+g.rampOut)):last.t1;
  const begin=obstruent?aspirationEnd:Math.max(last.t0,last.t1-Math.min(0.04,(last.t1-last.t0)*0.25));
  const ramp=obstruent?0.035:Math.min(0.05,(last.t1-last.t0)*0.3);
  gestures.push({t0:begin+ramp,t1:Math.max(plan.end,last.t1)+4,
    rampIn:ramp,rampOut:0.004,strength:2,targets:{closure:1},label:"phonation release",tag:SINGING_RELEASE_TAG});
  return {...plan,gestures};
}
