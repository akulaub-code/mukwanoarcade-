// Appearance first, then signed-in boot. Both run in <head> before first paint.
// Same-origin file so the Content-Security-Policy does not need 'unsafe-inline'.
(function () {
  var root = document.documentElement;
  var MODE_KEY = "mk-appearance";
  var ACCENT_KEY = "mk-theme";
  var WALL_KEY = "mk-wallpaper";
  var HARK_KEY = "hark-theme";
  var MODES = { auto: 1, light: 1, dark: 1, midnight: 1 };
  var ACCENTS = { classic: 1, sunset: 1, victoria: 1 };
  var WALLS = { dots: 1, waves: 1, tint: 1, plain: 1 };
  var THEME_COLOR = {
    classic: { light: "#8e1b2b", dark: "#1d1d1f", midnight: "#000000" },
    sunset: { light: "#b84318", dark: "#1a120e", midnight: "#000000" },
    victoria: { light: "#0f5c63", dark: "#0e1616", midnight: "#000000" }
  };
  var mq = window.matchMedia("(prefers-color-scheme: dark)");

  function read(key, allowed, fallback) {
    try {
      var v = localStorage.getItem(key);
      if (v && allowed[v]) return v;
    } catch (_) {}
    return fallback;
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (_) {}
  }

  function prefs() {
    var mode = read(MODE_KEY, MODES, "");
    if (!mode) {
      var hark = "";
      try { hark = localStorage.getItem(HARK_KEY) || ""; } catch (_) {}
      mode = hark === "light" || hark === "dark" ? hark : "auto";
    }
    return {
      mode: mode,
      accent: read(ACCENT_KEY, ACCENTS, "classic"),
      wall: read(WALL_KEY, WALLS, "plain")
    };
  }

  function resolved(mode) {
    if (mode === "light" || mode === "dark" || mode === "midnight") return mode;
    return mq.matches ? "dark" : "light";
  }

  function applyThemeColor(mode, accent) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    var look = resolved(mode);
    var row = THEME_COLOR[accent] || THEME_COLOR.classic;
    meta.setAttribute("content", row[look] || row.light);
  }

  function apply() {
    var p = prefs();
    var look = resolved(p.mode);
    root.setAttribute("data-mode", p.mode);
    root.setAttribute("data-accent", p.accent);
    root.setAttribute("data-wall", p.wall);
    if (p.mode === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", look === "light" ? "light" : "dark");
    applyThemeColor(p.mode, p.accent);
    syncPanel(p);
    return p;
  }

  function persist(next) {
    var p = prefs();
    if (next.mode && MODES[next.mode]) p.mode = next.mode;
    if (next.accent && ACCENTS[next.accent]) p.accent = next.accent;
    if (next.wall && WALLS[next.wall]) p.wall = next.wall;
    write(MODE_KEY, p.mode);
    write(ACCENT_KEY, p.accent);
    write(WALL_KEY, p.wall);
    try {
      if (p.mode === "auto") localStorage.removeItem(HARK_KEY);
      else localStorage.setItem(HARK_KEY, p.mode === "light" ? "light" : "dark");
    } catch (_) {}
    apply();
    return p;
  }

  function press(group, attr, value) {
    if (!group) return;
    group.querySelectorAll("[" + attr + "]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute(attr) === value ? "true" : "false");
    });
  }

  function syncPanel(p) {
    p = p || prefs();
    press(document.getElementById("appear-modes"), "data-appear", p.mode);
    press(document.getElementById("appear-accents"), "data-accent", p.accent);
    press(document.getElementById("appear-walls"), "data-wall", p.wall);
  }

  function wire() {
    var panel = document.getElementById("appearance");
    if (!panel || panel.dataset.bound) {
      apply();
      return;
    }
    panel.dataset.bound = "1";
    panel.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-appear], [data-accent], [data-wall]");
      if (!btn || !panel.contains(btn)) return;
      if (btn.hasAttribute("data-appear")) persist({ mode: btn.getAttribute("data-appear") });
      else if (btn.hasAttribute("data-accent")) persist({ accent: btn.getAttribute("data-accent") });
      else persist({ wall: btn.getAttribute("data-wall") });
    });
    apply();
  }

  window.MK_APPEARANCE = { apply: apply, persist: persist, prefs: prefs, resolved: resolved };

  apply();
  if (mq.addEventListener) mq.addEventListener("change", function () { if (prefs().mode === "auto") apply(); });
  else if (mq.addListener) mq.addListener(function () { if (prefs().mode === "auto") apply(); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();

// Runs in <head> before first paint. If this browser looks signed in, hide the
// landing page and show the branded loader until app.js opens the right view.
(function () {
  var root = document.documentElement;
  var WATCH_MS = window.MK_BOOT_MS || 20000;
  var SLOW_MS = window.MK_BOOT_SLOW_MS || 1500;

  function liveApp() {
    var c = window.MUKWANO_CONFIG;
    return !!(c && c.SUPABASE_URL && c.SUPABASE_ANON_KEY);
  }

  function authErrorInUrl() {
    var q = location.search + "&" + String(location.hash || "").replace(/^#/, "");
    return /(?:^|[?&])error(?:_description)?=/.test(q);
  }

  function returningFromGoogle() {
    var q = location.search || "";
    var h = location.hash || "";
    return /(?:^|[?&])code=/.test(q) || /(?:^|[?#&])access_token=/.test(h) || /(?:^|[?&])access_token=/.test(q);
  }

  function sessionLooksStored(raw) {
    if (!raw || raw === "null") return false;
    try {
      var s = JSON.parse(raw);
      if (!s || typeof s !== "object") return false;
      if (s.access_token || s.refresh_token) return true;
      var cur = s.currentSession;
      return !!(cur && (cur.access_token || cur.refresh_token));
    } catch (_) {
      return false;
    }
  }

  function hasStoredSession() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf("sb-") !== 0) continue;
        if (k.indexOf("auth-token") === -1 || k.indexOf("code-verifier") !== -1) continue;
        if (sessionLooksStored(localStorage.getItem(k))) return true;
      }
    } catch (_) {}
    return false;
  }

  function setMsg(text) {
    var visible = document.getElementById("boot-msg");
    var status = document.getElementById("boot-status");
    if (visible) visible.textContent = text;
    if (status) status.textContent = text;
  }

  function showFail(text) {
    if (!root.classList.contains("mk-boot") || window.MK_BOOT.doneCalled) return;
    root.classList.add("mk-boot-fail");
    setMsg(text || "Still opening your account.");
    var boot = document.getElementById("v-boot");
    var fail = document.getElementById("boot-fail");
    if (boot) boot.setAttribute("aria-busy", "false");
    if (fail) fail.hidden = false;
  }

  function bindFailActions() {
    var retry = document.getElementById("boot-retry");
    var welcome = document.getElementById("boot-welcome");
    if (retry && !retry.dataset.bound) {
      retry.dataset.bound = "1";
      retry.onclick = function () { location.reload(); };
    }
    if (welcome && !welcome.dataset.bound) {
      welcome.dataset.bound = "1";
      welcome.onclick = function () { window.MK_BOOT.done(); };
    }
  }

  window.MK_BOOT = {
    pending: false,
    doneCalled: false,
    done: function () {
      this.doneCalled = true;
      this.pending = false;
      root.classList.remove("mk-boot", "mk-boot-fail", "mk-boot-slow");
      var boot = document.getElementById("v-boot");
      if (boot) boot.setAttribute("aria-busy", "false");
    },
    fail: function (text) {
      bindFailActions();
      showFail(text);
    }
  };

  if (!liveApp() || authErrorInUrl()) return;
  if (!returningFromGoogle() && !hasStoredSession()) return;

  root.classList.add("mk-boot");
  window.MK_BOOT.pending = true;

  setTimeout(function () {
    if (window.MK_BOOT.pending && root.classList.contains("mk-boot") && !root.classList.contains("mk-boot-fail")) {
      root.classList.add("mk-boot-slow");
    }
  }, SLOW_MS);

  function arm() {
    bindFailActions();
    setTimeout(function () {
      if (window.MK_BOOT.pending && root.classList.contains("mk-boot")) {
        window.MK_BOOT.fail("This is taking longer than usual.");
      }
    }, WATCH_MS);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm);
  else arm();
})();
