// 画面の土台。globalThis.Dopa.ui に登録する普通のスクリプト（モジュールではない）。
// UI はゲームのルールを持たない。エンジンの状態とイベントを描くだけにする。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});

  var DEFAULT_SCREEN = 'title';
  var screens = {};

  // 画面を登録する。def は { render(root, ctx) } を持つ。render は後片付け用の関数を返してよい
  ui.registerScreen = function (name, def) {
    if (!name || !def || typeof def.render !== 'function') {
      throw new Error('registerScreen: 画面の定義が正しくありません: ' + name);
    }
    screens[name] = def;
  };

  ui.listScreens = function () {
    return Object.keys(screens).sort();
  };

  // URL の ?screen=画面名&seed=数&selftest を読む
  ui.parseParams = function (search) {
    var params = new URLSearchParams(search || '');
    var seedText = params.get('seed');
    var seed = seedText !== null && /^-?\d+$/.test(seedText) ? parseInt(seedText, 10) : null;
    return {
      screen: params.get('screen') || DEFAULT_SCREEN,
      seed: seed,
      selftest: params.has('selftest'),
    };
  };

  var current = { name: null, cleanup: null };

  ui.show = function (name, ctx) {
    var root = document.getElementById('app');
    if (!root) throw new Error('#app が見つかりません');
    var def = screens[name];
    if (!def) {
      root.setAttribute('data-screen-unknown', String(name));
      name = DEFAULT_SCREEN;
      def = screens[name];
    } else {
      root.removeAttribute('data-screen-unknown');
    }
    if (typeof current.cleanup === 'function') {
      try {
        current.cleanup();
      } catch (e) {
        console.error(e);
      }
    }
    root.textContent = '';
    root.setAttribute('data-screen', name);
    var cleanup = def.render(root, ctx || {});
    current = { name: name, cleanup: typeof cleanup === 'function' ? cleanup : null };
    return name;
  };

  ui.start = function () {
    var params = ui.parseParams(location.search);
    ui.params = params;
    try {
      ui.show(params.screen, { seed: params.seed });
      document.documentElement.setAttribute('data-ready', '1');
    } finally {
      // 画面の描画で例外が出ても自己テストは走らせ、結果を DOM に残す（src/ui/selftest.js）
      if (params.selftest && typeof ui.runSelfTest === 'function') ui.runSelfTest();
    }
  };

  // 小さな DOM 作成ヘルパー。文字は textContent で入れる
  ui.el = function (tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key.indexOf('on') === 0 && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? '' : String(value));
      });
    }
    (children || []).forEach(function (child) {
      if (child === null || child === undefined) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  };
})();
