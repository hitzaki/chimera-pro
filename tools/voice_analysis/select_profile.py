"""Pareto selection on training data: improve acoustics without degrading voice embedding.

The already inspected third recording remains validation, not a selection key. This is
iterative engineering validation, not a claim of a blind benchmark or identity verification.
"""
import argparse,copy,hashlib,json
from pathlib import Path
import numpy as np
import soundfile as sf
import torch
from resemblyzer import VoiceEncoder
from acoustics import mono16
from fit_profile import profile_for,targets,score
from verify_fit import embedding

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--fit',type=Path,required=True);p.add_argument('--base',type=Path,required=True)
    p.add_argument('--refs',nargs=3,type=Path,required=True);p.add_argument('--train',nargs='+',type=Path,required=True)
    p.add_argument('--validate',nargs='+',type=Path,required=True);a=p.parse_args();torch.set_num_threads(4)
    base=json.loads(a.base.read_text(encoding='utf-8'));history=json.loads((a.fit/'history.json').read_text())
    baseline_report=json.loads((a.fit/'fit-report.json').read_text());encoder=VoiceEncoder(device='cpu',verbose=False)
    refs=[]
    for path in a.refs:
        wave,fs=sf.read(path,dtype='float32',always_2d=True)
        refs.append(embedding(encoder,np.concatenate([wave[t*fs:(t+12)*fs] for t in [40,100,180]]),fs))
    target=np.mean(refs[:2],axis=0);target/=np.linalg.norm(target)
    def encode(profile):
        key=hashlib.sha256(json.dumps(profile,sort_keys=True).encode()).hexdigest()[:16]
        wave=np.fromfile(a.fit/(key+'.f32'),dtype='<f4');clips=[]
        for start in range(0,len(wave),57600):
            clip=wave[start+24000:start+57600].copy()
            clip[:480]*=np.linspace(0,1,480);clip[-480:]*=np.linspace(1,0,480)
            clips.extend([clip,np.zeros(7200,dtype=np.float32)])
        return embedding(encoder,np.concatenate(clips),48000),key
    baseline_vector,basekey=encode(base);baseline_cos=float(baseline_vector@target)
    best=None;records=[];seen=set()
    for row in history:
        if row['train_loss']>=baseline_report['baseline_train']:continue
        profile=profile_for(base,row['mode'],row['vector']);vector,key=encode(profile)
        if key in seen:continue
        seen.add(key);cos=float(vector@target)
        records.append({'key':key,'train_loss':row['train_loss'],'train_cosine':cos,'mode':row['mode']})
        if cos>=baseline_cos and (best is None or row['train_loss']<best[0]):best=(row['train_loss'],profile,cos,key,vector)
        print(json.dumps(records[-1]),flush=True)
    if best is None:raise RuntimeError('No trained candidate improves acoustic loss while preserving training embedding')
    # The selection is locked before calculating validation metrics.
    selected_features={tuple(map(int,k.split(':'))):np.array(v) for k,v in json.loads((a.fit/(best[3]+'.features.json')).read_text()).items()}
    validation=targets(a.validate)
    report={'selection':'minimum training acoustic loss among candidates with training embedding >= baseline',
        'baseline_train_loss':baseline_report['baseline_train'],'selected_train_loss':best[0],
        'baseline_train_cosine':baseline_cos,'selected_train_cosine':best[2],
        'baseline_validation_loss':baseline_report['baseline_validation'],'selected_validation_loss':score(selected_features,validation),
        'baseline_validation_cosine':float(baseline_vector@refs[2]),'selected_validation_cosine':float(best[4]@refs[2]),
        'selected_key':best[3],'selected_physical':best[1]['settings']['register']['physical'],
        'candidate_count':len(records),'candidates':records}
    (a.fit/'guarded-fit-report.json').write_text(json.dumps(report,indent=2))
    (a.fit/'guarded-profile.json').write_text(json.dumps(best[1],ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k!='candidates'}),flush=True)
