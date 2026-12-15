// Shared math, island shape and procedural-noise helpers.

export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function angleDelta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, y, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// ── Turtle Island layout ──────────────────────────────────────────────

export const ISLAND = {
  rx: 11.4,
  rz: 8.6,
  plateau: 1.38,
  dockAngle: 0.78,
  pad: { x: -0.7, z: 0.1, rx: 5.25, rz: 4.85 },
};

export const HOUSE = {
  x: -0.9,
  z: -1.0,
  w: 7.0,
  d: 5.4,
  wallH: 3.0,
  gableH: 3.0,
  baseH: 0.34,
  porchX: 0.65,
};

// A gentle sandy tongue reaches out in the dock's direction.
export function islandEdge(theta) {
  let e =
    1.0 +
    0.05 * Math.sin(3 * theta + 0.6) +
    0.03 * Math.sin(5 * theta + 2.0) +
    0.018 * Math.sin(8 * theta + 0.3);
  const d = angleDelta(theta, ISLAND.dockAngle);
  e += 0.1 * Math.exp(-(d * d) / (0.34 * 0.34));
  return e;
}

export function islandQ(x, z) {
  const ix = x / ISLAND.rx;
  const iz = z / ISLAND.rz;
  const theta = Math.atan2(iz, ix);
  return Math.hypot(ix, iz) / islandEdge(theta);
}

export function islandTheta(x, z) {
  return Math.atan2(z / ISLAND.rz, x / ISLAND.rx);
}

export function padDistance(x, z) {
  return Math.hypot((x - ISLAND.pad.x) / ISLAND.pad.rx, (z - ISLAND.pad.z) / ISLAND.pad.rz);
}

export function terrainHeight(x, z) {
  const q = islandQ(x, z);
  const p = ISLAND.plateau;

  let h = p * (1 - smoothstep(0.56, 0.985, q));
  const topMask = 1 - smoothstep(0.64, 0.95, q);
  h +=
    topMask *
    (0.055 * Math.sin(x * 0.55 + 1.3) * Math.cos(z * 0.47 - 0.6) +
      0.032 * Math.sin(x * 0.9 + z * 0.75 + 0.2));

  if (q < 0.97) {
    const padD = padDistance(x, z);
    const flat = 1 - smoothstep(0.86, 1.1, padD);
    h = lerp(h, p, flat);
  }

  if (q > 0.985) {
    h = -2.5 * smoothstep(0.985, 1.3, q) - 3.2 * smoothstep(1.3, 2.2, q);
  }
  return h;
}

// Trails from the porch steps across the sand down to the dock.
export const PATH_POINTS = [
  [-0.25, 4.18],
  [0.55, 4.98],
  [2.3, 5.42],
  [4.4, 5.12],
  [6.4, 4.45],
  [8.0, 4.1],
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 === 0 ? 0 : ((px - ax) * dx + (pz - az) * dz) / l2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function distanceToPath(x, z) {
  let best = Infinity;
  for (let i = 0; i < PATH_POINTS.length - 1; i++) {
    const a = PATH_POINTS[i];
    const b = PATH_POINTS[i + 1];
    best = Math.min(best, distToSegment(x, z, a[0], a[1], b[0], b[1]));
  }
  return best;
}

export function pointOnPath(t) {
  // t in 0..1 along the polyline, roughly arc-length weighted.
  const pts = PATH_POINTS;
  const lens = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lens.push(l);
    total += l;
  }
  let target = clamp(t) * total;
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i] || i === lens.length - 1) {
      const u = clamp(target / lens[i]);
      return {
        x: lerp(pts[i][0], pts[i + 1][0], u),
        z: lerp(pts[i][1], pts[i + 1][1], u),
        angle: Math.atan2(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]),
      };
    }
    target -= lens[i];
  }
  return { x: pts[0][0], z: pts[0][1], angle: 0 };
}

// Combined grass coverage 0..1, used for colouring and scattering.
export function grassWeight(x, z, h = terrainHeight(x, z)) {
  const n1 = fbm(x * 0.32 + 11.3, z * 0.32 - 4.1, 3);
  const n2 = fbm(x * 1.05 - 3.7, z * 1.05 + 8.2, 2);
  let g = smoothstep(0.46, 0.74, h + (n1 - 0.5) * 0.34);
  const padD = padDistance(x, z) + (n2 - 0.5) * 0.16;
  const pad = 1 - smoothstep(0.78, 1.0, padD);
  const pathD = distanceToPath(x, z) + (n2 - 0.5) * 0.28;
  const path = 1 - smoothstep(0.44, 0.95, pathD);
  g *= 1 - pad;
  g *= 1 - path * 0.9;
  // keep a little greenery on scattered slope patches
  return clamp(g, 0, 1);
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}
