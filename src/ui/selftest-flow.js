// 自己テスト「全画面へ進める」（T-201・T-202 の完了条件）。?screen=title&selftest のときだけ動く。
// タイトルから「はじめる」を押し、各画面の主ボタン（[data-primary]）を押し続けて結果カードまで進める。
// そのあと名鑑・遊び方・検証の画面も開く。通った画面ごとに、横スクロールがないこと、
// data-allow-scroll のない画面は縦に1画面に収まることを確かめる。終わったら元の状態に戻してタイトルを描き直す。
// 押すのは画面のボタンだけ。行動を作るのは各画面（エンジンの step は画面から呼ばれる）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 1プレイのうちに押すボタンの数の上限（最長18年に、各画面の「つぎへ」を足しても届かない数）
  var MAX_CLICKS = 300;
  // チームメイト選択で使う見本の選手の数
  var SAMPLE_TEAMMATES = 2;
  var SIDE_SCREENS = ['roster', 'howto', 'sim'];

  function click(sel) {
    var node = document.getElementById('app').querySelector(sel);
    if (!node || node.disabled) return false;
    node.click();
    return true;
  }
  ui.selftestClick = click;

  // タイトルから画面のボタンだけを押して、1プレイを結果カードまで進める（ほかの自己テストでも使う。selftest-save.js）。
  // opts.name：選手作成で入れる名前。opts.pickTeammates(root)：チームメイト選択で押す（なければ先頭のカードを1枚）。
  // opts.onStep()：画面が変わるたびに呼ぶ（測るため）。戻り値 { ok, clicks, error }
  ui.selftestPlay = function (opts) {
    opts = opts || {};
    var clicks = 0;
    var onStep = opts.onStep || function () {};
    ui.show('title');
    onStep();
    if (!click('[data-action="start"]')) return { ok: false, clicks: 0, error: 'タイトルの「はじめる」が押せません' };
    onStep();
    while (ui.currentScreen() !== 'result' && clicks < MAX_CLICKS) {
      var screen = ui.currentScreen();
      var state = ui.game.state;
      if (screen === 'create' && state.phase === 'create') {
        var input = document.getElementById('create-name');
        input.value = opts.name || 'テスト';
        input.dispatchEvent(new Event('input'));
        click('[data-position]');
      } else if (screen === 'teammates') {
        if (opts.pickTeammates) opts.pickTeammates(document.getElementById('app'));
        else click('[data-player]');
      } else if (screen === 'school') {
        click('[data-offer]');
      }
      // プレイ画面の演出（T-401）が動いていれば早送りしてから押す（長押しの早送りと同じ口。演出の間はタップを受け付けない）
      if (screen === 'play' && ui.playFx && typeof ui.playFx.skip === 'function') ui.playFx.skip();
      // ほかの画面の演出（T-403、beats.js）も早送りしてから押す（演出中のタップは早送りになり、次へ進まない）。
      // 押したあとも早送りし、測るのは終わりの見た目
      ui.beats.skip();
      if (!click('[data-primary]')) return { ok: false, clicks: clicks, error: screen + ' で主ボタンが押せません' };
      clicks++;
      ui.beats.skip();
      onStep();
      var notice = document.getElementById('app').querySelector('.notice');
      if (notice) return { ok: false, clicks: clicks, error: ui.currentScreen() + ' でエラー表示: ' + notice.textContent };
    }
    if (ui.currentScreen() !== 'result') return { ok: false, clicks: clicks, error: '結果カードまで進めませんでした（' + clicks + '回押した）' };
    return { ok: true, clicks: clicks, error: null };
  };

  ui.registerSelfTest(
    '全画面へ進める',
    function (ctx) {
      var params = ctx.params || {};
      var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
      var html = document.documentElement;
      var visited = [];
      var bad = [];
      var saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus };

      function measure() {
        var name = ui.currentScreen();
        if (visited.indexOf(name) < 0) visited.push(name);
        var root = document.getElementById('app');
        if (html.scrollWidth > window.innerWidth) bad.push(name + ' 横スクロール ' + html.scrollWidth);
        if (!root.querySelector('[data-allow-scroll]')) {
          var fit = ui.fitProblems(root);
          if (fit.length) bad.push(name + ' 縦にはみ出し ' + fit[0] + (fit.length > 1 ? ' ほか' + (fit.length - 1) + '件' : ''));
        }
        var wrapped = ui.nowrapProblems ? ui.nowrapProblems(root) : [];
        if (wrapped.length) bad.push(name + ' 1行の文字が折れた ' + wrapped[0]);
        var notice = root.querySelector('.notice');
        if (notice) bad.push(name + ' エラー表示: ' + notice.textContent);
      }

      var clicks = 0;
      try {
        ui.setPlayers(Dopa.fixtures.samplePlayers(seed, SAMPLE_TEAMMATES));
        var play = ui.selftestPlay({ onStep: measure });
        clicks = play.clicks;
        if (!play.ok) bad.push(play.error);
        else if (!ui.game.state.result || !ui.hasPlayer(ui.game.state.result.id)) bad.push('結果が名鑑に保存されていません');
        SIDE_SCREENS.forEach(function (name) {
          ui.show('title');
          if (name !== 'sim' && !click('[data-action="' + name + '"]')) bad.push('タイトルから ' + name + ' を開けません');
          else if (name === 'sim') ui.show('sim');
          measure();
        });
      } finally {
        ui.game = saved.game;
        ui.store = saved.store;
        ui.saveBackend = saved.backend;
        ui.saveStatus = saved.status;
        ui.show(ctx.screen || 'title');
      }

      var missing = ui.listScreens().filter(function (s) { return visited.indexOf(s) < 0; });
      if (missing.length) bad.push('通らなかった画面: ' + missing.join(', '));
      return {
        ok: bad.length === 0,
        detail: (bad.length ? bad.slice(0, 6).join(' / ') + '。' : '') + clicks + '回押して ' + visited.length + '画面を通過（' + visited.join(', ') + '）',
      };
    },
    { screen: 'title' },
  );
})();
