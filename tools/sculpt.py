"""用有向距离场（SDF）雕刻四个角色，生成 models.js。
运行：python3 tools/sculpt.py [角色...]   需要 numpy scikit-image fast-simplification
坐标单位米，y 向上，脸朝 +z，双臂沿 x 平伸（T 字姿势）。每个图元都绑定一根骨骼，蒙皮权重由距离算出。"""
import numpy as np, base64, json, sys, os
from concurrent.futures import ProcessPoolExecutor
from skimage.measure import marching_cubes
import fast_simplification as fs

BONES = ['hips','spine','chest','neck','head','jaw','earL','earR','armL','foreL','handL','f1L','f2L','thL','armR','foreR','handR','f1R','f2R','thR','legL','shinL','footL','legR','shinR','footR']
BI = {b: i for i, b in enumerate(BONES)}
hexc = lambda h: np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], float)
v3 = lambda *a: np.array(a, float)

def rot(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = *(f(np.radians(rx)) for f in (np.cos, np.sin)), *(f(np.radians(ry)) for f in (np.cos, np.sin)), *(f(np.radians(rz)) for f in (np.cos, np.sin))
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]]) @ np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]) @ np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])

class Prim:
    def __init__(s, kind, bone, k, neg, col, **p): s.kind, s.bone, s.k, s.neg, s.col = kind, bone, k, neg, col; s.p = p
    def d(s, P):
        p = s.p
        if s.kind == 'E':
            q = (P - p['c']) @ p['R'] if p['R'] is not None else P - p['c']
            a = np.linalg.norm(q / p['r'], axis=-1); b = np.linalg.norm(q / p['r'] ** 2, axis=-1)
            return np.where(b > 1e-6, a * (a - 1) / np.maximum(b, 1e-6), -min(p['r']))
        if s.kind == 'C':
            a, b = p['a'], p['b']; ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
            return np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (p['ra'] + (p['rb'] - p['ra']) * t)
        if s.kind == 'T':
            q = (P - p['c']) @ p['R'] if p['R'] is not None else P - p['c']
            x = q[..., 0] / p['sx']; z = q[..., 2] / p['sz']; l = np.hypot(x, z) - 1
            return np.hypot(l * min(p['sx'], p['sz']), q[..., 1] / p['fl']) - p['r']
        if s.kind == 'B':
            q = np.abs((P - p['c']) @ p['R'] if p['R'] is not None else P - p['c']) - p['r'] + p['e']
            return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - p['e']
    def box(s):
        p = s.p
        if s.kind == 'C': r = max(p['ra'], p['rb']); return np.minimum(p['a'], p['b']) - r, np.maximum(p['a'], p['b']) + r
        r = max(p['r']) if s.kind in 'EB' else max(p['sx'], p['sz']) + p['r'] * 2
        if s.kind in 'EB' and p['R'] is None: return p['c'] - p['r'], p['c'] + p['r']
        return p['c'] - r * 1.05, p['c'] + r * 1.05

class Part:
    """一个部件：同一种材质的一张网格。kind: 0 皮肤 1 布 2 皮革 3 金属/珠宝 4 发光"""
    def __init__(s, name, col, h=.006, tris=6000, rough=.6, kind=0, k=.03, disp=None, paint=None, ws=.022):
        s.name, s.col, s.h, s.tris, s.rough, s.kind, s.k, s.disp, s.paint, s.ws = name, hexc(col), h, tris, rough, kind, k, disp, paint, ws; s.L = []
    def _a(s, kind, bone, k, neg, col, **p): s.L.append(Prim(kind, bone, s.k if k is None else k, neg, hexc(col) if col else None, **p)); return s
    def E(s, bone, c, r, R=None, k=None, neg=False, col=None): return s._a('E', bone, k, neg, col, c=v3(*c), r=v3(*r), R=None if R is None else rot(*R))
    def B(s, bone, c, r, e=.005, R=None, k=None, neg=False, col=None): return s._a('B', bone, k, neg, col, c=v3(*c), r=v3(*r), e=e, R=None if R is None else rot(*R))
    def C(s, bone, a, b, ra, rb, k=None, neg=False, col=None): return s._a('C', bone, k, neg, col, a=v3(*a), b=v3(*b), ra=ra, rb=rb)
    def T(s, bone, c, sx, sz, r, fl=1, R=None, k=None, col=None): return s._a('T', bone, k, False, col, c=v3(*c), sx=sx, sz=sz, r=r, fl=fl, R=None if R is None else rot(*R))
    def m(s, f, bone, *pts, **kw):  # 左右镜像：骨骼名自动加 L/R
        for sg, sd in ((1, 'L'), (-1, 'R')):
            q = [v3(p[0] * sg, p[1], p[2]) if i in ((0,) if f in 'EBT' else (0, 1)) else p for i, p in enumerate(pts)]
            o = dict(kw)
            if o.get('R') is not None: o['R'] = (o['R'][0], o['R'][1] * sg, o['R'][2] * sg)
            getattr(s, f)(bone + sd if bone + sd in BI else bone, *q, **o)
        return s
    def comb(s, D, d, pr):
        k = pr.k
        if pr.neg:
            h = np.clip(.5 - .5 * (D + d) / k, 0, 1); return D * (1 - h) - d * h + k * h * (1 - h)
        h = np.clip(.5 + .5 * (d - D) / k, 0, 1); return d * (1 - h) + D * h - k * h * (1 - h)
    def field(s, P):
        D = np.full(P.shape[:-1], 1e3)
        for pr in s.L: D = s.comb(D, pr.d(P), pr)
        return D + (s.disp(P) if s.disp else 0)
    def mesh(s):
        lo = np.min([p.box()[0] for p in s.L if not p.neg], 0) - .03; hi = np.max([p.box()[1] for p in s.L if not p.neg], 0) + .03
        ax = [np.arange(lo[i], hi[i] + s.h, s.h) for i in range(3)]; D = np.full([len(a) for a in ax], .2)
        for p in s.L:
            a, b = p.box(); m = p.k + .035; sl = tuple(slice(max(0, int((a[i] - m - lo[i]) / s.h)), max(0, int((b[i] + m - lo[i]) / s.h) + 2)) for i in range(3))
            G = np.stack(np.meshgrid(*[ax[i][sl[i]] for i in range(3)], indexing='ij'), -1)
            if G.size: D[sl] = s.comb(D[sl], p.d(G), p)
        if s.disp:
            n = np.abs(D) < .03; I = np.argwhere(n); D[n] += s.disp(lo + I * s.h)
        V, F, _, _ = marching_cubes(D, 0, spacing=(s.h,) * 3); V = V + lo
        if len(F) > s.tris: V, F = fs.simplify(V.astype('f4'), F.astype('i4'), 1 - s.tris / len(F))
        return V.astype(float), F
    def grad(s, V, e=.0025):
        g = np.stack([s.field(V + e * np.eye(3)[i]) - s.field(V - e * np.eye(3)[i]) for i in range(3)], -1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    def skin(s, V):
        pos = [p for p in s.L if not p.neg]; ds = np.stack([p.d(V) for p in pos], 1); dm = ds.min(1, keepdims=True)
        w = np.exp(-(ds - dm) / s.ws); W = np.zeros((len(V), len(BONES)))
        for i, p in enumerate(pos): W[:, BI[p.bone]] = np.maximum(W[:, BI[p.bone]], w[:, i])
        c = np.exp(-(ds - dm) / .006); c /= c.sum(1, keepdims=True); C = c @ np.array([s.col if p.col is None else p.col for p in pos])
        o = np.argsort(-W, 1)[:, :4]; ww = np.take_along_axis(W, o, 1); ww[ww < .02] = 0; ww /= ww.sum(1, keepdims=True)
        return o, ww, C

# ---------- 噪声 ----------
def noise(P, f):
    q = P * f; s = np.sin
    return (s(q[..., 0] * 1.7 + 2 * s(q[..., 1] * 1.1)) + s(q[..., 1] * 1.9 + 2 * s(q[..., 2] * 1.3)) + s(q[..., 2] * 1.6 + 2 * s(q[..., 0] * 1.2))) / 3
def folds(a, f): return lambda P: a * noise(P, f) + a * .5 * noise(P[..., [1, 2, 0]], f * 2.1)
mixc = lambda C, c, w: C * (1 - w[:, None]) + hexc(c) * w[:, None]
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def hands(skin, w, y, hs, fing=4, rad=.0115, claws=None):
    """手：掌心朝下，手指沿 x，拇指朝前"""
    p = Part('hand', skin, h=.0032, tris=5200, rough=.6, k=.010, ws=.006)
    p.m('C', 'fore', (w - .07, y, 0), (w + .005, y, 0), .034 * hs, .027 * hs, k=.02)
    p.m('E', 'hand', (w + .045 * hs, y, 0), (.052 * hs, .021 * hs, .043 * hs), k=.02)
    p.m('E', 'hand', (w + .03 * hs, y - .006, .026 * hs), (.034 * hs, .019 * hs, .02 * hs), k=.014)
    wd = .078 * hs
    for j in range(fing):
        z = (j / (fing - 1) - .5) * -wd; L = (.043, .048, .046, .036)[j if fing == 4 else j] * hs; r = rad * hs; x0 = w + (.083 - abs(j - (fing - 1) / 2) * .005) * hs
        p.m('C', 'f1', (x0, y + .001, z), (x0 + L, y - .004, z * 1.12), r * 1.1, r, k=.006)
        p.m('C', 'f2', (x0 + L, y - .004, z * 1.12), (x0 + L * 1.75, y - .013, z * 1.15), r, r * .82, k=.004)
        p.m('E', 'hand', (x0 - .004, y + .009 * hs, z), (.012 * hs, .008 * hs, .010 * hs), k=.008)
        if claws: p.m('C', 'f2', (x0 + L * 1.75, y - .012, z * 1.15), (x0 + L * 1.75 + .016 * hs, y - .022, z * 1.15), r * .5, .002, k=.002, col=claws)
    p.m('C', 'th', (w + .022 * hs, y - .008, .034 * hs), (w + .056 * hs, y - .013, .066 * hs), r * 1.35, r * 1.15, k=.014)
    p.m('C', 'th', (w + .056 * hs, y - .013, .066 * hs), (w + .088 * hs, y - .017, .079 * hs), r * 1.15, r * .9, k=.004)
    return p

# ---------- 公牛 ----------
def bull():
    J = dict(hips=(0,1.0,0), spine=(0,1.1,0), chest=(0,1.28,0), neck=(0,1.56,0), head=(0,1.68,.03), jaw=(0,1.735,.09), ear=(.115,1.845,.04), arm=(.28,1.50,-.01), fore=(.60,1.50,-.01), hand=(.90,1.50,-.01), leg=(.12,.95,0), shin=(.14,.54,.02), foot=(.15,.13,-.03))
    F = '#54413a'
    def torso(p, g=0):
        p.E('hips',(0,1.0,0),(.185+g,.13+g,.135+g)); p.E('spine',(0,1.15,.012),(.19+g,.16+g,.145+g)); p.E('chest',(0,1.36,0),(.255+g,.19+g,.165+g))
        p.m('E','chest',(.105,1.41,.095),(.125+g,.09+g,.072+g)); p.m('C','chest',(.05,1.575,-.03),(.24,1.52,-.02),.075+g,.075+g); p.m('E','chest',(.16,1.33,-.07),(.12+g,.17+g,.08+g))
        return p
    def arms(p, g=0, x1=.9):
        p.m('E','arm',(.31,1.505,-.01),(.115+g,.105+g,.105+g),k=.05)
        if x1 < .5: return p.m('C','arm',(.33,1.50,-.01),(x1,1.50,-.01),.083+g,.082+g+.006)
        p.m('C','arm',(.33,1.50,-.01),(.60,1.50,-.01),.078,.062); p.m('E','arm',(.45,1.512,.018),(.105,.058,.055)); p.m('E','arm',(.46,1.485,-.04),(.1,.055,.05))
        p.m('C','fore',(.60,1.50,-.01),(.90,1.50,-.01),.064,.04); p.m('E','fore',(.69,1.505,.008),(.10,.064,.066)); return p
    body = Part('body',F,h=.007,tris=5200,rough=.62,k=.045,disp=folds(.0012,38)); torso(body); arms(body); body.C('neck',(0,1.5,-.01),(0,1.72,.03),.135,.12,k=.07)
    legs = Part('legs',F,h=.007,tris=2600,rough=.62,k=.04)
    legs.m('C','shin',(.14,.56,.02),(.15,.16,-.035),.07,.047); legs.m('E','shin',(.145,.43,-.025),(.062,.12,.065)); legs.m('E','foot',(.15,.13,-.02),(.052,.05,.06))
    hoof = Part('hoof','#2a211d',h=.006,tris=2000,rough=.35,k=.012,kind=2)
    for o in (-.027,.027): hoof.m('E','foot',(.15+o,.045,.035),(.034,.052,.085))
    hoof.B('foot'+'L',(.15,-.05,.03),(.2,.05,.2),neg=True,k=.006); hoof.B('footR',(-.15,-.05,.03),(.2,.05,.2),neg=True,k=.006)
    # 头：宽额、长口鼻、厚鼻镜
    def paint(V,C):
        C = mixc(C,'#35271f',ss(1.80,1.72,V[:,1])*ss(.14,.24,V[:,2])*.75); C = mixc(C,'#6b554a',ss(1.86,1.95,V[:,1])*.45)
        return C*(1+.07*noise(V,60))[:,None]
    H = Part('head',F,h=.0036,tris=12000,rough=.55,k=.032,paint=paint,ws=.012,disp=folds(.0011,70))
    H.C('neck',(0,1.5,-.01),(0,1.72,.03),.135,.12); H.E('head',(0,1.845,.045),(.112,.112,.115)); H.E('head',(0,1.925,.03),(.095,.05,.075))
    H.C('head',(0,1.86,.12),(0,1.785,.235),.072,.066); H.E('head',(0,1.768,.25),(.086,.058,.066)); H.m('E','head',(.045,1.775,.272),(.045,.04,.04))
    H.m('E','head',(.075,1.79,.10),(.05,.075,.075)); H.m('C','head',(.022,1.897,.150),(.098,1.905,.105),.026,.021,k=.018)
    H.m('C','head',(.035,1.832,.195),(.05,1.79,.235),.016,.012,k=.02)
    H.E('jaw',(0,1.692,.19),(.070,.036,.085),k=.016); H.E('jaw',(0,1.690,.245),(.05,.028,.035),k=.02); H.m('C','jaw',(.07,1.735,.08),(.05,1.695,.18),.036,.03,k=.03)
    H.E('head',(0,1.722,.292),(.074,.0075,.07),neg=True,k=.010)
    H.m('E','head',(.075,1.728,.235),(.026,.009,.05),neg=True,k=.010)
    H.m('E','head',(.034,1.787,.315),(.017,.0125,.024),R=(0,0,-25),neg=True,k=.010)
    H.m('E','head',(.066,1.858,.178),(.030,.023,.03),neg=True,k=.014)
    H.m('C','ear',(.10,1.845,.04),(.17,1.848,.03),.024,.034,k=.02); H.m('E','ear',(.205,1.84,.03),(.075,.036,.018),R=(0,0,-12),k=.02); H.m('E','ear',(.20,1.836,.05),(.058,.02,.014),R=(0,0,-12),neg=True,k=.012)
    H.m('C','head',(.02,1.945,.095),(.035,1.915,.15),.022,.008,k=.012,col='#2b201b'); H.C('head',(0,1.95,.09),(0,1.905,.158),.024,.007,k=.012,col='#2b201b')
    nose = Part('nose','#1c1516',h=.0034,tris=1800,rough=.28,k=.014); nose.E('head',(0,1.79,.302),(.057,.034,.022)); nose.m('E','head',(.036,1.788,.297),(.031,.032,.024)); nose.m('E','head',(.034,1.787,.322),(.0155,.012,.02),R=(0,0,-25),neg=True,k=.006)
    hp = [(.075,1.93,.03,.041),(.14,1.945,.03,.040),(.205,1.965,.035,.034),(.252,2.01,.045,.027),(.268,2.07,.058,.019),(.258,2.125,.07,.011),(.243,2.16,.078,.004)]
    def hpaint(V,C):
        r = np.abs(V[:,0]); C = mixc(C,'#231b17',ss(2.02,2.15,V[:,1])); return C*(1+.12*np.sin(r*230)*ss(.24,.16,r))[:,None]
    horn = Part('horn','#8a7760',h=.004,tris=3000,rough=.38,k=.012,kind=2,paint=hpaint,disp=lambda P:.0013*np.sin(np.abs(P[...,0])*230)*ss(.24,.16,np.abs(P[...,0])))
    for a,b in zip(hp,hp[1:]): horn.m('C','head',a[:3],b[:3],a[3],b[3])
    shirt = Part('shirt','#4a4d44',h=.0065,tris=6500,rough=.88,kind=1,k=.045,disp=folds(.0032,26)); torso(shirt,.012); arms(shirt,.012,.455)
    shirt.m('B','arm',(.60,1.5,0),(.125,.3,.3),neg=True,k=.006); shirt.B('hips',(0,.86,0),(.4,.1,.4),neg=True,k=.006); shirt.E('neck',(0,1.66,.05),(.125,.13,.135),neg=True,k=.012); shirt.C('chest',(0,1.6,.17),(0,1.47,.2),.03,.004,neg=True,k=.006)
    cuff = Part('cuff','#3b3e37',h=.005,tris=1800,rough=.85,kind=1,k=.006); cuff.m('T','arm',(.463,1.5,-.01),.102,.102,.009,fl=1.8,R=(0,0,90))
    collar = Part('collar','#41443c',h=.0045,tris=3000,rough=.85,kind=1,k=.012); collar.T('neck',(0,1.592,.012),.152,.15,.012,fl=2.6,R=(14,0,0)); collar.m('B','chest',(.088,1.553,.142),(.026,.052,.007),e=.006,R=(-32,22,38)); collar.C('chest',(0,1.64,.17),(0,1.53,.22),.03,.022,neg=True,k=.005)
    btn = Part('btn','#1e1d1a',h=.0028,tris=700,rough=.3,kind=2,k=.002)
    for y,z in ((1.455,.182),(1.405,.186)): btn.E('chest',(.0,y,z),(.0085,.0085,.006))
    pants = Part('pants','#2b333d',h=.007,tris=5200,rough=.9,kind=1,k=.045,disp=folds(.0036,30)); pants.E('hips',(0,1.0,0),(.196,.135,.147)); pants.E('hips',(0,.93,-.03),(.175,.11,.135))
    pants.m('C','leg',(.115,.93,.0),(.14,.54,.02),.118,.085); pants.m('E','leg',(.135,.77,.03),(.095,.17,.095)); pants.m('C','shin',(.14,.54,.02),(.146,.36,.0),.087,.084); pants.B('hips',(0,1.16,0),(.4,.105,.4),neg=True,k=.006); pants.B('shinL',(.15,.26,0),(.14,.08,.3),neg=True,k=.006); pants.B('shinR',(-.15,.26,0),(.14,.08,.3),neg=True,k=.006)
    belt = Part('belt','#1b1614',h=.005,tris=2000,rough=.4,kind=2,k=.006); belt.T('hips',(0,1.035,0),.2,.152,.011,fl=2)
    buckle = Part('buckle','#a08c5a',h=.0035,tris=800,rough=.3,kind=3,k=.004); buckle.B('hips',(0,1.035,.163),(.03,.022,.007)); buckle.B('hips',(0,1.035,.17),(.018,.011,.01),neg=True)
    return dict(name='阿牛',scale=1.35,hipY=-.33,J=J,parts=[body,legs,hoof,H,nose,horn,shirt,cuff,collar,btn,pants,belt,buckle,hands(F,.90,1.50,1.28)],
        eyes=[(.066,1.857,.160,.0265)],iris='#b98a35',lid='#4b3a33',open=.6,bluff=.12,doubt=-.08,temple=(.125,1.90,.05),slump=.95)

# ---------- 猪 ----------
def pig():
    J = dict(hips=(0,.74,0), spine=(0,.86,0), chest=(0,1.08,0), neck=(0,1.27,.02), head=(0,1.33,.03), jaw=(0,1.385,.09), ear=(.125,1.545,.03), arm=(.27,1.20,-.01), fore=(.54,1.20,-.01), hand=(.80,1.20,-.01), leg=(.15,.68,0), shin=(.17,.40,.01), foot=(.18,.11,-.01))
    F = '#c78672'
    def torso(p, g=0):
        p.E('hips',(0,.76,0),(.255+g,.15+g,.20+g)); p.E('spine',(0,.95,.045),(.285+g,.235+g,.245+g)); p.E('chest',(0,1.15,.0),(.265+g,.17+g,.18+g)); p.m('E','chest',(.115,1.125,.12),(.115+g,.085+g,.085+g),k=.03)
        return p.m('C','chest',(.06,1.29,-.03),(.23,1.225,-.02),.085+g,.085+g)
    def paint(V,C): return mixc(C,'#a55f52',(.5+.5*noise(V,14))*.35)*(1+.05*noise(V,70))[:,None]
    body = Part('body',F,h=.0075,tris=6500,rough=.5,k=.055,paint=paint,disp=folds(.0012,32)); torso(body)
    body.m('E','arm',(.30,1.20,-.01),(.115,.105,.105)); body.m('C','arm',(.32,1.2,-.01),(.54,1.2,-.01),.092,.08); body.m('E','arm',(.42,1.175,-.01),(.10,.075,.075)); body.m('C','fore',(.54,1.2,-.01),(.8,1.2,-.01),.084,.052); body.m('E','fore',(.63,1.2,.0),(.10,.085,.085)); body.C('neck',(0,1.2,0),(0,1.36,.03),.17,.165)
    legs = Part('legs',F,h=.007,tris=2400,rough=.5,k=.04,paint=paint); legs.m('C','shin',(.17,.42,.01),(.18,.14,-.01),.085,.062); legs.m('E','foot',(.18,.12,0),(.064,.05,.07))
    hoof = Part('hoof','#3a2a26',h=.006,tris=1800,rough=.35,k=.01,kind=2)
    for o in (-.031,.031): hoof.m('E','foot',(.18+o,.04,.045),(.038,.047,.085))
    hoof.B('footL',(.18,-.05,.03),(.17,.05,.2),neg=True,k=.006); hoof.B('footR',(-.18,-.05,.03),(.17,.05,.2),neg=True,k=.006)
    def hp(V,C):
        C = mixc(C,'#b0604f',ss(.24,.30,V[:,2])*.55); C = mixc(C,'#b5624f',np.exp(-((np.abs(V[:,0])-.115)**2+(V[:,1]-1.41)**2)/.0016)*.5*(V[:,2]>.05)); return C*(1+.05*noise(V,80))[:,None]
    H = Part('head',F,h=.0038,tris=11500,rough=.45,k=.04,paint=hp,ws=.012,disp=folds(.0009,60))
    H.C('neck',(0,1.2,0),(0,1.36,.03),.17,.165); H.E('head',(0,1.475,.035),(.155,.145,.14)); H.E('head',(0,1.40,.055),(.18,.095,.14)); H.m('E','head',(.095,1.415,.125),(.075,.062,.062)); H.C('head',(0,1.47,.13),(0,1.465,.225),.078,.062,k=.045)
    H.C('head',(0,1.468,.225),(0,1.472,.262),.06,.059,k=.010); H.E('head',(0,1.475,.318),(.075,.075,.02),neg=True,k=.012)
    H.m('E','head',(.022,1.474,.297),(.0125,.018,.022),neg=True,k=.008); H.m('C','head',(.02,1.535,.155),(.095,1.54,.115),.022,.018,k=.02)
    H.C('head',(-.03,1.525,.19),(.03,1.525,.19),.004,.004,neg=True,k=.012)
    H.E('jaw',(0,1.355,.13),(.105,.042,.09),k=.018); H.E('jaw',(0,1.35,.175),(.06,.032,.045),k=.03)
    for i in range(7):
        t0,t1=[(-1+2*(i+q)/7) for q in (0,1)]; f=lambda t:(t*.092,1.388+.022*t*t,.222-.085*t*t); H.C('head',f(t0),f(t1),.0062,.0062,neg=True,k=.009)
    H.E('jaw',(0,1.283,.10),(.135,.05,.11),k=.02)
    H.m('E','head',(.068,1.515,.158),(.026,.022,.026),neg=True,k=.014)
    def ep(V,C):
        q=[hexc(c) for c in ('#d0587a','#d98a3e','#c9c04a','#4fae78','#4a78c8','#8a58c0')]; t=np.clip((np.abs(V[:,0])-.15)/.17,0,.999)*5; i=t.astype(int); fr=(t-i)[:,None]; q=np.array(q); c=q[i]*(1-fr)+q[i+1]*fr
        w=ss(.15,.18,np.abs(V[:,0]))*(V[:,2]>.045+.12*(np.abs(V[:,0])-.13)); return C*(1-w[:,None]*.8)+c*w[:,None]*.8
    ears = Part('ears',F,h=.0042,tris=3600,rough=.5,k=.03,paint=ep,ws=.02); ears.m('C','ear',(.10,1.55,.03),(.16,1.565,.045),.036,.03); ears.m('E','ear',(.225,1.525,.065),(.105,.068,.017),R=(10,-18,-32)); ears.m('E','ear',(.215,1.525,.088),(.08,.048,.016),R=(10,-18,-32),neg=True,k=.012)
    tank = Part('tank','#b9b3a3',h=.0065,tris=6000,rough=.9,kind=1,k=.055,disp=folds(.0034,22),paint=lambda V,C:mixc(C,'#7d735f',np.clip(noise(V,9)*.5+.15,0,1)*.6)); torso(tank,.012); tank.m('E','chest',(.335,1.25,0),(.135,.19,.24),neg=True,k=.012); tank.E('chest',(0,1.36,.10),(.135,.155,.24),neg=True,k=.012); tank.E('chest',(0,1.37,-.15),(.13,.10,.2),neg=True,k=.012); tank.B('hips',(0,.66,0),(.5,.09,.5),neg=True,k=.006)
    pants = Part('pants','#2d2b2c',h=.0075,tris=4800,rough=.92,kind=1,k=.05,disp=folds(.004,26)); pants.E('hips',(0,.75,0),(.268,.15,.215)); pants.m('C','leg',(.14,.7,0),(.17,.4,.01),.135,.118); pants.m('C','shin',(.17,.42,.01),(.172,.33,.01),.118,.12); pants.B('hips',(0,.93,0),(.5,.12,.5),neg=True,k=.006); pants.B('shinL',(.18,.22,0),(.17,.09,.3),neg=True,k=.006); pants.B('shinR',(-.18,.22,0),(.17,.09,.3),neg=True,k=.006)
    belt = Part('belt','#241a17',h=.005,tris=2400,rough=.42,kind=2,k=.006); belt.T('hips',(0,.80,.004),.277,.232,.014,fl=2)
    apron = Part('apron','#1f1a1a',h=.006,tris=1400,rough=.55,kind=2,k=.01,disp=folds(.003,24)); apron.B('hips',(0,.66,.235),(.075,.17,.012),e=.01,R=(4,0,0))
    studs = Part('studs','#c9b37a',h=.0035,tris=1800,rough=.25,kind=3,k=.003)
    for a in (-60,-40,-22,22,40,60): studs.E('hips',(np.sin(np.radians(a))*.291,.80,.004+np.cos(np.radians(a))*.246),(.012,.012,.012))
    brace = Part('brace','#1d1c22',h=.0045,tris=2600,rough=.35,kind=2,k=.006); brace.C('foreL',(.665,1.2,-.005),(.765,1.2,-.008),.088,.07); brace.B('foreL',(.57,1.2,0),(.09,.2,.2),neg=True)
    brace.B('foreL',(.86,1.2,0),(.09,.2,.2),neg=True)
    sq = Part('sq','#c9a24a',h=.0035,tris=1600,rough=.28,kind=3,k=.002)
    for i,x in enumerate((.69,.715,.74)):
        for j in range(8):
            if (i+j)%2==0: a=j*np.pi/4; r=.0835-(x-.69)*.18; sq.B('foreL',(x,1.2+np.cos(a)*r,-.005+np.sin(a)*r),(.0105,.012,.012),e=.002,R=(np.degrees(a),0,0))
    visor = Part('visor','#7a2a9c',h=.0036,tris=3600,rough=.12,kind=3,k=.02,paint=lambda V,C:mixc(C,'#e0559a',ss(-.02,.14,V[:,0]+V[:,1]-1.52)*.8)); visor.E('head',(0,1.522,.04),(.166,.05,.147)); visor.m('E','head',(.066,1.515,.135),(.068,.043,.052)); visor.E('head',(0,1.47,.24),(.07,.055,.09),neg=True,k=.01)
    return dict(name='老朱',scale=1.4,hipY=-.36,J=J,parts=[body,legs,hoof,H,ears,tank,pants,belt,apron,studs,brace,sq,visor,hands(F,.80,1.20,1.32,fing=3,rad=.0165)],
        eyes=[],iris='#5a3a20',lid='#b67665',open=.5,bluff=.32,doubt=-.03,temple=(.165,1.49,.04),slump=.8)

# ---------- 兔子 ----------
def rabbit():
    J = dict(hips=(0,.90,0), spine=(0,.99,0), chest=(0,1.10,0), neck=(0,1.27,-.005), head=(0,1.385,.0), jaw=(0,1.425,.04), ear=(.048,1.585,-.005), arm=(.135,1.235,-.01), fore=(.37,1.235,-.01), hand=(.595,1.235,-.01), leg=(.07,.86,0), shin=(.075,.47,.005), foot=(.075,.09,-.01))
    F = '#d6b794'
    def torso(p, g=0):
        p.E('hips',(0,.895,-.005),(.138+g,.105+g,.102+g)); p.E('spine',(0,1.01,0),(.083+g,.10+g,.064+g)); p.E('chest',(0,1.145,0),(.112+g,.10+g,.073+g)); p.m('E','chest',(.052,1.158,.062),(.053+g,.05+g,.045+g),k=.02); return p.m('E','hips',(.06,.875,-.045),(.075+g,.075+g,.065+g))
    body = Part('body',F,h=.0055,tris=4600,rough=.55,k=.03); torso(body); body.m('C','chest',(.03,1.245,-.005),(.125,1.235,-.01),.033,.036); body.C('neck',(0,1.2,-.005),(0,1.42,.0),.041,.036)
    body.m('E','arm',(.14,1.23,-.01),(.042,.04,.04)); body.m('C','arm',(.14,1.235,-.01),(.37,1.235,-.01),.035,.027); body.m('C','fore',(.37,1.235,-.01),(.595,1.235,-.01),.029,.0195); body.m('E','fore',(.43,1.235,-.005),(.06,.031,.031))
    legs = Part('legs',F,h=.006,tris=3200,rough=.5,k=.03); legs.m('C','leg',(.07,.88,0),(.075,.47,.005),.077,.046); legs.m('C','shin',(.075,.47,.005),(.075,.1,-.015),.046,.026); legs.m('E','shin',(.075,.36,-.02),(.04,.1,.042))
    shoe = Part('shoe','#8c1420',h=.0045,tris=2600,rough=.2,kind=2,k=.014); shoe.m('C','foot',(.075,.085,-.03),(.075,.035,.075),.033,.026); shoe.m('E','foot',(.075,.024,.105),(.024,.02,.04)); shoe.m('C','foot',(.075,.07,-.045),(.075,.005,-.05),.018,.008); shoe.m('E','foot',(.075,.115,.0),(.027,.05,.035),neg=True,k=.008)
    def hp(V,C):
        x=np.abs(V[:,0]); C = mixc(C,'#efdfc8',ss(1.51,1.44,V[:,1])*ss(.01,.10,V[:,2])*.7); C = mixc(C,'#c0483f',np.exp(-(((x-.05)/.026)**2+((V[:,1]-1.533)/.014)**2))*ss(.04,.08,V[:,2])*.85); C = mixc(C,'#dc9a86',np.exp(-(((x-.074)/.024)**2+((V[:,1]-1.458)/.018)**2))*.5); return C
    H = Part('head',F,h=.003,tris=9500,rough=.5,k=.024,paint=hp,ws=.010)
    H.C('neck',(0,1.2,-.005),(0,1.42,.0),.041,.036); H.E('head',(0,1.522,-.004),(.101,.100,.098)); H.E('head',(0,1.468,.034),(.074,.058,.068)); H.m('E','head',(.052,1.474,.052),(.042,.036,.040),k=.02); H.m('E','head',(.022,1.452,.093),(.030,.023,.025),k=.016); H.C('head',(0,1.50,.085),(0,1.475,.108),.024,.017,k=.02)
    H.E('jaw',(0,1.424,.07),(.034,.018,.032),k=.014); H.m('C','head',(.020,1.560,.0925),(.052,1.574,.080),.0046,.0040,k=.004,col='#7a5540'); H.m('C','head',(.052,1.574,.080),(.080,1.563,.058),.0040,.0018,k=.004,col='#7a5540')
    H.m('C','head',(.022,1.4455,.1115),(.036,1.4505,.1005),.0022,.0014,k=.002,col='#8a3a34')
    H.m('E','head',(.047,1.513,.088),(.026,.021,.022),neg=True,k=.010)
    lips = Part('lips','#a81f2b',h=.0022,tris=900,rough=.25,k=.005); lips.m('E','head',(.010,1.4440,.1135),(.016,.0040,.007),R=(0,22,14)); lips.E('jaw',(0,1.4370,.1095),(.016,.0050,.007))
    nose = Part('nose','#c96a6a',h=.002,tris=800,rough=.3,k=.004); nose.E('head',(0,1.4765,.1245),(.0115,.0075,.007)); nose.C('head',(0,1.474,.125),(0,1.468,.123),.004,.002)
    def earp(V,C): return mixc(C,'#d98f83',ss(.012,.002,np.abs(np.abs(V[:,0])-(.05+(V[:,1]-1.6)*.13))-.012)*ss(1.61,1.65,V[:,1])*(V[:,2]>-.012+(V[:,1]-1.6)*-.06)*.8)
    ears = Part('ears',F,h=.0035,tris=3600,rough=.55,k=.018,paint=earp,ws=.03); ears.m('C','ear',(.045,1.59,-.005),(.055,1.65,-.012),.021,.024); ears.m('E','ear',(.073,1.765,-.025),(.037,.155,.0145),R=(-6,0,-8)); ears.m('E','ear',(.0735,1.76,-.008),(.021,.12,.012),R=(-6,0,-8),neg=True,k=.01)
    fluff = Part('fluff','#eadcc6',h=.0035,tris=1600,rough=.8,k=.014); fluff.C('head',(0,1.605,.045),(.03,1.60,.088),.022,.006); fluff.C('head',(0,1.61,.03),(-.022,1.608,.082),.022,.006); fluff.C('head',(0,1.6,.04),(.006,1.585,.1),.02,.005)
    rings = Part('rings','#a24bff',h=.0028,tris=4200,rough=.3,kind=4,k=.002)
    for y,s in ((1.80,.05),(1.835,.043),(1.868,.034)): rings.m('T','ear',(.073+(y-1.765)*.14,y,-.028),s,s*.62,.0035,R=(0,0,-8))
    def dp(V,C): return C*(1+.10*noise(V,24))[:,None]
    dress = Part('dress','#96101c',h=.0055,tris=8500,rough=.42,kind=1,k=.03,paint=dp,disp=folds(.0022,22)); torso(dress,.0075)
    dress.m('C','leg',(.055,.86,0),(.055,.48,.0),.105,.092,k=.06); dress.m('C','shin',(.055,.48,0),(.06,.16,-.02),.092,.118,k=.06); dress.B('chest',(0,1.33,0),(.4,.135,.4),neg=True,k=.006); dress.B('shinL',(0,.05,0),(.5,.09,.5),neg=True,k=.006); dress.E('chest',(0,1.215,.12),(.045,.035,.07),neg=True,k=.012)
    dress.E('legL',(.095,.34,.16),(.058,.42,.16),neg=True,k=.012)
    strap = Part('strap','#a3121f',h=.004,tris=2600,rough=.42,kind=1,k=.012,disp=folds(.0015,60)); strap.T('chest',(0,1.198,.0),.128,.092,.0125,fl=1.5,k=.01); strap.m('E','arm',(.150,1.205,-.008),(.040,.030,.052),R=(0,0,-20),k=.02)
    pearl = Part('pearl','#efe6d6',h=.0026,tris=5200,rough=.15,kind=3,k=.001)
    for i in range(22): a=i/22*2*np.pi; pearl.E('neck',(np.sin(a)*.058,1.262-.024*np.cos(a),-.002+np.cos(a)*.057),(.0078,)*3)
    for i in range(11): a=i/11*2*np.pi; pearl.E('foreR',(-.575,1.235+np.sin(a)*.025,-.01+np.cos(a)*.025),(.0062,)*3)
    mono = Part('mono','#d0a13c',h=.0024,tris=1800,rough=.2,kind=3,k=.002); mono.T('head',(.049,1.512,.108),.031,.031,.0027,R=(90,0,0)); mono.C('head',(.080,1.510,.106),(.100,1.505,.040),.0016,.0016)
    lash = Part('lash','#1a1012',h=.002,tris=1800,rough=.4,k=.002)
    for x0,y0,x1,y1 in ((.060,1.532,.071,1.5455),(.067,1.527,.081,1.5385),(.071,1.520,.087,1.528)): lash.m('C','head',(x0,y0,.0935),(x1,y1,.0915),.0024,.0008)
    return drop(dict(name='兔小姐',scale=1.62,hipY=-.27,J=J,parts=[body,legs,shoe,H,lips,nose,ears,fluff,rings,dress,strap,pearl,mono,lash,hands(F,.595,1.235,.78,rad=.0105)],
        eyes=[(.046,1.513,.0665,.0290)],iris='#3f7fc4',lid='#b98468',lid2='#cfae8a',open=.62,bluff=.24,doubt=.0,temple=(.105,1.55,.02),slump=.95),.068)

# ---------- 老虎 ----------
def tiger():
    J = dict(hips=(0,.92,0), spine=(0,1.01,0), chest=(0,1.16,0), neck=(0,1.40,-.005), head=(0,1.50,.0), jaw=(0,1.555,.05), ear=(.088,1.70,.0), arm=(.205,1.345,-.01), fore=(.475,1.345,-.01), hand=(.725,1.345,-.01), leg=(.095,.88,0), shin=(.105,.49,.005), foot=(.11,.09,-.01))
    F = '#b8692f'
    def fur(V,C):
        x=np.abs(V[:,0]); s=np.sin(V[:,0]*62+2.2*np.sin(V[:,1]*26)+1.6*np.sin(V[:,2]*30)); C=mixc(C,'#1d1513',ss(.45,.72,s)*ss(.24,.30,x)); C=mixc(C,'#d9c2a0',ss(.03,.07,V[:,2])*ss(.12,.05,x)*(V[:,1]>1.2)*.8); return C*(1+.08*noise(V,90))[:,None]
    def torso(p, g=0):
        p.E('hips',(0,.92,0),(.15+g,.115+g,.11+g)); p.E('spine',(0,1.05,.0),(.135+g,.13+g,.095+g)); p.E('chest',(0,1.23,-.002),(.18+g,.16+g,.12+g)); p.m('E','chest',(.075,1.265,.072),(.09+g,.068+g,.05+g)); return p.m('C','chest',(.045,1.405,-.02),(.18,1.36,-.015),.05+g,.05+g)
    body = Part('body',F,h=.0058,tris=6500,rough=.72,k=.035,paint=fur,disp=folds(.001,46)); torso(body); body.C('neck',(0,1.34,-.01),(0,1.52,.0),.075,.07)
    body.m('E','arm',(.215,1.345,-.01),(.075,.072,.07)); body.m('C','arm',(.22,1.345,-.01),(.475,1.345,-.01),.055,.043); body.m('E','arm',(.32,1.352,.01),(.08,.044,.043)); body.m('E','arm',(.33,1.335,-.03),(.075,.04,.038)); body.m('C','fore',(.475,1.345,-.01),(.725,1.345,-.01),.045,.029); body.m('E','fore',(.545,1.348,0),(.075,.047,.047))
    feet = Part('feet',F,h=.0052,tris=3400,rough=.7,k=.014,paint=lambda V,C:mixc(C,'#1d1513',ss(.5,.75,np.sin(V[:,1]*95+V[:,2]*20))*.8)); feet.m('C','shin',(.108,.3,0),(.11,.09,-.015),.05,.038); feet.m('E','foot',(.112,.055,.045),(.052,.045,.08),k=.03)
    for o in (-.036,-.012,.012,.036): feet.m('E','foot',(.112+o,.032,.118-abs(o)*.4),(.0145,.024,.034),k=.008); feet.m('C','foot',(.112+o,.03,.145-abs(o)*.4),(.112+o,.012,.166-abs(o)*.4),.006,.0015,k=.002,col='#2a2322')
    feet.B('footL',(.11,-.05,.03),(.12,.05,.25),neg=True,k=.006); feet.B('footR',(-.11,-.05,.03),(.12,.05,.25),neg=True,k=.006)
    def hp(V,C):
        x,y,z=np.abs(V[:,0]),V[:,1],V[:,2]
        w=ss(1.585,1.55,y)*ss(.05,.09,z)+np.exp(-(((x-.055)/.03)**2+((y-1.655)/.016)**2))*(z>.05)+ss(.09,.125,x)*ss(1.62,1.57,y); C=mixc(C,'#dccbb0',np.clip(w,0,1)*.88)
        st=np.sin((y+.35*x)*150+1.5*np.sin(x*60)); C=mixc(C,'#1a1211',ss(.35,.65,st)*ss(1.655,1.685,y)*ss(.012,.02,x+.006))
        c=np.sin((y-.55*x)*118+.6); C=mixc(C,'#1a1211',ss(.45,.72,c)*ss(.085,.105,x)*ss(1.70,1.68,y)*(z<.115)); C=mixc(C,'#1a1211',np.exp(-((x/.007)**2))*ss(1.68,1.70,y)*(z>0)); return C*(1+.06*noise(V,100))[:,None]
    H = Part('head',F,h=.0034,tris=12500,rough=.68,k=.026,paint=hp,ws=.011,disp=folds(.0008,95))
    H.C('neck',(0,1.34,-.01),(0,1.52,.0),.075,.07); H.E('head',(0,1.625,.0),(.118,.105,.11)); H.E('head',(0,1.575,.03),(.105,.07,.082)); H.C('head',(0,1.665,.085),(0,1.605,.135),.033,.029,k=.025); H.m('E','head',(.031,1.572,.122),(.042,.033,.037),k=.016); H.m('C','head',(.022,1.668,.098),(.088,1.672,.066),.017,.014,k=.016)
    H.E('jaw',(0,1.535,.098),(.046,.024,.04),k=.012); H.E('jaw',(0,1.528,.118),(.026,.02,.02),k=.014)
    for i,(y,l) in enumerate(((1.62,.045),(1.592,.058),(1.562,.062),(1.532,.052),(1.507,.036))): H.m('C','head',(.090,y,.015),(.105+l,y-.028-.006*i,-.012),.034,.004,k=.016)
    H.C('jaw',(0,1.52,.105),(0,1.478,.112),.02,.004,k=.012); H.m('C','jaw',(.02,1.52,.098),(.026,1.488,.1),.016,.004,k=.01)
    H.C('head',(0,1.592,.160),(0,1.562,.160),.0028,.0028,neg=True,k=.007); H.m('C','head',(0,1.557,.155),(.036,1.548,.145),.0042,.0042,neg=True,k=.007); H.m('C','head',(.036,1.548,.145),(.066,1.560,.11),.0042,.003,neg=True,k=.007)
    H.m('E','head',(.052,1.640,.098),(.027,.018,.024),neg=True,k=.012)
    H.m('E','ear',(.090,1.722,.0),(.040,.042,.019),R=(0,12,-22),k=.018); H.m('E','ear',(.090,1.722,.019),(.026,.028,.014),R=(0,12,-22),neg=True,k=.010)
    nose = Part('nose','#7c3f3a',h=.0026,tris=1000,rough=.35,k=.006); nose.E('head',(0,1.6035,.160),(.0225,.0125,.012)); nose.C('head',(0,1.60,.162),(0,1.588,.158),.009,.004)
    vest = Part('vest','#2e2622',h=.0058,tris=5600,rough=.6,kind=2,k=.035,disp=lambda P:.0024*noise(P,26)+.0009*np.sin(P[...,0]*330)*np.sin(P[...,1]*330)); torso(vest,.013); vest.m('E','chest',(.262,1.36,0),(.075,.15,.2),neg=True,k=.010); vest.E('chest',(0,1.45,.03),(.095,.09,.12),neg=True,k=.010); vest.C('chest',(.03,1.44,.16),(-.03,1.31,.16),.03,.004,neg=True,k=.006); vest.B('hips',(0,.80,0),(.4,.09,.4),neg=True,k=.006)
    trim = Part('trim','#4b3a2c',h=.0042,tris=1800,rough=.5,kind=2,k=.008)
    pts=[(.085,1.40,.095),(.02,1.345,.128),(-.035,1.27,.138),(-.045,1.15,.122),(-.045,1.02,.114),(-.045,.90,.122)]
    for a,b in zip(pts,pts[1:]): trim.C('chest' if a[1]>1.16 else 'spine' if a[1]>1.0 else 'hips',a,b,.0095,.0095)
    gold = Part('gold','#d2a544',h=.003,tris=2600,rough=.22,kind=3,k=.002)
    for y,z,b in ((1.285,.150,'chest'),(1.225,.146,'chest'),(1.165,.137,'chest'),(1.105,.128,'spine'),(1.045,.126,'spine'),(.985,.127,'spine')): gold.E(b,(-.072,y,z-.006),(.0125,.0125,.008))
    pants = Part('pants','#1c1b1f',h=.0062,tris=5200,rough=.85,kind=1,k=.04,disp=folds(.0034,30)); pants.E('hips',(0,.92,0),(.158,.115,.118)); pants.m('C','leg',(.09,.86,0),(.105,.49,.005),.098,.074); pants.m('C','shin',(.105,.49,.005),(.11,.17,0),.074,.086); pants.B('hips',(0,1.08,0),(.4,.105,.4),neg=True,k=.006); pants.B('shinL',(0,.07,0),(.5,.085,.5),neg=True,k=.006)
    def bp(V,C): return C*(1-.28*ss(.55,.95,np.sin(V[:,0]*300+V[:,2]*60)))[:,None]
    wrap = Part('wrap','#a99c86',h=.0035,tris=3000,rough=.95,kind=1,k=.008,paint=bp,disp=lambda P:-.0014*np.maximum(0,np.sin(P[...,0]*300+P[...,2]*60)-.5)); wrap.C('foreR',(-.60,1.345,-.008),(-.725,1.345,-.01),.0475,.034); wrap.E('handR',(-.775,1.345,-.006),(.050,.0265,.0485),k=.012); wrap.B('foreR',(-.5,1.345,0),(.1,.2,.2),neg=True)
    return dict(name='虎爷',scale=1.45,hipY=-.31,J=J,parts=[body,feet,H,nose,vest,trim,gold,pants,wrap,hands(F,.725,1.345,1.04,claws='#2a2322')],
        eyes=[(.052,1.640,.079,.0245)],iris='#c9a227',lid='#a85f2c',open=.5,bluff=.18,doubt=-.05,temple=(.13,1.65,.03),slump=.95)

ALL = dict(pig=pig, bull=bull, rabbit=rabbit, tiger=tiger)

def drop(m, dy):
    """把头整体下移 dy（缩短脖子）"""
    for pt in m['parts']:
        for p in pt.L:
            if p.bone in ('head','jaw','earL','earR'):
                for k in 'cab':
                    if k in p.p: p.p[k] = p.p[k] - [0, dy, 0]
        if pt.paint and pt.name in ('head','ears'): pt.paint = (lambda f: lambda V, C: f(V + [0, dy, 0], C))(pt.paint)
    for k in ('head','jaw','ear'): x, y, z = m['J'][k]; m['J'][k] = (x, y - dy, z)
    m['eyes'] = [(x, y - dy, z, r) for x, y, z, r in m['eyes']]; m['temple'] = (m['temple'][0], m['temple'][1] - dy, m['temple'][2]); return m

def refine(pt, V, F, rounds=2):
    """把颜色变化大的边对半切开，花纹边缘才利落"""
    color = lambda V: pt.paint(V, pt.skin(V)[2]) if pt.paint else pt.skin(V)[2]
    C = color(V)
    for _ in range(rounds):
        E = np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1); U, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(-1, 3)
        cut = (np.abs(C[U[:, 0]] - C[U[:, 1]]).max(1) > 34) & (np.linalg.norm(V[U[:, 0]] - V[U[:, 1]], axis=1) > .0045)
        if not cut.any(): break
        mid = np.full(len(U), -1); mid[cut] = len(V) + np.arange(cut.sum()); M = (V[U[cut, 0]] + V[U[cut, 1]]) / 2; M -= pt.grad(M) * np.clip(pt.field(M), -.002, .002)[:, None]
        V = np.concatenate([V, M]); C = np.concatenate([C, color(M)]); m = mid[inv]; out = []
        for r in range(3):  # 转到标准位置再按切口数分情况
            f, q = np.roll(F, -r, 1), np.roll(m, -r, 1); h = q >= 0
            k = h[:, 0] & ~h[:, 1] & ~h[:, 2]; out += [np.stack([f[k, 0], q[k, 0], f[k, 2]], 1), np.stack([q[k, 0], f[k, 1], f[k, 2]], 1)]
            k = h[:, 0] & h[:, 1] & ~h[:, 2]; out += [np.stack([q[k, 0], f[k, 1], q[k, 1]], 1), np.stack([f[k, 0], q[k, 0], q[k, 1]], 1), np.stack([f[k, 0], q[k, 1], f[k, 2]], 1)]
        h = m >= 0; k = h.all(1); out += [np.stack([F[k, 0], m[k, 0], m[k, 2]], 1), np.stack([m[k, 0], F[k, 1], m[k, 1]], 1), np.stack([m[k, 2], m[k, 1], F[k, 2]], 1), m[k], F[~h.any(1)]]
        F = np.concatenate(out)
    return V, F

def build(key, make=None, seated=False):
    m = (make or ALL[key])(); P = m['parts']; out = {k: [] for k in 'VNCJWR'}; I = []; base = 0
    for pt in P:
        V, F = pt.mesh()
        if make and pt.paint: V, F = refine(pt, V, F, 1 if seated else 2)
        N = pt.grad(V); sj, sw, C = pt.skin(V)
        if pt.paint: C = pt.paint(V, C)
        # 环境遮蔽：沿法线方向看离最近的表面有多远
        ao = np.ones(len(V))
        for t, g in ((.012, .9), (.03, .8), (.07, .55)):
            d = np.min([q.field(V + N * t) for q in P], 0); ao -= g * np.clip((t - d) / t, 0, 1) * .38
        C = C * np.clip(ao, .22, 1)[:, None]
        out['V'].append(V); out['N'].append(N); out['C'].append(C); out['J'].append(sj); out['W'].append(sw); out['R'].append(np.tile([pt.rough * 255, pt.kind], (len(V), 1))); I.append(F + base); base += len(V)
    V, N, C, Jn, W, R = (np.concatenate(out[k]) for k in 'VNCJWR'); I = np.concatenate(I)
    if seated:  # 牌局里腿在桌子下面，不要
        I = I[(V[I][:, :, 1] > m['J']['hips'][1] - .06).any(1)]; used, I = np.unique(I, return_inverse=True); I = I.reshape(-1, 3); V, N, C, Jn, W, R = (a[used] for a in (V, N, C, Jn, W, R)); base = len(V)
    lo, hi = V.min(0), V.max(0); W = np.round(W * 255); W[:, 0] += 255 - W.sum(1); assert base < 65536, base
    b = lambda a, t: base64.b64encode(np.ascontiguousarray(a.astype(t)).tobytes()).decode()
    joints = {}
    for k, p in m['J'].items():
        if k in ('ear', 'arm', 'fore', 'hand', 'leg', 'shin', 'foot'): joints[k + 'L'] = p; joints[k + 'R'] = (-p[0], p[1], p[2])
        else: joints[k] = p
    hd = next(p for p in P if p.name == 'hand')
    for b1, i in (('f1', 0), ('f2', 0), ('th', 0)):
        q = [p for p in hd.L if p.bone == b1 + 'L' and p.kind == 'C']; a = np.mean([p.p['a'] for p in (q if b1 != 'th' else q[:1])], 0); joints[b1 + 'L'] = tuple(a); joints[b1 + 'R'] = (-a[0], a[1], a[2])
    f = lambda t: [round(float(x), 4) for x in t]
    res = dict(key=key, name=m['name'], **{k: m[k] for k in ('scale', 'hipY', 'slump', 'bluff', 'doubt') if k in m}, bones=BONES, joints={k: f(p) for k, p in joints.items()}, eyes=[f(e) for e in m['eyes']], iris=m['iris'], lid=m['lid'], lid2=m.get('lid2', m['lid']), open=m['open'], temple=f(m.get('temple', (0, 0, 0))),
        lo=f(lo), size=f(hi - lo), pos=b((V - lo) / (hi - lo) * 65535, '<u2'), nor=b(np.clip(N, -1, 1) * 127, 'i1'), col=b(np.clip(C, 0, 255), 'u1'), si=b(Jn, 'u1'), sw=b(W, 'u1'), mat=b(R, 'u1'), idx=b(I, '<u2'))
    print(key, 'verts', len(V), 'tris', len(I), 'KB', len(json.dumps(res)) // 1024, flush=True); return res

if __name__ == '__main__':
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models.js'); cache = {}
    if os.path.exists(here) and len(sys.argv) > 1: cache = {m['key']: m for m in json.loads('[' + open(here).read().split('[\n', 1)[1].rsplit('\n];', 1)[0] + ']')}
    keys = sys.argv[1:] or list(ALL)
    with ProcessPoolExecutor(min(4, os.cpu_count())) as ex:
        for r in ex.map(build, keys): cache[r['key']] = r
    open(here, 'w').write('// 由 tools/sculpt.py 生成的四个角色：网格、顶点色、骨骼权重（base64）。请改脚本，不要直接改这里。\nself.MODELS = [\n' + ',\n'.join(json.dumps(cache[k], ensure_ascii=False) for k in ALL if k in cache) + '\n];\n')
