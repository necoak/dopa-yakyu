'use strict';
// T-921（M9 の追加）：PO の決定 D-084 (1)・(3) のエンジンの部分（乱数は引かず、バランスに影響しない）
// docs/api.md 8節（spin の multInfo.growthTypeRevealed、regularCheck の roleChances）、
//   10節（growthBreakdown の各行の hidden）
// - 成長型が分かる前（小学・中学）の spin は multInfo.growthTypeRevealed: false、高校以降は true
// - growthBreakdown の hidden は成長型の行だけ・分かる前だけ。伏せた年も数のある行の積が spin.mult と一致
// - regularCheck.roleChances は判定の前の engine.roleChances(スピンの前の総合, …) と同じ。regular は chance と同じ、和は1
// - 同じ seed で state と乱数の並びが T-918 のコミット（1e7f071）と同じ（helpers/rng-digest.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { rngDigest, withM10Names, withM13Values, playOptions, PLAYS } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const core = Dopa.core;
const E = Dopa.engine;
const V = Dopa.view;
const SIM = Dopa.sim;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' ' + a + ' / ' + b);

const EARLY_STAGES = ['elementary', 'junior'];

// 1プレイを最後まで進め、各 step で cb({ before, action, events, after }) を呼ぶ
function play(opts, cb, config) {
  let state = E.newGame({ seed: opts.seed, now: 0, teammateBonus: opts.teammateBonus }, config).state;
  for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
    const action = SIM.autoAction(state, opts, config);
    const r = E.step(state, action, config);
    if (cb) cb({ before: state, action, events: r.events, after: r.state });
    state = r.state;
  }
  assert.equal(state.phase, 'result', 'seed ' + opts.seed);
  return state;
}

function plays(n, cb) {
  for (let i = 0; i < n; i++) {
    const opts = playOptions(i);
    play(opts, (x) => cb(x, opts));
  }
}

function product(rows) {
  return rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1);
}

// ---------------------------------------------------------------------------
// spin の multInfo.growthTypeRevealed（8節）
// ---------------------------------------------------------------------------

test('spin の multInfo.growthTypeRevealed：小学・中学は false、高校以降は true（growthTypeRevealed イベントの次の年から）', () => {
  const seen = { early: 0, late: 0, revealEvents: 0, firstAfterReveal: 0 };
  plays(60, ({ before, events }, opts) => {
    for (const e of events) {
      if (e.type === 'growthTypeRevealed') seen.revealEvents++;
      if (e.type !== 'spin') continue;
      const m = e.multInfo;
      assert.equal(typeof m.growthTypeRevealed, 'boolean');
      assert.equal(m.growthTypeRevealed, before.player.growthTypeRevealed, 'スピンした年の始めの値 seed ' + opts.seed);
      if (EARLY_STAGES.includes(e.stage)) {
        assert.equal(m.growthTypeRevealed, false, e.stage + ' ' + e.year);
        seen.early++;
      } else {
        assert.equal(m.growthTypeRevealed, true, e.stage + ' ' + e.year);
        seen.late++;
        if (e.stage === 'high' && e.year === 1) seen.firstAfterReveal++;
      }
    }
  });
  assert.ok(seen.early > 300 && seen.late > 300, JSON.stringify(seen));
  // 中学の終わりで必ず分かる（60人全員）。その次の年（高1）の spin は true
  assert.equal(seen.revealEvents, 60);
  assert.equal(seen.firstAfterReveal, 60);
});

test('spin の multInfo.growthTypeRevealed：中学3年の spin は false、同じ step で growthTypeRevealed が出て、次の spin から true', () => {
  for (let i = 0; i < 20; i++) {
    const opts = playOptions(i);
    const order = [];
    play(opts, ({ events }) => {
      for (const e of events) {
        if (e.type === 'spin') order.push(e.stage + ':' + e.multInfo.growthTypeRevealed);
        if (e.type === 'growthTypeRevealed') order.push('revealed');
      }
    });
    const k = order.indexOf('revealed');
    assert.ok(k > 0, 'seed ' + opts.seed);
    assert.equal(order[k - 1], 'junior:false');
    assert.equal(order[k + 1], 'high:true');
    assert.ok(order.slice(0, k).every((x) => x.endsWith(':false')));
    assert.ok(order.slice(k + 1).every((x) => x.endsWith(':true')));
  }
});

test('slot.spin：multInfo.growthTypeRevealed は player.growthTypeRevealed。値で乱数と伸びは変わらない', () => {
  const p = core.player.create({ name: 'テスト', position: 'first', mode: 'normal', id: 'ptest' }, core.rng.create(5)).player;
  const input = (revealed) => ({
    player: Object.assign({}, p, { growthTypeRevealed: revealed }),
    mode: 'normal',
    stage: 'junior',
    year: 2,
    zone: false,
    schoolMult: 1.1,
    teammateBonus: 0.09,
    schoolType: 'public',
    role: 'regular',
    luck: null,
  });
  const a = core.slot.spin(input(false), core.rng.create(21));
  const b = core.slot.spin(input(true), core.rng.create(21));
  assert.equal(a.events[0].multInfo.growthTypeRevealed, false);
  assert.equal(b.events[0].multInfo.growthTypeRevealed, true);
  deq(a.rng, b.rng);
  deq(a.player.stats, b.player.stats);
  deq(a.events[0].reels, b.events[0].reels);
  assert.equal(a.events[0].mult, b.events[0].mult);
  // 古い形の選手（項目がない）は false
  const old = Object.assign({}, p);
  delete old.growthTypeRevealed;
  const c = core.slot.spin(Object.assign(input(false), { player: old }), core.rng.create(21));
  assert.equal(c.events[0].multInfo.growthTypeRevealed, false);
});

// ---------------------------------------------------------------------------
// growthBreakdown の hidden（10節）
// ---------------------------------------------------------------------------

test('growthBreakdown の hidden：成長型の行だけ・分かる前だけ true。伏せた年も数のある行の積が spin.mult と 1e-9 以内で一致', () => {
  const seen = { hidden: 0, shown: 0, hiddenZone: 0, hiddenPlateauNote: 0 };
  plays(60, ({ events }) => {
    for (const e of events) {
      if (e.type !== 'spin') continue;
      const b = V.growthBreakdown(e);
      near(product(b.rows), e.mult, 1e-9, 'product');
      const revealed = e.multInfo.growthTypeRevealed;
      for (const r of b.rows) {
        assert.equal(typeof r.hidden, 'boolean');
        assert.equal(r.hidden, r.id === 'growthType' && !revealed, r.id + ' ' + e.stage);
      }
      const g = b.rows.find((r) => r.id === 'growthType');
      // 伏せても mult・text は内部の値のまま
      assert.equal(g.mult, e.multParts.growthType);
      assert.equal(g.text, '×' + Number(g.mult.toFixed(2)));
      if (g.hidden) {
        seen.hidden++;
        if (e.zone) seen.hiddenZone++;
        if (g.note) seen.hiddenPlateauNote++;
      } else seen.shown++;
    }
  });
  assert.ok(seen.hidden > 300 && seen.shown > 300 && seen.hiddenZone > 0, JSON.stringify(seen));
});

test('growthBreakdown の hidden：決まったイベントで、伏せた行も mult・text・note は内部の値（伸び悩みの note も残す）', () => {
  const ev = (over) =>
    Object.assign(
      {
        type: 'spin',
        stage: 'junior',
        year: 2,
        zone: true,
        mult: 1.1 * (0.8 - 0.1) * 1.09 * 1,
        multParts: { growthType: 0.8 - 0.1, school: 1.1, teammates: 1.09, mode: 1 },
        multInfo: {
          schoolType: 'public',
          role: 'regular',
          poorLuck: null,
          growthType: 'late',
          growthTypeBase: 0.8,
          growthTypeRevealed: false,
          plateau: -0.1,
          teammateBonus: 0.09,
          mode: 'normal',
          zone: true,
        },
      },
      over
    );
  const b = V.growthBreakdown(ev());
  deq(
    b.rows.map((r) => [r.id, r.hidden]),
    [
      ['school', false],
      ['growthType', true],
      ['mode', false],
      ['teammates', false],
      ['zone', false],
    ]
  );
  deq(b.rows[1], { id: 'growthType', label: '成長型', mult: 0.8 - 0.1, text: '×0.7', note: '伸び悩み −0.1', hidden: true });
  near(product(b.rows), ev().mult, 1e-12);
  // 分かっている年は伏せない
  const shown = V.growthBreakdown(ev({ multInfo: Object.assign({}, ev().multInfo, { growthTypeRevealed: true }) }));
  assert.ok(shown.rows.every((r) => r.hidden === false));
  deq(
    shown.rows.map((r) => [r.id, r.mult, r.text, r.note]),
    b.rows.map((r) => [r.id, r.mult, r.text, r.note]),
    'hidden のほかは同じ'
  );
  // T-918 の形（growthTypeRevealed がない）と、multInfo のない古いイベントは false
  const t918 = ev();
  delete t918.multInfo.growthTypeRevealed;
  assert.ok(V.growthBreakdown(t918).rows.every((r) => r.hidden === false));
  const old = { type: 'spin', zone: true, mult: 1.1 * 1.2, multParts: { growthType: 1.2, school: 1.1, teammates: 1, mode: 1 } };
  const ob = V.growthBreakdown(old);
  assert.equal(ob.rows.length, 5);
  assert.ok(ob.rows.every((r) => r.hidden === false));
  // 入力は変えない
  const e0 = ev();
  const before = json(e0);
  V.growthBreakdown(e0);
  deq(e0, before);
});

// ---------------------------------------------------------------------------
// regularCheck の roleChances（8節）
// ---------------------------------------------------------------------------

test('regularCheck の roleChances：engine.roleChances(スピンの前の総合, 学校, 段階) と同じ。regular は chance、和は1', () => {
  const seen = { checks: 0, guaranteed: 0, benchPositive: 0, elementary: 0, regularWon: 0, workHigh: 0 };
  plays(PLAYS, ({ events, after }, opts) => {
    for (const e of events) {
      if (e.type !== 'regularCheck') continue;
      seen.checks++;
      const rc = e.roleChances;
      deq(Object.keys(rc), ['regular', 'bench', 'out']);
      // この step の終わりはその年の spin の前（phase: 'spin'）。総合はスピンの前の値
      assert.equal(after.phase, 'spin');
      const overall = core.draft.overall(after.player.stats);
      // M15（D-168 (3)）：その学年・そのプレイのモードの値
      deq(rc, E.roleChances(overall, after.career.school.type, after.career.stage, undefined, { year: after.career.year, mode: after.mode }), 'seed ' + opts.seed);
      assert.equal(rc.regular, e.chance);
      near(rc.regular + rc.bench + rc.out, 1, 1e-12, 'sum');
      for (const k of ['regular', 'bench', 'out']) assert.ok(rc[k] >= 0 && rc[k] <= 1, k + ' ' + rc[k]);
      if (e.guaranteed) {
        deq(rc, { regular: 1, bench: 0, out: 0 });
        seen.guaranteed++;
      } else if (e.benchChance !== null) {
        // レギュラーを外れたときのベンチ入りの確率と矛盾しない
        near(rc.bench, (1 - e.chance) * e.benchChance, 1e-12, 'bench');
      }
      if (e.success && !e.guaranteed) seen.regularWon++;
      if (rc.bench > 0) seen.benchPositive++;
      if (after.career.stage === 'elementary') seen.elementary++;
      if (after.career.stage === 'workHigh') seen.workHigh++;
    }
  });
  for (const k of Object.keys(seen)) assert.ok(seen[k] > 0, k + ' ' + JSON.stringify(seen));
  assert.ok(seen.checks > 500, JSON.stringify(seen));
});

test('regularCheck の roleChances：レギュラーを取った年（benchChance が null）も「ベンチ入り以上」を出せる値がある', () => {
  let n = 0;
  plays(60, ({ events }) => {
    for (const e of events) {
      if (e.type !== 'regularCheck' || e.guaranteed || !e.success) continue;
      assert.equal(e.benchChance, null);
      assert.ok(e.roleChances.regular + e.roleChances.bench <= 1 + 1e-12);
      assert.ok(e.roleChances.regular + e.roleChances.bench >= e.roleChances.regular);
      n++;
    }
  });
  assert.ok(n > 30, String(n));
});

// ---------------------------------------------------------------------------
// 乱数と state が T-918 と同じ
// ---------------------------------------------------------------------------

// T-918 のコミット（1e7f071）のエンジンで rngDigest を回した値（T-921 の作業で測った）。
// 比べる config は 1e7f071 の config（高卒社会人の23歳の指名ライン 88）に固定する（T-916 で 86 にしても比べられるよう）
const T918_DIGEST = { hash: '8b4ee1f1228aad95ad4f6fffca9bd73621b139d4e783766385911d3f65450972', steps: 4960, plays: 160 };

function t918Config() {
  // M11（T-1103、V7）で変わった学校の名前と進学先の呼び名も M10 の値に戻す（乱数の並びは同じ）
  // M14（T-1403、D-149 (3)）：M14 で変える値も M13 の値に戻す
  const c = withM13Values(withM10Names(C));
  c.draft.linesByAge.workHigh[23] = 88;
  return c;
}

test('同じ seed で state と乱数の並び（各 step の events と rng、最後の state）が T-918 のコミットと同じ（T-921 の項目を除く）', () => {
  deq(rngDigest(Dopa, t918Config()), T918_DIGEST);
});

test('同じ seed なら同じ結果（T-921 の項目を含めて2回が同じ）', () => {
  for (let i = 0; i < 6; i++) {
    const opts = playOptions(i);
    const a = [];
    const b = [];
    play(opts, ({ events, after }) => a.push(json({ events, rng: after.rng })));
    play(opts, ({ events, after }) => b.push(json({ events, rng: after.rng })));
    deq(a, b);
  }
});
