// 自己テスト「全画面へ進める」（T-201・T-202 の完了条件）。?screen=title&selftest のときだけ動く。
// タイトルから「はじめる」を押し、各画面の主ボタン（[data-primary]）を押し続けて結果カードまで進める。
// そのあと名鑑・遊び方・検証の画面も開く。通った画面ごとに、横スクロールがないこと、
// data-allow-scroll のない画面は縦に1画面に収まることを確かめる。終わったら元の状態に戻してタイトルを描き直す。
// 押すのは画面のボタンだけ。行動を作るのは各画面（エンジンの step は画面から呼ばれる）。
// ドラフトのあとの選択（M6）も主ボタンを押す：指名なら「入団する」、指名漏れなら「〇〇へ進む」（拒否・やめるは押さない）。
// 社会人で指名漏れなら引退で終わる（保存しない）。opts.join を付けると、入団で終わるまで新しい1プレイで遊び直す
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 1プレイのうちに押すボタンの数の上限（最長18年に、各画面の「つぎへ」を足しても届かない数）
  var MAX_CLICKS = 300;
  // チームメイト選択で使う見本の選手の数
  var SAMPLE_TEAMMATES = 2;
  var SIDE_SCREENS = ['roster', 'howto', 'sim'];
  // 遊んでいる間の画面（立場の文字を確かめる。M9）
  var PLAY_SCREENS = ['teammates', 'school', 'regular', 'play', 'tournament', 'draft', 'result', 'howto'];
  // opts.join のとき、入団で終わるまで遊び直す回数の上限（通常モードの入団率は約3割。40回続けて引退する見込みは 1e-6 未満）
  var JOIN_TRIES = 40;
  // 画面に出してはいけない言葉（D-055：育成はない、D-057：球団名は出さない）。
  // M7（D-062・D-065）：打球の名前7つ（空振り・ゴロ・ヒット・二塁打・三塁打・本塁打・満塁弾）も足す。
  // 成果物（dist/index.html）の文字にも打球の名前を出さない約束なので、ここでは文字コード（\u）の書き方で持つ
  var BANNED_WORDS = ['育成', '球団'].concat(HIT_WORDS());
  function HIT_WORDS() {
    return [
      '\u7a7a\u632f\u308a',
      '\u30b4\u30ed',
      '\u30d2\u30c3\u30c8',
      '\u4e8c\u5841\u6253',
      '\u4e09\u5841\u6253',
      '\u672c\u5841\u6253',
      '\u6e80\u5841\u5f3e',
    ];
  }
  ui.selftestHitWords = HIT_WORDS;
  // M9 の U9（D-081・D-084 (2)）：ドラフト画面では「ライン」の言葉を使わない（指名の目安は確率の言い方で出す）
  var DRAFT_BANNED_WORDS = ['ライン'];
  ui.selftestBannedWords = function (root) {
    root = root || document.getElementById('app');
    var text = root.textContent;
    var words = BANNED_WORDS;
    if (root.getAttribute('data-screen') === 'draft') words = words.concat(DRAFT_BANNED_WORDS);
    return words.filter(function (w) { return text.indexOf(w) >= 0; });
  };

  function click(sel) {
    var node = document.getElementById('app').querySelector(sel);
    if (!node || node.disabled) return false;
    node.click();
    return true;
  }
  ui.selftestClick = click;

  // タイトルから画面のボタンだけを押して、1プレイを結果カードまで進める（ほかの自己テストでも使う。selftest-save.js）。
  // opts.name：選手作成で入れる名前。opts.pickTeammates(root)：チームメイト選択で押す（なければ先頭のカードを1枚）。
  // opts.onStep()：画面が変わるたびに呼ぶ（測るため）。opts.join：入団で終わるまで遊び直す（引退は保存されないため）。
  // opts.mode（M9、T-912。D-081 (6)）：モード選択で押すモード（既定 'normal'。通常は主ボタンと同じ）。
  // M11 の V2（T-1107）：大会のある年は、プレイ画面のスピン1回で大会の結果まで進む（「大会へ」のタップはない。
  // 待ち時間は ui.playAuto.flush() で飛ばす）。押すのは大会の結果の「つぎの年へ」だけ。
  // 押しっぱなし（U3）は使わない（click だけ。押下の数を比べるため）。進学先の確認（U8）の出る学校を選んだときは、
  // 決めるボタンの2回押しを主ボタンの押下2回で越える（ui.choiceGuard.release が2回押しの間も解く）。
  // 戻り値 { ok, clicks, error, tries, byScreen }。clicks は主ボタン（モード選択は opts.mode のボタン）を押した数
  // （タイトルの「はじめる」は数えない）。byScreen は押したときの画面ごとの数（{ play: 15, draft: 2, … }。和は clicks）。
  // join で遊び直したときは、全部の回の和
  ui.selftestPlay = function (opts) {
    opts = opts || {};
    if (!opts.join) return playOnce(opts);
    var total = 0;
    var byScreen = {};
    function add(r) {
      total += r.clicks;
      Object.keys(r.byScreen || {}).forEach(function (k) { byScreen[k] = (byScreen[k] || 0) + r.byScreen[k]; });
    }
    for (var t = 1; t <= JOIN_TRIES; t++) {
      var r = playOnce(opts);
      add(r);
      if (!r.ok) return { ok: false, clicks: total, error: r.error, tries: t, byScreen: byScreen };
      var st = ui.game.state;
      if (st.ending && st.ending.type === 'joined') return { ok: true, clicks: total, error: null, tries: t, byScreen: byScreen };
    }
    return { ok: false, clicks: total, error: JOIN_TRIES + '回遊んでも入団で終わらない', tries: JOIN_TRIES, byScreen: byScreen };
  };

  function playOnce(opts) {
    var clicks = 0;
    var byScreen = {};
    var mode = opts.mode || 'normal';
    var onStep = opts.onStep || function () {};
    ui.show('title');
    onStep();
    if (!click('[data-action="start"]')) return { ok: false, clicks: 0, error: 'タイトルの「はじめる」が押せません', byScreen: byScreen };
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
      // ドラフトのあとの選択は、早送りの直後の押下を受け付けない（D-059）。通しの操作では待たずに解く
      if (ui.choiceGuard) ui.choiceGuard.release();
      // M11 の V2（T-1107）：大会のある年は、タップを挟まずに大会の画面へ入る（プレイ画面に「大会へ」のボタンはない）。
      // 待ち時間を待たずに、その場で進めて（flush）、入った先の演出も早送りしてから押す。押した数には数えない
      if (ui.playAuto && ui.playAuto.flush && ui.playAuto.flush()) {
        if (ui.playFx && typeof ui.playFx.skip === 'function') ui.playFx.skip();
        ui.beats.skip();
        screen = ui.currentScreen();
        state = ui.game.state;
        onStep();
      }
      // モード選択は opts.mode のボタン（通常は主ボタンと同じ）。ほかの画面は主ボタン
      var target = screen === 'mode' && state && state.phase === 'mode' ? '[data-mode="' + mode + '"]' : '[data-primary]';
      if (!click(target)) return { ok: false, clicks: clicks, error: screen + ' で' + (target === '[data-primary]' ? '主ボタン' : 'モード「' + mode + '」のボタン') + 'が押せません', byScreen: byScreen };
      clicks++;
      byScreen[screen] = (byScreen[screen] || 0) + 1;
      ui.beats.skip();
      onStep();
      var notice = document.getElementById('app').querySelector('.notice');
      if (notice) return { ok: false, clicks: clicks, error: ui.currentScreen() + ' でエラー表示: ' + notice.textContent, byScreen: byScreen };
    }
    if (ui.currentScreen() !== 'result') return { ok: false, clicks: clicks, error: '結果カードまで進めませんでした（' + clicks + '回押した）', byScreen: byScreen };
    return { ok: true, clicks: clicks, error: null, tries: 1, byScreen: byScreen };
  }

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
        // U6（T-919）：幅 360px 以上で文字の大きさ（selftest-text.js）
        var small = ui.textSizeProblems && window.innerWidth >= 360 ? ui.textSizeProblems(root) : [];
        if (small.length) bad.push(name + ' 文字が小さい ' + small[0]);
        var notice = root.querySelector('.notice');
        if (notice) bad.push(name + ' エラー表示: ' + notice.textContent);
        var banned = ui.selftestBannedWords(root);
        if (banned.length) bad.push(name + ' に「' + banned.join('・') + '」が出ている');
        // M9（D-074）：立場の意味の「控え」はなくした（遊んでいる画面に出さない。名鑑の保存の知らせの「控え」は別の意味なので見ない）
        if (PLAY_SCREENS.indexOf(name) >= 0 && root.textContent.indexOf('控え') >= 0) bad.push(name + ' に「控え」が出ている');
        // M8 のチームメイトの知らせ（D-077 でなくした）
        if (root.textContent.indexOf('外すときは上の枠を押してください') >= 0) bad.push(name + ' に M8 のチームメイトの知らせ');
        // 1年目が始まったあと（チームメイトを決めたあと）の遊んでいる画面に「‹」を置かない（M8、D-070）
        var st = ui.game.state;
        var starting = !st || (ui.selftestStartPhases || []).indexOf(st.phase) >= 0;
        if (!starting && SIDE_SCREENS.indexOf(name) < 0 && name !== 'title' && root.querySelector('[data-action="back"]')) bad.push(name + '（' + st.phase + '）に「‹」がある');
      }

      var clicks = 0;
      var tries = 0;
      try {
        ui.setPlayers(Dopa.fixtures.samplePlayers(seed, SAMPLE_TEAMMATES));
        // 入団で終わるまで遊ぶ（途中で引退したら、その結果カードも測ってから遊び直す）
        var play = ui.selftestPlay({ onStep: measure, join: true });
        clicks = play.clicks;
        tries = play.tries || 0;
        if (!play.ok) bad.push(play.error);
        else if (!ui.game.state.result || !ui.hasPlayer(ui.game.state.result.id)) bad.push('結果が名鑑に保存されていません');
        // M14 の X2：「名鑑がいっぱいです」（rosterFull）は書き込み先があって名鑑が上限のときだけ出るので（自己テストは保存しない）、
        // 入団で終わった state のまま直接開いて測る（分かれの確かめは selftest-m14.js）
        if (play.ok && ui.game.state.result) {
          ui.show('rosterFull');
          measure();
        }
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
        detail: (bad.length ? bad.slice(0, 6).join(' / ') + '。' : '') + clicks + '回押して（' + tries + '回目で入団）' + visited.length + '画面を通過（' + visited.join(', ') + '）',
      };
    },
    { screen: 'title' },
  );
})();
