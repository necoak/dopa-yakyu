'use strict';
// M5 までの保存データ（古い形）を、M6 のエンジンで読む確認（T-603 の (4)、T-601 の検証）。docs/api.md 11節「古い保存データの読み替え」。
//
// tests/flow/fixtures/m5-store.json は、M5 の最終コミット（af73f66）のエンジンで実際に遊んで作った Store（28人）を
// そのまま書き出したもの。M6 の形に直していない。中身：
//   指名されなかった選手（drafted: false）5人、育成で指名された選手（draftRank: 'development'）5人、
//   指名された選手 18人（高卒・大卒・社会人、通常・接待・超接待、順位1〜6）。全員が球団（team）を持ち、
//   経歴の draft に decision がない。入団して保存できる選手は 23人（M6〜M13 の上限20人を超えていた。M14 の上限100人には届かない）。
// 読み替えの規則：指名漏れの選手は捨てる / 育成は6位 / team は除く / decision は 指名＝join・指名漏れ＝continue /
//   能力・総合はそのまま（入団時の伸びは足さない）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, makeRand, teammateBonusCeiling } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'm5-store.json'), 'utf8');
const RAW = JSON.parse(TEXT);
const raw = RAW.players;

const isDev = (p) => p.drafted && p.draftRank === 'development';
const keep = raw.filter((p) => p.drafted);

test('M5 の保存データ：実例の中身（指名漏れ・育成・球団・decision なしを含む）', () => {
  assert.equal(raw.length, 28);
  assert.equal(raw.filter((p) => !p.drafted).length, 5);
  assert.equal(raw.filter(isDev).length, 5);
  assert.ok(raw.filter((p) => p.drafted).every((p) => typeof p.team === 'string'), '指名された選手は球団名を持つ');
  assert.ok(raw.every((p) => p.career.every((c) => !c.draft || !('decision' in c.draft))), 'decision はない（M5 の形）');
  assert.ok(raw.some((p) => p.career.some((c) => c.draft && c.draft.rank === 'development')));
  assert.ok(raw.some((p) => p.career.some((c) => c.draft && c.draft.drafted === false && p.drafted)), '途中の指名漏れ（進んだあとで指名された選手）');
  assert.ok(new Set(raw.map((p) => p.mode)).size === 3);
});

test('parse：指名漏れの選手は捨てて dropped に数え、ほかは全員読める', () => {
  const r = Dopa.save.parse(TEXT);
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(r.dropped, raw.filter((p) => !p.drafted).length);
  assert.equal(r.store.players.length, keep.length);
  assert.equal(JSON.stringify(r.store.players.map((p) => p.id)), JSON.stringify(keep.map((p) => p.id)), '残った選手と並び');
  // 読んだ選手は、いまの形の検査（addPlayer）にもそのまま通る
  let store = Dopa.save.emptyStore();
  for (const p of r.store.players) store = Dopa.save.addPlayer(store, p).store;
  assert.equal(store.players.length, keep.length);
});

test('parse：育成は6位として読む（draftRank と経歴の draft.rank）。ほかの順位は変えない', () => {
  const r = Dopa.save.parse(TEXT);
  r.store.players.forEach((p, i) => {
    const old = keep[i];
    assert.equal(p.id, old.id);
    assert.equal(p.draftRank, old.draftRank === 'development' ? 6 : old.draftRank, p.id + ' の draftRank');
    assert.ok(Number.isInteger(p.draftRank) && p.draftRank >= 1 && p.draftRank <= 6);
    p.career.forEach((c, k) => {
      const od = old.career[k].draft;
      if (!od) return assert.equal(c.draft, null);
      assert.equal(c.draft.rank, od.rank === 'development' ? 6 : od.rank);
    });
  });
  assert.equal(r.store.players.filter((p, i) => keep[i].draftRank === 'development').length, 5);
});

test('parse：球団（team）を除き、decision を読み替える（指名＝join、指名漏れ＝continue）。伸びしろ補正・能力・総合はそのまま', () => {
  const r = Dopa.save.parse(TEXT);
  r.store.players.forEach((p, i) => {
    const old = keep[i];
    assert.ok(!('team' in p), p.id + ' に team が残っている');
    p.career.forEach((c, k) => {
      const od = old.career[k].draft;
      if (!od) return;
      assert.equal(c.draft.decision, od.drafted ? 'join' : 'continue', p.id + ' の ' + c.stage + ' の decision');
      assert.ok(!('team' in c.draft));
    });
    // 入団時の伸び（D-056）は足さない
    assert.equal(JSON.stringify(p.stats), JSON.stringify(old.stats), p.id + ' の能力');
    assert.equal(p.overall, old.overall);
    assert.equal(p.potentialAdjust, old.potentialAdjust, '伸びしろ補正はそのまま');
    assert.equal(p.route, old.route);
    assert.equal(p.draftAge, old.draftAge);
    assert.equal(p.drafted, true);
    assert.equal(p.mode, old.mode);
    assert.equal(JSON.stringify(p.abilities), JSON.stringify(old.abilities));
  });
});

test('読み替えたあとは安定する：serialize → parse で同じ。dropped は 0。もう一度読んでも捨てられない', () => {
  const first = Dopa.save.parse(TEXT);
  const text = Dopa.save.serialize(first.store);
  const second = Dopa.save.parse(text);
  assert.equal(second.ok, true);
  assert.equal(second.dropped, 0);
  assert.equal(JSON.stringify(second.store), JSON.stringify(first.store));
  assert.equal(Dopa.save.serialize(second.store), text);
  assert.ok(!text.includes('"team"'), '書き直した保存データに team がない');
  assert.ok(!text.includes('development'), '書き直した保存データに development がない');
});

test('読んだ選手はチームメイトにできる（評価・成長ボーナス・継承率）。高卒で入団の判定は route で決まる', () => {
  const r = Dopa.save.parse(TEXT);
  const rand = makeRand(31337);
  for (let n = 0; n < 40; n++) {
    const pool = r.store.players.slice();
    const mates = [];
    const want = 1 + (n % 3);
    while (mates.length < want) mates.push(pool.splice(rand.int(0, pool.length - 1), 1)[0]);
    let s = Dopa.engine.newGame({ seed: 5000 + n, now: 1 }).state;
    s = Dopa.engine.step(s, { type: 'chooseMode', mode: 'normal' }).state;
    s = Dopa.engine.step(s, { type: 'createPlayer', name: 'ドパ', position: 'short' }).state;
    const out = Dopa.engine.step(s, { type: 'chooseTeammates', teammates: JSON.parse(JSON.stringify(mates)) });
    assert.equal(out.state.teammates.length, want);
    out.state.teammates.forEach((t, i) => {
      assert.equal(JSON.stringify(t.eval), JSON.stringify(Dopa.engine.teammateEval(mates[i])));
      assert.ok(Number.isFinite(t.eval.score) && Number.isFinite(t.eval.bonus));
      assert.equal(t.highSchoolDrafted, mates[i].route === 'high');
    });
    assert.ok(out.state.teammateBonus >= 0 && out.state.teammateBonus <= teammateBonusCeiling(C) + 1e-9);
  }
  // 古い形のまま（読み替える前）の選手は、チームメイトにできない（育成・指名漏れ）。球団付きで指名された選手は形として読める
  const dev = raw.find(isDev);
  const undrafted = raw.find((p) => !p.drafted);
  let s = Dopa.engine.newGame({ seed: 1, now: 1 }).state;
  s = Dopa.engine.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  s = Dopa.engine.step(s, { type: 'createPlayer', name: 'ドパ', position: 'short' }).state;
  const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
  assert.equal(code(() => Dopa.engine.step(s, { type: 'chooseTeammates', teammates: [undrafted] })), 'BAD_ACTION', '指名漏れの古い選手');
  assert.equal(code(() => Dopa.engine.step(s, { type: 'chooseTeammates', teammates: [dev] })), 'BAD_ACTION', '育成の古い選手（読み替える前）');
  // addPlayer は読み替えずに検査する（古い形はそのままでは保存できない）
  assert.equal(code(() => Dopa.save.addPlayer(Dopa.save.emptyStore(), undrafted)), 'BAD_PLAYER');
  assert.equal(code(() => Dopa.save.addPlayer(Dopa.save.emptyStore(), dev)), 'BAD_PLAYER');
});

test('上限100人（D-153。M14 で D-058 の20人から変更）：古い形の選手が上限を超えて名鑑に残っていても parse は捨てない。足すと overLimit。古い順に消せば上限に戻る', () => {
  assert.equal(C.save.maxPlayers, 100);
  // M5 の実例（23人）は、もう上限に届かない。上限を超える名鑑は、実例の選手の id を変えて増やして作る（古い形のまま）
  const base = keep.map((p) => JSON.parse(JSON.stringify(p)));
  const over = [];
  for (let i = 0; over.length < C.save.maxPlayers + 3; i++) {
    const src = JSON.parse(JSON.stringify(base[i % base.length]));
    src.id = src.id + '-copy' + i;
    over.push(src);
  }
  const r = Dopa.save.parse(JSON.stringify({ v: 1, players: over }));
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 0);
  assert.equal(r.store.players.length, C.save.maxPlayers + 3, '上限を超えていても parse は捨てない');
  assert.equal(Dopa.save.isFull(r.store), true);
  const extra = Dopa.save.parse(JSON.stringify({ v: 1, players: raw.filter((p) => p.drafted).slice(0, 1) })).store.players[0];
  const one = Object.assign({}, JSON.parse(JSON.stringify(extra)), { id: extra.id + 'x' });
  // addPlayer は前の版と同じ（上限を超えても足し、overLimit と excess を返す。止めるのは UI の役目：D-153）
  const added = Dopa.save.addPlayer(r.store, one);
  assert.equal(added.overLimit, true);
  assert.equal(added.excess, added.store.players.length - C.save.maxPlayers);
  assert.equal(added.excess, 4);
  let store = added.store;
  while (store.players.length > C.save.maxPlayers) store = Dopa.save.removePlayer(store, store.players[0].id);
  assert.equal(store.players.length, C.save.maxPlayers);
  assert.equal(Dopa.save.isFull(store), true, '上限ちょうどは isFull');
  assert.equal(Dopa.save.addPlayer(Dopa.save.emptyStore(), one).overLimit, false);
  // 実例の23人は上限未満（100人まで保存できる）。M5 の23人はそのまま読め、足しても overLimit にならない
  const r23 = Dopa.save.parse(TEXT);
  assert.equal(r23.store.players.length, keep.length);
  assert.equal(Dopa.save.isFull(r23.store), false);
  assert.equal(Dopa.save.addPlayer(r23.store, one).overLimit, false);
});

test('古いデータの壊れ方：育成の順位が6位に読めるのは古い形のときだけ。指名なのに順位がない・指名漏れなのに順位がある選手は捨てる', () => {
  const base = JSON.parse(JSON.stringify(keep.find((p) => p.draftRank === 3)));
  const variants = [];
  const mk = (f) => { const p = JSON.parse(JSON.stringify(base)); f(p); variants.push(p); };
  mk((p) => { p.draftRank = null; }); // 入団したのに順位がない
  mk((p) => { p.draftRank = 7; });
  mk((p) => { p.draftRank = 0; });
  mk((p) => { p.draftRank = 'Development'; });
  mk((p) => { p.drafted = 'true'; });
  mk((p) => { const c = p.career.find((x) => x.draft); c.draft.rank = null; }); // 指名なのに経歴の順位がない
  mk((p) => { const c = p.career.find((x) => x.draft); c.draft.decision = 'retire'; }); // 保存されない選択
  mk((p) => { const c = p.career.find((x) => x.draft); c.draft.decision = 'nope'; });
  mk((p) => { const c = p.career.find((x) => x.draft); c.draft.drafted = false; }); // 指名漏れなのに順位がある
  const r = Dopa.save.parse(JSON.stringify({ v: 1, players: variants.map((p, i) => Object.assign(p, { id: base.id + i })) }));
  assert.equal(r.ok, true);
  assert.equal(r.store.players.length, 0, '壊れた選手を読んでしまった: ' + r.store.players.map((p) => p.id));
  assert.equal(r.dropped, variants.length);
});
