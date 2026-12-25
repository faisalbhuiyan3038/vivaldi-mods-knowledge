// PiP frame: hides Chromium's title bar on the PiP windows of the Firefox-style PiP mod (Vivaldi, Windows 10/11).
//
// Chromium draws that title bar inside the window, so it can't be switched off. Instead, the PiP window becomes a
// child of a borderless window of ours that is exactly as big as the video area; the title bar lies outside it and
// is clipped away. The video isn't captured or re-encoded: it is still Chromium's own window.
//
// There is no channel between the mod and this program:
//   - the title of the mod's PiP windows starts with MARKER. Windows without it are never touched;
//   - the mod's drag strip and resize edges have ordinary CSS cursors (move, ew-resize, ...). When a press in the
//     PiP window captures the mouse, the cursor on screen says what was pressed, and Windows' own move/size loop
//     takes over;
//   - chrome.windows.update() positions a child window relative to its parent, so after a call the PiP window sits at
//     "requested screen position" inside our window. We move our window there and put the PiP window back.
//
// If this process dies while a PiP window is inside one of ours, Windows destroys both and Vivaldi crashes. So it
// must end by handing the windows back: use --stop, never a forced kill. Errors and Windows shutdown do the same.
//
// Everything is driven by window events; the only timer runs while a new PiP window finds its place. Usage: pip-frame.exe [--stop] [--desktop <name>]
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class PipFrame {
  const string MARKER = "\u2063\u2063\u2063";
  const string CLASS = "VivaldiPipFrame", CONTROL = "VivaldiPipFrameControl";

  sealed class Frame {
    public IntPtr Host, Pip;
    public long Style;              // the PiP window's own style, to put back
    public int L, T, R, B;          // how far the PiP window sticks out of the host on each side
    public double Aspect;           // while resizing
    public readonly List<IntPtr> Hooks = new List<IntPtr>();
  }
  static readonly Dictionary<IntPtr, Frame> byPip = new Dictionary<IntPtr, Frame>(), byHost = new Dictionary<IntPtr, Frame>();
  static readonly WinEventProc onEvent = OnEvent; // kept alive: Windows holds raw pointers to these
  static readonly WndProc wndProc = HostProc;
  static IntPtr control;

  static int Main(string[] args) {
    string desktop = null; bool stop = false;
    for (int i = 0; i < args.Length; i++) {
      if (args[i] == "--stop") stop = true;
      else if (args[i] == "--desktop" && i + 1 < args.Length) desktop = args[++i]; // for tests on a hidden desktop
    }
    SetProcessDpiAwarenessContext(new IntPtr(-4)); // per monitor v2, like Vivaldi
    int code = 0;
    var t = new Thread(() => { code = Run(desktop, stop); });
    t.Start(); t.Join();
    return code;
  }

  static int Run(string desktop, bool stop) {
    if (desktop != null && !SetThreadDesktop(OpenDesktop(desktop, 0, false, 0x01FF))) return 2;
    IntPtr running = FindWindow(CONTROL, null);
    if (stop) { if (running != IntPtr.Zero) PostMessage(running, WM_CLOSE, IntPtr.Zero, IntPtr.Zero); return 0; }
    if (running != IntPtr.Zero) return 0;

    Register(CLASS); Register(CONTROL);
    control = CreateWindowEx(0, CONTROL, "", 0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    if (control == IntPtr.Zero) return 3;
    IntPtr hook = SetWinEventHook(EVENT_SHOW, EVENT_SHOW, IntPtr.Zero, onEvent, 0, 0, 0);
    EnumWindows((h, l) => { Await(h); return true; }, IntPtr.Zero);
    MSG m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref m);
    UnhookWinEvent(hook);
    return 0;
  }

  // ---- finding PiP windows ----

  static bool IsOurPip(IntPtr h) {
    if (GetClass(h) != "Chrome_WidgetWin_1") return false;
    var t = new StringBuilder(MARKER.Length + 1);
    GetWindowText(h, t, t.Capacity);
    if (t.ToString() != MARKER) return false;
    if (!IsWindowVisible(h) || GetParentOrOwner(h) != IntPtr.Zero) return false;
    // Only a PiP window is always on top without a maximize button; a normal window whose page has the title isn't.
    if ((Get(h, GWL_EXSTYLE) & WS_EX_TOPMOST) == 0 || (Get(h, GWL_STYLE) & WS_MAXIMIZEBOX) != 0) return false;
    uint pid; GetWindowThreadProcessId(h, out pid);
    IntPtr p = OpenProcess(0x1000, false, pid);
    if (p == IntPtr.Zero) return false;
    var path = new StringBuilder(1024); int n = path.Capacity;
    bool ok = QueryFullProcessImageName(p, 0, path, ref n);
    CloseHandle(p);
    return ok && path.ToString().EndsWith("\\vivaldi.exe", StringComparison.OrdinalIgnoreCase);
  }

  static IntPtr GetParentOrOwner(IntPtr h) { return GetWindow(h, 4); }

  // The web content's window inside the PiP window: everything around it is title bar and border.
  static bool Measure(IntPtr pip, out int l, out int t, out int r, out int b) {
    l = t = r = b = 0;
    IntPtr c = FindWindowEx(pip, IntPtr.Zero, "Chrome_RenderWidgetHostHWND", null);
    RECT w, k;
    if (c == IntPtr.Zero || !GetWindowRect(pip, out w) || !GetWindowRect(c, out k)) return false;
    // One pixel more on top: the content starts on a fraction of a pixel there, which shows as a dark line.
    l = k.left - w.left; t = k.top - w.top + 1;
    // The content's window is rounded up past the client area, so right and bottom come from the client area.
    RECT cl; GetClientRect(pip, out cl); var o = new POINT(); ClientToScreen(pip, ref o);
    r = w.right - (o.x + cl.right); b = w.bottom - (o.y + cl.bottom);
    int unit = (int)GetDpiForWindow(pip);
    return l >= 0 && r >= 0 && b >= 0 && l < unit / 4 && r < unit / 4 && b < unit / 4 && t > unit / 8 && t < unit;
  }

  // ---- wrapping ----

  // The mod moves a new PiP window to where the last one was. Wait until it has stayed put for a moment.
  // (Its title has the marker only at first, so that is checked here and not again when wrapping.)
  static readonly Dictionary<IntPtr, RECT> waiting = new Dictionary<IntPtr, RECT>();
  static void Await(IntPtr pip) {
    if (waiting.ContainsKey(pip) || byPip.ContainsKey(pip) || !IsOurPip(pip)) return;
    waiting[pip] = new RECT();
    SetTimer(control, pip, 200, IntPtr.Zero);
  }
  static void Settle(IntPtr pip) {
    RECT now, old = waiting[pip];
    bool alive = GetWindowRect(pip, out now);
    if (alive && !now.Equals(old)) { waiting[pip] = now; return; }
    KillTimer(control, pip); waiting.Remove(pip);
    if (alive) Wrap(pip);
  }
  static void Wrap(IntPtr pip) {
    int l, t, r, b; RECT w;
    // Not built the way we know (a Vivaldi update?): leave it alone, title bar and all.
    if (!Measure(pip, out l, out t, out r, out b) || !GetWindowRect(pip, out w)) return;
    var f = new Frame { Pip = pip, Style = Get(pip, GWL_STYLE), L = l, T = t, R = r, B = b };
    f.Host = CreateWindowEx(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, CLASS, "Picture-in-picture", WS_POPUP | WS_THICKFRAME | WS_CLIPCHILDREN,
      w.left + l, w.top + t, w.right - w.left - l - r, w.bottom - w.top - t - b, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    if (f.Host == IntPtr.Zero) return;
    int round = 2; DwmSetWindowAttribute(f.Host, 33, ref round, 4); // Windows 11 rounded corners
    bool active = GetForegroundWindow() == pip;

    byPip[pip] = f; byHost[f.Host] = f;
    Set(pip, GWL_STYLE, (f.Style & ~(WS_POPUP | WS_CAPTION | WS_THICKFRAME)) | WS_CHILD);
    if (SetParent(pip, f.Host) == IntPtr.Zero) {
      Set(pip, GWL_STYLE, f.Style);
      Forget(f); DestroyWindow(f.Host);
      return;
    }
    SetWindowPos(pip, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    if (Measure(pip, out l, out t, out r, out b)) { f.L = l; f.T = t; f.R = r; f.B = b; } // the border got thinner
    Fit(f);
    SetWindowPos(f.Host, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED);
    if (active) SetForegroundWindow(f.Host);

    uint pid, tid = GetWindowThreadProcessId(pip, out pid);
    foreach (uint e in new[] { EVENT_LOCATIONCHANGE, EVENT_CAPTURESTART, EVENT_DESTROY })
      f.Hooks.Add(SetWinEventHook(e, e, IntPtr.Zero, onEvent, pid, tid, 0));
  }

  // Put the PiP window where only its content shows through the host.
  static void Fit(Frame f) {
    RECT c; GetClientRect(f.Host, out c);
    SetWindowPos(f.Pip, IntPtr.Zero, -f.L, -f.T, c.right + f.L + f.R, c.bottom + f.T + f.B, SWP_NOZORDER | SWP_NOACTIVATE);
  }

  // The title bar has another height on a monitor with another scale. One pixel is only rounding.
  static void Remeasure(Frame f) {
    int l, t, r, b;
    if (!Measure(f.Pip, out l, out t, out r, out b)) return;
    if (Math.Abs(l - f.L) < 2 && Math.Abs(t - f.T) < 2 && Math.Abs(r - f.R) < 2 && Math.Abs(b - f.B) < 2) return;
    f.L = l; f.T = t; f.R = r; f.B = b;
    Fit(f);
  }

  // Chromium isn't told when only its parent moves; a one pixel nudge makes it (and the mod) see the new position.
  static void Announce(Frame f) {
    SetWindowPos(f.Pip, IntPtr.Zero, -f.L + 1, -f.T, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    SetWindowPos(f.Pip, IntPtr.Zero, -f.L, -f.T, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
  }

  static void Forget(Frame f) {
    byPip.Remove(f.Pip); byHost.Remove(f.Host);
    foreach (IntPtr h in f.Hooks) UnhookWinEvent(h);
    f.Hooks.Clear();
  }

  static void UnwrapAll() { foreach (Frame f in new List<Frame>(byPip.Values)) Unwrap(f); }

  // Give the PiP window back as it was.
  static void Unwrap(Frame f) {
    RECT w; bool ok = GetWindowRect(f.Pip, out w);
    Forget(f);
    if (ok) {
      ShowWindow(f.Host, 0);
      SetParent(f.Pip, IntPtr.Zero);
      Set(f.Pip, GWL_STYLE, f.Style);
      SetWindowPos(f.Pip, new IntPtr(-1), w.left, w.top, w.right - w.left, w.bottom - w.top, SWP_NOACTIVATE | SWP_FRAMECHANGED);
    }
    DestroyWindow(f.Host);
  }

  // ---- events from the PiP window ----

  static void OnEvent(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time) {
    try { HandleEvent(ev, h, obj, child); } catch (Exception) { UnwrapAll(); }
  }
  static void HandleEvent(uint ev, IntPtr h, int obj, int child) {
    if (h == IntPtr.Zero || obj != 0 || child != 0) return;
    if (ev == EVENT_SHOW) { Await(h); return; }
    Frame f;
    if (ev == EVENT_CAPTURESTART) {
      foreach (Frame x in byPip.Values) if (x.Pip == h || IsChild(x.Pip, h)) { StartDrag(x); return; }
      return;
    }
    if (!byPip.TryGetValue(h, out f)) {
      if (ev == EVENT_LOCATIONCHANGE && byPip.TryGetValue(GetAncestor(h, 1), out f)) Remeasure(f);
      return;
    }
    if (ev == EVENT_DESTROY) { Forget(f); DestroyWindow(f.Host); return; }
    Follow(f);
  }

  // chrome.windows.update() moved or resized the PiP window: do that to the host instead.
  static void Follow(Frame f) {
    RECT p, c;
    if (!GetWindowRect(f.Pip, out p) || !GetClientRect(f.Host, out c)) return;
    var at = new POINT { x = p.left, y = p.top }; ScreenToClient(f.Host, ref at);
    int w = p.right - p.left, h = p.bottom - p.top;
    if (at.x == -f.L && at.y == -f.T && w == c.right + f.L + f.R && h == c.bottom + f.T + f.B) return;
    bool moved = at.x != -f.L || at.y != -f.T;
    SetWindowPos(f.Host, IntPtr.Zero, at.x + f.L, at.y + f.T, w - f.L - f.R, h - f.T - f.B,
      SWP_NOZORDER | SWP_NOACTIVATE | (moved ? 0 : SWP_NOMOVE));
    Fit(f);
  }

  static void StartDrag(Frame f) {
    var ci = new CURSORINFO(); ci.size = Marshal.SizeOf(ci);
    if (!GetCursorInfo(ref ci) || ci.cursor == IntPtr.Zero) return;
    int ht = 0;
    POINT p = ci.at; RECT r; GetWindowRect(f.Host, out r);
    bool left = p.x < (r.left + r.right) / 2, top = p.y < (r.top + r.bottom) / 2;
    if (ci.cursor == LoadCursor(IntPtr.Zero, IDC_SIZEALL)) ht = 2;                                 // HTCAPTION
    else if (ci.cursor == LoadCursor(IntPtr.Zero, IDC_SIZEWE)) ht = left ? 10 : 11;                // HTLEFT, HTRIGHT
    else if (ci.cursor == LoadCursor(IntPtr.Zero, IDC_SIZENS)) ht = top ? 12 : 15;                 // HTTOP, HTBOTTOM
    else if (ci.cursor == LoadCursor(IntPtr.Zero, IDC_SIZENWSE)) ht = top ? 13 : 17;               // HTTOPLEFT, HTBOTTOMRIGHT
    else if (ci.cursor == LoadCursor(IntPtr.Zero, IDC_SIZENESW)) ht = top ? 14 : 16;               // HTTOPRIGHT, HTBOTTOMLEFT
    if (ht == 0) return;
    f.Aspect = (double)(r.right - r.left) / Math.Max(1, r.bottom - r.top);
    // Our window and the PiP window share an input queue (parent and child), so we can take the mouse over.
    ReleaseCapture();
    PostMessage(f.Host, WM_NCLBUTTONDOWN, new IntPtr(ht), Pack(p.x, p.y));
  }

  // ---- the host window ----

  static IntPtr HostProc(IntPtr h, uint msg, IntPtr wp, IntPtr lp) {
    try { return HandleMessage(h, msg, wp, lp); } catch (Exception) { UnwrapAll(); return DefWindowProc(h, msg, wp, lp); }
  }
  static IntPtr HandleMessage(IntPtr h, uint msg, IntPtr wp, IntPtr lp) {
    if (h == control) {
      if (msg == WM_CLOSE) { UnwrapAll(); PostQuitMessage(0); return IntPtr.Zero; }
      if (msg == WM_ENDSESSION) { if (wp != IntPtr.Zero) UnwrapAll(); return IntPtr.Zero; } // Windows is shutting down
      if (msg == WM_TIMER) { if (waiting.ContainsKey(wp)) Settle(wp); return IntPtr.Zero; }
      return DefWindowProc(h, msg, wp, lp);
    }
    Frame f;
    if (msg == WM_NCCALCSIZE && wp != IntPtr.Zero) return IntPtr.Zero; // no border: the client area is the whole window
    if (!byHost.TryGetValue(h, out f)) return DefWindowProc(h, msg, wp, lp);
    switch (msg) {
      case WM_SIZE: Fit(f); return IntPtr.Zero;
      case WM_EXITSIZEMOVE: Announce(f); return IntPtr.Zero;
      case WM_SETFOCUS: SetFocus(f.Pip); return IntPtr.Zero;
      case WM_CLOSE: PostMessage(f.Pip, WM_CLOSE, IntPtr.Zero, IntPtr.Zero); return IntPtr.Zero; // Alt+F4
      case WM_ERASEBKGND: return new IntPtr(1);
      case WM_PARENTNOTIFY:
        if (((int)wp.ToInt64() & 0xFFFF) == WM_DESTROY && lp == f.Pip) { Forget(f); DestroyWindow(h); }
        return IntPtr.Zero;
      case WM_GETMINMAXINFO: {
        IntPtr res = DefWindowProc(h, msg, wp, lp);
        var mm = (MINMAXINFO)Marshal.PtrToStructure(lp, typeof(MINMAXINFO));
        int dpi = (int)GetDpiForWindow(h);
        mm.minTrack = new POINT { x = 200 * dpi / 96, y = 100 * dpi / 96 };
        Marshal.StructureToPtr(mm, lp, false);
        return res;
      }
      case WM_SIZING: { // keep the video's shape while dragging an edge
        var r = (RECT)Marshal.PtrToStructure(lp, typeof(RECT));
        int edge = (int)wp.ToInt64(); // 1 left, 2 right, 3 top, 4 top left, 5 top right, 6 bottom, 7 bottom left, 8 bottom right
        if (edge == 3 || edge == 6) r.right = r.left + (int)Math.Round((r.bottom - r.top) * f.Aspect);
        else {
          int height = (int)Math.Round((r.right - r.left) / f.Aspect);
          if (edge == 4 || edge == 5) r.top = r.bottom - height; else r.bottom = r.top + height;
        }
        Marshal.StructureToPtr(r, lp, false);
        return new IntPtr(1);
      }
    }
    return DefWindowProc(h, msg, wp, lp);
  }

  // ---- Win32 ----

  static void Register(string name) {
    var c = new WNDCLASSEX { proc = wndProc, name = name, cursor = LoadCursor(IntPtr.Zero, 32512) };
    c.size = Marshal.SizeOf(c);
    RegisterClassEx(ref c);
  }
  static string GetClass(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
  static long Get(IntPtr h, int i) { return GetWindowLongPtr(h, i).ToInt64(); }
  static void Set(IntPtr h, int i, long v) { SetWindowLongPtr(h, i, new IntPtr(v)); }
  static IntPtr Pack(int x, int y) { return new IntPtr((int)(((uint)(ushort)y << 16) | (ushort)x)); }

  const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
  const long WS_POPUP = 0x80000000L, WS_CHILD = 0x40000000L, WS_CAPTION = 0xC00000L, WS_THICKFRAME = 0x40000L, WS_MAXIMIZEBOX = 0x10000L,
    WS_CLIPCHILDREN = 0x2000000L, WS_EX_TOPMOST = 8, WS_EX_TOOLWINDOW = 0x80;
  const uint SWP_NOSIZE = 1, SWP_NOMOVE = 2, SWP_NOZORDER = 4, SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_SHOWWINDOW = 0x40;
  const uint EVENT_CAPTURESTART = 0x0008, EVENT_DESTROY = 0x8001, EVENT_LOCATIONCHANGE = 0x800B, EVENT_SHOW = 0x8002;
  const uint WM_DESTROY = 0x02, WM_SIZE = 0x05, WM_SETFOCUS = 0x07, WM_CLOSE = 0x10, WM_ERASEBKGND = 0x14, WM_ENDSESSION = 0x16, WM_GETMINMAXINFO = 0x24,
    WM_NCCALCSIZE = 0x83, WM_NCLBUTTONDOWN = 0xA1, WM_TIMER = 0x113, WM_PARENTNOTIFY = 0x210, WM_SIZING = 0x214, WM_EXITSIZEMOVE = 0x232;
  const int IDC_SIZENWSE = 32642, IDC_SIZENESW = 32643, IDC_SIZEWE = 32644, IDC_SIZENS = 32645, IDC_SIZEALL = 32646;

  delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
  delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public POINT p; }
  [StructLayout(LayoutKind.Sequential)] struct MINMAXINFO { public POINT reserved, maxSize, maxPos, minTrack, maxTrack; }
  [StructLayout(LayoutKind.Sequential)] struct CURSORINFO { public int size, flags; public IntPtr cursor; public POINT at; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASSEX {
    public int size, style; public WndProc proc; public int clsExtra, wndExtra; public IntPtr instance, icon, cursor, brush;
    public string menu, name; public IntPtr iconSm;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(long ex, string cls, string title, long style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
  [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern void PostQuitMessage(int c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsChild(IntPtr parent, IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint kind); // 1: parent
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr h, IntPtr parent);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int c, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr cb);
  [DllImport("user32.dll")] static extern bool KillTimer(IntPtr h, IntPtr id);
  [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO c);
  [DllImport("user32.dll", EntryPoint = "LoadCursorW")] static extern IntPtr LoadCursor(IntPtr inst, int id);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc cb, uint pid, uint tid, uint flags);
  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr OpenDesktop(string n, int f, bool i, uint a);
  [DllImport("user32.dll")] static extern bool SetThreadDesktop(IntPtr d);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int f, StringBuilder s, ref int n);
}
