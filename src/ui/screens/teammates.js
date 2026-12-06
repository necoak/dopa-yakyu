// チームメイト選択。保存した選手のカード（評価ランク、特殊能力、1人あたりの成長ボーナス、作成モードの印）から
// 最大 pending.max 人。同じ選手を何人分でも選べる（docs/api.md 5節）。選ばずに始めてもよい。
// 評価とボーナスの合計はエンジンの補助関数（teammateEval、teammateBonusTotal）で求め、UI は計算しない。
// 操作：カードを押すと空いている枠に入る。上の枠を押すとその枠から外す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 名鑑に残るのは入団した選手だけ（D-053）。順位は「〇位」だけ（D-055・D-057）
  function playerMeta(p) {
    return ui.positionLabel(p.position) + '・' + Dopa.view.routeLabel(p.route, true) + ' ' + Dopa.view.draftRankLabel(p.draftRank);
  }

  ui.registerScreen('teammates', {
    render: function (root, ctx) {
      if (!ctx.state || !ctx.state.pending) return ui.show('title');
      var max = ctx.state.pending.max;
      var cap = Dopa.config.teammates.bonusCap;
      var players = Dopa.view.sortPlayers(ctx.players || [], 'eval');
      var evals = {};
      players.forEach(function (p) { evals[p.id] = Dopa.engine.teammateEval(p); });
      var byId = {};
      players.forEach(function (p) { byId[p.id] = p; });

      var picked = []; // 選んだ選手の id（同じ id が何度入ってもよい）
      (ctx.initialPicks || []).forEach(function (i) {
        if (players[i] && picked.length < max) picked.push(players[i].id);
      });
      var busy = false;

      // ---- 上の枠 ----
      var slots = [];
      for (var i = 0; i < max; i++) {
        slots.push(
          el('button', {
            class: 'slot',
            type: 'button',
            'data-slot': String(i),
            onclick: (function (index) {
              return function () {
                if (index >= picked.length) return;
                picked.splice(index, 1);
                update();
              };
            })(i),
          }),
        );
      }

      // ---- 合計 ----
      var totalValue = el('span', { class: 'bonus__value' });
      var meterFill = el('span', { class: 'bonus__fill' });
      var totalNote = el('span', { class: 'bonus__note' });
      var bonus = el('div', { class: 'bonus' }, [
        el('div', { class: 'bonus__row' }, [
          el('span', { class: 'bonus__label' }, [el('span', { text: '成長ボーナス合計' }), totalNote]),
          totalValue,
        ]),
        el('span', { class: 'bonus__meter', 'aria-hidden': 'true' }, [meterFill]),
      ]);
      var hint = el('p', { class: 'tm__hint', 'aria-live': 'polite' });

      // ---- カード ----
      var cards = players.map(function (p) {
        var ev = evals[p.id];
        var countBadge = el('span', { class: 'pcard__count' });
        var card = el('button', {
          class: 'card pcard pcard--pick',
          type: 'button',
          'data-player': p.id,
          'aria-pressed': 'false',
          onclick: function () {
            if (picked.length >= max) {
              hint.textContent = max + '人までです。外すときは上の枠を押してください';
              hint.classList.add('tm__hint--warn');
              return;
            }
            picked.push(p.id);
            update();
          },
        }, [
          el('span', { class: 'pcard__rank' }, [
            ui.rankBadge(ev.rank, 'rank--big'),
            el('span', { class: 'pcard__rank-label', text: '評価' }),
          ]),
          el('span', { class: 'pcard__main' }, [
            el('span', { class: 'pcard__top' }, [
              el('span', { class: 'pcard__name', text: p.name }),
              ui.modeMark(p.mode),
              p.genius ? el('span', { class: 'mini-tag mini-tag--gold', text: '天才型' }) : null,
            ]),
            el('span', { class: 'pcard__meta', text: playerMeta(p) }),
            ui.abilityChips(p.abilities, { emptyText: '特殊能力なし' }),
          ]),
          el('span', { class: 'pcard__side' }, [
            el('span', { class: 'pcard__bonus', text: ui.plusPct(ev.bonus) }),
            countBadge,
          ]),
        ]);
        card._count = countBadge;
        return card;
      });

      var submit = ui.button('', function () {
        if (busy) return;
        busy = true;
        var chosen = picked.map(function (id) { return byId[id]; });
        if (!ui.act({ type: 'chooseTeammates', teammates: chosen })) busy = false;
      }, { primary: true, action: 'start' });

      function update() {
        slots.forEach(function (slot, i) {
          slot.textContent = '';
          var p = picked[i] ? byId[picked[i]] : null;
          slot.classList.toggle('slot--filled', !!p);
          if (p) {
            slot.setAttribute('aria-label', (i + 1) + '人目 ' + p.name + '（押すと外す）');
            slot.appendChild(ui.rankBadge(evals[p.id].rank));
            slot.appendChild(el('span', { class: 'slot__name', text: p.name }));
            slot.appendChild(ui.icon('close', 'slot__x'));
          } else {
            slot.setAttribute('aria-label', (i + 1) + '人目 空き');
            slot.appendChild(el('span', { class: 'slot__empty', text: '空き' }));
          }
        });
        cards.forEach(function (c) {
          var n = picked.filter(function (id) { return id === c.getAttribute('data-player'); }).length;
          c.setAttribute('aria-pressed', String(n > 0));
          c._count.textContent = n > 0 ? '×' + n : '';
          c.classList.toggle('pcard--full', picked.length >= max && n === 0);
        });
        var chosen = picked.map(function (id) { return byId[id]; });
        var total = Dopa.engine.teammateBonusTotal(chosen);
        totalValue.textContent = ui.plusPct(total);
        meterFill.style.width = Math.min(100, cap > 0 ? (total / cap) * 100 : 0) + '%';
        bonus.classList.toggle('bonus--cap', cap > 0 && total >= cap);
        totalNote.textContent = cap > 0 && total >= cap ? '上限 ' + ui.pct(cap) + ' に達しています' : '上限 ' + ui.pct(cap);
        hint.classList.remove('tm__hint--warn');
        hint.textContent = picked.length >= max ? '枠がいっぱいです。押すと外せます' : 'カードを押すと枠に入ります（同じ選手を何人分でも）';
        submit.textContent = picked.length ? picked.length + '人と始める' : 'ひとりで始める';
      }
      update();

      var body;
      if (cards.length) {
        body = el('div', { class: 'body tm__body' }, [
          el('div', { class: 'slots', role: 'group', 'aria-label': '選んだチームメイト' }, slots),
          bonus,
          hint,
          ui.scrollBox([el('div', { class: 'card-list' }, cards)]),
        ]);
      } else {
        var art = el('div', { class: 'empty__art' });
        art.appendChild(ui.ballSvg('empty__ball'));
        body = el('div', { class: 'body body--center tm__body' }, [
          el('div', { class: 'empty empty--box' }, [
            art,
            // 保存データを読めないときは「まだいない」とは言い切らない（知らせは下の1行）
            el('p', { class: 'empty__title', text: ui.saveProblems().length ? '選べる選手がいません' : '保存した選手はまだいません' }),
          ].concat(
            // 保存データを読めないとき（版違い・壊れている・端末で保存できない）は、その理由に合った文にする（storage.js）
            ui.saveEmptyLines().map(function (t) { return el('p', { class: 'empty__text', text: t }); }),
          )),
          ui.saveNote({ compact: true }),
        ]);
      }

      root.appendChild(
        el('section', { class: 'screen teammates' }, [
          ui.head('チームメイトを選ぶ', '最大' + max + '人。選ばなくても始められます'),
          body,
          ui.foot([submit]),
        ]),
      );
    },
  });

  // ---- 見本（?screen=teammates&preset=…） ----

  // 見本の名前（見た目の確認用。長い名前と短い名前を混ぜる）
  var SAMPLE_NAMES = ['ドパ太郎', '球野ひかる', 'スライダー健', '剛速球之介丸', '鉄壁まもる', 'ミート一郎', 'あおい', '走れ快足', '晩成の星', '超接待マン'];

  // 入団した選手だけを集める（引退した seed は飛ばす。M6：引退は保存しない）
  var SAMPLE_GUARD = 50;
  function samples(seed, count) {
    var modes = Object.keys(Dopa.config.modes);
    var out = [];
    for (var i = 0; out.length < count && i < count * SAMPLE_GUARD; i++) {
      var n = out.length;
      var r = Dopa.sim.playOne({ seed: (seed >>> 0) + i, now: i + 1, mode: modes[n % modes.length], policy: 'smart' });
      if (!r.saved) continue;
      var p = JSON.parse(JSON.stringify(r.saved));
      p.name = SAMPLE_NAMES[n % SAMPLE_NAMES.length];
      out.push(p);
    }
    return out;
  }

  function seedOf(params) {
    return params.seed === null || params.seed === undefined ? 1 : params.seed;
  }

  // 保存した選手が0人
  ui.registerPreset('teammates', 'empty', function () {
    ui.setPlayers([]);
    return { players: [] };
  });

  // 保存データが読めず（版違い）、選べる選手が0人。メモリの上の入れ物を読ませる（localStorage には触らない）
  ui.registerPreset('teammates', 'locked', function () {
    var key = Dopa.config.save.storageKey;
    var init = {};
    init[key] = JSON.stringify({ v: Dopa.config.save.storeVersion + 1, players: [] });
    ui.openStore(ui.memoryStorage(init), key);
    return { players: [] };
  });

  // 3人を選んだ形（同じ選手を2人分）
  ui.registerPreset('teammates', 'picked', function (params) {
    var players = samples(seedOf(params), 5);
    ui.setPlayers(players);
    return { players: players, initialPicks: [0, 0, 2] };
  });

  // 保存した選手が多い（20人）
  var MANY = 20;
  ui.registerPreset('teammates', 'many', function (params) {
    var players = samples(seedOf(params), MANY);
    ui.setPlayers(players);
    return { players: players, initialPicks: [1] };
  });
})();
