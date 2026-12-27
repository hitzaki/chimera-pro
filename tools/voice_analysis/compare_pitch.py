"""Run the same independent audio measurements against two renderer binaries."""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--baseline',type=Path,required=True);p.add_argument('--candidate',type=Path,required=True)
    p.add_argument('--profile',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    rows=[]
    for style in [1,2,3,4]:
        for pressure in [6.876436999944463,9.0]:
            row={'style':style,'pressure':pressure}
            for label,exe in [('baseline',a.baseline),('candidate',a.candidate)]:
                out=a.out/f'{label}-{style}-{pressure:.2f}'
                subprocess.run([sys.executable,str(Path(__file__).with_name('pitch_steps.py')),
                    '--profile',str(a.profile),'--probe',str(exe),'--out',str(out),
                    '--style',str(style),'--pressure',str(pressure)],check=True,stdout=subprocess.DEVNULL)
                report=json.loads((out/'report.json').read_text())
                row[label]={k:report[k] for k in ['mean_abs_cents_200ms','mean_abs_cents_400ms','unsettled_steps','peak']}
            rows.append(row)
            result={'baseline_sha256':hashlib.sha256(a.baseline.read_bytes()).hexdigest(),
                'candidate_sha256':hashlib.sha256(a.candidate.read_bytes()).hexdigest(),
                'profile_sha256':hashlib.sha256(a.profile.read_bytes()).hexdigest(),
                'settling_definition':'Within 25 cents through the rest of the step for at least 60 ms',
                'note':'Means are controlled-step diagnostics, not naturalness scores. Inspect every row and octave error.',
                'rows':rows}
            (a.out/'comparison.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
            print(json.dumps(row),flush=True)
