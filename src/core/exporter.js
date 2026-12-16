import { BG_PALETTE, FG_PALETTE } from "./palette.js";
import { BIG5_CHAR_MAP, CP950_EXT_CHAR_MAP, getVisualWidth } from "./glyphs.js";

function isBlackCell(cell) {
  const gl = cell.glyph;
  if (cell.w === 1) {
    return cell.bg === 0 && gl.ch === " ";
  }
  if (cell.isSplit) {
    return cell.fg === 0 && cell.bg === 0 && cell.rightFg === 0 && cell.rightBg === 0;
  }
  if (gl.ch === "█") {
    return cell.fg === 0;
  }
  if (gl.ch === "░" || gl.ch === "▒" || gl.ch === "▓") {
    return cell.bg === 0 && cell.fg === 0;
  }
  return cell.bg === 0 && cell.fg === 0;
}

/**
 * 測量單行 ANSI 字串的精確 Big5 位元組長度與可見欄寬（支援 ESC 與 *[ 格式）。
 */
export function measureAnsiLineBig5Bytes(line) {
  let bytes = 0;
  let visualCols = 0;
  let i = 0;

  while (i < line.length) {
    if ((line[i] === "\x1b" || line[i] === "*") && line[i + 1] === "[") {
      const mIdx = line.indexOf("m", i + 2);
      if (mIdx !== -1) {
        const seqLen = mIdx - i + 1;
        bytes += seqLen;
        i = mIdx + 1;
        continue;
      }
    }
    const ch = line[i];
    const code = ch.codePointAt(0);
    if (code <= 0x7f) {
      bytes += 1;
      visualCols += 1;
    } else {
      bytes += 2;
      visualCols += getVisualWidth(ch);
    }
    i += ch.length;
  }

  return { bytes, visualCols };
}

/**
 * 匯出單行 tokens（供引擎 Byte-Guard 即時估算與最終匯出共用）。
 */
export function exportRowTokens(rawTokens) {
  let end = rawTokens.length;
  while (end > 0 && isBlackCell(rawTokens[end - 1].cell)) {
    end--;
  }
  const tokens = rawTokens.slice(0, end);

  if (tokens.length === 0) {
    return {
      lineEsc: "",
      lineStar: "",
      byteLen: 0,
      hasNonBig5: false,
      hasSplitColor: false,
      big5Bytes: [],
      unmappedChars: [],
    };
  }

  let lineEsc = "";
  let lineStar = "";
  let byteLen = 0;
  let curBold = 0;
  let curFg = 37;
  let curBg = 40;
  let hasStyled = false;
  let hasNonBig5 = false;
  let hasSplitColor = false;
  const big5Bytes = [];
  const unmappedChars = [];

  const pushAscii = (str) => {
    for (let i = 0; i < str.length; i++) {
      big5Bytes.push(str.charCodeAt(i));
    }
  };

  const pushFullCharBig5 = (ch) => {
    const pair = BIG5_CHAR_MAP.get(ch) ?? CP950_EXT_CHAR_MAP.get(ch);
    if (pair) {
      big5Bytes.push(pair[0], pair[1]);
    } else {
      unmappedChars.push(ch);
      big5Bytes.push(0x3f);
    }
  };

  const createSgr = (b, f, bg) => {
    const parts = [];
    if (b !== curBold) {
      if (b === 0) {
        parts.push("0");
        if (f !== 37) parts.push(String(f));
        if (bg !== 40) parts.push(String(bg));
        curBold = 0;
        curFg = f;
        curBg = bg;
      } else {
        parts.push("1");
        curBold = 1;
        if (f !== curFg) {
          parts.push(String(f));
          curFg = f;
        }
        if (bg !== curBg) {
          parts.push(String(bg));
          curBg = bg;
        }
      }
    } else {
      if (f !== curFg) {
        parts.push(String(f));
        curFg = f;
      }
      if (bg !== curBg) {
        parts.push(String(bg));
        curBg = bg;
      }
    }
    if (parts.length === 0) return null;
    const seq = "[" + parts.join(";") + "m";
    hasStyled = true;
    return seq;
  };

  const emitSgrTextAndBytes = (b, f, bg) => {
    const seq = createSgr(b, f, bg);
    if (!seq) return;
    lineEsc += "\x1b" + seq;
    lineStar += "*" + seq;
    byteLen += 1 + seq.length;
    big5Bytes.push(0x1b);
    pushAscii(seq);
  };

  for (const tok of tokens) {
    const cell = tok.cell;
    const gl = cell.glyph;
    const bgObj = BG_PALETTE[cell.bg];
    const fgObj = FG_PALETTE[cell.fg];

    if (cell.w === 1) {
      if (gl.ch === " ") {
        emitSgrTextAndBytes(curBold, curFg, bgObj.code);
        lineEsc += " ";
        lineStar += " ";
        byteLen += 1;
        big5Bytes.push(0x20);
      } else {
        emitSgrTextAndBytes(fgObj.bold, fgObj.code, bgObj.code);
        lineEsc += gl.ch;
        lineStar += gl.ch;
        byteLen += 1;
        pushAscii(gl.ch);
      }
    } else if (cell.isSplit && BIG5_CHAR_MAP.has(gl.ch)) {
      hasSplitColor = true;
      const rBgObj = BG_PALETTE[cell.rightBg];
      const rFgObj = FG_PALETTE[cell.rightFg];
      const pair = BIG5_CHAR_MAP.get(gl.ch);

      // Unicode 文字輸出保持合法不拆字（左半主色），Big5 二進位輸出則精確切半插色碼
      const leftSeq = createSgr(fgObj.bold, fgObj.code, bgObj.code);
      if (leftSeq) {
        lineEsc += "\x1b" + leftSeq;
        lineStar += "*" + leftSeq;
        big5Bytes.push(0x1b);
        pushAscii(leftSeq);
      }
      big5Bytes.push(pair[0]);

      const rightSeq = createSgr(rFgObj.bold, rFgObj.code, rBgObj.code);
      if (rightSeq) {
        big5Bytes.push(0x1b);
        pushAscii(rightSeq);
      }
      big5Bytes.push(pair[1]);

      lineEsc += gl.ch;
      lineStar += gl.ch;
      // Big5 bytes 採實質寫入長度（包含雙色切半中間 SGR）
      byteLen = big5Bytes.length;
    } else {
      if (gl.ch === "█" && cell.fg < 8) {
        emitSgrTextAndBytes(curBold, curFg, BG_PALETTE[cell.fg].code);
        lineEsc += "  ";
        lineStar += "  ";
        byteLen += 2;
        big5Bytes.push(0x20, 0x20);
      } else if (cell.fg === cell.bg && cell.fg < 8) {
        emitSgrTextAndBytes(curBold, curFg, bgObj.code);
        lineEsc += "  ";
        lineStar += "  ";
        byteLen += 2;
        big5Bytes.push(0x20, 0x20);
      } else {
        if (!gl.strictBig5) hasNonBig5 = true;
        emitSgrTextAndBytes(fgObj.bold, fgObj.code, bgObj.code);
        lineEsc += gl.ch;
        lineStar += gl.ch;
        byteLen += 2;
        pushFullCharBig5(gl.ch);
      }
    }
  }

  if (hasStyled) {
    lineEsc += "\x1b[m";
    lineStar += "*[m";
    big5Bytes.push(0x1b, 0x5b, 0x6d);
    byteLen = big5Bytes.length;
  }

  return {
    lineEsc,
    lineStar,
    byteLen,
    hasNonBig5,
    hasSplitColor,
    big5Bytes,
    unmappedChars,
  };
}

/**
 * 將結構化 GridResult 匯出為最小化 SGR 壓縮的 PTT ANSI（ESC 與 *[ 雙格式）。
 */
export function exportGridToAnsi(grid) {
  const linesEsc = [];
  const linesStar = [];
  const lineBytes = [];
  let maxLineBytes = 0;
  let hasNonBig5 = false;
  let hasSplitColor = false;

  for (const rawTokens of grid.tokensByRow) {
    const row = exportRowTokens(rawTokens);
    if (row.hasNonBig5) hasNonBig5 = true;
    if (row.hasSplitColor) hasSplitColor = true;
    if (row.byteLen > maxLineBytes) {
      maxLineBytes = row.byteLen;
    }
    linesEsc.push(row.lineEsc);
    linesStar.push(row.lineStar);
    lineBytes.push(row.byteLen);
  }

  return {
    ansiEsc: linesEsc.join("\n"),
    ansiStar: linesStar.join("\n"),
    linesEsc,
    linesStar,
    lineBytes,
    maxLineBytes,
    hasNonBig5,
    hasSplitColor,
  };
}

/**
 * 直接從 GridResult 產出 Big5 二進位 .ans（完整支援 Big5 雙色切半字 `<lead><SGR><trail>`）。
 */
export function encodeGridToBig5Ans(grid) {
  const allBytes = [];
  const unmappedSet = new Set();

  for (let r = 0; r < grid.tokensByRow.length; r++) {
    const row = exportRowTokens(grid.tokensByRow[r]);
    for (const b of row.big5Bytes) {
      allBytes.push(b);
    }
    for (const ch of row.unmappedChars) {
      unmappedSet.add(ch);
    }
    if (r < grid.tokensByRow.length - 1) {
      allBytes.push(0x0d, 0x0a); // CRLF
    }
  }

  return {
    bytes: new Uint8Array(allBytes),
    unmappedChars: [...unmappedSet],
  };
}

/**
 * 將標準 ESC ANSI 字串編碼為 Big5 二進位陣列（向後相容介面）。
 */
export function encodeAnsiToBig5Bytes(ansiEsc) {
  const normalized = ansiEsc.replace(/\r?\n/g, "\r\n");
  const out = [];
  const unmappedChars = [];

  for (const ch of normalized) {
    const code = ch.codePointAt(0);
    if (code <= 0x7f) {
      out.push(code);
      continue;
    }
    const pair = BIG5_CHAR_MAP.get(ch) ?? CP950_EXT_CHAR_MAP.get(ch);
    if (pair) {
      out.push(pair[0], pair[1]);
    } else {
      unmappedChars.push(ch);
      out.push(0x3f);
    }
  }

  return {
    bytes: new Uint8Array(out),
    unmappedChars: [...new Set(unmappedChars)],
  };
}
