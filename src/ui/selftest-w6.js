// 自己テスト：W6 超接待だけの上乗せ（T-1214。D-122。src/ui/play-show.js・play-fx.js・screens/play.js・src/styles/show.css）。
// どれもプレイ画面（全見本）で回る。検査の口は ui.w6（壊す実演が同じ口を使う）。
//
// - 「W6：超接待だけ上乗せ（通常と接待は W5 のまま）」：
//   部品：同じ役・同じゾーンの見せ場（超特大・ドパ級・突入・煽り・継続・終了）を各モードの o.vx で作り、通常と接待は W5 の形
//   （o.vx なし）と一字一句同じ、超接待だけ [data-vx]・ほめる文字・紙吹雪が付く。煽りは超接待でも継続と終了で同じ形で、ほめる文字も
//   紙吹雪もない（結果を先に見せない）。「特大！」（vxShow）は超接待の特大だけ。期待度の色は通常と接待が同じで、超接待は大だけ青まで
//   （ほかの役は同じ）。止まる時刻はモードで変わらず、青く光るのは超接待の大の止まる直前（VX_GLOW_MS 以内）だけ。
//   画面：演出を止めた見本では、同じ場面をモードだけ替えて描き直し、通常と接待の演出の印が同じで上乗せの印がないこと、超接待には
//   上乗せの印が付き、溜めのリールの色（最後の色）がどのモードも同じことを見る
// - 「W6：長さ・点滅・動きを減らす設定・振動」：作りものの時計で、超接待の見せ場の長さが W5 の同じ見せ場と同じ（上限以内。
//   特大の打ち込みは超特大より短い）、光が灯る間隔が 333ms 以上、CSS のくり返す光の周期（W5 の検査を使う）、動きを減らす設定では
//   紙吹雪・光の輪・虹の縁・放射状の光がなく、文字が動かない、早送りのあとは紙吹雪を作らない、振動の回数が W5 と同じ、
//   超接待の文字が台・画面に収まる
// - 「W6：同時に出る見せ場は1つ」（T-1215 の差し戻しで足した）：「特大！」は超特大・ドパ級の見せ場が出ている間は出さない
//   （ui.playFx.showsOver）。超接待の超特大の見本（fx-vx-stamp）では、その場面のリールの役を『超特大→特大』『ドパ級→特大』に
//   差し替えて本当に回し（動きを減らす設定で短く）、消えかけ（data-step="out"）でない見せ場が2つ以上出た時間が 0 であることを見る。
//   わざと「特大！」を重ねて出す形にすると不合格になることも同じ見本で確かめる
// - 「W6：壊すと気づく」：接待にも上乗せ・超接待の突入を 3000ms・特大の打ち込みを長くする・超接待の大を緑まで・
//   動きを減らす設定でも紙吹雪・速い点滅・超接待で振動を足す、のそれぞれで上の検査が問題を返す
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var P = ui.playShow;

  // 企画書 W6 の決まり（ここに書いた値で確かめる。UI の表と別に持つ）
  var SPEC_VX_MODE = 'veryEasy';
  var SPEC_VX_FINAL = { 大: 'blue' };
  // W5 の上限（ミリ秒）。超接待も同じ（D-122 (3)・D-132 (2)）
  var CAP = { enter: 2500, continue: 1500, dopa: 2000, end: 3000, stamp: 2000, big: 2000 };
  var MIN_PERIOD_MS = 333;
  var SOFT_DARK_MAX = 0.3;
  var SETTLE_MS = 60;

  function cfg() {
    return Dopa.config;
  }

  function ids() {
    return cfg().slot.outcomes.map(function (o) { return o.id; });
  }

  function labelOf(id) {
    var o = cfg().slot.outcomes.filter(function (x) { return x.id === id; })[0];
    return o ? o.label : id;
  }

  function modes() {
    var m = cfg().modes;
    var list = Array.isArray(m) ? m.map(function (x) { return x.id; }) : Object.keys(m || {});
    return list.length ? list : ['normal', 'easy', 'veryEasy'];
  }

  function listResult(bad, ok) {
    return bad.length ? { ok: false, detail: bad.slice(0, 5).join(' / ') + (bad.length > 5 ? ' ほか' + (bad.length - 5) + '件' : '') } : { ok: true, detail: ok };
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function patch(obj, key, value, fn) {
    var had = Object.prototype.hasOwnProperty.call(obj, key);
    var orig = obj[key];
    obj[key] = value;
    try {
      return fn();
    } finally {
      if (had) obj[key] = orig;
      else delete obj[key];
    }
  }

  // 作りものの時計（ui.playShow.clock の代わり）
  function fakeClock() {
    var q = [];
    var t = 0;
    var n = 0;
    return {
      set: function (fn, ms) { q.push({ id: ++n, at: t + (ms || 0), fn: fn }); return n; },
      clear: function (id) { q = q.filter(function (x) { return x.id !== id; }); },
      now: function () { return t; },
      run: function (each) {
        for (var guard = 0; q.length && guard < 2000; guard++) {
          q.sort(function (a, b) { return a.at - b.at || a.id - b.id; });
          var x = q.shift();
          t = x.at;
          x.fn();
          if (each) each(t);
        }
      },
    };
  }

  function withClock(fn) {
    var saved = P.clock;
    var c = fakeClock();
    P.clock = c;
    try {
      return fn(c);
    } finally {
      P.clock = saved;
    }
  }

  function sandbox(root) {
    var box = ui.el('div', { class: 'w6-sandbox', 'data-allow-overflow': '', 'aria-hidden': 'true' });
    box.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    var machine = ui.el('div', { class: 'play__machine' });
    machine.style.cssText = 'position:absolute;inset:20% 0;';
    box.appendChild(machine);
    root.appendChild(box);
    return { box: box, machine: machine };
  }

  // 見せ場を1つ作る（kind：stamp・big・dopa・enter・tease・tease-end・continue・end）。o は足す値
  function make(sb, kind, o) {
    var base = { silent: true, label: kind === 'big' ? '特大！' : kind === 'dopa' ? 'ドパ級！！' : '超特大！', gain: 9.9, chain: 1 };
    Object.keys(o || {}).forEach(function (k) { base[k] = o[k]; });
    if (kind === 'stamp') return P.stamp(sb.machine, base);
    if (kind === 'big') {
      base.big = true;
      return P.stamp(sb.machine, base);
    }
    if (kind === 'dopa') return P.dopa(sb.box, base);
    var max = cfg().zone.maxYears;
    var y = 1;
    var ev = kind === 'enter'
      ? { type: 'zone', status: 'enter', years: 1 }
      : kind === 'continue' || kind === 'tease'
        ? { type: 'zone', status: 'continue', years: y + 1 }
        : { type: 'zone', status: 'end', years: 0, summary: { years: y, bigHits: 2, gain: 12.3 } };
    var z = ui.playFx.zoneOpts(ev, kind === 'enter' ? 0 : y);
    if (kind === 'continue' || kind === 'end') z.tease = false;
    if (kind === 'tease' || kind === 'tease-end') z.tease = y < max;
    Object.keys(base).forEach(function (k) { if (!(k in z)) z[k] = base[k]; });
    return P.zone(sb.box, z);
  }

  var KINDS = ['stamp', 'dopa', 'enter', 'tease', 'tease-end', 'continue', 'end'];
  var PRAISE_KIND = { stamp: 'stamp', big: 'big', dopa: 'dopa', enter: 'enter', continue: 'continue', end: 'end' };

  // ---- 部品：通常と接待は W5 のまま、超接待だけ上乗せ ----
  function unitModeProblems(root) {
    var bad = [];
    var sb = sandbox(root);
    try {
      withClock(function () {
        modes().forEach(function (mode) {
          var on = P.vx(mode);
          if (on !== (mode === SPEC_VX_MODE)) bad.push(mode + ' の上乗せ ' + on);
          KINDS.forEach(function (kind) {
            var w5 = make(sb, kind, { held: kind.indexOf('tease') === 0 ? 'tease' : true });
            var w5html = w5.node.outerHTML;
            w5.end();
            var h = make(sb, kind, { held: kind.indexOf('tease') === 0 ? 'tease' : true, vx: on });
            var n = h.node;
            var html = n.outerHTML;
            var praise = n.querySelector('.fxo__praise');
            var conf = n.querySelectorAll('.fxo__confetti > i').length;
            h.end();
            if (!on) {
              if (html !== w5html) bad.push(mode + ' の ' + kind + ' が W5 と違う');
              return;
            }
            if (!n.hasAttribute('data-vx')) bad.push(mode + ' の ' + kind + ' に上乗せの印がない');
            if (kind.indexOf('tease') === 0) {
              if (praise || conf) bad.push(mode + ' の煽り（' + kind + '）にほめる文字・紙吹雪（結果を先に見せる）');
              return;
            }
            var want = P.PRAISE[PRAISE_KIND[kind]];
            if (!praise || praise.textContent !== want) bad.push(mode + ' の ' + kind + ' のほめる文字 ' + (praise && praise.textContent) + '（' + want + ' のはず）');
            if ((P.CONFETTI[PRAISE_KIND[kind]] > 0) !== conf > 0) bad.push(mode + ' の ' + kind + ' の紙吹雪 ' + conf + '枚');
          });
          // 煽りは超接待でも継続と終了で同じ形（D-132 (1)(i)。結果を先に見せない）
          var looks = ['tease', 'tease-end'].map(function (k) {
            var h = make(sb, k, { motion: 'normal', vx: on });
            var look = h.node.getAttribute('data-show') + '|' + h.node.getAttribute('data-tone') + '|' + h.node.innerHTML;
            h.end();
            return look;
          });
          if (looks[0] !== looks[1]) bad.push(mode + ' の煽りの形が継続と終了で違う');
        });
      });
    } finally {
      P.endAll();
      sb.box.remove();
    }
    return bad;
  }

  // 「特大！」・期待度の色・時刻表
  function colorModeProblems() {
    var bad = [];
    var fx = ui.playFx;
    ids().forEach(function (id) {
      var base = fx.expectColors(id, 'normal');
      modes().forEach(function (mode) {
        var vx = mode === SPEC_VX_MODE;
        var got = fx.expectColors(id, mode);
        var want = vx && SPEC_VX_FINAL[labelOf(id)] ? P.COLORS.slice(0, P.COLORS.indexOf(SPEC_VX_FINAL[labelOf(id)]) + 1) : base;
        if (!same(got, want)) bad.push(mode + ' の' + labelOf(id) + 'の色 ' + (got.join('→') || 'なし') + '（' + (want.join('→') || 'なし') + ' のはず）');
        var big = fx.vxShow(id, mode);
        var wantBig = vx && labelOf(id) === '特大' ? 'big' : null;
        if (big !== wantBig) bad.push(mode + ' の' + labelOf(id) + 'の打ち込み ' + big);
      });
    });
    // 止まる時刻はモードで変わらない。青く光るのは超接待の大の止まる直前だけ
    var list = ids();
    var sets = [list.slice(0, 6), list.slice(1).reverse(), [list[3], list[3], list[0], list[3], list[4], list[3]], list.slice(2, 7)];
    ['normal', 'reduce'].forEach(function (m) {
      sets.forEach(function (outs) {
        var tls = modes().map(function (mode) { return fx.timeline(outs, m, mode); });
        var stops = tls.map(function (tl) { return tl.reels.map(function (x) { return [x.holdFrom, x.stopAt]; }).concat([tl.end]); });
        stops.forEach(function (s, k) { if (!same(s, stops[0])) bad.push(m + ' の ' + modes()[k] + ' の止まる時刻が違う（' + outs.join(',') + '）'); });
        tls.forEach(function (tl, k) {
          var vx = modes()[k] === SPEC_VX_MODE;
          tl.reels.forEach(function (x) {
            var glow = typeof x.glowFrom === 'number';
            var want = vx && !!SPEC_VX_FINAL[labelOf(x.outcome)];
            if (glow !== want) bad.push(m + ' の ' + modes()[k] + ' の' + labelOf(x.outcome) + 'の青 ' + glow);
            if (glow && !(x.stopAt - x.glowFrom > 0 && x.stopAt - x.glowFrom <= fx.VX_GLOW_MS[m])) bad.push(m + ' の青く光る長さ ' + (x.stopAt - x.glowFrom) + 'ms');
            if (glow && fx.colorAt(x, x.stopAt - 1, modes()[k]) !== 0) bad.push(m + ' の止まる直前に青くない');
            if (glow && fx.colorAt(x, x.glowFrom - 1, modes()[k]) !== -1) bad.push(m + ' の青が早すぎる');
          });
        });
      });
    });
    return bad;
  }

  // ---- 画面：同じ場面をモードだけ替えて描き直し、演出の印を比べる ----
  function fxSig(root) {
    var sec = root.querySelector('.play');
    var out = { vx: sec ? sec.getAttribute('data-vx') : null, color: sec ? sec.getAttribute('data-fx-color') : null, shows: [], reels: [] };
    Array.prototype.forEach.call(root.querySelectorAll('.fxo'), function (n) {
      var p = n.querySelector('.fxo__praise');
      out.shows.push({ show: n.getAttribute('data-show'), vx: n.getAttribute('data-vx'), praise: p ? p.textContent : null, confetti: n.querySelectorAll('.fxo__confetti > i').length, html: n.outerHTML });
    });
    Array.prototype.forEach.call(root.querySelectorAll('.reel[data-reel]'), function (n) {
      out.reels.push({ outcome: n.getAttribute('data-outcome'), color: n.getAttribute('data-fx-color'), land: n.getAttribute('data-vx-land') });
    });
    return out;
  }

  function sigProblems(sig, frozen) {
    var bad = [];
    var N = sig.normal;
    var E = sig.easy;
    var V = sig[SPEC_VX_MODE];
    if (!N || !E || !V) return ['描き直せない'];
    if (!same(N, E)) bad.push('通常と接待で演出の見た目が違う');
    if (N.vx || N.shows.some(function (s) { return s.vx || s.praise || s.confetti; }) || N.reels.some(function (r) { return r.land; })) bad.push('通常に上乗せの印');
    if (V.vx !== '1') bad.push('超接待の画面に data-vx がない');
    V.shows.forEach(function (s) { if (s.vx !== '1') bad.push('超接待の ' + s.show + ' に上乗せの印がない'); });
    if (N.shows.length && !V.shows.length) bad.push('超接待で見せ場が消えた');
    N.reels.forEach(function (r, i) {
      var v = V.reels[i] || {};
      if (r.color && v.color !== r.color) bad.push(i + '本目の色が超接待で ' + v.color + '（' + r.color + ' のはず。最後の色は全モード同じ）');
      if (!r.color && v.color && !(SPEC_VX_FINAL[labelOf(r.outcome)] === v.color)) bad.push(i + '本目（' + labelOf(r.outcome) + '）に超接待だけ ' + v.color);
    });
    if (frozen === 'big') {
      if (!V.shows.some(function (s) { return s.show === 'big'; })) bad.push('超接待の特大に「特大！」がない');
      if (N.shows.some(function (s) { return s.show === 'big'; })) bad.push('通常に「特大！」');
    }
    if (frozen === 'vx-blue') {
      if (!V.reels.some(function (r) { return r.color === 'blue'; })) bad.push('超接待の大が止まる前に青くない');
      if (N.reels.some(function (r) { return r.color; })) bad.push('通常の大に色');
    }
    return bad;
  }

  // 止めた見本だけ。終わったら元の見本に描き直す。戻り値は Promise（{ bad, note }）
  function renderProblems(root) {
    var c = ui.currentContext();
    var sec = root.querySelector('.play');
    var frozen = sec && sec.getAttribute('data-fx-frozen');
    if (!c || !c.fresh || !c.fxFreeze || !c.state || !frozen) return Promise.resolve({ bad: [], note: '' });
    var game = ui.game;
    var sig = {};
    var bad = [];
    var list = modes();
    var chain = Promise.resolve();
    list.forEach(function (mode) {
      chain = chain.then(function () {
        var copy = {};
        Object.keys(c).forEach(function (k) { copy[k] = c[k]; });
        var st = {};
        Object.keys(c.state).forEach(function (k) { st[k] = c.state[k]; });
        st.mode = mode;
        copy.state = st;
        ui.show('play', copy);
        return wait(SETTLE_MS).then(function () { sig[mode] = fxSig(root); });
      });
    });
    function restore() {
      ui.game = game;
      ui.show('play', c);
      return wait(SETTLE_MS);
    }
    return chain
      .then(function () { bad = sigProblems(sig, frozen); }, function (e) { bad.push('例外 ' + (e && e.message)); })
      .then(restore)
      .then(function () {
        var V = sig[SPEC_VX_MODE] || { shows: [] };
        return { bad: bad, note: '、見本 ' + frozen + ' を3モードで描き直し、通常と接待は同じ・超接待だけ上乗せ（' + (V.shows.map(function (s) { return s.show; }).join(',') || '見せ場なし') + '）' };
      });
  }

  // ---- 長さ・点滅・動きを減らす設定・振動 ----
  function runShow(root, kind, m, vx) {
    var sb = sandbox(root);
    try {
      return withClock(function (c) {
        var h = make(sb, kind, { motion: m, vx: vx });
        var lights = [];
        var lit = -1;
        function look(t) {
          var n = h.node.querySelectorAll('.fxo__lamp[data-on]').length + (h.node.getAttribute('data-step') === 'on' ? 1 : 0);
          if (n > lit && n > 0) lights.push(t);
          lit = n;
        }
        look(0);
        var end = null;
        c.run(function (t) {
          look(t);
          if (end === null && h.done) end = t;
        });
        return { total: end === null ? c.now() : end, lights: lights, done: h.done };
      });
    } finally {
      sb.box.remove();
    }
  }

  var CAP_OF = { stamp: 'stamp', big: 'big', dopa: 'dopa', enter: 'enter', tease: 'continue', 'tease-end': 'end', continue: 'continue', end: 'end' };

  function durationProblems(root) {
    var bad = [];
    var notes = [];
    ['normal', 'reduce'].forEach(function (m) {
      Object.keys(CAP_OF).forEach(function (kind) {
        var r = runShow(root, kind, m, true);
        var cap = CAP[CAP_OF[kind]];
        if (!r.done) bad.push(m + ' の超接待の ' + kind + ' が終わらない');
        if (r.total > cap) bad.push(m + ' の超接待の ' + kind + ' が ' + r.total + 'ms（上限 ' + cap + 'ms）');
        for (var i = 1; i < r.lights.length; i++) {
          if (r.lights[i] - r.lights[i - 1] < MIN_PERIOD_MS) bad.push(m + ' の超接待の ' + kind + ' の光の間隔 ' + (r.lights[i] - r.lights[i - 1]) + 'ms');
        }
        if (kind === 'big') {
          // 特大の打ち込みは超特大の打ち込みより短い（長さを足さない）
          var st = runShow(root, 'stamp', m, true);
          if (!(r.total < st.total)) bad.push(m + ' の「特大！」が ' + r.total + 'ms（超特大 ' + st.total + 'ms より短いはず）');
        } else {
          var w5 = runShow(root, kind, m, false);
          if (r.total !== w5.total) bad.push(m + ' の超接待の ' + kind + ' が ' + r.total + 'ms（W5 は ' + w5.total + 'ms。長さは同じのはず）');
        }
        if (m === 'normal' && (kind === 'enter' || kind === 'continue' || kind === 'big' || kind === 'stamp')) notes.push(kind + ' ' + r.total + 'ms');
      });
    });
    return { bad: bad, notes: notes };
  }

  function alphaOf(color) {
    var m = /rgba?\(([^)]+)\)/.exec(color || '');
    if (!m) return color === 'transparent' ? 0 : 1;
    var parts = m[1].split(/[,\s/]+/).filter(Boolean);
    return parts.length >= 4 ? parseFloat(parts[3]) : 1;
  }

  function hidden(n) {
    return !n || getComputedStyle(n).display === 'none';
  }

  // 動きを減らす設定（[data-soft]）と早送りのあと（[data-quick]）
  function reduceProblems(root) {
    var bad = [];
    var sb = sandbox(root);
    try {
      withClock(function () {
        ['stamp', 'big', 'dopa', 'enter', 'continue'].forEach(function (kind) {
          var h = make(sb, kind, { motion: 'reduce', vx: true });
          var n = h.node;
          if (!n.hasAttribute('data-soft')) bad.push(kind + ' に弱める印がない');
          if (!hidden(n.querySelector('.fxo__confetti'))) bad.push('動きを減らす設定の ' + kind + ' に紙吹雪');
          if (!hidden(n.querySelector('.fxo__burst'))) bad.push('動きを減らす設定の ' + kind + ' に光の輪');
          if (!hidden(n.querySelector('.fxo__rays'))) bad.push('動きを減らす設定の ' + kind + ' に放射状の光');
          var after = getComputedStyle(n, '::after');
          if (after.display !== 'none' && after.content !== 'none' && after.content !== 'normal') bad.push('動きを減らす設定の ' + kind + ' に虹の縁');
          var before = getComputedStyle(n, '::before');
          if (before.display !== 'none' && before.content !== 'none' && before.content !== 'normal') bad.push('動きを減らす設定の ' + kind + ' に画面全体の光');
          var dark = n.querySelector('.fxo__dark');
          if (dark && getComputedStyle(dark).display !== 'none' && alphaOf(getComputedStyle(dark).backgroundColor) * Number(getComputedStyle(dark).opacity) > SOFT_DARK_MAX) bad.push(kind + ' の暗転が濃い');
          ['.fxo__card', '.fxo__praise'].forEach(function (sel) {
            var x = n.querySelector(sel);
            if (x && getComputedStyle(x).animationName !== 'none') bad.push('動きを減らす設定の ' + kind + ' の ' + sel + ' が動く');
          });
          h.end();
          // 早送りのあと（quick）は紙吹雪を作らない
          if (kind === 'enter' || kind === 'continue') {
            var q = make(sb, kind, { quick: true, vx: true });
            if (q.node.querySelector('.fxo__confetti')) bad.push('早送りのあとの ' + kind + ' に紙吹雪');
            q.end();
          }
        });
      });
    } finally {
      P.endAll();
      sb.box.remove();
    }
    return bad;
  }

  // 振動の回数：超接待でも W5 と同じ（振動を足さない）
  function vibrateProblems(root) {
    var bad = [];
    var sb = sandbox(root);
    var muted = ui.sound.muted();
    try {
      ui.sound.setMuted(true, null);
      ['dopa', 'enter', 'continue', 'stamp', 'big'].forEach(function (kind) {
        var counts = [false, true].map(function (vx) {
          var n = 0;
          patch(ui.fx, 'vibrate', function () { n++; return false; }, function () {
            withClock(function (c) {
              make(sb, kind, { motion: 'normal', vx: vx, silent: false });
              c.run();
            });
          });
          return n;
        });
        if (counts[1] > counts[0]) bad.push('超接待の ' + kind + ' の振動 ' + counts[1] + '回（W5 は ' + counts[0] + '回）');
      });
    } finally {
      ui.sound.setMuted(muted, null);
      P.endAll();
      ui.fx.clear();
      sb.box.remove();
    }
    return bad;
  }

  // 超接待の文字が、本物の台（なければ試しの台）と画面に収まる（縦も。台の中の打ち込みは台からはみ出さない）
  function fitProblems(root) {
    var bad = [];
    var real = root.querySelector('.play .play__machine');
    var sb = sandbox(root);
    try {
      var machine = real || sb.machine;
      var app = root.getBoundingClientRect();
      [['stamp', machine], ['big', machine], ['continue', null], ['enter', null], ['dopa', null]].forEach(function (k) {
        var h = k[1] ? P.stamp(k[1], { label: k[0] === 'big' ? '特大！' : '超特大！', gain: 88.8, chain: 3, held: true, vx: true, big: k[0] === 'big' }) : make(sb, k[0], { held: true, vx: true });
        try {
          var box = (k[1] || root).getBoundingClientRect();
          Array.prototype.forEach.call(h.node.querySelectorAll('.fxo__card > span'), function (n) {
            var r = n.getBoundingClientRect();
            if (!(r.width > 0)) return;
            if (r.left < app.left - 1 || r.right > app.right + 1) bad.push(k[0] + 'の「' + n.textContent + '」が画面の外');
            if (r.top < box.top - 1 || r.bottom > box.bottom + 1) bad.push(k[0] + 'の「' + n.textContent + '」が' + (k[1] ? '台' : '画面') + 'の縦に入らない');
          });
        } finally {
          h.end();
        }
      });
    } finally {
      sb.box.remove();
    }
    return bad;
  }

  // ---- 同時に出る見せ場は1つ ----
  // 見本の場面のスピンのリールの役を outs（役の番号）に差し替えて、動きを減らす設定で本当に回し、重なった時間（ミリ秒）を返す
  function overlapRun(root, c, outs) {
    var ids0 = ids();
    var spinIdx = -1;
    c.events.forEach(function (e, i) { if (spinIdx < 0 && e && e.type === 'spin') spinIdx = i; });
    var evs = c.events.map(function (e, i) {
      if (i !== spinIdx) return e;
      var copy = {};
      Object.keys(e).forEach(function (k) { copy[k] = e[k]; });
      copy.reels = e.reels.map(function (r, k) {
        var x = {};
        Object.keys(r).forEach(function (q) { x[q] = r[q]; });
        x.outcome = ids0[outs[k] === undefined ? 0 : outs[k]];
        return x;
      });
      return copy;
    });
    var ctxCopy = {};
    Object.keys(c).forEach(function (k) { if (k !== 'fxFreeze') ctxCopy[k] = c[k]; });
    ctxCopy.events = evs;
    var vib = ui.fx.vibrate;
    var play = ui.sound.play;
    var undo = ui.forceMotion('reduce');
    var over = 0;
    var first = null;
    var iv = null;
    var t0 = performance.now();
    ui.fx.vibrate = function () { return false; };
    ui.sound.play = function () { return false; };
    function finish() {
      if (iv) clearInterval(iv);
      ui.fx.vibrate = vib;
      ui.sound.play = play;
      undo();
      P.endAll();
      return { ms: over, first: first };
    }
    try {
      iv = setInterval(function () {
        var live = Array.prototype.filter.call(root.querySelectorAll('.fxo'), function (x) { return x.getAttribute('data-step') !== 'out' && !x.hasAttribute('data-held'); });
        if (live.length > 1) {
          over += 20;
          if (first === null) first = Math.round(performance.now() - t0) + 'ms ' + live.map(function (x) { return x.getAttribute('data-show'); }).join('+');
        }
      }, 20);
      ui.show('play', ctxCopy);
    } catch (e) {
      finish();
      return Promise.reject(e);
    }
    var limit = 3000;
    function poll() {
      var t = performance.now() - t0;
      if (t > 300 && ((!ui.playFx.running() && !P.showing()) || t > limit)) return Promise.resolve(finish());
      return wait(40).then(poll);
    }
    return poll();
  }

  var OVERLAP_COMBOS = [['超特大→特大', 0, -1], ['ドパ級→特大', 'top', -1]];

  function combosOf() {
    var list = ids();
    var from = list.indexOf(cfg().slot.homeRunOrBetterFrom);
    return OVERLAP_COMBOS.map(function (x) {
      var a = x[1] === 'top' ? list.length - 1 : from + x[1];
      return { name: x[0], outs: [a, from + x[2], 0, 0, 0, 0] };
    });
  }

  // 超接待の超特大の見本（fx-vx-stamp）だけ本当に回す。それ以外は関数の確かめだけ。戻り値は Promise（{ bad, note }）
  function overlapProblems(root) {
    var bad = [];
    if (ui.playFx.showsOver('big')) bad.push('「特大！」が超特大・ドパ級の見せ場の上に出る形');
    if (!ui.playFx.showsOver('stamp') || !ui.playFx.showsOver('dopa')) bad.push('超特大・ドパ級が出せない形');
    var c = ui.currentContext();
    var sec = root.querySelector('.play');
    var target = c && c.fresh && c.state && P.vx(c.state.mode) && c.events && sec && sec.getAttribute('data-fx-frozen') === 'stamp';
    if (!target) return Promise.resolve({ bad: bad, note: '' });
    var game = ui.game;
    var notes = [];
    var chain = Promise.resolve();
    combosOf().forEach(function (cb) {
      chain = chain.then(function () {
        return overlapRun(root, c, cb.outs).then(function (r) {
          notes.push(cb.name + ' ' + r.ms + 'ms');
          if (r.ms > 0) bad.push(cb.name + 'で見せ場が重なった ' + r.ms + 'ms（最初 ' + r.first + '）');
        });
      });
    });
    function restore() {
      ui.game = game;
      ui.show('play', c);
      return wait(SETTLE_MS);
    }
    return chain
      .then(null, function (e) { bad.push('例外 ' + (e && e.message)); })
      .then(restore)
      .then(function () { return { bad: bad, note: '、この見本で本当に回して重なり ' + notes.join('・') }; });
  }

  ui.w6 = {
    overlapProblems: overlapProblems,
    unitModeProblems: unitModeProblems,
    colorModeProblems: colorModeProblems,
    sigProblems: sigProblems,
    durationProblems: durationProblems,
    reduceProblems: reduceProblems,
    vibrateProblems: vibrateProblems,
    fitProblems: fitProblems,
  };

  ui.registerSelfTest(
    'W6：超接待だけ上乗せ（通常と接待は W5 のまま）',
    function (ctx) {
      var bad = unitModeProblems(ctx.root).concat(colorModeProblems());
      return renderProblems(ctx.root).then(function (r) {
        bad = bad.concat(r.bad);
        return listResult(bad, '通常と接待は W5 と同じ、超接待だけ印・ほめる文字・紙吹雪、煽りは継続と終了で同じ、大だけ超接待で青（止まる直前 ' + ui.playFx.VX_GLOW_MS.normal + 'ms）、止まる時刻は全モード同じ' + r.note);
      });
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W6：長さ・点滅・動きを減らす設定・振動',
    function (ctx) {
      var d = durationProblems(ctx.root);
      var bad = d.bad.concat(ui.w5 ? ui.w5.cssBlinkProblems() : ['W5 の検査がない'], reduceProblems(ctx.root), vibrateProblems(ctx.root), fitProblems(ctx.root));
      return listResult(bad, d.notes.join('・') + '（W5 と同じ長さ。上限以内）、光の間隔 ' + MIN_PERIOD_MS + 'ms 以上、動きを減らす設定で紙吹雪・輪・縁・光なし、振動は W5 と同じ回数、文字は収まる');
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W6：同時に出る見せ場は1つ',
    function (ctx) {
      return overlapProblems(ctx.root).then(function (r) {
        return listResult(r.bad, '「特大！」は超特大・ドパ級の見せ場が出ている間は出さない' + r.note);
      });
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W6：壊すと気づく',
    function (ctx) {
      var root = ctx.root;
      var bad = [];
      var done = [];
      function must(label, problems) {
        if (problems.length) done.push(label);
        else bad.push(label + 'に気づかない');
      }
      var fx = ui.playFx;
      // (1) 接待にも上乗せ
      var vxOrig = P.vx;
      must('接待にも上乗せ', patch(P, 'vx', function (m) { return m === 'easy' || vxOrig(m); }, function () { return unitModeProblems(root); }));
      // (1') 画面の比べ方も、接待に上乗せの印が付けば気づく（描き直した印の形で確かめる）
      var mk = function (vxMark) { return { vx: vxMark, color: null, shows: [{ show: 'stamp', vx: vxMark, praise: vxMark ? 'x' : null, confetti: 0, html: '' }], reels: [] }; };
      must('接待の画面に上乗せの印', sigProblems({ normal: mk(null), easy: mk('1'), veryEasy: mk('1') }, 'stamp'));
      // (2) 超接待の突入を 3000ms
      var zoneOrig = P.zone;
      must('超接待の突入 3000ms', patch(P, 'zone', function (r, o) {
        if (o && o.vx && o.status === 'enter') {
          var saved = P.MS.normal.enter;
          P.MS.normal.enter = 3000;
          try { return zoneOrig(r, o); } finally { P.MS.normal.enter = saved; }
        }
        return zoneOrig(r, o);
      }, function () { return durationProblems(root).bad; }));
      // (3) 特大の打ち込みを超特大より長くする
      must('長い「特大！」', patch(P.MS.normal, 'big', P.MS.normal.stamp + 200, function () { return durationProblems(root).bad; }));
      // (4) 超接待の大を緑まで
      var ec = fx.expectColors;
      must('超接待の大が緑', patch(fx, 'expectColors', function (id, m) { var r = ec(id, m); return P.vx(m) && labelOf(id) === '大' ? ['blue', 'green'] : r; }, function () { return colorModeProblems().concat(ui.w5 ? ui.w5.colorProblems() : []); }));
      // (5) 動きを減らす設定でも紙吹雪
      var st = document.createElement('style');
      st.textContent = '.fxo[data-soft] .fxo__confetti { display: block !important; }';
      document.head.appendChild(st);
      try {
        must('動きを減らす設定の紙吹雪', reduceProblems(root));
      } finally {
        st.remove();
      }
      // (6) 超接待のほめる文字を速く点滅させる
      var st2 = document.createElement('style');
      st2.textContent = '.fxo[data-vx] .fxo__praise { animation: w6-blink 0.12s linear infinite alternate; } @keyframes w6-blink { from { opacity: 1; } to { opacity: 0.2; } }';
      document.head.appendChild(st2);
      try {
        must('速い点滅', ui.w5 ? ui.w5.cssBlinkProblems() : []);
      } finally {
        st2.remove();
      }
      // (7) 超接待で振動を足す
      must('超接待の振動', patch(P, 'zone', function (r, o) { var h = zoneOrig(r, o); if (o && o.vx && !o.silent) ui.fx.vibrate('homeRun'); return h; }, function () { return vibrateProblems(root); }));
      P.endAll();
      // (8) 「特大！」を超特大・ドパ級の見せ場に重ねて出す（T-1215 の差し戻し）。超接待の超特大の見本では本当に回して確かめる
      var so = fx.showsOver;
      fx.showsOver = function () { return true; };
      var fin = function (r) {
        fx.showsOver = so;
        must('重なる「特大！」', r.bad);
        return listResult(bad, done.length + '通りの壊し方すべてで不合格になった（' + done.join('・') + '）');
      };
      return overlapProblems(root).then(fin, function (e) { fx.showsOver = so; throw e; });
    },
    { screen: 'play' },
  );
})();
