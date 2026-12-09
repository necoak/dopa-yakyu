// 時計の番号の取り違えの見張り（T-1220）。検査用の1枚（dist/index.test.html）にだけ入り、?selftest のときだけ動く。
//
// requestAnimationFrame の番号と setTimeout・setInterval の番号は、別々に 1, 2, 3… と振られる。
// rAF の番号を clearTimeout に渡すと、たまたま同じ番号の関係のない時計（長押しの判定、自動で進むタイマー、
// 自己テストの待ちなど）が消える。番号が重なるかどうかは時の運なので、ふつうに測っても見つけにくい
// （T-1216 の e2e で、WebKit だけで自己テストが終わらなくなった原因。play-fx.js の stopClock）。
//
// そこで ?selftest のときは、rAF の返す番号を BASE だけずらして（setTimeout の番号と重ならない範囲にして）渡し、
//   - clearTimeout・clearInterval に rAF の番号が来た
//   - cancelAnimationFrame に rAF でない番号が来た
// を記録する。記録は「時計の番号を取り違えない」の項目が、ほかの項目がすべて走ったあと（早送りや画面の
// 描き直しで演出の時計を止めたあと）に調べる。ずらした番号はこのファイルの cancelAnimationFrame が戻して
// 本物に渡すので、取り違えのない呼び方の動きは変わらない。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});
  var g = globalThis;

  // rAF の番号をずらす量（setTimeout の番号はここまで届かない。2^31 より小さく保つ）
  var BASE = 1000000000;
  // detail に並べる記録の数の上限
  var MAX_LISTED = 5;

  var misuses = [];
  var watching = false;

  function isOn() {
    try {
      return typeof location !== 'undefined' && new URLSearchParams(location.search).has('selftest');
    } catch (e) {
      return false;
    }
  }

  // どこから呼ばれたか（スタックの、caller・note・差し替えた関数の3つを飛ばした次の行）
  var SKIP_FRAMES = 3;
  function caller() {
    var stack = String(new Error().stack || '')
      .split('\n')
      .map(function (line) { return line.trim(); })
      .filter(function (line) { return line && !/^Error\b/.test(line); });
    var line = stack[SKIP_FRAMES] || '';
    return line.replace(/^at\s+/, '').replace(/(file:\/\/)?[^\s(@]*\/(index[^/:]*)/, '$2').replace(/\?[^:)]*/, '').slice(0, 80);
  }

  function note(kind, id) {
    var at = caller();
    misuses.push(kind + '(' + id + ')' + (at ? ' ← ' + at : ''));
  }

  function install() {
    if (typeof g.requestAnimationFrame !== 'function' || typeof g.cancelAnimationFrame !== 'function') return;
    var raf = g.requestAnimationFrame;
    var caf = g.cancelAnimationFrame;
    var ct = g.clearTimeout;
    var ci = g.clearInterval;
    g.requestAnimationFrame = function (cb) {
      return BASE + raf.call(g, cb);
    };
    g.cancelAnimationFrame = function (id) {
      if (typeof id === 'number' && id >= BASE) return caf.call(g, id - BASE);
      if (id !== null && id !== undefined) note('cancelAnimationFrame に rAF でない番号', id);
      return undefined;
    };
    g.clearTimeout = function (id) {
      if (typeof id === 'number' && id >= BASE) return note('clearTimeout に rAF の番号', id - BASE);
      return ct.call(g, id);
    };
    g.clearInterval = function (id) {
      if (typeof id === 'number' && id >= BASE) return note('clearInterval に rAF の番号', id - BASE);
      return ci.call(g, id);
    };
    watching = true;
  }

  if (isOn()) install();

  // 見張りが働いているかを自己テストから確かめる口
  ui.clockWatch = {
    watching: function () { return watching; },
    misuses: function () { return misuses.slice(); },
  };

  // ほかの項目がすべて走ったあとに調べる（last：src/ui/selftest.js の ui.runSelfTest が最後に回す）
  var tests = (ui.selfTests = ui.selfTests || []);
  tests.push({
    name: '時計の番号を取り違えない（rAF の番号を clearTimeout に渡さない）',
    screen: null,
    last: true,
    fn: function () {
      if (!watching) return { ok: true, detail: 'requestAnimationFrame がないので見張っていない' };
      if (misuses.length === 0) return { ok: true, detail: '取り違えなし' };
      var shown = misuses.slice(0, MAX_LISTED).join(' / ');
      if (misuses.length > MAX_LISTED) shown += ' ほか' + (misuses.length - MAX_LISTED) + '件';
      return { ok: false, detail: shown };
    },
  });
})();
