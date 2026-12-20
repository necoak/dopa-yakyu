// 見本（?screen=X&preset=名前）を作るための場面さがし。T-205 の各画面の見本が使う。
// seed から順に1プレイを Dopa.sim.autoAction で自動に進め、条件に合う step を探す。
// 規則は持たない（エンジンの newGame・step と sim.autoAction を呼ぶだけ）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 見本の選手の名前（架空。D-032 で「ばらけさせる」）。seed で選ぶ
  var SAMPLE_NAMES = ['ドパ太郎', '速水ハヤテ', '大空ツバサ', '星野カケル', '風間リク', '白波ミナト', '雷堂ジン', '桜庭ヒナタ', '黒鉄ガイ', '朝日ノボル'];
  var SEARCH_SEEDS = 300;
  var STEP_GUARD = 200;

  ui.sampleName = function (seed) {
    // ?name=long なら自分の選手は8文字の見本の名前（M10、T-1002）
    if (ui.longNames()) return ui.autoName();
    var n = Math.abs(Number(seed) || 0) % SAMPLE_NAMES.length;
    return SAMPLE_NAMES[n];
  };

  function seedOf(params) {
    return params && params.seed !== null && params.seed !== undefined ? params.seed : 1;
  }

  // opts:
  //   play     autoAction の opts（既定 { policy: 'smart', mode: 'normal' }）。teammatesFor(seed) で連れていく選手を決めてもよい
  //   position 守備位置を固定する
  //   match(prev, r, action)  true で採用（prev は step の前の state、r は step の戻り値）
  //   override(state, action) 自動の行動を差し替える（ドラフトのあとに拒否する見本など）。返した行動を使う（null ならそのまま）
  //   seeds    何人分さがすか
  // 見つかれば { prev, state, events, action, seed }、なければ null
  ui.findScene = function (params, opts) {
    var start = seedOf(params);
    var seeds = opts.seeds || SEARCH_SEEDS;
    for (var i = 0; i < seeds; i++) {
      var seed = start + i;
      var play = {};
      var base = opts.play || { policy: 'smart', mode: 'normal' };
      Object.keys(base).forEach(function (k) { play[k] = base[k]; });
      if (!play.policy) play.policy = 'smart';
      if (opts.teammatesFor) play.teammates = opts.teammatesFor(seed);
      play.name = ui.sampleName(seed);
      var state = Dopa.engine.newGame({ seed: seed, now: 0 }).state;
      for (var g = 0; g < STEP_GUARD && state.phase !== 'result'; g++) {
        var action = Dopa.sim.autoAction(state, play);
        if (action.type === 'createPlayer' && opts.position) action.position = opts.position;
        if (opts.override) action = opts.override(state, action) || action;
        var r = Dopa.engine.step(state, action);
        if (opts.match(state, r, action)) return { prev: state, state: r.state, events: r.events, action: action, seed: seed };
        state = r.state;
      }
    }
    return null;
  };

  // 見つけた場面を遊んでいる1プレイにする（html[data-preset-seed] に seed を書く）
  ui.useScene = function (scene) {
    if (!scene) return false;
    ui.game = { state: scene.state, events: scene.events };
    document.documentElement.setAttribute('data-preset-seed', String(scene.seed));
    return true;
  };

  // ---- M14（X5）の見本の場面：限界突破と SS（T-1413） ----
  // 突破はレギュラーで大会の上位を取った通常モードの選手にだけ起きる（エンジンの決まり）ので、強豪に進み、
  // 見本の名鑑のいちばん強い通常モードの3人を連れていく1プレイで探す（選び方は見本の都合。規則ではない）
  var ELITE_ALL = { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' };
  var MATE_POOL = 10;
  var mates = null;
  ui.strongMates = function () {
    if (!mates) {
      mates = ui.fixtures.samplePlayers(1, MATE_POOL)
        .filter(function (p) { return p.mode === 'normal'; })
        .sort(function (a, b) { return b.overall - a.overall; })
        .slice(0, Dopa.config.teammates.maxCount);
    }
    return mates;
  };
  ui.strongPlay = function () {
    return { policy: 'smart', mode: 'normal', forcedSchools: ELITE_ALL, teammates: ui.strongMates() };
  };

  // 大会で限界突破が起きた step（breakthrough のイベントのある playTournament）。{ prev, state, events, action, seed } か null
  ui.breakthroughScene = function (params) {
    return ui.findScene(params, {
      play: ui.strongPlay(),
      match: function (prev, r, action) {
        return action.type === 'playTournament' && !!ui.findEvent(r.events, 'breakthrough');
      },
    });
  };

  function hasSS(stats) {
    return Object.keys(stats).some(function (k) { return Dopa.view.rank(stats[k]) === 'SS'; });
  }

  // 能力に SS（100超え）のある入団で終わった1プレイ（結果カードの見本）。{ prev, state, events, action, seed } か null
  ui.ssResultScene = function (params) {
    return ui.findScene(params, {
      play: ui.strongPlay(),
      match: function (prev, r) {
        return r.state.phase === 'result' && !!r.state.result && hasSS(r.state.result.stats);
      },
    });
  };

  // 名鑑・チームメイトの見本の SS の選手（SavedPlayer）。評価（総合＋伸びしろ）が SS になるのは通しプレイでは稀なので、
  // 上の入団の選手の能力を1ずつ上げて評価を SS に届かせる（見本の都合。上げる上限はモードの上限、もとから超えていれば
  // breakthrough.cap。総合と評価はエンジンの Dopa.view.overall・teammateEval）
  var SS_LIFT_MAX = 60;
  ui.ssPlayer = function (params) {
    var scene = ui.ssResultScene(params);
    if (!scene) return null;
    var C = Dopa.config;
    var p = JSON.parse(JSON.stringify(scene.state.result));
    var wall = C.modes[p.mode].statCap;
    var over = {};
    Object.keys(p.stats).forEach(function (k) { over[k] = p.stats[k] > wall; });
    for (var i = 0; i < SS_LIFT_MAX && Dopa.engine.teammateEval(p).rank !== 'SS'; i++) {
      Object.keys(p.stats).forEach(function (k) { p.stats[k] = Math.min(over[k] ? C.breakthrough.cap : wall, p.stats[k] + 1); });
      p.overall = Dopa.view.overall(p.stats);
    }
    p.v = C.save.breakthroughPlayerVersion;
    // 見本の名鑑の選手（同じ seed から作る）と id が重ならないようにする
    p.id += 'ss';
    return p;
  };

  // M16 の Q4（T-1608）：持てる特殊能力のすべて（その区分〔kind〕の能力の「〇〇の才」・レア・マイナス）の識別子。
  // have の識別子を先に、足りない分をあとに並べる（見本の都合。持ち方の規則ではない）
  ui.allAbilities = function (kind, have) {
    var A = Dopa.config.abilities;
    var ids = (have || []).slice();
    Dopa.config.player.stats[kind].map(function (k) { return 'talent:' + k; }).concat(Object.keys(A.rare), Object.keys(A.minus)).forEach(function (id) {
      if (ids.indexOf(id) < 0 && Dopa.view.abilityKind(id)) ids.push(id);
    });
    return ids;
  };

  // 見本の印：見つからなかったら画面にそう書く（さがした seed の範囲で起きなかった場面など）
  ui.sceneMissing = function (what) {
    return { presetMissing: what + 'の場面が見つかりませんでした（ふつうの状態を表示）' };
  };
})();
