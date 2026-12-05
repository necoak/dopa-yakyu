// 結果カード（T-205）。state.result（SavedPlayer、docs/api.md 11節）を見せる。選手名鑑の詳しい表示でも同じカードを使う。
// 名前、ポジション、総合、全能力、特殊能力、成長型、天才型、作成モードの印（通常も含めて付ける。D-005、D-032）、
// 進学先と大会成績の経歴、ルート、指名順位、チームメイトと受け継いだ特殊能力。
// 名鑑への追加は、描画ではなく行動の側（app.js の ui.act が gameEnded を受けたとき）で行う。この画面は保存の有無を見せるだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function cfg() {
    return Dopa.config;
  }

  function schoolTypeLabel(type) {
    var t = cfg().schools.types[type];
    return t ? t.label : String(type);
  }

  // 毎年の大会成績の小さな印（段ごとに色。出ていない年は空の印）
  function tierPips(tiers) {
    return el(
      'span',
      { class: 'pips' },
      (tiers || []).map(function (t, i) {
        var has = t !== null && t !== undefined;
        return el('span', {
          class: 'pip' + (has ? ' pip--t' + t : ' pip--none'),
          title: i + 1 + '年目：' + (has ? ui.tierLabel(t) : '出場なし'),
          'data-tier': has ? String(t) : null,
        });
      }),
    );
  }

  function draftText(d) {
    if (!d) return null;
    var head = Dopa.view.routeLabel(d.kind, true) + 'ドラフト：';
    if (!d.drafted) return head + '指名漏れ';
    return head + (d.rank === 'development' ? '育成' : Dopa.view.draftRankLabel(d.rank)) + '指名';
  }

  // 経歴の左の段。「社会人（高卒）」のように括弧の付く名前は、括弧の中を下の行に小さく出す
  // （左の段の幅をそろえ、どの行も本文が同じ位置から始まるようにする）
  function stageCell(stage) {
    var label = ui.stageLabel(stage);
    var m = /^(.+?)[（(](.+)[）)]$/.exec(label);
    return el('span', { class: 'career__stage', title: label }, [
      el('span', { class: 'career__stage-main', 'data-nowrap': true, text: m ? m[1] : label }),
      m ? el('span', { class: 'career__stage-sub', 'data-nowrap': true, text: m[2] }) : null,
    ]);
  }

  function careerList(r) {
    return el(
      'ol',
      { class: 'career' },
      r.career.map(function (c) {
        var draft = draftText(c.draft);
        return el('li', { class: 'career__row', 'data-stage': c.stage }, [
          stageCell(c.stage),
          el('span', { class: 'career__school', text: c.school.name }),
          el('span', { class: 'career__type career__type--' + c.school.type, 'data-nowrap': true, text: schoolTypeLabel(c.school.type) }),
          el('span', { class: 'career__res' }, [
            tierPips(c.tiers),
            ui.tierText(c.bestTier, 'career__tier' + (c.bestTier > 0 ? ' career__tier--good' : '')),
          ]),
          // 小学（地元チーム）は全員が出るのでレギュラーの表示を出さない（D-033）
          c.stage === 'elementary'
            ? null
            : el('span', { class: 'career__reg', 'data-nowrap': true, text: c.regularYear ? 'レギュラー' + c.regularYear + '年〜' : 'レギュラーなし' }),
          draft
            ? el('span', { class: 'career__draft' + (c.draft.drafted ? ' career__draft--yes' : ''), text: draft })
            : null,
        ]);
      }),
    );
  }

  function teammateList(r) {
    if (!r.teammates || r.teammates.length === 0) return null;
    return el('div', { class: 'rcard__mates' }, [
      el('p', { class: 'rcard__section', text: 'チームメイト' }),
      el(
        'ul',
        { class: 'mates' },
        r.teammates.map(function (t) {
          return el('li', { class: 'mate' }, [
            ui.face(t.name),
            el('span', { class: 'mate__name', text: t.name }),
            ui.rankBadge(t.evalRank),
            t.inherited
              ? el('span', { class: 'chip chip--' + (Dopa.view.abilityKind(t.inherited) || 'talent') + ' mate__inh', text: '継承：' + Dopa.view.abilityLabel(t.inherited) })
              : null,
          ]);
        }),
      ),
    ]);
  }

  ui.resultCard = function (r) {
    var gt = cfg().growthTypes[r.growthType];
    var style = r.pitcherStyle ? cfg().player.pitcherStyles[r.pitcherStyle].label : null;
    var rankText = r.drafted ? (r.draftRank === 'development' ? '育成' : Dopa.view.draftRankLabel(r.draftRank)) + '指名' : '指名なし';
    var outcome = el('div', { class: 'rcard__outcome' + (r.drafted ? ' rcard__outcome--yes' : '') }, [
      el('p', { class: 'rcard__outcome-main' }, [
        r.drafted && r.team ? el('span', { class: 'rcard__team', text: r.team }) : null,
        el('span', { class: 'rcard__rank', 'data-nowrap': true, text: rankText }),
      ]),
      el('p', {
        class: 'rcard__route',
        text: r.drafted
          ? Dopa.view.routeLabel(r.route, true) + '・' + r.draftAge + '歳'
          : Dopa.view.routeLabel(r.route, false) + '（最後は' + Dopa.view.routeLabel(r.route, true) + 'ドラフト・' + r.draftAge + '歳）',
      }),
    ]);
    return el('article', { class: 'card rcard' + (r.drafted ? ' rcard--drafted' : '') + (r.genius ? ' rcard--genius' : ''), 'data-player': r.id }, [
      el('div', { class: 'rcard__top' }, [
        el('div', { class: 'rcard__overall' }, [
          ui.rankBadge(Dopa.view.rank(r.overall), 'rank--big'),
          el('span', { class: 'rcard__overall-value', text: String(Dopa.view.statValue(r.overall)) }),
        ]),
        el('div', { class: 'rcard__id' }, [
          el('p', { class: 'rcard__name', text: r.name }),
          el('p', { class: 'rcard__meta', text: ui.positionLabel(r.position) + (style ? '（' + style + '）' : '') }),
          el('div', { class: 'rcard__tags' }, [
            ui.modeMark(r.mode, { always: true }),
            el('span', { class: 'mini-tag mini-tag--growth', 'data-nowrap': true, text: '成長型 ' + (gt ? gt.label : '') }),
            r.genius ? el('span', { class: 'mini-tag mini-tag--gold', 'data-nowrap': true, text: '天才型' }) : null,
          ]),
        ]),
      ]),
      outcome,
      ui.statList(r.stats, r.kind, { compact: true }),
      ui.abilityChips(r.abilities, { emptyText: '特殊能力なし' }),
      el('div', { class: 'rcard__career' }, [el('p', { class: 'rcard__section', text: '経歴' }), careerList(r)]),
      teammateList(r),
    ]);
  };

  ui.registerScreen('result', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.result) return ui.show('title');
      var r = state.result;
      var saved = ui.hasPlayer(r.id);
      var max = cfg().save.maxPlayers;
      var count = ui.players().length;
      var over = saved && count > max;
      // 名鑑に入っていても、この端末に書けていなければ（storage.js）そう書く
      var sub = !saved
        ? '選手名鑑には保存していません'
        : ui.saveStatus.reason === 'seed'
          ? '名鑑に入れました（確認用の URL なので保存しません）'
          : ui.isPersisted()
            ? '選手名鑑に保存しました（' + count + '人目）'
            : '名鑑に入れました（保存はできていません）';
      root.appendChild(
        el('section', { class: 'screen result', 'data-drafted': r.drafted ? '1' : '0', 'data-saved': saved && ui.isPersisted() ? '1' : '0' }, [
          ui.head(r.drafted ? 'ドラフト指名！' : '現役引退', sub),
          el('div', { class: 'body' }, [
            ui.saveNote(),
            over
              ? el('p', { class: 'warn', role: 'status', text: '名鑑が' + max + '人を超えました。名鑑で古い選手を消してください' })
              : null,
            ui.scrollBox([ui.resultCard(r)]),
          ]),
          el('footer', { class: 'foot' }, [
            ui.button('もう一度遊ぶ', function () { ui.startNewGame(); }, { primary: true, action: 'again' }),
            el('div', { class: 'foot__row' }, [
              ui.button('選手名鑑', function () { ui.show('roster'); }, { action: 'roster' }),
              ui.button('タイトルへ', function () { ui.show('title'); }, { action: 'title' }),
            ]),
          ]),
        ]),
      );
    },
  });

  // ---- 見本（?screen=result&preset=…） ----
  // 見本は名鑑に足した形で描く（保存の表示を見るため）

  function resultScene(params, label, test, play) {
    var scene = ui.findScene(params, {
      play: play,
      teammatesFor: play && play.withTeammates ? function (seed) { return Dopa.fixtures.samplePlayers(seed + 1000, 3); } : null,
      match: function (prev, r) {
        return r.state.phase === 'result' && test(r.state.result, r);
      },
      seeds: 200,
    });
    if (!ui.useScene(scene)) return ui.sceneMissing(label);
    ui.addPlayer(scene.state.result);
    return null;
  }

  // 社会人まで進んで引退
  ui.registerPreset('result', 'retired', function (params) {
    return resultScene(params, '引退', function (r) {
      return !r.drafted;
    });
  });

  // 大卒で指名（経歴が長い）、チームメイトあり
  ui.registerPreset('result', 'university', function (params) {
    return resultScene(params, '大卒で指名', function (r) {
      return r.drafted && r.route === 'university';
    }, { policy: 'smart', mode: 'normal', withTeammates: true });
  });

  // 保存に失敗した（容量がいっぱいなど）。書き込みで例外を投げる見本の入れ物を使い、localStorage には触らない
  ui.registerPreset('result', 'unsaved', function (params) {
    ui.openStore(ui.memoryStorage(null, { failSet: true }), Dopa.config.save.storageKey);
    return resultScene(params, '引退', function (r) {
      return !r.drafted;
    });
  });

  // 名鑑が上限を超えた（D-008）：上限ちょうどの名鑑に、この回の選手を足した形。帯「名鑑が○人を超えました」を見る
  ui.registerPreset('result', 'over', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    ui.setPlayers(Dopa.fixtures.samplePlayers(seed + 1000, cfg().save.maxPlayers));
    return resultScene(params, '引退', function (r) {
      return !r.drafted;
    });
  });

  // 超接待の天才型（モードの印と天才型の印）
  ui.registerPreset('result', 'genius', function (params) {
    return resultScene(params, '超接待の天才型', function (r) {
      return r.genius;
    }, { policy: 'smart', mode: 'veryEasy' });
  });
})();
