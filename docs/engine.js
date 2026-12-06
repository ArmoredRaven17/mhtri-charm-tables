"use strict";
/* MH Tri charm engine: the game's own generator, decoded from main.dol (RMHE08). No DOM.
   Notes with addresses: MHTri-Extract/notes/charms.md.
   - rand(slot)  0x800ceebc  x -> (x || 1) * 176 mod 65363; charms use slot 1.
   - open        0x8027fac4  item 440/441/442 -> generator(charm 0/1/2).
   - generator   0x8027f778  weighted template (name, max slots, fixed points), then slots, then trees.
   - pool pick   0x8027f674  tree from a pool; skill 2 skips skill 1's tree.
   The generator below is the same code as MHTri-Extract/tools/charm_engine.js, which matches
   charm_gen.py on every state x charm (sha256 of the full dump). */
(function (root) {
  const D = root.TRI_CHARM_DATA;
  const MOD = 65363;
  const step = (x) => ((x || 1) * 176) % MOD;

  function pickTree(pool, exclude, s) {
    const n = pool.length;
    let k = -1;
    if (exclude) for (let i = 0; i < n; i++) if (pool[i] === exclude) k = i;
    s.v = step(s.v);
    return k < 0 ? pool[s.v % n] : pool[(k + 1 + s.v % (n - 1)) % n];
  }

  // One charm opened at RNG state `state`. rarity = talisman name id (1 Pawn .. 7 Dragon).
  function generate(charm, state) {
    const s = { v: state }, rows = D.templates[charm];
    let tot = 0, e;
    for (const r of rows) tot += r.w;
    s.v = step(s.v);
    let r = s.v % tot;
    for (e of rows) { if (r < e.w) break; r -= e.w; }
    let slots;
    if (e.slotcode <= 1) slots = e.slotcode;
    else if (e.slotcode === 2) { s.v = step(s.v); slots = (s.v & 1) ? 2 : 1; }
    else {
      s.v = step(s.v);
      if (s.v & 1) { s.v = step(s.v); slots = (s.v % 100 < 20) ? 3 : 2; } else slots = 1;
    }
    let id1 = 0, p1 = 0, id2 = 0, p2 = 0, n = slots;
    if (n < 3 && e.pts1 !== 0) {
      if (e.pool1) { id1 = pickTree(D.pools[e.pool1 - 1], 0, s); p1 = e.pts1; n++; }
      if (n < 3 && e.pts2 !== 0 && e.pool2) { id2 = pickTree(D.pools[e.pool2 - 1], id1, s); p2 = e.pts2; }
    }
    return { rarity: e.name, slots, id1, p1, id2, p2, next: s.v };
  }
  const keyOf = (t) => [t.rarity, t.slots, t.id1, t.p1, t.id2, t.p2].join(",");

  // Exact chance of each talisman per charm opened, ignoring the table: key -> [p per charm].
  function exactOdds() {
    const out = new Map();
    const add = (c, t, p) => {
      const k = keyOf(t);
      let a = out.get(k);
      if (!a) out.set(k, (a = new Array(D.charms.length).fill(0)));
      a[c] += p;
    };
    D.templates.forEach((rows, c) => {
      const tot = rows.reduce((s, e) => s + e.w, 0);
      for (const e of rows) {
        const pe = e.w / tot;
        const opts = e.slotcode <= 1 ? [[e.slotcode, 1]] : e.slotcode === 2 ? [[1, .5], [2, .5]] : [[1, .5], [2, .4], [3, .1]];
        for (const [slots, po] of opts) {
          const ps = pe * po;
          if (!(slots < 3 && e.pts1 !== 0 && e.pool1)) { add(c, { rarity: e.name, slots, id1: 0, p1: 0, id2: 0, p2: 0 }, ps); continue; }
          const P1 = D.pools[e.pool1 - 1];
          for (const id1 of P1) {
            const pa = ps / P1.length;
            if (slots + 1 < 3 && e.pts2 !== 0 && e.pool2) {
              const P2 = D.pools[e.pool2 - 1], m = P2.includes(id1) ? P2.length - 1 : P2.length;
              for (const id2 of P2) if (id2 !== id1) add(c, { rarity: e.name, slots, id1, p1: e.pts1, id2, p2: e.pts2 }, pa / m);
            } else add(c, { rarity: e.name, slots, id1, p1: e.pts1, id2: 0, p2: 0 }, pa);
          }
        }
      }
    });
    return out;
  }

  // Tables = the 17 cycles of the RNG. Numbered like MH3U's tables (same generator, same cycles),
  // using the MH3U save editor's numbering (Athena's ASS): cycle id = smallest state.
  const NAMED = { 1: 1, 15: 2, 5: 3, 13: 4, 4: 5, 3: 6, 9: 7, 12: 8, 26: 9, 18: 10, 163: 11, 401: 12, 6: 13, 2: 14, 489: 15, 802: 16, 1203: 17 };
  const CYCLE = new Int32Array(MOD);   // state -> cycle id
  const CYCLES = {};
  for (let x = 1; x < MOD; x++) {
    if (CYCLE[x]) continue;
    const states = [];
    let y = x;
    while (!CYCLE[y]) { CYCLE[y] = x; states.push(y); y = step(y); }
    CYCLES[x] = states;
  }
  // The table a stored RNG value belongs to (0 behaves as 1; values past the modulus wrap).
  const tableOfState = (v) => byCycle[CYCLE[(v % MOD) || 1]];

  const ODDS = exactOdds();
  const TABLES = [];
  const byCycle = {};
  for (const [cid, states] of Object.entries(CYCLES)) {
    const byKey = new Map();
    for (const s of states) {
      for (let c = 0; c < D.charms.length; c++) {
        const t = generate(c, s), k = keyOf(t);
        let row = byKey.get(k);
        if (!row) {
          row = { key: k, rarity: t.rarity, slots: t.slots, id1: t.id1, p1: t.p1, id2: t.id2, p2: t.p2,
            ways: new Array(D.charms.length).fill(0), odds: ODDS.get(k) };
          byKey.set(k, row);
        }
        row.ways[c]++;
      }
    }
    const t = { num: NAMED[cid], cycle: +cid, states: states.length, cursed: states.length !== 5400,
      total: states.length * D.charms.length, rows: [...byKey.values()], byKey };
    TABLES.push(t);
    byCycle[cid] = t;
  }
  TABLES.sort((a, b) => a.num - b.num);

  root.TRI_CHARM = { MOD, step, generate, keyOf, CYCLE, CYCLES, NAMED, TABLES, ODDS, tableOfState, data: D };
})(typeof window !== "undefined" ? window : globalThis);
