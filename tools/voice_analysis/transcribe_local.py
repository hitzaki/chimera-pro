"""Local ASR on supplied recordings; writes transcripts only to an explicit workspace output."""
import argparse,json,hashlib,time
from pathlib import Path
import soundfile as sf
from faster_whisper import WhisperModel
from acoustics import mono16

def main():
    p=argparse.ArgumentParser();p.add_argument('inputs',nargs='+',type=Path)
    p.add_argument('--model',required=True,type=Path);p.add_argument('--out',required=True,type=Path)
    p.add_argument('--start',type=float,default=40);p.add_argument('--seconds',type=float,default=30)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    if a.start<0 or not 1<=a.seconds<=120:raise ValueError('Invalid excerpt range')
    model=WhisperModel(str(a.model.resolve()),device='cpu',compute_type='int8',cpu_threads=4,num_workers=1,local_files_only=True)
    for file in a.inputs:
        began=time.perf_counter();info=sf.info(file)
        audio,fs=sf.read(file,start=int(a.start*info.samplerate),frames=int(a.seconds*info.samplerate),always_2d=True)
        if len(audio)<fs:raise ValueError('Excerpt is empty or too short')
        audio=mono16(audio,fs).astype('float32')
        segments,metadata=model.transcribe(audio,language='zh',beam_size=3,temperature=0,
            vad_filter=False,condition_on_previous_text=False,word_timestamps=True,hallucination_silence_threshold=2)
        rows=[]
        for s in segments:
            rows.append({'start':a.start+s.start,'end':a.start+s.end,'text':s.text,
                'avg_logprob':s.avg_logprob,'no_speech_prob':s.no_speech_prob,
                'words':[{'start':a.start+w.start,'end':a.start+w.end,'word':w.word,'probability':w.probability} for w in (s.words or [])]})
        name=file.parent.name+'-'+file.stem
        report={'source':str(file.resolve()),'start':a.start,'seconds':len(audio)/16000,
            'model':str(a.model.resolve()),'model_sha256':hashlib.sha256((a.model/'model.bin').read_bytes()).hexdigest(),
            'language':metadata.language,'language_probability':metadata.language_probability,
            'segments':rows,'elapsed_seconds':time.perf_counter()-began,
            'warning':'Automatic recognition of processed singing; timestamps and words require checking. Not identity verification.'}
        (a.out/(name+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps({'input':str(file),'segments':len(rows),'elapsed_seconds':round(report['elapsed_seconds'],2)},ensure_ascii=False),flush=True)

if __name__=='__main__':main()
