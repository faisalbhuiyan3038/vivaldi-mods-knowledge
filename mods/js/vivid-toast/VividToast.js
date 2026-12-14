// ==UserScript==
// @name         VModToast
// @description  Lightweight toast notification system for VivaldiModpack.
// @version      2026.12.2
// @author       PaRr0tBoY
// ==/UserScript==

(() => {
  "use strict";

  const CONTAINER_ID = "vmod-toast-container";
  const LOG_PREFIX = "[VModToast]";
  const FEATURE_CONFIG = {
    backgroundTabToast: true,
    backgroundTabToastId: "vmod-background-tab-opened",
  };
  const I18N = {
    zh: {
      backgroundTabOpened: "新的后台标签页已打开",
      undo: "撤销",
      dismiss: "关闭",
      copied: "已复制",
    },
    en: {
      backgroundTabOpened: "New background tab opened",
      undo: "Undo",
      dismiss: "Dismiss",
      copied: "Copied",
    },
  };

  const DURATIONS = {
    error: 5000,
    warning: 4000,
    success: 2500,
    info: 2000,
  };

  const ICONS = {
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`,
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  };
  const MAX_SHOWN = 4; // the oldest goes first when more come in
  const CLOSE_ICON = `<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2 2l6 6M8 2L2 8"/></svg>`;

  function getLanguageKey() {
    const lang = globalThis.chrome?.i18n?.getUILanguage?.() || navigator.language || "";
    return String(lang).toLowerCase().startsWith("zh") ? "zh" : "en";
  }

  function t(key) {
    const lang = getLanguageKey();
    return I18N[lang]?.[key] || I18N.zh[key] || key;
  }

  let container = null;
  let _suppressTabToast = false;
  window.addEventListener("vmod-suppress-tab-toast", (e) => {
    _suppressTabToast = e.detail?.suppress === true;
  });
  const timeouts = new Map();

  // Toasts stack at the bottom center of the page area (#webview-container), newest nearest the edge.
  function ensureContainer() {
    const host = document.getElementById("webview-container") || document.body || document.documentElement;
    if (!host) return null;
    if (host.id === "webview-container" && getComputedStyle(host).position === "static") host.style.position = "relative";
    if (!container) {
      container = document.createElement("div");
      container.id = CONTAINER_ID;
      container.setAttribute("role", "status");
      container.setAttribute("aria-live", "polite");
    }
    if (container.parentElement !== host) host.appendChild(container);
    return container;
  }

  function findExisting(id) {
    if (!container) return null;
    const items = container.children;
    for (let i = items.length - 1; i >= 0; i--) {
      const el = items[i];
      if (el._vmodToastId === id && !el._vmodDismissed) return el; // one on its way out is never reused
    }
    return null;
  }

  function reuseToast(el, options) {
    clearTimeout(timeouts.get(el));
    applyToastContent(el, options);
    el.style.animation = "vmod-toast-bounce 0.15s ease";
    el.addEventListener("animationend", () => {
      el.style.animation = "";
    }, { once: true });
    startTimer(el);
  }

  function startTimer(el) {
    const duration = el._vmodDuration;
    timeouts.set(el, setTimeout(() => dismiss(el), duration));
  }

  function dismiss(el) {
    if (!el || el._vmodDismissed) return;
    el._vmodDismissed = true;
    clearTimeout(timeouts.get(el));
    timeouts.delete(el);
    el.style.animation = "vmod-toast-exit 0.18s ease-in forwards";
    // Vivaldi sets animations to 0s for reduced motion and with "Use Animation" off: nothing to wait for.
    if (getComputedStyle(el).animationDuration === "0s") return el.remove();
    el.addEventListener("animationend", () => el.remove(), { once: true });
    // A window that isn't drawn (in the background, minimized) runs no animations, so no animationend.
    setTimeout(() => el.remove(), 400);
  }

  function runAction(action, event, toast) {
    if (typeof action !== "function") return;
    try {
      action(event, toast);
    } catch (err) {
      console.error(`${LOG_PREFIX} toast action failed`, err);
    }
  }

  function makeButtonOption(options) {
    if (options.button) return options.button;
    if (options.undo) {
      return {
        text: options.undoText || "Undo",
        action: options.undo,
      };
    }
    return null;
  }

  function applyToastContent(toast, options) {
    const {
      type = "info",
      title = "",
      message = "",
      description = "",
      descriptionHtml = "",
      messageHtml = "",
      onClick = null,
      tabId = null,
      copyText = null,
    } = options;
    const button = makeButtonOption(options);

    toast.className = `vmod-toast vmod-toast-${type}`;
    if (onClick || tabId || copyText) toast.classList.add("vmod-toast-clickable");
    toast._vmodDuration = options.duration ?? options.timeout ?? DURATIONS[type] ?? DURATIONS.info;
    toast._vmodClickAction = onClick || (tabId ? () => activateTab(tabId, options.windowId) : null);
    toast._vmodCopyText = copyText;

    toast.innerHTML = `
      <div class="vmod-toast-icon">${ICONS[type] || ICONS.info}</div>
      <div class="vmod-toast-body">
        <div class="vmod-toast-line">${title ? `<span class="vmod-toast-title">${escapeHtml(title)}</span>` : ""}<span class="vmod-toast-message">${messageHtml || escapeHtml(message)}</span></div>
        ${description || descriptionHtml ? `<div class="vmod-toast-description">${descriptionHtml || escapeHtml(description)}</div>` : ""}
      </div>
      ${button ? `<button class="vmod-toast-action" type="button">${escapeHtml(button.text || "")}</button>` : ""}
      <button class="vmod-toast-close" type="button" title="${t("dismiss")}" aria-label="${t("dismiss")}">${CLOSE_ICON}</button>
    `;

    toast.querySelector(".vmod-toast-close").addEventListener("click", (e) => {
      e.stopPropagation(); // not a click on the toast: no click action, no copy
      dismiss(toast);
    });

    if (button) {
      toast.querySelector(".vmod-toast-action").addEventListener("click", (e) => {
        e.stopPropagation();
        dismiss(toast);
        runAction(button.action || button.command, e, toast);
      });
    }
  }

  function createToast(message, options = {}) {
    const normalized = {
      ...options,
      message,
    };
    const id = normalized.id || normalized.messageId || `${normalized.module || ""}\n${message}`;

    const existing = findExisting(id);
    if (existing) {
      reuseToast(existing, normalized);
      return existing;
    }

    ensureContainer();

    const toast = document.createElement("div");
    toast._vmodToastId = id;
    applyToastContent(toast, normalized);

    toast.addEventListener("click", (e) => {
      if (e.target.closest(".vmod-toast-action")) return;
      if (toast._vmodCopyText) {
        navigator.clipboard.writeText(toast._vmodCopyText).then(() => {
          const msgEl = toast.querySelector(".vmod-toast-message");
          const orig = msgEl.textContent;
          msgEl.textContent = t("copied");
          setTimeout(() => {
            if (toast.parentNode) msgEl.textContent = orig;
          }, 500);
        });
        return;
      }
      runAction(toast._vmodClickAction, e, toast);
      if (toast._vmodClickAction) dismiss(toast);
    });

    toast.addEventListener("mouseenter", () => {
      clearTimeout(timeouts.get(toast));
    });
    toast.addEventListener("mouseleave", () => {
      if (toast._vmodDismissed) return;
      startTimer(toast);
    });

    container.append(toast);
    const shown = [...container.children].filter(el => !el._vmodDismissed);
    shown.slice(0, Math.max(0, shown.length - MAX_SHOWN)).forEach(dismiss);

    toast.style.animation = "vmod-toast-enter 0.22s cubic-bezier(.2, .8, .2, 1)";

    startTimer(toast);
    return toast;
  }

  function activateTab(tabId, windowId) {
    const api = globalThis.chrome;
    if (!api?.tabs?.update || !tabId) return;
    api.tabs.update(tabId, { active: true }, () => {
      if (api.runtime?.lastError) return;
      if (windowId && api.windows?.update) {
        api.windows.update(windowId, { focused: true }, () => {});
      }
    });
  }

  function removeTab(tabId) {
    const api = globalThis.chrome;
    if (!api?.tabs?.remove || !tabId) return;
    api.tabs.remove(tabId, () => {});
  }

  function showBackgroundTabToast(tab) {
    if (!tab?.id || tab.active) return;
    if (_suppressTabToast) return;
    createToast(t("backgroundTabOpened"), {
      id: FEATURE_CONFIG.backgroundTabToastId,
      module: "Tabs",
      type: "info",
      timeout: 3000,
      tabId: tab.id,
      windowId: tab.windowId,
      undo: () => removeTab(tab.id),
      undoText: t("undo"),
    });
  }

  // Options: Settings → Appearance → Mod Config, panel "Vivid Toast" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  async function initTabNotifications() {
    if (!FEATURE_CONFIG.backgroundTabToast) return;
    if (!(await modSettings({ key: "vividToast", label: "Vivid Toast", hint: "Restart Vivaldi after changing these.", fields: [
      { key: "backgroundTabToast", label: "Background tab toast", type: "boolean", defaultValue: true, help: "A toast when a tab opens in the background, with Undo." },
    ] })).backgroundTabToast) return;
    const api = globalThis.chrome;
    if (!api?.tabs?.onCreated?.addListener) return;
    api.tabs.onCreated.addListener((tab) => {
      showBackgroundTabToast(tab);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // Expose globally
  window.VModToast = {
    show: createToast,
    showBackgroundTab: showBackgroundTabToast,
    activateTab,
    dismiss,
  };

  initTabNotifications();
})();
