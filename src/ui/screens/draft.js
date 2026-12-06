// ドラフト会議（T-205。指名を引っ張る動きは T-403）。
// 1) 段階が終わった直後は「〇〇を終えて」のまとめ（進学先選択と同じ部品。ひらめき・克服・継承もここで見せる）
// 2) 指名の前：スカウト評価の内訳（Dopa.engine.scoutBreakdown）と、指名される確率の目安（Dopa.engine.draftChance）
// 3) 指名のあと（draft イベント）：指名なら球団名と順位（育成を含む）、指名漏れなら次の進路（routeDecided）か引退（gameEnded）
// 規則は持たない。数値はイベントと補助関数の値を見せるだけ。
// 演出（T-403、beats.js）：指名の前に、順位のリール（1位指名〜育成指名）を1段ずつ送って引っ張り、止まった段で溜める。
// 指名なら球団の旗・球団名・順位がドンと出て光る（1位は強く）。指名漏れは育成まで送ったあと、静かに出す。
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

  // 演出の拍（ミリ秒。見た目の値）
  var STEP_FROM = 600; // 1段目を送る時刻
  var STEP_GAP = 380; // 段を送る間隔
  var HOLD_GAP = 380; // 止まった段で溜め始めるまで
  var PICK_GAP = 950; // 溜めてから指名が出るまで
  var MISS_GAP = 1100; // 溜めてから指名漏れが出るまで（静かに）
  var NEXT_GAP = 700; // 指名漏れから次の進路まで

  // 順位のリールのラベル（指名順位の数の並びと育成。表示だけ）
  function rankLabels() {
    var D = Dopa.config.draft;
    var ranks = [];
    D.rankTiers.forEach(function (t) { if (ranks.indexOf(t.rank) < 0) ranks.push(t.rank); });
    ranks.sort(function (a, b) { return a - b; });
    return ranks.map(function (r) { return Dopa.view.draftRankLabel(r) + '指名'; }).concat([D.developmentLabel + '指名']);
  }

  // リールが止まる段（指名の順位。育成と指名漏れは最後の育成の段）
  function stopIndex(ev, labels) {
    if (ev.drafted && ev.rank !== 'development') {
      var i = labels.indexOf(Dopa.view.draftRankLabel(ev.rank) + '指名');
      if (i >= 0) return i;
    }
    return labels.length - 1;
  }

  function draftBeats(ev, reel, wait, stop) {
    var beats = [{ name: 'open', at: 0, sound: 'start', fn: function () { ui.beats.reelTo(reel, 0); } }];
    var t = 0;
    for (var i = 1; i <= stop; i++) {
      t = STEP_FROM + (i - 1) * STEP_GAP;
      beats.push({ name: 's' + i, at: t, sound: 'tick', fn: ui.beats.reelTo.bind(null, reel, i) });
    }
    t = (stop ? t : STEP_FROM) + HOLD_GAP;
    beats.push({ name: 'hold', at: t, sound: 'holdTick', level: 3, fn: function () { wait.classList.add('fx-hold'); } });
    if (ev.drafted) {
      var b = { name: 'pick', at: t + PICK_GAP, reveal: true };
      if (ev.rank === 'development') b.sound = 'bigStop';
      else {
        b.fx = stop === 0 ? 'grandSlam' : 'homeRun';
        b.climax = true;
      }
      beats.push(b);
    } else {
      t += MISS_GAP;
      beats.push({ name: 'miss', at: t, reveal: true });
      beats.push({ name: 'next', at: t + NEXT_GAP });
    }
    return beats;
  }

  function renderSummary(root, ctx, title) {
    var state = ctx.state;
    var ended = ui.findEvent(ctx.events, 'stageEnded');
    var section = root.appendChild(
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
    // 演出（T-403）：成長型の判明と、ひらめき・克服・継承を1つずつ出す
    return ui.beats.summary(section, ctx);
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
    var labels = rankLabels();
    var stop = stopIndex(ev, labels);
    var reel = ui.beats.reel(labels, stop, 'dr__reel');
    var wait = ui.beats.until(ev.drafted ? 'pick' : 'miss', 'fx-box dr__wait', [el('p', { class: 'fx-box__label', text: '指名の行方は…' }), reel]);
    var body;
    if (ev.drafted) {
      var dev = ev.rank === 'development';
      body = [
        wait,
        ui.beats.mark(el('div', { class: 'dr__pick' + (dev ? ' dr__pick--dev' : ''), 'data-rank': String(ev.rank) }, [
          ev.team ? emblem(ev.team) : null,
          ev.team ? el('p', { class: 'dr__team', text: ev.team.name }) : null,
          el('p', { class: 'dr__rank', 'data-nowrap': true, text: (dev ? '育成' : Dopa.view.draftRankLabel(ev.rank)) + '指名！' }),
          el('p', { class: 'announce__sub', text: scoutLine }),
        ]), 'pick', 'fx-gone fx-slam'),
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
        wait,
        ui.beats.mark(el('div', { class: 'announce announce--lose dr__miss' }, [
          el('p', { class: 'announce__big', 'data-nowrap': true, text: '指名漏れ' }),
          el('p', { class: 'announce__sub', text: scoutLine }),
        ]), 'miss', 'fx-gone fx-fade'),
        ui.beats.mark(next, 'next', 'fx-gone fx-fade'),
      ];
    }
    var to = ui.screenFor(state, ctx.events);
    var label = to === 'result' ? '結果カードへ' : to === 'school' ? '進学先選びへ' : 'つぎへ';
    var section = root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'after', 'data-drafted': ev.drafted ? '1' : '0' }, [
        ui.head(title, state.player.name + '（' + ev.age + '歳）'),
        el('div', { class: 'body body--center dr__body' }, body),
        ui.foot([ui.button(label, function () { ui.proceed(); }, { primary: true, action: 'next' })]),
      ]),
    );
    return ui.beats.start(section, draftBeats(ev, reel, wait, stop), ctx);
  }

  ui.registerScreen('draft', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player) return ui.show('title');
      var ev = ui.findEvent(ctx.events, 'draft');
      var kind = ev ? ev.kind : state.pending && state.pending.type === 'draft' ? state.pending.kind : null;
      if (!kind) return ui.show('title');
      var title = Dopa.view.routeLabel(kind, true) + 'ドラフト会議';
      if (ev) return renderAfter(root, ctx, title, ev);
      if (!ctx.summarySeen && ui.findEvent(ctx.events, 'stageEnded')) return renderSummary(root, ctx, title);
      renderBefore(root, ctx, title);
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
  function undraftedScene(params) {
    return draftScene(params, '高校での指名漏れ', function (ev, r) {
      return !ev.drafted && r.events.some(function (e) { return e.type === 'routeDecided'; });
    });
  }
  ui.registerPreset('draft', 'undrafted', undraftedScene);

  // 演出（T-403）の途中。3位以下の指名の場面で、順位のリールを送っている最中（fx-wait）、止まった段で溜めている最中
  // （fx-hold）、指名がドンと出て光った瞬間（fx-pick）。指名漏れの場面で、育成まで送って溜めている最中（fx-miss）
  var FX_WAIT_RANK = 3;
  function laterPick(params) {
    return draftScene(params, FX_WAIT_RANK + '位以下の指名', function (ev) {
      return ev.drafted && typeof ev.rank === 'number' && ev.rank >= FX_WAIT_RANK;
    });
  }
  [['fx-wait', 's2'], ['fx-hold', 'hold'], ['fx-pick', 'pick']].forEach(function (p) {
    ui.registerPreset('draft', p[0], function (params) {
      return laterPick(params) || { fxFreeze: p[1] };
    });
  });
  ui.registerPreset('draft', 'fx-miss', function (params) {
    return undraftedScene(params) || { fxFreeze: 'hold' };
  });

  // 社会人でも指名漏れ → 引退
  ui.registerPreset('draft', 'retired', function (params) {
    return draftScene(params, '社会人での指名漏れ', function (ev, r) {
      return !ev.drafted && r.events.some(function (e) { return e.type === 'gameEnded'; });
    });
  });
})();
