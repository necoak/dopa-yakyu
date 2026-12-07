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

  // 見本の印：見つからなかったら画面にそう書く（さがした seed の範囲で起きなかった場面など）
  ui.sceneMissing = function (what) {
    return { presetMissing: what + 'の場面が見つかりませんでした（ふつうの状態を表示）' };
  };
})();
