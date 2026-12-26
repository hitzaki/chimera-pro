# Dot-source this file; every writable tool/cache path stays in the enclosing workspace.
$workspace = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$env:TEMP = Join-Path $workspace '.cache\tmp'
$env:TMP = $env:TEMP
$env:CARGO_HOME = Join-Path $workspace '.tools\cargo'
$env:RUSTUP_HOME = Join-Path $workspace '.tools\rustup'
$env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-gnu'
$env:npm_config_cache = Join-Path $workspace '.npm-cache'
$env:BUN_INSTALL_CACHE_DIR = Join-Path $workspace '.cache\bun'
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $workspace '.cache\playwright'
$env:LIBRARY_PATH = Join-Path $workspace '.tools\gnu-compat'
$env:PATH = (@(
    (Join-Path $workspace '.tools\cargo\bin'),
    (Join-Path $workspace '.tools\w64devkit\bin'),
    (Join-Path $workspace '.tools\bun-runtime\node_modules\@oven\bun-windows-x64\bin')
) -join ';') + ';' + $env:PATH
