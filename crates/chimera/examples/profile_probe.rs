//! JSON-lines bridge for offline inverse-timbre experiments. Only sustained vowels, no songs.
//! Each request: {profile, output, pitches:[Hz], vowels:[IPA], seconds:1.2}.
use chimera::{
    anatomy::human::{ArticKey, BodyMix},
    engine::Engine,
    phonetics::planner::vowel_artic,
    voice::{human_voice::SourcePatch, register::RegisterControls, singing::SingingControls},
};
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, BufRead, Write},
    path::PathBuf,
};

fn render(request: Value) -> Result<Value, Box<dyn std::error::Error>> {
    let p = &request["profile"];
    if p["format"] != "chimera-voice" || p["version"] != 1 {
        return Err("unsupported profile".into());
    }
    let s = &p["settings"];
    let body = BodyMix::new(
        p["body"]["female"].as_f64().unwrap_or(0.0),
        p["body"]["child"].as_f64().unwrap_or(0.0),
    );
    let register: RegisterControls = serde_json::from_value(s["register"].clone())?;
    let source: SourcePatch = serde_json::from_value(s["macros"].clone())?;
    let mut singing = SingingControls {
        enabled: true,
        ..Default::default()
    };
    for (i, key) in [
        "openQuotient",
        "skew",
        "closureSharpness",
        "abduction",
        "chink",
        "amplitude",
        "effort",
        "jitter",
        "shimmer",
        "diplophonia",
    ]
    .iter()
    .enumerate()
    {
        singing.source[i] = s["controls"]["source"][key].as_f64();
    }
    for key in ArticKey::ALL {
        singing.offsets[key.index()] = s["controls"]["offsets"][key.name()].as_f64().unwrap_or(0.0);
    }
    singing.attack = s["controls"]["attack"].as_f64();
    singing.release = s["controls"]["release"].as_f64();
    singing.glide = s["controls"]["glide"].as_f64();
    singing.onset_breath = s["controls"]["onsetBreath"].as_f64().unwrap_or(0.0);
    let ratios = core::array::from_fn(|i| s["structure"][i].as_f64().unwrap_or(1.0));
    let pitches = request["pitches"].as_array().ok_or("missing pitches")?;
    let vowels = request["vowels"].as_array().ok_or("missing vowels")?;
    if pitches.len() > 12 || vowels.len() > 12 {
        return Err("too many probes".into());
    }
    let seconds = request["seconds"].as_f64().unwrap_or(1.2).clamp(0.5, 3.0);
    let fs = 48000.0;
    let n = (seconds * fs) as usize;
    let output = PathBuf::from(request["output"].as_str().ok_or("missing output path")?);
    if let Some(parent) = output.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut file = fs::File::create(&output)?;
    let mut segments = Vec::new();
    let mut offset = 0;
    for pitch in pitches {
        let hz = pitch.as_f64().ok_or("invalid pitch")?;
        if !hz.is_finite() || !(130.0..=650.0).contains(&hz) {
            return Err("pitch outside physical range".into());
        }
        for vowel in vowels {
            let ipa = vowel.as_str().ok_or("invalid vowel")?;
            let articulation = vowel_artic(ipa, body).ok_or("unknown vowel")?;
            let mut e = Engine::new(fs);
            e.set_body(body);
            e.set_singing_structure(ratios);
            e.voice_mut().set_singing(singing);
            e.voice_mut().set_register(register);
            e.set_source(&source);
            e.set_source(&SourcePatch {
                f0: Some(hz),
                vibrato_depth: Some(0.0),
                ..Default::default()
            });
            e.set_artic(&articulation, Some(false));
            e.set_gate(1.0);
            let mut samples = vec![0.0f32; n];
            for block in samples.chunks_mut(128) {
                e.render(block);
            }
            if samples.iter().any(|x| !x.is_finite()) || e.voice().body_cover.fault {
                return Err("voice numerical fault".into());
            }
            let bytes: Vec<u8> = samples.iter().flat_map(|x| x.to_le_bytes()).collect();
            file.write_all(&bytes)?;
            segments.push(json!({"hz":hz,"vowel":ipa,"offset":offset,"samples":n,"measuredHz":e.voice().glottis.f0_now}));
            offset += n;
        }
    }
    Ok(json!({"output":output,"sampleRate":fs,"segments":segments}))
}
fn main() {
    for line in io::stdin().lock().lines() {
        let result = line
            .map_err(|e| e.to_string())
            .and_then(|line| serde_json::from_str(&line).map_err(|e| e.to_string()))
            .and_then(|v| render(v).map_err(|e| e.to_string()));
        println!(
            "{}",
            match result {
                Ok(v) => v,
                Err(error) => json!({"error":error}),
            }
        );
        io::stdout().flush().unwrap();
    }
}
