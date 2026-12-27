import tempfile,unittest
from pathlib import Path
import numpy as np
import soundfile as sf
from acoustics import frame_features,mono16,measure
from separate import validate_outputs
from fit_profile import score,profile_for,check_probe_cache
from publish_profile import checked_profile,settings_hash

class AnalysisTests(unittest.TestCase):
    def test_probe_cache_rejects_a_changed_engine_and_unbound_legacy_features(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);exe=root/'probe.exe';exe.write_bytes(b'baseline');out=root/'cache'
            check_probe_cache(exe,out);check_probe_cache(exe,out)
            exe.write_bytes(b'candidate')
            with self.assertRaisesRegex(ValueError,'another engine'):check_probe_cache(exe,out)
            legacy=root/'legacy';legacy.mkdir();(legacy/'old.features.json').write_text('{}')
            with self.assertRaisesRegex(ValueError,'Legacy'):check_probe_cache(exe,legacy)
    def test_stem_validation_reproduces_silent_double_duration_writer_bug(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);t=np.arange(16000)/16000
            audio=np.column_stack([.1*np.sin(2*np.pi*220*t)]*2)
            source=root/'mix.wav';vocal=root/'vocals.wav';sf.write(source,audio,16000,subtype='FLOAT')
            sf.write(vocal,np.zeros((32000,1)),16000)
            with self.assertRaisesRegex(RuntimeError,'duration'):validate_outputs(source,[vocal])
            sf.write(vocal,np.zeros((16000,2)),16000)
            with self.assertRaisesRegex(RuntimeError,'silent'):validate_outputs(source,[vocal])
            sf.write(vocal,audio*.8,16000,subtype='FLOAT');validate_outputs(source,[vocal])

    def test_features_ignore_gain_but_detect_spectral_change(self):
        t=np.arange(1920)/16000
        x=sum(np.sin(2*np.pi*220*h*t)/(h*h) for h in range(1,14))
        a=frame_features(x,16000,220,[500,1500,2500]);b=frame_features(.01*x,16000,220,[500,1500,2500])
        np.testing.assert_allclose(a,b,atol=1e-8)
        brighter=sum(np.sin(2*np.pi*220*h*t)/h for h in range(1,14))
        c=frame_features(brighter,16000,220,[500,1500,2500])
        self.assertGreater(c[3],a[3]+4)

    def test_missing_vowel_cells_cannot_improve_fit(self):
        f={(220,0):np.zeros(7),(300,0):np.ones(7)}
        self.assertEqual(score(f,f),0)
        self.assertGreater(score({(220,0):np.zeros(7)},f),100)

    def test_resampling_and_silence_do_not_fabricate_voiced_frames(self):
        x=mono16(np.zeros((48000,2)),48000)
        self.assertEqual(len(x),16000)
        self.assertEqual(len(measure(x)['features']),0)

    def test_candidate_mapping_uses_active_parameters(self):
        import json
        root=Path(__file__).resolve().parents[2]
        p=json.loads((root/'src/ui/profiles/jay-reference.json').read_text(encoding='utf-8'))
        v=[1,1,0,0,0,.2,7.2,.4,.6,1]
        q=profile_for(p,'physical',v)
        self.assertEqual(q['settings']['register']['style'],0)
        self.assertEqual(q['settings']['register']['weight'],.4)
        self.assertEqual(p['settings']['register']['style'],4)

    def test_publishing_rejects_a_regression_in_either_diagnostic(self):
        evidence={'coordinated_fit':{},'alternative_separator':{}}
        for split in ['train','validation']:
            evidence['coordinated_fit'].update({f'selected_{split}_loss':.3,f'baseline_{split}_loss':.5,
                f'selected_{split}_cosine':.8,f'baseline_{split}_cosine':.7})
            evidence['alternative_separator'][split]={'selected_loss':.3,'baseline_loss':.5}
        profile={'settings':{'register':{'physical':True,'style':4}}}
        evidence['candidate_settings_sha256']=settings_hash(profile)
        checked_profile(profile,evidence)
        evidence['coordinated_fit']['selected_validation_cosine']=.6
        with self.assertRaisesRegex(ValueError,'regressed'):checked_profile(profile,evidence)
        evidence['coordinated_fit']['selected_validation_cosine']=float('nan')
        with self.assertRaisesRegex(ValueError,'Nonfinite'):checked_profile(profile,evidence)
        evidence['coordinated_fit']['selected_validation_cosine']=.8
        profile['settings']['register']['style']=3
        with self.assertRaisesRegex(ValueError,'differ'):checked_profile(profile,evidence)

if __name__=='__main__':unittest.main()
