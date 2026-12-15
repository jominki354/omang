import * as THREE from "three";
import { TAU, clamp, lerp, mulberry32, easeInOutCubic } from "./utils.js";

// ── Sky shader ────────────────────────────────────────────────────────

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uFog;
  uniform vec3 uSunColor;
  uniform vec3 uCloudColor;
  uniform vec3 uSunDir;
  uniform vec2 uSunDisc;
  uniform float uDiscPower;
  uniform float uGlow;
  uniform float uCloudiness;
  uniform float uTime;

  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm3(vec2 p) {
    float s = 0.52 * vnoise(p);
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    p = rot * p * 2.02 + vec2(7.3, 1.9);
    s += 0.28 * vnoise(p);
    p = rot * p * 2.02 + vec2(3.1, 5.7);
    s += 0.20 * vnoise(p);
    return s;
  }

  float fbm2(vec2 p) {
    float s = 0.64 * vnoise(p);
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    p = rot * p * 2.02 + vec2(7.3, 1.9);
    s += 0.36 * vnoise(p);
    return s;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 L = normalize(uSunDir);
    float sd = max(dot(dir, L), 0.0);

    // three-stop atmospheric gradient (compressed so low sky still shows colour)
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.13, h));
    col = mix(col, uZenith, smoothstep(0.07, 0.55, h));

    // below the horizon melt into the sea haze
    col = mix(col, uFog, smoothstep(0.0, -0.07, h));

    // broad horizon glow, stronger when the sun is low
    float lowSun = 1.0 - smoothstep(0.02, 0.45, L.y);
    col += uSunColor * uGlow * pow(1.0 - clamp(abs(h), 0.0, 1.0), 7.0) * (0.16 + 0.2 * lowSun);
    col += uHorizon * 0.08 * exp(-abs(h) * 16.0);

    // scattering around the sun/moon
    col += uSunColor * uGlow * (pow(sd, 5.0) * 0.12 + pow(sd, 34.0) * 0.28 + pow(sd, 180.0) * 0.65);
    col += uSunColor * uGlow * pow(sd, 2.0) * pow(1.0 - clamp(h, 0.0, 1.0), 5.0) * 0.22 * (0.4 + lowSun);

    // high cirrus wisps (kept cheap: 3 + 2 octaves, only above the horizon)
    if (h > 0.02 && uCloudiness > 0.001) {
      vec2 cuv = dir.xz / (h + 0.22);
      float c1 = fbm3(cuv * 0.82 + vec2(uTime * 0.0045, 1.3));
      float c2 = fbm2(cuv * 2.1 - vec2(uTime * 0.003, 4.1));
      float wisps = smoothstep(0.51, 0.85, c1 * 0.72 + c2 * 0.36);
      wisps *= smoothstep(0.02, 0.2, h) * (1.0 - smoothstep(0.5, 0.9, h)) * uCloudiness;
      vec3 wispCol = uCloudColor * (0.78 + 0.45 * pow(sd, 2.5)) + uSunColor * 0.12 * pow(sd, 8.0);
      col = mix(col, wispCol, clamp(wisps * 0.62, 0.0, 1.0));
    }

    // sun / moon disc
    float disc = smoothstep(uSunDisc.x, uSunDisc.y, sd);
    col += uSunColor * disc * uDiscPower;

    // subtle dithering against banding
    col += (hash21(gl_FragCoord.xy) - 0.5) / 160.0;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTw;
  void main() {
    vTw = 0.62 + 0.38 * sin(uTime * (0.7 + fract(aPhase * 7.0) * 1.3) + aPhase * 31.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (0.82 + 0.3 * vTw);
  }
`;

const starFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTw;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.03, d);
    a *= a;
    gl_FragColor = vec4(uColor * (0.78 + 0.55 * vTw), a * (0.55 + 0.45 * vTw) * uOpacity);
  }
`;

// ── Mode presets ──────────────────────────────────────────────────────

const COLOR_KEYS = [
  "skyZenith",
  "skyMid",
  "skyHorizon",
  "fog",
  "sunColor",
  "hemiSky",
  "hemiGround",
  "fillColor",
  "waterDeep",
  "waterScatter",
  "waterShallow",
  "waterFoam",
  "waterSunColor",
  "cloudColor",
];

const NUMBER_KEYS = [
  "sunIntensity",
  "hemiIntensity",
  "fillIntensity",
  "exposure",
  "bloomStrength",
  "bloomThreshold",
  "bloomRadius",
  "waterSpec",
  "waterNormal",
  "waterDistortion",
  "waterShallowWidth",
  "waterFoamStrength",
  "cloudOpacity",
  "starOpacity",
  "glow",
  "cloudiness",
  "envIntensity",
  "skyGlow",
  "discPower",
  "discMin",
  "discMax",
  "fogDensity",
];

const RAW_MODES = {
  day: {
    label: "day",
    time: "14:20",
    toast: "Afternoon in paradise",
    envMode: "day",
    skyZenith: "#0660cf",
    skyMid: "#2b8ee9",
    skyHorizon: "#90d1f5",
    fog: "#8bc9e8",
    sunDir: [0.74, 0.58, 0.36],
    sunColor: "#fff2db",
    sunIntensity: 3.7,
    hemiSky: "#aed6ff",
    hemiGround: "#b89270",
    hemiIntensity: 0.55,
    fillColor: "#ffe4ca",
    fillIntensity: 0.14,
    exposure: 0.86,
    bloomStrength: 0.18,
    bloomThreshold: 0.95,
    bloomRadius: 0.4,
    waterDeep: "#034b6c",
    waterScatter: "#0a9fb4",
    waterShallow: "#66e3ce",
    waterFoam: "#fbfffc",
    waterSunColor: "#fff1d8",
    waterSpec: 1.15,
    waterNormal: 0.8,
    waterDistortion: 1.9,
    waterShallowWidth: 0.27,
    waterFoamStrength: 1.0,
    cloudColor: "#ffffff",
    cloudOpacity: 0.62,
    starOpacity: 0.0,
    glow: 0.0,
    cloudiness: 0.2,
    envIntensity: 0.58,
    skyGlow: 0.7,
    discPower: 6.0,
    discMin: 0.99955,
    discMax: 0.9998,
    fogDensity: 0.00095,
  },
  sunset: {
    label: "sunset",
    time: "18:42",
    toast: "Golden hour on Turtle Island",
    envMode: "sunset",
    skyZenith: "#111a56",
    skyMid: "#b04465",
    skyHorizon: "#ff9a4e",
    fog: "#d97c52",
    sunDir: [-0.35, 0.17, -0.93],
    sunColor: "#ffbf76",
    sunIntensity: 2.5,
    hemiSky: "#ff9f7f",
    hemiGround: "#3c3348",
    hemiIntensity: 0.5,
    fillColor: "#7e6fc8",
    fillIntensity: 0.52,
    exposure: 0.9,
    bloomStrength: 0.28,
    bloomThreshold: 0.9,
    bloomRadius: 0.5,
    waterDeep: "#0b1e49",
    waterScatter: "#8f3f60",
    waterShallow: "#f39a6d",
    waterFoam: "#ffe2c4",
    waterSunColor: "#ffb565",
    waterSpec: 1.65,
    waterNormal: 0.92,
    waterDistortion: 2.1,
    waterShallowWidth: 0.27,
    waterFoamStrength: 0.95,
    cloudColor: "#ffb58c",
    cloudOpacity: 0.56,
    starOpacity: 0.14,
    glow: 0.25,
    cloudiness: 0.3,
    envIntensity: 0.46,
    skyGlow: 1.05,
    discPower: 4.5,
    discMin: 0.99945,
    discMax: 0.99976,
    fogDensity: 0.00105,
  },
  night: {
    label: "night",
    time: "23:48",
    toast: "Moonlight over Turtle Island",
    envMode: "night",
    skyZenith: "#020613",
    skyMid: "#071637",
    skyHorizon: "#102a55",
    fog: "#0f2548",
    sunDir: [-0.12, 0.115, -0.965],
    sunColor: "#aac9ff",
    sunIntensity: 1.9,
    hemiSky: "#4268b0",
    hemiGround: "#141828",
    hemiIntensity: 0.82,
    fillColor: "#4a6cac",
    fillIntensity: 0.5,
    exposure: 0.92,
    bloomStrength: 0.25,
    bloomThreshold: 0.88,
    bloomRadius: 0.5,
    waterDeep: "#020e27",
    waterScatter: "#083156",
    waterShallow: "#0f4567",
    waterFoam: "#95b1dc",
    waterSunColor: "#b7d2ff",
    waterSpec: 0.72,
    waterNormal: 0.78,
    waterDistortion: 2.0,
    waterShallowWidth: 0.27,
    waterFoamStrength: 0.82,
    cloudColor: "#3e5683",
    cloudOpacity: 0.22,
    starOpacity: 1.0,
    glow: 1.0,
    cloudiness: 0.14,
    envIntensity: 0.34,
    skyGlow: 0.72,
    discPower: 2.5,
    discMin: 0.99916,
    discMax: 0.99946,
    fogDensity: 0.0011,
  },
};

function evaluatePreset(raw) {
  const state = { envMode: raw.envMode };
  for (const k of COLOR_KEYS) state[k] = new THREE.Color(raw[k]);
  for (const k of NUMBER_KEYS) state[k] = raw[k];
  state.sunDir = new THREE.Vector3(...raw.sunDir).normalize();
  return state;
}

function cloneState(s) {
  const out = { envMode: s.envMode };
  for (const k of COLOR_KEYS) out[k] = s[k].clone();
  for (const k of NUMBER_KEYS) out[k] = s[k];
  out.sunDir = s.sunDir.clone();
  return out;
}

function blendState(out, a, b, t) {
  for (const k of COLOR_KEYS) out[k].copy(a[k]).lerp(b[k], t);
  for (const k of NUMBER_KEYS) out[k] = lerp(a[k], b[k], t);
  out.sunDir.copy(a.sunDir).lerp(b.sunDir, t);
  if (out.sunDir.lengthSq() < 1e-6) out.sunDir.set(0, 1, 0);
  out.sunDir.normalize();
}

export const MODE_INFO = {
  day: { time: "14:20", toast: "Afternoon in paradise" },
  sunset: { time: "18:42", toast: "Golden hour on Turtle Island" },
  night: { time: "23:48", toast: "Moonlight over Turtle Island" },
};

// ── Sky system ────────────────────────────────────────────────────────

export class SkySystem {
  constructor(scene, renderer, tex, { ocean, bloomPass } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.ocean = ocean;
    this.bloomPass = bloomPass;
    this.presets = {};
    for (const key of Object.keys(RAW_MODES)) this.presets[key] = evaluatePreset(RAW_MODES[key]);
    this.state = cloneState(this.presets.day);
    this.modeName = "day";
    this.glow = 0;
    this.time = 0;
    this._transition = null;

    // ── sky dome ──────────────────────────────────────────────────
    const skyUniforms = {
      uZenith: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uFog: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uCloudColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunDisc: { value: new THREE.Vector2(0.9995, 0.9998) },
      uDiscPower: { value: 5 },
      uGlow: { value: 1 },
      uCloudiness: { value: 0.3 },
      uTime: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.skyUniforms = skyUniforms;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 28), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    sky.name = "SkyDome";
    scene.add(sky);
    this.sky = sky;

    // ── stars ─────────────────────────────────────────────────────
    const rng = mulberry32(4104);
    const starCount = 1500;
    const starPos = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      const y = 0.05 + Math.pow(rng(), 0.8) * 0.95;
      const az = rng() * TAU;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const R = 6800;
      starPos[i * 3] = Math.cos(az) * r * R;
      starPos[i * 3 + 1] = y * R;
      starPos[i * 3 + 2] = Math.sin(az) * r * R;
      starSize[i] = 1.8 + Math.pow(rng(), 2.1) * 4.6;
      starPhase[i] = rng();
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(starSize, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(starPhase, 1));
    this.starUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uColor: { value: new THREE.Color("#e3edff") },
    };
    const starMat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: starVertex,
      fragmentShader: starFragment,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -900;
    stars.name = "Stars";
    stars.layers.set(1); // main camera only — no need to mirror distant stars
    scene.add(stars);
    this.stars = stars;

    // ── clouds ────────────────────────────────────────────────────
    this.clouds = [];
    const cloudGroup = new THREE.Group();
    cloudGroup.name = "Clouds";
    scene.add(cloudGroup);
    this.cloudGroup = cloudGroup;
    const cloudSpecs = [];
    // visible sector from the hero camera (behind the island)
    const heroAngles = [3.05, 3.33, 3.62, 3.9, 4.18, 4.44, 4.72, 4.98, 5.24, 5.52];
    for (let i = 0; i < heroAngles.length; i++) {
      cloudSpecs.push({
        angle: heroAngles[i] + (rng() - 0.5) * 0.18,
        dist: 440 + rng() * 300,
        y: 80 + rng() * 78 + (i % 3 === 1 ? 22 : 0),
        w: 138 + rng() * 118,
        h: 0.36 + rng() * 0.08,
        speed: 0.0012 + rng() * 0.0015,
        op: 0.56 + rng() * 0.3,
        tint: 0.9 + rng() * 0.14,
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rng() * 0.3;
      if (a > 2.8 && a < 5.8) continue;
      cloudSpecs.push({
        angle: a,
        dist: 400 + rng() * 360,
        y: 78 + rng() * 84,
        w: 135 + rng() * 140,
        h: 0.38 + rng() * 0.1,
        speed: 0.001 + rng() * 0.0016,
        op: 0.52 + rng() * 0.3,
        tint: 0.88 + rng() * 0.16,
      });
    }
    for (const c of cloudSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: tex.cloud,
        color: "#ffffff",
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(c.w, c.w * c.h, 1);
      sprite.userData = c;
      // Clouds stay in the main view; the sky dome still reflects in the sea.
      sprite.layers.set(1);
      cloudGroup.add(sprite);
      this.clouds.push({ sprite, mat, spec: c });
    }

    // ── lights ────────────────────────────────────────────────────
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -17;
    sun.shadow.camera.right = 17;
    sun.shadow.camera.top = 19;
    sun.shadow.camera.bottom = -14;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 130;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.035;
    sun.target.position.set(0, 2, 0);
    scene.add(sun, sun.target);
    this.sunLight = sun;

    const hemi = new THREE.HemisphereLight(0xb5dcff, 0xc9ab87, 0.9);
    scene.add(hemi);
    this.hemiLight = hemi;

    const fill = new THREE.DirectionalLight(0xffe5cc, 0.2);
    fill.target.position.set(0, 2, 0);
    scene.add(fill, fill.target);
    this.fillLight = fill;

    // ── fog ───────────────────────────────────────────────────────
    scene.fog = new THREE.FogExp2(0xa9d8ee, 0.00105);

    // ── environment maps for PBR reflections ──────────────────────
    this.envTargets = null;
    this._buildEnvironments();

    // initial application
    this._applyState(0);
    scene.environment = this._getEnv("day");
    scene.environmentIntensity = this.state.envIntensity;
  }

  _buildEnvironments() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const envUniforms = {
        uZenith: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uFog: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() },
        uCloudColor: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunDisc: { value: new THREE.Vector2(0.9995, 0.9998) },
        uDiscPower: { value: 5 },
        uGlow: { value: 1 },
        uCloudiness: { value: 0 },
        uTime: { value: 0 },
      };
      const envMat = new THREE.ShaderMaterial({
        uniforms: envUniforms,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      });
      const envSky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), envMat);
      envScene.add(envSky);
      const targets = {};
      for (const key of Object.keys(this.presets)) {
        const p = this.presets[key];
        envUniforms.uZenith.value.copy(p.skyZenith);
        envUniforms.uMid.value.copy(p.skyMid);
        envUniforms.uHorizon.value.copy(p.skyHorizon);
        envUniforms.uFog.value.copy(p.fog);
        envUniforms.uSunColor.value.copy(p.sunColor);
        envUniforms.uCloudColor.value.copy(p.cloudColor);
        envUniforms.uSunDir.value.copy(p.sunDir);
        envUniforms.uSunDisc.value.set(p.discMin, p.discMax);
        envUniforms.uDiscPower.value = p.discPower * 0.8;
        envUniforms.uGlow.value = p.skyGlow;
        envUniforms.uCloudiness.value = 0.0;
        const rt = pmrem.fromScene(envScene, 0.035, 0.1, 200);
        targets[key] = rt;
      }
      pmrem.dispose();
      envMat.dispose();
      envSky.geometry.dispose();
      this.envTargets = targets;
    } catch (err) {
      console.warn("Environment map generation skipped:", err);
      this.envTargets = null;
    }
  }

  _getEnv(envMode) {
    if (!this.envTargets) return null;
    return (this.envTargets[envMode] || this.envTargets.day).texture;
  }

  setMode(name, { immediate = false, duration = 1.9 } = {}) {
    if (!this.presets[name]) return false;
    const target = this.presets[name];
    this.modeName = name;
    if (immediate) {
      this._transition = null;
      blendState(this.state, target, target, 0);
      this.state.envMode = target.envMode;
      this.scene.environment = this._getEnv(target.envMode);
      this.renderer.shadowMap.needsUpdate = true;
      this._applyState(this.time);
      return true;
    }
    this._transition = {
      from: cloneState(this.state),
      to: target,
      t: 0,
      duration,
    };
    this.scene.environment = this._getEnv(target.envMode);
    return true;
  }

  _applyState(time) {
    const s = this.state;

    // sky
    const u = this.skyUniforms;
    u.uZenith.value.copy(s.skyZenith);
    u.uMid.value.copy(s.skyMid);
    u.uHorizon.value.copy(s.skyHorizon);
    u.uFog.value.copy(s.fog);
    u.uSunColor.value.copy(s.sunColor);
    u.uCloudColor.value.copy(s.cloudColor);
    u.uSunDir.value.copy(s.sunDir);
    u.uSunDisc.value.set(s.discMin, s.discMax);
    u.uDiscPower.value = s.discPower;
    u.uGlow.value = s.skyGlow;
    u.uCloudiness.value = s.cloudiness;
    u.uTime.value = time;

    // stars
    this.starUniforms.uOpacity.value = s.starOpacity;
    this.starUniforms.uTime.value = time;
    this.starUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.5);

    // clouds
    for (const c of this.clouds) {
      c.mat.color.copy(s.cloudColor).multiplyScalar(c.spec.tint);
      c.mat.opacity = clamp(s.cloudOpacity * c.spec.op, 0, 1);
    }

    // fog & exposure
    this.scene.fog.color.copy(s.fog);
    this.scene.fog.density = s.fogDensity;
    this.renderer.toneMappingExposure = s.exposure;

    // bloom
    if (this.bloomPass) {
      this.bloomPass.strength = s.bloomStrength;
      this.bloomPass.threshold = s.bloomThreshold;
      this.bloomPass.radius = s.bloomRadius;
    }

    // lights
    const sun = this.sunLight;
    sun.color.copy(s.sunColor);
    sun.intensity = s.sunIntensity;
    sun.position.copy(s.sunDir).multiplyScalar(64);
    sun.position.y += 1.5;
    sun.target.position.set(0, 2.0, 0);
    sun.target.updateMatrixWorld();

    this.hemiLight.color.copy(s.hemiSky);
    this.hemiLight.groundColor.copy(s.hemiGround);
    this.hemiLight.intensity = s.hemiIntensity;

    this.fillLight.color.copy(s.fillColor);
    this.fillLight.intensity = s.fillIntensity;
    this.fillLight.position.set(-s.sunDir.x * 45, 24, -s.sunDir.z * 45);
    this.fillLight.target.position.set(0, 2, 0);
    this.fillLight.target.updateMatrixWorld();

    this.scene.environmentIntensity = s.envIntensity;

    // ocean
    if (this.ocean) {
      const ou = this.ocean.material.uniforms;
      ou.uDeepColor.value.copy(s.waterDeep);
      ou.uScatterColor.value.copy(s.waterScatter);
      ou.uShallowColor.value.copy(s.waterShallow);
      ou.uFoamColor.value.copy(s.waterFoam);
      ou.uSunColor.value.copy(s.waterSunColor);
      ou.uSunDir.value.copy(s.sunDir);
      ou.uSpecular.value = s.waterSpec;
      ou.uNormalStrength.value = s.waterNormal;
      ou.uDistortion.value = s.waterDistortion;
      ou.uShallowWidth.value = s.waterShallowWidth;
      ou.uFoamStrength.value = s.waterFoamStrength;
    }

    this.glow = s.glow;
  }

  update(dt, time) {
    this.time = time;

    if (this._transition) {
      const tr = this._transition;
      tr.t = Math.min(1, tr.t + dt / tr.duration);
      const e = easeInOutCubic(tr.t);
      blendState(this.state, tr.from, tr.to, e);
      // The sun/moon has moved, so refresh the (otherwise cached) shadow map.
      this.renderer.shadowMap.needsUpdate = true;
      if (tr.t >= 1) {
        this.state.envMode = tr.to.envMode;
        this._transition = null;
      }
    }

    this._applyState(time);

    // slow cloud drift
    for (const c of this.clouds) {
      const sp = c.spec;
      const a = sp.angle + time * sp.speed;
      c.sprite.position.set(Math.cos(a) * sp.dist, sp.y, Math.sin(a) * sp.dist * 0.82);
    }
  }

  get transitioning() {
    return !!this._transition;
  }
}
