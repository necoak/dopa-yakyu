'use strict';
// T-107・T-601：保存データ（src/engine/save.js）
// 企画書：実装方針とMVPスコープ ＞ 保存する選手データ、技術方針（保存できる選手の上限）
// 決定：D-006・D-024（接待・超接待は補正0）、D-053（保存するのは入団した選手だけ。補正 −5 はない）、
//       D-055（育成なし）、D-057（球団なし）、D-058（20人まで。超えても足し、削除を促すのは UI）
//       M6 の古い保存データの読み替え（docs/api.md 11節）
// docs/api.md 9節 toSavedPlayer、11節 Store・SavedPlayer・Dopa.save の関数
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved, makeLegacySaved, makeResultState } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const S = Dopa.core.save;
const T = Dopa.core.teammates;
const plain = (v) => (v === undefined ? v : json(v));
const deq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

const saved = (over) => makeSaved(C, over);
// チームメイトの相性を決める自分（M8：join は自分の選手を受け取る）
const SELF = { kind: 'batter', position: 'short' };
const SAVED_KEYS = [
  'v', 'id', 'name', 'kind', 'position', 'pitcherStyle', 'createdAt', 'stats', 'overall', 'abilities', 'growthType', 'genius',
  'career', 'mode', 'route', 'drafted', 'draftRank', 'draftAge', 'potentialAdjust', 'teammates',
];

function storeOf(n, prefix) {
  let store = S.emptyStore();
  for (let i = 0; i < n; i++) store = S.addPlayer(store, saved({ id: (prefix || 'pn') + i, name: '選手' + i })).store;
  return store;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

test('emptyStore：{ v: 1, players: [] }。保存キーは dopadama.v1', () => {
  deq(S.emptyStore(), { v: 1, players: [] });
  assert.equal(C.save.storeVersion, 1);
  assert.equal(C.save.storageKey, 'dopadama.v1');
  assert.notEqual(S.emptyStore(), S.emptyStore());
});

test('保存の往復：serialize → parse で同じ Store に戻る', () => {
  let store = S.emptyStore();
  store = S.addPlayer(store, saved({ id: 'p1', abilities: ['talent:power', 'bigStage'] })).store;
  store = S.addPlayer(store, saved({ id: 'p2', kind: 'pitcher', mode: 'easy', potentialAdjust: 0 })).store;
  store = S.addPlayer(store, S.toSavedPlayer(makeResultState(C, { route: 'workUniv', drafted: true }))).store;
  const text = S.serialize(store);
  assert.equal(typeof text, 'string');
  const back = S.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.error, null);
  assert.equal(back.dropped, 0);
  deq(back.store, store);
  // もう一度回しても同じ文字列
  assert.equal(S.serialize(back.store), text);
});

test('保存の往復：プレイの結果（toSavedPlayer）が形のとおりで、往復しても変わらない', () => {
  for (const opts of [
    { route: 'high', drafted: true },
    { route: 'workHigh', drafted: true, kind: 'pitcher' },
    { route: 'workUniv', drafted: true },
    { route: 'university', drafted: true, mode: 'veryEasy' },
  ]) {
    const p = S.toSavedPlayer(makeResultState(C, opts));
    assert.ok(S.isValidPlayer(p), JSON.stringify(opts));
    const store = S.addPlayer(S.emptyStore(), p).store;
    deq(S.parse(S.serialize(store)).store.players[0], p);
  }
});

// ---------------------------------------------------------------------------
// toSavedPlayer
// ---------------------------------------------------------------------------

test('toSavedPlayer：api.md 11節の形。能力と総合は小数第2位に丸める', () => {
  const state = makeResultState(C, { route: 'high', drafted: true });
  const before = json(state);
  const p = S.toSavedPlayer(state);
  deq(state, before, 'state を書き換えない');
  deq(Object.keys(p), SAVED_KEYS);
  assert.equal(p.v, C.save.playerVersion);
  assert.equal(p.id, 'presult01');
  assert.equal(p.name, 'ドパ太郎');
  assert.equal(p.createdAt, 1764900000000);
  assert.equal(p.kind, 'batter');
  assert.equal(p.pitcherStyle, null);
  deq(Object.keys(p.stats), C.player.stats.batter);
  // 50.123456 → 50.12、51.123456 → 51.12 …
  C.player.stats.batter.forEach((s, i) => assert.equal(p.stats[s], Math.round((50 + i + 0.123456) * 100) / 100));
  const mean = Object.values(p.stats).reduce((a, b) => a + b, 0) / C.player.stats.batter.length;
  assert.equal(p.overall, Math.round(mean * 100) / 100);
  deq(p.abilities, ['talent:power', 'bigStage']);
  assert.equal(p.growthType, 'late');
  assert.equal(p.genius, true);
  assert.equal(p.mode, 'normal');
  assert.equal(p.route, 'high');
  assert.equal(p.drafted, true);
  assert.equal(p.draftRank, 3);
  assert.ok(!('team' in p), 'D-057：球団はない');
  assert.equal(p.draftAge, C.draft.ages.high);
  assert.equal(p.potentialAdjust, C.teammates.potentialAdjust.high);
  deq(p.teammates, []);
});

test('toSavedPlayer：経歴は小学から最後の段階まで。tiers はその段階の年数の長さ、出ていない年は null', () => {
  const p = S.toSavedPlayer(makeResultState(C, { route: 'workUniv', drafted: true }));
  deq(p.career.map((c) => c.stage), ['elementary', 'junior', 'high', 'university', 'workUniv']);
  for (const c of p.career) assert.equal(c.tiers.length, C.timeline.stages[c.stage].spins);
  deq(p.career[0], {
    stage: 'elementary',
    school: { type: 'kids', name: 'みどり台キッズ' },
    regularYear: null,
    tiers: [null, null, null, null, null, 1],
    roles: [null, null, null, null, null, null], // M9：年の記録に立場がない（M8 の形の state）ので null
    bestTier: 1,
    draft: null,
    drafts: [], // M9：ドラフトのない段階は []
  });
  deq(p.career[1].tiers, [null, 0, 2]);
  assert.equal(p.career[1].regularYear, 2);
  // ドラフトがあった段階だけ draft。scout は合計（小数第2位）
  // M9：draft に age（と year）。drafts は記録に drafts がなければ [draft]
  deq(p.career[2].draft, { kind: 'high', age: 18, scout: 57.46, line: C.draft.lines.high, drafted: false, rank: null, decision: 'continue' });
  deq(p.career[3].draft, { kind: 'university', age: 22, scout: 57.46, line: C.draft.lines.university, drafted: false, rank: null, decision: 'continue' });
  deq(p.career[4].draft, { kind: 'workUniv', age: 24, scout: 57.46, line: C.draft.lines.workUniv, drafted: true, rank: 3, decision: 'join' });
  deq(p.career[4].drafts, [p.career[4].draft]);
  assert.equal(p.career[4].bestTier, -1);
  assert.equal(p.route, 'workUniv');
  assert.equal(p.draftAge, C.draft.ages.workUniv);
  assert.equal(p.potentialAdjust, C.teammates.potentialAdjust.workUniv);
});

test('toSavedPlayer：伸びしろ補正（通常：入団したドラフトで 高卒+8・大卒+3・高卒社会人+3・大卒社会人0、接待・超接待は0）', () => {
  const adj = (opts) => S.toSavedPlayer(makeResultState(C, opts)).potentialAdjust;
  assert.equal(adj({ route: 'high', drafted: true }), 8);
  assert.equal(adj({ route: 'university', drafted: true }), 3);
  assert.equal(adj({ route: 'workHigh', drafted: true }), 3);
  assert.equal(adj({ route: 'workUniv', drafted: true }), 0);
  for (const mode of ['easy', 'veryEasy']) {
    assert.equal(adj({ route: 'high', drafted: true, mode }), 0);
    assert.equal(adj({ route: 'workUniv', drafted: true, mode }), 0);
  }
});

test('D-053：引退した選手（社会人で指名漏れ・やめる）は保存しない。toSavedPlayer は null', () => {
  for (const route of ['high', 'university', 'workHigh', 'workUniv']) {
    const st = makeResultState(C, { route, drafted: false });
    assert.equal(st.ending.type, 'retired');
    assert.equal(S.toSavedPlayer(st), null, route);
  }
  // まだ終わっていない state（ending がない）も null
  const unfinished = makeResultState(C);
  unfinished.ending = null;
  assert.equal(S.toSavedPlayer(unfinished), null);
  assert.equal(S.toSavedPlayer(null), null);
  // 指名されなかった選手（M5 までの D-001 の形）は保存できない
  assert.throws(() => S.addPlayer(S.emptyStore(), saved({ id: 'pund', drafted: false, draftRank: null })), (e) => e.code === 'BAD_PLAYER');
});

test('toSavedPlayer：連れていったチームメイトと、受け継いだ特殊能力', () => {
  const a = makeSaved(C, { id: 'pa', name: '先輩A', abilities: ['bigStage'], overall: 72, potentialAdjust: 8 });
  const b = makeSaved(C, { id: 'pb', name: '先輩B', abilities: ['zoneBody'], overall: 55, potentialAdjust: 3 });
  const { teammates } = T.join([a, b], SELF);
  const cfg = Dopa.createConfig({ teammates: { inherit: { baseProb: 1 } } });
  const state = makeResultState(C, { abilities: [] });
  const inh = T.rollInherit({ player: state.player, teammates, stage: 'high', year: 3 }, R.create(1), cfg);
  const done = Object.assign({}, state, { player: inh.player, teammates: inh.teammates });
  const p = S.toSavedPlayer(done);
  deq(p.teammates, [
    { id: 'pa', name: '先輩A', evalRank: 'S', inherited: 'bigStage' },
    { id: 'pb', name: '先輩B', evalRank: 'C', inherited: 'zoneBody' },
  ]);
  deq(p.abilities, ['bigStage', 'zoneBody']);
});

test('toSavedPlayer：入団で終わったのにドラフトの記録がない・選手がいない state はエラー', () => {
  const state = makeResultState(C);
  state.career.stages = state.career.stages.slice(0, 2);
  assert.throws(() => S.toSavedPlayer(state));
  assert.throws(() => S.toSavedPlayer({ player: null, ending: { type: 'joined' } }));
});

// ---------------------------------------------------------------------------
// parse：壊れたデータ
// ---------------------------------------------------------------------------

test('parse：null・空・壊れた JSON・知らない版・Store でない形は、空の Store と ok: false と理由', () => {
  const cases = [
    [null, 'empty'],
    [undefined, 'empty'],
    ['', 'empty'],
    ['{', 'json'],
    ['not json', 'json'],
    ['null', 'shape'],
    ['[]', 'shape'],
    ['42', 'shape'],
    ['"text"', 'shape'],
    ['{"players":[]}', 'version'],
    ['{"v":2,"players":[]}', 'version'],
    ['{"v":"1","players":[]}', 'version'],
    ['{"v":1}', 'shape'],
    ['{"v":1,"players":{}}', 'shape'],
    [123, 'shape'],
  ];
  for (const [text, error] of cases) {
    const r = S.parse(text);
    assert.equal(r.ok, false, String(text));
    assert.equal(r.error, error, String(text));
    deq(r.store, S.emptyStore());
  }
});

test('parse：形の正しくない選手は捨て、読める分だけを返す（dropped に人数）', () => {
  const good1 = saved({ id: 'pg1' });
  const good2 = saved({ id: 'pg2', kind: 'pitcher' });
  const bad = [
    null,
    42,
    'p1',
    [],
    {},
    saved({ id: 'pb1', v: 3 }), // 選手の版が違う（M14 の X5 で v: 2 は読む版になった）
    saved({ id: 'pb1b', v: 1, stats: Object.assign(saved().stats, { contact: 100.01 }) }), // M14：v: 1 の範囲（0〜100）の外
    saved({ id: 'pb1c', v: 1, overall: 101 }),
    saved({ id: 'pb1d', v: 2, stats: Object.assign(saved().stats, { contact: 120.01 }) }), // M14：v: 2 の範囲（0〜120）の外
    saved({ id: 'pb1e', v: '2' }),
    saved({ id: 'qb2' }), // id が p で始まらない
    saved({ id: 'pb3', name: '' }),
    Object.assign(saved({ id: 'pb4' }), { kind: 'catcher' }),
    saved({ id: 'pb5', position: 'pitcher' }), // 野手なのに投手
    saved({ id: 'pb6', stats: { contact: 1 } }),
    saved({ id: 'pb7', stats: Object.assign(saved().stats, { contact: 'x' }) }),
    saved({ id: 'pb8', overall: null }),
    saved({ id: 'pb9', mode: 'hard' }),
    saved({ id: 'pb10', route: 'mlb' }),
    saved({ id: 'pb11', drafted: 'yes' }),
    saved({ id: 'pb12', drafted: false, draftRank: 2 }),
    saved({ id: 'pb13', draftRank: 9 }),
    saved({ id: 'pb13b', draftRank: null }), // M6：入団した選手は順位が要る
    saved({ id: 'pb13c', draftRank: 0 }),
    saved({ id: 'pb13d', draftRank: 2.5 }),
    saved({ id: 'pb14', career: 'none' }),
    saved({ id: 'pb15', career: [{ stage: 'kinder' }] }),
    saved({ id: 'pb16', teammates: [{ id: 'px' }] }),
    saved({ id: 'pb17', potentialAdjust: Infinity }),
    saved({ id: 'pb18', growthType: 'super' }),
    saved({ id: 'pb19', abilities: 'bigStage' }),
  ];
  const text = JSON.stringify({ v: 1, players: [good1, ...bad, good2] });
  const r = S.parse(text);
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(r.dropped, bad.length);
  deq(r.store.players.map((p) => p.id), ['pg1', 'pg2']);
  // M8 の形の選手（roles・drafts なし）は、parse で項目を足さずにそのまま読む（M9、PO の決定 2026-12-06）。
  // 読む側は careerRoles（null）・careerDrafts（[draft] か []）で解釈する
  deq(r.store.players[0], json(good1));
  for (const e of r.store.players[0].career) {
    assert.ok(!('roles' in e) && !('drafts' in e));
    assert.equal(S.careerRoles(e), null);
    deq(S.careerDrafts(e), e.draft ? [e.draft] : []);
  }
});

test('parse：同じ id の2人目以降は捨てる。知らない特殊能力の識別子は捨てて選手は残す。余計な項目は落とす', () => {
  const a = saved({ id: 'pdup', name: '一人目' });
  const b = saved({ id: 'pdup', name: '二人目' });
  const c = Object.assign(saved({ id: 'pextra', abilities: ['bigStage', 'futureAbility', 'talent:power', 'bigStage'] }), { extra: 1 });
  const r = S.parse(JSON.stringify({ v: 1, players: [a, b, c], other: true }));
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 1);
  assert.equal(r.store.players.length, 2);
  assert.equal(r.store.players[0].name, '一人目');
  deq(r.store.players[1].abilities, ['bigStage', 'talent:power']);
  assert.equal(r.store.players[1].extra, undefined);
  deq(Object.keys(r.store), ['v', 'players']);
});

test('parse：どんな文字列でも例外を外に出さない', () => {
  const good = JSON.stringify({ v: 1, players: [saved()] });
  let rng = R.create(77);
  const pieces = ['{', '}', '[', ']', '"', ':', ',', 'null', '1', 'true', '"v"', '"players"', '-', '.', 'e', '\\', 'あ'];
  for (let i = 0; i < 3000; i++) {
    const r = R.stream(rng);
    let text;
    if (i % 2 === 0) {
      // 正しい文字列を途中で切る、1文字変える
      const cut = r.int(0, good.length);
      text = good.slice(0, cut) + (i % 4 === 0 ? r.pick(pieces) + good.slice(cut + 1) : '');
    } else {
      text = '';
      const len = r.int(0, 20);
      for (let k = 0; k < len; k++) text += r.pick(pieces);
    }
    rng = r.state();
    const out = S.parse(text);
    assert.equal(typeof out.ok, 'boolean');
    assert.ok(out.store && Array.isArray(out.store.players));
  }
  // 深い入れ子や大きな値でも
  assert.equal(S.parse('['.repeat(5000) + ']'.repeat(5000)).ok, false);
  assert.equal(S.parse(JSON.stringify({ v: 1, players: [{ v: 1, id: 'p1', stats: { contact: 1e309 } }] })).dropped, 1);
});

// ---------------------------------------------------------------------------
// addPlayer / removePlayer / findPlayer
// ---------------------------------------------------------------------------

test('addPlayer：末尾に足す。元の Store は変えない', () => {
  const empty = S.emptyStore();
  const r1 = S.addPlayer(empty, saved({ id: 'p1' }));
  deq(empty, { v: 1, players: [] });
  const r2 = S.addPlayer(r1.store, saved({ id: 'p2' }));
  deq(r1.store.players.map((p) => p.id), ['p1']);
  deq(r2.store.players.map((p) => p.id), ['p1', 'p2']);
  assert.equal(r2.overLimit, false);
  assert.equal(r2.excess, 0);
});

test('addPlayer：同じ id があれば、その場所で置き換える', () => {
  let store = storeOf(3);
  const r = S.addPlayer(store, saved({ id: 'pn1', name: '書き換え' }));
  deq(r.store.players.map((p) => p.id), ['pn0', 'pn1', 'pn2']);
  assert.equal(r.store.players[1].name, '書き換え');
  assert.equal(store.players[1].name, '選手1');
});

test('addPlayer：上限（100人）を超えても足し、overLimit と超えた人数で知らせる（D-058。M14 の D-153 でも addPlayer は止めない）', () => {
  const max = C.save.maxPlayers;
  assert.equal(max, 100);
  const atMax = storeOf(max - 1);
  const rMax = S.addPlayer(atMax, saved({ id: 'plast' }));
  assert.equal(rMax.store.players.length, max);
  assert.equal(rMax.overLimit, false);
  assert.equal(rMax.excess, 0);
  const r1 = S.addPlayer(rMax.store, saved({ id: 'pover1' }));
  assert.equal(r1.store.players.length, max + 1);
  assert.equal(r1.overLimit, true);
  assert.equal(r1.excess, 1);
  const r2 = S.addPlayer(r1.store, saved({ id: 'pover2' }));
  assert.equal(r2.excess, 2);
  assert.equal(r2.store.players[max + 1].id, 'pover2');
  // 同じ id の置き換えは人数が増えない
  const same = S.addPlayer(rMax.store, saved({ id: 'plast', name: '別名' }));
  assert.equal(same.overLimit, false);
  // 上限超えでも往復できる（parse は人数で捨てない）
  const back = S.parse(S.serialize(r2.store));
  assert.equal(back.store.players.length, max + 2);
  assert.equal(back.dropped, 0);
});

test('addPlayer：形の正しくない選手は足さずにエラー（BAD_PLAYER）', () => {
  assert.throws(() => S.addPlayer(S.emptyStore(), { id: 'p1' }), (e) => e.code === 'BAD_PLAYER');
  assert.throws(() => S.addPlayer(S.emptyStore(), null), (e) => e.code === 'BAD_PLAYER');
});

// ---------------------------------------------------------------------------
// M6：入団した選手だけの形（D-053・D-055・D-057）と、古い保存データの読み替え（parse だけ）
// ---------------------------------------------------------------------------

test('M6 の形：drafted は true、draftRank は1〜6、経歴の draft.decision が要る（指名は join・refuse、指名漏れは continue）', () => {
  const ok = saved({ id: 'pok' });
  assert.ok(S.isValidPlayer(ok));
  const withCareer = (draft) => {
    const p = saved({ id: 'pc' });
    p.career[1].draft = Object.assign({}, p.career[1].draft, draft);
    return p;
  };
  assert.ok(S.isValidPlayer(withCareer({ decision: 'refuse' })));
  assert.ok(S.isValidPlayer(withCareer({ drafted: false, rank: null, decision: 'continue' })));
  const bad = [
    saved({ id: 'px1', drafted: false, draftRank: null }),
    saved({ id: 'px2', draftRank: 'development' }),
    saved({ id: 'px3', draftRank: 7 }),
    withCareer({ decision: undefined }),
    withCareer({ decision: 'retire' }), // 保存されるのは入団した選手だけ
    withCareer({ decision: 'continue' }), // 指名されたのに進む、はない（拒否は refuse）
    withCareer({ drafted: false, rank: null, decision: 'join' }),
    withCareer({ drafted: false, rank: null, decision: 'refuse' }),
    withCareer({ rank: 'development' }),
    withCareer({ rank: null }), // 指名されたのに順位がない
    withCareer({ drafted: false, rank: 3, decision: 'continue' }), // 指名漏れなのに順位がある
  ];
  for (const p of bad) {
    assert.equal(S.isValidPlayer(p), false, JSON.stringify(p.career[1].draft) + ' ' + p.draftRank + ' ' + p.drafted);
    assert.throws(() => S.addPlayer(S.emptyStore(), p), (e) => e.code === 'BAD_PLAYER');
    assert.throws(() => T.join([p], SELF), (e) => e.code === 'BAD_ACTION', 'チームメイトにできない');
  }
  // 球団（team）は読まない（余計な項目として落とす）
  const t = Object.assign(saved({ id: 'pteam' }), { team: 'どこか' });
  assert.equal(S.addPlayer(S.emptyStore(), t).store.players[0].team, undefined);
});

test('古い保存データ（M5 までの形）：parse は読み替える。指名漏れは捨て、育成は6位、team は除き、decision を補う', () => {
  const old1 = makeLegacySaved(C, { id: 'pold1' }); // 高卒2位、team あり、decision なし
  const oldDev = makeLegacySaved(C, { id: 'pold2', draftRank: 'development' });
  oldDev.career[1].draft.rank = 'development';
  const oldUndrafted = makeLegacySaved(C, { id: 'pold3', drafted: false, draftRank: null, team: null, route: 'workUniv', potentialAdjust: -5 });
  oldUndrafted.career[1].draft = Object.assign({}, oldUndrafted.career[1].draft, { drafted: false, rank: null });
  // 指名漏れで進んで大学で指名された選手（経歴の高校は指名漏れ → continue と読む）
  const oldUniv = makeLegacySaved(C, { id: 'pold4', route: 'university', draftAge: 22, potentialAdjust: 3 });
  oldUniv.career[1].draft = Object.assign({}, oldUniv.career[1].draft, { drafted: false, rank: null });
  oldUniv.career.push({ stage: 'university', school: { type: 'public', name: '若葉台大' }, regularYear: 1, tiers: [1, 1, 2, 2], bestTier: 2, draft: { kind: 'university', scout: 80, line: 75, drafted: true, rank: 4 } });
  const text = JSON.stringify({ v: 1, players: [old1, oldDev, oldUndrafted, oldUniv] });
  const r = S.parse(text);
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 1, '指名漏れの選手だけ捨てる');
  deq(r.store.players.map((p) => p.id), ['pold1', 'pold2', 'pold4']);
  const [a, dev, univ] = r.store.players;
  assert.ok(!('team' in a));
  deq(a.career[1].draft, { kind: 'high', scout: 74.2, line: 71, drafted: true, rank: 2, decision: 'join' });
  assert.equal(dev.draftRank, 6, '育成は6位');
  assert.equal(dev.career[1].draft.rank, 6);
  assert.equal(dev.potentialAdjust, old1.potentialAdjust, '伸びしろ補正はそのまま');
  deq(univ.career.filter((c) => c.draft).map((c) => [c.draft.kind, c.draft.decision]), [['high', 'continue'], ['university', 'join']]);
  // 能力・総合はそのまま（入団時の伸びは足さない）
  deq(a.stats, old1.stats);
  assert.equal(a.overall, old1.overall);
  // 読み替えた選手は M6 の形なので、addPlayer とチームメイトにそのまま使える。往復しても変わらない
  for (const p of r.store.players) {
    assert.ok(S.isValidPlayer(p));
    assert.equal(T.join([p], SELF).teammates.length, 1);
  }
  deq(S.parse(S.serialize(r.store)).store, r.store);
  // addPlayer は読み替えない（古い形は BAD_PLAYER）
  assert.throws(() => S.addPlayer(S.emptyStore(), old1), (e) => e.code === 'BAD_PLAYER');
  assert.throws(() => S.addPlayer(S.emptyStore(), oldDev), (e) => e.code === 'BAD_PLAYER');
  // 元の文字列のオブジェクトは変えない
  assert.equal(JSON.stringify({ v: 1, players: [old1, oldDev, oldUndrafted, oldUniv] }), text);
});

test('removePlayer・findPlayer', () => {
  const store = storeOf(3);
  const removed = S.removePlayer(store, 'pn1');
  deq(removed.players.map((p) => p.id), ['pn0', 'pn2']);
  assert.equal(store.players.length, 3, '元の Store は変えない');
  deq(S.removePlayer(store, 'nobody').players.map((p) => p.id), ['pn0', 'pn1', 'pn2']);
  assert.equal(S.findPlayer(store, 'pn2').name, '選手2');
  assert.equal(S.findPlayer(store, 'nobody'), null);
  assert.equal(S.findPlayer(removed, 'pn1'), null);
  // 壊れた Store でも例外にしない
  assert.equal(S.findPlayer(null, 'pn1'), null);
  deq(S.removePlayer(null, 'pn1'), S.emptyStore());
});

test('再現性：同じ state なら同じ SavedPlayer、同じ Store なら同じ文字列', () => {
  const a = S.toSavedPlayer(makeResultState(C, { route: 'workHigh', drafted: true }));
  const b = S.toSavedPlayer(makeResultState(C, { route: 'workHigh', drafted: true }));
  deq(a, b);
  assert.equal(S.serialize(storeOf(5)), S.serialize(storeOf(5)));
});

// ---------------------------------------------------------------------------
// T-108（QA から持ち越し）：経歴の範囲検査、総合の計算、継承の候補の重複除外
// ---------------------------------------------------------------------------

// 経歴の1段階目（小学）だけを差し替えた選手
function withCareer0(over) {
  const p = saved();
  p.career[0] = Object.assign({}, p.career[0], over);
  return p;
}

test('経歴の範囲：bestTier は −1〜4 だけ読む（範囲外・小数・文字は選手ごと捨てる）', () => {
  const top = C.tournament.tiers.length - 1;
  assert.equal(top, 4);
  for (const ok of [-1, 0, 1, 2, 3, 4]) {
    const n = S.normalizePlayer(withCareer0({ bestTier: ok }));
    assert.ok(n, 'bestTier ' + ok + ' は読める');
    assert.equal(n.career[0].bestTier, ok);
  }
  for (const bad of [-2, 5, 1.5, '2', null, undefined]) {
    assert.equal(S.normalizePlayer(withCareer0({ bestTier: bad })), null, 'bestTier ' + bad + ' は捨てる');
  }
  const r = S.parse(JSON.stringify({ v: 1, players: [withCareer0({ bestTier: 5 }), saved({ id: 'pok' })] }));
  assert.equal(r.dropped, 1);
  deq(r.store.players.map((p) => p.id), ['pok']);
});

test('経歴の範囲：regularYear は 1〜その段階の年数か null だけ読む', () => {
  const spins = C.timeline.stages.elementary.spins;
  assert.equal(spins, 6);
  for (const ok of [null, 1, spins]) {
    const n = S.normalizePlayer(withCareer0({ regularYear: ok }));
    assert.ok(n, 'regularYear ' + ok + ' は読める');
    assert.equal(n.career[0].regularYear, ok);
  }
  for (const bad of [0, -1, spins + 1, 2.5, '1', undefined]) {
    assert.equal(S.normalizePlayer(withCareer0({ regularYear: bad })), null, 'regularYear ' + bad + ' は捨てる');
  }
  // 段階ごとの年数で決まる（大卒社会人は2年まで、大学は4年まで）
  const p = saved();
  p.career.push({ stage: 'workUniv', school: { type: 'public', name: 'x' }, regularYear: 3, tiers: [null, null], bestTier: -1, draft: null });
  assert.equal(S.normalizePlayer(p), null, '大卒社会人の regularYear 3 は捨てる');
  p.career[p.career.length - 1].regularYear = 2;
  assert.ok(S.normalizePlayer(p));
});

test('toSavedPlayer：overall は丸めた stats から計算する（丸める前の能力の平均ではない）', () => {
  // 丸める前の平均は 50.00508…（丸めると 50.01）、丸めた能力（50.00×5、50.01）の平均は 50.0016…（丸めると 50.00）
  const values = [50.0045, 50.0045, 50.0045, 50.0045, 50.0045, 50.008];
  const stats = {};
  C.player.stats.batter.forEach((s, i) => (stats[s] = values[i]));
  const st = makeResultState(C, { stats });
  const out = S.toSavedPlayer(st);
  deq(Object.values(out.stats), [50, 50, 50, 50, 50, 50.01]);
  const rawMean = values.reduce((a, b) => a + b, 0) / values.length;
  assert.equal(S.round(rawMean), 50.01, '丸める前の平均から作るとこうなる');
  assert.equal(out.overall, 50, '丸めた stats の平均を丸める');
  const fromStats = Object.values(out.stats).reduce((a, b) => a + b, 0) / values.length;
  assert.equal(out.overall, S.round(fromStats));
});

test('継承の候補（inheritCandidates）：チームメイトの特殊能力に同じものが重なっていても1つにする', () => {
  const me = { kind: 'batter', position: 'short', abilities: [] };
  const entry = { id: 'pdup', name: '重複', kind: 'batter', position: 'first', abilities: ['bigStage', 'bigStage', 'talent:power', 'talent:power', 'zoneBody'], highSchoolDrafted: false, inherited: null };
  deq(T.inheritCandidates(me, entry), ['bigStage', 'talent:power', 'zoneBody']);
  // 持っているものは除く
  const me2 = Object.assign({}, me, { abilities: [{ id: 'bigStage', kind: 'rare', source: 'start', from: null, stage: null, year: 0 }] });
  deq(T.inheritCandidates(me2, entry), ['talent:power', 'zoneBody']);
  // 重なりがあっても、抽選は重ならない候補から等確率（3つなら各1/3）
  const counts = {};
  let rng = R.create(9);
  const sure = Dopa.createConfig({ teammates: { inherit: { baseProb: 1 } } });
  for (let i = 0; i < 9000; i++) {
    const r = T.rollInherit({ player: Object.assign({ id: 'pme', name: 'me' }, me), teammates: [entry], stage: 'high', year: 3 }, rng, sure);
    rng = r.rng;
    const id = r.teammates[0].inherited;
    counts[id] = (counts[id] || 0) + 1;
  }
  deq(Object.keys(counts).sort(), ['bigStage', 'talent:power', 'zoneBody']);
  for (const k of Object.keys(counts)) assert.ok(Math.abs(counts[k] / 9000 - 1 / 3) < 0.03, k + ': ' + counts[k]);
});

// ---------------------------------------------------------------------------
// normalizePlayer の範囲の検査（T-308。T-107 の軽微な指摘）
// ---------------------------------------------------------------------------

const link = (i) => ({ id: 'pt' + i, name: '仲間' + i, evalRank: 'B', inherited: null });
const stage = (name) => ({ stage: name, school: { type: 'public', name: 'x' }, regularYear: null, tiers: [], bestTier: -1, draft: null });

test('normalizePlayer の範囲：能力と総合は config.stats.min〜max（0〜100）。範囲外は選手ごと捨てる', () => {
  assert.equal(C.stats.min, 0);
  assert.equal(C.stats.max, 100);
  for (const v of [0, 0.01, 50, 99.99, 100]) {
    assert.ok(S.normalizePlayer(saved({ statValue: v })), '能力・総合 ' + v + ' は読める');
  }
  for (const v of [-0.01, -1, 100.01, 101, 1e9]) {
    assert.equal(S.normalizePlayer(saved({ stats: Object.assign(saved().stats, { power: v }) })), null, '能力 ' + v + ' は捨てる');
    assert.equal(S.normalizePlayer(saved({ overall: v })), null, '総合 ' + v + ' は捨てる');
  }
});

test('normalizePlayer の範囲：名前は validateName を通るもの（空・nameMaxLength 超え・制御文字・前後の空白は捨てる）', () => {
  const max = C.player.nameMaxLength;
  assert.equal(max, 8);
  assert.ok(S.normalizePlayer(saved({ name: 'あ'.repeat(max) })));
  assert.ok(S.normalizePlayer(saved({ name: '😀'.repeat(max) })), 'サロゲートペアは1文字');
  for (const bad of ['あ'.repeat(max + 1), 'ドパ\n太郎', 'ドパ\t太郎', 'ドパ\u0000', 'ドパ 太郎', ' ドパ', 'ドパ ', '　', '', 7, null]) {
    assert.equal(S.normalizePlayer(saved({ name: bad })), null, JSON.stringify(bad) + ' は捨てる');
  }
});

test('normalizePlayer の範囲：配列の長さ（経歴 ≤ 段階の数、tiers ≤ その段階の年数、特殊能力 ≤ 5、チームメイト ≤ 3）', () => {
  const stageCount = Object.keys(C.timeline.stages).length;
  assert.equal(stageCount, 6);
  // 経歴：段階の数ちょうどまで
  const full = saved();
  full.career = Object.keys(C.timeline.stages).map(stage);
  assert.ok(S.normalizePlayer(full));
  full.career.push(stage('workUniv'));
  assert.equal(S.normalizePlayer(full), null, '経歴が段階の数を超えたら捨てる');
  // tiers：その段階の年数まで
  const spins = C.timeline.stages.elementary.spins;
  assert.ok(S.normalizePlayer(withCareer0({ tiers: Array(spins).fill(null) })));
  assert.equal(S.normalizePlayer(withCareer0({ tiers: Array(spins + 1).fill(null) })), null, 'tiers が年数を超えたら捨てる');
  // 特殊能力：abilities.maxCount まで（知らない識別子も数に入れる）。M16（T-1601、Q4・D-186 (2)）：既定は上限なし（null）で、
  // 長さの上限は config にある特殊能力の識別子の数（core.abilities.lengthLimit）。上限5は M15 の値の config で確かめる
  const C5 = Dopa.createConfig({ abilities: { maxCount: 5 } });
  assert.equal(C5.abilities.maxCount, 5);
  const five = ['bigStage', 'talent:power', 'talent:speed', 'talent:contact', 'zoneBody'];
  assert.equal(S.normalizePlayer(saved({ abilities: five }), C5).abilities.length, 5);
  assert.equal(S.normalizePlayer(saved({ abilities: five.concat(['talent:arm']) }), C5), null, '6つは捨てる');
  assert.equal(S.normalizePlayer(saved({ abilities: five.concat(['futureAbility']) }), C5), null, '知らない識別子を入れて6つも捨てる');
  assert.equal(C.abilities.maxCount, null);
  assert.equal(S.normalizePlayer(saved({ abilities: five.concat(['talent:arm']) })).abilities.length, 6, 'M16：6つも読める');
  // チームメイト：teammates.maxCount まで
  assert.equal(C.teammates.maxCount, 3);
  assert.equal(S.normalizePlayer(saved({ teammates: [1, 2, 3].map(link) })).teammates.length, 3);
  assert.equal(S.normalizePlayer(saved({ teammates: [1, 2, 3, 4].map(link) })), null, '4人は捨てる');
});

test('parse：範囲外の選手は捨てて dropped に数える。チームメイトに選ぶと BAD_ACTION、addPlayer は BAD_PLAYER', () => {
  const bad = [
    saved({ id: 'pr1', overall: 101 }),
    saved({ id: 'pr2', stats: Object.assign(saved().stats, { eye: -5 }) }),
    saved({ id: 'pr3', name: 'ながいながいなまえです' }),
    saved({ id: 'pr4', name: 'a\nb' }),
    saved({ id: 'pr5', teammates: [1, 2, 3, 4].map(link) }),
    // M16（T-1601、D-186 (2)）：上限なしでは長さの上限は config にある識別子の数（21）。知らない識別子を足して22は捨てる
    saved({ id: 'pr6', abilities: Object.keys(C.abilities.talent.names).map((k) => 'talent:' + k).concat(Object.keys(C.abilities.rare), Object.keys(C.abilities.minus), ['futureAbility']) }),
  ];
  const r = S.parse(JSON.stringify({ v: 1, players: [saved({ id: 'pok1' }), ...bad, saved({ id: 'pok2' })] }));
  assert.equal(r.ok, true);
  assert.equal(r.dropped, bad.length);
  deq(r.store.players.map((p) => p.id), ['pok1', 'pok2']);
  for (const p of bad) {
    assert.throws(() => S.addPlayer(S.emptyStore(), p), (e) => e.code === 'BAD_PLAYER', p.id);
    let s = Dopa.engine.newGame({ seed: 1 }).state;
    s = Dopa.engine.step(s, { type: 'chooseMode', mode: 'normal' }).state;
    s = Dopa.engine.step(s, { type: 'createPlayer', name: 'a', position: 'short' }).state;
    assert.throws(() => Dopa.engine.step(s, { type: 'chooseTeammates', teammates: [p] }), (e) => e.code === 'BAD_ACTION', p.id);
  }
});
