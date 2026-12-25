// Town picker: a search box that filters a normal <select> built from towns-data.js.
// Same list as the database (private.towns), so a saved town is always accepted.
(function () {
  var D = window.MK_TOWN_DATA || { groups: [], aliases: {} };
  var norm = function (s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); };
  var ALL = [];
  D.groups.forEach(function (g) { g.towns.forEach(function (t) { ALL.push(t); }); });
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Fill a <select> (optionally filtered by a search text). Keeps `current` selectable even if it's an old free-text town.
  function fill(sel, q, current) {
    var nq = norm(q), alias = D.aliases[nq] || null, html = '<option value="">Choose your town</option>', count = 0, only = null;
    var known = ALL.indexOf(current) >= 0;
    if (current && !known) html += '<option value="' + esc(current) + '">' + esc(current) + " (current)</option>";
    D.groups.forEach(function (g) {
      var hits = g.towns.filter(function (t) { return !nq || norm(t).indexOf(nq) >= 0 || t === alias; });
      if (!hits.length) return;
      html += '<optgroup label="' + esc(g.label) + '">' + hits.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("") + "</optgroup>";
      count += hits.length; only = hits[0];
    });
    sel.innerHTML = html;
    sel.value = "";
    if (current) sel.value = current;          // stays picked only if it's still in the filtered list
    if (sel.selectedIndex < 0) sel.value = "";
    // one match for what they typed (e.g. "ntin" or "KLA"): pick it for them
    if (nq && count === 1 && only) sel.value = only;
    return count;
  }

  // Wire a search box + select pair. onPick(town) runs when the select changes.
  function wire(input, sel, current, onPick) {
    fill(sel, "", current || "");
    input.addEventListener("input", function () {
      var before = sel.value, n = fill(sel, input.value, before);
      input.setAttribute("aria-invalid", n ? "false" : "true");
      var hint = input.parentNode.querySelector("[data-town-none]");
      if (hint) hint.hidden = !!n;
      if (sel.value !== before && onPick) onPick(sel.value);
    });
    if (onPick) sel.addEventListener("change", function () { onPick(sel.value); });
  }

  window.MK_TOWNS = { all: ALL, fill: fill, wire: wire, isKnown: function (t) { return ALL.indexOf(t) >= 0; } };

  // Setup screen (used by both the live app and the demo)
  var q = document.getElementById("s-town-q"), s = document.getElementById("s-town");
  if (q && s) wire(q, s, "");
})();
