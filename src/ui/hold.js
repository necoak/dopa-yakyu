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
    return !!((ui.playFx && ui.playFx.running && ui.playFx.running()) || (ui.playShow && ui.playShow.showing && ui.playShow.showing()) || (ui.beats && ui.beats.running && ui.beats.running()));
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
