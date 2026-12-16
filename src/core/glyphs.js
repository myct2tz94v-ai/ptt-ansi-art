import { BG_PALETTE, FG_PALETTE, oklabDistSq, rgbChroma, rgbToOklab } from "./palette.js";

function makeMask8(fn) {
  const m = new Uint8Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      m[y * 8 + x] = fn(x, y) ? 1 : 0;
    }
  }
  return m;
}

function makeMask4(fn) {
  const m = new Uint8Array(32);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 4; x++) {
      m[y * 4 + x] = fn(x, y) ? 1 : 0;
    }
  }
  return m;
}

export const HALF_SPACE = {
  ch: " ",
  w: 1,
  cat: "half_bg",
  strictBig5: true,
  mask: makeMask4(() => false),
};

export const HALF_EDGE_GLYPHS = [
  HALF_SPACE,
  { ch: "_", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => y === 7) },
  { ch: "-", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => y === 3 || y === 4) },
  { ch: "=", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => y === 2 || y === 5) },
  { ch: "|", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => x === 1 || x === 2) },
  { ch: "/", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => Math.abs((3 - x) * 2 - y) <= 1.2) },
  { ch: "\\", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => Math.abs(x * 2 - y) <= 1.2) },
  { ch: "'", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => (x === 1 || x === 2) && y <= 2) },
  { ch: ".", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => (x === 1 || x === 2) && y >= 6) },
  { ch: ",", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => x === 2 && y >= 5) },
  { ch: ":", w: 1, cat: "half_sym", strictBig5: true, mask: makeMask4((x, y) => (x === 1 || x === 2) && (y === 2 || y === 5)) },
  {
    ch: "(",
    w: 1,
    cat: "half_sym",
    strictBig5: true,
    mask: makeMask4((x, y) => (y === 0 || y === 7 ? x === 2 : y === 1 || y === 6 ? x === 1 : x === 0)),
  },
  {
    ch: ")",
    w: 1,
    cat: "half_sym",
    strictBig5: true,
    mask: makeMask4((x, y) => (y === 0 || y === 7 ? x === 1 : y === 1 || y === 6 ? x === 2 : x === 3)),
  },
];

// 網點混色符號（U+2591/U+2592 非標準 Big5，U+2593 僅 CP950 F9FE）
export const SHADE_25 = {
  ch: "░",
  w: 2,
  cat: "shade",
  weight: 0.25,
  strictBig5: false,
  mask: makeMask8((x, y) => x % 2 === 0 && y % 2 === 0),
};
export const SHADE_50 = {
  ch: "▒",
  w: 2,
  cat: "shade",
  weight: 0.5,
  strictBig5: false,
  mask: makeMask8((x, y) => (x + y) % 2 === 0),
};
export const SHADE_75 = {
  ch: "▓",
  w: 2,
  cat: "shade",
  weight: 0.75,
  strictBig5: false,
  mask: makeMask8((x, y) => !(x % 2 === 1 && y % 2 === 1)),
};
export const SHADE_GLYPHS = [SHADE_25, SHADE_50, SHADE_75];

export const SOLID_GL = {
  ch: "█",
  w: 2,
  cat: "solid",
  weight: 1.0,
  big5Hex: "A269",
  big5Bytes: [0xa2, 0x69],
  strictBig5: true,
  mask: makeMask8(() => true),
};

export const FULL_SHAPE_GLYPHS = [
  { ch: "▁", w: 2, cat: "block", big5Hex: "A262", big5Bytes: [0xa2, 0x62], strictBig5: true, mask: makeMask8((x, y) => y >= 7) },
  { ch: "▂", w: 2, cat: "block", big5Hex: "A263", big5Bytes: [0xa2, 0x63], strictBig5: true, mask: makeMask8((x, y) => y >= 6) },
  { ch: "▃", w: 2, cat: "block", big5Hex: "A264", big5Bytes: [0xa2, 0x64], strictBig5: true, mask: makeMask8((x, y) => y >= 5) },
  { ch: "▄", w: 2, cat: "block", big5Hex: "A265", big5Bytes: [0xa2, 0x65], strictBig5: true, mask: makeMask8((x, y) => y >= 4) },
  { ch: "▅", w: 2, cat: "block", big5Hex: "A266", big5Bytes: [0xa2, 0x66], strictBig5: true, mask: makeMask8((x, y) => y >= 3) },
  { ch: "▆", w: 2, cat: "block", big5Hex: "A267", big5Bytes: [0xa2, 0x67], strictBig5: true, mask: makeMask8((x, y) => y >= 2) },
  { ch: "▇", w: 2, cat: "block", big5Hex: "A268", big5Bytes: [0xa2, 0x68], strictBig5: true, mask: makeMask8((x, y) => y >= 1) },
  SOLID_GL,
  { ch: "▏", w: 2, cat: "block", big5Hex: "A26A", big5Bytes: [0xa2, 0x6a], strictBig5: true, mask: makeMask8((x) => x < 1) },
  { ch: "▎", w: 2, cat: "block", big5Hex: "A26B", big5Bytes: [0xa2, 0x6b], strictBig5: true, mask: makeMask8((x) => x < 2) },
  { ch: "▍", w: 2, cat: "block", big5Hex: "A26C", big5Bytes: [0xa2, 0x6c], strictBig5: true, mask: makeMask8((x) => x < 3) },
  { ch: "▌", w: 2, cat: "block", big5Hex: "A26D", big5Bytes: [0xa2, 0x6d], strictBig5: true, mask: makeMask8((x) => x < 4) },
  { ch: "▋", w: 2, cat: "block", big5Hex: "A26E", big5Bytes: [0xa2, 0x6e], strictBig5: true, mask: makeMask8((x) => x < 5) },
  { ch: "▊", w: 2, cat: "block", big5Hex: "A26F", big5Bytes: [0xa2, 0x6f], strictBig5: true, mask: makeMask8((x) => x < 6) },
  { ch: "▉", w: 2, cat: "block", big5Hex: "A270", big5Bytes: [0xa2, 0x70], strictBig5: true, mask: makeMask8((x) => x < 7) },
  { ch: "◢", w: 2, cat: "tri", big5Hex: "A2A8", big5Bytes: [0xa2, 0xa8], strictBig5: true, mask: makeMask8((x, y) => x + y >= 7) },
  { ch: "◣", w: 2, cat: "tri", big5Hex: "A2A9", big5Bytes: [0xa2, 0xa9], strictBig5: true, mask: makeMask8((x, y) => x <= y) },
  { ch: "◤", w: 2, cat: "tri", big5Hex: "A2AB", big5Bytes: [0xa2, 0xab], strictBig5: true, mask: makeMask8((x, y) => x + y <= 7) },
  { ch: "◥", w: 2, cat: "tri", big5Hex: "A2AA", big5Bytes: [0xa2, 0xaa], strictBig5: true, mask: makeMask8((x, y) => x >= y) },
  {
    ch: "▲",
    w: 2,
    cat: "geo",
    big5Hex: "A1B6",
    big5Bytes: [0xa1, 0xb6],
    strictBig5: true,
    mask: makeMask8((x, y) => y >= 1 && Math.abs(x - 3.5) <= (y - 0.5) * 0.55),
  },
  {
    ch: "▼",
    w: 2,
    cat: "geo",
    big5Hex: "A1BF",
    big5Bytes: [0xa1, 0xbf],
    strictBig5: true,
    mask: makeMask8((x, y) => y <= 6 && Math.abs(x - 3.5) <= (6.5 - y) * 0.55),
  },
  {
    ch: "●",
    w: 2,
    cat: "geo",
    big5Hex: "A1B4",
    big5Bytes: [0xa1, 0xb4],
    strictBig5: true,
    mask: makeMask8((x, y) => (x - 3.5) * (x - 3.5) + (y - 3.5) * (y - 3.5) <= 10.5),
  },
  {
    ch: "◆",
    w: 2,
    cat: "geo",
    big5Hex: "A1BB",
    big5Bytes: [0xa1, 0xbb],
    strictBig5: true,
    mask: makeMask8((x, y) => Math.abs(x - 3.5) + Math.abs(y - 3.5) <= 3.6),
  },
  {
    ch: "─",
    w: 2,
    cat: "line",
    big5Hex: "A277",
    big5Bytes: [0xa2, 0x77],
    strictBig5: true,
    mask: makeMask8((x, y) => y === 3 || y === 4),
  },
  {
    ch: "│",
    w: 2,
    cat: "line",
    big5Hex: "A278",
    big5Bytes: [0xa2, 0x78],
    strictBig5: true,
    mask: makeMask8((x) => x === 3 || x === 4),
  },
  {
    ch: "═",
    w: 2,
    cat: "line",
    big5Hex: "A2A4",
    big5Bytes: [0xa2, 0xa4],
    strictBig5: true,
    mask: makeMask8((x, y) => y === 2 || y === 5),
  },
];

export const BIG5_CHAR_MAP = new Map(
  FULL_SHAPE_GLYPHS.map((g) => [g.ch, g.big5Bytes])
);

export const CP950_EXT_CHAR_MAP = new Map([
  ["▓", [0xf9, 0xfe]],
]);

export const STRICT_BIG5_ALLOWED_SET = new Set([
  ...HALF_EDGE_GLYPHS.map((g) => g.ch),
  ...FULL_SHAPE_GLYPHS.map((g) => g.ch),
]);

export const UTF8_EXTENDED_ALLOWED_SET = new Set([
  ...STRICT_BIG5_ALLOWED_SET,
  ...SHADE_GLYPHS.map((g) => g.ch),
]);

export const MIX_TABLE = [];
(function buildMixTable() {
  for (let fi = 0; fi < FG_PALETTE.length; fi++) {
    const f = FG_PALETTE[fi];
    MIX_TABLE.push({
      bg: 0,
      fg: fi,
      glyph: SOLID_GL,
      r: f.r,
      g: f.g,
      b: f.b,
      L: f.L,
      a: f.a,
      okB: f.okB,
      C: f.C,
      na: f.na,
      nb: f.nb,
      gray: f.gray,
      pairDist: 0,
    });
  }
  for (let bi = 0; bi < BG_PALETTE.length; bi++) {
    const b = BG_PALETTE[bi];
    for (let fi = 0; fi < FG_PALETTE.length; fi++) {
      if (bi === fi) continue;
      const f = FG_PALETTE[fi];
      // 封鎖明顯易生雜點的配對：有彩度色與純白 (#FFFFFF) 混用，或紫／紅與淺灰 (#C0C0C0) 混用
      if (b.gray !== f.gray && f.r === 255 && f.g === 255 && f.b === 255) continue;
      if (b.gray !== f.gray && f.code === 37 && f.bold === 0 && (b.code === 31 || b.code === 35)) continue;
      if (b.gray !== f.gray && b.code === 37 && (f.code === 31 || f.code === 35)) continue;
      const pairDist = oklabDistSq(b.L, b.a, b.okB, f.L, f.a, f.okB);
      if (pairDist > 0.22) continue;
      for (const sh of SHADE_GLYPHS) {
        const w = sh.weight;
        const mr = b.r * (1 - w) + f.r * w;
        const mg = b.g * (1 - w) + f.g * w;
        const mb = b.b * (1 - w) + f.b * w;
        const [L, a, okB] = rgbToOklab(mr, mg, mb);
        const C = Math.hypot(a, okB);
        MIX_TABLE.push({
          bg: bi,
          fg: fi,
          glyph: sh,
          r: mr,
          g: mg,
          b: mb,
          L,
          a,
          okB,
          C,
          na: C > 1e-6 ? a / C : 0,
          nb: C > 1e-6 ? okB / C : 0,
          gray: rgbChroma(mr, mg, mb) < 22,
          pairDist,
        });
      }
    }
  }
})();

export const SPLIT_CANDIDATE_GLYPHS = FULL_SHAPE_GLYPHS.filter((g) =>
  ["█", "▄", "▃", "▅", "◢", "◣", "◤", "◥", "─", "═"].includes(g.ch)
);

export function isStrictBig5Char(ch) {
  return STRICT_BIG5_ALLOWED_SET.has(ch);
}

export function getVisualWidth(ch) {
  const code = ch.codePointAt(0);
  if (code !== undefined && code >= 0x20 && code <= 0x7e) {
    return 1;
  }
  return 2;
}
