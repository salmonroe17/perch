# Checks the Windows mute helper with a real sound: another app is muted, Perch's
# own program is not, a late starter is caught, and closing the helper undoes it.
param([string]$Helper)
$ErrorActionPreference = 'Stop'
$tone = Join-Path $env:TEMP 'perch-tone.wav'
$rate = 44100; $n = $rate * 40
$out = New-Object IO.BinaryWriter ([IO.File]::Create($tone))
$out.Write([Text.Encoding]::ASCII.GetBytes('RIFF')); $out.Write([int](36 + $n * 2)); $out.Write([Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
$out.Write([int]16); $out.Write([int16]1); $out.Write([int16]1); $out.Write([int]$rate); $out.Write([int]($rate * 2)); $out.Write([int16]2); $out.Write([int16]16)
$out.Write([Text.Encoding]::ASCII.GetBytes('data')); $out.Write([int]($n * 2))
$bytes = New-Object byte[] ($n * 2)
for ($i = 0; $i -lt $bytes.Length; $i += 2) { $bytes[$i + 1] = if (($i / 100) % 2 -lt 1) { 8 } else { 248 } }
$out.Write($bytes); $out.Close()
$play = "(New-Object Media.SoundPlayer '$tone').PlaySync()"
# "Perch" here is a copy of another program, as the helper goes by program file.
$own = Start-Process pwsh -ArgumentList '-NoProfile', '-Command', $play -PassThru -WindowStyle Hidden
$other = Start-Process powershell -ArgumentList '-NoProfile', '-Command', $play -PassThru -WindowStyle Hidden
function State($p) { $l = & $Helper list | Where-Object { $_ -match "^$($p.Id) " }; if ($l) { ($l -split ' ')[1] } else { 'none' } }
function Expect($p, $want, $what) {
  for ($i = 0; $i -lt 40; $i++) { if ((State $p) -eq $want) { Write-Host "ok  $what"; return }; Start-Sleep -Milliseconds 250 }
  & $Helper list; throw "FAILED: $what (it is $(State $p))"
}
try {
  Expect $own 'audible' 'the stand-in for Perch is playing'
  Expect $other 'audible' 'another app is playing'
  $info = New-Object Diagnostics.ProcessStartInfo $Helper, $own.Id
  $info.UseShellExecute = $false; $info.RedirectStandardInput = $true; $info.RedirectStandardOutput = $true
  $mute = [Diagnostics.Process]::Start($info)
  if ($mute.StandardOutput.ReadLine() -ne 'ready') { throw 'the helper did not start' }
  Expect $other 'muted' 'the other app is muted'
  Expect $own 'audible' 'Perch is still heard'
  $late = Start-Process powershell -ArgumentList '-NoProfile', '-Command', $play -PassThru -WindowStyle Hidden
  Expect $late 'muted' 'an app that starts later is muted too'
  $mute.StandardInput.Close()
  if (!$mute.WaitForExit(5000)) { throw 'the helper did not stop' }
  Expect $other 'audible' 'the other app is heard again'
  Expect $late 'audible' 'so is the late one'
} finally { $own, $other, $late, $mute | Where-Object { $_ } | Stop-Process -ErrorAction SilentlyContinue }
