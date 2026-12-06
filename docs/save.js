"use strict";
/* MH Tri save file: read each hunter's charm table, and write a copy with a hunter moved to another
   table. No DOM. Layout from main.dol (save 0x80449a80.., load 0x8044b290..), checked on a real save:
   - The file is data/nocopy/data00 in the game's Wii save folder, 0x14000 bytes, big-endian.
   - +0x04 u32: checksum = sum of the bytes from +0x08 to the end.
   - +0x1a..0x1c: hunter slot 1..3 in use.
   - Hunter n's block is at 0x48 + n * 0x6000: name at +3, RNG slots 0-3 at +0x3920.
     Charms roll from RNG slot 1 (+0x3922), so that value is the hunter's table.
   Moving a hunter writes only RNG slot 1 (the target cycle's smallest value) and the checksum. */
(function (root) {
  const E = root.TRI_CHARM;
  const SIZE = 0x14000, BLOCK = 0x6000, BASE = 0x48, RNG1 = 0x3922;

  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const sum = (b) => { let s = 0; for (let i = 8; i < SIZE; i++) s = (s + b[i]) >>> 0; return s; };

  function open(bytes, fileName) {
    const name = String(fileName || "").replace(/^.*[\\/]/, "");
    if (bytes.length !== SIZE) {
      throw new Error("That file is " + bytes.length.toLocaleString("en-US") + " bytes. A Tri save (data00) is exactly 81,920." +
        (bytes.length > SIZE ? " A data.bin exported to an SD card is encrypted and can't be read here: use the data00 save file." : ""));
    }
    const warnings = [];
    if (u32(bytes, 4) !== sum(bytes)) warnings.push("The checksum doesn't match, so the file may be damaged or edited. A changed copy gets a fresh checksum.");
    const hunters = [];
    for (let n = 0; n < 3; n++) {
      if (!bytes[0x1a + n]) continue;
      const b = BASE + n * BLOCK;
      let hn = "";
      for (let i = b + 3; i < b + 0x15 && bytes[i]; i++) hn += String.fromCharCode(bytes[i]);
      const state = u16(bytes, b + RNG1);
      hunters.push({ slot: n, name: hn || "Hunter " + (n + 1), state, table: () => E.tableOfState(state) });
    }
    if (!hunters.length) throw new Error("This save has no hunters.");
    return {
      fileName: name || "data00", warnings, hunters,
      // A copy with hunter `slot` moved to table number `table`; the opened bytes stay as they were.
      changed({ slot, table }) {
        const out = bytes.slice();
        const t = E.TABLES.find(x => x.num === table);
        const h = hunters.find(x => x.slot === slot);
        if (!t || !h) throw new Error("Unknown hunter or table.");
        if (h.table() !== t) {
          const o = BASE + slot * BLOCK + RNG1;
          out[o] = t.cycle >> 8; out[o + 1] = t.cycle & 0xff;
        }
        const s = sum(out);
        out[4] = s >>> 24; out[5] = (s >>> 16) & 0xff; out[6] = (s >>> 8) & 0xff; out[7] = s & 0xff;
        return out;
      },
    };
  }

  root.TRI_SAVE = { open, SIZE };
})(typeof window !== "undefined" ? window : globalThis);
