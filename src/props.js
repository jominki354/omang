import * as THREE from "three";
import { TAU, clamp, mulberry32, terrainHeight, HOUSE, ISLAND, lerp } from "./utils.js";
import { batchStatic, setLayerDeep } from "./batch.js";

function cloneTex(tex, rx = 1, ry = 1) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(rx, ry);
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

function addCyl(parent, mat, rt, rb, h, seg, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ─────────────────────────────────────────────────────────────────────
//  DOCK
// ─────────────────────────────────────────────────────────────────────

export const DOCK = {
  start: new THREE.Vector2(8.0, 4.1),
  end: new THREE.Vector2(16.1, 10.2),
  deckY: 0.86,
  width: 2.2,
};

function buildDock(tex) {
  const group = new THREE.Group();
  group.name = "Dock";
  const dx = DOCK.end.x - DOCK.start.x;
  const dz = DOCK.end.y - DOCK.start.y;
  const L = Math.hypot(dx, dz);
  const ux = dx / L;
  const uz = dz / L;
  const yaw = Math.atan2(ux, uz);
  group.position.set(DOCK.start.x, DOCK.deckY, DOCK.start.y);
  group.rotation.y = yaw;

  const woodMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 1, 1), roughness: 0.88, metalness: 0 });
  const beamMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 2, 0.5), color: "#8a7763", roughness: 0.9 });
  const postMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 1, 2.2), color: "#9a826a", roughness: 0.92 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#c8ae85", roughness: 0.94 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#242a2e", roughness: 0.45, metalness: 0.65 });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: "#ffe7bd",
    emissive: new THREE.Color("#ffb65e"),
    emissiveIntensity: 0.1,
    roughness: 0.35,
  });

  const rng = mulberry32(2025);
  const width = DOCK.width;

  // deck planks
  const plankPitch = 0.255;
  const plankCount = Math.floor((L - 0.05) / plankPitch);
  const plankGeo = new THREE.BoxGeometry(width, 0.08, 0.232);
  const planks = new THREE.InstancedMesh(plankGeo, woodMat, plankCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < plankCount; i++) {
    const z = 0.13 + i * plankPitch;
    const wScale = 0.965 + rng() * 0.04;
    dummy.position.set((rng() - 0.5) * 0.035, -0.04 + (rng() - 0.5) * 0.008, z);
    dummy.rotation.set((rng() - 0.5) * 0.015, (rng() - 0.5) * 0.014, (rng() - 0.5) * 0.012);
    dummy.scale.set(wScale, 1, 1);
    dummy.updateMatrix();
    planks.setMatrixAt(i, dummy.matrix);
    const l = 0.82 + rng() * 0.24;
    tint.setRGB(l, l * (0.95 + rng() * 0.05), l * (0.88 + rng() * 0.08));
    planks.setColorAt(i, tint);
  }
  planks.castShadow = true;
  planks.receiveShadow = true;
  planks.instanceMatrix.needsUpdate = true;
  planks.instanceColor.needsUpdate = true;
  planks.computeBoundingSphere();
  group.add(planks);

  // stringers & cross beams
  for (const sx of [-0.72, 0.72]) addBox(group, beamMat, 0.15, 0.18, L + 0.12, sx, -0.17, L / 2);
  const crossRows = [0.15, 2.7, 5.15, 7.6, 10.0];
  for (const cz of crossRows) addBox(group, beamMat, 2.34, 0.15, 0.16, 0, -0.29, cz);

  // piles / posts
  const postRows = [0.38, 2.72, 5.15, 7.6, 9.98];
  const foamMat = new THREE.MeshBasicMaterial({
    map: tex.foamRing,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    color: "#ffffff",
  });
  const foamGeo = new THREE.PlaneGeometry(1, 1);
  foamGeo.rotateX(-Math.PI / 2);

  postRows.forEach((pz, k) => {
    const tall = k === 1 || k === 3 || k === 4;
    for (const sx of [-1.09, 1.09]) {
      const top = tall ? 1.18 + (k === 4 ? 0.1 : 0) : -0.02;
      const bottom = -2.8;
      const h = top - bottom;
      addCyl(group, postMat, 0.11, 0.13, h, 12, sx, bottom + h / 2, pz);
      if (tall) {
        addCyl(group, beamMat, 0.14, 0.14, 0.07, 12, sx, top + 0.035, pz);
        for (const ry of [0.84, 0.9, 0.96]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.028, 7, 16), ropeMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(sx, ry, pz);
          ring.castShadow = true;
          group.add(ring);
        }
      }
      // foam ring where the pile meets the sea (main view only)
      if (k > 0) {
        const foam = new THREE.Mesh(foamGeo, foamMat);
        foam.position.set(sx, -DOCK.deckY + 0.035, pz);
        const sc = 1.15 + rng() * 0.35;
        foam.scale.set(sc, 1, sc);
        foam.renderOrder = 2;
        foam.layers.set(1);
        group.add(foam);
      }
      // diagonal braces on a few piles
      if (tall && (sx < 0 || k === 1)) {
        addBox(group, beamMat, 0.09, 1.1, 0.1, sx + Math.sign(sx) * 0.22, -0.52, pz, { rz: Math.sign(sx) * 0.62 });
      }
    }
  });

  // beach ramp up to the deck
  const rampRun = 1.05;
  const rampStartWorld = { x: DOCK.start.x - ux * rampRun, z: DOCK.start.y - uz * rampRun };
  const groundH = terrainHeight(rampStartWorld.x, rampStartWorld.z);
  const h0 = groundH - DOCK.deckY + 0.03;
  const rise = 0 - h0;
  const rampLen = Math.hypot(rampRun, rise);
  const rampAngle = Math.atan2(rise, rampRun);
  const rampMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 1.8, 0.5), color: "#c4b09a", roughness: 0.9 });
  addBox(group, rampMat, 1.5, 0.075, rampLen, 0, (h0 + 0) / 2 - 0.02, -rampRun / 2, { rx: -rampAngle });
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.7) / 4.5;
    addBox(group, rampMat, 1.44, 0.035, 0.055, 0, lerp(h0, 0, t) + 0.035, -rampRun * (1 - t), { rx: -rampAngle });
  }
  // ramp side stringers
  for (const sx of [-0.78, 0.78]) {
    addBox(group, beamMat, 0.08, 0.17, rampLen, sx, (h0 + 0) / 2 - 0.09, -rampRun / 2, { rx: -rampAngle });
  }

  // rope coil on deck
  for (let i = 0; i < 4; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.21 - i * 0.03, 0.028, 7, 18), ropeMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0.58 + (i % 2) * 0.03, 0.03 + i * 0.042, 8.95);
    coil.castShadow = true;
    group.add(coil);
  }
  // a small crate near the ramp
  const crateMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 0.7, 0.7), color: "#b59b7d", roughness: 0.9 });
  addBox(group, crateMat, 0.56, 0.46, 0.56, 0.66, 0.23, 1.3);
  addBox(group, beamMat, 0.6, 0.045, 0.6, 0.66, 0.24, 1.3);
  addBox(group, beamMat, 0.6, 0.045, 0.6, 0.66, 0.45, 1.3);

  // end-of-dock lantern
  const lx = -1.0;
  const lz = 9.62;
  addCyl(group, postMat, 0.07, 0.085, 2.55, 10, lx, 1.275, lz);
  addCyl(group, beamMat, 0.1, 0.1, 0.06, 10, lx, 2.56, lz);
  addBox(group, beamMat, 0.56, 0.065, 0.065, lx + 0.24, 2.4, lz);
  addBox(group, beamMat, 0.07, 0.5, 0.07, lx + 0.14, 2.19, lz, { rz: -0.85 });
  const hangX = lx + 0.45;
  addCyl(group, ironMat, 0.009, 0.009, 0.17, 6, hangX, 2.29, lz);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.095, 4), ironMat);
  cap.rotation.y = Math.PI / 4;
  cap.position.set(hangX, 2.16, lz);
  cap.castShadow = true;
  group.add(cap);
  addBox(group, lanternGlassMat, 0.125, 0.2, 0.125, hangX, 2.025, lz, { cast: false });
  for (const ax of [-1, 1]) {
    for (const az of [-1, 1]) addBox(group, ironMat, 0.022, 0.23, 0.022, hangX + ax * 0.073, 2.025, lz + az * 0.073);
  }
  addBox(group, ironMat, 0.19, 0.028, 0.19, hangX, 1.905, lz);
  addBox(group, ironMat, 0.15, 0.022, 0.15, hangX, 2.13, lz);

  group.updateMatrixWorld(true);

  return {
    group,
    ux,
    uz,
    yaw,
    length: L,
    glowMats: [{ material: lanternGlassMat, day: 0.14, night: 4.0 }],
    lights: [{ parent: group, pos: new THREE.Vector3(hangX, 2.02, lz), color: 0xffb45e, distance: 11, intensity: 5.5 }],
    foamMat,
    localToWorld(lx_, ly_, lz_) {
      return group.localToWorld(new THREE.Vector3(lx_, ly_, lz_));
    },
  };
}

// ─────────────────────────────────────────────────────────────────────
//  ROWBOAT
// ─────────────────────────────────────────────────────────────────────

function makeRowboat(tex) {
  const boat = new THREE.Group();
  const nz = 18;
  const sArr = [-1, -0.87, -0.62, -0.34, 0, 0.34, 0.62, 0.87, 1];
  const ns = sArr.length;
  const halfL = 2.1;
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const white = new THREE.Color("#f6f1e6");
  const teal = new THREE.Color("#2c7796");
  const hullProfile = [];
  const c = new THREE.Color();

  for (let i = 0; i <= nz; i++) {
    const z = -halfL + (i / nz) * halfL * 2;
    const cz = Math.max(0, Math.cos(clamp((z / (halfL + 0.06)) * (Math.PI / 2), -Math.PI / 2, Math.PI / 2)));
    const w = 0.74 * Math.pow(cz, 0.62) + 0.026;
    const bottomY = -0.32 * Math.pow(cz, 0.7) + 0.03;
    const gunY = 0.34 + 0.16 * Math.pow(Math.abs(z) / halfL, 2.0);
    hullProfile.push({ z, w, bottomY, gunY });
    for (let j = 0; j < ns; j++) {
      const s = sArr[j];
      const x = s * w;
      const y = bottomY + (gunY - bottomY) * Math.pow(Math.abs(s), 2.2);
      positions.push(x, y, z);
      uvs.push(j / (ns - 1), i / nz);
      if (Math.abs(s) >= 0.8) c.copy(teal);
      else if (Math.abs(s) < 0.2) c.copy(white).multiplyScalar(0.86);
      else c.copy(white);
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < ns - 1; j++) {
      const a = i * ns + j;
      const b = a + ns;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  hullGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  hullGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  hullGeo.setIndex(indices);
  hullGeo.computeVertexNormals();
  const hullMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.02,
    side: THREE.DoubleSide,
    envMapIntensity: 0.8,
  });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  // gunwale rails
  const railMat = new THREE.MeshStandardMaterial({ color: "#2c7796", roughness: 0.45 });
  for (const side of [-1, 1]) {
    const pts = hullProfile.map((p) => new THREE.Vector3(side * (p.w + 0.006), p.gunY + 0.01, p.z));
    const curve = new THREE.CatmullRomCurve3(pts);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.044, 8, false), railMat);
    rail.castShadow = true;
    boat.add(rail);
  }

  // interior floor & benches & oars
  const floorMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 0.8, 2), color: "#d2c0a2", roughness: 0.88 });
  const woodLightMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 1, 0.4), color: "#d8bd92", roughness: 0.84 });
  for (const fx of [-0.24, 0, 0.24]) addBox(boat, floorMat, 0.22, 0.026, 2.15, fx, 0.105, 0);
  for (const sz of [-0.98, 0.05, 1.05]) {
    const p = hullProfile.reduce((best, cur) => (Math.abs(cur.z - sz) < Math.abs(best.z - sz) ? cur : best));
    addBox(boat, woodLightMat, p.w * 1.82, 0.055, 0.27, 0, 0.3, sz);
  }
  // bow and stern deck triangles approximated with small boxes
  addBox(boat, woodLightMat, 0.42, 0.04, 0.3, 0, 0.37, -1.78);
  addBox(boat, woodLightMat, 0.34, 0.04, 0.25, 0, 0.39, 1.82);

  const oarMat = new THREE.MeshStandardMaterial({ color: "#c8aa7c", roughness: 0.8 });
  for (const [ox, oyaw] of [
    [-0.24, 0.05],
    [0.26, -0.06],
  ]) {
    const oar = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 2.35, 8), oarMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.castShadow = true;
    oar.add(shaft);
    addBox(oar, oarMat, 0.165, 0.028, 0.56, 0, 0, 1.43);
    addBox(oar, oarMat, 0.075, 0.036, 0.2, 0, 0, -1.12);
    oar.position.set(ox, 0.34, 0.15);
    oar.rotation.y = oyaw;
    boat.add(oar);
  }
  // coiled rope in the bow
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#c8ae85", roughness: 0.94 });
  for (let i = 0; i < 2; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.15 - i * 0.035, 0.026, 6, 16), ropeMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0, 0.4 + i * 0.04, -1.72);
    boat.add(coil);
  }

  // bake the rigid boat parts together; the whole group still bobs as one
  batchStatic(boat);
  boat.userData.noBatch = true;
  return boat;
}

function buildBoatAndMooring(tex, dock) {
  const rng = mulberry32(818);
  const boat = makeRowboat(tex);
  const yaw = dock.yaw + 0.14;
  // position along the camera-facing (local -X) side of the dock
  const tAlong = 7.0;
  const sideOff = -2.15;
  const cx = dock.group.position.x + dock.ux * tAlong + Math.cos(dock.yaw) * sideOff;
  const cz = dock.group.position.z + dock.uz * tAlong - Math.sin(dock.yaw) * sideOff;
  const baseY = 0.1;
  boat.position.set(cx, baseY, cz);
  boat.rotation.order = "YXZ";
  boat.rotation.y = yaw;
  boat.updateMatrixWorld(true);

  const bowWorld = boat.localToWorld(new THREE.Vector3(0.05, 0.42, 1.9));
  const sternWorld = boat.localToWorld(new THREE.Vector3(0, 0.42, -1.9));
  const postWorld = dock.localToWorld(-1.09, 0.9, 7.6);
  const midWorld = bowWorld.clone().lerp(postWorld, 0.5);
  midWorld.y = Math.min(bowWorld.y, postWorld.y) - 0.38;
  const sideSag = new THREE.Vector3(-dock.uz, 0, dock.ux).multiplyScalar(0.16);
  midWorld.add(sideSag);
  const ropeCurve = new THREE.CatmullRomCurve3([bowWorld, midWorld, postWorld]);
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#c8ae85", roughness: 0.94 });
  const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 20, 0.022, 6, false), ropeMat);
  rope.castShadow = true;

  // mooring line from the stern to a far pile as well
  const sternPost = dock.localToWorld(-1.09, 0.9, 5.15);
  const mid2 = sternWorld.clone().lerp(sternPost, 0.5);
  mid2.y = Math.min(sternWorld.y, sternPost.y) - 0.32;
  const rope2 = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([sternWorld, mid2, sternPost]), 16, 0.02, 6, false),
    ropeMat
  );
  rope2.castShadow = true;

  // foam ring around the hull on the water surface
  const foamMat = new THREE.MeshBasicMaterial({
    map: tex.foamRing,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    color: "#ffffff",
  });
  const foamGeo = new THREE.PlaneGeometry(1, 1);
  foamGeo.rotateX(-Math.PI / 2);
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.set(cx, 0.032, cz);
  foam.scale.set(2.55, 1, 5.3);
  foam.rotation.y = yaw;
  foam.renderOrder = 2;
  foam.layers.set(1);

  return { boat, baseY, rope, rope2, foam, foamMat, cx, cz };
}

// ─────────────────────────────────────────────────────────────────────
//  CLOTHESLINE
// ─────────────────────────────────────────────────────────────────────

function makeGarmentTexture(kind) {
  return canvasTex(256, 320, (ctx, W, H) => {
    const rng = mulberry32(kind === "gi" ? 10 : kind === "pants" ? 21 : kind === "shirt" ? 32 : 43);
    const fill = (col) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, 0, W, H);
    };
    if (kind === "gi") {
      fill("#f4eee2");
      // soft folds
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgba(120,110,95,${0.04 + rng() * 0.05})`;
        ctx.fillRect(rng() * W, 0, 3 + rng() * 10, H);
      }
      // V-collar
      ctx.strokeStyle = "#d7cdbb";
      ctx.lineWidth = 20;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(W * 0.25, 0);
      ctx.lineTo(W * 0.5, H * 0.42);
      ctx.lineTo(W * 0.75, 0);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(W * 0.27, 0);
      ctx.lineTo(W * 0.5, H * 0.4);
      ctx.stroke();
      // blue belt
      ctx.fillStyle = "#2e6b91";
      ctx.fillRect(0, H * 0.68, W, 30);
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(0, H * 0.68, W, 5);
    } else if (kind === "pants") {
      fill("#ef8438");
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = `rgba(110,45,10,${0.05 + rng() * 0.06})`;
        ctx.fillRect(rng() * W, 0, 4 + rng() * 12, H);
      }
      ctx.fillStyle = "#d86f28";
      ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = "#f8b06b";
      ctx.fillRect(0, 4, W, 6);
      // crease & cuffs
      ctx.fillStyle = "rgba(120,50,12,0.25)";
      ctx.fillRect(W * 0.5 - 4, 80, 8, H - 110);
      ctx.fillStyle = "#f7a259";
      ctx.fillRect(0, H - 26, W, 26);
      ctx.fillStyle = "#2d5a7a";
      ctx.beginPath();
      ctx.moveTo(W * 0.5, 34);
      ctx.lineTo(W * 0.38, 120);
      ctx.lineTo(W * 0.43, 122);
      ctx.lineTo(W * 0.53, 44);
      ctx.fill();
    } else if (kind === "shirt") {
      fill("#3f97a3");
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgba(10,60,70,${0.05 + rng() * 0.06})`;
        ctx.fillRect(rng() * W, 0, 4 + rng() * 8, H);
      }
      ctx.fillStyle = "#f6ead4";
      ctx.fillRect(0, H * 0.26, W, 18);
      ctx.fillRect(0, H * 0.34, W, 6);
      ctx.fillRect(0, H * 0.78, W, 12);
      // neckline
      ctx.fillStyle = "#2a7580";
      ctx.beginPath();
      ctx.ellipse(W * 0.5, 0, 48, 34, 0, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = "#f6ead4";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, 2, 52, 32, 0, 0, Math.PI);
      ctx.stroke();
    } else {
      fill("#f2c14e");
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? "#f7e6c2" : "#e46a54";
        ctx.fillRect(0, 26 + i * 34, W, 10);
      }
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = `rgba(100,70,10,${0.04 + rng() * 0.05})`;
        ctx.fillRect(rng() * W, 0, 4 + rng() * 10, H);
      }
      ctx.fillStyle = "#e2aa3c";
      ctx.fillRect(0, H - 22, W, 22);
      ctx.fillRect(0, 0, W, 22);
    }
    // hanging shading
    const shade = ctx.createLinearGradient(0, 0, W, 0);
    shade.addColorStop(0, "rgba(0,0,0,0.16)");
    shade.addColorStop(0.18, "rgba(255,255,255,0.06)");
    shade.addColorStop(0.5, "rgba(0,0,0,0.04)");
    shade.addColorStop(0.82, "rgba(255,255,255,0.05)");
    shade.addColorStop(1, "rgba(0,0,0,0.16)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  });
}

function buildClothesline(tex) {
  const root = new THREE.Group();
  root.name = "Clothesline";
  const P1 = { x: 3.55, z: -2.68 };
  const P2 = { x: 5.8, z: -1.5 };
  const h1 = terrainHeight(P1.x, P1.z);
  const h2 = terrainHeight(P2.x, P2.z);
  const poleH = 2.08;
  const postMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 0.7, 2.3), color: "#c9b59a", roughness: 0.9 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#d3ba92", roughness: 0.95 });
  const beamMat = new THREE.MeshStandardMaterial({ color: "#b59c7f", roughness: 0.9 });

  for (const [p, h] of [
    [P1, h1],
    [P2, h2],
  ]) {
    addCyl(root, postMat, 0.052, 0.06, poleH, 10, p.x, h + poleH / 2 - 0.05, p.z);
    addBox(root, beamMat, 0.72, 0.055, 0.07, p.x, h + poleH - 0.12, p.z, { ry: 0.45 });
  }

  const A = new THREE.Vector3(P1.x, h1 + poleH - 0.14, P1.z);
  const B = new THREE.Vector3(P2.x, h2 + poleH - 0.14, P2.z);
  const mid = A.clone().lerp(B, 0.5);
  mid.y -= 0.16;
  const lineCurve = new THREE.CatmullRomCurve3([A, mid, B]);
  const line = new THREE.Mesh(new THREE.TubeGeometry(lineCurve, 28, 0.014, 6, false), ropeMat);
  line.castShadow = true;
  root.add(line);

  const dirXZ = new THREE.Vector2(B.x - A.x, B.z - A.z);
  const half = dirXZ.length() / 2;
  dirXZ.normalize();
  const yaw = -Math.atan2(dirXZ.y, dirXZ.x); // maps local +X to dirXZ, +Z roughly toward the camera
  const clothGroup = new THREE.Group();
  clothGroup.position.copy(mid);
  clothGroup.rotation.y = yaw;
  root.add(clothGroup);

  const garments = [
    { kind: "pants", x: -0.62, w: 0.48, h: 0.74, phase: 0.2 },
    { kind: "gi", x: 0.02, w: 0.58, h: 0.68, phase: 1.4 },
    { kind: "towel", x: 0.58, w: 0.42, h: 0.66, phase: 2.3 },
    { kind: "shirt", x: 0.93, w: 0.4, h: 0.58, phase: 3.1 },
  ];
  const animators = [];
  const pinMat = new THREE.MeshStandardMaterial({ color: "#d8bd94", roughness: 0.8 });

  for (const g of garments) {
    const texCloth = makeGarmentTexture(g.kind);
    const geo = new THREE.PlaneGeometry(g.w, g.h, 9, 8);
    geo.translate(0, -g.h / 2 - 0.025, 0);
    const base = geo.attributes.position.array.slice();
    const mat = new THREE.MeshStandardMaterial({ map: texCloth, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    const cloth = new THREE.Mesh(geo, mat);
    const sag = 0.16 * Math.pow(g.x / half, 2);
    cloth.position.set(g.x, sag, 0.0);
    cloth.castShadow = true;
    cloth.receiveShadow = false;
    cloth.userData.noBatch = true;
    clothGroup.add(cloth);
    // clothespins
    for (const sx of [-g.w * 0.34, g.w * 0.34]) {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.04), pinMat);
      pin.position.set(g.x + sx, sag + 0.012, 0.018);
      clothGroup.add(pin);
    }
    animators.push({ geo, base, w: g.w, h: g.h, phase: g.phase });
  }

  // laundry basket at the foot of the far post
  const basket = new THREE.Group();
  const bx = 5.25;
  const bz = -1.62;
  const bh = terrainHeight(bx, bz);
  basket.position.set(bx, bh, bz);
  const basketMat = new THREE.MeshStandardMaterial({ color: "#c9ad7f", roughness: 0.92 });
  const basketMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.24, 0.34, 14, 1, true), basketMat);
  basketMesh.material.side = THREE.DoubleSide;
  basketMesh.position.y = 0.17;
  basketMesh.castShadow = true;
  basket.add(basketMesh);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.032, 8, 18), basketMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.34;
  rim.castShadow = true;
  basket.add(rim);
  const baseDisc = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), basketMat);
  baseDisc.rotation.x = -Math.PI / 2;
  baseDisc.position.y = 0.03;
  basket.add(baseDisc);
  const laundry = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 1), new THREE.MeshStandardMaterial({ color: "#e9e2d3", roughness: 0.9 }));
  laundry.scale.set(1.05, 0.55, 1.0);
  laundry.position.y = 0.33;
  laundry.castShadow = true;
  laundry.receiveShadow = true;
  basket.add(laundry);
  const laundry2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshStandardMaterial({ color: "#e8833f", roughness: 0.9 }));
  laundry2.position.set(0.1, 0.39, 0.05);
  laundry2.scale.set(1.0, 0.6, 0.9);
  laundry2.castShadow = true;
  basket.add(laundry2);
  basket.rotation.y = 0.4;
  root.add(basket);

  function update(t) {
    for (const a of animators) {
      const pos = a.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = a.base[i * 3];
        const y = a.base[i * 3 + 1];
        const hang = clamp((-y - 0.025) / a.h, 0, 1);
        const w1 = Math.sin(x * 11.0 + y * 5.5 + t * 2.1 + a.phase) * 0.036;
        const w2 = Math.sin(t * 1.3 + a.phase + x * 3.0) * 0.03;
        const z = (w1 + w2) * Math.pow(hang, 0.85);
        const xOff = Math.sin(t * 1.7 + a.phase) * 0.025 * hang * hang;
        pos.setXYZ(i, x + xOff, y, z);
      }
      pos.needsUpdate = true;
      a.geo.computeVertexNormals();
    }
  }

  return { group: root, update };
}

// ─────────────────────────────────────────────────────────────────────
//  MAILBOX & RAIN BARREL
// ─────────────────────────────────────────────────────────────────────

function buildMailbox() {
  const g = new THREE.Group();
  const x = 6.25;
  const z = 5.15;
  const h = terrainHeight(x, z);
  g.position.set(x, h, z);
  g.rotation.y = -0.45;
  const whiteMat = new THREE.MeshStandardMaterial({ color: "#f2eadb", roughness: 0.72 });
  const blueMat = new THREE.MeshStandardMaterial({ color: "#2d6b9a", roughness: 0.5, envMapIntensity: 0.7 });
  const blueDark = new THREE.MeshStandardMaterial({ color: "#23547a", roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: "#d83a3f", roughness: 0.55 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#2a3034", roughness: 0.5, metalness: 0.5 });

  addBox(g, whiteMat, 0.36, 0.05, 0.36, 0, 0.025, 0);
  addCyl(g, whiteMat, 0.045, 0.052, 0.95, 8, 0, 0.5, 0);
  addBox(g, blueMat, 0.3, 0.22, 0.54, 0, 1.06, 0);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.55, 16), blueMat);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, 1.16, 0);
  top.castShadow = true;
  g.add(top);
  addBox(g, blueDark, 0.24, 0.28, 0.025, 0, 1.1, 0.278);
  addBox(g, ironMat, 0.08, 0.03, 0.025, 0, 1.08, 0.3);
  addBox(g, whiteMat, 0.34, 0.045, 0.56, 0, 0.95, 0);
  // red flag
  addBox(g, redMat, 0.028, 0.3, 0.028, 0.17, 1.28, 0.12);
  addBox(g, redMat, 0.15, 0.095, 0.028, 0.245, 1.39, 0.12);
  addCyl(g, redMat, 0.028, 0.028, 0.03, 8, 0.17, 1.28, 0.12, { rx: Math.PI / 2 });
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

function buildRainBarrel(tex) {
  const g = new THREE.Group();
  const x = HOUSE.x - 3.32;
  const z = HOUSE.z + 3.15;
  g.position.set(x, terrainHeight(x, z), z);
  const staveMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 2, 0.9), color: "#a68a6b", roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#3a3c3e", roughness: 0.55, metalness: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.72, 16), staveMat);
  body.position.y = 0.36;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  for (const y of [0.15, 0.58]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.262 - (0.58 - y) * 0.02, 0.018, 6, 20), ironMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    hoop.castShadow = true;
    g.add(hoop);
  }
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.228, 20),
    new THREE.MeshStandardMaterial({ color: "#1f4a5f", roughness: 0.06, metalness: 0.55, envMapIntensity: 1.4 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.715;
  g.add(water);
  const spigot = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8), ironMat);
  spigot.rotation.x = Math.PI / 2;
  spigot.position.set(0, 0.24, 0.285);
  spigot.castShadow = true;
  g.add(spigot);
  // a small green sprig tucked beside the barrel
  const leaf = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.16, 1),
    new THREE.MeshStandardMaterial({ color: "#5b8a3d", roughness: 0.85 })
  );
  leaf.position.set(0.3, 0.12, 0.16);
  leaf.scale.set(1.1, 0.9, 1.0);
  leaf.castShadow = true;
  g.add(leaf);
  return g;
}

// ─────────────────────────────────────────────────────────────────────
//  BEACH SET: umbrella, loungers, table, drink, towel, cooler
// ─────────────────────────────────────────────────────────────────────

function makeUmbrellaTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext("2d");
  const cols = ["#e65f4e", "#f7ecd7"];
  const n = 16;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = cols[i % 2];
    ctx.fillRect((i / n) * 512, 0, 512 / n + 1, 64);
    ctx.fillStyle = "rgba(40, 20, 15, 0.1)";
    ctx.fillRect((i / n) * 512, 0, 2, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function makeLounger(tex, cushionColor, woodMat) {
  const g = new THREE.Group();
  const len = 1.85;
  const w = 0.66;
  // base frame
  for (const sx of [-1, 1]) {
    addBox(g, woodMat, 0.06, 0.065, 1.25, sx * (w / 2 + 0.035), 0.37, 0.27);
  }
  for (const [lx, lz] of [
    [-1, 0.82],
    [1, 0.82],
    [-1, -0.28],
    [1, -0.28],
  ]) {
    addBox(g, woodMat, 0.055, 0.36, 0.055, lx * (w / 2 + 0.03), 0.18, lz);
  }
  addBox(g, woodMat, w + 0.1, 0.055, 0.06, 0, 0.3, 0.82);
  addBox(g, woodMat, w + 0.1, 0.055, 0.06, 0, 0.3, -0.22);
  // seat slats
  for (let i = 0; i < 8; i++) {
    const z = -0.28 + i * 0.155;
    addBox(g, woodMat, w, 0.035, 0.085, 0, 0.39, z);
  }
  const cushionMat = new THREE.MeshStandardMaterial({ color: cushionColor, roughness: 0.88 });
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(w - 0.03, 0.085, 1.22), cushionMat);
  seatCushion.position.set(0, 0.455, 0.28);
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  g.add(seatCushion);
  // rolled pillow at the hinge
  const pillow = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, w - 0.12, 12), cushionMat);
  pillow.rotation.z = Math.PI / 2;
  pillow.position.set(0, 0.53, -0.28);
  pillow.castShadow = true;
  g.add(pillow);

  // backrest group, tilted up at the head end
  const back = new THREE.Group();
  back.position.set(0, 0.41, -0.33);
  back.rotation.x = 0.72;
  g.add(back);
  for (const sx of [-1, 1]) addBox(back, woodMat, 0.06, 0.06, 0.86, sx * (w / 2 + 0.035), 0.0, -0.41);
  for (let i = 0; i < 5; i++) addBox(back, woodMat, w, 0.035, 0.095, 0, 0.01, -0.08 - i * 0.165);
  // support strut
  addBox(g, woodMat, 0.055, 0.62, 0.055, -w / 2 - 0.03, 0.62, -0.72, { rx: -0.35 });
  addBox(g, woodMat, 0.055, 0.62, 0.055, w / 2 + 0.03, 0.62, -0.72, { rx: -0.35 });
  const backCushion = new THREE.Mesh(new THREE.BoxGeometry(w - 0.03, 0.075, 0.8), cushionMat);
  backCushion.position.set(0, 0.075, -0.42);
  backCushion.castShadow = true;
  backCushion.receiveShadow = true;
  back.add(backCushion);
  // folded towel on the foot of the bed
  const towel = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.16, 0.045, 0.34),
    new THREE.MeshStandardMaterial({ color: "#f5ead6", roughness: 0.92 })
  );
  towel.position.set(0, 0.52, 0.64);
  towel.castShadow = true;
  g.add(towel);
  return g;
}

function buildBeachSet(tex) {
  const group = new THREE.Group();
  group.name = "BeachSet";
  const woodMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 0.3, 1.2), color: "#e6d4b8", roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: "#f7f0e1", roughness: 0.62 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#2a3034", roughness: 0.5, metalness: 0.5 });

  // loungers
  const l1 = makeLounger(tex, "#2f8898", woodMat);
  l1.position.set(-5.3, terrainHeight(-5.3, 4.05) + 0.01, 4.05);
  l1.rotation.y = 0.24;
  group.add(l1);
  const l2 = makeLounger(tex, "#e26350", woodMat);
  l2.position.set(-3.78, terrainHeight(-3.78, 4.42) + 0.01, 4.42);
  l2.rotation.y = -0.06;
  group.add(l2);

  // umbrella
  const ux = -4.52;
  const uz = 4.68;
  const uh = terrainHeight(ux, uz);
  const umbrella = new THREE.Group();
  umbrella.position.set(ux, uh, uz);
  umbrella.rotation.z = 0.035;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.52, 10), trimMat);
  pole.position.y = 1.26;
  pole.castShadow = true;
  umbrella.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 16), new THREE.MeshStandardMaterial({ color: "#bdb3a3", roughness: 0.9 }));
  base.position.y = 0.035;
  base.castShadow = true;
  base.receiveShadow = true;
  umbrella.add(base);
  const canopyMat = new THREE.MeshStandardMaterial({
    map: makeUmbrellaTexture(),
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.95, 0.56, 24, 1, true), canopyMat);
  canopy.position.y = 2.26;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  umbrella.add(canopy);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), trimMat);
  finial.position.y = 2.56;
  finial.castShadow = true;
  umbrella.add(finial);
  // underside pole collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.08, 12), trimMat);
  collar.position.y = 1.99;
  umbrella.add(collar);
  group.add(umbrella);

  // little round table + coconut drink
  const tx = -4.52;
  const tz = 3.94;
  const th = terrainHeight(tx, tz);
  const table = new THREE.Group();
  table.position.set(tx, th, tz);
  const topMat = new THREE.MeshStandardMaterial({ map: cloneTex(tex.wood, 0.8, 0.8), color: "#d3b48c", roughness: 0.78 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.045, 18), topMat);
  top.position.y = 0.54;
  top.castShadow = true;
  top.receiveShadow = true;
  table.add(top);
  addCyl(table, woodMat, 0.035, 0.05, 0.52, 10, 0, 0.27, 0);
  addCyl(table, woodMat, 0.21, 0.23, 0.035, 14, 0, 0.02, 0);
  // coconut drink
  const coconut = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 14, 10),
    new THREE.MeshStandardMaterial({ color: "#7c8a4c", roughness: 0.85 })
  );
  coconut.scale.set(1, 0.92, 1);
  coconut.position.set(-0.05, 0.675, 0.03);
  coconut.castShadow = true;
  table.add(coconut);
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), new THREE.MeshStandardMaterial({ color: "#e8504f", roughness: 0.5 }));
  straw.position.set(0.0, 0.83, 0.02);
  straw.rotation.z = -0.32;
  table.add(straw);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 5), trimMat);
  stick.position.set(-0.13, 0.83, 0.02);
  stick.rotation.z = 0.35;
  table.add(stick);
  const parasol = new THREE.Mesh(
    new THREE.ConeGeometry(0.115, 0.055, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: "#ef6b58", roughness: 0.7, side: THREE.DoubleSide })
  );
  parasol.position.set(-0.17, 0.94, 0.02);
  parasol.rotation.z = 0.35;
  table.add(parasol);
  group.add(table);

  // cooler
  const cooler = new THREE.Group();
  const cx = -3.05;
  const cz = 4.0;
  cooler.position.set(cx, terrainHeight(cx, cz), cz);
  cooler.rotation.y = 0.35;
  const coolerBodyMat = new THREE.MeshStandardMaterial({ color: "#eef0ea", roughness: 0.5, envMapIntensity: 0.6 });
  const coolerLidMat = new THREE.MeshStandardMaterial({ color: "#2e7d94", roughness: 0.45, envMapIntensity: 0.6 });
  addBox(cooler, coolerBodyMat, 0.62, 0.34, 0.4, 0, 0.17, 0);
  addBox(cooler, coolerLidMat, 0.66, 0.1, 0.44, 0, 0.39, 0);
  addBox(cooler, ironMat, 0.04, 0.12, 0.04, -0.34, 0.32, 0.12, { rz: 0.2 });
  addBox(cooler, ironMat, 0.04, 0.12, 0.04, 0.34, 0.32, 0.12, { rz: -0.2 });
  addBox(cooler, trimMat, 0.74, 0.035, 0.045, 0, 0.4, 0.12);
  group.add(cooler);

  // beach towel conformed to the sand/grass
  const towelGeo = new THREE.PlaneGeometry(0.92, 1.7, 5, 9);
  towelGeo.rotateX(-Math.PI / 2);
  const tp = towelGeo.attributes.position;
  const tx0 = -2.55;
  const tz0 = 5.15;
  const yaw = 0.32;
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (let i = 0; i < tp.count; i++) {
    const lx = tp.getX(i);
    const lz = tp.getZ(i);
    const wx = tx0 + lx * cs + lz * sn;
    const wz = tz0 - lx * sn + lz * cs;
    tp.setXYZ(i, wx, terrainHeight(wx, wz) + 0.032, wz);
  }
  towelGeo.computeVertexNormals();
  const towel = new THREE.Mesh(
    towelGeo,
    new THREE.MeshStandardMaterial({ map: tex.towel, roughness: 0.94, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  towel.receiveShadow = true;
  towel.castShadow = false;
  group.add(towel);

  return group;
}

// ─────────────────────────────────────────────────────────────────────
//  SEA TURTLE
// ─────────────────────────────────────────────────────────────────────

function buildTurtle(tex) {
  const g = new THREE.Group();
  const shellTex = cloneTex(tex.turtleShell, 1, 1);
  const shellMat = new THREE.MeshStandardMaterial({ map: shellTex, roughness: 0.55, metalness: 0.02, envMapIntensity: 0.7 });
  const rimMat = new THREE.MeshStandardMaterial({ color: "#a7a273", roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: "#7f8f5c", roughness: 0.78 });
  const skinLight = new THREE.MeshStandardMaterial({ color: "#9aa874", roughness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#121511", roughness: 0.3 });

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 22, 14), shellMat);
  shell.scale.set(1, 0.5, 1.24);
  shell.position.y = 0.07;
  shell.castShadow = true;
  g.add(shell);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 8, 28), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1, 1.22, 1);
  rim.position.y = 0.045;
  rim.castShadow = true;
  g.add(rim);

  const plastron = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 10), new THREE.MeshStandardMaterial({ color: "#d9c99f", roughness: 0.85 }));
  plastron.scale.set(0.9, 0.3, 1.15);
  plastron.position.y = -0.02;
  g.add(plastron);

  // head & neck
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skinMat);
  neck.scale.set(0.95, 0.8, 1.3);
  neck.position.set(0, 0.1, 0.5);
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), skinLight);
  head.scale.set(1, 0.9, 1.25);
  head.position.set(0, 0.15, 0.7);
  head.castShadow = true;
  g.add(head);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), darkMat);
    eye.position.set(sx * 0.088, 0.2, 0.8);
    g.add(eye);
    // beak corner
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), skinMat);
    cheek.position.set(sx * 0.075, 0.13, 0.82);
    cheek.scale.set(0.8, 0.8, 1.1);
    g.add(cheek);
  }

  // flippers — pivots at the shell edges
  const flipperGeo = new THREE.SphereGeometry(1, 10, 8);
  flipperGeo.translate(0.5, 0, 0);
  const flippers = [];
  const addFlipper = (sx, px, pz, len, width, rotY, phase) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, 0.055, pz);
    pivot.rotation.y = rotY;
    const f = new THREE.Mesh(flipperGeo, skinMat);
    f.scale.set(len, 0.04, width);
    f.position.x = 0;
    f.castShadow = true;
    pivot.add(f);
    g.add(pivot);
    flippers.push({ pivot, sx, baseY: rotY, phase, front: true });
  };
  addFlipper(1, 0.42, 0.28, 0.62, 0.2, 0.62, 0.0);
  addFlipper(-1, -0.42, 0.28, 0.62, 0.2, Math.PI - 0.62, 0.0);
  addFlipper(1, 0.3, -0.5, 0.36, 0.15, 1.0, 1.2);
  addFlipper(-1, -0.3, -0.5, 0.36, 0.15, Math.PI - 1.0, 1.2);

  // tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.28, 8), skinMat);
  tail.rotation.x = -Math.PI / 2 - 0.2;
  tail.position.set(0, 0.065, -0.68);
  g.add(tail);

  // gentle foam ripple around it
  const foamGeo = new THREE.PlaneGeometry(1, 1);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.MeshBasicMaterial({ map: tex.foamRing, transparent: true, opacity: 0.3, depthWrite: false, color: "#ffffff" });
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.set(0, -0.045, -0.05);
  foam.scale.set(1.85, 1, 2.35);
  foam.renderOrder = 2;
  g.add(foam);

  g.scale.setScalar(0.92);

  const state = { angle: 0.8, cx: -2.05, cz: 10.2, r: 0.98 };
  function update(t) {
    const a = t * 0.115 + state.angle;
    const x = state.cx + Math.cos(a) * state.r;
    const z = state.cz + Math.sin(a) * state.r * 0.78;
    const dx = -Math.sin(a) * state.r;
    const dz = Math.cos(a) * state.r * 0.78;
    g.position.set(x, 0.015 + Math.sin(t * 1.3 + 0.4) * 0.018, z);
    g.rotation.y = Math.atan2(dx, dz);
    g.rotation.z = Math.sin(t * 0.9) * 0.035;
    for (const f of flippers) {
      const flap = Math.sin(t * 1.65 + f.phase + a * 2.0) * (f.front ? 0.22 : 0.13);
      f.pivot.rotation.z = 0.02 + flap;
    }
    foamMat.opacity = 0.24 + 0.06 * Math.sin(t * 1.2 + 0.7);
  }

  setLayerDeep(g, 1, { castShadow: false });
  g.userData.noBatch = true;
  return { group: g, update };
}

// ─────────────────────────────────────────────────────────────────────
//  SEAGULLS
// ─────────────────────────────────────────────────────────────────────

function buildGulls() {
  const group = new THREE.Group();
  group.name = "Seagulls";
  const whiteMat = new THREE.MeshStandardMaterial({ color: "#f6f3ea", roughness: 0.82 });
  const grayMat = new THREE.MeshStandardMaterial({ color: "#c6ccd2", roughness: 0.82 });
  const beakMat = new THREE.MeshStandardMaterial({ color: "#f2a13a", roughness: 0.6 });

  function wingGeometry(dir) {
    const g = new THREE.BufferGeometry();
    const verts = [
      0, 0, 0.1,
      dir * 0.62, 0, 0.14,
      dir * 0.34, 0, -0.14,
      0, 0, -0.08,
      dir * 0.62, 0, 0.14,
      dir * 0.36, 0, -0.2,
    ];
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  const specs = [
    { R: 21, h: 14.5, speed: 0.115, phase: 0.3, cx: 2, cz: -1, squash: 0.72, scale: 1.25, flap: 4.6 },
    { R: 27, h: 18.5, speed: -0.085, phase: 2.2, cx: -1, cz: 1, squash: 0.8, scale: 1.35, flap: 4.1 },
    { R: 16.5, h: 11.8, speed: 0.16, phase: 4.1, cx: 0, cz: -2, squash: 0.7, scale: 1.05, flap: 5.2 },
    { R: 31, h: 21, speed: -0.07, phase: 5.2, cx: 3, cz: 2, squash: 0.76, scale: 1.4, flap: 3.9 },
    { R: 23.5, h: 16.2, speed: 0.1, phase: 1.3, cx: -2, cz: -1, squash: 0.74, scale: 1.18, flap: 4.8 },
  ];

  const gulls = [];
  for (const s of specs) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), whiteMat);
    body.scale.set(0.82, 0.72, 2.5);
    body.castShadow = true;
    bird.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 9, 7), whiteMat);
    head.position.set(0, 0.035, 0.29);
    bird.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 6), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.025, 0.39);
    bird.add(beak);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.2), grayMat);
    tail.position.set(0, 0.01, -0.33);
    bird.add(tail);

    const wingL = new THREE.Group();
    wingL.position.set(0.05, 0.04, 0.02);
    const wl = new THREE.Mesh(wingGeometry(1), grayMat);
    wl.material = new THREE.MeshStandardMaterial({ color: "#e9ecec", roughness: 0.82, side: THREE.DoubleSide });
    wl.castShadow = true;
    wingL.add(wl);
    const wingR = new THREE.Group();
    wingR.position.set(-0.05, 0.04, 0.02);
    const wr = new THREE.Mesh(wingGeometry(-1), wl.material);
    wr.castShadow = true;
    wingR.add(wr);
    bird.add(wingL, wingR);
    bird.scale.setScalar(s.scale);
    group.add(bird);
    gulls.push({ bird, wingL, wingR, spec: s });
  }

  function update(t) {
    for (const g of gulls) {
      const s = g.spec;
      const a = t * s.speed + s.phase;
      const x = s.cx + Math.cos(a) * s.R;
      const z = s.cz + Math.sin(a) * s.R * s.squash;
      const y = s.h + Math.sin(t * 0.7 + s.phase) * 1.1;
      const vx = -Math.sin(a) * s.speed * s.R;
      const vz = Math.cos(a) * s.speed * s.R * s.squash;
      g.bird.position.set(x, y, z);
      g.bird.rotation.y = Math.atan2(vx, vz);
      g.bird.rotation.z = -Math.sign(s.speed) * 0.22;
      const flap = Math.sin(t * s.flap + s.phase) * 0.5;
      g.wingL.rotation.z = 0.12 + flap;
      g.wingR.rotation.z = -0.12 - flap;
    }
  }

  setLayerDeep(group, 1, { castShadow: false });
  group.userData.noBatch = true;
  return { group, update };
}

// ─────────────────────────────────────────────────────────────────────
//  ASSEMBLE
// ─────────────────────────────────────────────────────────────────────

export function buildProps(tex) {
  const root = new THREE.Group();
  root.name = "Props";
  const glowMats = [];
  const lights = [];

  const dock = buildDock(tex);
  root.add(dock.group);
  glowMats.push(...dock.glowMats);
  lights.push(...dock.lights);

  const boatSet = buildBoatAndMooring(tex, dock);
  root.add(boatSet.boat, boatSet.rope, boatSet.rope2, boatSet.foam);

  const clothesline = buildClothesline(tex);
  root.add(clothesline.group);

  root.add(buildMailbox());
  root.add(buildRainBarrel(tex));
  root.add(buildBeachSet(tex));

  const turtle = buildTurtle(tex);
  root.add(turtle.group);

  const gulls = buildGulls();
  root.add(gulls.group);

  function update(t, dt) {
    // rowboat bobbing on the swell
    const b = boatSet.boat;
    b.position.y = boatSet.baseY + Math.sin(t * 1.05 + 0.7) * 0.035 + Math.sin(t * 0.63 + 0.2) * 0.018;
    b.rotation.x = Math.sin(t * 0.72 + 0.4) * 0.022;
    b.rotation.z = Math.sin(t * 0.88 + 1.1) * 0.04;
    boatSet.foamMat.opacity = 0.26 + 0.08 * Math.sin(t * 0.8 + 0.4);
    const fs = 1 + 0.025 * Math.sin(t * 0.8);
    boatSet.foam.scale.set(2.55 * fs, 1, 5.3 * fs);
    dock.foamMat.opacity = 0.3 + 0.06 * Math.sin(t * 1.1);

    clothesline.update(t);
    turtle.update(t);
    gulls.update(t);
  }

  return { group: root, glowMats, lights, boat: boatSet.boat, dock, update };
}
