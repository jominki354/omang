import * as THREE from "three";
import { clamp, lerp, smoothstep, terrainHeight, mulberry32 } from "./utils.js";

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uProgress;
  uniform float uFade;
  uniform float uIntensity;
  uniform float uSoft;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    float along = vUv.y;          // 0 at the hands, 1 at the far end
    float reveal = smoothstep(uProgress + 0.004, uProgress - 0.03, along);
    float farFade = 1.0 - smoothstep(0.9, 1.0, along);

    float ang = vUv.x * 6.2831853;
    float s1 = sin(along * 180.0 - uTime * 64.0 + sin(ang * 2.0 + along * 22.0 + uTime * 10.0) * 2.3);
    float s2 = sin(along * 61.0 - uTime * 27.0 + cos(ang * 3.0 - along * 13.0) * 1.5);
    float streak = 0.64 + 0.22 * s1 + 0.14 * s2;

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float facing = abs(dot(N, V));
    float body = pow(facing, uSoft);

    float lead = smoothstep(uProgress - 0.14, uProgress - 0.005, along) * smoothstep(uProgress + 0.01, uProgress - 0.004, along);

    float alpha = clamp((body * streak + lead * 0.4 * body) * reveal * farFade * uFade, 0.0, 1.0);
    vec3 col = uColor * uIntensity * (0.8 + 0.55 * streak + lead * 1.4);
    gl_FragColor = vec4(col, alpha);
  }
`;

const orbFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uFade;
  uniform float uIntensity;

  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float facing = abs(dot(N, V));
    float flicker = 0.72 + 0.28 * sin(vPosW.y * 13.0 + uTime * 32.0 + vPosW.x * 11.0 + sin(vPosW.z * 8.0 - uTime * 21.0) * 2.0);
    float core = mix(0.16, 1.0, pow(facing, 1.9));
    float alpha = clamp(core * flicker * uFade, 0.0, 1.0);
    gl_FragColor = vec4(uColor * uIntensity * (0.72 + 0.6 * flicker), alpha);
  }
`;

const orbVertex = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.14, "rgba(210,245,255,0.95)");
  g.addColorStop(0.3, "rgba(108,205,255,0.55)");
  g.addColorStop(0.58, "rgba(38,124,255,0.2)");
  g.addColorStop(1, "rgba(10,60,200,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // a few star-like rays
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + 0.2;
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(a);
    const rg = ctx.createLinearGradient(-120, 0, 120, 0);
    rg.addColorStop(0, "rgba(120,220,255,0)");
    rg.addColorStop(0.5, "rgba(225,250,255,0.7)");
    rg.addColorStop(1, "rgba(120,220,255,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(-120, -2.2, 240, 4.4);
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function beamLayerGeometry(radiusNear, radiusFar, length, radial = 20) {
  const g = new THREE.CylinderGeometry(radiusFar, radiusNear, length, radial, 1, true);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, length / 2);
  return g;
}

export function createKamehameha(scene, callbacks = {}) {
  const root = new THREE.Group();
  root.name = "Kamehameha";
  root.visible = false;
  scene.add(root);

  const origin = new THREE.Vector3(7.4, terrainHeight(7.4, 5.45) + 1.12, 5.45);
  const dir = new THREE.Vector3(0.45, 0.135, -0.883).normalize();
  const LENGTH = 74;
  const BEAM_START = 0.55;

  const beam = new THREE.Group();
  beam.position.copy(origin).addScaledVector(dir, BEAM_START);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  root.add(beam);

  const coreUniforms = {
    uColor: { value: new THREE.Color(0.56, 0.83, 1.0) },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uFade: { value: 0 },
    uIntensity: { value: 3.9 },
    uSoft: { value: 0.42 },
  };
  const outerUniforms = {
    uColor: { value: new THREE.Color(0.08, 0.43, 1.0) },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uFade: { value: 0 },
    uIntensity: { value: 3.0 },
    uSoft: { value: 2.3 },
  };
  const haloUniforms = {
    uColor: { value: new THREE.Color(0.04, 0.26, 1.0) },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uFade: { value: 0 },
    uIntensity: { value: 1.25 },
    uSoft: { value: 1.7 },
  };
  const layerMat = (u) =>
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

  const core = new THREE.Mesh(beamLayerGeometry(0.15, 0.22, LENGTH, 18), layerMat(coreUniforms));
  const outer = new THREE.Mesh(beamLayerGeometry(0.55, 0.78, LENGTH, 24), layerMat(outerUniforms));
  const halo = new THREE.Mesh(beamLayerGeometry(1.25, 1.7, LENGTH, 28), layerMat(haloUniforms));
  core.renderOrder = 22;
  outer.renderOrder = 21;
  halo.renderOrder = 20;
  beam.add(core, outer, halo);

  // energy core sphere at the launch point
  const orbUniforms = {
    uColor: { value: new THREE.Color(0.48, 0.82, 1.0) },
    uTime: { value: 0 },
    uFade: { value: 0 },
    uIntensity: { value: 2.4 },
  };
  const orbMat = new THREE.ShaderMaterial({
    uniforms: orbUniforms,
    vertexShader: orbVertex,
    fragmentShader: orbFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), orbMat);
  orb.position.copy(origin);
  orb.renderOrder = 24;
  root.add(orb);

  // soft light-bloom sprite around the orb
  const glowTex = makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color(0.95, 1.35, 1.8),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.position.copy(origin);
  glowSprite.renderOrder = 26;
  root.add(glowSprite);

  // streaming particles
  const P_COUNT = 240;
  const rng = mulberry32(7771);
  const pPos = new Float32Array(P_COUNT * 3);
  const particles = [];
  for (let i = 0; i < P_COUNT; i++) {
    particles.push({
      s: rng(),
      speed: 0.35 + rng() * 0.75,
      ang: rng() * Math.PI * 2,
      rad: 0.45 + Math.pow(rng(), 0.7) * 1.55,
      spin: (rng() - 0.5) * 3.0,
      off: rng() * 6.28,
    });
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: new THREE.Color(0.6, 1.35, 2.1),
    size: 0.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 25;
  beam.add(points);

  // shock rings racing down the beam
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.45, 1.25, 2.2),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 48), mat);
    ring.renderOrder = 23;
    beam.add(ring);
    rings.push({ mesh: ring, mat, offset: i / 4 });
  }

  // scene light cast by the blast
  const light = new THREE.PointLight(0x62ccff, 0, 55, 2);
  light.position.copy(origin).addScaledVector(dir, 1.4);
  scene.add(light);

  // ── state machine ─────────────────────────────────────────────────
  const CHARGE = 0.66;
  const FIRE = 1.9;
  const state = {
    active: false,
    phase: "idle",
    t: 0,
    power: 0,
    shake: 0,
    flash: 0,
    orbRadius: 0,
    blastPos: origin.clone().addScaledVector(dir, 1.0),
  };

  function trigger() {
    if (state.active) return false;
    state.active = true;
    state.phase = "charge";
    state.t = 0;
    state.power = 0;
    state.flash = 0;
    root.visible = true;
    callbacks.onCharge?.();
    return true;
  }

  function end() {
    state.active = false;
    state.phase = "idle";
    state.t = 0;
    state.power = 0;
    state.shake = 0;
    state.flash = 0;
    root.visible = false;
    light.intensity = 0;
    callbacks.onEnd?.();
  }

  function update(dt, time) {
    if (!state.active) return;

    state.t += dt;
    let orbScale = 0;
    let orbFade = 0;
    let orbIntensity = 1;
    let glowScale = 0;
    let glowOpacity = 0;
    let progress = 0;
    let beamFade = 0;
    let beamPower = 0;
    let particleOpacity = 0;
    let ringReveal = 0;
    let lightPower = 0;
    let shake = 0;
    let fireNorm = 0;

    if (state.phase === "charge") {
      const c = clamp(state.t / CHARGE);
      const e = smoothstep(0, 1, c);
      state.phase = "charge";
      state.power = 0.35 * e * e;
      orbScale = 0.07 + 0.32 * e + Math.sin(time * 38) * 0.018 * e;
      orbFade = 0.45 + 0.55 * e;
      orbIntensity = 1.0 + 1.6 * e;
      glowScale = 0.9 + 2.0 * e + Math.sin(time * 26) * 0.16 * e;
      glowOpacity = 0.12 + 0.28 * e;
      particleOpacity = 0.15 + 0.55 * e;
      lightPower = 0.05 + 0.12 * e;
      shake = 0.15 * e;
      state.shake = shake;
      state.flash = 0;
      if (state.t >= CHARGE) {
        state.phase = "fire";
        state.t = 0;
        callbacks.onFire?.();
      }
    } else {
      const f = clamp(state.t / FIRE);
      fireNorm = f;
      const rise = smoothstep(0.0, 0.07, f);
      const decay = 1 - smoothstep(0.58, 1.0, f);
      const env = rise * decay;
      progress = smoothstep(0.0, 0.2, f);
      beamFade = env;
      beamPower = env * (0.85 + 0.15 * Math.sin(time * 44));
      beamFade = clamp(env * (0.85 + 0.15 * Math.sin(time * 37)), 0, 1);

      // orb lingers then collapses
      const orbCollapse = 1 - smoothstep(0.08, 0.3, f);
      orbScale = ((0.34 + 0.07 * Math.sin(time * 42)) * orbCollapse + 0.06 * orbCollapse) * 0.9;
      orbFade = orbCollapse;
      orbIntensity = 2.2 * orbCollapse;
      glowScale = (2.5 * orbCollapse + 1.2) * (0.82 + 0.18 * env);
      glowOpacity = clamp(0.3 * decay * (0.35 + 0.65 * orbCollapse) + 0.06 * env, 0, 1);
      particleOpacity = env;
      ringReveal = env;
      lightPower = env;
      shake = Math.pow(decay, 1.7) * rise;
      state.power = 1.75 * env * (0.9 + 0.1 * Math.sin(time * 30));
      state.shake = shake;
      state.flash = Math.max(0, 1 - f / 0.14) * rise;
      state.orbRadius = orbScale;

      if (state.t >= FIRE) {
        end();
        return;
      }
    }

    // apply to shaders
    coreUniforms.uTime.value = time;
    outerUniforms.uTime.value = time;
    haloUniforms.uTime.value = time;
    coreUniforms.uProgress.value = progress;
    outerUniforms.uProgress.value = progress;
    haloUniforms.uProgress.value = progress;
    coreUniforms.uFade.value = beamFade;
    outerUniforms.uFade.value = beamFade;
    haloUniforms.uFade.value = beamFade;
    outerUniforms.uIntensity.value = 3.0 * beamPower;
    haloUniforms.uIntensity.value = 1.25 * beamPower;
    coreUniforms.uIntensity.value = 3.9 * beamPower;

    const pulse = 1 + 0.11 * Math.sin(time * 39) * (beamFade > 0 ? 1 : 0);
    const pulse2 = 1 + 0.09 * Math.sin(time * 31 + 1.3) * (beamFade > 0 ? 1 : 0);
    outer.scale.set(pulse, pulse2, 1);
    halo.scale.set(pulse2 * 1.02, pulse, 1);
    beam.visible = beamFade > 0.001;

    orbUniforms.uTime.value = time;
    orbUniforms.uFade.value = orbFade;
    orbUniforms.uIntensity.value = orbIntensity;
    orb.scale.setScalar(Math.max(0.001, orbScale));
    orb.visible = orbFade > 0.001;
    orb.rotation.y = time * 0.7;

    glowSprite.scale.set(glowScale, glowScale, 1);
    glowMat.opacity = glowOpacity;

    light.intensity = 36 * lightPower;
    light.position.copy(origin).addScaledVector(dir, 1.2);

    // particles: swirl while charging, then race down the beam
    const firing = state.phase === "fire";
    points.visible = particleOpacity > 0.01;
    pMat.opacity = particleOpacity;
    if (points.visible) {
      for (let i = 0; i < P_COUNT; i++) {
        const p = particles[i];
        if (firing) {
          const s = (p.s + time * p.speed * 0.45) % 1;
          const a = p.ang + s * 5.0 * p.spin + time * 1.5;
          const r = p.rad * (0.16 + s * 1.5) * (0.75 + 0.25 * Math.sin(time * 30 + p.off));
          const z = s * progress * LENGTH * 0.9;
          pPos[i * 3] = Math.cos(a) * r;
          pPos[i * 3 + 1] = Math.sin(a) * r;
          pPos[i * 3 + 2] = z + 0.2;
        } else {
          const life = (p.s + time * 0.75 * p.speed) % 1;
          const a = p.ang + time * 2.2 * (0.4 + p.spin * 0.2) + life * 3.0;
          const r = p.rad * (1.35 - life * 1.15) * 0.9;
          pPos[i * 3] = Math.cos(a) * r;
          pPos[i * 3 + 1] = Math.sin(a) * r;
          pPos[i * 3 + 2] = 0.05 + Math.sin(life * 3.1) * 0.45;
        }
      }
      pGeo.attributes.position.needsUpdate = true;
    }

    // rings
    for (const r of rings) {
      const on = firing && ringReveal > 0.01;
      r.mesh.visible = on;
      if (!on) continue;
      const u = (fireNorm + r.offset) % 1;
      const z = u * progress * LENGTH * 0.82;
      r.mesh.position.set(0, 0, z);
      const sc = 0.35 + u * 2.8;
      r.mesh.scale.set(sc, sc, 1);
      r.mesh.rotation.z = time * 1.8 + r.offset * 4.0;
      r.mat.opacity = ringReveal * Math.pow(1 - u, 1.4) * 0.72;
    }

    return state;
  }

  return {
    root,
    trigger,
    update,
    state,
    origin,
    dir,
    color: new THREE.Color(0x45c8ff),
  };
}
