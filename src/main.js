import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ISLAND, clamp, lerp, terrainHeight, easeInOutCubic, easeOutCubic } from "./utils.js";
import * as TX from "./textures.js";
import { PlanarOcean } from "./ocean.js";
import { buildTerrain } from "./terrain.js";
import { buildHouse } from "./house.js";
import { buildPalms } from "./palms.js";
import { buildProps } from "./props.js";
import { SkySystem, MODE_INFO } from "./sky.js";
import { createKamehameha } from "./kamehameha.js";
import { AudioEngine } from "./audio.js";
import { batchStatic } from "./batch.js";
import { AdaptiveResolution } from "./perf.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const ui = {
  loader: $("#loader"),
  loaderBar: $("#loaderBar"),
  loaderStatus: $("#loaderStatus"),
  modeSwitch: $("#modeSwitch"),
  soundToggle: $("#soundToggle"),
  localTime: $("#localTime"),
  viewDock: $("#viewDock"),
  kameBtn: $("#kameBtn"),
  kameLabel: null,
  toast: $("#toast"),
  fatal: $("#fatal"),
  app: $("#app"),
  canvasWrap: $("#canvas-wrap"),
  brandHome: $("#brandHome"),
};

const state = {
  mode: "day",
  view: 0,
  time: 0,
  last: 0,
  ready: false,
  soundOn: false,
  userMoved: false,
};

const VIEWS = [
  { name: "Island", pos: [15.0, 6.0, 28.4], target: [2.7, 2.7, -0.2], fov: 36 },
  { name: "Beachfront", pos: [9.6, 1.75, 21.0], target: [-0.2, 3.15, -0.3], fov: 33 },
  { name: "Porch", pos: [5.9, 3.6, 15.7], target: [-0.55, 3.3, 1.8], fov: 37 },
  { name: "Dock", pos: [22.8, 3.6, 18.2], target: [6.4, 2.2, 4.2], fov: 38 },
  { name: "Bird's-eye", pos: [6.5, 31.5, 26.0], target: [2.4, 0.2, 2.0], fov: 36 },
];

const audio = new AudioEngine();
const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function setLoader(progress, text) {
  if (ui.loaderBar) ui.loaderBar.style.width = `${progress}%`;
  if (text && ui.loaderStatus) ui.loaderStatus.textContent = text;
}

function showFatal(err) {
  console.error("Kame House failed to start:", err);
  if (ui.fatal) ui.fatal.hidden = false;
  if (ui.loader) ui.loader.classList.add("is-hidden");
}

async function prepareFonts() {
  if (!document.fonts) return;
  const jobs = Promise.allSettled([
    document.fonts.load('400 110px "Bangers"'),
    document.fonts.load('400 40px "Bebas Neue"'),
    document.fonts.load('600 16px "Manrope"'),
    document.fonts.load('600 26px "Caveat"'),
  ]);
  const timeout = new Promise((resolve) => setTimeout(resolve, 2400));
  await Promise.race([jobs, timeout]);
}

function makeFallbackNormalTexture() {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      const nx = 0.45 * Math.sin(u * 3 + Math.sin(v * 2) * 1.5) + 0.3 * Math.sin(v * 5 + u * 2);
      const ny = 0.45 * Math.cos(v * 3 + Math.sin(u * 2) * 1.5) + 0.3 * Math.cos(u * 5 - v * 2);
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx * 0.5 - ny * ny * 0.5));
      const i = (y * S + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// ── toast ─────────────────────────────────────────────────────────────

let toastTimer = 0;
function showToast(text, { kame = false, duration = 2200 } = {}) {
  if (!ui.toast) return;
  clearTimeout(toastTimer);
  ui.toast.textContent = text;
  ui.toast.classList.toggle("is-kame", kame);
  ui.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    ui.toast.classList.remove("is-visible");
  }, duration);
}

// ── boot ──────────────────────────────────────────────────────────────

async function boot() {
  setLoader(6, "Charting the reef…");
  await nextFrame();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      powerPreference: "high-performance",
      antialias: false,
      alpha: false,
      stencil: false,
    });
  } catch (err) {
    showFatal(err);
    return;
  }

  const coarsePointer = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const deviceMemory = navigator.deviceMemory || 8;
  const cpuCores = navigator.hardwareConcurrency || 8;
  let gpuLabel = "";
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    gpuLabel = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (err) {
    gpuLabel = "";
  }
  const softwareGL = /swiftshader|llvmpipe|software|basic render/i.test(gpuLabel);
  const constrained = coarsePointer || deviceMemory <= 4 || cpuCores <= 4 || softwareGL;

  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Shadows only need refreshing when the sun/moon moves (time-of-day transition).
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  ui.canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0c3a5c");

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 9600);
  camera.position.set(14, 8, 23);
  camera.layers.enable(1); // layer 1 = foreground details shown in the main view only

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 4.5;
  controls.maxDistance = 48;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.target.set(0.7, 2.65, 0.2);

  let camTween = null;

  function poseForView(index) {
    const base = VIEWS[index];
    const aspect = camera.aspect;
    let factor = 1;
    if (aspect < 1.4) factor = clamp(1.4 / aspect, 1, 1.9);
    const target = new THREE.Vector3(...base.target);
    const pos = new THREE.Vector3(...base.pos);
    pos.sub(target).multiplyScalar(factor).add(target);
    if (factor > 1) pos.y += (factor - 1) * 0.9;
    let fov = base.fov;
    if (aspect < 0.9) fov = Math.min(48, fov * 1.1);
    return { pos, target, fov };
  }

  function updateViewUI() {
    $$(".view-btn").forEach((btn) => {
      const on = Number(btn.dataset.view) === state.view;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function moveCameraTo(pose, { duration = 1.65, ease = easeInOutCubic } = {}) {
    camTween = {
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      fromFov: camera.fov,
      toPos: pose.pos.clone(),
      toTarget: pose.target.clone(),
      toFov: pose.fov,
      t: 0,
      dur: duration,
      ease,
    };
  }

  function setView(index, { immediate = false, duration = 1.65, silent = false } = {}) {
    if (index < 0 || index >= VIEWS.length) return;
    state.view = index;
    state.userMoved = false;
    updateViewUI();
    const pose = poseForView(index);
    if (immediate || reducedMotion) {
      camTween = null;
      camera.position.copy(pose.pos);
      controls.target.copy(pose.target);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      controls.update();
    } else {
      moveCameraTo(pose, { duration });
    }
  }

  // ── ocean normal map ───────────────────────────────────────────────
  setLoader(15, "Filling the lagoon…");
  let waterNormals;
  try {
    const loader = new THREE.TextureLoader();
    const base = import.meta.env.BASE_URL || "/";
    waterNormals = await loader.loadAsync(`${base}textures/waternormals.jpg`);
    waterNormals.wrapS = waterNormals.wrapT = THREE.RepeatWrapping;
    waterNormals.colorSpace = THREE.NoColorSpace;
    waterNormals.anisotropy = 8;
    waterNormals.needsUpdate = true;
  } catch (err) {
    console.warn("Water normal texture unavailable, using procedural fallback.", err);
    waterNormals = makeFallbackNormalTexture();
  }

  // ── composer ───────────────────────────────────────────────────────
  const composerRT = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: constrained ? 2 : 4,
  });
  const composer = new EffectComposer(renderer, composerRT);
  composer.setPixelRatio(1);
  composer.setSize(window.innerWidth, window.innerHeight);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.26, 0.48, 0.92);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // ── ocean ──────────────────────────────────────────────────────────
  const ocean = new PlanarOcean(new THREE.PlaneGeometry(18000, 18000), {
    textureWidth: 768,
    textureHeight: 768,
    waterNormals,
    islandCenter: new THREE.Vector2(0, 0),
    islandRadii: new THREE.Vector2(ISLAND.rx, ISLAND.rz),
  });
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0;
  ocean.name = "Ocean";
  scene.add(ocean);

  // ── textures & sky ─────────────────────────────────────────────────
  setLoader(24, "Painting the sky…");
  await prepareFonts();
  await nextFrame();

  const tex = {
    clapboard: TX.makeClapboardTexture(),
    roofMain: TX.makeRoofTexture(1),
    roof: TX.makeRoofTexture(0),
    wood: TX.makeWoodTexture(),
    walkway: TX.makeWalkwayTexture(),
    brick: TX.makeBrickTexture(),
    glass: TX.makeGlassTexture(),
    warmWindow: TX.makeWarmWindowTexture(),
    shutter: TX.makeShutterTexture(),
    bark: TX.makeBarkTexture(),
    frond: TX.makeFrondTexture(),
    sign: TX.makeSignTexture(),
    cloud: TX.makeCloudTexture(),
    terrainDetail: TX.makeTerrainDetailTexture(),
    towel: TX.makeTowelTexture(),
    flag: TX.makeFlagTexture(),
    turtleShell: TX.makeTurtleShellTexture(),
    foamRing: TX.makeFoamRingTexture(),
  };

  const sky = new SkySystem(scene, renderer, tex, { ocean, bloomPass });

  // ── adaptive render resolution ─────────────────────────────────────
  const perf = {
    constrained,
    softwareGL,
    gpu: gpuLabel,
    coarsePointer,
    cpuCores,
    deviceMemory,
    appliedDpr: 1,
    reflectionSize: 768,
    lowSamples: constrained,
    msaaSamples: constrained ? 2 : 4,
    drops: 0,
    raises: 0,
    log: [],
  };

  function applyRenderResolution(dpr, meta = {}) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.max(0.5, Math.min(1.6, dpr));
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);

    // Drop MSAA from 4x to 2x only once resolution scaling is already needed;
    // restore it when the device has clearly caught up again (hysteresis).
    if (!constrained) {
      const capMax = Math.min(window.devicePixelRatio || 1, 1.5);
      const restoreAt = Math.min(1.08, capMax - 0.015);
      if (pr < 0.84) perf.lowSamples = true;
      else if (pr > restoreAt) perf.lowSamples = false;
    }
    const wantSamples = perf.lowSamples ? 2 : 4;
    if (composerRT.samples !== wantSamples) {
      composerRT.samples = wantSamples;
      composer.renderTarget1.samples = wantSamples;
      composer.renderTarget2.samples = wantSamples;
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();
      perf.msaaSamples = wantSamples;
    }

    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    if (sky && sky.starUniforms) sky.starUniforms.uPixelRatio.value = pr;
    const refl = pr < 0.82 ? 512 : 768;
    if (ocean._reflSize !== refl) ocean.setReflectionSize(refl);
    ocean.idleEvery = pr < 0.82 ? 4 : 3;
    perf.appliedDpr = +pr.toFixed(3);
    perf.reflectionSize = refl;
    if (meta.reason) {
      if (meta.reason === "down") perf.drops++;
      if (meta.reason === "up") perf.raises++;
      perf.log.push({ t: +state.time.toFixed(1), reason: meta.reason, dpr: perf.appliedDpr });
      if (perf.log.length > 20) perf.log.shift();
    }
  }

  const adaptive = new AdaptiveResolution({
    constrained,
    software: softwareGL,
    apply: (dpr, meta) => applyRenderResolution(dpr, meta),
  });
  perf.adaptive = adaptive;
  applyRenderResolution(adaptive.value, { reason: "initial" });

  // ── world ──────────────────────────────────────────────────────────
  setLoader(40, "Raising Turtle Island…");
  await nextFrame();
  const terrain = buildTerrain(tex.terrainDetail);
  scene.add(terrain.group);

  setLoader(55, "Building Kame House…");
  await nextFrame();
  const house = buildHouse(tex);
  scene.add(house.group);

  setLoader(68, "Planting palm trees…");
  await nextFrame();
  const palms = buildPalms(tex);
  scene.add(palms);

  setLoader(79, "Tying up the boat…");
  await nextFrame();
  const props = buildProps(tex);
  scene.add(props.group);

  // Bake thousands of static pieces into a few draw calls per material.
  setLoader(85, "Polishing the island…");
  await nextFrame();
  const bakeStats = {
    terrain: batchStatic(terrain.group),
    house: batchStatic(house.group),
    palms: batchStatic(palms),
    props: batchStatic(props.group),
  };
  scene.updateMatrixWorld(true);

  // warm glow targets & night lights
  const glowMats = [...house.glowMats, ...props.glowMats];
  const warmLights = [];
  for (const l of house.lights) {
    const pl = new THREE.PointLight(l.color, 0, l.distance, 2);
    pl.position.copy(l.pos);
    scene.add(pl);
    warmLights.push({ light: pl, base: l.intensity });
  }
  for (const l of props.lights) {
    const pl = new THREE.PointLight(l.color, 0, l.distance, 2);
    pl.position.copy(l.pos);
    l.parent.add(pl);
    warmLights.push({ light: pl, base: l.intensity });
  }

  // ── Kamehameha ─────────────────────────────────────────────────────
  ui.kameLabel = ui.kameBtn ? ui.kameBtn.querySelector(".kame-label") : null;
  const kame = createKamehameha(scene, {
    onCharge: () => {
      if (ui.kameBtn) ui.kameBtn.classList.add("is-charging");
      if (ui.kameLabel) ui.kameLabel.textContent = "Charging…";
      audio.playCharge();
      showToast("Ka… me… ha… me…", { kame: true, duration: 820 });
    },
    onFire: () => {
      if (ui.kameLabel) ui.kameLabel.textContent = "HAAA!";
      audio.playBlast();
      showToast("KAMEHAMEHA!", { kame: true, duration: 1900 });
    },
    onEnd: () => {
      if (ui.kameBtn) ui.kameBtn.classList.remove("is-charging");
      if (ui.kameLabel) ui.kameLabel.textContent = "Kamehameha";
    },
  });

  const flashEl = document.createElement("div");
  flashEl.id = "kame-flash";
  Object.assign(flashEl.style, {
    position: "absolute",
    inset: "0",
    zIndex: "4",
    pointerEvents: "none",
    background:
      "radial-gradient(circle at 63% 47%, rgba(205,247,255,0.95) 0%, rgba(88,194,255,0.42) 26%, rgba(24,96,214,0.12) 48%, rgba(10,40,120,0) 68%)",
    mixBlendMode: "screen",
    opacity: "0",
    display: "none",
    willChange: "opacity",
  });
  ui.app.appendChild(flashEl);

  // ── UI wiring ──────────────────────────────────────────────────────
  function setMode(mode, { immediate = false, silent = false } = {}) {
    if (!MODE_INFO[mode]) return;
    if (state.mode === mode && !immediate) return;
    state.mode = mode;
    sky.setMode(mode, { immediate: immediate || reducedMotion, duration: 2.0 });
    ocean.pulse();
    $$(".mode-btn").forEach((btn) => {
      const on = btn.dataset.mode === mode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (ui.localTime) ui.localTime.textContent = MODE_INFO[mode].time;
    document.body.dataset.mode = mode;
    if (!silent) showToast(MODE_INFO[mode].toast);
  }

  function cycleMode() {
    const order = ["day", "sunset", "night"];
    setMode(order[(order.indexOf(state.mode) + 1) % order.length]);
  }

  function triggerKame() {
    kame.trigger();
  }

  async function toggleSound() {
    try {
      const on = await audio.toggle();
      state.soundOn = on;
      if (ui.soundToggle) {
        ui.soundToggle.classList.toggle("is-on", on);
        ui.soundToggle.setAttribute("aria-pressed", on ? "true" : "false");
        ui.soundToggle.setAttribute("aria-label", on ? "Turn ocean sound off" : "Turn ocean sound on");
      }
      if (on) showToast("Ocean sound on", { duration: 1400 });
    } catch (err) {
      console.warn("Audio unavailable:", err);
    }
  }

  if (ui.modeSwitch) {
    ui.modeSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-btn");
      if (btn) setMode(btn.dataset.mode);
    });
  }
  $$(".view-btn").forEach((btn) => {
    btn.addEventListener("click", () => setView(Number(btn.dataset.view)));
  });
  if (ui.kameBtn) ui.kameBtn.addEventListener("click", triggerKame);
  if (ui.soundToggle) ui.soundToggle.addEventListener("click", toggleSound);
  if (ui.brandHome) {
    ui.brandHome.addEventListener("click", (e) => {
      e.preventDefault();
      setView(0);
    });
  }
  renderer.domElement.addEventListener("pointerdown", () => {
    camTween = null;
    state.userMoved = true;
  });
  renderer.domElement.addEventListener(
    "wheel",
    () => {
      camTween = null;
      state.userMoved = true;
    },
    { passive: true }
  );
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k >= "1" && k <= "5") setView(Number(k) - 1);
    else if (k === "t") cycleMode();
    else if (k === "k") triggerKame();
    else if (k === "m") toggleSound();
  });

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    adaptive.refreshBounds();
    applyRenderResolution(adaptive.value, { reason: "resize" });
    if (!state.userMoved) setView(state.view, { immediate: true, silent: true });
  }
  window.addEventListener("resize", onResize);

  // ── initial camera pose ────────────────────────────────────────────
  setView(0, { immediate: true, silent: true });
  const heroPose = poseForView(0);
  const arrivalPos = heroPose.pos.clone().sub(heroPose.target).multiplyScalar(1.3).add(heroPose.target);
  arrivalPos.y += 3.0;
  camera.position.copy(arrivalPos);
  camera.fov = heroPose.fov + 3;
  camera.updateProjectionMatrix();
  controls.target.copy(heroPose.target);
  controls.update();

  // ── animation loop ─────────────────────────────────────────────────
  const lastCamPos = camera.position.clone();
  const lastCamQuat = camera.quaternion.clone();

  function animate(now) {
    if (!state.ready) return;
    requestAnimationFrame(animate);
    const rawMs = now - state.last;
    const dt = Math.min(0.05, Math.max(0.001, rawMs / 1000));
    state.last = now;
    state.time += dt;
    const time = state.time;
    adaptive.sample(rawMs, time);

    // camera tween + orbit controls
    if (camTween) {
      camTween.t = Math.min(1, camTween.t + dt / camTween.dur);
      const e = camTween.ease(camTween.t);
      camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
      controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
      camera.fov = lerp(camTween.fromFov, camTween.toFov, e);
      camera.updateProjectionMatrix();
      if (camTween.t >= 1) camTween = null;
    }
    controls.update();
    const minY = Math.max(0.55, terrainHeight(camera.position.x, camera.position.z) + 0.42);
    if (camera.position.y < minY) {
      camera.position.y = minY;
      camera.lookAt(controls.target);
    }

    // sky, water, lights
    sky.update(dt, time);
    const g = clamp(sky.glow, 0, 1);
    for (const gm of glowMats) {
      gm.material.emissiveIntensity = lerp(gm.day, gm.night, g);
    }
    for (let i = 0; i < warmLights.length; i++) {
      const w = warmLights[i];
      const flicker = i % 2 === 0 ? 0.94 + 0.06 * Math.sin(time * 6.3 + i * 2.1) : 1.0;
      w.light.intensity = w.base * g * flicker;
    }

    // living props
    props.update(time, dt);
    house.update(time);
    kame.update(dt, time);
    const kst = kame.state;

    const ou = ocean.material.uniforms;
    ou.uTime.value = time;
    ou.uEye.value.copy(camera.position);
    ou.uBlastPos.value.copy(kst.blastPos);
    ou.uBlastPower.value = kst.power * 1.05;

    // Only run the costly mirror pass every frame while something needs it.
    const camMoved =
      lastCamPos.distanceToSquared(camera.position) > 2.5e-7 ||
      Math.abs(lastCamQuat.dot(camera.quaternion)) < 0.9999995;
    ocean.animated = camMoved || sky.transitioning || kst.active;
    lastCamPos.copy(camera.position);
    lastCamQuat.copy(camera.quaternion);

    const flashOn = kst.flash > 0.004;
    flashEl.style.display = flashOn ? "block" : "none";
    if (flashOn) flashEl.style.opacity = (kst.flash * 0.22).toFixed(3);

    // brief camera shake while the beam fires
    const shake = kst.shake;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (shake > 0.001) {
      sx = Math.sin(time * 127.0) * 0.055 * shake;
      sy = Math.sin(time * 149.0 + 1.3) * 0.04 * shake;
      sz = Math.sin(time * 113.0 + 0.6) * 0.035 * shake;
      camera.position.x += sx;
      camera.position.y += sy;
      camera.position.z += sz;
    }

    composer.render();

    if (shake > 0.001) {
      camera.position.x -= sx;
      camera.position.y -= sy;
      camera.position.z -= sz;
    }
  }

  // ── warm up & reveal ───────────────────────────────────────────────
  setLoader(90, "Waking up the waves…");
  await nextFrame();

  // prime the simulation once so the first visible frame is fully composed
  sky.update(0, 0.0001);
  props.update(0, 0);
  house.update(0);
  ocean.material.uniforms.uTime.value = 0;
  ocean.material.uniforms.uEye.value.copy(camera.position);
  composer.render();

  setLoader(100, "Welcome to Turtle Island");
  await nextFrame();
  await nextFrame();

  ui.loader.classList.add("is-hidden");
  document.body.classList.add("is-ready");
  state.ready = true;
  state.last = performance.now();
  requestAnimationFrame(animate);

  if (reducedMotion) {
    setView(0, { immediate: true, silent: true });
  } else {
    moveCameraTo(heroPose, { duration: 3.1, ease: easeOutCubic });
  }

  // debug / automation handle
  window.__kame = {
    setMode: (m, immediate = true) => setMode(m, { immediate, silent: true }),
    setView: (i, immediate = true) => setView(i, { immediate, silent: true }),
    triggerKame: () => triggerKame(),
    state,
    camera,
    scene,
    renderer,
    controls,
    sky,
    kame,
    ocean,
    house,
    props,
    terrain,
    composer,
    bakeStats,
    perf,
    setQuality: (dpr) => adaptive.set(dpr),
    getPose: () => camera.position.toArray(),
  };
  window.__kameReady = true;
}

boot().catch((err) => showFatal(err));
