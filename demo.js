      (function () {
        if (window.MK_BOOT) window.MK_BOOT.done();
        const $ = (id) => document.getElementById(id);
        const INTERESTS = [
          "Music", "Church", "Football", "Cooking", "Travel", "Business", "Movies", "Fitness",
          "Road Trips", "Cafes & Food", "Reading", "Tech", "Photography", "Fashion", "Comedy",
          "Nature & Hiking", "Dancing", "Gaming", "Art & Culture", "Volunteering"
        ];
        const INT_MIN = 3, INT_MAX = 5;
        const intCountLabel = (n) => n + "/5 picked · choose 3–5";
        const INT_NEED = "Pick at least 3 interests so people can see what you have in common.";
        const GRADS = [
          "linear-gradient(135deg,#8e1b2b,#d4a017)", "linear-gradient(135deg,#5c0f1b,#c0392b)",
          "linear-gradient(135deg,#b8860b,#8e1b2b)", "linear-gradient(135deg,#6d1a36,#e07a3f)",
          "linear-gradient(135deg,#3d0c14,#a87500)"
        ];
        const PROFILES = [
          { id: 1, name: "Nakato", age: 24, town: "Kampala", g: "Woman", km: 3, bio: "Rolex at midnight, gospel on Sunday. Looking for someone who laughs loud.", ints: ["Music", "Church", "Cooking"], ver: true, likes: true },
          { id: 2, name: "Achieng", age: 27, town: "Gulu", g: "Woman", km: 4, bio: "Teacher by day, malakwang chef by night. Tell me your favourite song.", ints: ["Cooking", "Music", "Travel"], ver: false, likes: false },
          { id: 3, name: "Nambi", age: 23, town: "Mukono", g: "Woman", km: 12, bio: "Final-year student at UCU. Weekend hikes and Nollywood marathons.", ints: ["Movies", "Nature & Hiking", "Church"], ver: true, likes: true },
          { id: 4, name: "Atim", age: 25, town: "Kampala", g: "Woman", km: 6, bio: "Running a small fashion business in Kikuubo. Ambitious and kind.", ints: ["Business", "Fashion", "Music"], ver: false, likes: false },
          { id: 5, name: "Apio", age: 29, town: "Mbale", g: "Woman", km: 9, bio: "Nurse who loves Sipi Falls weekends. Honesty above everything.", ints: ["Travel", "Fitness", "Cooking"], ver: true, likes: true },
          { id: 6, name: "Mugisha", age: 29, town: "Mbarara", g: "Man", km: 8, bio: "Dairy farmer and Cranes fan. I make the best matooke in Ankole.", ints: ["Football", "Cooking", "Business"], ver: true, likes: true },
          { id: 7, name: "Okello", age: 31, town: "Gulu", g: "Man", km: 5, bio: "Software dev, church choir tenor. Let's get coffee and talk dreams.", ints: ["Music", "Tech", "Cafes & Food"], ver: false, likes: false },
          { id: 8, name: "Wasswa", age: 28, town: "Entebbe", g: "Man", km: 2, bio: "Pilot in training. Lake Victoria sunsets are my happy place.", ints: ["Travel", "Fitness", "Movies"], ver: true, likes: true },
          { id: 9, name: "Ssebunya", age: 30, town: "Wakiso", g: "Man", km: 7, bio: "Gym in the morning, Arsenal in the evening. Looking for something real.", ints: ["Fitness", "Football", "Movies"], ver: false, likes: true },
          { id: 10, name: "Tumusiime", age: 33, town: "Kampala", g: "Man", km: 4, bio: "Banker who cooks on weekends. Family matters to me.", ints: ["Business", "Cooking", "Church"], ver: true, likes: false }
        ];
        const REPLIES = [
          "Hello! So happy we matched 😊", "Ah, that's nice! How has your day been?",
          "I love that. What do you do for fun on weekends?", "Haha, you're funny! Tell me more.",
          "Maybe we can meet for coffee somewhere public sometime?", "Webale! Talk soon 🙂"
        ];
        const LIMIT = 20;
        const S = { email: "demo.user@gmail.com", user: null, photo: "", filter: { min: 18, max: 99, ver: false }, likesToday: 0, gold: false, seen: new Set(), matches: [], blocked: new Set(), chat: null, mode: "signup", draft: { gender: "", seek: "", ints: [] }, plan: "week", admin: false, sanction: null };
        const DEMO_Q = new URLSearchParams(location.search);
        const DEMO_ADMIN = DEMO_Q.get("demo") === "admin";
        const DEMO_FALLBACK = DEMO_Q.get("fallback") === "1";
        const DEMO_SUSPENDED = DEMO_Q.get("demo") === "suspended";
        const DEMO_BANNED = DEMO_Q.get("demo") === "banned";
        const ADMIN = { section: "overview", query: "", filter: "" };

        const initials = (n) => n.slice(0, 2).toUpperCase();
        const grad = (id) => GRADS[id % GRADS.length];
        function ageFrom(dob) {
          const [y, m, d] = String(dob).split("-").map(Number), now = new Date();
          let a = now.getFullYear() - y;
          if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--;
          return a;
        }
        const ymd = (dt) => dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
        const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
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
          return (list || []).map((p, i) => ({ p, i, n: sharedList(p.ints, mine).length }))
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
        function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("is-on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("is-on"), 2200); }

        const TABS = ["discover", "matches", "plans", "gold", "profile", "admin"];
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
          if ($("sanction-logout")) $("sanction-logout").onclick = demoSignOut;
        }
        function show(v) {
          if (S.sanction && (S.sanction.status === "suspended" || S.sanction.status === "banned") && v !== "welcome" && v !== "sanctioned") v = "sanctioned";
          if (v === "admin" && !S.admin) v = S.user ? "discover" : "welcome";
          document.querySelectorAll(".x-view").forEach((el) => el.classList.toggle("is-on", el.id === "v-" + v));
          const tabbed = TABS.includes(v) || v === "chat";
          $("tabs").hidden = !tabbed;
          if ($("rail")) $("rail").hidden = !tabbed || v === "admin" || v === "sanctioned";
          document.body.classList.toggle("is-in-chat", v === "chat");
          document.querySelectorAll("[data-tab]").forEach((b) => b.toggleAttribute("aria-current", false));
          const cur = v === "chat" ? "matches" : v;
          const tb = document.querySelector(`[data-tab="${cur}"]`);
          if (tb) tb.setAttribute("aria-current", "page");
          if (v === "discover") renderDeck();
          if (v === "matches") renderMatches();
          if (v === "plans") renderPlans();
          if (v === "gold") renderGold();
          if (v === "profile") renderMe();
          if (v === "admin") renderAdminDemo();
          if (v === "sanctioned") renderSanctioned();
          syncAdminNav();
          syncRail();
          window.scrollTo(0, 0);
          if (window.MK_NAV) window.MK_NAV.afterShow(v);
        }
        document.addEventListener("click", (e) => {
          const t = e.target.closest("[data-view],[data-tab]");
          if (!t) return;
          if (t.classList.contains("x-back") && $("v-chat").classList.contains("is-on") && window.MK_NAV) {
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
        function closeProfile() { overlayOff("o-prof"); }
        function closePlan() { overlayOff("o-plan"); }

        /* Google sign-in (faked in the demo: no account, nothing leaves the page) */
        $("google-btn").onclick = () => {
          $("google-btn").disabled = true;
          toast("Demo: pretending to sign in with Google…");
          setTimeout(() => {
            $("google-btn").disabled = false;
            if (S.sanction) { show("sanctioned"); }
            else if (S.user) { toast("Welcome back, " + S.user.name); show(S.admin ? "admin" : "discover"); }
            else show("setup");
          }, 700);
        };

        /* Setup */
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
        (function () { const t = new Date(); $("s-dob").max = ymd(new Date(t.getFullYear() - 18, t.getMonth(), t.getDate())); $("s-dob").min = "1920-01-01"; })();
        const OK_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"];
        const OK_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
        function pickPhoto(f) {
          if (!f) return "";
          const type = String(f.type || "").toLowerCase();
          if (!OK_TYPES.includes(type) && !((!type || type === "application/octet-stream") && OK_EXT.test(f.name || ""))) { toast("Photo must be a JPG, PNG, WebP or iPhone HEIC image."); return ""; }
          if (f.size > 2 * 1024 * 1024) { toast("Photo is too big. Use one under 2 MB."); return ""; }
          return URL.createObjectURL(f);   // demo keeps it in the browser only
        }
        $("s-photo").addEventListener("change", (e) => {
          const u = pickPhoto(e.target.files[0]); if (!u) e.target.value = "";
          S.photo = u;
          $("s-photo-prev").innerHTML = u ? `<img src="${u}" alt="" />` : "☺";
        });
        $("p-photo").addEventListener("change", (e) => {
          const u = pickPhoto(e.target.files[0]); e.target.value = "";
          if (u) { S.photo = u; toast("Photo updated (demo only)"); renderMe(); }
        });
        $("save-setup").onclick = () => {
          const name = $("s-name").value.trim(), dob = $("s-dob").value, age = dob ? ageFrom(dob) : 0, town = $("s-town").value, d = S.draft;
          let err = "";
          if (!name) err = "Add your first name.";
          else if (!dob) err = "Add your date of birth.";
          else if (age < 18) err = "You must be 18 or older to use Mukwano Arcade.";
          else if (age > 105) err = "Enter your real date of birth.";
          else if (!d.gender) err = "Choose Man or Woman.";
          else if (!d.seek) err = "Choose who you're interested in.";
          else if (!town) err = "Choose your town.";
          else if (d.ints.length < INT_MIN) err = INT_NEED;
          $("setup-err").textContent = err;
          if (err) return;
          S.user = { name, birthdate: dob, town, gender: d.gender, seek: d.seek, bio: $("s-bio").value.trim(), ints: d.ints.slice() };
          show("discover");
        };

        /* Discover + age filter */
        function fillFilter() {
          const opts = (sel) => Array.from({ length: 82 }, (_, i) => i + 18).map((n) => `<option value="${n}"${n === sel ? " selected" : ""}>${n}${n === 99 ? "+" : ""}</option>`).join("");
          $("f-min").innerHTML = opts(S.filter.min); $("f-max").innerHTML = opts(S.filter.max);
          if ($("f-ver")) $("f-ver").checked = !!S.filter.ver;
        }
        fillFilter();
        $("f-min").onchange = $("f-max").onchange = $("f-ver").onchange = () => {
          let min = +$("f-min").value, max = +$("f-max").value;
          if (min > max) [min, max] = [max, min];
          S.filter = { min, max, ver: $("f-ver") && $("f-ver").checked }; fillFilter(); renderDeck();
        };
        const INVITE_URL = "https://mukwano-arcade.pages.dev/";
        function likesLabel() {
          return S.gold ? "★ Gold · unlimited likes" : `${Math.max(0, LIMIT - S.likesToday)} of ${LIMIT} free likes left today`;
        }
        function syncRail() {
          if (!$("rail") || !S.user) return;
          const left = S.gold ? LIMIT : Math.max(0, LIMIT - S.likesToday);
          const label = likesLabel();
          $("rail-likes-label").textContent = label;
          $("rail-likes-bar").style.width = (S.gold ? 100 : Math.round((left / LIMIT) * 100)) + "%";
          $("rail-name").textContent = S.user.name + (ageFrom(S.user.birthdate) ? ", " + ageFrom(S.user.birthdate) : "");
          $("rail-meta").textContent = [S.user.town, "Demo profile"].filter(Boolean).join(" · ");
          $("rail-verify").textContent = "Open profile";
          const ava = $("rail-ava");
          ava.style.background = grad(0);
          ava.innerHTML = S.photo ? `<img src="${S.photo}" alt="" />` : initials(S.user.name);
        }
        async function copyInvite(btn, statusEl) {
          let ok = false;
          try { await navigator.clipboard.writeText(INVITE_URL); ok = true; } catch (_) {}
          if (btn) { const prev = btn.textContent; btn.textContent = ok ? "Copied" : "Copy failed"; setTimeout(() => { btn.textContent = prev; }, 1800); }
          if (statusEl) statusEl.textContent = ok ? "Link copied" : "Couldn't copy. Share " + INVITE_URL;
          toast(ok ? "Invite link copied" : "Couldn't copy the link");
        }
        if ($("rail-copy")) $("rail-copy").onclick = () => copyInvite($("rail-copy"), $("rail-copy-status"));
        function queue() {
          const want = S.user.seek === "Men" ? "Man" : "Woman";
          return sortByShared(PROFILES.filter((p) => p.g === want && !S.seen.has(p.id) && !S.blocked.has(p.id)
            && p.age >= S.filter.min && (S.filter.max === 99 || p.age <= S.filter.max)
            && (!S.filter.ver || p.ver)), (S.user && S.user.ints) || []);
        }
        function renderDeck() {
          const deck = $("deck");
          if (!S.gold && S.likesToday >= LIMIT) {
            deck.innerHTML = `<div class="x-panel"><span class="x-badge">★ Gold</span><h3>You've used all ${LIMIT} free likes today</h3><p class="x-meta">Free likes reset tomorrow. Go Gold for unlimited likes and see who already liked you.</p><button class="x-btn x-btn--gold" data-view="gold">See Gold plans</button></div>`;
            syncRail();
            return;
          }
          const q = queue();
          const counter = likesLabel();
          if (!q.length) {
            const narrowed = S.filter.min > 18 || S.filter.max < 99 || S.filter.ver;
            deck.innerHTML = `<div class="x-empty-card"><span class="x-empty-card__mark" aria-hidden="true">♥</span><h3>You've seen everyone for now</h3><p>New people join every day. Check back later.</p><button class="x-btn x-btn--main" id="reload" type="button">Refresh</button><div class="x-empty-actions"><button class="x-btn" id="widen-filters" type="button">${narrowed ? "Widen filters" : "Reset filters"}</button><button class="x-btn" data-view="profile" type="button">Edit profile</button><button class="x-btn" id="empty-invite" type="button">Invite friends</button></div></div><p class="x-counter">${counter}</p>`;
            $("reload").onclick = () => { S.seen = new Set(S.matches.map((m) => m.p.id)); renderDeck(); };
            $("widen-filters").onclick = () => { S.filter = { min: 18, max: 99, ver: false }; fillFilter(); renderDeck(); };
            $("empty-invite").onclick = () => copyInvite($("empty-invite"));
            syncRail();
            return;
          }
          const p = q[0];
          deck.innerHTML = `<article class="x-card">
              <div class="x-ava" style="background:${grad(p.id)}" aria-hidden="true">${initials(p.name)}${p.ver ? '<span class="x-badge">✓ Verified</span>' : ""}</div>
              <div class="x-card__body">
                <h3>${p.name}, ${p.age}</h3>
                <p class="x-meta">${p.town} · ${p.km} km away${p.ver ? " · Verified" : ""}</p>
                <p>${p.bio}</p>
                ${sharedNoteHtml(sharedList(p.ints, S.user && S.user.ints).length)}
                <div class="x-tags">${interestTagsHtml(p.ints, S.user && S.user.ints)}</div>
              </div>
            </article>
            <div class="x-actions"><button class="x-btn" id="pass">✕ Pass</button><button class="x-btn x-btn--main" id="like">♥ Like</button></div>
            <p class="x-counter">${counter}</p>`;
          $("pass").onclick = () => { S.seen.add(p.id); renderDeck(); };
          $("like").onclick = () => {
            S.seen.add(p.id);
            if (!S.gold) S.likesToday++;
            if (p.likes) { S.matches.unshift({ p, msgs: [], matchedAt: Date.now() }); openMatch(p); }
            renderDeck();
          };
          syncRail();
        }
        function openMatch(p) {
          $("match-pair").innerHTML = `<div class="x-dot-ava" style="background:${grad(0)}">${S.photo ? `<img src="${S.photo}" alt="" />` : initials(S.user.name)}</div><div class="x-dot-ava" style="background:${grad(p.id)}">${initials(p.name)}</div>`;
          $("match-text").textContent = `You and ${p.name} like each other.`;
          overlayOn("o-match");
          $("match-msg").onclick = () => { overlayOff("o-match", { keepHistory: true }); openChat(p.id); };
          $("match-msg").focus();
        }
        $("match-keep").onclick = () => overlayOff("o-match");

        /* Matches & chat */
        function renderMatches() {
          const list = S.matches.filter((m) => !S.blocked.has(m.p.id));
          $("match-list").innerHTML = list.length
            ? list.map((m) => {
                const last = m.msgs[m.msgs.length - 1];
                return `<li><button class="x-mrow" data-chat="${m.p.id}"><span class="x-dot-ava" style="background:${grad(m.p.id)}">${initials(m.p.name)}</span><span><b>${m.p.name}, ${m.p.age}</b>${m.p.ver ? ' <span class="x-badge">✓</span>' : ""}<small>${last ? esc(last.t) : "New match · say hello"}</small></span></button></li>`;
              }).join("")
            : `<li class="x-empty">No matches yet. Like someone on Discover to get started.</li>`;
        }
        $("match-list").addEventListener("click", (e) => { const b = e.target.closest("[data-chat]"); if (b) openChat(+b.dataset.chat); });
        const findMatch = (id) => S.matches.find((m) => m.p.id === id);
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
        const STARTER_FALLBACKS = ["Hi, how's your day going?", "What's your favourite spot in Kampala?", "Rolex with egg, or without?"];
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
        function timeLabel(t) { return new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" }); }
        function matchedWhen(t) {
          if (!t) return "";
          const label = dayLabel(t);
          if (label === "Today") return "Matched today";
          if (label === "Yesterday") return "Matched yesterday";
          return "Matched " + new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
        }
        function demoShared(p) { return sharedList(p.ints, (S.user && S.user.ints) || []); }
        function renderChatHead(p) {
          $("chat-name").textContent = p.name;
          const ava = $("chat-ava");
          ava.style.background = grad(p.id);
          ava.innerHTML = initials(p.name);
          const bits = [];
          if (p.town) bits.push(esc(p.town));
          if (p.ver) bits.push('<span class="x-chat-ver">✓ Verified</span>');
          $("chat-sub").innerHTML = bits.join(" · ");
        }
        function matchIntroHtml(m) {
          const p = m.p, shared = demoShared(p);
          const when = matchedWhen(m.matchedAt);
          const sharedLine = shared.length ? "You both like " + shared.slice(0, 3).join(", ") : "Say hello and get to know each other.";
          return `<div class="x-match-intro">
            <span class="x-dot-ava" style="background:${grad(p.id)}">${initials(p.name)}</span>
            <h3>${esc(p.name)}</h3>
            <p>${[when, p.town ? esc(p.town) : ""].filter(Boolean).join(" · ") || "You're a match"}</p>
            <p>${esc(sharedLine)}</p>
            ${shared.length ? `<div class="x-tags">${shared.map((i) => `<span class="x-mini is-shared">${esc(i)}</span>`).join("")}</div>` : ""}
          </div>`;
        }
        function renderStarters(count, shared) {
          const box = $("chat-starters"); if (!box) return;
          if (count > 3) { box.hidden = true; box.innerHTML = ""; return; }
          box.hidden = false;
          box.innerHTML = starterLines(shared).map((t) => `<button type="button" class="x-starter" data-starter="${esc(t)}">${esc(t)}</button>`).join("");
        }
        function openChat(id) {
          S.chat = id; show("chat");
          const m = findMatch(id);
          renderChatHead(m.p);
          renderChat();
        }
        function renderChat() {
          const m = findMatch(S.chat); if (!m) return;
          let lastDay = "";
          const lastMine = [...m.msgs].reverse().find((x) => x.me);
          const thread = m.msgs.map((x) => {
            const stamp = x.at || Date.now();
            let day = "";
            const k = dayKey(stamp);
            if (k !== lastDay) { lastDay = k; day = `<div class="x-day">${esc(dayLabel(stamp))}</div>`; }
            const seen = x.me && lastMine === x && x.seen ? `<span class="x-msg-seen">Seen</span>` : "";
            return `${day}<div class="x-msg-block x-msg-block--${x.me ? "me" : "them"}"><div class="x-msg x-msg--${x.me ? "me" : "them"}">${esc(x.t)}</div><time class="x-msg-time">${esc(timeLabel(stamp))}</time>${seen}</div>`;
          }).join("");
          $("chat-log").innerHTML = matchIntroHtml(m) + thread;
          renderStarters(m.msgs.length, demoShared(m.p));
          $("chat-log").scrollTop = 1e6;
        }
        function openDemoProfile() {
          const m = findMatch(S.chat); if (!m) return;
          const p = m.p;
          $("prof-body").innerHTML = `<div class="x-ava" style="background:${grad(p.id)}" aria-hidden="true">${initials(p.name)}${p.ver ? '<span class="x-badge">✓ Verified</span>' : ""}</div>
            <div class="x-card__body">
              <h3>${esc(p.name)}, ${p.age}</h3>
              <p class="x-meta">${esc(p.town)}${p.ver ? " · Verified" : ""}</p>
              ${p.bio ? `<p>${esc(p.bio)}</p>` : ""}
              ${sharedNoteHtml(demoShared(p).length)}
              <div class="x-tags">${interestTagsHtml(p.ints, S.user && S.user.ints)}</div>
              <button class="x-btn x-btn--main" id="prof-close">Back to chat</button>
            </div>`;
          overlayOn("o-prof");
          $("prof-close").onclick = closeProfile;
        }
        if ($("chat-who")) $("chat-who").onclick = openDemoProfile;
        $("o-prof").addEventListener("click", (e) => { if (e.target.id === "o-prof") closeProfile(); });
        if ($("chat-starters")) $("chat-starters").addEventListener("click", (e) => {
          const b = e.target.closest("[data-starter]"); if (!b) return;
          $("msg").value = b.dataset.starter;
          $("msg").focus();
        });
        $("compose").onsubmit = (e) => {
          e.preventDefault();
          const t = $("msg").value.trim(); if (!t || S.chat == null) return;
          const m = findMatch(S.chat), id = S.chat;
          m.msgs.push({ me: true, t, at: Date.now() }); $("msg").value = ""; renderChat();
          $("typing").textContent = m.p.name + " is typing…";
          setTimeout(() => {
            if (S.blocked.has(id)) return;
            const last = [...m.msgs].reverse().find((x) => x.me);
            if (last) last.seen = true;
            const n = m.msgs.filter((x) => !x.me).length;
            m.msgs.push({ me: false, t: REPLIES[n % REPLIES.length], at: Date.now() });
            if (S.chat === id) { $("typing").textContent = ""; renderChat(); }
          }, 1500);
        };
        const REASONS = ["Fake profile", "Asking for money", "Harassment", "Underage"];
        function closeMenu() { overlayOff("o-menu"); }
        $("chat-menu").onclick = () => {
          const name = findMatch(S.chat).p.name;
          $("menu-body").innerHTML = `<h2 id="menu-h">${name}</h2><button class="x-btn" id="m-report">Report ${name}</button><button class="x-btn" id="m-block">Block ${name}</button><button class="x-btn" id="m-cancel">Cancel</button>`;
          overlayOn("o-menu");
          $("m-cancel").onclick = closeMenu;
          $("m-block").onclick = () => block(name);
          $("m-report").onclick = () => {
            $("menu-body").innerHTML = `<h2 id="menu-h">Why are you reporting ${name}?</h2><p class="x-meta">Reports are private. ${name} won't know it was you.</p>${REASONS.map((r) => `<button class="x-btn" data-reason="${r}">${r}</button>`).join("")}<button class="x-btn" id="m-cancel2">Cancel</button>`;
            $("m-cancel2").onclick = closeMenu;
            $("menu-body").querySelectorAll("[data-reason]").forEach((b) => (b.onclick = () => {
              $("menu-body").innerHTML = `<h2 id="menu-h">Thanks for telling us</h2><p>We'll review your report (${b.dataset.reason.toLowerCase()}). Do you also want to block ${name}?</p><button class="x-btn x-btn--main" id="m-block2">Block ${name}</button><button class="x-btn" id="m-done">Done</button>`;
              $("m-block2").onclick = () => block(name);
              $("m-done").onclick = closeMenu;
            }));
          };
        };
        function block(name) { S.blocked.add(S.chat); S.chat = null; overlayOff("o-menu", { keepHistory: true }); $("typing").textContent = ""; toast(name + " is blocked"); show("matches"); }

        /* Plans (demo) */
        const DEMO_PROMPT = { q: "Where's the best rolex in Kampala?", answers: [
          { id: 1, body: "The one near Wandegeya, extra chapati." },
          { id: 6, body: "Kabalagala after 9pm, no debate." }
        ]};
        const DEMO_PLANS = [
          { id: 1, title: "Rolex and a walk", interest: "Cafes & Food", when: "Sat 4:00 pm", place: "Acacia Mall food court", n: 3, cap: 6, host: 1 },
          { id: 2, title: "Sunday football", interest: "Football", when: "Sun 5:00 pm", place: "Lugogo cricket oval grounds", n: 5, cap: 8, host: 6 }
        ];
        function renderPlans() {
          if ($("plans-verify")) $("plans-verify").innerHTML = "";
          $("plans-prompt").innerHTML = `<article class="x-prompt-card"><p class="x-rail-kicker">This week's question</p><h3>${esc(DEMO_PROMPT.q)}</h3>
            <label class="x-field"><span>Your short answer</span><textarea id="ans-body" maxlength="180" placeholder="Keep it short and friendly"></textarea></label>
            <button class="x-btn x-btn--main" id="ans-save" type="button">Post answer</button></article>
            <h3 class="x-subhead">Answers</h3>
            <div class="x-stack">${DEMO_PROMPT.answers.map((a) => { const p = PROFILES.find((x) => x.id === a.id); return `<button class="x-answer" type="button"><span class="x-dot-ava" style="background:${grad(p.id)}">${initials(p.name)}</span><span><b>${esc(p.name)}, ${p.age}</b><small class="x-meta">${esc(p.town)}</small><div>${esc(a.body)}</div></span></button>`; }).join("")}</div>`;
          $("ans-save").onclick = () => toast("Demo: answers stay on this page only");
          const mine = (S.user && S.user.ints) || [];
          $("plans-meetups").innerHTML = DEMO_PLANS.map((p) => `<button class="x-meetup${mine.includes(p.interest) ? " is-match" : ""}" type="button" data-demo-plan="${p.id}">
            <div class="x-meetup-meta">${mine.includes(p.interest) ? '<span class="x-mini is-shared">Matches your interests</span>' : ""}<span class="x-mini">${esc(p.interest)}</span><span class="x-mini">${p.n}/${p.cap} going</span></div>
            <h3>${esc(p.title)}</h3><p class="x-meta">${esc(p.when)} · ${esc(p.place)}</p></button>`).join("");
          $("plans-meetups").onclick = (e) => {
            const b = e.target.closest("[data-demo-plan]"); if (!b) return;
            const p = DEMO_PLANS.find((x) => String(x.id) === b.dataset.demoPlan); if (!p) return;
            const host = PROFILES.find((x) => x.id === p.host);
            $("plan-body").innerHTML = `<h2 id="plan-h">${esc(p.title)}</h2>
              <p class="x-meta">${esc(p.interest)} · ${esc(p.when)} Kampala · ${esc(p.place)}</p>
              <p class="x-meta">${p.n} of ${p.cap} going</p>
              <p class="x-hint">Meet in a public place. Tell a friend where you're going, and don't send money.</p>
              <p class="x-meta">You'll see who's going after you join.</p>
              <div class="x-stack"><div class="x-mrow"><span class="x-dot-ava" style="background:${grad(host.id)}">${initials(host.name)}</span><span><b>${esc(host.name)}, ${host.age}</b><small>Host · ${esc(host.town)}</small></span></div></div>
              <button class="x-btn x-btn--main" id="pl-join" type="button">Join plan</button>
              <button class="x-btn" id="pl-cancel" type="button">Close</button>`;
            overlayOn("o-plan");
            $("pl-cancel").onclick = closePlan;
            $("o-plan").onclick = (ev) => { if (ev.target.id === "o-plan") closePlan(); };
            $("pl-join").onclick = () => toast("Demo: joining a plan works on the live app");
          };
          $("plans-create").onclick = () => toast("Demo: creating a plan works on the live app");
        }

        /* Gold */
        function renderGold() {
          const likedYou = PROFILES.filter((p) => p.likes && p.g === (S.user.seek === "Men" ? "Man" : "Woman"));
          if (S.gold) {
            $("gold-body").innerHTML = `<div class="x-panel"><span class="x-badge">★ Gold active</span><h3>These people liked you</h3><ul class="x-list">${likedYou.map((p) => `<li><div class="x-mrow"><span class="x-dot-ava" style="background:${grad(p.id)}">${initials(p.name)}</span><span><b>${p.name}, ${p.age}</b><small>${p.town} · ${p.km} km away</small></span></div></li>`).join("")}</ul><p class="x-meta">Unlimited likes are on. Your weekly boost runs every Friday evening.</p></div>`;
            return;
          }
          $("gold-body").innerHTML = `<div class="x-stack">
            <div class="x-panel"><span class="x-badge">★ Gold</span><h3>${likedYou.length} people already liked you</h3>
              <ul class="checklist">
                <li><span class="checklist__item">See who liked you</span></li>
                <li><span class="checklist__item">Unlimited likes <small>Free is ${LIMIT} a day</small></span></li>
                <li><span class="checklist__item">Weekly boost <small>Be seen first in your town</small></span></li>
              </ul>
            </div>
            <div class="x-plans">
              <button class="x-plan" data-plan="week" aria-pressed="${S.plan === "week"}"><b>UGX 15,000</b>per week</button>
              <button class="x-plan" data-plan="month" aria-pressed="${S.plan === "month"}"><b>UGX 40,000</b>per month <span class="x-mini">Best value</span></button>
            </div>
            <p class="x-meta">Pay with mobile money</p>
            <button class="x-btn x-btn--gold" data-pay="MTN MoMo">Pay with MTN MoMo</button>
            <button class="x-btn x-btn--main" data-pay="Airtel Money">Pay with Airtel Money</button>
            <p class="x-note">Simulated payment. No money moves.</p></div>`;
          $("gold-body").querySelectorAll("[data-plan]").forEach((b) => (b.onclick = () => { S.plan = b.dataset.plan; renderGold(); }));
          $("gold-body").querySelectorAll("[data-pay]").forEach((b) => (b.onclick = () => pay(b.dataset.pay)));
        }
        function pay(method) {
          const amt = S.plan === "week" ? "UGX 15,000" : "UGX 40,000";
          $("pay-body").innerHTML = `<h2 id="pay-h">Approve on your phone</h2><div class="x-spin" aria-hidden="true"></div><p>Enter your ${method} PIN on your phone to approve <b>${amt}</b>.</p>`;
          overlayOn("o-pay");
          setTimeout(() => {
            S.gold = true;
            $("pay-body").innerHTML = `<span class="x-badge" style="align-self:center">★ Gold</span><h2 id="pay-h">Welcome to Gold</h2><p>Paid ${amt} with ${method}. Unlimited likes are on.</p><button class="x-btn x-btn--gold" id="pay-ok">See who liked you</button>`;
            $("pay-ok").onclick = () => { overlayOff("o-pay"); renderGold(); };
            $("pay-ok").focus();
          }, 2000);
        }

        /* Profile */
        function renderMe() {
          const u = S.user;
          $("me").innerHTML = `<article class="x-card"><div class="x-ava" style="background:${grad(0)};height:180px" aria-hidden="true">${S.photo ? `<img src="${S.photo}" alt="" />` : initials(u.name)}${S.gold ? '<span class="x-badge">★ Gold</span>' : ""}</div>
            <div class="x-card__body"><h3>${esc(u.name)}, ${ageFrom(u.birthdate)}</h3>
            <p class="x-meta">${u.gender} · interested in ${u.seek} · ${u.town}</p>
            <p class="x-meta">Signed in with Google as ${S.email} (demo)</p>
            ${u.bio ? `<p>${esc(u.bio)}</p>` : ""}
            <div class="x-field"><span>Interests <small class="x-meta" id="me-int-count">${intCountLabel((u.ints || []).length)}</small></span>
              <div class="x-tags" id="me-ints">${interestButtons(u.ints || [])}</div>
              ${(u.ints || []).length < INT_MIN ? `<p class="x-hint">Your profile stays as it is until you save. Pick 3 to 5 interests so people can find common ground with you.</p>` : ""}
              <p class="x-err" id="me-int-err" role="alert"></p>
              <button class="x-btn" id="me-int-save" type="button" disabled>Save interests</button></div></div></article>`;
          const meInts = (u.ints || []).slice();
          const savedInts = (u.ints || []).slice().sort().join("\0");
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
          $("me-int-save").onclick = () => {
            if (meInts.length < INT_MIN) { $("me-int-err").textContent = INT_NEED; return; }
            S.user.ints = meInts.slice();
            renderMe();
            toast("Interests saved");
          };
        }
        $("del-acct").onclick = () => { $("del-confirm").value = ""; $("del-go").disabled = true; overlayOn("o-del"); };
        $("del-cancel").onclick = () => overlayOff("o-del");
        $("del-confirm").oninput = () => { $("del-go").disabled = $("del-confirm").value.trim().toUpperCase() !== "DELETE"; };
        $("del-go").onclick = () => { overlayOff("o-del"); toast("Demo: account deletion only works on the live app"); };
        function demoLeave() {
          S.chat = null;
          S.admin = false;
          S.sanction = null;
          if ($("rail")) $("rail").hidden = true;
          syncAdminNav();
          show("welcome");
        }
        function demoSignOut() {
          demoLeave();
          toast("Signed out (demo keeps your profile until you reload)");
        }
        function demoSwitchAccount() {
          demoLeave();
          toast("Demo: pretending to switch Google accounts…");
          $("google-btn").click();
        }
        ["logout", "logout-nav"].forEach((id) => { if ($(id)) $(id).onclick = demoSignOut; });
        ["switch-acct", "switch-acct-nav"].forEach((id) => { if ($(id)) $(id).onclick = demoSwitchAccount; });

        function demoPhoto(url) { return url || "/profile-example.jpg"; }
        const DEMO_USERS = [
            { id: "u1", name: "Nakato", age: 24, gender: "Woman", town: "Kampala", verified: true, photo_url: "/profile-example.jpg", intent: "Long-term", created_at: "2026-12-20T10:00:00Z", last_activity: "2026-12-28T18:00:00Z", fake_reports: 0, hidden: false, open_reports: 0, seek: "Men", bio: "Rolex at midnight.", interests: ["Music", "Church", "Cooking"], swipe_count: 18, match_count: 2, message_count: 11, is_admin: false, sanction_kind: null, sanction_until: null, sanction_reason: null },
            { id: "u2", name: "Okello", age: 31, gender: "Man", town: "Gulu", verified: false, photo_url: "/profile-example.jpg", intent: "Not sure yet", created_at: "2026-12-22T10:00:00Z", last_activity: "2026-12-27T09:00:00Z", fake_reports: 1, hidden: false, open_reports: 1, seek: "Women", bio: "Choir tenor.", interests: ["Music", "Tech"], swipe_count: 9, match_count: 1, message_count: 4, is_admin: false, sanction_kind: "suspend", sanction_until: "2027-01-05T09:00:00Z", sanction_reason: "Asked others for money" },
            { id: "u3", name: "Achieng", age: 27, gender: "Woman", town: "Gulu", verified: false, photo_url: "/profile-example.jpg", intent: "Casual", created_at: "2026-12-10T10:00:00Z", last_activity: "2026-12-21T09:00:00Z", fake_reports: 3, hidden: true, open_reports: 3, seek: "Men", bio: "Teacher.", interests: ["Cooking"], swipe_count: 4, match_count: 0, message_count: 0, is_admin: false, sanction_kind: null, sanction_until: null, sanction_reason: null },
            { id: "u4", name: "Ssebunya", age: 30, gender: "Man", town: "Wakiso", verified: false, photo_url: "/profile-example.jpg", intent: "Short-term", created_at: "2026-12-08T10:00:00Z", last_activity: "2026-12-18T09:00:00Z", fake_reports: 0, hidden: false, open_reports: 2, seek: "Women", bio: "Gym in the morning.", interests: ["Fitness"], swipe_count: 22, match_count: 1, message_count: 7, is_admin: false, sanction_kind: "ban", sanction_until: null, sanction_reason: "Repeated harassment" }
          ];
        function demoAdminData() {
          const today = new Date();
          const series = Array.from({ length: 30 }, (_, i) => {
            const d = new Date(today); d.setDate(today.getDate() - (29 - i));
            const day = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
            return { day, signups: [1, 0, 2, 1, 3, 2, 4, 1, 2, 0, 3, 5, 2, 1, 4, 2, 3, 1, 0, 2, 6, 3, 2, 4, 1, 3, 2, 5, 3, 4][i] };
          });
          const users = DEMO_USERS.filter((u) => {
            if (ADMIN.query && !(u.name + " " + u.town).toLowerCase().includes(ADMIN.query.toLowerCase())) return false;
            if (ADMIN.filter === "suspended") return u.sanction_kind === "suspend";
            if (ADMIN.filter === "banned") return u.sanction_kind === "ban";
            return true;
          });
          return {
            section: ADMIN.section,
            adminName: (S.user && S.user.name) || "Amina",
            fallback: DEMO_FALLBACK,
            stats: { total_users: 48, signups_today: 4, signups_7d: 17, signups_30d: 41, active_7d: 22, active_30d: 35, matches: 19, messages: 126, pending_verifications: 2, open_reports: 2, open_plans: 1, verified_users: 29, hidden_users: 1 },
            series,
            intents: [
              { intent: "Long-term", gender: "Woman", people: 12 }, { intent: "Long-term", gender: "Man", people: 10 },
              { intent: "Short-term", gender: "Woman", people: 4 }, { intent: "Casual", gender: "Man", people: 5 },
              { intent: "Not sure yet", gender: "Woman", people: 6 }, { intent: "Not chosen", gender: "Man", people: 3 }
            ],
            queue: [
              { id: 11, name: "Nambi", age: 23, pose: "Smile with a peace sign", photo_url: "/profile-example.jpg", selfie_path: "nambi", submitted_at: new Date(Date.now() - 5 * 3600000).toISOString() },
              { id: 12, name: "Wasswa", age: 28, pose: "Look to your left", photo_url: "/profile-example.jpg", selfie_path: "wasswa", submitted_at: new Date(Date.now() - 40 * 60000).toISOString() }
            ],
            hidden: [{ id: "u3", name: "Achieng", verified: false, fake_reports: 3 }],
            autos: [{ id: 9, name: "Apio", age: 29, verified: true, face_score: 0.91, reviewed_at: "2026-12-26T12:00:00Z" }],
            signed: { nambi: "/profile-example.jpg", wasswa: "/profile-example.jpg" },
            alertsOn: true,
            safePhoto: demoPhoto,
            reports: [
              { id: 21, reported_id: "u2", reported_name: "Okello", reported_verified: false, reason: "Asking for money", reporter_name: "Nakato", created_at: "2026-12-27T08:00:00Z", status: "open" },
              { id: 22, reported_id: "u3", reported_name: "Achieng", reported_verified: false, reason: "Fake profile", reporter_name: "Mugisha", created_at: "2026-12-26T08:00:00Z", status: "open" }
            ],
            users,
            userQuery: ADMIN.query,
            userFilter: ADMIN.filter,
            moderationReady: !DEMO_FALLBACK,
            plansQueue: [{ kind: "plan", id: 3, author_name: "Wasswa", body: "Lake sunset walk · Entebbe" }],
            prompt: { question: "Where's the best Rolex in Kampala?" },
            demoUsers: users
          };
        }
        function renderAdminDemo() {
          if (!S.admin || !window.MK_ADMIN) return;
          const root = $("admin-dash");
          const data = demoAdminData();
          window.MK_ADMIN.render(root, data);
          root.querySelectorAll("[data-admin-sec]").forEach((b) => (b.onclick = () => { ADMIN.section = b.dataset.adminSec; renderAdminDemo(); }));
          if ($("admin-open-app")) $("admin-open-app").onclick = () => show("discover");
          if ($("admin-user-search")) $("admin-user-search").onclick = () => { ADMIN.query = ($("admin-user-q").value || "").trim(); renderAdminDemo(); };
          if ($("admin-user-q")) $("admin-user-q").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); ADMIN.query = ($("admin-user-q").value || "").trim(); renderAdminDemo(); } };
          root.querySelectorAll("[data-user-filter]").forEach((b) => (b.onclick = () => { ADMIN.filter = b.dataset.userFilter || ""; renderAdminDemo(); }));
          root.querySelectorAll("[data-vok],[data-vno],[data-revoke],[data-restore],[data-verify],[data-close],[data-plans-rm]").forEach((b) => (b.onclick = () => toast("Demo: this action stays on the live admin account")));
          if ($("admin-prompt-save")) $("admin-prompt-save").onclick = () => toast("Demo: question publish stays on the live admin account");
          root.querySelectorAll("[data-user]").forEach((b) => (b.onclick = () => {
            const u = DEMO_USERS.find((x) => x.id === b.dataset.user);
            if (!u) { toast("Profile not found"); return; }
            $("menu-body").innerHTML = window.MK_ADMIN.profileSheet(u, demoPhoto);
            overlayOn("o-menu");
            $("menu-body").querySelectorAll("[data-verify],[data-restore]").forEach((x) => (x.onclick = () => toast("Demo: this action stays on the live admin account")));
            bindDemoModeration($("menu-body"));
            if ($("admin-prof-close")) $("admin-prof-close").onclick = closeMenu;
          }));
          bindDemoModeration(root);
        }
        function bindDemoModeration(root) {
          if (!root || !window.MK_ADMIN) return;
          const openConfirm = (kind, uid) => {
            const u = DEMO_USERS.find((x) => x.id === uid);
            if (!u) return;
            $("menu-body").innerHTML = window.MK_ADMIN.confirmSheet(kind, u);
            overlayOn("o-menu");
            if ($("mod-cancel")) $("mod-cancel").onclick = closeMenu;
            if ($("mod-confirm")) $("mod-confirm").onclick = () => {
              const reason = (($("mod-reason") && $("mod-reason").value) || "").trim();
              const days = +(($("mod-days") && $("mod-days").value) || 7);
              if ((kind === "suspend" || kind === "ban") && reason.length < 3) {
                if ($("mod-err")) $("mod-err").textContent = "Write a short reason, at least 3 characters.";
                return;
              }
              if (kind === "suspend") {
                u.sanction_kind = "suspend";
                u.sanction_until = new Date(Date.now() + days * 86400000).toISOString();
                u.sanction_reason = reason;
              } else if (kind === "ban") {
                u.sanction_kind = "ban";
                u.sanction_until = null;
                u.sanction_reason = reason;
              } else {
                u.sanction_kind = null;
                u.sanction_until = null;
                u.sanction_reason = null;
              }
              closeMenu();
              toast(kind === "suspend" ? "Suspended" : kind === "ban" ? "Banned" : kind === "unsuspend" ? "Unsuspended" : "Unbanned");
              renderAdminDemo();
            };
          };
          root.querySelectorAll("[data-suspend]").forEach((b) => (b.onclick = () => openConfirm("suspend", b.dataset.suspend)));
          root.querySelectorAll("[data-ban]").forEach((b) => (b.onclick = () => openConfirm("ban", b.dataset.ban)));
          root.querySelectorAll("[data-unsuspend]").forEach((b) => (b.onclick = () => openConfirm("unsuspend", b.dataset.unsuspend)));
          root.querySelectorAll("[data-unban]").forEach((b) => (b.onclick = () => openConfirm("unban", b.dataset.unban)));
        }
        function startDemoAdmin() {
          S.admin = true;
          S.email = "demo.admin@example.com";
          S.user = { name: "Amina", birthdate: "1994-04-12", town: "Kampala", gender: "Woman", seek: "Men", bio: "Demo admin", ints: ["Music", "Church", "Travel"] };
          syncAdminNav();
          show(DEMO_Q.get("open") === "admin" ? "admin" : "admin");
        }
        function startDemoSanction(kind) {
          S.admin = false;
          S.email = "demo.user@gmail.com";
          S.user = { name: "Okello", birthdate: "1995-03-02", town: "Gulu", gender: "Man", seek: "Women", bio: "Demo", ints: ["Music", "Tech", "Travel"] };
          S.sanction = kind === "banned"
            ? { status: "banned", until: null }
            : { status: "suspended", until: "2027-01-05T09:00:00Z" };
          show("sanctioned");
        }

        document.addEventListener("keydown", (e) => {
          if (e.key !== "Escape") return;
          document.querySelectorAll(".x-overlay.is-on").forEach((o) => {
            if (o.id === "o-pay" || o.id === "o-safety") return;
            if (o.id === "o-prof") closeProfile();
            else if (o.id === "o-plan") closePlan();
            else if (o.id === "o-menu") closeMenu();
            else overlayOff(o.id);
          });
        });
        if (window.MK_NAV) {
          window.MK_NAV.bind({
            isChat: () => $("v-chat").classList.contains("is-on"),
            chatKey: () => (S.chat != null ? String(S.chat) : null),
            closeChat: () => show("matches"),
            prepareMatches: () => renderMatches(),
            reopenChat: (key) => { if (key) openChat(+key); },
            topOverlay,
            closeOverlay: (id) => {
              if (id === "o-prof") closeProfile();
              else if (id === "o-plan") closePlan();
              else if (id === "o-menu") closeMenu();
              else overlayOff(id);
            }
          });
        }
        if (DEMO_ADMIN) startDemoAdmin();
        else if (DEMO_SUSPENDED) startDemoSanction("suspended");
        else if (DEMO_BANNED) startDemoSanction("banned");
      })();
