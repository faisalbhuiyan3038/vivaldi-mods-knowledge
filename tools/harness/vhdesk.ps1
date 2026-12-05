# Win32 helpers for the harness's hidden desktop (a separate, never-shown Windows desktop: no window,
# no taskbar icon, and nothing started there can take focus from the person at the keyboard).
#   vhdesk.ps1 -Launch -Exe <path> -ArgLine "<args>"   start Exe on the hidden desktop, print its PID
#   vhdesk.ps1 -Title                                   print "pid<TAB>title" of each titled window on it
#   vhdesk.ps1 -Park -ProcessId <pid>                   move that process's windows on the normal desktop off every monitor
param([switch]$Launch, [switch]$Title, [switch]$Park, [int]$ProcessId, [string]$Exe, [string]$ArgLine = '', [string]$Desktop = 'vh-hidden')
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class D {
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sa);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr OpenDesktop(string name, int flags, bool inherit, uint access);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool GetUserObjectSecurity(IntPtr h, ref uint info, byte[] sd, uint len, out uint need);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetUserObjectSecurity(IntPtr h, ref uint info, byte[] sd);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumDesktopWindows(IntPtr d, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct SI {
    public int cb; public string reserved, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] public struct PI { public IntPtr proc, thread; public int pid, tid; }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref SI si, out PI pi);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll")] public static extern uint WaitForInputIdle(IntPtr h, uint ms);
  public const uint ALL = 0x01FF; // DESKTOP_ALL_ACCESS
  // Done in C#: PowerShell's own calls overwrite the Win32 last-error before script code can read it.
  public static int Start(string desktop, string cmdLine) {
    IntPtr d = CreateDesktop(desktop, IntPtr.Zero, IntPtr.Zero, 0, ALL | 0x10000000, IntPtr.Zero);
    if (d == IntPtr.Zero) throw new Exception("CreateDesktop failed: " + Marshal.GetLastWin32Error());
    // A new desktop gets the creator's default DACL, which Chromium's sandboxed child processes can't use
    // (the browser then dies on a CHECK). Give it the same DACL and integrity label as the normal desktop.
    IntPtr def = OpenDesktop("Default", 0, false, 0x00020000 /*READ_CONTROL*/);
    if (def == IntPtr.Zero) throw new Exception("OpenDesktop(Default) failed: " + Marshal.GetLastWin32Error());
    uint info = 0x4 | 0x10, need; // DACL | LABEL
    GetUserObjectSecurity(def, ref info, null, 0, out need);
    var sd = new byte[need];
    if (!GetUserObjectSecurity(def, ref info, sd, need, out need)) throw new Exception("GetUserObjectSecurity failed: " + Marshal.GetLastWin32Error());
    CloseDesktop(def);
    if (!SetUserObjectSecurity(d, ref info, sd)) throw new Exception("SetUserObjectSecurity failed: " + Marshal.GetLastWin32Error());
    var si = new SI(); si.cb = Marshal.SizeOf(si); si.desktop = "WinSta0\\" + desktop;
    PI pi;
    if (!CreateProcess(null, new StringBuilder(cmdLine), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref si, out pi))
      throw new Exception("CreateProcess failed: " + Marshal.GetLastWin32Error());
    // Our desktop handle closes when this script exits, and an empty desktop is destroyed with it. Hold it
    // until the new process has its own GUI thread on the desktop (first input idle), or it dies at startup.
    WaitForInputIdle(pi.proc, 15000);
    CloseHandle(pi.proc); CloseHandle(pi.thread);
    return pi.pid;
  }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  // Chromium (and chrome.windows) refuse bounds mostly off-screen, so move the top-level windows directly.
  public static int Park(int pid) {
    int n = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) { SetWindowPos(h, IntPtr.Zero, -32000, -32000, 0, 0, 0x0001 | 0x0004 | 0x0010); n++; } // NOSIZE|NOZORDER|NOACTIVATE
      return true; }, IntPtr.Zero);
    return n;
  }
  public static string Titles(string name) {
    IntPtr d = OpenDesktop(name, 0, false, ALL); if (d == IntPtr.Zero) return "";
    var sb = new StringBuilder();
    EnumDesktopWindows(d, (h, l) => { var t = new StringBuilder(512); GetWindowText(h, t, 512); uint pid;
      GetWindowThreadProcessId(h, out pid); if (IsWindowVisible(h) && t.Length > 0) sb.Append(pid + "\t" + t + "\n"); return true; }, IntPtr.Zero);
    CloseDesktop(d); return sb.ToString();
  }
}
"@
if ($Launch) {
  # The desktop outlives this script as long as something runs on it.
  [D]::Start($Desktop, "`"$Exe`" $ArgLine")
} elseif ($Title) { [D]::Titles($Desktop).TrimEnd() }
elseif ($Park) { [D]::Park($ProcessId) }
else { Get-Content $PSCommandPath -TotalCount 4 | Select-Object -Skip 1 }
