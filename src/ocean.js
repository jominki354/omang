import * as THREE from "three";

// Planar-reflection ocean, adapted from three.js' Water (r187) with a custom
// fragment shader that adds a turquoise lagoon, sun glitter and animated foam.

const vertexShader = /* glsl */ `
  uniform mat4 uTextureMatrix;

  varying vec4 vMirrorCoord;
  varying vec3 vWorldPos;

  #include <common>
  #include <fog_pars_vertex>

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vMirrorCoord = uTextureMatrix * worldPos;

    vec4 mvPosition = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;

    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMirror;
  uniform sampler2D uNormalMap;
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uScatterColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uEye;
  uniform vec2 uIslandCenter;
  uniform vec2 uIslandRadii;
  uniform float uNormalStrength;
  uniform float uDistortion;
  uniform float uSpecular;
  uniform float uFoamStrength;
  uniform float uShallowWidth;
  uniform vec3 uBlastPos;
  uniform vec3 uBlastColor;
  uniform float uBlastPower;

  varying vec4 vMirrorCoord;
  varying vec3 vWorldPos;

  #include <common>
  #include <fog_pars_fragment>

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Two octaves are plenty for the soft, organic fields this shader needs.
  float fbm2(vec2 p) {
    float s = 0.62 * vnoise(p);
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    p = rot * p * 2.03 + vec2(13.7, 7.1);
    s += 0.38 * vnoise(p);
    return s;
  }

  // Must match islandEdge() in utils.js.
  float islandEdge(float th) {
    float e = 1.0
      + 0.05 * sin(3.0 * th + 0.6)
      + 0.03 * sin(5.0 * th + 2.0)
      + 0.018 * sin(8.0 * th + 0.3);
    float d = atan(sin(th - 0.78), cos(th - 0.78));
    e += 0.10 * exp(-(d * d) / (0.34 * 0.34));
    return e;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 toEye = uEye - vWorldPos;
    float dist = length(toEye);
    vec3 V = toEye / dist;

    // ── layered ripple normals (domain-warped to hide tiling) ────────
    // Cheap analytic warp: breaks up texture repeats without noisy fbm lookups.
    vec2 warp = vec2(
      sin(p.y * 0.041 + p.x * 0.019 + uTime * 0.031) + 0.55 * sin(p.x * 0.093 - p.y * 0.057 - uTime * 0.022),
      cos(p.x * 0.036 - p.y * 0.047 + uTime * 0.027) + 0.55 * cos(p.y * 0.081 + p.x * 0.028 + uTime * 0.019)
    ) * 0.16;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    vec2 pr = rot * p;

    vec3 s1 = texture2D(uNormalMap, p * 0.0072 + warp * 0.16 + vec2(uTime * 0.0085, uTime * 0.0052)).xyz * 2.0 - 1.0;
    vec3 s2 = texture2D(uNormalMap, p * 0.0188 + vec2(-warp.y, warp.x) * 0.2 + vec2(-uTime * 0.013, uTime * 0.0092)).xyz * 2.0 - 1.0;
    vec3 s3 = texture2D(uNormalMap, pr * 0.052 + warp * 0.15 + vec2(uTime * 0.022, -uTime * 0.018)).xyz * 2.0 - 1.0;
    vec3 s4 = texture2D(uNormalMap, pr * 0.14 + vec2(-warp.x, warp.y) * 0.1 + vec2(-uTime * 0.04, -uTime * 0.033)).xyz * 2.0 - 1.0;

    float fineFade = exp(-dist * 0.011);
    vec3 nTS = s1 * 1.02 + s2 * 0.56;
    nTS += (s3 * 0.34 + s4 * 0.17) * mix(0.3, 1.0, fineFade);

    vec3 N = normalize(vec3(
      nTS.x * uNormalStrength,
      1.0 + nTS.z * 0.3,
      nTS.y * uNormalStrength
    ));

    // ── shore coordinates ────────────────────────────────────────────
    vec2 iso = (p - uIslandCenter) / uIslandRadii;
    float th = atan(iso.y, iso.x);
    float q = length(iso) / islandEdge(th);
    float s = q - 0.985; // 0 at the waterline, grows out to sea

    float shallow = 1.0 - smoothstep(0.0, uShallowWidth, max(s, 0.0));
    float lagoonNoise = vnoise(p * 0.36 + vec2(4.1, 1.3));
    float shallowVar = clamp(shallow * (0.86 + 0.24 * lagoonNoise), 0.0, 1.0);

    // ── planar reflection ────────────────────────────────────────────
    vec2 distortion = N.xz * (0.001 + 0.8 / max(dist, 3.0)) * uDistortion;
    vec2 mirrorUV = vMirrorCoord.xy / vMirrorCoord.w + distortion;
    mirrorUV = clamp(mirrorUV, vec2(0.002), vec2(0.998));
    vec3 refl = texture2D(uMirror, mirrorUV).rgb;

    // ── water body ───────────────────────────────────────────────────
    vec3 L = normalize(uSunDir);
    float ndl = max(dot(N, L), 0.0);
    float ndv = max(dot(N, V), 0.0);

    // Schlick fresnel, softened inside the shallow lagoon so turquoise reads clearly
    float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
    fres *= mix(0.92, 0.38, shallowVar);
    fres = clamp(fres, 0.0, 0.93);

    float depthNoise = 0.5 + 0.28 * sin(p.x * 0.055 + p.y * 0.031 + uTime * 0.012) + 0.22 * sin(p.x * 0.11 - p.y * 0.074 + 2.1);
    vec3 deepBody = mix(uDeepColor, uScatterColor, 0.12 + 0.36 * depthNoise);
    deepBody *= 0.62 + 0.58 * ndl;
    deepBody += uScatterColor * 0.22 * ndl;

    // Looking toward the light gives the sea a soft inner glow
    float towardLight = max(dot(normalize(vec3(-V.x, 0.0, -V.z)), normalize(vec3(L.x, 0.0, L.z))), 0.0);
    deepBody += uScatterColor * 0.13 * pow(towardLight, 2.0);

    vec3 lagoon = mix(uScatterColor * 0.9, uShallowColor, smoothstep(0.0, 0.66, shallow));
    lagoon *= 0.86 + 0.28 * vnoise(p * 0.85 + vec2(7.7, 2.2));
    lagoon += uShallowColor * 0.09 * smoothstep(0.3, 0.78, vnoise(p * 0.33 + vec2(1.0, 9.0)));

    vec3 body = mix(deepBody, lagoon, smoothstep(0.03, 0.96, shallowVar));
    vec3 col = mix(body, refl, fres);

    // ── sun / moon glitter ───────────────────────────────────────────
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, 640.0) * 9.0 + pow(ndh, 96.0) * 0.72 + pow(ndh, 20.0) * 0.10;
    col += uSunColor * spec * uSpecular * mix(1.0, 0.28, shallowVar);

    // ── Kamehameha spill light across the sea ────────────────────────
    if (uBlastPower > 0.001) {
      vec3 blastV = uBlastPos - vWorldPos;
      float bDist = length(blastV);
      vec3 B = blastV / max(bDist, 0.001);
      float atten = uBlastPower * exp(-bDist * 0.085) / (1.0 + bDist * 0.11);
      col += uBlastColor * atten * (0.26 + 0.36 * ndl + 0.4 * shallowVar);
      vec3 Hb = normalize(B + V);
      float ndhb = max(dot(N, Hb), 0.0);
      float bspec = pow(ndhb, 200.0) * 4.5 + pow(ndhb, 26.0) * 0.55;
      col += uBlastColor * bspec * atten * 1.4;
    }

    // ── shoreline foam ───────────────────────────────────────────────
    float nA = fbm2(p * 0.58 + vec2(uTime * 0.06, -uTime * 0.045));
    float nB = fbm2(p * 2.15 - vec2(uTime * 0.12, uTime * 0.09));
    float lace = smoothstep(0.30, 0.70, nB * 0.62 + nA * 0.58);

    // bright rim of foam hugging the beach
    float rimCenter = 0.008 + 0.006 * sin(th * 13.0 + uTime * 0.55) + 0.012 * (nA - 0.5);
    float rimWidth = 0.014 + 0.015 * nB;
    float rim = 1.0 - smoothstep(0.0, rimWidth, abs(s - rimCenter));
    rim *= 0.62 + 0.58 * lace;

    // breathing break line a little further out
    float wavePos = 0.046 + 0.013 * sin(th * 17.0 - uTime * 0.82) + 0.022 * (nA - 0.5) + 0.005 * sin(uTime * 0.7 + th * 3.0);
    float waveWidth = 0.007 + 0.013 * nB;
    float wave = 1.0 - smoothstep(0.0, waveWidth, abs(s - wavePos));
    wave *= 0.28 + 1.0 * lace;

    // faint outer line
    float wave2Pos = 0.088 + 0.016 * sin(th * 11.0 - uTime * 0.52 + 1.7) + 0.022 * (nA - 0.5);
    float wave2 = 1.0 - smoothstep(0.0, 0.006 + 0.011 * nB, abs(s - wave2Pos));
    wave2 *= 0.12 + 0.72 * smoothstep(0.42, 0.78, lace);

    float foam = clamp(rim + wave * 0.85 + wave2 * 0.45, 0.0, 1.0) * uFoamStrength;

    // fine bubbly speckle inside the foam
    foam *= 0.86 + 0.28 * smoothstep(0.2, 0.85, vnoise(p * 5.5 + vec2(uTime * 0.1, 0.0)));

    vec3 foamCol = mix(vec3(1.0), uFoamColor, 0.2) * (0.78 + 0.32 * ndl);
    foamCol += uSunColor * 0.05;
    col = mix(col, foamCol, clamp(foam * 1.12, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class PlanarOcean extends THREE.Mesh {
  constructor(geometry, options = {}) {
    super(geometry);

    this.isWater = true;
    this.isPlanarOcean = true;

    const scope = this;
    const textureWidth = options.textureWidth ?? 1024;
    const textureHeight = options.textureHeight ?? 1024;
    const clipBias = options.clipBias ?? 0.0;

    const mirrorPlane = new THREE.Plane();
    const normal = new THREE.Vector3();
    const mirrorWorldPosition = new THREE.Vector3();
    const cameraWorldPosition = new THREE.Vector3();
    const rotationMatrix = new THREE.Matrix4();
    const lookAtPosition = new THREE.Vector3(0, 0, -1);
    const clipPlane = new THREE.Vector4();
    const view = new THREE.Vector3();
    const target = new THREE.Vector3();
    const q = new THREE.Vector4();
    const textureMatrix = new THREE.Matrix4();
    const eye = new THREE.Vector3();
    const mirrorCamera = new THREE.PerspectiveCamera();

    const renderTarget = new THREE.WebGLRenderTarget(textureWidth, textureHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    renderTarget.texture.minFilter = THREE.LinearFilter;
    renderTarget.texture.magFilter = THREE.LinearFilter;
    renderTarget.texture.generateMipmaps = false;

    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uMirror: { value: null },
        uNormalMap: { value: null },
        uTime: { value: 0 },
        uTextureMatrix: { value: new THREE.Matrix4() },
        uDeepColor: { value: new THREE.Color(0x07546f) },
        uScatterColor: { value: new THREE.Color(0x0ea3b5) },
        uShallowColor: { value: new THREE.Color(0x7fe7d2) },
        uFoamColor: { value: new THREE.Color(0xfbfffc) },
        uSunColor: { value: new THREE.Color(0xfff4e0) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4) },
        uEye: { value: new THREE.Vector3() },
        uIslandCenter: { value: new THREE.Vector2(0, 0) },
        uIslandRadii: { value: new THREE.Vector2(11.4, 8.6) },
        uNormalStrength: { value: 0.86 },
        uDistortion: { value: 2.15 },
        uSpecular: { value: 1.0 },
        uFoamStrength: { value: 1.0 },
        uShallowWidth: { value: 0.3 },
        uBlastPos: { value: new THREE.Vector3(5.2, 2.6, 2.9) },
        uBlastColor: { value: new THREE.Color(0x45c8ff) },
        uBlastPower: { value: 0.0 },
      },
    ]);

    const material = new THREE.ShaderMaterial({
      name: "PlanarOcean",
      uniforms,
      vertexShader,
      fragmentShader,
      fog: true,
      side: THREE.FrontSide,
    });

    material.uniforms.uMirror.value = renderTarget.texture;
    material.uniforms.uTextureMatrix.value = textureMatrix;
    material.uniforms.uNormalMap.value = options.waterNormals ?? null;
    material.uniforms.uEye.value = eye;
    material.uniforms.uTime.value = options.time ?? 0;
    if (options.islandCenter) material.uniforms.uIslandCenter.value.copy(options.islandCenter);
    if (options.islandRadii) material.uniforms.uIslandRadii.value.copy(options.islandRadii);

    this.material = material;
    this.renderTarget = renderTarget;
    this._reflSize = textureWidth;
    this._textureMatrix = textureMatrix;

    // When the camera is steady, the mirrored scene is refreshed every few
    // frames (the ripples still animate every frame through uTime). While the
    // camera moves, the reflection updates every frame.
    this.animated = true;
    this.idleEvery = 3;
    this._idleCounter = 0;
    this._forceFrames = 2;

    // Lifted from three.js Water.js (r187) — keeps a mirrored camera and
    // clips everything beneath the water plane while rendering the reflection.
    this.onBeforeRender = function (renderer, scene, camera) {
      if (scope._forceFrames > 0) {
        scope._forceFrames--;
      } else if (!scope.animated) {
        scope._idleCounter++;
        if (scope._idleCounter % scope.idleEvery !== 0) return;
      }

      mirrorWorldPosition.setFromMatrixPosition(scope.matrixWorld);
      cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

      rotationMatrix.extractRotation(scope.matrixWorld);
      normal.set(0, 0, 1);
      normal.applyMatrix4(rotationMatrix);

      view.subVectors(mirrorWorldPosition, cameraWorldPosition);
      if (view.dot(normal) > 0) return;

      view.reflect(normal).negate();
      view.add(mirrorWorldPosition);

      rotationMatrix.extractRotation(camera.matrixWorld);
      lookAtPosition.set(0, 0, -1);
      lookAtPosition.applyMatrix4(rotationMatrix);
      lookAtPosition.add(cameraWorldPosition);

      target.subVectors(mirrorWorldPosition, lookAtPosition);
      target.reflect(normal).negate();
      target.add(mirrorWorldPosition);

      mirrorCamera.position.copy(view);
      mirrorCamera.up.set(0, 1, 0);
      mirrorCamera.up.applyMatrix4(rotationMatrix);
      mirrorCamera.up.reflect(normal);
      mirrorCamera.lookAt(target);

      mirrorCamera.far = camera.far;
      mirrorCamera.near = camera.near;
      mirrorCamera.updateMatrixWorld();
      mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);

      textureMatrix.set(
        0.5, 0.0, 0.0, 0.5,
        0.0, 0.5, 0.0, 0.5,
        0.0, 0.0, 0.5, 0.5,
        0.0, 0.0, 0.0, 1.0
      );
      textureMatrix.multiply(mirrorCamera.projectionMatrix);
      textureMatrix.multiply(mirrorCamera.matrixWorldInverse);

      mirrorPlane.setFromNormalAndCoplanarPoint(normal, mirrorWorldPosition);
      mirrorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);

      clipPlane.set(mirrorPlane.normal.x, mirrorPlane.normal.y, mirrorPlane.normal.z, mirrorPlane.constant);
      const projectionMatrix = mirrorCamera.projectionMatrix;

      q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
      q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
      q.z = -1.0;
      q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];

      clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));

      projectionMatrix.elements[2] = clipPlane.x;
      projectionMatrix.elements[6] = clipPlane.y;
      projectionMatrix.elements[10] = clipPlane.z + 1.0 - clipBias;
      projectionMatrix.elements[14] = clipPlane.w;

      eye.setFromMatrixPosition(camera.matrixWorld);

      const currentRenderTarget = renderer.getRenderTarget();
      const currentXrEnabled = renderer.xr.enabled;
      const currentShadowAutoUpdate = renderer.shadowMap.autoUpdate;

      scope.visible = false;
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(renderTarget);
      renderer.state.buffers.depth.setMask(true);

      if (renderer.autoClear === false) renderer.clear();
      renderer.render(scene, mirrorCamera);

      scope.visible = true;
      renderer.xr.enabled = currentXrEnabled;
      renderer.shadowMap.autoUpdate = currentShadowAutoUpdate;
      renderer.setRenderTarget(currentRenderTarget);

      const viewport = camera.viewport;
      if (viewport !== undefined) renderer.state.viewport(viewport);
    };
  }

  // Resize the mirrored reflection target (768 on normal quality, 512 when scaling down).
  setReflectionSize(size) {
    if (this._reflSize === size) return;
    this._reflSize = size;
    this.renderTarget.setSize(size, size);
  }

  // Force a fresh mirror render on the next couple of frames (e.g. after a sky change).
  pulse() {
    this._forceFrames = 2;
  }
}
