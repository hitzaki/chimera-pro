"""Draft a score from an explicitly supplied vocal excerpt and user-checked local lyric text.

No external music lookup or remembered melody is used. ASR timing and pitch quantization are
estimates; keep the source/timing evidence and label the score as a draft until reviewed.
"""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
import soundfile as sf
import parselmouth
from acoustics import mono16

def main():
    p=argparse.ArgumentParser();p.add_argument('--vocals',type=Path,required=True)
    p.add_argument('--transcript',type=Path,required=True);p.add_argument('--segment',type=int,default=0)
    p.add_argument('--lyrics',required=True);p.add_argument('--name',required=True)
    p.add_argument('--out',type=Path,required=True);p.add_argument('--bpm',type=float,default=100)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    if not 40<=a.bpm<=180:raise ValueError('BPM outside performance range')
    transcript=json.loads(a.transcript.read_text(encoding='utf-8'));segment=transcript['segments'][a.segment]
    words=segment['words'];chars=[c for c in a.lyrics if not c.isspace()]
    # Text is supplied explicitly from the local material, never filled from model knowledge.
    # Word timings are split evenly only within an ASR multi-character token; flag these below.
    slots=[]
    for word in words:
        n=len([c for c in word['word'] if c.isalnum()])
        for i in range(n):slots.append({'start':word['start']+(word['end']-word['start'])*i/n,
            'end':word['start']+(word['end']-word['start'])*(i+1)/n,'split_token':n>1,
            'asr_probability':word['probability']})
    if len(slots)!=len(chars):raise ValueError('Checked lyrics do not match the transcript token count; align manually instead of inventing timings')
    start=min(s['start'] for s in slots);end=max(s['end'] for s in slots)
    info=sf.info(a.vocals);wave,fs=sf.read(a.vocals,start=int(start*info.samplerate),frames=int((end-start)*info.samplerate),always_2d=True)
    x=mono16(wave,fs);pitch=parselmouth.Sound(x,sampling_frequency=16000).to_pitch_ac(time_step=.01,pitch_floor=75,pitch_ceiling=700,voicing_threshold=.6)
    times=pitch.xs()+start;f0=pitch.selected_array['frequency'];midi=np.full_like(f0,np.nan);valid=f0>0;midi[valid]=69+12*np.log2(f0[valid]/440)
    evidence=[];notes=[]
    for char,slot in zip(chars,slots):
        a0,b=slot['start'],slot['end'];selected=midi[(times>=a0)&(times<b)&np.isfinite(midi)]
        if len(selected)<3:raise ValueError('Too few voiced pitch frames for a syllable; no note fabricated')
        center=float(np.median(selected));inliers=selected[np.abs(selected-center)<2.5]
        if len(inliers)<3:raise ValueError('Insufficient pitch agreement')
        note=int(round(float(np.median(inliers))));beats=(b-a0)*a.bpm/60
        if not 36<=note<=84 or not .25<=beats<=16:raise ValueError('Derived note outside editable performance range; review timing')
        notes.append({'midi':note,'beats':round(beats,6),'syllable':char,'breath':1,'vibrato':None,'style':None})
        evidence.append({**slot,'syllable':char,'midi':note,'voiced_frames':len(selected),'inlier_frames':len(inliers),
            'pitch_iqr_semitones':float(np.percentile(inliers,75)-np.percentile(inliers,25)),
            'warning':'Estimated word boundary; exact note segmentation and melismas not verified.'})
    profile={'format':'chimera-performance','version':1,'name':a.name,'bpm':a.bpm,'notes':notes}
    (a.out/'performance.json').write_text(json.dumps(profile,ensure_ascii=False,indent=2),encoding='utf-8')
    report={'source':str(a.vocals.resolve()),'source_sha256':hashlib.sha256(a.vocals.read_bytes()).hexdigest(),
        'transcript':str(a.transcript.resolve()),'start':start,'end':end,'checked_text':a.lyrics,'draft':True,
        'limitations':['Local lyric text checked against a supplied video frame; no missing song section reconstructed.',
            'ASR-derived boundaries and within-token splits are approximate.','One quantized note per syllable loses slides and melismas.',
            'This draft is for diagnosis and manual editing, not a verified official score.'],'syllables':evidence}
    (a.out/'evidence.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    sf.write(a.out/'reference-vocals.wav',wave,fs,subtype='PCM_16')
    print(json.dumps({'notes':len(notes),'start':start,'end':end,'draft':True}),flush=True)

if __name__=='__main__':main()
