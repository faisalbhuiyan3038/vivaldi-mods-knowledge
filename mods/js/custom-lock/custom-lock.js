// custom-lock.js: Browser Lock for Vivaldi  v4.0
// Covers every window with a password screen at start-up. Unlocking one window unlocks them all (BroadcastChannel,
// in memory only); the browser locks again at the next start.
// The password is set in the browser: with none saved yet, the lock screen asks you to create one. Only a salted
// PBKDF2 hash is kept, in chrome.storage.local of Vivaldi's UI, so it survives updates and re-applying the mods.
// With ModCommands installed, "Browser Lock: Change Password" in Quick Commands changes it.

(function () {
  "use strict";

  const KEY = "customLock.secret"; // { salt, hash, iterations }: PBKDF2-SHA-256, base64
  const CHANNEL_NAME = "vivaldi_lock_ram_sync";
  const MAX_FAILS = 5;
  const LOCKOUT_MS = 30000;
  const MIN_LENGTH = 4;
  const ITERATIONS = 310000;

  // ── Password hashing ──
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function derive(password, salt, iterations) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
  }
  async function makeSecret(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: b64(salt), iterations: ITERATIONS, hash: await derive(password, salt, ITERATIONS) };
  }
  const matches = async (password, s) => (await derive(password, unb64(s.salt), s.iterations)) === s.hash;
  const loadSecret = async () => {
    const s = (await chrome.storage.local.get(KEY))[KEY];
    return s && s.salt && s.hash && s.iterations ? s : null;
  };
  const saveSecret = (s) => chrome.storage.local.set({ [KEY]: s });

  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    let locked = true;
    let failCount = 0;
    let lockoutUntil = 0;
    let screen = null; // the card shown: { mode, overlay, close }

    const style = document.createElement("style");
    style.textContent = `
      @keyframes lockFadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
      @keyframes shake { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-3px); } 80% { transform: translateX(3px); } }
      .viv-lock-input:focus { outline: none; border-color: #64b5f6; box-shadow: 0 0 0 2px rgba(100, 181, 246, 0.2); }
    `;
    document.head.appendChild(style);

    const TEXT = {
      unlock: { title: "Secure Browser", sub: "Session Locked", fields: ["Enter Password"], button: "Unlock Session" },
      setup: { title: "Set a password", sub: "Browser Lock asks for it each time Vivaldi starts.",
        fields: ["New password", "Confirm password"], button: "Set password and unlock" },
      change: { title: "Change password", sub: "Browser Lock", fields: ["Current password", "New password", "Confirm new password"],
        button: "Change password", cancel: true },
    };

    // ── The card (one builder for unlocking, first-start setup and changing the password) ──
    function showScreen(mode, root) {
      const t = TEXT[mode];
      const overlay = document.createElement("div");
      overlay.id = "viv-lock-overlay-v3";
      Object.assign(overlay.style, {
        position: "fixed", inset: "0", zIndex: "2147483647", display: "flex", justifyContent: "center",
        alignItems: "center", contain: "strict",
        background: mode === "change" ? "rgba(5, 7, 10, 0.85)" : "linear-gradient(135deg, #05070a 0%, #0b0e14 100%)",
      });
      const card = document.createElement("div");
      Object.assign(card.style, {
        position: "relative", background: "rgba(20, 25, 35, 0.98)", border: "1px solid rgba(255,255,255,0.08)",
        padding: "48px", borderRadius: "12px", boxShadow: "0 20px 60px rgba(0,0,0,0.8)", textAlign: "center",
        minWidth: "320px", maxWidth: "360px", animation: "lockFadeIn 0.3s ease-out forwards",
      });
      card.innerHTML = `
        <div style="margin-bottom:20px; opacity:0.9">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#64b5f6" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <div style="font-family:'Segoe UI', sans-serif; font-size:18px; color:white; margin-bottom:8px; font-weight:600"></div>
        <div style="font-family:'Segoe UI', sans-serif; font-size:13px; color:#ffffff99; margin-bottom:24px"></div>
      `;
      card.children[1].textContent = t.title;
      card.children[2].textContent = t.sub;

      const inputs = t.fields.map((label) => {
        const input = document.createElement("input");
        input.className = "viv-lock-input";
        input.type = "password";
        input.placeholder = label;
        input.setAttribute("aria-label", label);
        Object.assign(input.style, {
          display: "block", width: "100%", boxSizing: "border-box", padding: "10px", borderRadius: "6px",
          border: "1px solid #ffffff22", background: "#00000033", color: "white", marginBottom: "12px",
          fontSize: "14px", fontFamily: "monospace", textAlign: "center",
        });
        card.appendChild(input);
        return input;
      });

      const button = (text, primary) => {
        const b = document.createElement("button");
        b.textContent = text;
        Object.assign(b.style, {
          display: "block", width: "100%", padding: "10px", borderRadius: "6px", marginTop: "4px",
          border: primary ? "none" : "1px solid #ffffff22", background: primary ? "#2563eb" : "transparent",
          color: "white", fontSize: "14px", fontWeight: "600", cursor: "pointer",
        });
        card.appendChild(b);
        return b;
      };
      const ok = button(t.button, true);
      const cancel = t.cancel ? button("Cancel", false) : null;

      const msg = document.createElement("div");
      msg.setAttribute("role", "alert");
      msg.style.cssText = "color:#ff6b6b; margin-top:12px; font-family:sans-serif; font-size:12px; min-height:16px";
      card.appendChild(msg);
      overlay.appendChild(card);

      const fail = (text) => {
        msg.textContent = text;
        card.style.animation = "none";
        void card.offsetHeight; // restart the shake
        card.style.animation = "shake 0.4s";
      };
      const close = () => {
        overlay.style.transition = "opacity 0.25s";
        overlay.style.opacity = "0";
        setTimeout(() => overlay.remove(), 250);
        if (screen && screen.overlay === overlay) screen = null;
      };

      let busy = false;
      const submit = async () => {
        if (busy) return;
        busy = true;
        try { await SUBMIT[mode](inputs.map((i) => i.value), fail, close); } catch (e) {
          console.error("🔒 Lock Mod:", e);
          fail("Something went wrong. Try again.");
        } finally {
          busy = false;
        }
        if (overlay.isConnected) { inputs.forEach((i) => { i.value = ""; }); inputs[0].focus(); }
      };
      ok.onclick = submit;
      if (cancel) cancel.onclick = close;
      inputs.forEach((input, n) => {
        input.onkeydown = (e) => {
          if (e.key === "Escape" && cancel) close();
          if (e.key !== "Enter") return;
          if (n < inputs.length - 1) inputs[n + 1].focus(); else submit();
        };
      });

      root.appendChild(overlay);
      [0, 100, 500].forEach((ms) => setTimeout(() => overlay.isConnected && inputs[0].focus(), ms));
      screen = { mode, overlay, close };
    }

    const checkNew = (pw, again, fail) => {
      if (pw.length < MIN_LENGTH) { fail(`Use at least ${MIN_LENGTH} characters.`); return false; }
      if (pw !== again) { fail("The passwords don't match."); return false; }
      return true;
    };

    const SUBMIT = {
      async unlock([pw], fail) {
        if (Date.now() < lockoutUntil) return fail("Locked out. Please wait.");
        const s = await loadSecret();
        if (!s || await matches(pw, s)) return performUnlock(true);
        failCount++;
        if (failCount >= MAX_FAILS) {
          failCount = 0;
          lockoutUntil = Date.now() + LOCKOUT_MS;
          fail("Too many attempts. Wait 30s.");
        } else {
          fail("Incorrect password");
        }
      },
      async setup([pw, again], fail) {
        if (!checkNew(pw, again, fail)) return;
        await saveSecret(await makeSecret(pw));
        performUnlock(true);
      },
      async change([current, pw, again], fail, close) {
        const s = await loadSecret();
        if (s && !(await matches(current, s))) return fail("The current password is wrong.");
        if (!checkNew(pw, again, fail)) return;
        await saveSecret(await makeSecret(pw));
        close();
        if (window.VModToast && typeof window.VModToast.show === "function") window.VModToast.show("Browser Lock password changed");
      },
    };

    function performUnlock(broadcast) {
      if (!locked) return;
      locked = false;
      if (broadcast) channel.postMessage({ type: "UNLOCK_ALL" });
      if (screen) screen.close();
      removeBlockers();
    }

    channel.onmessage = (e) => {
      if (e.data.type === "UNLOCK_ALL") performUnlock(false);
      if (e.data.type === "CHECK_STATUS" && !locked) channel.postMessage({ type: "I_AM_UNLOCKED" });
      if (e.data.type === "I_AM_UNLOCKED") performUnlock(false);
    };

    // ── Input blocking while locked (F12 / DevTools stay available) ──
    function block(e) {
      if (!locked || (screen && screen.overlay.contains(e.target))) return;
      e.stopPropagation();
      e.preventDefault();
    }
    function keyBlock(e) {
      if (!locked || (screen && screen.overlay.contains(e.target))) return;
      if (e.key === "F12" || (e.ctrlKey && e.shiftKey && e.key === "I")) return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }
    const BLOCKED = ["mousedown", "contextmenu", "wheel", "dragstart"];
    function removeBlockers() {
      window.removeEventListener("keydown", keyBlock, true);
      BLOCKED.forEach((ev) => window.removeEventListener(ev, block, true));
    }

    // ── Lock once Vivaldi's UI exists ──
    const initInterval = setInterval(async () => {
      const root = document.getElementById("browser") || document.getElementById("app");
      if (!root) return;
      clearInterval(initInterval);
      BLOCKED.forEach((ev) => window.addEventListener(ev, block, true));
      window.addEventListener("keydown", keyBlock, true);
      channel.postMessage({ type: "CHECK_STATUS" }); // another window already unlocked?
      let s = null;
      try { s = await loadSecret(); } catch (e) { console.error("🔒 Lock Mod: could not read the password:", e); }
      if (locked) showScreen(s ? "unlock" : "setup", root);
    }, 50);

    // ── Quick Command (needs ModCommands) ──
    (window.ModCommandsQueue ||= []).push({
      id: "browserLockPassword",
      label: "Browser Lock: Change Password",
      run: () => {
        if (locked || screen) return;
        const root = document.getElementById("browser") || document.getElementById("app");
        if (root) showScreen("change", root);
      },
    });
  } catch (err) {
    console.error("🔒 Lock Mod FATAL ERROR:", err);
  }
})();
