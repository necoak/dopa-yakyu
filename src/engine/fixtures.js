// 画面を直接開くときの仮の状態（T-108）。Dopa.core.fixtures（公開名 Dopa.fixtures は public.js でつなぐ）
//
// docs/api.md 12節。newGame({ seed, now: 0 }) から Dopa.sim.autoAction（smart、通常モード）で目的の局面まで進める。
// 選手は名前 config.sim.autoPlayerName、守備位置は config.player.positions のキーの seed % 個数 番目、チームメイトなし。
// 同じ seed なら毎回同じ状態になる
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  const MAX_STEPS = 500; // 無限ループよけ（ゲームの数値ではない）

  function cfg(config) {
    return config || Dopa.config;
  }

  function autoOpts(C) {
    return { policy: 'smart', mode: Object.keys(C.modes)[0] };
  }

  // 見本の SavedPlayer。sim.playOne を seed, seed + 1, … で回す（作成日時は 1, 2, … でずらす）。
  // 名前は config.sim.sampleNames を (seed + i) 番目から順に使う（D-032：架空の名前でばらけさせる。T-109）
  function samplePlayers(seed, count, config) {
    const C = cfg(config);
    const base = seedOf(seed);
    const names = C.sim.sampleNames;
    const out = [];
    for (let i = 0; i < count; i++) {
      const name = names[(base + i) % names.length];
      const r = core.sim.playOne(Object.assign({ seed: base + i, now: i + 1, name }, autoOpts(C)), C);
      out.push(r.saved);
    }
    return out;
  }

  function seedOf(seed) {
    return seed === null || seed === undefined ? 1 : core.rng.normalizeSeed(seed);
  }

  // until(state) が true になるか、結果まで進める。戻り値 { state, events }（events は最後の step のもの）
  function advance(state, until, C) {
    let s = state;
    let events = [];
    for (let i = 0; !until(s) && s.phase !== 'result'; i++) {
      if (i >= MAX_STEPS) throw new Error('見本の局面に届きません');
      const r = core.game.step(s, core.sim.autoAction(s, autoOpts(C), C), C);
      s = r.state;
      events = r.events;
    }
    return { state: s, events };
  }

  const none = () => ({ state: null, events: [], players: [] });

  // docs/api.md 12節 forScreen。戻り値 { state, events, players }
  function forScreen(screenId, seed, config) {
    const C = cfg(config);
    const sd = seedOf(seed);
    const start = core.game.newGame({ seed: sd, now: 0 }, C).state;
    const phaseIs = (p) => (s) => s.phase === p;
    let r;
    switch (screenId) {
      case 'mode':
        return { state: start, events: [], players: [] };
      case 'create':
      case 'school':
      case 'tournament':
      case 'draft':
      case 'result':
        r = advance(start, phaseIs(screenId), C);
        return { state: r.state, events: r.events, players: [] };
      case 'teammates':
        r = advance(start, phaseIs('teammates'), C);
        return { state: r.state, events: r.events, players: samplePlayers(sd, C.sim.fixtureSampleCount, C) };
      case 'regular': {
        // 高校の進学先選びで強豪（なければ普通）を選んだ直後。どちらもレギュラーが確定しないので regularCheck に本当の判定が出る
        r = advance(start, (s) => s.phase === 'school' && s.pending.stage === 'high', C);
        if (r.state.phase !== 'school') return { state: r.state, events: r.events, players: [] };
        const types = r.state.pending.offers.map((o) => o.school.type);
        const index = types.includes('elite') ? types.indexOf('elite') : types.indexOf(C.schools.alwaysOffered);
        const after = core.game.step(r.state, { type: 'chooseSchool', index }, C);
        return { state: after.state, events: after.events, players: [] };
      }
      case 'play':
        // 2回目のスピンを待つ状態（events は1回目のスピンの結果と2年目の年の始め）
        r = advance(start, (s) => s.phase === 'spin' && s.career !== null && s.career.spin === 2, C);
        return { state: r.state, events: r.events, players: [] };
      case 'roster':
        return { state: null, events: [], players: samplePlayers(sd, C.sim.fixtureSampleCount, C) };
      default:
        return none();
    }
  }

  core.fixtures = { forScreen, samplePlayers };
})(globalThis.Dopa);
