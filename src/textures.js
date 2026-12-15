import * as THREE from "three";
import { mulberry32, clamp, fbm } from "./utils.js";

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function finish(canvas, { srgb = true, repeat = null, wrap = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  return tex;
}

function grain(ctx, w, h, rng, count, alpha = 0.06) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const l = 4 + rng() * 46;
    const light = rng() > 0.5;
    ctx.fillStyle = light ? `rgba(255,255,255,${alpha * rng()})` : `rgba(0,0,0,${alpha * rng()})`;
    ctx.fillRect(x, y, l, 1 + rng() * 1.4);
  }
}

// Pink clapboard siding — 2.0 m × 1.25 m of wall per tile.
export function makeClapboardTexture() {
  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(12);
  const rows = 5;
  const rh = H / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const g = ctx.createLinearGradient(0, y, 0, y + rh);
    g.addColorStop(0, "#f8b0c8");
    g.addColorStop(0.16, "#f5a3c0");
    g.addColorStop(0.72, "#ee90b1");
    g.addColorStop(0.93, "#e181a4");
    g.addColorStop(0.975, "#c76a8b");
    g.addColorStop(1, "#a95674");
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, rh);

    // crisp highlight just below the lap seam
    ctx.fillStyle = "rgba(255, 232, 241, 0.45)";
    ctx.fillRect(0, y + 2, W, 2);
    // soft lower lip shadow
    ctx.fillStyle = "rgba(112, 44, 68, 0.28)";
    ctx.fillRect(0, y + rh - 3, W, 3);

    for (let i = 0; i < 34; i++) {
      const gx = rng() * W;
      const gy = y + 6 + rng() * (rh - 14);
      const gl = 16 + rng() * 90;
      ctx.strokeStyle = rng() > 0.45 ? `rgba(255,240,246,${0.05 + rng() * 0.07})` : `rgba(120,45,72,${0.04 + rng() * 0.05})`;
      ctx.lineWidth = 0.7 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + gl, gy + (rng() - 0.5) * 1.6);
      ctx.stroke();
    }
  }

  // sun-faded vertical patches
  const fade = ctx.createLinearGradient(0, 0, W, H);
  fade.addColorStop(0, "rgba(255,228,238,0.10)");
  fade.addColorStop(0.45, "rgba(255,228,238,0)");
  fade.addColorStop(1, "rgba(120,50,80,0.08)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  return finish(c);
}

// Crimson shingle roof — staggered rows with soft shading.
// quarters=1 rotates the courses 90° so they can run along local U on roof slabs.
export function makeRoofTexture(quarters = 0) {
  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(44);
  if (quarters) {
    ctx.translate(W / 2, H / 2);
    ctx.rotate((quarters * Math.PI) / 2);
    ctx.translate(-W / 2, -H / 2);
  }
  ctx.fillStyle = "#6e0d16";
  ctx.fillRect(-W, -H, W * 3, H * 3);

  const rows = 8;
  const cols = 6;
  const rh = H / rows;
  const cw = W / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + offset + 1.5;
      const w = cw - 3;
      const h = rh + 2;
      const hue = 355 + (rng() - 0.5) * 7;
      const sat = 58 + (rng() - 0.5) * 14;
      const light = 34 + (rng() - 0.5) * 9;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, `hsl(${hue}, ${sat}%, ${light + 9}%)`);
      g.addColorStop(0.22, `hsl(${hue}, ${sat}%, ${light + 3}%)`);
      g.addColorStop(0.82, `hsl(${hue}, ${sat}%, ${light - 4}%)`);
      g.addColorStop(1, `hsl(${hue}, ${sat}%, ${light - 12}%)`);
      ctx.fillStyle = g;
      // rounded-bottom tab silhouette
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h - 7);
      ctx.quadraticCurveTo(x + w, y + h, x + w - 5, y + h);
      ctx.lineTo(x + 5, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - 7);
      ctx.closePath();
      ctx.fill();

      // left bevel highlight
      ctx.fillStyle = "rgba(255, 170, 160, 0.14)";
      ctx.fillRect(x + 2, y + 2, 2, h - 12);
      // slit shadow at the bottom tab
      ctx.fillStyle = "rgba(40, 4, 8, 0.42)";
      ctx.fillRect(x + 3, y + h - 3, w - 6, 4);
    }
    // shadow cast from the row above
    const sg = ctx.createLinearGradient(0, y, 0, y + 12);
    sg.addColorStop(0, "rgba(45, 5, 10, 0.55)");
    sg.addColorStop(1, "rgba(45, 5, 10, 0)");
    ctx.fillStyle = sg;
    ctx.fillRect(0, y, W, 14);
  }

  // fine weathering
  grain(ctx, W, H, rng, 420, 0.08);
  for (let i = 0; i < 24; i++) {
    const x = rng() * W;
    const gx = ctx.createLinearGradient(x, 0, x + 30, 0);
    gx.addColorStop(0, "rgba(40,8,12,0)");
    gx.addColorStop(0.5, `rgba(40,8,12,${0.04 + rng() * 0.06})`);
    gx.addColorStop(1, "rgba(40,8,12,0)");
    ctx.fillStyle = gx;
    ctx.fillRect(x, 0, 30, H);
  }
  return finish(c);
}

// Weathered dock timber. Grain runs along U.
export function makeWoodTexture() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(77);
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#9a8165");
  base.addColorStop(0.5, "#876d52");
  base.addColorStop(1, "#7a6047");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // long grain lines
  for (let i = 0; i < 90; i++) {
    const y = rng() * H;
    const amp = 1 + rng() * 3;
    const dark = rng() > 0.42;
    ctx.strokeStyle = dark ? `rgba(55, 36, 22, ${0.1 + rng() * 0.24})` : `rgba(226, 204, 170, ${0.08 + rng() * 0.16})`;
    ctx.lineWidth = 0.6 + rng() * 1.9;
    ctx.beginPath();
    const phase = rng() * 6.28;
    const freq = 0.015 + rng() * 0.03;
    for (let x = 0; x <= W; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // salt-bleached patches
  for (let i = 0; i < 12; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 18 + rng() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(206, 194, 176, ${0.1 + rng() * 0.12})`);
    g.addColorStop(1, "rgba(206, 194, 176, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // knots
  for (let i = 0; i < 4; i++) {
    const x = 30 + rng() * (W - 60);
    const y = 24 + rng() * (H - 48);
    for (let k = 3; k >= 0; k--) {
      ctx.strokeStyle = `rgba(46, 29, 16, ${0.18 + k * 0.06})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, 4 + k * 4.5, 2.4 + k * 2.8, 0.1, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(46, 29, 16, 0.5)";
    ctx.beginPath();
    ctx.ellipse(x, y, 4, 2.4, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c);
}

// Whitewashed porch boards. Plank seams run horizontally (along U).
export function makeWalkwayTexture() {
  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(91);
  const planks = 8;
  const ph = H / planks;
  ctx.fillStyle = "#8f8679";
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < planks; i++) {
    const y = i * ph + 2;
    const h = ph - 4;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    const l = 88 + (rng() - 0.5) * 4;
    g.addColorStop(0, `hsl(38, 30%, ${l + 3}%)`);
    g.addColorStop(0.5, `hsl(38, 28%, ${l}%)`);
    g.addColorStop(1, `hsl(36, 26%, ${l - 4}%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, h);
    // grain
    for (let k = 0; k < 24; k++) {
      const gy = y + 3 + rng() * (h - 6);
      const gx = rng() * W;
      const gl = 20 + rng() * 140;
      ctx.strokeStyle = rng() > 0.5 ? `rgba(255,255,255,${0.1 + rng() * 0.1})` : `rgba(95, 84, 68, ${0.05 + rng() * 0.08})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + gl, gy + (rng() - 0.5) * 2);
      ctx.stroke();
    }
    // nail heads
    for (const nx of [34, W - 34]) {
      ctx.fillStyle = "rgba(86, 80, 72, 0.7)";
      ctx.beginPath();
      ctx.arc(nx, y + h / 2 + (rng() - 0.5) * 4, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // seam shadow
    ctx.fillStyle = "rgba(60, 54, 46, 0.45)";
    ctx.fillRect(0, y + h, W, 2);
  }
  const fade = ctx.createLinearGradient(0, 0, W, H);
  fade.addColorStop(0, "rgba(255,255,255,0.08)");
  fade.addColorStop(1, "rgba(70,60,45,0.08)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);
  return finish(c);
}

// Soft cream + coral brickwork for the chimney.
export function makeBrickTexture() {
  const W = 512;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(123);
  ctx.fillStyle = "#cbb7a4";
  ctx.fillRect(0, 0, W, H);
  const rows = 12;
  const cols = 5;
  const rh = H / rows;
  const bw = W / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const off = r % 2 === 0 ? 0 : bw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * bw + off + 3;
      const w = bw - 6;
      const h = rh - 6;
      const palettes = ["#d7a493", "#e2b6a1", "#cc9584", "#e9c4ae", "#d9a897", "#bf8878"];
      ctx.fillStyle = palettes[Math.floor(rng() * palettes.length)];
      ctx.fillRect(x, y + 3, w, h);
      const g = ctx.createLinearGradient(0, y + 3, 0, y + 3 + h);
      g.addColorStop(0, "rgba(255,240,225,0.25)");
      g.addColorStop(1, "rgba(86,48,38,0.18)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y + 3, w, h);
      if (rng() > 0.6) {
        ctx.fillStyle = "rgba(98, 56, 44, 0.16)";
        ctx.fillRect(x + rng() * w * 0.5, y + 5, w * 0.4, h);
      }
    }
  }
  grain(ctx, W, H, rng, 800, 0.1);
  return finish(c);
}

export function makeGlassTexture() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, "#9dcbe0");
  g.addColorStop(0.28, "#5e9abc");
  g.addColorStop(0.62, "#2c6487");
  g.addColorStop(1, "#153f5c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // reflected clouds
  ctx.save();
  ctx.filter = "blur(7px)";
  const cloud = ctx.createRadialGradient(150, 62, 4, 150, 62, 70);
  cloud.addColorStop(0, "rgba(238, 249, 255, 0.65)");
  cloud.addColorStop(0.55, "rgba(220, 240, 250, 0.24)");
  cloud.addColorStop(1, "rgba(220, 240, 250, 0)");
  ctx.fillStyle = cloud;
  ctx.fillRect(60, 0, 200, 150);
  ctx.restore();

  // diagonal reflection slashes
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.rotate(-0.62);
  const slash = ctx.createLinearGradient(-120, 0, 120, 0);
  slash.addColorStop(0, "rgba(255,255,255,0)");
  slash.addColorStop(0.3, "rgba(255,255,255,0.16)");
  slash.addColorStop(0.42, "rgba(255,255,255,0.05)");
  slash.addColorStop(0.65, "rgba(255,255,255,0.11)");
  slash.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = slash;
  ctx.fillRect(-260, -180, 520, 360);
  ctx.restore();

  // interior vignette
  const v = ctx.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, "rgba(6, 22, 38, 0.22)");
  v.addColorStop(0.25, "rgba(6, 22, 38, 0)");
  v.addColorStop(1, "rgba(6, 22, 38, 0.3)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  return finish(c, { wrap: false });
}

// Emission map for windows at night: cosy lamplight behind curtains.
export function makeWarmWindowTexture() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 8, 128, 140, 190);
  g.addColorStop(0, "#fff6d8");
  g.addColorStop(0.35, "#ffd489");
  g.addColorStop(0.72, "#f5a14d");
  g.addColorStop(1, "#c76a2d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // curtain folds on both sides
  for (const side of [-1, 1]) {
    const baseX = side === -1 ? 0 : W;
    for (let i = 0; i < 5; i++) {
      const w = 13 - i * 1.2;
      ctx.fillStyle = `rgba(168, 82, 34, ${0.3 - i * 0.035})`;
      ctx.beginPath();
      ctx.moveTo(baseX, 0);
      ctx.lineTo(baseX - side * (38 + i * 7), 0);
      ctx.quadraticCurveTo(baseX - side * (28 + i * 8), H * 0.55, baseX - side * (12 + i * 5), H);
      ctx.lineTo(baseX, H);
      ctx.closePath();
      ctx.fill();
    }
  }
  // little warm lamp glow
  const lamp = ctx.createRadialGradient(128, 110, 2, 128, 110, 54);
  lamp.addColorStop(0, "rgba(255,255,240,0.95)");
  lamp.addColorStop(0.45, "rgba(255,230,170,0.4)");
  lamp.addColorStop(1, "rgba(255,220,150,0)");
  ctx.fillStyle = lamp;
  ctx.fillRect(50, 40, 160, 150);
  // silhouettes of a shelf and a plant
  ctx.fillStyle = "rgba(96, 48, 24, 0.32)";
  ctx.fillRect(36, 192, 184, 5);
  ctx.fillStyle = "rgba(96, 48, 24, 0.42)";
  ctx.beginPath();
  ctx.ellipse(106, 180, 13, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(96, 168, 4, 16);
  ctx.fillRect(112, 170, 4, 14);
  return finish(c, { wrap: false });
}

export function makeShutterTexture() {
  const W = 128;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#245d8b";
  ctx.fillRect(0, 0, W, H);
  const border = 10;
  ctx.fillStyle = "#3271a3";
  ctx.fillRect(border, border, W - border * 2, H - border * 2);
  const slatH = 13;
  for (let y = border; y < H - border; y += slatH) {
    const h = Math.min(slatH - 2, H - border - y);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#4a8cbb");
    g.addColorStop(0.35, "#3577a8");
    g.addColorStop(0.85, "#21567f");
    g.addColorStop(1, "#163f61");
    ctx.fillStyle = g;
    ctx.fillRect(border + 5, y, W - border * 2 - 10, h);
    ctx.fillStyle = "rgba(8, 28, 46, 0.45)";
    ctx.fillRect(border + 5, y + h - 1.5, W - border * 2 - 10, 2);
  }
  // outer highlight
  ctx.strokeStyle = "rgba(171, 217, 244, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(border - 1, border - 1, W - border * 2 + 2, H - border * 2 + 2);
  return finish(c, { wrap: false });
}

export function makeBarkTexture() {
  const W = 256;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(301);
  ctx.fillStyle = "#8b7055";
  ctx.fillRect(0, 0, W, H);
  // long vertical fibres
  for (let i = 0; i < 130; i++) {
    const x = rng() * W;
    ctx.strokeStyle = rng() > 0.5 ? `rgba(55, 38, 24, ${0.08 + rng() * 0.16})` : `rgba(210, 186, 150, ${0.06 + rng() * 0.12})`;
    ctx.lineWidth = 1 + rng() * 3;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    let xx = x;
    for (let y = 0; y <= H; y += 24) {
      xx += (rng() - 0.5) * 5;
      ctx.lineTo(xx, y);
    }
    ctx.stroke();
  }
  // ring scars
  for (let y = 14; y < H; y += 26 + rng() * 10) {
    const tilt = (rng() - 0.5) * 14;
    ctx.strokeStyle = `rgba(52, 36, 22, ${0.35 + rng() * 0.25})`;
    ctx.lineWidth = 4 + rng() * 3;
    ctx.beginPath();
    ctx.moveTo(-4, y);
    ctx.quadraticCurveTo(W / 2, y + tilt, W + 4, y + tilt * 0.3);
    ctx.stroke();
    ctx.strokeStyle = "rgba(214, 190, 154, 0.34)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, y + 5);
    ctx.quadraticCurveTo(W / 2, y + 5 + tilt, W + 4, y + 5 + tilt * 0.3);
    ctx.stroke();
  }
  for (let i = 0; i < 10; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 12 + rng() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(44, 40, 28, 0.22)");
    g.addColorStop(1, "rgba(44, 40, 28, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finish(c);
}

// Feathery palm frond, base at U=0, tip at U=1. Transparent background.
export function makeFrondTexture() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(555);
  const cy = H / 2;

  const N = 42;
  for (let side of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const u = (i + 0.35) / N;
      const x0 = 8 + u * 492;
      const env = Math.pow(Math.sin(Math.PI * clamp(u * 0.93 + 0.055, 0, 1)), 0.55);
      const len = 10 + 100 * env * (0.86 + rng() * 0.25);
      const sweep = 16 + 34 * u + rng() * 8;
      const x1 = Math.min(510, x0 + sweep);
      const y1 = cy + side * (len - 2 + rng() * 5);
      const xm = x0 + sweep * 0.48;
      const ym = cy + side * (len * 0.6);
      const nx = 3.2 + 3.8 * env;
      const g = ctx.createLinearGradient(x0, cy, x1, y1);
      const hue = 86 + rng() * 18;
      const sat = 40 + rng() * 18;
      const l0 = 24 + rng() * 6;
      const l1 = 38 + rng() * 10;
      g.addColorStop(0, `hsl(${hue - 5}, ${sat}%, ${l0}%)`);
      g.addColorStop(0.6, `hsl(${hue}, ${sat}%, ${l1}%)`);
      g.addColorStop(1, `hsl(${hue + 6}, ${sat}%, ${l1 + 6}%)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0 - 2, cy);
      ctx.quadraticCurveTo(xm - nx, ym + side * 2, x1, y1);
      ctx.quadraticCurveTo(xm + nx, ym - side * 2, x0 + 4, cy + side * 1.5);
      ctx.closePath();
      ctx.fill();
      // midrib highlight
      ctx.strokeStyle = `rgba(210, 228, 146, ${0.18 + rng() * 0.15})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, cy + side * 1.5);
      ctx.quadraticCurveTo(xm, ym, x1 - 2, y1);
      ctx.stroke();
    }
  }

  // central rachis
  const rg = ctx.createLinearGradient(0, 0, W, 0);
  rg.addColorStop(0, "#697a33");
  rg.addColorStop(0.55, "#8b9c47");
  rg.addColorStop(1, "#a4b257");
  ctx.strokeStyle = rg;
  ctx.lineCap = "round";
  for (let x = 2; x < 506; x += 5) {
    const t = x / 512;
    ctx.lineWidth = 9 * (1 - t) + 1.2;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + 5.5, cy);
    ctx.stroke();
  }
  return finish(c, { wrap: false, anisotropy: 4 });
}

export function makeSignTexture() {
  const W = 1024;
  const H = 680;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(888);
  ctx.clearRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.145);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  const drawWord = (word, x, y, maxWidth, size) => {
    ctx.font = `400 ${size}px Bangers, "Arial Black", Impact, sans-serif`;
    const w = ctx.measureText(word).width;
    const scale = Math.min(1, maxWidth / w);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, 1);
    ctx.lineWidth = 9;
    ctx.strokeStyle = "rgba(112, 12, 22, 0.92)";
    ctx.strokeText(word, 0, 0);
    ctx.fillStyle = "#a81624";
    ctx.fillText(word, 0, 0);
    // subtle lighter inner highlight on the top-left
    ctx.globalCompositeOperation = "source-atop";
    const hg = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.42);
    hg.addColorStop(0, "rgba(255, 150, 140, 0.22)");
    hg.addColorStop(0.45, "rgba(255, 150, 140, 0)");
    ctx.fillStyle = hg;
    ctx.fillRect(-w / 2, -size * 0.5, w, size);
    ctx.restore();
  };

  drawWord("KAME", -44, -108, 600, 238);
  drawWord("HOUSE", 26, 106, 790, 228);

  // little painted underline
  ctx.strokeStyle = "rgba(155, 22, 34, 0.85)";
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-170, 222);
  ctx.quadraticCurveTo(40, 250, 240, 214);
  ctx.stroke();

  // let the pink siding peek through chipped paint
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 520; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const w = 1 + rng() * 9;
    const h = 1 + rng() * 2.6;
    ctx.fillStyle = `rgba(0,0,0,${0.25 + rng() * 0.55})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalCompositeOperation = "source-over";
  return finish(c, { wrap: false });
}

export function makeCloudTexture() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(2024);
  ctx.clearRect(0, 0, W, H);

  // A billowing cumulus: puffy lobes along an arch with a flatter base.
  for (let i = 0; i < 86; i++) {
    const t = clamp((rng() + rng() + rng() - 1.5) / 1.2, -1, 1);
    const arch = Math.pow(Math.cos(t * Math.PI * 0.5), 0.75);
    const x = W / 2 + t * 182 + (rng() - 0.5) * 22;
    const baseY = 170 - arch * 36;
    const y = baseY - rng() * 76 * arch + (rng() - 0.5) * 22;
    const r = (15 + rng() * 33) * (0.55 + arch * 0.7);
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.96)");
    g.addColorStop(0.56, "rgba(255,255,255,0.84)");
    g.addColorStop(0.82, "rgba(255,255,255,0.36)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // flatten & soften the underside
  ctx.globalCompositeOperation = "destination-out";
  const erase = ctx.createLinearGradient(0, 170, 0, 222);
  erase.addColorStop(0, "rgba(0,0,0,0)");
  erase.addColorStop(0.55, "rgba(0,0,0,0.45)");
  erase.addColorStop(1, "rgba(0,0,0,0.95)");
  ctx.fillStyle = erase;
  ctx.fillRect(0, 170, W, 86);

  // subtle cool shading on the underside + bright sunlit crowns
  ctx.globalCompositeOperation = "source-atop";
  const shade = ctx.createLinearGradient(0, 90, 0, 200);
  shade.addColorStop(0, "rgba(255,255,255,0)");
  shade.addColorStop(0.65, "rgba(150, 170, 202, 0.08)");
  shade.addColorStop(1, "rgba(118, 140, 176, 0.2)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 20; i++) {
    const x = 115 + rng() * 280;
    const y = 72 + rng() * 46;
    const r = 20 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.34)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = "source-over";
  return finish(c, { wrap: false });
}

export function makeTerrainDetailTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  const rng = mulberry32(606);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // tileable noise via 4-corner blend
      const fx = x / S;
      const fy = y / S;
      const n = (fbm(fx * 8, fy * 8, 2) * 0.7 + fbm(fx * 24 + 5, fy * 24 - 3, 1) * 0.3) - 0.5;
      const grainV = (rng() - 0.5) * 16;
      const v = clamp(236 + n * 34 + grainV, 198, 255);
      const idx = (y * S + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v * 0.985;
      img.data[idx + 2] = v * 0.955;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(c);
}

export function makeTowelTexture() {
  const W = 256;
  const H = 384;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const bands = ["#f6ead3", "#ef6a55", "#f6ead3", "#1f8d97", "#f6ead3", "#f2b04a", "#f6ead3"];
  const bh = H / bands.length;
  bands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * bh, W, bh + 1);
  });
  // woven texture
  const rng = mulberry32(17);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + rng() * 0.06})`;
    ctx.fillRect(rng() * W, rng() * H, 1 + rng() * 3, 1);
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = "rgba(0,0,0,0.06)";
    ctx.fillRect(0, (i / 5) * H, W, 3);
  }
  return finish(c, { wrap: false });
}

export function makeFlagTexture() {
  const W = 384;
  const H = 224;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#f47c35");
  g.addColorStop(0.5, "#ee622b");
  g.addColorStop(1, "#da4d22");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // cream disc
  ctx.fillStyle = "#fff2dc";
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 78, 0, Math.PI * 2);
  ctx.fill();
  // shell dome
  ctx.fillStyle = "#c92f3b";
  ctx.beginPath();
  ctx.ellipse(W / 2, H / 2 + 4, 48, 37, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff2dc";
  ctx.lineWidth = 5;
  const cx = W / 2;
  const cy = H / 2 + 4;
  ctx.beginPath();
  ctx.moveTo(cx - 20, cy - 24);
  ctx.lineTo(cx, cy - 8);
  ctx.lineTo(cx + 20, cy - 24);
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx, cy + 37);
  ctx.moveTo(cx - 44, cy + 2);
  ctx.lineTo(cx - 20, cy + 8);
  ctx.lineTo(cx - 10, cy + 30);
  ctx.moveTo(cx + 44, cy + 2);
  ctx.lineTo(cx + 20, cy + 8);
  ctx.lineTo(cx + 10, cy + 30);
  ctx.stroke();

  // cloth shading folds
  const sh = ctx.createLinearGradient(0, 0, W, 0);
  sh.addColorStop(0, "rgba(80,20,5,0.28)");
  sh.addColorStop(0.2, "rgba(255,255,255,0.08)");
  sh.addColorStop(0.5, "rgba(80,20,5,0.1)");
  sh.addColorStop(0.8, "rgba(255,255,255,0.06)");
  sh.addColorStop(1, "rgba(80,20,5,0.22)");
  ctx.fillStyle = sh;
  ctx.fillRect(0, 0, W, H);
  return finish(c, { wrap: false });
}

export function makeTurtleShellTexture() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rng = mulberry32(49);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#617f45");
  g.addColorStop(0.5, "#4d6a38");
  g.addColorStop(1, "#3b532c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // hexagonal-ish scutes
  const size = 34;
  const dx = size * 1.5;
  const dy = size * Math.sqrt(3);
  for (let row = -1; row < 7; row++) {
    for (let col = -1; col < 6; col++) {
      const cx = col * dx + (row % 2 ? dx / 2 : 0);
      const cy = row * dy * 0.5 + 12;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const px = cx + Math.cos(a) * size * 0.86;
        const py = cy + Math.sin(a) * size * 0.86;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const shade = 0.86 + rng() * 0.24;
      ctx.fillStyle = `rgba(${Math.round(108 * shade)}, ${Math.round(134 * shade)}, ${Math.round(76 * shade)}, 0.78)`;
      ctx.fill();
      ctx.strokeStyle = "rgba(34, 50, 26, 0.85)";
      ctx.lineWidth = 6;
      ctx.stroke();
      // growth ring
      ctx.strokeStyle = "rgba(170, 190, 120, 0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  grain(ctx, W, H, rng, 160, 0.12);
  return finish(c);
}

// Radial soft foam ring used around the turtle and dock posts.
export function makeFoamRingTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, S, S);
  const rng = mulberry32(404);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + rng() * 0.1;
    const r = 92 + (rng() - 0.5) * 20;
    const x = S / 2 + Math.cos(a) * r;
    const y = S / 2 + Math.sin(a) * r * 0.92;
    const rad = 8 + rng() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,255,${0.3 + rng() * 0.25})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // soft center haze
  const cg = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, 100);
  cg.addColorStop(0, "rgba(255,255,255,0.06)");
  cg.addColorStop(0.78, "rgba(255,255,255,0.11)");
  cg.addColorStop(0.95, "rgba(255,255,255,0.02)");
  cg.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, S, S);
  return finish(c, { wrap: false });
}

export function makeShadowBlobTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.55, "rgba(0,0,0,0.24)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finish(c, { wrap: false });
}
