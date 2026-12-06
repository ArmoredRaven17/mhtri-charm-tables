"use strict";
/* MH Tri Charm Tables — all app logic (IIFE, no modules). Browse every talisman a table (or every
   table) can give, with the tables each one comes from. Ported from the MH3U Talisman Tables app;
   engine.js rolls the charms, save.js reads and changes a save, this file is the UI. */
(function () {
  const E = window.TRI_CHARM, D = E.data;
  const $ = (id) => document.getElementById(id);
  // All text goes in through textContent, never innerHTML.
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fmt = (n) => n.toLocaleString("en-US");
  const ICON = (name) => "assets/MonsterIcons/MHTri-" + name + "_Icon.png";

  // ── Names ────────────────────────────────────────────────────────────────
  const TREE = D.trees;
  const treeName = (id) => TREE[id] || "?";
  const SKILL_IDS = Object.keys(TREE).map(Number).sort((a, b) => treeName(a).localeCompare(treeName(b)));
  const CHARM_SHORT = D.charms.map(c => c.name.replace(/ Charm$/, ""));
  const talName = (rar) => D.talismans[rar] || "?";
  const signed = (p) => (p > 0 ? "+" : "") + p;
  const slotText = (n) => "◯".repeat(n) + "–".repeat(3 - n);
  const byNum = Object.fromEntries(E.TABLES.map(t => [t.num, t]));

  const skillCell = (id, p) => {
    const td = el("td");
    if (!id) { td.append(el("span", "none", "—")); return td; }
    td.append(el("span", null, treeName(id)), el("span", "pts" + (p < 0 ? " neg" : ""), signed(p)));
    return td;
  };
  const fromText = (row) => row.ways.map((w, i) => (w ? CHARM_SHORT[i] : null)).filter(Boolean).join(", ");

  // A points box with no skill picked is emptied, locked and shows "---".
  const lockPoints = (input, hasSkill, placeholder) => {
    if (!hasSkill) input.value = "";
    input.disabled = !hasSkill;
    input.placeholder = hasSkill ? placeholder : "---";
  };

  const fillSkillSelect = (sel, first) => {
    sel.replaceChildren();
    for (const [v, label] of first) sel.append(new Option(label, v));
    for (const id of SKILL_IDS) sel.append(new Option(treeName(id), id));
  };

  // ── Every talisman across all tables ─────────────────────────────────────
  // ALL merges identical talismans from every table and records which tables give each one, so
  // every row can list its tables and "All tables" can be browsed like one big table.
  const ALL = new Map();
  for (const t of E.TABLES) {
    for (const r of t.rows) {
      let a = ALL.get(r.key);
      if (!a) {
        a = { ...r, ways: new Array(D.charms.length).fill(0), tables: [] };
        ALL.set(r.key, a);
      }
      r.ways.forEach((w, i) => (a.ways[i] += w));
      a.tables.push(t.num);
      r.tables = a.tables;
    }
  }
  // Talismans the templates allow that no table can ever roll (none in Tri, but kept honest).
  for (const [k, odds] of E.ODDS) {
    if (ALL.has(k)) continue;
    const [rarity, slots, id1, p1, id2, p2] = k.split(",").map(Number);
    ALL.set(k, { key: k, rarity, slots, id1, p1, id2, p2, ways: odds.map(() => 0), odds, tables: [] });
  }
  const ALL_ROWS = [...ALL.values()];
  ALL_ROWS.forEach(a => a.tables.sort((x, y) => x - y));
  const NORMAL = E.TABLES.filter(t => !t.cursed).map(t => t.num).sort((x, y) => x - y).join(",");
  const tablesText = (nums) => !nums.length ? "None" : nums.length === E.TABLES.length ? "All tables"
    : nums.join(",") === NORMAL ? "All normal tables" : nums.map(n => "T" + n).join(", ");

  // ── Preferences ──────────────────────────────────────────────────────────
  // table 0 = All tables.
  const PREFS_KEY = "mhtri-charm-tables-prefs";
  const DEFAULT_F = { table: 0, charm: -1, skill: 0, min: "", skill2: 0, slots: 0, sort: "skill", best: false };
  let prefs = { f: { ...DEFAULT_F } };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (p && typeof p === "object" && p.f && typeof p.f === "object") {
      const f = p.f, n = (v) => (Number.isInteger(v) ? v : null);
      if (f.table === 0 || byNum[n(f.table)]) prefs.f.table = f.table;
      if (n(f.charm) !== null && f.charm >= -1 && f.charm < D.charms.length) prefs.f.charm = f.charm;
      if (TREE[n(f.skill)]) prefs.f.skill = f.skill;
      if (TREE[n(f.skill2)] || f.skill2 === -1) prefs.f.skill2 = f.skill2;
      if (n(f.min) !== null) prefs.f.min = f.min;
      if ([0, 1, 2, 3].includes(f.slots)) prefs.f.slots = f.slots;
      if (["skill", "points", "slots", "rarity"].includes(f.sort)) prefs.f.sort = f.sort;
      prefs.f.best = f.best === true;
    }
  } catch (e) {}
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {} };

  // ── Browse ───────────────────────────────────────────────────────────────
  $("fTable").append(new Option("All tables", 0));
  for (const t of E.TABLES) $("fTable").append(new Option("T" + t.num + (t.cursed ? " (cursed)" : ""), t.num));
  $("fCharm").append(new Option("All charms", -1));
  D.charms.forEach((c, i) => $("fCharm").append(new Option(c.name, i)));
  fillSkillSelect($("fSkill"), [[0, "Any skill"]]);
  fillSkillSelect($("fSkill2"), [[0, "Any"], [-1, "No second skill"]]);

  // T1-T17 squares: lit when that table can roll a talisman matching the filters. Clicking one
  // shows that table; clicking the shown one again goes back to All tables.
  const SQUARES = {};
  for (const t of E.TABLES) {
    const b = el("button", "tsq" + (t.cursed ? " cursed" : ""), "T" + t.num);
    b.addEventListener("click", () => {
      prefs.f.table = prefs.f.table === t.num ? 0 : t.num;
      $("fTable").value = prefs.f.table;
      savePrefs(); shown = PAGE; renderBrowse();
    });
    SQUARES[t.num] = b;
    $("tableStrip").append(b);
  }

  const PAGE = 200;
  let shown = PAGE, current = [];

  function syncFilterInputs() {
    const f = prefs.f;
    $("fTable").value = f.table; $("fCharm").value = f.charm; $("fSkill").value = f.skill;
    $("fMin").value = f.min; $("fSkill2").value = f.skill2; $("fSlots").value = f.slots;
    $("fSort").value = f.sort; $("fBest").checked = f.best;
    lockPoints($("fMin"), f.skill, "min");
  }
  function readFilters() {
    const f = prefs.f;
    f.table = +$("fTable").value; f.charm = +$("fCharm").value; f.skill = +$("fSkill").value;
    lockPoints($("fMin"), f.skill, "min");
    const min = $("fMin").value.trim();
    f.min = min === "" || isNaN(+min) ? "" : Math.trunc(+min);
    f.skill2 = +$("fSkill2").value; f.slots = +$("fSlots").value; f.sort = $("fSort").value;
    f.best = $("fBest").checked;
    savePrefs();
    shown = PAGE;
    renderBrowse();
  }
  ["fTable", "fCharm", "fSkill", "fSkill2", "fSlots", "fSort", "fBest"].forEach(id => $(id).addEventListener("change", readFilters));
  $("fMin").addEventListener("input", readFilters);
  $("fReset").addEventListener("click", () => {
    prefs.f = { ...DEFAULT_F, table: prefs.f.table };
    syncFilterInputs(); shown = PAGE; savePrefs(); renderBrowse();
  });

  const ptsOf = (r, id) => (r.id1 === id ? r.p1 : r.id2 === id ? r.p2 : null);

  // Best rolls only (as in the MH3U app): drop a talisman when another in the list beats it. The
  // other one needs at least as many slots and at least as many points in every skill either of
  // them has, a missing skill counting as 0, and must be better somewhere. So a negative skill loses
  // to not having it. Different talisman names alone don't count as better. Skill 1 always has
  // positive points in Tri too, so the same shortcuts hold.
  function bestOnly(rows) {
    const bySkill = new Map();
    const entry = (id) => {
      let e = bySkill.get(id);
      if (!e) bySkill.set(id, (e = { pairs: new Map(), clean: [], top: [-99, -99, -99, -99] }));
      return e;
    };
    const add = (id, r, p, oid, op) => {
      const e = entry(id), x = { r, p, oid, op, slots: r.slots };
      if (!e.pairs.has(oid)) e.pairs.set(oid, []);
      e.pairs.get(oid).push(x);
      if (!oid || op >= 0) {
        e.clean.push(x);
        for (let k = 0; k <= r.slots; k++) if (p > e.top[k]) e.top[k] = p;
      }
    };
    // Skill-less talismans (slots only) are beaten by any row with at least as many slots and a skill.
    const bare = rows.filter(r => !r.id1), skilled = rows.filter(r => r.id1);
    const bestSlotsSkilled = skilled.reduce((m, r) => Math.max(m, r.id2 && r.p2 < 0 ? -1 : r.slots), -1);
    for (const r of skilled) {
      add(r.id1, r, r.p1, r.id2, r.p2);
      if (r.id2) add(r.id2, r, r.p2, r.id1, r.p1);
    }
    for (const e of bySkill.values()) e.clean.sort((x, y) => y.p - x.p);

    const beaten = (b) => {
      const { p1, id2, p2, slots } = b, e = bySkill.get(b.id1);
      for (const x of e.pairs.get(id2) || []) {
        if (x.r === b || x.p < p1 || x.slots < slots || x.op < p2) continue;
        if (x.p > p1 || x.slots > slots || x.op > p2) return true;
      }
      if (id2 && p2 > 0) return false;
      if (e.top[slots] < p1) return false;
      if (e.top[slots] > p1 || p2 < 0) return true;
      for (const x of e.clean) {
        if (x.p < p1) break;
        if (x.r === b || x.slots < slots) continue;
        if (x.slots > slots || x.op > 0) return true;
      }
      return false;
    };
    const bareMax = bare.reduce((m, r) => Math.max(m, r.slots), -1);
    const keepBare = bare.filter(r => r.slots === bareMax && r.slots > bestSlotsSkilled);
    return skilled.filter(r => !beaten(r)).concat(keepBare);
  }

  function sortRows(rows, f) {
    // Skill-less talismans (slots only) go after every talisman with a skill.
    const nameCmp = (a, b) => (a.id1 ? 0 : 1) - (b.id1 ? 0 : 1) || treeName(a.id1).localeCompare(treeName(b.id1)) || b.p1 - a.p1 ||
      (a.id2 ? 0 : 1) - (b.id2 ? 0 : 1) || treeName(a.id2).localeCompare(treeName(b.id2)) || b.p2 - a.p2 ||
      b.slots - a.slots || b.rarity - a.rarity;
    const cmp = {
      skill: nameCmp,
      points: f.skill ? (a, b) => ptsOf(b, f.skill) - ptsOf(a, f.skill) || nameCmp(a, b)
                      : (a, b) => b.p1 - a.p1 || b.p2 - a.p2 || nameCmp(a, b),
      slots: (a, b) => b.slots - a.slots || nameCmp(a, b),
      rarity: (a, b) => b.rarity - a.rarity || nameCmp(a, b),
    }[f.sort];
    return rows.sort(cmp);
  }

  function renderTableCard(t, rows) {
    const card = $("tableCard");
    card.replaceChildren();
    if (!t) {
      card.append(el("h2", null, "All tables"));
      const rolls = E.TABLES.reduce((n, tb) => n + tb.total, 0);
      card.append(el("p", null, fmt(rolls) + " rolls across all 17 tables, which come out as " + fmt(rows.length) +
        " different talismans."));
      card.append(el("p", null, "The Tables column shows which tables can give each one."));
    } else {
      const h = el("h2", null, "Table " + t.num);
      h.append(el("span", "badge " + (t.cursed ? "cursed" : "safe"), t.cursed ? "CURSED" : "NORMAL"));
      card.append(h);
      // Rolls = every charm from every point on the table; many rolls give the same talisman.
      card.append(el("p", null, t.cursed
        ? "A cursed table: only " + fmt(t.total) + " rolls, which come out as " + fmt(rows.length) + " different talismans."
        : fmt(t.total) + " rolls across the three charms, which come out as " + fmt(rows.length) +
          " different talismans, since many rolls give the same one."));
      if (t.cursed) card.append(el("p", null, "A normal table has 16,200 rolls and about 8,700 different talismans."));
    }
    const counts = el("div", "charm-counts");
    D.charms.forEach((c, i) => {
      const n = rows.reduce((s, r) => s + (r.ways[i] || (!t && r.odds[i]) ? 1 : 0), 0);
      counts.append(el("span", null, c.name + ": " + fmt(n)));
    });
    card.append(counts);
  }

  function renderBrowse() {
    const f = prefs.f, t = byNum[f.table] || null;
    renderTableCard(t, t ? t.rows : ALL_ROWS);
    const pass = (r) => {
      if (f.charm >= 0 && !(r.ways[f.charm] || r.odds[f.charm])) return false;
      if (r.slots < f.slots) return false;
      if (f.skill) {
        const p = ptsOf(r, f.skill);
        if (p === null || (f.min !== "" && p < f.min)) return false;
      }
      if (f.skill2 === -1 && r.id2) return false;
      if (f.skill2 > 0) {
        if (r.id1 !== f.skill2 && r.id2 !== f.skill2) return false;
        if (f.skill && f.skill === f.skill2) return false;
      }
      return true;
    };
    // Squares look at every table, whichever one is shown.
    const lit = new Set();
    for (const tb of E.TABLES) {
      if (tb.rows.some(pass)) lit.add(tb.num);
    }
    for (const [num, b] of Object.entries(SQUARES)) {
      b.classList.toggle("off", !lit.has(+num));
      b.classList.toggle("sel", +num === f.table);
      b.title = "T" + num + (lit.has(+num) ? ": can roll a talisman matching the filters" : ": can't roll a talisman matching the filters");
    }
    let rows = (t ? t.rows : ALL_ROWS).filter(pass);
    if (f.best) rows = bestOnly(rows);
    current = sortRows(rows, f);
    drawRows();
  }

  function drawRows() {
    const body = $("talBody"), t = byNum[prefs.f.table] || null;
    body.replaceChildren();
    for (const r of current.slice(0, shown)) {
      const tr = el("tr");
      tr.append(el("td", null, talName(r.rarity)), skillCell(r.id1, r.p1), skillCell(r.id2, r.p2),
        el("td", "slots", slotText(r.slots)),
        el("td", "from col-from", fromText(r) || CHARM_SHORT[r.odds.findIndex(p => p > 0)]), el("td", "tables", tablesText(r.tables)));
      body.append(tr);
    }
    const n = current.length;
    $("listCount").textContent = n === 0
      ? "No talismans match these filters" + (prefs.f.table ? " on this table." : " on any table.")
      : n > shown ? "Showing " + fmt(shown) + " of " + fmt(n) + " talismans" : fmt(n) + " talismans";
    $("moreBtn").classList.toggle("hidden", n <= shown);
  }
  $("moreBtn").addEventListener("click", () => { shown += PAGE; drawRows(); });

  // ── Your Save ────────────────────────────────────────────────────────────
  // The file is read and changed here in the browser (save.js); nothing is uploaded or stored.
  let save = null;
  const show = (id, on) => $(id).classList.toggle("hidden", !on);
  for (const t of E.TABLES) $("saveTable").append(new Option("T" + t.num + (t.cursed ? " (cursed)" : ""), t.num));
  const hunter = () => save.hunters.find(h => h.slot === +$("saveHunter").value) || save.hunters[0];
  const picks = () => ({ slot: hunter().slot, table: +$("saveTable").value });

  function fillHunters(keepSlot) {
    $("saveHunter").replaceChildren();
    for (const h of save.hunters) $("saveHunter").append(new Option("Slot " + (h.slot + 1) + ": " + h.name + " (T" + h.table().num + ")", h.slot));
    if (keepSlot != null && save.hunters.some(h => h.slot === keepSlot)) $("saveHunter").value = keepSlot;
    $("saveTable").value = hunter().table().num;
  }
  function showTable(num) {
    prefs.f.table = num;
    $("fTable").value = num;
    savePrefs(); shown = PAGE; renderBrowse();
  }

  function renderSave() {
    show("saveInfo", !!save);
    const own = save ? hunter().table().num : 0;
    for (const [num, b] of Object.entries(SQUARES)) b.classList.toggle("own", +num === own);
    if (!save) return;
    const h = hunter(), t = h.table();
    $("saveBadge").className = "badge " + (t.cursed ? "cursed" : "safe");
    $("saveBadge").textContent = "T" + t.num;
    $("saveName").textContent = h.name + " · " + save.fileName;
    $("saveNote").textContent = t.cursed
      ? "This hunter is on a cursed table: their charms can only turn into " + fmt(t.rows.length) +
        " different talismans. Move them to a normal table below."
      : "This hunter is on a normal table." + (save.hunters.length > 1 ? " Pick another hunter above to see theirs." : "");
    $("saveWarn").textContent = save.warnings.join(" ");
    show("saveWarn", save.warnings.length > 0);
    $("saveDownload").disabled = picks().table === t.num;
  }

  $("openSaveBtn").addEventListener("click", () => $("saveFile").click());
  $("saveFile").addEventListener("change", async () => {
    const file = $("saveFile").files[0];
    $("saveFile").value = "";   // so the same file can be opened again
    if (!file) return;
    show("saveDone", false);
    try {
      save = TRI_SAVE.open(new Uint8Array(await file.arrayBuffer()), file.name);
      show("saveErr", false);
    } catch (e) {
      save = null;
      $("saveErr").textContent = e.message;
      show("saveErr", true);
    }
    if (save) { fillHunters(); showTable(hunter().table().num); }
    renderSave();
  });
  $("saveHunter").addEventListener("change", () => {
    show("saveDone", false);
    $("saveTable").value = hunter().table().num;
    showTable(hunter().table().num);
    renderSave();
  });
  $("saveTable").addEventListener("change", () => { show("saveDone", false); renderSave(); });

  function giveFile(bytes, name) {
    const a = el("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function downloadChanged() {
    const p = picks(), name = hunter().name, out = save.changed(p);
    giveFile(out, "data00");
    save = TRI_SAVE.open(out, "data00");   // the panel now describes the downloaded file
    fillHunters(p.slot);
    $("saveDone").textContent = "Downloaded data00 with " + name + " on T" + p.table + ". Replace the data00 in the nocopy folder with it.";
    show("saveDone", true);
    showTable(p.table);
    renderSave();
  }
  $("saveDownload").addEventListener("click", () => {
    if (!save) return;
    const p = picks(), t = byNum[p.table];
    if (p.table === hunter().table().num || !t.cursed) return downloadChanged();
    $("cursedText").textContent = "T" + t.num + " is a cursed table: its charms can only turn into " + fmt(t.rows.length) +
      " different talismans. Move this hunter there anyway?";
    show("cursedModal", true);
  });
  $("cursedOk").addEventListener("click", () => { show("cursedModal", false); downloadChanged(); });

  // ── Panels and modals ────────────────────────────────────────────────────
  document.querySelectorAll(".panel-head").forEach(h => h.addEventListener("click", () => {
    const p = h.parentElement;
    p.dataset.open = p.dataset.open === "true" ? "false" : "true";
  }));
  const modal = (btnId, modalId, closeId) => {
    if (btnId) $(btnId).addEventListener("click", () => $(modalId).classList.remove("hidden"));
    $(closeId).addEventListener("click", () => $(modalId).classList.add("hidden"));
    $(modalId).addEventListener("click", (e) => { if (e.target.id === modalId) $(modalId).classList.add("hidden"); });
  };
  modal("helpBtn", "helpModal", "helpClose");
  modal("aboutBtn", "aboutModal", "aboutClose");
  modal("themeBtn", "themeModal", "themeClose");
  modal(null, "cursedModal", "cursedCancel");

  // ── Theme ────────────────────────────────────────────────────────────────
  // Tri's large monsters, with Tri's own icons. Monsters MH3U also has keep the MH3U apps' colours;
  // the rest are taken from their icons. Alatreon uses the "?" icon in Tri, as Forbidden does here.
  const COLORS = [
    ["Rathalos", "#b51717"], ["Agnaktor", "#C7620E"],
    ["Royal Ludroth", "#B8962E"], ["Uragaan", "#74631D"],
    ["Jhen Mohran", "#5E5A3A"], ["Deviljho", "#0B570F"],
    ["Rathian", "#39993E"], ["Gigginox", "#7E9A7E"],
    ["Ceadeus", "#3E6A78"], ["Great Baggi", "#5A78B0"],
    ["Lagiacrus", "#0b3f97"], ["Great Jaggi", "#4e2fa2"],
    ["Gobul", "#4F3D5C"], ["Qurupeco", "#C8679D"],
    ["Diablos", "#997c54"], ["Barroth", "#835A32"],
    ["Barioth", "#7C879B"], ["Forbidden", "#1E2025", "Question Mark"],
  ];
  const COLORS_HEX = Object.fromEntries(COLORS.map(([name, hex]) => [hex.toUpperCase(), name]));
  const COLORS_ICON = Object.fromEntries(COLORS.filter(c => c[2]).map(([name, , icon]) => [name, icon]));
  const monsterIcon = (name) => ICON(name.replace(/ /g, "_"));

  const hexRgb = (h) => { h = h.replace("#", ""); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const clamp01 = (n) => Math.max(0, Math.min(1, n));
  const rgbToHsl = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    if (d === 0) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6
            : max === g ? ((b - r) / d + 2) / 6
            :             ((r - g) / d + 4) / 6;
    return [h, s, l];
  };
  const hslToRgb = ([h, s, l]) => {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h * 6) % 2 - 1)), m = l - c / 2;
    const hi = Math.floor(h * 6) % 6;
    const [r, g, b] = hi === 0 ? [c, x, 0] : hi === 1 ? [x, c, 0] : hi === 2 ? [0, c, x] : hi === 3 ? [0, x, c] : hi === 4 ? [x, 0, c] : [c, 0, x];
    return [r + m, g + m, b + m].map(v => clamp(v * 255));
  };
  const darken = (rgb, f) => { const [h, s, l] = rgbToHsl(rgb); return hslToRgb([h, s, clamp01(l * f)]); };
  const lighten = (rgb, b) => { const [h, s, l] = rgbToHsl(rgb); return hslToRgb([h, s, clamp01(l + (1 - l) * b)]); };
  const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  const THEME_KEY = "mhtri-charm-tables-theme";
  function applyTheme(hex) {
    const c = hexRgb(hex);
    const vars = {
      "--bg": css(darken(c, .70)), "--bg1": css(darken(c, .80)),
      "--content-bg": css(darken(c, .55)), "--panel-bg": css(darken(c, .40)),
      "--input-bg": css(darken(c, .35)), "--bg2": css(darken(c, .95)),
      "--hover": css(darken(c, .30)), "--accent": css(darken(c, .7)),
      "--accent-hover": css(lighten(c, .4)),
    };
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    try { localStorage.setItem(THEME_KEY, hex); } catch (e) {}
    document.querySelectorAll(".swatch").forEach(s => s.classList.toggle("sel", s.dataset.hex === hex));
    const name = COLORS_HEX[hex.toUpperCase()];
    $("titleIcon").src = monsterIcon(name ? COLORS_ICON[name] || name : "Question Mark");
  }
  for (const [name, hex] of COLORS) {
    const d = el("div", "swatch");
    d.dataset.hex = hex;
    d.style.background = hex;
    d.title = name;
    const img = el("img", "swatch-icon");
    img.src = monsterIcon(COLORS_ICON[name] || name);
    img.alt = "";
    d.append(img, el("span", null, name));
    d.addEventListener("click", () => applyTheme(hex));
    $("swatches").appendChild(d);
  }
  const DEFAULT_THEME = "#1E2025";
  let savedTheme = DEFAULT_THEME;
  try { savedTheme = localStorage.getItem(THEME_KEY) || savedTheme; } catch (e) {}
  if (!COLORS_HEX[String(savedTheme).toUpperCase()]) savedTheme = DEFAULT_THEME;
  applyTheme(savedTheme);

  // ── Start ────────────────────────────────────────────────────────────────
  // On a phone the filters stack above the list, so they start folded away.
  if (window.matchMedia("(max-width:760px)").matches) document.querySelectorAll(".sidebar .panel").forEach(p => (p.dataset.open = "false"));
  syncFilterInputs();
  renderBrowse();
})();
