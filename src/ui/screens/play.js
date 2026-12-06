// プレイ（T-204）。上に学年・所属・レギュラー・ドパゾーン・貧乏校のその年、中央にリール
// （野手 3本×2段、投手 3本+2本）、下に能力一覧と特殊能力。帯より下のどこをタップしてもスピン。
//
// 規則は持たない。役・伸び・半減・上限・才の獲得は、エンジンの spin・abilityGained などのイベントの値を描くだけ。
// スピンしたら局面が変わってもこの画面に残り（ui.act の stay）、止まった結果を見せる。次のタップで
// その局面の画面（レギュラー発表・大会・進学先・ドラフト）へ進む。
//
// 演出（M4：T-401〜T-404）の差し込み口：ui.playFx.onResult(root, info) を入れると、スピンした直後の描画のあとに呼ぶ。
// Promise を返せば、終わるまでタップを受け付けない（その間は ui.screenBusy にも置き、自己テストは終わってから測る）。
// info.signal（AbortSignal の形）は、ui.playFx.skip()（早送り）と画面を離れるときに中断する。info.freeze は見本の止める時刻の名前。
// リールの演出そのものは src/ui/play-fx.js。リールの要素は [data-reel]（左上から順の番号）、
// 役は [data-outcome]、画面は .play[data-best]（いちばん上の役）・[data-zone-years]・[data-luck] で選べる。
// [data-reel] の番号は config.player.stats[野手/投手] の並びと同じ（自己テストで確かめる）。
//
// 年の始めの画面（レギュラー発表）から来たときは、前の年のスピンを出さず、まだ回していないリールにする（POの決定）。
// 高さ 560 以上ではどの局面でも1画面に収め、560 未満では枠の中を縦にスクロールできる（play.css、POの暫定の決定）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  ui.playFx = ui.playFx || { onResult: null };

  function cfg() {
    return Dopa.config;
  }

  function outcomeList() {
    return cfg().slot.outcomes;
  }

  function outcomeIndex(id) {
    var list = outcomeList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  // 役の格の名前（伸びなし〜ドパ級。M7、D-062）
  function outcomeLabel(id) {
    return Dopa.view.outcomeLabel(id);
  }

  // 超特大以上か（config の「超特大以上」の先頭の役と、役の並び順で決める。見せ方の区別だけ）
  function isBig(id) {
    var from = outcomeIndex(cfg().slot.homeRunOrBetterFrom);
    return from >= 0 && outcomeIndex(id) >= from;
  }

  function poorLuckDef(id) {
    var list = cfg().schools.poorLuck;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // 伸びの見せ方（小数1桁まで、.0 は付けない）。0.05 未満の伸びは「+0」と見せ、ゼロの色にする
  function gainShown(v) {
    return Math.round(v * 10) / 10;
  }

  function fmtGain(v) {
    return '+' + gainShown(v);
  }

  function fmtMult(v) {
    return '×' + (Math.round(v * 100) / 100).toFixed(2);
  }

  // ---- 役の格の絵柄（SVG。M7、D-062：打球の絵をやめ、格がひと目でわかる絵にする） ----
  // 色は currentColor（リールの文字の色）。格が上がるほどボールの数が増え（伸びなし 0 → 小 1 → 中 2 → 大 3）、
  // その上は炎（特大）、炎と光（超特大）、王冠と炎と光（ドパ級）。役の並び（config.slot.outcomes）の id で引く
  var BALL = function (cx, cy, r) {
    return (
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#fff" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M' + (cx - r * 0.55) + ' ' + (cy - r * 0.8) + 'q' + r * 0.45 + ' ' + r * 0.8 + ' 0 ' + r * 1.6 + 'M' + (cx + r * 0.55) + ' ' + (cy - r * 0.8) + 'q' + -r * 0.45 + ' ' + r * 0.8 + ' 0 ' + r * 1.6 + '" fill="none" stroke="#e0464b" stroke-width="1.4"/>'
    );
  };
  // 炎（ボールの後ろ。外は橙、内は黄）
  var FLAME =
    '<path d="M24 1c3 7 15 12 15 27a15 15 0 0 1-30 0c0-8 5-12 6-18 3 3 4 6 4 9 1-7 4-12 5-18z" fill="#ff6a1a" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M24 12c2 5 9 9 9 17a9 9 0 0 1-18 0c0-5 3-7 4-11 2 2 3 4 3 6 0-4 1-8 2-12z" fill="#ffd23f"/>';
  // 光の筋
  var RAYS = '<path d="M3 9l5 4M45 9l-5 4M1 26h6M41 26h6M5 43l5-3M43 43l-5-3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>';

  var OUTCOME_SVG = {
    miss:
      '<circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="3 4.4" opacity=".55"/>' +
      '<path d="M17 24h14" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>',
    grounder: BALL(24, 25, 11),
    single: BALL(15, 30, 9.5) + BALL(33, 19, 9.5),
    double: BALL(12, 34, 8.5) + BALL(36, 34, 8.5) + BALL(24, 14, 8.5),
    triple: FLAME + BALL(24, 32, 10),
    homeRun: RAYS + FLAME + BALL(24, 32, 10.5),
    grandSlam:
      RAYS + '<g transform="translate(5.5 11.5) scale(.77)">' + FLAME + BALL(24, 32, 10.5) + '</g>' +
      '<path d="M11 4l6.5 4.5L24-1l6.5 9.5L37 4l-2.5 10h-21z" fill="#ffd23f" stroke="#8a4b00" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="9" r="2" fill="#fff"/>',
    idle:
      '<circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 4" opacity=".55"/>' +
      '<text x="24" y="31" text-anchor="middle" font-size="21" font-weight="900" fill="currentColor" font-family="system-ui,sans-serif">?</text>',
  };

  ui.outcomeSvg = function (id, extraClass) {
    var span = el('span', { class: 'oc-icon' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 48 48" width="48" height="48">' + (OUTCOME_SVG[id] || OUTCOME_SVG.idle) + '</svg>';
    return span;
  };

  // ---- 上の帯 ----

  // 学年。「社会人1年目」のように長いときは、数字の前で2行に分ける（見せ方だけ）
  function gradeNode(grade) {
    var m = Array.from(grade).length > 3 ? /^(\D+)(\d.*)$/.exec(grade) : null;
    if (!m) return el('div', { class: 'phud__grade', text: grade });
    return el('div', { class: 'phud__grade phud__grade--long', 'aria-label': grade }, [el('span', { text: m[1] }), el('span', { text: m[2] })]);
  }

  // 立場の札（M9、D-074）。[data-regular] は role === 'regular' のとき '1'（M8 までの目印を残す）、[data-role] に立場、文字は roleLabel。
  // T-912 では state.career.role を出す（スピンの結果を見せている間の値は T-919 の U10 で改める）
  function roleTag(career) {
    var role = ui.roleOf(career);
    var mod = role === 'regular' ? ' phud__regular--on' : role === 'bench' ? ' phud__regular--bench' : ' phud__regular--out';
    return el('span', {
      class: 'phud__regular' + mod,
      'data-regular': role === 'regular' ? '1' : '0',
      'data-role': role,
      text: Dopa.view.roleLabel(role),
    });
  }

  function hud(state) {
    var career = state.career;
    var grade = Dopa.view.gradeLabel(career.stage, career.year);
    var overall = Dopa.view.overall(state.player.stats);
    var flags = [el('span', { class: 'phud__pos', text: ui.positionLabel(state.player.position) })];
    if (career.zoneYears > 0) {
      flags.push(el('span', { class: 'flag flag--zone', 'data-flag': 'zone', text: 'ドパゾーン' + (career.zoneYears > 1 ? ' ' + career.zoneYears + '年目' : '') }));
    }
    var luck = career.luck ? poorLuckDef(career.luck) : null;
    if (luck) {
      flags.push(el('span', { class: 'flag flag--luck flag--' + luck.id, 'data-flag': 'luck', title: '練習の伸び×' + Math.round(luck.growthMult * 100) / 100, text: luck.label }));
    }
    return el('header', { class: 'phud', 'data-school-type': career.school.type }, [
      gradeNode(grade),
      el('div', { class: 'phud__school' }, [
        el('span', { class: 'phud__name', text: career.school.name }),
        el('span', { class: 'phud__type', text: career.school.label }),
      ]),
      roleTag(career),
      el('div', { class: 'phud__row' }, [
        el('div', { class: 'phud__flags' }, flags),
        el('div', { class: 'phud__overall' }, [
          el('span', { class: 'phud__overall-label', text: '総合' }),
          ui.rankBadge(Dopa.view.overallRank(state.player.stats)),
          el('span', { class: 'phud__overall-value', text: String(Dopa.view.statValue(overall)) }),
        ]),
      ]),
    ]);
  }

  // ---- リール ----

  // 超特大以上で得た才（abilityGained / abilityMissed の source: 'homeRun'）を、能力ごとに拾う。
  // 才の識別子は 'talent:<能力>'（docs/api.md 3節）
  function homeRunTalents(events) {
    var out = {};
    (events || []).forEach(function (ev) {
      if (!ev || ev.source !== 'homeRun') return;
      var id = ev.type === 'abilityGained' ? ev.ability && ev.ability.id : ev.type === 'abilityMissed' ? ev.abilityId : null;
      if (!id || id.indexOf('talent:') !== 0) return;
      out[id.slice('talent:'.length)] = { id: id, got: ev.type === 'abilityGained' };
    });
    return out;
  }

  // リールの「今年の成績」（M7、D-062）。指標（小さく）と成績（大きく、！・！！）。止まる前（r なし）は「—」だけ。
  // 成績の単位（km/h・%）と印（！）は少し小さくして、狭い幅（360px）でも1行に収める（見せ方だけ）
  var UNIT_RE = /^([0-9.]+)([a-z/%]+)$/i;
  function reelFace(r, position) {
    if (!r) return el('span', { class: 'reel__face', text: '—' });
    var line = Dopa.view.reelLine(r, position);
    var m = UNIT_RE.exec(line.value);
    var value = el('span', { class: 'reel__value', 'data-nowrap': true }, [
      el('span', { text: m ? m[1] : line.value }),
      m ? el('span', { class: 'reel__unit', text: m[2] }) : null,
      line.mark ? el('span', { class: 'reel__bang', text: line.mark }) : null,
    ]);
    var metric = el('span', { class: 'reel__metric' + (Array.from(line.metric).length > LONG_METRIC ? ' reel__metric--long' : ''), 'data-nowrap': true, text: line.metric });
    return el('span', { class: 'reel__face', title: line.grade }, [metric, value]);
  }
  // 指標の名前がこの文字数を超えたら（バックホーム刺殺など）字詰めを少し詰める
  var LONG_METRIC = 5;

  function reel(key, r, index, talent, position) {
    var outcome = r ? r.outcome : 'idle';
    var marks = [];
    if (r && r.halved) marks.push(el('span', { class: 'reel__mark reel__mark--halved', title: '能力が高いので伸びが半分', text: '半減' }));
    if (r && r.capped) marks.push(el('span', { class: 'reel__mark reel__mark--capped', title: 'モードの上限に届いた', text: '上限' }));
    return el(
      'div',
      {
        class: 'reel reel--' + outcome + (r && isBig(outcome) ? ' reel--big' : ''),
        'data-reel': String(index),
        'data-stat': key,
        'data-outcome': r ? outcome : null,
        'data-grade': r ? String(outcomeIndex(outcome)) : null,
      },
      [
        el('span', { class: 'reel__stat', text: ui.statLabel(key) }),
        ui.outcomeSvg(outcome, 'reel__icon'),
        reelFace(r, position),
        el('span', { class: 'reel__gain' + (r && gainShown(r.gain) === 0 ? ' reel__gain--zero' : '') }, [r ? el('span', { class: 'reel__num', text: fmtGain(r.gain) }) : null].concat(marks)),
        talent ? el('span', { class: 'reel__talent' + (talent.got ? '' : ' reel__talent--missed'), title: Dopa.view.abilityLabel(talent.id), text: '才' }) : null,
      ],
    );
  }

  // 自己テスト（selftest-m7.js）が、全能力×全役の成績を同じ形のリールで描いて幅を測るために使う
  ui.playReel = reel;

  function reels(state, spinEvent, talents) {
    var keys = cfg().player.stats[state.player.kind];
    var byStat = {};
    if (spinEvent) spinEvent.reels.forEach(function (r) { byStat[r.stat] = r; });
    return el(
      'div',
      { class: 'reels reels--' + keys.length },
      keys.map(function (key, i) {
        return reel(key, byStat[key] || null, i, talents[key] || null, state.player.position);
      }),
    );
  }

  // いちばん上の役（spin イベントの役の並びから選ぶ。見せ方のため）
  function bestOutcome(spinEvent) {
    if (!spinEvent || !spinEvent.reels.length) return null;
    var best = spinEvent.reels[0].outcome;
    spinEvent.reels.forEach(function (r) {
      if (outcomeIndex(r.outcome) > outcomeIndex(best)) best = r.outcome;
    });
    return best;
  }

  // どの年のスピンの結果か。ctx.spinGrade（スピンした画面が覚えた学年）があればそれ。
  // なければ、spin のあとに yearStarted があれば前の年、なければいまの年
  function resultTitle(ctx, spinEvent) {
    if (!spinEvent) return null;
    if (ctx.spinGrade) return ctx.spinGrade + 'の結果';
    var list = ctx.events || [];
    var at = list.indexOf(spinEvent);
    for (var i = at + 1; i < list.length; i++) if (list[i] && list[i].type === 'yearStarted') return '前の年の結果';
    var career = ctx.state.career;
    return Dopa.view.gradeLabel(career.stage, career.year) + 'の結果';
  }

  // 上の帯の目立つ当たりのタグ（M7、D-062）。いちばん上の役のリール（同じ役なら左上）の能力名と成績。
  // 形は「パワー ホームラン40本！！」（能力名のあとに空白1つ、指標と成績は続けて、印を付ける。PO の決定）
  ui.reelTagText = function (spinEvent, position, kind) {
    var keys = cfg().player.stats[kind];
    var top = null;
    keys.forEach(function (key) {
      spinEvent.reels.forEach(function (r) {
        if (r.stat === key && (!top || outcomeIndex(r.outcome) > outcomeIndex(top.outcome))) top = r;
      });
    });
    if (!top) return null;
    var line = Dopa.view.reelLine(top, position);
    return ui.statLabel(top.stat) + ' ' + line.metric + line.value + line.mark;
  };

  function caption(ctx, spinEvent, best) {
    if (!spinEvent) {
      return el('div', { class: 'pcap' }, [el('span', { class: 'pcap__title', text: '1タップで1年。能力1つにリール1本' })]);
    }
    var player = ctx.state.player;
    var tags = [];
    if (spinEvent.injured) tags.push(el('span', { class: 'pcap__tag pcap__tag--injured', text: 'ケガで今年は伸びなし' }));
    if (spinEvent.zone) tags.push(el('span', { class: 'pcap__tag pcap__tag--zone', text: 'ゾーン' }));
    if (best && isBig(best)) tags.push(el('span', { class: 'pcap__tag pcap__tag--big pcap__tag--' + best, 'data-grade': String(outcomeIndex(best)), text: ui.reelTagText(spinEvent, player.position, player.kind) }));
    return el('div', { class: 'pcap' + (best && isBig(best) ? ' pcap--big' : '') }, [
      el('span', { class: 'pcap__title', text: resultTitle(ctx, spinEvent) }),
      el('span', { class: 'pcap__tags' }, tags),
      el('span', { class: 'pcap__mult', title: '伸びにかかった倍率', text: '伸び' + fmtMult(spinEvent.mult) }),
    ]);
  }

  // 出来事の文（最大 NEWS_MAX 行。残りは「ほか N件」）。M9：社会人の年の終わりの戦力外の判定（releaseCheck。残ったら「契約更新」）も出す
  var NEWS_TYPES = ['abilityGained', 'abilityMissed', 'abilityLost', 'zone', 'poorLuck', 'tournamentSkipped', 'growthTypeRevealed', 'stageEnded', 'routeDecided', 'releaseCheck'];
  var NEWS_MAX = 2;

  function news(events) {
    var items = [];
    (events || []).forEach(function (ev) {
      if (!ev || NEWS_TYPES.indexOf(ev.type) < 0) return;
      var text = ui.eventText(ev);
      if (!text) return;
      var hot = (ev.type === 'abilityGained' && ev.source === 'homeRun') || (ev.type === 'zone' && ev.status === 'enter') || (ev.type === 'poorLuck' && ev.luck === 'jackpot');
      items.push({ text: text, type: ev.type, hot: hot });
    });
    // 超特大以上の才・ゾーン突入・大当たりを先に
    var ordered = items.filter(function (x) { return x.hot; }).concat(items.filter(function (x) { return !x.hot; }));
    var shown = ordered.slice(0, NEWS_MAX);
    var rest = ordered.length - shown.length;
    return el(
      'ul',
      { class: 'pnews' },
      shown.map(function (x, i) {
        var text = x.text + (rest > 0 && i === shown.length - 1 ? '（ほか' + rest + '件）' : '');
        return el('li', { class: 'pnews__item pnews__item--' + x.type + (x.hot ? ' pnews__item--hot' : ''), text: text });
      }),
    );
  }

  // ---- 能力一覧と特殊能力 ----

  function statList(state, spinEvent) {
    var kind = state.player.kind;
    var keys = cfg().player.stats[kind];
    var velocityKey = cfg().stats.velocityDisplay.stat;
    var byStat = {};
    if (spinEvent) spinEvent.reels.forEach(function (r) { byStat[r.stat] = r; });
    var items = keys.map(function (key) {
      var v = state.player.stats[key];
      var rank = Dopa.view.rank(v);
      var r = byStat[key];
      var up = r && Dopa.view.rank(r.before) !== Dopa.view.rank(r.after);
      var isVelocity = key === velocityKey;
      return el('li', { class: 'pstat' + (isVelocity ? ' pstat--wide' : ''), 'data-stat': key }, [
        el('span', { class: 'pstat__label', text: ui.statLabel(key) }),
        isVelocity ? el('span', { class: 'pstat__kmh', text: Dopa.view.velocityKmh(v) + 'km/h' }) : null,
        up ? el('span', { class: 'pstat__up', text: 'UP' }) : null,
        ui.rankBadge(rank),
        el('span', { class: 'pstat__value', text: String(Dopa.view.statValue(v)) }),
      ]);
    });
    return el('ul', { class: 'pstats pstats--' + keys.length }, items);
  }

  function abilities(state, events) {
    var fresh = {};
    (events || []).forEach(function (ev) {
      if (ev && ev.type === 'abilityGained' && ev.ability) fresh[ev.ability.id] = true;
    });
    var list = state.player.abilities || [];
    var items = list.map(function (a) {
      var kind = Dopa.view.abilityKind(a.id) || 'talent';
      return el('li', { class: 'chip chip--' + kind + (fresh[a.id] ? ' chip--new' : ''), text: Dopa.view.abilityLabel(a.id) });
    });
    if (!items.length) items.push(el('li', { class: 'chip chip--none', text: '特殊能力なし' }));
    return el('ul', { class: 'chips pabil' }, items);
  }

  // タップしたときに行く先（スピンの直後で局面が変わったなら、その画面）
  function nextScreen(ctx) {
    var state = ctx.state;
    if (ctx.fresh) {
      var to = ui.screenFor(state, ctx.events);
      if (to !== 'play') return to;
    }
    return state.phase === 'spin' ? null : ui.screenFor(state, ctx.events);
  }

  var NEXT_LABELS = {
    regular: '年の始めへ',
    tournament: '大会へ',
    school: '進学先選びへ',
    draft: 'ドラフト会議へ',
    result: '結果へ',
  };

  // 見せる出来事のうち、最後の zone イベントの状態（なければ null）
  function zoneStatus(events) {
    var status = null;
    (events || []).forEach(function (ev) {
      if (ev && ev.type === 'zone') status = ev.status;
    });
    return status;
  }

  // 見せる出来事。スピンした直後（ctx.fresh）は、その step の出来事をすべて。
  // それ以外（年の始めの画面から来たときなど）は、最後の yearStarted より後だけにする。
  // 前の年のスピンは年の始めの画面で見せ済みなので、新しい年の帯のまま出し直さない（まだ回していないリールにする）
  function shownEvents(ctx) {
    var list = ctx.events || [];
    if (ctx.fresh) return list;
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].type === 'yearStarted') return list.slice(i + 1);
    }
    return list;
  }

  // 高さがこれ未満の画面では、プレイ画面に縦スクロールを許す（POの暫定の決定。play.css の max-height: 559px と同じ境目）
  var SCROLL_BELOW_QUERY = '(max-height: 559px)';

  ui.registerScreen('play', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player || !state.career) return ui.show('title');
      var events = shownEvents(ctx);
      var spinEvent = ui.findEvent(events, 'spin');
      var best = bestOutcome(spinEvent);
      var talents = homeRunTalents(events);
      var next = nextScreen(ctx);
      var busy = false;

      function tap() {
        if (busy) return;
        if (next) {
          busy = true;
          ui.show(next);
          return;
        }
        if (state.phase !== 'spin') return;
        busy = true;
        var grade = Dopa.view.gradeLabel(state.career.stage, state.career.year);
        // 失敗したら（ui.act が null）この画面に残るので、もう一度押せるように戻す
        if (!ui.act({ type: 'spin' }, { stay: 'play', extra: { fresh: true, spinGrade: grade } })) busy = false;
      }

      var hint = next
        ? el('p', { class: 'play__hint play__hint--next', text: 'タップで' + (NEXT_LABELS[next] || 'つぎへ') })
        : el('p', { class: 'play__hint' }, [el('span', { text: 'タップでスピン' })]);

      var board = el(
        'div',
        {
          class: 'play__board',
          role: 'button',
          tabindex: '0',
          'aria-label': next ? 'つぎへ' : 'スピンする',
          'data-primary': true,
          'data-action': next ? 'next' : 'spin',
          onclick: tap,
          onkeydown: function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              tap();
            }
          },
        },
        [
          el('div', { class: 'play__machine' }, [caption(ctx, spinEvent, best), reels(state, spinEvent, talents)]),
          news(events),
          el('div', { class: 'play__lower' }, [statList(state, spinEvent), abilities(state, events), hint]),
        ],
      );

      var section = el(
        'section',
        {
          class: 'screen play',
          'data-kind': state.player.kind,
          'data-best': best,
          'data-big': best && isBig(best) ? '1' : null,
          'data-zone-years': state.career.zoneYears > 0 ? String(state.career.zoneYears) : null,
          // 見せる出来事のドパゾーンの出入り（enter | continue | end。なければ付けない）。演出（play-fx.js、T-402）が使う
          'data-zone-status': zoneStatus(events),
          'data-luck': state.career.luck,
          'data-fresh': ctx.fresh ? '1' : null,
          'data-allow-scroll': window.matchMedia && window.matchMedia(SCROLL_BELOW_QUERY).matches ? '1' : null,
        },
        [hud(state), board],
      );
      root.appendChild(section);

      // 演出の差し込み口（M4）。スピンした直後だけ。
      // info.signal（AbortSignal の形）が中断されたら、演出は残りをすぐに止めて終わりの見た目にする（早送り・画面を離れる）。
      // info.freeze は見本が演出を途中の時刻で止めて撮るための印（ctx.fxFreeze。play-fx.js）
      if (ctx.fresh && spinEvent && ui.playFx && typeof ui.playFx.onResult === 'function') {
        busy = true;
        var ctl = fxController();
        var waiting = null;
        var settle = function () {
          if (current !== ctl) return;
          current = null;
          busy = false;
          if (ui.screenBusy === waiting) ui.screenBusy = null;
        };
        ctl.settleNow = settle;
        current = ctl;
        try {
          var info = { state: state, events: events, spin: spinEvent, best: best, next: next, signal: ctl.signal, freeze: ctx.fxFreeze || null };
          waiting = Promise.resolve(ui.playFx.onResult(root, info)).then(settle, settle);
          // 自己テストとスクリーンショットは演出が終わってから測る（selftest.js の ui.screenBusy）。途中で止める見本は待たない
          if (current === ctl && !ctx.fxFreeze) ui.screenBusy = waiting;
        } catch (e) {
          settle();
        }
        // 画面を離れるとき（ui.show が呼ぶ）：演出を止めて後片付け
        return function () {
          if (current !== ctl) return;
          ctl.abort();
          settle();
        };
      }
    },
  });

  // ---- 演出の早送りと後片付け ----
  // いま動いている演出（1つだけ）。ui.playFx.skip() で残りをすぐに止め、その場でタップを受け付ける（長押しの早送り T-404、自己テスト）
  var current = null;

  // AbortController があれば使い、なければ同じ形の小さな代わり（signal.aborted と 'abort' の知らせ）
  function fxController() {
    if (typeof AbortController === 'function') return new AbortController();
    var listeners = [];
    var signal = {
      aborted: false,
      addEventListener: function (type, fn) {
        if (type === 'abort') listeners.push(fn);
      },
      removeEventListener: function (type, fn) {
        var i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      },
    };
    return {
      signal: signal,
      abort: function () {
        if (signal.aborted) return;
        signal.aborted = true;
        listeners.slice().forEach(function (fn) { fn({ type: 'abort' }); });
      },
    };
  }

  // 動いている演出を早送りする（残りのリールをすぐ止める）。止めたら true、なければ false。
  // 演出の Promise の解決を待たず、この場でタップを受け付ける状態に戻す
  ui.playFx.skip = function () {
    var ctl = current;
    if (!ctl) return false;
    ctl.abort();
    ctl.settleNow();
    return true;
  };

  // 演出が動いているか
  ui.playFx.running = function () {
    return !!current;
  };

  // ---- 見本（?screen=play&preset=…） ----
  // seed から順に1プレイを自動で進め、条件に合う場面を探す（見本を作るためだけ。規則は持たない）。
  // 見つけた場面の state と、その step の events をそのまま描く

  var SEARCH_SEEDS = 200;
  var STEP_GUARD = 200;

  function seedOf(params) {
    return params.seed === null || params.seed === undefined ? 1 : params.seed;
  }

  // opts: { position: 守備位置を固定, play: autoAction の opts, match(prev, r, action) → true で採用,
  //         score(prev, r, action) → 数（大きいほどよい。seeds 人を見て最大を採る）, seeds }
  function findScene(params, opts) {
    var start = seedOf(params);
    var play = opts.play || { policy: 'smart', mode: 'normal' };
    var best = null;
    var seeds = opts.seeds || SEARCH_SEEDS;
    for (var i = 0; i < seeds; i++) {
      var seed = start + i;
      var state = Dopa.engine.newGame({ seed: seed, now: 0 }).state;
      for (var g = 0; g < STEP_GUARD && state.phase !== 'result'; g++) {
        var action = Dopa.sim.autoAction(state, play);
        if (action.type === 'createPlayer' && opts.position) action.position = opts.position;
        var r = Dopa.engine.step(state, action);
        if (r.state.phase === 'spin' || action.type === 'spin') {
          var scene = { prev: state, r: r, action: action, seed: seed };
          if (opts.score) {
            var s = opts.score(state, r, action);
            if (s !== null && (!best || s > best.score)) {
              best = scene;
              best.score = s;
            }
          } else if (opts.match(state, r, action)) {
            return useScene(scene);
          }
        }
        state = r.state;
      }
    }
    return best ? useScene(best) : null;
  }

  function useScene(scene) {
    ui.game = { state: scene.r.state, events: scene.r.events };
    document.documentElement.setAttribute('data-preset-seed', String(scene.seed));
    if (scene.action.type !== 'spin') return null;
    var c = scene.prev.career;
    return { fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) };
  }

  function spinOf(r) {
    return ui.findEvent(r.events, 'spin');
  }

  function hasOutcome(r, ids) {
    var sp = spinOf(r);
    return !!sp && sp.reels.some(function (x) { return ids.indexOf(x.outcome) >= 0; });
  }

  // 投手（3本+2本）。スピンの直後で、局面はまだ spin のまま
  ui.registerPreset('play', 'pitcher', function (params) {
    return findScene(params, {
      position: 'pitcher',
      match: function (prev, r, a) {
        return a.type === 'spin' && r.state.phase === 'spin' && r.state.career.spin >= 3 && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  });

  // 野手で、スピンの直後（局面は spin のまま）
  ui.registerPreset('play', 'batter', function (params) {
    return findScene(params, {
      position: 'short',
      match: function (prev, r, a) {
        return a.type === 'spin' && r.state.phase === 'spin' && r.state.career.spin >= 4 && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  });

  // 捕手のスピンの直後（肩力のリールが「盗塁阻止率」。M7）
  ui.registerPreset('play', 'catcher', function (params) {
    return findScene(params, {
      position: 'catcher',
      match: function (prev, r, a) {
        return a.type === 'spin' && r.state.phase === 'spin' && r.state.career.spin >= 4 && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  });

  // 投手のスピンで、球速のリールが伸びなし（指標が「最速」）。ほかのリールに大以上（「！」）があるものを選ぶ（M7）
  ui.registerPreset('play', 'velocity-miss', function (params) {
    var key = cfg().stats.velocityDisplay.stat;
    var bang = outcomeIndex(cfg().slot.doubleOrBetterFrom);
    return findScene(params, {
      position: 'pitcher',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || ui.screenFor(r.state, r.events) !== 'play') return false;
        var v = null;
        var big = false;
        sp.reels.forEach(function (x) {
          if (x.stat === key) v = x;
          else if (outcomeIndex(x.outcome) >= bang) big = true;
        });
        return !!v && outcomeIndex(v.outcome) === 0 && big;
      },
    });
  });

  // ドパゾーンの中で回した年（2年目以上が続いている）
  ui.registerPreset('play', 'zone', function (params) {
    return findScene(params, {
      position: 'outfield',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && sp && sp.zone && r.state.phase === 'spin' && r.state.career.zoneYears >= 2;
      },
    });
  });

  // 超特大（以上）が出て「〇〇の才」を得た
  ui.registerPreset('play', 'homerun', function (params) {
    return findScene(params, {
      position: 'first',
      match: function (prev, r, a) {
        return a.type === 'spin' && hasOutcome(r, ['homeRun']) && r.events.some(function (e) { return e.type === 'abilityGained' && e.source === 'homeRun'; });
      },
    });
  });

  // ドパ級
  ui.registerPreset('play', 'grandslam', function (params) {
    return findScene(params, {
      position: 'third',
      match: function (prev, r, a) {
        return a.type === 'spin' && hasOutcome(r, ['grandSlam']);
      },
    });
  });

  // 演出（T-401、play-fx.js）の途中の見た目：超特大以上が3本目以降のリールに出た野手のスピンで、演出の時計を止めて撮る。
  // fx-spin（全部回っている）、fx-partial（左上から半分止まった）、fx-hold（超特大以上のリールを溜めている）、fx-landed（全部止まった）
  var FX_FREEZES = ['spin', 'partial', 'hold', 'landed'];
  var FX_BIG_FROM_REEL = 2;
  FX_FREEZES.forEach(function (name) {
    ui.registerPreset('play', 'fx-' + name, function (params) {
      var extra = findScene(params, {
        position: 'third',
        match: function (prev, r, a) {
          var sp = spinOf(r);
          if (a.type !== 'spin' || !sp || ui.screenFor(r.state, r.events) !== 'play') return false;
          var keys = cfg().player.stats[r.state.player.kind];
          return sp.reels.some(function (x) { return isBig(x.outcome) && keys.indexOf(x.stat) >= FX_BIG_FROM_REEL; });
        },
      });
      if (!extra) return { presetMissing: outcomeLabel(cfg().slot.homeRunOrBetterFrom) + '以上の場面が見つかりませんでした（ふつうの状態を表示）' };
      extra.fxFreeze = name;
      return extra;
    });
  });

  // 光とドパゾーンの演出（T-402、play-fx.js と fx.js）の見本。演出の時計を止めて撮る。
  // fx-flash-homerun / fx-flash-grandslam：いちばん上の役が超特大・ドパ級のリールが3本目以降で止まった直後（画面全体の光）
  // fx-zone-enter / fx-zone-end：スピンのあと次の年にドパゾーンへ入る・ゾーンが終わる場面で、止まりきったあとの帯
  function bigFreeze(params, outcome) {
    var extra = findScene(params, {
      position: 'third',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || ui.screenFor(r.state, r.events) !== 'play' || bestOutcome(sp) !== outcome) return false;
        var keys = cfg().player.stats[r.state.player.kind];
        return sp.reels.some(function (x) { return x.outcome === outcome && keys.indexOf(x.stat) >= FX_BIG_FROM_REEL; });
      },
    });
    if (!extra) return { presetMissing: outcomeLabel(outcome) + 'の場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.fxFreeze = 'flash';
    return extra;
  }

  ui.registerPreset('play', 'fx-flash-homerun', function (params) {
    return bigFreeze(params, cfg().slot.homeRunOrBetterFrom);
  });

  ui.registerPreset('play', 'fx-flash-grandslam', function (params) {
    var list = outcomeList();
    return bigFreeze(params, list[list.length - 1].id);
  });

  ['enter', 'end'].forEach(function (status) {
    ui.registerPreset('play', 'fx-zone-' + status, function (params) {
      var extra = findScene(params, {
        position: 'outfield',
        match: function (prev, r, a) {
          return a.type === 'spin' && !!spinOf(r) && zoneStatus(r.events) === status && ui.screenFor(r.state, r.events) === 'play';
        },
      });
      if (!extra) return { presetMissing: 'ドパゾーンの場面が見つかりませんでした（ふつうの状態を表示）' };
      extra.fxFreeze = 'zone';
      return extra;
    });
  });

  // 能力が高い投手（S ランク、球速 150km/h 以上）。いちばん球速の高い場面を採る
  ui.registerPreset('play', 'high', function (params) {
    var key = cfg().stats.velocityDisplay.stat;
    return findScene(params, {
      position: 'pitcher',
      score: function (prev, r, a) {
        if (a.type !== 'spin' || r.state.phase !== 'spin' || ui.screenFor(r.state, r.events) !== 'play') return null;
        return r.state.player.stats[key];
      },
    });
  });

  // 貧乏校の大当たり年（年の始め。ゾーン突入も重なる）
  ui.registerPreset('play', 'jackpot', function (params) {
    return findScene(params, {
      position: 'second',
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
      match: function (prev, r, a) {
        return r.state.phase === 'spin' && r.state.career.luck === 'jackpot' && r.events.some(function (e) { return e.type === 'poorLuck'; });
      },
    });
  });

  // 貧乏校の外れ年
  ui.registerPreset('play', 'bust', function (params) {
    return findScene(params, {
      position: 'catcher',
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
      match: function (prev, r, a) {
        return r.state.phase === 'spin' && r.state.career.luck === 'bust' && r.events.some(function (e) { return e.type === 'poorLuck'; });
      },
    });
  });

  // スピンで段階が終わる（レギュラーになれず大会に出られなかった最終年。次のタップで進学先かドラフトへ）
  ui.registerPreset('play', 'stageend', function (params) {
    return findScene(params, {
      position: 'short',
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite' } },
      match: function (prev, r, a) {
        return a.type === 'spin' && (r.state.phase === 'school' || r.state.phase === 'draft') && r.events.length >= 4;
      },
    });
  });

  // 大会の年のスピン（次のタップで大会へ）
  ui.registerPreset('play', 'totournament', function (params) {
    return findScene(params, {
      position: 'pitcher',
      match: function (prev, r, a) {
        return a.type === 'spin' && r.state.phase === 'tournament' && r.state.career.stage === 'high';
      },
    });
  });

  // ベンチ入りの年（M9、D-074）のスピンの直後。上の帯に「ベンチ入り」。大会のある年を選ぶ（局面は tournament のまま、
  // state はまだその年なので、帯の立場とスピンした年が合う）。能力のランクが上がった（UP）リールのある場面を優先する
  var ELITE_ALL = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } };
  ui.registerPreset('play', 'bench', function (params) {
    return findScene(params, {
      position: 'catcher',
      seeds: 60,
      play: ELITE_ALL,
      score: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || prev.career.role !== 'bench' || r.state.phase !== 'tournament') return null;
        var up = sp.reels.some(function (x) { return Dopa.view.rank(x.before) !== Dopa.view.rank(x.after); });
        return (up ? 10 : 0) + (r.state.career.stage === 'high' ? 1 : 0);
      },
    });
  });

  // ベンチ外の年（M9）のスピンの直後。次の年もベンチ外のまま（同じ段階）で、上の帯に「ベンチ外」
  ui.registerPreset('play', 'out', function (params) {
    return findScene(params, {
      position: 'second',
      play: ELITE_ALL,
      match: function (prev, r, a) {
        var c = r.state.career;
        return a.type === 'spin' && !!spinOf(r) && r.state.phase === 'spin' && prev.career.role === 'out' && c.role === 'out' && c.stage === prev.career.stage && c.stage !== 'elementary';
      },
    });
  });

  // モードの上限に届いたリール（超接待）
  ui.registerPreset('play', 'capped', function (params) {
    return findScene(params, {
      position: 'pitcher',
      play: { policy: 'smart', mode: 'veryEasy' },
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && sp && sp.reels.some(function (x) { return x.capped; }) && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  });

  // 年の始めの画面（レギュラー発表）から来たところ。前の年のスピンは出さず、まだ回していないリールにする
  ui.registerPreset('play', 'newyear', function (params) {
    var found = findScene(params, {
      position: 'short',
      match: function (prev, r, a) {
        return a.type === 'spin' && r.state.phase === 'spin' && ui.screenFor(r.state, r.events) === 'regular' && r.state.career.stage === 'high';
      },
    });
    return found ? {} : null;
  });

  // いちばん混んだ局面（360×560 でも1画面に収まるかを見る）：社会人（学年が2行）、特殊能力が上限まで、
  // 出来事が2行以上、ドパゾーン3年目と大当たり年の印。実際の1プレイから社会人のスピンの直後を探し、
  // 見本のために、写しの state の特殊能力・ゾーンの年数・その年の運だけを、見た目のいちばん長いものに置き換える
  // （描くだけの見本。エンジンには戻さない）
  var NEWS_COUNT_TYPES = ['abilityGained', 'abilityMissed', 'abilityLost', 'zone', 'poorLuck', 'tournamentSkipped', 'growthTypeRevealed', 'stageEnded', 'routeDecided', 'releaseCheck'];

  function longestAbilityIds(owned, count) {
    var A = cfg().abilities;
    var ids = Object.keys(A.rare).concat(Object.keys(A.minus)).concat(
      Object.keys(A.talent.names).map(function (k) { return 'talent:' + k; }),
    );
    ids = ids.filter(function (id) { return owned.indexOf(id) < 0 && Dopa.view.abilityKind(id); });
    ids.sort(function (a, b) { return Array.from(Dopa.view.abilityLabel(b)).length - Array.from(Dopa.view.abilityLabel(a)).length; });
    return ids.slice(0, count);
  }

  ui.registerPreset('play', 'crowded', function (params) {
    var found = findScene(params, {
      position: 'short',
      seeds: 60,
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
      score: function (prev, r, a) {
        var st = r.state;
        if (a.type !== 'spin' || st.phase !== 'spin' || (st.career.stage !== 'workHigh' && st.career.stage !== 'workUniv')) return null;
        var news = r.events.filter(function (e) { return e && NEWS_COUNT_TYPES.indexOf(e.type) >= 0; }).length;
        return Math.min(news, 3) * 100 + st.player.abilities.length * 10 + (st.career.role === 'regular' ? 0 : 1);
      },
    });
    if (!found || !ui.game) return found;
    var st = JSON.parse(JSON.stringify(ui.game.state));
    var owned = st.player.abilities.map(function (x) { return x.id; });
    longestAbilityIds(owned, cfg().abilities.maxCount - owned.length).forEach(function (id) {
      st.player.abilities.push({ id: id, kind: Dopa.view.abilityKind(id), source: 'start', from: null, stage: null, year: 0 });
    });
    st.career.zoneYears = 3;
    st.career.luck = 'jackpot';
    ui.game = { state: st, events: ui.game.events };
    return found;
  });

  // 社会人（学年の表示が長い）。2年目以降
  ui.registerPreset('play', 'works', function (params) {
    return findScene(params, {
      position: 'pitcher',
      play: { policy: 'smart', mode: 'normal', forcedSchools: { workHigh: 'elite', workUniv: 'elite' } },
      match: function (prev, r, a) {
        var st = r.state;
        return a.type === 'spin' && st.phase === 'spin' && (st.career.stage === 'workHigh' || st.career.stage === 'workUniv') && st.career.year >= 2;
      },
    });
  });
})();

// ---- 自己テスト（?screen=play&selftest） ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function fmtGain(v) {
    return '+' + Math.round(v * 10) / 10;
  }

  // 超特大以上で得た（逃した）才を能力ごとに。{ stat: true(得た) / false(逃した) }
  function talentByStat(events) {
    var out = {};
    (events || []).forEach(function (ev) {
      if (!ev || ev.source !== 'homeRun') return;
      var id = ev.type === 'abilityGained' ? ev.ability && ev.ability.id : ev.type === 'abilityMissed' ? ev.abilityId : null;
      if (id && id.indexOf('talent:') === 0) out[id.slice('talent:'.length)] = ev.type === 'abilityGained';
    });
    return out;
  }

  // リールの並び（M4 の演出が頼る）：[data-reel] の番号が DOM の順で 0,1,2…、その番号の能力が config の能力の並びどおり
  ui.registerSelfTest(
    'プレイのリールの並びが config の能力の順',
    function (ctx) {
      var state = ui.currentContext().state;
      var keys = Dopa.config.player.stats[state.player.kind];
      var nodes = ctx.root.querySelectorAll('.reels > .reel');
      var bad = [];
      if (nodes.length !== keys.length) bad.push('リールが ' + nodes.length + ' 本');
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (n.getAttribute('data-reel') !== String(i)) bad.push(i + '本目の data-reel=' + n.getAttribute('data-reel'));
        if (n.getAttribute('data-stat') !== keys[i]) bad.push(i + '本目が ' + n.getAttribute('data-stat') + '（' + keys[i] + ' のはず）');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : keys.join(',') + ' の順' };
    },
    { screen: 'play' },
  );

  // 描いたものがエンジンの state と spin イベントの値どおりか
  ui.registerSelfTest(
    'プレイの表示がイベントどおり',
    function (ctx) {
      var root = ctx.root;
      var c = ui.currentContext();
      var state = c.state;
      var bad = [];
      var keys = Dopa.config.player.stats[state.player.kind];
      var reels = root.querySelectorAll('.reel[data-reel]');
      if (reels.length !== keys.length) bad.push('リールが ' + reels.length + ' 本（' + keys.length + ' 本のはず）');
      if (state.phase === 'spin' && state.pending && state.pending.reels !== keys.length) bad.push('pending.reels と能力の数が違う');
      var grade = Dopa.view.gradeLabel(state.career.stage, state.career.year);
      var g = root.querySelector('.phud__grade');
      if (!g || g.textContent !== grade) bad.push('学年 ' + (g && g.textContent) + '（' + grade + ' のはず）');
      // 立場（M9、D-074）：[data-role] は state.career.role、文字は roleLabel、[data-regular] は role === 'regular' のとき '1'
      var reg = root.querySelector('.phud__regular');
      var role = state.career.role;
      if (!reg || reg.getAttribute('data-role') !== role || reg.textContent !== Dopa.view.roleLabel(role) || reg.getAttribute('data-regular') !== (role === 'regular' ? '1' : '0')) {
        bad.push('立場の表示 ' + (reg ? reg.getAttribute('data-role') + '「' + reg.textContent + '」' : 'なし') + '（state は ' + role + '）');
      }
      if ((state.career.zoneYears > 0) !== !!root.querySelector('[data-flag="zone"]')) bad.push('ドパゾーンの表示が state と違う');
      if (!!state.career.luck !== !!root.querySelector('[data-flag="luck"]')) bad.push('貧乏校のその年の表示が state と違う');
      // 答えは画面の関数（shownEvents）を使わず、events から直接決める。
      // 年の始めの画面から来たとき（ctx.fresh なし）は、最後の yearStarted より前のスピンを出さない
      var events = c.events || [];
      var lastYear = -1;
      events.forEach(function (e, k) { if (e && e.type === 'yearStarted') lastYear = k; });
      var from = !c.fresh && lastYear >= 0 ? lastYear + 1 : 0;
      var shown = events.slice(from);
      var spin = null;
      for (var k = 0; k < shown.length && !spin; k++) if (shown[k] && shown[k].type === 'spin') spin = shown[k];
      var staleSpin = false;
      for (var s2 = 0; s2 < from; s2++) if (events[s2] && events[s2].type === 'spin') staleSpin = true;
      if (!spin && root.querySelector('.reel[data-outcome]')) {
        bad.push(staleSpin ? '前の年のスピンを出している（まだ回していないはず）' : 'スピンの出来事がないのに役を出している');
      }
      if (!spin && root.querySelector('.pstat__up, .reel__talent')) bad.push('回していないのに UP・才の印がある');
      var talents = talentByStat(shown);
      var marks = { up: 0, talent: 0, capped: 0, halved: 0, zero: 0 };
      if (spin) {
        spin.reels.forEach(function (r) {
          var node = root.querySelector('.reel[data-stat="' + r.stat + '"]');
          if (!node) return bad.push(r.stat + ' のリールがない');
          if (node.getAttribute('data-outcome') !== r.outcome) bad.push(r.stat + ' の役が ' + node.getAttribute('data-outcome'));
          var num = node.querySelector('.reel__num');
          if (!num || num.textContent !== fmtGain(r.gain)) bad.push(r.stat + ' の伸び ' + (num && num.textContent));
          if (!!node.querySelector('.reel__mark--halved') !== !!r.halved) bad.push(r.stat + ' の半減の印');
          if (!!node.querySelector('.reel__mark--capped') !== !!r.capped) bad.push(r.stat + ' の上限の印');
          if (!node.querySelector('.reel__icon svg')) bad.push(r.stat + ' の絵柄がない');
          // 見せた伸びが 0（0.05 未満を含む）ならゼロの色
          var zero = Math.round(r.gain * 10) / 10 === 0;
          if (!!node.querySelector('.reel__gain--zero') !== zero) bad.push(r.stat + ' のゼロの色（伸び ' + r.gain + '）');
          // 才の印：超特大以上でその能力の才を得た（逃した）ときだけ
          var t = node.querySelector('.reel__talent');
          if (!!t !== (r.stat in talents)) bad.push(r.stat + ' の才の印');
          else if (t && t.classList.contains('reel__talent--missed') === talents[r.stat]) bad.push(r.stat + ' の才の印（得た／逃した）');
          // UP の印：スピンの前と後でランクが変わった能力だけ
          var row = root.querySelector('.pstat[data-stat="' + r.stat + '"]');
          var up = Dopa.view.rank(r.before) !== Dopa.view.rank(r.after);
          if (row && !!row.querySelector('.pstat__up') !== up) bad.push(r.stat + ' の UP の印');
          if (up) marks.up++;
          if (t) marks.talent++;
          if (r.capped) marks.capped++;
          if (r.halved) marks.halved++;
          if (zero) marks.zero++;
        });
        if (root.querySelectorAll('.pstat__up').length !== marks.up) bad.push('UP の印の数が ' + root.querySelectorAll('.pstat__up').length);
        if (root.querySelectorAll('.reel__talent').length !== marks.talent) bad.push('才の印の数が ' + root.querySelectorAll('.reel__talent').length);
      }
      var stats = root.querySelectorAll('.pstat');
      if (stats.length !== keys.length) bad.push('能力一覧が ' + stats.length + ' 行');
      keys.forEach(function (key) {
        var row = root.querySelector('.pstat[data-stat="' + key + '"]');
        if (!row) return;
        var v = state.player.stats[key];
        // 回っている間（見本で止めた絵）は、そのリールが止まるまで伸びる前の値（D-046、play-fx.js）
        if (spin && row.getAttribute('data-fx') === 'wait') {
          spin.reels.forEach(function (r) { if (r.stat === key) v = r.before; });
        }
        if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(v))) bad.push(key + ' の数値');
        if (row.querySelector('.rank').textContent !== Dopa.view.rank(v)) bad.push(key + ' のランク');
        if (key === Dopa.config.stats.velocityDisplay.stat && row.querySelector('.pstat__kmh').textContent !== Dopa.view.velocityKmh(v) + 'km/h') bad.push('球速の km/h');
      });
      // 帯の総合（D-049）：回っている（溜めている）リールがあれば伸びる前の総合（spin の r.before）、全部止まったら state の総合
      var spinningNow = !!(spin && root.querySelector('.reel[data-reel][data-fx="spin"], .reel[data-reel][data-fx="hold"]'));
      var ovStats = {};
      Object.keys(state.player.stats).forEach(function (key) { ovStats[key] = state.player.stats[key]; });
      if (spinningNow) spin.reels.forEach(function (r) { ovStats[r.stat] = r.before; });
      var ov = Dopa.view.overall(ovStats);
      var ovBox = root.querySelector('.phud__overall');
      var ovGot = ovBox ? ovBox.querySelector('.rank').textContent + ' ' + ovBox.querySelector('.phud__overall-value').textContent : 'なし';
      var ovWant = Dopa.view.rank(ov) + ' ' + Dopa.view.statValue(ov);
      if (ovGot !== ovWant) bad.push('帯の総合 ' + ovGot + '（' + ovWant + ' のはず' + (spinningNow ? '、回っている間は伸びる前' : '') + '）');
      return {
        ok: bad.length === 0,
        detail: bad.length
          ? bad.slice(0, 5).join(' / ')
          : keys.length + '本のリール' +
            (spin
              ? '（役・伸び・半減・上限・ゼロ・才・UP が spin と一致。UP ' + marks.up + '・才 ' + marks.talent + '・上限 ' + marks.capped + '・半減 ' + marks.halved + '・ゼロ ' + marks.zero + '）'
              : staleSpin ? '（前の年のスピンは出さず、まだ回していない）' : '（まだ回していない）') +
            '、能力' + keys.length + '行、帯は state と一致（立場 ' + state.career.role + '、総合 ' + ovWant + (spinningNow ? '、回っている間は伸びる前' : '') + '）',
      };
    },
    { screen: 'play' },
  );

  // 企画書「画面下半分のどこをタップしてもスピン」：下半分の格子の点が、すべてタップ領域に当たる
  var XS = [0.06, 0.5, 0.94];
  var YS = [0.52, 0.66, 0.8, 0.94];
  ui.registerSelfTest(
    '画面の下半分はどこでもタップできる',
    function (ctx) {
      var app = ctx.root.getBoundingClientRect();
      var h = window.innerHeight;
      var bad = [];
      var n = 0;
      XS.forEach(function (fx) {
        YS.forEach(function (fy) {
          var x = app.left + app.width * fx;
          var y = h * fy;
          var hit = document.elementFromPoint(x, y);
          n++;
          if (!hit || !hit.closest('.play__board[role="button"]')) bad.push(Math.round(x) + ',' + Math.round(y) + ' → ' + (hit ? hit.className || hit.tagName : 'なし'));
        });
      });
      var board = ctx.root.querySelector('.play__board');
      var action = board && board.getAttribute('data-action');
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 4).join(' / ') : n + '点すべて当たる（' + action + '）' };
    },
    { screen: 'play' },
  );
})();
