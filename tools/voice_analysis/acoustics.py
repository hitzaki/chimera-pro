"""Observable acoustic features; no claims that an inverse solution is unique anatomy."""
import numpy as np
import parselmouth
from scipy import signal

FEATURES = ['log_f1','log_f2','log_f3','harmonic_slope_db_oct','h1_h2_db','high_band_db','log_centroid']
SCALES = np.array([0.25,0.18,0.15,8.,10.,8.,0.30])
PROTOTYPES = np.array([[730,1150],[530,1850],[300,2350],[570,900],[350,850]])
VOWELS = ['ɑ','ɛ','i','ɔ','u']

def mono16(wave, fs):
    x=np.asarray(wave,dtype=np.float64)
    if x.ndim==2:x=x.mean(axis=1)
    if fs!=16000:
        from math import gcd
        g=gcd(fs,16000);x=signal.resample_poly(x,16000//g,fs//g)
    return x

def frame_features(x,fs,f0,formants):
    x=np.asarray(x,dtype=np.float64);x=x-x.mean()
    nfft=4096
    spec=np.abs(np.fft.rfft(x*np.hanning(len(x)),nfft))
    freqs=np.fft.rfftfreq(nfft,1/fs)
    power=spec**2
    band=(freqs>=100)&(freqs<=5000)
    total=power[band].sum()+1e-20
    centroid=(freqs[band]*power[band]).sum()/total
    high=10*np.log10((power[(freqs>=2000)&(freqs<=5000)].sum()+1e-20)/total)
    h=np.arange(1,min(12,int(4500/f0))+1)
    amplitudes=[]
    for order in h:
        region=np.abs(freqs-order*f0)<=max(10,f0*0.12)
        amplitudes.append(spec[region].max() if np.any(region) else 1e-12)
    db=20*np.log10(np.maximum(amplitudes,1e-12))
    slope=np.polyfit(np.log2(h[1:]),db[1:],1)[0]
    return np.array([*np.log(formants),slope,db[0]-db[1],high,np.log(max(1,centroid))])

def measure(x,fs=16000,external_times=None,external_pitch=None,mask=None,stride=0.08):
    """One row per stable voiced frame, with strict formant plausibility checks."""
    snd=parselmouth.Sound(np.ascontiguousarray(x),sampling_frequency=fs)
    pitch=snd.to_pitch_ac(time_step=0.02,pitch_floor=75,pitch_ceiling=700,voicing_threshold=0.6)
    form=snd.to_formant_burg(time_step=0.02,max_number_of_formants=5,maximum_formant=5000,
        window_length=0.025,pre_emphasis_from=50)
    pt=pitch.xs();pf=pitch.selected_array['frequency']
    rows=[];times=[];hzs=[];groups=[]
    peak=np.max(np.abs(x))+1e-20
    for t in np.arange(0.12,len(x)/fs-0.12,stride):
        idx=int(np.argmin(np.abs(pt-t)));f0=pf[idx]
        if not 130<=f0<=650:continue
        nearby=pf[max(0,idx-2):idx+3]
        if np.any(nearby<=0) or np.ptp(1200*np.log2(nearby/f0))>120:continue
        if external_times is not None:
            ei=int(np.argmin(np.abs(external_times-t)))
            if mask is not None and not mask[ei]:continue
            other=external_pitch[ei]
            if other<=0 or abs(1200*np.log2(other/f0))>50:continue
        start=int((t-0.06)*fs);end=int((t+0.06)*fs);frame=x[start:end]
        if np.sqrt(np.mean(frame**2))<peak*0.015:continue
        f=np.array([form.get_value_at_time(k,t) for k in [1,2,3]])
        if not np.all(np.isfinite(f)) or not (180<f[0]<1200 and f[0]+180<f[1]<3300 and f[1]+180<f[2]<4500):continue
        bands=[form.get_bandwidth_at_time(k,t) for k in [1,2]]
        if not np.all(np.isfinite(bands)) or bands[0]>500 or bands[1]>700:continue
        feature=frame_features(frame,fs,f0,f)
        if not np.all(np.isfinite(feature)):continue
        group=int(np.argmin(np.sum(((np.log(PROTOTYPES)-np.log(f[:2]))/np.array([0.5,0.4]))**2,axis=1)))
        rows.append(feature);times.append(t);hzs.append(f0);groups.append(group)
    return {'features':np.asarray(rows).reshape(-1,len(FEATURES)),'times':np.asarray(times),
        'f0':np.asarray(hzs),'groups':np.asarray(groups,dtype=int)}

def summary(data):
    f=data['features']
    if not len(f):return {'frames':0}
    return {'frames':len(f),'f0_hz_quantiles':np.percentile(data['f0'],[10,50,90]).round(2).tolist(),
        'feature_medians':dict(zip(FEATURES,np.median(f,axis=0).round(5).tolist())),
        'inferred_vowel_cluster_counts':{v:int(np.sum(data['groups']==i)) for i,v in enumerate(VOWELS)}}
