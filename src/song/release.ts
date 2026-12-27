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
  // Obstruents keep their release hold; closing coordinates with its fade.
  const obstruent=["fricative","stop","affricate"].includes(last.kind);
  const aspiration=gestures.filter(g=>
    g.targets.abduction!==undefined&&g.label!=="exhale"&&g.t1>=last.t0
  );
  const releaseAt=obstruent?Math.max(last.t1,...aspiration.map(g=>g.t1)):last.t1;
  // Keep the fricative's sustained constriction, then taper its last few ms.
  // Stops/affricates retain the release hold, but do not wait for aspiration
  // to fade completely before starting to close the folds.
  const fricative=last.kind==="fricative";
  const begin=fricative?last.t1-Math.min(0.015,(last.t1-last.t0)*0.2):obstruent?releaseAt:
    Math.max(last.t0,last.t1-Math.min(0.04,(last.t1-last.t0)*0.25));
  const ramp=fricative?0.03:obstruent?0.02:Math.min(0.05,(last.t1-last.t0)*0.3);
  // On final voiceless stops, let pressure start falling while the oral
  // closure is held. Otherwise the full sung pressure is stored behind the
  // tongue/lips and produces an unnecessarily forceful final burst.
  const lightStop=last.kind==="stop"&&["p","t","k"].includes(last.ipa);
  const breathEnd=lightStop?last.t0+0.35*(last.t1-last.t0):releaseAt;
  if(obstruent)for(let i=0;i<gestures.length;i++){
    const g=gestures[i];
    if(g.targets.breath!==undefined&&g.t1>=last.t0){
      gestures[i]={...g,t1:Math.min(g.t1,breathEnd),rampOut:Math.min(g.rampOut,0.025)};
    }
  }
  gestures.push({t0:begin+ramp,t1:Math.max(plan.end,last.t1)+4,
    rampIn:ramp,rampOut:0.004,strength:2,targets:{closure:1},label:"phonation release",tag:SINGING_RELEASE_TAG});
  return {...plan,gestures};
}
