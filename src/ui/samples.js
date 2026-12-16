export function createSampleCanvas(kind) {
  const c = document.createElement("canvas");
  c.width = 390;
  c.height = 230;
  const ctx = c.getContext("2d");

  if (kind === "sunset") {
    const sky = ctx.createLinearGradient(0, 0, 0, 145);
    sky.addColorStop(0, "#1d4e89");
    sky.addColorStop(0.45, "#a63d6a");
    sky.addColorStop(0.8, "#e66c2e");
    sky.addColorStop(1, "#ffd24d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 390, 145);

    ctx.fillStyle = "#fff48f";
    ctx.beginPath();
    ctx.arc(195, 118, 36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1d1033";
    ctx.beginPath();
    ctx.moveTo(0, 145);
    ctx.lineTo(75, 86);
    ctx.lineTo(155, 145);
    ctx.lineTo(240, 82);
    ctx.lineTo(320, 128);
    ctx.lineTo(390, 92);
    ctx.lineTo(390, 145);
    ctx.closePath();
    ctx.fill();

    const sea = ctx.createLinearGradient(0, 145, 0, 230);
    sea.addColorStop(0, "#3b82c4");
    sea.addColorStop(1, "#0b2244");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 145, 390, 85);

    ctx.fillStyle = "#ffcb47";
    for (let y = 150; y < 224; y += 8) {
      const w = Math.max(12, 74 - (y - 145) * 0.65);
      ctx.fillRect(195 - w / 2, y, w, 4);
    }
  } else if (kind === "neon") {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 390, 230);
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#00ff7f";
    ctx.strokeRect(48, 26, 145, 178);
    ctx.strokeStyle = "#00d4ff";
    ctx.strokeRect(197, 26, 145, 178);
    ctx.fillStyle = "#000000";
    ctx.fillRect(62, 40, 266, 150);
    ctx.fillStyle = "#ffe033";
    ctx.font = "bold 92px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("推_", 195, 134);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 42px monospace";
    ctx.fillText("PTT BBS", 195, 182);
  } else {
    ctx.fillStyle = "#0b1a2e";
    ctx.fillRect(0, 0, 390, 230);
    ctx.fillStyle = "#ffe66d";
    ctx.beginPath();
    ctx.arc(305, 58, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e6852c";
    ctx.beginPath();
    ctx.ellipse(175, 185, 78, 55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(175, 112, 52, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(128, 86);
    ctx.lineTo(138, 32);
    ctx.lineTo(170, 68);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(222, 86);
    ctx.lineTo(212, 32);
    ctx.lineTo(180, 68);
    ctx.fill();

    ctx.fillStyle = "#fff1d0";
    ctx.beginPath();
    ctx.ellipse(175, 192, 40, 32, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#00ff88";
    ctx.beginPath();
    ctx.arc(155, 108, 9, 0, Math.PI * 2);
    ctx.arc(195, 108, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#000000";
    ctx.fillRect(153, 101, 4, 14);
    ctx.fillRect(193, 101, 4, 14);

    ctx.fillStyle = "#ff6b6b";
    ctx.beginPath();
    ctx.arc(175, 124, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}
