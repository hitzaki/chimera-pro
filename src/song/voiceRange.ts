/** Move an existing melody only by whole octaves; never clamp individual note intervals. */
export function fitVoiceRange(pitches:readonly number[],physical:boolean,automatic=true):number {
  if(!physical||!pitches.length)return 0;
  if(pitches.some(n=>!Number.isFinite(n)))throw new Error("Invalid note pitch");
  const fits=(shift:number)=>pitches.every(m=>{
    const hz=440*2**((m+shift-69)/12);return hz>=130&&hz<=650;
  });
  if(fits(0))return 0;
  if(automatic)for(const shift of [12,-12,24,-24,36,-36])if(fits(shift))return shift;
  throw new Error("物理声带音域为 130–650 Hz。请启用整八度适配、调整移调或改用原参数化声源；不会把越界音符压成同一个音。 / Physical voice supports 130–650 Hz. Enable octave fitting, transpose, or use the parametric source; out-of-range notes are not clamped.");
}
