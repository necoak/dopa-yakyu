'use strict';
// T-1001（M10「入力の手間を減らす」、D-095）：エンジンの部分。乱数の並びと sim の値は変えない
// - おまかせの名前：config.player.namePool と Dopa.engine.randomName（docs/api.md 9節）
// - 前回の設定：config.save.lastSetup と Dopa.save.lastSetupOf・parseLastSetup・serializeLastSetup・lastTeammates（11節）
// - 段階ごとの物差し：config.slot.reelStats.byStage と view.reelLine の stage（10節）
// - 同じ seed で state と乱数の並びが M9 の受け入れ（3a91704）のエンジンと同じ（helpers/rng-digest.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { rngDigest, withM10Names, withM13Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const S = Dopa.save;
const SIM = Dopa.sim;
const ROOT = path.resolve(__dirname, '..', '..');
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

const POOL = C.player.namePool;
const ALL_NAMES = [];
for (const f of POOL.family) for (const g of POOL.given) ALL_NAMES.push(f + g);

function badAction(fn, label) {
  assert.throws(fn, (e) => e && e.code === 'BAD_ACTION', label);
}

// 小さな決まった乱数（テストの入力を作るだけ。エンジンの乱数とは別）
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ===========================================================================
// おまかせの名前（config.player.namePool・randomName）
// ===========================================================================

// M12（T-1201、D-112。N2）で材料は姓80 × 名60 = 4800通りになった（M10 の30と30は前に残っている。tests/engine/m12.test.js）
test('namePool（P3・M12 の N2）：造語の姓80 × よくある名60 = 4800通り。材料は空でない文字列で、重なり（姓どうし・名どうし・姓と名）がない', () => {
  assert.equal(POOL.family.length, 80);
  assert.equal(POOL.given.length, 60);
  assert.equal(ALL_NAMES.length, 4800);
  assert.equal(new Set(ALL_NAMES).size, 4800, '組み合わせがすべて違う');
  for (const list of [POOL.family, POOL.given]) {
    assert.equal(new Set(list).size, list.length, '材料に同じものがない');
    for (const x of list) {
      assert.equal(typeof x, 'string');
      assert.ok(x.length > 0 && x === x.trim() && !/\s/.test(x), JSON.stringify(x));
    }
  }
  for (const f of POOL.family) assert.ok(!POOL.given.includes(f), '姓と名の両方にある: ' + f);
});

test('namePool（P3）：全組み合わせが validateName を通り（整えても同じ）、姓と名で合わせて6文字以内（上限の8文字以内）', () => {
  for (const name of ALL_NAMES) {
    const v = E.validateName(name);
    assert.equal(v.ok, true, name);
    assert.equal(v.name, name, name);
    assert.ok(Array.from(name).length <= 6, name);
    assert.ok(Array.from(name).length <= C.player.nameMaxLength, name);
  }
});

test('namePool（P3）：カタカナを使わず、tools/check.mjs の禁止語と打球の名前に当たらない（全組み合わせ）', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'check.mjs'), '--list-words'], { encoding: 'utf8' });
  const patterns = out.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim()).filter(Boolean);
  assert.ok(patterns.length > 50, '禁止語の一覧が読めない: ' + patterns.length);
  for (const p of ['甲子園', 'ゴロ', 'ヒット', '本塁打']) assert.ok(patterns.includes(p), '一覧に ' + p + ' がない');
  const res = patterns.map((p) => new RegExp(p, 'iu'));
  for (const name of ALL_NAMES) {
    assert.ok(!/[゠-ヿ]/u.test(name), 'カタカナを含む: ' + name);
    const n = name.normalize('NFKC');
    for (const re of res) assert.ok(!re.test(n), name + ' が禁止語 ' + re.source + ' に当たる');
  }
  // 材料と、材料を区切りなしで並べた並び（config の配列の隣どうし）も確かめる
  for (const list of [POOL.family, POOL.given]) {
    for (let i = 0; i + 1 < list.length; i++) {
      const s = (list[i] + list[i + 1]).normalize('NFKC');
      for (const re of res) assert.ok(!re.test(s), list[i] + list[i + 1] + ' が ' + re.source + ' に当たる');
    }
  }
});

test('namePool（P3）：よく知られた野球漫画・野球ゲームの登場人物の姓と同じ姓を使わない（造語の姓）。見本の選手の名前とも重ならない', () => {
  const SURNAMES = [
    '山田', '岩鬼', '殿馬', '里中', '星', '花形', '左門', '伴', '速水', '上杉', '浅倉', '国見', '橘', '茂野', '佐藤',
    '沢村', '降谷', '御幸', '三橋', '阿部', '田島', '樹多村', '月島', '猪狩', '矢部', '早川', '川藤', '安仁屋', '谷口',
    '番場', '水原', '景浦', '猿野', '渡久地', '立花', '凡田', '剛田',
  ];
  for (const f of POOL.family) assert.ok(!SURNAMES.includes(f), f);
  for (const name of ALL_NAMES) assert.ok(!C.sim.sampleNames.includes(name), name);
  // 企画書の「900通り」
  const design = require('node:fs').readFileSync(path.join(ROOT, 'docs', 'game-design.md'), 'utf8');
  assert.ok(design.includes('造語の姓とよくある名の組み合わせ（900通り）'), '企画書の 900通り が見つからない');
});

test('randomName：材料の組み合わせを返し、validateName を通る。同じ seed なら同じ名前。seed を変えると姓と名がばらける', () => {
  const famSeen = new Set();
  const givSeen = new Set();
  for (let seed = 0; seed < 3000; seed++) {
    const name = E.randomName(seed);
    assert.ok(ALL_NAMES.includes(name), name);
    assert.equal(E.validateName(name).name, name);
    assert.equal(E.randomName(seed), name, 'seed ' + seed);
    const f = POOL.family.find((x) => name.startsWith(x) && POOL.given.includes(name.slice(x.length)));
    famSeen.add(f);
    givSeen.add(name.slice(f.length));
  }
  assert.equal(famSeen.size, POOL.family.length, '全部の姓が出る');
  assert.equal(givSeen.size, POOL.given.length, '全部の名が出る');
  // 負の数・小数・大きな数も seed として使える（newGame と同じく 0〜4294967295 に直す）
  for (const seed of [-1, 1.5, 4294967296 + 7, Number.MAX_SAFE_INTEGER]) assert.ok(ALL_NAMES.includes(E.randomName(seed)), String(seed));
  assert.equal(E.randomName(1.5), E.randomName(1));
});

// M12（T-1201、D-112）：avoid の名前の姓は「使われた姓」になり、まだ使われていない姓から選ぶ（9節 M12 の 2）。
// M10 の「名の番号を1つ進める（姓は同じ）」は、全部の姓が使われているときの探し方として残る（tests/engine/m12.test.js）
test('randomName：avoid と同じ名前は出さず、avoid の姓とも違う姓になる。前後の空白は除いて比べる。同じ seed・同じ avoid なら同じ', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const first = E.randomName(seed);
    const f = POOL.family.find((x) => first.startsWith(x) && POOL.given.includes(first.slice(x.length)));
    for (const avoid of [first, ' ' + first + ' ', '　' + first]) {
      const again = E.randomName(seed, avoid);
      assert.notEqual(again, first, 'seed ' + seed);
      assert.ok(!again.startsWith(f), 'seed ' + seed + ' 姓が同じ: ' + again);
      assert.equal(again, E.randomName(seed, first), 'seed ' + seed + ' avoid ' + JSON.stringify(avoid));
      assert.equal(E.randomName(seed, avoid), again);
    }
    // 違う名前・null・undefined・空文字・文字列でない値は、避けない（avoid なしと同じ）
    for (const avoid of [null, undefined, '', 'ドパ太郎', 5, true]) assert.equal(E.randomName(seed, avoid), first, String(avoid));
  }
  // 続けて押す（いまの入力欄の値を avoid に渡す）と、直前と同じ名前は出ない
  let current = '';
  for (let i = 0; i < 500; i++) {
    const next = E.randomName(1000 + (i % 7), current);
    assert.notEqual(next, current, 'i ' + i);
    current = next;
  }
});

test('randomName：2番目の引数が object なら config として読む。材料が1通りなら avoid と同じでも同じ名前、avoid の姓とは違う姓になる', () => {
  const X = Dopa.createConfig({ player: { namePool: { family: ['甲野', '乙川'], given: ['一', '二', '三'] } } });
  const names = ['甲野一', '甲野二', '甲野三', '乙川一', '乙川二', '乙川三'];
  for (let seed = 0; seed < 50; seed++) {
    const a = E.randomName(seed, X);
    assert.ok(names.includes(a), a);
    assert.equal(E.randomName(seed, null, X), a);
    assert.equal(E.randomName(seed, undefined, X), a);
    const b = E.randomName(seed, a, X);
    assert.ok(names.includes(b) && b !== a && b.slice(0, 2) !== a.slice(0, 2), a + ' → ' + b);
  }
  const one = Dopa.createConfig({ player: { namePool: { family: ['甲野'], given: ['一'] } } });
  assert.equal(E.randomName(3, one), '甲野一');
  assert.equal(E.randomName(3, '甲野一', one), '甲野一');
  const famOnly = Dopa.createConfig({ player: { namePool: { family: ['甲野', '乙川', '丙山'], given: ['一'] } } });
  for (let seed = 0; seed < 30; seed++) {
    const a = E.randomName(seed, famOnly);
    const b = E.randomName(seed, a, famOnly);
    assert.ok(['甲野一', '乙川一', '丙山一'].includes(b) && b !== a, a + ' → ' + b);
  }
  // 材料が validateName を通らない config（9文字）はエラー（黙って長い名前を返さない）
  const bad = Dopa.createConfig({ player: { namePool: { family: ['あいうえお'], given: ['かきくけ'] } } });
  assert.throws(() => E.randomName(1, bad), /namePool/);
});

test('randomName：seed が有限の number でなければ BAD_ACTION', () => {
  for (const seed of [NaN, Infinity, -Infinity, '1', null, undefined, true, [1], 10n]) {
    badAction(() => E.randomName(seed), String(seed));
    badAction(() => E.randomName(seed, 'ドパ太郎'), String(seed));
    badAction(() => E.randomName(seed, C), String(seed));
  }
  badAction(() => E.randomName());
});

test('randomName：state と state.rng を読まず書かない（呼んでも渡した state が変わらず、あとのプレイも同じ）', () => {
  for (const seed of [1, 2, 77]) {
    const opts = { seed, mode: 'easy', policy: 'smart' };
    const run = (callNames) => {
      let state = E.newGame({ seed, now: 0 }).state;
      const log = [];
      for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
        if (callNames) {
          const before = JSON.stringify(state);
          log.push(E.randomName(state.seed + k, state.player ? state.player.name : null));
          assert.equal(JSON.stringify(state), before, '呼んでも state は変わらない');
        }
        const r = E.step(state, SIM.autoAction(state, opts));
        state = r.state;
      }
      return { state, log };
    };
    const a = run(false);
    const b = run(true);
    deq(b.state, a.state, 'seed ' + seed);
    assert.ok(b.log.length > 10);
  }
});

test('公開名（M10）：Dopa.engine.randomName と Dopa.save の4つ。Dopa.engine・Dopa.save は凍結のまま', () => {
  assert.equal(typeof E.randomName, 'function');
  for (const k of ['lastSetupOf', 'parseLastSetup', 'serializeLastSetup', 'lastTeammates']) assert.equal(typeof S[k], 'function', k);
  assert.ok(Object.isFrozen(E));
  assert.ok(Object.isFrozen(S));
  assert.equal(E.randomName, Dopa.core.player.randomName);
  assert.equal(S.parseLastSetup, Dopa.core.save.parseLastSetup);
});

// ===========================================================================
// 前回の設定（LastSetup）
// ===========================================================================

const TEAM = Dopa.fixtures.samplePlayers(1, 4);
const KEYS = ['v', 'mode', 'name', 'position', 'teammates'];

// 通しプレイ。teammates（SavedPlayer[]）を連れていく。各 step の state を cb に渡す
function playAll(opts, teammates, cb) {
  let state = E.newGame({ seed: opts.seed, now: 0 }).state;
  if (cb) cb(state);
  for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
    let action = SIM.autoAction(state, opts);
    if (state.phase === 'teammates') action = { type: 'chooseTeammates', teammates };
    state = E.step(state, action).state;
    if (cb) cb(state);
  }
  assert.equal(state.phase, 'result');
  return state;
}

test('config.save.lastSetup（M10）：{ pref: "last", version: 1 }。キーは dopadama.v1.last', () => {
  deq(C.save.lastSetup, { pref: 'last', version: 1 });
  assert.equal(C.save.storageKey + '.' + C.save.lastSetup.pref, 'dopadama.v1.last');
});

test('lastSetupOf：mode・create・teammates の局面では null。1年目が始まったあと（spin から result まで）は LastSetup', () => {
  const opts = { seed: 21, mode: 'easy', policy: 'smart', position: 'short' };
  const team = TEAM.slice(0, 3);
  const seenPhases = new Set();
  playAll(opts, team, (state) => {
    const setup = S.lastSetupOf(state);
    seenPhases.add(state.phase);
    if (['mode', 'create', 'teammates'].includes(state.phase)) {
      assert.equal(setup, null, state.phase);
      return;
    }
    assert.deepEqual(Object.keys(setup), KEYS, state.phase);
    deq(setup, { v: 1, mode: 'easy', name: state.player.name, position: 'short', teammates: team.map((p) => p.id) }, state.phase);
  });
  for (const p of ['mode', 'create', 'teammates', 'spin', 'result']) assert.ok(seenPhases.has(p), p);
});

test('lastSetupOf：チームメイトなし・投手・超接待でも作れる。state を変えず、乱数を引かない', () => {
  const state = playAll({ seed: 5, mode: 'veryEasy', policy: 'random', position: 'pitcher' }, []);
  const before = JSON.stringify(state);
  const setup = S.lastSetupOf(state);
  deq(setup, { v: 1, mode: 'veryEasy', name: C.sim.autoPlayerName, position: 'pitcher', teammates: [] });
  assert.equal(JSON.stringify(state), before);
  // 返す値は state と別のオブジェクト（書き換えても state は変わらない）
  setup.teammates.push('pzzzzzzzz');
  assert.equal(JSON.stringify(state), before);
});

test('lastSetupOf：読めない state は null（null・object でない・phase や player がない・知らないモードや守備位置・名前が正しくない）', () => {
  const ok = playAll({ seed: 8, mode: 'normal', policy: 'smart', position: 'catcher' }, TEAM.slice(0, 1));
  assert.ok(S.lastSetupOf(ok));
  const mod = (f) => {
    const s = JSON.parse(JSON.stringify(ok));
    f(s);
    return s;
  };
  for (const bad of [null, undefined, 1, 'x', [], {}]) assert.equal(S.lastSetupOf(bad), null, String(bad));
  assert.equal(S.lastSetupOf(mod((s) => delete s.phase)), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.player = null))), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.mode = 'nope'))), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.mode = null))), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.player.position = 'nope'))), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.player.name = ''))), null);
  assert.equal(S.lastSetupOf(mod((s) => (s.player.name = 'あいうえおかきくけ'))), null);
  // チームメイトが壊れていても全体は捨てない（悪い分だけ捨てる）
  deq(S.lastSetupOf(mod((s) => (s.teammates = 'x'))).teammates, []);
  deq(S.lastSetupOf(mod((s) => (s.teammates = [null, { id: 3 }, s.teammates[0], s.teammates[0]]))).teammates, [ok.teammates[0].id]);
});

test('serializeLastSetup と parseLastSetup：往復で同じ（通しプレイの全局面で、lastSetupOf が null か往復できる）', () => {
  let n = 0;
  for (let i = 0; i < 12; i++) {
    const opts = { seed: 300 + i, mode: ['normal', 'easy', 'veryEasy'][i % 3], policy: i % 2 ? 'random' : 'smart' };
    playAll(opts, TEAM.slice(0, i % 4), (state) => {
      const setup = S.lastSetupOf(state);
      if (setup === null) return;
      const text = S.serializeLastSetup(setup);
      assert.equal(text, JSON.stringify(setup));
      const r = S.parseLastSetup(text);
      assert.equal(r.ok, true);
      assert.equal(r.error, null);
      deq(r.setup, setup);
      assert.equal(S.serializeLastSetup(r.setup), text, '文字列でも同じ');
      n++;
    });
  }
  assert.ok(n > 100, String(n));
});

test('parseLastSetup：error は empty（null・undefined・空文字）、json（壊れた JSON）、version（v が違う）、shape（形が違う）', () => {
  const good = { v: 1, mode: 'normal', name: 'ドパ太郎', position: 'short', teammates: [] };
  const P = (x) => S.parseLastSetup(x);
  const expectError = (text, error) => {
    const r = P(text);
    deq(r, { setup: null, ok: false, error }, String(text));
  };
  for (const t of [null, undefined, '']) expectError(t, 'empty');
  for (const t of ['{', 'abc', '{"v":1,', "{'v':1}", 'undefined', 'NaN']) expectError(t, 'json');
  for (const v of [2, 0, '1', null, 1.5]) expectError(JSON.stringify(Object.assign({}, good, { v })), 'version');
  expectError(JSON.stringify({ mode: 'normal', name: 'ドパ太郎', position: 'short' }), 'version');
  // 文字列でない値、object でない JSON
  for (const t of [5, true, {}, [], ['x']]) expectError(t, 'shape');
  for (const t of ['5', 'true', 'null', '"x"', '[]', '[1]']) expectError(t, 'shape');
  // mode・name・position のどれかが正しくない
  const shapes = [
    { mode: 'nope' }, { mode: null }, { mode: 1 }, { mode: 'toString' }, { mode: '__proto__' }, { mode: 'reference' },
    { name: '' }, { name: '   ' }, { name: ' ドパ太郎' }, { name: 'あいうえおかきくけ' }, { name: 'ドパ\n太郎' }, { name: 5 }, { name: null },
    { position: 'nope' }, { position: null }, { position: 'constructor' },
  ];
  for (const patch of shapes) expectError(JSON.stringify(Object.assign({}, good, patch)), 'shape');
  for (const k of ['mode', 'name', 'position']) {
    const g = Object.assign({}, good);
    delete g[k];
    expectError(JSON.stringify(g), 'shape');
  }
  // 8文字の名前・制御文字でない記号は読める
  assert.equal(P(JSON.stringify(Object.assign({}, good, { name: 'あいうえおかきく' }))).ok, true);
  assert.equal(P(JSON.stringify(good)).ok, true);
});

test('parseLastSetup：teammates は悪い分だけ捨てる（配列でない → []、id の形でない・重なりの2つめ以降・上限を超えた分）', () => {
  const base = { v: 1, mode: 'easy', name: '球野ひかる', position: 'outfield' };
  const P = (teammates) => {
    const o = Object.assign({}, base);
    if (teammates !== undefined) o.teammates = teammates;
    const r = S.parseLastSetup(JSON.stringify(o));
    assert.equal(r.ok, true, JSON.stringify(teammates));
    return r.setup.teammates;
  };
  for (const t of [undefined, null, 'pabcdefgh', 3, {}, { 0: 'pabcdefgh' }]) deq(P(t), [], JSON.stringify(t));
  const a = 'pabcdefgh';
  const b = 'p01234567';
  const c = 'pzzzzzzzz';
  const d = 'p9a9a9a9a';
  deq(P([a, b]), [a, b]);
  deq(P([b, a]), [b, a], '並びはそのまま');
  deq(P([a, 1, null, {}, [], 'x', 'p', 'P01234567', 'pABCDEFGH', 'p0123456', 'p012345678', 'q01234567', 'p0123456!', ' p01234567', b]), [a, b]);
  deq(P([a, a, b, a, b]), [a, b], '重なりの2つめ以降を捨てる');
  deq(P([a, b, c, d]), [a, b, c], '上限（3人）を超えた分を捨てる');
  deq(P(['bad', a, a, b, 'bad', c, d]), [a, b, c], '悪い値を捨ててから上限まで');
  // 上限は config.teammates.maxCount
  const X = Dopa.createConfig({ teammates: { maxCount: 1 } });
  deq(S.parseLastSetup(JSON.stringify(Object.assign({ teammates: [a, b] }, base)), X).setup.teammates, [a]);
});

test('parseLastSetup：知らないキーは写さない。返す setup は新しいオブジェクトで、キーの並びは v・mode・name・position・teammates', () => {
  const text = '{"__proto__":{"x":1},"extra":1,"teammates":["pabcdefgh"],"position":"third","name":"ドパ美","mode":"veryEasy","v":1,"seed":5}';
  const r = S.parseLastSetup(text);
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.setup), KEYS);
  deq(r.setup, { v: 1, mode: 'veryEasy', name: 'ドパ美', position: 'third', teammates: ['pabcdefgh'] });
  assert.equal(r.setup.x, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(r.setup, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(r.setup, 'extra'), false);
});

test('parseLastSetup：ランダムな文字列と JSON の値を多数渡しても例外を投げず、結果の形が決まりどおり', () => {
  const rand = lcg(20261206);
  const CHARS = ['{', '}', '[', ']', '"', ':', ',', 'v', '1', '2', 'n', 'u', 'l', 't', 'r', 'e', ' ', '\\', 'a', 'あ', '\n', '\u0000', 'p', '-', '.', 'e'];
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const MODES = ['normal', 'easy', 'veryEasy', 'nope', '', null, 1];
  const NAMES = ['ドパ太郎', '', ' x', 'あいうえおかきくけ', 'a\tb', 5, null, '球野ひかる', 'あいうえおかきく'];
  const POS = Object.keys(C.player.positions).concat(['nope', null, 0]);
  const IDS = ['pabcdefgh', 'p01234567', 'x', 1, null, 'pABCDEFGH', {}, 'pzzzzzzzz', 'p9a9a9a9a'];
  function randomValue(depth) {
    const r = rand();
    if (depth > 2 || r < 0.3) return pick([null, true, false, 0, -1, 1.5, 'x', '', 'pabcdefgh', 1e308]);
    if (r < 0.5) return Array.from({ length: Math.floor(rand() * 5) }, () => randomValue(depth + 1));
    const o = {};
    for (let i = Math.floor(rand() * 5); i > 0; i--) o[pick(['v', 'mode', 'name', 'position', 'teammates', 'x'])] = randomValue(depth + 1);
    return o;
  }
  function nearSetup() {
    const o = { v: rand() < 0.85 ? 1 : pick([2, '1', null]), mode: pick(MODES), name: pick(NAMES), position: pick(POS) };
    if (rand() < 0.8) o.teammates = rand() < 0.8 ? Array.from({ length: Math.floor(rand() * 6) }, () => pick(IDS)) : randomValue(1);
    if (rand() < 0.2) o.extra = randomValue(1);
    for (const k of Object.keys(o)) if (rand() < 0.05) delete o[k];
    return o;
  }
  const counts = { ok: 0, empty: 0, json: 0, shape: 0, version: 0 };
  for (let i = 0; i < 6000; i++) {
    let text;
    const kind = i % 4;
    if (kind === 0) text = Array.from({ length: Math.floor(rand() * 40) }, () => pick(CHARS)).join('');
    else if (kind === 1) text = JSON.stringify(randomValue(0));
    else text = JSON.stringify(nearSetup());
    if (kind === 3 && text.length > 2) text = text.slice(0, Math.floor(rand() * text.length));
    let r;
    assert.doesNotThrow(() => {
      r = S.parseLastSetup(text);
    }, text);
    assert.deepEqual(Object.keys(r), ['setup', 'ok', 'error'], text);
    if (r.ok) {
      counts.ok++;
      assert.equal(r.error, null);
      assert.deepEqual(Object.keys(r.setup), KEYS, text);
      assert.equal(r.setup.v, 1);
      assert.ok(Object.prototype.hasOwnProperty.call(C.modes, r.setup.mode), text);
      assert.equal(E.validateName(r.setup.name).name, r.setup.name, text);
      assert.equal(E.validateName(r.setup.name).ok, true, text);
      assert.ok(Object.prototype.hasOwnProperty.call(C.player.positions, r.setup.position), text);
      assert.ok(Array.isArray(r.setup.teammates) && r.setup.teammates.length <= C.teammates.maxCount, text);
      assert.equal(new Set(r.setup.teammates).size, r.setup.teammates.length, text);
      for (const id of r.setup.teammates) assert.match(id, /^p[0-9a-z]{8}$/, text);
      deq(S.parseLastSetup(S.serializeLastSetup(r.setup)).setup, r.setup, '読めた値は往復できる');
    } else {
      assert.equal(r.setup, null, text);
      assert.ok(['empty', 'json', 'shape', 'version'].includes(r.error), text);
      counts[r.error]++;
    }
  }
  for (const k of ['ok', 'json', 'shape', 'version']) assert.ok(counts[k] > 50, k + ' ' + counts[k]);
  // getter で例外を投げる値・文字列に見えるオブジェクトでも例外を出さない
  const evil = {};
  Object.defineProperty(evil, 'length', { get() { throw new Error('boom'); } });
  for (const t of [evil, { toString() { throw new Error('x'); } }, Symbol('s'), () => 1]) {
    let r;
    assert.doesNotThrow(() => {
      r = S.parseLastSetup(t);
    });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'shape');
  }
});

test('lastTeammates：setup.teammates の id のうち store にいる選手を id の並びで返す（いない id は飛ばす）。setup が null なら []', () => {
  const store = TEAM.reduce((st, p) => S.addPlayer(st, p).store, S.emptyStore());
  const [a, b, c, d] = TEAM;
  const setup = (ids) => ({ v: 1, mode: 'normal', name: 'ドパ太郎', position: 'short', teammates: ids });
  deq(S.lastTeammates(store, setup([c.id, a.id])), [c, a]);
  deq(S.lastTeammates(store, setup([b.id, 'pmissing0', d.id])), [b, d], 'いない id は飛ばす');
  deq(S.lastTeammates(store, setup(['pmissing0'])), []);
  deq(S.lastTeammates(store, setup([])), []);
  for (const s of [null, undefined, {}, setup('x'), setup(null)]) deq(S.lastTeammates(store, s), [], JSON.stringify(s));
  for (const st of [null, undefined, S.emptyStore(), {}]) deq(S.lastTeammates(st, setup([a.id])), [], String(st));
  // 名鑑から1人消すと、その人だけ欠ける
  const removed = S.removePlayer(store, b.id);
  deq(S.lastTeammates(removed, setup([a.id, b.id, c.id])), [a, c]);
  // 返した選手はそのまま chooseTeammates に渡せる
  const r = S.parseLastSetup(S.serializeLastSetup(setup([a.id, b.id, c.id])));
  const chosen = S.lastTeammates(store, r.setup);
  let state = E.newGame({ seed: 4, now: 0 }).state;
  state = E.step(state, { type: 'chooseMode', mode: 'normal' }).state;
  state = E.step(state, { type: 'createPlayer', name: r.setup.name, position: r.setup.position }).state;
  state = E.step(state, { type: 'chooseTeammates', teammates: chosen }).state;
  assert.equal(state.phase, 'spin');
  deq(S.lastSetupOf(state).teammates, [a.id, b.id, c.id]);
});

// ===========================================================================
// 段階ごとの物差し（reelLine の stage）
// ===========================================================================

const R = C.slot.reelStats;
const OUTCOME_IDS = C.slot.outcomes.map((o) => o.id);
const STAGES = Object.keys(C.timeline.stages);
const COUNTING = ['power', 'speed', 'arm', 'defense', 'eye', 'stamina', 'breaking'];
const RATES = ['contact', 'control', 'stuff'];

function reel(stat, outcome, over) {
  const o = C.slot.outcomes.find((x) => x.id === outcome);
  return Object.assign({ stat, outcome, roll: o.min, gain: o.min, before: 40, after: 40 + o.min, halved: false, capped: false }, over);
}
const statsOf = (position) => C.player.stats[C.player.positions[position].kind];
const num = (v) => Number(/^(\d+)/.exec(v)[1]);

test('byStage（P4）：高校を除く全段階に、数を数える7つの指標だけがある。長さは役の数、単位は byStat と同じ、役の並びで減らず、ドパ級は大より大きい', () => {
  assert.deepEqual(Object.keys(R.byStage).sort(), STAGES.filter((s) => s !== 'high').sort());
  const all = Object.assign({ high: Object.fromEntries(COUNTING.map((s) => [s, R.byStat[s].values])) }, R.byStage);
  const big = OUTCOME_IDS.indexOf('double');
  for (const [stage, table] of Object.entries(all)) {
    assert.deepEqual(Object.keys(table).sort(), COUNTING.slice().sort(), stage);
    for (const stat of COUNTING) {
      const values = Array.from(table[stat]);
      assert.equal(values.length, OUTCOME_IDS.length, stage + ' ' + stat);
      const unit = R.byStat[stat].values[0].replace(/^\d+/, '');
      for (const v of values) assert.match(v, new RegExp('^\\d+' + unit + '$'), stage + ' ' + stat + ' ' + v);
      for (let i = 1; i < values.length; i++) assert.ok(num(values[i]) >= num(values[i - 1]), stage + ' ' + stat + ' ' + i);
      assert.ok(num(values[values.length - 1]) > num(values[big]), stage + ' ' + stat + ' ドパ級 > 大');
      assert.ok(num(values[values.length - 1]) > num(values[0]), stage + ' ' + stat);
    }
  }
  // 社会人は高卒・大卒で同じ表（別のオブジェクト）
  deq(R.byStage.workHigh, R.byStage.workUniv);
  assert.notEqual(R.byStage.workHigh, R.byStage.workUniv);
  // 小学の四球は20個以下（「小学で四球70個」がなくなった）
  assert.ok(R.byStage.elementary.eye.every((v) => num(v) <= 20));
});

test('reelLine の stage：全段階 × 数を数える指標 × 全役 × 捕手以外の全守備位置で、byStage（高校は byStat）の値。指標・格・印は段階で変わらない', () => {
  const positions = Object.keys(C.player.positions).filter((p) => p !== 'catcher');
  for (const stage of STAGES) {
    for (const position of positions) {
      for (const stat of statsOf(position)) {
        if (!COUNTING.includes(stat)) continue;
        OUTCOME_IDS.forEach((id, i) => {
          const table = stage === 'high' ? R.byStat[stat].values[i] : R.byStage[stage][stat][i];
          const noStage = V.reelLine(reel(stat, id), position);
          for (const role of [undefined, null, 'regular', 'bench']) {
            const line = V.reelLine(reel(stat, id), position, role, stage);
            const label = stage + ' ' + position + ' ' + stat + ' ' + id + ' ' + role;
            // M11（T-1103、V6）：ベンチ入りの年は数を半分（切り捨て）。reel の before は40なのでランクのずらしはない（V4）
            const want = role === 'bench' ? table.replace(/^\d+/, (n) => String(Math.floor(Number(n) / 2))) : table;
            assert.equal(line.value, want, label);
            assert.equal(line.metric, R.byStat[stat].metric, label);
            assert.equal(line.grade, noStage.grade, label);
            assert.equal(line.mark, noStage.mark, label);
            assert.equal(line.text, line.metric + ' ' + want + line.mark, label);
            assert.deepEqual(Object.keys(line), ['stat', 'outcome', 'grade', 'metric', 'value', 'mark', 'text'], label);
          }
        });
      }
    }
  }
});

// M11（T-1103、V5）：球速だけは段階ごとの式になったので、この検査から外した（段階をまたぐ検査は tests/engine/m11.test.js）
test('reelLine の stage：率の指標（打率・ストライク率・被打率）・捕手の肩力（盗塁阻止率）は段階で変わらない', () => {
  for (const stage of STAGES) {
    for (const id of OUTCOME_IDS) {
      for (const stat of RATES) {
        const pos = C.player.stats.batter.includes(stat) ? 'first' : 'pitcher';
        assert.deepEqual(V.reelLine(reel(stat, id), pos, 'regular', stage), V.reelLine(reel(stat, id), pos), stage + ' ' + stat);
      }
      const c = V.reelLine(reel('arm', id), 'catcher', 'regular', stage);
      assert.equal(c.metric, '盗塁阻止率', stage);
      assert.deepEqual(c, V.reelLine(reel('arm', id), 'catcher'), stage + ' catcher');
      // 捕手のほかの能力は段階の表
      assert.equal(V.reelLine(reel('power', id), 'catcher', 'regular', stage).value, V.reelLine(reel('power', id), 'first', 'regular', stage).value);
    }
  }
});

test('reelLine の stage：ベンチ外（role "out"）は段階によらず「練習 ＜格＞」', () => {
  for (const stage of STAGES.concat([null, undefined, 'nope'])) {
    for (const position of Object.keys(C.player.positions)) {
      for (const stat of statsOf(position)) {
        OUTCOME_IDS.forEach((id) => {
          const line = V.reelLine(reel(stat, id), position, 'out', stage);
          assert.equal(line.metric, R.practiceMetric);
          assert.equal(line.value, line.grade);
          deq(line, V.reelLine(reel(stat, id), position, 'out'), String(stage));
        });
      }
    }
  }
});

test('reelLine の stage：省く・null・undefined・知らない段階・"high" は byStat（高校の物差し）。api.md 10節の例（四球 14個！！ と 30個！！）', () => {
  for (const stage of [undefined, null, 'high', 'nope', '', 'toString', '__proto__', 'constructor', 5, true]) {
    for (const stat of COUNTING) {
      OUTCOME_IDS.forEach((id, i) => {
        assert.equal(V.reelLine(reel(stat, id), 'short', 'regular', stage).value, R.byStat[stat].values[i], String(stage) + ' ' + stat);
      });
    }
  }
  const r = { stat: 'eye', outcome: 'homeRun', gain: 11, after: 40 };
  assert.equal(V.reelLine(r, 'short', 'regular', 'elementary').text, '四球 14個！！');
  assert.equal(V.reelLine(r, 'short', 'regular', 'high').text, '四球 30個！！');
  assert.equal(V.reelLine(r, 'short').text, '四球 30個！！');
  deq(V.reelLine(r, 'short', 'regular', 'elementary'), { stat: 'eye', outcome: 'homeRun', grade: '超特大', metric: '四球', value: '14個', mark: '！！', text: '四球 14個！！' });
});

test('reelLine の古い呼び方：(reel, pos)・(reel, pos, config)・(reel, pos, role)・(reel, pos, role, config)・(reel, pos, role, stage, config)', () => {
  const X = Dopa.createConfig({
    slot: { reelStats: { byStat: { power: { metric: 'HR' } }, byStage: { junior: { power: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] } } } },
  });
  const r = reel('power', 'double');
  assert.equal(V.reelLine(r, 'first').text, 'ホームラン 7本！');
  assert.equal(V.reelLine(r, 'first', X).text, 'HR 7本！');
  assert.equal(V.reelLine(r, 'first', 'regular').text, 'ホームラン 7本！');
  assert.equal(V.reelLine(r, 'first', 'regular', X).text, 'HR 7本！');
  assert.equal(V.reelLine(r, 'first', null, X).text, 'HR 7本！');
  assert.equal(V.reelLine(r, 'first', 'out', X).text, '練習 大！');
  assert.equal(V.reelLine(r, 'first', 'regular', 'junior', X).text, 'HR d！');
  assert.equal(V.reelLine(r, 'first', undefined, 'junior', X).text, 'HR d！');
  assert.equal(V.reelLine(r, 'first', 'regular', 'junior').text, 'ホームラン 5本！');
  assert.equal(V.reelLine(r, 'first', 'regular', null, X).text, 'HR 7本！');
  // 入力の reel は変えない
  const before = JSON.stringify(r);
  V.reelLine(r, 'first', 'regular', 'junior');
  assert.equal(JSON.stringify(r), before);
});

test('reelLine の stage：表示の文字に打球の名前が出ない（全段階 × 全守備位置 × 全能力 × 全役）', () => {
  const BATTED = ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾'];
  for (const stage of STAGES) {
    for (const position of Object.keys(C.player.positions)) {
      for (const stat of statsOf(position)) {
        for (const id of OUTCOME_IDS) {
          const l = V.reelLine(reel(stat, id), position, 'regular', stage);
          for (const b of BATTED) assert.ok(!l.text.includes(b), l.text);
        }
      }
    }
  }
});

test('reelLine の stage：通しプレイの spin イベントの stage を渡すと、その段階の表で引ける（小学の四球は20個以下）', () => {
  let n = 0;
  for (let i = 0; i < 20; i++) {
    const opts = { seed: 900 + i, mode: 'easy', policy: 'smart', position: i % 2 ? 'short' : 'pitcher' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const r = E.step(state, SIM.autoAction(state, opts));
      for (const ev of r.events) {
        if (ev.type !== 'spin') continue;
        assert.ok(STAGES.includes(ev.stage), ev.stage);
        for (const rl of ev.reels) {
          // M11（T-1103、V6）：公式戦に出られない年は「練習 ＜格＞」（role 'none' を渡す）
          const line = V.reelLine(rl, r.state.player.position, ev.playsGames ? ev.role : 'none', ev.stage);
          if (ev.playsGames && COUNTING.includes(rl.stat) && !(rl.stat === 'arm' && r.state.player.position === 'catcher')) {
            const i2 = OUTCOME_IDS.indexOf(rl.outcome);
            const table = ev.stage === 'high' ? R.byStat[rl.stat].values : R.byStage[ev.stage][rl.stat];
            // M11（T-1103）：V4 のずらし（スピンの前の能力のランク）→ V6 のベンチ入りの半分
            const S = R.rankShift;
            const j = Math.max(0, Math.min(table.length - 1, i2 + (rl.before >= S.upFrom ? 1 : rl.before <= S.downTo ? -1 : 0)));
            const want = ev.role === 'bench' ? table[j].replace(/^\d+/, (x) => String(Math.floor(Number(x) / 2))) : table[j];
            assert.equal(line.value, want);
            if (ev.stage === 'elementary' && rl.stat === 'eye') assert.ok(num(line.value) <= 20);
            n++;
          }
        }
      }
      state = r.state;
    }
  }
  assert.ok(n > 500, String(n));
});

// ===========================================================================
// 乱数の並びと state（M9 の受け入れ 3a91704 のエンジンと同じ）
// ===========================================================================

// 3a91704 のエンジン（826f797 と同じ）で rngDigest(Dopa, Dopa.config) を回した値（T-1001 の作業で測った）
const M9_DIGEST = { hash: '0e42e0c7fc32468ed2fb2f17f56d18d671a3bde58c6005f6e2a60b70865a3fb1', steps: 4960, plays: 160 };

test('同じ seed で state と乱数の並び（各 step の events と rng、最後の state）が M9 の受け入れ（3a91704）のエンジンと同じ', () => {
  // M11（T-1103、V7）で学校の名前と進学先の呼び名が変わったので、M10 の値に戻した config で比べる（乱数の並びは同じ）
  // M14（T-1403、D-149 (3)）：M14 で変える値を M13 の値に戻した config で比べる
  deq(rngDigest(Dopa, withM13Values(withM10Names(C))), M9_DIGEST);
});
