// リールの演出の自己テスト（play-fx.js から移した。T-1312：本番の1枚に入れないため）
// ---- 自己テスト（?screen=play&selftest） ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 止まる瞬間の動きが終わるのを待つ余り（ミリ秒）
  var SETTLE_EXTRA_MS = 120;

  function attrs(root, sel, name) {
    return Array.prototype.map.call(root.querySelectorAll(sel), function (n) { return n.getAttribute(name); });
  }

  function each(root, sel, fn) {
    Array.prototype.forEach.call(root.querySelectorAll(sel), fn);
  }

  function shown(n) {
    if (!n.getClientRects().length) return false;
    var cs = getComputedStyle(n);
    return cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
  }

  function look(n, pseudo) {
    var cs = getComputedStyle(n, pseudo || null);
    return [cs.backgroundImage, cs.backgroundColor, cs.borderColor, cs.color, cs.boxShadow].join('|');
  }

  // 回っている間に結果を先に見せていないか（T-404。data 属性ではなく、CSS が当たった見た目で確かめる）：
  // 回っているリールの役の絵柄・役名・伸び・才の印・役の光、リールと台の色（役で変わらない）、
  // 出来事・タグ・倍率・ヒント・新しい特殊能力、止まっていない能力の UP と値（伸びる前の値、D-046）
  function hiddenProblems(root, spin) {
    var bad = [];
    // W6：超接待の画面か（.play[data-vx]。play.js が state.mode から付ける）
    var vx = !!root.querySelector('.play[data-vx]');
    var section = root.querySelector('.play');
    if (!section || section.getAttribute('data-fx') !== 'spin') return bad;
    var looks = {};
    each(root, '.reel[data-reel]', function (n) {
      var f = n.getAttribute('data-fx');
      var stat = n.getAttribute('data-stat');
      if (f !== 'spin' && f !== 'hold') return;
      each(n, '.reel__icon, .reel__face, .reel__gain, .reel__talent', function (x) {
        if (x.parentNode === n && shown(x)) bad.push(stat + ' の ' + x.className.split(' ')[0] + ' が見える');
      });
      if (getComputedStyle(n, '::before').display !== 'none') bad.push(stat + ' の役の光が見える');
      // W6：超接待のときだけ、大が止まる直前の青（期待度の色。溜めの色と同じく役を示す見せ方）は比べない。通常・接待は全部比べる
      if (f === 'spin' && !(vx && n.hasAttribute('data-fx-color'))) looks[look(n)] = n.getAttribute('data-outcome');
    });
    if (Object.keys(looks).length > 1) bad.push('回っているリールの色が役で違う');
    ['.pcap__tags', '.pcap__mult', '.pnews', '.pabil .chip--new', '.play__hint'].forEach(function (sel) {
      each(root, sel, function (x) { if (shown(x)) bad.push(sel + ' が見える'); });
    });
    each(root, '.pstat[data-fx="wait"]', function (row) {
      var stat = row.getAttribute('data-stat');
      var up = row.querySelector('.pstat__up');
      if (up && shown(up)) bad.push(stat + ' の UP が見える');
      (spin ? spin.reels : []).forEach(function (r) {
        if (r.stat !== stat) return;
        if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(r.before)) || row.querySelector('.rank').textContent !== Dopa.view.rank(r.before)) bad.push(stat + ' が伸びる前の値でない');
      });
    });
    // 台の色：役の印（data-best・data-big）を外した見た目と同じ（超特大以上の色を止まるまで出さない）
    var m = section.querySelector('.play__machine');
    var got = look(m);
    var keep = ['data-best', 'data-big'].map(function (a) { return [a, section.getAttribute(a)]; });
    keep.forEach(function (a) { section.removeAttribute(a[0]); });
    var plain = look(m);
    keep.forEach(function (a) { if (a[1] !== null) section.setAttribute(a[0], a[1]); });
    if (got !== plain) bad.push('台が役の色（' + section.getAttribute('data-best') + '）');
    return bad;
  }

  // 上の帯の総合（D-049）：回っている（溜めている）リールがあれば伸びる前の総合、全部止まったら伸びたあとの総合。
  // 答えは state の能力と spin の r.before から求める（画面の値は使わない）
  function overallProblems(root, state, spin) {
    var box = root.querySelector('.phud__overall');
    if (!box) return ['帯の総合がない'];
    var spinning = !!root.querySelector('.reel[data-reel][data-fx="spin"], .reel[data-reel][data-fx="hold"]');
    var stats = {};
    Object.keys(state.player.stats).forEach(function (k) { stats[k] = state.player.stats[k]; });
    if (spinning && spin) spin.reels.forEach(function (r) { stats[r.stat] = r.before; });
    var v = Dopa.view.overall(stats);
    var value = box.querySelector('.phud__overall-value');
    var rank = box.querySelector('.rank');
    var got = (rank && rank.textContent) + ' ' + (value && value.textContent);
    var want = Dopa.view.rank(v) + ' ' + Dopa.view.statValue(v);
    return got === want ? [] : ['帯の総合が ' + got + '（' + (spinning ? '回っている間は伸びる前の ' : '止まったら伸びたあとの ') + want + ' のはず）'];
  }

  // 止まったあとの能力の行は、描いたときの値（伸びたあと）。帯の総合も伸びたあと（D-049）
  function afterProblems(root, state) {
    var bad = overallProblems(root, state, null);
    each(root, '.pstat[data-stat]', function (row) {
      var v = state.player.stats[row.getAttribute('data-stat')];
      if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(v)) || row.querySelector('.rank').textContent !== Dopa.view.rank(v)) bad.push(row.getAttribute('data-stat') + ' が伸びたあとの値に戻らない');
    });
    return bad;
  }

  // 時刻表：左上から順に止まり、止まる間隔は「間隔＋溜め」。溜めは上位の役ほど長い。動きを減らす設定では短い
  function checkTimeline(bad) {
    var ids = Dopa.config.slot.outcomes.map(function (o) { return o.id; });
    var levels = {};
    ['normal', 'reduce'].forEach(function (mode) {
      var T = ui.playFx.TIMING[mode];
      var tl = ui.playFx.timeline(ids.slice().reverse(), mode);
      tl.reels.forEach(function (x, i) {
        var gap = i === 0 ? x.stopAt - T.firstStop : x.stopAt - tl.reels[i - 1].stopAt - T.step;
        if (gap !== T.hold[x.level]) bad.push(mode + ' ' + i + '本目の溜め ' + gap);
        if (i > 0 && !(x.stopAt > tl.reels[i - 1].stopAt)) bad.push(mode + ' ' + i + '本目が前より先に止まる');
        levels[x.outcome] = x.level;
      });
    });
    // 役の並びの上ほど溜めの段階が下がらない。最上位は溜める、最下位は溜めない
    for (var i = 1; i < ids.length; i++) if (levels[ids[i]] < levels[ids[i - 1]]) bad.push(ids[i] + ' の溜めが ' + ids[i - 1] + ' より短い');
    if (!(levels[ids[ids.length - 1]] > 0) || levels[ids[0]] !== 0) bad.push('溜めの段階 ' + JSON.stringify(levels));
    var big = ids.slice(-1).concat(ids.slice(0, 5));
    var n = ui.playFx.timeline(big, 'normal');
    var r = ui.playFx.timeline(big, 'reduce');
    if (!(r.end * 3 <= n.end)) bad.push('動きを減らす設定で短くならない（' + r.end + 'ms / ' + n.end + 'ms）');
    return levels;
  }

  ui.registerSelfTest(
    'リールの演出（順に止まる・溜め・早送り）',
    function (ctx) {
      var bad = [];
      var levels = checkTimeline(bad);
      var root = ctx.root;
      var c = ui.currentContext();
      var section = root.querySelector('.play');
      var frozen = section && section.getAttribute('data-fx-frozen');
      var note = '、早送りと後片付けも効く';
      var settleMs = 0;
      var reelSel = '.reel[data-reel]';
      if (!c || !c.fresh || !root.querySelector('.reel[data-outcome]')) {
        // スピンの直後ではない：演出は動かない
        if (root.querySelector('[data-fx]')) bad.push('スピンの直後ではないのに演出の印がある');
        note = '（スピンの直後ではないので演出なし）';
      } else {
        var outcomes = attrs(root, reelSel, 'data-outcome');
        // W6：超接待の見本（'vx-blue'）は時刻表に止まる直前の青が付くので、モードを渡す（止まる時刻はどのモードも同じ）
        var tl = ui.playFx.timeline(outcomes, undefined, c.state && c.state.mode);
        if (frozen) {
          // 見本で止めた時刻の見た目が時刻表どおり
          var at = ui.playFx.freezeTime(tl, frozen);
          var want = tl.reels.map(function (x) { return at >= x.stopAt ? 'land' : at >= x.holdFrom && x.level > 0 ? 'hold' : 'spin'; });
          var got = attrs(root, reelSel, 'data-fx');
          if (want.join() !== got.join()) bad.push(frozen + ' の見た目 ' + got.join() + '（' + want.join() + ' のはず）');
          var spinEv = ui.findEvent(c.events, 'spin');
          bad.push.apply(bad, hiddenProblems(root, spinEv));
          bad.push.apply(bad, overallProblems(root, c.state, spinEv));
          var rolls = root.querySelectorAll(reelSel + ' > .reel__roll').length;
          if (rolls !== want.filter(function (x) { return x !== 'land'; }).length) bad.push('回る絵柄が ' + rolls + '本');
          note += '（' + frozen + '：' + got.join(',') + '）';
        } else {
          // 演出は終わっている（自己テストは ui.screenBusy を待ってから測る）
          if (section.getAttribute('data-fx') !== 'end') bad.push('演出が終わっていない（data-fx=' + section.getAttribute('data-fx') + '）');
          if (root.querySelector('.reel__roll, [data-fx-hold]')) bad.push('終わったあとに回る絵柄・溜めの印が残る');
          if (attrs(root, reelSel, 'data-fx').some(function (x) { return x !== 'land'; })) bad.push('止まっていないリールがある');
          bad.push.apply(bad, overallProblems(root, c.state, null));
        }
        // 早送り：描き直して演出を始め、タップは止まり、skip() で全部止まってすぐタップできる
        var game = ui.game;
        var state = game.state;
        try {
          var plain = {};
          Object.keys(c).forEach(function (k) { if (k !== 'fxFreeze') plain[k] = c[k]; });
          ui.show('play', plain);
          var board = root.querySelector('[data-primary]');
          if (!ui.playFx.running() || !root.querySelector('.reel__roll')) bad.push('描き直しても演出が始まらない');
          bad.push.apply(bad, hiddenProblems(root, ui.findEvent(c.events, 'spin')).map(function (x) { return '始まり：' + x; }));
          bad.push.apply(bad, overallProblems(root, c.state, ui.findEvent(c.events, 'spin')).map(function (x) { return '始まり：' + x; }));
          board.click();
          if (ui.game.state !== state || ui.currentScreen() !== 'play') bad.push('演出の間にタップが通った');
          if (!ui.playFx.skip()) bad.push('skip() が演出を見つけない');
          if (ui.playFx.running() || root.querySelector('.reel__roll')) bad.push('skip() のあとも回っている');
          if (root.querySelector('.play').getAttribute('data-fx') !== 'end') bad.push('skip() のあと終わりの見た目でない');
          if (ui.screenBusy) bad.push('skip() のあと ui.screenBusy が残る');
          bad.push.apply(bad, afterProblems(root, c.state));
          // 画面を離れると後片付け（演出の印と ui.screenBusy が残らない）
          ui.show('play', plain);
          ui.show('title');
          if (ui.playFx.running() || ui.screenBusy) bad.push('画面を離れても演出が残る');
        } finally {
          ui.game = game;
          ui.show('play', c);
          if (!frozen) ui.playFx.skip();
        }
        // 描き直して止めた直後は止まる瞬間の動きの途中なので、終わるまで待つ（スクリーンショットは自己テストのあと）
        settleMs = ui.playFx.TIMING[tl.motion].land + SETTLE_EXTRA_MS;
      }
      var res = {
        ok: bad.length === 0,
        detail: bad.length
          ? bad.slice(0, 5).join(' / ')
          : '時刻表は左上から順に止まり、溜めの段階 ' + Dopa.config.slot.outcomes.map(function (o) { return levels[o.id]; }).join('') + note,
      };
      if (!settleMs) return res;
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(res); }, settleMs);
      });
    },
    { screen: 'play' },
  );
})();

// ---- 自己テスト（?screen=play&selftest）：光は超特大以上だけ、ドパゾーンの目印（T-402）。上の項目のあとに走る ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  ui.registerSelfTest(
    '光は超特大以上だけ・ドパゾーンの目印（T-402）',
    function (ctx) {
      var bad = [];
      var slot = Dopa.config.slot;
      var ids = slot.outcomes.map(function (o) { return o.id; });
      var from = ids.indexOf(slot.homeRunOrBetterFrom);
      // 役ごとの効果：光は超特大以上だけで、上の役ほど強い（光の名前の並び）。光らない役は止まる音
      var big = Object.keys(ui.fx.BIG);
      ids.forEach(function (id, i) {
        var e = ui.playFx.landingEffect(id);
        if (!!e.flash !== i >= from) bad.push(id + ' の光 ' + e.flash);
        if (e.flash && big.indexOf(e.flash) !== Math.min(i - from, 1)) bad.push(id + ' の光の強さ ' + e.flash);
        if (!e.flash && ui.sound.NAMES.indexOf(e.sound) < 0) bad.push(id + ' の音 ' + e.sound);
      });
      var root = ctx.root;
      var section = root.querySelector('.play');
      var c = ui.currentContext() || {};
      var frozen = section && section.getAttribute('data-fx-frozen');
      var flashes = document.querySelectorAll('.fx-flash');
      var banner = root.querySelector('.fxo--zone');
      var status = section && section.getAttribute('data-zone-status');
      var years = c.state ? c.state.career.zoneYears : 0;
      // ドパゾーンの目印：状態はゾーンの知らせ（M12：ui.playFx.zoneNotice。再突入は reenter）と合い、
      // 突入・継続・再突入ならゾーン中、終了ならゾーン外
      var ev = ui.playFx.zoneNotice(c.events);
      if (status && (!ev || ev.status !== status || ['enter', 'reenter', 'continue', 'end'].indexOf(status) < 0)) bad.push('ゾーンの状態 ' + status);
      if (status && (status === 'end') === years > 0) bad.push('ゾーンの状態 ' + status + ' と年数 ' + years);
      // 止まりきったら次の年の見た目（見本で結果より前の時刻〔landed・zone-tease など〕に止めた絵はスピンした年のまま。M12 の Z1）
      if (section && section.getAttribute('data-fx') === 'end' && section.hasAttribute('data-zone-fx') && !(frozen && frozen !== 'zone')) bad.push('止まったあともスピンした年のゾーンの見た目');
      if (frozen === 'flash') {
        // 見本：一番上の役の光が止めたまま1つ
        var sp = ui.findEvent(c.events, 'spin');
        var top = null;
        sp.reels.forEach(function (r) { if (top === null || ids.indexOf(r.outcome) > ids.indexOf(top)) top = r.outcome; });
        var want = ui.playFx.landingEffect(top).flash;
        if (flashes.length !== 1 || flashes[0].getAttribute('data-fx-flash') !== want || !flashes[0].hasAttribute('data-held')) bad.push('見本の光が ' + flashes.length + '個（' + want + ' のはず）');
      } else if (frozen === 'zone' || frozen === 'zone-tease') {
        var want2 = frozen === 'zone' ? status : 'tease';
        if (!banner || banner.getAttribute('data-show') !== want2 || !banner.hasAttribute('data-held')) bad.push('見本のゾーンの演出 ' + (banner && banner.getAttribute('data-show')) + '（' + want2 + ' のはず）');
      } else if (frozen && !/^(stamp|dopa|chain|big)$/.test(frozen) && (flashes.length || root.querySelector('.fxo'))) {
        bad.push('止めた見本 ' + frozen + ' に光・見せ場が出た');
      }
      // スクリーンショットのため、早送りで出た光と見せ場（止めていないもの）は消す
      ui.fx.clear();
      return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '光は ' + ids.slice(from).join('・') + '、ゾーン ' + (status || 'なし') + (frozen ? '（' + frozen + '）' : '') };
    },
    { screen: 'play' },
  );
})();

// ---- 自己テスト（?screen=play&selftest）：止まった瞬間に成績・伸びの文字の色だけが遅れて替わらない（T-1320） ----
// 動きを減らす設定では base.css がすべての要素の transition を 1ms にし、transition-property の既定は all なので、
// リールが止まった瞬間に成績・伸びの文字の色（回っている間の紺）だけが1コマ遅れ、止まった台の色（超特大の紫など）の上に
// 残っていた（e2e の WebKit で 1.31:1）。fx.css で、成績と伸びの数字は色を --oc-ink から直接決め、transition を止めた。
// 確かめ方：止まったリールを写した複製を同じ場所（.reels の中）に置き、回っている形（data-fx="spin"）で一度スタイルを決めてから
// 止まった形に戻し、その直後（transition が進む前）の成績・伸びの文字の色が、止まっている本物のリールと同じかを見る。
// 複製は同じ処理の中で取り除くので、画面には描かれない（スクリーンショットに響かない）。
// ふつうの動きの設定では transition の長さが 0 で遅れが出ないので、動きを減らす設定のときだけ比べる
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var TEXT = '.reel__face, .reel__face *, .reel__gain > .reel__num';
  var REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

  function label(n) {
    return typeof n.className === 'string' && n.className ? n.className.split(/\s+/)[0] : n.tagName.toLowerCase();
  }

  ui.registerSelfTest(
    'リールの成績・伸びの文字の色は台の色と同じコマで替わる（T-1320）',
    function (ctx) {
      var reduced = !!(globalThis.matchMedia && globalThis.matchMedia(REDUCE_QUERY).matches);
      if (!reduced) return { ok: true, detail: 'ふつうの動きの設定（transition の長さが 0 なので遅れは出ない）' };
      var bad = [];
      var count = 0;
      var reels = ctx.root.querySelectorAll('.reels > .reel[data-outcome]');
      Array.prototype.forEach.call(reels, function (reel) {
        var fx = reel.getAttribute('data-fx');
        if (fx !== null && fx !== 'land') return; // 回っている途中の見本は比べない
        var want = Array.prototype.map.call(reel.querySelectorAll(TEXT), function (n) { return getComputedStyle(n).color; });
        if (!want.length) return;
        var copy = reel.cloneNode(true);
        copy.setAttribute('aria-hidden', 'true');
        copy.style.position = 'absolute';
        copy.setAttribute('data-fx', 'spin');
        reel.parentNode.appendChild(copy);
        try {
          var nodes = copy.querySelectorAll(TEXT);
          Array.prototype.forEach.call(nodes, function (n) { getComputedStyle(n).color; }); // 回っている形のスタイルを決める
          if (fx === null) copy.removeAttribute('data-fx');
          else copy.setAttribute('data-fx', fx);
          Array.prototype.forEach.call(nodes, function (n, i) {
            count++;
            var got = getComputedStyle(n).color;
            if (got !== want[i]) bad.push(reel.getAttribute('data-stat') + ' の ' + label(n) + ' が止まった直後 ' + got + '（止まった形は ' + want[i] + '）');
          });
        } finally {
          copy.remove();
        }
      });
      if (bad.length) return { ok: false, detail: bad.slice(0, 5).join(' / ') + (bad.length > 5 ? ' ほか' + (bad.length - 5) + '件' : '') };
      return { ok: true, detail: count ? '止まった直後の成績・伸びの文字 ' + count + '個が止まった形の色' : '止まったリールなし' };
    },
    { screen: 'play' },
  );
})();
