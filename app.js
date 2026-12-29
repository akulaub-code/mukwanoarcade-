// Mukwano Arcade — live version (Supabase). Loaded only when config.js has your keys.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm";

const CFG = window.MUKWANO_CONFIG;
const sb = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
  auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
});
const HOME = location.origin + location.pathname;

const $ = (id) => document.getElementById(id);
const INTERESTS = [
  "Music", "Church", "Football", "Cooking", "Travel", "Business", "Movies", "Fitness",
  "Road Trips", "Cafes & Food", "Reading", "Tech", "Photography", "Fashion", "Comedy",
  "Nature & Hiking", "Dancing", "Gaming", "Art & Culture", "Volunteering"
];
const INT_MIN = 3, INT_MAX = 5;
const intCountLabel = (n) => n + "/5 picked · choose 3–5";
const INT_NEED = "Pick at least 3 interests so people can see what you have in common.";
function pickerOptions(selected) {
  const extra = (selected || []).filter((i) => i && !INTERESTS.includes(i));
  return INTERESTS.concat(extra);
}
function interestButtons(selected) {
  const set = new Set(selected || []);
  return pickerOptions(selected).map((i) => `<button class="x-tag" type="button" aria-pressed="${set.has(i)}" data-int="${esc(i)}">${esc(i)}</button>`).join("");
}
function toggleInterest(list, name) {
  const i = list.indexOf(name);
  if (i >= 0) { list.splice(i, 1); return true; }
  if (list.length >= INT_MAX) { toast("You can pick up to 5 interests"); return false; }
  list.push(name);
  return true;
}
function sharedList(theirs, mine) {
  const set = new Set(mine || []);
  return (theirs || []).filter((i) => set.has(i));
}
function sortByShared(list, mine) {
  return (list || []).map((p, i) => ({ p, i, n: sharedList(p.interests || p.ints, mine).length }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.p);
}
function interestTagsHtml(list, mine) {
  const set = new Set(mine || []);
  return (list || []).map((i) => `<span class="x-mini${set.has(i) ? " is-shared" : ""}">${esc(i)}</span>`).join("");
}
function sharedNoteHtml(n) {
  return n ? `<p class="x-shared">${n} shared interest${n === 1 ? "" : "s"}</p>` : "";
}
const GRADS = [
  "linear-gradient(135deg,#8e1b2b,#d4a017)", "linear-gradient(135deg,#5c0f1b,#c0392b)",
  "linear-gradient(135deg,#b8860b,#8e1b2b)", "linear-gradient(135deg,#6d1a36,#e07a3f)",
  "linear-gradient(135deg,#3d0c14,#a87500)"
];
const LIMIT = 20;
const PHOTO_TYPES = {
  "image/jpeg": 1, "image/jpg": 1, "image/png": 1, "image/webp": 1,
  "image/heic": 1, "image/heif": 1, "image/heic-sequence": 1, "image/heif-sequence": 1
};
const PHOTO_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
const PHOTO_MAX = 15 * 1024 * 1024; // raw limit; photos are shrunk to a ~1 MB JPEG before upload
const S = { email: "", uid: null, me: null, admin: false, photoFile: null, filter: loadFilter(), gold: false, deck: [], matches: [], chat: null, chatSub: null, mode: "signup", draft: { gender: "", seek: "", intent: "", ints: [] }, plan: "week", sanction: null };

// Where a push alert or link wants to land (?open=chat&m=12 / matches / admin). Read before the URL is cleaned.
const OPEN = (() => { const q = new URLSearchParams(location.search); return { open: q.get("open"), m: q.get("m"), p: q.get("p") }; })();
const TIMEOUT_MS = window.MK_TIMEOUT_MS || 15000;
// Weak network: a request that hangs turns into an error with a Retry button instead of a spinner forever.
function withTimeout(p, ms = TIMEOUT_MS) {
  let t;
  return Promise.race([
    Promise.resolve(p).catch((e) => ({ data: null, error: { message: (e && e.message) || "NETWORK" } })),
    new Promise((r) => (t = setTimeout(() => r({ data: null, error: { message: "TIMEOUT" } }), ms)))
  ]).finally(() => clearTimeout(t));
}
function netMsg(err) {
  if (navigator.onLine === false) return "You're offline.";
  return /TIMEOUT|fetch|network/i.test((err && err.message) || "") ? "Your connection is slow." : "Something went wrong.";
}
function retryHtml(text, id) { return `<div class="x-retry" role="alert"><p>${esc(text)}</p><button class="x-btn" id="${id}" type="button">Retry</button></div>`; }
const isOn = (v) => $("v-" + v).classList.contains("is-on");

const initials = (n) => (n || "?").slice(0, 2).toUpperCase();
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const grad = (id) => GRADS[hash(id) % GRADS.length];
// age in whole years from a "YYYY-MM-DD" date of birth
function ageFrom(dob) {
  if (!dob) return null;
  const [y, m, d] = String(dob).split("-").map(Number);
  const now = new Date();
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--;
  return a;
}
function ymd(dt) { return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0"); }
function loadFilter() {
  try { const f = JSON.parse(localStorage.getItem("mk-age") || "{}"); return { min: f.min || 18, max: f.max || 99, ver: !!f.ver }; }
  catch { return { min: 18, max: 99, ver: false }; }
}
// only ever render photos that live in this project's avatars bucket
function safePhoto(url) {
  return typeof url === "string" && url.startsWith(CFG.SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/public/avatars/") ? url : "";
}
function avaInner(p) { const u = safePhoto(p && p.photo_url); return u ? `<img src="${esc(u)}" alt="" loading="lazy" />` : initials(p && p.name); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("is-on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("is-on"), 2400); }
function busy(btn, on, label) {
  if (!btn) return;
  btn.disabled = on;
  if (on) {
    if (btn.dataset.l == null) btn.dataset.l = btn.innerHTML;
    btn.textContent = label || "Please wait…";
  } else if (btn.dataset.l != null) {
    btn.innerHTML = btn.dataset.l;
    delete btn.dataset.l;
  }
}

// live mode: hide demo hints
document.querySelectorAll("[data-mode-note]").forEach((el) => (el.textContent = "18+ only"));

/* ---------- navigation ---------- */
const TABS = ["discover", "matches", "plans", "gold", "profile", "admin"];
const ADMIN = { section: "overview", query: "", filter: "", fallback: false, loading: false, moderationReady: false };
function finishBoot() {
  if (window.MK_BOOT) window.MK_BOOT.done();
  else document.documentElement.classList.remove("mk-boot", "mk-boot-fail", "mk-boot-slow");
}
function syncAdminNav() {
  const tabs = $("tabs");
  if (tabs) tabs.classList.toggle("is-admin", !!S.admin);
  if ($("admin-jump")) $("admin-jump").hidden = !S.admin;
  if ($("admin")) $("admin").hidden = true;
}
function sanctionWhen(t) {
  if (!t) return "";
  const dt = new Date(t);
  return Number.isNaN(dt.getTime()) ? "" : dt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function renderSanctioned() {
  const body = $("sanction-body");
  if (!body) return;
  const banned = S.sanction && S.sanction.status === "banned";
  const until = sanctionWhen(S.sanction && S.sanction.until);
  body.innerHTML = `<p class="x-rail-kicker">Mukwano Arcade</p>
    <h2>${banned ? "Your account is banned" : "Your account is suspended"}</h2>
    <p>${banned
      ? "You cannot use Mukwano Arcade while this ban is in place. Your profile is hidden from other people."
      : "You cannot use Mukwano Arcade until the suspension ends. Your profile is hidden from other people."}</p>
    ${!banned && until ? `<p class="x-meta">Suspended until ${esc(until)}.</p>` : ""}
    <p>If you think this is a mistake, write to <a href="mailto:mukwanoarcadeapp@gmail.com">mukwanoarcadeapp@gmail.com</a>.</p>
    <button class="x-btn x-btn--main" id="sanction-logout" type="button">Sign out</button>`;
  if ($("sanction-logout")) $("sanction-logout").onclick = () => signOutNow($("sanction-logout"));
}
function show(v) {
  if (S.sanction && (S.sanction.status === "suspended" || S.sanction.status === "banned") && v !== "welcome" && v !== "sanctioned") v = "sanctioned";
  if (v === "admin" && !S.admin) v = S.me ? "discover" : "welcome";
  document.querySelectorAll(".x-view").forEach((el) => el.classList.toggle("is-on", el.id === "v-" + v));
  const tabbed = TABS.includes(v) || v === "chat";
  $("tabs").hidden = !tabbed;
  if ($("rail")) $("rail").hidden = !tabbed || v === "admin" || v === "sanctioned";
  document.body.classList.toggle("is-in-chat", v === "chat");
  document.body.classList.toggle("is-admin-dash", v === "admin");
  document.querySelectorAll("[data-tab]").forEach((b) => b.removeAttribute("aria-current"));
  const tb = document.querySelector(`[data-tab="${v === "chat" ? "matches" : v}"]`);
  if (tb) tb.setAttribute("aria-current", "page");
  if (v !== "chat") stopChat();
  if (v !== "plans") stopPlanChat();
  if (v === "discover") loadDeck();
  if (v === "matches") loadMatches();
  if (v === "plans") loadPlans();
  if (v === "gold") renderGold();
  if (v === "profile") renderMe();
  if (v === "admin") renderAdmin();
  if (v === "sanctioned") renderSanctioned();
  syncAdminNav();
  syncRail();
  window.scrollTo(0, 0);
  finishBoot();
  if (window.MK_NAV) window.MK_NAV.afterShow(v);
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-view],[data-tab]");
  if (!t) return;
  if (t.classList.contains("x-back") && isOn("chat") && window.MK_NAV) {
    window.MK_NAV.requestCloseChat();
    return;
  }
  show(t.dataset.view || t.dataset.tab);
});
const OVERLAY_IDS = ["o-safety", "o-del", "o-pay", "o-menu", "o-plan", "o-prof", "o-match"];
function overlayOn(id) {
  $(id).classList.add("is-on");
  if (window.MK_NAV) window.MK_NAV.overlayOpened(id);
}
function overlayOff(id, opts) {
  const el = $(id);
  if (!el || !el.classList.contains("is-on")) return;
  el.classList.remove("is-on");
  if (opts && opts.keepHistory) return;
  if (window.MK_NAV && !window.MK_NAV.popping()) window.MK_NAV.overlayClosed(id);
}
function topOverlay() {
  return OVERLAY_IDS.find((id) => $(id) && $(id).classList.contains("is-on")) || null;
}

/* ---------- Google sign-in ---------- */
let switchingAccount = false;
function startGoogleSignIn(opts) {
  const queryParams = opts && opts.chooseAccount ? { prompt: "select_account" } : undefined;
  return sb.auth.signInWithOAuth({
    provider: "google",
    options: queryParams ? { redirectTo: HOME, queryParams } : { redirectTo: HOME }
  });
}
$("google-btn").onclick = async () => {
  $("auth-err").textContent = "";
  busy($("google-btn"), true, "Opening Google…");
  const { error } = await startGoogleSignIn();
  if (error) { busy($("google-btn"), false); $("auth-err").textContent = error.message; }
  // on success the browser leaves for Google and comes back to HOME
};

// Errors Google/Supabase put in the URL when sign-in is cancelled or misconfigured
(function showRedirectError() {
  const q = new URLSearchParams(location.search + "&" + location.hash.replace(/^#/, ""));
  const msg = q.get("error_description") || q.get("error");
  if (msg) $("auth-err").textContent = "Sign-in didn't finish: " + msg.replace(/\+/g, " ");
})();
function cleanUrl() {
  // Keep history.state so chat/back handling survives the post-login URL cleanup.
  // Never called while Google/Supabase still need ?code= or the hash tokens.
  if (location.search || location.hash) history.replaceState(history.state, "", location.pathname);
}

let signedInAs = null;
async function afterSignIn(user) {
  if (!user || signedInAs === user.id) return;
  signedInAs = user.id;
  S.uid = user.id;
  S.email = user.email || "";
  cleanUrl();
  const { data: prof, error } = await withTimeout(sb.from("profiles").select("*").eq("id", user.id).maybeSingle());
  if (signedInAs !== user.id) return;
  if (error) {
    signedInAs = null;
    const slow = /TIMEOUT|NETWORK|fetch|Failed to fetch/i.test(error.message || "");
    if (slow && window.MK_BOOT && window.MK_BOOT.pending) {
      window.MK_BOOT.fail("Couldn't load your profile. Check your connection.");
      return;
    }
    $("auth-err").textContent = "Couldn't load your profile. " + error.message;
    show("welcome");
    return;
  }
  if (!prof) {
    const g = (user.user_metadata && (user.user_metadata.given_name || user.user_metadata.full_name)) || "";
    if (!$("s-name").value && g) $("s-name").value = String(g).split(" ")[0].slice(0, 40);
    show("setup");
    return;
  }
  S.me = prof;
  await Promise.all([withTimeout(refreshGold(), 8000), withTimeout(refreshAdmin(), 8000), withTimeout(refreshSanction(), 8000)]);
  if (signedInAs !== user.id) return;
  if (S.sanction && (S.sanction.status === "suspended" || S.sanction.status === "banned")) {
    show("sanctioned");
    OPEN.open = null;
    return;
  }
  toast("Welcome, " + prof.name);
  signedInExtras();
  syncRail();
  syncAdminNav();
  if (!routeOpen(OPEN)) show(S.admin ? "admin" : "discover");
  OPEN.open = null;
}
async function refreshSanction() {
  S.sanction = null;
  const { data, error } = await sb.rpc("my_account_status");
  if (error) return; // migration not applied yet, or a temporary error: keep the normal app
  const row = Array.isArray(data) ? data[0] : data;
  if (row && (row.status === "suspended" || row.status === "banned")) S.sanction = row;
}
// After sign-in: live unread badge, and offer alerts (a card, never an automatic permission prompt)
function signedInExtras() {
  startInbox();
  refreshUnread();
  maybeAskAlerts();
}
function resetState() {
  stopChat();
  stopInbox();
  S.matches = [];
  updateBadge();
  $("alerts-ask").hidden = true;
  if ($("rail")) $("rail").hidden = true;
  signedInAs = null;
  Object.assign(S, { uid: null, email: "", me: null, gold: false, admin: false, chat: null, deck: [], matches: [], likes: [], photoFile: null, sanction: null });
  ADMIN.section = "overview"; ADMIN.query = ""; ADMIN.filter = ""; ADMIN.fallback = false; ADMIN.moderationReady = false;
  syncAdminNav();
}
// INITIAL_SESSION fires on load (including right after the Google redirect), SIGNED_IN on a new login.
// Supabase warns against awaiting its own calls inside this callback, so hand off with setTimeout.
sb.auth.onAuthStateChange((event, session) => {
  if ((event === "INITIAL_SESSION" || event === "SIGNED_IN") && session) setTimeout(() => afterSignIn(session.user), 0);
  if (event === "INITIAL_SESSION" && !session) finishBoot();
  if (event === "SIGNED_OUT") {
    resetState();
    // Switch account signs out, then leaves for Google. Keep the boot screen up so the landing page does not flash.
    if (switchingAccount) return;
    show("welcome");
  }
});
async function refreshAdmin() {
  const { data } = await sb.rpc("am_i_admin");
  S.admin = data === true;
  syncAdminNav();
}
async function refreshGold() {
  const { data } = await sb.from("subscriptions").select("expires_at").gt("expires_at", new Date().toISOString()).limit(1);
  S.gold = !!(data && data.length);
}

/* ---------- looking for ---------- */
const INTENTS = { "Long-term": "Looking for something long-term", "Short-term": "Looking for something short-term", "Casual": "Looking for something casual", "Not sure yet": "Not sure what they want yet" };
const INTENT_BTN = { "Long-term": "Long-term", "Short-term": "Short-term", "Casual": "Casual / fling", "Not sure yet": "Not sure yet" };
const intentLine = (p) => (p && INTENTS[p.intent] ? `<p class="x-intent">${INTENTS[p.intent]}</p>` : "");

/* ---------- profile setup ---------- */
$("s-ints").innerHTML = interestButtons(S.draft.ints);
$("int-count").textContent = intCountLabel(S.draft.ints.length);
$("s-ints").addEventListener("click", (e) => {
  const b = e.target.closest("[data-int]"); if (!b) return;
  const d = S.draft.ints, i = b.dataset.int;
  if (!toggleInterest(d, i)) return;
  b.setAttribute("aria-pressed", d.includes(i));
  $("int-count").textContent = intCountLabel(d.length);
  if (d.length >= INT_MIN && $("setup-err").textContent === INT_NEED) $("setup-err").textContent = "";
});
document.querySelectorAll("[data-seg]").forEach((seg) => seg.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.draft[seg.dataset.seg] = b.dataset.v;
  seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
}));
$("s-bio").addEventListener("input", (e) => ($("bio-count").textContent = e.target.value.length + "/150"));
(function limitDob() {
  const t = new Date();
  $("s-dob").max = ymd(new Date(t.getFullYear() - 18, t.getMonth(), t.getDate()));
  $("s-dob").min = "1920-01-01";
})();
function isAllowedPhoto(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  if (PHOTO_TYPES[type]) return true;
  // iPhone Photos sometimes omit the MIME type or send a generic binary type for HEIC.
  if ((!type || type === "application/octet-stream") && PHOTO_EXT.test(file.name || "")) return true;
  return false;
}
function checkPhoto(file) {
  if (!file) return "";
  if (!isAllowedPhoto(file)) return "Photo must be a JPG, PNG, WebP or iPhone HEIC image.";
  if (file.size > PHOTO_MAX) return "Photo is too big. Use one under 15 MB.";
  return "";
}
$("s-photo").addEventListener("change", (e) => {
  const f = e.target.files[0] || null, err = checkPhoto(f);
  $("setup-err").textContent = err;
  S.photoFile = err ? null : f;
  if (err) e.target.value = "";
  $("s-photo-prev").innerHTML = S.photoFile ? `<img src="${URL.createObjectURL(S.photoFile)}" alt="" />` : "☺";
});
// Upload to avatars/<uid>/avatar (overwrites the old one), then save the public URL on the profile.
async function uploadPhoto(file) {
  const err = checkPhoto(file);
  if (err) throw new Error(err);
  const path = `${S.uid}/avatar`;
  const { error: upErr } = await sb.storage.from("avatars").upload(path, await toJpeg(file, 1080), { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
  if (upErr) throw upErr;
  const { data } = sb.storage.from("avatars").getPublicUrl(path);
  const url = data.publicUrl + "?v=" + Date.now();   // bust the CDN cache after a change
  const { data: prof, error } = await sb.from("profiles").update({ photo_url: url }).eq("id", S.uid).select().single();
  if (error) throw error;
  S.me = prof;
}
$("save-setup").onclick = async () => {
  const name = $("s-name").value.trim(), dob = $("s-dob").value, age = ageFrom(dob), town = $("s-town").value, d = S.draft;
  let err = "";
  if (!name) err = "Add your first name.";
  else if (!dob) err = "Add your date of birth.";
  else if (age < 18) err = "You must be 18 or older to use Mukwano Arcade.";
  else if (age > 105) err = "Enter your real date of birth.";
  else if (!d.gender) err = "Choose Man or Woman.";
  else if (!d.seek) err = "Choose who you're interested in.";
  else if (!d.intent) err = "Choose what you're looking for.";
  else if (!town) err = "Choose your town.";
  else if (d.ints.length < INT_MIN) err = INT_NEED;
  $("setup-err").textContent = err;
  if (err) return;
  const row = { id: S.uid, name, birthdate: dob, town, gender: d.gender, seek: d.seek, intent: d.intent, bio: $("s-bio").value.trim(), interests: d.ints.slice() };
  busy($("save-setup"), true, "Saving…");
  const { data, error } = await sb.from("profiles").upsert(row).select().single();
  busy($("save-setup"), false);
  if (error) {
    $("setup-err").textContent = /UNDER_18/.test(error.message) ? "You must be 18 or older to use Mukwano Arcade."
      : /BIRTHDATE_LOCKED/.test(error.message) ? "Your date of birth can't be changed."
      : /BAD_TOWN/.test(error.message) ? "Choose your town from the list." : error.message;
    return;
  }
  S.me = data;
  if (S.photoFile) {
    busy($("save-setup"), true, "Uploading photo…");
    try { await uploadPhoto(S.photoFile); } catch (e) { toast("Photo not saved: " + e.message); }
    busy($("save-setup"), false);
    S.photoFile = null;
  }
  await Promise.all([withTimeout(refreshGold(), 8000), withTimeout(refreshAdmin(), 8000)]);
  signedInExtras();
  show("discover");
};

/* ---------- discover ---------- */
async function likesUsedToday() {
  // Uganda is UTC+3 all year (no daylight saving)
  const ymd = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
  const since = new Date(ymd + "T00:00:00+03:00").toISOString();
  const { count } = await sb.from("swipes").select("*", { count: "exact", head: true })
    .eq("swiper_id", S.me.id).eq("liked", true).gte("created_at", since);
  return count || 0;
}
function fillFilter() {
  const opts = (sel) => Array.from({ length: 82 }, (_, i) => i + 18).map((n) => `<option value="${n}"${n === sel ? " selected" : ""}>${n}${n === 99 ? "+" : ""}</option>`).join("");
  $("f-min").innerHTML = opts(S.filter.min);
  $("f-max").innerHTML = opts(S.filter.max);
  $("f-ver").checked = !!S.filter.ver;
}
fillFilter();
function onFilter() {
  let min = +$("f-min").value, max = +$("f-max").value;
  if (min > max) [min, max] = [max, min];
  S.filter = { min, max, ver: $("f-ver").checked };
  localStorage.setItem("mk-age", JSON.stringify(S.filter));
  fillFilter();
  loadDeck();
}
$("f-min").onchange = onFilter;
$("f-max").onchange = onFilter;
$("f-ver").onchange = onFilter;
const INVITE_URL = "https://mukwano-arcade.pages.dev/";
function likesLabel() {
  return S.gold ? "★ Gold · unlimited likes" : `${Math.max(0, LIMIT - (S.used || 0))} of ${LIMIT} free likes left today`;
}
function syncRail() {
  if (!$("rail") || !S.me) return;
  const left = S.gold ? LIMIT : Math.max(0, LIMIT - (S.used || 0));
  const label = likesLabel();
  $("rail-likes-label").textContent = label;
  $("rail-likes-bar").style.width = (S.gold ? 100 : Math.round((left / LIMIT) * 100)) + "%";
  const meter = $("rail-likes-bar").parentElement;
  meter.setAttribute("aria-valuenow", String(S.gold ? LIMIT : left));
  meter.setAttribute("aria-valuetext", label);
  const age = ageFrom(S.me.birthdate);
  $("rail-name").textContent = S.me.name + (age ? ", " + age : "");
  $("rail-meta").textContent = [S.me.town, S.me.verified ? "Verified" : "Not verified yet"].filter(Boolean).join(" · ");
  $("rail-verify").textContent = S.me.verified ? "Open profile" : "Verify profile";
  const ava = $("rail-ava");
  ava.style.background = grad(S.me.id);
  ava.innerHTML = avaInner(S.me);
}
async function copyInvite(btn, statusEl) {
  let ok = false;
  try { await navigator.clipboard.writeText(INVITE_URL); ok = true; }
  catch (_) {
    try {
      const ta = document.createElement("textarea");
      ta.value = INVITE_URL; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.left = "-9999px";
      document.body.appendChild(ta); ta.select(); ok = document.execCommand("copy"); ta.remove();
    } catch (_) {}
  }
  if (btn) {
    const prev = btn.dataset.l || btn.textContent;
    btn.dataset.l = prev;
    btn.textContent = ok ? "Copied" : "Copy failed";
    clearTimeout(copyInvite.t);
    copyInvite.t = setTimeout(() => { btn.textContent = prev; }, 1800);
  }
  if (statusEl) statusEl.textContent = ok ? "Link copied" : "Couldn't copy. Share " + INVITE_URL;
  toast(ok ? "Invite link copied" : "Couldn't copy the link");
}
function resetDiscoverFilters() {
  S.filter = { min: 18, max: 99, ver: false };
  localStorage.setItem("mk-age", JSON.stringify(S.filter));
  fillFilter();
  loadDeck();
}
function bindEmptyDeck() {
  if ($("reload")) $("reload").onclick = loadDeck;
  if ($("widen-filters")) $("widen-filters").onclick = resetDiscoverFilters;
  if ($("empty-invite")) $("empty-invite").onclick = () => copyInvite($("empty-invite"));
}
if ($("rail-copy")) $("rail-copy").onclick = () => copyInvite($("rail-copy"), $("rail-copy-status"));
async function loadDeck() {
  $("deck").innerHTML = `<p class="x-empty">Finding people near you…</p>`;
  const { data, error } = await withTimeout(sb.rpc("discover", { max_rows: 20, min_age: S.filter.min, max_age: S.filter.max === 99 ? 120 : S.filter.max, only_verified: !!S.filter.ver }));
  if (error) { $("deck").innerHTML = retryHtml(netMsg(error) + " Couldn't load profiles.", "deck-retry"); $("deck-retry").onclick = loadDeck; return; }
  S.deck = sortByShared(data || [], (S.me && S.me.interests) || []);
  const used = S.gold ? 0 : await withTimeout(likesUsedToday(), 8000);
  S.used = typeof used === "number" ? used : 0;
  renderDeck();
}
function goldWall() {
  $("deck").innerHTML = `<div class="x-panel"><h3>You've used all ${LIMIT} free likes today</h3><p class="x-meta">Free likes reset at midnight. Come back tomorrow, or check your matches and messages.</p><button class="x-btn" data-tab="matches">Go to matches</button></div>`;
  syncRail();
}
function renderDeck() {
  if (!S.gold && S.used >= LIMIT) return goldWall();
  const counter = likesLabel();
  const p = S.deck[0];
  if (!p) {
    const narrowed = S.filter.min > 18 || S.filter.max < 99 || S.filter.ver;
    $("deck").innerHTML = `<div class="x-empty-card"><span class="x-empty-card__mark" aria-hidden="true">♥</span><h3>You've seen everyone for now</h3><p>New people join every day. Check back later.</p><button class="x-btn x-btn--main" id="reload" type="button">Refresh</button><div class="x-empty-actions"><button class="x-btn" id="widen-filters" type="button">${narrowed ? "Widen filters" : "Reset filters"}</button><button class="x-btn" data-view="profile" type="button">Edit profile</button><button class="x-btn" id="empty-invite" type="button">Invite friends</button></div></div><p class="x-counter">${counter}</p>`;
    bindEmptyDeck();
    syncRail();
    return;
  }
  const noPhoto = S.me && !S.me.photo_url
    ? `<div class="x-nophoto"><b>Add a photo to like and chat</b><span class="x-meta">Real photos keep fake accounts out. Profiles without a photo aren't shown to anyone.</span><button class="x-btn x-btn--main" data-view="profile">Add a photo</button></div>` : "";
  $("deck").innerHTML = noPhoto + `<article class="x-card">
      <div class="x-ava" style="background:${grad(p.id)}" aria-hidden="true">${avaInner(p)}${p.verified ? '<span class="x-badge">✓ Verified</span>' : ""}</div>
      <div class="x-card__body">
        <h3>${esc(p.name)}, ${p.age}</h3>
        <p class="x-meta">${esc(p.town)}${p.verified ? " · Verified" : ""}</p>
        ${intentLine(p)}
        ${p.bio ? `<p>${esc(p.bio)}</p>` : ""}
        ${sharedNoteHtml(sharedList(p.interests, S.me && S.me.interests).length)}
        <div class="x-tags">${interestTagsHtml(p.interests, S.me && S.me.interests)}</div>
      </div>
    </article>
    <div class="x-actions"><button class="x-btn" id="pass">✕ Pass</button><button class="x-btn x-btn--main" id="like">♥ Like</button></div>
    <p class="x-counter">${counter}</p>`;
  $("pass").onclick = () => swipe(p, false);
  $("like").onclick = () => swipe(p, true);
  syncRail();
}
async function swipe(p, liked) {
  if ($("pass")) $("pass").disabled = true;
  if ($("like")) $("like").disabled = true;
  const { error } = await sb.from("swipes").insert({ swiper_id: S.me.id, target_id: p.id, liked });
  if (error) {
    if (String(error.message).includes("DAILY_LIMIT")) { S.used = LIMIT; return goldWall(); }
    if (String(error.message).includes("NO_PHOTO")) { toast("Add a profile photo first."); if ($("pass")) $("pass").disabled = false; if ($("like")) $("like").disabled = false; return; }
    if (error.code === "23505") { S.deck.shift(); return renderDeck(); }   // already swiped (e.g. two tabs)
    toast("Something went wrong. Try again."); if ($("pass")) $("pass").disabled = false; if ($("like")) $("like").disabled = false; return;
  }
  S.deck.shift();
  if (liked) {
    if (!S.gold) S.used++;
    const [a, b] = [S.me.id, p.id].sort();
    const { data: m } = await sb.from("matches").select("id").eq("user_a", a).eq("user_b", b).maybeSingle();
    if (m) openMatch(p, m.id);
  }
  renderDeck();
  syncRail();
}
function openMatch(p, matchId) {
  $("match-pair").innerHTML = `<div class="x-dot-ava" style="background:${grad(S.me.id)}">${avaInner(S.me)}</div><div class="x-dot-ava" style="background:${grad(p.id)}">${avaInner(p)}</div>`;
  $("match-text").textContent = `You and ${p.name} like each other.`;
  overlayOn("o-match");
  $("match-msg").onclick = () => { overlayOff("o-match", { keepHistory: true }); openChat({ match_id: matchId, other_id: p.id, name: p.name }); };
  $("match-msg").focus();
}
$("match-keep").onclick = () => overlayOff("o-match");

/* ---------- matches & chat ---------- */
async function loadMatches() {
  if (!S.matches.length) $("match-list").innerHTML = `<li class="x-empty">Loading…</li>`;
  const { data, error } = await withTimeout(sb.rpc("my_matches"));
  if (error) { $("match-list").innerHTML = `<li>${retryHtml(netMsg(error) + " Couldn't load matches.", "matches-retry")}</li>`; $("matches-retry").onclick = loadMatches; return; }
  S.matches = data || [];
  renderMatches();
  updateBadge();
  loadLikes();
}
const countTxt = (n) => (n > 99 ? "99+" : String(n));
function renderMatches() {
  $("match-list").innerHTML = S.matches.length
    ? S.matches.map((m) => { const n = +m.unread || 0; return `<li><button class="x-mrow${n ? " is-unread" : ""}" data-chat="${m.match_id}"><span class="x-dot-ava" style="background:${grad(m.other_id)}">${avaInner(m)}</span><span><b>${esc(m.name)}, ${m.age}</b>${m.verified ? ' <span class="x-badge">✓</span>' : ""}<small>${m.last_body ? esc(m.last_body) : "New match · say hello"}</small></span>${n ? `<b class="x-count" aria-label="${n} unread">${countTxt(n)}</b>` : ""}</button></li>`; }).join("")
    : `<li class="x-empty">No matches yet. Like someone on Discover to get started.</li>`;
}
// Red count on the Matches tab (phone nav and desktop sidebar are the same element)
function updateBadge() {
  const n = (S.matches || []).reduce((a, m) => a + (+m.unread || 0), 0);
  document.querySelectorAll('[data-badge="matches"]').forEach((b) => { b.hidden = !n; b.textContent = n ? countTxt(n) : ""; b.setAttribute("aria-label", n + " unread"); });
  document.title = n ? `(${countTxt(n)}) Mukwano Arcade` : "Mukwano Arcade";
}
async function refreshUnread() {
  if (!S.me) return;
  const { data, error } = await withTimeout(sb.rpc("my_matches"));
  if (error || !S.me) return;
  S.matches = data || [];
  updateBadge();
  if (isOn("matches")) renderMatches();
}
function markRead(mid) {
  const m = S.matches.find((x) => String(x.match_id) === String(mid));
  if (m) m.unread = 0;
  updateBadge();
  withTimeout(sb.rpc("mark_read", { mid }), 8000);
}
// One realtime feed for everything new: messages in any of my chats (RLS limits it to mine) and new matches.
let INBOX = null;
function startInbox() {
  stopInbox();
  INBOX = sb.channel("inbox-" + S.uid)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => onNewMessage(p.new))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "matches" }, () => refreshUnread())
    .subscribe();
}
function stopInbox() { if (INBOX) { sb.removeChannel(INBOX); INBOX = null; } }
function onNewMessage(msg) {
  if (!msg || !S.me) return;
  const mine = msg.sender_id === S.me.id;
  if (S.chat && String(msg.match_id) === String(S.chat.match_id) && isOn("chat")) {
    if (!MSGS.some((x) => x.id === msg.id)) {
      // my own message that timed out on a slow network but did arrive: swap the "not sent" bubble for it
      const tmp = mine && MSGS.find((x) => x.state && x.body === msg.body);
      if (tmp) MSGS[MSGS.indexOf(tmp)] = msg; else MSGS.push(msg);
      renderChat();
    }
    if (!mine && document.visibilityState === "visible") markRead(msg.match_id);
    return;
  }
  if (mine) return;
  const m = S.matches.find((x) => String(x.match_id) === String(msg.match_id));
  if (!m) return refreshUnread();
  m.unread = (+m.unread || 0) + 1;
  m.last_body = msg.body;
  S.matches = [m, ...S.matches.filter((x) => x !== m)];
  updateBadge();
  if (isOn("matches")) renderMatches();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !S.me) return;
  refreshUnread();
  if (S.chat && isOn("chat")) markRead(S.chat.match_id);
});
window.addEventListener("online", () => {
  if (!S.me) return;
  refreshUnread();
  const r = document.querySelector(".x-view.is-on .x-retry .x-btn");
  if (r) r.click();
});
async function loadLikes() {
  const { data, error } = await withTimeout(sb.rpc("my_likes"));
  if (error) { $("likes-list").innerHTML = `<li class="x-empty">Couldn't load your likes.</li>`; return; }
  S.likes = data || [];
  $("likes-h").hidden = false;
  $("likes-list").innerHTML = S.likes.length
    ? S.likes.map((p) => `<li><button class="x-mrow" data-liked="${p.id}"><span class="x-dot-ava" style="background:${grad(p.id)}">${avaInner(p)}</span><span><b>${esc(p.name)}, ${p.age}</b>${p.verified ? ' <span class="x-badge">✓</span>' : ""}<small>${p.match_id ? '<span class="x-liked">♥ Liked you back</span> · tap to chat' : "Waiting for them · liked " + ago(p.liked_at)}</small></span></button></li>`).join("")
    : `<li class="x-empty">People you like on Discover show up here.</li>`;
}
function ago(t) {
  const d = Math.floor((Date.now() - new Date(t).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 7 ? d + " days ago" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
const STARTER_BY_INTEREST = {
  Music: "What song is on repeat for you this week?",
  Church: "Which church do you usually go to on Sunday?",
  Football: "Are you a Cranes fan, or club football first?",
  Cooking: "What's the one dish you cook best?",
  Travel: "Where in Uganda would you love to go next?",
  Business: "What kind of work keeps you busy these days?",
  Movies: "What's a film you can watch again and again?",
  Fitness: "Do you train in the morning or after work?",
  "Road Trips": "What's the best road trip you've taken here?",
  "Cafes & Food": "Where's your favourite place for a Rolex?",
  Reading: "What are you reading at the moment?",
  Tech: "What are you building or learning right now?",
  Photography: "What's your favourite place to take photos?",
  Fashion: "Where do you like to shop in town?",
  Comedy: "Who always makes you laugh?",
  "Nature & Hiking": "Have you been up to Sipi or the hills lately?",
  Dancing: "What's your favourite song to dance to?",
  Gaming: "What are you playing these days?",
  "Art & Culture": "Any show or event you've enjoyed recently?",
  Volunteering: "What cause do you care about most?"
};
const STARTER_FALLBACKS = [
  "Hi, how's your day going?",
  "What's your favourite spot in Kampala?",
  "Rolex with egg, or without?"
];
function starterLines(shared) {
  const out = [];
  (shared || []).forEach((i) => { if (STARTER_BY_INTEREST[i] && out.length < 3) out.push(STARTER_BY_INTEREST[i]); });
  STARTER_FALLBACKS.forEach((f) => { if (out.length < 3 && !out.includes(f)) out.push(f); });
  return out.slice(0, 3);
}
function dayKey(t) { return ymd(new Date(t)); }
function dayLabel(t) {
  const k = dayKey(t), today = ymd(new Date()), yest = ymd(new Date(Date.now() - 86400000));
  if (k === today) return "Today";
  if (k === yest) return "Yesterday";
  const d = new Date(t);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
}
function timeLabel(t) {
  return new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
}
function matchedWhen(t) {
  if (!t) return "";
  const label = dayLabel(t);
  if (label === "Today") return "Matched today";
  if (label === "Yesterday") return "Matched yesterday";
  return "Matched " + new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
function chatShared(m) {
  return sharedList((m && (m.interests || m.ints)) || [], (S.me && S.me.interests) || []);
}
function renderChatHead(m) {
  if (!m) return;
  $("chat-name").textContent = m.name || "";
  const ava = $("chat-ava");
  if (ava) {
    ava.style.background = grad(m.other_id || m.id);
    ava.innerHTML = avaInner(m);
  }
  const bits = [];
  if (m.town) bits.push(esc(m.town));
  if (m.verified) bits.push('<span class="x-chat-ver">✓ Verified</span>');
  if ($("chat-sub")) $("chat-sub").innerHTML = bits.join(" · ");
}
function matchIntroHtml(m) {
  if (!m) return "";
  const shared = chatShared(m);
  const when = matchedWhen(m.matched_at);
  const sharedLine = shared.length
    ? "You both like " + shared.slice(0, 3).join(", ")
    : "Say hello and get to know each other.";
  return `<div class="x-match-intro">
    <span class="x-dot-ava" style="background:${grad(m.other_id)}">${avaInner(m)}</span>
    <h3>${esc(m.name)}</h3>
    <p>${[when, m.town ? esc(m.town) : ""].filter(Boolean).join(" · ") || "You're a match"}</p>
    <p>${esc(sharedLine)}</p>
    ${shared.length ? `<div class="x-tags">${shared.map((i) => `<span class="x-mini is-shared">${esc(i)}</span>`).join("")}</div>` : ""}
  </div>`;
}
function renderStarters(count, shared, canChat) {
  const box = $("chat-starters"); if (!box) return;
  if (!canChat || count > 3) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = starterLines(shared).map((t) => `<button type="button" class="x-starter" data-starter="${esc(t)}">${esc(t)}</button>`).join("");
}
function msgBlockHtml(x, mine, extra) {
  const st = x.state === "failed" ? " x-msg--failed" : x.state === "sending" ? " x-msg--sending" : "";
  const when = x.created_at ? `<time class="x-msg-time" datetime="${esc(x.created_at)}">${esc(timeLabel(x.created_at))}</time>` : "";
  const body = `<div class="x-msg x-msg--${mine ? "me" : "them"}${st}">${esc(x.body)}</div>`;
  const retry = x.state === "failed" ? `<button class="x-msg-retry" type="button" data-retry-msg="${esc(x.id)}">Not sent · Tap to retry</button>` : "";
  return `<div class="x-msg-block x-msg-block--${mine ? "me" : "them"}">${body}${when}${extra || ""}${retry}</div>`;
}
$("likes-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-liked]"); if (!b) return;
  const p = (S.likes || []).find((x) => x.id === b.dataset.liked);
  if (p) openProfile(p.id, p.match_id ? { match_id: p.match_id, other_id: p.id, name: p.name } : null);
});
$("match-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-chat]"); if (!b) return;
  const m = S.matches.find((x) => String(x.match_id) === b.dataset.chat);
  if (m) openChat(m);
});
let MSGS = [];
async function openChat(m) {
  if (!S.chat || String(S.chat.match_id) !== String(m.match_id)) $("msg").value = "";
  const known = S.matches.find((x) => String(x.match_id) === String(m.match_id));
  S.chat = Object.assign({}, known || {}, m);
  MSGS = [];
  show("chat");
  renderChatHead(S.chat);
  renderGate();
  maybeSafety();
  await Promise.all([loadChat(), enrichChat(S.chat)]);
}
async function enrichChat(m) {
  if (!m) return;
  const [{ data: prof }, { data: matchRow }] = await Promise.all([
    withTimeout(sb.rpc("match_profile", { pid: m.other_id }), 8000),
    withTimeout(sb.from("matches").select("created_at").eq("id", m.match_id).maybeSingle(), 8000)
  ]);
  if (!S.chat || String(S.chat.match_id) !== String(m.match_id)) return;
  const p = prof && prof[0];
  if (p) Object.assign(S.chat, { name: p.name, town: p.town, verified: p.verified, photo_url: p.photo_url, interests: p.interests, age: p.age });
  if (matchRow && matchRow.created_at) S.chat.matched_at = matchRow.created_at;
  else if (!S.chat.matched_at && !MSGS.length && S.chat.last_at) S.chat.matched_at = S.chat.last_at;
  renderChatHead(S.chat);
  renderChat();
}
async function loadChat() {
  const m = S.chat; if (!m) return;
  $("chat-log").innerHTML = matchIntroHtml(m) + `<p class="x-empty">Loading…</p>`;
  // newest 200, shown oldest first
  const { data, error } = await withTimeout(sb.from("messages").select("id,sender_id,body,created_at").eq("match_id", m.match_id).order("created_at", { ascending: false }).limit(200));
  if (!S.chat || String(S.chat.match_id) !== String(m.match_id)) return;
  if (error) { $("chat-log").innerHTML = retryHtml(netMsg(error) + " Couldn't load messages.", "chat-retry"); $("chat-retry").onclick = loadChat; return; }
  const pending = MSGS.filter((x) => x.state);
  MSGS = (data || []).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).concat(pending);
  renderChat();
  markRead(m.match_id);
}
// Verified to chat: unverified people see a button to the selfie check instead of the message box.
async function verifyStatus() {
  const { data } = await withTimeout(sb.from("verifications").select("id,status,pose,created_at").order("created_at", { ascending: false }).limit(1), 8000);
  return data && data[0] ? data[0].status : null;
}
async function renderGate() {
  const gate = $("chat-gate"), form = $("compose"), chat = S.chat;
  if (!S.me || S.me.verified) { gate.hidden = true; form.hidden = false; renderChat(); return; }
  form.hidden = true; gate.hidden = false;
  if ($("chat-starters")) { $("chat-starters").hidden = true; $("chat-starters").innerHTML = ""; }
  gate.innerHTML = `<p class="x-meta">Checking…</p>`;
  // approved since they signed in? pick up the new badge
  const { data: prof } = await withTimeout(sb.from("profiles").select("*").eq("id", S.uid).maybeSingle(), 8000);
  if (prof && prof.id === S.uid) S.me = prof;
  if (S.chat !== chat) return;
  if (S.me.verified) { gate.hidden = true; form.hidden = false; renderChat(); return; }
  const st = await verifyStatus();
  if (S.chat !== chat) return;
  gate.innerHTML = st === "pending"
    ? `<p class="x-hint"><b>Selfie under review.</b> Usually approved within a few hours. You can chat as soon as your ✓ badge appears.</p>`
    : `<button class="x-btn x-btn--main" id="gate-verify" type="button">Verify your selfie to start chatting</button><p class="x-meta">A quick selfie keeps fake accounts out. Only our team sees it.</p>`;
  if ($("gate-verify")) $("gate-verify").onclick = goVerify;
}
async function goVerify() {
  show("profile");
  await S.verifyP;
  $("verify").scrollIntoView({ block: "center" });
  if ($("v-start")) $("v-start").click();
}
// One-time safety tips before the first chat
function maybeSafety() {
  try { if (localStorage.getItem("mk-safety-ok")) return; } catch (_) {}
  overlayOn("o-safety");
  $("safety-ok").focus();
}
$("safety-ok").onclick = () => { try { localStorage.setItem("mk-safety-ok", "1"); } catch (_) {} overlayOff("o-safety"); };
$("chat-who").onclick = () => S.chat && openProfile(S.chat.other_id, "inchat");
if ($("chat-starters")) $("chat-starters").addEventListener("click", (e) => {
  const b = e.target.closest("[data-starter]"); if (!b) return;
  $("msg").value = b.dataset.starter;
  $("msg").focus();
});
// from = "inchat" (opened from a chat), "plans" (opened from Plans), a match object (show "Message"), or null (a like still waiting)
async function openProfile(pid, from) {
  $("prof-body").innerHTML = `<p class="x-empty" style="padding:24px">Loading…</p>`;
  overlayOn("o-prof");
  const rpc = from === "plans" ? "plans_profile" : "match_profile";
  const { data, error } = await sb.rpc(rpc, { pid });
  const p = data && data[0];
  if (error || !p) { $("prof-body").innerHTML = `<div class="x-card__body"><p>Couldn't load this profile.</p><button class="x-btn" id="prof-close">Close</button></div>`; $("prof-close").onclick = closeProfile; return; }
  let likeOk = false;
  if (from === "plans") {
    const liked = await withTimeout(sb.rpc("plans_can_like", { pid }), 8000);
    likeOk = liked.data === true;
  }
  $("prof-body").innerHTML = `<div class="x-ava" style="background:${grad(p.id)}" aria-hidden="true">${avaInner(p)}${p.verified ? '<span class="x-badge">✓ Verified</span>' : ""}</div>
    <div class="x-card__body">
      <h3>${esc(p.name)}, ${p.age}</h3>
      <p class="x-meta">${esc(p.town || "")}${p.verified ? " · Verified" : ""}</p>
      ${intentLine(p)}
      ${p.bio ? `<p>${esc(p.bio)}</p>` : ""}
      ${sharedNoteHtml(sharedList(p.interests, S.me && S.me.interests).length)}
      <div class="x-tags">${interestTagsHtml(p.interests, S.me && S.me.interests)}</div>
      ${from && from !== "inchat" && from !== "plans" ? `<button class="x-btn x-btn--main" id="prof-chat">Message ${esc(p.name)}</button>` : ""}
      ${likeOk ? `<button class="x-btn x-btn--main" id="prof-like">♥ Like ${esc(p.name)}</button>` : ""}
      ${!from ? `<p class="x-meta">You liked ${esc(p.name)}. If they like you back, you'll match and can chat.</p>` : ""}
      <button class="x-btn${(from && from !== "inchat" && from !== "plans") || likeOk ? "" : " x-btn--main"}" id="prof-close">${from === "inchat" ? "Back to chat" : "Close"}</button>
    </div>`;
  $("prof-close").onclick = closeProfile;
  if ($("prof-chat")) $("prof-chat").onclick = () => { overlayOff("o-prof", { keepHistory: true }); openChat(from); };
  if ($("prof-like")) $("prof-like").onclick = async () => {
    $("prof-like").disabled = true;
    const { error: likeErr } = await sb.from("swipes").insert({ swiper_id: S.me.id, target_id: p.id, liked: true });
    if (likeErr) {
      $("prof-like").disabled = false;
      if (String(likeErr.message).includes("DAILY_LIMIT")) return toast("You've used today's free likes.");
      if (String(likeErr.message).includes("NO_PHOTO")) return toast("Add a profile photo first.");
      return toast("Couldn't send that like. Try again.");
    }
    toast("Like sent");
    overlayOff("o-prof", { keepHistory: true });
    const [a, b] = [S.me.id, p.id].sort();
    const { data: m } = await sb.from("matches").select("id").eq("user_a", a).eq("user_b", b).maybeSingle();
    if (m) openMatch(p, m.id);
  };
}
function closeProfile() { overlayOff("o-prof"); }
$("o-prof").addEventListener("click", (e) => { if (e.target.id === "o-prof") closeProfile(); });
function stopChat() { if (S.chatSub) { sb.removeChannel(S.chatSub); S.chatSub = null; } }
function renderChat() {
  if (!S.chat) return;
  const canChat = !!(S.me && S.me.verified && !$("compose").hidden);
  let lastDay = "";
  const thread = MSGS.map((x) => {
    const mine = x.sender_id === S.me.id;
    const stamp = x.created_at || "";
    let day = "";
    if (stamp) {
      const k = dayKey(stamp);
      if (k !== lastDay) { lastDay = k; day = `<div class="x-day">${esc(dayLabel(stamp))}</div>`; }
    }
    return day + msgBlockHtml(x, mine);
  }).join("");
  $("chat-log").innerHTML = matchIntroHtml(S.chat) + (thread || "");
  renderStarters(MSGS.length, chatShared(S.chat), canChat);
  $("chat-log").scrollTop = 1e6;
}
let TMP = 0;
$("compose").onsubmit = (e) => {
  e.preventDefault();
  const body = $("msg").value.trim(); if (!body || !S.chat) return;
  $("msg").value = "";
  sendMsg(body);
};
$("chat-log").addEventListener("click", (e) => {
  const b = e.target.closest("[data-retry-msg]"); if (!b) return;
  const tmp = MSGS.find((x) => x.id === b.dataset.retryMsg);
  if (tmp) sendMsg(tmp.body, tmp);
});
async function sendMsg(body, tmp) {
  const chat = S.chat;
  if (!tmp) { tmp = { id: "tmp-" + ++TMP, sender_id: S.me.id, body, state: "sending", created_at: new Date().toISOString() }; MSGS.push(tmp); }
  else tmp.state = "sending";
  renderChat();
  const { data, error } = await withTimeout(sb.from("messages").insert({ match_id: chat.match_id, sender_id: S.me.id, body }).select().single());
  if (S.chat !== chat) return;
  const i = MSGS.indexOf(tmp);
  if (i < 0) return;   // realtime already delivered it
  if (error) {
    const m = error.message || "";
    if (/RATE_LIMIT|NO_PHOTO|NOT_VERIFIED/.test(m)) {
      MSGS.splice(i, 1); renderChat();
      if (!$("msg").value) $("msg").value = body;
      toast(/RATE_LIMIT/.test(m) ? "Slow down: max 20 messages a minute." : /NO_PHOTO/.test(m) ? "Add a profile photo first." : "Verify your selfie to start chatting.");
      if (/NOT_VERIFIED/.test(m)) { S.me.verified = false; renderGate(); }
      return;
    }
    tmp.state = "failed"; renderChat(); return;
  }
  if (MSGS.some((x) => x.id === data.id)) MSGS.splice(i, 1); else MSGS[i] = data;
  renderChat();
}
const REASONS = ["Fake profile", "Asking for money", "Harassment", "Underage", "Other"];
function closeMenu() { overlayOff("o-menu"); }
$("chat-menu").onclick = () => {
  const name = esc(S.chat.name);
  $("menu-body").innerHTML = `<h2 id="menu-h">${name}</h2><button class="x-btn" id="m-unmatch">Unmatch ${name}</button><button class="x-btn" id="m-report">Report ${name}</button><button class="x-btn" id="m-block">Block ${name}</button><p class="x-err" id="rep-err" role="alert"></p><button class="x-btn" id="m-cancel">Cancel</button>`;
  overlayOn("o-menu");
  $("m-cancel").onclick = closeMenu;
  $("m-block").onclick = block;
  $("m-unmatch").onclick = () => {
    $("menu-body").innerHTML = `<h2 id="menu-h">Unmatch ${name}?</h2><p class="x-meta">Your chat is deleted for both of you and you won't see each other again. This can't be undone.</p><p class="x-err" id="um-err" role="alert"></p><button class="x-btn x-btn--danger" id="m-um-go" type="button">Unmatch</button><button class="x-btn" id="m-um-cancel" type="button">Cancel</button>`;
    $("m-um-cancel").onclick = closeMenu;
    $("m-um-go").onclick = async () => {
      const chat = S.chat; if (!chat) return closeMenu();
      busy($("m-um-go"), true, "Unmatching…");
      const { error } = await withTimeout(sb.rpc("unmatch", { mid: chat.match_id }));
      busy($("m-um-go"), false);
      if (error && !/NOT_A_MATCH/.test(error.message || "")) { $("um-err").textContent = "Couldn't unmatch. " + netMsg(error) + " Try again."; return; }
      S.matches = S.matches.filter((x) => String(x.match_id) !== String(chat.match_id));
      updateBadge();
      S.chat = null; overlayOff("o-menu", { keepHistory: true }); toast("You unmatched " + chat.name); show("matches");
    };
  };
  $("m-report").onclick = () => {
    $("menu-body").innerHTML = `<h2 id="menu-h">Why are you reporting ${name}?</h2><p class="x-meta">Reports are private. ${name} won't know it was you.</p>${REASONS.map((r) => `<button class="x-btn" data-reason="${r}">${r}</button>`).join("")}<p class="x-err" id="rep-err" role="alert"></p><button class="x-btn" id="m-cancel2">Cancel</button>`;
    $("m-cancel2").onclick = closeMenu;
    $("menu-body").querySelectorAll("[data-reason]").forEach((b) => (b.onclick = async () => {
      const chat = S.chat; if (!chat || !S.me) return;
      $("menu-body").querySelectorAll("[data-reason]").forEach((x) => (x.disabled = true));
      const { error } = await withTimeout(sb.from("reports").insert({ reporter_id: S.me.id, reported_id: chat.other_id, reason: b.dataset.reason }));
      if (error && error.code !== "23505") {
        $("menu-body").querySelectorAll("[data-reason]").forEach((x) => (x.disabled = false));
        if ($("rep-err")) $("rep-err").textContent = "Couldn't send your report. " + netMsg(error) + " Try again.";
        return;
      }
      $("menu-body").innerHTML = `<h2 id="menu-h">Thanks for telling us</h2><p>We'll review your report. Do you also want to block ${name}?</p><button class="x-btn x-btn--main" id="m-block2">Block ${name}</button><button class="x-btn" id="m-done">Done</button>`;
      $("m-block2").onclick = block;
      $("m-done").onclick = closeMenu;
    }));
  };
};
async function block() {
  const chat = S.chat; if (!chat || !S.me) return;
  const name = chat.name;
  const btn = $("m-block") || $("m-block2");
  busy(btn, true, "Blocking…");
  const { error } = await withTimeout(sb.from("blocks").insert({ blocker_id: S.me.id, blocked_id: chat.other_id }));
  busy(btn, false);
  if (error && error.code !== "23505") {
    const msg = "Couldn't block " + name + ". " + netMsg(error) + " Try again.";
    const errEl = $("rep-err") || $("um-err");
    if (errEl) errEl.textContent = msg; else toast(msg);
    return;
  }
  S.chat = null; overlayOff("o-menu", { keepHistory: true }); toast(name + " is blocked"); show("matches");
}

/* ---------- Gold ---------- */
async function renderGold() {
  await refreshGold();
  const { data: liked } = await sb.rpc("liked_me");
  const n = (liked || []).length;
  if (S.gold) {
    $("gold-body").innerHTML = `<div class="x-panel"><span class="x-badge">★ Gold active</span><h3>${n ? "These people liked you" : "No new likes yet"}</h3><ul class="x-list">${(liked || []).map((p) => `<li><div class="x-mrow"><span class="x-dot-ava" style="background:${grad(p.id)}">${avaInner(p)}</span><span><b>${esc(p.name)}, ${p.age}</b><small>${esc(p.town)}</small></span></div></li>`).join("")}</ul><p class="x-meta">Unlimited likes are on.</p></div>`;
    return;
  }
  $("gold-body").innerHTML = `<div class="x-stack">
    <div class="x-panel"><span class="x-badge">★ Gold</span><h3>${n} ${n === 1 ? "person has" : "people have"} already liked you</h3>
      <ul class="checklist">
        <li><span class="checklist__item">See who liked you</span></li>
        <li><span class="checklist__item">Unlimited likes <small>Free is ${LIMIT} a day</small></span></li>
        <li><span class="checklist__item">Weekly boost <small>Be seen first in your town</small></span></li>
      </ul>
    </div>
    <div class="x-panel"><span class="x-badge">Coming soon</span><h3>Gold is on its way</h3><p class="x-meta">Everything else in Mukwano Arcade is free. We'll let you know the moment Gold opens.</p></div></div>`;
  $("gold-body").querySelectorAll("[data-plan]").forEach((b) => (b.onclick = () => { S.plan = b.dataset.plan; renderGold(); }));
  $("gold-body").querySelectorAll("[data-pay]").forEach((b) => (b.onclick = () => pay(b.dataset.pay)));
}
function pay(method) {
  // Payments go live once the Mobile Money processor is connected (server-side Edge Function + webhook).
  $("pay-body").innerHTML = `<h2 id="pay-h">Gold is coming soon</h2><p>${esc(method)} payments open shortly. We'll let you know as soon as Gold is live.</p><button class="x-btn x-btn--main" id="pay-ok">OK</button>`;
  overlayOn("o-pay");
  $("pay-ok").onclick = () => overlayOff("o-pay");
}

/* ---------- profile ---------- */
function renderMe() {
  const u = S.me; if (!u) return;
  $("me").innerHTML = `<article class="x-card"><div class="x-ava" style="background:${grad(u.id)};height:180px" aria-hidden="true">${avaInner(u)}${S.gold ? '<span class="x-badge">★ Gold</span>' : ""}</div>
    <div class="x-card__body"><h3>${esc(u.name)}, ${ageFrom(u.birthdate)}</h3>
    <p class="x-meta">${esc(u.gender)} · interested in ${esc(u.seek)} · ${esc(u.town)}${u.verified ? " · ✓ Verified" : ""}</p>
    <p class="x-meta">Signed in with Google${S.email ? " as " + esc(S.email) : ""}</p>
    ${u.bio ? `<p>${esc(u.bio)}</p>` : ""}
    <div class="x-field"><span>Interests <small class="x-meta" id="me-int-count">${intCountLabel((u.interests || []).length)}</small></span>
      <div class="x-tags" id="me-ints">${interestButtons(u.interests || [])}</div>
      ${(u.interests || []).length < INT_MIN ? `<p class="x-hint">Your profile stays as it is until you save. Pick 3 to 5 interests so people can find common ground with you.</p>` : ""}
      <p class="x-err" id="me-int-err" role="alert"></p>
      <button class="x-btn" id="me-int-save" type="button" disabled>Save interests</button></div>
    <div class="x-field"><span>Looking for${u.intent ? "" : ' <small class="x-meta">pick one so the right people find you</small>'}</span>
      <div class="x-seg" id="me-intent">${Object.keys(INTENT_BTN).map((k) => `<button aria-pressed="${u.intent === k}" data-v="${k}">${INTENT_BTN[k]}</button>`).join("")}</div></div>
    <div class="x-field"><label for="p-town-q">Town${window.MK_TOWNS && !window.MK_TOWNS.isKnown(u.town) ? ' <small class="x-meta">pick yours from the list</small>' : ""}</label>
      <input class="x-input x-town-q" id="p-town-q" type="search" placeholder="Search: Ntinda, Gulu, Mbarara…" autocomplete="off" aria-label="Search towns" />
      <select id="p-town" aria-label="Town"></select>
      <small class="x-meta" data-town-none hidden>No town with that name. Pick the nearest one, or "Other".</small>
      <button class="x-btn" id="p-town-save" type="button" disabled>Save town</button></div></div></article>`;
  if (window.MK_TOWNS) {
    window.MK_TOWNS.wire($("p-town-q"), $("p-town"), u.town);
    const dirty = () => { $("p-town-save").disabled = !$("p-town").value || $("p-town").value === S.me.town; };
    $("p-town").addEventListener("change", dirty); $("p-town-q").addEventListener("input", dirty);
    $("p-town-save").onclick = async () => {
      const town = $("p-town").value; if (!town) return;
      busy($("p-town-save"), true, "Saving…");
      const { data, error } = await withTimeout(sb.from("profiles").update({ town }).eq("id", S.uid).select().single());
      busy($("p-town-save"), false);
      if (error) { toast(/BAD_TOWN/.test(error.message || "") ? "Choose your town from the list." : "Couldn't save. " + netMsg(error)); return; }
      S.me = data; renderMe(); toast("Town saved");
    };
  }
  $("me-intent").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b || b.dataset.v === S.me.intent) return;
    const { data, error } = await sb.from("profiles").update({ intent: b.dataset.v }).eq("id", S.uid).select().single();
    if (error) { toast("Couldn't save. Try again."); return; }
    S.me = data; renderMe(); toast("Saved");
  };
  const meInts = (u.interests || []).slice();
  const savedInts = (u.interests || []).slice().sort().join("\0");
  const syncMeInts = () => {
    $("me-int-count").textContent = intCountLabel(meInts.length);
    $("me-int-save").disabled = meInts.slice().sort().join("\0") === savedInts;
  };
  $("me-ints").onclick = (e) => {
    const b = e.target.closest("[data-int]"); if (!b) return;
    if (!toggleInterest(meInts, b.dataset.int)) return;
    b.setAttribute("aria-pressed", meInts.includes(b.dataset.int));
    $("me-int-err").textContent = "";
    syncMeInts();
  };
  $("me-int-save").onclick = async () => {
    if (meInts.length < INT_MIN) { $("me-int-err").textContent = INT_NEED; return; }
    busy($("me-int-save"), true, "Saving…");
    const { data, error } = await withTimeout(sb.from("profiles").update({ interests: meInts.slice() }).eq("id", S.uid).select().single());
    busy($("me-int-save"), false);
    if (error) { $("me-int-err").textContent = "Couldn't save. " + netMsg(error); $("me-int-save").disabled = false; return; }
    S.me = data; renderMe(); toast("Interests saved");
  };
  syncAdminNav();
  S.verifyP = renderVerify();
  renderAlertsPref();
  syncRail();
}

/* ---------- push alerts (new match, new message; admins: new selfie to review) ---------- */
const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const PUSH_OK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext && !!CFG.VAPID_PUBLIC_KEY;
function b64u(s) { const b = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); }
async function currentSub() {
  if (!PUSH_OK) return null;
  try { const r = await navigator.serviceWorker.getRegistration(); return r ? await r.pushManager.getSubscription() : null; } catch (_) { return null; }
}
async function saveSub(sub) {
  const j = sub.toJSON();
  const { error } = await withTimeout(sb.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_keys: j.keys }));
  return !error;
}
// Per-device: set only when the user taps "Turn off alerts". Sign-out unsubscribes without setting this.
const ALERTS_OFF_KEY = "mk-alerts-off";
function alertsOptedOut() {
  try { return localStorage.getItem(ALERTS_OFF_KEY) === "1"; } catch (_) { return false; }
}
function setAlertsOptedOut(off) {
  try { if (off) localStorage.setItem(ALERTS_OFF_KEY, "1"); else localStorage.removeItem(ALERTS_OFF_KEY); } catch (_) {}
}
async function linkPush() {
  if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register("/sw.js");
  const reg = await withTimeout(navigator.serviceWorker.ready, 10000);
  if (!reg || !reg.pushManager) throw new Error("no service worker");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(CFG.VAPID_PUBLIC_KEY) });
  if (!(await saveSub(sub))) throw new Error("save failed");
  return sub;
}
async function enableAlerts(btn) {
  if (!PUSH_OK) { toast(IOS ? "On iPhone, add Mukwano to your Home Screen first, then turn on alerts there." : "This browser can't show alerts."); return; }
  busy(btn, true, "Turning on…");
  try {
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    if (perm !== "granted") { $("alerts-ask").hidden = true; toast("Alerts are blocked. Allow notifications for this site in your browser settings."); return; }
    await linkPush();
    setAlertsOptedOut(false);
    $("alerts-ask").hidden = true;
    toast("Alerts are on");
  } catch (_) {
    toast("Couldn't turn on alerts. Check your connection and try again.");
  } finally { busy(btn, false); renderAlertsPref(); }
}
async function disableAlerts(btn) {
  busy(btn, true, "Turning off…");
  const sub = await currentSub();
  if (sub) { await withTimeout(sb.rpc("delete_push_subscription", { p_endpoint: sub.endpoint }), 8000); try { await sub.unsubscribe(); } catch (_) {} }
  setAlertsOptedOut(true);
  busy(btn, false);
  toast("Alerts are off on this phone");
  renderAlertsPref();
}
// Signing out (or deleting the account) stops alerts on this phone, so the next person never gets yours.
async function dropAlerts() {
  const sub = await currentSub(); if (!sub) return;
  await withTimeout(sb.rpc("delete_push_subscription", { p_endpoint: sub.endpoint }), 5000);
  try { await sub.unsubscribe(); } catch (_) {}
}
async function maybeAskAlerts() {
  if (!PUSH_OK || Notification.permission === "denied") return;
  if (Notification.permission === "granted") {
    $("alerts-ask").hidden = true;
    if (alertsOptedOut()) return;   // they turned alerts off in Profile; don't nag or re-enable
    const sub = await currentSub();
    if (sub) { saveSub(sub); return; }   // already on: keep this phone linked to whoever is signed in
    // Sign-out unsubscribed this phone. Permission is still granted, so restore quietly.
    try { await linkPush(); renderAlertsPref(); } catch (_) {}
    return;
  }
  let later = 0; try { later = +localStorage.getItem("mk-alerts-later") || 0; } catch (_) {}
  if (Date.now() - later < 7 * 864e5) return;
  $("alerts-ask").hidden = false;
}
$("alerts-on").onclick = () => enableAlerts($("alerts-on"));
$("alerts-later").onclick = () => { try { localStorage.setItem("mk-alerts-later", String(Date.now())); } catch (_) {} $("alerts-ask").hidden = true; };
async function renderAlertsPref() {
  const box = $("alerts-pref"); if (!box || !S.me) return;
  let h, btn = "";
  if (!PUSH_OK) h = `<h3>Alerts</h3><p class="x-meta">${IOS ? "On iPhone, add Mukwano Arcade to your Home Screen (Share, then Add to Home Screen) and open it from there to turn on alerts." : "This browser can't show alerts. Chrome on Android works best."}</p>`;
  else if (Notification.permission === "denied") h = `<h3>Alerts are blocked</h3><p class="x-meta">Allow notifications for this site in your browser settings, then come back here.</p>`;
  else if (await currentSub()) { h = `<h3>Alerts are on</h3><p class="x-meta">You get a ping on this phone for new matches and messages. Message text is never shown.</p>`; btn = `<button class="x-btn" id="alerts-off" type="button">Turn off alerts</button>`; }
  else { h = `<h3>Alerts are off</h3><p class="x-meta">Get a ping on this phone for new matches and messages. Message text is never shown.</p>`; btn = `<button class="x-btn x-btn--main" id="alerts-on2" type="button">Turn on alerts</button>`; }
  box.innerHTML = `<div class="x-panel">${h}${btn}</div>`;
  if ($("alerts-off")) $("alerts-off").onclick = () => disableAlerts($("alerts-off"));
  if ($("alerts-on2")) $("alerts-on2").onclick = () => enableAlerts($("alerts-on2"));
}

/* ---------- links from alerts: ?open=chat&m=12 | matches | admin ---------- */
function routeOpen(o) {
  if (!S.me || !o || !o.open) return false;
  if (o.open === "chat" && /^\d+$/.test(o.m || "")) { openChatById(o.m); return true; }
  if (o.open === "matches") { show("matches"); return true; }
  if (o.open === "plans") {
    show("plans");
    if (/^\d+$/.test(o.p || "")) setTimeout(() => openMeetup(+o.p), 0);
    return true;
  }
  if (o.open === "admin" && S.admin) { ADMIN.section = "verify"; show("admin"); return true; }
  return false;
}
async function openChatById(mid) {
  await refreshUnread();
  const m = S.matches.find((x) => String(x.match_id) === String(mid));
  if (m) openChat(m); else show("matches");
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "mk-open") return;
  const q = new URL(e.data.url, location.origin).searchParams;
  routeOpen({ open: q.get("open"), m: q.get("m"), p: q.get("p") });
});

/* ---------- selfie verification ---------- */
const VSTEP = { req: null };
async function renderVerify() {
  const box = $("verify"); const u = S.me; if (!u) return;
  if (u.verified) { box.innerHTML = `<div class="x-panel"><span class="x-badge">✓ Verified</span><p class="x-meta">Your profile shows the Verified badge.</p></div>`; syncRail(); return; }
  if (!u.photo_url) { box.innerHTML = `<div class="x-panel"><h3>Get verified</h3><p class="x-meta">Add a profile photo first, then take a quick selfie to get the ✓ badge.</p></div>`; return; }
  const { data } = await withTimeout(sb.from("verifications").select("id,status,pose,created_at").order("created_at", { ascending: false }).limit(1), 10000);
  const last = data && data[0];
  if (last && last.status === "pending") { box.innerHTML = `<div class="x-panel"><h3>Selfie under review</h3><p class="x-meta">Usually approved within a few hours. Your ✓ badge appears once it's approved, and then you can chat with your matches.</p></div>`; return; }
  const rejected = last && last.status === "rejected";
  box.innerHTML = `<div class="x-panel"><h3>Get the ✓ Verified badge</h3>
    <p class="x-meta">${rejected ? "Your last selfie wasn't approved. Make sure your face is clear and you're doing the pose. " : ""}You need the badge to chat with your matches. Take a quick selfie doing a pose we pick. Only our team sees it. Verified profiles show first in Discover.</p>
    <button class="x-btn x-btn--main" id="v-start">Start verification</button></div>`;
  $("v-start").onclick = startVerify;
}
async function startVerify() {
  busy($("v-start"), true, "Getting your pose…");
  const { data, error } = await sb.rpc("start_verification");
  if (error) {
    const m = error.message || "";
    toast(/TOO_MANY/.test(m) ? "Too many tries today. Try again tomorrow." : /PENDING/.test(m) ? "Your selfie is already under review." : "Couldn't start. Try again.");
    return renderVerify();
  }
  VSTEP.req = data[0];
  $("verify").innerHTML = `<div class="x-panel"><h3>Copy this pose</h3><p class="x-pose">${esc(VSTEP.req.pose)}</p>
    <p class="x-meta">Use your front camera. Face clearly visible, good light, no sunglasses or filters.</p>
    <label class="x-btn x-btn--main" for="v-file">Take selfie</label>
    <input type="file" id="v-file" accept="image/*" capture="user" hidden />
    <button class="x-btn" id="v-cancel">Cancel</button></div>`;
  $("v-cancel").onclick = renderVerify;
  $("v-file").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    if (!isAllowedPhoto(f)) return toast("That isn't a photo.");
    $("verify").querySelector(".x-panel").insertAdjacentHTML("beforeend", `<p class="x-meta" id="v-up">Uploading…</p>`);
    try {
      const jpg = await toJpeg(f, 1280);
      const path = `${S.uid}/${VSTEP.req.id}.jpg`;
      const { error: upErr } = await sb.storage.from("selfies").upload(path, jpg, { upsert: true, contentType: "image/jpeg" });
      if (upErr) throw upErr;
      const { error: subErr } = await sb.rpc("submit_verification", { vid: VSTEP.req.id });
      if (subErr) throw subErr;
      toast("Selfie sent. Usually approved within a few hours.");
    } catch (x) { toast("Selfie not sent: " + (x.message || x)); }
    renderVerify();
  };
}
// shrink and convert any photo (including iPhone HEIC, when the browser can decode it) to a JPEG under ~1 MB
function jpegFromSource(src, maxSide) {
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!w || !h) throw new Error("Couldn't read the photo");
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read the photo"))), "image/jpeg", 0.85);
  });
}
async function toJpeg(file, maxSide) {
  if (window.createImageBitmap) {
    try {
      const bmp = await createImageBitmap(file);
      try { return await jpegFromSource(bmp, maxSide); }
      finally { if (bmp.close) bmp.close(); }
    } catch (_) { /* fall through to Image(); some browsers can't bitmap HEIC */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      jpegFromSource(img, maxSide).then(resolve, reject).finally(() => URL.revokeObjectURL(url));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that photo. Try a JPG or PNG.")); };
    img.src = url;
  });
}
$("p-photo").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const err = checkPhoto(f);
  if (err) { toast(err); return; }
  toast("Uploading photo…");
  try { await uploadPhoto(f); toast("Photo updated"); renderMe(); } catch (x) { toast("Photo not saved: " + x.message); }
});

/* ---------- Plans: weekly prompt + Kampala meetups ---------- */
const PLAN_REASONS = ["Fake profile", "Asking for money", "Harassment", "Underage", "Other"];
let PLAN_CHAT = null;
let PLAN_MSGS = [];
function kampalaLocalValue(d) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
function kampalaWhen(iso) {
  return new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Kampala", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function plansErr(err) {
  const m = (err && err.message) || "";
  if (/NOT_VERIFIED/.test(m)) return "Verify your selfie first.";
  if (/RATE_LIMIT/.test(m)) return "Slow down a little, then try again.";
  if (/PLAN_FULL/.test(m)) return "This plan is full.";
  if (/BLOCKED/.test(m)) return "You can't join this plan.";
  if (/CHAT_CLOSED/.test(m)) return "This group chat is closed.";
  if (/NO_PROMPT/.test(m)) return "There's no question this week yet.";
  if (/BAD_TIME/.test(m)) return "Pick a day and time that is still ahead.";
  if (/HIDDEN/.test(m)) return "This isn't available.";
  return netMsg(err);
}
function verifyPlansGate() {
  const box = $("plans-verify"); if (!box) return;
  if (S.me && S.me.verified) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="x-panel"><h3>Get verified to join in</h3><p class="x-meta">You can look around Plans now. To answer the weekly question, create or join a meetup, or post in a group chat, verify your selfie first.</p><button class="x-btn x-btn--main" id="plans-go-verify" type="button">Get verified</button></div>`;
  $("plans-go-verify").onclick = goVerify;
}
function stopPlanChat() {
  if (PLAN_CHAT) { sb.removeChannel(PLAN_CHAT); PLAN_CHAT = null; }
}
function closePlan() { overlayOff("o-plan"); stopPlanChat(); }
$("o-plan").addEventListener("click", (e) => { if (e.target.id === "o-plan") closePlan(); });
async function loadPlans() {
  if (!$("plans-prompt")) return;
  verifyPlansGate();
  $("plans-prompt").innerHTML = `<p class="x-empty">Loading this week's question…</p>`;
  $("plans-meetups").innerHTML = `<p class="x-empty">Loading meetups…</p>`;
  const [pr, ans, meets] = await Promise.all([
    withTimeout(sb.rpc("plans_current_prompt")),
    withTimeout(sb.rpc("plans_prompt_answers")),
    withTimeout(sb.rpc("plans_list_meetups"))
  ]);
  if (pr.error || ans.error || meets.error) {
    const err = pr.error || ans.error || meets.error;
    $("plans-prompt").innerHTML = retryHtml(netMsg(err) + " Couldn't load Plans.", "plans-retry");
    $("plans-retry").onclick = loadPlans;
    $("plans-meetups").innerHTML = "";
    return;
  }
  renderPrompt(pr.data && pr.data[0], ans.data || []);
  renderMeetups(meets.data || []);
}
function renderPrompt(prompt, answers) {
  if (!prompt) {
    $("plans-prompt").innerHTML = `<div class="x-empty-card"><span class="x-empty-card__mark" aria-hidden="true">?</span><h3>No question this week yet</h3><p>When the team posts a new question, it will show up here. Check back soon.</p></div>`;
    return;
  }
  const verified = S.me && S.me.verified;
  const mine = prompt.my_answer || "";
  $("plans-prompt").innerHTML = `<article class="x-prompt-card">
      <p class="x-rail-kicker">This week's question</p>
      <h3>${esc(prompt.question)}</h3>
      ${verified
        ? `<label class="x-field"><span>${mine ? "Your answer" : "Your short answer"} <small class="x-meta" id="ans-count">${mine.length}/180</small></span><textarea id="ans-body" maxlength="180" placeholder="Keep it short and friendly">${esc(mine)}</textarea></label>
           <button class="x-btn x-btn--main" id="ans-save" type="button">${mine ? "Update answer" : "Post answer"}</button>`
        : `<p class="x-meta">Verify your selfie to post an answer. You can still read what others wrote.</p>`}
    </article>
    <h3 class="x-subhead">Answers</h3>
    <div class="x-stack" id="ans-list">${answers.length ? answers.map((a) => `<button class="x-answer" type="button" data-answer-user="${esc(a.user_id)}" data-answer-id="${a.id}">
        <span class="x-dot-ava" style="background:${grad(a.user_id)}">${avaInner(a)}</span>
        <span><b>${esc(a.name)}, ${a.age}</b>${a.verified ? ' <span class="x-badge">✓</span>' : ""}<small class="x-meta">${esc(a.town || "")}</small><div>${esc(a.body)}</div>${a.user_id !== S.uid ? `<small class="x-meta">Tap to view profile</small>` : ""}</span>
      </button>${a.user_id !== S.uid ? `<button class="x-btn" type="button" data-report-answer="${a.id}" style="min-height:36px">Report answer</button>` : ""}`).join("") : `<div class="x-empty-card"><h3>No answers yet</h3><p>Be the first to answer this week's question.</p></div>`}</div>`;
  if ($("ans-body")) $("ans-body").oninput = (e) => { $("ans-count").textContent = e.target.value.length + "/180"; };
  if ($("ans-save")) $("ans-save").onclick = saveAnswer;
  $("ans-list").onclick = (e) => {
    const r = e.target.closest("[data-report-answer]");
    if (r) { reportPlansItem("prompt_answer", +r.dataset.reportAnswer, "this answer"); return; }
    const b = e.target.closest("[data-answer-user]"); if (!b) return;
    if (b.dataset.answerUser === S.uid) return;
    openProfile(b.dataset.answerUser, "plans");
  };
}
async function saveAnswer() {
  const body = ($("ans-body").value || "").trim();
  if (!body) return toast("Write a short answer first.");
  busy($("ans-save"), true, "Saving…");
  const { error } = await withTimeout(sb.rpc("answer_weekly_prompt", { p_body: body }));
  busy($("ans-save"), false);
  if (error) return toast(plansErr(error));
  toast("Answer posted");
  loadPlans();
}
function renderMeetups(list) {
  $("plans-meetups").innerHTML = list.length
    ? list.map((p) => `<button class="x-meetup${p.interest_match ? " is-match" : ""}" type="button" data-plan="${p.id}">
        <div class="x-meetup-meta">${p.interest_match ? '<span class="x-mini is-shared">Matches your interests</span>' : ""}<span class="x-mini">${esc(p.interest)}</span><span class="x-mini">${p.member_count}/${p.capacity} going</span></div>
        <h3>${esc(p.title)}</h3>
        <p class="x-meta">${esc(kampalaWhen(p.starts_at))} · ${esc(p.place)}</p>
        <p class="x-meta">Hosted by ${esc(p.host_name)}${p.joined ? " · You're in" : ""}</p>
      </button>`).join("")
    : `<div class="x-empty-card"><span class="x-empty-card__mark" aria-hidden="true">☰</span><h3>No meetups yet</h3><p>Create a plan for coffee, football, or a walk in a public place in Kampala.</p></div>`;
}
$("plans-meetups").addEventListener("click", (e) => {
  const b = e.target.closest("[data-plan]"); if (b) openMeetup(+b.dataset.plan);
});
$("plans-create").onclick = () => openCreatePlan();
function requireVerifiedPlans() {
  if (S.me && S.me.verified) return true;
  toast("Verify your selfie to do that.");
  goVerify();
  return false;
}
function openCreatePlan() {
  if (!requireVerifiedPlans()) return;
  const min = kampalaLocalValue(new Date(Date.now() + 60 * 60 * 1000));
  $("plan-body").innerHTML = `<h2 id="plan-h">Create a plan</h2>
    <p class="x-hint">Meet in a public place in Kampala. Don't share a home address.</p>
    <label class="x-field"><span>Title</span><input class="x-input" id="pl-title" maxlength="80" placeholder="Sunday Rolex and a walk" /></label>
    <label class="x-field"><span>Interest</span><select id="pl-int">${INTERESTS.map((i) => `<option value="${esc(i)}">${esc(i)}</option>`).join("")}</select></label>
    <label class="x-field"><span>Day and time (Kampala)</span><input class="x-input" id="pl-when" type="datetime-local" min="${min}" /></label>
    <label class="x-field"><span>Public place</span><input class="x-input" id="pl-place" maxlength="80" placeholder="Acacia Mall food court" /></label>
    <label class="x-field"><span>Group size</span><input class="x-input" id="pl-cap" type="number" min="2" max="20" value="6" /></label>
    <p class="x-err" id="pl-err" role="alert"></p>
    <button class="x-btn x-btn--main" id="pl-save" type="button">Publish plan</button>
    <button class="x-btn" id="pl-cancel" type="button">Cancel</button>`;
  overlayOn("o-plan");
  $("pl-cancel").onclick = closePlan;
  $("pl-save").onclick = savePlan;
}
async function savePlan() {
  const title = $("pl-title").value.trim(), interest = $("pl-int").value, when = $("pl-when").value, place = $("pl-place").value.trim(), cap = +$("pl-cap").value;
  let err = "";
  if (title.length < 3) err = "Add a short title.";
  else if (!when) err = "Pick a day and time.";
  else if (place.length < 3) err = "Name a public place in Kampala.";
  else if (!(cap >= 2 && cap <= 20)) err = "Group size must be between 2 and 20.";
  $("pl-err").textContent = err; if (err) return;
  const starts = new Date(when + ":00+03:00").toISOString();
  busy($("pl-save"), true, "Publishing…");
  const { data, error } = await withTimeout(sb.rpc("create_meetup", { p_title: title, p_interest: interest, p_starts_at: starts, p_place: place, p_capacity: cap }));
  busy($("pl-save"), false);
  if (error) { $("pl-err").textContent = plansErr(error); return; }
  toast("Plan published");
  overlayOff("o-plan", { keepHistory: true });
  stopPlanChat();
  loadPlans();
  if (data) openMeetup(data);
}
async function openMeetup(id) {
  $("plan-body").innerHTML = `<p class="x-empty">Loading plan…</p>`;
  overlayOn("o-plan");
  const [{ data: rows, error }, att, msgs] = await Promise.all([
    withTimeout(sb.rpc("meetup_detail", { p_plan_id: id })),
    withTimeout(sb.rpc("meetup_attendees", { p_plan_id: id })),
    withTimeout(sb.rpc("meetup_messages", { p_plan_id: id }))
  ]);
  const p = rows && rows[0];
  if (error || !p) { $("plan-body").innerHTML = `<h2 id="plan-h">Plan</h2><p>Couldn't load this plan.</p><button class="x-btn" id="pl-cancel">Close</button>`; $("pl-cancel").onclick = closePlan; return; }
  const people = att.data || [];
  PLAN_MSGS = msgs.data || [];
  const canJoin = !p.joined && p.status === "open" && new Date(p.starts_at) > new Date() && p.member_count < p.capacity;
  $("plan-body").innerHTML = `<h2 id="plan-h">${esc(p.title)}</h2>
    <p class="x-meta">${esc(p.interest)} · ${esc(kampalaWhen(p.starts_at))} Kampala · ${esc(p.place)}</p>
    <p class="x-meta">${p.member_count} of ${p.capacity} going${p.status !== "open" ? " · " + esc(p.status) : ""}</p>
    <p class="x-hint">Meet in a public place. Tell a friend where you're going, and don't send money.</p>
    ${!p.joined ? `<p class="x-meta">You'll see who's going after you join.</p>` : ""}
    <div class="x-stack" id="pl-people">${people.map((u) => `<button class="x-mrow" type="button" data-att="${esc(u.id)}"><span class="x-dot-ava" style="background:${grad(u.id)}">${avaInner(u)}</span><span><b>${esc(u.name)}, ${u.age}</b><small>${u.host ? "Host · " : ""}${esc(u.town || "")}</small></span></button>`).join("")}</div>
    ${p.joined ? `<div class="x-chat x-plan-chat" id="pl-chat"></div>
      ${p.chat_open ? `<form class="x-compose" id="pl-compose" style="position:static"><input class="x-input" id="pl-msg" maxlength="1000" placeholder="Message the group" /><button class="x-btn x-btn--main" type="submit">Send</button></form>` : `<p class="x-meta">This group chat is closed.</p>`}` : ""}
    <p class="x-err" id="pl-err" role="alert"></p>
    <div class="x-plans-actions">
      ${canJoin ? `<button class="x-btn x-btn--main" id="pl-join" type="button">Join plan</button>` : ""}
      ${p.joined && !p.mine ? `<button class="x-btn" id="pl-leave" type="button">Leave</button>` : ""}
      ${p.mine && p.status === "open" ? `<button class="x-btn x-btn--danger" id="pl-host-cancel" type="button">Cancel plan</button>` : ""}
      ${!p.mine ? `<button class="x-btn" id="pl-report" type="button">Report plan</button>` : ""}
      <button class="x-btn" id="pl-cancel" type="button">Close</button>
    </div>`;
  $("pl-cancel").onclick = closePlan;
  $("pl-people").onclick = (e) => {
    const b = e.target.closest("[data-att]"); if (!b || b.dataset.att === S.uid) return;
    if (!p.meetup_done && !p.joined) { openProfile(b.dataset.att, "plans"); return; }
    openProfile(b.dataset.att, "plans");
  };
  if ($("pl-join")) $("pl-join").onclick = () => joinMeetup(p);
  if ($("pl-leave")) $("pl-leave").onclick = () => leaveMeetup(p.id);
  if ($("pl-host-cancel")) $("pl-host-cancel").onclick = () => cancelMeetup(p.id);
  if ($("pl-report")) $("pl-report").onclick = () => reportPlansItem("plan", p.id, "this plan");
  if (p.joined) {
    renderPlanChat();
    startPlanChat(p.id);
    if ($("pl-compose")) $("pl-compose").onsubmit = (e) => { e.preventDefault(); sendPlanMsg(p.id); };
    if ($("pl-chat")) $("pl-chat").onclick = (e) => {
      const b = e.target.closest("[data-report-msg]"); if (b) reportPlansItem("plan_message", +b.dataset.reportMsg, "this message");
    };
  }
}
function renderPlanChat() {
  const log = $("pl-chat"); if (!log) return;
  log.innerHTML = PLAN_MSGS.length
    ? PLAN_MSGS.map((x) => `<div class="x-msg x-msg--${x.sender_id === S.uid ? "me" : "them"}"><small class="x-meta">${esc(x.sender_name || "")}</small><div>${esc(x.body)}</div>${x.sender_id !== S.uid ? `<button class="x-msg-retry" type="button" data-report-msg="${x.id}">Report</button>` : ""}</div>`).join("")
    : `<p class="x-empty">Say hello to the group.</p>`;
  log.scrollTop = 1e6;
}
function startPlanChat(planId) {
  stopPlanChat();
  PLAN_CHAT = sb.channel("plan-" + planId)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_messages", filter: "plan_id=eq." + planId }, (ev) => {
      const msg = ev.new; if (!msg || PLAN_MSGS.some((x) => x.id === msg.id)) return;
      PLAN_MSGS.push({ id: msg.id, sender_id: msg.sender_id, sender_name: msg.sender_id === S.uid ? S.me.name : "", body: msg.body, created_at: msg.created_at });
      renderPlanChat();
    })
    .subscribe();
}
async function sendPlanMsg(planId) {
  const input = $("pl-msg"); const body = (input.value || "").trim(); if (!body) return;
  input.value = "";
  const { error } = await withTimeout(sb.rpc("send_plan_message", { p_plan_id: planId, p_body: body }));
  if (error) { input.value = body; toast(plansErr(error)); if (/NOT_VERIFIED/.test(error.message || "")) goVerify(); return; }
  const { data } = await withTimeout(sb.rpc("meetup_messages", { p_plan_id: planId }));
  PLAN_MSGS = data || PLAN_MSGS;
  renderPlanChat();
}
async function joinMeetup(p) {
  if (!requireVerifiedPlans()) return;
  if (!confirm("Join this plan? Meet in a public place, like " + p.place + ".")) return;
  const { error } = await withTimeout(sb.rpc("join_meetup", { p_plan_id: p.id }));
  if (error) { $("pl-err").textContent = plansErr(error); return; }
  toast("You're in");
  openMeetup(p.id);
  loadPlans();
}
async function leaveMeetup(id) {
  const { error } = await withTimeout(sb.rpc("leave_meetup", { p_plan_id: id }));
  if (error) { toast(plansErr(error)); return; }
  toast("You left the plan");
  closePlan();
  loadPlans();
}
async function cancelMeetup(id) {
  if (!confirm("Cancel this plan for everyone?")) return;
  const { error } = await withTimeout(sb.rpc("cancel_meetup", { p_plan_id: id }));
  if (error) { toast(plansErr(error)); return; }
  toast("Plan cancelled");
  closePlan();
  loadPlans();
}
function reportPlansItem(kind, id, label) {
  $("menu-body").innerHTML = `<h2 id="menu-h">Why are you reporting ${esc(label)}?</h2><p class="x-meta">Reports are private.</p>${PLAN_REASONS.map((r) => `<button class="x-btn" data-reason="${r}">${r}</button>`).join("")}<p class="x-err" id="rep-err" role="alert"></p><button class="x-btn" id="m-cancel2">Cancel</button>`;
  overlayOn("o-menu");
  $("m-cancel2").onclick = closeMenu;
  $("menu-body").querySelectorAll("[data-reason]").forEach((b) => (b.onclick = async () => {
    const { error } = await withTimeout(sb.rpc("report_plans_item", { p_kind: kind, p_id: id, p_reason: b.dataset.reason }));
    if (error) { $("rep-err").textContent = "Couldn't send your report. Try again."; return; }
    $("menu-body").innerHTML = `<h2 id="menu-h">Thanks for telling us</h2><p>We'll review your report.</p><button class="x-btn" id="m-done">Done</button>`;
    $("m-done").onclick = closeMenu;
  }));
}

/* ---------- admin (only visible to users in the admins table; the database checks it too) ---------- */
function rpcMissing(err) {
  const m = ((err && (err.message || err.code)) || "") + " " + ((err && err.details) || "");
  return /PGRST202|42883|could not find|schema cache|does not exist/i.test(m);
}
function adminRoot() { return $("admin-dash"); }
async function openAdminUser(uid) {
  if (!uid) return;
  $("menu-body").innerHTML = `<h2 id="menu-h">Profile</h2><p class="x-meta">Loading…</p>`;
  overlayOn("o-menu");
  const { data, error } = await withTimeout(sb.rpc("admin_user_profile", { p_id: uid }));
  if (error) {
    $("menu-body").innerHTML = `<h2 id="menu-h">Profile</h2><p class="x-meta">${esc(rpcMissing(error) ? "User lookup needs the latest database update." : error.message)}</p><button class="x-btn" id="admin-prof-close" type="button">Close</button>`;
    $("admin-prof-close").onclick = closeMenu;
    return;
  }
  const u = Array.isArray(data) ? data[0] : data;
  $("menu-body").innerHTML = window.MK_ADMIN.profileSheet(u, safePhoto);
  bindAdminActions($("menu-body"));
  if ($("admin-prof-close")) $("admin-prof-close").onclick = closeMenu;
}
function bindAdminActions(root) {
  if (!root) return;
  root.querySelectorAll("[data-vok],[data-vno]").forEach((b) => (b.onclick = async () => {
    const ok = !!b.dataset.vok;
    const { error: e } = await sb.rpc("admin_review_verification", { vid: +(b.dataset.vok || b.dataset.vno), approve: ok });
    toast(e ? e.message : ok ? "Approved ✓" : "Rejected"); renderAdmin();
  }));
  root.querySelectorAll("[data-revoke]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Remove this person's ✓ badge? They won't be able to chat until verified again.")) return;
    const { error: e } = await withTimeout(sb.rpc("admin_revoke_verification", { vid: +b.dataset.revoke }));
    toast(e ? e.message : "Badge removed"); renderAdmin();
  }));
  root.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.rpc("admin_close_reports_on", { uid: b.dataset.restore, new_status: "dismissed" });
    toast(e ? e.message : "Restored"); closeMenu(); renderAdmin();
  }));
  root.querySelectorAll("[data-verify]").forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.rpc("admin_set_verified", { uid: b.dataset.verify, value: b.dataset.v === "1" });
    toast(e ? e.message : "Saved"); closeMenu(); renderAdmin();
  }));
  root.querySelectorAll("[data-close]").forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.rpc("admin_set_report_status", { report_id: +b.dataset.close, new_status: "reviewed" });
    toast(e ? e.message : "Marked reviewed"); renderAdmin();
  }));
  root.querySelectorAll("[data-user]").forEach((b) => (b.onclick = () => openAdminUser(b.dataset.user)));
  bindModerationActions(root);
  if ($("admin-prompt-save") && root.contains($("admin-prompt-save"))) $("admin-prompt-save").onclick = async () => {
    const q = ($("admin-prompt-q").value || "").trim();
    const { error: e } = await sb.rpc("admin_publish_prompt", { p_question: q });
    toast(e ? plansErr(e) : "Question published"); renderAdmin();
  };
  root.querySelectorAll("[data-plans-rm]").forEach((b) => (b.onclick = async () => {
    const { error: e } = await sb.rpc("admin_remove_plans_item", { p_kind: b.dataset.plansRm, p_id: +b.dataset.plansId });
    toast(e ? e.message : "Removed"); renderAdmin();
  }));
}
async function renderAdmin() {
  if (!S.admin || !window.MK_ADMIN) return;
  const root = adminRoot();
  if (!root) return;
  window.MK_ADMIN.render(root, { section: ADMIN.section, loading: true, adminName: S.me && S.me.name });
  const [{ data: vq }, { data: hid }, { data: ic }, { data: aa }, { data: pq }, { data: curPrompt }, statsRes, seriesRes, usersRes] = await Promise.all([
    sb.rpc("admin_verifications"), sb.rpc("admin_hidden"), sb.rpc("admin_intent_counts"), sb.rpc("admin_auto_approvals"),
    sb.rpc("admin_plans_queue"), sb.rpc("plans_current_prompt"),
    sb.rpc("admin_dashboard_stats"), sb.rpc("admin_signup_series", { p_days: 30 }),
    sb.rpc("admin_list_users", { p_query: ADMIN.query, p_limit: 40, p_offset: 0, p_filter: ADMIN.filter })
  ].map((p) => withTimeout(p)));
  const queue = vq || [], hidden = hid || [], autos = aa || [];
  const alertsOn = !!(await currentSub());
  const signed = {};
  if (queue.length) {
    const { data: urls } = await sb.storage.from("selfies").createSignedUrls(queue.map((v) => v.selfie_path), 600);
    (urls || []).forEach((x) => { if (x.signedUrl) signed[x.path] = x.signedUrl; });
  }
  const { data, error } = await withTimeout(sb.rpc("admin_reports"));
  if (error) {
    root.innerHTML = `<div class="x-panel"><h3>Admin</h3><p class="x-meta">${esc(error.message)}</p><button class="x-btn" type="button" id="admin-retry">Retry</button></div>`;
    $("admin-retry").onclick = renderAdmin;
    return;
  }
  if (usersRes && usersRes.error) {
    const retryUsers = await withTimeout(sb.rpc("admin_list_users", { p_query: ADMIN.query, p_limit: 40, p_offset: 0 }));
    if (!retryUsers.error) {
      usersRes.data = retryUsers.data;
      usersRes.error = null;
      ADMIN.moderationReady = false;
    }
  } else {
    ADMIN.moderationReady = true;
  }
  ADMIN.fallback = rpcMissing(statsRes && statsRes.error) || rpcMissing(usersRes && usersRes.error);
  const statsRow = statsRes && statsRes.data && (Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data);
  window.MK_ADMIN.render(root, {
    section: ADMIN.section,
    adminName: S.me && S.me.name,
    fallback: ADMIN.fallback,
    stats: statsRow || {},
    series: (seriesRes && seriesRes.data) || [],
    intents: ic || [],
    queue, hidden, autos, signed, alertsOn, safePhoto,
    reports: data || [],
    users: (usersRes && usersRes.data) || [],
    userQuery: ADMIN.query,
    userFilter: ADMIN.filter,
    moderationReady: ADMIN.moderationReady,
    plansQueue: pq || [],
    prompt: curPrompt && curPrompt[0]
  });
  root.querySelectorAll("[data-admin-sec]").forEach((b) => (b.onclick = () => { ADMIN.section = b.dataset.adminSec; renderAdmin(); }));
  if ($("admin-open-app")) $("admin-open-app").onclick = () => show("discover");
  if ($("admin-user-search")) $("admin-user-search").onclick = () => { ADMIN.query = ($("admin-user-q").value || "").trim(); renderAdmin(); };
  if ($("admin-user-q")) $("admin-user-q").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); ADMIN.query = ($("admin-user-q").value || "").trim(); renderAdmin(); } };
  root.querySelectorAll("[data-user-filter]").forEach((b) => (b.onclick = () => { ADMIN.filter = b.dataset.userFilter || ""; renderAdmin(); }));
  bindAdminActions(root);
}
function moderationErr(err) {
  const m = ((err && err.message) || "") + " " + ((err && err.hint) || "");
  if (/CANNOT_SANCTION_ADMIN/.test(m)) return "Staff accounts cannot be suspended or banned.";
  if (/ALREADY_BANNED/.test(m)) return "This person is already banned.";
  if (/BAD_REASON/.test(m)) return "Write a short reason, at least 3 characters.";
  if (/BAD_DURATION/.test(m)) return "Pick 1, 3, 7, or 30 days.";
  if (/NOT_SUSPENDED/.test(m)) return "This person is not suspended.";
  if (/NOT_BANNED/.test(m)) return "This person is not banned.";
  if (rpcMissing(err)) return "Suspend and ban need the latest database update.";
  return (err && err.message) || "Something went wrong.";
}
function bindModerationActions(root) {
  if (!root || !window.MK_ADMIN) return;
  const openConfirm = (kind, uid) => {
    const start = async () => {
      let u = { id: uid, name: "this person" };
      const { data } = await withTimeout(sb.rpc("admin_user_profile", { p_id: uid }));
      if (data) u = Array.isArray(data) ? data[0] : data;
      $("menu-body").innerHTML = window.MK_ADMIN.confirmSheet(kind, u);
      overlayOn("o-menu");
      if ($("mod-cancel")) $("mod-cancel").onclick = closeMenu;
      if ($("mod-confirm")) $("mod-confirm").onclick = async () => {
        const reason = (($("mod-reason") && $("mod-reason").value) || "").trim();
        const days = +(($("mod-days") && $("mod-days").value) || 7);
        if ((kind === "suspend" || kind === "ban") && reason.length < 3) {
          if ($("mod-err")) $("mod-err").textContent = "Write a short reason, at least 3 characters.";
          return;
        }
        busy($("mod-confirm"), true, "Saving…");
        let error = null;
        if (kind === "suspend") ({ error } = await withTimeout(sb.rpc("admin_suspend_user", { p_id: uid, p_days: days, p_reason: reason })));
        else if (kind === "ban") ({ error } = await withTimeout(sb.rpc("admin_ban_user", { p_id: uid, p_reason: reason })));
        else if (kind === "unsuspend") ({ error } = await withTimeout(sb.rpc("admin_unsuspend_user", { p_id: uid })));
        else ({ error } = await withTimeout(sb.rpc("admin_unban_user", { p_id: uid })));
        busy($("mod-confirm"), false);
        if (error) {
          if ($("mod-err")) $("mod-err").textContent = moderationErr(error);
          else toast(moderationErr(error));
          return;
        }
        closeMenu();
        toast(kind === "suspend" ? "Suspended" : kind === "ban" ? "Banned" : kind === "unsuspend" ? "Unsuspended" : "Unbanned");
        renderAdmin();
      };
    };
    start();
  };
  root.querySelectorAll("[data-suspend]").forEach((b) => (b.onclick = () => openConfirm("suspend", b.dataset.suspend)));
  root.querySelectorAll("[data-ban]").forEach((b) => (b.onclick = () => openConfirm("ban", b.dataset.ban)));
  root.querySelectorAll("[data-unsuspend]").forEach((b) => (b.onclick = () => openConfirm("unsuspend", b.dataset.unsuspend)));
  root.querySelectorAll("[data-unban]").forEach((b) => (b.onclick = () => openConfirm("unban", b.dataset.unban)));
}

const SWITCH_SLOW_MS = window.MK_SWITCH_SLOW_MS || 1500;
const SWITCH_FAIL_MS = window.MK_SWITCH_FAIL_MS || 8000;
const SWITCH_MS = window.MK_SWITCH_MS || 12000;
let switchSlowTimer = 0, switchFailTimer = 0, switchTimer = 0;
function clearSwitchTimers() {
  clearTimeout(switchSlowTimer);
  clearTimeout(switchFailTimer);
  clearTimeout(switchTimer);
  switchSlowTimer = switchFailTimer = switchTimer = 0;
}
function restoreAccountButtons() {
  ["logout", "logout-nav", "switch-acct", "switch-acct-nav"].forEach((id) => busy($(id), false));
}
function holdBoot(msg) {
  const root = document.documentElement;
  root.classList.add("mk-boot");
  root.classList.remove("mk-boot-fail", "mk-boot-slow");
  if (window.MK_BOOT) {
    window.MK_BOOT.pending = true;
    window.MK_BOOT.doneCalled = false;
  }
  const boot = $("v-boot");
  if (boot) boot.setAttribute("aria-busy", "true");
  const fail = $("boot-fail");
  if (fail) fail.hidden = true;
  const visible = $("boot-msg");
  const status = $("boot-status");
  if (visible) visible.textContent = msg;
  if (status) status.textContent = msg;
}
function showSwitchEscape(msg) {
  if (!switchingAccount) return;
  const root = document.documentElement;
  root.classList.add("mk-boot-fail");
  const visible = $("boot-msg");
  const status = $("boot-status");
  if (visible) visible.textContent = msg;
  if (status) status.textContent = msg;
  const boot = $("v-boot");
  if (boot) boot.setAttribute("aria-busy", "false");
  const fail = $("boot-fail");
  if (fail) fail.hidden = false;
  const retry = $("boot-retry");
  const welcome = $("boot-welcome");
  if (retry) retry.onclick = () => location.reload();
  if (welcome) welcome.onclick = () => failSwitch("Account switch was cancelled. Continue with Google to sign in.");
}
function armSwitchWatch() {
  clearSwitchTimers();
  switchSlowTimer = setTimeout(() => {
    if (switchingAccount && document.documentElement.classList.contains("mk-boot")) {
      document.documentElement.classList.add("mk-boot-slow");
    }
  }, SWITCH_SLOW_MS);
  switchFailTimer = setTimeout(() => {
    showSwitchEscape("Switching accounts is taking longer than usual.");
  }, SWITCH_FAIL_MS);
  switchTimer = setTimeout(() => {
    if (switchingAccount) failSwitch("Switching accounts is taking too long. Continue with Google to sign in.");
  }, SWITCH_MS);
}
function failSwitch(message) {
  clearSwitchTimers();
  switchingAccount = false;
  restoreAccountButtons();
  finishBoot();
  show("welcome");
  $("auth-err").textContent = message;
}
async function endSession() {
  await withTimeout(dropAlerts(), 6000);
  await withTimeout(sb.auth.signOut(), 8000);          // fires SIGNED_OUT, which resets state
  resetState();
}
async function signOutNow(btn) {
  switchingAccount = false;
  busy(btn, true, "Signing out…");
  await endSession();
  busy(btn, false);
  show("welcome");
  toast("Signed out");
}
async function switchAccountNow(btn) {
  switchingAccount = true;
  busy(btn, true, "Switching…");
  holdBoot("Opening Google to switch accounts…");
  armSwitchWatch();
  try {
    await endSession();
    if (!switchingAccount) return;
    const { error } = await startGoogleSignIn({ chooseAccount: true });
    if (error) throw error;
    // on success the browser leaves for Google's account chooser
  } catch (e) {
    failSwitch("Couldn't start switching accounts. Continue with Google and pick a different account.");
  }
}
// Back from Google's account chooser can restore this page from the back-forward cache
// with the switch loader still held. Drop that stuck state and show welcome.
window.addEventListener("pageshow", (event) => {
  if (!event.persisted || !switchingAccount) return;
  failSwitch("Account switch was cancelled. Continue with Google to sign in.");
});
["logout", "logout-nav"].forEach((id) => { if ($(id)) $(id).onclick = () => signOutNow($(id)); });
["switch-acct", "switch-acct-nav"].forEach((id) => { if ($(id)) $(id).onclick = () => switchAccountNow($(id)); });

/* ---------- delete my account ---------- */
// Removes the user's own files first (Storage API), then deletes the auth user;
// every table cascades from it. See delete_my_account() in schema.sql.
$("del-acct").onclick = () => { $("del-confirm").value = ""; $("del-err").textContent = ""; $("del-go").disabled = true; overlayOn("o-del"); $("del-confirm").focus(); };
$("del-cancel").onclick = () => overlayOff("o-del");
$("del-confirm").oninput = () => { $("del-go").disabled = $("del-confirm").value.trim().toUpperCase() !== "DELETE"; };
async function removeMyFiles(bucket) {
  const listed = await sb.storage.from(bucket).list(S.uid, { limit: 100 });
  if (listed.error) throw listed.error;
  const names = (listed.data || []).filter((f) => f.name).map((f) => `${S.uid}/${f.name}`);
  if (!names.length) return;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await sb.storage.from(bucket).remove(names);
    if (!error) return;
    lastErr = error;
  }
  throw lastErr || new Error("Couldn't delete stored photos");
}
$("del-go").onclick = async () => {
  if (!S.uid) return;
  busy($("del-go"), true, "Deleting…"); $("del-err").textContent = "";
  try {
    try {
      await removeMyFiles("avatars");
      await removeMyFiles("selfies");
    } catch (_) {
      $("del-err").textContent = "Couldn't delete your photos. Check your connection and try again. Your account was not deleted.";
      return;
    }
    const sub = await currentSub();
    const { error } = await sb.rpc("delete_my_account");
    if (error) throw error;
    if (sub) sub.unsubscribe().catch(() => {});   // the saved alert address went with the account
    await sb.auth.signOut().catch(() => {});
    overlayOff("o-del", { keepHistory: true });
    resetState(); show("welcome"); toast("Your account has been deleted");
  } catch (e) {
    $("del-err").textContent = "Couldn't delete your account. Check your connection and try again.";
  } finally { busy($("del-go"), false); }
};

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  document.querySelectorAll(".x-overlay.is-on").forEach((o) => {
    if (o.id === "o-safety") return; // must tap "Got it" so the acknowledgement is recorded
    if (o.id === "o-prof") closeProfile();
    else if (o.id === "o-plan") closePlan();
    else if (o.id === "o-menu") closeMenu();
    else overlayOff(o.id);
  });
});

if (window.MK_NAV) {
  window.MK_NAV.bind({
    isChat: () => isOn("chat"),
    chatKey: () => (S.chat && S.chat.match_id != null ? String(S.chat.match_id) : null),
    closeChat: () => show("matches"),
    prepareMatches: () => { if (S.me) loadMatches(); },
    reopenChat: (key) => { if (S.me && key) openChatById(key); },
    topOverlay,
    closeOverlay: (id) => {
      if (id === "o-safety") return;
      if (id === "o-prof") closeProfile();
      else if (id === "o-plan") closePlan();
      else if (id === "o-menu") closeMenu();
      else overlayOff(id);
    }
  });
}

/* ---------- resume an existing session ---------- */
// Belt and braces for older supabase-js builds that don't emit INITIAL_SESSION.
withTimeout(sb.auth.getSession()).then((result) => {
  if (result && result.error && result.error.message === "TIMEOUT") {
    if (window.MK_BOOT && window.MK_BOOT.pending) window.MK_BOOT.fail("Still opening your account.");
    return;
  }
  const session = result && result.data && result.data.session;
  if (session) afterSignIn(session.user);
  else if (!signedInAs) finishBoot();
});
