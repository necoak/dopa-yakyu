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

  // チームメイト選択（M8、D-067。M9、D-077）：選んだカードをもう一度押すと枠から外れ、また選べる（同じ選手が2つの枠に入らない）、
  // 最大 max 人、枠を押しても外れてまた選べる、合計はエンジンの値（teammateBonusTotalFor）、
  // 送る chooseTeammates に同じ id が入らない（ui.act を差し替えて送る中身だけ見る）
  ui.registerSelfTest(
    'チームメイトの選び方（選んだカードをもう一度押すと外す）',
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
      var act = ui.act;
      var sent = null;
      try {
        var byId = {};
        (ui.currentContext().players || []).forEach(function (p) { byId[p.id] = p; });
        function filled() { return root.querySelectorAll('.slot--filled').length; }
        function total(list) { return Dopa.view.bonusText(Dopa.engine.teammateBonusTotalFor(state.player, list)); }
        if (q(root, '.pcard__count')) bad.push('人数の表示（.pcard__count）が残っている');
        if (root.textContent.indexOf('何人分') >= 0) bad.push('「何人分」の文言が出ている');
        // いったん全部外す
        var guard = 0;
        while (q(root, '.slot--filled') && guard++ < 10) q(root, '.slot--filled').click();
        var card = cards[0];
        // 押すと入り、もう一度押すと外れる（D-077）。何回押しても枠は0か1（同じ選手が2つの枠に入らない）
        card.click();
        if (filled() !== 1) bad.push('1回押して枠が ' + filled() + '（1のはず）');
        if (card.getAttribute('aria-pressed') !== 'true' || !card.hasAttribute('data-picked')) bad.push('選んだカードに aria-pressed="true"・data-picked がない');
        if (card.hasAttribute('aria-disabled')) bad.push('選んだカードに aria-disabled がある（押せるボタンのはず）');
        card.click();
        if (filled() !== 0) bad.push('選んだカードをもう一度押しても外れない（枠 ' + filled() + '）');
        if (card.hasAttribute('data-picked') || card.getAttribute('aria-pressed') !== 'false') bad.push('外したカードに選んだ印が残る');
        for (var i = 0; i < max + 1; i++) card.click();
        if (filled() !== (max + 1) % 2) bad.push('同じ選手を' + (max + 1) + '回押して枠が ' + filled() + '（' + ((max + 1) % 2) + 'のはず）');
        if (root.textContent.indexOf('外すときは上の枠を押してください') >= 0) bad.push('M8 の知らせが出ている');
        while (q(root, '.slot--filled') && guard++ < 20) q(root, '.slot--filled').click();
        card.click();
        // ほかのカードで枠を埋める（1枚に1回ずつ。最後にもう1枚押しても増えない）
        for (var j = 1; j < cards.length && filled() < max; j++) cards[j].click();
        var want = Math.min(max, cards.length);
        if (filled() !== want) bad.push('別々の選手で枠が ' + filled() + '（' + want + 'のはず）');
        if (cards.length > max) {
          cards[max].click();
          if (filled() !== want) bad.push(max + 1 + '人目で枠が増えた');
        }
        var chosen = [];
        Array.prototype.forEach.call(cards, function (c) { if (c.hasAttribute('data-picked')) chosen.push(byId[c.getAttribute('data-player')]); });
        if (chosen.length !== want) bad.push('選んだ印の数 ' + chosen.length);
        var got = q(root, '.bonus__value').textContent;
        if (got !== total(chosen)) bad.push('合計 ' + got + '（エンジンは ' + total(chosen) + '）');
        // 送る中身：同じ id がない、選んだ選手と同じ
        ui.act = function (action) { sent = action; return null; };
        q(root, '[data-action="start"]').click();
        ui.act = act;
        if (!sent || sent.type !== 'chooseTeammates') bad.push('始めるで chooseTeammates を送らない');
        else {
          var ids = sent.teammates.map(function (t) { return t.id; });
          var uniq = ids.filter(function (id, k) { return ids.indexOf(id) === k; });
          if (uniq.length !== ids.length) bad.push('送る選手に同じ id がある（' + ids.join(',') + '）');
          if (ids.length !== want) bad.push('送る人数 ' + ids.length);
        }
        // 上の枠を押しても外れて（M8 の操作も残す）、そのカードをまた選べる
        q(root, '[data-slot="0"]').click();
        if (filled() !== want - 1) bad.push('枠を押しても外れない（' + filled() + '）');
        if (card.hasAttribute('data-picked') || card.getAttribute('aria-pressed') === 'true') bad.push('外したカードが選んだ形のまま');
        card.click();
        if (filled() !== want) bad.push('外したカードをまた選べない');
        // 選んだカードを押して外し、別のカードで選び直して始めても、同じ id を送らない
        if (cards.length > want) {
          card.click();
          if (filled() !== want - 1) bad.push('選んだカードを押して外せない（' + filled() + '）');
          var spare = null;
          Array.prototype.forEach.call(cards, function (c) { if (!spare && !c.hasAttribute('data-picked') && c !== card) spare = c; });
          if (spare) spare.click();
          card.click();
          if (filled() !== want) bad.push('選び直したあとの枠 ' + filled());
          ui.act = function (action) { sent = action; return null; };
          q(root, '[data-action="start"]').click();
          ui.act = act;
          var ids2 = sent && sent.teammates ? sent.teammates.map(function (t) { return t.id; }) : [];
          if (ids2.filter(function (id, k) { return ids2.indexOf(id) === k; }).length !== ids2.length) bad.push('選び直して送る選手に同じ id（' + ids2.join(',') + '）');
        }
        var label = q(root, '[data-action="start"]').textContent;
        if (label.indexOf(String(want)) < 0) bad.push('始めるボタンの文言: ' + label);
      } finally {
        ui.act = act;
        redraw('teammates');
      }
      return {
        ok: bad.length === 0,
        detail: bad.length ? bad.join(' / ') : '押すと入り、もう一度押すと外れ（aria-pressed、aria-disabled なし）、別々の選手で' + Math.min(max, cards.length) + '枠、送る id に重複なし、枠を押しても外れてまた選べ、選び直しても重複なし、合計はエンジンと一致',
      };
    },
    { screen: 'teammates' },
  );

  // チームメイトのカード（M8、D-068）：相性（.pcard__match[data-match]、teammateMatchLabel）とかけたあとのボーナス（.pcard__bonus）が
  // teammateMatch と同じ。合計（.bonus__value）は、選んだ印のカードの teammateBonusTotalFor と同じ
  ui.registerSelfTest(
    'チームメイトのカードの相性・ボーナスがエンジンと同じ',
    function (ctx) {
      var root = ctx.root;
      var state = ui.game.state;
      if (!state || state.phase !== 'teammates') return '局面が teammates ではありません';
      var cards = root.querySelectorAll('[data-player]');
      if (cards.length === 0) return { ok: true, detail: '保存した選手0人（カードなし）' };
      var byId = {};
      (ui.currentContext().players || []).forEach(function (p) { byId[p.id] = p; });
      var bad = [];
      var types = {};
      var chosen = [];
      Array.prototype.forEach.call(cards, function (c) {
        var p = byId[c.getAttribute('data-player')];
        if (!p) return bad.push('カードの選手が見つからない: ' + c.getAttribute('data-player'));
        var m = Dopa.engine.teammateMatch(state.player, p);
        var tag = c.querySelector('.pcard__match');
        var b = c.querySelector('.pcard__bonus');
        if (!tag || tag.getAttribute('data-match') !== m.type) bad.push(p.name + ' の相性 ' + (tag ? tag.getAttribute('data-match') : 'なし') + '（エンジンは ' + m.type + '）');
        else if (tag.textContent !== Dopa.view.teammateMatchLabel(m.type)) bad.push(p.name + ' の相性の文字 ' + tag.textContent);
        if (!b || b.textContent !== Dopa.view.bonusText(m.bonus)) bad.push(p.name + ' のボーナス ' + (b ? b.textContent : 'なし') + '（エンジンは ' + Dopa.view.bonusText(m.bonus) + '）');
        types[m.type] = (types[m.type] || 0) + 1;
        if (c.hasAttribute('data-picked')) chosen.push(p);
      });
      var want = Dopa.view.bonusText(Dopa.engine.teammateBonusTotalFor(state.player, chosen));
      var got = q(root, '.bonus__value').textContent;
      if (got !== want) bad.push('合計 ' + got + '（エンジンは ' + want + '）');
      var seen = Object.keys(types).map(function (t) { return t + ' ' + types[t]; }).join('・');
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : cards.length + '枚（' + seen + '）と合計 ' + got + ' がエンジンと一致' };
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
        // 見本 school:warn（T-917、U8）は1枚押した形で描く（ctx.pickOffer）
        var picked = typeof (ui.currentContext() || {}).pickOffer === 'number';
        if (!picked && (!submit || !submit.disabled)) bad.push('選ぶ前に決定できる');
        if (picked && (!submit || submit.disabled || root.querySelectorAll('[data-offer][aria-pressed="true"]').length !== 1)) bad.push('見本で1枚押した形になっていない');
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

  // 結果カードの経歴のレギュラーの表示：M8 までは小学（地元チーム）の行に出さなかった（D-033）。M9（D-074）から小学も立場の判定が
  // あるので、立場の記録（Dopa.save.careerRoles）がある選手は小学の行にも出し、ない古い選手（M8 まで）は小学の行に出さない。
  // ほかの段階の行には出す。経歴の印（.pip）の [data-role] は立場の記録と同じ（null の古い選手は付けない）
  ['result', 'roster'].forEach(function (screen) {
    ui.registerSelfTest(
      '経歴の行のレギュラーの表示（小学は立場の記録があるときだけ）',
      function (ctx) {
        var rows = ctx.root.querySelectorAll('.career__row');
        if (rows.length === 0) return { ok: true, detail: '経歴の表示なし' };
        var career = resultCareer();
        var bad = [];
        var kids = 0;
        for (var i = 0; i < rows.length; i++) {
          var stage = rows[i].getAttribute('data-stage');
          var reg = q(rows[i], '.career__reg');
          var entry = career ? career[i] : null;
          var roles = entry ? Dopa.save.careerRoles(entry) : null;
          if (stage === 'elementary') {
            kids++;
            if (!roles && (reg || /レギュラー/.test(rows[i].textContent))) bad.push('立場の記録のない小学の行に「' + (reg ? reg.textContent : 'レギュラー') + '」がある');
            if (roles && !reg) bad.push('立場の記録のある小学の行にレギュラーの表示がない');
          } else if (!reg) {
            bad.push(stage + 'の行にレギュラーの表示がない');
          }
          var pips = rows[i].querySelectorAll('.pip');
          Array.prototype.forEach.call(pips, function (pip, k) {
            var want = roles && typeof roles[k] === 'string' ? roles[k] : null;
            if (pip.getAttribute('data-role') !== want) bad.push(stage + 'の' + (k + 1) + '年目の印の立場 ' + pip.getAttribute('data-role') + '（' + want + ' のはず）');
          });
        }
        if (kids === 0) bad.push('小学の行がない');
        return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : rows.length + '行（小学' + kids + '行。' + (career ? '経歴と照合' : '経歴なし') + '）' };
      },
      { screen: screen },
    );
  });

  // 結果カードに描いた経歴（入団は SavedPlayer の career、引退は StageRecord から作った行。名鑑の詳しい表示はその選手）
  function resultCareer() {
    var c = ui.currentContext();
    var st = ui.game.state;
    var card = document.querySelector('.rcard[data-player]');
    var id = card ? card.getAttribute('data-player') : null;
    var p = id ? Dopa.save.findPlayer({ v: 1, players: ui.players() }, id) : null;
    if (p) return p.career;
    if (st && st.result && st.result.id === id) return st.result.career;
    if (st && st.player && st.player.id === id && st.career) {
      return st.career.stages.map(function (rec) {
        return { roles: (rec.years || []).map(function (y) { return typeof y.role === 'string' ? y.role : null; }) };
      });
    }
    return c && c.player ? c.player.career : null;
  }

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
