"""Measure basic continuous pitch steps. No reference melody or lyrics are generated."""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
import numpy as np
import parselmouth
import soundfile as sf
from acoustics import mono16

def main():
    p=argparse.ArgumentParser();p.add_argument('--profile',type=Path,required=True);p.add_argument('--probe',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--style',type=int,choices=range(1,5));p.add_argument('--pressure',type=float)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    original=json.loads(a.profile.read_text(encoding='utf-8'));profile=copy.deepcopy(original)
    if a.style is not None:profile['settings']['register']['style']=a.style
    if a.pressure is not None:
        if not 2<=a.pressure<=22:raise ValueError('Pressure outside model range')
        profile['settings']['macros']['pressure']=a.pressure
    profile['settings']['macros'].update(drift=0,roughness=0,fry=0,vibratoDepth=0)
    profile['settings']['controls']['source'].update(jitter=0,shimmer=0)
    raw=a.out.resolve()/'pitch-steps.f32'
    request={'profile':profile,'output':str(raw),'pitches':[220,330,220,440,220],'vowels':['ɑ','i','u'],'seconds':.6,'continuous':True}
    result=subprocess.run([str(a.probe.resolve())],input=json.dumps(request)+'\n',text=True,encoding='utf-8',capture_output=True,check=True)
    response=json.loads(result.stdout.strip());
    if 'error' in response:raise RuntimeError(response['error'])
    audio=np.fromfile(raw,dtype='<f4');fs=int(response['sampleRate'])
    if not np.all(np.isfinite(audio)) or np.max(np.abs(audio))<1e-6:raise RuntimeError('Invalid probe audio')
    sf.write(a.out/'pitch-steps.wav',audio,fs,subtype='PCM_16')
    x=mono16(audio,fs);pitch=parselmouth.Sound(x,sampling_frequency=16000).to_pitch_ac(time_step=.005,pitch_floor=75,pitch_ceiling=750,voicing_threshold=.6)
    times=pitch.xs();f0=pitch.selected_array['frequency'];rows=[]
    for segment in response['segments']:
        start=segment['offset']/fs;duration=segment['samples']/fs;mask=(times>=start)&(times<start+duration)&(f0>0)
        t=times[mask]-start;hz=f0[mask];error=1200*np.log2(hz/segment['hz'])
        trace=segment['trace'];tt=np.array([r['seconds'] for r in trace]);target=np.array([r['target'] for r in trace])
        follow=1200*np.log2(hz/np.interp(t,tt,target))
        row={'vowel':segment['vowel'],'hz':segment['hz'],'fresh':segment['fresh'],'voiced_fraction':float(mask.sum()/max(1,np.sum((times>=start)&(times<start+duration))))}
        for at in [.1,.2,.4]:
            window=abs(t-at)<.025
            row[f'abs_cents_at_{int(at*1000)}ms']=float(np.median(abs(error[window]))) if np.any(window) else None
        tail=t>duration-.1
        row['tail_abs_cents']=float(np.median(abs(error[tail]))) if np.any(tail) else None
        row['controller_follow_tail_cents']=float(np.median(abs(follow[tail]))) if np.any(tail) else None
        # Remain within 25 cents through the rest of the step, for at least 60 ms.
        # A transient crossing followed by subharmonic locking is not convergence.
        settled=None
        for i in range(len(t)-12):
            if np.max(abs(error[i:]))<=25 and t[-1]-t[i]>=.06:settled=float(t[i]);break
        row['settle_25_cents_seconds']=settled;rows.append(row)
    changed=[r for r in rows if not r['fresh']]
    report={'kind':'controlled unscored pitch-step baseline, not a singing-naturalness score',
        'profile_sha256':hashlib.sha256(json.dumps(original,sort_keys=True).encode()).hexdigest(),
        'probe_sha256':hashlib.sha256(a.probe.read_bytes()).hexdigest(),
        'requested_style':a.style,'requested_pressure':a.pressure,
        'diagnostic_changes':'Vibrato and random pitch/amplitude variation disabled; profile pressure, tract, registration and glide retained.',
        'sample_rate':fs,'peak':float(np.max(abs(audio))),'rows':rows,
        'mean_abs_cents_200ms':float(np.mean([r['abs_cents_at_200ms'] for r in changed if r['abs_cents_at_200ms'] is not None])),
        'mean_abs_cents_400ms':float(np.mean([r['abs_cents_at_400ms'] for r in changed if r['abs_cents_at_400ms'] is not None])),
        'unsettled_steps':sum(r['settle_25_cents_seconds'] is None for r in changed)}
    (a.out/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    (a.out/'control-traces.json').write_text(json.dumps(response,indent=2),encoding='utf-8')
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig,ax=plt.subplots(figsize=(11,4));ax.plot(times,np.where(f0>0,f0,np.nan),label='Praat audio F0',lw=1)
    for segment in response['segments']:
        begin=segment['offset']/fs;end=begin+segment['samples']/fs
        ax.plot([begin,end],[segment['hz']]*2,color='black',alpha=.45,lw=1)
    ax.set(xlabel='Seconds',ylabel='Hz',title='Controlled pitch steps: requested pitch versus rendered audio');ax.legend();fig.tight_layout();fig.savefig(a.out/'pitch-steps.png',dpi=150);plt.close(fig)
    print(json.dumps({k:v for k,v in report.items() if k!='rows'}),flush=True)

if __name__=='__main__':main()
