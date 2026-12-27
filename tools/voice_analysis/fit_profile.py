"""Bounded inverse fit against observable features, with independent-file validation.

No reference melody is rendered: the engine only produces fixed-pitch isolated vowels.
The loss measures this feature task, not human identity or perceptual likeness.
"""
import argparse,copy,hashlib,json,subprocess
from pathlib import Path
import numpy as np
from scipy.stats import qmc
from acoustics import measure,mono16,FEATURES,SCALES,VOWELS

PITCHES=[220,300]
COMMON=[('size',.92,1.08),('pharynx',.92,1.08),('larynx',-.25,.25),('epilarynx',-.10,.10),('jaw',-.12,.10),('breathiness',.04,.45),('pressure',6.5,9.5)]
SPECIFIC={'physical':[('weight',.05,1.),('adduction',.1,.85),('damping',.8,1.2)],
          'parametric':[('openQuotient',.5,.95),('closureSharpness',.03,.4),('skew',.4,.75)]}

def targets(paths):
    data=[dict(np.load(p)) for p in paths]
    result={}
    for pitch in PITCHES:
        for group in range(5):
            rows=[]
            for d in data:
                keep=(d['groups']==group)&(np.abs(1200*np.log2(d['f0']/pitch))<250)
                rows.extend(d['features'][keep])
            if len(rows)>=12:result[(pitch,group)]=np.median(rows,axis=0)
    if len(result)<4:raise ValueError('Insufficient stable, pitch-matched vowel clusters')
    return result

def profile_for(base,mode,vector):
    p=copy.deepcopy(base);s=p['settings'];r=s['register'];c=s['controls'];m=s['macros']
    v=dict(zip([x[0] for x in COMMON+SPECIFIC[mode]],vector))
    s['structure'][0]=v['size'];s['structure'][1]=v['pharynx']
    c['offsets'].update({key:v[key] for key in ['larynx','epilarynx','jaw']})
    m.update(breathiness=v['breathiness'],pressure=v['pressure'])
    r.update(physical=mode=='physical',style=0,tension=None)
    if mode=='physical':r.update({key:v[key] for key in ['weight','adduction','damping']})
    else:c['source'].update({key:v[key] for key in ['openQuotient','closureSharpness','skew']})
    return p

def score(features,target):
    losses=[]
    weights=np.array([1.,1.,.5,.5,.3,.3,.3])
    for key,truth in target.items():
        if key not in features:return 1e6
        diff=np.abs((features[key]-truth)/SCALES)
        huber=np.where(diff<=1,.5*diff**2,diff-.5)
        losses.append(np.average(huber,weights=weights))
    return float(np.mean(losses))

def check_probe_cache(exe,out):
    """A changed renderer or feature extractor must never reuse profile-only feature keys."""
    out.mkdir(parents=True,exist_ok=True)
    stamp=out/'probe-engine.json'
    identity={'probe_sha256':hashlib.sha256(exe.read_bytes()).hexdigest(),
        'features_sha256':hashlib.sha256(Path(__file__).with_name('acoustics.py').read_bytes()).hexdigest(),
        'bridge_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    if stamp.exists():
        if json.loads(stamp.read_text())!=identity:raise ValueError('Probe cache belongs to another engine or analyzer; use a new output directory')
    elif any(out.glob('*.features.json')) or any(out.glob('*.f32')):
        raise ValueError('Legacy probe cache has no engine identity; preserve it and use a new output directory')
    else:stamp.write_text(json.dumps(identity,indent=2),encoding='utf-8')

class Probe:
    def __init__(self,exe,out):
        check_probe_cache(exe,out)
        self.out=out;self.history=[]
        self.process=subprocess.Popen([str(exe)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf-8',bufsize=1)
    def run(self,profile):
        key=hashlib.sha256(json.dumps(profile,sort_keys=True).encode()).hexdigest()[:16]
        cache=self.out/(key+'.features.json')
        if cache.exists():
            raw=json.loads(cache.read_text());return {tuple(map(int,k.split(':'))):np.array(v) for k,v in raw.items()}
        output=self.out/(key+'.f32')
        request={'profile':profile,'output':str(output),'pitches':PITCHES,'vowels':VOWELS,'seconds':1.2}
        self.process.stdin.write(json.dumps(request)+'\n');self.process.stdin.flush()
        response=json.loads(self.process.stdout.readline())
        if 'error' in response:raise ValueError(response['error'])
        wave=np.fromfile(output,dtype='<f4');features={}
        for s in response['segments']:
            # Wait through attack and pitch servo convergence, then measure the tail.
            x=mono16(wave[s['offset']+24000:s['offset']+s['samples']],48000)
            result=measure(x)
            if len(result['features']):features[(int(s['hz']),VOWELS.index(s['vowel']))]=np.median(result['features'],axis=0)
        cache.write_text(json.dumps({f'{a}:{b}':v.tolist() for (a,b),v in features.items()}))
        return features
    def close(self):
        self.process.stdin.close();self.process.wait(timeout=20)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--train',nargs='+',type=Path,required=True);p.add_argument('--validate',nargs='+',type=Path,required=True)
    p.add_argument('--profile',type=Path,required=True);p.add_argument('--probe',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--samples',type=int,default=32);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    base=json.loads(a.profile.read_text(encoding='utf-8'));train=targets(a.train)
    probe=Probe(a.probe.resolve(),a.out.resolve());history=[]
    try:
        baseline_features=probe.run(base);baseline=score(baseline_features,train)
        best=(baseline,base,'baseline',None)
        for mode in ['physical','parametric']:
            bounds=np.array([(x[1],x[2]) for x in COMMON+SPECIFIC[mode]])
            samples=qmc.scale(qmc.LatinHypercube(len(bounds),seed=20261227).random(a.samples),bounds[:,0],bounds[:,1])
            mode_best=None
            for i,vector in enumerate(samples):
                candidate=profile_for(base,mode,vector)
                try:loss=score(probe.run(candidate),train)
                except ValueError:loss=1e6
                history.append({'mode':mode,'index':i,'train_loss':loss,'vector':vector.tolist()})
                if loss<best[0]:best=(loss,candidate,mode,vector.copy())
                if mode_best is None or loss<mode_best[0]:mode_best=(loss,vector.copy())
                print(json.dumps({'mode':mode,'index':i,'loss':round(loss,5),'best':round(best[0],5)}),flush=True)
                (a.out/'history.json').write_text(json.dumps(history,indent=2))
            print(json.dumps({'mode':mode,'mode_best':mode_best[0]}),flush=True)
        # Refine only using training loss. Validation is read after all choices are locked.
        if best[2]!='baseline':
            mode=best[2];bounds=COMMON+SPECIFIC[mode]
            for fraction in [.12,.06]:
                for dim,(_,lo,hi) in enumerate(bounds):
                    for direction in [-1,1]:
                        vector=best[3].copy();vector[dim]=np.clip(vector[dim]+direction*fraction*(hi-lo),lo,hi)
                        candidate=profile_for(base,mode,vector)
                        try:loss=score(probe.run(candidate),train)
                        except ValueError:loss=1e6
                        history.append({'mode':mode,'refinement':True,'train_loss':loss,'vector':vector.tolist()})
                        if loss<best[0]:best=(loss,candidate,mode,vector.copy())
                print(json.dumps({'refinement':fraction,'best':best[0]}),flush=True)
        validation=targets(a.validate);selected_features=probe.run(best[1])
        report={'metric':'pitch-matched inferred-vowel-cluster Huber feature loss; not perceptual similarity',
            'features':FEATURES,'scales':SCALES.tolist(),'training_files':[str(p) for p in a.train],
            'validation_files':[str(p) for p in a.validate],'train_cells':len(train),'validation_cells':len(validation),
            'baseline_train':baseline,'selected_train':best[0],
            'baseline_validation':score(baseline_features,validation),'selected_validation':score(selected_features,validation),
            'selected_mode':best[2],'evaluations':len(history)+1,
            'selected_features':{f'{a}:{b}':v.tolist() for (a,b),v in selected_features.items()},
            'baseline_features':{f'{a}:{b}':v.tolist() for (a,b),v in baseline_features.items()}}
        (a.out/'fit-report.json').write_text(json.dumps(report,indent=2))
        (a.out/'selected-profile.json').write_text(json.dumps(best[1],ensure_ascii=False,indent=2),encoding='utf-8')
        (a.out/'history.json').write_text(json.dumps(history,indent=2));print(json.dumps(report),flush=True)
    finally:probe.close()
