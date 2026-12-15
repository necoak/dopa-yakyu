// 自己テスト：スマホで触ったときの文字選択とズームを止める（D-164、T-1419）。?selftest のときだけ動く（検査用の1枚にだけ入る）。規則は持たない。
//
// 「文字選択とズームを止める（D-164）」（全画面で動く）
// - viewport の meta に maximum-scale=1・user-scalable=no があり、viewport-fit=cover・interactive-widget=resizes-content も残っている
// - html・body・#app（.app）の touch-action が manipulation（ダブルタップのズームを止める。スピンのボタンだけ none は U3 が見る）
// - body の user-select が none（文字選択を止める）
// - いまの画面の入力欄（input・textarea）は user-select が none でなく、文字が 16px 以上（フォーカスで自動ズームしない）
// - ピンチを止める口（ui.zoomGuard）が入っていて、指2本の touchmove と gesturestart は止め、指1本の touchmove は止めない
(function () {
  'use strict';
  var ui = globalThis.Dopa.ui;

  var INPUT_MIN_FONT_PX = 16; // iOS Safari がフォーカスで拡大しない文字の大きさ（見た目の確かめの値。ゲームの数値ではない）

  function userSelect(node) {
    var cs = getComputedStyle(node);
    return cs.userSelect || cs.webkitUserSelect || '';
  }

  function fakeEvent(touches) {
    var ev = { cancelable: true, prevented: false, touches: touches };
    ev.preventDefault = function () {
      ev.prevented = true;
    };
    return ev;
  }

  ui.registerSelfTest('文字選択とズームを止める（D-164）', function (ctx) {
    var bad = [];
    var meta = document.querySelector('meta[name="viewport"]');
    var content = meta ? String(meta.getAttribute('content') || '').replace(/\s+/g, '') : '';
    ['maximum-scale=1', 'user-scalable=no', 'viewport-fit=cover', 'interactive-widget=resizes-content'].forEach(function (part) {
      if (content.split(',').indexOf(part) < 0) bad.push('viewport に ' + part + ' がない');
    });
    var nodes = [
      ['html', document.documentElement],
      ['body', document.body],
      ['#app', ctx.root],
    ];
    nodes.forEach(function (pair) {
      if (!pair[1]) return;
      var ta = getComputedStyle(pair[1]).touchAction;
      if (ta !== 'manipulation') bad.push(pair[0] + ' の touch-action が ' + ta);
    });
    if (userSelect(document.body) !== 'none') bad.push('body の user-select が ' + userSelect(document.body));
    var inputs = Array.prototype.slice.call(ctx.root.querySelectorAll('input, textarea'));
    inputs.forEach(function (n) {
      var us = userSelect(n);
      if (us === 'none') bad.push((n.className || n.tagName) + ' の user-select が none');
      var fs = parseFloat(getComputedStyle(n).fontSize);
      if (!(fs >= INPUT_MIN_FONT_PX)) bad.push((n.className || n.tagName) + ' の文字が ' + fs + 'px');
    });
    var guard = ui.zoomGuard;
    if (!guard || typeof guard.installed !== 'function' || !guard.installed()) {
      bad.push('ピンチを止める口が入っていない');
    } else {
      var two = fakeEvent([{}, {}]);
      guard.touchmove(two);
      if (!two.prevented) bad.push('指2本の touchmove を止めない');
      var one = fakeEvent([{}]);
      guard.touchmove(one);
      if (one.prevented) bad.push('指1本の touchmove を止めた（スクロールできない）');
      var gesture = fakeEvent(undefined);
      guard.gesture(gesture);
      if (!gesture.prevented) bad.push('gesturestart を止めない');
    }
    return {
      ok: bad.length === 0,
      detail: bad.length
        ? bad.slice(0, 5).join(' / ')
        : 'viewport は user-scalable=no、html・body・#app は manipulation、body は選択なし、入力欄 ' + inputs.length + ' 個は選べて16px以上、2本指は止める',
    };
  });
})();
