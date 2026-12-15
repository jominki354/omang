import * as THREE from "three";
import { HOUSE, ISLAND, mulberry32, terrainHeight } from "./utils.js";

function cloneTex(tex, rx = 1, ry = 1, rot = 0) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(rx, ry);
  if (rot) {
    t.center.set(0.5, 0.5);
    t.rotation = rot;
  }
  return t;
}

function addBox(parent, mat, w, h, d, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, mat, rTop, rBottom, h, seg, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

function remapGableUV(geo) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / 2.0 + 0.5, pos.getY(i) / 1.25);
  }
  uv.needsUpdate = true;
}

function makeAddressTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f7ecd7";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#285b84";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = "#27435c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 44px Manrope, "Segoe UI", Arial, sans-serif';
  ctx.fillText("NBI 8250012 B", 256, 58);
  ctx.font = '700 18px Manrope, "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = "#b03b44";
  ctx.fillText("TURTLE ISLAND", 256, 101);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildHouse(tex) {
  const root = new THREE.Group();
  root.name = "KameHouse";
  root.position.set(HOUSE.x, ISLAND.plateau, HOUSE.z);

  const W = HOUSE.w;
  const D = HOUSE.d;
  const F = HOUSE.baseH;
  const WALL_H = HOUSE.wallH;
  const GABLE_H = HOUSE.gableH;
  const WALL_TOP = F + WALL_H;
  const PEAK = WALL_TOP + GABLE_H;
  const SLOPE = GABLE_H / (W / 2);
  const PORCH_X = HOUSE.porchX;
  const DECKS = 0.3; // porch deck top
  const glowMats = [];

  // ── materials ─────────────────────────────────────────────────────
  const pinkMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.clapboard, 3.5, 2.4),
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.45,
  });
  const gableMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.clapboard, 1, 1),
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.45,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: "#f8f1e2", roughness: 0.6, metalness: 0, envMapIntensity: 0.5 });
  const trimShadeMat = new THREE.MeshStandardMaterial({ color: "#e9dfcc", roughness: 0.7 });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.terrainDetail, 4, 1.6),
    color: "#bdb09c",
    roughness: 0.92,
  });
  const roofMainMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.roofMain, 1.65, 3.0),
    roughness: 0.84,
    envMapIntensity: 0.4,
  });
  const roofSmallMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.roofMain, 0.5, 0.82),
    roughness: 0.84,
    envMapIntensity: 0.4,
  });
  const roofWingMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.roofMain, 0.62, 1.25),
    roughness: 0.84,
    envMapIntensity: 0.4,
  });
  const roofPorchMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.roof, 2.35, 0.95),
    roughness: 0.84,
    envMapIntensity: 0.4,
  });
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: "#7a151d", roughness: 0.8 });
  const deckMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.walkway, 1.25, 1.15),
    roughness: 0.74,
    envMapIntensity: 0.4,
  });
  const deckSmallMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.walkway, 0.55, 0.62),
    roughness: 0.74,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.brick, 0.7, 1.25),
    roughness: 0.88,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.shutter, 1, 1),
    roughness: 0.58,
    envMapIntensity: 0.5,
  });
  const blueMat = new THREE.MeshStandardMaterial({ color: "#2c6797", roughness: 0.52, envMapIntensity: 0.6 });
  const blueLightMat = new THREE.MeshStandardMaterial({ color: "#3c7db0", roughness: 0.5 });
  const blueDarkMat = new THREE.MeshStandardMaterial({ color: "#23557f", roughness: 0.55 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#242a2e", roughness: 0.45, metalness: 0.65 });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#d5a64c", roughness: 0.26, metalness: 0.86, envMapIntensity: 1.4 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: "#c26a48", roughness: 0.86 });
  const soilMat = new THREE.MeshStandardMaterial({ color: "#4b3525", roughness: 0.95 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: "#3e7039", roughness: 0.72 }),
    new THREE.MeshStandardMaterial({ color: "#588c45", roughness: 0.72 }),
    new THREE.MeshStandardMaterial({ color: "#2f5c35", roughness: 0.78 }),
  ];
  const potFlowerMats = [
    new THREE.MeshStandardMaterial({ color: "#ff8ea7", roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: "#ffd05e", roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: "#fff0e0", roughness: 0.6 }),
  ];

  const glassMat = new THREE.MeshStandardMaterial({
    map: cloneTex(tex.glass, 1, 1),
    emissiveMap: cloneTex(tex.warmWindow, 1, 1),
    emissive: new THREE.Color("#ffe2b3"),
    emissiveIntensity: 0,
    color: "#ffffff",
    roughness: 0.16,
    metalness: 0.2,
    envMapIntensity: 1.05,
  });
  glowMats.push({ material: glassMat, day: 0.0, night: 1.3 });

  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: "#ffe7bd",
    emissive: new THREE.Color("#ffb65e"),
    emissiveIntensity: 0.12,
    roughness: 0.35,
  });
  glowMats.push({ material: lanternGlassMat, day: 0.12, night: 4.2 });

  // ── shared builders ───────────────────────────────────────────────
  function makeWindow({ w = 1.2, h = 1.35, panesX = 2, panesY = 2, shutters = true, flowerBox = false, seed = 1 }) {
    const g = new THREE.Group();
    const ft = 0.11;
    const depth = 0.14;
    const innerW = w - ft * 2;
    const innerH = h - ft * 2;

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), glassMat);
    glass.position.z = 0.022;
    glass.castShadow = false;
    glass.receiveShadow = false;
    g.add(glass);

    addBox(g, trimMat, ft, h, depth, -w / 2 + ft / 2, 0, 0.045);
    addBox(g, trimMat, ft, h, depth, w / 2 - ft / 2, 0, 0.045);
    addBox(g, trimMat, innerW, ft, depth, 0, h / 2 - ft / 2, 0.045);
    addBox(g, trimMat, innerW, ft, depth, 0, -h / 2 + ft / 2, 0.045);

    for (let i = 1; i < panesX; i++) {
      addBox(g, trimMat, 0.045, innerH, 0.075, -innerW / 2 + (i * innerW) / panesX, 0, 0.068);
    }
    for (let j = 1; j < panesY; j++) {
      addBox(g, trimMat, innerW, 0.045, 0.075, 0, -innerH / 2 + (j * innerH) / panesY, 0.068);
    }

    addBox(g, trimMat, w + 0.24, 0.085, 0.25, 0, -h / 2 - 0.04, 0.1);
    addBox(g, trimMat, w + 0.06, 0.08, 0.07, 0, -h / 2 - 0.12, 0.05);
    addBox(g, trimMat, w + 0.18, 0.085, 0.1, 0, h / 2 + 0.04, 0.07);

    if (shutters) {
      const sw = Math.min(0.4, w * 0.34);
      for (const side of [-1, 1]) {
        const sh = addBox(g, shutterMat, sw, h + 0.04, 0.065, side * (w / 2 + 0.07 + sw / 2), 0, 0.032);
        sh.castShadow = true;
      }
    }

    if (flowerBox) {
      const bx = innerW + 0.16;
      addBox(g, trimMat, bx, 0.17, 0.24, 0, -h / 2 - 0.23, 0.2);
      addBox(g, soilMat, bx - 0.08, 0.04, 0.18, 0, -h / 2 - 0.14, 0.2);
      const rng = mulberry32(seed * 977 + 11);
      const count = 7;
      for (let i = 0; i < count; i++) {
        const fx = -bx / 2 + 0.14 + (i / (count - 1)) * (bx - 0.28) + (rng() - 0.5) * 0.05;
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), leafMats[i % leafMats.length]);
        leaf.position.set(fx, -h / 2 - 0.06 + rng() * 0.07, 0.2 + (rng() - 0.5) * 0.07);
        leaf.scale.set(1.15, 0.85 + rng() * 0.4, 1.05);
        leaf.castShadow = false;
        leaf.receiveShadow = true;
        g.add(leaf);
        if (i % 2 === 0) {
          const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 0), potFlowerMats[Math.floor(rng() * potFlowerMats.length)]);
          fl.position.set(fx + (rng() - 0.5) * 0.08, -h / 2 + 0.03 + rng() * 0.07, 0.25 + (rng() - 0.5) * 0.05);
          fl.castShadow = false;
          g.add(fl);
        }
      }
    }
    return g;
  }

  function makeDoor({ w = 0.98, h = 2.16, withGlass = true } = {}) {
    const g = new THREE.Group();
    // frame
    addBox(g, trimMat, 0.115, h + 0.26, 0.16, -(w / 2 + 0.058), 0.07, 0.05);
    addBox(g, trimMat, 0.115, h + 0.26, 0.16, w / 2 + 0.058, 0.07, 0.05);
    addBox(g, trimMat, w + 0.36, 0.14, 0.18, 0, h / 2 + 0.105, 0.055);
    addBox(g, trimMat, w + 0.2, 0.075, 0.24, 0, -h / 2 - 0.02, 0.09);

    // slab
    addBox(g, blueMat, w, h, 0.075, 0, 0, 0.03);

    // raised panels
    for (const sx of [-1, 1]) {
      for (const cy of [0.09, -0.54]) {
        addBox(g, blueLightMat, 0.34, 0.44, 0.022, sx * 0.215, cy, 0.077);
        addBox(g, blueDarkMat, 0.275, 0.375, 0.026, sx * 0.215, cy, 0.083);
      }
    }

    if (withGlass) {
      const py = h / 2 - 0.48;
      const porthole = new THREE.Mesh(new THREE.CircleGeometry(0.165, 28), glassMat);
      porthole.position.set(0, py, 0.076);
      porthole.castShadow = false;
      g.add(porthole);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.036, 10, 30), trimMat);
      ring.position.set(0, py, 0.088);
      ring.castShadow = true;
      g.add(ring);
      addBox(g, trimMat, 0.032, 0.34, 0.03, 0, py, 0.097);
      addBox(g, trimMat, 0.34, 0.032, 0.03, 0, py, 0.097);
    }

    // brass hardware
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), brassMat);
    knob.position.set(w / 2 - 0.13, 0.03, 0.118);
    knob.castShadow = true;
    g.add(knob);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.02, 14), brassMat);
    plate.rotation.x = Math.PI / 2;
    plate.position.set(w / 2 - 0.13, 0.03, 0.07);
    g.add(plate);

    return g;
  }

  function makePottedPlant(scale = 1, seed = 1) {
    const rng = mulberry32(seed * 613 + 5);
    const g = new THREE.Group();
    addCyl(g, terracottaMat, 0.25, 0.175, 0.34, 16, 0, 0.17, 0);
    addCyl(g, terracottaMat, 0.275, 0.26, 0.075, 16, 0, 0.345, 0);
    addCyl(g, soilMat, 0.215, 0.215, 0.03, 14, 0, 0.375, 0);
    const leafGeo = new THREE.SphereGeometry(1, 8, 6);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.5;
      const tilt = 0.5 + rng() * 0.45;
      const len = 0.32 + rng() * 0.13;
      const leaf = new THREE.Mesh(leafGeo, leafMats[Math.floor(rng() * leafMats.length)]);
      leaf.scale.set(0.085, len, 0.034);
      leaf.position.set(Math.sin(a) * 0.19, 0.69 + rng() * 0.08, Math.cos(a) * 0.19);
      leaf.rotation.set(tilt, a, (rng() - 0.5) * 0.3, "YXZ");
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      g.add(leaf);
    }
    // a couple of taller central leaves
    for (let i = 0; i < 3; i++) {
      const a = rng() * Math.PI * 2;
      const leaf = new THREE.Mesh(leafGeo, leafMats[1]);
      leaf.scale.set(0.075, 0.36 + rng() * 0.1, 0.03);
      leaf.position.set(Math.sin(a) * 0.06, 0.82, Math.cos(a) * 0.06);
      leaf.rotation.set(0.18 + rng() * 0.2, a, 0, "YXZ");
      leaf.castShadow = true;
      g.add(leaf);
    }
    // blossoms
    for (let i = 0; i < 5; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.14 + rng() * 0.12;
      const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 1), potFlowerMats[Math.floor(rng() * potFlowerMats.length)]);
      fl.position.set(Math.sin(a) * r, 0.78 + rng() * 0.22, Math.cos(a) * r);
      fl.castShadow = false;
      g.add(fl);
    }
    g.scale.setScalar(scale);
    return g;
  }

  // ── foundation + main walls ───────────────────────────────────────
  addBox(root, stoneMat, W + 0.26, F, D + 0.26, 0, F / 2, 0);
  addBox(root, pinkMat, W, WALL_H, D, 0, F + WALL_H / 2, 0);

  // corner boards
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(root, trimMat, 0.19, WALL_H + 0.02, 0.19, sx * (W / 2 - 0.015), F + WALL_H / 2, sz * (D / 2 - 0.015));
    }
  }
  // skirting trim
  addBox(root, trimMat, W + 0.1, 0.16, 0.085, 0, F + 0.08, D / 2 + 0.035);
  addBox(root, trimMat, W + 0.1, 0.16, 0.085, 0, F + 0.08, -D / 2 - 0.035);
  for (const sx of [-1, 1]) {
    addBox(root, trimMat, 0.085, 0.16, D + 0.1, sx * (W / 2 + 0.035), F + 0.08, 0);
  }

  // ── gables ────────────────────────────────────────────────────────
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-W / 2, WALL_TOP);
  gableShape.lineTo(W / 2, WALL_TOP);
  gableShape.lineTo(0, PEAK);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false, curveSegments: 1 });
  remapGableUV(gableGeo);
  const frontGable = new THREE.Mesh(gableGeo, gableMat);
  frontGable.position.z = D / 2 - 0.16;
  frontGable.castShadow = true;
  frontGable.receiveShadow = true;
  root.add(frontGable);
  const backGable = new THREE.Mesh(gableGeo, gableMat);
  backGable.position.z = -D / 2 - 0.02;
  backGable.castShadow = true;
  backGable.receiveShadow = true;
  root.add(backGable);

  // ── main roof ─────────────────────────────────────────────────────
  const ovX = 0.5;
  const ovZ = 0.45;
  const eaveX = W / 2 + ovX;
  const eaveY = PEAK - SLOPE * eaveX;
  const roofAngle = Math.atan2(PEAK - eaveY, eaveX);
  const slopeLen = Math.hypot(eaveX, PEAK - eaveY);
  const roofDepth = D + ovZ * 2;

  // right slope (+X)
  let nx = Math.sin(roofAngle);
  let ny = Math.cos(roofAngle);
  let midX = eaveX / 2;
  let midY = (PEAK + eaveY) / 2;
  const rightRoof = addBox(root, roofMainMat, slopeLen + 0.08, 0.14, roofDepth, midX + nx * 0.07, midY + ny * 0.07, 0, { rz: -roofAngle });
  rightRoof.name = "roofRight";
  addBox(root, roofMainMat, slopeLen + 0.08, 0.14, roofDepth, -(midX + nx * 0.07), midY + ny * 0.07, 0, { rz: roofAngle });
  // ridge cap
  addBox(root, roofDarkMat, 0.38, 0.12, roofDepth + 0.08, 0, PEAK + 0.115, 0);
  addBox(root, roofDarkMat, 0.2, 0.06, roofDepth + 0.12, 0, PEAK + 0.19, 0);

  // white bargeboards on front and back gables
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const bx = sx * (midX + nx * 0.04);
      const by = midY + ny * 0.04 - 0.085;
      addBox(root, trimMat, slopeLen + 0.1, 0.15, 0.095, bx, by, sz * (D / 2 + ovZ + 0.005), { rz: -sx * roofAngle });
    }
  }
  // eave fascias
  for (const sx of [-1, 1]) {
    addBox(root, trimMat, 0.09, 0.14, roofDepth + 0.06, sx * (eaveX + 0.015), eaveY - 0.015, 0);
  }

  // ── porch ─────────────────────────────────────────────────────────
  const deckW = 4.3;
  const deckDepth = 1.98;
  const deckZ = D / 2 + 0.055 + deckDepth / 2; // 3.69
  const deckFront = deckZ + deckDepth / 2; // 4.68
  addBox(root, deckMat, deckW, 0.16, deckDepth, PORCH_X, DECKS - 0.08, deckZ);
  // skirting under the deck
  addBox(root, trimShadeMat, deckW - 0.06, 0.15, 0.06, PORCH_X, 0.075, deckFront - 0.03);
  addBox(root, trimShadeMat, 0.06, 0.15, deckDepth - 0.05, PORCH_X - deckW / 2 + 0.03, 0.075, deckZ);
  addBox(root, trimShadeMat, 0.06, 0.15, deckDepth - 0.05, PORCH_X + deckW / 2 - 0.03, 0.075, deckZ);

  // steps
  const stepW = 1.72;
  addBox(root, deckSmallMat, stepW, 0.2, 0.38, PORCH_X, 0.1, deckFront + 0.19);
  addBox(root, deckSmallMat, stepW + 0.06, 0.2, 0.38, PORCH_X, 0.05, deckFront + 0.565);
  addBox(root, trimShadeMat, 0.08, 0.28, 0.8, PORCH_X - stepW / 2 - 0.04, 0.14, deckFront + 0.38);
  addBox(root, trimShadeMat, 0.08, 0.28, 0.8, PORCH_X + stepW / 2 + 0.04, 0.14, deckFront + 0.38);

  // posts, beams
  const postZ = deckFront - 0.24;
  const postX1 = PORCH_X - deckW / 2 + 0.18;
  const postX2 = PORCH_X + deckW / 2 - 0.18;
  for (const px of [postX1, postX2]) {
    addBox(root, trimMat, 0.15, 2.5, 0.15, px, DECKS + 1.25, postZ);
    addBox(root, trimMat, 0.22, 0.1, 0.22, px, DECKS + 0.05, postZ);
    addBox(root, trimMat, 0.22, 0.08, 0.22, px, 2.76, postZ);
  }
  const beamY = 2.69;
  addBox(root, trimMat, deckW + 0.12, 0.2, 0.16, PORCH_X, beamY, postZ);
  for (const px of [postX1, postX2]) {
    addBox(root, trimMat, 0.14, 0.18, postZ - D / 2, px, beamY, (D / 2 + postZ) / 2);
  }

  // railing helper
  function addRailing(axis, x, z, length, skipCenter) {
    const ranges = skipCenter
      ? [
          [-length / 2, -0.92],
          [0.92, length / 2],
        ]
      : [[-length / 2, length / 2]];
    for (const [a, b] of ranges) {
      const len = b - a;
      const center = (a + b) / 2;
      const yTop = 1.11;
      const yBot = 0.47;
      if (axis === "x") {
        addBox(root, trimMat, len, 0.075, 0.1, x + center, yTop, z);
        addBox(root, trimMat, len, 0.055, 0.07, x + center, yBot, z);
        const nb = Math.max(2, Math.round(len / 0.165));
        for (let i = 1; i < nb; i++) {
          const bx = x + center - len / 2 + (i * len) / nb;
          addBox(root, trimMat, 0.038, 0.6, 0.038, bx, 0.79, z);
        }
      } else {
        addBox(root, trimMat, 0.1, 0.075, len, x, yTop, z + center);
        addBox(root, trimMat, 0.07, 0.055, len, x, yBot, z + center);
        const nb = Math.max(2, Math.round(len / 0.165));
        for (let i = 1; i < nb; i++) {
          const bz = z + center - len / 2 + (i * len) / nb;
          addBox(root, trimMat, 0.038, 0.6, 0.038, x, 0.79, bz);
        }
      }
    }
  }
  // front railings split around the staircase
  addRailing("x", PORCH_X, postZ, postX2 - postX1, true);
  // side railings
  addRailing("z", postX1, (D / 2 + postZ) / 2, postZ - D / 2 - 0.03, false);
  addRailing("z", postX2, (D / 2 + postZ) / 2, postZ - D / 2 - 0.03, false);

  // porch lean-to roof
  const prWallY = 3.38;
  const prEaveY = 2.82;
  const prWallZ = D / 2 + 0.02;
  const prEaveZ = deckFront + 0.4;
  const prAngle = Math.atan2(prWallY - prEaveY, prEaveZ - prWallZ);
  const prLen = Math.hypot(prEaveZ - prWallZ, prWallY - prEaveY) + 0.18;
  const prMidY = (prWallY + prEaveY) / 2;
  const prMidZ = (prWallZ + prEaveZ) / 2;
  const prWidth = deckW + 0.62;
  const prNx = 0;
  const prNy = Math.cos(prAngle);
  const prNz = Math.sin(prAngle);
  addBox(root, roofPorchMat, prWidth, 0.12, prLen, PORCH_X, prMidY - 0.06 * prNy, prMidZ - 0.06 * prNz, { rx: prAngle });
  addBox(root, trimShadeMat, prWidth - 0.3, 0.03, prLen - 0.22, PORCH_X, prMidY - 0.15 * prNy, prMidZ - 0.15 * prNz, { rx: prAngle });
  addBox(root, trimMat, prWidth + 0.04, 0.14, 0.1, PORCH_X, prEaveY - 0.07, prEaveZ + 0.01);
  for (const sx of [-1, 1]) {
    addBox(root, trimMat, 0.075, 0.12, prLen - 0.05, PORCH_X + sx * (prWidth / 2 - 0.02), prMidY - 0.02, prMidZ, { rx: prAngle });
  }
  // diagonal braces from posts up to the beam
  for (const px of [postX1, postX2]) {
    const dir = px < PORCH_X ? 1 : -1;
    addBox(root, trimMat, 0.085, 0.62, 0.09, px + dir * 0.21, 2.43, postZ, { rz: -dir * 0.72 });
  }

  // front door
  const door = makeDoor({ w: 0.98, h: 2.16, withGlass: true });
  door.position.set(PORCH_X, F + 1.08 + 0.02, D / 2 + 0.025);
  root.add(door);

  // doormat
  addBox(root, new THREE.MeshStandardMaterial({ color: "#5f5042", roughness: 0.96 }), 0.95, 0.026, 0.5, PORCH_X, DECKS + 0.014, deckZ - 0.42);

  // address plaque
  const addressMat = new THREE.MeshStandardMaterial({ map: makeAddressTexture(), roughness: 0.65 });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), addressMat);
  plaque.position.set(PORCH_X + 1.06, 2.2, D / 2 + 0.014);
  plaque.castShadow = false;
  root.add(plaque);

  // hanging porch lantern
  const lanternX = 1.62;
  const lanternZ = 3.28;
  addCyl(root, ironMat, 0.012, 0.012, 0.22, 6, lanternX, 2.97, lanternZ);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.1, 4), ironMat);
  cap.position.set(lanternX, 2.85, lanternZ);
  cap.rotation.y = Math.PI / 4;
  cap.castShadow = true;
  root.add(cap);
  addBox(root, lanternGlassMat, 0.135, 0.21, 0.135, lanternX, 2.7, lanternZ, { cast: false });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(root, ironMat, 0.024, 0.24, 0.024, lanternX + sx * 0.078, 2.7, lanternZ + sz * 0.078);
    }
  }
  addBox(root, ironMat, 0.2, 0.028, 0.2, lanternX, 2.575, lanternZ);
  addBox(root, ironMat, 0.16, 0.022, 0.16, lanternX, 2.81, lanternZ);

  // porch potted plants
  const potSpots = [
    [-1.05, DECKS, 3.12, 0.88, 1],
    [2.33, DECKS, 3.1, 0.8, 2],
    [-0.7, null, 5.08, 0.94, 3],
    [2.0, null, 5.08, 0.9, 4],
  ];
  for (const [px, py, pz, sc, seed] of potSpots) {
    const pot = makePottedPlant(sc, seed);
    let y = py;
    if (y === null) y = terrainHeight(HOUSE.x + px, HOUSE.z + pz) - ISLAND.plateau - 0.02;
    pot.position.set(px, y, pz);
    root.add(pot);
  }

  // ── front window + flower box ─────────────────────────────────────
  const frontWin = makeWindow({ w: 1.3, h: 1.38, panesX: 2, panesY: 2, shutters: true, flowerBox: true, seed: 1 });
  frontWin.position.set(-2.05, 2.06, D / 2 + 0.012);
  root.add(frontWin);

  // ── back wall: door, window, round gable vent ─────────────────────
  const backDoor = makeDoor({ w: 0.92, h: 2.08, withGlass: false });
  backDoor.position.set(-1.65, F + 1.04 + 0.02, -D / 2 - 0.015);
  backDoor.rotation.y = Math.PI;
  root.add(backDoor);
  addBox(root, deckSmallMat, 1.25, 0.15, 0.5, -1.65, 0.075, -D / 2 - 0.38);
  addBox(root, deckSmallMat, 1.12, 0.15, 0.36, -1.65, 0.195, -D / 2 - 0.33);

  const backWin = makeWindow({ w: 1.1, h: 1.3, panesX: 2, panesY: 2, shutters: true, flowerBox: false });
  backWin.position.set(1.62, 2.06, -D / 2 - 0.012);
  backWin.rotation.y = Math.PI;
  root.add(backWin);

  const backVent = new THREE.Group();
  const vRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.075, 10, 30), trimMat);
  vRing.castShadow = true;
  backVent.add(vRing);
  const vGlass = new THREE.Mesh(new THREE.CircleGeometry(0.31, 28), glassMat);
  vGlass.position.z = -0.006;
  vGlass.castShadow = false;
  backVent.add(vGlass);
  addBox(backVent, trimMat, 0.036, 0.62, 0.04, 0, 0, 0.012);
  addBox(backVent, trimMat, 0.62, 0.036, 0.04, 0, 0, 0.012);
  backVent.position.set(0, PEAK - 1.2, -D / 2 - 0.135);
  backVent.rotation.y = Math.PI;
  root.add(backVent);

  // ── left wall window ──────────────────────────────────────────────
  const leftWin = makeWindow({ w: 1.2, h: 1.36, panesX: 2, panesY: 2, shutters: true, flowerBox: true, seed: 2 });
  leftWin.position.set(-W / 2 - 0.012, 2.07, 0.95);
  leftWin.rotation.y = -Math.PI / 2;
  root.add(leftWin);

  // ── right (+X) wall: bay window & side windows ────────────────────
  // bay body
  addBox(root, trimMat, 0.5, 1.72, 2.15, 3.73, 2.04, 0.1);
  addBox(root, trimMat, 0.66, 0.22, 2.38, 3.76, 1.14, 0.1);
  addBox(root, trimMat, 0.58, 0.12, 2.28, 3.74, 2.88, 0.1);
  // bay mini roof
  const bayCap = addBox(root, roofSmallMat, 1.04, 0.09, 2.74, 3.86, 3.06, 0.1, { rz: -0.24 });
  bayCap.material = roofSmallMat;
  addBox(root, roofDarkMat, 0.12, 0.07, 2.76, 4.36, 2.94, 0.1, { rz: -0.24 });

  // bay glass: three front panes
  for (const bz of [-0.54, 0.1, 0.74]) {
    const win = makeWindow({ w: 0.52, h: 1.34, panesX: 1, panesY: 2, shutters: false });
    win.position.set(3.99, 2.05, bz);
    win.rotation.y = Math.PI / 2;
    root.add(win);
  }
  // bay glass: narrow side panes
  const baySideFront = makeWindow({ w: 0.34, h: 1.34, panesX: 1, panesY: 2, shutters: false });
  baySideFront.position.set(3.73, 2.05, 0.1 + 1.075 + 0.012);
  root.add(baySideFront);
  const baySideBack = makeWindow({ w: 0.34, h: 1.34, panesX: 1, panesY: 2, shutters: false });
  baySideBack.position.set(3.72, 2.05, 0.1 - 1.075 - 0.012);
  baySideBack.rotation.y = Math.PI;
  root.add(baySideBack);

  // side windows front & rear
  const sideWinFront = makeWindow({ w: 0.72, h: 1.3, panesX: 1, panesY: 2, shutters: true });
  sideWinFront.position.set(W / 2 + 0.012, 2.08, 1.98);
  sideWinFront.rotation.y = Math.PI / 2;
  root.add(sideWinFront);

  const sideWinRear = makeWindow({ w: 0.8, h: 1.2, panesX: 2, panesY: 2, shutters: true });
  sideWinRear.position.set(W / 2 + 0.012, 2.1, -1.9);
  sideWinRear.rotation.y = Math.PI / 2;
  root.add(sideWinRear);

  // ── dormer on the +X roof slope ───────────────────────────────────
  const dormer = new THREE.Group();
  const dormBottom = PEAK - SLOPE * 2.975 - 0.06;
  dormer.position.set(2.3, dormBottom + 0.725, 0.1);
  dormer.rotation.y = Math.PI / 2;
  root.add(dormer);

  // local frame: +Z becomes world +X, +X becomes world -Z
  addBox(dormer, pinkMat, 1.35, 1.45, 1.35, 0, 0, 0);
  addBox(dormer, trimMat, 0.1, 1.45, 0.1, -0.63, 0, 0.63);
  addBox(dormer, trimMat, 0.1, 1.45, 0.1, 0.63, 0, 0.63);
  addBox(dormer, trimMat, 1.4, 0.11, 0.11, 0, -0.67, 0.63);
  // gable face
  const dShape = new THREE.Shape();
  dShape.moveTo(-0.675, 0.725);
  dShape.lineTo(0.675, 0.725);
  dShape.lineTo(0, 1.275);
  dShape.closePath();
  const dGableGeo = new THREE.ExtrudeGeometry(dShape, { depth: 0.12, bevelEnabled: false });
  const dUv = dGableGeo.attributes.uv;
  for (let i = 0; i < dUv.count; i++) {
    dUv.setXY(i, dGableGeo.attributes.position.getX(i) / 2.0 + 0.5, dGableGeo.attributes.position.getY(i) / 1.25);
  }
  const dGable = new THREE.Mesh(dGableGeo, gableMat);
  dGable.position.z = 0.6;
  dGable.castShadow = true;
  dGable.receiveShadow = true;
  dormer.add(dGable);

  // dormer roof (ridge runs along local Z)
  const dAng = Math.atan2(0.55, 0.675);
  const dEaveX = 0.835;
  const dEaveY = 1.275 - Math.tan(dAng) * dEaveX;
  const dSlopeLen = Math.hypot(dEaveX, 1.275 - dEaveY);
  const dnx = Math.sin(dAng);
  const dny = Math.cos(dAng);
  const dMidX = dEaveX / 2;
  const dMidY = (1.275 + dEaveY) / 2;
  addBox(dormer, roofSmallMat, dSlopeLen + 0.05, 0.09, 1.64, dMidX + dnx * 0.045, dMidY + dny * 0.045, 0.19, { rz: -dAng });
  addBox(dormer, roofSmallMat, dSlopeLen + 0.05, 0.09, 1.64, -(dMidX + dnx * 0.045), dMidY + dny * 0.045, 0.19, { rz: dAng });
  addBox(dormer, roofDarkMat, 0.22, 0.07, 1.68, 0, 1.305, 0.19);
  // tiny trim under the dormer roof front
  addBox(dormer, trimMat, dSlopeLen - 0.05, 0.08, 0.075, dMidX, dMidY - 0.02, 0.995, { rz: -dAng });
  addBox(dormer, trimMat, dSlopeLen - 0.05, 0.08, 0.075, -dMidX, dMidY - 0.02, 0.995, { rz: dAng });

  // porthole window
  const dGlass = new THREE.Mesh(new THREE.CircleGeometry(0.28, 30), glassMat);
  dGlass.position.set(0, 0.02, 0.724);
  dGlass.castShadow = false;
  dormer.add(dGlass);
  const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.075, 12, 34), trimMat);
  dRing.position.set(0, 0.02, 0.735);
  dRing.castShadow = true;
  dormer.add(dRing);
  addBox(dormer, trimMat, 0.036, 0.56, 0.035, 0, 0.02, 0.745);
  addBox(dormer, trimMat, 0.56, 0.036, 0.035, 0, 0.02, 0.745);
  addBox(dormer, trimMat, 0.88, 0.07, 0.16, 0, -0.37, 0.715);

  // ── kitchen wing on the back-left ─────────────────────────────────
  const wing = new THREE.Group();
  root.add(wing);
  addBox(wing, stoneMat, 1.6, F, 2.25, -4.2, F / 2, -1.425);
  addBox(wing, pinkMat, 1.5, 1.95, 2.15, -4.2, F + 0.975, -1.425);
  // corner trims
  addBox(wing, trimMat, 0.13, 1.96, 0.13, -4.93, F + 0.975, -0.365);
  addBox(wing, trimMat, 0.13, 1.96, 0.13, -3.54, F + 0.975, -0.365);
  // shed roof rising toward the main house
  const wrAngle = 0.165;
  addBox(wing, roofWingMat, 2.04, 0.11, 2.66, -4.44, 2.218, -1.425, { rz: wrAngle });
  addBox(wing, roofDarkMat, 0.13, 0.1, 2.68, -3.46, 2.46, -1.425);
  addBox(wing, trimMat, 0.1, 0.14, 2.7, -5.42, 2.085, -1.425);
  // wing window, facing +Z
  const wingWin = makeWindow({ w: 0.74, h: 1.06, panesX: 2, panesY: 2, shutters: false });
  wingWin.position.set(-4.2, F + 1.17, -0.338);
  wing.add(wingWin);
  // wing side window, facing -X
  const wingSide = makeWindow({ w: 0.64, h: 0.95, panesX: 1, panesY: 2, shutters: false });
  wingSide.position.set(-4.962, F + 1.17, -1.42);
  wingSide.rotation.y = -Math.PI / 2;
  wing.add(wingSide);

  // ── chimney ───────────────────────────────────────────────────────
  const chimX = -0.45;
  const chimZ = -1.5;
  addBox(root, brickMat, 0.62, 1.52, 0.62, chimX, 6.46, chimZ);
  addBox(root, trimShadeMat, 0.8, 0.12, 0.8, chimX, 7.27, chimZ);
  addBox(root, trimShadeMat, 0.66, 0.09, 0.66, chimX, 7.365, chimZ);
  addCyl(root, terracottaMat, 0.155, 0.19, 0.42, 14, chimX, 7.58, chimZ);
  addCyl(root, terracottaMat, 0.2, 0.17, 0.08, 14, chimX, 7.8, chimZ);
  addCyl(root, new THREE.MeshStandardMaterial({ color: "#1d1612", roughness: 0.95 }), 0.118, 0.125, 0.05, 12, chimX, 7.835, chimZ);

  // ── gable sign ────────────────────────────────────────────────────
  const signMat = new THREE.MeshStandardMaterial({
    map: tex.sign,
    alphaTest: 0.18,
    roughness: 0.86,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 1.83), signMat);
  sign.position.set(0, 5.08, D / 2 + 0.042);
  sign.castShadow = false;
  sign.receiveShadow = false;
  root.add(sign);

  // ── wind-blown flag on the ridge ──────────────────────────────────
  const flagPoleX = 0.0;
  const flagPoleZ = 1.55;
  const poleH = 1.72;
  addCyl(root, trimMat, 0.035, 0.048, poleH, 10, flagPoleX, PEAK + poleH / 2, flagPoleZ);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), brassMat);
  finial.position.set(flagPoleX, PEAK + poleH + 0.05, flagPoleZ);
  finial.castShadow = true;
  root.add(finial);
  addCyl(root, ironMat, 0.085, 0.1, 0.09, 10, flagPoleX, PEAK + 0.5, flagPoleZ);

  const flagW = 1.02;
  const flagH = 0.58;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 16, 5);
  flagGeo.translate(flagW / 2, 0, 0);
  const flagBase = flagGeo.attributes.position.array.slice();
  const flagMat = new THREE.MeshStandardMaterial({
    map: tex.flag,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0,
  });
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(flagPoleX + 0.02, PEAK + 1.44, flagPoleZ);
  flag.rotation.y = 0.52;
  flag.castShadow = true;
  flag.receiveShadow = false;
  flag.userData.noBatch = true;
  root.add(flag);

  // ── downspout on the front-left corner ────────────────────────────
  addCyl(root, trimMat, 0.045, 0.045, 2.7, 10, -3.62, 1.75, D / 2 + 0.09);
  addCyl(root, trimMat, 0.045, 0.045, 0.34, 10, -3.45, 3.11, D / 2 + 0.09, { rz: Math.PI / 2 - 0.2 });
  for (const by of [0.75, 2.1]) addBox(root, ironMat, 0.13, 0.035, 0.035, -3.62, by, D / 2 + 0.12);

  // soft contact shadow under the house
  // (real shadows come from the sun; this just grounds the plinth)

  // ── lights metadata ───────────────────────────────────────────────
  const lights = [
    { pos: new THREE.Vector3(PORCH_X + 0.97, 2.72, 3.28), color: 0xffb45e, distance: 9, intensity: 7.5 },
    { pos: new THREE.Vector3(4.5, 2.15, 0.1), color: 0xffb45e, distance: 8, intensity: 3.2 },
    { pos: new THREE.Vector3(-2.05, 2.0, 3.25), color: 0xffb45e, distance: 8, intensity: 3.2 },
    { pos: new THREE.Vector3(-1.65, 2.0, -3.35), color: 0xffb45e, distance: 7, intensity: 2.4 },
  ].map((l) => ({ ...l, pos: l.pos.add(root.position) }));

  function update(time) {
    const pos = flagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = flagBase[i * 3];
      const by = flagBase[i * 3 + 1];
      const u = bx / flagW;
      const wave = Math.sin(bx * 6.2 - time * 5.4 + by * 2.4) * 0.075 * (0.15 + u);
      const wave2 = Math.sin(bx * 11.5 - time * 8.2 + by * 5.0) * 0.028 * u;
      const droop = -u * u * 0.12 + Math.sin(bx * 5.2 - time * 6.0) * 0.035 * u;
      pos.setXYZ(i, bx, by + droop, wave + wave2);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  }

  return {
    group: root,
    glowMats,
    lights,
    flag,
    update,
    mats: { glassMat, lanternGlassMat },
  };
}
