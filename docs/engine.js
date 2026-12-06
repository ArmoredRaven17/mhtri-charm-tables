"use strict";
/* MH Tri charm engine: the game's own generator, decoded from main.dol (RMHE08). No DOM.
   Notes with addresses: MHTri-Extract/notes/charms.md.
   - rand(slot)  0x800ceebc  x -> (x || 1) * 176 mod 65363; charms use slot 1.
   - open        0x8027fac4  item 440/441/442 -> generator(charm 0/1/2).
   - generator   0x8027f778  weighted template (name, max slots, fixed points), then slots, then trees.
   - pool pick   0x8027f674  tree from a pool; skill 2 skips skill 1's tree.
   The generator below is the same code as MHTri-Extract/tools/charm_engine.js, which matches
   charm_gen.py on every state x charm (sha256 of the full dump).

   Seeding (notes, "Seeding"): at boot the game sets the RNG to the constant 16, and a hunter's saved
   value always descends from it. So charms only ever roll from the 5,400 values on 16's cycle, and
   this file rolls every charm from every one of them. The RNG's other 16 cycles are never reached in
   play, so they aren't listed. */
(function (root) {
  const D = root.TRI_CHARM_DATA;
  const MOD = 65363, SEED = 16;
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

  // Every RNG value reachable from the seed, and every talisman each charm gives from them.
  // ways[c] = how many of those values make charm c give this talisman.
  const STATES = [];
  for (let x = SEED; !STATES.length || x !== SEED; x = step(x)) STATES.push(x);
  const byKey = new Map();
  for (const s of STATES) {
    for (let c = 0; c < D.charms.length; c++) {
      const t = generate(c, s), k = keyOf(t);
      let row = byKey.get(k);
      if (!row) {
        row = { key: k, rarity: t.rarity, slots: t.slots, id1: t.id1, p1: t.p1, id2: t.id2, p2: t.p2,
          ways: new Array(D.charms.length).fill(0) };
        byKey.set(k, row);
      }
      row.ways[c]++;
    }
  }

  root.TRI_CHARM = { MOD, SEED, step, generate, keyOf, STATES, ROWS: [...byKey.values()], data: D };
})(typeof window !== "undefined" ? window : globalThis);
