// ドラフト会議（T-205。指名を引っ張る動きは T-403）。
// 1) 段階が終わった直後は「〇〇を終えて」のまとめ（進学先選択と同じ部品。ひらめき・克服・継承もここで見せる）
// 2) 指名の前：スカウト評価の内訳（Dopa.engine.scoutBreakdown）と、指名される確率の目安（Dopa.engine.draftChance）
// 3) 指名のあと（draft イベント）：指名なら球団名と順位（育成を含む）、指名漏れなら次の進路（routeDecided）か引退（gameEnded）
// 規則は持たない。数値はイベントと補助関数の値を見せるだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 球団の色（球団の番号から色相を決める。見た目だけ）
  var TEAM_HUE_STEP = 30;

  function num(v) {
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  function signed(v) {
    return (v >= 0 ? '+' : '') + num(v);
  }

  function breakdown(scout) {
    var rows = [
      ['能力', '平均 ' + num(scout.average) + '・上位2つ ' + num(scout.top2), num(scout.base)],
      ['大会の実績', null, signed(scout.tournament)],
      ['学校', null, signed(scout.school)],
      ['特殊能力', null, signed(scout.abilities)],
    ];
    var items = rows.map(function (r) {
      return el('div', { class: 'kv' }, [
        el('dt', null, [el('span', { 'data-nowrap': true, text: r[0] }), r[1] ? el('small', { class: 'kv__note', text: r[1] }) : null]),
        el('dd', { text: r[2] }),
      ]);
    });
    items.push(el('div', { class: 'kv kv--total' }, [el('dt', { text: 'スカウト評価' }), el('dd', { text: num(scout.total) })]));
    return el('dl', { class: 'card kvs dr__kvs' }, items);
  }

  // 球団の旗（盾の形に、球団名の1文字目）
  function emblem(team) {
    var first = Array.from(team.name)[0] || '';
    var span = el('span', { class: 'dr__emblem', 'aria-hidden': 'true' });
    span.style.setProperty('--team-hue', String(((team.index || 0) * TEAM_HUE_STEP) % 360));
    span.innerHTML =
      '<svg viewBox="0 0 64 72"><path d="M32 3l26 9v22c0 17-11 29-26 35C17 63 6 51 6 34V12z" class="dr__shield"/>' +
      '<path d="M32 9l20 7v18c0 13.5-8.5 23.5-20 28.5C20.5 57.5 12 47.5 12 34V16z" class="dr__shield-in"/></svg>';
    span.appendChild(el('span', { class: 'dr__emblem-char', text: first }));
    return span;
  }

  function renderSummary(root, ctx, title) {
    var state = ctx.state;
    var ended = ui.findEvent(ctx.events, 'stageEnded');
    root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'summary' }, [
        ui.head(ui.stageLabel(ended.stage) + 'を終えて', state.player.name + '　総合 ' + Dopa.view.statValue(Dopa.view.overall(state.player.stats))),
        el('div', { class: 'body body--center' }, [ui.stageEndSummary(ctx.events), ui.stageEndStats(state.player)]),
        ui.foot([
          ui.button(title + 'へ', function () {
            ui.show('draft', ui.context({ summarySeen: true }));
          }, { primary: true, action: 'next' }),
        ]),
      ]),
    );
  }

  function renderBefore(root, ctx, title) {
    var state = ctx.state;
    var pending = state.pending;
    var scout = Dopa.engine.scoutBreakdown(state);
    var chance = Dopa.engine.draftChance(scout.total, pending.kind, state.mode);
    root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'before' }, [
        ui.head(title, state.player.name + '（' + pending.age + '歳）'),
        el('div', { class: 'body body--center dr__body' }, [
          el('p', { class: 'dr__lead', text: 'スカウトの評価' }),
          breakdown(scout),
          el('div', { class: 'dr__chance' }, [
            el('span', { class: 'dr__chance-label', text: '指名される確率の目安' }),
            el('span', { class: 'dr__chance-value', 'data-nowrap': true, text: ui.pct(chance) }),
            ui.meter(chance, 'meter--gold'),
          ]),
        ]),
        ui.foot([
          ui.button('運命の指名を待つ', function () {
            ui.act({ type: 'draft' }, { stay: 'draft' });
          }, { primary: true, action: 'draft' }),
        ]),
      ]),
    );
  }

  function renderAfter(root, ctx, title, ev) {
    var state = ctx.state;
    var route = ui.findEvent(ctx.events, 'routeDecided');
    var ended = ui.findEvent(ctx.events, 'gameEnded');
    var scoutLine = 'スカウト評価 ' + num(ev.scout.total) + '（指名ライン ' + ev.line + '）';
    var body;
    if (ev.drafted) {
      var dev = ev.rank === 'development';
      body = [
        el('div', { class: 'dr__pick' + (dev ? ' dr__pick--dev' : ''), 'data-rank': String(ev.rank) }, [
          ev.team ? emblem(ev.team) : null,
          ev.team ? el('p', { class: 'dr__team', text: ev.team.name }) : null,
          el('p', { class: 'dr__rank', 'data-nowrap': true, text: (dev ? '育成' : Dopa.view.draftRankLabel(ev.rank)) + '指名！' }),
          el('p', { class: 'announce__sub', text: scoutLine }),
        ]),
      ];
    } else {
      var next = null;
      if (route) {
        var why = 'ドラフト時の総合 ' + Dopa.view.statValue(route.overall) + (route.threshold !== null && route.threshold !== undefined ? '（大学へ進む目安 ' + route.threshold + '）' : '');
        next = el('div', { class: 'card dr__next' }, [
          el('p', { class: 'dr__next-label', text: '次の進路' }),
          el('p', { class: 'dr__next-value', 'data-nowrap': true, text: ui.stageLabel(route.next) + 'へ' }),
          el('p', { class: 'dr__next-why', text: why }),
        ]);
      } else if (ended) {
        next = el('div', { class: 'card dr__next dr__next--end' }, [
          el('p', { class: 'dr__next-label', text: '次の進路' }),
          el('p', { class: 'dr__next-value', 'data-nowrap': true, text: '現役引退' }),
          el('p', { class: 'dr__next-why', text: 'ここで夢はついえた。結果は名鑑に残る' }),
        ]);
      }
      body = [
        el('div', { class: 'announce announce--lose dr__miss' }, [
          el('p', { class: 'announce__big', 'data-nowrap': true, text: '指名漏れ' }),
          el('p', { class: 'announce__sub', text: scoutLine }),
        ]),
        next,
      ];
    }
    var to = ui.screenFor(state, ctx.events);
    var label = to === 'result' ? '結果カードへ' : to === 'school' ? '進学先選びへ' : 'つぎへ';
    root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'after', 'data-drafted': ev.drafted ? '1' : '0' }, [
        ui.head(title, state.player.name + '（' + ev.age + '歳）'),
        el('div', { class: 'body body--center dr__body' }, body),
        ui.foot([ui.button(label, function () { ui.proceed(); }, { primary: true, action: 'next' })]),
      ]),
    );
  }

  ui.registerScreen('draft', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player) return ui.show('title');
      var ev = ui.findEvent(ctx.events, 'draft');
      var kind = ev ? ev.kind : state.pending && state.pending.type === 'draft' ? state.pending.kind : null;
      if (!kind) return ui.show('title');
      var title = Dopa.view.routeLabel(kind, true) + 'ドラフト会議';
      if (ev) renderAfter(root, ctx, title, ev);
      else if (!ctx.summarySeen && ui.findEvent(ctx.events, 'stageEnded')) renderSummary(root, ctx, title);
      else renderBefore(root, ctx, title);
    },
  });

  // ---- 見本（?screen=draft&preset=…） ----

  function draftScene(params, label, test, play) {
    var scene = ui.findScene(params, {
      play: play,
      match: function (prev, r, action) {
        if (action.type !== 'draft') return false;
        var ev = ui.findEvent(r.events, 'draft');
        return !!ev && test(ev, r);
      },
    });
    return ui.useScene(scene) ? null : ui.sceneMissing(label);
  }

  // 指名の前（まとめを見たあと）
  ui.registerPreset('draft', 'before', function () {
    return { summarySeen: true };
  });

  // 上位指名
  ui.registerPreset('draft', 'drafted', function (params) {
    return draftScene(params, '上位指名', function (ev) {
      return ev.drafted && ev.rank === 1;
    }, { policy: 'smart', mode: 'normal', forcedSchools: { high: 'elite' } });
  });

  // 育成指名
  ui.registerPreset('draft', 'development', function (params) {
    return draftScene(params, '育成指名', function (ev) {
      return ev.drafted && ev.rank === 'development';
    });
  });

  // 高校で指名漏れ → 大学か社会人へ
  ui.registerPreset('draft', 'undrafted', function (params) {
    return draftScene(params, '高校での指名漏れ', function (ev, r) {
      return !ev.drafted && r.events.some(function (e) { return e.type === 'routeDecided'; });
    });
  });

  // 社会人でも指名漏れ → 引退
  ui.registerPreset('draft', 'retired', function (params) {
    return draftScene(params, '社会人での指名漏れ', function (ev, r) {
      return !ev.drafted && r.events.some(function (e) { return e.type === 'gameEnded'; });
    });
  });
})();
