// 自己テスト：ドパシリーズの案内（M17 の S2、T-1703。D-198 (5)(7)、docs/api.md 21.3）。?selftest のときだけ動く。
// - 見本 title:series-link：a[data-series="link"] が1つ、href がちょうど '../'、文が ui.series.TEXT.link、
//   画面の中に見えている、字が「はじめる」より小さく 12px 以上、ボタンの形（背景・枠・影）でない
// - 見本 title:moved：[data-series="moved"] が1つ、<a> でなく中に <a> も href もない、文が ui.series.TEXT.moved、
//   画面の中に見えている、字が「はじめる」より小さく 12px 以上、ホスト名が途中で折れていない
// - ほかのタイトル（見本なし・last・nosave・share）と、ほかの画面：[data-series] が0
// - ui.series.kind の表（api.md 21.3）
// 答えは ui.series から引く（文言をここに書かない）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var EPS = 1;

  // 見本ごとに期待する kind（見本の名前 → kind）。ほかの見本と見本なしは null
  var PRESET_KIND = { 'series-link': 'link', moved: 'moved' };

  function visible(n) {
    if (!n || !n.getClientRects().length) return false;
    var cs = getComputedStyle(n);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  function inScreen(n) {
    var r = n.getBoundingClientRect();
    return r.top >= -EPS && r.left >= -EPS && r.bottom <= window.innerHeight + EPS && r.right <= window.innerWidth + EPS;
  }

  function fontPx(n) {
    return parseFloat(getComputedStyle(n).fontSize) || 0;
  }

  // 「はじめる」の字の大きさ（ボタンの中の文字の span）
  function startFont(root) {
    var b = root.querySelector('[data-action="start"]');
    if (!b) return null;
    var span = b.querySelector('span:not(.icon)') || b;
    return fontPx(span);
  }

  // ボタンの形でない：背景が透明、枠なし、影なし
  function plainLook(n) {
    var cs = getComputedStyle(n);
    var bad = [];
    var bg = cs.backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) bad.push('背景 ' + bg);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') bad.push('背景の絵');
    ['Top', 'Right', 'Bottom', 'Left'].forEach(function (s) {
      if (cs['border' + s + 'Style'] !== 'none' && parseFloat(cs['border' + s + 'Width']) > 0) bad.push('枠（' + s + '）');
    });
    if (cs.boxShadow && cs.boxShadow !== 'none') bad.push('影');
    return bad;
  }

  function common(root, n, bad) {
    if (!visible(n)) bad.push('見えない');
    else if (!inScreen(n)) {
      var r = n.getBoundingClientRect();
      bad.push('画面の外（' + Math.round(r.left) + ',' + Math.round(r.top) + '〜' + Math.round(r.right) + ',' + Math.round(r.bottom) + '）');
    }
    var fs = fontPx(n);
    var big = startFont(root);
    if (fs < 12 - 0.01) bad.push('字が ' + fs + 'px（12px 未満）');
    if (big === null) bad.push('「はじめる」がない');
    else if (!(fs < big)) bad.push('字が「はじめる」（' + big + 'px）より小さくない（' + fs + 'px）');
    plainLook(n).forEach(function (x) { bad.push('ボタンの形：' + x); });
    return fs;
  }

  ui.registerSelfTest(
    'ドパシリーズの案内（M17、S2）',
    function (ctx) {
      var root = ctx.root;
      var preset = (ui.params && ui.params.preset) || null;
      var want = (preset && PRESET_KIND[preset]) || null;
      var all = root.querySelectorAll('[data-series]');
      var bad = [];
      if (!want) {
        if (all.length) return '[data-series] が ' + all.length + '個（この見本では出ないはず：' + (preset || '見本なし') + '）';
        return { ok: true, detail: '案内なし（' + (preset || '見本なし') + '、hostname「' + location.hostname + '」）' };
      }
      if (all.length !== 1) return '[data-series] が ' + all.length + '個（1つのはず）';
      var n = all[0];
      if (n.getAttribute('data-series') !== want) return 'data-series が ' + n.getAttribute('data-series') + '（' + want + ' のはず）';
      if (want === 'link') {
        var links = root.querySelectorAll('a[data-series="link"]');
        if (links.length !== 1) bad.push('リンクが ' + links.length + '個');
        if (n.tagName !== 'A') bad.push('<a> でない（' + n.tagName + '）');
        if (n.getAttribute('href') !== ui.series.HREF || n.getAttribute('href') !== '../') bad.push('href が「' + n.getAttribute('href') + '」');
        if (n.hasAttribute('target')) bad.push('target がある');
        if (n.textContent !== ui.series.TEXT.link) bad.push('文が「' + n.textContent + '」');
      } else {
        if (n.tagName === 'A' || n.hasAttribute('href')) bad.push('リンクになっている（' + n.tagName + '）');
        if (n.querySelector('a, [href]')) bad.push('中に <a> か href がある');
        if (n.closest('a, [href]')) bad.push('<a> の中にある');
        if (n.textContent !== ui.series.TEXT.moved) bad.push('文が「' + n.textContent + '」');
        // 途中で折らない切れ目（.nobr）が1行に収まっている
        Array.prototype.forEach.call(n.querySelectorAll('.nobr'), function (s) {
          if (s.getClientRects().length > 1) bad.push('「' + s.textContent + '」が途中で折れた');
        });
      }
      var fs = common(root, n, bad);
      if (bad.length) return bad.join(' / ');
      var r = n.getBoundingClientRect();
      var lines = Math.round(r.height / (parseFloat(getComputedStyle(n).lineHeight) || fs * 1.4));
      return { ok: true, detail: want + '：' + fs + 'px、' + (want === 'moved' ? lines + '行、' : '') + Math.round(r.top) + 'px の位置' };
    },
    { screen: 'title' },
  );

  // ほかの画面には出さない（遊び方・名鑑などにも置かない）
  ui.registerSelfTest('ドパシリーズの案内はタイトルだけ（M17、S2）', function (ctx) {
    var screen = ctx.root.getAttribute('data-screen');
    if (screen === 'title') return { ok: true, detail: 'タイトル（上の項目で確かめる）' };
    var n = ctx.root.querySelectorAll('[data-series]').length;
    return n === 0 || screen + ' に [data-series] が ' + n + '個';
  });

  // kind の表（api.md 21.3）。見分けの文字は ui.series.HOSTS から作らず、表に名前を書く（見分けを壊すと気づくように）
  ui.registerSelfTest(
    'ドパシリーズの案内の見分け（M17、S2）',
    function () {
      var s = ui.series;
      if (!s || typeof s.kind !== 'function' || typeof s.node !== 'function') return 'ui.series がない';
      var table = [
        ['dopa-games.pages.dev', 'link'],
        ['x.dopa-games.pages.dev', 'link'],
        ['DOPA-GAMES.PAGES.DEV', 'link'],
        ['example.github.io', 'moved'],
        ['', null],
        ['localhost', null],
        ['127.0.0.1', null],
        ['pages.dev', null],
        ['github.io', null],
        ['xpages.dev', null],
        ['example.github.io.test', null],
        ['example.pages.dev.local', null],
        [null, null],
        [42, null],
        [{}, null],
      ];
      var bad = [];
      table.forEach(function (row) {
        var got = s.kind(row[0]);
        if (got !== row[1]) bad.push(JSON.stringify(row[0]) + ' → ' + got + '（' + row[1] + ' のはず）');
      });
      // 省いたときは location.hostname と同じ見分け
      var here = null;
      try {
        here = location.hostname;
      } catch (e) {
        here = null;
      }
      if (s.kind() !== s.kind(here)) bad.push('省いたときが location.hostname と違う');
      if (s.HREF !== '../') bad.push('HREF が「' + s.HREF + '」');
      if (s.node(null) !== null) bad.push('node(null) が null でない');
      var a = s.node('link');
      if (!a || a.tagName !== 'A' || a.getAttribute('href') !== '../') bad.push('node(link) がリンクでない');
      var p = s.node('moved');
      if (!p || p.tagName === 'A' || p.hasAttribute('href') || p.querySelector('[href]')) bad.push('node(moved) がリンクになっている');
      if (/https?:/i.test(s.HREF + s.TEXT.link + s.TEXT.moved)) bad.push('http: か https: の文字がある');
      return bad.length ? bad.join(' / ') : { ok: true, detail: table.length + '通り' };
    },
    { screen: 'title' },
  );
})();
