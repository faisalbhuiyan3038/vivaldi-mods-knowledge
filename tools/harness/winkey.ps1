# Send a real key press to the Vivaldi window (goes through Vivaldi's native shortcut handling,
# unlike CDP key events). Usage: winkey.ps1 <virtualKeyCode> [modifier vk e.g. 0x11 for Ctrl]
param([Parameter(Mandatory)][int]$Vk, [int]$Mod = 0)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class K {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
"@
# Only the harness's Vivaldi (started with --remote-debugging-port), never your everyday window.
$ids = (Get-CimInstance Win32_Process -Filter "name='vivaldi.exe'" | Where-Object CommandLine -match 'remote-debugging-port').ProcessId
$p = if ($ids) { Get-Process -Id $ids | Where-Object MainWindowTitle | Select-Object -First 1 }
if (-not $p) { throw "no harness Vivaldi window (start one with: node vh.mjs launch)" }
$h = $p.MainWindowHandle
# Windows only lets the foreground thread hand focus over, so borrow its input queue briefly.
$fg = [K]::GetWindowThreadProcessId([K]::GetForegroundWindow(), [IntPtr]::Zero)
$me = [K]::GetCurrentThreadId()
[void][K]::AttachThreadInput($me, $fg, $true); [void][K]::SetForegroundWindow($h); [void][K]::AttachThreadInput($me, $fg, $false)
Start-Sleep -Milliseconds 300
# keybd_event types into whatever window is in front. If Windows refused the focus handoff, that is the
# user's own window (often their everyday Vivaldi), so stop instead of typing into it.
if ([K]::GetForegroundWindow() -ne $h) { throw "focus handoff refused; no key sent (it would have gone to the user's active window)" }
if ($Mod) { [K]::keybd_event([byte]$Mod, 0, 0, [UIntPtr]::Zero) }
[K]::keybd_event([byte]$Vk, 0, 0, [UIntPtr]::Zero); [K]::keybd_event([byte]$Vk, 0, 2, [UIntPtr]::Zero)
if ($Mod) { [K]::keybd_event([byte]$Mod, 0, 2, [UIntPtr]::Zero) }
"sent vk=$Vk mod=$Mod to $($p.MainWindowTitle)"
