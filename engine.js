// 骗子酒馆：规则与电脑玩家。不依赖页面，浏览器和 Node 都能用。
(function (root) {
  const RANKS = ['K', 'Q', 'A'];
  const DECK = [...'KKKKKKQQQQQQAAAAAA', 'J', 'J']; // J = 小丑，可当任何牌
  const HAND = 5, MAX_PLAY = 3, CHAMBERS = 6;

  const isGood = (card, table) => card === table || card === 'J';
  const alive = S => S.players.filter(p => p.alive);

  function shuffle(a, rng) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // n：总人数（含你），2–8 人
  function newGame(rng = Math.random, starter = 0, n = 4) {
    const S = {
      round: 0, phase: 'turn', table: null, turn: starter,
      last: null, plays: [], result: null, shot: null, winner: null,
      players: Array.from({ length: n }, (_, id) => ({
        id, alive: true, hand: [], playedGood: 0, shots: 0,
        bullet: Math.floor(rng() * CHAMBERS), // 开局装弹，之后不再转轮
        seen: { lies: 0, truths: 0 },         // 被翻牌的公开记录
      })),
    };
    deal(S, starter, rng);
    return S;
  }

  function deal(S, starter, rng) {
    S.decks = Math.ceil(alive(S).length * HAND / DECK.length); // 超过 4 人用两副牌
    const deck = shuffle(Array(S.decks).fill(DECK).flat(), rng);
    S.round++;
    S.table = RANKS[Math.floor(rng() * RANKS.length)];
    S.players.forEach(p => { p.hand = p.alive ? deck.splice(0, HAND) : []; p.playedGood = 0; });
    Object.assign(S, { phase: 'turn', turn: starter, last: null, plays: [], result: null, shot: null });
  }

  function nextFrom(S, id, ok) {
    const n = S.players.length;
    for (let k = 1; k <= n; k++) {
      const p = S.players[(id + k) % n];
      if (p.alive && ok(p)) return p.id;
    }
    return null;
  }

  // 只剩一人手里有牌时，这个人必须质疑
  const mustCall = S => S.phase === 'turn' && !!S.last && alive(S).filter(p => p.hand.length).length === 1;
  const canCall = S => S.phase === 'turn' && !!S.last;

  function play(S, id, idxs) {
    const p = S.players[id], set = [...new Set(idxs)];
    if (S.phase !== 'turn' || S.turn !== id) throw new Error('还没轮到该玩家');
    if (mustCall(S)) throw new Error('此时必须质疑');
    if (set.length < 1 || set.length > MAX_PLAY || set.some(i => !(i in p.hand))) throw new Error('出牌不合法');
    const cards = set.map(i => p.hand[i]);
    p.hand = p.hand.filter((_, i) => !set.includes(i));
    p.playedGood += cards.filter(c => isGood(c, S.table)).length;
    S.last = { p: id, cards };
    S.plays.push({ p: id, n: cards.length });
    S.turn = nextFrom(S, id, q => q.hand.length > 0);
  }

  function call(S, id) {
    if (!canCall(S) || S.turn !== id) throw new Error('现在不能质疑');
    const lie = S.last.cards.some(c => !isGood(c, S.table));
    S.players[S.last.p].seen[lie ? 'lies' : 'truths']++;
    S.result = { accuser: id, accused: S.last.p, lie, loser: lie ? S.last.p : id };
    S.phase = 'reveal';
  }

  function pull(S) {
    if (S.phase !== 'reveal') throw new Error('现在不能开枪');
    const p = S.players[S.result.loser];
    const dead = p.shots === p.bullet;
    p.shots++;
    if (dead) p.alive = false;
    S.shot = { p: p.id, dead };
    S.phase = 'shot';
  }

  function nextRound(S, rng = Math.random) {
    if (S.phase !== 'shot') throw new Error('本轮还没结束');
    const left = alive(S);
    if (left.length === 1) { S.phase = 'over'; S.winner = left[0].id; return; }
    const id = S.shot.p;
    deal(S, S.players[id].alive ? id : nextFrom(S, id, () => true), rng);
  }

  // ---------- 电脑玩家 ----------
  // bluff：多爱诈唬；doubt：多爱质疑
  const STYLES = { 1: { bluff: .1, doubt: -.08 }, 2: { bluff: .25, doubt: -.06 }, 3: { bluff: .15, doubt: -.02 } };

  // 电脑只能看到真人坐在那个位置也能看到的东西
  function view(S, id) {
    const me = S.players[id];
    return {
      id, table: S.table, hand: me.hand.slice(), playedGood: me.playedGood, shots: me.shots, decks: S.decks,
      mustCall: mustCall(S), plays: S.plays.map(x => ({ ...x })),
      last: S.last && { p: S.last.p, n: S.last.cards.length },
      others: S.players.map(p => ({ alive: p.alive, cards: p.hand.length, shots: p.shots, seen: { ...p.seen } })),
    };
  }

  const choose = (n, k) => {
    if (k < 0 || k > n) return 0;
    let r = 1;
    for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
    return r;
  };

  // 上一手是假话的概率
  function lieChance(v) {
    const { p, n } = v.last, held = v.others[p].cards + n;
    const earlier = v.plays.slice(0, -1).filter(x => x.p !== v.id).reduce((s, x) => s + x.n, 0);
    const mine = v.hand.filter(c => isGood(c, v.table)).length + v.playedGood;
    const all = 8 * v.decks; // 每副牌 6 张本轮牌 + 2 张小丑
    if (n > all - mine) return 1;
    const good = Math.max(0, Math.round(all - mine - .55 * earlier));
    const pool = Math.max(held, DECK.length * v.decks - HAND - earlier);
    let has = 0;
    for (let k = n; k <= held; k++) has += choose(good, k) * choose(pool - good, held - k) / choose(pool, held);
    const { lies, truths } = v.others[p].seen;
    const honest = .93 - .25 * (lies / (lies + truths + 2));
    return 1 - Math.min(1, has) * honest;
  }

  function decide(v, rng = Math.random, style = STYLES[v.id] || STYLES[1]) {
    const good = [], bad = [];
    v.hand.forEach((c, i) => (isGood(c, v.table) ? good : bad).push(i));
    if (v.mustCall) return { call: true };

    if (v.last) {
      const pl = lieChance(v);
      if (pl === 1) return { call: true };
      const risk = s => 1 / (CHAMBERS - s);
      const callValue = pl * .7 * risk(v.others[v.last.p].shots) - (1 - pl) * risk(v.shots);
      const passValue = good.length ? -.04 : -.38 * risk(v.shots);
      if (callValue + style.doubt + (rng() - .5) * .12 > passValue) return { call: true };
    }

    // 普通牌先出，小丑留到后面
    good.sort((a, b) => (v.hand[a] === 'J') - (v.hand[b] === 'J'));
    const mixBad = shuffle(bad, rng);
    if (good.length && (!bad.length || rng() > style.bluff)) {
      const n = good.length === 1 || rng() < .5 ? 1 : Math.min(good.length, rng() < .25 ? 3 : 2);
      return { play: good.slice(0, n) };
    }
    const n = Math.min(mixBad.length, rng() < .25 + style.bluff * .5 ? 2 : 1);
    const cards = mixBad.slice(0, n);
    if (good.length > 1 && cards.length < MAX_PLAY && rng() < .3) cards.push(good[0]); // 真假混出
    return { play: cards };
  }

  const api = { newGame, play, call, pull, nextRound, view, decide, lieChance, canCall, mustCall, isGood, CHAMBERS, MAX_PLAY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
