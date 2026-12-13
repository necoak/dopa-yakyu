'use strict';
// 始めるまでの「戻る」（M8、D-070・D-071）の通しの確認（T-804）。ランダムな通しプレイへのはさみ込みは helpers.js の backDetour（mass.test.js・
// playthrough.test.js が使う）。ここでは決まった手順で、企画書「始めるまでの『戻る』」の表と注意を1つずつ確かめる：
//   モード選択 ← 選手作成の入力 ← 抽選の結果（teammates 局面）。1年目が始まったら戻れない。戻った先は最初に来たときと同じ。戻って作り直せる
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, deepFreeze, json, typesOf, assertState } = require('./helpers.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const C = Dopa.config;
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code || 'NOCODE:' + e.message;
  }
  return null;
};
const CAPS = { normal: 100, easy: 100, veryEasy: 100 };

function toMode(seed) {
  return E.newGame({ seed, now: 1000 }).state;
}

test('戻る：mode は戻れない。create → mode、teammates → create → mode。戻った先は最初に来たときと JSON で同じ', () => {
  const s0 = toMode(31);
  assert.equal(s0.phase, 'mode');
  assert.equal(s0.pending.canBack, undefined, 'mode の pending に canBack はない');
  assert.equal(code(() => E.step(s0, { type: 'back' })), 'BAD_PHASE');

  const r1 = E.step(s0, { type: 'chooseMode', mode: 'easy' });
  const s1 = r1.state; // create
  assert.equal(s1.phase, 'create');
  assert.equal(s1.pending.canBack, true);
  const r2 = E.step(s1, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  const s2 = r2.state; // teammates
  assert.equal(s2.phase, 'teammates');
  assert.equal(s2.pending.canBack, true);

  const b2 = E.step(s2, { type: 'back' });
  assert.equal(typesOf(b2.events), 'wentBack');
  assert.equal(JSON.stringify(b2.events[0]), JSON.stringify({ type: 'wentBack', from: 'teammates', to: 'create' }));
  assert.equal(JSON.stringify(b2.state), JSON.stringify(s1), 'teammates → create は create に最初に来たときと同じ');
  const b1 = E.step(b2.state, { type: 'back' });
  assert.equal(JSON.stringify(b1.events[0]), JSON.stringify({ type: 'wentBack', from: 'create', to: 'mode' }));
  assert.equal(JSON.stringify(b1.state), JSON.stringify(s0), 'create → mode は newGame の直後と同じ');
  assert.equal(code(() => E.step(b1.state, { type: 'back' })), 'BAD_PHASE');
  // JSON の写しからも戻れる
  assert.equal(JSON.stringify(E.step(json(s2), { type: 'back' }).state), JSON.stringify(s1));
  // 入力は書き換わらない（凍結した state でも戻れる）
  assert.equal(JSON.stringify(E.step(deepFreeze(json(s2)), { type: 'back' }).state), JSON.stringify(s1));
});

test('戻る：戻ってから同じ入力で同じ選手。名前・守備位置・モードを変えると別の選手（作り直せる）', () => {
  const s1 = E.step(toMode(32), { type: 'chooseMode', mode: 'normal' }).state;
  const a = E.step(s1, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  const back = E.step(a.state, { type: 'back' }).state;
  const again = E.step(back, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  assert.equal(JSON.stringify(again), JSON.stringify(a), '同じ入力なら同じ選手（state も events も JSON で同じ）');
  // 名前と守備位置を変える：選手 ID は同じ（setup.playerId）、名前・守備位置・種類が変わる
  const other = E.step(back, { type: 'createPlayer', name: 'べつの人', position: 'pitcher' }).state;
  assert.equal(other.phase, 'teammates');
  assert.equal(other.player.name, 'べつの人');
  assert.equal(other.player.position, 'pitcher');
  assert.equal(other.player.kind, 'pitcher');
  assert.equal(other.player.id, a.state.player.id, '作り直しても選手 ID は変わらない（同じ選手の枠）');
  assert.equal(code(() => assertState(Dopa, other, CAPS)), null);
  // もう1つ戻ってモードを変える：選手の能力の上限が変わる
  const toMode2 = E.step(E.step(other, { type: 'back' }).state, { type: 'back' }).state;
  assert.equal(toMode2.phase, 'mode');
  for (const mode of ['easy', 'veryEasy', 'normal']) {
    const c = E.step(toMode2, { type: 'chooseMode', mode }).state;
    assert.equal(c.mode, mode);
    const t = E.step(c, { type: 'createPlayer', name: 'ドパ', position: 'catcher' }).state;
    assert.equal(t.mode, mode);
    assert.equal(code(() => assertState(Dopa, t, CAPS)), null);
    for (const v of Object.values(t.player.stats)) assert.ok(v <= CAPS[mode]);
  }
  // 戻っても何も失わず・得ない：戻ったあとの state に選手も teammates もない
  assert.equal(back.player, null);
  assert.equal(back.teammates.length, 0);
  assert.equal(back.career, null);
});

test('戻る：1年目が始まったら戻れない（chooseTeammates のあとは setup.prev が null で、すべての局面で BAD_PHASE）', () => {
  const r = playThrough(Dopa, { seed: 41, mode: 'normal', kind: 'any', policy: 'smart', back: true });
  assert.ok(r.detours.badPhase > 0);
  // 各局面で止めて確かめる
  let s = E.step(E.step(E.step(toMode(42), { type: 'chooseMode', mode: 'easy' }).state, { type: 'createPlayer', name: 'ドパ', position: 'first' }).state, { type: 'chooseTeammates', teammates: [] }).state;
  assert.equal(s.setup.prev, null);
  const seen = new Set();
  for (let n = 0; n < 200 && s.phase !== 'result'; n++) {
    seen.add(s.phase);
    const before = JSON.stringify(s);
    assert.equal(code(() => E.step(s, { type: 'back' })), 'BAD_PHASE', s.phase + ' で back');
    assert.equal(JSON.stringify(s), before);
    assert.ok(!('canBack' in s.pending), s.phase + ' の pending に canBack がない');
    s = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart', mode: 'easy', position: 'first', teammates: [] })).state;
  }
  assert.equal(s.phase, 'result');
  assert.equal(code(() => E.step(s, { type: 'back' })), 'BAD_PHASE', 'result で back');
  for (const ph of ['spin', 'tournament', 'school', 'draft']) assert.ok(seen.has(ph), ph + ' を通った');
});

test('戻る：乱数を使わない（戻ったあとの state の rng は戻った先のもの）。戻る行動を何度はさんでも最終の結果は変わらない', () => {
  const plain = playThrough(Dopa, { seed: 51, mode: 'normal', kind: 'batter', policy: 'smart' });
  // back を毎回はさんだ別の道（rand の消費が違うので policy smart で、行動は autoAction なので同じ）
  let s = E.newGame({ seed: 51, now: 1000 + 51 }).state; // playThrough と同じ now
  const pos = plain.log[1].action.position;
  for (let i = 0; i < 4; i++) {
    s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
    s = E.step(s, { type: 'back' }).state;
  }
  s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  s = E.step(s, { type: 'createPlayer', name: plain.log[1].action.name, position: pos }).state;
  for (let i = 0; i < 3; i++) { s = E.step(s, { type: 'back' }).state; s = E.step(s, { type: 'createPlayer', name: plain.log[1].action.name, position: pos }).state; }
  let n = 0;
  while (s.phase !== 'result') {
    if (++n > 300) throw new Error('loop');
    s = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart', mode: 'normal', position: pos, teammates: [] })).state;
  }
  assert.equal(JSON.stringify(s), JSON.stringify(plain.state), '戻る行動をはさんでも、最後の state は戻らなかったときと同じ');
});
