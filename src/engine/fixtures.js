// 画面を直接開くときの仮の状態（T-108）。Dopa.core.fixtures（公開名 Dopa.fixtures は public.js でつなぐ）
//
// docs/api.md 12節。newGame({ seed, now: 0 }) から Dopa.sim.autoAction（smart、通常モード）で目的の局面まで進める。
// 選手は名前 config.sim.autoPlayerName、守備位置は config.player.positions のキーの seed % 個数 番目、チームメイトなし。
// 同じ seed なら毎回同じ状態になる
//
// M6（D-053・D-054）：smart の autoAction は「指名なら入団、指名漏れなら進む」。社会人で指名されなかったら引退で
// 終わる（保存しない）ので、result の仮の状態と見本の選手（samplePlayers）は、入団で終わった seed だけを使う。
// 引退で終わったら seed を1つずつずらして探す（最大 config.sim.fixtureSearchMax 回）
// M14（X2・X3。docs/api.md 18.7）：rosterFull（入団で終わった state と、上限ちょうどの名鑑）。引き直したあとの抽選の結果は
// forScreen('teammates') の state に step(state, { type: 'reroll' }) を送って作る（見本の口は足さない）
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

  // 見本の SavedPlayer。sim.playOne を seed, seed + 1, … で回し、入団で終わった選手だけを集める（引退した seed は飛ばす）。
  // j 人目（集めた順、0始まり）の名前は config.sim.sampleNames の (seed + j) 番目、作成日時は j + 1
  // （D-032：架空の名前でばらけさせる。T-109）。count 人そろうまで、最大 count × fixtureSearchMax 個の seed を回す
  function samplePlayers(seed, count, config) {
    const C = cfg(config);
    const base = seedOf(seed);
    const names = C.sim.sampleNames;
    const out = [];
    const limit = count * C.sim.fixtureSearchMax;
    for (let i = 0; out.length < count && i < limit; i++) {
      const name = names[(base + out.length) % names.length];
      const r = core.sim.playOne(Object.assign({ seed: base + i, now: out.length + 1, name }, autoOpts(C)), C);
      if (r.saved) out.push(r.saved);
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

  // 入団で終わった結果の状態（docs/api.md 12節 result）。seed で引退したら seed + 1, … と探す
  // （最大 sim.fixtureSearchMax 回。見つからなければ最後の状態）。戻り値 { state, events }
  function joinedResult(seed, C) {
    let r = null;
    for (let i = 0; i < C.sim.fixtureSearchMax; i++) {
      const start = core.game.newGame({ seed: seed + i, now: 0 }, C).state;
      r = advance(start, (s) => s.phase === 'result', C);
      if (r.state.result) break;
    }
    return r;
  }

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
        r = advance(start, phaseIs(screenId), C);
        return { state: r.state, events: r.events, players: [] };
      case 'result':
        return Object.assign(joinedResult(sd, C), { players: [] });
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
      case 'rosterFull':
        // M14（X2、D-153。docs/api.md 18.7）：result と同じ入団で終わった状態と、上限ちょうど（save.maxPlayers 人）の名鑑
        return Object.assign(joinedResult(sd, C), { players: samplePlayers(sd, C.save.maxPlayers, C) });
      default:
        return none();
    }
  }

  core.fixtures = { forScreen, samplePlayers };
})(globalThis.Dopa);
