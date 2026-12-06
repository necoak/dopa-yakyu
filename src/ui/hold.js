// 長押しの早送り（T-404）。画面のどこかを長押しすると、いま動いている演出（ui.playFx と ui.beats）を早送りする。
//
// 見た目の操作だけで、規則は持たない。早送りそのものは ui.playFx.skip() と ui.beats.skip()（残りをすぐに見せて終わる）。
// - 押して HOLD.ms 動かさずにいると早送りし、離すまで小さな印（.hold-ff「早送り」）を出す
// - 早送りしたあとに離したときの click は捨てる（タップとして次へ進まない）。早送りしなかった押し方はタップのまま
// - 指が HOLD.slop px 以上動いた・スクロールした・取り消された（pointercancel）ら長押しにしない（スクロールと取り違えない）
// - 主ボタン以外（右クリック・2本目の指）は見ない。演出の間の長押しでは端末のメニュー（contextmenu）を出さない
//   ui.hold.HOLD      { ms, slop, swallowMs }（自己テストは ms を一時的に短くして試す）
//   ui.hold.active()  いま長押しで早送りした状態（印を出している）か
//   ui.hold.releasedAt()  早送りした長押しを最後に離した時刻（Date.now()。なければ 0）。ドラフトの選択の受け付け待ち（D-059）は
//                     演出の終わりとこの時刻の遅い方から数える（長押しを離したあとの素早いタップも選択にしない）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 長押しとみなす時間（ミリ秒）、動いてよい距離（px）、離したあとの click を捨てる間（ミリ秒）
  var HOLD = { ms: 350, slop: 10, swallowMs: 400 };

  var press = null; // { id, x, y, timer, fired }
  var swallowUntil = 0;
  var releasedAt = 0;
  var badge = null;

  function now() {
    return Date.now();
  }

  function running() {
    return !!((ui.playFx && ui.playFx.running && ui.playFx.running()) || (ui.beats && ui.beats.running && ui.beats.running()));
  }

  function showBadge() {
    if (badge || !document.body) return;
    badge = el('div', { class: 'hold-ff', 'aria-hidden': 'true' }, [
      el('span', { class: 'hold-ff__icon', text: '≫' }),
      el('span', { text: '早送り' }),
    ]);
    document.body.appendChild(badge);
  }

  function hideBadge() {
    if (badge) badge.remove();
    badge = null;
  }

  function cancel() {
    if (press && press.timer) clearTimeout(press.timer);
    press = null;
  }

  function fire() {
    var p = press;
    if (!p) return;
    p.timer = null;
    if (!running()) return;
    if (ui.playFx && ui.playFx.skip) ui.playFx.skip();
    if (ui.beats && ui.beats.skip) ui.beats.skip();
    p.fired = true;
    showBadge();
  }

  function onDown(e) {
    cancel();
    if (e.isPrimary === false || (e.button !== undefined && e.button !== 0)) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: null, fired: false };
    press.timer = setTimeout(fire, HOLD.ms);
  }

  function onMove(e) {
    if (!press || press.fired || e.pointerId !== press.id) return;
    if (Math.abs(e.clientX - press.x) > HOLD.slop || Math.abs(e.clientY - press.y) > HOLD.slop) cancel();
  }

  function onUp(e) {
    if (!press || e.pointerId !== press.id) return;
    // 早送りしたあとに離した：続く click を捨てる
    if (press.fired) {
      releasedAt = now();
      swallowUntil = releasedAt + HOLD.swallowMs;
    }
    cancel();
    hideBadge();
  }

  function onScroll() {
    if (press && !press.fired) cancel();
  }

  function onClick(e) {
    if (!swallowUntil) return;
    var hit = now() <= swallowUntil;
    swallowUntil = 0;
    if (!hit) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function onMenu(e) {
    if ((press && press.fired) || running()) e.preventDefault();
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('contextmenu', onMenu, true);
  }

  ui.hold = {
    HOLD: HOLD,
    active: function () {
      return !!badge;
    },
    releasedAt: function () {
      return releasedAt;
    },
  };
})();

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
        // (4) 演出が終わったあとの長押し：何もしない（印を出さず、続くタップを捨てない）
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
