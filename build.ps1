# Perch for Windows. Needs Node.js 22.12 or later, nothing else.
#   build.ps1          build and install, with a Start menu shortcut
#   build.ps1 run      run from source      build.ps1 test [screenshot folder]
param([string]$What = '', [string]$Folder = '')
$ErrorActionPreference = 'Stop'
$work = Join-Path $env:LOCALAPPDATA 'perch-build'
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Perch'
function Check($name) { if ($LASTEXITCODE -ne 0) { throw "$name failed ($LASTEXITCODE)" } }

foreach ($d in 'app', 'dev') {
  robocopy "$PSScriptRoot\$d" "$work\$d" /MIR /XF mute-others.exe /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying $d failed" }
}
Copy-Item "$PSScriptRoot\package.json", "$PSScriptRoot\package-lock.json" $work
Set-Location $work
$lock = 'node_modules\.perch-lock'
if (!(Test-Path $lock) -or (Get-FileHash $lock).Hash -ne (Get-FileHash package-lock.json).Hash) {
  npm ci --no-fund --no-audit; Check 'npm'
  Copy-Item package-lock.json $lock
}
# This compiler is part of Windows.
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize /target:exe /out:app\mute-others.exe dev\MuteOthers.cs; Check 'The mute helper'
if ($What -eq 'run') { npx electron .; exit }
if ($What -eq 'test') { node dev/screens.mjs $Folder; if ($LASTEXITCODE) { exit $LASTEXITCODE }; node dev/stay-test.mjs $Folder; if ($LASTEXITCODE) { exit $LASTEXITCODE }; node dev/overlay-test.mjs $Folder; if ($LASTEXITCODE) { exit $LASTEXITCODE }; node dev/test.mjs $Folder; exit $LASTEXITCODE }

if (Test-Path out) { Remove-Item out -Recurse -Force }
npx electron-packager . Perch --platform=win32 --arch=$(if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }) --out=out --overwrite `
  --icon=app/icon.ico "--ignore=^/dev" "--ignore=^/out" "--ignore=mute-others.exe$" --extra-resource=app/mute-others.exe
Check 'Packaging'
if (Get-Process Perch -ErrorAction SilentlyContinue | Where-Object Path -eq "$dest\Perch.exe") { throw 'Close Perch first, then run this again.' }
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
Copy-Item (Get-ChildItem out -Directory | Select-Object -First 1).FullName $dest -Recurse
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Perch.lnk'))
$link.TargetPath = "$dest\Perch.exe"
$link.Save()
Write-Host "Installed. Open Perch from the Start menu."
