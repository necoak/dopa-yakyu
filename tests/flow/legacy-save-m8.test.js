'use strict';
// M8 までの保存データ（経歴に roles・drafts がなく、draft に year・age がない。高卒社会人は3年）を、M9 のエンジンで読む確認
// （T-911、D-078 (4)）。M9 は保存データの形と版（v: 1）を変えず、経歴の任意の項目 roles・drafts と draft の year・age を足すだけ。
// PO の決定（2026-12-06）：古いデータには parse で項目を足さない（parse → serialize で元の文字列と同じ）。
// 読む側は Dopa.save.careerRoles（なければ null）・careerDrafts（なければ [draft] か []）で解釈する。
// 画面（名鑑・結果カード）の確認は tests/flow/eval/ の eval（T-914）。
//
// tests/flow/fixtures/m8-store.json の中身：M8 の最後のコミット（59a7edb）のエンジンで実際に遊んで作った Store 18人
//   （作り方は tests/flow/fixtures/gen-m8-store.js）。高卒 4・大学 3・高卒社会人（3年）5・大卒社会人 2、そのうち
//   前半 14人はチームメイトなし、後半 4人は前半の選手を連れて入団した選手。拒否（refuse）・指名漏れで進んだ（continue）を含む
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, playThrough, json } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'm8-store.json'), 'utf8');
const RAW = JSON.parse(TEXT);
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code || 'NOCODE:' + e.message;
  }
  return null;
};

test('M8 の保存データ：実例の中身（M8 の形。roles・drafts・year・age がなく、高卒社会人は3年）', () => {
  assert.equal(RAW.players.length, 18);
  assert.equal(RAW.v, C.save.storeVersion);
  const stages = new Set(RAW.players.flatMap((p) => p.career.map((c) => c.stage)));
  for (const s of ['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv']) assert.ok(stages.has(s), s + ' の経歴がある');
  const decisions = new Set(RAW.players.flatMap((p) => p.career.map((c) => c.draft && c.draft.decision)));
  for (const d of ['join', 'refuse', 'continue']) assert.ok(decisions.has(d), 'decision ' + d);
  for (const p of RAW.players) {
    assert.ok(!('team' in p));
    for (const c of p.career) {
      assert.ok(!('roles' in c), 'M8 の形：roles がない');
      assert.ok(!('drafts' in c), 'M8 の形：drafts がない');
      if (c.draft) assert.ok(!('year' in c.draft) && !('age' in c.draft), 'M8 の形：draft に year・age がない');
      if (c.stage === 'workHigh') assert.equal(c.tiers.length, 3, 'M8 の高卒社会人は3年');
    }
  }
  assert.ok(RAW.players.some((p) => p.teammates.length > 0), 'チームメイトのつながりがある');
  assert.ok(new Set(RAW.players.map((p) => p.mode)).size === 3, '3つのモード');
});

test('parse：M8 の形はそのまま読める（捨てない・項目を足さない）。serialize すると元の文字列と同じ', () => {
  const r = Dopa.save.parse(TEXT);
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(r.dropped, 0, 'M8 の選手が捨てられた');
  assert.equal(r.store.players.length, RAW.players.length);
  assert.equal(JSON.stringify(r.store), JSON.stringify(RAW), '読んだ形が元と同じ（roles・drafts・year・age を足さない）');
  assert.equal(Dopa.save.serialize(r.store), TEXT, '書き出すと元の文字列と同じ');
  // addPlayer で名鑑に足し直しても、形は変わらない
  let store = Dopa.save.emptyStore();
  for (const p of r.store.players) {
    const a = Dopa.save.addPlayer(store, p);
    store = a.store;
    assert.equal(JSON.stringify(a.store.players[a.store.players.length - 1]), JSON.stringify(RAW.players.find((x) => x.id === p.id)), 'addPlayer で形が変わった');
  }
  assert.equal(store.players.length, RAW.players.length);
});

test('読む側の解釈：roles は null、drafts は [draft]（ドラフトのない段階は []）。元のデータは書き換わらない', () => {
  const r = Dopa.save.parse(TEXT);
  let withDraft = 0;
  let withoutDraft = 0;
  for (const p of r.store.players) {
    for (const c of p.career) {
      const before = JSON.stringify(c);
      assert.equal(Dopa.save.careerRoles(c), null, p.id + ' ' + c.stage + ' の roles は null（立場はわからない）');
      const ds = Dopa.save.careerDrafts(c);
      assert.ok(Array.isArray(ds));
      if (c.draft) {
        withDraft++;
        assert.equal(ds.length, 1);
        assert.equal(JSON.stringify(ds[0]), JSON.stringify(c.draft), 'drafts は [draft]');
        assert.notEqual(ds[0], c.draft, '写しを返す');
        ds[0].rank = 99;
        assert.notEqual(c.draft.rank, 99, '返した drafts を書き換えても元は変わらない');
      } else {
        withoutDraft++;
        assert.equal(JSON.stringify(ds), '[]', 'ドラフトのない段階の drafts は []');
      }
      assert.equal(JSON.stringify(c), before, '解釈のために元のデータを書き換えた');
    }
  }
  assert.ok(withDraft >= 18 && withoutDraft >= 18);
  // 知らない形を渡しても例外にならない
  for (const bad of [null, undefined, 5, 'x', [], {}]) {
    assert.doesNotThrow(() => Dopa.save.careerRoles(bad));
    assert.doesNotThrow(() => Dopa.save.careerDrafts(bad));
    assert.equal(Dopa.save.careerRoles(bad), null);
    assert.equal(JSON.stringify(Dopa.save.careerDrafts(bad)), '[]');
  }
});

test('M8 の経歴の段の名前・ルート名・終わり方の名前が引ける（高卒社会人の3年でも）', () => {
  const r = Dopa.save.parse(TEXT);
  for (const p of r.store.players) {
    assert.ok(Dopa.view.routeLabel(p.route, true), p.id + ' のルート名');
    for (const c of p.career) {
      assert.equal(typeof Dopa.view.tierLabel(c.bestTier, c.stage), 'string');
      for (const t of c.tiers) assert.equal(typeof Dopa.view.tierLabel(t, c.stage), 'string');
    }
    assert.ok(Dopa.view.draftRankLabel(p.draftRank));
  }
  // 古い形の ending（reason がない）は type から読む
  assert.equal(Dopa.view.endingLabel({ type: 'joined' }), C.draft.endingLabels.joined);
  assert.equal(Dopa.view.endingLabel({ type: 'retired' }), C.draft.endingLabels.retired);
  assert.equal(Dopa.view.endingLabel({ type: 'retired', reason: 'released' }), C.draft.endingLabels.released);
  // D-111 (2)（M11 の V7）：アマチュアに契約はないので、社会人の終わり方は「退団して引退」（「戦力外」の語は使わない）
  assert.ok(C.draft.endingLabels.released.includes('退団'), '終わり方（released）は「退団」の言い方: ' + C.draft.endingLabels.released);
  assert.ok(!/戦力外/.test(C.draft.endingLabels.released));
  assert.equal(Dopa.view.endingLabel({ type: 'retired', reason: 'lastDraft' }), C.draft.endingLabels.lastDraft);
  assert.equal(Dopa.view.endingLabel({ type: 'retired', reason: 'quit' }), C.draft.endingLabels.quit);
  assert.equal(Dopa.view.roleLabel('regular'), 'レギュラー');
  assert.equal(Dopa.view.roleLabel('bench'), 'ベンチ入り');
  assert.equal(Dopa.view.roleLabel('out'), 'ベンチ外');
  assert.ok(!['regular', 'bench', 'out'].map((k) => Dopa.view.roleLabel(k)).includes('控え'), '立場の名前に「控え」を使わない');
});

test('M8 の選手は、評価・相性・ボーナスが出て、1人でも3人でもチームメイトに選べて、最後まで遊べる', () => {
  const r = Dopa.save.parse(TEXT);
  const positions = Object.keys(C.player.positions);
  for (const p of r.store.players) {
    const ev = Dopa.engine.teammateEval(p);
    assert.ok(Number.isFinite(ev.score) && Number.isFinite(ev.bonus), p.id + ' の評価');
    for (const position of positions) {
      const me = Dopa.engine.step(Dopa.engine.step(Dopa.engine.newGame({ seed: 1, now: 1 }).state, { type: 'chooseMode', mode: 'normal' }).state, { type: 'createPlayer', name: 'ドパ', position }).state;
      const m = Dopa.engine.teammateMatch(me.player, p);
      assert.ok(['same', 'otherField', 'cross'].includes(m.type));
      const ok = Dopa.engine.step(me, { type: 'chooseTeammates', teammates: [json(p)] });
      assert.equal(ok.state.teammates.length, 1);
      assert.equal(ok.state.teammates[0].id, p.id);
      assert.equal(code(() => Dopa.engine.step(me, { type: 'chooseTeammates', teammates: [json(p), json(p)] })), 'BAD_ACTION', '同じ選手の2枠は BAD_ACTION');
    }
  }
  // 高卒社会人（3年）の選手・拒否した選手・つながりのある選手を3人連れて、3モードで最後まで
  const workHigh = r.store.players.filter((p) => p.route === 'workHigh');
  const refused = r.store.players.filter((p) => p.career.some((c) => c.draft && c.draft.decision === 'refuse'));
  const chained = r.store.players.filter((p) => p.teammates.length > 0);
  assert.ok(workHigh.length >= 3 && refused.length >= 1 && chained.length >= 1);
  const mates = [workHigh[0], refused[0], chained[0]];
  assert.equal(new Set(mates.map((p) => p.id)).size, 3);
  for (const [seed, mode, policy] of [[21, 'normal', 'smart'], [22, 'easy', 'random'], [23, 'veryEasy', 'random'], [24, 'normal', 'random']]) {
    const done = playThrough(Dopa, { seed, mode, kind: 'any', policy, teammates: json(mates), back: true });
    assert.equal(done.state.phase, 'result');
    assert.equal(done.state.teammates.length, 3);
    // 入団した選手の保存データは M9 の形（roles・drafts がある）。古い選手と同じ名鑑に入れても、古い選手の形は変わらない
    if (done.state.result) {
      let store = Dopa.save.emptyStore();
      for (const p of r.store.players) store = Dopa.save.addPlayer(store, p).store;
      store = Dopa.save.addPlayer(store, done.state.result).store;
      const text = Dopa.save.serialize(store);
      const back = Dopa.save.parse(text);
      assert.equal(back.ok, true);
      assert.equal(back.dropped, 0);
      assert.equal(JSON.stringify(back.store), JSON.stringify(store), '新旧が混ざった名鑑の往復');
      assert.equal(JSON.stringify(back.store.players.slice(0, 18)), JSON.stringify(RAW.players), '古い選手の形は変わらない');
      const mine = back.store.players[back.store.players.length - 1];
      assert.ok(mine.career.every((c) => Array.isArray(c.roles) && Array.isArray(c.drafts)), '新しい選手は roles・drafts がある');
    }
  }
});

// M9 の形の選手（高卒社会人で入団した選手）を1人作る。壊し方の元になる
function newWorkHighPlayer() {
  for (let i = 0; i < 4000; i++) {
    const r = playThrough(Dopa, { seed: 700000 + i, mode: 'veryEasy', kind: 'any', policy: 'smart' });
    const p = r.state.result;
    if (p && p.route === 'workHigh' && p.career[p.career.length - 1].drafts.length >= 2) return p;
  }
  throw new Error('高卒社会人で2回以上ドラフトを受けた選手が見つからない');
}

test('M9 の新しい項目の形の検査：正しい形は読め、おかしな形の選手は捨てられる（例外なし）', () => {
  const base = newWorkHighPlayer();
  const good = (mut) => {
    const p = json(base);
    mut(p, p.career[p.career.length - 1]);
    return Dopa.save.parse(JSON.stringify({ v: C.save.storeVersion, players: [p] }));
  };
  const spins = C.timeline.stages.workHigh.spins;
  assert.equal(spins, 5);
  // そのまま（M9 の形）は往復する
  const ok0 = good(() => {});
  assert.equal(ok0.ok, true);
  assert.equal(ok0.dropped, 0);
  assert.equal(JSON.stringify(ok0.store.players[0]), JSON.stringify(base));
  // 読める形
  const accept = {
    '高卒社会人の tiers が5年': (p, c) => { c.tiers = [0, 1, 2, null, null]; c.roles = ['regular', 'regular', 'bench', null, null]; },
    'roles が null': (p, c) => { c.roles = null; },
    'roles がない（M8 の形）': (p, c) => { delete c.roles; },
    'drafts がない（M8 の形）': (p, c) => { delete c.drafts; },
    'draft の year・age がない（M8 の形）': (p, c) => { for (const d of [c.draft].concat(c.drafts || [])) { delete d.year; delete d.age; } },
    '高卒社会人の tiers が3年（M8 の形）': (p, c) => { c.tiers = c.tiers.slice(0, 3); c.roles = c.roles.slice(0, 3); },
  };
  for (const [name, mut] of Object.entries(accept)) {
    const r = good(mut);
    assert.equal(r.dropped, 0, name + ' は読める');
    assert.equal(r.store.players.length, 1, name);
  }
  // 捨てる形（選手1人ぶんだけ。ほかは読める）
  const reject = {
    'tiers が6年（高卒社会人は5以内）': (p, c) => { c.tiers = [0, 0, 0, 0, 0, 0]; c.roles = ['regular', 'regular', 'regular', 'regular', 'regular', 'regular']; },
    'roles の長さが tiers と違う': (p, c) => { c.roles = ['regular']; },
    'roles に知らない立場': (p, c) => { c.roles[0] = 'captain'; },
    'roles が配列でない': (p, c) => { c.roles = 'regular'; },
    'roles に数': (p, c) => { c.roles[0] = 1; },
    'drafts が配列でない': (p, c) => { c.drafts = {}; },
    'drafts が多すぎる（高卒社会人は3つまで）': (p, c) => { c.drafts = [c.draft, c.draft, c.draft, c.draft]; },
    'drafts に null': (p, c) => { c.drafts = [null]; },
    'drafts の中身が違う': (p, c) => { c.drafts = [{ kind: 'nope', scout: 1, line: 1, drafted: true, rank: 1, decision: 'join' }]; },
    'draft の year が範囲外（0）': (p, c) => { c.draft.year = 0; },
    'draft の year が範囲外（6）': (p, c) => { c.draft.year = 6; },
    'draft の year が数でない': (p, c) => { c.draft.year = '3'; },
    'draft の age が数でない': (p, c) => { c.draft.age = 'x'; },
    'draft の age が null': (p, c) => { c.draft.age = null; },
  };
  for (const [name, mut] of Object.entries(reject)) {
    let r;
    assert.doesNotThrow(() => { r = good(mut); }, name);
    assert.equal(r.ok, true, name + '（名鑑ぜんぶが読めなくなってはいけない）');
    assert.equal(r.dropped, 1, name + ' はその選手だけ捨てる');
    assert.equal(r.store.players.length, 0, name);
  }
  // 高校の drafts は1つまで、大学・大卒社会人も1つまで
  const hs = (() => {
    for (let i = 0; i < 400; i++) {
      const p = playThrough(Dopa, { seed: 710000 + i, mode: 'veryEasy', kind: 'any', policy: 'smart' }).state.result;
      if (p && p.route === 'high') return p;
    }
    throw new Error('高卒で入団した選手が見つからない');
  })();
  const tooMany = json(hs);
  tooMany.id = 'ptoomany1';
  tooMany.career[2].drafts = [tooMany.career[2].draft, tooMany.career[2].draft];
  const rr = Dopa.save.parse(JSON.stringify({ v: C.save.storeVersion, players: [hs, tooMany] }));
  assert.equal(rr.dropped, 1, '高校の drafts が2つの選手は捨てる');
  assert.equal(rr.store.players.length, 1);
  assert.equal(rr.store.players[0].id, hs.id);
});
