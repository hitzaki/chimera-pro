"""Praat + CREPE agreement, with optional pYIN and WORLD comparison on pilot clips."""
import argparse,json,time
from pathlib import Path
import numpy as np
import soundfile as sf
import torch
import parselmouth
import librosa
import torchcrepe
from scipy import signal
from acoustics import mono16,measure,summary

def analyze(path,out,all_trackers=False):
    started=time.perf_counter();wave,fs=sf.read(path,dtype='float32',always_2d=True);x=mono16(wave,fs);fs=16000
    snd=parselmouth.Sound(x,sampling_frequency=fs)
    praat=snd.to_pitch_ac(time_step=0.02,pitch_floor=75,pitch_ceiling=700,voicing_threshold=0.6)
    with torch.inference_mode():
        f0,periodicity=torchcrepe.predict(torch.from_numpy(x.astype(np.float32))[None],fs,320,75,700,
            model='tiny',batch_size=256,device='cpu',return_periodicity=True,decoder=torchcrepe.decode.weighted_argmax)
    f0=f0.numpy().ravel();periodicity=periodicity.numpy().ravel();times=np.arange(len(f0))*0.02
    gate=periodicity>0.5
    result=measure(x,fs,times,f0,gate)
    np.savez_compressed(out/(path.parent.name+'-'+path.stem+'.npz'),**result)
    pf=np.interp(times,praat.xs(),praat.selected_array['frequency']);both=gate&(pf>0)
    error=np.full(len(f0),np.nan);error[both]=abs(1200*np.log2(f0[both]/pf[both]))
    info={'file':str(path),'seconds':len(x)/fs,'accepted':summary(result),
        'crepe_confident_frames':int(gate.sum()),'pitch_agreement_50cents_fraction':float(np.mean(error[both]<50)) if both.any() else 0}
    if all_trackers:
        pyin,voiced,prob=librosa.pyin(x,fmin=75,fmax=700,sr=fs,frame_length=2048,hop_length=320)
        import pyworld
        wf,wt=pyworld.harvest(x.astype(np.float64),fs,f0_floor=75,f0_ceil=700,frame_period=20)
        pyi=np.interp(times,np.arange(len(pyin))*.02,np.nan_to_num(pyin))
        world=np.interp(times,wt,wf)
        info['tracker_comparison']={}
        for name,values in [('pyin',pyi),('world_harvest',world)]:
            valid=both&(values>0)&(error<50)
            info['tracker_comparison'][name]={'valid_frames':int(valid.sum()),'median_abs_cents_vs_praat':float(np.median(abs(1200*np.log2(values[valid]/pf[valid])))) if valid.any() else None}
    # Estimate vibrato only on >=0.6s continuously voiced, near-stationary pitch spans.
    candidates=[];dt=.02
    for i in range(0,max(0,len(f0)-40),10):
        sl=slice(i,i+40);valid=both[sl]&(error[sl]<50)
        if valid.sum()<36:continue
        cents=1200*np.log2(f0[sl]/np.median(f0[sl]));trend=signal.savgol_filter(cents,21,2)
        if np.ptp(trend)>150:continue
        residual=cents-trend;freq,power=signal.periodogram(residual,fs=1/dt,nfft=512)
        band=(freq>=3.5)&(freq<=8);rate=freq[band][np.argmax(power[band])]
        concentration=power[band].sum()/(power[(freq>0.5)&(freq<15)].sum()+1e-20)
        if concentration>0.55 and np.std(residual)>5:
            candidates.append({'start':round(i*dt,2),'rate_hz':float(rate),'depth_cents':float(np.sqrt(2)*np.std(residual))})
    info['vibrato_candidates']=candidates
    info['elapsed_seconds']=round(time.perf_counter()-started,2)
    (out/(path.parent.name+'-'+path.stem+'.json')).write_text(json.dumps(info,indent=2),encoding='utf-8')
    print(json.dumps(info),flush=True)
    return info

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('inputs',nargs='+',type=Path);p.add_argument('--out',required=True,type=Path);p.add_argument('--all-trackers',action='store_true')
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(4)
    results=[analyze(path,a.out,a.all_trackers) for path in a.inputs]
    (a.out/'summary.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
