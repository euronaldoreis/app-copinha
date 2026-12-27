// Peças que deixam a cena leve: juntar cubinhos numa malha só, torcida animada
// pela placa de vídeo, partículas que só desenham as vivas e o passe de pixel
// art que não repete trabalho.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RenderPixelatedPass } from "three/examples/jsm/postprocessing/RenderPixelatedPass.js";

/** Camada dos efeitos de luz e partículas: aparecem na imagem, mas sem contorno. */
export const FX_LAYER = 1;

/** Os cubos de cor lisa viram uma malha só, com a cor em cada vértice. */
function tint(geometry, color) {
  const n = geometry.attributes.position.count, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(data, 3));
  return geometry;
}

const canMerge = (o, keep) =>
  o.isMesh && !o.isInstancedMesh && !keep.has(o) && o.children.length === 0 &&
  o.geometry.index && o.geometry.attributes.normal && o.geometry.attributes.uv;

/**
 * Junta `meshes` por material e sombra, com as posições relativas a `parent`.
 * `plain`: materiais de cor lisa, que cabem todos no material `tinted`.
 */
function mergeInto(parent, meshes, { plain, tinted }, toParent) {
  const groups = new Map();
  for (const m of meshes) {
    const flat = plain.has(m.material);
    const key = `${flat ? "cor" : m.material.uuid}|${m.castShadow}|${m.receiveShadow}|${m.layers.mask}`;
    if (!groups.has(key)) groups.set(key, { flat, list: [] });
    groups.get(key).list.push(m);
  }
  for (const { flat, list } of groups.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => {
      const g = m.geometry.clone().applyMatrix4(toParent(m));
      return flat ? tint(g, m.material.color) : g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts), flat ? tinted : list[0].material);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow;
    mesh.layers.mask = list[0].layers.mask;
    parts.forEach((g) => g.dispose());
    list.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); });
    parent.add(mesh);
  }
}

/** Cenário parado: tudo o que está solto na cena (e nos grupos `roots`) vira poucas malhas. */
export function bakeStatic(scene, roots, keep, mats) {
  scene.updateMatrixWorld(true);
  const list = scene.children.filter((o) => canMerge(o, keep));
  for (const r of roots) r.traverse((o) => { if (canMerge(o, keep)) list.push(o); });
  mergeInto(scene, list, mats, (m) => m.matrixWorld);
}

/** Boneco ou veículo: cada parte articulada (cabeça, braço, tampa) vira uma malha. */
export function bakeRig(root, keep, mats) {
  const nodes = [];
  root.traverse((o) => { if (!o.isMesh) nodes.push(o); });
  for (const node of nodes) {
    const list = node.children.filter((o) => canMerge(o, keep));
    list.forEach((m) => m.updateMatrix());
    mergeInto(node, list, mats, (m) => m.matrix);
  }
}

/**
 * Torcida da arquibancada em uma chamada de desenho. Pulo, braços, "ola" e
 * flashes são calculados na placa de vídeo; daqui só saem alguns números.
 */
export function createCrowd(people) {
  const part = (w, h, d, id) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1));
    return g;
  };
  const geo = mergeGeometries([part(0.34, 0.42, 0.26, 0), part(0.22, 0.22, 0.22, 1), part(0.09, 0.34, 0.09, 2), part(0.09, 0.34, 0.09, 3)]);
  const n = people.length, c = new THREE.Color(), tmp = new THREE.Object3D();
  const skin = new Float32Array(n * 3), extra = new Float32Array(n * 2);
  const uniforms = {
    uT: { value: 0 }, uCheer: { value: 0 }, uFlash: { value: 0 },
    // onda: centro (x, z), raio atual e força
    uWave: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const material = new THREE.MeshLambertMaterial({ flatShading: true });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float aPart; attribute vec3 aSkin; attribute vec2 aExtra;
        uniform float uT; uniform float uCheer; uniform float uFlash; uniform vec4 uWave;
        varying float vFlash;`)
      .replace("#include <color_vertex>", `#include <color_vertex>
        if (aPart > 0.5) vColor.xyz = aSkin;`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = position;
        float ph = aExtra.x;
        vec2 seat = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
        float beat = max(0.0, sin(uT * 9.0 + ph));
        float barra = aExtra.y * max(0.0, sin(uT * 7.5 + seat.x * 0.12)) * 0.26;
        float gap = uWave.z - distance(seat, uWave.xy);
        float ola = uWave.w * exp(-gap * gap * 0.06);
        float jump = max(max(barra, beat * 0.3 * uCheer), ola * 0.6) + max(0.0, sin(uT * 1.7 + ph)) * 0.03;
        float up = max(min(1.0, uCheer * 1.6) * (0.55 + 0.45 * beat), min(1.0, ola * 1.3));
        if (aPart > 1.5) {
          float side = aPart > 2.5 ? 1.0 : -1.0;
          float a = -side * up * (0.25 + 0.2 * sin(uT * 12.0 + ph));
          transformed.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * transformed.xy;
          transformed.xy += vec2(side * (0.21 + up * 0.03), 0.02 + up * 0.46);
        } else if (aPart > 0.5) transformed.y += 0.32;
        transformed.y += jump;
        // flash de celular: um sorteio por pessoa a cada 90 ms
        float lot = fract(sin(ph * 91.7 + floor(uT * 11.0) * 12.99) * 43758.5);
        vFlash = aPart > 0.5 && aPart < 1.5 ? step(1.0 - 0.05 * uFlash, lot) : 0.0;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFlash;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(5.0, 5.2, 6.0) * vFlash;");
  };
  const mesh = new THREE.InstancedMesh(geo, material, n);
  people.forEach((p, i) => {
    tmp.position.set(p.x, p.y, p.z); tmp.rotation.set(0, p.r, 0); tmp.updateMatrix();
    mesh.setMatrixAt(i, tmp.matrix); mesh.setColorAt(i, c.set(p.c));
    c.set(p.sk).toArray(skin, i * 3); extra.set([p.ph, p.barra ? 1 : 0], i * 2);
  });
  geo.setAttribute("aSkin", new THREE.InstancedBufferAttribute(skin, 3));
  geo.setAttribute("aExtra", new THREE.InstancedBufferAttribute(extra, 2));
  mesh.frustumCulled = false;
  // o contorno usaria a posição parada; sem ele a torcida fica até mais limpa
  mesh.layers.set(FX_LAYER);
  return { mesh, uniforms };
}

/** Partículas em cubinhos. Só as vivas vão para a placa de vídeo. */
export function createParticles(material, MAX) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, MAX);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.count = 0; mesh.layers.set(FX_LAYER);
  const list = Array.from({ length: MAX }, () => ({ alive: false, rgb: new THREE.Color() }));
  const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), rot = new THREE.Euler(), scale = new THREE.Vector3();
  let next = 0;
  return {
    mesh,
    emit(n, make) {
      for (let k = 0; k < n; k++) {
        const q = list[next]; next = (next + 1) % MAX;
        Object.assign(q, { alive: true, life: 0, max: 1, g: -6, drag: 0, size: 0.15, grow: 0, spin: 0, rot: Math.random() * 6, flutter: 0, floor: true, flat: false, boost: 1 }, make(k));
        q.rgb.set(q.color).multiplyScalar(q.boost);
      }
    },
    clear() { for (const q of list) q.alive = false; },
    update(dt) {
      const mats = mesh.instanceMatrix, cols = mesh.instanceColor;
      let n = 0;
      for (const q of list) {
        if (!q.alive) continue;
        q.life += dt;
        if (q.life >= q.max) { q.alive = false; continue; }
        q.vel.y += q.g * dt;
        if (q.flutter) q.vel.x += Math.sin(q.life * 7 + q.rot) * q.flutter * dt;
        q.vel.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        q.pos.addScaledVector(q.vel, dt);
        if (q.floor && q.pos.y < 0.2) { q.pos.y = 0.2; q.vel.set(0, 0, 0); q.spin = 0; }
        q.rot += q.spin * dt;
        const s = Math.max(0, q.size + q.grow * q.life) * Math.min(1, (q.max - q.life) / (0.25 * q.max));
        rot.set(q.rot, q.rot * 0.7, 0); quat.setFromEuler(rot); scale.set(s, q.flat ? s * 0.25 : s, s);
        m4.compose(q.pos, quat, scale).toArray(mats.array, n * 16);
        q.rgb.toArray(cols.array, n * 3);
        n++;
      }
      mesh.count = n;
      if (!n) return;
      mats.clearUpdateRanges(); mats.addUpdateRange(0, n * 16); mats.needsUpdate = true;
      cols.clearUpdateRanges(); cols.addUpdateRange(0, n * 3); cols.needsUpdate = true;
    },
  };
}

/**
 * Passe de pixel art: a cena é desenhada duas vezes (cor e contorno). Aqui os
 * efeitos de luz e as partículas ficam fora do contorno, e as posições não são
 * recalculadas na segunda vez. (As sombras já só saem na primeira.)
 */
export class LeanPixelPass extends RenderPixelatedPass {
  render(renderer, writeBuffer) {
    const { scene, camera } = this, u = this.fsQuad.material.uniforms;
    u.normalEdgeStrength.value = this.normalEdgeStrength; u.depthEdgeStrength.value = this.depthEdgeStrength;
    renderer.setRenderTarget(this.beautyRenderTarget);
    renderer.render(scene, camera);

    renderer.setRenderTarget(this.normalRenderTarget);
    scene.overrideMaterial = this.normalMaterial; scene.matrixWorldAutoUpdate = false; camera.layers.disable(FX_LAYER);
    renderer.render(scene, camera);
    scene.overrideMaterial = null; scene.matrixWorldAutoUpdate = true; camera.layers.enable(FX_LAYER);

    u.tDiffuse.value = this.beautyRenderTarget.texture; u.tDepth.value = this.beautyRenderTarget.depthTexture; u.tNormal.value = this.normalRenderTarget.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }
}

/** Movimento amortecido (chega sem tranco e aceita qualquer intervalo de quadro). */
export function smoothDamp(cur, goal, vel, time, dt) {
  const w = 2 / Math.max(0.0001, time), x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - goal, tmp = (vel.v + w * change) * dt;
  vel.v = (vel.v - w * tmp) * k;
  return goal + (change + tmp) * k;
}
