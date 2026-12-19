// 結果カード（T-205、M6 の T-602）。選手名鑑の詳しい表示でも同じカードを使う。
// 名前、ポジション、総合、全能力、特殊能力、成長型、天才型、作成モードの印（通常も含めて付ける。D-005、D-032）、
// 進学先と大会成績の経歴（各ドラフトの「〇位指名・入団／拒否」「指名漏れ」）、ルート、指名順位、チームメイトと受け継いだ特殊能力。
// M11（T-1104。V1・V10）：経歴は能力より上（幅320pxでも最初の画面に入る）。画面の下のボタンは
// 「選手名鑑・タイトルへ」→「同じ設定でもう一度」→「もう一度遊ぶ」の順で、いちばん下は主ボタン。
// - 入団（state.ending.type 'joined'）：state.result（SavedPlayer、docs/api.md 11節）を描く。直前の events に draftBonus が
//   あれば、入団したときの伸び（D-056）を小さく見せる（帯と、能力の一覧の +値。光は控えめ）
// - 引退（'retired'。D-053・D-054）：state.result は null。state.player・state.career・state.ending から同じ形の
//   カードを描き、「この選手は名鑑に残りません」と出す（保存しない）
// - M9（D-075・D-076・D-078）：終わり方は Dopa.view.endingLabel、section.result[data-reason]。戦力外は始めに短い演出で
//   「戦力外通告」を出す。経歴は段階ごとのドラフトの全部（Dopa.save.careerDrafts。高卒社会人は最大3回）を並べる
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

  // 毎年の大会成績の小さな印（段ごとに色。出ていない年は空の印）。
  // M9：年ごとの立場（roles。Dopa.save.careerRoles）があれば印の [data-role] と説明に入れる（null の古い選手は出さない）
  function tierPips(tiers, stage, roles) {
    return el(
      'span',
      { class: 'pips' },
      (tiers || []).map(function (t, i) {
        var has = t !== null && t !== undefined;
        var role = roles && typeof roles[i] === 'string' ? roles[i] : null;
        return el('span', {
          class: 'pip' + (has ? ' pip--t' + t : ' pip--none'),
          title: i + 1 + '年目：' + ui.tierLabel(has ? t : null, stage) + (role ? '（' + Dopa.view.roleLabel(role) + '）' : ''),
          'data-tier': has ? String(t) : null,
          'data-role': role,
        });
      }),
    );
  }

  // 経歴の各ドラフト（decision は M6。'refuse' なら拒否、'join' なら入団。古いデータは parse が読み替える）。
  // M9（D-075）：高卒社会人は1段階に最大3回。年齢（age）があれば添える（古いデータにはない）
  var DECISION_TEXT = { join: '・入団', refuse: '・拒否' };
  // M13（W3）：同じ段階の2回目からは会議の名前を省く（「ドラフト会議（21歳）：指名漏れ　（22歳）：指名漏れ」。1行に入れば続ける）
  function draftText(d, repeat) {
    if (!d) return null;
    // M11（V7、T-1109）：「高卒ドラフト」のように種類を付けず、config の言い方を使う（左の段に段階が出ている）
    var head = (repeat ? '' : ui.draftMeetingLabel()) + (typeof d.age === 'number' ? '（' + d.age + '歳）' : '') + '：';
    if (!d.drafted) return head + '指名漏れ';
    return head + Dopa.view.draftRankLabel(d.rank) + '指名' + (DECISION_TEXT[d.decision] || '');
  }
  // 共有の画像（share.js）も同じ言い方で書く
  ui.careerDraftText = draftText;

  // 経歴の1段階のドラフトの全部（古い順）。Dopa.save.careerDrafts が古いデータ（drafts なし）を [draft] か [] と読む
  function stageDrafts(c) {
    return Dopa.save.careerDrafts(c).filter(Boolean);
  }

  // 経歴の左の段。「社会人（高卒）」のように括弧の付く名前は、括弧の中を下の行に小さく出す
  // （左の段の幅をそろえ、どの行も本文が同じ位置から始まるようにする）
  function stageCell(stage) {
    var label = ui.stageLabel(stage);
    var m = /^(.+?)[（(](.+)[）)]$/.exec(label);
    return el('span', { class: 'career__stage', title: label, 'data-note': true }, [
      el('span', { class: 'career__stage-main', 'data-nowrap': true, text: m ? m[1] : label }),
      m ? el('span', { class: 'career__stage-sub', 'data-nowrap': true, text: m[2] }) : null,
    ]);
  }

  // M13（W3、T-1308。D-125）：1段階を2行ほどにまとめる。左の段の右に、1行目は学校・種類・年ごとの印、2行目は最高成績と
  // レギュラー（大会の結果とレギュラーの年を同じ行に）。入るなら1行に続け、入らなければ折り返す。ドラフトはその下の行に並べ、
  // 同じ段階の2回目からは続けて置く（入らなければ折り返す）。
  // 小さな文字（段の名前・種類・成績・レギュラー・ドラフト）は data-note（小さな注。幅 360px 未満の低い画面だけ 11px、ほかは 12px 以上）
  function careerList(r) {
    return el(
      'ol',
      { class: 'career' },
      r.career.map(function (c) {
        var roles = Dopa.save.careerRoles(c);
        var drafts = stageDrafts(c);
        return el('li', { class: 'career__row', 'data-stage': c.stage, 'data-drafts': drafts.length ? String(drafts.length) : null }, [
          stageCell(c.stage),
          el('span', { class: 'career__body' }, [
            el('span', { class: 'career__head' }, [
              el('span', { class: 'career__school', text: c.school.name }),
              el('span', { class: 'career__type career__type--' + c.school.type, 'data-nowrap': true, 'data-note': true, text: schoolTypeLabel(c.school.type) }),
              tierPips(c.tiers, c.stage, roles),
            ]),
            el('span', { class: 'career__res', 'data-note': true }, [
              ui.tierText(c.bestTier, 'career__tier' + (c.bestTier > 0 ? ' career__tier--good' : ''), c.stage),
              // 小学：M8 までは全員が出たのでレギュラーの表示を出さなかった（D-033）。M9（D-074）から小学も立場の判定があるので、
              // 立場の記録（roles）がある選手だけ出す（古い選手は出さない）
              c.stage === 'elementary' && !roles
                ? null
                : el('span', { class: 'career__reg', 'data-nowrap': true, text: c.regularYear ? 'レギュラー' + c.regularYear + '年〜' : 'レギュラーなし' }),
            ]),
            drafts.length
              ? el('span', { class: 'career__drafts', 'data-note': true }, drafts.map(function (d, i) {
                  return el('span', {
                    class: 'career__draft' + (d.drafted ? ' career__draft--yes' : '') + (d.decision === 'refuse' ? ' career__draft--refused' : ''),
                    'data-year': typeof d.year === 'number' ? String(d.year) : null,
                    'data-nowrap': true,
                    text: draftText(d, i > 0 && typeof d.age === 'number'),
                  });
                }))
              : null,
          ]),
        ]);
      }),
    );
  }

  // チームメイト（M13、W3）：1人1枠を横に並べる（最大3人で1段）。評価ランクと名前を1行に（名前は枠に入らなければ「…」で省く。
  // 全文は title）。受け継いだ特殊能力は名前の下に小さく出す。顔の絵は幅を空けるため出さない
  function teammateList(r) {
    if (!r.teammates || r.teammates.length === 0) return null;
    return el('div', { class: 'rcard__mates' }, [
      el('p', { class: 'rcard__section', 'data-note': true, text: 'チームメイト' }),
      el(
        'ul',
        { class: 'mates', 'data-count': String(r.teammates.length) },
        r.teammates.map(function (t) {
          return el('li', { class: 'mate' }, [
            el('span', { class: 'mate__line' }, [ui.rankBadge(t.evalRank), ui.nameEl('span', 'mate__name', t.name)]),
            t.inherited
              ? el('span', { class: 'mate__inh chip--' + (Dopa.view.abilityKind(t.inherited) || 'talent'), 'data-note': true, text: '継承：' + Dopa.view.abilityLabel(t.inherited) })
              : null,
          ]);
        }),
      ),
    ]);
  }

  // カードの「結果」の段。入団した選手は「〇位指名・入団」、引退（r.ending）は「現役引退」
  // 戦力外の判定の一文（M9、D-076）：「高卒社会人2年目の終わり・総合 47（基準 48）」
  function releaseLine(rc) {
    return Dopa.view.gradeLabel(rc.stage, rc.year) + 'の終わり・総合 ' + Dopa.view.statValue(rc.overall) + '（基準 ' + rc.threshold + '）';
  }

  // M13（W3、T-1308。D-125）：結果の段は1か所にまとめる。入団したときの伸び（draftBonus。D-056）は、もとはカードの上の
  // 別の帯（「〇位指名で入団／全能力 +2」）だったが、カードの中の「〇位指名・入団」と同じことを言っていたので、この段に入れた
  // （.rbonus。光は控えめ）。並びは「〇位指名・入団　高卒・18歳」の1行と、伸びの値（右）・総合の変化（下の行）
  function outcomeBox(r, bonus) {
    var ending = r.ending || null;
    if (ending && ending.type === 'retired') {
      // M9（D-078）：終わり方の文は endingLabel（戦力外で引退・引退を選んだ・指名されず引退）
      var released = ending.reason === 'released' && ending.release;
      return el('div', { class: 'rcard__outcome rcard__outcome--retired', 'data-reason': ending.reason || null }, [
        el('p', { class: 'rcard__outcome-main' }, [
          el('span', { class: 'rcard__rank', 'data-nowrap': true, text: Dopa.view.endingLabel(ending) }),
          el('span', {
            class: 'rcard__route',
            'data-note': true,
            // M11（V7）：会議の名前に種類を付けず、選手の区分（高卒・大卒）は入団の行と同じ形で先に出す
            text: released
              ? releaseLine(ending.release)
              : Dopa.view.routeLabel(ending.route, true) + '・' + ending.draftAge + '歳で指名漏れ',
          }),
        ]),
      ]);
    }
    return el('div', { class: 'rcard__outcome rcard__outcome--yes' + (bonus ? ' rbonus' : ''), role: bonus ? 'status' : null, 'data-rank': bonus ? String(bonus.rank) : null }, [
      el('p', { class: 'rcard__outcome-main' }, [
        el('span', { class: 'rcard__rank', 'data-nowrap': true, text: Dopa.view.draftRankLabel(r.draftRank) + '指名・入団' }),
        el('span', { class: 'rcard__route', 'data-nowrap': true, 'data-note': true, text: Dopa.view.routeLabel(r.route, true) + '・' + r.draftAge + '歳' }),
      ]),
      bonus ? el('span', { class: 'rbonus__value', 'data-nowrap': true, text: '全能力 +' + fmtGain(bonus.growth) }) : null,
      bonus ? bonusSub(bonus) : null,
    ]);
  }

  // V9（M11、T-1110。D-109、docs/api.md 13節）：記録の更新（Dopa.view.recordUpdates）と称号（Dopa.view.titles）の小札。
  // ことばは config（result.updateLabels・result.titles）から読み、画面には書かない。見るだけで操作は増やさない。
  // 結果カードはもともと中身が多いので、札は「名前だけ」にして、条件の説明（note）は札を押さずに読める
  // title と読み上げの文字に持たせる（経歴を下に押しのけないため。T-1110 の判断）
  function marksRow(updates, titles) {
    var labels = cfg().result.updateLabels;
    var kids = [];
    Object.keys(labels).forEach(function (k) {
      if (updates && updates[k]) kids.push(el('span', { class: 'rmark rmark--update', 'data-update': k, 'data-nowrap': true, text: labels[k] }));
    });
    (titles || []).forEach(function (t) {
      kids.push(el('span', {
        class: 'rmark rmark--title',
        'data-title': t.id,
        'data-nowrap': true,
        title: t.note,
        'aria-label': t.label + '：' + t.note,
        text: t.label,
      }));
    });
    if (kids.length === 0) return null;
    return el('div', { class: 'rcard__marks', 'data-marks': String(kids.length), 'data-note': true }, kids);
  }

  // その周回の称号と記録の更新（V9）。名鑑と比べる記録は、この周回の選手を除いた名鑑から出す
  // （入団の周回は、この画面を描くときにはもう名鑑に入っているため。D-109）。
  // 古い保存データなどで読めないときは何も出さない（遊びは止めない）
  ui.resultMarks = function (state) {
    var out = { titles: [], updates: null };
    if (!state) return out;
    try {
      var id = state.player ? state.player.id : null;
      var others = ui.players().filter(function (p) { return !p || p.id !== id; });
      out.titles = Dopa.view.titles(state);
      out.updates = Dopa.view.recordUpdates(state, Dopa.save.rosterRecords(others));
    } catch (e) {
      out.titles = [];
      out.updates = null;
    }
    return out;
  };

  // r は SavedPlayer（入団）か、引退の見た目用の形（retiredView）。opts.gains：入団したときの伸び（能力の一覧に +値）。
  // opts.titles・opts.updates：V9 の小札（結果カードの画面だけが渡す。名鑑の詳しい表示では出さない）。
  // opts.bonus：入団したときの伸び（draftBonus のイベント。結果カードの画面だけが渡す。結果の段に入れる）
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
          ui.nameEl('p', 'rcard__name', r.name, 'fit'),
          // M13（W3）：ポジションは印と同じ行に置く（1行減らす）
          el('div', { class: 'rcard__tags', 'data-note': true }, [
            el('span', { class: 'rcard__meta', 'data-nowrap': true, text: ui.positionLabel(r.position) + (style ? '（' + style + '）' : '') }),
            ui.modeMark(r.mode, { always: true }),
            el('span', { class: 'mini-tag mini-tag--growth', 'data-nowrap': true, text: '成長型 ' + (gt ? gt.label : '') }),
            r.genius ? el('span', { class: 'mini-tag mini-tag--gold', 'data-nowrap': true, text: '天才型' }) : null,
          ]),
        ]),
      ]),
      outcomeBox(r, opts.bonus || null),
      // V9（M11、T-1110）：記録の更新と称号。指名漏れ・引退の周回でも出す（保存はしない）
      marksRow(opts.updates, opts.titles),
      // V10（M11、T-1104）：経歴をいちばんの読みどころとして能力より上に置く（幅320pxでも最初の画面に入る）
      el('div', { class: 'rcard__career' }, [el('p', { class: 'rcard__section', 'data-note': true, text: '経歴' }), careerList(r)]),
      ui.statList(r.stats, r.kind, { compact: true, gains: opts.gains || null }),
      ui.abilityChips(r.abilities, { emptyText: '特殊能力なし' }),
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
          // M9：年ごとの立場（YearRecord.role）と、その段階のドラフトの全部（StageRecord.drafts）
          roles: (rec.years || []).map(function (y) { return typeof y.role === 'string' ? y.role : null; }),
          bestTier: rec.bestTier,
          draft: rec.draft || null,
          drafts: Array.isArray(rec.drafts) ? rec.drafts : rec.draft ? [rec.draft] : [],
        };
      }),
      teammates: (state.teammates || []).map(function (t) {
        return { id: t.id, name: t.name, evalRank: t.eval && t.eval.rank, inherited: t.inherited || null };
      }),
      ending: state.ending,
    };
  }

  // 結果カードに描く形（入団は state.result、引退は retiredView）。共有の画像（share.js）も使う。結果の局面でなければ null
  ui.resultView = function (state) {
    var ending = state && state.phase === 'result' ? state.ending : null;
    if (!ending) return null;
    if (ending.type === 'joined' && state.result) return state.result;
    if (ending.type === 'retired' && state.player && state.career) return retiredView(state);
    return null;
  };

  // 見出しの右（音のボタンの左）に置く共有のボタン（W4、M13。T-1310。D-123 (5)）。結果の画像はここで先に作っておく
  // （押したらその場で navigator.share を呼ぶため。share.js）
  function shareHead(ctx) {
    var state = ctx.state;
    if (ui.share.available('result')) ui.share.prepare(state);
    return ui.share.button('result', function () { return state; });
  }

  function fmtGain(v) {
    return ui.gainText(v);
  }

  // 入団したときの伸び（draftBonus。D-056）の総合の変化と注（結果の段の下の行。小さな注）
  function bonusSub(ev) {
    var notes = [];
    if (ev.halved && ev.halved.length) notes.push('80以上の能力は半分');
    if (ev.capped && ev.capped.length) notes.push('上限で止まった能力あり');
    return el('span', { class: 'rbonus__sub', 'data-note': true }, [
      el('span', { 'data-nowrap': true, text: '総合 ' + Dopa.view.statValue(ev.overallBefore) + ' → ' + Dopa.view.statValue(ev.overallAfter) }),
      notes.length ? el('span', { class: 'rbonus__note', text: '（' + notes.join('・') + '）' }) : null,
    ]);
  }

  // 画面の下のボタン（V1、M11、T-1104）。
  // 並びは上から「選手名鑑・タイトルへ」→「同じ設定でもう一度」→「もう一度遊ぶ」。
  // いちばん下は確かめの要らない主ボタン（もう一度遊ぶ）にして、片手で下を連打してもタイトルへ飛ばないようにする。
  // 「同じ設定でもう一度」はタイトルの「前回と同じ設定で」と同じ道（ui.startWithLast）。保存した前回の設定
  // （ui.readLastSetup）が読めるときだけ出す（読めなければボタンを出さないだけで、ふつうに遊べる）
  function footButtons() {
    var setup = ui.readLastSetup();
    return el('footer', { class: 'foot' }, [
      el('div', { class: 'foot__row' }, [
        ui.button('選手名鑑', function () { ui.show('roster'); }, { action: 'roster' }),
        ui.button('タイトルへ', function () { ui.show('title'); }, { action: 'title' }),
      ]),
      setup ? ui.button('同じ設定でもう一度', function () { ui.startWithLast(setup); }, { action: 'again-last' }) : null,
      ui.button('もう一度遊ぶ', function () { ui.startNewGame(); }, { primary: true, action: 'again' }),
    ]);
  }

  // 見出しの下の文の終わりの SUB_TAIL 文字は折らない（長い名前で「た」だけが次の行に残らないように。D-160 (D)。
  // CSS の text-wrap: pretty も付けるが、効かない環境でもこれで1字だけの行を作らない）
  var SUB_TAIL = 4;
  function keepTail(parts) {
    parts = [].concat(parts);
    var chars = Array.from(typeof parts[parts.length - 1] === 'string' ? parts[parts.length - 1] : '');
    if (chars.length <= SUB_TAIL) return parts;
    return parts.slice(0, -1).concat([chars.slice(0, -SUB_TAIL).join(''), el('span', { class: 'nobr', text: chars.slice(-SUB_TAIL).join('') })]);
  }
  ui.resultSubParts = keepTail;

  // 「名鑑がいっぱいです」（rosterFull。M14 の X2、D-154 (1)）で決めたことの見出しの下の文。決めていなければ null
  function choiceSub(choice, saved) {
    if (!choice) return null;
    if (choice.kind === 'skipped') return '保存しませんでした';
    if (choice.kind !== 'replaced' || !saved) return null;
    var who = ui.nameEl('span', null, choice.removedName || '', 'inline');
    return ui.isPersisted() ? [who, 'と入れ替えて保存しました'] : [who, 'と入れ替えました（保存はできていません）'];
  }

  function renderJoined(root, ctx, r) {
    var saved = ui.hasPlayer(r.id);
    var max = cfg().save.maxPlayers;
    var count = ui.players().length;
    // 上限を超えた名鑑は、前の版の決まりで残っているもの（消さない）か、保存しない状態（確認用の URL・メモリだけ・見本）で
    // 足したもの。いっぱいのときの入れ替えは rosterFull で選ぶ（X2）
    var over = saved && count > max;
    var bonus = ui.findEvent(ctx.events, 'draftBonus');
    var marks = ui.resultMarks(ctx.state);
    var choice = ui.saveChoice && ui.saveChoice.id === r.id ? ui.saveChoice : null;
    // 名鑑に入っていても、この端末に書けていなければ（storage.js）そう書く
    var sub = choiceSub(choice, saved) || (!saved
      ? '選手名鑑には保存していません'
      : ui.saveStatus.reason === 'seed'
        ? '名鑑に入れました（確認用の URL なので保存しません）'
        : ui.isPersisted()
          ? '選手名鑑に保存しました（' + count + '人目）'
          : '名鑑に入れました（保存はできていません）');
    root.appendChild(
      el('section', { class: 'screen result', 'data-one-screen': true, 'data-ending': 'joined', 'data-reason': 'joined', 'data-drafted': '1', 'data-saved': saved && ui.isPersisted() ? '1' : '0', 'data-save-choice': choice ? choice.kind : null }, [
        ui.head(Dopa.view.draftRankLabel(r.draftRank) + '指名で入団！', keepTail(sub), { extra: shareHead(ctx) }),
        el('div', { class: 'body' }, [
          ui.saveNote(),
          over
            ? el('p', { class: 'warn', role: 'status', text: '名鑑は' + max + '人までです（いま' + count + '人）。名鑑で選手を消してください' })
            : null,
          ui.scrollBox([ui.resultCard(r, { gains: bonus ? bonus.gains : null, bonus: bonus, titles: marks.titles, updates: marks.updates })]),
        ]),
        footButtons(),
      ]),
    );
  }

  // 戦力外の発表（M9、D-076）：結果カードの始めに短い演出で出す（ui.beats。タップ・長押しで早送りできる）。
  // どの画面で戦力外になっても（年の終わりのプレイ・大会・ドラフトのあと）ここで知らせる
  var RELEASE_AT = 900;
  var RELEASE_DRUM = [0, 400];

  function releaseBanner(rc) {
    return el('div', { class: 'rrelease', role: 'status', 'data-reason': 'released' }, [
      ui.beats.until('release', 'rrelease__drum', [el('span', { 'data-nowrap': true, text: 'チームからの知らせ…' })]),
      // M11（V7、D-111）：「戦力外通告」とは言わない。言い方は config（退団）から読む
      ui.beats.mark(el('p', { class: 'rrelease__big', 'data-nowrap': true, text: ui.releaseLabel('released') }), 'release', 'fx-gone fx-droop'),
      ui.beats.mark(el('p', { class: 'rrelease__sub', 'data-note': true, text: releaseLine(rc) + 'に届かず' }), 'release', 'fx-gone fx-fade'),
    ]);
  }

  function releaseBeats() {
    var beats = RELEASE_DRUM.map(function (at, i) { return { name: 'r' + i, at: at, sound: i ? 'tick' : 'start' }; });
    beats.push({ name: 'release', at: RELEASE_AT, sound: 'zoneEnd', reveal: true });
    return beats;
  }

  function renderRetired(root, ctx) {
    var state = ctx.state;
    var ending = state.ending;
    var released = ending.reason === 'released' && ending.release ? ending.release : null;
    // V9（M11、T-1110）：引退・指名漏れの周回でも称号と「最高総合更新！」を出す（保存はしない）
    var marks = ui.resultMarks(state);
    var section = root.appendChild(
      el('section', { class: 'screen result', 'data-one-screen': true, 'data-ending': 'retired', 'data-reason': ending.reason || null, 'data-drafted': '0', 'data-saved': '0' }, [
        ui.head(released ? Dopa.view.endingLabel(ending) : '現役引退', keepTail('この選手は名鑑に残りません'), { extra: shareHead(ctx) }),
        el('div', { class: 'body' }, [
          released ? releaseBanner(released) : null,
          // V9（M11、T-1110）：称号と記録の小札をカードに足したぶん、ここは1行に畳む
          // （見出しの副題が「この選手は名鑑に残りません」と言っているので、理由だけを短く残す）
          el('p', { class: 'result__note', role: 'status', 'data-note': true }, [
            ui.icon('info'),
            el('span', { text: '名鑑に残るのは入団した選手だけです' }),
          ]),
          ui.scrollBox([ui.resultCard(retiredView(state), { titles: marks.titles, updates: marks.updates })]),
        ]),
        footButtons(),
      ]),
    );
    return released ? ui.beats.start(section, releaseBeats(), ctx) : null;
  }

  ui.registerScreen('result', {
    render: function (root, ctx) {
      var state = ctx.state;
      var ending = state && state.phase === 'result' ? state.ending : null;
      if (!ending) return ui.show('title');
      var out;
      if (ending.type === 'joined' && state.result) out = renderJoined(root, ctx, state.result);
      else if (ending.type === 'retired' && state.player && state.career) out = renderRetired(root, ctx);
      else return ui.show('title');
      // 見本：共有の画像を画面いっぱいに出す（ctx.sharePreview）・共有シートのない環境で押した形（ctx.sharePress）
      if (ctx.sharePreview) ui.share.preview(ui.share.prepared(state) || ui.share.prepare(state));
      if (ctx.sharePress) {
        var btn = root.querySelector('[data-action="share"]');
        if (btn) btn.click();
      }
      return out;
    },
  });

  // ---- 見本（?screen=result&preset=…） ----
  // 入団の見本は名鑑に足した形で描く（保存の表示を見るため）。引退は足さない

  function resultScene(params, label, test, play, override) {
    var scene = ui.findScene(params, {
      play: play,
      override: override || null,
      teammatesFor: play && play.withTeammates ? function (seed) { return ui.fixtures.samplePlayers(seed + 1000, 3); } : null,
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
  function university(params) {
    return resultScene(params, '大卒で入団', function (st) {
      return joined(st) && st.result.route === 'university';
    }, { policy: 'smart', mode: 'normal', withTeammates: true });
  }
  ui.registerPreset('result', 'university', university);

  // 保存に失敗した（容量がいっぱいなど）。書き込みで例外を投げる見本の入れ物を使い、localStorage には触らない
  ui.registerPreset('result', 'unsaved', function (params) {
    ui.openStore(ui.memoryStorage(null, { failSet: true }), Dopa.config.save.storageKey);
    return resultScene(params, '入団', joined);
  });

  // 名鑑が上限を超えた：上限ちょうどの名鑑に、この回の選手を足した形（保存しない状態〔確認用の URL・メモリだけ・見本〕は
  // rosterFull を出さずに足すので起こりうる。前の版の決まりで超えて残っている名鑑も同じ）。帯「名鑑は○人までです」を見る
  ui.registerPreset('result', 'over', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    ui.setPlayers(ui.fixtures.samplePlayers(seed + 1000, cfg().save.maxPlayers));
    return resultScene(params, '入団', joined);
  });

  // M14 の X2（D-154 (1)）：「名鑑がいっぱいです」で入れ替えたあとの結果カード（見出しの下に「〇〇と入れ替えて保存しました」）。
  // rosterFull の仮の状態（上限ちょうどの名鑑）から、画面と同じ ui.replacePlayer で名鑑のいちばん古い選手と入れ替える
  function fullChoice(params, kind) {
    ui.loadFixture('rosterFull', params.seed);
    var st = ui.game.state;
    if (!st || !st.result) return ui.sceneMissing('入団で終わった状態');
    var choice = { id: st.result.id, kind: kind };
    if (kind === 'replaced') {
      var oldest = Dopa.view.sortPlayers(ui.players(), 'old')[0];
      var r = ui.replacePlayer(oldest.id, st.result);
      choice.removedId = r.removed.id;
      choice.removedName = r.removed.name;
      choice.persisted = r.persisted;
    }
    ui.pendingSave = null;
    ui.saveChoice = choice;
    return null;
  }
  ui.registerPreset('result', 'replaced', function (params) {
    return fullChoice(params, 'replaced');
  });

  // 「今回の選手は保存しない」を選んだあとの結果カード（見出しの下に「保存しませんでした」。名鑑は変わらない）
  ui.registerPreset('result', 'skipped', function (params) {
    return fullChoice(params, 'skipped');
  });

  // M9（D-076）：戦力外で引退した結果カード（「戦力外で引退」、保存しない旨）。ドラフトのない年の戦力外を先に探す
  ui.registerPreset('result', 'released', function (params) {
    var r = resultScene(params, 'ドラフトのない年の戦力外', function (st, step) {
      return st.ending.reason === 'released' && !ui.findEvent(step.events, 'draft');
    });
    return r ? resultScene(params, '戦力外', function (st) { return st.ending.reason === 'released'; }) : null;
  });

  // M9（D-075）：高卒社会人の4・5年目に入団した結果カード（経歴の社会人の段階にドラフトが2回以上並ぶ）
  ui.registerPreset('result', 'work-late', function (params) {
    return resultScene(params, '高卒社会人の4・5年目の入団', function (st) {
      if (!joined(st) || st.result.route !== 'workHigh') return false;
      var last = st.result.career[st.result.career.length - 1];
      return Dopa.save.careerDrafts(last).length >= 2;
    });
  });

  // M10（T-1002）：自分とチームメイトの名前が8文字の結果カード（大卒で入団、チームメイトあり）
  ui.registerPreset('result', 'long-name', function (params) {
    ui.useLongNames('result', params);
    return university(params);
  });

  // V1（M11、T-1104）：前回の設定が読めるときの結果カード（「同じ設定でもう一度」のボタンが出た形）。
  // 前回の設定は見本の中の memoryStorage に置く（localStorage には触らない。ui.lastPreset）
  ui.registerPreset('result', 'again-last', function (params) {
    ui.lastPreset(params);
    return resultScene(params, '入団', joined);
  });

  // V7（M11、T-1109）：ことばの見本。経歴の学校が無名（poor）ばかりで、各段階のドラフトの行も出た結果カード
  // （学校の呼び名と「ドラフト会議（N歳）」が config の言い方で出ているかを画像で見る）
  var POOR_ALL = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };
  function poorCount(career) {
    return (career || []).filter(function (c) { return c.school.type === 'poor'; }).length;
  }
  ui.registerPreset('result', 'poor-career', function (params) {
    var r = resultScene(params, '無名の学校が3つ以上の経歴', function (st) {
      return joined(st) && poorCount(st.result.career) >= 3;
    }, POOR_ALL);
    return r ? resultScene(params, '無名の学校の経歴', joined, POOR_ALL) : null;
  });

  // V9（M11、T-1110）の見本。称号の小札（.rmark--title）と記録の更新（.rmark--update）が出た形を画像で見る。
  // 称号の数は Dopa.view.titles が決める（画面は数えて並べるだけ）

  function titleCount(state) {
    try {
      return Dopa.view.titles(state).length;
    } catch (e) {
      return 0;
    }
  }

  // 称号が多く出た入団の周回（札が重なったり、経歴を押し下げすぎたりしないかを見る）。
  // 多い形が見つからなければ、1つでも出た形に落とす
  var TITLE_ELITE = { policy: 'smart', mode: 'normal', forcedSchools: { high: 'elite', university: 'elite' } };
  ui.registerPreset('result', 'titles', function (params) {
    var r = resultScene(params, '称号が3つ以上の入団', function (st) {
      return joined(st) && titleCount(st) >= 3;
    }, TITLE_ELITE);
    return r ? resultScene(params, '称号の出た入団', function (st) { return joined(st) && titleCount(st) >= 1; }, TITLE_ELITE) : null;
  });

  // 引退（指名漏れ）の周回でも称号と「最高総合更新！」が出ること（V9 のいちばんの眼目）。
  // 名鑑を空にして、最高総合の更新も出る形にする（引退の周回は保存しない）
  ui.registerPreset('result', 'titles-retired', function (params) {
    ui.setPlayers([]);
    var r = resultScene(params, '称号が2つ以上の引退', function (st) {
      return st.ending.type === 'retired' && titleCount(st) >= 2;
    });
    return r ? resultScene(params, '称号の出た引退', function (st) { return st.ending.type === 'retired' && titleCount(st) >= 1; }) : null;
  });

  // ---- 共有の見本（W4、M13。T-1310） ----
  // share-image：結果の共有の画像（1080×1920）を画面いっぱいに出す（称号の出た入団）
  ui.registerPreset('result', 'share-image', function (params) {
    var r = resultScene(params, '称号の出た入団', function (st) { return joined(st) && titleCount(st) >= 1; }, TITLE_ELITE);
    return withShare(r ? resultScene(params, '入団', joined) : null, { sharePreview: true });
  });

  // share-image-long：いちばん長い経歴（大卒社会人。5段階）・8文字の名前・天才型の画像。見つからなければ大卒
  function longest(st) {
    var stages = st.result ? st.result.career : st.career.stages;
    return stages.length >= 5;
  }
  ui.registerPreset('result', 'share-image-long', function (params) {
    ui.useLongNames('result', params);
    var r = resultScene(params, '大卒社会人の経歴', longest, { policy: 'smart', mode: 'normal', withTeammates: true });
    if (r) r = resultScene(params, '大卒社会人の経歴', longest, { policy: 'smart', mode: 'veryEasy', withTeammates: true });
    return withShare(r ? university(params) : null, { sharePreview: true });
  });

  // share-image-retired：引退（指名漏れ）の画像
  ui.registerPreset('result', 'share-image-retired', function (params) {
    ui.setPlayers([]);
    var r = resultScene(params, '称号の出た引退', function (st) { return st.ending.type === 'retired' && titleCount(st) >= 1; });
    return withShare(r ? resultScene(params, '引退', function (st) { return st.ending.type === 'retired'; }) : null, { sharePreview: true });
  });

  // share-copy：共有シートのない環境で「共有」を押した形（文をコピーして、画像を保存の窓）。作りもののクリップボードを使う
  ui.registerPreset('result', 'share-copy', function (params) {
    ui.share.setEnv({ nav: { clipboard: { writeText: function () { return Promise.resolve(); } } }, loc: null });
    return withShare(resultScene(params, '入団', joined), { sharePress: true });
  });

  function withShare(found, extra) {
    if (!found) return extra;
    Object.keys(extra).forEach(function (k) { found[k] = extra[k]; });
    return found;
  }

  // M14 の X5（T-1413）：能力に SS（100超え。限界突破した能力）のある入団の結果カード
  ui.registerPreset('result', 'ss', function (params) {
    var scene = ui.ssResultScene(params);
    if (!ui.useScene(scene)) return ui.sceneMissing('SS の能力のある入団');
    ui.addPlayer(scene.state.result);
    return null;
  });

  // M16 の Q4（T-1608）：特殊能力をすべて持つ選手（入団の選手に、見本のために足す）
  ui.registerPreset('result', 'abilities', function (params) {
    var miss = resultScene(params, '入団', joined);
    var st = JSON.parse(JSON.stringify(ui.game.state));
    if (!miss && st.result) {
      st.result.abilities = ui.allAbilities(st.result.kind, st.result.abilities);
      ui.game = { state: st, events: ui.game.events };
    }
    return miss;
  });

  // 超接待の天才型（モードの印と天才型の印）
  ui.registerPreset('result', 'genius', function (params) {
    return resultScene(params, '超接待の天才型', function (st) {
      return joined(st) && st.result.genius;
    }, { policy: 'smart', mode: 'veryEasy' });
  });
})();
