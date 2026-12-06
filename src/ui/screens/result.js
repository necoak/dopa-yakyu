// 結果カード（T-205、M6 の T-602）。選手名鑑の詳しい表示でも同じカードを使う。
// 名前、ポジション、総合、全能力、特殊能力、成長型、天才型、作成モードの印（通常も含めて付ける。D-005、D-032）、
// 進学先と大会成績の経歴（各ドラフトの「〇位指名・入団／拒否」「指名漏れ」）、ルート、指名順位、チームメイトと受け継いだ特殊能力。
// - 入団（state.ending.type 'joined'）：state.result（SavedPlayer、docs/api.md 11節）を描く。直前の events に draftBonus が
//   あれば、入団したときの伸び（D-056）を小さく見せる（帯と、能力の一覧の +値。光は控えめ）
// - 引退（'retired'。D-053・D-054）：state.result は null。state.player・state.career・state.ending から同じ形の
//   カードを描き、「この選手は名鑑に残りません」と出す（保存しない）
// 球団名・育成は出さない（D-055・D-057）。
// 名鑑への追加は、描画ではなく行動の側（app.js の ui.act が gameEnded の saved を受けたとき）で行う。この画面は保存の有無を見せるだけ。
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
  function tierPips(tiers, stage) {
    return el(
      'span',
      { class: 'pips' },
      (tiers || []).map(function (t, i) {
        var has = t !== null && t !== undefined;
        return el('span', {
          class: 'pip' + (has ? ' pip--t' + t : ' pip--none'),
          title: i + 1 + '年目：' + ui.tierLabel(has ? t : null, stage),
          'data-tier': has ? String(t) : null,
        });
      }),
    );
  }

  // 経歴の各ドラフト（decision は M6。'refuse' なら拒否、'join' なら入団。古いデータは parse が読み替える）
  var DECISION_TEXT = { join: '・入団', refuse: '・拒否' };
  function draftText(d) {
    if (!d) return null;
    var head = Dopa.view.routeLabel(d.kind, true) + 'ドラフト：';
    if (!d.drafted) return head + '指名漏れ';
    return head + Dopa.view.draftRankLabel(d.rank) + '指名' + (DECISION_TEXT[d.decision] || '');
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
            tierPips(c.tiers, c.stage),
            ui.tierText(c.bestTier, 'career__tier' + (c.bestTier > 0 ? ' career__tier--good' : ''), c.stage),
          ]),
          // 小学（地元チーム）は全員が出るのでレギュラーの表示を出さない（D-033）
          c.stage === 'elementary'
            ? null
            : el('span', { class: 'career__reg', 'data-nowrap': true, text: c.regularYear ? 'レギュラー' + c.regularYear + '年〜' : 'レギュラーなし' }),
          draft
            ? el('span', {
                class: 'career__draft' + (c.draft.drafted ? ' career__draft--yes' : '') + (c.draft.decision === 'refuse' ? ' career__draft--refused' : ''),
                text: draft,
              })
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

  // カードの「結果」の段。入団した選手は「〇位指名・入団」、引退（r.ending）は「現役引退」
  function outcomeBox(r) {
    var ending = r.ending || null;
    if (ending && ending.type === 'retired') {
      return el('div', { class: 'rcard__outcome rcard__outcome--retired' }, [
        el('p', { class: 'rcard__outcome-main' }, [el('span', { class: 'rcard__rank', 'data-nowrap': true, text: '現役引退' })]),
        el('p', {
          class: 'rcard__route',
          text: Dopa.view.routeLabel(ending.route, true) + 'ドラフトで指名漏れ・' + ending.draftAge + '歳',
        }),
      ]);
    }
    return el('div', { class: 'rcard__outcome rcard__outcome--yes' }, [
      el('p', { class: 'rcard__outcome-main' }, [
        el('span', { class: 'rcard__rank', 'data-nowrap': true, text: Dopa.view.draftRankLabel(r.draftRank) + '指名・入団' }),
      ]),
      el('p', { class: 'rcard__route', text: Dopa.view.routeLabel(r.route, true) + '・' + r.draftAge + '歳' }),
    ]);
  }

  // r は SavedPlayer（入団）か、引退の見た目用の形（retiredView）。opts.gains：入団したときの伸び（能力の一覧に +値）
  ui.resultCard = function (r, opts) {
    opts = opts || {};
    var gt = cfg().growthTypes[r.growthType];
    var style = r.pitcherStyle ? cfg().player.pitcherStyles[r.pitcherStyle].label : null;
    var retired = !!(r.ending && r.ending.type === 'retired');
    return el('article', { class: 'card rcard' + (retired ? ' rcard--retired' : ' rcard--drafted') + (r.genius ? ' rcard--genius' : ''), 'data-player': r.id }, [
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
      outcomeBox(r),
      ui.statList(r.stats, r.kind, { compact: true, gains: opts.gains || null }),
      ui.abilityChips(r.abilities, { emptyText: '特殊能力なし' }),
      el('div', { class: 'rcard__career' }, [el('p', { class: 'rcard__section', text: '経歴' }), careerList(r)]),
      teammateList(r),
    ]);
  };

  // 引退した選手の見た目用の形（SavedPlayer と同じ名前の項目だけ。保存はしない）。
  // state.player・state.career・state.ending の値を写すだけで、計算は Dopa.view に任せる
  function retiredView(state) {
    var p = state.player;
    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      position: p.position,
      pitcherStyle: p.pitcherStyle || null,
      stats: p.stats,
      overall: Dopa.view.overall(p.stats),
      abilities: (p.abilities || []).map(function (a) { return a.id; }),
      growthType: p.growthType,
      genius: !!p.genius,
      mode: state.mode,
      career: state.career.stages.map(function (rec) {
        return {
          stage: rec.stage,
          school: rec.school,
          regularYear: rec.regularYear === undefined ? null : rec.regularYear,
          tiers: (rec.years || []).map(function (y) { return y.tier === undefined ? null : y.tier; }),
          bestTier: rec.bestTier,
          draft: rec.draft || null,
        };
      }),
      teammates: (state.teammates || []).map(function (t) {
        return { id: t.id, name: t.name, evalRank: t.eval && t.eval.rank, inherited: t.inherited || null };
      }),
      ending: state.ending,
    };
  }

  function fmtGain(v) {
    return ui.gainText(v);
  }

  // 入団したときの伸び（draftBonus。D-056）の帯。小さく、光は控えめ（CSS の rbonus）
  function bonusBand(ev) {
    var notes = [];
    if (ev.halved && ev.halved.length) notes.push('80以上の能力は半分');
    if (ev.capped && ev.capped.length) notes.push('上限で止まった能力あり');
    return el('div', { class: 'rbonus', role: 'status', 'data-rank': String(ev.rank) }, [
      el('span', { class: 'rbonus__label', 'data-nowrap': true, text: Dopa.view.draftRankLabel(ev.rank) + '指名で入団' }),
      el('span', { class: 'rbonus__value', 'data-nowrap': true, text: '全能力 +' + fmtGain(ev.growth) }),
      el('span', { class: 'rbonus__sub' }, [
        el('span', { 'data-nowrap': true, text: '総合 ' + Dopa.view.statValue(ev.overallBefore) + ' → ' + Dopa.view.statValue(ev.overallAfter) }),
        notes.length ? el('span', { class: 'rbonus__note', text: '（' + notes.join('・') + '）' }) : null,
      ]),
    ]);
  }

  function footButtons() {
    return el('footer', { class: 'foot' }, [
      ui.button('もう一度遊ぶ', function () { ui.startNewGame(); }, { primary: true, action: 'again' }),
      el('div', { class: 'foot__row' }, [
        ui.button('選手名鑑', function () { ui.show('roster'); }, { action: 'roster' }),
        ui.button('タイトルへ', function () { ui.show('title'); }, { action: 'title' }),
      ]),
    ]);
  }

  function renderJoined(root, ctx, r) {
    var saved = ui.hasPlayer(r.id);
    var max = cfg().save.maxPlayers;
    var count = ui.players().length;
    var over = saved && count > max;
    var bonus = ui.findEvent(ctx.events, 'draftBonus');
    // 名鑑に入っていても、この端末に書けていなければ（storage.js）そう書く
    var sub = !saved
      ? '選手名鑑には保存していません'
      : ui.saveStatus.reason === 'seed'
        ? '名鑑に入れました（確認用の URL なので保存しません）'
        : ui.isPersisted()
          ? '選手名鑑に保存しました（' + count + '人目）'
          : '名鑑に入れました（保存はできていません）';
    root.appendChild(
      el('section', { class: 'screen result', 'data-ending': 'joined', 'data-drafted': '1', 'data-saved': saved && ui.isPersisted() ? '1' : '0' }, [
        ui.head(Dopa.view.draftRankLabel(r.draftRank) + '指名で入団！', sub),
        el('div', { class: 'body' }, [
          ui.saveNote(),
          over
            ? el('p', { class: 'warn', role: 'status', text: '名鑑が' + max + '人を超えました。名鑑で古い選手を消してください' })
            : null,
          bonus ? bonusBand(bonus) : null,
          ui.scrollBox([ui.resultCard(r, { gains: bonus ? bonus.gains : null })]),
        ]),
        footButtons(),
      ]),
    );
  }

  function renderRetired(root, ctx) {
    var state = ctx.state;
    root.appendChild(
      el('section', { class: 'screen result', 'data-ending': 'retired', 'data-drafted': '0', 'data-saved': '0' }, [
        ui.head('現役引退', 'この選手は名鑑に残りません'),
        el('div', { class: 'body' }, [
          el('p', { class: 'result__note', role: 'status' }, [
            ui.icon('info'),
            el('span', { text: '名鑑に残り、チームメイトにできるのは入団した選手だけです' }),
          ]),
          ui.scrollBox([ui.resultCard(retiredView(state))]),
        ]),
        footButtons(),
      ]),
    );
  }

  ui.registerScreen('result', {
    render: function (root, ctx) {
      var state = ctx.state;
      var ending = state && state.phase === 'result' ? state.ending : null;
      if (!ending) return ui.show('title');
      if (ending.type === 'joined' && state.result) return renderJoined(root, ctx, state.result);
      if (ending.type === 'retired' && state.player && state.career) return renderRetired(root, ctx);
      return ui.show('title');
    },
  });

  // ---- 見本（?screen=result&preset=…） ----
  // 入団の見本は名鑑に足した形で描く（保存の表示を見るため）。引退は足さない

  function resultScene(params, label, test, play, override) {
    var scene = ui.findScene(params, {
      play: play,
      override: override || null,
      teammatesFor: play && play.withTeammates ? function (seed) { return Dopa.fixtures.samplePlayers(seed + 1000, 3); } : null,
      match: function (prev, r) {
        return r.state.phase === 'result' && test(r.state, r);
      },
      seeds: 200,
    });
    if (!ui.useScene(scene)) return ui.sceneMissing(label);
    if (scene.state.result) ui.addPlayer(scene.state.result);
    return null;
  }

  function joined(st) {
    return st.ending.type === 'joined' && !!st.result;
  }

  // 引退で終わった（社会人のドラフトで指名漏れ。保存しない。D-053）
  ui.registerPreset('result', 'retired', function (params) {
    return resultScene(params, '引退', function (st) {
      return st.ending.type === 'retired';
    });
  });

  // 入団したときの伸び（draftBonus。D-056）。80以上の半減がかかった選手（なければ入団した選手）
  ui.registerPreset('result', 'bonus', function (params) {
    var found = resultScene(params, '入団時の伸びの半減', function (st, r) {
      var ev = ui.findEvent(r.events, 'draftBonus');
      return joined(st) && !!ev && ev.halved.length > 0;
    }, { policy: 'smart', mode: 'normal', forcedSchools: { high: 'elite' } });
    return found ? resultScene(params, '入団', joined) : null;
  });

  // 高校で指名を拒否して進み、あとで入団した（経歴に「拒否」。D-054）
  ui.registerPreset('result', 'refused', function (params) {
    return resultScene(params, '拒否のあとの入団', function (st) {
      return joined(st) && st.ending.refused.length > 0;
    }, null, function (state, action) {
      return action.type === 'decideDraft' && state.pending.drafted && state.pending.kind === 'high' ? { type: 'decideDraft', choice: 'refuse' } : null;
    });
  });

  // 大卒で入団（経歴が長い）、チームメイトあり
  ui.registerPreset('result', 'university', function (params) {
    return resultScene(params, '大卒で入団', function (st) {
      return joined(st) && st.result.route === 'university';
    }, { policy: 'smart', mode: 'normal', withTeammates: true });
  });

  // 保存に失敗した（容量がいっぱいなど）。書き込みで例外を投げる見本の入れ物を使い、localStorage には触らない
  ui.registerPreset('result', 'unsaved', function (params) {
    ui.openStore(ui.memoryStorage(null, { failSet: true }), Dopa.config.save.storageKey);
    return resultScene(params, '入団', joined);
  });

  // 名鑑が上限を超えた（D-058）：上限ちょうどの名鑑に、この回の選手を足した形。帯「名鑑が○人を超えました」を見る
  ui.registerPreset('result', 'over', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    ui.setPlayers(Dopa.fixtures.samplePlayers(seed + 1000, cfg().save.maxPlayers));
    return resultScene(params, '入団', joined);
  });

  // 超接待の天才型（モードの印と天才型の印）
  ui.registerPreset('result', 'genius', function (params) {
    return resultScene(params, '超接待の天才型', function (st) {
      return joined(st) && st.result.genius;
    }, { policy: 'smart', mode: 'veryEasy' });
  });
})();
