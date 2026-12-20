// 「名鑑がいっぱいです」（画面ID rosterFull。M14 の X2、T-1407。D-153・D-154 (1)、docs/api.md 18.7・18.8）。
// 入団して終わったとき、書き込み先があって名鑑が上限（config.save.maxPlayers）以上なら、結果カードの前にこの画面を出す
// （出すかどうかは app.js の ui.act・ui.needsFullChoice が決める。この画面は選ばせて、決めたことを ui.saveChoice に置くだけ）。
// - 上：今回の選手（state.result）のカード。総合・評価ランク・特殊能力・作成モードの印（通常も含めて付ける）
// - 下：名鑑の一覧（名鑑と同じ並べ替え ui.rosterSorts）。1人を選ぶ（選んだ札は aria-pressed="true"・[data-picked]。
//   もう一度押すと選ぶのをやめる）。今回連れていったチームメイトも選べる（「今回のチームメイト」の札を付ける）。
//   一覧の中だけスクロールし、上のカードと下の列はいつも見える
// - 下の列：「今回の選手は保存しない」と「この選手と入れ替えて保存」（選ぶまで disabled）。どちらも2回押し
//   （D-059 と同じ守り。V1 の「最下段は確かめの要らない主ボタン」の例外なので、画面の根に data-confirm-foot を付ける）。
//   1回目で文が「もう一度押すと〇〇を消して保存します」／「もう一度押すと保存せずに進みます」に変わる。ほかの所を押すか、
//   ui.choiceGuard.GUARD.armMs たつと元に戻る。画面が出てから lockMs の間と、1回目から gapMs 未満の2回目は受け付けない
// - 入れ替え：ui.replacePlayer（Dopa.save.replacePlayer → ui.persistStore）。保存しない：名鑑を変えない。どちらも結果カードへ
// 規則は持たない（上限・入れ替えの決まりはエンジンの Dopa.save）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var HINT = '入れ替える選手を1人選んでください';
  var REPLACE = 'この選手と入れ替えて保存';
  var SKIP = '今回の選手は保存しない';

  // 2回押しの時間（D-059 と同じ値。draft.js の ui.choiceGuard.GUARD を使い、二か所に書かない）
  function guard() {
    return ui.choiceGuard.GUARD;
  }

  function now() {
    return Date.now();
  }

  function outcomeText(p) {
    return Dopa.view.routeLabel(p.route, true) + ' ' + Dopa.view.draftRankLabel(p.draftRank);
  }

  function metaText(p) {
    return ui.positionLabel(p.position) + '・総合 ' + Dopa.view.statValue(p.overall) + '・' + outcomeText(p);
  }

  // カードの中身（評価ランク・名前・作成モードの印・天才型・ポジションと総合と指名・特殊能力）。tags は名前の行に足す札
  function cardParts(p, tags, chipsOpts) {
    var ev = Dopa.engine.teammateEval(p);
    return [
      el('span', { class: 'pcard__rank' }, [ui.rankBadge(ev.rank, 'rank--big'), el('span', { class: 'pcard__rank-label', 'data-note': true, 'data-nowrap': true, text: '評価' })]),
      el('span', { class: 'pcard__main' }, [
        el('span', { class: 'pcard__top', 'data-note': true }, [
          ui.nameEl('span', 'pcard__name', p.name),
          ui.modeMark(p.mode, { always: true }),
          p.genius ? el('span', { class: 'mini-tag mini-tag--gold', 'data-nowrap': true, text: '天才型' }) : null,
        ].concat(tags || [])),
        el('span', { class: 'pcard__meta', 'data-note': true, text: metaText(p) }),
        ui.abilityChips(p.abilities, chipsOpts),
      ]),
    ];
  }

  ui.registerScreen('rosterFull', {
    render: function (root, ctx) {
      var state = ctx.state;
      var me = state && state.phase === 'result' && state.ending && state.ending.type === 'joined' ? state.result : null;
      if (!me) return ui.show('title');
      var sorts = ui.rosterSorts;
      var sortBy = ctx.sortBy || sorts[0].by;
      var mates = {};
      (state.teammates || []).forEach(function (t) { if (t && t.id) mates[t.id] = true; });
      var max = Dopa.config.save.maxPlayers;
      var players = ui.players().slice();
      var byId = {};
      players.forEach(function (p) { byId[p.id] = p; });

      var picked = null; // 入れ替える（消す）選手の id
      var armed = null; // 1回押したボタン（'replace' | 'skip'）
      var armedAt = 0;
      var armTimer = null;
      var busy = false;
      var shownAt = now();

      // ---- 一覧の札（1回だけ作り、並べ替えでは並べ直すだけ） ----
      var cards = {};
      players.forEach(function (p) {
        var tags = [mates[p.id] ? el('span', { class: 'mini-tag rfull__mate', 'data-nowrap': true, text: '今回のチームメイト' }) : null];
        var card = el('button', {
          class: 'card pcard pcard--pick rfull__card',
          type: 'button',
          'data-player': p.id,
          'data-mate': mates[p.id] ? '1' : null,
          'aria-pressed': 'false',
          onclick: function () {
            if (busy) return;
            picked = picked === p.id ? null : p.id;
            update();
          },
        }, cardParts(p, tags, { inButton: true, emptyText: '特殊能力なし' }).concat([
          el('span', { class: 'pcard__side' }, [el('span', { class: 'pcard__picked', 'data-nowrap': true, 'data-note': true, text: '消す' })]),
        ]));
        cards[p.id] = card;
      });
      var list = el('div', { class: 'card-list rfull__list' });
      var listBox = ui.scrollBox([list]);

      var sortButtons = sorts.map(function (s) {
        return el('button', {
          class: 'seg__btn',
          type: 'button',
          'data-sort': s.by,
          'aria-pressed': 'false',
          onclick: function () {
            if (sortBy === s.by) return;
            sortBy = s.by;
            draw(true);
          },
          text: s.label,
        });
      });

      function draw(scrollTop) {
        sortButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sort') === sortBy)); });
        Dopa.view.sortPlayers(players, sortBy).forEach(function (p) { list.appendChild(cards[p.id]); });
        if (scrollTop) listBox.scrollTop = 0;
      }

      var hint = el('p', { class: 'rfull__hint', 'aria-live': 'polite' });

      // ---- 下の列（どちらも2回押し） ----
      var skip = ui.button(SKIP, function () { press('skip'); }, { action: 'skip-save' });
      var replace = ui.button(REPLACE, function () { press('replace'); }, { primary: true, action: 'replace-save', disabled: true });
      skip.setAttribute('data-confirm', '');
      replace.setAttribute('data-confirm', '');
      var buttons = { skip: skip, replace: replace };

      // 1回押した文。入らない幅では「もう一度押すと」のあとで折り返す（2つの塊にする。文字は1つながり）
      function armedParts(kind) {
        var rest = kind === 'skip' ? '保存せずに進みます' : (picked ? byId[picked].name : '') + 'を消して保存します';
        return [el('span', { class: 'rfull__armed-part', text: 'もう一度押すと' }), el('span', { class: 'rfull__armed-part', text: rest })];
      }

      function disarm() {
        if (armTimer) clearTimeout(armTimer);
        armTimer = null;
        armed = null;
        skip.textContent = SKIP;
        replace.textContent = REPLACE;
        [skip, replace].forEach(function (b) {
          b.removeAttribute('data-armed');
          b.classList.remove('btn--danger');
        });
      }

      // forever：見本（1回押した形）だけが使う。時間で戻さない
      function arm(kind, forever) {
        disarm();
        armed = kind;
        armedAt = now();
        var b = buttons[kind];
        b.textContent = '';
        armedParts(kind).forEach(function (part) { b.appendChild(part); });
        b.setAttribute('data-armed', '');
        b.classList.add('btn--danger');
        if (!forever) armTimer = setTimeout(disarm, guard().armMs);
      }

      function press(kind) {
        if (busy) return;
        if (kind === 'replace' && !picked) return;
        var t = now();
        if (t - shownAt < guard().lockMs) return; // 画面が出た直後（前の画面の連打）
        if (armed === kind && armTimer && t - armedAt >= guard().armMs) disarm(); // 時間切れ（時計が遅れても押した時刻で決める）
        if (armed !== kind) return arm(kind);
        if (t - armedAt < guard().gapMs) return; // 速すぎる2回目
        decide(kind);
      }

      function decide(kind) {
        var choice = { id: me.id, kind: kind === 'replace' ? 'replaced' : 'skipped' };
        if (kind === 'replace') {
          var r;
          try {
            r = ui.replacePlayer(picked, me);
          } catch (e) {
            ui.notice((e && e.message) || String(e));
            return;
          }
          choice.removedId = r.removed.id;
          choice.removedName = r.removed.name;
          choice.persisted = r.persisted;
        }
        busy = true;
        disarm();
        ui.pendingSave = null;
        ui.saveChoice = choice;
        ui.show('result');
      }

      function update() {
        Object.keys(cards).forEach(function (id) {
          var on = id === picked;
          cards[id].setAttribute('aria-pressed', String(on));
          if (on) cards[id].setAttribute('data-picked', '');
          else cards[id].removeAttribute('data-picked');
        });
        replace.disabled = !picked;
        hint.textContent = '';
        if (picked) hint.appendChild(el('span', null, [el('span', { text: '消す選手：' }), ui.nameEl('span', 'rfull__hint-name', byId[picked].name)]));
        else hint.textContent = HINT;
      }

      // 本番の画面では渡さない見本の ctx：pickIndex（並べた札の何番目を選ぶか）、arm（'replace' | 'skip' を1回押した形）
      draw(false);
      if (typeof ctx.pickIndex === 'number') {
        var pick = Dopa.view.sortPlayers(players, sortBy)[ctx.pickIndex];
        if (pick) picked = pick.id;
      }
      update();
      if (ctx.arm === 'skip' || (ctx.arm === 'replace' && picked)) arm(ctx.arm, true);

      var meCard = el('div', { class: 'card pcard rfull__me', 'data-player': me.id }, cardParts(me, [
        el('span', { class: 'mini-tag rfull__new', 'data-nowrap': true, text: '今回の選手' }),
      ], { emptyText: '特殊能力なし' }));

      var section = el('section', { class: 'screen rfull', 'data-one-screen': true, 'data-confirm-foot': true, 'data-count': String(players.length) }, [
        ui.head('名鑑がいっぱいです', '保存できるのは' + max + '人まで（いま' + players.length + '人）'),
        el('div', { class: 'body rfull__body' }, [
          meCard,
          hint,
          el('div', { class: 'seg rfull__sorts', role: 'group', 'aria-label': '並べ替え' }, sortButtons),
          listBox,
        ]),
        ui.foot([skip, replace]),
      ]);
      // 「ほかの所を押したら1回目の状態は戻す」：1回押したボタンのほかを押したら戻す（特殊能力の札の説明は click を止めるので pointerdown も見る）
      function elsewhere(e) {
        if (!armed) return;
        var b = buttons[armed];
        if (b && e.target && b.contains(e.target)) return;
        disarm();
      }
      section.addEventListener('pointerdown', elsewhere, true);
      section.addEventListener('click', elsewhere, true);
      root.appendChild(section);
      return function () {
        if (armTimer) clearTimeout(armTimer);
        armTimer = null;
      };
    },
  });

  // ---- 見本（?screen=rosterFull&preset=…）。既定は Dopa.fixtures.forScreen('rosterFull')（上限ちょうどの名鑑） ----

  // 1人を選んだ形（新しい順の2枚目）
  var PICK_INDEX = 1;
  ui.registerPreset('rosterFull', 'picked', function () {
    return { pickIndex: PICK_INDEX };
  });

  // M16 の Q4（T-1608）：今回の選手と新しい順の先頭の選手が、特殊能力をすべて持つ（見本のために足す）
  ui.registerPreset('rosterFull', 'abilities', function () {
    var st = JSON.parse(JSON.stringify(ui.game.state));
    st.result.abilities = ui.allAbilities(st.result.kind, st.result.abilities);
    ui.game = { state: st, events: ui.game.events };
    var list = ui.players().slice();
    var top = Dopa.view.sortPlayers(list, 'new')[0];
    var p = JSON.parse(JSON.stringify(top));
    p.abilities = ui.allAbilities(p.kind, p.abilities);
    list[list.indexOf(top)] = p;
    ui.setPlayers(list);
    return null;
  });

  // 1人を選んで「この選手と入れ替えて保存」を1回押した形（文が「もう一度押すと〇〇を消して保存します」）
  ui.registerPreset('rosterFull', 'armed', function () {
    return { pickIndex: PICK_INDEX, arm: 'replace' };
  });
})();
