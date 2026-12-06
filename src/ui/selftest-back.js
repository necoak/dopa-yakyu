// 自己テスト：始めるまでの「戻る」（M8、T-803。D-070・D-071、docs/api.md 13節）。?selftest のときだけ動く。
// - 「‹」で モード選択 ⇄ 選手作成の入力 ⇄ 抽選の結果 ⇄ チームメイト選択 を行き来できる（mode の画面で動く）。
//   画面のボタンだけを押す（エンジンの step は画面から呼ばれる）。確かめること：
//   入力 → モード選択で state が最初に来たときと JSON で同じ、結果 → 入力で前の名前と守備位置が入力欄に残る、
//   同じ名前と守備位置で作り直すと同じ選手（state.player が JSON で同じ）、チームメイト選択 → 結果は state を変えず、
//   演出・音・光・振動をくり返さない（天才型の結果でも。天才型の選手は seed をずらして探す）、モード選択の「‹」はタイトルへ。
//   終わったら元の状態に戻して描き直す。
// - 1年目が始まったあと（局面が mode・create・teammates でない）の画面に「‹」（[data-action="back"]）がない（全画面で動く。
//   名鑑・遊び方・検証・タイトルは遊んでいる画面ではないので外す）。通しの確かめは「全画面へ進める」（selftest-flow.js）も行う。
// - M7 までに同じ選手を何人分も連れて入団した選手（つながりに同じ id が並ぶ。D-067）の結果カードが、並びのまま描ける（名鑑の画面で動く）。
// 規則は持たない。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var START_PHASES = ['mode', 'create', 'teammates'];
  var OUTSIDE_SCREENS = ['title', 'roster', 'howto', 'sim'];
  var NAME = 'モドル球児';
  var GENIUS_SEARCH = 3000;

  ui.selftestStartPhases = START_PHASES;

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function json(v) {
    return JSON.stringify(v);
  }

  // 演出の口（音・光・振動・お祝い）を数える。戻り値の restore() で元に戻す
  function spyEffects() {
    var calls = [];
    var saved = [];
    [[ui.sound, 'play'], [ui.fx, 'flash'], [ui.fx, 'vibrate'], [ui.fx, 'celebrate']].forEach(function (pair) {
      var obj = pair[0];
      var key = pair[1];
      if (!obj || typeof obj[key] !== 'function') return;
      var orig = obj[key];
      saved.push(function () { obj[key] = orig; });
      obj[key] = function () {
        calls.push(key);
        return null;
      };
    });
    return {
      calls: calls,
      restore: function () { saved.forEach(function (f) { f(); }); },
    };
  }

  function stillProblems(label) {
    var bad = [];
    var section = q('section');
    if (ui.beats.running() || ui.screenBusy) bad.push(label + '：演出が動いている');
    if (section && section.getAttribute('data-fx') === 'run') bad.push(label + '：data-fx="run"');
    if (!q('.reveal')) bad.push(label + '：抽選の結果が出ていない');
    return bad;
  }

  ui.registerSelfTest(
    '「‹」で始めるまでの画面を行き来できる（同じ選手、演出をくり返さない）',
    function (ctx) {
      var params = ctx.params || {};
      var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
      var saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, ctx: ui.currentContext() };
      var bad = [];
      var steps = [];
      var spy = null;
      var geniusSeed = null;
      try {
        ui.setPlayers(Dopa.fixtures.samplePlayers(seed, 2));
        // モード選択の「‹」はタイトルへ
        ui.startNewGame(seed);
        if (!ui.selftestClick('[data-action="back"]') || ui.currentScreen() !== 'title') bad.push('モード選択の「‹」でタイトルへ戻らない');
        ui.startNewGame(seed);
        var first = json(ui.game.state);
        // モード選択 → 入力 → 「‹」 → モード選択（最初と同じ state）
        ui.selftestClick('[data-mode]');
        if (ui.game.state.phase !== 'create' || !q('[data-action="back"]')) bad.push('入力に「‹」がない');
        ui.selftestClick('[data-action="back"]');
        if (ui.currentScreen() !== 'mode' || json(ui.game.state) !== first) bad.push('入力の「‹」で最初のモード選択と同じ state にならない');
        steps.push('入力→モード');
        // 入力 → 結果
        ui.selftestClick('[data-mode]');
        var input = document.getElementById('create-name');
        input.value = NAME;
        input.dispatchEvent(new Event('input'));
        var posButtons = app().querySelectorAll('.pos-btn');
        var pos = posButtons[posButtons.length - 1];
        var position = pos.getAttribute('data-position');
        pos.click();
        ui.selftestClick('[data-action="create"]');
        ui.beats.skip();
        if (ui.game.state.phase !== 'teammates' || !q('.reveal')) bad.push('決定しても抽選の結果が出ない');
        if (!q('[data-action="back"]')) bad.push('抽選の結果に「‹」がない');
        var player = json(ui.game.state.player);
        // 結果 → 「‹」 → 入力（名前と守備位置が残る）
        ui.selftestClick('[data-action="back"]');
        input = document.getElementById('create-name');
        if (ui.game.state.phase !== 'create' || !input) bad.push('抽選の結果の「‹」で入力に戻らない');
        else {
          if (input.value !== NAME) bad.push('戻った入力の名前が「' + input.value + '」');
          var pressed = q('.pos-btn[aria-pressed="true"]');
          if (!pressed || pressed.getAttribute('data-position') !== position) bad.push('戻った入力の守備位置が ' + (pressed ? pressed.getAttribute('data-position') : 'なし'));
          if (q('[data-action="create"]').disabled) bad.push('戻った入力で決定が押せない');
        }
        steps.push('結果→入力');
        // 同じ名前と守備位置で作り直すと同じ選手
        ui.selftestClick('[data-action="create"]');
        ui.beats.skip();
        if (json(ui.game.state.player) !== player) bad.push('作り直した選手が違う');
        // 結果 → チームメイト選択 → 「‹」 → 結果（state は同じ、演出なし）
        ui.selftestClick('[data-action="next"]');
        if (ui.currentScreen() !== 'teammates' || !q('[data-action="back"]')) bad.push('チームメイト選択に「‹」がない');
        var before = json(ui.game.state);
        spy = spyEffects();
        ui.selftestClick('[data-action="back"]');
        if (ui.currentScreen() !== 'create') bad.push('チームメイト選択の「‹」で抽選の結果に戻らない（' + ui.currentScreen() + '）');
        if (json(ui.game.state) !== before) bad.push('チームメイト選択の「‹」で state が変わった');
        bad = bad.concat(stillProblems('チームメイト選択から戻った結果'));
        if (q('.reveal__name') && q('.reveal__name').textContent !== ui.game.state.player.name) bad.push('戻った結果の選手の名前が違う');
        // 天才型の結果でも、チームメイト選択から戻ったときは演出をくり返さない
        for (var i = 0; i < GENIUS_SEARCH && geniusSeed === null; i++) {
          var f = Dopa.fixtures.forScreen('create', seed + i);
          var r = Dopa.engine.step(f.state, { type: 'createPlayer', name: NAME, position: position });
          if (!r.state.player.genius) continue;
          geniusSeed = seed + i;
          ui.game = { state: r.state, events: r.events };
          ui.show('teammates');
          ui.selftestClick('[data-action="back"]');
          bad = bad.concat(stillProblems('天才型（seed ' + geniusSeed + '）'));
          if (!q('.reveal--genius')) bad.push('天才型の結果が天才型の見た目で出ない');
        }
        if (spy.calls.length) bad.push('戻ったときに演出の口が呼ばれた（' + spy.calls.join(',') + '）');
        spy.restore();
        spy = null;
        steps.push('チームメイト→結果');
        // 結果 → 入力 → モード選択（最初と同じ state）
        ui.startNewGame(seed);
        first = json(ui.game.state);
        ui.selftestClick('[data-mode]');
        input = document.getElementById('create-name');
        input.value = NAME;
        input.dispatchEvent(new Event('input'));
        app().querySelector('.pos-btn[data-position="' + position + '"]').click();
        ui.selftestClick('[data-action="create"]');
        ui.beats.skip();
        ui.selftestClick('[data-action="next"]');
        ui.selftestClick('[data-action="back"]');
        ui.selftestClick('[data-action="back"]');
        ui.selftestClick('[data-action="back"]');
        if (ui.currentScreen() !== 'mode' || json(ui.game.state) !== first) bad.push('チームメイト選択から3回戻って最初のモード選択にならない');
        steps.push('チームメイト→結果→入力→モード');
        var notice = q('.notice');
        if (notice) bad.push('エラー表示: ' + notice.textContent);
      } catch (e) {
        bad.push('例外: ' + ((e && e.message) || e));
      } finally {
        if (spy) spy.restore();
        ui.game = saved.game;
        ui.store = saved.store;
        ui.saveBackend = saved.backend;
        ui.saveStatus = saved.status;
        ui.show(ctx.screen || 'mode', saved.ctx || undefined);
      }
      return {
        ok: bad.length === 0,
        detail: bad.length ? bad.slice(0, 6).join(' / ') : steps.join('、') + ' を行き来した。作り直しても同じ選手、戻った結果は演出なし（天才型 seed ' + geniusSeed + ' でも）、モード選択の「‹」はタイトルへ',
      };
    },
    { screen: 'mode' },
  );

  ui.registerSelfTest(
    '古い選手のつながりに同じ選手が並んでも、結果カードにそのまま出る',
    function () {
      var players = ui.players();
      if (players.length < 2) return { ok: true, detail: '名鑑の選手が2人未満（作れない）' };
      var mate = players[1];
      var old = JSON.parse(JSON.stringify(players[0]));
      var entry = { id: mate.id, name: mate.name, evalRank: Dopa.engine.teammateEval(mate).rank, inherited: null };
      old.teammates = [entry, entry, entry];
      var card = ui.resultCard(old);
      var names = Array.prototype.map.call(card.querySelectorAll('.mate__name'), function (n) { return n.textContent; });
      var ok = names.length === 3 && names.every(function (n) { return n === mate.name; });
      return { ok: ok, detail: '同じ選手3人のつながり → 結果カードの .mate ' + names.length + '人（' + names.join('・') + '）' };
    },
    { screen: 'roster' },
  );

  ui.registerSelfTest(
    '1年目が始まったあとの画面に「‹」がない',
    function (ctx) {
      var state = ui.game.state;
      var screen = ui.currentScreen();
      if (OUTSIDE_SCREENS.indexOf(screen) >= 0) return { ok: true, detail: screen + ' は遊んでいる画面ではない（対象外）' };
      if (!state || START_PHASES.indexOf(state.phase) >= 0) {
        var has = !!ctx.root.querySelector('[data-action="back"]');
        return { ok: true, detail: '始めるまでの画面（' + (state ? state.phase : 'state なし') + '）。「‹」' + (has ? 'あり' : 'なし') };
      }
      var back = ctx.root.querySelector('[data-action="back"]');
      return { ok: !back, detail: back ? state.phase + ' の画面に「‹」がある' : state.phase + ' の画面に「‹」なし' };
    },
  );
})();
