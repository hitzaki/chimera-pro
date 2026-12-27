# Local reference separation and inverse-timbre tools

These optional offline tools analyze user-supplied local recordings and fit the existing CHIMERA
voice-profile format. They do not fetch songs, infer unique human anatomy, or change default engine
calibration tables. All generated audio, weights, caches and experiment reports belong under the
workspace `.cache`, not Git.

Dot-source `tools/voice-analysis-env.ps1` before installing or running anything. This session uses
`.tools/voice-analysis`, a Python 3.12 virtual environment with read-only access to an existing CPU
PyTorch 2.8 installation. The wrapper redirects pip, Torch, Hugging Face, Numba, Matplotlib and temporary
files to the workspace. The FFmpeg path currently reuses the existing workspace video tools.

Tested tools:

| Purpose | Tool/model |
|---|---|
| Decode | Existing FFmpeg, 44.1 kHz stereo float PCM |
| Separation A | Demucs 4.0.1, official HTDemucs `955717e8-8726e21a.th` |
| Separation B | audio-separator 0.30.2, UVR `Kim_Vocal_2.onnx` |
| Acoustic analysis | Praat/Parselmouth 0.4.6, librosa 0.11 pYIN, torchcrepe 0.0.24 tiny, PyWORLD 0.3.5 Harvest |
| Independent diagnostic | Resemblyzer 0.1.4, bundled voice encoder |
| Forward model | `cargo build --release -p chimera --example profile_probe --offline` |
| Numerical/plotting runtime | NumPy 1.26.4, Matplotlib 3.9.4 |

The environment deliberately uses samplerate 0.2.3 (Windows wheel) in place of audio-separator's
old exact 0.1.0 pin; tested MDX inference/export uses no pitch-shift path. Optional `diffq-fixed`
is not installed because neither selected model is quantized. Package-manager compatibility warnings
are recorded rather than hidden. Do not use the optional quantized-model path without installing and
testing its dependencies. Runtime versions are saved with each experiment.

## Commands

`download.py URL WORKSPACE_PATH [--sha256-prefix PREFIX]` downloads model/tool artifacts only.
Use known official model URLs; Demucs's SHA256 filename prefix is checked before checkpoint loading.

`separate.py demucs|mdx INPUT.wav [...] --models WORKSPACE_MODELS --out WORKSPACE_OUTPUT` separates
stereo 44.1 kHz inputs. It records input/model hashes, output paths and elapsed time. Export guards
require matching duration/channel layout, finite samples and non-silent vocals. A discovered
audio-separator 0.30.2 soundfile export bug produced doubled-duration silent audio; the wrapper uses
the tested pydub export instead. The current directory is also grounded under output because that
old soundfile implementation ignored `output_dir`.

`analyze.py VOCALS.wav [...] --out WORKSPACE_OUTPUT [--all-trackers]` cross-checks Praat and CREPE.
Low periodicity, pitch disagreement over 50 cents, fast pitch motion, low level and implausible
formants are rejected. Optional pilot mode also compares pYIN and WORLD. Returned frequency/formant
clusters are acoustic approximations, not transcribed vowel identities. Raw H1–H2 is retained as an
observable descriptor; no direct breathiness/open-quotient diagnosis follows from it.

`fit_profile.py --train TRAIN.npz [...] --validate OTHER.npz [...] --profile PROFILE.json
--probe PROFILE_PROBE.exe --out WORKSPACE_OUTPUT` compares physical/custom and parametric sources.
It renders only fixed-pitch /ɑ ɛ i ɔ u/ vowels at 220 and 300 Hz. Source spectra and tract parameters
are optimized under bounded ranges, missing stable vowel cells receive a failure penalty. It uses
Latin-hypercube sampling plus coordinate refinement. Validation files do not enter the objective.

`select_profile.py` and `refine_coordinated.py` add a training-side embedding preservation guard.
The latter retains the original coordinated physical model and searches its effective parameters,
with a deterministic seed. This guard was added after a spectral-only optimum worsened embedding
diagnostics; the experiment is iterative engineering, not a blind identity benchmark.
The final run uses `--embedding-margin .01`, requiring training cosine to exceed its baseline by 0.01.

`summarize.py WORKSPACE_EXPERIMENT_ROOT` rechecks all six separated recordings and compares the
candidate against the second separator. `publish_profile.py WORKSPACE_EXPERIMENT_ROOT OUTPUT.json`
requires improvements on both splits and both separators, non-regressing embedding diagnostics,
finite metrics and an exact SHA256 match of the measured audible settings before promotion.

`verify_fit.py` renders independent before/after vowel previews and reports training/reference and
third-file Resemblyzer cosines. Isolated synthetic vowels and mixed/processed singing differ from
the speech domain this encoder was trained on; cosine is not a perceptual score or identity probability.

Probe caches now bind to the renderer binary and feature-extractor hashes. Reuse with changed engines
is rejected; preserve historical caches and choose a new output directory for a new engine.
`pitch_steps.py --profile PROFILE --probe PROBE.exe --out WORKSPACE_OUTPUT` measures basic continuous
pitch changes with independent Praat audio analysis. Optional `--style 1..4` and `--pressure` allow
controlled cross-condition checks. This is not a naturalness judge or a reference song.
`transcribe_local.py VOCALS.wav --model WORKSPACE_MODEL --out WORKSPACE_OUTPUT` uses the locally
installed faster-whisper 1.2.1 CPU/int8 model to recognize a supplied excerpt. Tiny-model words and
timestamps can be wrong, so check them against actual supplied material before creating a score.

```powershell
. .\tools\voice-analysis-env.ps1
& $voicePython tools/voice_analysis/test_analysis.py
```

The tests reproduce the silent/double-duration export failure, test gain invariance, detect a known
spectral change, reject missing fit cells, reject fabricated voicing in silence, and verify that
candidate parameters map to the active source. Publication rejects regression, nonfinite metrics
and settings/evidence mismatch. Reference music is never a test fixture in Git.
