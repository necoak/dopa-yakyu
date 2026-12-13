// 画面内の自己テスト。URL に ?selftest を付けたときだけ動く（ui.start から呼ばれる）。
//
// 結果の書き方（tools/shot.mjs が読む約束）
// - 実行中は html[data-selftest="running"]、終わると "pass"（全項目合格）か "fail"（1つでも不合格）
// - pre#selftest-result（hidden 属性付き。なければ body の最後に作る）に JSON を書く:
//   { screen, viewport: {width, height}, passed, failed, results: [{ name, ok, detail }] }
//
// 項目の足し方は src/ui/testapi.js（登録口 ui.registerSelfTest。本番の1枚にも入る）。
// このファイルは検査用の1枚（dist/index.test.html）にだけ入り、登録された項目（ui.selfTests）を走らせる（T-1101、D-108）。
//
// 画面側の目印
//   data-confirm        : 2回押しのボタン（拒否・やめる・削除・確認の要る決定）。いちばん下には置かない（V1、M11）
//   data-confirm-foot   : 画面の根に付ける。下の列（.foot）の2回押しのボタンを「いちばん下」の検査から外す（rosterFull。M14 の X2）
//   data-allow-overflow : この要素とその子孫は「はみ出し」の検査から外す（意図した飾りなど）
//   data-allow-scroll   : #app の中にこの属性があれば「縦に1画面に収まる」の検査を外す
//   .scroll             : 中だけが縦に動く箱。箱の中の要素は「縦に1画面に収まる」で比べない（箱そのものは比べる）
//   ui.screenBusy       : 画面が分けて計算している途中なら、終わると解決する Promise を置く。自己テストはそれを待ってから測る
//   ui.screenSettle     : 短い間だけ見た目が変わっている途中（選択のボタンの受け付け待ちなど）なら、落ち着くと解決する Promise を置く。
//                         自己テストは全部終わったあと、結果を書く前にそれを待つ（スクリーンショットを落ち着いた見た目で撮る）
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});

  // 登録された項目（src/ui/testapi.js の ui.registerSelfTest が溜める）
  var tests = (ui.selfTests = ui.selfTests || []);

  // 誤差の許し（サブピクセルの丸め）
  var EPSILON_PX = 1;
  // detail に並べる違反の数の上限
  var MAX_LISTED = 5;

  function describe(node) {
    var s = node.tagName.toLowerCase();
    if (node.id) s += '#' + node.id;
    if (typeof node.className === 'string' && node.className.trim()) {
      s += '.' + node.className.trim().split(/\s+/).join('.');
    }
    var text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) s += ' "' + (text.length > 16 ? text.slice(0, 16) + '…' : text) + '"';
    return s;
  }

  function isVisible(node) {
    if (node.closest('[hidden]')) return false;
    var style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    var r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function listResult(bad, okDetail) {
    if (bad.length === 0) return { ok: true, detail: okDetail };
    var shown = bad.slice(0, MAX_LISTED).join(' / ');
    if (bad.length > MAX_LISTED) shown += ' ほか' + (bad.length - MAX_LISTED) + '件';
    return { ok: false, detail: shown };
  }

  // タップ領域の最小値は CSS の --tap-min から読む（数値を二か所に書かない）
  function tapMin() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tap-min'));
    return isFinite(v) && v > 0 ? v : null;
  }

  // ---- 全画面に共通の項目 ----

  ui.registerSelfTest('起動エラーなし', function () {
    var n = document.documentElement.getAttribute('data-boot-errors');
    if (n === '0') return true;
    var box = document.getElementById('boot-errors');
    return 'data-boot-errors=' + n + (box && box.textContent ? ': ' + box.textContent : '');
  });

  ui.registerSelfTest('起動が終わった', function () {
    return document.documentElement.getAttribute('data-ready') === '1' || 'html[data-ready] が 1 になっていません';
  });

  ui.registerSelfTest('画面が描かれた', function (ctx) {
    var root = ctx.root;
    if (!root) return '#app がありません';
    var unknown = root.getAttribute('data-screen-unknown');
    if (unknown !== null) return '知らない画面名です: ' + unknown;
    var want = ctx.params && ctx.params.screen;
    var got = root.getAttribute('data-screen');
    if (want && got !== want) return '画面が違います: 求めた ' + want + '、出たのは ' + got;
    if (root.children.length === 0) return '#app が空です';
    return { ok: true, detail: got };
  });

  ui.registerSelfTest('横スクロールなし', function () {
    var sw = document.documentElement.scrollWidth;
    var vw = window.innerWidth;
    return { ok: sw <= vw, detail: 'scrollWidth=' + sw + ' innerWidth=' + vw };
  });

  // 縦に1画面に収まっているかを調べ、問題の一覧を返す（全画面へ進める の自己テストでも使う）。
  // .app は高さが表示領域ちょうどで overflow:hidden なので、html の scrollHeight だけでは
  // はみ出しが見えない。そこで #app の中の要素の上端・下端を、#app が中身を切る枠（と表示領域）と比べる。
  // .scroll（中だけが動く箱）と [data-allow-overflow] の中の要素は比べない（箱そのものは比べる）
  ui.fitProblems = function (root) {
    var bad = [];
    var html = document.documentElement;
    if (html.scrollHeight > window.innerHeight + EPSILON_PX) {
      bad.push('scrollHeight=' + html.scrollHeight + ' > innerHeight=' + window.innerHeight);
    }
    if (!root) return bad;
    var box = root.getBoundingClientRect();
    var style = getComputedStyle(root);
    var top = Math.max(0, box.top + (parseFloat(style.borderTopWidth) || 0)) - EPSILON_PX;
    var bottom = Math.min(window.innerHeight, box.bottom - (parseFloat(style.borderBottomWidth) || 0)) + EPSILON_PX;
    var nodes = root.querySelectorAll('*');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.parentElement && node.parentElement.closest('.scroll')) continue;
      if (node.closest('[data-allow-overflow]') || !isVisible(node)) continue;
      var r = node.getBoundingClientRect();
      if (r.bottom > bottom || r.top < top) {
        bad.push(describe(node) + ' 縦位置 ' + Math.round(r.top) + '〜' + Math.round(r.bottom) + '（枠 ' + Math.round(top) + '〜' + Math.round(bottom) + '）');
      }
    }
    // T-1319（D-139）：[data-fit-body] の箱（大会の画面の本体）は、中身がその箱の下へはみ出さない（はみ出すと下のボタンに重なる。
    // #app の枠の中に収まっていても重なりは見えないので、箱の下端と比べる）
    Array.prototype.forEach.call(root.querySelectorAll('[data-fit-body]'), function (b) {
      if (!isVisible(b)) return;
      var edge = b.getBoundingClientRect().bottom + EPSILON_PX;
      Array.prototype.forEach.call(b.children, function (c) {
        if (!isVisible(c)) return;
        var cr = c.getBoundingClientRect();
        if (cr.bottom > edge) bad.push(describe(c) + ' が本体の下へ ' + Math.round(cr.bottom - edge + EPSILON_PX) + 'px はみ出す（下のボタンに重なる）');
      });
    });
    return bad;
  };

  ui.registerSelfTest('縦に1画面に収まる', function (ctx) {
    var sh = document.documentElement.scrollHeight;
    var vh = window.innerHeight;
    var detail = 'scrollHeight=' + sh + ' innerHeight=' + vh;
    if (ctx.root && ctx.root.querySelector('[data-allow-scroll]')) return { ok: true, detail: detail + '（スクロール許可の画面）' };
    return listResult(ui.fitProblems(ctx.root), detail + '、要素はすべて #app の枠の中');
  });

  ui.registerSelfTest('はみ出しなし', function (ctx) {
    var root = ctx.root;
    var box = root.getBoundingClientRect();
    var left = Math.max(0, box.left) - EPSILON_PX;
    var right = Math.min(window.innerWidth, box.right) + EPSILON_PX;
    var bad = [];
    var nodes = root.querySelectorAll('*');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.closest('[data-allow-overflow]') || !isVisible(node)) continue;
      var r = node.getBoundingClientRect();
      if (r.left < left || r.right > right) {
        bad.push(describe(node) + ' 横位置 ' + Math.round(r.left) + '〜' + Math.round(r.right));
        continue;
      }
      // 中身（文字など）が要素の幅に収まっていない（名前を「…」で省いたものは除く。M10、T-1002）
      if (node instanceof HTMLElement && node.clientWidth > 0 && node.scrollWidth > node.clientWidth + EPSILON_PX && !nameClipped(node)) {
        bad.push(describe(node) + ' 中身の幅 ' + node.scrollWidth + ' > ' + node.clientWidth);
      }
    }
    return listResult(bad, '枠 ' + Math.round(box.left) + '〜' + Math.round(box.right));
  });

  // 小さな枠の選手の名前（[data-name="clip"]）を末尾の「…」で省いている（入れ物の中に収めている）か。
  // 大きな見出し（fit）は全部を見せる約束なので、省いていたら問題として数える
  function nameClipped(node) {
    if (node.getAttribute('data-name') !== 'clip') return false;
    var cs = getComputedStyle(node);
    return cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible';
  }

  // 折れているか：行の箱が2つ以上ある（インライン）か、中身の高さ（枠と余白を除く）が1行分（line-height。normal は字の大きさの
  // 1.25倍とみなす）の LINE_SLACK 倍を超える。折れていれば「高さ Npx（1行 Mpx）」、折れていなければ ''
  function broken(node, cs) {
    var line = parseFloat(cs.lineHeight);
    if (!isFinite(line)) line = (parseFloat(cs.fontSize) || 16) * 1.25;
    var inner = node.getBoundingClientRect().height;
    ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].forEach(function (k) { inner -= parseFloat(cs[k]) || 0; });
    var boxes = cs.display === 'inline' ? node.getClientRects().length : 1;
    return boxes > 1 || inner > line * LINE_SLACK + EPSILON_PX ? ' 高さ ' + Math.round(inner) + 'px（1行 ' + Math.round(line) + 'px）' : '';
  }

  // 名前の折れ（M10、T-1002。docs/api.md 13節）：[data-name] の要素のうち、2行以上になっているもの・
  // 枠（親の要素）からはみ出しているもの・中身が要素の幅に収まっていないもの（「…」で省いたものは除く）の一覧
  ui.nameFitProblems = function (root) {
    var bad = [];
    var nodes = root ? root.querySelectorAll('[data-name]') : [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!isVisible(node)) continue;
      var cs = getComputedStyle(node);
      var b = broken(node, cs);
      if (b) bad.push(describe(node) + ' 2行' + b);
      var r = node.getBoundingClientRect();
      var box = node.parentElement.getBoundingClientRect();
      if (r.left < box.left - EPSILON_PX || r.right > box.right + EPSILON_PX) bad.push(describe(node) + ' 枠の外');
      else if (cs.display !== 'inline' && node.scrollWidth > node.clientWidth + EPSILON_PX && !nameClipped(node)) {
        bad.push(describe(node) + ' 中身の幅 ' + node.scrollWidth + ' > ' + node.clientWidth);
      }
    }
    return bad;
  };

  ui.registerSelfTest('名前が1行で枠に収まる（M10）', function (ctx) {
    var n = ctx.root ? ctx.root.querySelectorAll('[data-name]').length : 0;
    return listResult(ui.nameFitProblems(ctx.root), n + '個');
  });

  // 1行で見せるべき文字（能力名など。目印は data-nowrap）が折り返していないかを調べ、問題の一覧を返す。
  // 「はみ出しなし」は枠の外に出たものしか見つけられず、狭い枠で1文字ずつ折れた崩れを見逃すので、別に調べる。
  // プレイ画面の能力名（.pstat__label）も同じ考えで調べる。折れたかどうかは broken（上）
  var NOWRAP_SELECTOR = '[data-nowrap], .pstat__label';
  var LINE_SLACK = 1.5;
  ui.nowrapProblems = function (root) {
    var bad = [];
    if (!root) return bad;
    var nodes = root.querySelectorAll(NOWRAP_SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!isVisible(node)) continue;
      var b = broken(node, getComputedStyle(node));
      if (b) bad.push(describe(node) + b);
    }
    return bad;
  };

  ui.registerSelfTest('1行の文字が折れていない', function (ctx) {
    var count = ctx.root ? ctx.root.querySelectorAll(NOWRAP_SELECTOR).length : 0;
    return listResult(ui.nowrapProblems(ctx.root), count + '個');
  });

  // V1（M11、T-1104。docs/api.md 13節）：いちばん下のボタンは「2回押しの確かめが要らない、その画面でふつうに進むボタン」。
  // 片手でスマホの下を連打していると最下段を踏むので、そこに拒否・引退・削除のような取り返しのつかない行動を置かない。
  //
  // 数え方：いまの画面の、表示領域に入っていて押せるボタンのうち、いちばん下の行にあるものを見る
  // （スクロールする箱の中のカードは、表示領域からはみ出していれば見ない）。それが2回押しのボタン（[data-confirm]）なら問題。
  // ただし、その画面の主ボタン（[data-primary]）自身の確かめは数えない。進学先の U8（D-080）がこれで、
  // 下を連打しても「自分で選んだ学校に決める」ことしか起きない（ふつうに進む行動そのもの）。
  // 2回押しのボタンには必ず [data-confirm] を付ける（draft.js の拒否・やめる、school.js の決める、roster.js の削除）。
  // 例外：画面の根に [data-confirm-foot] の付いた画面（「名鑑がいっぱいです」rosterFull。M14 の X2、D-154 (1)）は、
  // 下の列のどちらのボタンも名鑑を変える決定なので、両方を2回押しにする（企画書 X2 が V1 の例外と決めた）
  var BTN_SELECTOR = 'button, [role="button"]';
  ui.bottomActionProblems = function (root) {
    var bad = [];
    if (!root) return bad;
    var nodes = root.querySelectorAll(BTN_SELECTOR);
    var lowest = null;
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!isVisible(node) || node.disabled || node.getAttribute('aria-disabled') === 'true') continue;
      var r = node.getBoundingClientRect();
      // 画面に出ていない（スクロールする箱の中で切れている）ボタンは、指が届く「いちばん下」ではない
      if (r.bottom > window.innerHeight + EPSILON_PX || r.top < -EPSILON_PX) continue;
      list.push({ node: node, bottom: r.bottom });
      if (lowest === null || r.bottom > lowest) lowest = r.bottom;
    }
    if (lowest === null) return bad;
    list.forEach(function (x) {
      if (x.bottom < lowest - EPSILON_PX) return; // いちばん下の行だけを見る
      if (!x.node.hasAttribute('data-confirm')) return;
      if (x.node.hasAttribute('data-primary')) return; // 主ボタン自身の確かめ（進学先の U8）
      if (x.node.closest('[data-confirm-foot] .foot')) return; // 下の列の両方が2回押しの画面（rosterFull。X2 の V1 の例外）
      bad.push('いちばん下が2回押しのボタン: ' + describe(x.node));
    });
    return bad;
  };

  ui.registerSelfTest('いちばん下のボタンが主ボタン（M11）', function (ctx) {
    var problems = ui.bottomActionProblems(ctx.root);
    if (problems.length) return listResult(problems, '');
    var nodes = ctx.root ? ctx.root.querySelectorAll(BTN_SELECTOR) : [];
    var low = null;
    for (var i = 0; i < nodes.length; i++) {
      if (!isVisible(nodes[i]) || nodes[i].disabled) continue;
      var r = nodes[i].getBoundingClientRect();
      if (r.bottom > window.innerHeight + EPSILON_PX || r.top < -EPSILON_PX) continue;
      if (low === null || r.bottom > low.bottom) low = { bottom: r.bottom, node: nodes[i] };
    }
    return { ok: true, detail: low ? 'いちばん下は「' + (low.node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20) + '」' : 'ボタンなし' };
  });

  ui.registerSelfTest('タップ領域が最小値以上', function (ctx) {
    var min = tapMin();
    if (min === null) return 'CSS 変数 --tap-min が読めません';
    var sel = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [data-tap]';
    var nodes = ctx.root.querySelectorAll(sel);
    var bad = [];
    var count = 0;
    for (var i = 0; i < nodes.length; i++) {
      if (!isVisible(nodes[i])) continue;
      count++;
      var r = nodes[i].getBoundingClientRect();
      if (r.width + EPSILON_PX < min || r.height + EPSILON_PX < min) {
        bad.push(describe(nodes[i]) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      }
    }
    return listResult(bad, count + '個、最小 ' + min + 'px');
  });

  // ---- 実行 ----

  // 画面が分けて計算している途中なら（ui.screenBusy に Promise を置く。バランス検証など）、終わるのを待ってから測る。
  // 待つのは BUSY_WAIT_MS まで（それを過ぎたら待たずに測り、画面の自己テストが「終わっていない」と書く）
  var BUSY_WAIT_MS = 8000;
  function waitBusy() {
    var busy = ui.screenBusy;
    if (!busy || typeof busy.then !== 'function') return null;
    return Promise.race([busy, new Promise(function (resolve) { setTimeout(resolve, BUSY_WAIT_MS); })]).then(nextFrame);
  }

  // 終わりの見た目に落ち着くのを待つ（ui.screenSettle：選択のボタンの受け付け待ちなど、短い間だけ見た目が変わるもの。D-059）。
  // 自己テストが描き直したあとに待ってから結果を書くので、スクリーンショットは落ち着いた見た目で撮れる。待つのは SETTLE_WAIT_MS まで
  var SETTLE_WAIT_MS = 2000;
  function waitSettle() {
    var settle = ui.screenSettle;
    if (!settle || typeof settle.then !== 'function') return null;
    return Promise.race([settle, new Promise(function (resolve) { setTimeout(resolve, SETTLE_WAIT_MS); })]).then(nextFrame);
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { resolve(); });
      else setTimeout(resolve, 16);
    });
  }

  function normalize(value) {
    if (value === true) return { ok: true, detail: '' };
    if (value === false || value === undefined || value === null) return { ok: false, detail: '' };
    if (typeof value === 'string') return { ok: false, detail: value };
    if (typeof value === 'object' && 'ok' in value) {
      return { ok: !!value.ok, detail: value.detail === undefined ? '' : String(value.detail) };
    }
    return { ok: false, detail: '戻り値の形が違います: ' + String(value) };
  }

  function write(state, summary) {
    var html = document.documentElement;
    html.setAttribute('data-selftest', state);
    if (!summary) return;
    var pre = document.getElementById('selftest-result');
    if (!pre) {
      pre = document.createElement('pre');
      pre.id = 'selftest-result';
      pre.hidden = true;
      document.body.appendChild(pre);
    }
    pre.textContent = JSON.stringify(summary);
  }

  ui.runSelfTest = function () {
    write('running');
    var root = document.getElementById('app');
    var ctx = { screen: root ? root.getAttribute('data-screen') : null, root: root, params: ui.params || {} };
    var results = [];

    // 文字の読み込みと配置が落ち着いてから測る
    var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    return ready
      .then(nextFrame)
      .then(nextFrame)
      .then(waitBusy)
      .then(function () {
        var chain = Promise.resolve();
        // last を付けた項目（src/ui/selftest-clock.js の時計の見張りなど）は、ほかの項目がすべて走ったあとに回す
        var ordered = tests.filter(function (t) { return !t.last; }).concat(tests.filter(function (t) { return t.last; }));
        ordered.forEach(function (t) {
          if (t.screen && t.screen !== ctx.screen) return;
          chain = chain.then(function () {
            return Promise.resolve()
              .then(function () { return t.fn(ctx); })
              .then(normalize, function (e) {
                return { ok: false, detail: '例外: ' + (e && e.message ? e.message : String(e)) };
              })
              .then(function (r) {
                results.push({ name: t.name, ok: r.ok, detail: r.detail });
              });
          });
        });
        return chain;
      })
      .then(waitSettle)
      .then(function () {
        var failed = results.filter(function (r) { return !r.ok; }).length;
        var summary = {
          screen: ctx.screen,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          passed: results.length - failed,
          failed: failed,
          results: results,
        };
        write(failed === 0 && results.length > 0 ? 'pass' : 'fail', summary);
        return summary;
      })
      .catch(function (e) {
        var summary = {
          screen: ctx.screen,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          passed: 0,
          failed: 1,
          results: results.concat([{ name: '自己テストの実行', ok: false, detail: String(e && e.message ? e.message : e) }]),
        };
        write('fail', summary);
        return summary;
      });
  };
})();
