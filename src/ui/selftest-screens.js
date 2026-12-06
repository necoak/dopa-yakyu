// 画面ごとの操作の自己テスト（T-203）。?selftest のとき、その画面を開いていれば動く。
// 画面のボタンを押して DOM の変化を確かめ、終わったら同じ ctx で描き直して元の見た目に戻す
// （スクリーンショットは自己テストのあとに撮るため）。エンジンの step は呼ばない（押すのは送信の手前まで）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function q(root, sel) {
    return root.querySelector(sel);
  }

  function redraw(screen) {
    var ctx = ui.currentContext();
    ui.show(screen, ctx);
  }

  // 選手作成：名前の長さと守備位置で決定ボタンが切り替わる（名前の決まりは validateName が持つ）
  ui.registerSelfTest(
    '選手作成の入力',
    function (ctx) {
      var root = ctx.root;
      var state = ui.game.state;
      if (!state || state.phase !== 'create') return { ok: true, detail: '入力の前ではない（抽選結果の表示）' };
      var bad = [];
      try {
        var input = q(root, '#create-name');
        var submit = q(root, '[data-action="create"]');
        var max = state.pending.nameMaxLength;
        function type(v) {
          input.value = v;
          input.dispatchEvent(new Event('input'));
        }
        var batter = q(root, '.pos-btn');
        var pitcher = q(root, '.kind-btn[data-position]');
        if (!input || !submit || !batter || !pitcher) return '入力欄・決定ボタン・守備位置のボタンが見つかりません';
        type('');
        batter.click();
        if (!submit.disabled) bad.push('名前が空なのに決定できる');
        type(new Array(max + 2).join('球'));
        if (!submit.disabled) bad.push(max + 1 + '文字で決定できる');
        if (!q(root, '.field__help--error')) bad.push(max + 1 + '文字でエラーの表示がない');
        // 制御文字（タブ）を含む名前は validateName が 'badChar' を返す（T-308）。その文言を出し、決定できない
        type('ドパ\t太郎');
        if (!submit.disabled) bad.push('タブを含む名前で決定できる');
        var help = q(root, '.field__help--error');
        if (!help || help.textContent.indexOf('使えない文字') < 0) bad.push('タブを含む名前で文言がない（' + (help ? help.textContent : 'なし') + '）');
        type(new Array(max + 1).join('球'));
        if (submit.disabled) bad.push(max + '文字と守備位置で決定できない');
        if (q(root, '.field__help--error')) bad.push(max + '文字でエラーの表示が残る');
        if (q(root, '[data-kind="batter"]').getAttribute('aria-pressed') !== 'true') bad.push('守備位置を押しても野手にならない');
        pitcher.click();
        if (submit.disabled) bad.push('投手で決定できない');
        if (batter.getAttribute('aria-pressed') !== 'false') bad.push('投手にしても野手の守備位置が選ばれたまま');
        q(root, '[data-kind="batter"]').click();
        if (!submit.disabled) bad.push('野手に切り替えた直後（守備位置なし）で決定できる');
      } finally {
        redraw('create');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '空・' + (state.pending.nameMaxLength + 1) + '文字・タブ入り（使えない文字の文言）・守備位置なしで押せず、そろうと押せる' };
    },
    { screen: 'create' },
  );

  // チームメイト選択：同じ選手を何人分でも、最大 max 人、枠を押すと外れる、合計はエンジンの値
  ui.registerSelfTest(
    'チームメイトの選び方',
    function (ctx) {
      var root = ctx.root;
      var state = ui.game.state;
      if (!state || state.phase !== 'teammates') return '局面が teammates ではありません';
      var cards = root.querySelectorAll('[data-player]');
      if (cards.length === 0) {
        var start = q(root, '[data-action="start"]');
        return { ok: !!start && !start.disabled, detail: '保存した選手0人。「' + (start ? start.textContent : '') + '」が押せる' };
      }
      var max = state.pending.max;
      var bad = [];
      try {
        // いったん全部外す
        var guard = 0;
        while (q(root, '.slot--filled') && guard++ < 10) q(root, '.slot--filled').click();
        var card = cards[0];
        for (var i = 0; i < max + 1; i++) card.click();
        var filled = root.querySelectorAll('.slot--filled').length;
        if (filled !== max) bad.push('同じ選手を' + (max + 1) + '回押して枠が ' + filled + '（' + max + 'のはず）');
        var count = card.querySelector('.pcard__count').textContent;
        if (count !== '×' + max) bad.push('カードの人数表示が ' + count);
        var p = Dopa.view.sortPlayers(ui.currentContext().players, 'eval')[0];
        var list = [];
        for (var j = 0; j < max; j++) list.push(p);
        var want = ui.plusPct(Dopa.engine.teammateBonusTotal(list));
        var got = q(root, '.bonus__value').textContent;
        if (got !== want) bad.push('合計 ' + got + '（エンジンは ' + want + '）');
        q(root, '[data-slot="0"]').click();
        filled = root.querySelectorAll('.slot--filled').length;
        if (filled !== max - 1) bad.push('枠を押しても外れない（' + filled + '）');
        var label = q(root, '[data-action="start"]').textContent;
        if (label.indexOf(String(max - 1)) < 0) bad.push('始めるボタンの文言: ' + label);
      } finally {
        redraw('teammates');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '同じ選手で' + max + '枠、' + (max + 1) + '人目は入らず、枠を押すと外れ、合計はエンジンと一致' };
    },
    { screen: 'teammates' },
  );
  // 進学先選択：カードを押すまで決定できず、押すとそのカードだけが選ばれる（まとめの段なら「進学先を選ぶ」が押せる）
  ui.registerSelfTest(
    '進学先の選び方',
    function (ctx) {
      var root = ctx.root;
      var state = ui.game.state;
      if (!state || state.phase !== 'school') return '局面が school ではありません';
      var step = q(root, '[data-step]');
      if (step && step.getAttribute('data-step') === 'summary') {
        var next = q(root, '[data-action="next"]');
        return { ok: !!next && !next.disabled && !!q(root, '.sum'), detail: '段階のまとめ。「' + (next ? next.textContent : '') + '」が押せる' };
      }
      var bad = [];
      try {
        var cards = root.querySelectorAll('[data-offer]');
        var submit = q(root, '[data-action="choose"]');
        if (cards.length !== state.pending.offers.length) bad.push('カードの数 ' + cards.length + '（候補は ' + state.pending.offers.length + '）');
        if (!submit || !submit.disabled) bad.push('選ぶ前に決定できる');
        // 公式戦の始まる学年（新設の「公式戦は3年目から」。T-404）：2年目以降からの学校だけに注記がある
        state.pending.offers.forEach(function (o, i) {
          var y = o.tournamentFromYear;
          var note = cards[i] && cards[i].querySelector('.scard__note--wait');
          var want = typeof y === 'number' && y > 1 ? '公式戦は' + y + '年目から' : null;
          if ((note ? note.textContent : null) !== want) bad.push(o.school.type + ' の公式戦の注記 ' + (note && note.textContent));
          if (o.school.type === 'rising' && !want) bad.push('新設に公式戦の注記がない');
        });
        if (cards.length > 1) {
          cards[1].click();
          var pressed = root.querySelectorAll('[data-offer][aria-pressed="true"]');
          if (pressed.length !== 1 || pressed[0] !== cards[1]) bad.push('押したカードだけが選ばれていない');
          if (submit.disabled) bad.push('選んでも決定できない');
          cards[0].click();
          if (cards[1].getAttribute('aria-pressed') !== 'false') bad.push('選び直しても前のカードが選ばれたまま');
        }
      } finally {
        redraw('school');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '選ぶ前は押せず、押したカードだけが選ばれ、選び直せる' };
    },
    { screen: 'school' },
  );

  // 結果カードの経歴：小学（地元チーム）の行にはレギュラーの表示を出さない（D-033）。ほかの段階の行には出す
  ['result', 'roster'].forEach(function (screen) {
    ui.registerSelfTest(
      '小学の経歴行にレギュラーの表示がない',
      function (ctx) {
        var rows = ctx.root.querySelectorAll('.career__row');
        if (rows.length === 0) return { ok: true, detail: '経歴の表示なし' };
        var bad = [];
        var kids = 0;
        for (var i = 0; i < rows.length; i++) {
          var stage = rows[i].getAttribute('data-stage');
          var reg = q(rows[i], '.career__reg');
          if (stage === 'elementary') {
            kids++;
            if (reg || /レギュラー/.test(rows[i].textContent)) bad.push('小学の行に「' + (reg ? reg.textContent : 'レギュラー') + '」がある');
          } else if (!reg) {
            bad.push(stage + 'の行にレギュラーの表示がない');
          }
        }
        if (kids === 0) bad.push('小学の行がない');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : rows.length + '行（小学' + kids + '行）' };
      },
      { screen: screen },
    );
  });

  // 選手名鑑：削除は2回押して確かめる。1回目では消えない
  ui.registerSelfTest(
    '名鑑の削除は確かめてから',
    function (ctx) {
      var root = ctx.root;
      var step = q(root, '[data-step]');
      if (step && step.getAttribute('data-step') !== 'list') return { ok: true, detail: '一覧ではない（詳しい表示）' };
      var before = ui.players().length;
      if (before === 0) return { ok: !!q(root, '.empty--box'), detail: '0人。空の表示がある' };
      var saved = ui.store;
      var backend = ui.saveBackend;
      var bad = [];
      try {
        // 削除の操作だけを確かめる。書き込み先を外し、見本の入れ物や保存の状態（控えの有無など）を変えない
        ui.saveBackend = null;
        var del = q(root, '[data-player] [data-action="delete"]');
        var id = del.closest('[data-player]').getAttribute('data-player');
        del.click();
        if (ui.players().length !== before) bad.push('1回押しただけで消えた');
        var armed = q(root, '[data-player="' + id + '"] [data-action="delete"]');
        if (!armed || armed.className.indexOf('icon-btn--armed') < 0) bad.push('確かめの表示にならない');
        else armed.click();
        if (ui.players().length !== before - 1) bad.push('2回押しても消えない（' + ui.players().length + '人）');
        if (q(root, '[data-player="' + id + '"]')) bad.push('消した選手が一覧に残っている');
      } finally {
        ui.store = saved;
        ui.saveBackend = backend;
        redraw('roster');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '1回目は確かめ、2回目で削除（' + before + '人 → ' + (before - 1) + '人）' };
    },
    { screen: 'roster' },
  );
})();
