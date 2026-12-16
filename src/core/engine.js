import { SAFE_HALF_COLS, SAFE_LINE_BYTES } from "../config.js";
import {
  BG_PALETTE,
  FG_PALETTE,
  nearestPaletteOklab,
  oklabDistSq,
  oklabHueAwareDistSq,
} from "./palette.js";
import {
  FULL_SHAPE_GLYPHS,
  HALF_EDGE_GLYPHS,
  HALF_SPACE,
  MIX_TABLE,
  SOLID_GL,
  SPLIT_CANDIDATE_GLYPHS,
} from "./glyphs.js";
import { exportRowTokens } from "./exporter.js";

/**
 * 評估單格 1 欄半形（4×8 像素）最佳字元與配色（OKLab + 邊緣注意力加權）。
 */
export function solveHalfCell(imgL, imgA, imgOkB, edgeMap, W, colX, rowY, hueWeight, useAsciiEdges) {
  const cL = new Float32Array(32);
  const cA = new Float32Array(32);
  const cB = new Float32Array(32);
  const cW = new Float32Array(32);
  let sumL = 0;
  let sumA = 0;
  let sumB = 0;
  let sumW = 0;
  let k = 0;
  const bx = colX * 4;
  const by = rowY * 8;

  for (let py = 0; py < 8; py++) {
    const off = (by + py) * W + bx;
    for (let px = 0; px < 4; px++) {
      const idx = off + px;
      const lv = imgL[idx];
      const av = imgA[idx];
      const bv = imgOkB[idx];
      const wv = edgeMap[idx];
      cL[k] = lv;
      cA[k] = av;
      cB[k] = bv;
      cW[k] = wv;
      sumL += lv * wv;
      sumA += av * wv;
      sumB += bv * wv;
      sumW += wv;
      k++;
    }
  }

  const avgL = sumL / sumW;
  const avgA = sumA / sumW;
  const avgB = sumB / sumW;

  const solidBg = nearestPaletteOklab(avgL, avgA, avgB, BG_PALETTE, hueWeight);
  const bgC0 = BG_PALETTE[solidBg];
  let bestErr = 0;
  for (let i = 0; i < 32; i++) {
    bestErr += oklabHueAwareDistSq(cL[i], cA[i], cB[i], bgC0, hueWeight * 0.55) * cW[i];
  }
  let bestGlyph = HALF_SPACE;
  let bestBg = solidBg;
  let bestFg = 7;

  if (useAsciiEdges) {
    let loL = 0;
    let loA = 0;
    let loB = 0;
    let loW = 0;
    let hiL = 0;
    let hiA = 0;
    let hiB = 0;
    let hiW = 0;
    for (let i = 0; i < 32; i++) {
      const wv = cW[i];
      if (cL[i] <= avgL) {
        loL += cL[i] * wv;
        loA += cA[i] * wv;
        loB += cB[i] * wv;
        loW += wv;
      } else {
        hiL += cL[i] * wv;
        hiA += cA[i] * wv;
        hiB += cB[i] * wv;
        hiW += wv;
      }
    }
    if (loW > 0 && hiW > 0) {
      loL /= loW;
      loA /= loW;
      loB /= loW;
      hiL /= hiW;
      hiA /= hiW;
      hiB /= hiW;
      const p1Bg = nearestPaletteOklab(loL, loA, loB, BG_PALETTE, hueWeight);
      const p1Fg = nearestPaletteOklab(hiL, hiA, hiB, FG_PALETTE, hueWeight);
      const p2Bg = nearestPaletteOklab(hiL, hiA, hiB, BG_PALETTE, hueWeight);
      const p2Fg = nearestPaletteOklab(loL, loA, loB, FG_PALETTE, hueWeight);
      const pairs = p1Bg === p2Bg && p1Fg === p2Fg ? [[p1Bg, p1Fg]] : [[p1Bg, p1Fg], [p2Bg, p2Fg]];
      for (const [bgI, fgI] of pairs) {
        if (bgI === fgI) continue;
        const bgC = BG_PALETTE[bgI];
        const fgC = FG_PALETTE[fgI];
        for (let g = 1; g < HALF_EDGE_GLYPHS.length; g++) {
          const gl = HALF_EDGE_GLYPHS[g];
          const mask = gl.mask;
          let err = 0;
          for (let i = 0; i < 32; i++) {
            const target = mask[i] === 1 ? fgC : bgC;
            err += oklabHueAwareDistSq(cL[i], cA[i], cB[i], target, hueWeight * 0.55) * cW[i];
            if (err >= bestErr) break;
          }
          if (err < bestErr) {
            bestErr = err;
            bestGlyph = gl;
            bestBg = bgI;
            bestFg = fgI;
          }
        }
      }
    }
  }

  return { w: 1, glyph: bestGlyph, bg: bestBg, fg: bestFg, err: bestErr };
}

/**
 * 評估單格 2 欄全形（8×8 像素）最佳字元與配色，支援選配 Big5 雙色切半字。
 */
export function solveFullCell(
  imgL,
  imgA,
  imgOkB,
  edgeMap,
  W,
  colX,
  rowY,
  hueWeight,
  grainControl,
  allowShades,
  allowSplitColor = false
) {
  const cL = new Float32Array(64);
  const cA = new Float32Array(64);
  const cB = new Float32Array(64);
  const cW = new Float32Array(64);
  let sumL = 0;
  let sumA = 0;
  let sumB = 0;
  let sumW = 0;
  let lL = 0;
  let lA = 0;
  let lB = 0;
  let lW = 0;
  let rL = 0;
  let rA = 0;
  let rB = 0;
  let rW = 0;
  let k = 0;
  const bx = colX * 4;
  const by = rowY * 8;

  for (let py = 0; py < 8; py++) {
    const off = (by + py) * W + bx;
    for (let px = 0; px < 8; px++) {
      const idx = off + px;
      const lv = imgL[idx];
      const av = imgA[idx];
      const bv = imgOkB[idx];
      const wv = edgeMap[idx];
      cL[k] = lv;
      cA[k] = av;
      cB[k] = bv;
      cW[k] = wv;
      sumL += lv * wv;
      sumA += av * wv;
      sumB += bv * wv;
      sumW += wv;
      if (px < 4) {
        lL += lv * wv;
        lA += av * wv;
        lB += bv * wv;
        lW += wv;
      } else {
        rL += lv * wv;
        rA += av * wv;
        rB += bv * wv;
        rW += wv;
      }
      k++;
    }
  }

  const avgL = sumL / sumW;
  const avgA = sumA / sumW;
  const avgB = sumB / sumW;

  let varSum = 0;
  for (let i = 0; i < 64; i++) {
    varSum += oklabDistSq(cL[i], cA[i], cB[i], avgL, avgA, avgB) * cW[i];
  }
  const meanVar = varSum / sumW;

  let bestGlyph = SOLID_GL;
  let bestBg = 0;
  let bestFg = 0;
  let bestErr = Infinity;
  let isSplit = false;
  let rightBg = 0;
  let rightFg = 0;

  const grainFactor = 0.04 + grainControl * 0.25;
  let bestMixErr = Infinity;
  let bestMix = MIX_TABLE[0];
  const limit = allowShades ? MIX_TABLE.length : FG_PALETTE.length;
  for (let m = 0; m < limit; m++) {
    const e = MIX_TABLE[m];
    const d =
      oklabHueAwareDistSq(avgL, avgA, avgB, e, hueWeight) + e.pairDist * grainFactor;
    if (d < bestMixErr) {
      bestMixErr = d;
      bestMix = e;
    }
  }
  bestErr = varSum + bestMixErr * sumW;
  bestGlyph = bestMix.glyph;
  bestBg = bestMix.bg;
  bestFg = bestMix.fg;

  if (meanVar > 0.0018 || !allowShades) {
    let loL = 0;
    let loA = 0;
    let loB = 0;
    let loW = 0;
    let hiL = 0;
    let hiA = 0;
    let hiB = 0;
    let hiW = 0;
    for (let i = 0; i < 64; i++) {
      const wv = cW[i];
      if (cL[i] <= avgL) {
        loL += cL[i] * wv;
        loA += cA[i] * wv;
        loB += cB[i] * wv;
        loW += wv;
      } else {
        hiL += cL[i] * wv;
        hiA += cA[i] * wv;
        hiB += cB[i] * wv;
        hiW += wv;
      }
    }
    if (loW === 0) {
      loL = avgL;
      loA = avgA;
      loB = avgB;
    } else {
      loL /= loW;
      loA /= loW;
      loB /= loW;
    }
    if (hiW === 0) {
      hiL = avgL;
      hiA = avgA;
      hiB = avgB;
    } else {
      hiL /= hiW;
      hiA /= hiW;
      hiB /= hiW;
    }

    const p1Bg = nearestPaletteOklab(loL, loA, loB, BG_PALETTE, hueWeight);
    const p1Fg = nearestPaletteOklab(hiL, hiA, hiB, FG_PALETTE, hueWeight);
    const p2Bg = nearestPaletteOklab(hiL, hiA, hiB, BG_PALETTE, hueWeight);
    const p2Fg = nearestPaletteOklab(loL, loA, loB, FG_PALETTE, hueWeight);
    const pairs = p1Bg === p2Bg && p1Fg === p2Fg ? [[p1Bg, p1Fg]] : [[p1Bg, p1Fg], [p2Bg, p2Fg]];

    for (const [bgI, fgI] of pairs) {
      const bgC = BG_PALETTE[bgI];
      const fgC = FG_PALETTE[fgI];
      for (let g = 0; g < FULL_SHAPE_GLYPHS.length; g++) {
        const gl = FULL_SHAPE_GLYPHS[g];
        const mask = gl.mask;
        let err = 0;
        for (let i = 0; i < 64; i++) {
          const target = mask[i] === 1 ? fgC : bgC;
          err += oklabHueAwareDistSq(cL[i], cA[i], cB[i], target, hueWeight * 0.55) * cW[i];
          if (err >= bestErr) break;
        }
        if (err < bestErr) {
          bestErr = err;
          bestGlyph = gl;
          bestBg = bgI;
          bestFg = fgI;
        }
      }
    }
  }

  // Big5 雙色切半字進階最佳化：左右 4x8 獨立配色，僅於顯著優於單色格時採用
  if (allowSplitColor) {
    const lAvgL = lL / lW;
    const lAvgA = lA / lW;
    const lAvgB = lB / lW;
    const rAvgL = rL / rW;
    const rAvgA = rA / rW;
    const rAvgB = rB / rW;

    if (oklabDistSq(lAvgL, lAvgA, lAvgB, rAvgL, rAvgA, rAvgB) > 0.012) {
      const leftPairs = collectHalfPairs(cL, cA, cB, cW, true, lAvgL, hueWeight);
      const rightPairs = collectHalfPairs(cL, cA, cB, cW, false, rAvgL, hueWeight);
      const splitSgrPenalty = 0.09;

      for (const gl of SPLIT_CANDIDATE_GLYPHS) {
        const mask = gl.mask;
        let bestLErr = Infinity;
        let bestLPair = leftPairs[0];
        for (const pair of leftPairs) {
          const bgC = BG_PALETTE[pair[0]];
          const fgC = FG_PALETTE[pair[1]];
          let e = 0;
          for (let py = 0; py < 8; py++) {
            for (let px = 0; px < 4; px++) {
              const i = py * 8 + px;
              const target = mask[i] === 1 ? fgC : bgC;
              e += oklabHueAwareDistSq(cL[i], cA[i], cB[i], target, hueWeight * 0.55) * cW[i];
            }
          }
          if (e < bestLErr) {
            bestLErr = e;
            bestLPair = pair;
          }
        }

        let bestRErr = Infinity;
        let bestRPair = rightPairs[0];
        for (const pair of rightPairs) {
          const bgC = BG_PALETTE[pair[0]];
          const fgC = FG_PALETTE[pair[1]];
          let e = 0;
          for (let py = 0; py < 8; py++) {
            for (let px = 4; px < 8; px++) {
              const i = py * 8 + px;
              const target = mask[i] === 1 ? fgC : bgC;
              e += oklabHueAwareDistSq(cL[i], cA[i], cB[i], target, hueWeight * 0.55) * cW[i];
            }
          }
          if (e < bestRErr) {
            bestRErr = e;
            bestRPair = pair;
          }
        }

        const totalSplitErr = bestLErr + bestRErr + splitSgrPenalty;
        if (
          (bestLPair[0] !== bestRPair[0] || bestLPair[1] !== bestRPair[1]) &&
          totalSplitErr < bestErr
        ) {
          bestErr = totalSplitErr;
          bestGlyph = gl;
          bestBg = bestLPair[0];
          bestFg = bestLPair[1];
          rightBg = bestRPair[0];
          rightFg = bestRPair[1];
          isSplit = true;
        }
      }
    }
  }

  return isSplit
    ? { w: 2, glyph: bestGlyph, bg: bestBg, fg: bestFg, isSplit: true, rightBg, rightFg, err: bestErr }
    : { w: 2, glyph: bestGlyph, bg: bestBg, fg: bestFg, err: bestErr };
}

function collectHalfPairs(cL, cA, cB, cW, isLeft, meanL, hueWeight) {
  let loL = 0;
  let loA = 0;
  let loB = 0;
  let loW = 0;
  let hiL = 0;
  let hiA = 0;
  let hiB = 0;
  let hiW = 0;
  const xStart = isLeft ? 0 : 4;
  const xEnd = isLeft ? 4 : 8;

  for (let py = 0; py < 8; py++) {
    for (let px = xStart; px < xEnd; px++) {
      const i = py * 8 + px;
      const wv = cW[i];
      if (cL[i] <= meanL) {
        loL += cL[i] * wv;
        loA += cA[i] * wv;
        loB += cB[i] * wv;
        loW += wv;
      } else {
        hiL += cL[i] * wv;
        hiA += cA[i] * wv;
        hiB += cB[i] * wv;
        hiW += wv;
      }
    }
  }

  if (loW === 0) {
    loL = hiL / (hiW || 1);
    loA = hiA / (hiW || 1);
    loB = hiB / (hiW || 1);
  } else {
    loL /= loW;
    loA /= loW;
    loB /= loW;
  }
  if (hiW === 0) {
    hiL = loL;
    hiA = loA;
    hiB = loB;
  } else {
    hiL /= hiW;
    hiA /= hiW;
    hiB /= hiW;
  }

  const p1Bg = nearestPaletteOklab(loL, loA, loB, BG_PALETTE, hueWeight);
  const p1Fg = nearestPaletteOklab(hiL, hiA, hiB, FG_PALETTE, hueWeight);
  const p2Bg = nearestPaletteOklab(hiL, hiA, hiB, BG_PALETTE, hueWeight);
  const p2Fg = nearestPaletteOklab(loL, loA, loB, FG_PALETTE, hueWeight);
  return p1Bg === p2Bg && p1Fg === p2Fg ? [[p1Bg, p1Fg]] : [[p1Bg, p1Fg], [p2Bg, p2Fg]];
}

function sameStyleAsPrev(prevCell, nextCell) {
  if (!prevCell) {
    return nextCell.bg === 0 && nextCell.fg === 7 && !nextCell.isSplit;
  }
  const prevRightBg = prevCell.isSplit ? prevCell.rightBg : prevCell.bg;
  const prevRightFg = prevCell.isSplit ? prevCell.rightFg : prevCell.fg;
  return prevRightBg === nextCell.bg && prevRightFg === nextCell.fg;
}

function solveRowDp(halfCols, halfCells, fullCells, allowHalf, halfPenalty, colorSwitchPenalty) {
  const dp = new Float64Array(halfCols + 1).fill(Infinity);
  const choice = new Array(halfCols + 1).fill(null);
  dp[0] = 0;

  for (let x = 0; x < halfCols; x++) {
    if (!Number.isFinite(dp[x])) continue;
    const prevCell = choice[x]?.cell ?? null;

    if (allowHalf && halfCells[x]) {
      const hCell = halfCells[x];
      const switchCost = sameStyleAsPrev(prevCell, hCell) ? 0 : colorSwitchPenalty;
      const cost1 = dp[x] + hCell.err + halfPenalty + switchCost;
      if (cost1 < dp[x + 1]) {
        dp[x + 1] = cost1;
        choice[x + 1] = { prev: x, cell: hCell };
      }
    }

    if (x + 2 <= halfCols && (allowHalf || x % 2 === 0) && fullCells[x]) {
      const fCell = fullCells[x];
      const switchCost = sameStyleAsPrev(prevCell, fCell) ? 0 : colorSwitchPenalty;
      const cost2 = dp[x] + fCell.err + switchCost;
      if (cost2 < dp[x + 2]) {
        dp[x + 2] = cost2;
        choice[x + 2] = { prev: x, cell: fCell };
      }
    }
  }

  const tokens = [];
  let curX = halfCols;
  while (curX > 0 && choice[curX]) {
    const ch = choice[curX];
    tokens.push({ x: ch.prev, cell: ch.cell });
    curX = ch.prev;
  }
  tokens.reverse();
  return tokens;
}

function getEffectiveEndBg(cell) {
  if (cell.isSplit) {
    return cell.rightBg;
  }
  if (cell.w === 2 && cell.glyph.ch === "█" && cell.fg < 8) {
    return cell.fg;
  }
  return cell.bg;
}

function measureSolidBgLoss(imgL, imgA, imgOkB, edgeMap, W, colX, rowY, widthCols, bgIdx, hueWeight) {
  const gw = widthCols === 1 ? 4 : 8;
  const bx = colX * 4;
  const by = rowY * 8;
  const target = BG_PALETTE[bgIdx];
  let err = 0;
  for (let py = 0; py < 8; py++) {
    const off = (by + py) * W + bx;
    for (let px = 0; px < gw; px++) {
      const idx = off + px;
      err += oklabHueAwareDistSq(imgL[idx], imgA[idx], imgOkB[idx], target, hueWeight * 0.55) * edgeMap[idx];
    }
  }
  return err;
}

/**
 * 邊緣保護型貪婪 240B 壓縮守門：
 * 當純全形或高細節行仍超過 240 B 時，優先合併低 Sobel 權重（背景散景）之色碼切換，
 * 以最小視覺代價確保每一行 Big5 位元組嚴格壓回 <= 240 B。
 */
function compressRowToByteBudget(tokens, rowY, imgL, imgA, imgOkB, edgeMap, W, hueWeight) {
  let curBytes = exportRowTokens(tokens).byteLen;
  if (curBytes <= SAFE_LINE_BYTES) return tokens;

  const working = tokens.map((tok) => ({
    x: tok.x,
    cell: tok.cell.isSplit
      ? { w: tok.cell.w, glyph: tok.cell.glyph, bg: tok.cell.bg, fg: tok.cell.fg, err: tok.cell.err }
      : { ...tok.cell },
  }));
  curBytes = exportRowTokens(working).byteLen;
  if (curBytes <= SAFE_LINE_BYTES) return working;

  let guardIter = 0;
  while (curBytes > SAFE_LINE_BYTES && guardIter < working.length * 2) {
    guardIter++;
    let bestIdx = -1;
    let bestCand = null;
    let bestScore = Infinity;
    let bestNewBytes = curBytes;

    for (let i = 1; i < working.length; i++) {
      const prevCell = working[i - 1].cell;
      const curTok = working[i];
      const curCell = curTok.cell;
      const targetBg = getEffectiveEndBg(prevCell);
      const isAlreadySameSolid =
        (curCell.w === 1 && curCell.glyph.ch === " " && curCell.bg === targetBg) ||
        (curCell.w === 2 && curCell.glyph.ch === "█" && curCell.fg === targetBg);
      if (isAlreadySameSolid) continue;

      const candCell =
        curCell.w === 1
          ? { w: 1, glyph: HALF_SPACE, bg: targetBg, fg: 7, err: curCell.err }
          : { w: 2, glyph: SOLID_GL, bg: targetBg, fg: targetBg, err: curCell.err };

      const savedTok = curTok.cell;
      curTok.cell = candCell;
      const newBytes = exportRowTokens(working).byteLen;
      curTok.cell = savedTok;

      const bytesSaved = curBytes - newBytes;
      if (bytesSaved <= 0) continue;

      const loss = Math.max(
        0.001,
        measureSolidBgLoss(imgL, imgA, imgOkB, edgeMap, W, curTok.x, rowY, curCell.w, targetBg, hueWeight) -
          (curCell.err || 0)
      );
      const score = loss / bytesSaved;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
        bestCand = candCell;
        bestNewBytes = newBytes;
      }
    }

    if (bestIdx === -1) {
      // 保底：從行尾開始將非純黑格改為純黑空白以保證必能降到 240 B 內
      let trimmed = false;
      for (let i = working.length - 1; i >= 0; i--) {
        const c = working[i].cell;
        if ((c.w === 1 && c.glyph.ch === " " && c.bg === 0) || (c.w === 2 && c.glyph.ch === "█" && c.fg === 0)) {
          continue;
        }
        working[i].cell =
          c.w === 1 ? { w: 1, glyph: HALF_SPACE, bg: 0, fg: 7, err: 0 } : { w: 2, glyph: SOLID_GL, bg: 0, fg: 0, err: 0 };
        curBytes = exportRowTokens(working).byteLen;
        trimmed = true;
        break;
      }
      if (!trimmed) break;
    } else {
      working[bestIdx].cell = bestCand;
      curBytes = bestNewBytes;
    }
  }

  return working;
}

/**
 * 將 OKLab 與邊緣權重預計算結果透過 78 欄動態規劃（DP）轉為結構化 GridResult。
 */
export function convertPixelsToGrid(prep, options = {}) {
  const {
    halfCols = SAFE_HALF_COLS,
    rows = 23,
    engine = "clean",
    strictBig5 = true,
    hueWeight = 0.75,
    grainControl = 0.6,
    useAsciiEdges = true,
    autoByteGuard = true,
    allowSplitColor = false,
  } = options;

  const { imgL, imgA, imgOkB, edgeMap } = prep;
  const W = halfCols * 4;
  const allowHalf = engine !== "full39";
  const allowShades = engine === "hybrid" && !strictBig5;
  const enableSplit = allowSplitColor && !allowShades;

  const tokensByRow = [];
  let cntHalf = 0;
  let cntTri = 0;
  let cntShade = 0;
  let cntBlock = 0;
  let cntSplit = 0;
  let guardedRows = 0;
  let hasNonBig5 = false;

  for (let r = 0; r < rows; r++) {
    const halfCells = new Array(halfCols).fill(null);
    const fullCells = new Array(halfCols).fill(null);

    if (allowHalf) {
      for (let x = 0; x < halfCols; x++) {
        halfCells[x] = solveHalfCell(imgL, imgA, imgOkB, edgeMap, W, x, r, hueWeight, useAsciiEdges);
      }
    }
    for (let x = 0; x + 2 <= halfCols; x++) {
      if (!allowHalf && x % 2 !== 0) continue;
      fullCells[x] = solveFullCell(
        imgL,
        imgA,
        imgOkB,
        edgeMap,
        W,
        x,
        r,
        hueWeight,
        grainControl,
        allowShades,
        enableSplit
      );
    }

    let tokens = solveRowDp(halfCols, halfCells, fullCells, allowHalf, 0.08, 0.04);

    if (autoByteGuard && exportRowTokens(tokens).byteLen > SAFE_LINE_BYTES) {
      const stages = [
        [allowHalf, 0.22, 0.16],
        [allowHalf, 0.65, 0.45],
        [false, 1.5, 1.2],
      ];
      for (const [stAllowHalf, stHalfPen, stSwitchPen] of stages) {
        const candidate = solveRowDp(halfCols, halfCells, fullCells, stAllowHalf, stHalfPen, stSwitchPen);
        tokens = candidate;
        if (exportRowTokens(candidate).byteLen <= SAFE_LINE_BYTES) {
          break;
        }
      }
      if (exportRowTokens(tokens).byteLen > SAFE_LINE_BYTES) {
        tokens = compressRowToByteBudget(tokens, r, imgL, imgA, imgOkB, edgeMap, W, hueWeight);
      }
      guardedRows++;
    }

    tokensByRow.push(tokens);

    for (const tok of tokens) {
      const cell = tok.cell;
      const gl = cell.glyph;
      if (!gl.strictBig5) hasNonBig5 = true;
      if (cell.isSplit) cntSplit++;
      if (gl.cat === "half_sym" || gl.cat === "half_bg") {
        if (cell.bg !== 0 || gl.cat === "half_sym") cntHalf++;
      } else if (gl.cat === "tri" || gl.cat === "geo") {
        cntTri++;
      } else if (gl.cat === "shade") {
        cntShade++;
      } else if (gl.cat === "block") {
        cntBlock++;
      }
    }
  }

  return {
    halfCols,
    rows,
    tokensByRow,
    stats: {
      cntHalf,
      cntTri,
      cntShade,
      cntBlock,
      cntSplit,
      guardedRows,
      hasNonBig5,
    },
  };
}
