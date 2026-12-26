use chimera::anatomy::human::{ArticKey, BodyMix};
use chimera::control::articulators::ArticulatorBank;
use chimera::control::score::{Blended, Gesture, Targets, ControlKey};
use chimera::engine::Engine;
use chimera::voice::singing::{SingingControls, SOURCE_LIMITS};

#[test]
fn automatic_singing_is_sample_identical_to_original_source() {
    for fs in [16000.0, 32000.0, 48000.0] {
        let mut original = Engine::new(fs);
        let mut singing = Engine::new(fs);
        singing.voice_mut().set_singing(SingingControls { enabled: true, ..Default::default() });
        original.set_gate(1.0); singing.set_gate(1.0);
        let mut a = [0.0; 128]; let mut b = [0.0; 128];
        for _ in 0..100 { original.render(&mut a); singing.render(&mut b); assert_eq!(a, b); }
    }
}

#[test]
fn overriding_and_resetting_one_source_parameter_preserves_the_rest() {
    let mut e = Engine::new(48000.0);
    let expected = e.voice().glottis.params.chink;
    let mut s = SingingControls { enabled: true, ..Default::default() };
    s.source[0] = Some(0.9);
    s.source[6] = Some(0.2);
    e.voice_mut().set_singing(s);
    e.set_gate(1.0); e.render(&mut [0.0; 128]);
    assert_eq!(e.voice().glottis.params.open_quotient, 0.9);
    assert_eq!(e.voice().glottis.params.effort, 0.2);
    assert_eq!(e.voice().glottis.params.chink, expected);
    e.voice_mut().set_singing(Default::default());
    e.render(&mut [0.0; 128]);
    assert_ne!(e.voice().glottis.params.open_quotient, 0.9);
}

#[test]
fn consonant_closures_win_over_offsets_but_vowels_can_be_adjusted() {
    let mut a = ArticulatorBank::new(); let mut b = a.clone();
    b.offsets[ArticKey::LipAp.index()] = 0.3;
    let mut targets = [Blended::default(); 17];
    targets[ArticKey::LipAp.index()] = Blended { value: -0.2, weight: 8.0, speed: 1.0 };
    a.step(0.001, Some(&targets), 0.05); b.step(0.001, Some(&targets), 0.05);
    assert_eq!(a.effective.lip_ap, b.effective.lip_ap);
    a.step(0.001, None, 1.0); b.step(0.001, None, 1.0);
    assert!(b.effective.lip_ap > a.effective.lip_ap);
}

#[test]
fn source_and_structure_boundaries_remain_finite() {
    for (i, limits) in SOURCE_LIMITS.into_iter().enumerate() {
        for value in [limits.0, limits.1] {
            let mut e = Engine::new(48000.0);
            let mut s = SingingControls { enabled: true, ..Default::default() };
            s.source[i] = Some(value); e.voice_mut().set_singing(s); e.set_gate(1.0);
            for _ in 0..60 { let mut out = [0.0; 128]; e.render(&mut out); assert!(out.iter().all(|x| x.is_finite())); }
            assert!(e.voice().airway.net.p.iter().all(|x| x.is_finite() && x.abs() < 1.0e8));
        }
    }
    for body in [BodyMix::MALE, BodyMix::FEMALE, BodyMix::CHILD] {
        for fs in [16000.0, 48000.0] {
            for mask in 0..16 {
                let mut e = Engine::new(fs); e.set_body(body);
                e.set_singing_structure(core::array::from_fn(|i| if mask & (1 << i) == 0 { 0.85 } else { 1.15 }));
                e.set_gate(1.0);
                for _ in 0..60 { let mut out = [0.0; 128]; e.render(&mut out); assert!(out.iter().all(|x| x.is_finite())); }
                assert!(e.voice().airway.net.p.iter().all(|x| x.is_finite() && x.abs() < 1.0e8));
            }
        }
    }
}

#[test]
fn onset_release_and_glide_controls_change_their_actual_envelopes() {
    let mut fast = Engine::new(48000.0); let mut slow = Engine::new(48000.0);
    fast.voice_mut().set_singing(SingingControls { enabled: true, attack: Some(0.005), release: Some(0.01), ..Default::default() });
    slow.voice_mut().set_singing(SingingControls { enabled: true, attack: Some(0.5), release: Some(0.8), ..Default::default() });
    fast.set_gate(1.0); slow.set_gate(1.0);
    for _ in 0..30 { fast.render(&mut [0.0; 128]); slow.render(&mut [0.0; 128]); }
    assert!(fast.voice().gate > slow.voice().gate + 0.5);
    for _ in 0..600 { fast.render(&mut [0.0; 128]); slow.render(&mut [0.0; 128]); }
    fast.set_gate(0.0); slow.set_gate(0.0);
    for _ in 0..40 { fast.render(&mut [0.0; 128]); slow.render(&mut [0.0; 128]); }
    assert!(slow.voice().gate > fast.voice().gate + 0.5);
    let mut fast = Engine::new(48000.0); let mut slow = Engine::new(48000.0);
    fast.voice_mut().set_singing(SingingControls { enabled: true, glide: Some(0.03), ..Default::default() });
    slow.voice_mut().set_singing(SingingControls { enabled: true, glide: Some(0.6), ..Default::default() });
    let note = Gesture::new(0.0, 1.0, 0.0, 0.0, 6.0, Targets::default().with(ControlKey::F0, 440.0));
    fast.voice_mut().schedule(&[note]); slow.voice_mut().schedule(&[note]);
    for _ in 0..40 { fast.render(&mut [0.0; 128]); slow.render(&mut [0.0; 128]); }
    assert!(fast.voice().glottis.f0_now > slow.voice().glottis.f0_now + 100.0);
}
