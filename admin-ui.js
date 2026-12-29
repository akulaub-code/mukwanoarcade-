// Shared admin dashboard markup. Live app.js and the offline demo both call this.
// Data still comes from admin-only RPCs (or demo mocks). This file never talks to the database.
(function () {
  const SECTIONS = [
    { id: "overview", label: "Overview" },
    { id: "verify", label: "Verify" },
    { id: "reports", label: "Reports" },
    { id: "users", label: "Users" },
    { id: "plans", label: "Plans" }
  ];

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const n = (v) => (v == null || v === "" || Number.isNaN(+v) ? "—" : String(+v));
  const dayLabel = (d) => {
    const dt = new Date(String(d) + "T12:00:00");
    return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };
  const when = (t) => {
    if (!t) return "—";
    const dt = new Date(t);
    return Number.isNaN(dt.getTime()) ? "—" : dt.toLocaleDateString("en-GB");
  };
  const whenLong = (t) => {
    if (!t) return "";
    const dt = new Date(t);
    return Number.isNaN(dt.getTime()) ? "" : dt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  function sanctionBadge(u) {
    if (!u) return "";
    if (u.sanction_kind === "ban") return `<span class="x-mod-badge x-mod-badge--ban">Banned</span>`;
    if (u.sanction_kind === "suspend") {
      const until = whenLong(u.sanction_until);
      return `<span class="x-mod-badge x-mod-badge--suspend">Suspended${until ? " until " + esc(until) : ""}</span>`;
    }
    return "";
  }
  function canModerate(u) {
    return !!(u && u.id && !u.is_admin && Object.prototype.hasOwnProperty.call(u, "sanction_kind"));
  }
  function moderateButtons(u) {
    if (!canModerate(u)) return "";
    if (u.sanction_kind === "ban") {
      return `<button class="x-btn" data-unban="${esc(u.id)}" type="button">Unban</button>`;
    }
    if (u.sanction_kind === "suspend") {
      return `<button class="x-btn" data-unsuspend="${esc(u.id)}" type="button">Unsuspend</button>
        <button class="x-btn x-btn--danger" data-ban="${esc(u.id)}" type="button">Ban</button>`;
    }
    return `<button class="x-btn" data-suspend="${esc(u.id)}" type="button">Suspend</button>
      <button class="x-btn x-btn--danger" data-ban="${esc(u.id)}" type="button">Ban</button>`;
  }
  const waited = (t) => {
    const h = Math.floor((Date.now() - new Date(t).getTime()) / 3600000);
    if (!Number.isFinite(h) || h < 0) return "just now";
    return h < 1 ? "just now" : h < 24 ? h + " h" : Math.floor(h / 24) + " d";
  };

  function chartSvg(series) {
    const rows = Array.isArray(series) ? series : [];
    if (!rows.length) return `<p class="x-meta">No sign-up history yet.</p>`;
    const max = Math.max(1, ...rows.map((r) => +r.signups || 0));
    const w = 320, h = 92, pad = 4, gap = 2;
    const bw = Math.max(2, (w - pad * 2 - gap * (rows.length - 1)) / rows.length);
    const bars = rows.map((r, i) => {
      const val = +r.signups || 0;
      const bh = Math.round((val / max) * (h - 18));
      const x = pad + i * (bw + gap);
      const y = h - 14 - bh;
      return `<rect x="${x.toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${Math.max(bh, val ? 2 : 1)}" rx="1.5"><title>${esc(dayLabel(r.day))}: ${val}</title></rect>`;
    }).join("");
    const first = dayLabel(rows[0].day), last = dayLabel(rows[rows.length - 1].day);
    return `<svg class="x-admin-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sign-ups from ${esc(first)} to ${esc(last)}">${bars}<text x="${pad}" y="${h - 2}">${esc(first)}</text><text x="${w - pad}" y="${h - 2}" text-anchor="end">${esc(last)}</text></svg>`;
  }

  function statCard(label, value, hint) {
    return `<article class="x-admin-stat"><p class="x-admin-stat__k">${esc(label)}</p><p class="x-admin-stat__v">${esc(n(value))}</p>${hint ? `<p class="x-meta">${esc(hint)}</p>` : ""}</article>`;
  }

  function fallbackStats(data) {
    const queue = data.queue || [];
    const reports = data.reports || [];
    const hidden = data.hidden || [];
    return {
      pending_verifications: queue.length,
      open_reports: reports.filter((r) => r.status === "open").length,
      hidden_users: hidden.length,
      open_plans: (data.plansQueue || []).filter((i) => i.kind === "plan").length
    };
  }

  function overviewHtml(data) {
    const fb = !!data.fallback;
    const s = fb ? fallbackStats(data) : (data.stats || {});
    const cards = fb
      ? [
          statCard("Pending selfies", s.pending_verifications, "From the current queue"),
          statCard("Open reports", s.open_reports, "From the current queue"),
          statCard("Hidden profiles", s.hidden_users, "3+ fake-profile reports"),
          statCard("Open meetups", s.open_plans, "Plans still listed")
        ]
      : [
          statCard("Total users", s.total_users),
          statCard("New today", s.signups_today, "Kampala calendar day"),
          statCard("New · 7 days", s.signups_7d),
          statCard("New · 30 days", s.signups_30d),
          statCard("Active · 7 days", s.active_7d, "Swipe, message, read, plan, or verify"),
          statCard("Active · 30 days", s.active_30d, "Same activity signals"),
          statCard("Matches", s.matches),
          statCard("Messages", s.messages),
          statCard("Pending selfies", s.pending_verifications),
          statCard("Open reports", s.open_reports),
          statCard("Open meetups", s.open_plans),
          statCard("Verified users", s.verified_users)
        ];
    const note = fb
      ? `<p class="x-hint" id="admin-fallback">Overview totals and user lookup need the latest database update. Verification, reports, hidden profiles, and Plans moderation still work.</p>`
      : `<p class="x-meta">Active means the person swiped, sent a message, opened a chat, posted or joined a meetup, answered the weekly question, or submitted a selfie in that window. There is no separate last-seen clock.</p>`;
    const chart = fb ? "" : `<div class="x-panel"><h3>Sign-ups · last 30 days</h3>${chartSvg(data.series)}</div>`;
    return `${note}<div class="x-admin-stats">${cards.join("")}</div>${chart}${intentHtml(data.intents)}`;
  }

  function intentHtml(ic) {
    const cnt = {}, tot = { all: 0, Man: 0, Woman: 0 };
    (ic || []).forEach((r) => {
      const c = (cnt[r.intent] = cnt[r.intent] || { all: 0, Man: 0, Woman: 0 });
      c.all += +r.people; c[r.gender] = (c[r.gender] || 0) + +r.people;
      tot.all += +r.people; tot[r.gender] = (tot[r.gender] || 0) + +r.people;
    });
    const labels = { "Long-term": "Long-term", "Short-term": "Short-term", Casual: "Casual / fling", "Not sure yet": "Not sure yet", "Not chosen": "Not chosen" };
    const cats = ["Long-term", "Short-term", "Casual", "Not sure yet", "Not chosen"];
    return `<div class="x-panel"><h3>Looking for (${tot.all} people)</h3><table class="x-ctable"><thead><tr><th>Category</th><th>All</th><th>Men</th><th>Women</th></tr></thead><tbody>${cats.map((k) => {
      const c = cnt[k] || { all: 0, Man: 0, Woman: 0 };
      return `<tr><td>${esc(labels[k] || k)}</td><td>${c.all}</td><td>${c.Man || 0}</td><td>${c.Woman || 0}</td></tr>`;
    }).join("")}<tr><td><b>Total</b></td><td><b>${tot.all}</b></td><td><b>${tot.Man || 0}</b></td><td><b>${tot.Woman || 0}</b></td></tr></tbody></table></div>`;
  }

  function verifyHtml(data) {
    const queue = data.queue || [], hidden = data.hidden || [], autos = data.autos || [];
    const signed = data.signed || {};
    const photo = data.safePhoto || (() => "");
    const alertsOn = !!data.alertsOn;
    const vHtml = `<div class="x-panel" id="admin-queue"><h3>Verify selfies (${queue.length})</h3>${alertsOn ? "" : `<p class="x-hint">Turn on alerts in Profile to get a ping when a new selfie arrives. People are told it's usually approved within a few hours.</p>`}${queue.length ? queue.map((v) => `
      <div class="x-admin-item">
        <b>${esc(v.name)}, ${v.age}</b>
        <span class="x-meta">Waiting <span class="${Date.now() - new Date(v.submitted_at).getTime() > 3 * 3600000 ? "x-wait" : ""}">${waited(v.submitted_at)}</span> · Pose asked: ${esc(v.pose)}</span>
        <div class="x-compare">
          <figure>${photo(v.photo_url) ? `<img src="${esc(photo(v.photo_url))}" alt="Profile photo" />` : ""}<figcaption>Profile photo</figcaption></figure>
          <figure>${signed[v.selfie_path] ? `<img src="${esc(signed[v.selfie_path])}" alt="Selfie" />` : ""}<figcaption>Selfie</figcaption></figure>
        </div>
        <div class="x-row2">
          <button class="x-btn x-btn--main" data-vok="${esc(v.id)}" type="button">Approve ✓</button>
          <button class="x-btn" data-vno="${esc(v.id)}" type="button">Reject</button>
        </div>
      </div>`).join("") : `<p class="x-meta">No selfies waiting.</p>`}</div>`;
    const aHtml = autos.length ? `<div class="x-panel"><h3>Auto-approved (${autos.length})</h3><p class="x-meta">Approved by the automatic check in the last 30 days. Revoke if the selfie doesn't match.</p>${autos.map((a) => `
      <div class="x-admin-item"><b>${esc(a.name)}, ${a.age} ${a.verified ? "✓" : ""}</b><span class="x-meta">Score ${a.face_score == null ? "–" : Number(a.face_score).toFixed(2)} · ${when(a.reviewed_at)}</span>
        ${a.verified ? `<button class="x-btn x-btn--danger" data-revoke="${esc(a.id)}" type="button">Revoke ✓</button>` : ""}</div>`).join("")}</div>` : "";
    const hHtml = hidden.length ? `<div class="x-panel"><h3>Hidden by reports (${hidden.length})</h3><p class="x-meta">3+ people reported these as fake, so they're out of Discover. Restore only if you're sure they're real.</p>${hidden.map((h) => `
      <div class="x-admin-item"><b>${esc(h.name)} ${h.verified ? "✓" : ""}</b><span class="x-meta">${h.fake_reports} fake-profile reports</span>
        <button class="x-btn" data-restore="${esc(h.id)}" type="button">Restore to Discover</button></div>`).join("")}</div>` : `<div class="x-panel"><h3>Hidden by reports</h3><p class="x-meta">Nobody is hidden right now.</p></div>`;
    return vHtml + aHtml + hHtml;
  }

  function reportsHtml(data) {
    const rows = data.reports || [];
    const open = rows.filter((r) => r.status === "open").length;
    return `<div class="x-panel"><h3>Reports (${open} open)</h3>${rows.length ? rows.map((r) => `
      <div class="x-admin-item">
        <b>${esc(r.reported_name || "Deleted user")} ${r.reported_verified ? "✓" : ""}</b>
        <span class="x-meta">${esc(r.reason)}${r.subject_kind ? " · " + esc(String(r.subject_kind).replace("_", " ")) : ""} · reported by ${esc(r.reporter_name || "deleted user")} · ${when(r.created_at)} · ${esc(r.status)}</span>
        <div class="x-row2">
          <button class="x-btn" data-verify="${esc(r.reported_id)}" data-v="${r.reported_verified ? "0" : "1"}" type="button">${r.reported_verified ? "Remove ✓" : "Verify ✓"}</button>
          <button class="x-btn" data-close="${esc(r.id)}" type="button"${r.status === "open" ? "" : " disabled"}>Mark reviewed</button>
        </div>
        ${r.reported_id ? `<button class="x-btn" data-user="${esc(r.reported_id)}" type="button">View profile</button>` : ""}
      </div>`).join("") : `<p class="x-meta">No reports yet.</p>`}</div>`;
  }

  function usersHtml(data) {
    if (data.fallback) {
      return `<div class="x-panel"><h3>Users</h3><p class="x-hint">User lookup needs the latest database update. You can still review reports and verifications.</p></div>`;
    }
    const rows = data.users || [];
    const q = data.userQuery || "";
    const filter = data.userFilter || "";
    const filters = [
      { id: "", label: "All" },
      { id: "suspended", label: "Suspended" },
      { id: "banned", label: "Banned" }
    ];
    const canFilter = rows.some((u) => Object.prototype.hasOwnProperty.call(u, "sanction_kind")) || !!data.moderationReady;
    return `<div class="x-panel"><h3>Users</h3>
      <label class="x-field"><span>Search by name or town</span>
        <input class="x-input" id="admin-user-q" type="search" maxlength="40" value="${esc(q)}" placeholder="Nakato, Gulu…" /></label>
      <button class="x-btn" id="admin-user-search" type="button">Search</button>
      ${canFilter ? `<div class="x-admin-nav" role="group" aria-label="User status filter">${filters.map((f) =>
        `<button type="button" data-user-filter="${f.id}" aria-pressed="${filter === f.id}">${esc(f.label)}</button>`
      ).join("")}</div>` : ""}
      ${rows.length ? rows.map((u) => `
        <div class="x-admin-item">
          <b>${esc(u.name)}${u.age ? ", " + u.age : ""} ${u.verified ? "✓" : ""} ${sanctionBadge(u)}</b>
          <span class="x-meta">${esc(u.town || "")}${u.gender ? " · " + esc(u.gender) : ""}${u.hidden ? " · Hidden from Discover" : ""}${u.open_reports ? " · " + u.open_reports + " open report" + (u.open_reports === 1 ? "" : "s") : ""} · joined ${when(u.created_at)}</span>
          <div class="x-row2">
            <button class="x-btn" data-user="${esc(u.id)}" type="button">View profile</button>
            <button class="x-btn" data-verify="${esc(u.id)}" data-v="${u.verified ? "0" : "1"}" type="button">${u.verified ? "Remove ✓" : "Verify ✓"}</button>
          </div>
          ${canModerate(u) ? `<div class="x-row2">${moderateButtons(u)}</div>` : ""}
          ${u.hidden ? `<button class="x-btn" data-restore="${esc(u.id)}" type="button">Restore to Discover</button>` : ""}
        </div>`).join("") : `<p class="x-meta">${q || filter ? "No matching profiles." : "No profiles yet."}</p>`}
    </div>`;
  }

  function plansHtml(data) {
    const promptNow = data.prompt;
    const pq = data.plansQueue || [];
    return `<div class="x-panel"><h3>Weekly question</h3>
        <p class="x-meta">${promptNow ? "This week: " + esc(promptNow.question) : "No question published for this week yet."}</p>
        <label class="x-field"><span>New question</span><input class="x-input" id="admin-prompt-q" maxlength="160" placeholder="Where's the best rolex in Kampala?" value="${promptNow ? esc(promptNow.question) : ""}" /></label>
        <button class="x-btn x-btn--main" id="admin-prompt-save" type="button">Publish this week's question</button></div>
      <div class="x-panel"><h3>Plans moderation (${pq.length})</h3>${pq.length ? pq.map((item) => `
        <div class="x-admin-item"><b>${esc(String(item.kind || "").replace("_", " "))} · ${esc(item.author_name || "Deleted user")}</b>
          <span class="x-meta">${esc(item.body)}</span>
          <button class="x-btn x-btn--danger" data-plans-rm="${esc(item.kind)}" data-plans-id="${esc(item.id)}" type="button">Remove</button></div>`).join("") : `<p class="x-meta">Nothing to review.</p>`}</div>`;
  }

  function profileSheet(u, photoFn) {
    if (!u) return `<p class="x-meta">Profile not found.</p>`;
    const photo = photoFn ? photoFn(u.photo_url) : "";
    return `<div class="x-admin-profile">
      <div class="x-ava" style="background:linear-gradient(135deg,#8e1b2b,#d4a017);height:180px" aria-hidden="true">${photo ? `<img src="${esc(photo)}" alt="" />` : esc((u.name || "?").slice(0, 2).toUpperCase())}${u.verified ? '<span class="x-badge">✓ Verified</span>' : ""}</div>
      <h2 id="menu-h">${esc(u.name)}${u.age ? ", " + u.age : ""}</h2>
      <p class="x-meta">${esc(u.gender || "")}${u.seek ? " · interested in " + esc(u.seek) : ""}${u.town ? " · " + esc(u.town) : ""}${u.verified ? " · Verified" : ""}</p>
      ${u.intent ? `<p class="x-intent">${esc(u.intent)}</p>` : ""}
      ${u.bio ? `<p>${esc(u.bio)}</p>` : ""}
      ${(u.interests || []).length ? `<div class="x-tags">${(u.interests || []).map((i) => `<span class="x-mini">${esc(i)}</span>`).join("")}</div>` : ""}
      <p class="x-meta">Joined ${when(u.created_at)} · Last activity ${when(u.last_activity)}</p>
      <p class="x-meta">${u.hidden ? "Hidden from Discover · " : ""}${u.fake_reports || 0} fake-profile reports · ${u.open_reports || 0} open reports</p>
      ${sanctionBadge(u) ? `<p>${sanctionBadge(u)}</p>` : ""}
      ${u.sanction_reason ? `<p class="x-meta">Reason: ${esc(u.sanction_reason)}</p>` : ""}
      <p class="x-meta">${n(u.swipe_count)} swipes · ${n(u.match_count)} matches · ${n(u.message_count)} messages sent</p>
      <div class="x-row2">
        <button class="x-btn" data-verify="${esc(u.id)}" data-v="${u.verified ? "0" : "1"}" type="button">${u.verified ? "Remove ✓" : "Verify ✓"}</button>
        ${u.hidden ? `<button class="x-btn" data-restore="${esc(u.id)}" type="button">Restore</button>` : `<button class="x-btn" id="admin-prof-close" type="button">Close</button>`}
      </div>
      ${canModerate(u) ? `<div class="x-row2">${moderateButtons(u)}</div>` : ""}
      ${u.hidden ? `<button class="x-btn" id="admin-prof-close" type="button">Close</button>` : ""}
    </div>`;
  }

  function confirmSheet(kind, u) {
    const name = esc((u && u.name) || "this person");
    if (kind === "suspend") {
      return `<h2 id="menu-h">Suspend ${name}?</h2>
        <p class="x-meta">They will be hidden from everyone and cannot use the app until the suspension ends. You can unsuspend at any time.</p>
        <label class="x-field"><span>Duration</span>
          <select class="x-input" id="mod-days">
            <option value="1">1 day</option>
            <option value="3">3 days</option>
            <option value="7" selected>7 days</option>
            <option value="30">30 days</option>
          </select></label>
        <label class="x-field"><span>Short reason</span>
          <input class="x-input" id="mod-reason" maxlength="200" placeholder="Asked others for money" /></label>
        <p class="x-err" id="mod-err" role="alert"></p>
        <div class="x-row2">
          <button class="x-btn x-btn--main" id="mod-confirm" type="button">Confirm suspend</button>
          <button class="x-btn" id="mod-cancel" type="button">Cancel</button>
        </div>`;
    }
    if (kind === "ban") {
      return `<h2 id="menu-h">Ban ${name}?</h2>
        <p class="x-meta">They will be hidden from everyone and cannot use the app. A ban stays until you unban them.</p>
        <label class="x-field"><span>Reason</span>
          <input class="x-input" id="mod-reason" maxlength="200" placeholder="Repeated harassment" /></label>
        <p class="x-err" id="mod-err" role="alert"></p>
        <div class="x-row2">
          <button class="x-btn x-btn--danger" id="mod-confirm" type="button">Confirm ban</button>
          <button class="x-btn" id="mod-cancel" type="button">Cancel</button>
        </div>`;
    }
    if (kind === "unsuspend") {
      return `<h2 id="menu-h">Unsuspend ${name}?</h2>
        <p class="x-meta">They will be able to use Mukwano Arcade again, and can show up in Discover if they are otherwise visible.</p>
        <div class="x-row2">
          <button class="x-btn x-btn--main" id="mod-confirm" type="button">Confirm unsuspend</button>
          <button class="x-btn" id="mod-cancel" type="button">Cancel</button>
        </div>`;
    }
    return `<h2 id="menu-h">Unban ${name}?</h2>
      <p class="x-meta">They will be able to use Mukwano Arcade again, and can show up in Discover if they are otherwise visible.</p>
      <div class="x-row2">
        <button class="x-btn x-btn--main" id="mod-confirm" type="button">Confirm unban</button>
        <button class="x-btn" id="mod-cancel" type="button">Cancel</button>
      </div>`;
  }

  function sectionBody(section, data) {
    if (section === "verify") return verifyHtml(data);
    if (section === "reports") return reportsHtml(data);
    if (section === "users") return usersHtml(data);
    if (section === "plans") return plansHtml(data);
    return overviewHtml(data);
  }

  function render(root, data) {
    if (!root) return;
    const section = SECTIONS.some((s) => s.id === data.section) ? data.section : "overview";
    const pending = (data.queue || []).length;
    const open = (data.reports || []).filter((r) => r.status === "open").length;
    root.innerHTML = `
      <div class="x-admin-head">
        <div>
          <p class="x-rail-kicker">Control panel</p>
          <h2>Admin dashboard</h2>
          <p class="x-meta">${esc(data.adminName || "Admin")} · signed in as staff</p>
        </div>
        <button class="x-btn x-btn--main" id="admin-open-app" type="button">Open the app</button>
      </div>
      <div class="x-admin-nav" role="tablist" aria-label="Admin sections">
        ${SECTIONS.map((s) => {
          const extra = s.id === "verify" && pending ? ` (${pending})` : s.id === "reports" && open ? ` (${open})` : "";
          return `<button type="button" role="tab" data-admin-sec="${s.id}" aria-selected="${section === s.id}">${esc(s.label)}${extra}</button>`;
        }).join("")}
      </div>
      <div class="x-admin-body" id="admin-body">${data.loading ? `<div class="x-panel"><p class="x-meta">Loading dashboard…</p></div>` : sectionBody(section, data)}</div>`;
  }

  window.MK_ADMIN = { SECTIONS, render, profileSheet, confirmSheet, sanctionBadge, esc, fallbackStats };
})();
