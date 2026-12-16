import { BG_PALETTE, FG_PALETTE } from "../core/palette.js";

/**
 * 強制以精確 78 欄格線渲染 ANSI 畫布（半形 4×8、全形 8×8，2× 縮放），
 * 支援 Big5 雙色切半字左右獨立著色，並徹底消除 Ambiguous Width 錯位假象。
 */
export function renderGridToCanvas(grid, canvas, previewBg = "ptt") {
  const scale = 2;
  const W = grid.halfCols * 4;
  const H = grid.rows * 8;

  canvas.width = W * scale;
  canvas.height = H * scale;

  const ctx = canvas.getContext("2d");
  const baseBgRgb = previewBg === "tui" ? [20, 24, 30] : [0, 0, 0];
  const outImg = ctx.createImageData(canvas.width, canvas.height);
  const outData = outImg.data;

  for (let r = 0; r < grid.rows; r++) {
    const tokens = grid.tokensByRow[r];
    for (const tok of tokens) {
      const cell = tok.cell;
      const gl = cell.glyph;
      const bgObj = BG_PALETTE[cell.bg];
      const fgObj = FG_PALETTE[cell.fg];
      const bgDraw = cell.bg === 0 ? baseBgRgb : [bgObj.r, bgObj.g, bgObj.b];
      const fgDraw = cell.fg === 0 ? baseBgRgb : [fgObj.r, fgObj.g, fgObj.b];

      let rBgDraw = bgDraw;
      let rFgDraw = fgDraw;
      if (cell.isSplit) {
        const rBgObj = BG_PALETTE[cell.rightBg];
        const rFgObj = FG_PALETTE[cell.rightFg];
        rBgDraw = cell.rightBg === 0 ? baseBgRgb : [rBgObj.r, rBgObj.g, rBgObj.b];
        rFgDraw = cell.rightFg === 0 ? baseBgRgb : [rFgObj.r, rFgObj.g, rFgObj.b];
      }

      const gw = cell.w === 1 ? 4 : 8;
      const mask = gl.mask;

      for (let py = 0; py < 8; py++) {
        for (let px = 0; px < gw; px++) {
          const isFg = mask[py * gw + px] === 1;
          const col = cell.isSplit && px >= 4 ? (isFg ? rFgDraw : rBgDraw) : isFg ? fgDraw : bgDraw;
          for (let dy = 0; dy < scale; dy++) {
            const oy = (r * 8 + py) * scale + dy;
            for (let dx = 0; dx < scale; dx++) {
              const ox = (tok.x * 4 + px) * scale + dx;
              const oi = (oy * canvas.width + ox) * 4;
              outData[oi] = col[0];
              outData[oi + 1] = col[1];
              outData[oi + 2] = col[2];
              outData[oi + 3] = 255;
            }
          }
        }
      }
    }
  }

  ctx.putImageData(outImg, 0, 0);
}

export function renderLightbox(sourceCanvas, zoomCanvas) {
  zoomCanvas.width = sourceCanvas.width;
  zoomCanvas.height = sourceCanvas.height;
  zoomCanvas.getContext("2d").drawImage(sourceCanvas, 0, 0);
}
