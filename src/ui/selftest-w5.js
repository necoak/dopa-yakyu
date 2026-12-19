// 自己テスト：W5 当たりとドパゾーンの演出（T-1312。D-122・D-124。src/ui/play-show.js・play-fx.js・src/styles/show.css）。
// どれもプレイ画面（全見本）で回る。検査の口は ui.w5（壊す実演が同じ口を使う）。
//
// - 「W5：期待度の色と役（全モード同じ・ガセなし）」：止まる役ごとの最後の色が企画書どおり（特大 赤・超特大 金・ドパ級 虹。
//   それより下は色なし）で、どのモードでも同じ。色は青から1段ずつ上がり、下がらず、最後の色を超えない。溜めの長さは M11 のまま。
//   見本で止めた溜めのリールの色（.reel[data-fx-color]）が時刻表どおり
// - 「W5：ふつうの年の時刻表は M11 と同じ」：FX_TIMING が M11 の値のまま、特大より下の役だけの年の止まる時刻が M11 の式どおり、
//   見せ場・期待度の色・煽りが付かない。スピンの直後のふつうの年の見本では、本当に描いて見せ場が出ないことも見る
// - 「W5：長さの上限・点滅の周期・動きを減らす設定・振動と音」：作りものの時計で演出を最後まで進め、消えるまでの長さが上限
//   （突入 2500・継続 1500〔煽りを含む〕・ドパ級 2000・終了 3000ms）以内、光が灯る間隔が 333ms 以上、CSS のくり返す光の周期と
//   1回の光の山の間隔が 333ms 以上、動きを減らす設定では暗転が弱く放射状の光・画面全体の光・打ち込みの動きがない、
//   振動のパターンが M11 のまま、新しい音の大きさが今の効果音の最大以下
// - 「W5：ゾーンの終了の成果は summary と同じ」：成果の3つの値が summary の写し（伸びは小数1桁）、summary が null なら値なし。
//   終了の見本では、出ている成果が見本の zone イベントの summary と同じ。大会のあとに来たときの演出は1つの step で1回だけ
// - 「W5：早送りで残りがすぐ終わる」：見せ場を出して ui.playFx.skip() で全部消える。煽りの途中で終わらせても結果の瞬間
//   （onReveal）が1回呼ばれる。ゾーンの見本では本当に描き直して早送りし、すぐゾーンの見た目が新しい年になり、結果の文字が短く出て、
//   もう一度の早送りで消える
// - 「W5：煽り（最長の年は煽らない・継続と終了で同じ形・結果の前は出来事を隠す）」（T-1313 の差し戻しで足した (I)(K)(J)）：
//   最長の年は煽らない、同じスピンした年なら継続と終了の煽り（ui.playFx.zoneOpts の値で作る）は文字・ランプ・色まで同じ、
//   結果の前は data-zone-wait で出来事の行（.pnews）が隠れる（煽りの見本では本当に付いている）。
//   (C) 画面全体の光（ui.fx.flash）は長さを JS が入れるので、ui.fx.BIG の ms と @keyframes の山の位置から間隔を測る（上の CSS の検査に含む）
// - 「W5：壊すと気づく」：最後の色を1つずらす・色を下げる（ガセ）・ふつうの年の間隔を変える・突入を長くする・速い点滅を足す・
//   動きを減らす設定で暗転を濃くする・成果を丸めずに出す・早送りで消さない・ドパ級の光を短くする・最長の年にも煽る・
//   継続だけ煽りの色を変える・結果の前に出来事の行を見せる、のそれぞれで上の検査が問題を返す
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var P = ui.playShow;

  // 企画書 W5 の対応（役の名前 → 最後の色）。ここに書いた値で確かめる（UI の表と別に持つ）
  var SPEC_FINAL = { 特大: 'red', 超特大: 'gold', ドパ級: 'rainbow' };
  // W6（T-1314。D-124 (2)）：超接待だけ大も青まで（ほかの役の最後の色はどのモードも上と同じ）
  var SPEC_VX_MODE = 'veryEasy';
  var SPEC_VX_FINAL = { 大: 'blue' };
  var SPEC_ORDER = ['blue', 'green', 'red', 'gold', 'rainbow'];
  // M11 の時刻表（ふつうの年はこれと同じ）と振動
  var M11_TIMING = {
    normal: { firstStop: 480, step: 150, hold: [0, 380, 760, 1150], land: 360 },
    reduce: { firstStop: 60, step: 40, hold: [0, 50, 100, 150], land: 0 },
  };
  var M11_VIB = { homeRun: [45], grandSlam: [70, 50, 120], champion: [90, 60, 90, 60, 180] };
  // 上限（ミリ秒）と、光の間隔の下限
  var CAP = { enter: 2500, continue: 1500, dopa: 2000, end: 3000, stamp: 2000 };
  var MIN_PERIOD_MS = 333;
  // 動きを減らす設定の暗転の濃さの上限（背景の不透明度）
  var SOFT_DARK_MAX = 0.3;
  // 新しい音の大きさの上限（今の効果音のいちばん大きい音の部品と同じ）
  var SOUND_MAX = 0.32;
  var NEW_SOUNDS = ['colorUp', 'zoneTease', 'zoneEnter', 'zoneContinue', 'zoneEnd', 'tick', 'cheer'];
  var SETTLE_MS = 150;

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

  // 作りものの時計（play-show.js の ui.playShow.clock の代わり）。run で全部の予定を時刻の順に進める
  function fakeClock() {
    var q = [];
    var t = 0;
    var n = 0;
    return {
      set: function (fn, ms) { q.push({ id: ++n, at: t + (ms || 0), fn: fn }); return n; },
      clear: function (id) { q = q.filter(function (x) { return x.id !== id; }); },
      now: function () { return t; },
      run: function (each) {
        for (var guard = 0; q.length && guard < 1000; guard++) {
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

  // 試し置きの入れ物（#app の中。見せ場は #app の大きさで出る）
  function sandbox(root) {
    var box = ui.el('div', { class: 'w5-sandbox', 'data-allow-overflow': '', 'aria-hidden': 'true' });
    box.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    root.appendChild(box);
    return box;
  }

  // ---- 期待度の色 ----
  function colorProblems() {
    var bad = [];
    var C = P.COLORS;
    if (!same(C, SPEC_ORDER)) bad.push('色の並び ' + C.join(','));
    modes().forEach(function (mode) {
      ids().forEach(function (id) {
        var got = ui.playFx.expectColors(id, mode);
        var want = SPEC_FINAL[labelOf(id)] || (mode === SPEC_VX_MODE ? SPEC_VX_FINAL[labelOf(id)] : null) || null;
        var last = got.length ? got[got.length - 1] : null;
        if (last !== want) bad.push(mode + ' の' + labelOf(id) + 'の最後の色 ' + last + '（' + want + ' のはず）');
        if (got.length && !same(got, SPEC_ORDER.slice(0, got.length))) bad.push(mode + ' の' + labelOf(id) + 'の色の上がり方 ' + got.join('→'));
      });
    });
    return bad;
  }

  // 溜めの間の色：始まりは青、下がらず、1段ずつ、止まる前に最後の色に着き、最後の色を超えない。溜めの長さは M11 のまま
  function scheduleProblems() {
    var bad = [];
    ['normal', 'reduce'].forEach(function (m) {
      ids().forEach(function (id) {
        var colors = ui.playFx.expectColors(id);
        var tl = ui.playFx.timeline([id], m);
        var x = tl.reels[0];
        if (x.stopAt - x.holdFrom !== M11_TIMING[m].hold[x.level]) bad.push(m + ' の' + labelOf(id) + 'の溜め ' + (x.stopAt - x.holdFrom) + 'ms');
        var prev = -1;
        for (var t = x.holdFrom - 5; t <= x.stopAt + 5; t += 2) {
          var c = ui.playFx.colorAt(x, t, m);
          var inHold = t >= x.holdFrom && t < x.stopAt;
          if (!colors.length || !inHold) {
            if (c !== -1) { bad.push(m + ' の' + labelOf(id) + 'が溜めの外で色 ' + c); break; }
            continue;
          }
          if (prev === -1 && c !== 0) { bad.push(m + ' の' + labelOf(id) + 'の始まりの色 ' + c); break; }
          if (c < prev) { bad.push(m + ' の' + labelOf(id) + 'の色が下がる（ガセ）'); break; }
          if (c > prev + 1 && prev >= 0) { bad.push(m + ' の' + labelOf(id) + 'の色が段を飛ばす'); break; }
          if (c >= colors.length) { bad.push(m + ' の' + labelOf(id) + 'の色が最後の色を超える'); break; }
          prev = c;
        }
        if (colors.length && prev !== colors.length - 1) bad.push(m + ' の' + labelOf(id) + 'が最後の色に着かない（' + prev + '）');
      });
    });
    return bad;
  }

  // 見本で止めた溜めのリールの色が時刻表どおり
  function frozenColorProblems(root, frozen, mode) {
    var bad = [];
    var nodes = Array.prototype.slice.call(root.querySelectorAll('.reel[data-reel]'));
    var tl = ui.playFx.timeline(nodes.map(function (n) { return n.getAttribute('data-outcome'); }), undefined, mode);
    var at = ui.playFx.freezeTime(tl, frozen);
    if (at === null) return bad;
    var top = null;
    tl.reels.forEach(function (x, i) {
      var c = ui.playFx.colorAt(x, at, mode);
      var want = c >= 0 ? ui.playFx.expectColors(x.outcome, mode)[c] : null;
      var got = nodes[i].getAttribute('data-fx-color');
      if (got !== want) bad.push(i + '本目の色 ' + got + '（' + want + ' のはず）');
      if (want) top = want;
    });
    var sec = root.querySelector('.play');
    if (sec && sec.getAttribute('data-fx-color') !== top) bad.push('台の色 ' + sec.getAttribute('data-fx-color') + '（' + top + ' のはず）');
    var m = /^color-(\d)$/.exec(frozen);
    if (m && top !== P.COLORS[Number(m[1])]) bad.push('見本 ' + frozen + ' の色が ' + top);
    if (frozen === 'vx-blue' && top !== 'blue') bad.push('見本 vx-blue の色が ' + top + '（超接待の大は blue のはず）');
    return bad;
  }

  // ---- ふつうの年 ----
  function timelineProblems() {
    var bad = [];
    var T = ui.playFx.TIMING;
    if (!same(T, M11_TIMING)) bad.push('FX_TIMING が M11 と違う ' + JSON.stringify(T.normal));
    var list = ids();
    var big = list.indexOf(cfg().slot.homeRunOrBetterFrom) - 1; // 特大
    var plain = list.slice(0, big);
    var sets = [plain.slice(0, 1).concat(plain, plain).slice(0, 6), plain.slice().reverse().concat(plain).slice(0, 5), [plain[0], plain[0], plain[0], plain[0], plain[0], plain[0]]];
    ['normal', 'reduce'].forEach(function (m) {
      var M = M11_TIMING[m];
      sets.forEach(function (outs) {
        var tl = ui.playFx.timeline(outs, m);
        var t = 0;
        outs.forEach(function (id, i) {
          var hold = M.hold[Math.max(0, list.indexOf(id) - big + 1)] || 0;
          t = (i === 0 ? M.firstStop : t + M.step) + hold;
          if (tl.reels[i].stopAt !== t) bad.push(m + ' ' + outs.join(',') + ' の ' + i + '本目 ' + tl.reels[i].stopAt + 'ms（' + t + 'ms のはず）');
        });
        if (tl.end !== t + M.land) bad.push(m + ' の終わり ' + tl.end + 'ms（' + (t + M.land) + 'ms のはず）');
      });
    });
    plain.forEach(function (id) {
      if (ui.playFx.landingShow(id)) bad.push(labelOf(id) + 'に見せ場が付く');
      if (ui.playFx.expectColors(id).length) bad.push(labelOf(id) + 'に期待度の色が付く');
    });
    if (ui.playFx.zoneTease(null, 1)) bad.push('ゾーンの出入りのない年に煽りが付く');
    return bad;
  }

  // ---- 長さ・光の間隔・動きを減らす設定 ----
  // 作りものの時計で1つの演出を最後まで進める。{ total, lights: [時刻], reveals }
  function runShow(root, kind, m) {
    var box = sandbox(root);
    var machine = ui.el('div', { class: 'play__machine' });
    machine.style.cssText = 'position:absolute;inset:20% 0;';
    box.appendChild(machine);
    try {
      return withClock(function (c) {
        var reveals = 0;
        var o = { motion: m, silent: true, onReveal: function () { reveals++; } };
        var h;
        if (kind === 'stamp') h = P.stamp(machine, { motion: m, label: '超特大！', gain: 9.9 });
        else if (kind === 'dopa') h = P.dopa(box, { motion: m, silent: true, label: 'ドパ級！！', gain: 9.9 });
        else {
          o.status = kind === 'tease-end' ? 'end' : kind === 'tease' ? 'continue' : kind === 'tease-reenter' ? 'reenter' : kind;
          o.years = 2;
          o.tone = 1;
          o.summary = { years: 1, bigHits: 0, gain: 1 };
          o.tease = kind === 'tease' || kind === 'tease-end' || kind === 'tease-reenter';
          h = P.zone(box, o);
        }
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
        return { total: end === null ? c.now() : end, lights: lights, reveals: reveals, done: h.done };
      });
    } finally {
      box.remove();
    }
  }

  // M12 の Z3（T-1321）：再突入は煽りのない年は突入の上限、煽りのある年は終了と同じ上限（煽り＋結果 3.0 秒）
  var KINDS = { enter: 'enter', tease: 'continue', 'tease-end': 'end', continue: 'continue', end: 'end', reenter: 'enter', 'tease-reenter': 'end', dopa: 'dopa', stamp: 'stamp' };

  function durationProblems(root) {
    var bad = [];
    var notes = [];
    ['normal', 'reduce'].forEach(function (m) {
      Object.keys(KINDS).forEach(function (kind) {
        var r = runShow(root, kind, m);
        var cap = CAP[KINDS[kind]];
        if (!r.done) bad.push(m + ' の ' + kind + ' が終わらない');
        if (r.total > cap) bad.push(m + ' の ' + kind + ' が ' + r.total + 'ms（上限 ' + cap + 'ms）');
        for (var i = 1; i < r.lights.length; i++) {
          if (r.lights[i] - r.lights[i - 1] < MIN_PERIOD_MS) bad.push(m + ' の ' + kind + ' の光の間隔 ' + (r.lights[i] - r.lights[i - 1]) + 'ms');
        }
        if (KINDS[kind] !== 'stamp' && KINDS[kind] !== 'dopa' && r.reveals !== 1) bad.push(m + ' の ' + kind + ' の結果の瞬間が ' + r.reveals + '回');
        if (m === 'normal' && (kind === 'enter' || kind === 'tease' || kind === 'dopa')) notes.push(kind + ' ' + r.total + 'ms');
      });
    });
    var Z = ui.playFx.ZONE_BANNER_MS.normal;
    if (Z.enter > CAP.enter || Z.continue > CAP.continue || Z.end > CAP.end || Z.reenter > CAP.end) bad.push('ZONE_BANNER_MS ' + JSON.stringify(Z));
    return { bad: bad, notes: notes };
  }

  function secs(v) {
    v = String(v || '').trim();
    return /ms$/.test(v) ? parseFloat(v) / 1000 : parseFloat(v) || 0;
  }

  function eachRule(fn) {
    function walk(rules, reduce) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        // 1: 文の規則（入れ子の規則を持てる）、4: @media、7: @keyframes（中は見ない）、12: @supports
        if (r.type === 1 || r.type === 7) fn(r, reduce);
        if (r.type === 7 || !r.cssRules || !r.cssRules.length) continue;
        walk(r.cssRules, reduce || (r.type === 4 && /reduced-motion/.test(r.media.mediaText)));
      }
    }
    Array.prototype.forEach.call(document.styleSheets, function (sh) {
      try {
        walk(sh.cssRules, false);
      } catch (e) {
        // 読めない（外部の）表は使っていない
      }
    });
  }

  // CSS の光：演出の要素のくり返すアニメーションの周期と、1回のアニメーションの不透明度の山の間隔が 333ms 以上
  var FX_SELECTOR = /fxo|fx-|zone|reel|flash|play__machine|flag--zone/;
  function cssBlinkProblems() {
    var bad = [];
    var frames = {};
    eachRule(function (r) { if (r.type === 7) frames[r.name] = r; });
    eachRule(function (r, reduce) {
      if (reduce || r.type !== 1 || !FX_SELECTOR.test(r.selectorText)) return;
      var st = r.style;
      var names = (st.animationName || '').split(',');
      var durs = (st.animationDuration || '').split(',');
      if (!st.animationName || st.animationName === 'none' || !st.animationDuration) return;
      var its = (st.animationIterationCount || '1').split(',');
      var dirs = (st.animationDirection || 'normal').split(',');
      names.forEach(function (raw, i) {
        var name = raw.trim();
        var d = secs(durs[i % durs.length]) * 1000;
        var it = (its[i % its.length] || '1').trim();
        var alt = /alternate/.test(dirs[i % dirs.length] || '');
        if ((it === 'infinite' || parseFloat(it) > 1) && d * (alt ? 2 : 1) < MIN_PERIOD_MS) bad.push(r.selectorText + ' の ' + name + ' の周期 ' + Math.round(d * (alt ? 2 : 1)) + 'ms');
        var gap = peakGap(frames[name], d);
        if (gap !== null && gap < MIN_PERIOD_MS) bad.push(r.selectorText + ' の ' + name + ' の光の山の間隔 ' + Math.round(gap) + 'ms');
      });
    });
    return bad.concat(flashPeriodProblems(frames));
  }

  // @keyframes の不透明度の山（前後より明るい所）のいちばん短い間隔（ミリ秒。d は長さ）。山が1つ以下なら null
  function peakGap(kf, d) {
    if (!kf) return null;
    var pts = [];
    Array.prototype.forEach.call(kf.cssRules, function (k) {
      var o = k.style.opacity;
      if (o === '') return;
      k.keyText.split(',').forEach(function (p) {
        p = p.trim();
        pts.push([p === 'from' ? 0 : p === 'to' ? 1 : parseFloat(p) / 100, parseFloat(o)]);
      });
    });
    pts.sort(function (a, b) { return a[0] - b[0]; });
    var peaks = [];
    for (var j = 0; j < pts.length; j++) {
      var lo = j === 0 ? -1 : pts[j - 1][1];
      var hi = j === pts.length - 1 ? -1 : pts[j + 1][1];
      if (pts[j][1] > lo && pts[j][1] > hi) peaks.push(pts[j][0]);
    }
    var min = null;
    for (var q = 1; q < peaks.length; q++) {
      var g = (peaks[q] - peaks[q - 1]) * d;
      if (min === null || g < min) min = g;
    }
    return min;
  }

  // (C) 画面全体の光（ui.fx.flash）は長さを style.animationDuration で入れるので、CSS の規則には長さがない。
  // ui.fx.BIG の ms（動きを減らす設定は softMs）と、その光の @keyframes の山の位置から間隔を測る
  function flashPeriodProblems(frames) {
    var bad = [];
    Object.keys(ui.fx.BIG).forEach(function (name) {
      [false, true].forEach(function (soft) {
        var h = patch(ui.fx, 'reduced', function () { return soft; }, function () { return ui.fx.flash(name, { hold: false }); });
        if (!h) return;
        var anim = getComputedStyle(h.node).animationName;
        var ms = soft ? ui.fx.BIG[name].softMs : ui.fx.BIG[name].ms;
        h.remove();
        var gap = peakGap(frames[anim], ms);
        if (!frames[anim]) bad.push(name + ' の光の @keyframes ' + anim + ' がない');
        else if (gap !== null && gap < MIN_PERIOD_MS) bad.push(name + (soft ? '（弱い光）' : '') + ' の光の山の間隔 ' + Math.round(gap) + 'ms（' + anim + '、' + ms + 'ms）');
      });
    });
    return bad;
  }

  function alphaOf(color) {
    var m = /rgba?\(([^)]+)\)/.exec(color || '');
    if (!m) return color === 'transparent' ? 0 : 1;
    var parts = m[1].split(/[,\s/]+/).filter(Boolean);
    return parts.length >= 4 ? parseFloat(parts[3]) : 1;
  }

  // 動きを減らす設定：暗転が弱く、放射状の光・画面全体の光・打ち込みの動きがない。時刻表は暗転・煽りなしで短い
  function reduceProblems(root) {
    var bad = [];
    var R = P.MS.reduce;
    var N = P.MS.normal;
    if (R.dopaDark || R.enterDark || R.reveal || R.count || R.lamps.length > 1) bad.push('動きを減らす設定の時刻表に暗転・煽り・数え上げ ' + JSON.stringify(R));
    ['stamp', 'dopa', 'enter'].forEach(function (k) { if (!(R[k] <= N[k])) bad.push('動きを減らす設定の ' + k + ' が長い'); });
    ['cont', 'end'].forEach(function (k) { if (!(R.reveal + R[k] <= N.reveal + N[k])) bad.push('動きを減らす設定の ' + k + ' が長い'); });
    var box = sandbox(root);
    try {
      withClock(function () {
        var shows = [P.zone(box, { status: 'enter', years: 1, motion: 'reduce', silent: true }), P.dopa(box, { motion: 'reduce', silent: true, label: 'ドパ級！！', gain: 1 }), P.zone(box, { status: 'continue', years: 2, tease: true, motion: 'reduce', silent: true })];
        shows.forEach(function (h) {
          var n = h.node;
          var what = n.getAttribute('data-show');
          if (!n.hasAttribute('data-soft')) bad.push(what + ' に弱める印がない');
          var dark = n.querySelector('.fxo__dark');
          if (dark && getComputedStyle(dark).display !== 'none' && alphaOf(getComputedStyle(dark).backgroundColor) * Number(getComputedStyle(dark).opacity) > SOFT_DARK_MAX) bad.push(what + ' の暗転が濃い');
          var rays = n.querySelector('.fxo__rays');
          if (rays && getComputedStyle(rays).display !== 'none') bad.push(what + ' に放射状の光');
          if (getComputedStyle(n, '::before').display !== 'none' && getComputedStyle(n, '::before').content !== 'none') bad.push(what + ' に画面全体の光');
          var card = n.querySelector('.fxo__card');
          if (card && getComputedStyle(card).animationName !== 'none') bad.push(what + ' の文字が動く（' + getComputedStyle(card).animationName + '）');
          if (n.querySelector('.fxo__lamps')) bad.push(what + ' に煽りのランプ');
          h.end();
        });
      });
    } finally {
      box.remove();
    }
    Object.keys(M11_VIB).forEach(function (k) { if (!ui.fx.BIG[k] || !same(ui.fx.BIG[k].vib, M11_VIB[k])) bad.push(k + ' の振動のパターンが M11 と違う'); });
    return bad;
  }

  // 新しい音の大きさ（作りものの AudioContext に渡した音量のいちばん大きい値）
  function soundProblems() {
    var bad = [];
    var g = globalThis;
    var desc = Object.getOwnPropertyDescriptor(g, 'AudioContext');
    var wasMuted = ui.sound.muted();
    var peak = 0;
    function param() {
      var rec = function (v) { if (v > peak) peak = v; };
      return { value: 0, setValueAtTime: rec, exponentialRampToValueAtTime: rec };
    }
    function node(x) {
      x = x || {};
      x.connect = x.start = x.stop = function () {};
      return x;
    }
    Object.defineProperty(g, 'AudioContext', {
      configurable: true,
      writable: true,
      value: function () {
        this.state = 'running';
        this.currentTime = 0;
        this.sampleRate = 800;
        this.destination = node();
        this.resume = this.suspend = this.close = function () { return Promise.resolve(); };
        var self = this;
        this.createOscillator = function () { return node({ frequency: { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} } }); };
        this.createBiquadFilter = function () { return node({ frequency: { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} }, Q: {} }); };
        this.createBuffer = function (c, len) { return { getChannelData: function () { return new Float32Array(len); } }; };
        this.createBufferSource = function () { return node(); };
        // 音量は ここで作る gain の値（1音ずつの音量）を見る
        this.createGain = function () { return node({ gain: param() }); };
        return self;
      },
    });
    try {
      ui.sound.reset();
      ui.sound.setMuted(false, null);
      ui.sound.unlock();
      NEW_SOUNDS.forEach(function (name) {
        [0, 2, 4].forEach(function (lv) {
          peak = 0;
          if (!ui.sound.play(name, { zone: true, level: lv })) bad.push(name + ' が鳴らない');
          if (peak > SOUND_MAX) bad.push(name + ' の音量 ' + peak);
        });
      });
    } finally {
      if (desc) Object.defineProperty(g, 'AudioContext', desc);
      else delete g.AudioContext;
      ui.sound.reset();
      ui.sound.setMuted(wasMuted, null);
    }
    return bad;
  }

  // ---- 終了の成果 ----
  function gainWant(v) {
    return '+' + String(Math.round(v * 10) / 10);
  }

  function shownSummary(node) {
    var out = {};
    Array.prototype.forEach.call(node.querySelectorAll('[data-sum]'), function (r) { out[r.getAttribute('data-sum')] = r.querySelector('.fxo__row-value').textContent; });
    return out;
  }

  function summaryWant(sum) {
    return sum ? { years: sum.years + '年', bigHits: sum.bigHits + '本', gain: gainWant(sum.gain) } : {};
  }

  function summaryProblems(root) {
    var bad = [];
    var box = sandbox(root);
    try {
      [{ years: 2, bigHits: 3, gain: 12.345 }, { years: 1, bigHits: 0, gain: 7.96 }, { years: 3, bigHits: 11, gain: 104.05 }, null].forEach(function (sum) {
        var h = P.zone(box, { status: 'end', tone: 1, summary: sum, held: true, silent: true });
        var got = shownSummary(h.node);
        if (!same(got, summaryWant(sum))) bad.push('成果 ' + JSON.stringify(got) + '（' + JSON.stringify(summaryWant(sum)) + ' のはず）');
        if (h.node.textContent.indexOf(P.WORDS.end) !== 0) bad.push('「' + P.WORDS.end + '」がない');
        h.end();
      });
    } finally {
      box.remove();
    }
    return bad;
  }

  // 見本で出ている終了の成果が、その step の zone イベントの summary と同じ
  function shownSummaryProblems(root, events) {
    var ev = ui.playFx.zoneEvent(events);
    var node = root.querySelector('.fxo--zone[data-show="end"]');
    if (!ev || ev.status !== 'end' || !node) return [];
    var got = shownSummary(node);
    return same(got, summaryWant(ev.summary)) ? [] : ['見本の成果 ' + JSON.stringify(got) + '（summary ' + JSON.stringify(ev.summary) + '）'];
  }

  // 大会のあとに来たときの演出：1つの step で1回だけ（確認用の URL では出さない）
  function arriveProblems(root) {
    var bad = [];
    var params = ui.params;
    var box = sandbox(root);
    var events = [{ type: 'zone', status: 'continue', years: 2, cause: null }];
    try {
      if (P.arrive(box, { events: events, state: null }, events[0])) bad.push('確認用の URL で大会のあとの演出が出た');
      ui.params = { screen: 'play', preset: 'x', seed: 1, selftest: false, sim: null };
      if (P.arrive(box, { events: events, state: null }, events[0])) bad.push('?preset で開いたのに大会のあとの演出が出た');
      // ふつうに開いたときの params（parseParams('')。screen はタイトル）のまま確かめる（T-1313 の差し戻し）
      ui.params = ui.parseParams('');
      if (!P.arrive(box, { events: events, state: null }, events[0]) || !box.querySelector('.fxo--zone')) bad.push('大会のあとの演出が出ない');
      if (P.arrive(box, { events: events, state: null }, events[0])) bad.push('同じ step で2回出た');
    } finally {
      ui.params = params;
      P.endAll();
      box.remove();
    }
    return bad;
  }

  // ---- 煽り：(I) 最長の年は煽らない、(K) 継続と終了（と M12 の再突入）で煽りの形が同じ、(J) 結果の前は出来事の行が隠れる ----
  // 再突入は ui.playFx.zoneNotice の知らせの形（years 1、終わったゾーンの成果）
  function zev(status, y, sum) {
    if (status === 'reenter') return { status: 'reenter', years: 1, cause: 'jackpot', summary: sum };
    return { type: 'zone', status: status, years: status === 'end' ? 0 : y + 1, summary: status === 'end' ? sum : undefined };
  }

  function teaseProblems(root) {
    var bad = [];
    var max = cfg().zone.maxYears;
    ['continue', 'end', 'reenter'].forEach(function (status) {
      for (var y = 1; y <= max; y++) {
        var o = ui.playFx.zoneOpts(zev(status, y, { years: y, bigHits: 0, gain: 1 }), y);
        if (o.tease !== y < max) bad.push(status + ' のスピンした年 ' + y + '（最長 ' + max + '）の煽り ' + o.tease);
      }
    });
    if (ui.playFx.zoneTease({ type: 'zone', status: 'enter', years: 1 }, 1)) bad.push('突入に煽りが付く');
    // 同じスピンした年なら、継続と終了と再突入の煽り（run が渡すのと同じ値で作る）は文字・ランプ・色・印まで同じ
    var box = sandbox(root);
    try {
      withClock(function () {
        for (var y = 1; y < max; y++) {
          var looks = ['continue', 'end', 'reenter'].map(function (status) {
            var o = ui.playFx.zoneOpts(zev(status, y, { years: y, bigHits: 2, gain: 9 }), y);
            o.motion = 'normal';
            o.silent = true;
            var h = P.zone(box, o);
            var n = h.node;
            var look = n.getAttribute('data-show') + '|' + n.getAttribute('data-tone') + '|' + n.getAttribute('data-step') + '|' + n.innerHTML;
            h.end();
            return look;
          });
          if (looks[0] !== looks[1]) bad.push('スピンした年 ' + y + ' の煽りの形が継続と終了で違う');
          if (looks[0] !== looks[2]) bad.push('スピンした年 ' + y + ' の煽りの形が継続と再突入で違う');
          if (looks[0].indexOf('tease') !== 0) bad.push('スピンした年 ' + y + ' に煽りがない');
        }
      });
    } finally {
      box.remove();
    }
    return bad;
  }

  // 結果を出すまでは出来事の行が隠れる（data-zone-wait）。煽りの見本では本当に付いている
  function waitProblems(root, frozen) {
    var bad = [];
    var sec = root.querySelector('.play');
    var news = root.querySelector('.pnews');
    if (!sec) return bad;
    var had = sec.hasAttribute('data-zone-wait');
    if (frozen === 'zone-tease' && !had) bad.push('煽りの見本に data-zone-wait がない');
    if (frozen === 'zone' && had) bad.push('結果の見本に data-zone-wait が残る');
    if (!news) return bad;
    // 動きを減らす設定では全部の要素に 1ms の transition が付き、visibility はその間 visible のままなので、測る間だけ止める
    var tr = news.style.getPropertyValue('transition');
    news.style.setProperty('transition', 'none', 'important');
    sec.setAttribute('data-zone-wait', '1');
    if (getComputedStyle(news).visibility !== 'hidden') bad.push('data-zone-wait の間も出来事の行が見える');
    if (!had) sec.removeAttribute('data-zone-wait');
    getComputedStyle(news).visibility;
    news.style.removeProperty('transition');
    if (tr) news.style.setProperty('transition', tr);
    return bad;
  }

  // ---- 早送り ----
  function skipProblems(root) {
    var bad = [];
    var box = sandbox(root);
    var reveals = 0;
    try {
      var machine = root.querySelector('.play__machine') || box;
      P.zone(box, { status: 'continue', years: 2, tone: 1, tease: true, silent: true, motion: 'normal', onReveal: function (early) { reveals += early ? 1 : 100; } });
      P.stamp(machine, { label: '超特大！', gain: 3, motion: 'normal' });
      P.dopa(box, { label: 'ドパ級！！', gain: 3, motion: 'normal', silent: true });
      if (!P.showing()) bad.push('見せ場が出ない');
      var running = ui.playFx.running();
      if (running) P.endAll();
      else if (!ui.playFx.skip()) bad.push('skip() が見せ場を見つけない');
      if (P.showing() || root.querySelector('.fxo:not([data-held])')) bad.push('早送りしても見せ場が残る');
      if (reveals !== 1) bad.push('煽りの途中で終わらせたときの結果の瞬間が ' + reveals);
    } finally {
      P.endAll();
      box.remove();
    }
    return bad;
  }

  ui.w5 = {
    colorProblems: colorProblems,
    scheduleProblems: scheduleProblems,
    timelineProblems: timelineProblems,
    durationProblems: durationProblems,
    cssBlinkProblems: cssBlinkProblems,
    reduceProblems: reduceProblems,
    summaryProblems: summaryProblems,
    skipProblems: skipProblems,
    teaseProblems: teaseProblems,
    waitProblems: waitProblems,
  };

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  ui.registerSelfTest(
    'W5：期待度の色と役（全モード同じ・ガセなし）',
    function (ctx) {
      var bad = colorProblems().concat(scheduleProblems());
      var section = ctx.root.querySelector('.play');
      var frozen = section && section.getAttribute('data-fx-frozen');
      var st = (ui.currentContext() || {}).state;
      if (frozen && /^(color-\d|hold|spin|partial|vx-blue)$/.test(frozen)) bad = bad.concat(frozenColorProblems(ctx.root, frozen, st && st.mode));
      var map = ids()
        .filter(function (id) { return ui.playFx.expectColors(id).length; })
        .map(function (id) { return labelOf(id) + '→' + ui.playFx.expectColors(id).slice(-1)[0]; });
      return listResult(bad, map.join('・') + '（' + modes().length + 'モード同じ。超接待だけ大→blue。青から1段ずつ）' + (frozen ? '、見本 ' + frozen + ' の色は時刻表どおり' : ''));
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W5：ふつうの年の時刻表は M11 と同じ',
    function (ctx) {
      var bad = timelineProblems();
      var c = ui.currentContext();
      var note = '';
      var root = ctx.root;
      // スピンの直後のふつうの年（見せ場の役もゾーンの出入りもない）なら、描き直して早送りし、見せ場が出ないことを見る
      var sp = c && c.fresh && !c.fxFreeze ? ui.findEvent(c.events, 'spin') : null;
      var plainYear = sp && !ui.playFx.zoneEvent(c.events) && !sp.reels.some(function (r) { return ui.playFx.expectColors(r.outcome).length; });
      if (!plainYear) return listResult(bad, '式どおり（M11 の FX_TIMING）');
      ui.show('play', c);
      ui.playFx.skip();
      return wait(SETTLE_MS).then(function () {
        if (root.querySelector('.fxo, [data-fx-color], [data-zone-tone]')) bad.push('ふつうの年に見せ場・色の印が出た');
        note = '、この見本（ふつうの年）で見せ場なし';
        return listResult(bad, '式どおり（M11 の FX_TIMING）' + note);
      });
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W5：長さの上限・点滅の周期・動きを減らす設定・振動と音',
    function (ctx) {
      var d = durationProblems(ctx.root);
      var bad = d.bad.concat(cssBlinkProblems(), reduceProblems(ctx.root), soundProblems());
      return listResult(bad, d.notes.join('・') + '（上限以内）、光の間隔 ' + MIN_PERIOD_MS + 'ms 以上、動きを減らす設定で弱まる、振動は M11 のまま、音量 ' + SOUND_MAX + ' 以下');
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W5：煽り（最長の年は煽らない・継続と終了で同じ形・結果の前は出来事を隠す）',
    function (ctx) {
      var sec = ctx.root.querySelector('.play');
      var frozen = sec && sec.getAttribute('data-fx-frozen');
      var bad = teaseProblems(ctx.root).concat(waitProblems(ctx.root, frozen));
      return listResult(bad, '最長 ' + cfg().zone.maxYears + '年目は煽らない、継続と終了の煽りは同じ形と色、結果の前は出来事の行を隠す' + (frozen === 'zone-tease' ? '（煽りの見本で隠れている）' : ''));
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W5：ゾーンの終了の成果は summary と同じ',
    function (ctx) {
      var c = ui.currentContext() || {};
      var bad = summaryProblems(ctx.root).concat(shownSummaryProblems(ctx.root, c.events), arriveProblems(ctx.root));
      var ev = ui.playFx.zoneEvent(c.events);
      return listResult(bad, '成果は summary の写し（伸びは小数1桁、null なら値なし）' + (ev && ev.status === 'end' && ctx.root.querySelector('.fxo--zone[data-show="end"]') ? '、見本の成果 ' + JSON.stringify(ev.summary) : '') + '、大会のあとの演出は1回');
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'W5：早送りで残りがすぐ終わる',
    function (ctx) {
      var root = ctx.root;
      var bad = skipProblems(root);
      var c = ui.currentContext();
      var ev = c && ui.playFx.zoneEvent(c.events);
      // 次の画面が年の始めの発表（regular）なら、ゾーンの知らせはその画面で見せる（M12 の Z2。play-fx.js の zoneHere）ので、ここでは回さない
      if (!c || !c.fresh || !ev || !root.querySelector('.reel[data-outcome]') || ui.screenFor(c.state, c.events) === 'regular') return listResult(bad, '見せ場は skip() ですぐ消え、煽りの途中でも結果の瞬間は1回');
      // ゾーンの見本：本当に描き直して回し、早送りする
      var plain = {};
      Object.keys(c).forEach(function (k) { if (k !== 'fxFreeze') plain[k] = c[k]; });
      var game = ui.game;
      var undo = ui.forceMotion('normal');
      var restore = function () {
        undo();
        ui.game = game;
        ui.show('play', c);
        if (!c.fxFreeze) ui.playFx.skip();
        return wait(SETTLE_MS).then(function () { ui.fx.clear(); });
      };
      try {
        ui.show('play', plain);
        var sec = root.querySelector('.play');
        if (!ui.playFx.running()) bad.push('描き直しても演出が始まらない');
        ui.playFx.skip();
        if (sec.hasAttribute('data-zone-fx') || sec.hasAttribute('data-zone-tone') || root.querySelector('[data-flag="zone-spin"]')) bad.push('早送りしてもスピンした年のゾーンの見た目が残る');
      } catch (e) {
        bad.push('例外 ' + (e && e.message));
      }
      return wait(30)
        .then(function () {
          var q = root.querySelector('.fxo--zone:not([data-held])');
          if (!q || q.getAttribute('data-show') !== ev.status || !q.hasAttribute('data-quick')) bad.push('早送りのあとの結果の文字 ' + (q && q.getAttribute('data-show')) + '（' + ev.status + ' のはず）');
          if (!ui.playFx.skip() || root.querySelector('.fxo:not([data-held])')) bad.push('もう一度の早送りで結果の文字が消えない');
        })
        .then(restore, function (e) { bad.push('例外 ' + (e && e.message)); return restore(); })
        .then(function () {
          return listResult(bad, '見せ場は skip() ですぐ消え、ゾーン（' + ev.status + '）の年は早送りですぐ新しい年の見た目と短い結果の文字、もう一度で消える');
        });
    },
    { screen: 'play' },
  );

  // ---- 壊すと気づく ----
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

  ui.registerSelfTest(
    'W5：壊すと気づく',
    function (ctx) {
      var root = ctx.root;
      var bad = [];
      var done = [];
      function must(label, problems) {
        if (problems.length) done.push(label);
        else bad.push(label + 'に気づかない');
      }
      var fx = ui.playFx;
      // (1) 最後の色を1つずらす（超特大を虹まで）
      var hr = cfg().slot.homeRunOrBetterFrom;
      var ec = fx.expectColors;
      must('最後の色のずれ', patch(fx, 'expectColors', function (id, m) { return id === hr ? P.COLORS.slice() : ec(id, m); }, colorProblems));
      // (2) 色を途中で下げる（ガセ）
      var ca = fx.colorAt;
      must('色が下がる', patch(fx, 'colorAt', function (x, t, m) { var c = ca(x, t, m); return c > 0 && t > x.stopAt - 20 ? c - 1 : c; }, scheduleProblems));
      // (3) ふつうの年の間隔を変える
      var T = fx.TIMING.normal;
      must('ふつうの年の時刻表の変化', patch(T, 'step', T.step + 20, timelineProblems));
      // (4) 突入を長くする
      must('突入の長さ', patch(P.MS.normal, 'enter', CAP.enter + 100, function () { return durationProblems(root).bad; }));
      // (5) 速い点滅を足す
      var st = document.createElement('style');
      st.textContent = '.fxo__lamp[data-on] { animation: w5-blink 0.12s linear infinite alternate; } @keyframes w5-blink { from { opacity: 1; } to { opacity: 0.2; } }';
      document.head.appendChild(st);
      try {
        must('速い点滅', cssBlinkProblems());
      } finally {
        st.remove();
      }
      // (6) 動きを減らす設定でも濃い暗転
      var st2 = document.createElement('style');
      st2.textContent = '.fxo[data-soft] .fxo__dark { background: rgba(0, 0, 0, 0.85) !important; opacity: 1 !important; }';
      document.head.appendChild(st2);
      try {
        must('動きを減らす設定の濃い暗転', reduceProblems(root));
      } finally {
        st2.remove();
      }
      // (7) 成果を丸めずに出す
      must('丸めない成果', patch(ui, 'gainText', function (v) { return String(v); }, function () { return summaryProblems(root); }));
      // (9) ドパ級の光を短くして山の間隔を詰める（(C)：長さは JS が入れる）
      must('短いドパ級の光', patch(ui.fx.BIG.grandSlam, 'ms', 500, cssBlinkProblems));
      // (10) 最長の年にも煽る（(I)）
      must('最長の年の煽り', patch(fx, 'zoneTease', function (ev) { return !!ev && ev.status !== 'enter'; }, function () { return teaseProblems(root); }));
      // (11) 煽りの色を継続だけ新しい年にする（(K)）
      var zo = fx.zoneOpts;
      must('継続と終了で違う煽りの色', patch(fx, 'zoneOpts', function (ev, y) { var o = zo(ev, y); if (ev.status === 'continue') o.tone = ev.years; return o; }, function () { return teaseProblems(root); }));
      // (12) 結果の前に出来事の行を隠さない（(J)）
      if (root.querySelector('.pnews')) {
        var st3 = document.createElement('style');
        st3.textContent = '.play[data-zone-wait] .pnews { visibility: visible !important; }';
        document.head.appendChild(st3);
        try {
          must('隠さない出来事の行', waitProblems(root, null));
        } finally {
          st3.remove();
        }
      }
      // (8) 早送りで見せ場を消さない
      must('早送りで消えない見せ場', patch(P, 'endAll', function () { return true; }, function () { return skipProblems(root); }));
      P.endAll();
      return listResult(bad, done.length + '通りの壊し方すべてで不合格になった（' + done.join('・') + '）');
    },
    { screen: 'play' },
  );
})();
