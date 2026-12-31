// 原创角色「动物酒馆赌客」的设定、姿势、道具和标注。身体和服装的网格在 gamblers/*.js。
// 标注的坐标都是 T 字姿势下的位置（单位米），会跟着骨骼走；n 是朝外的方向。
(function (root) {
const { V, tex, mat, add, BALL } = root.Rig, T3 = root.THREE, PI = Math.PI;
const box = (x, y, z) => new T3.BoxGeometry(x, y, z), cyl = (a, b, h, n = 28) => new T3.CylinderGeometry(a, b, h, n), ring = (r, t) => new T3.TorusGeometry(r, t, 12, 40);
const metal = (c, r = .28) => mat(c, { metalness: .55, roughness: r }), group = (...o) => { const g = new T3.Group(); g.add(...o); return g; };
const tube = (pts, r, m) => { const g = new T3.Group(); add(g, new T3.TubeGeometry(new T3.CatmullRomCurve3(pts.map(p => V(...p))), 48, r, 8), m); return g; };
const links = (pts, n, r, m) => { const g = new T3.Group(), c = new T3.CatmullRomCurve3(pts.map(p => V(...p))); for (let i = 0; i <= n; i++) add(g, ring(r, r * .3), m, c.getPoint(i / n).toArray(), null, [i % 2 ? 1.2 : 0, i % 2 ? .8 : -.4, 0]); return g; };

// 牌：自己画的花色（鱼、贝、浪、石），不用普通扑克
const SUITS = {
  fish: ['#c4372c', g => { g.beginPath(); g.ellipse(-6, 0, 34, 20, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(22, 0); g.lineTo(48, -20); g.lineTo(48, 20); g.fill(); }],
  shell: ['#0f6f70', g => { g.beginPath(); g.arc(0, 14, 38, PI, 0); g.lineTo(10, 30); g.lineTo(-10, 30); g.fill(); }],
  wave: ['#27418c', g => { g.lineWidth = 11; for (const y of [-16, 6, 28]) { g.beginPath(); for (let x = -40; x <= 40; x += 4) g.lineTo(x, y + Math.sin(x * .16) * 8); g.stroke(); } }],
};
const cardFace = (suit, n) => tex(200, 290, (g, w, h) => {
  g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8b45c'; g.lineWidth = 5; g.strokeRect(11, 11, w - 22, h - 22);
  const [c, d] = SUITS[suit]; g.fillStyle = g.strokeStyle = c; g.font = '900 50px "Noto Sans SC",sans-serif'; g.textAlign = 'center'; g.fillText(n, 40, 62);
  g.save(); g.translate(w / 2, h / 2); g.scale(1.35, 1.35); d(g); g.restore(); g.save(); g.translate(w - 40, h - 62); g.rotate(PI); g.fillText(n, 0, 0); g.restore();
});
let back; const cardBack = () => back ??= tex(200, 290, (g, w, h) => { g.fillStyle = '#0f6f70'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f0c552'; g.lineWidth = 6; g.strokeRect(12, 12, w - 24, h - 24); g.lineWidth = 3; for (let y = 34; y < h - 20; y += 26) for (let x = 36; x < w - 20; x += 32) { g.beginPath(); g.arc(x, y, 13, PI, 0); g.stroke(); } });
function card(suit, n) { const g = new T3.Group(), e = mat('#efe6d0'); add(g, box(.086, .125, .0014), [e, e, e, e, mat('#fff', { map: cardFace(suit, n), roughness: .5 }), mat('#fff', { map: cardBack(), roughness: .5 })]); return g; }

const GAMBLERS = [
{ key: 'otter',
  game: { scale: 1.55, hipY: -.31, z: .10, head: .26, temple: [.135, 1.365, 0], slump: .95, bluff: .34, doubt: -.05 },
  lines: {"play": ["{n} 张 {t}，您看仔细喽。", "手在明处，{n} 张 {t}。", "{n} 张 {t}，童叟无欺。"], "call": ["慢着，这手法我熟。", "骗子！同行别装。"], "safe": ["嘿，溜得快。", "它跟我有交情。"]},
  name: '贺三溜', kind: '水獭', job: '荷官', field: '#f3b531', chip: '#0f7473', cm: 118,
  line: '「牌在桌上，手在明处，您看仔细喽。」',
  bio: '码头边长大，十二岁就能单爪切牌。规矩背得比谁都熟，也比谁都知道哪条规矩能绕过去。',
  tell: '准备换牌时，尾巴尖会先轻轻一翘。',
  pose: { L: { at: [.27, 1.06, .235], F: [.12, 1, .10], U: [-.1, .1, -1], c: [.12, .25, .35] }, R: { at: [-.305, .790, .10], F: [-.10, -1, .25], U: [-1, .1, .15], c: [.25, .4, .2] }, head: [.02, .20, -.05], chest: [0, .10, .03] },
  props(b) {
    const f = new T3.Group(); // 左手展开的牌
    [['wave', '7'], ['fish', '3'], ['shell', 'A'], ['fish', '9'], ['wave', 'A']].forEach(([s, n], i) => { const c = card(s, n), k = i - 2; c.rotation.z = -k * .21; c.position.set(k * .036, -Math.abs(k) * .008, i * .0022); f.add(c); });
    f.quaternion.setFromRotationMatrix(new T3.Matrix4().makeBasis(V(0, 0, -1), V(1, 0, 0), V(0, -1, 0))); b.at('handL', [.665, 1.026, -.004], f); // 牌面朝掌心外
    const a = card('shell', 'A'); a.rotation.set(-PI / 2, 0, PI / 2 + .12); b.at('foreR', [-.475, 1.103, .006], a); // 袖口里的牌
    [['fish', 'A', -.18], ['shell', 'A', .10]].forEach(([s, n, z], i) => { const c = card(s, n); c.rotation.set(.10, PI, z); c.position.z = -i * .003; b.at('hips', [.045 + i * .035, .722, -.158], group(c)); });
    const s = new T3.Group(); add(s, BALL, mat('#dff0ea', { roughness: .18, metalness: .25 }), [0, 0, 0], [.021, .017, .007]); add(s, ring(.008, .0022), metal('#d9b25a'), [0, .020, 0]); b.at('chest', [0, 1.050, .118], s);
    b.at('neck', [0, 0, 0], tube([[-.088, 1.150, .02], [-.050, 1.095, .090], [0, 1.068, .118], [.050, 1.095, .090], [.088, 1.150, .02]], .0024, mat('#5b3826')));
  },
  notes: [
    ['服装', '孔雀蓝细条马甲', '五分修身，V 领和前襟滚一道姜黄边，方便在灯下看清手势。', '#0f7473', 'spine', [.085, .82, .125], [.45, 0, 1]],
    ['服装', '卷袖白衬衫', '袖子只卷到小臂一半，刚好够塞一张牌。', '#f1ece0', 'armL', [.24, 1.11, .02], [.2, .5, .8]],
    ['服装', '深紫七分裤', '裤脚收短，露出带蹼的脚，跑路不绊。', '#3b2f45', 'shinL', [.11, .27, .075], [.3, 0, 1]],
    ['配饰', '琥珀色遮光帽檐', '挡住顶灯，也挡住别人看他眼睛的角度。', '#e39a1c', 'head', [.03, 1.445, .19], [.1, .7, .8]],
    ['配饰', '姜黄领结', '手打结，略歪，从来不扶正。', '#e2a92f', 'neck', [-.045, 1.14, .115], [-.3, .1, 1]],
    ['配饰', '贝壳吊坠', '小时候捡的鲍贝，下大注前会摸一下。', '#dff0ea', 'chest', [0, 1.048, .125], [0, 0, 1]],
    ['配饰', '姜黄袖箍', '老派荷官的标志，固定卷起的袖子。', '#e2a92f', 'armR', [-.295, 1.06, .064], [-.3, 0, 1]],
    ['配饰', '袖口里的贝 A', '右袖口露出的牌角，这副牌里不该有第三张。', '#fbf5e6', 'foreR', [-.500, 1.108, .012], [-.6, .8, .1]],
    ['配饰', '石头小皮袋', '水獭都有一块心爱的石头，他的这块还能当骰子用。', '#a8663a', 'hips', [.165, .615, .095], [.7, 0, .7]],
    ['配饰', '后腰备用牌', '转过身才看得到：两张 A 别在马甲下摆里。', '#0f6f70', 'hips', [.060, .745, -.165], [.1, 0, -1]],
  ] },
{ key: 'owl',
  game: { scale: 1.42, hipY: -.36, z: .11, head: .46, temple: [.190, 1.27, .02], tilt: .62, slump: .85, bluff: .10, doubt: 0 },
  lines: {"play": ["记上，{n} 张 {t}。", "{n} 张 {t}，账目清楚。", "不多不少，{n} 张 {t}。"], "call": ["这笔账对不上。骗子！", "我算过了，你在说谎。"], "safe": ["六分之一，合理。", "这一膛，先记账上。"]},
  name: '柳九章', kind: '猫头鹰', job: '账房', field: '#f2a7a0', chip: '#5e2348', cm: 104,
  line: '「你上个月初三还欠两枚铜板，连本带利，三枚。」',
  bio: '管账四十年，酒馆里谁赢谁输、谁赊了几碗汤，全在他那本蓝皮账里。只算账，不劝人。',
  tell: '心里没底时，会把单片眼镜摘下来擦第二遍。',
  pose: { L: { at: [.235, .800, .270], F: [-.75, .05, .42], U: [.40, .05, .90], c: [.25, .4, .3] }, R: { at: [-.330, 1.02, .235], F: [.05, 1, .12], U: [-.95, .1, .25], c: [.45, .7, .1] }, head: [.03, -.12, .05], chest: [0, 0, 0] },
  props(b) {
    const g = metal('#e3b84e'), m = new T3.Group(); add(m, ring(.060, .0058), g); add(m, new T3.CircleGeometry(.058, 40), new T3.MeshPhysicalMaterial({ color: '#dff3ff', transparent: true, opacity: .20, roughness: .04, clearcoat: 1 }), [0, 0, .001]).castShadow = false; m.rotation.y = -.10; b.at('head', [-.081, 1.300, .183], m);
    b.at('head', [0, 0, 0], links([[-.141, 1.292, .176], [-.176, 1.225, .150], [-.196, 1.200, .080], [-.200, 1.255, .012]], 22, .0065, g));
    // 羽毛笔
    const q = new T3.Group(), sh = new T3.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(.030, .04, .036, .13, .008, .22); sh.bezierCurveTo(-.022, .14, -.020, .05, 0, 0); add(q, new T3.ExtrudeGeometry(sh, { depth: .003, bevelEnabled: false }), mat('#f6f1e4', { side: T3.DoubleSide }), [0, .06, 0]); add(q, cyl(.0022, .0032, .27), mat('#cdbb95'), [.002, .125, .0015]); add(q, new T3.ConeGeometry(.0045, .024, 10), metal('#c9a04a'), [.002, -.012, .0015], null, [PI, 0, 0]); q.rotation.set(-.55, .5, -.62); b.at('head', [.150, 1.375, .045], q);
    // 蓝皮账本
    const k = new T3.Group(), cover = mat('#27418c', { roughness: .6 }), page = mat('#f4ead0'); add(k, box(.195, .265, .008), cover, [0, 0, .021]); add(k, box(.195, .265, .008), cover, [0, 0, -.021]); add(k, box(.186, .254, .036), page, [.001, 0, 0]); add(k, box(.008, .265, .050), cover, [-.097, 0, 0]);
    add(k, box(.082, .150, .002), mat('#fff', { map: tex(160, 290, (c, w, h) => { c.fillStyle = '#f7ecd0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#a5322b'; c.lineWidth = 7; c.strokeRect(10, 10, w - 20, h - 20); c.fillStyle = '#2a1a17'; c.font = '900 92px "Noto Serif SC","Songti SC",serif'; c.textAlign = 'center'; c.fillText('总', w / 2, 122); c.fillText('账', w / 2, 230); }) }), [.035, .035, .0262]);
    for (let i = 0; i < 4; i++) add(k, box(.014, .0025, .052), mat('#f4ead0'), [-.090, -.095 + i * .063, 0]); add(k, box(.012, .09, .0015), mat('#c4372c'), [.045, -.165, 0]);
    b.loose('chest', [.110, .800, .300], k, [-.10, .22, -.10]);
    // 腰间算盘
    const a = new T3.Group(), w = mat('#7a4526', { roughness: .45 }); for (const y of [-.050, .050]) add(a, box(.185, .012, .020), w, [0, y, 0]); for (const x of [-.0925, .0925]) add(a, box(.012, .112, .020), w, [x, 0, 0]); add(a, box(.175, .006, .014), w, [0, .018, 0]);
    for (let i = 0; i < 7; i++) { const x = -.072 + i * .024; add(a, cyl(.0018, .0018, .100, 8), metal('#c9a04a'), [x, 0, 0]); for (const y of [.036, ...[0, 1, 2, 3].map(j => -.040 + j * .0112 + (j > (i * 3) % 4 ? .009 : 0))]) add(a, new T3.SphereGeometry(1, 14, 10), mat('#2f8f76', { roughness: .25 }), [x, y, 0], [.0105, .0052, .0105]); }
    a.rotation.set(-.05, .95, .06); b.at('hips', [.222, .470, .140], a); b.at('hips', [0, 0, 0], tube([[.200, .640, .150], [.232, .575, .150], [.226, .525, .140]], .0035, mat('#c4372c')));
    // 背后的钥匙圈
    const y = new T3.Group(); add(y, ring(.034, .0038), g); for (const r of [-.5, 0, .45]) { const s = new T3.Group(); add(s, cyl(.0036, .0036, .066, 10), g, [0, -.040, 0]); add(s, ring(.0105, .0034), g, [0, .000, 0]); add(s, box(.017, .006, .005), g, [.009, -.066, 0]); add(s, box(.013, .006, .005), g, [.007, -.054, 0]); s.position.set(Math.sin(r) * .034, -Math.cos(r) * .034, 0); s.rotation.z = r * .7; y.add(s); } b.at('hips', [-.090, .530, -.212], y);
  },
  notes: [
    ['服装', '绛紫暗纹长衫', '大襟右衽，菱形暗纹近看才有，下摆两侧开衩。', '#5e2348', 'hips', [-.09, .40, .200], [-.3, 0, 1]],
    ['服装', '金线滚边与盘扣', '三枚手盘扣，算错一次账就重缝一枚。', '#e0b04a', 'chest', [.135, .985, .150], [.5, 0, .9]],
    ['服装', '黑布套袖', '账房必备，挡墨水，也挡袖子里的秘密。', '#23222c', 'foreR', [-.505, .97, .064], [-.2, .1, 1]],
    ['服装', '米白长围巾', '尾端三道红线，是老伴织的。', '#e9dcc0', 'chest', [-.062, .93, .192], [-.2, 0, 1]],
    ['配饰', '单片眼镜', '黄铜圈，只在看账和看人时戴，其实没有度数。', '#e3b84e', 'head', [-.118, 1.345, .190], [-.4, .2, 1]],
    ['配饰', '眼镜链', '从镜框绕到耳羽后面，吓一跳也掉不进汤里。', '#e3b84e', 'head', [-.198, 1.205, .085], [-1, 0, .3]],
    ['配饰', '羽毛笔', '用自己换下来的羽毛削的，别在耳羽旁。', '#f6f1e4', 'head', [.215, 1.500, -.02], [.8, .5, .2]],
    ['配饰', '蓝皮总账', '夹着一条红签，签的那页写着店主的名字。', '#27418c', 'chest', [.115, .870, .330], [.2, 0, 1]],
    ['配饰', '青珠算盘', '红绳挂在腰上，走路会响，熟客一听就知道该结账了。', '#2f8f76', 'hips', [.245, .470, .155], [.85, 0, .55]],
    ['配饰', '后腰钥匙圈', '钱柜、酒窖、后门三把，睡觉也不离身。', '#e3b84e', 'hips', [-.090, .490, -.220], [-.1, 0, -1]],
  ] },
{ key: 'hippo',
  game: { scale: 1.26, hipY: -.33, z: 0, head: .33, temple: [.160, 1.50, 0], slump: .72, bluff: .16, doubt: -.03 },
  lines: {"play": ["{n} 张 {t}！看什么看。", "{n} 张 {t}，硬碰硬。", "接好了，{n} 张 {t}。"], "call": ["骗子！上台来说！", "当！回合结束，骗子！"], "safe": ["这点动静，比左勾拳差远了。", "铃还没响，我没倒。"]},
  name: '罗大钟', kind: '河马', job: '退役拳手', field: '#f07f5e', chip: '#2f86bd', cm: 187,
  line: '「我现在只跟牌动手。……你抖什么？」',
  bio: '擂台上打了十六年，最后一场赢了，下台却只想喝碗热汤。嗓门大，心软，最看不得别人连输。',
  tell: '拿到好牌会不自觉哼起入场曲。',
  pose: { L: { at: [.500, .735, .175], F: [-.15, -.95, .35], U: [.95, 0, .3], c: [.55, .75, .5] }, R: { at: [-.330, 1.115, .400], F: [.18, .80, .55], U: [-.35, -.50, .80], c: [1.35, 1.55, .9] }, head: [.05, .10, .04], chest: [0, -.06, 0] },
  props(b) {
    const p = new T3.Group(), m = mat('#ecc79a', { roughness: .8 }); for (const r of [.7, -.7]) add(p, new T3.CapsuleGeometry(.0135, .070, 6, 14), m, [0, 0, 0], [1, 1, .32], [0, 0, r]); add(p, box(.020, .020, .005), mat('#dba974'), [0, 0, .003], null, [0, 0, .78]); p.rotation.set(-1.02, 0, 0); b.at('head', [-.004, 1.583, .190], p);
    const s = new T3.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .015 : .034, a = PI / 2 + i * PI / 5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const g = new T3.Group(); add(g, new T3.ExtrudeGeometry(s, { depth: .008, bevelSize: .002, bevelThickness: .002, bevelSegments: 2 }), mat('#c4372c', { roughness: .3 })); b.at('spine', [0, .738, .336], g);
    for (const x of [-1, 1]) { const d = new T3.Group(); add(d, BALL, mat('#2f86bd', { roughness: .1 }), [0, 0, 0], [.017, .017, .010]); d.rotation.y = x * .6; b.at('spine', [x * .184, .738, .286], d); }
  },
  notes: [
    ['服装', '湖蓝缎面拳击袍', '退役那晚穿的，奶白宽边，衣襟早就合不拢了，靠冠军腰带扎住。', '#2f86bd', 'spine', [.285, .86, .165], [.8, 0, .6]],
    ['服装', '暗红拳击短裤', '奶白裤脚边，腰围比当年放了三回。', '#8f2433', 'legL', [.12, .48, .125], [.2, 0, 1]],
    ['服装', '格纹棉拖鞋', '膝盖怕凉，擂台靴送人了。', '#7b3f2c', 'footL', [.18, .08, .115], [.2, .5, .9]],
    ['服装', '背后铜钟刺绣', '拳台报时的铜钟，也是他外号的来历。', '#f2c33c', 'chest', [.02, 1.06, -.245], [0, 0, -1]],
    ['配饰', '冠军腰带', '红星正中，两侧蓝宝石，现在兼职挡肚子。', '#e3b23c', 'spine', [.080, .765, .336], [.3, .1, 1]],
    ['配饰', '脖子上的旧手套', '鞋带系着挂了八年，里面塞着给孩子们的糖。', '#cf3b2c', 'chest', [-.190, .950, .325], [-.3, 0, 1]],
    ['配饰', '缠手绷带', '每天早上照旧缠一遍，不缠睡不醒。', '#efe4cd', 'foreL', [.745, 1.15, .066], [.1, 0, 1]],
    ['配饰', '鼻梁创可贴', '不是打架，是开柜门撞的。', '#ecc79a', 'head', [.02, 1.592, .195], [.1, .8, .6]],
    ['配饰', '崩掉的下牙', '右边那颗断在第七回合，他说赢得值。', '#f2e4c4', 'jaw', [-.094, 1.392, .325], [-.4, .1, 1]],
  ] },
{ key: 'sloth',
  game: { scale: 1.50, hipY: -.32, z: .07, head: .26, temple: [.142, 1.30, 0], slump: .95, bluff: .22, doubt: -.09 },
  lines: {"play": ["哈欠……{n} 张……{t}。", "嗯……{n} 张 {t}……吧。", "{n} 张 {t}。我先眯会儿。"], "call": ["骗……子……", "我是困，不是瞎。骗子。"], "safe": ["……刚才响了吗？", "没事……接着睡。"]},
  name: '胡一盹', kind: '树懒', job: '酒保', field: '#a9d3e6', chip: '#4c6b3c', cm: 126,
  line: '「你的酒……好了。……哦，那是昨天点的。」',
  bio: '一杯酒要调一刻钟，可没人催，因为真的好喝。打着瞌睡也能听见谁的杯子空了。',
  tell: '忽然睁大眼睛，就是牌不好。',
  pose: { L: { at: [.300, .490, .060], F: [-.05, -1, .10], U: [1, 0, .1], c: [.25, .35, .2] }, R: { at: [-.285, .900, .335], F: [.10, .05, 1], U: [-1, .05, .12], c: [.75, .95, .5] }, head: [.20, .10, .16], chest: [.06, 0, .03] },
  props(b) {
    const st = metal('#d8dde0', .2), br = metal('#d9a440'), s = new T3.Group(); add(s, new T3.LatheGeometry([[0, -.095], [.034, -.095], [.037, -.088], [.046, .030], [.046, .036]].map(p => new T3.Vector2(...p)), 36), st); add(s, new T3.LatheGeometry([[.0475, .032], [.0475, .044], [.030, .078], [.021, .086], [.021, .108], [.017, .116], [0, .118]].map(p => new T3.Vector2(...p)), 36), br); for (const y of [-.055, .012]) add(s, ring(.0405 + (y + .055) * .06, .0022), br, [0, y, 0], null, [PI / 2, 0, 0]);
    b.loose('handR', [-.225, .915, .440], s, [.14, 0, -.10]);
    // 背后的双铃闹钟
    const c = new T3.Group(), red = mat('#c9382c', { roughness: .3 }); add(c, cyl(.062, .062, .036, 44), red, [0, 0, 0], null, [PI / 2, 0, 0]); add(c, new T3.CircleGeometry(.054, 44), mat('#fff', { map: tex(256, 256, g => { g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#2a1a17'; for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * PI / 6); g.fillRect(-4, -112, 8, i % 3 ? 14 : 28); g.restore(); } g.save(); g.rotate(2.75); g.fillRect(-6, -64, 12, 72); g.restore(); g.save(); g.rotate(-.35); g.fillRect(-4, -94, 8, 102); g.restore(); g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill(); }) }), [0, 0, .0185]);
    for (const x of [-1, 1]) { add(c, new T3.SphereGeometry(.024, 22, 12, 0, 7, 0, PI / 2), br, [x * .037, .062, 0], null, [0, 0, -x * .5]); add(c, cyl(.005, .004, .026, 10), br, [x * .036, -.066, 0], null, [0, 0, x * .45]); } add(c, cyl(.003, .003, .028, 8), br, [0, .072, 0]); add(c, BALL, br, [0, .088, 0], .0075);
    c.rotation.set(0, PI, 0); b.at('chest', [.010, .880, -.172], c); b.at('chest', [0, 0, 0], tube([[.105, 1.030, -.075], [.075, .965, -.148], [.045, .915, -.165]], .0045, mat('#7a4526'))); b.at('chest', [0, 0, 0], tube([[-.055, .840, -.160], [-.110, .780, -.140], [-.158, .740, -.080]], .0045, mat('#7a4526')));
    // 眼罩上绣的闭眼
    for (const x of [-1, 1]) { const e = new T3.Group(); add(e, new T3.TorusGeometry(.018, .0022, 8, 20, PI), mat('#f4d06a'), [0, 0, 0], null, [0, 0, PI]); for (const a of [-.8, 0, .8]) add(e, cyl(.0016, .0016, .009, 6), mat('#f4d06a'), [Math.sin(a) * .0225, -Math.cos(a) * .0225, 0], null, [0, 0, a]); e.rotation.set(-.55, x * .33, 0); b.at('head', [x * .044, 1.353, .107], e); }
    // 围裙口袋里的吧勺和薄荷
    const p = new T3.Group(); add(p, cyl(.0028, .0028, .12, 8), st, [.030, 0, 0], null, [0, 0, -.12]); add(p, BALL, st, [.038, .064, 0], [.010, .014, .004]); add(p, cyl(.002, .002, .07, 6), mat('#4b8a3a'), [-.030, 0, 0]); for (const [x, y, r] of [[-.045, .036, .8], [-.016, .040, -.8], [-.030, .056, 0]]) add(p, BALL, mat('#5fae48', { roughness: .6 }), [x, y, 0], [.010, .019, .004], [0, 0, r]); b.at('hips', [0, .595, .166], p);
  },
  notes: [
    ['服装', '苔绿长围裙', '厚帆布，肩带从枕头底下绕过，在背后打一个大蝴蝶结。', '#4c6b3c', 'spine', [.105, .72, .130], [.6, 0, 1]],
    ['服装', '红白条纹衬衫', '袖子卷过手肘，胳膊太长，买不到合适的。', '#c9603a', 'armR', [-.27, 1.02, .072], [-.2, .2, 1]],
    ['服装', '灰蓝卷脚长裤', '裤脚卷到脚踝，洒了酒也沾不着。', '#38424f', 'shinR', [-.11, .23, .085], [-.2, 0, 1]],
    ['配饰', '淡紫颈枕', '随时能睡，星点花纹，已经压扁半边。', '#9a8fd0', 'neck', [.140, 1.10, .075], [.8, .3, .6]],
    ['配饰', '深蓝眼罩', '绣着一对闭着的眼睛，推到头顶当发箍。', '#26415c', 'head', [-.050, 1.362, .106], [-.2, .6, .9]],
    ['配饰', '黄铜口调酒壶', '摇得极慢，冰都化匀了，所以格外顺口。', '#d9a440', 'handR', [-.225, .960, .490], [.0, .1, 1], 1],
    ['配饰', '肩头酒巾', '一道红边，擦杯子、擦桌子、擦口水。', '#f6f1e6', 'chest', [-.125, .950, .136], [-.4, 0, 1]],
    ['配饰', '围裙口袋', '插着吧勺和一枝薄荷，薄荷是自己长出来的。', '#5d7f49', 'hips', [-.045, .535, .186], [-.1, 0, 1]],
    ['配饰', '背后双铃闹钟', '背带斜挎着，打烊时响，经常叫不醒他。', '#c9382c', 'chest', [.010, .895, -.195], [0, 0, -1]],
  ] },
];
root.GAMBLER_INFO = GAMBLERS;
// 牌局用的角色：网格 + 名字、台词、坐姿和出牌性格
root.tavernCast = () => GAMBLERS.map(c => ({ ...root.GAMBLERS[c.key], name: c.name, job: c.kind + c.job, lines: c.lines, props: c.props, ...c.game }));
})(self);
