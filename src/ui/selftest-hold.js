// 長押しの早送りの自己テスト（hold.js から移した。T-1212：本番の1枚に入れないため）
// ---- 自己テスト：長押しの早送り（演出が動く画面。プレイのスピン直後と、ui.beats の演出のある画面） ----
// 描き直して演出を始め、作りものの pointer イベントで (1) 短く押して離す (2) 押して動かす (3) 長押しする を試す。
// 待ち時間を短くするため HOLD.ms を一時的に縮める。動きを減らす設定では演出がすぐ終わるので、試す間は normal の長さにする
// （ui.forceMotion）。終わったら本当の設定で描き直して早送りし、終わりの見た目に戻す（ui.fxRestore。selftest-motion.js）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var TEST_MS = 20;

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function running() {
    return ui.playFx.running() || ui.beats.running();
  }

  function pointer(target, type, dx) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2 + (dx || 0), clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  ui.registerSelfTest('長押しの早送り（T-404）', function (ctx) {
    var root = ctx.root;
    var screen = ctx.screen;
    var c = ui.currentContext();
    var kind = ui.fxKind(root, screen, c);
    if (!kind) return { ok: true, detail: 'この画面に動く演出なし' };
    var bad = [];
    var game = ui.game;
    var state = game && game.state;
    var saved = ui.hold.HOLD.ms;
    var target;
    function start(label) {
      ui.show(screen, c);
      // プレイ画面のスピンのボタンは押した瞬間にスピンする（U3、T-917）ので、長押しはボタンの外（リールの台）で試す
      target = (screen === 'play' && root.querySelector('.play__board')) || root.querySelector('[data-primary]') || root.querySelector('.screen');
      if (!running()) bad.push(label + '：描き直しても演出が始まらない');
    }
    function same(label) {
      if (ui.game !== game || (ui.game && ui.game.state !== state) || ui.currentScreen() !== screen) bad.push(label + '：次へ進んだ');
    }
    ui.hold.HOLD.ms = TEST_MS;
    var undo = ui.forceMotion('normal');
    return Promise.resolve()
      .then(function () {
        // (1) 短く押して離す：早送りしない（タップの振る舞いは click が決める）
        start('短押し');
        pointer(target, 'pointerdown');
        pointer(target, 'pointerup');
        return wait(TEST_MS * 2);
      })
      .then(function () {
        if (!running() || ui.hold.active()) bad.push('短押しで早送りした');
        // 短押しの click は捨てない（画面に届く。演出中の画面がどう受けるかは各画面の決まり）
        var got = 0;
        var count = function () { got++; };
        document.addEventListener('click', count, true);
        target.click();
        document.removeEventListener('click', count, true);
        if (!got) bad.push('短押しの click を捨てた');
        same('短押し');
        // (2) 押して動かす（スクロール）：早送りしない
        start('動かす');
        pointer(target, 'pointerdown');
        pointer(target, 'pointermove', ui.hold.HOLD.slop * 3);
        return wait(TEST_MS * 3);
      })
      .then(function () {
        if (!running() || ui.hold.active()) bad.push('指を動かしても早送りした');
        pointer(target, 'pointerup');
        // (3) 長押し：早送りして印を出し、離したときの click では次へ進まない
        start('長押し');
        pointer(target, 'pointerdown');
        return wait(TEST_MS * 3);
      })
      .then(function () {
        if (running()) bad.push('長押しで早送りしない');
        if (!ui.hold.active() || !document.querySelector('.hold-ff')) bad.push('早送りの印が出ない');
        if (ui.screenBusy) bad.push('早送りのあと ui.screenBusy が残る');
        same('長押し');
        pointer(target, 'pointerup');
        target.click();
        same('長押しを離した');
        if (ui.hold.active() || document.querySelector('.hold-ff')) bad.push('離しても印が残る');
        // (4) 演出が終わったあとの長押し：何もしない（印を出さず、続くタップを捨てない）。
        // W5：早送りのあとに短く出る結果の文字（play-show.js）も演出のうちなので、先に終わらせてから試す
        if (ui.playShow) ui.playShow.endAll();
        pointer(target, 'pointerdown');
        return wait(TEST_MS * 3);
      })
      .then(function () {
        if (ui.hold.active()) bad.push('演出のないときの長押しで印が出た');
        pointer(target, 'pointerup');
      })
      .then(
        function () { return null; },
        function (e) { bad.push('例外 ' + (e && e.message)); },
      )
      .then(function () {
        undo();
        ui.hold.HOLD.ms = saved;
        ui.game = game;
        return ui.fxRestore(root, screen, c, kind);
      })
      .then(function () {
        return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || (kind === 'play' ? 'リール' : '画面の演出') + '：短押しと指を動かしたときは早送りせず、長押しで早送りして印を出し、離しても次へ進まない。演出のないときの長押しは何もしない' };
      });
  });
})();
