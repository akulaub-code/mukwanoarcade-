// Mukwano Arcade service worker: makes the app installable, quick to open on slow data, and shows push alerts.
// Only caches this site's own files. Never touches Supabase or Google (accounts, chats, photos).
const CACHE = "mukwano-v14";
const SHELL = ["/", "/index.html", "/hark.css", "/hark-hero.css", "/hark.js", "/boot.js", "/boot-auth.js", "/nav-back.js", "/admin-ui.js", "/app.js", "/demo.js",
  "/towns-data.js", "/towns.js", "/hero.jpg", "/icon-192.png", "/terms", "/privacy", "/safety"];

self.addEventListener("install", (e) => {
  // Each file cached on its own, so one missing file never blocks the install.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, Google, CDN: straight to network
  if (url.pathname === "/config.js" || url.pathname === "/sw.js") return; // always fresh

  // Pages and code: network first so a new deploy shows at once; cache only when offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("/") : Response.error()))
      )
  );
});

// ---------- push alerts (sent by the "notify" Edge Function; never contain message text) ----------
const safeUrl = (u) => (typeof u === "string" && /^\/(\?open=(matches|admin|plans|plans&p=\d+|chat&m=\d+))?$/.test(u) ? u : "/?open=matches");

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  const title = typeof d.title === "string" && d.title ? d.title.slice(0, 80) : "Mukwano Arcade";
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === "string" ? d.body.slice(0, 140) : "You have something new.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: typeof d.tag === "string" ? d.tag : "mukwano",
    renotify: true,
    data: { url: safeUrl(d.url) }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = safeUrl(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const w = wins.find((c) => new URL(c.url).origin === self.location.origin);
    if (w) {
      await w.focus();
      w.postMessage({ type: "mk-open", url });   // the open app jumps to the chat / matches
      return;
    }
    await self.clients.openWindow(url);
  })());
});
