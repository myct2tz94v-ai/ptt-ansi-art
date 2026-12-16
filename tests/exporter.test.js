import test from "node:test";
import assert from "node:assert/strict";
import { FULL_SHAPE_GLYPHS, HALF_EDGE_GLYPHS, HALF_SPACE, SOLID_GL } from "../src/core/glyphs.js";
import {
  encodeAnsiToBig5Bytes,
  encodeGridToBig5Ans,
  exportGridToAnsi,
  measureAnsiLineBig5Bytes,
} from "../src/core/exporter.js";

function assertValidPttSgr(ansiEsc) {
  const sgrMatches = [...ansiEsc.matchAll(/\x1b\[([0-9;]*)m/g)];
  for (const match of sgrMatches) {
    const body = match[1];
    if (body === "") continue;
    const codes = body.split(";").map((n) => Number(n));
    for (const c of codes) {
      const ok = c === 0 || c === 1 || (c >= 30 && c <= 37) || (c >= 40 && c <= 47);
      assert.ok(ok, `偵測到非法 PTT SGR 代碼: ${c} in "${match[0]}"`);
    }
  }
  assert.equal(/\x1b\[(?:38|48|5|7|22)[;m]/.test(ansiEsc), false);
}

test("亮暗色切換與行尾重置狀態機正確，且 ESC 與 *[ 一一對應", () => {
  // 構造一行：亮紅前景(fg=9) -> 暗藍前景(fg=4) -> 尾端純黑空白(應被修剪)
  const tri = FULL_SHAPE_GLYPHS.find((g) => g.ch === "◢");
  const slash = HALF_EDGE_GLYPHS.find((g) => g.ch === "/");
  const rowTokens = [
    { x: 0, cell: { w: 2, glyph: tri, bg: 0, fg: 9 } },
    { x: 2, cell: { w: 1, glyph: slash, bg: 1, fg: 4 } },
    { x: 3, cell: { w: 1, glyph: HALF_SPACE, bg: 0, fg: 7 } },
    { x: 4, cell: { w: 2, glyph: SOLID_GL, bg: 0, fg: 0 } },
  ];

  const out = exportGridToAnsi({ halfCols: 6, rows: 1, tokensByRow: [rowTokens] });
  assertValidPttSgr(out.ansiEsc);
  assert.equal(out.hasNonBig5, false);

  // 亮紅 -> 暗藍必須觸發 0;34;41 重置，且行尾補 \x1b[m
  assert.ok(out.linesEsc[0].includes("\x1b[1;31m◢"), `未見亮紅起始碼: ${out.linesEsc[0]}`);
  assert.ok(out.linesEsc[0].includes("\x1b[0;34;41m/"), `亮轉暗未正確重置: ${out.linesEsc[0]}`);
  assert.ok(out.linesEsc[0].endsWith("\x1b[m"), "行尾缺少重置碼");

  // 尾端純黑空白與純黑方塊應被修剪，視覺欄寬只剩 2+1 = 3
  const measured = measureAnsiLineBig5Bytes(out.linesEsc[0]);
  assert.equal(measured.visualCols, 3);
  assert.equal(measured.bytes, out.lineBytes[0]);

  // ESC 與 *[ 應完全同構
  assert.equal(out.ansiEsc.replaceAll("\x1b[", "*["), out.ansiStar);
});

test("整行全黑時應修剪為空字串，不浪費任何控制碼", () => {
  const rowTokens = Array.from({ length: 39 }, (_, i) => ({
    x: i * 2,
    cell: { w: 2, glyph: SOLID_GL, bg: 0, fg: 0 },
  }));
  const out = exportGridToAnsi({ halfCols: 78, rows: 1, tokensByRow: [rowTokens] });
  assert.equal(out.linesEsc[0], "");
  assert.equal(out.linesStar[0], "");
  assert.equal(out.lineBytes[0], 0);
});

test("encodeAnsiToBig5Bytes 精確將全形符號編碼為 Big5 位元組", () => {
  const sample = "\x1b[1;33m◢█●\x1b[m\n\x1b[44m  \x1b[m";
  const { bytes, unmappedChars } = encodeAnsiToBig5Bytes(sample);
  assert.deepEqual(unmappedChars, []);

  // 第一行：\x1b[1;33m (7) + ◢(2) + █(2) + ●(2) + \x1b[m (3) = 16 bytes
  // CRLF: \r\n (2)
  // 第二行：\x1b[44m (5) + "  " (2) + \x1b[m (3) = 10 bytes
  assert.equal(bytes.length, 28);
  // 驗證 ◢ = A2 A8
  assert.equal(bytes[7], 0xa2);
  assert.equal(bytes[8], 0xa8);
  // 驗證 █ = A2 69
  assert.equal(bytes[9], 0xa2);
  assert.equal(bytes[10], 0x69);
  // 驗證 ● = A1 B4
  assert.equal(bytes[11], 0xa1);
  assert.equal(bytes[12], 0xb4);
});

test("encodeGridToBig5Ans 在雙色切半字 Big5 lead/trail byte 之間精確插入合法 SGR 碼", () => {
  const tri = FULL_SHAPE_GLYPHS.find((g) => g.ch === "◢"); // A2 A8
  const rowTokens = [
    {
      x: 0,
      cell: {
        w: 2,
        glyph: tri,
        bg: 4, // 44 (藍底)
        fg: 11, // 1;33 (亮黃)
        isSplit: true,
        rightBg: 1, // 41 (紅底)
        rightFg: 14, // 1;36 (亮青)
      },
    },
  ];

  const { bytes, unmappedChars } = encodeGridToBig5Ans({ halfCols: 2, rows: 1, tokensByRow: [rowTokens] });
  assert.deepEqual(unmappedChars, []);

  // 解碼為 latin1 以檢查 ESC 控制碼與 Big5 原生雙位元組位置
  const rawStr = Buffer.from(bytes).toString("latin1");
  const expectedPrefix = "\x1b[1;33;44m" + "\xa2" + "\x1b[36;41m" + "\xa8" + "\x1b[m";
  assert.equal(rawStr, expectedPrefix);
  assertValidPttSgr(rawStr);
});
