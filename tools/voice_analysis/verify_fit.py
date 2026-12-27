"""Independent embedding diagnostic and reusable before/after vowel audio artifacts."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import soundfile as sf
import torch
from resemblyzer import VoiceEncoder,preprocess_wav
from acoustics import mono16
from fit_profile import Probe,score,targets

def embedding(encoder,wave,fs):
    x=mono16(wave,fs).astype(np.float32)
    x=preprocess_wav(x,source_sr=16000)
    return encoder.embed_utterance(x)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--base',type=Path,required=True);p.add_argument('--fitted',type=Path,required=True)
    p.add_argument('--refs',nargs=3,type=Path,required=True);p.add_argument('--probe',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(4)
    encoder=VoiceEncoder(device='cpu',verbose=False);ref_embeddings=[]
    for path in a.refs:
        wave,fs=sf.read(path,dtype='float32',always_2d=True)
        # Equal fixed regions; the third recording is never used for parameter search.
        regions=[wave[int(t*fs):int((t+12)*fs)] for t in [40,100,180]]
        ref_embeddings.append(embedding(encoder,np.concatenate(regions),fs))
    ref=np.mean(ref_embeddings[:2],axis=0);ref/=np.linalg.norm(ref)
    report={'metric':'Resemblyzer cosine on sustained-vowel probes vs separated singing; domain mismatch, not identity probability',
        'reference_train_to_third_cosine':float(ref@ref_embeddings[2]),'profiles':{}}
    probe=Probe(a.probe.resolve(),a.out.resolve())
    try:
        for label,path in [('baseline',a.base),('fitted',a.fitted)]:
            profile=json.loads(path.read_text(encoding='utf-8'));probe.run(profile)
            key=hashlib.sha256(json.dumps(profile,sort_keys=True).encode()).hexdigest()[:16]
            wave=np.fromfile(a.out/(key+'.f32'),dtype='<f4')
            n=57600;clips=[]
            for start in range(0,len(wave),n):
                clip=wave[start+24000:start+n].copy()
                clip[:480]*=np.linspace(0,1,480);clip[-480:]*=np.linspace(1,0,480)
                clips.extend([clip,np.zeros(7200,dtype=np.float32)])
            preview=np.concatenate(clips);sf.write(a.out/(label+'-vowels.wav'),preview,48000,subtype='PCM_16')
            e=embedding(encoder,preview,48000)
            report['profiles'][label]={'train_reference_cosine':float(e@ref),'third_reference_cosine':float(e@ref_embeddings[2]),
                'audio_file':label+'-vowels.wav','peak':float(np.max(np.abs(preview)))}
        (a.out/'embedding-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
    finally:probe.close()
