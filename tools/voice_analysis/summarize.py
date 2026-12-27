"""Assemble scalar evidence, separation checks, and a standalone comparison figure."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import soundfile as sf
from fit_profile import targets,score
from separate import validate_outputs
from publish_profile import settings_hash

def features(root,profile):
    key=hashlib.sha256(json.dumps(profile,sort_keys=True).encode()).hexdigest()[:16]
    return {tuple(map(int,k.split(':'))):np.array(v) for k,v in json.loads((root/(key+'.features.json')).read_text()).items()}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);a=p.parse_args();r=a.root
    base=json.loads((r/'baseline-profile.json').read_text(encoding='utf-8'))
    selected=json.loads((r/'coordinated/profile.json').read_text(encoding='utf-8'))
    fbase=features(r/'coordinated',base);ffit=features(r/'coordinated',selected)
    report={'coordinated_fit':json.loads((r/'coordinated/report.json').read_text()),'separation_checks':[], 'alternative_separator':{}}
    report['candidate_settings_sha256']=settings_hash(selected)
    for group in ['demucs','mdx-fixed']:
        for row in json.loads((r/group/'manifest.json').read_text()):
            validate_outputs(row['source'],row['outputs'])
            mix,fs=sf.read(row['source'],always_2d=True)
            parts=[sf.read(path,always_2d=True)[0] for path in row['outputs']]
            error=mix-sum(parts)
            # Reconstruction is an integrity test, not a source-isolation quality score.
            report['separation_checks'].append({'separator':group,'source':Path(row['source']).name,
                'audio_seconds':len(mix)/fs,'peak_vocal':float(np.max(np.abs(parts[1] if group=='mdx-fixed' else parts[0]))),
                'reconstruction_snr_db':float(10*np.log10((np.mean(mix**2)+1e-20)/(np.mean(error**2)+1e-20))),
                'model_sha256':row['model_sha256'],'elapsed_seconds':row['elapsed_seconds']})
    for split,folder in [('train','mdx-acoustics'),('validation','mdx-acoustics-holdout')]:
        truth=targets(list((r/folder).glob('*.npz')))
        report['alternative_separator'][split]={'baseline_loss':score(fbase,truth),'selected_loss':score(ffit,truth),'cells':len(truth)}
    report['pitch_crosschecks']=json.loads((r/'pilot-acoustics/summary.json').read_text())
    report['limitations']=['All input tracks are user-supplied processed music, not studio dry vocals.',
        'The vowel classes are inferred acoustic clusters, not a verified transcription.',
        'The comparison uses fixed isolated vowels, not the reference melody or lyrics.',
        'Embedding cosines are diagnostics on a different domain, not identity probabilities.',
        'No listening judgement was available; this is a measured model approximation.',
        'Validation was repeated during engineering; this is not a blind benchmark.']
    (r/'final-evidence.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fit=report['coordinated_fit'];alt=report['alternative_separator']
    old=[fit['baseline_train_loss'],fit['baseline_validation_loss'],alt['train']['baseline_loss'],alt['validation']['baseline_loss']]
    new=[fit['selected_train_loss'],fit['selected_validation_loss'],alt['train']['selected_loss'],alt['validation']['selected_loss']]
    fig,axes=plt.subplots(1,2,figsize=(11,4.2));x=np.arange(4)
    axes[0].bar(x-.18,old,.36,label='Previous draft');axes[0].bar(x+.18,new,.36,label='Fitted profile')
    axes[0].set_xticks(x,['Demucs\ntrain','Demucs\nvalidation','MDX\ntrain','MDX\nvalidation']);axes[0].set_ylabel('Feature loss (lower is better)');axes[0].legend()
    x=np.arange(2);axes[1].bar(x-.18,[fit['baseline_train_cosine'],fit['baseline_validation_cosine']],.36,label='Previous draft')
    axes[1].bar(x+.18,[fit['selected_train_cosine'],fit['selected_validation_cosine']],.36,label='Fitted profile')
    axes[1].set_xticks(x,['Train reference','Third reference']);axes[1].set_ylim(0,1);axes[1].set_ylabel('Embedding cosine (not identity probability)');axes[1].legend()
    fig.suptitle('CHIMERA reference fit: isolated-vowel probes against supplied recordings');fig.tight_layout()
    fig.savefig(r/'fit-comparison.png',dpi=160);plt.close(fig)
    print(json.dumps({'fit':fit,'alternative_separator':alt,'separated_recordings':len(report['separation_checks'])}),flush=True)
