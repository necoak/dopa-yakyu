// 自己テスト：動きを減らす設定（prefers-reduced-motion）で、どの演出（T-401〜T-403）も短くなる（T-404）。
// - 表：リールの時刻表（ui.playFx.timeline）、光の長さ（ui.fx.BIG の softMs）、ドパゾーンの帯、画面の演出の倍率（ui.beats.REDUCE）
// - 動かして測る：演出の動く画面を、設定を差し替えて（ui.forceMotion）描き直す。プレイはリールが使った時刻表の長さ、
//   ほかの画面（ui.beats）は演出の時計（setTimeout）の一番長い待ちを、normal と reduce で比べる
// - CSS：本当に動きを減らす設定のときは、演出中の画面のすべての要素の animation・transition が 1ms 以下で、遅れがない
// 終わったら本当の設定で描き直して早送りし、終わりの見た目に戻す（ui.fxRestore。長押しの自己テストも使う）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var QUERY = /prefers-reduced-motion/;
  // 動きを減らす設定の演出1回の長さの上限（ミリ秒。ドパゾーンの帯を読める長さが最長）
  var REDUCE_MAX_MS = 1200;
  // CSS の動きの長さの上限（秒。base.css の 1ms）
  var CSS_MAX_S = 0.0011;
  // 早送りで出た効果はフレームの処理のあと（setTimeout 0）に出るので、それより少しあとに消す
  var SETTLE_EXTRA_MS = 20;

  function noop() {}

  // matchMedia の動きを減らす設定だけを mode（'normal' | 'reduce'）に差し替える。戻す関数を返す（自己テスト用）
  ui.forceMotion = function (mode) {
    var g = globalThis;
    var desc = Object.getOwnPropertyDescriptor(g, 'matchMedia');
    var orig = g.matchMedia;
    g.matchMedia = function (q) {
      if (!QUERY.test(String(q))) return orig.call(g, q);
      return { matches: mode === 'reduce', media: String(q), addListener: noop, removeListener: noop, addEventListener: noop, removeEventListener: noop };
    };
    return function () {
      if (desc) Object.defineProperty(g, 'matchMedia', desc);
      else delete g.matchMedia;
    };
  };

  // 動く演出の種類（'play' | 'beats' | null）。見本で止めた絵は動かない
  ui.fxKind = function (root, screen, c) {
    var sec = root.querySelector('.screen[data-beats]');
    if (c && sec && !sec.hasAttribute('data-fx-frozen')) return 'beats';
    if (c && screen === 'play' && c.fresh && !c.fxFreeze && root.querySelector('.reel[data-outcome]')) return 'play';
    return null;
  };

  // 本当の設定で描き直して早送りし、止まる動きと早送りで出た光・帯が落ち着いてから消す（スクリーンショットは自己テストのあと）
  ui.fxRestore = function (root, screen, c, kind, before) {
    ui.show(screen, c);
    if (before) before();
    ui.playFx.skip();
    ui.beats.skip();
    var land = kind === 'play' ? ui.playFx.TIMING[ui.fx.reduced() ? 'reduce' : 'normal'].land : 0;
    return new Promise(function (r) { setTimeout(r, land + SETTLE_EXTRA_MS); }).then(function () {
      ui.fx.clear();
      Array.prototype.forEach.call(root.querySelectorAll('.zone-banner:not([data-held])'), function (n) { n.parentNode.remove(); });
    });
  };

  function secs(list) {
    return String(list || '0s').split(',').map(function (s) {
      s = s.trim();
      return /ms$/.test(s) ? parseFloat(s) / 1000 : parseFloat(s) || 0;
    });
  }

  function cssProblems(bad) {
    var n = 0;
    Array.prototype.forEach.call(document.body.querySelectorAll('*'), function (node) {
      [null, '::before', '::after'].forEach(function (p) {
        var cs = getComputedStyle(node, p);
        var long = secs(cs.animationDuration).concat(secs(cs.transitionDuration)).some(function (x) { return x > CSS_MAX_S; });
        var late = secs(cs.animationDelay).concat(secs(cs.transitionDelay)).some(function (x) { return x !== 0; });
        if ((long || late) && n++ < 3) bad.push('CSS の動きが長い ' + node.className + (p || ''));
      });
    });
  }

  function tableProblems(bad) {
    var T = ui.playFx.TIMING;
    var top = Dopa.config.slot.outcomes[Dopa.config.slot.outcomes.length - 1].id;
    var worst = [top, top, top, top, top, top];
    var r = ui.playFx.timeline(worst, 'reduce').end;
    var n = ui.playFx.timeline(worst, 'normal').end;
    if (!(r < n) || r > REDUCE_MAX_MS) bad.push('リールの時刻表 ' + r + 'ms（normal ' + n + 'ms）');
    ['firstStop', 'step', 'land'].forEach(function (k) { if (T.reduce[k] > T.normal[k]) bad.push('TIMING.' + k); });
    Object.keys(ui.fx.BIG).forEach(function (k) { if (!(ui.fx.BIG[k].softMs < ui.fx.BIG[k].ms)) bad.push('光 ' + k); });
    var Z = ui.playFx.ZONE_BANNER_MS;
    Object.keys(Z.normal).forEach(function (k) { if (!(Z.reduce[k] < Z.normal[k]) || Z.reduce[k] > REDUCE_MAX_MS) bad.push('ゾーンの帯 ' + k); });
    if (!(ui.beats.REDUCE > 0 && ui.beats.REDUCE < 1)) bad.push('ui.beats.REDUCE ' + ui.beats.REDUCE);
  }

  // mode の設定で描き直し、演出の長さを測る（プレイは使った時刻表の end、ほかは時計の一番長い待ち）
  function measure(screen, c, kind, mode) {
    var g = globalThis;
    var undo = ui.forceMotion(mode);
    var st = g.setTimeout;
    var tl = ui.playFx.timeline;
    var max = 0;
    var used = null;
    g.setTimeout = function (fn, ms) {
      if (ms > max) max = ms;
      return st.apply(g, arguments);
    };
    ui.playFx.timeline = function (o, m) {
      var t = tl(o, m);
      if (!used) used = t;
      return t;
    };
    try {
      ui.show(screen, c);
      var ran = kind === 'play' ? ui.playFx.running() : ui.beats.running();
    } finally {
      g.setTimeout = st;
      ui.playFx.timeline = tl;
      undo();
      ui.playFx.skip();
      ui.beats.skip();
    }
    if (!ran) return null;
    return kind === 'play' ? (used && used.motion === mode ? used.end : -1) : max;
  }

  ui.registerSelfTest('動きを減らす設定で演出が短い（T-404）', function (ctx) {
    var root = ctx.root;
    var screen = ctx.screen;
    var c = ui.currentContext();
    var kind = ui.fxKind(root, screen, c);
    var bad = [];
    var reduced = ui.fx.reduced();
    var note = '';
    tableProblems(bad);
    if (!kind) return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '表（この画面に動く演出なし）' };
    var game = ui.game;
    try {
      var n = measure(screen, c, kind, 'normal');
      var r = measure(screen, c, kind, 'reduce');
      if (n === null || r === null) bad.push('設定を差し替えて描き直しても演出が始まらない');
      else if (n < 0 || r < 0) bad.push('リールが設定どおりの時刻表を使わない');
      else if (!(r < n) || r > REDUCE_MAX_MS) bad.push('演出の長さ reduce ' + r + 'ms・normal ' + n + 'ms');
      note = '、' + (kind === 'play' ? 'リール' : '画面の演出') + ' ' + r + 'ms（normal ' + n + 'ms）';
    } catch (e) {
      bad.push('例外 ' + (e && e.message));
    }
    ui.game = game;
    return ui.fxRestore(root, screen, c, kind, reduced ? function () { cssProblems(bad); } : null).then(function () {
      return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '表' + note + (reduced ? '、演出中の CSS の動きは 1ms 以下' : '') };
    });
  });
})();
