import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Merge static opaque meshes into a handful of draw calls per material.
// Animated meshes (or anything with userData.noBatch on itself/ancestor) stay untouched.
export function batchStatic(root) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  // collect subtrees that must stay dynamic
  const skip = new Set();
  root.traverse((o) => {
    if (o.userData && o.userData.noBatch) {
      o.traverse((c) => skip.add(c));
    }
  });

  const buckets = new Map();

  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (skip.has(o)) return;
    if (!o.material || Array.isArray(o.material)) return;
    if (o.material.transparent) return;
    if (!o.geometry || !o.geometry.attributes.position) return;
    if (o.onBeforeRender && o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;

    const mat = o.material;
    const key = `${mat.uuid}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${o.renderOrder || 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        cast: o.castShadow,
        receive: o.receiveShadow,
        renderOrder: o.renderOrder || 0,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(o);
  });

  const tmp = new THREE.Matrix4();
  let mergedCount = 0;
  let removedCount = 0;

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const { material } = bucket;
    const wantColor = !!material.vertexColors;
    const keep = wantColor ? ["position", "normal", "uv", "color"] : ["position", "normal", "uv"];
    const geos = [];

    for (const mesh of bucket.meshes) {
      const src = mesh.geometry;
      let g = src.index ? src.toNonIndexed() : src.clone();

      for (const name of Object.keys(g.attributes)) {
        if (!keep.includes(name)) g.deleteAttribute(name);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      if (wantColor && !g.attributes.color) {
        const n = g.attributes.position.count;
        const arr = new Float32Array(n * 3).fill(1);
        g.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
      }
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
      g.clearGroups();

      tmp.multiplyMatrices(rootInv, mesh.matrixWorld);
      g.applyMatrix4(tmp);
      geos.push(g);
    }

    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();

    if (!merged) {
      // Extremely defensive: leave the originals in place if merging failed.
      console.warn("Kame House: skipped a static batch merge", material.name || material.type);
      continue;
    }

    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `baked:${material.name || material.type}`;
    mesh.castShadow = bucket.cast;
    mesh.receiveShadow = bucket.receive;
    mesh.renderOrder = bucket.renderOrder;
    mesh.frustumCulled = true;

    for (const old of bucket.meshes) {
      if (old.parent) old.parent.remove(old);
      removedCount++;
    }
    root.add(mesh);
    mergedCount++;
  }

  return { mergedCount, removedCount };
}

export function setLayerDeep(object, layer, { castShadow = null } = {}) {
  object.traverse((o) => {
    o.layers.set(layer);
    if (castShadow !== null && o.isMesh) o.castShadow = castShadow;
  });
  return object;
}
