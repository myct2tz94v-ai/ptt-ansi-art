function srgbToLinear(u) {
  const c = u / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * 將 sRGB (0..255) 轉為感知均勻之 OKLab [L, a, b]。
 */
export function rgbToOklab(r, g, b) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return [L, a, okB];
}

function attachOklab(entry) {
  const [L, a, okB] = rgbToOklab(entry.r, entry.g, entry.b);
  const C = Math.hypot(a, okB);
  return {
    ...entry,
    L,
    a,
    okB,
    C,
    na: C > 1e-6 ? a / C : 0,
    nb: C > 1e-6 ? okB / C : 0,
  };
}

export const FG_PALETTE = [
  { r: 0, g: 0, b: 0, bold: 0, code: 30, gray: true },
  { r: 128, g: 0, b: 0, bold: 0, code: 31, gray: false },
  { r: 0, g: 128, b: 0, bold: 0, code: 32, gray: false },
  { r: 128, g: 128, b: 0, bold: 0, code: 33, gray: false },
  { r: 0, g: 0, b: 128, bold: 0, code: 34, gray: false },
  { r: 128, g: 0, b: 128, bold: 0, code: 35, gray: false },
  { r: 0, g: 128, b: 128, bold: 0, code: 36, gray: false },
  { r: 192, g: 192, b: 192, bold: 0, code: 37, gray: true },
  { r: 128, g: 128, b: 128, bold: 1, code: 30, gray: true },
  { r: 255, g: 0, b: 0, bold: 1, code: 31, gray: false },
  { r: 0, g: 255, b: 0, bold: 1, code: 32, gray: false },
  { r: 255, g: 255, b: 0, bold: 1, code: 33, gray: false },
  { r: 0, g: 0, b: 255, bold: 1, code: 34, gray: false },
  { r: 255, g: 0, b: 255, bold: 1, code: 35, gray: false },
  { r: 0, g: 255, b: 255, bold: 1, code: 36, gray: false },
  { r: 255, g: 255, b: 255, bold: 1, code: 37, gray: true },
].map(attachOklab);

export const BG_PALETTE = FG_PALETTE.slice(0, 8).map((c, idx) => ({
  ...c,
  code: 40 + idx,
}));

export function oklabDistSq(L1, a1, b1, L2, a2, b2) {
  const dL = L1 - L2;
  const da = a1 - a2;
  const db = b1 - b2;
  return dL * dL + da * da + db * db;
}

/**
 * OKLab 色相保護感知色距（針對 PTT 16 色粗亮度階調校）：
 * 適度降低亮度軸權重、強化彩度與色相角保護，避免暖棕／膚色／天藍被吸進淺灰 #C0C0C0 或產生異色雜點。
 */
export function oklabHueAwareDistSq(L1, a1, b1, target, hueWeight) {
  const dL = L1 - target.L;
  const da = a1 - target.a;
  const db = b1 - target.okB;
  let d = 0.9 * dL * dL + 1.15 * (da * da + db * db);
  const C1 = Math.hypot(a1, b1);
  if (C1 < 0.038 && !target.gray) {
    // 反向無彩度保護：避免中性炭黑／深灰因 PTT 16 色亮度階差而被誤推入暗青或暗紅
    d += 0.12 + (0.038 - C1) * 5.0;
  } else {
    if (hueWeight > 0 && C1 > 0.052 && L1 > 0.25) {
      if (target.gray) {
        d += hueWeight * C1 * C1 * 6.5;
      } else if (target.C > 1e-5) {
        const cosSim = (a1 * target.na + b1 * target.nb) / C1;
        if (cosSim < 0.85) {
          d += hueWeight * (1.0 - cosSim) * C1 * C1 * 1.6;
        }
      }
    }
    // 防過飽和跳色保護：避免中等彩度的橘色籃球、暖棕與膚色跳進刺眼亮紅 (#FF0000)
    if (!target.gray && target.C > C1 + 0.085) {
      d += (target.C - C1 - 0.085) * 0.28;
    }
  }
  return d;
}

export function nearestPaletteOklab(L, a, b, pal, hueWeight) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pal.length; i++) {
    const d = oklabHueAwareDistSq(L, a, b, pal[i], hueWeight);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function rgbChroma(r, g, b) {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

export function colorDistSq(r1, g1, b1, r2, g2, b2) {
  const rm = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function hueAwareDistSq(r1, g1, b1, r2, g2, b2, targetIsGray, hueWeight) {
  let d = colorDistSq(r1, g1, b1, r2, g2, b2);
  if (hueWeight > 0) {
    const c1 = rgbChroma(r1, g1, b1);
    if (c1 > 28 && targetIsGray) {
      d += hueWeight * c1 * c1 * 2.8;
    } else if (c1 > 28 && !targetIsGray) {
      const m1 = (r1 + g1 + b1) / 3;
      const m2 = (r2 + g2 + b2) / 3;
      const a1 = r1 - m1;
      const b1v = g1 - m1;
      const c1v = b1 - m1;
      const a2 = r2 - m2;
      const b2v = g2 - m2;
      const c2v = b2 - m2;
      const n1 = Math.sqrt(a1 * a1 + b1v * b1v + c1v * c1v) + 1e-5;
      const n2 = Math.sqrt(a2 * a2 + b2v * b2v + c2v * c2v) + 1e-5;
      const cosSim = (a1 * a2 + b1v * b2v + c1v * c2v) / (n1 * n2);
      if (cosSim < 0.85) {
        d += hueWeight * (1.0 - cosSim) * c1 * c1 * 1.9;
      }
    }
  }
  return d;
}

export function nearestPalette(r, g, b, pal, hueWeight) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pal.length; i++) {
    const d = hueAwareDistSq(r, g, b, pal[i].r, pal[i].g, pal[i].b, pal[i].gray, hueWeight);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
