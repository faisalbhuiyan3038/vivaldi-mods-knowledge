# Builds pip-frame.exe from pip-frame.cs with the C# compiler that comes with Windows, starts it, and has it start
# when you sign in. No administrator rights needed.
#   powershell -ExecutionPolicy Bypass -File install.ps1              install or update
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall   remove everything again
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'VivaldiPipFrame'
$exe = Join-Path $dir 'pip-frame.exe'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$name = 'VivaldiPipFrame'

# Ask a running copy to hand its windows back and quit. Never force it: that would crash Vivaldi (see pip-frame.cs).
if (Test-Path $exe) {
  Start-Process $exe -ArgumentList '--stop' -Wait
  $running = Get-Process pip-frame -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
  if ($running -and -not $running.WaitForExit(5000)) { throw 'pip-frame.exe is still running. Close the PiP window and try again.' }
}

if ($Uninstall) {
  if (Get-ItemProperty $run -Name $name -ErrorAction SilentlyContinue) { Remove-ItemProperty $run -Name $name }
  if (Test-Path $exe) { Remove-Item $exe }
  if ((Test-Path $dir) -and -not (Get-ChildItem $dir)) { Remove-Item $dir }
  'Removed. PiP windows have their title bar again.'
  return
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "The C# compiler of .NET Framework 4 is missing: $csc" }
New-Item -ItemType Directory -Force $dir | Out-Null
& $csc /nologo /optimize /target:winexe "/out:$exe" (Join-Path $PSScriptRoot 'pip-frame.cs')
if ($LASTEXITCODE) { throw 'Building pip-frame.exe failed.' }
Set-ItemProperty $run -Name $name -Value "`"$exe`""
Start-Process $exe
"Installed and running: $exe"
'Now turn on "Hide the title bar" in the PiP settings: right-click the PiP button on a video.'