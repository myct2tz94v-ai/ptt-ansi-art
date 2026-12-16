import {
  DEFAULT_SETTINGS,
  PRESETS,
  SAFE_HALF_COLS,
  SAFE_LINE_BYTES,
  STYLE_MODES,
  TUI_PTT_CONFIG,
  WARN_LINE_BYTES,
} from "../config.js";
import {
  computeFitRect,
  detectPureWhiteBorder,
  preparePixels,
  removeWhiteBackground,
} from "../core/image-prep.js";
import { convertPixelsToGrid } from "../core/engine.js";
import { encodeGridToBig5Ans, exportGridToAnsi } from "../core/exporter.js";
import { renderGridToCanvas, renderLightbox } from "./renderer.js";
import { createSampleCanvas } from "./samples.js";

const state = {
  halfCols: SAFE_HALF_COLS,
  rows: DEFAULT_SETTINGS.rows,
  style: DEFAULT_SETTINGS.style,
  fit: DEFAULT_SETTINGS.fit,
  previewBg: DEFAULT_SETTINGS.previewBg,
  sourceCanvas: null,
  lastGrid: null,
  lastAnsiEsc: "",
  lastAnsiStar: "",
  lastHasNonBig5: false,
};

const el = (id) => document.getElementById(id);

function showToast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.remove("show"), 2200);
}

function switchTab(t) {
  ["tune", "src", "out"].forEach((k) => {
    const btn = el("tab-" + k);
    const pane = el("pane-" + k);
    const active = k === t;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
    pane.classList.toggle("active", active);
  });
}

function applyModeControls(mode) {
  el("strictBig5Chk").checked = mode.strictBig5;
  el("smoothChk").checked = mode.smooth;
  el("asciiEdgeChk").checked = mode.asciiEdges;
  el("byteGuardChk").checked = mode.autoByteGuard;
  el("splitColorChk").checked = mode.splitColor;
}

function syncStyleButtons() {
  Object.keys(STYLE_MODES).forEach((k) => {
    el("style-" + k).classList.toggle("active", k === state.style);
  });
}

function setStyle(styleKey) {
  const mode = STYLE_MODES[styleKey];
  if (!mode) return;
  state.style = styleKey;
  syncStyleButtons();
  applyModeControls(mode);
  render();
}

function setFit(f) {
  state.fit = f;
  el("fit-contain").classList.toggle("active", f === "contain");
  el("fit-cover").classList.toggle("active", f === "cover");
  render();
}

function syncPresetButtons() {
  for (const [k, cfg] of Object.entries(PRESETS)) {
    el("pre-" + k).classList.toggle("active", state.rows === cfg.rows);
  }
  el("rngRows").value = String(state.rows);
  el("valRows").textContent = `${state.rows} 行`;
}

function setPreset(p) {
  const cfg = PRESETS[p];
  if (!cfg) return;
  state.rows = cfg.rows;
  syncPresetButtons();
  render();
}

function setPreviewBg(bg) {
  state.previewBg = bg;
  el("bg-ptt").classList.toggle("active", bg === "ptt");
  el("bg-tui").classList.toggle("active", bg === "tui");
  el("canvasFrame").classList.toggle("tui-dark", bg === "tui");
  render();
}

function syncSliderLabels() {
  el("valHue").textContent = el("rngHue").value + "%";
  el("valGrain").textContent = el("rngGrain").value + "%";
  el("valEdge").textContent = el("rngEdge").value + "%";
  el("valBright").textContent = el("rngBright").value;
  el("valContrast").textContent = el("rngContrast").value;
  el("valSat").textContent = el("rngSat").value;
}

function onSlider() {
  syncSliderLabels();
  render();
}

function resetTuneToStyleDefaults() {
  const mode = STYLE_MODES[state.style] ?? STYLE_MODES.sharp;
  applyModeControls(mode);
  el("rngHue").value = String(DEFAULT_SETTINGS.hue);
  el("rngGrain").value = String(DEFAULT_SETTINGS.grain);
  el("rngEdge").value = String(DEFAULT_SETTINGS.edgeBoost);
  el("rngBright").value = String(DEFAULT_SETTINGS.brightness);
  el("rngContrast").value = String(DEFAULT_SETTINGS.contrast);
  el("rngSat").value = String(DEFAULT_SETTINGS.sat);
  syncSliderLabels();
  render();
  showToast(`已重設為「${mode.label}」預設參數`);
}

function handleImageFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("請選擇圖片檔案（PNG / JPG / WebP / GIF）");
    return;
  }
  ["sunset", "neon", "cat"].forEach((k) => el("smp-" + k).classList.remove("active"));
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    state.sourceCanvas = c;
    URL.revokeObjectURL(url);

    const hasWhiteBorder = detectPureWhiteBorder(
      ctx.getImageData(0, 0, c.width, c.height).data,
      c.width,
      c.height
    );
    render();
    if (hasWhiteBorder && !el("removeWhiteBgChk").checked) {
      showToast("偵測到純白外框，可開啟「白底轉黑底」去背");
    } else {
      showToast("已在本機完成 78 欄 ANSI 轉換");
    }
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast("無法讀取這張圖片，請換一張試試");
  };
  img.src = url;
}

function loadSample(kind) {
  ["sunset", "neon", "cat"].forEach((k) => {
    el("smp-" + k).classList.toggle("active", k === kind);
  });
  state.sourceCanvas = createSampleCanvas(kind);
  render();
}

function render() {
  if (!state.sourceCanvas) return;
  const t0 = performance.now();

  const halfCols = state.halfCols;
  const rows = state.rows;
  const W = halfCols * 4;
  const H = rows * 8;
  const mode = STYLE_MODES[state.style] ?? STYLE_MODES.sharp;

  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d");
  octx.fillStyle = "#000000";
  octx.fillRect(0, 0, W, H);

  const src = state.sourceCanvas;
  const rect = computeFitRect(src.width, src.height, W, H, state.fit);
  const removeWhiteBg = el("removeWhiteBgChk").checked;

  if (removeWhiteBg) {
    // 先對原圖縮放區域進行邊緣連通白底去背，避免 contain 黑邊阻斷 Flood-Fill
    const fw = Math.max(1, Math.round(rect.dw));
    const fh = Math.max(1, Math.round(rect.dh));
    const fg = document.createElement("canvas");
    fg.width = fw;
    fg.height = fh;
    const fctx = fg.getContext("2d");
    fctx.drawImage(src, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, fw, fh);
    const fgData = fctx.getImageData(0, 0, fw, fh);
    const cleaned = removeWhiteBackground(fgData.data, fw, fh);
    fgData.data.set(cleaned);
    fctx.putImageData(fgData, 0, 0);
    octx.drawImage(fg, 0, 0, fw, fh, rect.dx, rect.dy, rect.dw, rect.dh);
  } else {
    octx.drawImage(src, rect.sx, rect.sy, rect.sw, rect.sh, rect.dx, rect.dy, rect.dw, rect.dh);
  }

  const rawRgba = octx.getImageData(0, 0, W, H).data;
  const hueWeight = parseInt(el("rngHue").value, 10) / 100;
  const grainControl = parseInt(el("rngGrain").value, 10) / 100;
  const edgeBoost = parseInt(el("rngEdge").value, 10);
  const brightness = parseInt(el("rngBright").value, 10);
  const contrast = parseInt(el("rngContrast").value, 10);
  const sat = parseInt(el("rngSat").value, 10);

  const strictBig5 = el("strictBig5Chk").checked;
  const useSmooth = el("smoothChk").checked;
  const useAsciiEdges = el("asciiEdgeChk").checked;
  const autoByteGuard = el("byteGuardChk").checked;
  const allowSplitColor = el("splitColorChk").checked;

  const prep = preparePixels(rawRgba, W, H, {
    brightness,
    contrast,
    sat,
    useSmooth,
    edgeBoost,
    removeWhiteBg: false,
  });

  const grid = convertPixelsToGrid(prep, {
    halfCols,
    rows,
    engine: mode.engine,
    strictBig5,
    hueWeight,
    grainControl,
    useAsciiEdges,
    autoByteGuard,
    allowSplitColor,
  });

  renderGridToCanvas(grid, el("ansiCanvas"), state.previewBg);
  const exported = exportGridToAnsi(grid);

  state.lastGrid = grid;
  state.lastAnsiEsc = exported.ansiEsc;
  state.lastAnsiStar = exported.ansiStar;
  state.lastHasNonBig5 = exported.hasNonBig5;

  const ms = Math.round(performance.now() - t0);
  el("dimPill").textContent = `78欄×${rows}行 · ${mode.label}`;

  const maxBytes = exported.maxLineBytes;
  const bp = el("bytePill");
  bp.textContent = `${maxBytes} / ${SAFE_LINE_BYTES} B`;
  bp.className =
    "metric-pill " +
    (maxBytes <= WARN_LINE_BYTES ? "ok" : maxBytes <= SAFE_LINE_BYTES ? "warn" : "bad");

  const s = grid.stats;
  const big5Tag = exported.hasNonBig5 ? "含UTF-8網點" : "100% Big5安全";
  const splitTag = s.cntSplit > 0 ? ` · 雙色 ${s.cntSplit}` : "";
  el("glyphStats").textContent =
    `${ms}ms ｜ 半形 ${s.cntHalf} · 斜角 ${s.cntTri} · 方塊 ${s.cntBlock} · 網點 ${s.cntShade}${splitTag} ｜ ${big5Tag}`;
  el("compatBanner").hidden = !exported.hasNonBig5;
  el("splitBanner").hidden = !exported.hasSplitColor;
  el("codePreview").textContent = exported.linesStar.slice(0, 4).join("\n");
}

async function copyAnsi(starMode) {
  const txt = starMode ? state.lastAnsiStar : state.lastAnsiEsc;
  try {
    await navigator.clipboard.writeText(txt);
    showToast(starMode ? "已複製 *[ 檢視碼" : "已複製標準 ANSI（含 ESC）");
  } catch {
    showToast("剪貼簿受限，請改用「下載 .ans」");
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadBig5Ans() {
  if (!state.lastGrid) return;
  const { bytes, unmappedChars } = encodeGridToBig5Ans(state.lastGrid);
  if (unmappedChars.length > 0) {
    showToast(`含 ${unmappedChars.join("")} 非標準 Big5 字元，建議改下載 UTF-8 .ans`);
  } else {
    showToast(`已下載 Big5 .ans（78×${state.rows}）`);
  }
  triggerDownload(
    new Blob([bytes], { type: "application/octet-stream" }),
    `ptt-ansi-78x${state.rows}-big5.ans`
  );
}

function downloadUtf8Ans() {
  const crlfText = state.lastAnsiEsc.replace(/\r?\n/g, "\r\n");
  triggerDownload(
    new Blob([crlfText], { type: "text/plain;charset=utf-8" }),
    `ptt-ansi-78x${state.rows}-utf8.ans`
  );
  showToast(`已下載 UTF-8 .ans（78×${state.rows}）`);
}

function downloadPng() {
  const a = document.createElement("a");
  a.href = el("ansiCanvas").toDataURL("image/png");
  a.download = `ptt-ansi-preview-78x${state.rows}.png`;
  a.click();
  showToast("已存成預覽 PNG");
}

function bindDragDrop(target) {
  target.addEventListener("dragover", (e) => {
    e.preventDefault();
    target.classList.add("drag-over");
  });
  target.addEventListener("dragleave", () => {
    target.classList.remove("drag-over");
  });
  target.addEventListener("drop", (e) => {
    e.preventDefault();
    target.classList.remove("drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageFile(file);
  });
}

function initFooter() {
  const slot = el("tuiPttSlot");
  if (TUI_PTT_CONFIG.url) {
    const a = document.createElement("a");
    a.href = TUI_PTT_CONFIG.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "footer-badge";
    a.innerHTML = `ANSI 行動瀏覽推薦：<strong>${TUI_PTT_CONFIG.name}</strong>`;
    slot.replaceWith(a);
  } else {
    slot.innerHTML = `衍生自 <strong>${TUI_PTT_CONFIG.name}</strong>（${TUI_PTT_CONFIG.statusNote}）`;
  }
}

function bindEvents() {
  el("tab-tune").addEventListener("click", () => switchTab("tune"));
  el("tab-src").addEventListener("click", () => switchTab("src"));
  el("tab-out").addEventListener("click", () => switchTab("out"));

  el("bg-ptt").addEventListener("click", () => setPreviewBg("ptt"));
  el("bg-tui").addEventListener("click", () => setPreviewBg("tui"));

  const openBox = () => {
    renderLightbox(el("ansiCanvas"), el("zoomCanvas"));
    el("lightbox").classList.add("open");
  };
  el("zoomBtn").addEventListener("click", openBox);
  el("canvasFrame").addEventListener("click", openBox);
  el("lightbox").addEventListener("click", () => el("lightbox").classList.remove("open"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") el("lightbox").classList.remove("open");
  });

  Object.keys(STYLE_MODES).forEach((k) => {
    el("style-" + k).addEventListener("click", () => setStyle(k));
  });

  el("removeWhiteBgChk").addEventListener("change", render);
  ["strictBig5Chk", "smoothChk", "asciiEdgeChk", "byteGuardChk", "splitColorChk"].forEach((id) => {
    el(id).addEventListener("change", render);
  });

  ["rngHue", "rngGrain", "rngEdge", "rngBright", "rngContrast", "rngSat"].forEach((id) => {
    el(id).addEventListener("input", onSlider);
  });
  el("btnResetTune").addEventListener("click", resetTuneToStyleDefaults);

  el("fit-contain").addEventListener("click", () => setFit("contain"));
  el("fit-cover").addEventListener("click", () => setFit("cover"));

  el("pre-sig").addEventListener("click", () => setPreset("sig"));
  el("pre-welcome").addEventListener("click", () => setPreset("welcome"));
  el("pre-post").addEventListener("click", () => setPreset("post"));

  el("rngRows").addEventListener("input", (e) => {
    state.rows = parseInt(e.target.value, 10);
    syncPresetButtons();
    render();
  });

  el("smp-sunset").addEventListener("click", () => loadSample("sunset"));
  el("smp-cat").addEventListener("click", () => loadSample("cat"));
  el("smp-neon").addEventListener("click", () => loadSample("neon"));

  el("fileInputTop").addEventListener("change", (e) => handleImageFile(e.target.files?.[0]));
  el("fileInputMain").addEventListener("change", (e) => handleImageFile(e.target.files?.[0]));

  bindDragDrop(el("dropZone"));
  bindDragDrop(el("canvasFrame"));

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) handleImageFile(file);
        break;
      }
    }
  });

  el("btnCopyEsc").addEventListener("click", () => copyAnsi(false));
  el("btnCopyStar").addEventListener("click", () => copyAnsi(true));
  el("btnDownBig5").addEventListener("click", downloadBig5Ans);
  el("btnDownUtf8").addEventListener("click", downloadUtf8Ans);
  el("btnDownPng").addEventListener("click", downloadPng);
}

initFooter();
bindEvents();
syncStyleButtons();
applyModeControls(STYLE_MODES[state.style]);
syncPresetButtons();
syncSliderLabels();
loadSample("sunset");
