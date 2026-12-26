//! Render original sustained vowels for listening and measure the new source's cost.
//! cargo run --release -p chimera --example render_register_demo -- <output-directory>
use chimera::engine::Engine;
use chimera::voice::{
    human_voice::SourcePatch, register::RegisterControls, singing::SingingControls,
};
use std::{fs, path::PathBuf, time::Instant};

fn wav(samples: &[f32]) -> Vec<u8> {
    let size = (samples.len() * 2) as u32;
    let mut bytes = Vec::with_capacity(size as usize + 44);
    bytes.extend_from_slice(b"RIFF");
    bytes.extend_from_slice(&(size + 36).to_le_bytes());
    bytes.extend_from_slice(b"WAVEfmt ");
    bytes.extend_from_slice(&16u32.to_le_bytes());
    bytes.extend_from_slice(&1u16.to_le_bytes());
    bytes.extend_from_slice(&1u16.to_le_bytes());
    bytes.extend_from_slice(&48000u32.to_le_bytes());
    bytes.extend_from_slice(&96000u32.to_le_bytes());
    bytes.extend_from_slice(&2u16.to_le_bytes());
    bytes.extend_from_slice(&16u16.to_le_bytes());
    bytes.extend_from_slice(b"data");
    bytes.extend_from_slice(&size.to_le_bytes());
    for &s in samples {
        bytes.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
    }
    bytes
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = PathBuf::from(
        std::env::args()
            .nth(1)
            .expect("provide an output directory"),
    );
    fs::create_dir_all(&path)?;
    let mut summary = Vec::new();
    for (style, name) in [
        (0, "original"),
        (1, "chest-like"),
        (2, "falsetto-like"),
        (3, "head-like"),
        (4, "coordinated-blend"),
    ] {
        let mut e = Engine::new(48000.0);
        e.voice_mut().set_singing(SingingControls {
            enabled: true,
            ..Default::default()
        });
        e.voice_mut().set_register(RegisterControls {
            physical: style != 0,
            style,
            ..Default::default()
        });
        e.set_source(&SourcePatch::f0(330.0));
        e.set_gate(1.0);
        let mut samples = vec![0.0; 48000 * 3];
        let start = Instant::now();
        for (i, chunk) in samples.chunks_mut(128).enumerate() {
            if i == 938 {
                e.set_gate(0.0);
            }
            e.render(chunk);
        }
        let cpu = start.elapsed().as_secs_f64() / 3.0;
        let v = e.voice();
        assert!(!v.body_cover.fault && samples.iter().all(|s| s.is_finite()));
        let peak = samples.iter().fold(0.0f32, |p, x| p.max(x.abs()));
        let file = format!("{name}-330hz.wav");
        fs::write(path.join(&file), wav(&samples))?;
        summary.push(serde_json::json!({"style":style,"file":file,"peak":peak,"cpuFraction":cpu}));
        println!("{name}: {:.1}% of a core; peak {peak:.3}", 100.0 * cpu);
    }
    fs::write(
        path.join("report.json"),
        serde_json::to_vec_pretty(&summary)?,
    )?;
    Ok(())
}
