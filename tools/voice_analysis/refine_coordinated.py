"""Local search around the working coordinated physical source, preserving embedding.
Selection uses only the first two files. All validation results remain explicit.
"""
import argparse,copy,json
from pathlib import Path
import numpy as np
import soundfile as sf
import torch
from scipy.stats import qmc
from resemblyzer import VoiceEncoder
from fit_profile import Probe,targets,score
from verify_fit import embedding

BOUNDS=[('size',.97,1.05),('pharynx',.94,1.10),('larynx',-.15,.15),('epilarynx',-.08,.08),
    ('jaw',-.12,.04),('breathiness',.12,.32),('pressure',6.5,8.8),('damping',.85,1.1)]
def candidate(base,v):
    p=copy.deepcopy(base);s=p['settings'];d=dict(zip([r[0] for r in BOUNDS],v))
    s['register'].update(physical=True,style=4,damping=d['damping'])
    s['structure'][:2]=[d['size'],d['pharynx']]
    s['controls']['offsets'].update({k:d[k] for k in ['larynx','epilarynx','jaw']})
    s['macros'].update(breathiness=d['breathiness'],pressure=d['pressure']);return p

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--base',type=Path,required=True);p.add_argument('--refs',nargs=3,type=Path,required=True)
    p.add_argument('--train',nargs='+',type=Path,required=True);p.add_argument('--validate',nargs='+',type=Path,required=True)
    p.add_argument('--probe',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--samples',type=int,default=32)
    p.add_argument('--embedding-margin',type=float,default=0.01)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(4)
    base=json.loads(a.base.read_text(encoding='utf-8'));train=targets(a.train);encoder=VoiceEncoder(device='cpu',verbose=False)
    reference=[]
    for path in a.refs:
        w,fs=sf.read(path,dtype='float32',always_2d=True)
        reference.append(embedding(encoder,np.concatenate([w[t*fs:(t+12)*fs] for t in [40,100,180]]),fs))
    ref=np.mean(reference[:2],axis=0);ref/=np.linalg.norm(ref);probe=Probe(a.probe.resolve(),a.out.resolve())
    def evaluate(profile):
        import hashlib
        feature=probe.run(profile)
        key=hashlib.sha256(json.dumps(profile,sort_keys=True).encode()).hexdigest()[:16]
        wave=np.fromfile(a.out/(key+'.f32'),dtype='<f4');clips=[]
        for start in range(0,len(wave),57600):
            clip=wave[start+24000:start+57600].copy();clip[:480]*=np.linspace(0,1,480);clip[-480:]*=np.linspace(1,0,480)
            clips.extend([clip,np.zeros(7200,dtype=np.float32)])
        e=embedding(encoder,np.concatenate(clips),48000)
        return score(feature,train),float(e@ref),feature,e
    try:
        baseline=evaluate(base);best=None;records=[]
        bounds=np.array([(r[1],r[2]) for r in BOUNDS]);sample=qmc.scale(qmc.LatinHypercube(len(bounds),seed=31007).random(a.samples),bounds[:,0],bounds[:,1])
        for i,v in enumerate(sample):
            q=candidate(base,v)
            try:result=evaluate(q)
            except ValueError:continue
            row={'index':i,'loss':result[0],'cosine':result[1],'vector':v.tolist()};records.append(row)
            if result[0]<baseline[0] and result[1]>=baseline[1]+a.embedding_margin and (best is None or result[0]<best[0]):best=(result[0],q,result,v.copy())
            print(json.dumps(row),flush=True)
            (a.out/'search.json').write_text(json.dumps(records,indent=2))
        if best is None:raise RuntimeError('No candidate improves acoustic features while preserving embedding')
        for fraction in [.12,.06]:
            for dim,(_,lo,hi) in enumerate(BOUNDS):
                for direction in [-1,1]:
                    v=best[3].copy();v[dim]=np.clip(v[dim]+direction*fraction*(hi-lo),lo,hi)
                    q=candidate(base,v)
                    try:result=evaluate(q)
                    except ValueError:continue
                    records.append({'refinement':fraction,'dimension':dim,'loss':result[0],'cosine':result[1],'vector':v.tolist()})
                    if result[0]<best[0] and result[1]>=baseline[1]+a.embedding_margin:best=(result[0],q,result,v.copy())
            (a.out/'search.json').write_text(json.dumps(records,indent=2))
            print(json.dumps({'refinement':fraction,'loss':best[0],'cosine':best[2][1]}),flush=True)
        validation=targets(a.validate);result=best[2]
        report={'selection':'minimum training acoustic loss with training embedding >= baseline, coordinated physical model',
            'embedding_margin':a.embedding_margin,
            'baseline_train_loss':baseline[0],'selected_train_loss':result[0],
            'baseline_train_cosine':baseline[1],'selected_train_cosine':result[1],
            'baseline_validation_loss':score(baseline[2],validation),'selected_validation_loss':score(result[2],validation),
            'baseline_validation_cosine':float(baseline[3]@reference[2]),'selected_validation_cosine':float(result[3]@reference[2]),
            'evaluations':len(records)+1}
        (a.out/'report.json').write_text(json.dumps(report,indent=2));(a.out/'profile.json').write_text(json.dumps(best[1],ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(report),flush=True)
    finally:probe.close()
