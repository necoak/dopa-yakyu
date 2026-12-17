// 進学先選択（T-205）。
// 1) 段階が終わった直後（events に stageEnded があるとき）は、まず「〇〇を終えて」のまとめを見せる
//    （大会の最高成績、成長型の判明、ひらめき・克服・継承。継承はチームメイトの名前と顔を出す）。
// 2) 学校カード4枚（pending.offers。M15 の Y3：普通・急成長新設・無名・強豪の順。D-169 (5) で2列×2段）。種類の絵、★（offer.stars。0 は毎年の部費ガチャ）、
//    「いまの能力ならレギュラー◯%・ベンチ入り以上◯%」（offer.roleChances。M9）、練習の伸び（レギュラー・ベンチ入り・ベンチ外の倍率。M9）、
//    公式戦の始まる学年、毎年の部費ガチャの有無。立場ごとの伸びは押して選んだカードだけで開く（CSS。D-169 (5)）。
// 3) M9 の U8（D-080・D-082 (3)）：Dopa.view.roleWarning(offer.roleChances) が true の進学先（レギュラーもベンチ入りも20%未満）は、
//    カードを押すと確認の知らせ（.school__warn[data-confirm]）を出し、決めるボタンは2回押しにする（1回目で赤くなり
//    「もう一度押すと…」に変わる。2回目で決める。間を置かない2回目は受け付けず、時間がたつと元の形に戻る。D-059 と同じ形）。
//    確認の文はレギュラーとベンチ入り以上の確率の目安（カードと同じ値）
// 規則は持たない。数値はすべて offer とイベントの値を見せるだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 見出し「〇〇の進学先を選ぶ」。社会人は「所属先を選ぶ」（M9 の U11。Dopa.view.stageWords）
  function chooseTitle(stage) {
    return ui.stageLabel(stage) + 'の' + Dopa.view.stageWords(stage).choose;
  }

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
    // M15（Y4）：無名校の練習の伸びは毎年の春の部費ガチャ（★の行の「毎年抽選」と並べて読む。段の数は config の poorLuck。
    // T-1507 で「毎年『当たり年』の抽選」から言い方を直した）
    if (offer.stars && offer.stars.growth === 0) {
      var luck = ui.cfg().schools.poorLuck;
      notes.push({ cls: 'luck', text: '部費ガチャ' + (luck && luck.length ? '（' + luck.length + '段階）' : '') });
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
    return el('span', { class: 'scard__growth', 'data-note': true }, [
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
      el('span', { class: 'scard__chance-label', 'data-nowrap': true, 'data-note': true, text: 'レギュラー' }),
      el('span', { class: 'scard__chance-value', 'data-nowrap': true, 'data-chance': sure ? null : 'regular', text: sure ? '確定' : ui.pct(odds.regular) }),
      sure ? null : ui.meter(odds.regular, 'scard__meter'),
      sure
        ? null
        : el('span', { class: 'scard__chance-sub', 'data-nowrap': true, 'data-note': true }, [
            el('span', { text: 'ベンチ入り以上 ' }),
            el('b', { 'data-chance': 'benchUp', text: ui.pct(odds.benchUp) }),
          ]),
    ]);
    var notes = offerNotes(offer).map(function (n) {
      return el('span', { class: 'scard__note scard__note--' + n.cls, 'data-note': true, text: n.text });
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
            el('span', { class: 'scard__name', 'data-note': true, text: s.name }),
          ]),
        ]),
        chance,
        el(
          'span',
          { class: 'scard__stars', 'data-note': true },
          STAR_ROWS.map(function (r) {
            return el('span', { class: 'scard__row' }, [
              el('span', { class: 'scard__key' }, [ui.icon(r.icon), el('span', { 'data-nowrap': true, text: r.label })]),
              ui.stars(offer.stars[r.key]),
            ]);
          }),
        ),
        notes.length ? el('span', { class: 'scard__notes' }, notes) : null,
        growthRow(offer, sure),
      ],
    );
  }

  // 1) 段階のまとめ
  function renderSummary(root, ctx) {
    var state = ctx.state;
    var ended = ui.findEvent(ctx.events, 'stageEnded');
    var section = root.appendChild(
      el('section', { class: 'screen school', 'data-step': 'summary', 'data-one-screen': true }, [
        ui.head(ui.stageLabel(ended.stage) + 'を終えて', ui.nameSub(state.player)),
        // M13（W3）：高さ 553px 未満で入りきらないときは、この箱の中だけが動く（.scroll。上が切れないよう中央寄せは余白で行う）
        el('div', { class: 'body body--center scroll school__sum' }, [ui.stageEndSummary(ctx.events), ui.stageEndStats(state.player, ended.stage)]),
        ui.foot([
          ui.button(chooseTitle(state.pending.stage), function () {
            ui.show('school', ui.context({ summarySeen: true }));
          }, { primary: true, action: 'next' }),
        ]),
      ]),
    );
    // 演出（T-403）：成長型の判明と、ひらめき・克服・継承を1つずつ出す
    return ui.beats.summary(section, ctx);
  }

  // 2) 学校カード
  // 確認の2回押しの間（見た目の値。ミリ秒）。gapMs：1回目から2回目を受け付けるまで、armMs：1回目から元の形に戻すまで
  var CONFIRM = { gapMs: 300, armMs: 4000 };
  var confirmState = null; // いまの画面の確認（ui.schoolConfirm から使う）

  ui.schoolConfirm = {
    CONFIRM: CONFIRM,
    // 2回押しの間を待たない（自己テストと画面の通しの操作が使う。ui.choiceGuard.release からも呼ぶ）
    release: function () {
      if (!confirmState) return false;
      confirmState.released = true;
      return true;
    },
  };

  function warned(offer) {
    return !!offer && !!offer.roleChances && !!Dopa.view.roleWarning && Dopa.view.roleWarning(offer.roleChances) === true;
  }

  function warnText(offer) {
    var odds = roleOdds(offer);
    return 'いまの力では、レギュラー ' + ui.pct(odds.regular) + '・ベンチ入り以上 ' + ui.pct(odds.benchUp) + '。ベンチ外の年が続くかもしれません';
  }

  function renderOffers(root, ctx) {
    var state = ctx.state;
    var pending = state.pending;
    var chosen = null;
    var cs = { released: false, armedAt: 0, armTimer: null };
    confirmState = cs;
    var warnBox = el('p', { class: 'school__warn', role: 'alert', 'data-confirm': true, hidden: true });

    function offerAt(index) {
      for (var i = 0; i < pending.offers.length; i++) if (pending.offers[i].index === index) return pending.offers[i];
      return null;
    }
    function label() {
      var offer = offerAt(chosen);
      return offer ? offer.school.name + 'に決める' : 'ここに決める';
    }
    function disarm() {
      if (cs.armTimer) clearTimeout(cs.armTimer);
      cs.armTimer = null;
      if (!submit.hasAttribute('data-armed')) return;
      submit.removeAttribute('data-armed');
      submit.classList.remove('btn--danger');
      submit.textContent = label();
    }
    function arm() {
      disarm();
      submit.setAttribute('data-armed', '');
      submit.classList.add('btn--danger');
      submit.textContent = 'もう一度押すと' + offerAt(chosen).school.name + 'に決める';
      cs.armedAt = Date.now();
      cs.armTimer = setTimeout(disarm, CONFIRM.armMs);
    }

    var submit = ui.button('ここに決める', function () {
      if (chosen === null) return;
      if (warned(offerAt(chosen))) {
        var armed = submit.hasAttribute('data-armed');
        if (armed && Date.now() - cs.armedAt >= CONFIRM.armMs) {
          disarm(); // 時間切れ（時計が遅れても、押した時刻で決める）
          armed = false;
        }
        if (!armed) return arm();
        if (!cs.released && Date.now() - cs.armedAt < CONFIRM.gapMs) return; // 速すぎる2回目
      }
      disarm();
      ui.act({ type: 'chooseSchool', index: chosen });
    }, { primary: true, disabled: true, action: 'choose' });

    function pick(offer) {
      var same = chosen === offer.index;
      chosen = offer.index;
      cards.forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-offer') === String(chosen))); });
      submit.disabled = false;
      // 同じカードをもう一度押しても、確認の1回目は取り消さない
      if (!same) disarm();
      if (!submit.hasAttribute('data-armed')) submit.textContent = label();
      var warn = warned(offer);
      if (warn) {
        submit.setAttribute('data-confirm', '');
        warnBox.textContent = warnText(offer);
        warnBox.hidden = false;
      } else {
        submit.removeAttribute('data-confirm');
        warnBox.textContent = '';
        warnBox.hidden = true;
      }
    }

    var cards = pending.offers.map(function (offer) {
      return offerCard(offer, function () { pick(offer); });
    });

    var p = state.player;
    var route = ui.findEvent(ctx.events, 'routeDecided');
    var lead = route
      ? el('p', { class: 'school__lead school__lead--route', 'data-note': true }, [
          el('span', { class: 'school__lead-tag', 'data-nowrap': true, text: '進路' }),
          el('span', { text: ui.stageLabel(route.from) + (route.reason === 'refused' ? 'で指名を拒否。' : 'で指名漏れ。') + '総合 ' + Dopa.view.statValue(route.overall) + 'で' + ui.stageLabel(route.next) + 'へ' }),
        ])
      : el('p', { class: 'school__lead', 'data-note': true }, [el('span', { text: 'いまの能力（総合 ' + Dopa.view.statValue(Dopa.view.overall(p.stats)) + '）で入ったときの目安' })]);

    root.appendChild(
      el('section', { class: 'screen school', 'data-step': 'offers', 'data-one-screen': true }, [
        ui.head(chooseTitle(pending.stage), ui.nameEl('span', null, p.name, 'inline')),
        el('div', { class: 'body school__body' }, [lead, ui.scrollBox([el('div', { class: 'card-list school__list' }, cards)])]),
        ui.foot([warnBox, submit]),
      ]),
    );
    // 見本（school:warn）：そのカードを1回押した形で描く
    if (typeof ctx.pickOffer === 'number' && offerAt(ctx.pickOffer)) pick(offerAt(ctx.pickOffer));
    return function () {
      if (cs.armTimer) clearTimeout(cs.armTimer);
      cs.armTimer = null;
      if (confirmState === cs) confirmState = null;
    };
  }

  ui.registerScreen('school', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.pending || state.pending.type !== 'chooseSchool') return ui.show('title');
      // V3（M11、T-1104）：見せる中身のないまとめ（ui.stageEndHasContent）は出さず、そのまま学校カードへ送る
      if (!ctx.summarySeen && ui.findEvent(ctx.events, 'stageEnded') && ui.stageEndHasContent(ctx.events)) return renderSummary(root, ctx);
      return renderOffers(root, ctx);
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

  // V3（M11、T-1104）：まとめに見せる中身のない段階。summarySeen を立てずに描いても、まとめを飛ばして学校カードが出る
  ui.registerPreset('school', 'skip-summary', function (params) {
    return schoolScene(params, {
      match: function (prev, r) {
        return r.state.phase === 'school' && !!ui.findEvent(r.events, 'stageEnded') && !ui.stageEndHasContent(r.events);
      },
    }, '中身のないまとめの段階');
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
      teammatesFor: function (seed) { return ui.fixtures.samplePlayers(seed, 3); },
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

  // U8：レギュラーもベンチ入りも20%未満の進学先（roleWarning が true）のカードを1回押して、確認が出た形
  ui.registerPreset('school', 'warn', function (params) {
    var scene = ui.findScene(params, {
      match: function (prev, r) {
        return r.state.phase === 'school' && r.state.pending.offers.some(warned);
      },
    });
    if (!ui.useScene(scene)) return ui.sceneMissing('確認の出る進学先');
    var offer = scene.state.pending.offers.filter(warned)[0];
    return { summarySeen: true, pickOffer: offer.index };
  });

  // M9 の U11：社会人の所属先選び（見出し「所属先を選ぶ」、貧乏の「〇〇クラブ」が並ぶ形を優先）
  ui.registerPreset('school', 'work', function (params) {
    var scene = ui.findScene(params, {
      seeds: 120,
      match: function (prev, r) {
        var st = r.state;
        return st.phase === 'school' && st.pending && (st.pending.stage === 'workHigh' || st.pending.stage === 'workUniv') &&
          st.pending.offers.some(function (o) { return o.school.type === 'poor'; });
      },
    });
    if (!ui.useScene(scene)) return ui.sceneMissing('社会人の所属先選び');
    return { summarySeen: true };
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
