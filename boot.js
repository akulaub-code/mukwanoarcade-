// Picks the live app (Supabase keys set in config.js) or the offline demo.
// Kept in its own file so the Content-Security-Policy never needs 'unsafe-inline' for scripts.
(function () {
  var c = window.MUKWANO_CONFIG;
  var live = c && c.SUPABASE_URL && c.SUPABASE_ANON_KEY;
  if (!live && window.MK_BOOT) window.MK_BOOT.done();
  var s = document.createElement("script");
  s.src = live ? "app.js" : "demo.js";
  if (live) s.type = "module";
  s.onerror = function () {
    if (window.MK_BOOT && window.MK_BOOT.pending) window.MK_BOOT.fail("Couldn't load the app.");
  };
  document.body.appendChild(s);

  // Cloudflare Web Analytics: anonymous page counts, no cookies. Only when a token is set in config.js.
  var tok = c && typeof c.CF_ANALYTICS_TOKEN === "string" ? c.CF_ANALYTICS_TOKEN.trim() : "";
  if (tok && /^[A-Za-z0-9]+$/.test(tok)) {
    var a = document.createElement("script");
    a.defer = true;
    a.src = "https://static.cloudflareinsights.com/beacon.min.js";
    a.setAttribute("data-cf-beacon", JSON.stringify({ token: tok }));
    document.body.appendChild(a);
  }

  // Weak network: show a banner while the phone is offline.
  var bar = document.getElementById("offline");
  function net() { if (bar) bar.hidden = navigator.onLine !== false; }
  window.addEventListener("online", net);
  window.addEventListener("offline", net);
  net();

  // Installable app (adds Mukwano to the phone's home screen, no Play Store needed).
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    });
  }
  var deferred = null;
  var btns = function () { return document.querySelectorAll("[data-install]"); };
  var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (!standalone) btns().forEach(function (b) { b.hidden = false; });
  });
  window.addEventListener("appinstalled", function () {
    deferred = null;
    btns().forEach(function (b) { b.hidden = true; });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-install]");
    if (!b || !deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () {
      deferred = null;
      btns().forEach(function (x) { x.hidden = true; });
    });
  });
  // Second "Continue with Google" button on the landing page uses the same sign-in.
  document.addEventListener("click", function (e) {
    var c = e.target.closest && e.target.closest("[data-cta]");
    if (!c) return;
    var g = document.getElementById("google-btn");
    if (g) g.click();
  });
})();
