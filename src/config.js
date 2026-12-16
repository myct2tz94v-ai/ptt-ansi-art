export const SAFE_HALF_COLS = 78;
export const SAFE_LINE_BYTES = 240;
export const WARN_LINE_BYTES = 215;
export const PTTBBS_MAX_LINE_BYTES = 511;

export const MIN_ROWS = 4;
export const MAX_ROWS = 60;

export const PRESETS = {
  sig: { label: "簽名檔", rows: 6 },
  welcome: { label: "進板畫面", rows: 23 },
  post: { label: "文章彩圖", rows: 32 },
};

export const STYLE_MODES = {
  sharp: {
    label: "插畫銳利",
    engine: "clean",
    strictBig5: true,
    smooth: true,
    asciiEdges: true,
    autoByteGuard: true,
    splitColor: false,
  },
  block: {
    label: "紮實方塊",
    engine: "full39",
    strictBig5: true,
    smooth: true,
    asciiEdges: false,
    autoByteGuard: true,
    splitColor: false,
  },
  smooth: {
    label: "柔和漸層",
    engine: "hybrid",
    strictBig5: false,
    smooth: true,
    asciiEdges: true,
    autoByteGuard: true,
    splitColor: false,
  },
  split: {
    label: "終極雙色",
    engine: "full39",
    strictBig5: true,
    smooth: true,
    asciiEdges: false,
    autoByteGuard: true,
    splitColor: true,
  },
};

export const DEFAULT_SETTINGS = {
  style: "sharp", // "sharp" | "block" | "smooth" | "split"
  engine: "clean",
  strictBig5: true,
  fit: "contain", // "contain" | "cover"
  previewBg: "ptt", // "ptt" | "tui"
  preset: "post",
  rows: 32,
  removeWhiteBg: false,
  smooth: true,
  asciiEdges: true,
  autoByteGuard: true,
  splitColor: false,
  edgeBoost: 30,
  grain: 60,
  hue: 75,
  brightness: 0,
  contrast: 18,
  sat: 22,
};

/**
 * 推 PTT（Tui PTT）導流設定常數。
 * 待 Google Play 正式上架後，僅需填入 url 即可啟用商店連結。
 */
export const TUI_PTT_CONFIG = {
  name: "推 PTT（Tui PTT）",
  url: "",
  statusNote: "Android 版籌備中",
};
