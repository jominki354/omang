import * as THREE from "three";
import { TAU, mulberry32, terrainHeight, clamp } from "./utils.js";

function makeBarkMaterial(barkTex) {
  const t = barkTex.clone();
  t.needsUpdate = true;
  t.repeat.set(1.6, 2.1);
  return new THREE.MeshStandardMaterial({
    map: t,
    roughness: 0.94,
    metalness: 0,
    color: "#d9c1a0",
  });
}

function makeTrunkGeometry(curve, height, rBase, rTop) {
  const segments = 30;
  const radial = 10;
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const P = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = rTop + (rBase - rTop) * Math.pow(1 - t, 1.75) + rBase * 0.5 * Math.pow(1 - t, 9);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      dir.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)).normalize();
      positions.push(P.x + dir.x * r, P.y + dir.y * r, P.z + dir.z * r);
      normals.push(dir.x, dir.y, dir.z);
      uvs.push(j / radial, t);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

function makeFrondGeometry(length, width, lift, droop) {
  const segs = 13;
  const positions = [];
  const uvs = [];
  const indices = [];

  const yAt = (u) => length * (lift * u - droop * u * u);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const z = u * length;
    const w = (width * 0.5) * Math.pow(Math.sin(Math.PI * clamp(u * 0.92 + 0.045, 0, 1)), 0.55) * (1 - 0.2 * u);
    const y = yAt(u);
    // left, centre crease, right — edges curl up slightly, giving body to the leaf
    positions.push(-w, y + 0.075, z, 0, y - 0.02, z, w, y + 0.075, z);
    uvs.push(u, 0, u, 0.5, u, 1);
    if (i < segs) {
      const a = i * 3;
      const b = a + 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const palmSpecs = [
  // tall palm behind-right of the house
  { x: 4.75, z: -3.25, height: 8.0, leanX: 1.55, leanZ: -0.35, frondLen: 4.0, frondW: 1.25, seed: 11, rBase: 0.27 },
  // framing palm to the left of the porch
  { x: -6.15, z: 1.25, height: 6.9, leanX: -1.0, leanZ: 0.65, frondLen: 3.7, frondW: 1.18, seed: 22, rBase: 0.24 },
  // palm peeking over the roof from behind
  { x: -3.35, z: -4.75, height: 7.2, leanX: -0.7, leanZ: -0.8, frondLen: 3.7, frondW: 1.18, seed: 33, rBase: 0.25 },
  // palm on the right lawn between the house and the dock
  { x: 6.75, z: 1.75, height: 6.2, leanX: 1.25, leanZ: 0.55, frondLen: 3.45, frondW: 1.12, seed: 44, rBase: 0.23 },
  // smaller palm off to the back-left
  { x: -6.45, z: -2.25, height: 5.75, leanX: -0.65, leanZ: -0.45, frondLen: 3.2, frondW: 1.08, seed: 55, rBase: 0.21 },
];

export function buildPalms(tex) {
  const group = new THREE.Group();
  group.name = "PalmGrove";

  const barkMat = makeBarkMaterial(tex.bark);
  const huskMat = new THREE.MeshStandardMaterial({ color: "#7a6144", roughness: 0.95 });
  const coconutMats = [
    new THREE.MeshStandardMaterial({ color: "#6d5838", roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ color: "#867541", roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: "#5c4a30", roughness: 0.85 }),
  ];
  const frondMats = [
    new THREE.MeshStandardMaterial({ map: tex.frond, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.8, color: "#ffffff" }),
    new THREE.MeshStandardMaterial({ map: tex.frond, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.8, color: "#eef5d2" }),
    new THREE.MeshStandardMaterial({ map: tex.frond, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.8, color: "#d8e9c4" }),
  ];
  const coconutGeo = new THREE.SphereGeometry(0.16, 12, 10);
  const huskGeo = new THREE.SphereGeometry(0.3, 12, 10);

  for (const spec of palmSpecs) {
    const rng = mulberry32(spec.seed * 191 + 3);
    const baseY = terrainHeight(spec.x, spec.z);
    const palm = new THREE.Group();
    palm.position.set(spec.x, baseY, spec.z);

    const { height: H, leanX, leanZ } = spec;
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(leanX * 0.16, H * 0.3, leanZ * 0.16),
        new THREE.Vector3(leanX * 0.52, H * 0.64, leanZ * 0.52),
        new THREE.Vector3(leanX, H, leanZ),
      ],
      false,
      "centripetal"
    );

    const trunk = new THREE.Mesh(makeTrunkGeometry(curve, H, spec.rBase, 0.115), barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    palm.add(trunk);

    const crown = new THREE.Group();
    crown.position.set(leanX, H, leanZ);
    palm.add(crown);

    // fibrous crown hub
    const husk = new THREE.Mesh(huskGeo, huskMat);
    husk.position.y = -0.03;
    husk.scale.set(1.05, 0.72, 1.05);
    husk.castShadow = true;
    crown.add(husk);

    // coconuts tucked under the fronds
    const nCoco = 4;
    for (let i = 0; i < nCoco; i++) {
      const a = (i / nCoco) * TAU + rng() * 0.6;
      const c = new THREE.Mesh(coconutGeo, coconutMats[Math.floor(rng() * coconutMats.length)]);
      const r = 0.26 + rng() * 0.05;
      c.position.set(Math.cos(a) * r, -0.26 - rng() * 0.1, Math.sin(a) * r);
      c.scale.setScalar(0.9 + rng() * 0.25);
      c.castShadow = true;
      crown.add(c);
    }

    // fronds in three tiers: young and perky, spreading, then old and drooping
    const fronds = 14;
    for (let i = 0; i < fronds; i++) {
      const tier = i < 3 ? 0 : i < 9 ? 1 : 2;
      const yaw = i * 2.39996 + (rng() - 0.5) * 0.5;
      const lenMul = tier === 0 ? 0.82 + rng() * 0.08 : tier === 1 ? 0.92 + rng() * 0.13 : 0.82 + rng() * 0.12;
      const lift = tier === 0 ? 0.46 + rng() * 0.08 : tier === 1 ? 0.3 + rng() * 0.08 : 0.13 + rng() * 0.06;
      const droop = tier === 0 ? 0.34 + rng() * 0.05 : tier === 1 ? 0.48 + rng() * 0.07 : 0.66 + rng() * 0.08;

      const geo = makeFrondGeometry(spec.frondLen * lenMul, spec.frondW * (0.9 + rng() * 0.2), lift, droop);
      const frond = new THREE.Mesh(geo, frondMats[(i + spec.seed) % 3]);
      const holder = new THREE.Group();
      holder.rotation.y = yaw;
      frond.position.set(0, tier === 2 ? -0.12 : 0.02 + rng() * 0.05, 0.06);
      frond.rotation.z = (rng() - 0.5) * 0.32;
      frond.rotation.x = tier === 0 ? -0.1 : 0.04 + rng() * 0.06;
      frond.castShadow = true;
      frond.receiveShadow = true;
      holder.add(frond);
      crown.add(holder);
    }

    group.add(palm);
  }

  return group;
}
