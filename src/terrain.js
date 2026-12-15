import * as THREE from "three";
import { mergeGeometries, mergeVertices as mergeVerticesImpl } from "three/addons/utils/BufferGeometryUtils.js";
import {
  ISLAND,
  clamp,
  fbm,
  valueNoise,
  smoothstep,
  lerp,
  mulberry32,
  terrainHeight,
  grassWeight,
  padDistance,
  distanceToPath,
  pointOnPath,
  islandEdge,
} from "./utils.js";

export function islandPoint(theta, q) {
  const r = q * islandEdge(theta);
  return {
    x: ISLAND.rx * r * Math.cos(theta),
    z: ISLAND.rz * r * Math.sin(theta),
  };
}

const palette = {
  wetDark: new THREE.Color("#85775d"),
  wet: new THREE.Color("#a78e66"),
  sandA: new THREE.Color("#e7d0a1"),
  sandB: new THREE.Color("#f4e4c0"),
  dirtA: new THREE.Color("#ceb386"),
  dirtB: new THREE.Color("#b6986b"),
  grassA: new THREE.Color("#3f692c"),
  grassB: new THREE.Color("#5e8c37"),
  grassC: new THREE.Color("#8aa84b"),
  grassDry: new THREE.Color("#a4aa54"),
};

export function terrainColor(x, z, h, target) {
  const n1 = fbm(x * 0.28 + 5.1, z * 0.28 - 2.3, 3);
  const n2 = fbm(x * 1.1 - 1.2, z * 1.1 + 4.6, 2);
  const n3 = valueNoise(x * 4.3 + 2.0, z * 4.3 - 1.0);

  const col = target || new THREE.Color();
  col.copy(palette.sandA).lerp(palette.sandB, smoothstep(0.12, 0.72, h + (n1 - 0.5) * 0.3));

  // wet ribbon of sand along the waterline
  if (h < 0.26) {
    const wet = 1 - smoothstep(0.015, 0.25, h + (n2 - 0.5) * 0.07);
    col.lerp(palette.wet, wet * 0.88);
    if (h < 0.03) col.copy(palette.wetDark).lerp(palette.wet, smoothstep(-0.45, 0.03, h));
  }

  // clearing around the house and the sandy trail to the dock
  if (h > 0.1) {
    const padD = padDistance(x, z) + (n2 - 0.5) * 0.14;
    const insidePad = 1 - smoothstep(0.8, 1.02, padD);
    const pathD = distanceToPath(x, z) + (n2 - 0.5) * 0.26;
    const pathClear = 1 - smoothstep(0.42, 0.92, pathD);
    const dirtMix = Math.max(insidePad * 0.9, pathClear * 0.82);
    const dirtCol = palette.dirtA.clone().lerp(palette.dirtB, clamp(n2 * 0.75 + n3 * 0.25));
    col.lerp(dirtCol, dirtMix);
  }

  // lush, patchy grass on the raised part of the island
  let g = grassWeight(x, z, h);
  g = smoothstep(0.1, 0.8, g + (n2 - 0.5) * 0.18);
  if (g > 0.001) {
    const grass = palette.grassA
      .clone()
      .lerp(palette.grassB, smoothstep(0.18, 0.8, n1))
      .lerp(palette.grassC, clamp(n2 * 0.55 * smoothstep(0.45, 0.95, h), 0, 1));
    if (n3 > 0.6) grass.lerp(palette.grassDry, 0.32);
    col.lerp(grass, g);
  }

  const shade = 0.93 + n3 * 0.12;
  col.multiplyScalar(shade);
  return col;
}

export function buildTerrain(detailTexture) {
  const group = new THREE.Group();
  group.name = "TurtleIsland";

  const sizeX = 44;
  const sizeZ = 38;
  const segX = 154;
  const segZ = 134;
  const geo = new THREE.PlaneGeometry(sizeX, sizeZ, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -0.5);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    terrainColor(x, z, h, col);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  detailTexture.repeat.set(30, 26);
  const mat = new THREE.MeshStandardMaterial({
    map: detailTexture,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.35,
  });
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.name = "terrain";
  group.add(terrain);

  addRocks(group);
  addGrassAndFlowers(group);
  addBushes(group);
  addSteppingStones(group);
  addBeachDetails(group);

  return { group, terrain, material: mat };
}

// ── shoreline boulders ────────────────────────────────────────────────

function makeRockGeometry(seed) {
  let g = new THREE.IcosahedronGeometry(1, 2);
  g = mergeVerticesSimple(g);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const k = 1 + 0.26 * (fbm(n.x * 1.9 + seed, n.y * 2.1 + n.z * 1.7 + seed * 1.3, 2) - 0.5) * 2;
    v.copy(n).multiplyScalar(k);
    v.y *= 0.72;
    // slightly flatten facets
    v.x *= 1.05;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function mergeVerticesSimple(geometry) {
  return mergeVerticesImpl(geometry);
}

function addRocks(group) {
  const rng = mulberry32(919);
  const rockGeos = [makeRockGeometry(1.7), makeRockGeometry(4.2), makeRockGeometry(8.8), makeRockGeometry(13.1)];
  const rockMats = [
    new THREE.MeshStandardMaterial({ color: "#b7a68e", roughness: 0.93, metalness: 0, flatShading: false }),
    new THREE.MeshStandardMaterial({ color: "#938777", roughness: 0.95, metalness: 0, flatShading: false }),
    new THREE.MeshStandardMaterial({ color: "#c7b69c", roughness: 0.92, metalness: 0, flatShading: false }),
    new THREE.MeshStandardMaterial({ color: "#a1978a", roughness: 0.94, metalness: 0, flatShading: false }),
  ];

  const rocks = [
    // front-left cluster (closest to the hero camera)
    [2.58, 0.975, 1.02, 0],
    [2.4, 0.925, 0.58, 1],
    [2.73, 1.005, 0.5, 2],
    [2.2, 0.9, 0.36, 3],
    [2.27, 1.03, 0.3, 1],
    // left flank
    [3.12, 0.978, 0.82, 2],
    [3.34, 0.995, 0.52, 0],
    [3.56, 0.935, 0.4, 3],
    // back
    [4.12, 0.968, 0.76, 1],
    [4.36, 0.928, 0.46, 0],
    [4.82, 0.955, 0.6, 2],
    [5.22, 0.93, 0.36, 3],
    // right & behind the dock
    [5.65, 0.955, 0.52, 1],
    [5.95, 0.925, 0.3, 0],
    [-0.32, 0.952, 0.58, 2],
    [-0.52, 0.915, 0.34, 3],
    [1.72, 0.968, 0.56, 0],
    [1.53, 0.905, 0.32, 1],
  ];

  for (const [theta, q, s, variant] of rocks) {
    const p = islandPoint(theta, q);
    const h = terrainHeight(p.x, p.z);
    const geo = rockGeos[variant];
    const mesh = new THREE.Mesh(geo, rockMats[Math.floor(rng() * rockMats.length)]);
    mesh.position.set(p.x, h + s * 0.22, p.z);
    mesh.scale.set(s * (0.9 + rng() * 0.35), s * (0.7 + rng() * 0.32), s * (0.86 + rng() * 0.35));
    mesh.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // pebbles near the beach
  const pebbleGeo = new THREE.DodecahedronGeometry(0.1, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92 });
  const count = 44;
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, count);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const q = 0.84 + rng() * 0.14;
    const p = islandPoint(theta, q);
    const h = terrainHeight(p.x, p.z);
    const sc = 0.5 + rng() * 1.35;
    dummy.position.set(p.x, h + 0.035 * sc, p.z);
    dummy.rotation.set(rng() * 3, rng() * 6, rng() * 3);
    dummy.scale.set(sc * (0.8 + rng() * 0.6), sc * 0.55, sc * (0.8 + rng() * 0.5));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.09 + rng() * 0.03, 0.12 + rng() * 0.1, 0.5 + rng() * 0.2);
    pebbles.setColorAt(i, tint);
  }
  pebbles.castShadow = false;
  pebbles.receiveShadow = true;
  pebbles.layers.set(1);
  pebbles.instanceMatrix.needsUpdate = true;
  pebbles.instanceColor.needsUpdate = true;
  pebbles.computeBoundingSphere();
  group.add(pebbles);
}

// ── grass tufts and wildflowers ───────────────────────────────────────

function makeBladeGeometry(yaw, lean, height, width, offset) {
  const positions = [];
  const segs = 3;
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  const px = -dz;
  const pz = dx;
  const rows = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = width * (1 - Math.pow(t, 1.5) * 0.92);
    const bend = Math.pow(t, 1.9) * lean;
    const cx = dx * bend + dx * offset;
    const cz = dz * bend + dz * offset;
    const cy = height * t * (1 - 0.12 * t);
    rows.push({ l: [cx - px * w, cy, cz - pz * w], r: [cx + px * w, cy, cz + pz * w] });
  }
  for (let i = 0; i < segs; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    positions.push(...a.l, ...a.r, ...b.r, ...a.l, ...b.r, ...b.l);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function makeTuftGeometry() {
  const blades = [];
  const specs = [
    [0.0, 0.12, 0.37, 0.036, 0.0],
    [0.7, 0.2, 0.31, 0.032, 0.035],
    [1.6, 0.14, 0.41, 0.035, 0.028],
    [2.4, 0.25, 0.29, 0.031, 0.042],
    [3.2, 0.18, 0.35, 0.035, 0.02],
    [4.1, 0.22, 0.32, 0.031, 0.04],
    [5.0, 0.15, 0.38, 0.034, 0.026],
  ];
  for (const s of specs) blades.push(makeBladeGeometry(s[0], s[1], s[2], s[3], s[4]));
  return mergeGeometries(blades, false);
}

function addGrassAndFlowers(group) {
  const rng = mulberry32(313);
  const tuftGeo = makeTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const maxCount = 760;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, maxCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const baseGreen = new THREE.Color("#6f9c40");
  let placed = 0;
  let tries = 0;
  while (placed < maxCount && tries < 20000) {
    tries++;
    const x = (rng() * 2 - 1) * 12.4;
    const z = (rng() * 2 - 1) * 10.0;
    const h = terrainHeight(x, z);
    if (h < 0.35) continue;
    const g = grassWeight(x, z, h);
    if (g < 0.34 + rng() * 0.5) continue;
    // don't plant on the house pad or trail
    if (padDistance(x, z) < 0.98) continue;
    if (distanceToPath(x, z) < 0.72) continue;

    const sc = 0.68 + rng() * 0.62;
    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc * (0.85 + rng() * 0.3), sc * (0.8 + rng() * 0.45), sc);
    dummy.updateMatrix();
    tufts.setMatrixAt(placed, dummy.matrix);

    tint.copy(baseGreen);
    tint.offsetHSL((rng() - 0.5) * 0.045, (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.15);
    if (rng() > 0.8) tint.lerp(new THREE.Color("#a8b356"), 0.34);
    tufts.setColorAt(placed, tint);
    placed++;
  }
  tufts.count = placed;
  tufts.castShadow = false;
  tufts.receiveShadow = true;
  tufts.layers.set(1);
  tufts.instanceMatrix.needsUpdate = true;
  tufts.instanceColor.needsUpdate = true;
  tufts.computeBoundingSphere();
  group.add(tufts);

  // tiny wildflower heads
  const flowerGeo = new THREE.IcosahedronGeometry(0.052, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7 });
  const flowerCount = 130;
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const petalColors = ["#ff8fab", "#ffd463", "#fff4ee", "#ff7263", "#ffb0cc", "#ffe9a6"];
  let fPlaced = 0;
  tries = 0;
  while (fPlaced < flowerCount && tries < 5000) {
    tries++;
    const x = (rng() * 2 - 1) * 10.4;
    const z = (rng() * 2 - 1) * 8.0;
    const h = terrainHeight(x, z);
    if (h < 0.5) continue;
    const g = grassWeight(x, z, h);
    if (g < 0.55) continue;
    if (padDistance(x, z) < 0.99 || distanceToPath(x, z) < 0.72) continue;
    const sc = 0.7 + rng() * 0.85;
    dummy.position.set(x, h + 0.16 + rng() * 0.18, z);
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    flowers.setMatrixAt(fPlaced, dummy.matrix);
    tint.set(petalColors[Math.floor(rng() * petalColors.length)]);
    flowers.setColorAt(fPlaced, tint);
    fPlaced++;
  }
  flowers.count = fPlaced;
  flowers.instanceMatrix.needsUpdate = true;
  flowers.instanceColor.needsUpdate = true;
  flowers.computeBoundingSphere();
  flowers.castShadow = false;
  flowers.layers.set(1);
  group.add(flowers);
}

// ── lush shrubs around the house ──────────────────────────────────────

function addBushes(group) {
  const rng = mulberry32(551);
  const blobGeo = new THREE.IcosahedronGeometry(1, 2);
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: "#3c6a31", roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: "#4e7e37", roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: "#6b9442", roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: "#2f5a2c", roughness: 0.88 }),
  ];
  const flowerMats = [
    new THREE.MeshStandardMaterial({ color: "#ff8fa8", roughness: 0.65, emissive: "#521522", emissiveIntensity: 0.12 }),
    new THREE.MeshStandardMaterial({ color: "#ffd264", roughness: 0.65, emissive: "#4d3508", emissiveIntensity: 0.12 }),
    new THREE.MeshStandardMaterial({ color: "#ff6f61", roughness: 0.65, emissive: "#4e130c", emissiveIntensity: 0.12 }),
  ];
  const flowerGeo = new THREE.IcosahedronGeometry(0.075, 1);

  const spots = [
    [-5.25, 2.35, 0.72, true],
    [-5.95, 0.55, 0.56, false],
    [-5.05, -3.2, 0.62, true],
    [-3.0, -4.75, 0.7, false],
    [0.4, -5.1, 0.62, true],
    [2.75, -4.15, 0.58, false],
    [5.55, -3.6, 0.5, false],
    [3.45, 2.62, 0.62, true],
    [4.55, 1.55, 0.46, false],
    [6.15, -0.85, 0.55, true],
    [-6.55, -1.25, 0.5, false],
    [1.4, 6.55, 0.46, true],
  ];

  for (const [x, z, size, flowers] of spots) {
    const h = terrainHeight(x, z);
    const bush = new THREE.Group();
    bush.position.set(x, h + 0.06, z);
    const lobes = 5 + Math.floor(rng() * 3);
    for (let i = 0; i < lobes; i++) {
      const mat = leafMats[Math.floor(rng() * leafMats.length)];
      const m = new THREE.Mesh(blobGeo, mat);
      const a = rng() * Math.PI * 2;
      const r = i === 0 ? 0 : size * (0.3 + rng() * 0.45);
      const s = size * (i === 0 ? 0.62 : 0.4 + rng() * 0.28);
      m.position.set(Math.cos(a) * r, s * 0.62 + (i === 0 ? 0.06 : rng() * 0.12), Math.sin(a) * r * 0.85);
      m.scale.set(s * (0.95 + rng() * 0.25), s * (0.72 + rng() * 0.2), s * (0.95 + rng() * 0.25));
      m.rotation.set(rng() * 0.4, rng() * 6.28, rng() * 0.4);
      m.castShadow = true;
      m.receiveShadow = true;
      bush.add(m);
      if (flowers && i === 0) {
        const fMat = flowerMats[Math.floor(rng() * flowerMats.length)];
        const n = 8;
        for (let k = 0; k < n; k++) {
          const fa = rng() * Math.PI * 2;
          const fr = s * (0.55 + rng() * 0.45);
          const fy = s * (0.55 + rng() * 0.55);
          const fl = new THREE.Mesh(flowerGeo, fMat);
          fl.position.set(Math.cos(fa) * fr, fy, Math.sin(fa) * fr * 0.8 + s * 0.15);
          fl.scale.setScalar(0.7 + rng() * 0.8);
          fl.castShadow = false;
          bush.add(fl);
        }
      }
    }
    group.add(bush);
  }
}

// ── stepping stones along the sandy trail ─────────────────────────────

function addSteppingStones(group) {
  const rng = mulberry32(717);
  const geo = new THREE.CylinderGeometry(1, 1.06, 1, 9, 1);
  // give stones a slightly chipped silhouette
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (Math.hypot(x, z) > 0.5) {
      const k = 1 + (rng() - 0.5) * 0.16;
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
    }
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true });
  const count = 11;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const t = 0.06 + (i / (count - 1)) * 0.84;
    const p = pointOnPath(t);
    const h = terrainHeight(p.x, p.z);
    const r = 0.3 + rng() * 0.14;
    dummy.position.set(p.x + (rng() - 0.5) * 0.25, h + 0.035, p.z + (rng() - 0.5) * 0.25);
    dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
    dummy.scale.set(r * (0.9 + rng() * 0.3), 0.085, r * (0.75 + rng() * 0.25) * (0.75 + Math.abs(p.angle) * 0.1));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.09, 0.08 + rng() * 0.06, 0.62 + rng() * 0.12);
    mesh.setColorAt(i, tint);
  }
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.layers.set(1);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
}

// ── starfish & shells on the sand ─────────────────────────────────────

function addBeachDetails(group) {
  const rng = mulberry32(87);

  const starShape = new THREE.Shape();
  const arms = 5;
  for (let i = 0; i < arms * 2; i++) {
    const a = (i / (arms * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 0.26 : 0.105;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y);
    else {
      const pa = ((i - 0.5) / (arms * 2)) * Math.PI * 2 - Math.PI / 2;
      const pr = 0.2;
      starShape.quadraticCurveTo(Math.cos(pa) * pr, Math.sin(pa) * pr, x, y);
    }
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
    curveSegments: 6,
  });
  const starMat = new THREE.MeshStandardMaterial({ color: "#f2824d", roughness: 0.82 });
  const starMat2 = new THREE.MeshStandardMaterial({ color: "#f6a15b", roughness: 0.82 });
  const starSpots = [
    [-7.0, 5.15, 0.85],
    [4.45, 6.65, 0.7],
    [-3.2, 6.95, 0.55],
  ];
  starSpots.forEach(([x, z, s], i) => {
    const h = terrainHeight(x, z);
    const m = new THREE.Mesh(starGeo, i === 1 ? starMat2 : starMat);
    m.position.set(x, h + 0.055, z);
    m.rotation.set(-Math.PI / 2, 0, rng() * 6.28);
    m.scale.setScalar(s);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  // tiny fan shells
  const shellGeo = new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  shellGeo.scale(1, 0.55, 1.1);
  const shellMat = new THREE.MeshStandardMaterial({ color: "#f5e4d1", roughness: 0.6, side: THREE.DoubleSide });
  const shellMat2 = new THREE.MeshStandardMaterial({ color: "#f1bfb5", roughness: 0.6, side: THREE.DoubleSide });
  const shellSpots = [
    [-7.65, 4.48],
    [-6.45, 5.72],
    [4.05, 6.28],
    [5.55, 5.72],
    [-1.7, 8.15],
    [2.1, 7.15],
    [-5.25, 6.45],
  ];
  shellSpots.forEach(([x, z], i) => {
    const h = terrainHeight(x, z);
    const m = new THREE.Mesh(shellGeo, i % 2 ? shellMat : shellMat2);
    m.position.set(x, h + 0.005, z);
    m.rotation.set(-0.15, rng() * 6.28, (rng() - 0.5) * 0.3);
    m.scale.setScalar(0.7 + rng() * 0.8);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });
}
