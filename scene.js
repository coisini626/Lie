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

/* ---------- 角色 ---------- */
const outfit = (coat, dark, shirt, tie, style) => {
  const t = tex(1024, 512, (g, w, h) => {
    g.fillStyle = coat; g.fillRect(0, 0, w, h); speckle(g, w, h, 500, dark, 16); const c = w / 2;
    g.fillStyle = shirt; g.beginPath(); g.moveTo(c - 95, 0); g.lineTo(c, 330); g.lineTo(c + 95, 0); g.fill();
    if (style === 'vest') { g.strokeStyle = '#0003'; g.lineWidth = 3; for (let x = 0; x < w; x += 32) if (Math.abs(x - c) > 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } }
    g.fillStyle = dark; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(c + s * 80, 0); g.lineTo(c + s * 165, 95); g.lineTo(c + s * 125, 130); g.lineTo(c, 335); g.lineTo(c + s * 92, 0); g.fill(); }
    if (tie) { g.fillStyle = tie; g.beginPath(); g.moveTo(c - 18, 40); g.lineTo(c + 18, 40); g.lineTo(c + 26, 235); g.lineTo(c, 285); g.lineTo(c - 26, 235); g.fill(); }
    g.strokeStyle = '#0006'; g.lineWidth = 4; g.beginPath(); g.moveTo(c, 330); g.lineTo(c, h); g.stroke();
    g.fillStyle = '#d8b25a'; for (const y of [365, 420, 475]) { g.beginPath(); g.arc(c + 14, y, 8, 0, 7); g.fill(); }
  });
  t.wrapS = T3.RepeatWrapping; t.offset.x = .5; return mat('#fff', { map: t });
};
const WHO = {
  1: { fur: '#7d4a2e', light: '#c99a6d', coat: '#9c6f2a', dark: '#4e3516', shirt: '#d9cdb8', tie: '#7c1f22', style: 'vest', wide: 1.16, iris: '#6b3d16', lid: .12, brow: .28 },
  2: { fur: '#8b8790', light: '#ded8d6', coat: '#26262d', dark: '#121217', shirt: '#7e2b2c', tie: null, wide: 1, iris: '#d09a2c', lid: 0, brow: .12 },
  3: { fur: '#e6d8d0', light: '#fff4ee', coat: '#5a2d63', dark: '#2f1638', shirt: '#eadfce', tie: '#22202a', wide: .92, iris: '#b0333f', lid: -.1, brow: .42 },
};
function makeHead(id, w) {
  const h = new T3.Group(), fur = mat(w.fur), light = mat(w.light), dark = mat('#2f2831');
  add(h, BALL, fur, [0, 0, 0], [.215, .22, .2]); add(h, BALL, fur, [0, -.07, .03], [.19, .14, .17]);
  const eyes = new T3.Group(), cross = new T3.Group(); h.add(eyes, cross);
  const lids = [];
  for (const s of [-1, 1]) {
    if (id === 3 && s === 1) continue;
    const x = s * .083;
    if (id === 2) add(h, BALL, dark, [s * .098, .02, .125], [.085, .062, .072], [0, 0, s * -.35]);
    add(eyes, BALL, white, [x, .035, .163], .048); add(eyes, BALL, mat(w.iris, { roughness: .2 }), [x * .97, .033, .194], [.026, .026, .02]);
    add(eyes, BALL, ink, [x * .96, .033, .207], [.013, .015, .01]); add(eyes, BALL, new T3.MeshBasicMaterial({ color: '#fff' }), [x * .96 + .009, .043, .216], .004);
    lids.push(add(eyes, new T3.SphereGeometry(.053, 24, 12, 0, PI * 2, 0, PI / 2), id === 2 ? dark : fur, [x, .035, .163], null, [w.lid, 0, s * .16]));
    add(h, CAP, dark, [x * 1.05, .1, .185], [.011, .02, .011], [0, 0, PI / 2 + s * w.brow]);
    for (const r of [-1, 1]) add(cross, new T3.BoxGeometry(.075, .012, .01), id === 2 ? white : ink, [x, .035, .215], null, [0, 0, r * PI / 4]);
  }
  cross.visible = false;
  if (id === 1) {
    add(h, BALL, light, [0, -.07, .19], [.1, .078, .1]); add(h, BALL, ink, [0, -.03, .28], [.042, .03, .025]);
    add(h, new T3.TorusGeometry(.045, .005, 6, 16, PI * .8), ink, [0, -.075, .27], null, [.35, 0, PI * 1.1]);
    for (const s of [-1, 1]) { add(h, BALL, fur, [s * .18, .15, -.02], [.07, .07, .035]); add(h, BALL, light, [s * .18, .148, .008], [.042, .042, .02]); }
    const pts = [[0, .19], [.09, .185], [.15, .15], [.175, .08], [.18, 0], [.275, -.004], [.29, .014], [.275, .006]].map(p => new T3.Vector2(...p));
    add(h, new T3.LatheGeometry(pts, 40), mat('#1d171c', { side: T3.DoubleSide }), [0, .155, -.01], null, [-.12, 0, .06]);
    add(h, new T3.CylinderGeometry(.183, .184, .035, 40, 1, true), mat('#8c2b26'), [0, .178, -.012], null, [-.12, 0, .06]);
  } else if (id === 2) {
    add(h, BALL, light, [0, -.075, .18], [.072, .055, .12]); add(h, BALL, ink, [0, -.052, .295], [.028, .022, .02]);
    add(h, BALL, light, [-.09, .105, .13], [.065, .02, .05], [0, 0, .3]); add(h, BALL, light, [.09, .105, .13], [.065, .02, .05], [0, 0, -.3]);
    add(h, BALL, dark, [0, .1, .165], [.022, .09, .04], [-.4, 0, 0]);
    for (const s of [-1, 1]) { add(h, BALL, fur, [s * .155, .2, -.02], [.062, .085, .03], [0, 0, s * -.4]); add(h, BALL, dark, [s * .155, .2, .006], [.038, .057, .015], [0, 0, s * -.4]); add(h, BALL, light, [s * .19, -.06, .05], [.05, .07, .09]); }
    add(h, CAP, mat('#caa36a'), [.055, -.108, .27], [.004, .045, .004], [1.1, 0, .5]);
  } else {
    add(h, BALL, light, [-.04, -.07, .18], [.055, .048, .05]); add(h, BALL, light, [.04, -.07, .18], [.055, .048, .05]);
    add(h, BALL, mat('#c9666e'), [0, -.036, .225], [.024, .017, .015]);
    for (const s of [-1, 1]) add(h, new T3.BoxGeometry(.021, .042, .008), white, [s * .0115, -.128, .205]);
    const pink = mat('#c98585');
    for (const s of [-1, 1]) {
      const e = new T3.Group(); e.position.set(s * .09, .17, -.02); e.rotation.set(-.12, 0, s * -.2); h.add(e);
      add(e, BALL, fur, [0, .17, 0], [.055, .2, .032]); add(e, BALL, pink, [0, .17, .02], [.034, .155, .017]);
    }
    add(h, BALL, ink, [.085, .035, .172], [.064, .056, .036], [0, .3, 0]); add(h, new T3.TorusGeometry(.216, .007, 6, 48), ink, [0, .045, 0], null, [PI / 2, -.18, 0]);
  }
  const drop = add(h, BALL, mat('#a9e4f5', { roughness: .1, emissive: '#3c7f95' }), [.15, .1, .17], [.014, .024, .012]); drop.visible = false;
  return Object.assign(h, { eyes, cross, lids, drop });
}
const REST = V(-.42, .035, .66), HOLD = V(.27, .3, .56), GUN_REST = V(-.12, .035, .86), GUN_AIM = V(-.62, .96, .03), GRIP = V(-.13, -.07, 0);
const turn = (x, y, z) => new T3.Quaternion().setFromEuler(new T3.Euler(x, y, z));
const Q_REST = turn(0, -.75, 0).multiply(turn(PI / 2, 0, 0)), Q_AIM = new T3.Quaternion();
function makeFoe(id) {
  const w = WHO[id], g = new T3.Group(), up = new T3.Group(), f = { id, g, up, aim: 0, fall: 0, lean: 0, yaw: 0, cards: [], blink: Math.random() * 3 };
  g.add(up); up.position.y = -.35;
  const pts = [[.2, -.35], [.235, -.1], [.265, .12], [.285, .28], [.27, .4], [.2, .49], [.1, .53], [.085, .56]].map(p => new T3.Vector2(...p));
  add(up, new T3.LatheGeometry(pts, 48), outfit(w.coat, w.dark, w.shirt, w.tie, w.style), [0, .35, 0], [w.wide, 1, .72]);
  const sleeve = mat(id === 1 ? w.shirt : w.coat), fur = mat(w.fur);
  add(up, new T3.CylinderGeometry(.08, .095, .18, 20), fur, [0, .93, 0]);
  for (const s of [-1, 1]) add(up, BALL, sleeve, [s * .265 * w.wide, .73, 0], [.1, .11, .1]);
  if (id === 2) { const gold = mat('#d8a63a', { metalness: .8, roughness: .3 }); for (let i = 0; i < 30; i++) { const a = i / 30 * PI * 2; add(up, BALL, gold, [Math.sin(a) * .15, .83 - Math.cos(a) * .1, .1 + Math.cos(a) * .12], .0115); } }
  if (id === 3) add(up, BALL, mat('#c0303a'), [-.15, .72, .2], [.03, .03, .018]);
  f.head = makeHead(id, w); f.head.position.y = 1.18; up.add(f.head);
  f.arms = [-1, 1].map(s => ({ s, a: add(g, LIMB, sleeve), b: add(g, LIMB, sleeve), e: add(g, BALL, sleeve, [0, 0, 0], .068), h: hand(fur, s < 0 ? .35 : 1.1), at: V(0, 0, 0) }));
  f.arms.forEach(a => g.add(a.h));
  f.fan = new T3.Group(); f.fan.position.set(.25, .43, .6); f.fan.rotation.set(-.12, .12, 0); g.add(f.fan);
  f.gun = revolver(); f.gun.scale.setScalar(1.15); g.add(f.gun);
  const wood = mat('#4b2a1b'); for (const s of [-1, 0, 1]) add(g, new T3.BoxGeometry(.07, 1.2, .04), wood, [s * .22, 0, -.36]); add(g, new T3.BoxGeometry(.62, .13, .05), wood, [0, .6, -.36]); // 椅背
  return f;
}
function foeCards(f, n) {
  while (f.cards.length > n) f.fan.remove(f.cards.pop());
  while (f.cards.length < n) f.cards.push(add(f.fan, CARD, backMat, [0, 0, 0], .62));
  f.cards.forEach((c, i) => { const k = i - (n - 1) / 2; c.rotation.z = -k * .17; c.position.set(k * .05, -Math.abs(k) * .012, i * .003); });
}
function poseFoe(f, dt, t, st) {
  const dead = !st.S.players[f.id].alive, my = st.S.phase === 'turn' && st.S.turn === f.id;
  f.aim += ((st.aim === f.id && !dead ? 1 : 0) - f.aim) * damp(5, dt);
  f.fall += ((dead ? 1 : 0) - f.fall) * damp(5, dt);
  f.lean += ((my ? .1 : 0) - f.lean) * damp(4, dt);
  const breath = calm || dead ? 0 : Math.sin(t * 1.6 + f.id * 2) * .012;
  f.up.rotation.x = f.lean + breath + f.fall * 1.12; f.up.updateMatrix();
  let yaw = 0;
  const look = st.S.phase === 'turn' ? st.S.turn : st.aim ?? st.S.result?.accused; // 大家看向正在行动的人
  if (look != null && look !== f.id) {
    const d = (look ? foes[look - 1].g.position : V(0, 0, 2.3)).clone().sub(f.g.position);
    yaw = Math.atan2(d.x, d.z) - f.g.rotation.y; yaw = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -.75, .75) * .7;
  }
  f.yaw += ((dead ? .5 : yaw) - f.yaw) * damp(4, dt);
  f.head.rotation.set(dead ? .2 : .05 + breath, f.yaw, dead ? .3 : 0);
  f.head.eyes.visible = !dead; f.head.cross.visible = dead;
  f.blink -= dt; if (f.blink < -.13) f.blink = 2 + Math.random() * 3;
  f.head.lids.forEach(l => { l.rotation.x = f.blink < 0 || st.aim === f.id ? 1.45 : WHO[f.id].lid; });
  const wet = !dead && (st.nervous[f.id] || st.aim === f.id); f.head.drop.visible = !!wet; f.head.drop.position.y = .12 - (calm ? 0 : (t * .5 % 1) * .13);
  const s = f.aim * f.aim * (3 - 2 * f.aim);
  f.gun.position.lerpVectors(GUN_REST, GUN_AIM, s); f.gun.quaternion.slerpQuaternions(Q_REST, Q_AIM, s);
  const gripAt = GRIP.clone().multiplyScalar(1.15).applyQuaternion(f.gun.quaternion).add(f.gun.position);
  for (const a of f.arms) {
    if (a.s < 0) a.at.lerpVectors(REST, gripAt, clamp(s * 3, 0, 1)); else a.at.copy(HOLD);
    if (f.fall > .01) a.at.lerp(V(a.s * .55, .035, .75), f.fall);
    // 两段手臂的反向求解
    const sh = V(a.s * .27 * WHO[f.id].wide, .73, 0).applyMatrix4(f.up.matrix), d = a.at.clone().sub(sh), len = d.length(), L = .39;
    const bend = Math.sqrt(Math.max(.002, L * L - len * len / 4)), out = V(a.s * .75, -.7, -.15); out.addScaledVector(d, -out.dot(d) / (len * len)).normalize();
    const el = sh.clone().addScaledVector(d, .5).addScaledVector(out, bend);
    limb(a.a, sh, el, .083); limb(a.b, el, a.at, .066); a.e.position.copy(el); a.h.position.copy(a.at);
    if (a.s < 0) a.h.rotation.set(0, mix(.4, PI / 2, s), s * -1.2); else a.h.rotation.set(-1.15 * (1 - f.fall), 0, .2);
  }
  f.fan.visible = !dead;
}

/* ---------- 场景 ---------- */
let R, scene, cam, foes, fanG, myCards = [], myGun, myArm, table = [], tableKey = '', snow, flash, st = null, onframe, onpick, clock, ray;
let seat = 1.3, basePitch = .36, look = { x: 0, y: 0, idle: 9 }, eye = V(0, 1.2, 2.4), at = V(0, 0, 0), shake = 0, myAim = 0, fanDrop = 0, fovK = 1, W = 1, H = 1, bang = 0;
const RIM = 1.55, HEART = V(0, .012, -.7);

function room() {
  const wallTex = planks('#4a2c22', '#170c0b', 9); wallTex.wrapS = wallTex.wrapT = T3.RepeatWrapping;
  const wall = new T3.Shape(); wall.moveTo(-5, -1.6); wall.lineTo(5, -1.6); wall.lineTo(5, 3); wall.lineTo(-5, 3);
  const rr = (P, x, y, w, h, r) => { const s = new P(); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
  const frameM = mat('#3f4650', { metalness: .5, roughness: .5 });
  for (const [x, y, w, h] of [[-2.95, .72, 1.7, 1], [1.25, .72, 1.7, 1]]) {
    wall.holes.push(rr(T3.Path, x, y, w, h, .16));
    const fr = rr(T3.Shape, x - .09, y - .09, w + .18, h + .18, .2); fr.holes.push(rr(T3.Path, x, y, w, h, .16));
    add(scene, new T3.ExtrudeGeometry(fr, { depth: .08, bevelSize: .015, bevelThickness: .015 }), frameM, [0, 0, -3.3]);
    add(scene, new T3.BoxGeometry(.035, h, .04), frameM, [x + w / 2, y + h / 2, -3.3]);
  }
  const wg = new T3.ShapeGeometry(wall), uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 2);
  add(scene, wg, mat('#fff', { map: wallTex }), [0, 0, -3.3]);
  add(scene, new T3.BoxGeometry(2.1, .13, .04), mat('#5a3726'), [-2.1, 1.38, -3.18], null, [0, 0, .13]); add(scene, new T3.BoxGeometry(2, .12, .04), mat('#4d2e20'), [2.15, 1.52, -3.18], null, [0, 0, -.09]);
  const sky = new T3.Mesh(new T3.PlaneGeometry(16, 7), new T3.MeshBasicMaterial({ fog: false, map: tex(1024, 512, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#16234a'); s.addColorStop(.62, '#5672a6'); s.addColorStop(1, '#8ba3c6'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    for (const [c, y, a] of [['#41598c', 300, 60], ['#263a66', 345, 45], ['#142242', 385, 26]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * .013 + a) * a + Math.random() * 22); g.lineTo(w, h); g.fill(); }
  }) })); sky.position.set(0, 1, -7); scene.add(sky);
  const sp = new Float32Array(900); for (let i = 0; i < 300; i++) { sp[i * 3] = Math.random() * 12 - 6; sp[i * 3 + 1] = Math.random() * 4 - .8; sp[i * 3 + 2] = -3.6 - Math.random() * 2.5; }
  snow = new T3.Points(new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(sp, 3)), new T3.PointsMaterial({ color: '#dfeaff', size: .035, transparent: true, opacity: .85, fog: false })); scene.add(snow);
  for (const s of [-1, 1]) add(scene, new T3.PlaneGeometry(8, 4.6), mat('#a58c82', { map: wallTex }), [s * 3.6, .7, .3], null, [0, -s * PI / 2, 0]);
  const floor = planks('#35231d', '#0f0808', 12); floor.wrapS = floor.wrapT = T3.RepeatWrapping; floor.repeat.set(2, 3);
  add(scene, new T3.PlaneGeometry(9, 9), mat('#fff', { map: floor }), [0, -1.35, 0], null, [-PI / 2, 0, 0]);
  add(scene, new T3.PlaneGeometry(9, 9), mat('#2a1b19'), [0, 2.95, 0], null, [PI / 2, 0, 0]);
  // 酒架
  const shelf = mat('#6a3d26'), tones = ['#7c2a22', '#2f5a45', '#8c6321', '#3a4d6d', '#5e3358'];
  for (const y of [.72, 1.28, 1.84]) {
    add(scene, new T3.BoxGeometry(1.95, .05, .26), shelf, [0, y, -3.12]);
    if (y < 1.8) for (let i = 0; i < 11; i++) { const h = .2 + (i * 7 % 4) * .035, m = mat(tones[(i * 3 + (y > 1 ? 1 : 0)) % 5], { roughness: .15, metalness: .1 }), x = -.84 + i * .168; add(scene, new T3.CylinderGeometry(.05, .053, h, 14), m, [x, y + .025 + h / 2, -3.1]); add(scene, new T3.CylinderGeometry(.017, .044, .13, 12), m, [x, y + .085 + h, -3.1]); add(scene, new T3.CylinderGeometry(.052, .054, .07, 14), white, [x, y + .02 + h / 2, -3.1]); }
  }
  for (const s of [-1, 1]) add(scene, new T3.BoxGeometry(.05, 1.3, .27), shelf, [s * .98, 1.26, -3.12]);
  // 桌子
  const top = tex(1024, 1024, (g, w) => {
    const r = g.createRadialGradient(512, 512, 40, 512, 512, 512); r.addColorStop(0, '#7a2c27'); r.addColorStop(.75, '#5f2020'); r.addColorStop(1, '#2b0e10'); g.fillStyle = r; g.fillRect(0, 0, w, w);
    speckle(g, w, w, 2600, '#300d10', 15); speckle(g, w, w, 700, '#a8584a', 9);
    g.strokeStyle = '#3a1013'; for (let i = 0; i < 12; i++) { g.globalAlpha = .1 + Math.random() * .18; g.lineWidth = 5; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, 32, 0, 5 + Math.random() * 2); g.stroke(); }
    g.lineWidth = 1.5; for (let i = 0; i < 90; i++) { g.globalAlpha = .25; const x = Math.random() * w, y = Math.random() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 90 - 45, y + Math.random() * 50 - 25); g.stroke(); }
    g.globalAlpha = 1;
  });
  add(scene, new T3.CircleGeometry(RIM, 96), mat('#fff', { map: top, roughness: .72 }), [0, 0, 0], null, [-PI / 2, 0, 0]);
  add(scene, new T3.TorusGeometry(RIM + .03, .045, 14, 110), mat('#6c6a70', { metalness: .65, roughness: .45 }), [0, -.012, 0], null, [PI / 2, 0, 0]); add(scene, new T3.CylinderGeometry(RIM + .05, RIM, .13, 96, 1, true), darkSteel, [0, -.09, 0]);
  add(scene, new T3.CylinderGeometry(.22, .4, 1.25, 24), darkSteel, [0, -.75, 0]);
  // 灯光
  scene.add(new T3.HemisphereLight('#8ba0d8', '#3a1c18', 1.15));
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
// 按画面宽高比调整视野和座位，竖屏手机也能看到三个对手
function place() {
  const dom = R.domElement; W = dom.clientWidth || 1; H = dom.clientHeight || 1; R.setSize(W, H, false);
  const a = W / H; cam.aspect = a; cam.userData.fov = clamp(mix(76, 57, (a - .5) / .9), 57, 76); basePitch = a < 1 ? .4 : .34;
  const half = Math.atan(Math.tan(cam.userData.fov * PI / 360) * a) * (a < 1 ? .7 : .76);
  seat = .45; while (seat < 1.42 && Math.atan2(2 * Math.sin(seat), 2.4 + 2 * Math.cos(seat)) < half) seat += .01;
  foes.forEach((f, i) => { const q = (i - 1) * seat; f.g.position.set(Math.sin(q) * 2, 0, -Math.cos(q) * 2); f.g.rotation.y = -q; f.g.updateMatrixWorld(true); });
  myGun.position.set(Math.min(.62, half * 1.25), .045, .72);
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
    const { p, n } = S.plays[table.length], from = p ? foes[p - 1].g.localToWorld(V(.25, .4, .6)) : V(0, .55, 1.3), row = [];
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
  const wantEye = V(0, 1.2, 2.4), wantAt = V(0, 1.2 - Math.tan(basePitch) * 2.8, -.4); let zoom = 1;
  if (S.phase === 'reveal' && st.aim == null) { wantEye.set(0, 1.12, portrait ? 1.35 : 1.05); wantAt.set(0, .1, -.75); }
  if (st.aim) { const f = foes[st.aim - 1], h = f.g.localToWorld(V(-.12, .74, 0)); wantEye.lerp(h, .3); wantEye.y = 1.2; wantAt.copy(h); zoom = portrait ? .72 : .78; }
  const c = damp(4, dt); eye.lerp(wantEye, c); at.lerp(wantAt, c); fovK = mix(fovK, zoom, c);
  look.idle += dt; if (look.idle > 2.5) { look.x *= 1 - damp(3, dt); look.y *= 1 - damp(3, dt); }
  shake *= 1 - damp(6, dt); const j = () => calm ? 0 : (Math.random() - .5) * shake;
  cam.position.copy(eye); if (!calm) cam.position.y += Math.sin(t * 1.3) * .004;
  cam.fov = cam.userData.fov * fovK; cam.updateProjectionMatrix(); cam.lookAt(at); cam.rotateOnWorldAxis(V(0, 1, 0), look.x + j()); cam.rotateX(look.y + j()); cam.updateMatrixWorld();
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
    room(); foes = [1, 2, 3].map(makeFoe); foes.forEach(f => scene.add(f.g)); makeMine(); place();
    at.set(0, 1.2 - Math.tan(basePitch) * 2.8, -.4); new ResizeObserver(place).observe(canvas);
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
  // aim：正在举枪的玩家编号，没有则为 null
  sync(S, o) {
    st = { S, aim: o.aim, nervous: o.nervous };
    foes.forEach(f => foeCards(f, S.players[f.id].hand.length));
    setHand(S.players[0].hand, o.isGood, o.sel, o.active); syncTable(S);
  },
  bang(p) { bang = .16; shake = .05; if (p) foes[p - 1].g.localToWorld(flash.position.set(-.3, 1, .25)); else flash.position.set(.3, 1.3, 2); },
  redrawCards() { for (const k in cardTex) delete cardTex[k]; fanG.userData.key = ''; }, // 字体加载后重画牌面
  anchor(i, what) { const v = foes[i - 1].g.localToWorld(what === 'head' ? V(0, i === 3 ? 1.42 : 1.2, 0) : V(.02, .02, .42)).project(cam); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, off: v.z > 1 }; },
};
})(self);
