// モード選択。pending.modes の大きなボタンと1行の説明。
// 接待・超接待は「指名されやすい代わりに、育つ選手は小粒になる」ことを、説明の文と
// 右側のボールの大きさ（育つ大きさの目安。数値ではない）で伝える。
// 左上の「‹」はタイトルへ（UI だけ。遊びかけの state を捨てる）。選手作成の入力の「‹」はエンジンの back でここへ戻る（M8）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 1行の説明（数値は書かない。違いの中身はエンジンと config.js が持つ）。
  // M9 の U11：能力の上限（config の modes[mode].statCap）を添え、超接待は「必ず指名されるわけではない」ことを書く
  var MODE_TEXT = {
    normal: 'いちばん強い選手が育つ本番のモード',
    easy: '当たりが出やすく、指名されやすい',
    veryEasy: '大当たり連発。最も指名されやすい（必ず指名されるわけではない）',
  };
  // 右のボールの大きさ（見た目の段階。並びの順に大・中・小）
  var BALL_SIZES = ['l', 'm', 's'];

  ui.registerScreen('mode', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.pending || !state.pending.modes) return ui.show('title');
      var modes = state.pending.modes;
      var busy = false;
      var list = el(
        'div',
        { class: 'mode-list' },
        modes.map(function (id, i) {
          return el(
            'button',
            {
              class: 'mode-btn mode-btn--' + id,
              type: 'button',
              'data-mode': id,
              'data-primary': i === 0 ? true : null,
              onclick: function () {
                if (busy) return;
                busy = true;
                if (!ui.act({ type: 'chooseMode', mode: id })) busy = false;
              },
            },
            [
              el('span', { class: 'mode-btn__body' }, [
                el('span', { class: 'mode-btn__label', text: ui.modeLabel(id) }),
                el('span', { class: 'mode-btn__text', text: MODE_TEXT[id] || '' }),
                el('span', { class: 'mode-btn__cap', 'data-cap': String(Dopa.config.modes[id].statCap), 'data-nowrap': true, text: '能力の上限 ' + Dopa.config.modes[id].statCap }),
              ]),
              ui.ballSvg('mode-btn__ball mode-btn__ball--' + (BALL_SIZES[i] || 's')),
            ],
          );
        }),
      );
      var note = el('div', { class: 'mode-note', role: 'note' }, [
        ui.icon('info', 'mode-note__icon'),
        el('p', { class: 'mode-note__text' }, [
          el('strong', { text: '接待・超接待は指名されやすい代わりに、育つ選手は小粒になる' }),
          el('span', { class: 'mode-note__sub', text: 'ボールの大きさは育つ大きさの目安。どのモードで作った選手も、あとでチームメイトにできます' }),
        ]),
      ]);
      root.appendChild(
        el('section', { class: 'screen' }, [
          ui.head('モードを選ぶ', 'このプレイの間は変えられません', { back: function () { ui.show('title'); } }),
          el('div', { class: 'body body--center' }, [list, note]),
        ]),
      );
    },
  });

  // ---- 見本（?screen=mode&preset=…） ----

  // 選手作成の入力から「‹」で戻ったモード選択（M8。エンジンの back で戻した state）
  ui.registerPreset('mode', 'back', function () {
    var chosen = Dopa.engine.step(ui.game.state, { type: 'chooseMode', mode: ui.game.state.pending.modes[0] });
    var r = Dopa.engine.step(chosen.state, { type: 'back' });
    ui.game = { state: r.state, events: r.events };
    return null;
  });
})();
