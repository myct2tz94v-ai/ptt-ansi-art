import test from "node:test";
import assert from "node:assert/strict";
import { SAFE_HALF_COLS, SAFE_LINE_BYTES, STYLE_MODES } from "../src/config.js";
import { STRICT_BIG5_ALLOWED_SET, UTF8_EXTENDED_ALLOWED_SET } from "../src/core/glyphs.js";
import { FG_PALETTE, nearestPaletteOklab, rgbToOklab } from "../src/core/palette.js";
import {
  computeEdgeMap,
  computeFitRect,
  detectPureWhiteBorder,
  preparePixels,
  removeWhiteBackground,
} from "../src/core/image-prep.js";
import { convertPixelsToGrid } from "../src/core/engine.js";
import {
  encodeAnsiToBig5Bytes,
  encodeGridToBig5Ans,
  exportGridToAnsi,
  measureAnsiLineBig5Bytes,
} from "../src/core/exporter.js";

function makeSyntheticCartoonRgba(W, H) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  const cx = W * 0.5;
  const cy = H * 0.5;
  const r = Math.min(W, H) * 0.36;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= r) {
        if (Math.abs(dx + 22) < 6 && Math.abs(dy + 12) < 6) {
          rgba[idx] = 255;
          rgba[idx + 1] = 240;
          rgba[idx + 2] = 60;
        } else if (Math.abs(dx - 22) < 6 && Math.abs(dy + 12) < 6) {
          rgba[idx] = 255;
          rgba[idx + 1] = 240;
          rgba[idx + 2] = 60;
        } else if (dy > 14 && Math.abs(dx) < 26) {
          rgba[idx] = 255;
          rgba[idx + 1] = 90;
          rgba[idx + 2] = 70;
        } else {
          rgba[idx] = 40;
          rgba[idx + 1] = 150;
          rgba[idx + 2] = 245;
        }
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
      }
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

function makeHighEntropyNoiseRgba(W, H) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed & 0xff;
  };
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = nextRand();
    rgba[i * 4 + 1] = nextRand();
    rgba[i * 4 + 2] = nextRand();
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function makeSplitContrastRgba(W, H) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      if (x >= 128 && x < 160 && y >= 8 && y < 24) {
        const inLeftHalf = x % 8 < 4;
        const inTopHalf = y % 8 < 4;
        // 局部主體內的 8x8 全形格為四象限不同色（左上紅、左下黃、右上藍、右下綠）
        // 只有 Big5 雙色切半字 ▄ 才能同時還原四種顏色而不超線
        if (inLeftHalf && inTopHalf) {
          rgba[idx] = 128;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
        } else if (inLeftHalf && !inTopHalf) {
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 0;
        } else if (!inLeftHalf && inTopHalf) {
          rgba[idx] = 0;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 128;
        } else {
          rgba[idx] = 0;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 0;
        }
      }
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

test("OKLab 感知色距具備亮度單調性、保留 RGB 藍色通道與純色辨識準確度", () => {
  // 防止 OKLab b 覆寫色盤 RGB 藍色通道 b
  assert.equal(FG_PALETTE[4].b, 128);
  assert.equal(FG_PALETTE[12].b, 255);
  assert.equal(FG_PALETTE[14].b, 255);
  assert.equal(FG_PALETTE[15].b, 255);
  assert.ok(FG_PALETTE[14].okB < 0);

  const [L0] = rgbToOklab(0, 0, 0);
  const [L1] = rgbToOklab(128, 128, 128);
  const [L2] = rgbToOklab(255, 255, 255);
  assert.ok(L0 < L1 && L1 < L2);

  // 天藍色（含偏亮高光）應對應到 PTT 藍色/亮青色系，不應被吸進中性灰 (code 30/37)
  for (const [r, g, b] of [
    [65, 165, 245],
    [120, 195, 255],
  ]) {
    const [skyL, skyA, skyB] = rgbToOklab(r, g, b);
    const skyIdx = nearestPaletteOklab(skyL, skyA, skyB, FG_PALETTE, 0.75);
    assert.equal(FG_PALETTE[skyIdx].gray, false);
    assert.ok([4, 6, 12, 14].includes(skyIdx), `天藍色(${r},${g},${b})應對應藍/青色系，實際為 ${skyIdx}`);
  }

  // 暖棕／皮革色應對應到黃／紅暖色系，不應崩潰成淺灰 #C0C0C0
  const [brL, brA, brB] = rgbToOklab(195, 150, 105);
  const brIdx = nearestPaletteOklab(brL, brA, brB, FG_PALETTE, 0.75);
  assert.equal(FG_PALETTE[brIdx].gray, false);
  assert.ok([1, 3, 9, 11].includes(brIdx), `暖棕色應對應暖色系，實際為 ${brIdx}`);

  // 中性炭黑與深灰群組（如深色細長槍柄）應嚴格映射至黑或深灰 (0 或 8)，絕不偏移至暗青 (6) 或暗紅 (1)
  for (const [r, g, b] of [
    [38, 28, 25],
    [48, 48, 48],
    [60, 62, 65],
    [78, 80, 82],
  ]) {
    const [chL, chA, chB] = rgbToOklab(r, g, b);
    const chIdx = nearestPaletteOklab(chL, chA, chB, FG_PALETTE, 0.75);
    assert.ok([0, 8].includes(chIdx), `中性炭黑(${r},${g},${b})應對應黑或深灰，實際為 ${chIdx}`);
  }

  // 防過飽和跳色：中等彩度橘色籃球不應跳進刺眼霓虹亮紅 (9)，且真人膚色不應變灰
  const [ballL, ballA, ballB] = rgbToOklab(200, 115, 55);
  const ballIdx = nearestPaletteOklab(ballL, ballA, ballB, FG_PALETTE, 0.75);
  assert.notEqual(ballIdx, 9, "橘色籃球不應過度飽和跳進亮紅 #FF0000");

  const [skinL, skinA, skinB] = rgbToOklab(188, 142, 112);
  const skinIdx = nearestPaletteOklab(skinL, skinA, skinB, FG_PALETTE, 0.75);
  assert.equal(FG_PALETTE[skinIdx].gray, false, "真人中等膚色不應崩潰成中性灰");
});

test("Sobel 邊緣注意力圖在輪廓處權重高於平坦區域", () => {
  const W = 16;
  const H = 16;
  const r = new Uint8Array(W * H);
  const g = new Uint8Array(W * H);
  const b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = x >= 8 ? 240 : 10;
      const i = y * W + x;
      r[i] = v;
      g[i] = v;
      b[i] = v;
    }
  }
  const map = computeEdgeMap(r, g, b, W, H, 65);
  assert.equal(map[8 * W + 1], 1.0); // 平坦區
  assert.ok(map[8 * W + 7] > 1.5, `邊緣權重不足: ${map[8 * W + 7]}`);
});

test("computeFitRect 在 contain 模式下維持長寬比不裁切", () => {
  const rect = computeFitRect(400, 400, 312, 184, "contain");
  assert.equal(rect.sx, 0);
  assert.equal(rect.sy, 0);
  assert.equal(rect.dh, 184);
  assert.equal(rect.dw, 184);
  assert.equal(rect.dx, (312 - 184) / 2);
});

test("預設純淨插畫風（OKLab + 邊緣注意力 + 嚴格 Big5）轉換合成去背卡通圖：78 欄精準、<= 240B 且百毫秒級", () => {
  const rows = 23;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const rawRgba = makeSyntheticCartoonRgba(W, H);

  const t0 = performance.now();
  const prep = preparePixels(rawRgba, W, H, {
    brightness: 0,
    contrast: 18,
    sat: 22,
    useSmooth: true,
    edgeBoost: 65,
  });
  const grid = convertPixelsToGrid(prep, {
    halfCols: SAFE_HALF_COLS,
    rows,
    engine: "clean",
    strictBig5: true,
    hueWeight: 0.75,
    grainControl: 0.6,
    useAsciiEdges: true,
    autoByteGuard: true,
    allowSplitColor: false,
  });
  const exported = exportGridToAnsi(grid);
  const elapsedMs = performance.now() - t0;

  assert.equal(grid.tokensByRow.length, rows);
  for (let r = 0; r < rows; r++) {
    const rowWidth = grid.tokensByRow[r].reduce((sum, tok) => sum + tok.cell.w, 0);
    assert.equal(rowWidth, SAFE_HALF_COLS, `第 ${r} 行 DP 欄寬不等於 78`);

    for (const tok of grid.tokensByRow[r]) {
      assert.ok(
        STRICT_BIG5_ALLOWED_SET.has(tok.cell.glyph.ch),
        `嚴格 Big5 模式出現非白名單字元: ${tok.cell.glyph.ch}`
      );
    }

    const line = exported.linesEsc[r];
    const measured = measureAnsiLineBig5Bytes(line);
    assert.ok(measured.visualCols <= SAFE_HALF_COLS, `匯出後欄寬超過 78: ${measured.visualCols}`);
    assert.equal(measured.bytes, exported.lineBytes[r]);
  }

  assert.equal(exported.hasNonBig5, false);
  assert.ok(
    exported.maxLineBytes <= SAFE_LINE_BYTES,
    `單行超過 240B 安全線: ${exported.maxLineBytes} B`
  );

  const big5 = encodeAnsiToBig5Bytes(exported.ansiEsc);
  assert.deepEqual(big5.unmappedChars, []);
  assert.ok(elapsedMs < 500, `轉換耗時過久: ${elapsedMs.toFixed(1)} ms`);
});

test("極端高頻隨機雜訊圖壓力測試：自動 240B 守門將每行壓回安全線內", () => {
  const rows = 12;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const noiseRgba = makeHighEntropyNoiseRgba(W, H);

  const prep = preparePixels(noiseRgba, W, H, {
    brightness: 0,
    contrast: 20,
    sat: 40,
    useSmooth: false,
    edgeBoost: 80,
  });
  const grid = convertPixelsToGrid(prep, {
    halfCols: SAFE_HALF_COLS,
    rows,
    engine: "clean",
    strictBig5: true,
    hueWeight: 0.75,
    grainControl: 0.5,
    useAsciiEdges: true,
    autoByteGuard: true,
    allowSplitColor: false,
  });
  const exported = exportGridToAnsi(grid);
  assert.ok(
    exported.maxLineBytes <= SAFE_LINE_BYTES,
    `高雜訊圖守門失敗，最大單行 ${exported.maxLineBytes} B > 240 B`
  );
});

test("開啟 Big5 雙色切半字對高對比左右分隔色塊自動產出雙色格並可無損輸出 Big5 .ans", () => {
  const rows = 4;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const splitRgba = makeSplitContrastRgba(W, H);

  const prep = preparePixels(splitRgba, W, H, {
    brightness: 0,
    contrast: 0,
    sat: 0,
    useSmooth: false,
    edgeBoost: 50,
  });
  const grid = convertPixelsToGrid(prep, {
    halfCols: SAFE_HALF_COLS,
    rows,
    engine: "clean",
    strictBig5: true,
    hueWeight: 0.75,
    grainControl: 0.6,
    useAsciiEdges: true,
    autoByteGuard: true,
    allowSplitColor: true,
  });
  assert.ok(grid.stats.cntSplit > 0, "未偵測到雙色切半字輸出");

  const exported = exportGridToAnsi(grid);
  assert.equal(exported.hasSplitColor, true);
  assert.ok(exported.maxLineBytes <= SAFE_LINE_BYTES);

  const big5 = encodeGridToBig5Ans(grid);
  assert.deepEqual(big5.unmappedChars, []);
  assert.ok(big5.bytes.length > 0);
});

test("四種一鍵風格模式整合驗證：皆為 78 欄對齊、<= 240B，且嚴格 Big5 模式零違規字元", () => {
  const rows = 12;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const rawRgba = makeSyntheticCartoonRgba(W, H);
  const prep = preparePixels(rawRgba, W, H, {
    brightness: 0,
    contrast: 18,
    sat: 22,
    useSmooth: true,
    edgeBoost: 30,
  });

  for (const [key, mode] of Object.entries(STYLE_MODES)) {
    const grid = convertPixelsToGrid(prep, {
      halfCols: SAFE_HALF_COLS,
      rows,
      engine: mode.engine,
      strictBig5: mode.strictBig5,
      hueWeight: 0.75,
      grainControl: 0.6,
      useAsciiEdges: mode.asciiEdges,
      autoByteGuard: mode.autoByteGuard,
      allowSplitColor: mode.splitColor,
    });
    const exported = exportGridToAnsi(grid);

    for (let r = 0; r < rows; r++) {
      const rowWidth = grid.tokensByRow[r].reduce((sum, tok) => sum + tok.cell.w, 0);
      assert.equal(rowWidth, SAFE_HALF_COLS, `風格 ${key} 第 ${r} 行欄寬不等於 78`);
      const allowedSet = mode.strictBig5 ? STRICT_BIG5_ALLOWED_SET : UTF8_EXTENDED_ALLOWED_SET;
      for (const tok of grid.tokensByRow[r]) {
        assert.ok(allowedSet.has(tok.cell.glyph.ch), `風格 ${key} 出現非預期字元: ${tok.cell.glyph.ch}`);
      }
    }

    assert.ok(
      exported.maxLineBytes <= SAFE_LINE_BYTES,
      `風格 ${key} 超過 240B: ${exported.maxLineBytes}`
    );
    if (mode.strictBig5) {
      assert.equal(exported.hasNonBig5, false, `風格 ${key} 應為 100% Big5 安全`);
    }
  }
});

test("紮實方塊風處理居中炭黑細長橫桿時選用 Big5 居中線條字元且不出現彩色雜點", () => {
  const rows = 4;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      // 第 1 行 (y=8..15) 正中央 y=11..12 畫一條 2px 高中性深灰炭黑橫桿
      if (y >= 11 && y <= 12 && x >= 64 && x < 248) {
        rgba[idx] = 60;
        rgba[idx + 1] = 62;
        rgba[idx + 2] = 65;
      }
      rgba[idx + 3] = 255;
    }
  }
  const prep = preparePixels(rgba, W, H, {
    brightness: 0,
    contrast: 0,
    sat: 0,
    useSmooth: false,
    edgeBoost: 30,
  });
  const mode = STYLE_MODES.block;
  const grid = convertPixelsToGrid(prep, {
    halfCols: SAFE_HALF_COLS,
    rows,
    engine: mode.engine,
    strictBig5: mode.strictBig5,
    hueWeight: 0.75,
    grainControl: 0.6,
    useAsciiEdges: mode.asciiEdges,
    autoByteGuard: mode.autoByteGuard,
    allowSplitColor: mode.splitColor,
  });

  const barRowTokens = grid.tokensByRow[1].slice(8, 31);
  const chars = barRowTokens.map((t) => t.cell.glyph.ch);
  assert.ok(
    chars.some((ch) => ch === "─" || ch === "═"),
    `細長橫桿應選用居中線條字元，實際為: ${chars.join("")}`
  );
  for (const tok of barRowTokens) {
    assert.ok([0, 7, 8].includes(tok.cell.fg), `炭黑細桿前景色應為黑/灰階，實際 fg=${tok.cell.fg}`);
    assert.equal(tok.cell.bg, 0, `黑底炭黑細桿背景應維持純黑，實際 bg=${tok.cell.bg}`);
  }
});

test("邊緣連通白底轉黑底：純白外框轉 #000000、內部純白圓塊完整保留、關閉時保留原白底", () => {
  const W = 24;
  const H = 24;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const dist = Math.hypot(x - 11.5, y - 11.5);
      if (dist <= 4.5) {
        // 內部純白圓塊（模擬眼白／牙齒／白手套）
        rgba[i] = 255;
        rgba[i + 1] = 255;
        rgba[i + 2] = 255;
      } else if (dist <= 8.0) {
        // 深藍色封閉邊界
        rgba[i] = 20;
        rgba[i + 1] = 60;
        rgba[i + 2] = 160;
      } else {
        // 外部純白背景
        rgba[i] = 255;
        rgba[i + 1] = 255;
        rgba[i + 2] = 255;
      }
      rgba[i + 3] = 255;
    }
  }

  assert.equal(detectPureWhiteBorder(rgba, W, H), true);

  const cleaned = removeWhiteBackground(rgba, W, H);
  // 外框角落 (0,0) 應轉為純黑
  assert.equal(cleaned[0], 0);
  assert.equal(cleaned[1], 0);
  assert.equal(cleaned[2], 0);
  // 內部純白中心 (12,12) 必須完整保留 255,255,255
  const centerIdx = (12 * W + 12) * 4;
  assert.equal(cleaned[centerIdx], 255);
  assert.equal(cleaned[centerIdx + 1], 255);
  assert.equal(cleaned[centerIdx + 2], 255);

  // 關閉去背時原白底維持 255
  const kept = preparePixels(rgba, W, H, { useSmooth: false, removeWhiteBg: false });
  assert.ok(kept.imgR[0] >= 250);

  // 有色散景外框不應被誤判為純白外框
  const colored = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    colored[i * 4] = 80;
    colored[i * 4 + 1] = 130;
    colored[i * 4 + 2] = 95;
    colored[i * 4 + 3] = 255;
  }
  assert.equal(detectPureWhiteBorder(colored, W, H), false);
});

test("極端高頻雜訊圖在紮實方塊 (full39) 模式下亦透過貪婪壓縮守門壓在 <= 240B", () => {
  const rows = 8;
  const W = SAFE_HALF_COLS * 4;
  const H = rows * 8;
  const noiseRgba = makeHighEntropyNoiseRgba(W, H);
  const prep = preparePixels(noiseRgba, W, H, {
    brightness: 0,
    contrast: 20,
    sat: 40,
    useSmooth: false,
    edgeBoost: 30,
  });
  const mode = STYLE_MODES.block;
  const grid = convertPixelsToGrid(prep, {
    halfCols: SAFE_HALF_COLS,
    rows,
    engine: mode.engine,
    strictBig5: mode.strictBig5,
    hueWeight: 0.75,
    grainControl: 0.6,
    useAsciiEdges: mode.asciiEdges,
    autoByteGuard: true,
    allowSplitColor: false,
  });
  const exported = exportGridToAnsi(grid);
  assert.ok(
    exported.maxLineBytes <= SAFE_LINE_BYTES,
    `紮實方塊高雜訊超標: ${exported.maxLineBytes} B`
  );
});
