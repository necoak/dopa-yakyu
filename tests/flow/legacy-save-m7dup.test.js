'use strict';
// M7 までの保存データ（つながり teammates に同じ選手が2〜3人並ぶ選手を含む）を、M8 のエンジンで読む確認（T-804、D-067）。
// M8 は「同じ選手を2人以上の枠に選べない」が、M7 までは何人分でも選べた。保存データの形と版は変えないので、
// すでに保存してある重複の並びは、捨てず・まとめず・書き換えずにそのまま読める。画面の確認は tests/flow/eval/legacy-store-m7dup.eval.js。
//
// tests/flow/fixtures/m7-dup-store.json の中身：M7 のエンジン（コミット 311276a）で実際に遊んで作った Store 8人。
//   前半4人（投手・捕手・一塁手・二塁手）はチームメイトなしで入団した選手、後半4人は前半の選手を次のとおり連れて入団した選手：
//   pgj4hhj3z ← pcr0wx90v ×3（A,A,A）、p8rhe60aa ← pzsmot7sj ×2（B,B）、pc0ecmqoc ← pcr0wx90v, pzsmot7sj, pcr0wx90v（A,B,A）、
//   phcu2b3yf ← pxfvtrlld ×2, pbu0uktev（C,C,D）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, playThrough, json, teammateBonusCeiling } = require('./helpers.js');

const Dopa = loadEngine();
const TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'm7-dup-store.json'), 'utf8');
const RAW = JSON.parse(TEXT);
const DUPS = {
  pgj4hhj3z: ['pcr0wx90v', 'pcr0wx90v', 'pcr0wx90v'],
  p8rhe60aa: ['pzsmot7sj', 'pzsmot7sj'],
  pc0ecmqoc: ['pcr0wx90v', 'pzsmot7sj', 'pcr0wx90v'],
  phcu2b3yf: ['pxfvtrlld', 'pxfvtrlld', 'pbu0uktev'],
};
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code || 'NOCODE:' + e.message;
  }
  return null;
};

test('M7 の保存データ：実例に、つながりに同じ選手が並ぶ選手がいる', () => {
  assert.equal(RAW.players.length, 8);
  for (const [id, want] of Object.entries(DUPS)) {
    const p = RAW.players.find((x) => x.id === id);
    assert.ok(p, id + ' がある');
    assert.equal(JSON.stringify(p.teammates.map((t) => t.id)), JSON.stringify(want), id + ' のつながり');
    assert.ok(new Set(p.teammates.map((t) => t.id)).size < p.teammates.length, id + ' に重複がある');
  }
});

test('parse：重複のつながりを持つ選手は捨てない・まとめない・書き換えない。serialize すると元の文字列と同じ', () => {
  const r = Dopa.save.parse(TEXT);
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(r.dropped, 0, '重複のある選手が捨てられた');
  assert.equal(r.store.players.length, RAW.players.length);
  assert.equal(JSON.stringify(r.store), JSON.stringify(RAW), '読んだ形が元と同じ');
  assert.equal(Dopa.save.serialize(r.store), TEXT, '書き出すと元の文字列と同じ（M8 は保存の形と版を変えない）');
  for (const [id, want] of Object.entries(DUPS)) {
    const p = r.store.players.find((x) => x.id === id);
    assert.equal(JSON.stringify(p.teammates.map((t) => t.id)), JSON.stringify(want), id + ' のつながりの並び');
  }
  // addPlayer で名鑑に足し直しても、つながりはそのまま
  let store = Dopa.save.emptyStore();
  for (const p of r.store.players) store = Dopa.save.addPlayer(store, p).store;
  assert.equal(store.players.length, RAW.players.length);
  assert.equal(JSON.stringify(store.players.map((p) => p.teammates)), JSON.stringify(RAW.players.map((p) => p.teammates)));
});

test('重複のつながりを持つ選手を、チームメイトに1枠で選べて、評価・相性・ボーナスが出る', () => {
  const r = Dopa.save.parse(TEXT);
  for (const [id] of Object.entries(DUPS)) {
    const saved = r.store.players.find((x) => x.id === id);
    const ev = Dopa.engine.teammateEval(saved);
    assert.ok(Number.isFinite(ev.score) && Number.isFinite(ev.bonus), id + ' の評価');
    for (const position of Object.keys(Dopa.config.player.positions)) {
      const kind = Dopa.config.player.positions[position].kind;
      const me = Dopa.engine.step(Dopa.engine.step(Dopa.engine.newGame({ seed: 1, now: 1 }).state, { type: 'chooseMode', mode: 'normal' }).state, { type: 'createPlayer', name: 'ドパ', position }).state;
      assert.equal(me.player.kind, kind);
      const m = Dopa.engine.teammateMatch(me.player, saved);
      assert.ok(['same', 'otherField', 'cross'].includes(m.type));
      // M16（Q2）：成長ボーナスの合計に上限はない（bonusCap が null）。数のときは今までどおり切る。1人分の天井は人数で割った分
      const cap = Dopa.config.teammates.bonusCap;
      assert.ok(Math.abs(m.bonus - m.baseBonus * m.mult) < 1e-9 || m.bonus === cap);
      assert.ok(Math.abs(Dopa.engine.teammateBonusTotalFor(me.player, [saved]) - (cap === null ? m.bonus : Math.min(cap, m.bonus))) < 1e-9);
      assert.ok(m.bonus <= teammateBonusCeiling(Dopa.config) + 1e-9);
      // 1枠で連れていける。同じ選手の2枠は BAD_ACTION
      const ok = Dopa.engine.step(me, { type: 'chooseTeammates', teammates: [json(saved)] });
      assert.equal(ok.state.teammates.length, 1);
      assert.equal(ok.state.teammates[0].id, id);
      assert.equal(code(() => Dopa.engine.step(me, { type: 'chooseTeammates', teammates: [json(saved), json(saved)] })), 'BAD_ACTION');
    }
  }
});

test('重複のつながりを持つ選手を連れて、最後まで遊べる。結果の選手のつながりには重複がない', () => {
  const r = Dopa.save.parse(TEXT);
  const mates = ['pgj4hhj3z', 'pc0ecmqoc', 'phcu2b3yf'].map((id) => r.store.players.find((x) => x.id === id));
  for (const [seed, mode] of [[11, 'normal'], [12, 'easy'], [13, 'veryEasy']]) {
    const done = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', teammates: json(mates), back: true });
    assert.equal(done.state.phase, 'result');
    assert.equal(done.state.teammates.length, 3);
    assert.equal(new Set(done.state.teammates.map((t) => t.id)).size, 3, 'M8 で作った選手のつながりは別々の選手');
  }
});
