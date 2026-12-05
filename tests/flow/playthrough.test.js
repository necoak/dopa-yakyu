'use strict';
// 通しプレイの自動テスト（T-108 の検証で作り始めた。T-304 の前段で、回数はここでは数百〜千回台）。
// エンジンをランダムな操作で最後まで遊ばせ、各 step で次を確かめる（helpers.js）：
//   例外が出ない / 能力が 0〜モードの上限で NaN なし / phase と pending の対応 / events の並び（api.md 7節）
//   特殊能力が5つ以下で重複なく、増減が events と合う / 年表とスピン数 / ルートの種類 / 大会の結果が経歴と合う
//   SavedPlayer が Dopa.save で往復して同じ / 入力の state を書き換えない / 同じ入力なら同じ結果
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, assertResult, makeRand, json } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const MODES = Object.keys(C.modes);

// 「違う種類の選手を作ったことがある」チームメイトの候補（通しプレイで作る）
function teammatePool(count) {
  const pool = [];
  for (let i = 0; i < count; i++) {
    const mode = MODES[i % MODES.length];
    pool.push(playThrough(Dopa, { seed: 90000 + i, mode, kind: 'any', policy: 'smart' }).state.result);
  }
  return pool;
}

function summarize(runs) {
  const out = {};
  for (const { mode, route, drafted } of runs) {
    const k = mode + ':' + route + (drafted ? '+' : '-');
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

test('通しプレイ：3モード × 投手・野手 × smart・random（チームメイトなし）', () => {
  const runs = [];
  let seed = 1;
  for (const mode of MODES) {
    for (const kind of ['batter', 'pitcher']) {
      for (const policy of ['smart', 'random']) {
        for (let i = 0; i < 40; i++, seed++) {
          const r = playThrough(Dopa, { seed, mode, kind, policy });
          const route = assertResult(Dopa, r.state, mode, r.log);
          assert.equal(r.state.player.kind, kind);
          runs.push({ mode, route, drafted: r.state.result.drafted });
        }
      }
    }
  }
  assert.equal(runs.length, 480);
  // 4つのルートすべてが現れる（通常モード）。超接待はほとんど高卒、通常はほとんど指名されない道に偏る
  const s = summarize(runs);
  const has = (m, route) => Object.keys(s).filter((k) => k.startsWith(m + ':' + route)).reduce((a, k) => a + s[k], 0);
  for (const route of ['high', 'university', 'workHigh', 'workUniv']) assert.ok(has('normal', route) > 0, '通常モードで ' + route + ' が出ない: ' + JSON.stringify(s));
  assert.ok(has('veryEasy', 'high') > has('normal', 'high'), '超接待のほうが高卒が多い: ' + JSON.stringify(s));
});

test('通しプレイ：チームメイトを0〜3人連れていく（接待・超接待で作った選手も含む）', () => {
  const pool = teammatePool(9);
  const rand = makeRand(4242);
  let inherited = 0;
  for (let i = 0; i < 150; i++) {
    const n = rand.int(0, 3);
    const mates = [];
    for (let k = 0; k < n; k++) mates.push(rand.pick(pool));
    const mode = MODES[i % 3];
    const r = playThrough(Dopa, { seed: 5000 + i, mode, kind: 'any', policy: i % 2 ? 'smart' : 'random', teammates: json(mates) });
    assertResult(Dopa, r.state, mode, r.log);
    assert.equal(r.state.teammates.length, n);
    assert.equal(r.state.result.teammates.length, n);
    // 1人から受け継ぐのは1つまで。受け継いだものは本人の特殊能力に入っている
    for (const t of r.state.teammates) {
      if (t.inherited !== null) {
        inherited++;
        assert.ok(r.state.player.abilities.some((a) => a.id === t.inherited && a.source === 'inherit' && a.from.id === t.id));
      }
    }
    assert.equal(r.state.player.abilities.filter((a) => a.source === 'inherit').length, r.state.teammates.filter((t) => t.inherited !== null).length);
  }
  assert.ok(inherited > 0, '継承が1回も起きなかった');
});

test('同じシードと同じ操作なら同じ結果（最後の state まで一致）', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const mode = MODES[seed % 3];
    const a = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'random' });
    const b = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'random' });
    assert.equal(JSON.stringify(a.state), JSON.stringify(b.state));
    assert.equal(JSON.stringify(a.log), JSON.stringify(b.log));
  }
});

test('途中の state を JSON で写して続けても、続きは同じ結果（どの局面からでも）', () => {
  const E = Dopa.engine;
  for (let seed = 1; seed <= 24; seed++) {
    const mode = MODES[seed % 3];
    // 通しで進めて、全 step の state を残す
    const states = [];
    const actions = [];
    const r0 = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', onStep: (st, a) => { states.push(st); actions.push(a); } });
    // どの途中 state から続けても、同じ最後の state になる
    for (let cut = 0; cut < states.length - 1; cut += 3) {
      let s = JSON.parse(JSON.stringify(states[cut]));
      for (let i = cut + 1; i < actions.length; i++) s = E.step(s, JSON.parse(JSON.stringify(actions[i]))).state;
      assert.equal(JSON.stringify(s), JSON.stringify(r0.state), 'seed ' + seed + ' の ' + cut + ' 番目から続けると違う');
    }
  }
});

test('深く凍結した state でも step が動き、書き換えない', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const mode = MODES[seed % 3];
    playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', freeze: true });
  }
});

test('正しくない行動は例外（BAD_PHASE / BAD_ACTION）で、state は変わらない（全局面で）', () => {
  const E = Dopa.engine;
  const pool = teammatePool(4);
  const bads = (state) => {
    const t = state.pending ? state.pending.type : null;
    const all = [
      { type: 'chooseMode', mode: 'normal' },
      { type: 'createPlayer', name: 'ドパ', position: 'short' },
      { type: 'chooseTeammates', teammates: [] },
      { type: 'chooseSchool', index: 0 },
      { type: 'spin' },
      { type: 'playTournament' },
      { type: 'draft' },
    ].filter((a) => a.type !== t);
    return { wrongType: all, nonsense: [null, undefined, 5, 'spin', {}, { type: 1 }, { type: 'nope' }, [], { type: '__proto__' }, { type: 'constructor' }, { type: 'toString' }] };
  };
  const code = (fn) => { try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; } return null; };
  for (let seed = 1; seed <= 12; seed++) {
    let s = E.newGame({ seed: seed, now: 5 }).state;
    const mode = MODES[seed % 3];
    for (let i = 0; i < 100 && s.phase !== 'result'; i++) {
      const before = JSON.stringify(s);
      const b = bads(s);
      for (const a of b.wrongType) assert.equal(code(() => E.step(s, a)), 'BAD_PHASE', JSON.stringify(a) + ' in ' + s.phase);
      for (const a of b.nonsense) {
        const c = code(() => E.step(s, a));
        assert.ok(c === 'BAD_PHASE' || c === 'BAD_ACTION', 'nonsense ' + JSON.stringify(a) + ' → ' + c);
      }
      // 中身の誤り
      const t = s.pending.type;
      const insideBad = {
        chooseMode: [{ type: 'chooseMode', mode: 'hard' }, { type: 'chooseMode' }, { type: 'chooseMode', mode: 'toString' }],
        createPlayer: [
          { type: 'createPlayer', name: '', position: 'short' }, { type: 'createPlayer', name: '   ', position: 'short' },
          { type: 'createPlayer', name: '123456789', position: 'short' }, { type: 'createPlayer', name: 'ドパ', position: 'nope' },
          { type: 'createPlayer', name: 'ドパ' }, { type: 'createPlayer', position: 'short' }, { type: 'createPlayer', name: 5, position: 'short' },
          { type: 'createPlayer', name: 'ドパ', position: 'constructor' },
        ],
        chooseTeammates: [
          { type: 'chooseTeammates', teammates: pool.concat(pool) }, { type: 'chooseTeammates', teammates: 'x' }, { type: 'chooseTeammates' },
          { type: 'chooseTeammates', teammates: [{ id: 'p1' }] }, { type: 'chooseTeammates', teammates: [null] },
          { type: 'chooseTeammates', teammates: [pool[0], pool[1], pool[2], pool[3]] },
        ],
        chooseSchool: [
          { type: 'chooseSchool', index: -1 }, { type: 'chooseSchool', index: 3 }, { type: 'chooseSchool', index: 0.5 },
          { type: 'chooseSchool', index: '0' }, { type: 'chooseSchool' }, { type: 'chooseSchool', index: NaN }, { type: 'chooseSchool', index: Infinity },
        ],
        spin: [], playTournament: [], draft: [],
      }[t];
      for (const a of insideBad) {
        assert.equal(code(() => E.step(s, a)), 'BAD_ACTION', JSON.stringify(a).slice(0, 80));
      }
      assert.equal(JSON.stringify(s), before, 'state が変わった');
      const action = Dopa.sim.autoAction(s, { policy: 'smart', mode });
      s = E.step(s, action).state;
    }
    // 結果の state（pending なし）へは何を渡しても BAD_PHASE
    assert.equal(s.phase, 'result');
    for (const a of [{ type: 'spin' }, { type: 'draft' }, null, { type: 'chooseMode', mode: 'normal' }]) {
      assert.equal(code(() => E.step(s, a)), 'BAD_PHASE');
    }
  }
});

test('公開名：Dopa.engine・view・save・fixtures・sim。kind は real', () => {
  assert.equal(Dopa.engine.kind, 'real');
  for (const k of ['newGame', 'step', 'validateName', 'teammateEval', 'teammateBonusTotal', 'regularChance', 'scoutBreakdown', 'draftChance', 'toSavedPlayer']) {
    assert.equal(typeof Dopa.engine[k], 'function', 'engine.' + k);
  }
  for (const k of ['statValue', 'rank', 'overall', 'overallRank', 'velocityKmh', 'gradeLabel', 'abilityLabel', 'abilityKind', 'routeLabel', 'draftRankLabel', 'sortPlayers']) {
    assert.equal(typeof Dopa.view[k], 'function', 'view.' + k);
  }
  for (const k of ['emptyStore', 'parse', 'serialize', 'addPlayer', 'removePlayer', 'findPlayer']) assert.equal(typeof Dopa.save[k], 'function', 'save.' + k);
  for (const k of ['forScreen', 'samplePlayers']) assert.equal(typeof Dopa.fixtures[k], 'function', 'fixtures.' + k);
  for (const k of ['autoAction', 'playOne', 'run', 'overview']) assert.equal(typeof Dopa.sim[k], 'function', 'sim.' + k);
});

test('ドパゾーン：段階の最終年にゾーン中なら、次の段階の1年目は continue か end（PO の暫定決定：段階をまたいで続く）', () => {
  let crossed = 0;
  let continued = 0;
  for (let seed = 1; seed <= 300; seed++) {
    let prev = null;
    playThrough(Dopa, {
      seed, mode: 'veryEasy', kind: 'any', policy: 'smart',
      onStep: (after, action, events) => {
        if (action.type === 'chooseSchool' && prev && prev.career.zoneYears > 0) {
          crossed++;
          const z = events.filter((e) => e.type === 'zone');
          assert.ok(z.length >= 1, '前の段階の最終年にゾーン中だったのに、次の段階の1年目に zone がない');
          assert.ok(z[0].status === 'continue' || z[0].status === 'end', 'ゾーン中からの zone は continue か end: ' + z[0].status);
          assert.equal(z[0].status === 'continue', after.career.zoneYears > 0 || z.length > 1);
          if (z[0].status === 'continue') {
            continued++;
            assert.equal(z[0].years, prev.career.zoneYears + 1);
          }
        }
        prev = after;
      },
    });
  }
  assert.ok(crossed > 20, '段階をまたぐゾーンの例が少ない: ' + crossed);
  assert.ok(continued > 3, '段階をまたいで続いた例がない: ' + continued);
});

test('乱数を引く順番：段階の終わり（大会 → 節目 → 次の進学先）。game.js の冒頭の決まりどおり', () => {
  // 中学の最終年の大会で、core の部品を同じ順に呼んで、state の乱数・進学先と一致するか確かめる
  const core = Dopa.core;
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const mode = MODES[seed % 3];
    let prev = null;
    playThrough(Dopa, {
      seed, mode, kind: 'any', policy: 'smart',
      onStep: (after, action) => {
        if (action.type === 'playTournament' && after.phase === 'school' && prev.career.stage === 'junior') {
          const c = prev.career;
          const rec = c.stages[c.stages.length - 1];
          const t = core.tournament.play({ player: prev.player, mode, stage: c.stage, year: c.year, schoolType: c.school.type, teammateBonus: prev.teammateBonus, bestTier: rec.bestTier }, prev.rng, C);
          const m = core.milestone.run({ player: t.player, stage: c.stage, year: c.year, schoolType: c.school.type, inherit: core.teammates.inheritHook(prev.teammates, c.stage, c.year) }, t.rng, C);
          const g = core.milestone.revealGrowthType(m.player, c.stage, C);
          const offers = core.school.rollOffers({ stage: 'high', overall: core.draft.overall(g.player.stats) }, m.rng, C);
          assert.equal(JSON.stringify(after.rng), JSON.stringify(offers.rng), 'seed ' + seed + ' の乱数の状態');
          assert.equal(JSON.stringify(after.pending.offers), JSON.stringify(offers.offers));
          assert.equal(JSON.stringify(after.player), JSON.stringify(g.player));
          checked++;
        }
        prev = after;
      },
    });
  }
  assert.equal(checked, 60);
});

test('Dopa.engine.scoutBreakdown・draftChance：ドラフト会議の前の値が、draft イベントの中身と一致する。途中の局面でも例外なし', () => {
  const E = Dopa.engine;
  let drafts = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const mode = MODES[seed % 3];
    let prev = null;
    playThrough(Dopa, {
      seed, mode, kind: 'any', policy: 'smart',
      onStep: (after, action, events) => {
        if (after.career) {
          // どの局面でも計算できて、有限の数
          const b = E.scoutBreakdown(after);
          for (const k of ['average', 'top2', 'base', 'tournament', 'school', 'abilities', 'total']) assert.ok(Number.isFinite(b[k]), k);
        }
        if (action.type === 'draft') {
          const d = events.find((e) => e.type === 'draft');
          const b = E.scoutBreakdown(prev);
          assert.equal(JSON.stringify(b), JSON.stringify(d.scout), 'ドラフト前の scoutBreakdown と draft イベントの scout');
          assert.equal(E.draftChance(b.total, d.kind, mode), d.chance);
          drafts++;
        }
        prev = after;
      },
    });
  }
  assert.ok(drafts >= 120);
});
