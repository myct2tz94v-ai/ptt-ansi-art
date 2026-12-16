import { rgbToOklab } from "./palette.js";

export function computeFitRect(srcW, srcH, dstW, dstH, fit = "contain") {
  const targetAspect = dstW / dstH;
  const srcAspect = srcW / srcH;

  if (fit === "contain") {
    let dw = dstW;
    let dh = dstH;
    let dx = 0;
    let dy = 0;
    if (srcAspect > targetAspect) {
      dh = dstW / srcAspect;
      dy = (dstH - dh) / 2;
    } else {
      dw = dstH * srcAspect;
      dx = (dstW - dw) / 2;
    }
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx, dy, dw, dh };
  }

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcAspect > targetAspect) {
    sw = srcH * targetAspect;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / targetAspect;
    sy = (srcH - sh) / 2;
  }
  return { sx, sy, sw, sh, dx: 0, dy: 0, dw: dstW, dh: dstH };
}

export function applyAdjust(r, g, b, brightness = 0, contrast = 18, sat = 22) {
  if (brightness !== 0) {
    const bShift = brightness * 2.55;
    r += bShift;
    g += bShift;
    b += bShift;
  }
  const cf = (259 * (contrast + 255)) / (255 * (259 - contrast));
  r = cf * (r - 128) + 128;
  g = cf * (g - 128) + 128;
  b = cf * (b - 128) + 128;

  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const sf = 1 + sat / 100;
  r = lum + (r - lum) * sf;
  g = lum + (g - lum) * sf;
  b = lum + (b - lum) * sf;

  return [
    Math.max(0, Math.min(255, r)),
    Math.max(0, Math.min(255, g)),
    Math.max(0, Math.min(255, b)),
  ];
}

/**
 * 計算 3x3 Sobel 邊緣注意力權重圖，讓眼睛、外框線與高對比輪廓獲得更高誤差權重。
 */
export function computeEdgeMap(imgR, imgG, imgB, W, H, edgeBoost = 30) {
  const edgeMap = new Float32Array(W * H);
  const boostScale = (edgeBoost / 100) * 1.35;
  if (boostScale <= 0) {
    edgeMap.fill(1.0);
    return edgeMap;
  }

  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    lum[i] = 0.299 * imgR[i] + 0.587 * imgG[i] + 0.114 * imgB[i];
  }

  for (let y = 0; y < H; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < H - 1 ? y + 1 : H - 1;
    for (let x = 0; x < W; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < W - 1 ? x + 1 : W - 1;

      const tl = lum[ym1 * W + xm1];
      const tc = lum[ym1 * W + x];
      const tr = lum[ym1 * W + xp1];
      const ml = lum[y * W + xm1];
      const mr = lum[y * W + xp1];
      const bl = lum[yp1 * W + xm1];
      const bc = lum[yp1 * W + x];
      const br = lum[yp1 * W + xp1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      const normGrad = Math.min(1.0, mag / 420);
      edgeMap[y * W + x] = 1.0 + boostScale * normGrad;
    }
  }

  return edgeMap;
}

/**
 * 保邊平滑（卡通色塊淨化）：抑制照片細碎雜訊，並於陡峭輪廓線保護細邊不被糊掉。
 */
export function cartoonSmooth(inR, inG, inB, W, H) {
  const outR = new Uint8Array(W * H);
  const outG = new Uint8Array(W * H);
  const outB = new Uint8Array(W * H);
  const threshSq = 42 * 42 * 3;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i0 = y * W + x;
      const r0 = inR[i0];
      const g0 = inG[i0];
      const b0 = inB[i0];
      if (r0 === 0 && g0 === 0 && b0 === 0) {
        outR[i0] = 0;
        outG[i0] = 0;
        outB[i0] = 0;
        continue;
      }
      let sr = r0 * 3;
      let sg = g0 * 3;
      let sb = b0 * 3;
      let w = 3;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          const ni = ny * W + nx;
          const dr = inR[ni] - r0;
          const dg = inG[ni] - g0;
          const db = inB[ni] - b0;
          const dSq = dr * dr + dg * dg + db * db;
          if (dSq < threshSq) {
            const weight = dSq < 900 ? 1.0 : 0.45;
            sr += inR[ni] * weight;
            sg += inG[ni] * weight;
            sb += inB[ni] * weight;
            w += weight;
          }
        }
      }
      outR[i0] = sr / w;
      outG[i0] = sg / w;
      outB[i0] = sb / w;
    }
  }
  return [outR, outG, outB];
}

/**
 * 偵測四邊外框是否絕大多數為純白背景（>= 85%），供上傳時溫和提示，不自動強制去背。
 */
export function detectPureWhiteBorder(rawRgba, W, H) {
  if (W <= 0 || H <= 0) return false;
  let total = 0;
  let whiteCount = 0;

  const checkPixel = (x, y) => {
    const i = (y * W + x) * 4;
    const r = rawRgba[i];
    const g = rawRgba[i + 1];
    const b = rawRgba[i + 2];
    total++;
    if (r >= 240 && g >= 240 && b >= 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 15) {
      whiteCount++;
    }
  };

  for (let x = 0; x < W; x++) {
    checkPixel(x, 0);
    if (H > 1) checkPixel(x, H - 1);
  }
  for (let y = 1; y < H - 1; y++) {
    checkPixel(0, y);
    if (W > 1) checkPixel(W - 1, y);
  }

  return total > 0 && whiteCount / total >= 0.85;
}

/**
 * 邊緣連通「白底轉黑底」Flood-Fill：僅將與四邊外框相連之近白低彩度背景轉為 #000000，
 * 絕不誤刪被深色邊界包圍之內部純白（眼白、牙齒、白手套、球衣字樣）。
 */
export function removeWhiteBackground(rawRgba, W, H) {
  const out = new Uint8ClampedArray(rawRgba);
  const visited = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;

  const isBgWhite = (idx) => {
    const p = idx * 4;
    const r = rawRgba[p];
    const g = rawRgba[p + 1];
    const b = rawRgba[p + 2];
    return r >= 225 && g >= 225 && b >= 225 && Math.max(r, g, b) - Math.min(r, g, b) <= 28;
  };

  const tryPush = (x, y) => {
    const idx = y * W + x;
    if (visited[idx] || !isBgWhite(idx)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < W; x++) {
    tryPush(x, 0);
    if (H > 1) tryPush(x, H - 1);
  }
  for (let y = 1; y < H - 1; y++) {
    tryPush(0, y);
    if (W > 1) tryPush(W - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    out[p] = 0;
    out[p + 1] = 0;
    out[p + 2] = 0;

    const x = idx % W;
    const y = (idx - x) / W;
    if (x > 0) tryPush(x - 1, y);
    if (x + 1 < W) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y + 1 < H) tryPush(x, y + 1);
  }

  // 1px 抗鋸齒白邊清理：僅清理緊鄰已去背背景的近白半透明邊緣
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (visited[idx]) continue;
      const p = idx * 4;
      const r = rawRgba[p];
      const g = rawRgba[p + 1];
      const b = rawRgba[p + 2];
      if (r < 200 || g < 200 || b < 200 || Math.max(r, g, b) - Math.min(r, g, b) > 35) continue;
      const hasVisitedNeighbor =
        (x > 0 && visited[idx - 1]) ||
        (x + 1 < W && visited[idx + 1]) ||
        (y > 0 && visited[idx - W]) ||
        (y + 1 < H && visited[idx + W]);
      if (hasVisitedNeighbor) {
        out[p] = 0;
        out[p + 1] = 0;
        out[p + 2] = 0;
      }
    }
  }

  return out;
}

export function preparePixels(rawRgba, W, H, options = {}) {
  const {
    brightness = 0,
    contrast = 18,
    sat = 22,
    useSmooth = true,
    edgeBoost = 30,
    removeWhiteBg = false,
  } = options;

  const sourceRgba = removeWhiteBg ? removeWhiteBackground(rawRgba, W, H) : rawRgba;

  let imgR = new Uint8Array(W * H);
  let imgG = new Uint8Array(W * H);
  let imgB = new Uint8Array(W * H);

  for (let i = 0; i < W * H; i++) {
    const r0 = sourceRgba[i * 4];
    const g0 = sourceRgba[i * 4 + 1];
    const b0 = sourceRgba[i * 4 + 2];
    if (r0 === 0 && g0 === 0 && b0 === 0) {
      imgR[i] = 0;
      imgG[i] = 0;
      imgB[i] = 0;
    } else {
      const [r, g, b] = applyAdjust(r0, g0, b0, brightness, contrast, sat);
      imgR[i] = r;
      imgG[i] = g;
      imgB[i] = b;
    }
  }

  if (useSmooth) {
    [imgR, imgG, imgB] = cartoonSmooth(imgR, imgG, imgB, W, H);
  }

  const edgeMap = computeEdgeMap(imgR, imgG, imgB, W, H, edgeBoost);
  const imgL = new Float32Array(W * H);
  const imgA = new Float32Array(W * H);
  const imgOkB = new Float32Array(W * H);

  for (let i = 0; i < W * H; i++) {
    const [L, a, okB] = rgbToOklab(imgR[i], imgG[i], imgB[i]);
    imgL[i] = L;
    imgA[i] = a;
    imgOkB[i] = okB;
  }

  return { imgR, imgG, imgB, imgL, imgA, imgOkB, edgeMap };
}
