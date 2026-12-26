use chimera::engine::Engine;
use chimera::voice::{
    human_voice::SourcePatch, register::RegisterControls, singing::SingingControls,
};
fn main() {
    for style in 1..=4 {
        for hz in [130.0, 220.0, 330.0, 440.0, 600.0] {
            let mut e = Engine::new(48000.0);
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
            let mut power = 0.0;
            let mut count = 0;
            for b in 0..1000 {
                let mut out = [0.0; 128];
                e.render(&mut out);
                if b > 800 {
                    power += out.iter().map(|x| (*x as f64).powi(2)).sum::<f64>();
                    count += 128;
                }
            }
            let v = e.voice();
            println!(
                "style={style} target={hz} f0={:.1} q={:.2} cq={:.3} rms={:.4} fault={}",
                v.body_cover.measured_f0,
                v.body_cover.q,
                v.body_cover.contact,
                (power / count as f64).sqrt(),
                v.body_cover.fault
            );
        }
    }
}
