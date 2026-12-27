"""Promote an acoustically checked candidate into the existing version-1 profile format."""
import argparse,json,hashlib,math
from pathlib import Path

def settings_hash(profile):
    audible={key:profile.get(key) for key in ['body','settings','vibrato']}
    return hashlib.sha256(json.dumps(audible,sort_keys=True).encode()).hexdigest()

def checked_profile(profile,evidence):
    if settings_hash(profile)!=evidence['candidate_settings_sha256']:
        raise ValueError('Candidate settings differ from measured evidence')
    result=evidence['coordinated_fit']
    for split in ['train','validation']:
        metrics=[result[f'{prefix}_{split}_{metric}'] for prefix in ['selected','baseline'] for metric in ['loss','cosine']]
        other=evidence['alternative_separator'][split]
        if not all(math.isfinite(value) for value in metrics+[other['selected_loss'],other['baseline_loss']]):
            raise ValueError('Nonfinite validation metric')
        if result[f'selected_{split}_loss']>=result[f'baseline_{split}_loss']:
            raise ValueError('Acoustic validation did not improve')
        if result[f'selected_{split}_cosine']<result[f'baseline_{split}_cosine']:
            raise ValueError('Embedding diagnostic regressed')
        if other['selected_loss']>=other['baseline_loss']:
            raise ValueError('Independent separator did not confirm improvement')
    if not profile['settings']['register']['physical'] or profile['settings']['register']['style']!=4:
        raise ValueError('Expected the verified coordinated physical source')
    return profile

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
    evidence=json.loads((a.root/'final-evidence.json').read_text(encoding='utf-8'))
    profile=checked_profile(json.loads((a.root/'coordinated/profile.json').read_text(encoding='utf-8')),evidence)
    profile['name']='周杰伦参考 · 声学拟合 v1'
    profile['notes']='基于用户提供的三份本地视频，使用 Demucs/UVR-MDX 分离人声，Praat、CREPE、pYIN、WORLD 交叉分析，并用原生 CHIMERA 固定元音反向搜索。前两份用于参数搜索，第三份仅作反复工程验证；本轮不是盲测。保留物理声源与混声协调，声学误差和 Resemblyzer 诊断均通过；这些指标不是身份概率或听感相似度。参数是模型估计，不是真人器官实测。未进行人工听评，不能保证原唱身份、未变调或完全复刻。颤音、起收音和滑音沿用原工程设置，本轮未拟合这些时序。完整依据见 docs/jay-acoustic-fit.md。'
    # Keep optimizer precision: rounding the persisted candidate would require revalidating it.
    a.output.write_text(json.dumps(profile,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
