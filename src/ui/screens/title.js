// タイトル画面（雛形）。ロゴとメニューだけを出す。メニューの行き先は後のタスクでつなぐ。
(function () {
  'use strict';
  var ui = globalThis.Dopa.ui;
  var el = ui.el;

  // 野球ボールの絵（インライン SVG。xmlns は HTML の中では不要なので付けない）
  var BALL_SVG =
    '<svg class="title__ball" viewBox="0 0 100 100" role="img" aria-label="ボール">' +
    '<circle cx="50" cy="50" r="46" fill="#fbfbf7" stroke="#d9d6cc" stroke-width="2"/>' +
    '<path d="M22 16 C38 34 38 66 22 84" fill="none" stroke="#e0464b" stroke-width="3" stroke-dasharray="5 4"/>' +
    '<path d="M78 16 C62 34 62 66 78 84" fill="none" stroke="#e0464b" stroke-width="3" stroke-dasharray="5 4"/>' +
    '</svg>';

  ui.registerScreen('title', {
    render: function (root) {
      var hero = el('div', { class: 'title__hero' });
      hero.innerHTML = BALL_SVG;
      hero.appendChild(el('h1', { class: 'title__logo', text: 'ドパ球' }));
      hero.appendChild(el('p', { class: 'title__ruby', text: 'ドパだま' }));
      hero.appendChild(el('p', { class: 'title__tagline', text: '1タップで1年。めざせドラフト指名' }));

      var menu = el('nav', { class: 'title__menu', 'aria-label': 'メニュー' }, [
        el('button', { class: 'btn btn--primary', type: 'button', disabled: true, 'data-action': 'start', text: 'はじめる' }),
        el('button', { class: 'btn', type: 'button', disabled: true, 'data-action': 'roster', text: '選手名鑑' }),
        el('button', { class: 'btn', type: 'button', disabled: true, 'data-action': 'howto', text: '遊び方' }),
        el('p', { class: 'title__note', text: '準備中' }),
      ]);

      root.appendChild(el('section', { class: 'screen title' }, [hero, menu]));
    },
  });
})();
