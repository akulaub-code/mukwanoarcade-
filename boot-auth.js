// Runs in <head> before first paint. If this browser looks signed in, hide the
// landing page and show the branded loader until app.js opens the right view.
// Same-origin file so the Content-Security-Policy does not need 'unsafe-inline'.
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
