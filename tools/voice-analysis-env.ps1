# Dot-source before installing or running optional local voice-analysis tools.
. (Join-Path $PSScriptRoot 'dev-env.ps1')
$voiceWorkspace = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$env:PIP_CACHE_DIR = Join-Path $voiceWorkspace '.cache\pip-voice'
$env:PIP_DISABLE_PIP_VERSION_CHECK = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'
$env:HF_HOME = Join-Path $voiceWorkspace '.cache\huggingface'
$env:TORCH_HOME = Join-Path $voiceWorkspace '.cache\torch'
$env:XDG_CACHE_HOME = Join-Path $voiceWorkspace '.cache\voice'
$env:NUMBA_CACHE_DIR = Join-Path $voiceWorkspace '.cache\numba'
$env:MPLCONFIGDIR = Join-Path $voiceWorkspace '.cache\matplotlib'
$env:JOBLIB_TEMP_FOLDER = Join-Path $voiceWorkspace '.cache\tmp'
$env:UV_CACHE_DIR = Join-Path $voiceWorkspace '.cache\uv'
$env:OMP_NUM_THREADS = '4'
$env:MKL_NUM_THREADS = '4'
$env:NUMBA_NUM_THREADS = '4'
$env:PATH = (Join-Path $voiceWorkspace 'video-skill-test\runtime\ffmpeg-current\ffmpeg-9.1-essentials_build\bin') + ';' + $env:PATH
$voicePython = Join-Path $voiceWorkspace '.tools\voice-analysis\Scripts\python.exe'
