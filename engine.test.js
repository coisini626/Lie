// 运行：node --test
const test = require('node:test'), assert = require('node:assert');
const E = require('./engine.js');

function seeded(a) {
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function fixed(hands, table = 'K') {
  const S = E.newGame(seeded(1), 0);
  S.table = table;
  S.players.forEach((p, i) => { p.hand = hands[i].slice(); });
  return S;
}

test('发牌：每人 5 张，共 6K 6Q 6A 2 小丑', () => {
  const S = E.newGame(seeded(3));
  assert.deepEqual(S.players.map(p => p.hand.length), [5, 5, 5, 5]);
  assert.equal(S.players.flatMap(p => p.hand).sort().join(''), 'AAAAAAJJKKKKKKQQQQQQ');
});

test('说谎被抓：出牌者开枪；说真话：质疑者开枪；小丑算真牌', () => {
  let S = fixed([['K', 'Q'], ['A'], ['A'], ['A']]);
  E.play(S, 0, [0, 1]); E.call(S, 1);
  assert.deepEqual([S.result.lie, S.result.loser], [true, 0]);
  S = fixed([['K', 'J'], ['A'], ['A'], ['A']]);
  E.play(S, 0, [0, 1]); E.call(S, 1);
  assert.deepEqual([S.result.lie, S.result.loser], [false, 1]);
});

test('没牌的人被跳过，只剩一人有牌时必须质疑', () => {
  const S = fixed([['K'], [], [], ['A', 'A']]);
  E.play(S, 0, [0]);
  assert.equal(S.turn, 3);
  assert.ok(E.mustCall(S));
  assert.throws(() => E.play(S, 3, [0]));
});

test('不合法的操作会被拒绝', () => {
  const S = E.newGame(seeded(5), 0);
  assert.throws(() => E.call(S, 0));
  assert.throws(() => E.play(S, 1, [0]));
  assert.throws(() => E.play(S, 0, []));
  assert.throws(() => E.play(S, 0, [0, 1, 2, 3]));
  assert.throws(() => E.play(S, 0, [9]));
});

test('子弹在第几膛，就在第几枪出局', () => {
  const S = E.newGame(seeded(6), 0), p = S.players[0];
  p.bullet = 2;
  for (let i = 0; i < 3; i++) { S.phase = 'reveal'; S.result = { loser: 0 }; E.pull(S); assert.equal(p.alive, i < 2); }
});

test('电脑拿到的信息里没有别人的手牌和子弹位置', () => {
  const S = E.newGame(seeded(7), 0);
  E.play(S, 0, [0]);
  const v = E.view(S, 1);
  assert.ok(!JSON.stringify(v).includes('bullet'));
  assert.ok(!('cards' in v.last));
  assert.ok(v.others.every(o => typeof o.cards === 'number' && !('hand' in o)));
});

test('电脑对战 3000 局都能正常结束', () => {
  const wins = [0, 0, 0, 0]; let calls = 0, lies = 0, rounds = 0;
  for (let g = 0; g < 3000; g++) {
    const r = seeded(g), S = E.newGame(r, g % 4);
    let steps = 0;
    while (S.phase !== 'over') {
      assert.ok(++steps < 1000);
      if (S.phase === 'turn') {
        const d = E.decide(E.view(S, S.turn), r);
        if (d.call) { E.call(S, S.turn); calls++; lies += S.result.lie; } else E.play(S, S.turn, d.play);
      } else if (S.phase === 'reveal') E.pull(S);
      else E.nextRound(S, r);
    }
    assert.equal(S.players.filter(p => p.alive).length, 1);
    wins[S.winner]++; rounds += S.round;
  }
  console.log({ wins, 质疑成功率: (lies / calls).toFixed(2), 平均轮数: (rounds / 3000).toFixed(1) });
  assert.ok(wins.every(w => w > 300));
});

test('2 到 8 人：发牌正确，整局能正常结束', () => {
  for (let n = 2; n <= 8; n++) for (let g = 0; g < 150; g++) {
    const r = seeded(g * 10 + n), S = E.newGame(r, g % n, n);
    assert.ok(S.players.every(p => p.hand.length === 5));
    assert.equal(S.decks, n > 4 ? 2 : 1);
    if (n === 8) assert.equal(S.players.flatMap(p => p.hand).filter(c => c === 'J').length, 4);
    let steps = 0;
    while (S.phase !== 'over') {
      assert.ok(++steps < 3000);
      if (S.phase === 'turn') { const d = E.decide(E.view(S, S.turn), r); d.call ? E.call(S, S.turn) : E.play(S, S.turn, d.play); }
      else if (S.phase === 'reveal') E.pull(S); else E.nextRound(S, r);
    }
    assert.equal(S.players.filter(p => p.alive).length, 1);
  }
});
