// 自己テスト：明るい配色（M8、T-802。D-069、docs/api.md 13節）。?selftest のときだけ動く。全画面で動く。
// - 「本文の文字と背景のコントラストが 4.5:1 以上（大きな文字は 3:1 以上）」：
//   調べる文字：#app の中で、直下に空白でない文字（テキストノード）を持ち、見えている要素すべて。
//   外すもの：aria-hidden の中・SVG の中・押せないボタン（:disabled、aria-disabled="true"）の中・
//   （M9、T-902：チームメイトの選んだカード [data-picked] は押せるボタンになり aria-disabled を付けないので、検査の中に入る）
//   要素と祖先の opacity をかけた値が 0.6 未満のもの（押せない札・薄くした飾り。WCAG でも使えない部品は対象外）。
//   大きな文字：24px 以上、または太字（700 以上）で 18.66px 以上。
//   文字の色：color の不透明度と、要素と祖先の opacity をかけて背景の上に重ねた色。
//   縁取り（-webkit-text-stroke が 1px 以上）があれば縁の色で比べる。
//   背景：いちばん外（html）から要素まで、祖先ごとに background-color、background-image のグラデーションの
//   すべての色、要素いっぱいに重なる ::before の背景（opacity をかけて）を順に重ね、重なりうる色の組み合わせをすべて作る。
//   透明な祖先は下の色をそのまま通す。その中で文字の色との比がいちばん小さい色（最も不利な色）で比べる。
//   兄弟の重ね（全画面の光など）と画像・filter は見ない。
// 測る時刻（D-084 (5)、T-919）：終わりのある CSS の動きが終わるのを待ってから測る（ui.waitAnimations）。
// 規則は持たない（見た目の検査だけ）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var MIN_BODY = 4.5;
  var MIN_LARGE = 3;
  var LARGE_PX = 24;
  var LARGE_BOLD_PX = 18.66;
  var FADED_OPACITY = 0.6;
  var MAX_CANDIDATES = 96;
  var MAX_LISTED = 5;
  var COVER = 0.9;

  // 'rgb(1, 2, 3)' / 'rgba(1, 2, 3, 0.5)' / 'rgb(1 2 3 / 0.5)' → [r, g, b, a]（読めなければ null）
  function parseColor(str) {
    var m = /rgba?\(([^)]*)\)/.exec(String(str || ''));
    if (!m) return null;
    var parts = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (parts.length < 3 || parts.slice(0, 3).some(function (v) { return !isFinite(v); })) return null;
    var a = parts.length > 3 && isFinite(parts[3]) ? parts[3] : 1;
    return [parts[0], parts[1], parts[2], a];
  }

  // グラデーションの色の一覧（なければ空）
  function imageColors(img) {
    if (!img || img === 'none' || img.indexOf('gradient') < 0) return [];
    var out = [];
    var re = /rgba?\([^)]*\)/g;
    var m;
    while ((m = re.exec(img))) {
      var c = parseColor(m[0]);
      if (c) out.push(c);
    }
    return out;
  }

  function over(top, bottom, alphaScale) {
    var a = top[3] * (alphaScale == null ? 1 : alphaScale);
    return [
      top[0] * a + bottom[0] * (1 - a),
      top[1] * a + bottom[1] * (1 - a),
      top[2] * a + bottom[2] * (1 - a),
      1,
    ];
  }

  function lum(c) {
    function ch(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
  }

  function ratio(a, b) {
    var x = lum(a);
    var y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  function hex(c) {
    return '#' + c.slice(0, 3).map(function (v) {
      var s = Math.round(v).toString(16);
      return s.length < 2 ? '0' + s : s;
    }).join('');
  }

  // 重なりうる色の数を抑える（明るさの順に並べ、端と間を残す）
  function trim(list) {
    var seen = {};
    var uniq = [];
    list.forEach(function (c) {
      var k = Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]);
      if (!seen[k]) {
        seen[k] = true;
        uniq.push(c);
      }
    });
    if (uniq.length <= MAX_CANDIDATES) return uniq;
    uniq.sort(function (a, b) { return lum(a) - lum(b); });
    var out = [];
    var step = (uniq.length - 1) / (MAX_CANDIDATES - 1);
    for (var i = 0; i < MAX_CANDIDATES; i++) out.push(uniq[Math.round(i * step)]);
    return out;
  }

  // 1つの層（背景色とグラデーション）を下の色の候補に重ねる
  function paintLayer(cands, style, alphaScale) {
    var bg = parseColor(style.backgroundColor);
    if (bg && bg[3] > 0) cands = cands.map(function (c) { return over(bg, c, alphaScale); });
    var stops = imageColors(style.backgroundImage);
    if (stops.length) {
      // 透明な色（transparent）は下の色をそのまま通すので、下の色の候補もここで残る
      var next = [];
      cands.forEach(function (c) {
        stops.forEach(function (s) { next.push(over(s, c, alphaScale)); });
      });
      cands = trim(next);
    }
    return cands;
  }

  function pseudoLayer(cands, node) {
    var ps = getComputedStyle(node, '::before');
    if (!ps || ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') return cands;
    var op = parseFloat(ps.opacity);
    if (!(op > 0.01)) return cands;
    // 要素いっぱいに重なる ::before（背景の層）だけを見る。線や点などの小さな飾りは文字の後ろにないので見ない
    var w = parseFloat(ps.width);
    var h = parseFloat(ps.height);
    var r = node.getBoundingClientRect();
    if (!(w >= r.width * COVER && h >= r.height * COVER)) return cands;
    return paintLayer(cands, ps, op);
  }

  // 要素の後ろに見えうる色の候補
  function backgrounds(node) {
    var chain = [];
    for (var n = node; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    var cands = [[255, 255, 255, 1]];
    chain.forEach(function (n) {
      cands = paintLayer(cands, getComputedStyle(n));
      cands = pseudoLayer(cands, n);
    });
    return cands;
  }

  function hasOwnText(node) {
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return true;
    }
    return false;
  }

  function cumulativeOpacity(node) {
    var o = 1;
    for (var n = node; n && n.nodeType === 1; n = n.parentElement) {
      var v = parseFloat(getComputedStyle(n).opacity);
      if (isFinite(v)) o *= v;
    }
    return o;
  }

  function describe(node) {
    var s = node.tagName.toLowerCase();
    if (typeof node.className === 'string' && node.className.trim()) s += '.' + node.className.trim().split(/\s+/)[0];
    var text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) s += ' "' + (text.length > 12 ? text.slice(0, 12) + '…' : text) + '"';
    return s;
  }

  function visible(node) {
    if (node.closest('[hidden]')) return false;
    var cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // 1つの要素を調べる。外すなら null、調べたら { ratio, min, text, bg, large }
  function check(node) {
    if (!hasOwnText(node) || !visible(node)) return null;
    if (node.closest('[aria-hidden="true"], svg, :disabled, [aria-disabled="true"]')) return null;
    var op = cumulativeOpacity(node);
    if (op < FADED_OPACITY) return { skipped: 'faded' };
    var cs = getComputedStyle(node);
    var fs = parseFloat(cs.fontSize) || 16;
    var fw = parseInt(cs.fontWeight, 10) || 400;
    var large = fs >= LARGE_PX || (fw >= 700 && fs >= LARGE_BOLD_PX);
    var min = large ? MIN_LARGE : MIN_BODY;
    var color = parseColor(cs.color);
    var strokeW = parseFloat(cs.webkitTextStrokeWidth || cs.getPropertyValue('-webkit-text-stroke-width')) || 0;
    var stroke = strokeW >= 1 ? parseColor(cs.webkitTextStrokeColor || cs.getPropertyValue('-webkit-text-stroke-color')) : null;
    if (stroke && stroke[3] >= 0.5) color = stroke;
    if (!color) return null;
    var worst = null;
    backgrounds(node).forEach(function (bg) {
      var fg = over(color, bg, op);
      var r = ratio(fg, bg);
      if (!worst || r < worst.ratio) worst = { ratio: r, text: fg, bg: bg };
    });
    if (!worst) return null;
    worst.min = min;
    worst.large = large;
    return worst;
  }

  // 演出が終わってから測る（D-084 (5)、T-919）：#app の中で動いている、終わりのある CSS の動き（止まったリールの文字が
  // 薄い色から濃くなる動きなど）が終わるのを待つ。終わりのない動き（光の明滅など）と、止めてある動きは待たない。
  // 待つのは ANIM_WAIT_MS まで。待ったあと2フレーム置く（見本の止めた時計〔fxFreeze〕の絵は動かないので、そのまま測る）
  var ANIM_WAIT_MS = 3000;
  function frame() {
    return new Promise(function (resolve) {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { resolve(); });
      else setTimeout(resolve, 16);
    });
  }
  function running(root) {
    if (typeof document.getAnimations !== 'function') return [];
    return document.getAnimations().filter(function (a) {
      if (a.playState !== 'running' && a.playState !== 'pending') return false;
      var eff = a.effect;
      var t = eff && eff.getComputedTiming ? eff.getComputedTiming() : null;
      if (!t || !isFinite(t.endTime)) return false;
      var target = eff.target;
      return !!target && root.contains(target);
    });
  }
  ui.waitAnimations = function (root) {
    var list = running(root || document.getElementById('app'));
    if (!list.length) return frame().then(frame);
    var all = Promise.all(list.map(function (a) { return a.finished.catch(function () {}); }));
    var limit = new Promise(function (resolve) { setTimeout(resolve, ANIM_WAIT_MS); });
    return Promise.race([all, limit]).then(frame).then(frame);
  };

  ui.registerSelfTest('本文の文字と背景のコントラストが 4.5:1 以上（大きな文字は 3:1 以上）', function (ctx) {
    return ui.waitAnimations(ctx.root).then(function () { return measure(ctx); });
  });

  function measure(ctx) {
    var root = ctx.root;
    var nodes = root.querySelectorAll('*');
    var bad = [];
    var checked = 0;
    var faded = 0;
    var lowest = null;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var r = check(n);
      if (!r) continue;
      if (r.skipped) {
        faded++;
        continue;
      }
      checked++;
      if (!lowest || r.ratio - r.min < lowest.ratio - lowest.min) lowest = { ratio: r.ratio, min: r.min, node: n, r: r };
      if (r.ratio + 1e-9 < r.min) {
        bad.push(describe(n) + ' ' + r.ratio.toFixed(2) + ':1（' + hex(r.text) + ' / ' + hex(r.bg) + '、下限 ' + r.min + '）');
      }
    }
    var how = '背景は祖先の背景色・グラデーションの全色・::before を重ねた最も不利な色。opacity ' + FADED_OPACITY +
      ' 未満・押せない部品・aria-hidden・SVG は除外（' + faded + '個）';
    if (bad.length) {
      var shown = bad.slice(0, MAX_LISTED).join(' / ');
      if (bad.length > MAX_LISTED) shown += ' ほか' + (bad.length - MAX_LISTED) + '件';
      return { ok: false, detail: shown + '。' + how };
    }
    var low = lowest
      ? '最も低いのは ' + describe(lowest.node) + ' の ' + lowest.ratio.toFixed(2) + ':1（下限 ' + lowest.min + '、' +
        hex(lowest.r.text) + ' / ' + hex(lowest.r.bg) + '）'
      : '文字なし';
    return { ok: true, detail: '調べた文字 ' + checked + '個。' + low + '。' + how };
  }
})();
