$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\dev-env.ps1"
# w64devkit puts SEH unwind symbols in libgcc.a; Rust also asks for libgcc_eh.a.
$library = & gcc '-print-file-name=libgcc.a'
$symbols = (& nm $library 2>$null) -join "`n"
if ($symbols -notmatch 'T _Unwind_Resume' -or $symbols -notmatch 'T _Unwind_RaiseException') {
    throw 'This compatibility script requires a libgcc.a containing SEH unwind symbols.'
}
New-Item -ItemType Directory -Force -Path $env:LIBRARY_PATH | Out-Null
Set-Content -LiteralPath (Join-Path $env:LIBRARY_PATH 'libgcc_eh.a') -Value 'INPUT ( -lgcc )' -Encoding ascii
