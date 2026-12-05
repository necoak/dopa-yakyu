// 自動プレイ（T-108。run と overview の集計の作り込みと tools/sim.mjs は T-109）。Dopa.core.sim
//
// docs/api.md 14節（Dopa.sim）、12節（fixtures が smart の autoAction で進める）
// 企画書：バランス設計 ＞ 試算の前提（進学先の選び方）
//
// autoAction(state, opts, config)：いまの pending に対する行動を返す（state は書き換えない、乱数も進めない）
//   opts：{ policy: 'smart' | 'random', mode, teammates, forcedSchools, name, position }
//   - chooseMode：opts.mode（既定 normal）
//   - createPlayer：名前 opts.name（既定 config.sim.autoPlayerName）、守備位置 opts.position
//     （既定は pending.positions の seed % 個数 番目。docs/api.md 12節）
//   - chooseTeammates：opts.teammates（既定は空）
//   - chooseSchool：forcedSchools[stage] が候補にあればそれ。なければ
//     smart：総合 − その段階のレギュラーの基準 で config.sim.schoolChoice のしきい値と好みの順に選ぶ（参照シミュレーションの choose）
//     random：候補から等確率（乱数は state.seed と state.rng から作った別の乱数。state の乱数は進めない）
//   - そのほか：{ type: pending.type }
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  // 1プレイの行動の数の上限（無限ループよけ。ゲームの数値ではない。1プレイは多くても40回ほど）
  const MAX_STEPS = 500;

  function cfg(config) {
    return config || Dopa.config;
  }

  function chooseSmart(state, C) {
    const pending = state.pending;
    const types = pending.offers.map((o) => o.school.type);
    const sc = C.sim.schoolChoice;
    const diff = core.draft.overall(state.player.stats) - C.schools.regularBase[pending.stage];
    const t = sc.thresholds;
    const want = diff >= t.elite ? 'elite' : diff >= t.rising ? 'rising' : diff >= t.public ? 'public' : 'poor';
    for (const type of sc.preference[want]) {
      const i = types.indexOf(type);
      if (i >= 0) return i;
    }
    return 0;
  }

  function chooseRandom(state) {
    // state の乱数とは別の流れ（seed と今の乱数の状態から作る）。state.rng は進めない
    const r = core.rng.stream(core.rng.create((state.seed ^ state.rng.b) >>> 0));
    return r.int(0, state.pending.offers.length - 1);
  }

  function autoAction(state, opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const pending = state && state.pending;
    if (!pending) return null;
    switch (pending.type) {
      case 'chooseMode':
        return { type: 'chooseMode', mode: o.mode || pending.modes[0] };
      case 'createPlayer':
        return {
          type: 'createPlayer',
          name: o.name || C.sim.autoPlayerName,
          position: o.position || pending.positions[state.seed % pending.positions.length],
        };
      case 'chooseTeammates':
        return { type: 'chooseTeammates', teammates: (o.teammates || []).slice() };
      case 'chooseSchool': {
        const forced = o.forcedSchools && o.forcedSchools[pending.stage];
        const types = pending.offers.map((x) => x.school.type);
        if (forced && types.includes(forced)) return { type: 'chooseSchool', index: types.indexOf(forced) };
        const index = o.policy === 'random' ? chooseRandom(state) : chooseSmart(state, C);
        return { type: 'chooseSchool', index };
      }
      default:
        return { type: pending.type };
    }
  }

  // newGame から autoAction で最後まで進める。戻り値 { state, saved }
  // opts：{ seed, now, id, teammateBonus } と autoAction の opts
  function playOne(opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const g = core.game;
    // newGame の state は新しく作ったものなので、写さずにその場で進めてよい
    const s = g.newGame({ seed: o.seed, now: o.now || 0, id: o.id, teammateBonus: o.teammateBonus }, C).state;
    for (let i = 0; s.phase !== 'result'; i++) {
      if (i >= MAX_STEPS) throw new Error('自動プレイが終わりません（seed ' + o.seed + '）');
      g.apply(s, autoAction(s, o, C), C);
    }
    return { state: s, saved: s.result };
  }

  // 分位点（参照シミュレーションの pct と同じ：並べた配列の min(n−1, floor(q × n)) 番目）
  function quantile(sorted, q) {
    if (sorted.length === 0) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  }

  const ROUTE_KEYS = ['high', 'university', 'workHigh', 'workUniv', 'undrafted'];

  // docs/api.md 14節 SimReport（集計は最小限。不変条件の集計 extra は T-109 で足す）
  function run(opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const n = o.n || C.sim.browser.defaultN;
    const seed = o.seed === undefined || o.seed === null ? 1 : o.seed;
    const mode = o.mode || Object.keys(C.modes)[0];
    const teammateBonus = o.teammateBonus || 0;
    const routes = {};
    for (const k of ROUTE_KEYS) routes[k] = { count: 0, rate: 0, meanOverall: 0, meanEval: 0 };
    const finals = [];
    let drafted = 0;
    for (let i = 0; i < n; i++) {
      const saved = playOne(
        { seed: seed + i, mode, teammateBonus, policy: o.policy || 'smart', forcedSchools: o.forcedSchools },
        C
      ).saved;
      const r = routes[saved.drafted ? saved.route : 'undrafted'];
      r.count++;
      r.meanOverall += saved.overall;
      r.meanEval += core.teammates.evalOf(saved, C).score;
      if (saved.drafted) drafted++;
      finals.push(saved.overall);
    }
    for (const k of ROUTE_KEYS) {
      const r = routes[k];
      if (r.count > 0) {
        r.meanOverall /= r.count;
        r.meanEval /= r.count;
      }
      r.rate = r.count / n;
    }
    finals.sort((a, b) => a - b);
    const Q = C.sim.quantiles;
    return {
      n,
      mode,
      teammateBonus,
      seed,
      draftRate: drafted / n,
      routes,
      finalOverall: {
        mean: finals.reduce((a, b) => a + b, 0) / n,
        p50: quantile(finals, Q.p50),
        p99: quantile(finals, Q.p99),
        max: finals[finals.length - 1],
      },
      extra: {},
    };
  }

  // 3モード × チームメイトボーナス（config.sim.overviewTeammateBonuses）の行
  function overview(opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const rows = [];
    for (const mode of Object.keys(C.modes)) {
      for (const teammateBonus of C.sim.overviewTeammateBonuses) {
        rows.push(run({ n: o.n, seed: o.seed, mode, teammateBonus, policy: o.policy, forcedSchools: o.forcedSchools }, C));
      }
    }
    return { rows };
  }

  core.sim = { autoAction, playOne, run, overview, quantile };
})(globalThis.Dopa);
