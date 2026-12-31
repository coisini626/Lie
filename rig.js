// 角色骨架：把雕刻好的网格装上骨骼、眼睛和材质，并提供手臂反向求解。牌桌（scene.js）和角色图鉴（gamblers.html）共用。
(function (root) {
const T3 = root.THREE; if (!T3) return;
const V = (x, y, z) => new T3.Vector3(x, y, z), PI = Math.PI, mix = (a, b, t) => a + (b - a) * t;
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const mat = (color, o = {}) => new T3.MeshStandardMaterial({ color, roughness: .8, ...o });
const add = (p, geo, m, pos = [0, 0, 0], scale, rot) => {
  const o = new T3.Mesh(geo, m); o.position.set(...pos);
  if (scale) typeof scale === 'number' ? o.scale.setScalar(scale) : o.scale.set(...scale);
  if (rot) o.rotation.set(...rot);
  o.castShadow = o.receiveShadow = true; p.add(o); return o;
};
const BALL = new T3.SphereGeometry(1, 32, 24), M4 = new T3.Matrix4();
/* ---------- 角色：雕刻网格 + 骨骼。左手拿牌（+x 一侧），右手空着，用来出牌、指人和举枪 ---------- */
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', ear: 'head', arm: 'chest', fore: 'arm', hand: 'fore', f1: 'hand', f2: 'f1', th: 'hand', leg: 'hips', shin: 'leg', foot: 'shin' };
const geos = {};
function meshOf(c) {
  if (geos[c.key]) return geos[c.key];
  const g = new T3.BufferGeometry(), p = new Uint16Array(bytes(c.pos).buffer), P = new Float32Array(p.length), col = bytes(c.col), C = new Float32Array(col.length), k = new T3.Color();
  for (let i = 0; i < p.length; i++) P[i] = c.lo[i % 3] + p[i] / 65535 * c.size[i % 3];
  for (let i = 0; i < col.length; i += 3) k.setRGB(col[i] / 255, col[i + 1] / 255, col[i + 2] / 255, T3.SRGBColorSpace).toArray(C, i);
  g.setAttribute('position', new T3.BufferAttribute(P, 3)); g.setAttribute('normal', new T3.BufferAttribute(new Int8Array(bytes(c.nor).buffer), 3, true)); g.setAttribute('color', new T3.BufferAttribute(C, 3));
  g.setAttribute('skinIndex', new T3.BufferAttribute(bytes(c.si), 4)); g.setAttribute('skinWeight', new T3.BufferAttribute(bytes(c.sw), 4, true)); g.setAttribute('kind', new T3.BufferAttribute(bytes(c.mat), 2));
  g.setIndex(new T3.BufferAttribute(new Uint16Array(bytes(c.idx).buffer), 1));
  return geos[c.key] = g;
}
// 一种材质覆盖全身：kind.x 是粗糙度，kind.y 是质地（0 皮毛 1 布 2 皮革 3 金属 4 发光），细纹在着色器里生成
function hide() {
  const m = mat('#fff', { vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kind; varying vec2 vKind; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vKind; varying vec3 vRest;
      float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float grain() {
        if (vKind.y < .5) return n3(vRest * vec3(420., 130., 420.)) * .6 + n3(vRest * 150.) * .4;
        if (vKind.y < 1.5) return .5 + .25 * sin(vRest.x * 1500.) * sin(vRest.y * 1500.) + n3(vRest * 240.) * .4;
        if (vKind.y < 2.5) return n3(vRest * 260.) * .7;
        return .5; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat fine = clamp(1.6 - length(fwidth(vRest)) * 330., 0., 1.), gr = (grain() - .5) * fine; diffuseColor.rgb *= 1. + gr * (vKind.y < 2.5 ? .42 : 0.);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vKind.x / 255. - gr * .25, .08, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y > 2.5 && vKind.y < 3.5 ? .55 : 0.;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); float dx = dFdx(gr), dy = dFdy(gr); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        normal = normalize(normal - .0011 * sign(det) * (dx * r1 + dy * r2) / max(abs(det), 1e-7)); }`)
      .replace('#include <emissivemap_fragment>', 'if (vKind.y > 3.5) totalEmissiveRadiance += vec3(.55, .16, 1.) * 1.3;');
  };
  return m;
}
const irisTex = color => tex(256, 128, (g, w, h) => { // 贴图中心朝前
  g.fillStyle = '#e9e0d0'; g.fillRect(0, 0, w, h); const x = w / 2, y = h / 2;
  const s = g.createRadialGradient(x, y, 4, x, y, 23); s.addColorStop(0, '#0c0806'); s.addColorStop(.42, '#0c0806'); s.addColorStop(.5, color); s.addColorStop(.85, color); s.addColorStop(1, '#1a100c');
  g.fillStyle = s; g.beginPath(); g.arc(x, y, 23, 0, 7); g.fill();
});
const EYE = new T3.SphereGeometry(1, 28, 20).rotateY(-PI / 2), LID = new T3.SphereGeometry(1.075, 28, 12, 0, PI * 2, 0, PI / 2);
function body(c) { // 骨架、网格、眼睛
  const bone = {}, J = c.joints, root = new T3.Group(), list = c.bones.map(n => { const b = new T3.Bone(); b.name = n; return bone[n] = b; });
  for (const n of c.bones) {
    const s = /[LR]$/.test(n) ? n.slice(-1) : '', b = s ? n.slice(0, -1) : n, p = PARENT[b] && (bone[PARENT[b] + s] ? PARENT[b] + s : PARENT[b]);
    if (p) { bone[p].add(bone[n]); bone[n].position.set(...J[n].map((v, i) => v - J[p][i])); } else { root.add(bone[n]); bone[n].position.set(...J[n]); }
  }
  const mesh = new T3.SkinnedMesh(meshOf(c), hide()); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
  root.updateMatrixWorld(true); mesh.bind(new T3.Skeleton(list));
  const eyes = [], em = c.eyes.length && mat('#fff', { map: irisTex(c.iris), roughness: .12 }), lm = mat(c.lid, { roughness: .6 }), lm2 = mat(c.lid2, { roughness: .6 });
  for (const [x, y, z, r] of c.eyes) for (const s of [1, -1]) {
    const o = new T3.Group(); o.position.set(x * s - J.head[0], y - J.head[1], z - J.head[2]); o.scale.setScalar(r); o.rotation.y = s * .12; bone.head.add(o);
    const lo = new T3.Group(); o.add(lo); add(lo, LID, lm2, [0, 0, 0], null, [PI, 0, 0]); // 下眼皮
    eyes.push({ s, ball: add(o, EYE, em), up: add(o, LID, lm), lo });
  }
  return { root, bone, mesh, eyes, rest: bone.hips.position.clone() };
}
function setLids(f, open, gx = 0, gy = 0) {
  for (const e of f.eyes) { e.up.rotation.set(mix(.62, -.95, open), 0, e.s * -.12 * open); e.lo.rotation.x = mix(-.62, .28, Math.min(1, open * 1.5)); e.ball.rotation.set(gy, gx - e.s * .12, 0); }
}
// 由 x 轴、近似 y 轴求朝向
const frameQ = (x, y) => { const X = x.clone().normalize(), Z = X.clone().cross(y).normalize(), Y = Z.clone().cross(X); return new T3.Quaternion().setFromRotationMatrix(M4.makeBasis(X, Y, Z)); };
function setQ(b, parentQ, q) { b.quaternion.copy(parentQ).invert().multiply(q); }
// 手臂：at 手腕位置，F 手指方向，U 手背方向（都在座位坐标里）
function reach(f, s, at, F, U) {
  const k = s === 'L' ? 1 : -1, B = f.bone, gq = f.g.quaternion, sc = f.g.scale.x;
  const sh = f.g.worldToLocal(B['arm' + s].getWorldPosition(V(0, 0, 0))), chestQ = gq.clone().invert().multiply(B.chest.getWorldQuaternion(new T3.Quaternion()));
  const d = at.clone().sub(sh); d.clampLength(.12, (f.L1 + f.L2) * .985); const len = d.length();
  const a = (f.L1 ** 2 - f.L2 ** 2 + len * len) / (2 * len), h = Math.sqrt(Math.max(1e-4, f.L1 ** 2 - a * a));
  const out = V(k * .8, -.55, -.25); out.addScaledVector(d, -out.dot(d) / (len * len)).normalize();
  const dir = d.clone().divideScalar(len), el = dir.clone().multiplyScalar(a).addScaledVector(out, h), lo = d.clone().sub(el), n = out.clone().cross(dir).multiplyScalar(-k);
  const q1 = frameQ(el.multiplyScalar(k), n), tw = n.clone().lerp(U, .55), q2 = frameQ(lo.multiplyScalar(k), tw.lengthSq() < .02 ? n : tw), q3 = frameQ(F.clone().multiplyScalar(k), U);
  setQ(B['arm' + s], chestQ, q1); setQ(B['fore' + s], q1, q2); setQ(B['hand' + s], q2, q3);
}
function curl(f, s, a, b, th) { const k = s === 'L' ? -1 : 1; f.bone['f1' + s].rotation.z = k * a; f.bone['f2' + s].rotation.z = k * b; f.bone['th' + s].rotation.set(0, k * -th, k * th * .5); }
root.Rig = { V, mix, tex, mat, add, BALL, body, setLids, reach, curl };
})(self);
