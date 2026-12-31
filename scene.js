// 第一人称 3D 牌桌。只负责画面：根据游戏状态摆放角色、手牌、桌上的牌和左轮。
// 对手手里的牌只有牌背贴图，没翻开的牌也不带牌面信息。
(function (root) {
const T3 = root.THREE, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const V = (x, y, z) => new T3.Vector3(x, y, z), PI = Math.PI;
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (rate, dt) => calm ? 1 : 1 - Math.exp(-rate * dt);

/* ---------- 贴图 ---------- */
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, color, r) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) { g.globalAlpha = Math.random() * .16; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, Math.random() * r, Math.random() * r * .6, Math.random() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
const planks = (base, dark, n) => tex(1024, 512, (g, w, h) => {
  const p = h / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = base; g.fillRect(0, i * p, w, p);
    g.fillStyle = `rgba(0,0,0,${Math.random() * .3})`; g.fillRect(0, i * p, w, p);
    g.strokeStyle = dark;
    for (let k = 0; k < 16; k++) { g.globalAlpha = .1 + Math.random() * .25; g.lineWidth = Math.random() * 2; const y = (i + Math.random()) * p; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + 7, w * .6, y - 7, w, y); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = dark; g.fillRect(0, i * p, w, 4); g.fillRect((i * 377 + 90) % w, i * p, 4, p);
  }
});
const SUIT = {
  K: ['King', '#8a1d2b', '#e9c9a0', 'M20 74 14 38 34 54 50 28 66 54 86 38 80 74Z M21 80H79V89H21Z'],
  Q: ['Queen', '#5a4a86', '#d9d0ea', 'M50 22 78 57 50 92 22 57Z M50 38 34 57 50 76 66 57Z'],
  A: ['Ace', '#22242c', '#cfd3d6', 'M50 18Q86 48 82 66 74 82 55 70L62 92H38L45 70Q26 82 18 66 14 48 50 18Z'],
  J: ['Joker', '#1c1a14', '#e2b62c', 'M22 88Q10 52 14 34 38 36 50 62 62 36 86 34 90 52 78 88Z M14 18A9 9 0 1 0 14.1 18Z M86 18A9 9 0 1 0 86.1 18Z M50 36A8 8 0 1 0 50.1 36Z'],
};
const cardTex = {};
const face = c => cardTex[c] ??= tex(300, 420, (g, w, h) => {
  const [word, ink, tint, path] = SUIT[c];
  g.fillStyle = '#efeade'; g.fillRect(0, 0, w, h); speckle(g, w, h, 120, '#7a6a50', 14);
  const p = new Path2D(path);
  for (const flip of [0, 1]) {
    g.save(); if (flip) { g.translate(w, h); g.rotate(PI); }
    g.fillStyle = ink; g.textAlign = 'center';
    g.font = '700 70px Oswald,"Arial Narrow",Impact,sans-serif'; g.fillText(word[0], 36, 72);
    g.font = '600 38px Oswald,"Arial Narrow",Impact,sans-serif';
    [...word.slice(1)].forEach((ch, i) => g.fillText(ch, 36, 112 + i * 37));
    g.restore();
  }
  g.fillStyle = tint; g.fillRect(74, 34, 152, h - 68);
  g.fillStyle = ink; g.beginPath(); g.moveTo(74, h / 2 + 46); g.lineTo(226, h / 2 - 46); g.lineTo(226, h - 34); g.lineTo(74, h - 34); g.fill();
  for (const flip of [0, 1]) {
    g.save(); if (flip) { g.translate(w, h); g.rotate(PI); }
    g.translate(100, 58); g.fillStyle = flip ? tint : ink; g.fill(p, 'evenodd'); g.restore();
  }
  g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(74, 34, 152, h - 68);
});
const backTex = () => tex(300, 420, (g, w, h) => {
  g.fillStyle = '#e8e2d2'; g.fillRect(0, 0, w, h); g.fillStyle = '#33423d'; g.fillRect(16, 16, w - 32, h - 32);
  g.save(); g.beginPath(); g.rect(16, 16, w - 32, h - 32); g.clip(); g.strokeStyle = '#7f9084'; g.lineWidth = 2;
  for (let i = -h; i < w + h; i += 20) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i, 0); g.lineTo(i - h, h); g.stroke(); }
  g.restore(); g.fillStyle = '#e8e2d2'; g.strokeStyle = '#33423d'; g.lineWidth = 8;
  g.beginPath(); g.moveTo(150, 110); g.lineTo(222, 210); g.lineTo(150, 310); g.lineTo(78, 210); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#a5382f'; g.beginPath(); g.moveTo(150, 155); g.lineTo(190, 210); g.lineTo(150, 265); g.lineTo(110, 210); g.fill();
});
const trueTex = () => tex(128, 128, g => {
  g.fillStyle = '#1c1a14'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
  g.fillStyle = '#1c1a14'; g.font = '700 72px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('真', 64, 68);
});

/* ---------- 材质与基本形 ---------- */
if (!T3) { root.Table3D = { init: () => false }; return; }
const mat = (color, o = {}) => new T3.MeshStandardMaterial({ color, roughness: .8, ...o });
const add = (p, geo, m, pos = [0, 0, 0], scale, rot) => {
  const o = new T3.Mesh(geo, m); o.position.set(...pos);
  if (scale) typeof scale === 'number' ? o.scale.setScalar(scale) : o.scale.set(...scale);
  if (rot) o.rotation.set(...rot);
  o.castShadow = o.receiveShadow = true; p.add(o); return o;
};
const BALL = new T3.SphereGeometry(1, 32, 24), LIMB = new T3.CylinderGeometry(.8, 1, 1, 16), CAP = new T3.CapsuleGeometry(1, 2.4, 6, 12);
const CW = .285, CH = .4;
const CARD = (() => {
  const s = new T3.Shape(), x = CW / 2, y = CH / 2, r = .02;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T3.ShapeGeometry(s, 5), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / CW + .5, p.getY(i) / CH + .5);
  return g;
})();
const backMap = backTex(), badgeMap = trueTex();
const backMat = mat('#fff', { map: backMap, side: T3.DoubleSide }), backOnly = mat('#fff', { map: backMap });
const steel = mat('#6d7078', { metalness: .75, roughness: .34 }), darkSteel = mat('#33353c', { metalness: .7, roughness: .42 }), grip = mat('#5f2f1c', { roughness: .5 });
const ink = mat('#15101a', { roughness: .3 }), white = mat('#f6efe6', { roughness: .25 });

function limb(m, a, b, r) {
  const d = b.clone().sub(a), len = d.length();
  m.position.copy(a).addScaledVector(d, .5); m.scale.set(r, len, r);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(len || 1));
}
// 左轮：枪管朝 +x，握把朝 -y
function revolver() {
  const g = new T3.Group(), cyl = (r, l) => new T3.CylinderGeometry(r, r, l, 20), side = [0, 0, PI / 2];
  add(g, cyl(.017, .24), steel, [.2, .032, 0], null, side); add(g, cyl(.021, .035), darkSteel, [.315, .032, 0], null, side);
  add(g, cyl(.01, .17), darkSteel, [.16, .003, 0], null, side); add(g, new T3.BoxGeometry(.018, .018, .006), darkSteel, [.31, .058, 0]);
  add(g, new T3.BoxGeometry(.17, .018, .03), steel, [0, .057, 0]); add(g, new T3.BoxGeometry(.17, .018, .034), steel, [0, -.034, 0]);
  add(g, new T3.BoxGeometry(.035, .1, .034), steel, [-.075, .012, 0]);
  const drum = add(g, cyl(.043, .095), darkSteel, [.008, .012, 0], null, side);
  for (let i = 0; i < 6; i++) { const a = i * PI / 3; add(drum, new T3.CapsuleGeometry(.009, .055, 4, 8), steel, [Math.cos(a) * .04, -.012, Math.sin(a) * .04]); }
  add(g, new T3.TorusGeometry(.032, .005, 8, 20), steel, [-.03, -.068, 0]); add(g, new T3.CapsuleGeometry(.005, .025, 4, 8), darkSteel, [-.03, -.06, 0], null, [0, 0, .3]);
  add(g, new T3.BoxGeometry(.014, .05, .014), darkSteel, [-.1, .075, 0], null, [0, 0, .6]);
  add(g, new T3.CapsuleGeometry(.03, .1, 6, 14), grip, [-.118, -.07, 0], [1, 1, .72], [0, 0, -.42]); add(g, BALL, grip, [-.15, -.135, 0], [.036, .026, .024]);
  return g;
}
// 手：手指朝 +z，掌心朝下
function hand(m, curl = .5) {
  const g = new T3.Group();
  add(g, BALL, m, [0, 0, 0], [.055, .03, .062]);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * .025;
    add(g, CAP, m, [x, .004, .072], [.0125, .012, .0125], [PI / 2 + curl * .4, 0, 0]);
    add(g, CAP, m, [x, -.006 - curl * .02, .112], [.0115, .01, .0115], [PI / 2 + curl, 0, 0]);
  }
  add(g, CAP, m, [.055, -.004, .025], [.014, .013, .014], [PI / 2, 0, -.7]);
  return g;
}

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
    const f2 = b === 'f2' ? V(s === 'L' ? .045 : -.045, -.004, 0).multiplyScalar(c.key === 'rabbit' ? .8 : 1.2) : null;
    if (p) { bone[p].add(bone[n]); f2 ? bone[n].position.copy(f2) : bone[n].position.set(...J[n].map((v, i) => v - J[p][i])); } else { root.add(bone[n]); bone[n].position.set(...J[n]); }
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
const HOLD = V(.34, .15, .60), REST = V(-.36, .065, .60), GUN_REST = V(-.02, .035, .86), GRIP = V(-.13, -.085, 0).multiplyScalar(1.15);
const turn = (x, y, z) => new T3.Quaternion().setFromEuler(new T3.Euler(x, y, z));
const Q_REST = turn(0, -.75, 0).multiply(turn(PI / 2, 0, 0)), Q_AIM = turn(0, .32, .06);
function makeFoe(c, i) {
  const g = new T3.Group(), up = new T3.Group(), b = body(c), f = { id: i + 1, c, g, up, ...b, aim: 0, fall: 0, lean: 0, yaw: 0, cards: [], hy: 0, hx: 0, hz: 0, sway: 0, swayV: 0, talk: 0, jaw: 0, gx: 0, gy: 0, blink: 1 + Math.random() * 4, act: null, plays: 0, seed: Math.random() * 9 };
  g.add(up); up.add(b.root); b.root.scale.setScalar(c.scale); b.root.position.y = c.hipY - c.joints.hips[1] * c.scale;
  // 坐姿
  for (const [s, k] of [['L', 1], ['R', -1]]) { b.bone['leg' + s].rotation.set(-1.45, 0, k * .16); b.bone['shin' + s].rotation.x = 1.5; }
  const Jy = n => (c.joints[n][1] - c.joints.hips[1]) * c.scale + c.hipY, at = n => V(...c.joints[n]);
  f.top = Jy('head') + .3 * c.scale * (c.key === 'rabbit' ? 1.35 : 1);
  f.L1 = at('foreL').distanceTo(at('armL')) * c.scale; f.L2 = at('handL').distanceTo(at('foreL')) * c.scale;
  f.palm = Math.abs(c.joints.f1L[0] - c.joints.handL[0]) * c.scale;
  f.fan = new T3.Group(); g.add(f.fan);
  f.gun = revolver(); f.gun.scale.setScalar(1.15); g.add(f.gun);
  const barrel = V(1, 0, 0).applyQuaternion(Q_AIM);
  f.gunAim = V(-c.temple[0] * c.scale, (c.temple[1] - c.joints.hips[1]) * c.scale + c.hipY, c.temple[2] * c.scale).addScaledVector(barrel, -.42);
  f.drop = add(b.bone.head, BALL, mat('#a9e4f5', { roughness: .1, emissive: '#3c7f95' }), [0, 0, 0], [.013, .021, .011]); f.drop.visible = false;
  const wood = mat('#4b2a1b'); for (const s of [-1, 0, 1]) add(g, new T3.BoxGeometry(.07, 1.1, .04), wood, [s * .26, -.12, -.42]); add(g, new T3.BoxGeometry(.72, .13, .05), wood, [0, .42, -.42]); // 椅背
  return f;
}
function foeCards(f, n) {
  while (f.cards.length > n) f.fan.remove(f.cards.pop());
  while (f.cards.length < n) f.cards.push(add(f.fan, CARD, backMat, [0, 0, 0], .56));
  f.cards.forEach((c, i) => { const k = i - (n - 1) / 2; c.rotation.z = -k * .19; c.position.set(k * .052, -Math.abs(k) * .012, i * .003); });
}
const headE = new T3.Euler(0, 0, 0, 'YXZ'), M4 = new T3.Matrix4();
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
function poseFoe(f, dt, t, st) {
  const S = st.S, dead = !S.players[f.id].alive, my = S.phase === 'turn' && S.turn === f.id, live = calm || dead ? 0 : 1, B = f.bone;
  f.aim += ((st.aim === f.id && !dead ? 1 : 0) - f.aim) * damp(5, dt);
  f.fall += ((dead ? 1 : 0) - f.fall) * damp(4, dt);
  f.lean += ((my ? 1 : 0) - f.lean) * damp(4, dt);
  if (f.act && (f.act.t += dt) > f.act.len) f.act = null;
  const act = f.act?.type, k = f.act ? f.act.t / f.act.len : 0, arc = Math.sin(k * PI);
  // 看向正在行动的人
  const look = act === 'call' ? S.result?.accused : S.phase === 'turn' ? S.turn : st.aim ?? S.result?.accused;
  let yaw = 0;
  if (look != null && look !== f.id && !dead) {
    const d = (look ? foes[look - 1].g.position : eye).clone().sub(f.g.position);
    yaw = Math.atan2(d.x, d.z) - f.g.rotation.y; yaw = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1.35, 1.35);
  } else if (my) yaw = Math.sin(t * .8 + f.seed) * .3; // 思考时左右张望
  let hy = yaw * .7, hx = my ? .16 + Math.sin(t * 1.1 + f.seed) * .08 * live : .04, hz = Math.sin(t * .7 + f.seed) * .05 * live;
  if (act === 'play') hx = .1 + .15 * arc;
  if (act === 'call') { hx = -.05; hz = Math.sin(k * 22) * .06 * (1 - k); }
  if (act === 'safe') { hx = -.22 * arc; hy = Math.sin(k * 20) * .3 * (1 - k); }
  if (st.aim === f.id && !act) { hx = .02; hz = -.1; hy = 0; }
  if (dead) { hy = f.id % 2 ? .9 : -.9; hx = -.25; hz = 0; }
  const was = f.hy + f.hz; f.hy += (hy - f.hy) * damp(7, dt); f.hx += (hx - f.hx) * damp(7, dt); f.hz += (hz - f.hz) * damp(8, dt);
  f.yaw += (yaw * .22 - f.yaw) * damp(4, dt);
  // 躯干：呼吸、前倾、扭转、趴倒
  const br = live * Math.sin(t * 1.7 + f.seed), hop = act === 'call' ? Math.max(0, Math.sin(k * 7)) * .05 * (1 - k) : 0, shiver = f.aim * live * Math.sin(t * 42) * .006;
  const bow = f.lean * .09 + (act === 'play' ? .3 * arc : 0) + (act === 'call' ? .24 * arc : 0) + f.fall * f.c.slump, tilt = Math.sin(t * .9 + f.seed) * .014 * live;
  f.up.position.set(shiver, hop, 0);
  B.hips.rotation.set(bow * .25, f.yaw * .2, 0); B.spine.rotation.set(bow * .4 + br * .008, f.yaw * .4, tilt); B.chest.rotation.set(bow * .35 - br * .016, f.yaw * .4, tilt);
  B.neck.rotation.set(f.hx * .4 - bow * .3, f.hy * .4, f.hz * .5); headE.set(f.hx * .6 - bow * .3, f.hy * .6, f.hz * .5); B.head.quaternion.setFromEuler(headE);
  // 耳朵：带惯性的弹簧，偶尔抖一下
  f.swayV += (-90 * f.sway - 6 * f.swayV) * dt - (f.hy + f.hz - was) * 5; f.sway = clamp(f.sway + f.swayV * dt, -.35, .35);
  const twitch = live * Math.max(0, Math.sin(t * .9 + f.seed * 3) - .96) * 25 * Math.sin(t * 30) * .12, droop = f.aim * .3 + f.fall * .4;
  for (const [s, q] of [['L', 1], ['R', -1]]) { const e = B['ear' + s]; e.rotation.set(-droop + Math.abs(f.sway) * -.3, 0, f.sway + (s === 'L' ? twitch : 0) - q * droop * .5); }
  // 眼睛和嘴
  f.blink -= dt; if (f.blink < -.2) f.blink = 1.5 + Math.random() * 3.5;
  const scared = st.aim === f.id && S.phase === 'reveal', o = f.c.open; let want = o + (act === 'call' ? .45 : act === 'safe' ? .3 * arc : my ? -.06 : 0);
  if (dead || scared) want = 0; f.open = mix(f.open ?? o, want, damp(12, dt));
  f.gx += (clamp(yaw - f.hy, -.5, .5) - f.gx) * damp(10, dt); f.gy += ((my ? .3 : 0) - f.gy) * damp(9, dt);
  setLids(f, f.open * (f.blink < 0 && !calm ? 1 - Math.sin(-f.blink / .2 * PI) : 1), f.gx, f.gy);
  f.talk = Math.max(0, f.talk - dt); f.jaw = f.talk && !calm ? (.35 + .65 * Math.abs(Math.sin(t * 12))) * Math.min(1, f.talk * 4) * .3 : mix(f.jaw, scared ? .08 : dead ? .16 : 0, damp(10, dt)); B.jaw.rotation.x = f.jaw;
  f.mesh.material.color.setScalar(1 - f.fall * .5);
  const e = f.c.eyes[0] || [.06, f.c.temple[1], .16, .03]; f.drop.visible = !dead && !!(st.nervous[f.id] || st.aim === f.id);
  f.drop.position.set(-e[0] - .035, e[1] - f.c.joints.head[1] + .02 - (calm ? 0 : (t * .5 % 1) * .07), e[2] - f.c.joints.head[2] + .01);
  f.g.updateMatrixWorld(true);
  // 枪与双手
  const s = f.aim * f.aim * (3 - 2 * f.aim);
  f.gun.position.lerpVectors(GUN_REST, f.gunAim, s); f.gun.position.z += Math.sin(s * PI) * .2; f.gun.quaternion.slerpQuaternions(Q_REST, Q_AIM, s);
  const gf = V(1, 0, 0).applyQuaternion(f.gun.quaternion), gu = V(0, 0, 1).applyQuaternion(f.gun.quaternion), grip = GRIP.clone().applyQuaternion(f.gun.quaternion).add(f.gun.position).addScaledVector(gf, -f.palm * .72).addScaledVector(gu, f.palm * .28);
  const a = REST.clone(), F = V(.42, -.04, .9), U = V(0, 1, .05); let c1 = .12, c2 = .3, th = .1;
  if (my) c1 += Math.max(0, Math.sin(t * 7 + f.seed)) * -.35 * live; // 思考时手指敲桌子
  if (act === 'play') { const p1 = V(.16, .3, .62), p2 = V(-.04, .2, 1.02); k < .35 ? a.lerp(p1, k / .35) : k < .65 ? a.lerpVectors(p1, p2, (k - .35) / .3) : a.lerpVectors(p2, REST, (k - .65) / .35); c1 = .35; c2 = .6; }
  if (act === 'call') { const p = Math.min(1, k * 7, (1 - k) * 5), dir = V(Math.sin(yaw), .12, Math.cos(yaw)); a.lerp(V(-.22, .42, .12).addScaledVector(dir, .55), p); F.lerp(dir, p); U.lerp(V(0, 1, 0), p); c1 = mix(.1, 0, p); c2 = mix(.3, .05, p); }
  if (s > .01) { const w = clamp(s * 3, 0, 1); a.lerp(grip, w); F.lerp(gf, w); U.lerp(gu, w); c1 = mix(c1, 1.25, w); c2 = mix(c2, 1.5, w); th = mix(th, .5, w); }
  if (f.fall > .01) { a.lerp(V(-.5, .06, .74), f.fall); F.lerp(V(-.2, 0, 1), f.fall); U.lerp(V(0, 1, 0), f.fall); }
  reach(f, 'R', a, F, U); curl(f, 'R', c1, c2, th);
  const h = HOLD.clone(); h.y += br * .008 + (my ? .04 : 0); const hold = 1 - f.fall;
  reach(f, 'L', h.lerp(V(.46, .06, .72), f.fall), V(-.62 * hold + .2 * f.fall, .78 * hold, .1 + .9 * f.fall), V(.12 * hold, .15 + f.fall, .95 * hold)); curl(f, 'L', .55 * hold + .1, .75 * hold + .15, .35 * hold);
  f.fan.visible = !dead; f.fan.position.set(h.x - f.palm * .75, h.y + f.palm * .75 + .085, h.z - .005); f.fan.rotation.set(-.15 + (my ? .1 : 0) + Math.sin(t * 1.2 + f.seed) * .03 * live, .1, .06);
}
// 角色头像：开局前各渲染一张
function portraits(list) {
  const s = new T3.Scene(), cv = R.domElement, w = cv.width, h = cv.height, pr = R.getPixelRatio(), cam2 = new T3.PerspectiveCamera(24, .8, .1, 20);
  s.add(new T3.HemisphereLight('#fff4e4', '#4a3640', 1.6)); const l = new T3.DirectionalLight('#ffe6c4', 2.6), r = new T3.DirectionalLight('#7f9cff', 1.8); l.position.set(-1, 1.4, 2); r.position.set(1.6, 1, -1.2); s.add(l, r);
  R.setPixelRatio(1); R.setSize(256, 320, false); R.setClearColor('#2a1a17', 1);
  for (const c of list) {
    const b = body(c), J = c.joints; s.add(b.root); b.root.rotation.y = -.38; b.root.position.y = -J.head[1]; b.bone.armL.rotation.z = -1.2; b.bone.armR.rotation.z = 1.2; setLids(b, c.open, .25); b.root.updateMatrixWorld(true);
    const y = c.key === 'rabbit' ? .12 : .06; cam2.position.set(0, y, 2.35); cam2.lookAt(0, y, 0); R.render(s, cam2); c.img = cv.toDataURL('image/jpeg', .86); s.remove(b.root); b.mesh.material.dispose();
  }
  R.setPixelRatio(pr); R.setSize(w / pr, h / pr, false);
}
// 状态变化时触发动作
function cue(S) {
  for (const f of foes) {
    const n = S.plays.length, last = S.plays[n - 1], go = (type, len, talk) => { f.act = { type, len, t: 0 }; f.talk = talk; };
    if (n > f.plays && last.p === f.id) go('play', 1, 1.3);
    f.plays = n;
    if (S.phase !== f.phase) {
      if (S.phase === 'reveal' && S.result.accuser === f.id) go('call', 2, 1.1);
      if (S.phase === 'shot' && S.shot.p === f.id && !S.shot.dead) go('safe', 1.4, 1);
      f.phase = S.phase;
    }
  }
}

/* ---------- 场景 ---------- */
let R, scene, cam, foes = [], fanG, myCards = [], myGun, myArm, table = [], tableKey = '', snow, flash, roomG, tableG, auto = 0, st = null, onframe, onpick, clock, ray;
let seat = 1.3, basePitch = .36, look = { x: 0, y: 0, idle: 9 }, eye = V(0, 1.2, 2.4), eyeY = 1.2, eyeZ = 2.4, RIM = 1.55, halfView = .5, at = V(0, 0, 0), shake = 0, myAim = 0, fanDrop = 0, fovK = 1, W = 1, H = 1, bang = 0;
const HEART = V(0, .012, -.7);

function room() {
  const world = scene; roomG = new T3.Group(); tableG = new T3.Group(); world.add(roomG, tableG);
  const wallTex = planks('#4a2c22', '#170c0b', 9); wallTex.wrapS = wallTex.wrapT = T3.RepeatWrapping;
  const wall = new T3.Shape(); wall.moveTo(-5, -1.6); wall.lineTo(5, -1.6); wall.lineTo(5, 3); wall.lineTo(-5, 3);
  const rr = (P, x, y, w, h, r) => { const s = new P(); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
  const frameM = mat('#3f4650', { metalness: .5, roughness: .5 });
  for (const [x, y, w, h] of [[-2.95, .72, 1.7, 1], [1.25, .72, 1.7, 1]]) {
    wall.holes.push(rr(T3.Path, x, y, w, h, .16));
    const fr = rr(T3.Shape, x - .09, y - .09, w + .18, h + .18, .2); fr.holes.push(rr(T3.Path, x, y, w, h, .16));
    add(roomG, new T3.ExtrudeGeometry(fr, { depth: .08, bevelSize: .015, bevelThickness: .015 }), frameM, [0, 0, -3.3]);
    add(roomG, new T3.BoxGeometry(.035, h, .04), frameM, [x + w / 2, y + h / 2, -3.3]);
  }
  const wg = new T3.ShapeGeometry(wall), uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 2);
  add(roomG, wg, mat('#fff', { map: wallTex }), [0, 0, -3.3]);
  add(roomG, new T3.BoxGeometry(2.1, .13, .04), mat('#5a3726'), [-2.1, 1.38, -3.18], null, [0, 0, .13]); add(roomG, new T3.BoxGeometry(2, .12, .04), mat('#4d2e20'), [2.15, 1.52, -3.18], null, [0, 0, -.09]);
  const sky = new T3.Mesh(new T3.PlaneGeometry(16, 7), new T3.MeshBasicMaterial({ fog: false, map: tex(1024, 512, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#16234a'); s.addColorStop(.62, '#5672a6'); s.addColorStop(1, '#8ba3c6'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    for (const [c, y, a] of [['#41598c', 300, 60], ['#263a66', 345, 45], ['#142242', 385, 26]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * .013 + a) * a + Math.random() * 22); g.lineTo(w, h); g.fill(); }
  }) })); sky.position.set(0, 1, -7); roomG.add(sky);
  const sp = new Float32Array(900); for (let i = 0; i < 300; i++) { sp[i * 3] = Math.random() * 12 - 6; sp[i * 3 + 1] = Math.random() * 4 - .8; sp[i * 3 + 2] = -3.6 - Math.random() * 2.5; }
  snow = new T3.Points(new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(sp, 3)), new T3.PointsMaterial({ color: '#dfeaff', size: .035, transparent: true, opacity: .85, fog: false })); roomG.add(snow);
  for (const s of [-1, 1]) add(roomG, new T3.PlaneGeometry(11, 4.6), mat('#a58c82', { map: wallTex }), [s * 4.3, .7, .3], null, [0, -s * PI / 2, 0]);
  const floor = planks('#35231d', '#0f0808', 12); floor.wrapS = floor.wrapT = T3.RepeatWrapping; floor.repeat.set(2, 3);
  add(roomG, new T3.PlaneGeometry(10, 12), mat('#fff', { map: floor }), [0, -1.35, 0], null, [-PI / 2, 0, 0]);
  add(roomG, new T3.PlaneGeometry(10, 12), mat('#2a1b19'), [0, 2.95, 0], null, [PI / 2, 0, 0]);
  // 酒架
  const shelf = mat('#6a3d26'), tones = ['#7c2a22', '#2f5a45', '#8c6321', '#3a4d6d', '#5e3358'];
  for (const y of [.72, 1.28, 1.84]) {
    add(roomG, new T3.BoxGeometry(1.95, .05, .26), shelf, [0, y, -3.12]);
    if (y < 1.8) for (let i = 0; i < 11; i++) { const h = .2 + (i * 7 % 4) * .035, m = mat(tones[(i * 3 + (y > 1 ? 1 : 0)) % 5], { roughness: .15, metalness: .1 }), x = -.84 + i * .168; add(roomG, new T3.CylinderGeometry(.05, .053, h, 14), m, [x, y + .025 + h / 2, -3.1]); add(roomG, new T3.CylinderGeometry(.017, .044, .13, 12), m, [x, y + .085 + h, -3.1]); add(roomG, new T3.CylinderGeometry(.052, .054, .07, 14), white, [x, y + .02 + h / 2, -3.1]); }
  }
  for (const s of [-1, 1]) add(roomG, new T3.BoxGeometry(.05, 1.3, .27), shelf, [s * .98, 1.26, -3.12]);
  // 桌子
  const top = tex(1024, 1024, (g, w) => {
    const r = g.createRadialGradient(512, 512, 40, 512, 512, 512); r.addColorStop(0, '#7a2c27'); r.addColorStop(.75, '#5f2020'); r.addColorStop(1, '#2b0e10'); g.fillStyle = r; g.fillRect(0, 0, w, w);
    speckle(g, w, w, 2600, '#300d10', 15); speckle(g, w, w, 700, '#a8584a', 9);
    g.strokeStyle = '#3a1013'; for (let i = 0; i < 12; i++) { g.globalAlpha = .1 + Math.random() * .18; g.lineWidth = 5; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, 32, 0, 5 + Math.random() * 2); g.stroke(); }
    g.lineWidth = 1.5; for (let i = 0; i < 90; i++) { g.globalAlpha = .25; const x = Math.random() * w, y = Math.random() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 90 - 45, y + Math.random() * 50 - 25); g.stroke(); }
    g.globalAlpha = 1;
  });
  add(tableG, new T3.CircleGeometry(1.55, 96), mat('#fff', { map: top, roughness: .72 }), [0, 0, 0], null, [-PI / 2, 0, 0]);
  add(tableG, new T3.TorusGeometry(1.58, .045, 14, 110), mat('#6c6a70', { metalness: .65, roughness: .45 }), [0, -.012, 0], null, [PI / 2, 0, 0]); add(tableG, new T3.CylinderGeometry(1.6, 1.55, .13, 96, 1, true), darkSteel, [0, -.09, 0]);
  add(tableG, new T3.CylinderGeometry(.22, .4, 1.25, 24), darkSteel, [0, -.75, 0]);
  // 红灯笼
  const silk = mat('#b3261a', { emissive: '#ff4a1c', emissiveIntensity: 1.1, roughness: .6 }), brass = mat('#c79a4a', { metalness: .5, roughness: .4 });
  for (const x of [-1.32, 1.32]) { const l = new T3.Group(); l.position.set(x, 2.08, -2.7); roomG.add(l); const b = add(l, BALL, silk, [0, 0, 0], [.2, .17, .2]); b.castShadow = false; for (const y of [-.165, .165]) add(l, new T3.CylinderGeometry(.075, .075, .035, 20), brass, [0, y, 0]); add(l, new T3.CylinderGeometry(.004, .004, .8, 6), darkSteel, [0, .58, 0]); add(l, new T3.CylinderGeometry(.018, .03, .16, 10), silk, [0, -.26, 0]); const p = new T3.PointLight('#ff5a2a', 2.2, 3.2, 1.6); p.position.set(x, 1.9, -2.4); roomG.add(p); }
  // 灯光
  scene.add(new T3.HemisphereLight('#a3b2e0', '#4a2a24', 1.5));
  const lamp = new T3.SpotLight('#ffd9a4', 58, 9, 1.05, .7, 1.7); lamp.position.set(0, 2.75, .25); lamp.target.position.set(0, 0, -.35); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -.0006; lamp.shadow.normalBias = .02; lamp.shadow.radius = 5; scene.add(lamp, lamp.target);
  const front = new T3.PointLight('#ffb27a', 5, 7, 1.6); front.position.set(0, 1.5, 1.7); scene.add(front);
  for (const s of [-1, 1]) { const l = new T3.PointLight('#6f9cff', 12, 6, 1.5); l.position.set(s * 2.2, 1.7, -2.7); scene.add(l); }
  flash = new T3.PointLight('#ffdf9a', 0, 8, 1.2); scene.add(flash);
}
function makeMine() {
  const fur = mat('#d9793a'), sleeve = mat('#24606a'), cream = mat('#f0dcc0');
  fanG = new T3.Group(); cam.add(fanG);
  const h = new T3.Group(); fanG.add(h); // 手掌在牌后，拇指压在牌前
  add(h, BALL, fur, [-.035, -.235, -.045], [.085, .1, .04], [0, 0, -.2]);
  for (let i = 0; i < 4; i++) add(h, CAP, fur, [.045 + i * .008, -.215 + i * .034, -.03], [.0165, .027, .016], [0, 0, PI / 2 - .25]);
  add(h, CAP, fur, [-.045, -.225, .034], [.024, .03, .02], [.1, 0, -.75]); add(h, CAP, cream, [.015, -.168, .042], [.02, .015, .017], [0, 0, -.85]);
  limb(add(h, LIMB, sleeve), V(-.19, -.92, .06), V(-.07, -.36, -.03), .1); limb(add(h, LIMB, cream), V(-.085, -.42, -.02), V(-.058, -.33, -.04), .078);
  h.traverse(o => { o.castShadow = false; });
  myArm = new T3.Group(); cam.add(myArm);
  const g = revolver(); g.scale.setScalar(1.25); myArm.add(g); const hh = hand(fur, 1.3); hh.position.set(-.15, -.08, .02); hh.scale.setScalar(1.2); hh.rotation.set(0, PI / 2, -1.2); myArm.add(hh);
  limb(add(myArm, LIMB, sleeve), V(-.42, -.75, .1), V(-.2, -.13, .02), .075);
  myGun = revolver(); myGun.scale.setScalar(1.5); myGun.rotation.set(PI / 2, 0, 2.45); scene.add(myGun);
}
// 按人数和画面宽高比安排桌子大小、镜头和座位
function place() {
  const dom = R.domElement; W = dom.clientWidth || 1; H = dom.clientHeight || 1; R.setSize(W, H, false);
  const a = W / H, n = foes.length, size = a < 1 && n <= 3 ? .8 : 1; cam.aspect = a; cam.userData.fov = clamp(mix(76, 57, (a - .5) / .9), 57, 76); basePitch = a < 1 ? .4 : .34;
  RIM = 1.55 + Math.max(0, n - 3) * .2; const SR = RIM + .45;
  eyeY = 1.2 + (RIM - 1.55) * .4; eyeZ = RIM + .85; HEART.z = -.45 * RIM; roomG.position.z = 1.55 - RIM; tableG.scale.set(RIM / 1.55, 1, RIM / 1.55);
  halfView = Math.atan(Math.tan(cam.userData.fov * PI / 360) * a);
  // 最外侧座位的角度：尽量撑满画面，但相邻座位至少隔开一个身位
  const half = halfView * (a < 1 ? .6 : .8); let seat = .3;
  while (seat < 1.45 && Math.atan2(SR * Math.sin(seat), eyeZ + SR * Math.cos(seat)) < half) seat += .01;
  seat = n > 1 ? Math.min(1.5, Math.max(seat, 1.16 * size / SR * (n - 1) / 2)) : 0;
  foes.forEach((f, i) => {
    const q = n > 1 ? (i / (n - 1) * 2 - 1) * seat : 0, x = Math.sin(q) * SR, z = -Math.cos(q) * SR;
    f.g.position.set(x, 0, z); f.g.scale.setScalar(size); f.g.rotation.y = mix(-q, Math.atan2(-x, eyeZ - z), .5); f.g.updateMatrixWorld(true);
  });
  myGun.position.set(Math.min(.62, halfView * .9), .045, eyeZ - 1.68);
}
function setHand(cards, isGood, sel, active) {
  const key = cards.join('') + '|' + cards.map(isGood).join();
  if (fanG.userData.key !== key) {
    myCards.forEach(c => fanG.remove(c)); fanG.userData.key = key;
    myCards = cards.map((c, i) => {
      const o = new T3.Group(), m = new T3.Mesh(CARD, new T3.MeshBasicMaterial({ map: face(c), toneMapped: false })); m.userData.i = i; o.add(m); o.face = m; o.lift = 0;
      const sh = new T3.Mesh(CARD, new T3.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .3 })); sh.position.set(-.007, -.004, -.002); o.add(sh);
      if (isGood(c)) { const b = new T3.Mesh(new T3.CircleGeometry(.022, 24), new T3.MeshBasicMaterial({ map: badgeMap, toneMapped: false })); b.position.set(-CW / 2 + .034, -.052, .002); o.add(b); }
      fanG.add(o); return o;
    });
  }
  myCards.forEach((c, i) => { c.want = sel.has(i) ? 1 : 0; c.face.material.color.set(active ? '#f4efe6' : '#a9a29c'); });
}
function syncTable(S) {
  if (S.round !== tableKey || table.length > S.plays.length) { table.flat().forEach(c => scene.remove(c)); table = []; tableKey = S.round; }
  while (table.length < S.plays.length) {
    const { p, n } = S.plays[table.length], from = p ? foes[p - 1].g.localToWorld(V(.25, .4, .6)) : V(0, .55, eyeZ - 1.1), row = [];
    for (let i = 0; i < n; i++) {
      const o = new T3.Group(), inner = new T3.Group(); o.add(inner); add(inner, CARD, backOnly, [0, 0, 0], null, [0, PI, 0]); inner.rotation.y = PI;
      o.scale.setScalar(.78); o.position.copy(from); scene.add(o);
      row.push(Object.assign(o, { inner, from, t: calm ? 1 : -i * .18, spin: Math.random() * .5 - .25, i, n }));
    }
    table.push(row);
  }
}
function moveTable(dt) {
  const open = st.S.phase === 'reveal' || st.S.phase === 'shot';
  table.forEach((row, k) => { const last = k === table.length - 1; row.forEach(o => {
    o.t = Math.min(1, o.t + dt * 2.4); const e = 1 - (1 - clamp(o.t, 0, 1)) ** 3, x = (o.i - (o.n - 1) / 2) * (last ? .255 : .07);
    const to = last ? V(x, HEART.y + .004 * table.length, HEART.z) : V(x + Math.sin(k * 5) * .13 - .02, .004 + k * .003 + o.i * .001, HEART.z - .2 + Math.cos(k * 3) * .06);
    o.goal ??= to.clone(); o.goal.lerp(to, damp(7, dt)); o.position.lerpVectors(o.from, o.goal, e); o.position.y += Math.sin(e * PI) * .16;
    o.rotation.set(-PI / 2, 0, o.spin * (last ? .35 : 1.6) + (1 - e) * 3);
    if (open && last) {
      if (!o.shown) { const m = face(st.S.last.cards[o.i]); o.shown = true; o.f = -o.i * .22; add(o.inner, CARD, mat('#fff', { map: m, emissive: '#fff', emissiveMap: m, emissiveIntensity: .25 }), [0, 0, .001]); }
      o.f = calm ? 1 : Math.min(1, o.f + dt * 2.6); const q = clamp(o.f, 0, 1); o.inner.rotation.y = PI * (1 - q); o.position.y += Math.sin(q * PI) * .16;
    }
  }); });
}
function frame() {
  requestAnimationFrame(frame); if (!st) return;
  const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime, S = st.S, portrait = W / H < 1;
  foes.forEach(f => poseFoe(f, dt, t, st)); moveTable(dt);
  if (!calm) { const p = snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * .35, x = p.getX(i) - dt * .5; if (y < -.8) y = 3.2; if (x < -6) x = 6; p.setXY(i, x, y); } p.needsUpdate = true; }
  // 镜头
  const wantEye = V(0, eyeY, eyeZ), wantAt = V(0, eyeY - Math.tan(basePitch) * (eyeZ + .4), -.4); let zoom = 1;
  if (S.phase === 'reveal' && st.aim == null) { wantEye.set(0, 1.12, HEART.z + (portrait ? 2.05 : 1.75)); wantAt.set(0, .1, HEART.z - .05); }
  if (st.aim) { const f = foes[st.aim - 1], h = f.g.localToWorld(V(-.16, .58, 0)); wantEye.lerp(h, .3); wantEye.y = eyeY - .15; wantAt.copy(h); zoom = portrait ? .72 : .78; }
  const c = damp(4, dt); eye.lerp(wantEye, c); at.lerp(wantAt, c); fovK = mix(fovK, zoom, c);
  // 行动的人在画面外时，镜头自动转过去；轮到你时转向刚出牌的人
  const who = S.phase === 'turn' && st.aim == null ? (S.turn || S.last?.p) : 0; let pan = 0;
  if (who) { const g = foes[who - 1].g.position, q = Math.atan2(-g.x, eyeZ - g.z), room = halfView * .62; pan = Math.sign(q) * Math.max(0, Math.abs(q) - room); if (!S.turn) pan = clamp(pan, -halfView * .75, halfView * .75); }
  auto = mix(auto, pan, damp(3, dt));
  look.idle += dt; if (look.idle > 2.5) { look.x *= 1 - damp(3, dt); look.y *= 1 - damp(3, dt); }
  shake *= 1 - damp(6, dt); const j = () => calm ? 0 : (Math.random() - .5) * shake;
  cam.position.copy(eye); if (!calm) cam.position.y += Math.sin(t * 1.3) * .004;
  cam.fov = cam.userData.fov * fovK; cam.updateProjectionMatrix(); cam.lookAt(at); cam.rotateOnWorldAxis(V(0, 1, 0), look.x + auto + j()); cam.rotateX(look.y + j()); cam.updateMatrixWorld();
  // 自己的手牌：固定在镜头下方
  const hv = Math.tan(cam.fov * PI / 360), hw = hv * cam.aspect, n = myCards.length, busy = st.aim != null || S.phase !== 'turn' || !n;
  fanDrop = mix(fanDrop, busy ? 1 : 0, damp(5, dt));
  const size = Math.min(1, hw * 2 / .72) * fovK; fanG.scale.setScalar(size); fanG.position.set(0, -hv + (portrait ? .45 : .25) * fovK - fanDrop * .85, -1); fanG.visible = fanDrop < .97;
  myCards.forEach((o, i) => { const k = i - (n - 1) / 2; o.lift = mix(o.lift, o.want, damp(12, dt)); const a = -k * .085, l = o.lift * .075; o.rotation.z = a; o.position.set(k * .083 - Math.sin(a) * l, -(Math.abs(k) ** 1.6) * .008 + Math.cos(a) * l, i * .006); });
  myAim = mix(myAim, st.aim === 0 && S.players[0].alive ? 1 : 0, damp(5, dt)); myArm.visible = myAim > .02; myGun.visible = myAim < .3;
  myArm.position.set(Math.min(.42, hw * .62), mix(-hv - .5, -.09, myAim), -.85); myArm.rotation.set(.12, -2.35, .1);
  if (bang > 0) { bang -= dt; flash.intensity = Math.max(0, bang * 260); }
  R.render(scene, cam); onframe?.(); tune();
}
// 画面太卡时逐级降低画质
let slow = 0, frames = 0, last = 0, level = 0;
function tune() {
  const now = performance.now(), gap = now - last; last = now;
  if (level > 1 || gap > 1000 || ++frames < 20) return;
  slow = gap > 36 ? slow + 1 : Math.max(0, slow - 1);
  if (slow < 25) return;
  slow = frames = 0; level++;
  if (level === 1) { R.setPixelRatio(1); place(); }
  else { R.setPixelRatio(.75); R.shadowMap.autoUpdate = false; place(); }
}
function pickAt(e) {
  const b = R.domElement.getBoundingClientRect(); ray.setFromCamera(new T3.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
  const hit = ray.intersectObjects(myCards.map(c => c.face))[0]; return hit ? hit.object.userData.i : null;
}
root.Table3D = {
  init(canvas, o) {
    try { R = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { return false; }
    R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); R.shadowMap.enabled = true; R.shadowMap.type = T3.PCFSoftShadowMap; R.toneMapping = T3.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
    onframe = o.onframe; onpick = o.onpick; clock = new T3.Clock(); ray = new T3.Raycaster();
    scene = new T3.Scene(); scene.background = new T3.Color('#0c0a12'); scene.fog = new T3.Fog('#141021', 4.5, 11);
    cam = new T3.PerspectiveCamera(57, 1, .05, 30); scene.add(cam);
    room(); makeMine(); portraits(o.cast); place(); new ResizeObserver(place).observe(canvas);
    let down = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, lx: look.x, ly: look.y, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!down) { canvas.style.cursor = pickAt(e) == null ? 'grab' : 'pointer'; return; }
      const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 8) down.moved = true;
      if (down.moved) { look.x = clamp(down.lx + dx * .003, -1, 1); look.y = clamp(down.ly + dy * .003, -.45, .45); look.idle = 0; }
    });
    canvas.addEventListener('pointerup', e => { if (down && !down.moved) { const i = pickAt(e); if (i != null) onpick(i); } down = null; });
    canvas.addEventListener('pointercancel', () => { down = null; });
    requestAnimationFrame(frame); return true;
  },
  // 安排入座：list 是 MODELS 里的角色
  seat(list) {
    foes.forEach(f => scene.remove(f.g)); foes = list.map(makeFoe); foes.forEach(f => scene.add(f.g)); st = null; tableKey = '';
    place(); eye.set(0, eyeY, eyeZ); at.set(0, eyeY - Math.tan(basePitch) * (eyeZ + .4), -.4); look.x = look.y = auto = 0;
  },
  // aim：正在举枪的玩家编号，没有则为 null
  sync(S, o) {
    st = { S, aim: o.aim, nervous: o.nervous };
    foes.forEach(f => foeCards(f, S.players[f.id].hand.length));
    setHand(S.players[0].hand, o.isGood, o.sel, o.active); syncTable(S); cue(S);
  },
  bang(p) { bang = .16; shake = .05; if (p) foes[p - 1].g.localToWorld(flash.position.set(-.3, 1, .25)); else flash.position.set(.3, 1.3, 2); },
  redrawCards() { for (const k in cardTex) delete cardTex[k]; fanG.userData.key = ''; }, // 字体加载后重画牌面
  anchor(i, what) { const v = foes[i - 1].g.localToWorld(what === 'head' ? V(0, foes[i - 1].top + .04, 0) : V(.02, .02, .42)).project(cam); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, off: v.z > 1 }; },
};
})(self);
