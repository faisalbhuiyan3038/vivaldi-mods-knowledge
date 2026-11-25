# Capture the Vivaldi window including web content (works while occluded). Usage: winshot.ps1 <out.png>
param([Parameter(Mandatory)][string]$Out)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  public struct RECT { public int L, T, R, B; }
}
"@
[void][W]::SetProcessDPIAware()  # real pixel sizes on scaled displays
# Only the harness's Vivaldi (started with --remote-debugging-port), never your everyday window.
$ids = (Get-CimInstance Win32_Process -Filter "name='vivaldi.exe'" | Where-Object CommandLine -match 'remote-debugging-port').ProcessId
$p = if ($ids) { Get-Process -Id $ids | Where-Object MainWindowTitle | Select-Object -First 1 }
if (-not $p) { throw "no harness Vivaldi window (start one with: node vh.mjs launch)" }
if ([W]::IsIconic($p.MainWindowHandle)) { [void][W]::ShowWindow($p.MainWindowHandle, 4); Start-Sleep -Milliseconds 800 }  # 4 = restore without activating
$r = New-Object W+RECT; [void][W]::GetWindowRect($p.MainWindowHandle, [ref]$r)
$bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc(); [void][W]::PrintWindow($p.MainWindowHandle, $dc, 2); $g.ReleaseHdc($dc)  # 2 = PW_RENDERFULLCONTENT
$bmp.Save($Out); $Out
