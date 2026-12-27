//! JSON-lines bridge for offline inverse-timbre experiments. Only sustained vowels, no songs.
//! Each request: {profile, output, pitches:[Hz], vowels:[IPA], seconds:1.2}.
//! continuous:true retains the voice across basic pitch-step exercises and returns control traces.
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
    let continuous = request["continuous"].as_bool().unwrap_or(false);
    let seconds = request["seconds"]
        .as_f64()
        .unwrap_or(1.2)
        .clamp(if continuous { 0.15 } else { 0.5 }, 3.0);
    let fs = 48000.0;
    let n = (seconds * fs) as usize;
    let output = PathBuf::from(request["output"].as_str().ok_or("missing output path")?);
    if let Some(parent) = output.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut file = fs::File::create(&output)?;
    // Optional diagnostic-only, eight-channel f32 capture at the output rate.
    // Render one sample at a time to observe actual state, without changing DSP.
    let source_path = request["sourceOutput"].as_str().map(PathBuf::from);
    let mut source_file = source_path.as_ref().map(|path| fs::File::create(path).map(io::BufWriter::new)).transpose()?;
    let mut segments = Vec::new();
    let mut offset = 0;
    let pairs: Vec<_> = if continuous {
        vowels
            .iter()
            .flat_map(|vowel| pitches.iter().map(move |pitch| (pitch, vowel)))
            .collect()
    } else {
        pitches
            .iter()
            .flat_map(|pitch| vowels.iter().map(move |vowel| (pitch, vowel)))
            .collect()
    };
    let mut previous_vowel = String::new();
    let mut voice: Option<Engine> = None;
    for (pitch, vowel) in pairs {
        let hz = pitch.as_f64().ok_or("invalid pitch")?;
        if !hz.is_finite() || !(130.0..=650.0).contains(&hz) {
            return Err("pitch outside physical range".into());
        }
        let ipa = vowel.as_str().ok_or("invalid vowel")?;
        let articulation = vowel_artic(ipa, body).ok_or("unknown vowel")?;
        let fresh = !continuous || voice.is_none() || previous_vowel != ipa;
        if fresh {
            let mut e = Engine::new(fs);
            e.set_body(body);
            e.set_singing_structure(ratios);
            e.voice_mut().set_singing(singing);
            e.voice_mut().set_register(register);
            e.set_source(&source);
            voice = Some(e);
            previous_vowel = ipa.to_string();
        }
        let e = voice.as_mut().unwrap();
        e.set_source(&SourcePatch {
            f0: Some(hz),
            vibrato_depth: Some(0.0),
            ..Default::default()
        });
        e.set_artic(&articulation, Some(false));
        e.set_gate(1.0);
        if continuous && fresh {
            for _ in 0..375 {
                e.render(&mut [0.0; 128]);
            }
        }
        let mut samples = vec![0.0f32; n];
        let mut trace = Vec::new();
        let mut elapsed = 0;
        for block in samples.chunks_mut(128) {
            if let Some(capture) = source_file.as_mut() {
                for sample in block.iter_mut() {
                    e.render(std::slice::from_mut(sample));
                    let v = e.voice();
                    let port = v.airway.glottis_port;
                    let openings = v.body_cover.openings();
                    for value in [v.airway.net.port_area[port], v.airway.net.u[port],
                        v.body_cover.measured_f0, v.body_cover.q, openings[0], openings[1], openings[2],
                        v.glottis.params.f0] {
                        capture.write_all(&(value as f32).to_le_bytes())?;
                    }
                }
            } else {
                e.render(block);
            }
            elapsed += block.len();
            if continuous {
                let v = e.voice();
                trace.push(
                    json!({"seconds":elapsed as f64/fs,"target":v.register.target,
                        "measured":v.glottis.f0_now,"q":v.register.q,"weight":v.register.weight,
                        "contact":v.body_cover.contact,"fault":v.body_cover.fault}),
                );
            }
        }
        if samples.iter().any(|x| !x.is_finite()) || e.voice().body_cover.fault {
            return Err("voice numerical fault".into());
        }
        let bytes: Vec<u8> = samples.iter().flat_map(|x| x.to_le_bytes()).collect();
        file.write_all(&bytes)?;
        let mut segment = json!({"hz":hz,"vowel":ipa,"offset":offset,"samples":n,"measuredHz":e.voice().glottis.f0_now});
        if request["scope"].as_bool().unwrap_or(false) {
            let mut telemetry = chimera::voice::human_voice::VoiceTelemetry::default();
            let contact = e.voice().body_cover.contact;
            e.voice_mut().telemetry(&mut telemetry);
            segment["scope"] = json!({"area":telemetry.glottal_area,"flow":telemetry.glottal_flow,
                "voicing":telemetry.voicing,"pressure":telemetry.p_lung,"contact":contact});
        }
        if continuous {
            segment["trace"] = json!(trace);
            segment["fresh"] = json!(fresh);
        }
        segments.push(segment);
        offset += n;
    }
    if let Some(capture) = source_file.as_mut() { capture.flush()?; }
    Ok(json!({"output":output,"sampleRate":fs,"segments":segments,
        "sourceCapture":source_path.map(|path| json!({"file":path,"sampleRate":fs,
            "channels":["area","flow","motionHz","q","lowerArea","middleArea","upperArea","targetHz"]}))}))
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
