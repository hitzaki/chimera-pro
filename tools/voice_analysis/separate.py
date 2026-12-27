"""Local-only stem processing of supplied audio, with two independently trained models."""
import argparse
import hashlib
import json
from pathlib import Path
import time
import os
import numpy as np
import soundfile as sf
import torch

def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda:f.read(1024*1024), b''): h.update(block)
    return h.hexdigest()

def validate_outputs(source,names):
    source_info=sf.info(source)
    for name in names:
        if not Path(name).is_file() or sf.info(name).frames<=0:raise RuntimeError('missing or empty separated stem')
        info=sf.info(name)
        if abs(info.duration-source_info.duration)>0.05:raise RuntimeError('separation changed duration')
        if info.channels!=source_info.channels:raise RuntimeError('separation changed channel layout')
    vocals=next(name for name in names if 'vocal' in Path(name).name.lower())
    signal_v,_=sf.read(vocals)
    if not np.all(np.isfinite(signal_v)):raise RuntimeError('separated vocals contain nonfinite samples')
    if np.max(np.abs(signal_v))<1e-6:raise RuntimeError('separated vocals are silent')

def main():
    p=argparse.ArgumentParser()
    p.add_argument('backend',choices=['demucs','mdx'])
    p.add_argument('inputs',nargs='+',type=Path)
    p.add_argument('--models',required=True,type=Path)
    p.add_argument('--out',required=True,type=Path)
    p.add_argument('--threads',type=int,default=4)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(a.threads);torch.manual_seed(0)
    model_file=a.models/('955717e8-8726e21a.th' if a.backend=='demucs' else 'Kim_Vocal_2.onnx')
    model_sha=sha(model_file)
    if a.backend=='demucs':
        if not model_sha.startswith('8726e21a'):raise RuntimeError('Demucs official checksum mismatch')
        from demucs.states import load_model
        from demucs.apply import apply_model
        # Only deserialize the explicitly checksum-verified official checkpoint.
        model=load_model(torch.load(model_file,map_location='cpu',weights_only=False)).eval()
    else:
        import onnxruntime as ort
        from audio_separator.separator import Separator
        # Bound CPU parallelism even on hosts with many logical cores.
        original_session=ort.SessionOptions
        def session_options():
            s=original_session();s.intra_op_num_threads=a.threads;s.inter_op_num_threads=1;return s
        ort.SessionOptions=session_options
        model=Separator(model_file_dir=str(a.models),output_dir=str(a.out),output_format='WAV',
            normalization_threshold=0.99,sample_rate=44100,use_soundfile=False)
        model.load_model('Kim_Vocal_2.onnx')
    records=[]
    for source in a.inputs:
        began=time.perf_counter();folder=a.out/source.stem
        folder.mkdir(exist_ok=True)
        if a.backend=='demucs':
            wave,fs=sf.read(source,dtype='float32',always_2d=True)
            if fs!=model.samplerate or wave.shape[1]!=2:raise ValueError('Expected model-rate stereo input')
            wav=torch.from_numpy(wave.T.copy());ref=wav.mean(0);scale=ref.std().clamp_min(1e-8)
            with torch.inference_mode():
                result=apply_model(model,((wav-ref.mean())/scale)[None],device='cpu',shifts=0,
                    overlap=0.25,progress=True,split=True,num_workers=0)[0]
            result=result*scale+ref.mean()
            vocal=result[model.sources.index('vocals')].T.numpy()
            sf.write(folder/'vocals.wav',vocal,fs,subtype='FLOAT')
            sf.write(folder/'accompaniment.wav',wave-vocal,fs,subtype='FLOAT')
            names=[str(folder/'vocals.wav'),str(folder/'accompaniment.wav')]
        else:
            # audio-separator 0.30.2's soundfile writer ignores output_dir.
            # Ground its current directory as well, and verify every reported artifact.
            previous=Path.cwd();source=source.resolve();output_root=a.out.resolve()
            try:
                os.chdir(output_root)
                names=[str(output_root/name) for name in model.separate(str(source))]
            finally:os.chdir(previous)
        validate_outputs(source,names)
        item={'backend':a.backend,'model':model_file.name,'model_sha256':model_sha,
            'source':str(source),'source_sha256':sha(source),'outputs':names,
            'elapsed_seconds':round(time.perf_counter()-began,2)}
        records.append(item);print(json.dumps(item),flush=True)
        (a.out/'manifest.json').write_text(json.dumps(records,indent=2),encoding='utf-8')

if __name__=='__main__':main()
