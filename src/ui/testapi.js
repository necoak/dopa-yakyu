// 自己テストの登録口（T-1101、D-108）。本番の1枚（dist/index.html）にも入る小さなファイル。
//
// 本番の1枚には src/ui/selftest*.js が入らない（自己テストは走らない）が、画面側のファイル
// （fx.js・play-fx.js・hold.js・screens/play.js・screens/sim.js）は自分の自己テストの項目を
// 読み込みのときに登録する。そこで登録口だけをここに置き、本番でも ui.registerSelfTest が
// 未定義にならないようにする（登録はするが、走らせる仕組み〔ui.runSelfTest〕は selftest.js にある）。
//
// 項目の足し方
//   Dopa.ui.registerSelfTest('名前', function (ctx) { ... }, { screen: '画面名' })
//   - ctx は { screen: いまの画面名, root: #app, params: ui.params }
//   - 戻り値: true / false、文字列（不合格の理由）、{ ok, detail } のどれか。Promise でもよい
//   - 例外を投げたら不合格（detail に例外のメッセージ）
//   - opts.screen を付けるとその画面のときだけ動く。付けなければ全画面で動く
//
// 登録したものは Dopa.ui.selfTests（配列。{ name, fn, screen }）に溜まる。走らせるのは
// src/ui/selftest.js の ui.runSelfTest（検査用の1枚 dist/index.test.html にだけ入る）
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});

  var tests = (ui.selfTests = ui.selfTests || []);

  ui.registerSelfTest = function (name, fn, opts) {
    if (!name || typeof fn !== 'function') throw new Error('registerSelfTest: 名前と関数が要ります: ' + name);
    tests.push({ name: String(name), fn: fn, screen: opts && opts.screen ? String(opts.screen) : null });
  };
})();
