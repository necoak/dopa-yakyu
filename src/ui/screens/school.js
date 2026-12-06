// 進学先選択（T-205）。
// 1) 段階が終わった直後（events に stageEnded があるとき）は、まず「〇〇を終えて」のまとめを見せる
//    （大会の最高成績、成長型の判明、ひらめき・克服・継承。継承はチームメイトの名前と顔を出す）。
// 2) 学校カード3枚（pending.offers）。種類の絵、★（offer.stars。0 は毎年抽選）、
//    「いまの能力ならレギュラー◯%・ベンチ入り以上◯%」（offer.roleChances。M9）、練習の伸び（レギュラー・ベンチ入り・ベンチ外の倍率。M9）、
//    公式戦の始まる学年、毎年の抽選の有無。
// 規則は持たない。数値はすべて offer とイベントの値を見せるだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var STAR_ROWS = [
    { key: 'regular', label: 'レギュラー', icon: 'uniform' },
    { key: 'growth', label: '練習の伸び', icon: 'up' },
    { key: 'tournament', label: '大会', icon: 'trophy' },
    { key: 'scout', label: 'スカウト', icon: 'eye' },
  ];

  // 種類の絵（見た目だけの対応。種類の識別子は config の schools.types）
  var TYPE_ICON = { public: 'school', elite: 'crown', rising: 'sprout', poor: 'dice' };

  function offerNotes(offer) {
    var notes = [];
    if (typeof offer.tournamentFromYear === 'number' && offer.tournamentFromYear > 1) {
      notes.push({ cls: 'wait', text: '公式戦は' + offer.tournamentFromYear + '年目から' });
    }
    if (offer.stars && offer.stars.growth === 0) {
      notes.push({ cls: 'luck', text: '練習の伸びは毎年「当たり年」の抽選' });
    }
    return notes;
  }

  // 倍率の見せ方（×1.4。整数は ×1.0）
  function fmtMult(v) {
    var t = String(Math.round(v * 100) / 100);
    return '×' + (t.indexOf('.') < 0 ? t + '.0' : t);
  }

  // 立場の確率の目安（M9、D-074）：offer.roleChances をそのまま見せる。「ベンチ入り以上」は regular + bench の足し算だけ
  function roleOdds(offer) {
    var rc = offer.roleChances || { regular: offer.regularChance, bench: 0, out: 1 - offer.regularChance };
    return { regular: rc.regular, benchUp: rc.regular + rc.bench };
  }

  // 練習の伸び（M9）：レギュラー・ベンチ入り・ベンチ外の3つ。確定の学校はレギュラーだけ、貧乏校（null）は出さない
  function growthRow(offer, sure) {
    if (typeof offer.growthRegular !== 'number') return null;
    var items = [['レギュラー', offer.growthRegular, 'regular']];
    if (!sure) {
      if (typeof offer.growthBench === 'number') items.push(['ベンチ入り', offer.growthBench, 'bench']);
      if (typeof offer.growthOut === 'number') items.push(['ベンチ外', offer.growthOut, 'out']);
    }
    return el('span', { class: 'scard__growth' }, [
      el('span', { class: 'scard__growth-key', 'data-nowrap': true, text: '立場ごとの伸び' }),
      el('span', { class: 'scard__growth-list' }, items.map(function (x) {
        return el('span', { class: 'scard__growth-item', 'data-role': x[2], 'data-nowrap': true }, [
          el('span', { class: 'scard__growth-label', text: x[0] }),
          el('b', { class: 'scard__growth-value', text: fmtMult(x[1]) }),
        ]);
      })),
    ]);
  }

  function offerCard(offer, onPick) {
    var s = offer.school;
    var sure = offer.regularBase === null;
    var odds = roleOdds(offer);
    var chance = el('span', { class: 'scard__chance' + (sure ? ' scard__chance--sure' : '') }, [
      el('span', { class: 'scard__chance-label', 'data-nowrap': true, text: 'レギュラー' }),
      el('span', { class: 'scard__chance-value', 'data-nowrap': true, 'data-chance': sure ? null : 'regular', text: sure ? '確定' : ui.pct(odds.regular) }),
      sure ? null : ui.meter(odds.regular, 'scard__meter'),
      sure
        ? null
        : el('span', { class: 'scard__chance-sub', 'data-nowrap': true }, [
            el('span', { text: 'ベンチ入り以上 ' }),
            el('b', { 'data-chance': 'benchUp', text: ui.pct(odds.benchUp) }),
          ]),
    ]);
    var notes = offerNotes(offer).map(function (n) {
      return el('span', { class: 'scard__note scard__note--' + n.cls, text: n.text });
    });
    return el(
      'button',
      {
        class: 'card scard scard--' + s.type,
        type: 'button',
        'data-offer': String(offer.index),
        'data-type': s.type,
        'aria-pressed': 'false',
        onclick: onPick,
      },
      [
        el('span', { class: 'scard__top' }, [
          ui.icon(TYPE_ICON[s.type] || 'school', 'scard__icon'),
          el('span', { class: 'scard__id' }, [
            el('span', { class: 'scard__label', text: s.label }),
            el('span', { class: 'scard__name', text: s.name }),
          ]),
          chance,
        ]),
        el(
          'span',
          { class: 'scard__stars' },
          STAR_ROWS.map(function (r) {
            return el('span', { class: 'scard__row' }, [
              el('span', { class: 'scard__key' }, [ui.icon(r.icon), el('span', { 'data-nowrap': true, text: r.label })]),
              ui.stars(offer.stars[r.key]),
            ]);
          }),
        ),
        growthRow(offer, sure),
        notes.length ? el('span', { class: 'scard__notes' }, notes) : null,
      ],
    );
  }

  // 1) 段階のまとめ
  function renderSummary(root, ctx) {
    var state = ctx.state;
    var ended = ui.findEvent(ctx.events, 'stageEnded');
    var section = root.appendChild(
      el('section', { class: 'screen school', 'data-step': 'summary' }, [
        ui.head(ui.stageLabel(ended.stage) + 'を終えて', state.player.name + '　総合 ' + Dopa.view.statValue(Dopa.view.overall(state.player.stats))),
        el('div', { class: 'body body--center' }, [ui.stageEndSummary(ctx.events), ui.stageEndStats(state.player)]),
        ui.foot([
          ui.button(ui.stageLabel(state.pending.stage) + 'の進学先を選ぶ', function () {
            ui.show('school', ui.context({ summarySeen: true }));
          }, { primary: true, action: 'next' }),
        ]),
      ]),
    );
    // 演出（T-403）：成長型の判明と、ひらめき・克服・継承を1つずつ出す
    return ui.beats.summary(section, ctx);
  }

  // 2) 学校カード
  function renderOffers(root, ctx) {
    var state = ctx.state;
    var pending = state.pending;
    var chosen = null;
    var submit = ui.button('ここに決める', function () {
      if (chosen === null) return;
      ui.act({ type: 'chooseSchool', index: chosen });
    }, { primary: true, disabled: true, action: 'choose' });

    var cards = pending.offers.map(function (offer) {
      return offerCard(offer, function () {
        chosen = offer.index;
        cards.forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-offer') === String(chosen))); });
        submit.disabled = false;
        submit.textContent = offer.school.name + 'に決める';
      });
    });

    var p = state.player;
    var route = ui.findEvent(ctx.events, 'routeDecided');
    var lead = route
      ? el('p', { class: 'school__lead school__lead--route' }, [
          el('span', { class: 'school__lead-tag', 'data-nowrap': true, text: '進路' }),
          el('span', { text: ui.stageLabel(route.from) + (route.reason === 'refused' ? 'で指名を拒否。' : 'で指名漏れ。') + '総合 ' + Dopa.view.statValue(route.overall) + 'で' + ui.stageLabel(route.next) + 'へ' }),
        ])
      : el('p', { class: 'school__lead' }, [el('span', { text: 'いまの能力（総合 ' + Dopa.view.statValue(Dopa.view.overall(p.stats)) + '）で入ったときの目安' })]);

    root.appendChild(
      el('section', { class: 'screen school', 'data-step': 'offers' }, [
        ui.head(ui.stageLabel(pending.stage) + 'の進学先を選ぶ', p.name),
        el('div', { class: 'body school__body' }, [lead, ui.scrollBox([el('div', { class: 'card-list school__list' }, cards)])]),
        ui.foot([submit]),
      ]),
    );
  }

  ui.registerScreen('school', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.pending || state.pending.type !== 'chooseSchool') return ui.show('title');
      if (!ctx.summarySeen && ui.findEvent(ctx.events, 'stageEnded')) return renderSummary(root, ctx);
      renderOffers(root, ctx);
    },
  });

  // ---- 見本（?screen=school&preset=…） ----

  function schoolScene(params, opts, label) {
    var scene = ui.findScene(params, opts);
    if (!ui.useScene(scene)) return ui.sceneMissing(label);
    return null;
  }

  function offersHave(r, types) {
    if (r.state.phase !== 'school') return false;
    var have = r.state.pending.offers.map(function (o) { return o.school.type; });
    return types.every(function (t) { return have.indexOf(t) >= 0; });
  }

  // 学校カード（まとめを見たあと）
  ui.registerPreset('school', 'offers', function () {
    return { summarySeen: true };
  });

  // 高校の進学先：新設と貧乏が候補にある（公式戦の始まる学年、毎年の抽選の表示）
  ui.registerPreset('school', 'rising-poor', function (params) {
    var missing = schoolScene(params, {
      match: function (prev, r) {
        return offersHave(r, ['rising', 'poor']) && r.state.pending.stage === 'high';
      },
    }, '新設と貧乏が並ぶ進学先');
    return missing || { summarySeen: true };
  });

  // 強豪が候補にある高校の進学先
  ui.registerPreset('school', 'elite', function (params) {
    var missing = schoolScene(params, {
      match: function (prev, r) {
        return offersHave(r, ['elite']) && r.state.pending.stage === 'high';
      },
    }, '強豪が並ぶ進学先');
    return missing || { summarySeen: true };
  });

  // 中学を終えたまとめ：成長型の判明と、チームメイトからの継承
  function inheritScene(params) {
    return schoolScene(params, {
      teammatesFor: function (seed) { return Dopa.fixtures.samplePlayers(seed, 3); },
      match: function (prev, r) {
        if (r.state.phase !== 'school' || r.state.pending.stage !== 'high') return false;
        return r.events.some(function (e) { return e.type === 'abilityGained' && e.source === 'inherit'; });
      },
      seeds: 120,
    }, '継承のある中学の終わり');
  }
  ui.registerPreset('school', 'growth', inheritScene);

  // 演出（T-403）の途中：継承の瞬間（チームメイトの顔と名前が出たところ）で止める
  ui.registerPreset('school', 'fx-inherit', function (params) {
    return inheritScene(params) || { fxFreeze: 'inherit' };
  });

  // 小学を終えたまとめ：最高成績が長い名前（地区大会優勝（全国出場））。狭い幅での折れ方を見る
  ui.registerPreset('school', 'kids-win', function (params) {
    var tiers = Dopa.config.tournament.tiers;
    var longest = 0;
    tiers.forEach(function (t, i) {
      if (ui.tierLabel(i, 'elementary').length > ui.tierLabel(longest, 'elementary').length) longest = i;
    });
    return schoolScene(params, {
      match: function (prev, r) {
        if (r.state.phase !== 'school' || r.state.pending.stage !== 'junior') return false;
        var ended = ui.findEvent(r.events, 'stageEnded');
        return !!ended && ended.bestTier === longest;
      },
    }, '最高成績の名前が長い小学の終わり');
  });

  // 高校のドラフトで指名を拒否したあとの進学先（D-054。「指名を拒否。…へ」の知らせ）
  ui.registerPreset('school', 'refused', function (params) {
    return schoolScene(params, {
      override: function (state, action) {
        return action.type === 'decideDraft' && state.pending.drafted ? { type: 'decideDraft', choice: 'refuse' } : null;
      },
      match: function (prev, r) {
        var route = ui.findEvent(r.events, 'routeDecided');
        return r.state.phase === 'school' && !!route && route.reason === 'refused';
      },
    }, '指名を拒否したあとの進学先');
  });

  // ドラフトで指名漏れのあとの進学先（大学・社会人へ進む知らせ）
  ui.registerPreset('school', 'route', function (params) {
    return schoolScene(params, {
      match: function (prev, r) {
        return r.state.phase === 'school' && r.events.some(function (e) { return e.type === 'routeDecided'; });
      },
    }, '指名漏れのあとの進学先');
  });
})();
