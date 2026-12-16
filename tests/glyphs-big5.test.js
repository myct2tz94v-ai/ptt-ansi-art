import test from "node:test";
import assert from "node:assert/strict";
import {
  BIG5_CHAR_MAP,
  FULL_SHAPE_GLYPHS,
  HALF_EDGE_GLYPHS,
  SHADE_GLYPHS,
  STRICT_BIG5_ALLOWED_SET,
  UTF8_EXTENDED_ALLOWED_SET,
  getVisualWidth,
  isStrictBig5Char,
} from "../src/core/glyphs.js";

test("嚴格 Big5 字集中的每個全形字元都具備合法 Big5 雙位元組對應", () => {
  assert.equal(FULL_SHAPE_GLYPHS.length, 26);
  for (const [ch, expectedBytes] of [
    ["─", [0xa2, 0x77]],
    ["│", [0xa2, 0x78]],
    ["═", [0xa2, 0xa4]],
  ]) {
    assert.equal(STRICT_BIG5_ALLOWED_SET.has(ch), true);
    assert.deepEqual(BIG5_CHAR_MAP.get(ch), expectedBytes);
    assert.equal(getVisualWidth(ch), 2);
  }
  for (const glyph of FULL_SHAPE_GLYPHS) {
    assert.equal(glyph.strictBig5, true);
    assert.equal(glyph.w, 2);
    assert.equal(getVisualWidth(glyph.ch), 2);
    const bytes = BIG5_CHAR_MAP.get(glyph.ch);
    assert.ok(bytes, `缺少 Big5 對應碼: ${glyph.ch}`);
    assert.equal(bytes.length, 2);
    assert.ok(bytes[0] >= 0xa1 && bytes[0] <= 0xf9, `lead byte 異常: ${glyph.ch}`);
    assert.ok(
      (bytes[1] >= 0x40 && bytes[1] <= 0x7e) || (bytes[1] >= 0xa1 && bytes[1] <= 0xfe),
      `trail byte 異常: ${glyph.ch}`
    );
  }
});

test("嚴格 Big5 字集中的所有半形字元都為標準 ASCII 且欄寬為 1", () => {
  assert.equal(HALF_EDGE_GLYPHS.length, 13); // 12 個輪廓符號 + 空白
  for (const glyph of HALF_EDGE_GLYPHS) {
    assert.equal(glyph.strictBig5, true);
    assert.equal(glyph.w, 1);
    assert.equal(getVisualWidth(glyph.ch), 1);
    const code = glyph.ch.codePointAt(0);
    assert.ok(code >= 0x20 && code <= 0x7e, `非標準 ASCII: ${glyph.ch}`);
  }
});

test("嚴格 Big5 白名單排除 A-Z/a-z、Braille 點字與非標準網點 ░▒▓", () => {
  for (let c = 65; c <= 90; c++) {
    assert.equal(isStrictBig5Char(String.fromCharCode(c)), false);
  }
  for (let c = 97; c <= 122; c++) {
    assert.equal(isStrictBig5Char(String.fromCharCode(c)), false);
  }
  for (const braille of ["⠀", "⣿", "⡇"]) {
    assert.equal(STRICT_BIG5_ALLOWED_SET.has(braille), false);
    assert.equal(UTF8_EXTENDED_ALLOWED_SET.has(braille), false);
  }
  for (const shade of SHADE_GLYPHS) {
    assert.equal(shade.strictBig5, false);
    assert.equal(STRICT_BIG5_ALLOWED_SET.has(shade.ch), false);
    assert.equal(UTF8_EXTENDED_ALLOWED_SET.has(shade.ch), true);
  }
});
