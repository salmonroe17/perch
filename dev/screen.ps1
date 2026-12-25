# Used by screen.mjs on Windows.
#   shot x y width height file    top x y (the process id of the window there,
#                                 with a maximised Notepad brought to the front)
param([string]$What, [int]$X, [int]$Y, [int]$W, [int]$H, [string]$File)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct Spot { public int X, Y; }
public static class Screen {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Spot p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr w, uint kind);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
}
'@
[void][Screen]::SetProcessDPIAware()
if ($What -eq 'shot') {
  $picture = New-Object Drawing.Bitmap $W, $H
  [Drawing.Graphics]::FromImage($picture).CopyFromScreen($X, $Y, 0, 0, $picture.Size)
  $picture.Save($File)
  exit
}
$other = Start-Process notepad -WindowStyle Maximized -PassThru
Start-Sleep -Milliseconds 1500
$other.Refresh()
[void][Screen]::SetForegroundWindow($other.MainWindowHandle)
Start-Sleep -Milliseconds 500
$at = New-Object Spot; $at.X = $X; $at.Y = $Y
$found = 0
[void][Screen]::GetWindowThreadProcessId([Screen]::GetAncestor([Screen]::WindowFromPoint($at), 2), [ref]$found)
Stop-Process -Id $other.Id -ErrorAction SilentlyContinue
$found
