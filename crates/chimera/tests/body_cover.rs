use chimera::analysis::pitch::{YinOpts, yin_pitch};
use chimera::engine::Engine;
use chimera::sources::body_cover::BodyCover;
use chimera::voice::{
    human_voice::SourcePatch, register::RegisterControls, singing::SingingControls,
};

#[test]
fn static_pressure_produces_self_sustained_motion_without_periodic_forcing() {
    let mut reference = None::<f64>;
    for fs in [64000.0, 96000.0, 192000.0] {
        let mut m = BodyCover::new(fs);
        let mut low = f64::INFINITY;
        let mut high = 0.0f64;
        for n in 0..fs as usize {
            let area = m.next(8000.0);
            if n > (fs * 0.5) as usize {
                low = low.min(area);
                high = high.max(area);
            }
        }
        assert!(!m.fault);
        assert!(high - low > 0.05);
        assert!(
            (80.0..250.0).contains(&m.measured_f0),
            "natural f0 {}",
            m.measured_f0
        );
        if let Some(f0) = reference {
            assert!((m.measured_f0 / f0 - 1.0).abs() < 0.02);
        }
        reference = Some(m.measured_f0);
        for _ in 0..fs as usize {
            m.next(0.0);
        }
        let mut low = f64::INFINITY;
        let mut high = 0.0f64;
        for _ in 0..(fs * 0.1) as usize {
            let a = m.next(0.0);
            low = low.min(a);
            high = high.max(a);
        }
        assert!(
            high - low < 1e-6,
            "motion must decay without pressure: {}",
            high - low
        );
    }
}

fn physical(style: u32, fs: f64, hz: f64) -> Engine {
    let mut e = Engine::new(fs);
    e.voice_mut().set_singing(SingingControls {
        enabled: true,
        ..Default::default()
    });
    e.voice_mut().set_register(RegisterControls {
        physical: true,
        style,
        ..RegisterControls::neutral()
    });
    e.set_source(&SourcePatch::f0(hz));
    e.set_gate(1.0);
    e
}

#[test]
fn same_target_pitch_can_have_contacting_and_noncontacting_vibration() {
    let mut contacting = physical(1, 48000.0, 330.0);
    let mut light = physical(2, 48000.0, 330.0);
    for _ in 0..1000 {
        contacting.render(&mut [0.0; 128]);
        light.render(&mut [0.0; 128]);
    }
    assert!(contacting.voice().body_cover.contact > 0.02);
    assert!(light.voice().body_cover.contact < 0.01);
    assert!(
        (contacting.voice().body_cover.measured_f0 - light.voice().body_cover.measured_f0).abs()
            < 3.0
    );
}

#[test]
fn pitch_servo_is_verified_independently_against_radiated_audio() {
    for style in 1..=4 {
        for hz in [130.0, 220.0, 330.0, 440.0, 600.0, 650.0] {
            let mut e = physical(style, 48000.0, hz);
            for _ in 0..850 {
                e.render(&mut [0.0; 128]);
            }
            let mut audio = [0.0; 8192];
            e.render(&mut audio);
            let frame: Vec<f64> = audio.iter().map(|x| *x as f64).collect();
            let estimate = yin_pitch(
                &frame,
                48000.0,
                YinOpts {
                    min_f0: Some(80.0),
                    max_f0: Some(900.0),
                    threshold: Some(0.25),
                },
            );
            let error = 1200.0 * (estimate.f0 / hz).log2();
            println!(
                "style={style} hz={hz} independent={:.2} cents={error:.2}",
                estimate.f0
            );
            assert!(
                error.abs() < 35.0,
                "style {style} target {hz} measured {} cents {error}",
                estimate.f0
            );
            assert!(!e.voice().body_cover.fault);
        }
    }
}

#[test]
fn solver_handles_low_rates_register_changes_and_invalid_input() {
    for fs in [16000.0, 32000.0, 48000.0] {
        let mut e = physical(1, fs, 220.0);
        for style in 1..=4 {
            e.voice_mut().set_register(RegisterControls {
                physical: true,
                style,
                ..RegisterControls::neutral()
            });
            for _ in 0..160 {
                let mut a = [0.0; 128];
                e.render(&mut a);
                assert!(a.iter().all(|x| x.is_finite()));
            }
            assert!(!e.voice().body_cover.fault);
        }
        e.set_source(&SourcePatch::f0(2000.0));
        // The performer's pitch glide precedes the register range check.
        for _ in 0..400 {
            e.render(&mut [0.0; 128]);
        }
        assert!(e.voice().register.out_of_range);
        assert_eq!(e.voice().register.target, 650.0);
    }
    let mut m = BodyCover::new(96000.0);
    m.next(f64::NAN);
    assert!(m.fault);
    assert_eq!(m.next(8000.0), 0.0);
    m.reset();
    assert!(!m.fault);
}

#[test]
fn body_cover_render_is_block_size_independent() {
    let render = |block| {
        let mut e = physical(4, 48000.0, 330.0);
        let mut out = vec![0.0; 48000];
        for chunk in out.chunks_mut(block) {
            e.render(chunk);
        }
        out
    };
    assert_eq!(render(128), render(511));
}

#[test]
fn supported_control_extremes_remain_finite() {
    use chimera::anatomy::human::BodyMix;
    for fs in [16000.0, 44100.0, 96000.0] {
        for body in [BodyMix::MALE, BodyMix::FEMALE, BodyMix::CHILD] {
            for thin in [false, true] {
                let mut e = physical(0, fs, 330.0);
                e.set_body(body);
                e.voice_mut().set_singing(SingingControls {
                    enabled: true,
                    ..Default::default()
                });
                e.voice_mut().set_register(RegisterControls {
                    physical: true,
                    weight: if thin { 0.0 } else { 1.0 },
                    adduction: if thin { 0.0 } else { 1.0 },
                    damping: if thin { 0.7 } else { 1.3 },
                    tension: Some(if thin { 6.0 } else { 0.5 }),
                    ..Default::default()
                });
                for pressure in [2.0, 22.0] {
                    e.set_source(&SourcePatch {
                        pressure: Some(pressure),
                        ..Default::default()
                    });
                    for _ in 0..180 {
                        let mut samples = [0.0; 128];
                        e.render(&mut samples);
                        assert!(samples.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
                    }
                    assert!(
                        !e.voice().body_cover.fault,
                        "fs={fs}, thin={thin}, pressure={pressure}"
                    );
                }
            }
        }
    }
}

#[test]
fn legato_pitch_changes_follow_without_resetting_the_tissue() {
    let mut e = physical(4, 48000.0, 220.0);
    for _ in 0..600 {
        e.render(&mut [0.0; 128]);
    }
    for hz in [330.0, 440.0, 220.0, 600.0, 130.0] {
        e.set_source(&SourcePatch::f0(hz));
        for _ in 0..150 {
            e.render(&mut [0.0; 128]);
        }
        let measured = e.voice().body_cover.measured_f0;
        let cents = 1200.0 * (measured / hz).log2();
        println!("legato {hz}: measured {measured:.2}, error {cents:.1} cents after 400 ms");
        assert!(cents.abs() < 60.0 && !e.voice().body_cover.fault);
    }
}

#[test]
fn moving_pitch_converges_without_accumulating_glide_error() {
    use chimera::{anatomy::human::BodyMix,phonetics::planner::vowel_artic};
    for vowel in ["ɑ","i","u"] {
        let mut e=physical(4,48000.0,220.0);
        e.set_source(&SourcePatch {glide:Some(0.08),pressure:Some(7.0),drift:Some(0.0),..Default::default()});
        e.set_artic(&vowel_artic(vowel,BodyMix::MALE).unwrap(),Some(false));
        for _ in 0..750 {e.render(&mut [0.0;128]);}
        for hz in [330.0,220.0,440.0,220.0] {
            e.set_source(&SourcePatch::f0(hz));
            for _ in 0..150 {e.render(&mut [0.0;128]);}
            let actual=e.voice().body_cover.measured_f0;
            let cents=1200.0*(actual/hz).log2();
            assert!(cents.abs()<25.0,"{vowel} {hz}: {cents} cents at 400 ms");
            assert!(!e.voice().body_cover.fault);
        }
    }
}

#[test]
fn physical_glottal_posture_does_not_jump_when_breathiness_changes() {
    for fs in [16000.0,48000.0,96000.0] {
        let mut e=physical(4,fs,220.0);
        // With the folds abducted, this measures posture alone, not vibratory motion.
        e.set_source(&SourcePatch {voiced:Some(false),breathiness:Some(0.0),..Default::default()});
        for _ in 0..(fs/128.0) as usize {e.render(&mut [0.0;128]);}
        let port=e.voice().airway.glottis_port;
        let before=e.voice().airway.net.port_area[port];
        e.set_source(&SourcePatch {breathiness:Some(1.0),..Default::default()});
        e.render(&mut [0.0;1]);
        let first=e.voice().airway.net.port_area[port];
        assert!((first-before).abs()<0.004,"posture jumped {} cm² in one output sample at {fs} Hz",first-before);
        for _ in 0..(fs*0.04/128.0).ceil() as usize {e.render(&mut [0.0;128]);}
        let after=e.voice().airway.net.port_area[port];
        assert!(after-before>0.10,"posture must still reach the new opening");
        assert!(!e.voice().body_cover.fault);
    }
}
