// プレイ（T-204）。上に学年・所属・レギュラー・ドパゾーン・貧乏校のその年、中央にリール
// （野手 3本×2段、投手 3本+2本）、下に能力一覧と特殊能力、いちばん下にスピンのボタン（.play__spin）。
//
// 規則は持たない。役・伸び・半減・上限・才の獲得は、エンジンの spin・abilityGained などのイベントの値を描くだけ。
// スピンしたら局面が変わってもこの画面に残り（ui.act の stay）、止まった結果を見せる。次の押下で
// その局面の画面（レギュラー発表・大会・進学先・ドラフト）へ進む。
//
// M9 の U1・U3（D-080・D-081・D-082 (4)、docs/api.md 13節「テストプレイの反映」）：
// - スピンはスピンのボタンの上で押した瞬間（pointerdown）に始まる。ボタンには touch-action: none を付け、
//   ボタンの外（帯・リール・能力一覧）はふつうにスクロールできる（プレイ画面全体には付けない）
// - 押している間は早送り（長押しの早送り hold.js と同じ口 ui.playFx.skip）。全リールが止まっても押し続けていれば、
//   少し間を置いて次の年のスピンを続けて始める（.play[data-auto="1"]）。止まる所：次の画面がある年（年の始めの発表・
//   進学先選び・ドラフト・結果）と、節目（milestone・growthTypeRevealed・stageEnded・gameEnded のある年）。
//   離したら、続けて回している年のリールはその場で止め（早送り）、そこで止まる。結果を先に見せない（D-046・D-049）ことは変えない
// - キーボード（Enter・Space）と click（自己テストの selftestPlay）はボタンの click で動く（押しっぱなしはしない）
//
// M11 の V2（T-1107、D-107 (4)、docs/api.md 13節）：大会の「大会へ」の1タップをなくす
// - 大会のある年は、スピンの演出が終わって結果を読む間（AUTO.dwellMs）を置いたら、タップを挟まずに
//   playTournament を送って大会の演出に入る（間にボタンを置かない）。タップが要るのは大会の結果の「つぎの年へ」だけ
//   （結果は必ず1回見せる。タップ0にはしない）
// - 押しっぱなしの連続は大会を越える（大会の画面が ui.playAuto.afterTournament を呼ぶ。tournament.js）。
//   止まるのは進学先選び・ドラフト・節目・ゲームの終わりと、年の初めの発表（M9 のまま）
// - 勝ち上がった年（いちばん下の段より上）は、次の年のプレイ画面の出来事に1行残す（lastTourEvent・lastTourItem）。
//   回す前の画面だけでなく、回したあとの画面にも1年だけ持ち越す（ctx.lastTour）。押しっぱなしで流していると
//   回す前の画面は一瞬で消えるので、持ち越した行がその年の結果といっしょに目に入る（見本は play:aftertour）
// - 自分で遊んでいるときだけ自動で進む（ctx.played）。見本（?preset=）と仮の状態は今までどおり「大会へ」のボタンを出す
// - 大会へ入る待ち（later の 'tour'）は、指を離しても消さない（消すとその年だけタップが戻ってしまう。release）
//
// 演出（M4：T-401〜T-404）の差し込み口：ui.playFx.onResult(root, info) を入れると、スピンした直後の描画のあとに呼ぶ。
// Promise を返せば、終わるまで押下を受け付けない（その間は ui.screenBusy にも置き、自己テストは終わってから測る）。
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

  // 帯に出す年（M9 の U10、T-919）：スピンの結果を見せている間は spin イベントの年（stage・year・role。スピンした年）。
  // state はもう次の年のことがあるので、次の年の値は年の初めの発表のあと（発表がなければ次のスピンを始めたとき）に出す
  function hudYear(state, spinEvent) {
    var c = state.career;
    if (spinEvent && typeof spinEvent.stage === 'string' && typeof spinEvent.year === 'number') {
      return { stage: spinEvent.stage, year: spinEvent.year, role: typeof spinEvent.role === 'string' ? spinEvent.role : ui.roleOf(c) };
    }
    return { stage: c.stage, year: c.year, role: ui.roleOf(c) };
  }

  // 学年。短い形（gradeShortLabel。社会人は「社1」。U11）。長い形は読み上げに。
  // 短い形が長いとき（config を変えたときなど）は、数字の前で2行に分ける（見せ方だけ）
  function gradeNode(y) {
    var grade = Dopa.view.gradeShortLabel(y.stage, y.year);
    var full = Dopa.view.gradeLabel(y.stage, y.year);
    var m = Array.from(grade).length > 3 ? /^(\D+)(\d.*)$/.exec(grade) : null;
    if (!m) return el('div', { class: 'phud__grade', 'aria-label': full, text: grade });
    return el('div', { class: 'phud__grade phud__grade--long', 'aria-label': full }, [el('span', { text: m[1] }), el('span', { text: m[2] })]);
  }

  // 立場の札（M9、D-074）。[data-regular] は role === 'regular' のとき '1'（M8 までの目印を残す）、[data-role] に立場、文字は roleLabel。
  // 出す立場は hudYear の role（U10）
  function roleTag(role) {
    var mod = role === 'regular' ? ' phud__regular--on' : role === 'bench' ? ' phud__regular--bench' : ' phud__regular--out';
    return el('span', {
      class: 'phud__regular' + mod,
      'data-regular': role === 'regular' ? '1' : '0',
      'data-role': role,
      text: Dopa.view.roleLabel(role),
    });
  }

  // スカウトの注目度と大学進学の目安（M9 の U9）。Dopa.engine.scoutOutlook の値を出すだけ（高校・大学・社会人の年。
  // 中学まで・結果のあとは null で、行は隠す）。目安であることを「今の力で」と書く。
  // 回っている間は伸びる前の能力の state で描き、止まったら伸びたあとに替える（play-fx.js の syncOverall。D-046・D-049）
  function outlookOf(state) {
    try {
      return Dopa.engine.scoutOutlook(state);
    } catch (e) {
      return null;
    }
  }

  function scoutRow(state) {
    var o = state ? outlookOf(state) : null;
    if (!o) return el('div', { class: 'phud__scout', hidden: true });
    var kids = [
      el('span', { class: 'phud__lead', 'data-nowrap': true, text: '今の力で' }),
      el('span', { class: 'phud__outlook', 'data-level': o.level, 'data-nowrap': true, 'aria-label': '今の力でのスカウトの注目度：' + o.label + '（目安）' }, [
        el('span', { class: 'phud__outlook-key', text: 'スカウト' }),
        el('span', { class: 'phud__outlook-val', text: o.label }),
      ]),
    ];
    if (o.university) {
      var u = o.university;
      kids.push(
        el('span', {
          class: 'phud__univ',
          'data-reached': u.reached ? '1' : '0',
          'data-nowrap': true,
          'aria-label': '大学進学の目安 総合' + u.threshold + '以上：' + (u.reached ? '届いている' : 'まだ届いていない'),
        }, [el('span', { text: '大学 総合' + u.threshold }), el('span', { class: 'phud__univ-mark', text: u.reached ? '○' : '×' })]),
      );
    }
    return el('div', { class: 'phud__scout', 'data-level': o.level }, kids);
  }

  // V8（M11、T-1110。docs/api.md 13節）：高卒での指名が遠い年（注目度が圏外）に、
  // 「大学で伸ばす道がある」ことを前向きに1行出す（出来事の行に出す。下の news の tail）。
  // 新しい計算はしない（Dopa.engine.scoutOutlook の university を言い換えるだけ。
  // university があるのは高校の間だけなので、高校の年にしか出ない）。
  // 上の帯に足さないのは、プレイ中はスクロールなしで1画面に収める約束が先で、
  // 帯に1行足すと背の低い画面（高さ640以下）でリールの中身がはみ出すため（T-1110 で実測して決めた）
  function univPathItem(state) {
    var o = state ? outlookOf(state) : null;
    if (!o || !o.university || o.level !== 'none') return null;
    var u = o.university;
    return {
      text: u.reached ? '大学で伸ばす道が開けている（総合' + u.threshold + 'に届いた）' : '大学で伸ばす道がある（総合' + u.threshold + 'で開ける）',
      type: 'path',
      hot: false,
    };
  }

  // 伸びる前の state（スピンしたリールの能力を r.before にした写し。見せ方のためだけで、エンジンには戻さない）
  function beforeState(state, spinEvent) {
    if (!spinEvent || !spinEvent.reels) return state;
    var stats = {};
    Object.keys(state.player.stats).forEach(function (k) { stats[k] = state.player.stats[k]; });
    spinEvent.reels.forEach(function (r) { if (typeof r.before === 'number') stats[r.stat] = r.before; });
    var player = Object.assign({}, state.player, { stats: stats });
    return Object.assign({}, state, { player: player });
  }

  // ゾーンの札（W5：ゾーン中はいつも「ドパゾーン N年目」。年数で色を上げる）
  function zoneFlag(years) {
    return el('span', { class: 'flag flag--zone', 'data-flag': 'zone', 'data-years': String(years), text: 'ドパゾーン ' + years + '年目' });
  }

  // M12（Z1、T-1202）：上の帯のゾーンと無名校の年の札。zoneYears（0 はゾーン外）と luck（貧乏校の年の運の id か null）を描くだけ
  function zoneFlags(zoneYears, luckId) {
    var flags = [];
    if (zoneYears > 0) flags.push(zoneFlag(zoneYears));
    var luck = luckId ? poorLuckDef(luckId) : null;
    if (luck) {
      flags.push(el('span', { class: 'flag flag--luck flag--' + luck.id, 'data-flag': 'luck', title: '練習の伸び×' + Math.round(luck.growthMult * 100) / 100, text: luck.label }));
    }
    return flags;
  }

  // Z1：スピンの結果を見せている間（ctx.fresh）の札と台の光の値。spin イベントの zoneYears と multInfo.poorLuck（スピンした年）。
  // 古い events（zoneYears のない spin）とスピンのない描き直しは null（state の値で描く）
  function spinZoneOf(spinEvent, fresh) {
    if (!fresh || !spinEvent || typeof spinEvent.zoneYears !== 'number') return null;
    var info = spinEvent.multInfo || {};
    return { zoneYears: spinEvent.zoneYears, luck: info.poorLuck || null };
  }

  // Z1：ゾーンの演出が結果を出す時刻（演出のない年は止まりきったとき）に、札と台の光を state（次の年）の値へ切り替える
  // （play-fx.js の revealZone が呼ぶ）。
  // スピンした年の値で描いていない（.play[data-zone-hud="spin"] がない）なら何もしない。切り替えたら true
  function showNext(section, state) {
    if (!section || section.getAttribute('data-zone-hud') !== 'spin' || !state || !state.career) return false;
    var c = state.career;
    var box = section.querySelector('.phud__flags');
    if (box) {
      // 立場の札（同じ箱の先頭）は残し、ゾーンと無名校の年の札だけを入れ替える
      Array.prototype.slice.call(box.querySelectorAll('[data-flag="zone"], [data-flag="luck"]')).forEach(function (n) { n.remove(); });
      zoneFlags(c.zoneYears, c.luck).forEach(function (n) { box.appendChild(n); });
    }
    if (c.zoneYears > 0) section.setAttribute('data-zone-years', String(c.zoneYears));
    else section.removeAttribute('data-zone-years');
    if (c.luck) section.setAttribute('data-luck', c.luck);
    else section.removeAttribute('data-luck');
    section.removeAttribute('data-zone-hud');
    return true;
  }

  // 演出（play-fx.js）と自己テストが使う
  ui.playHud = { year: hudYear, scoutRow: scoutRow, outlookOf: outlookOf, beforeState: beforeState, zoneFlag: zoneFlag, spinZoneOf: spinZoneOf, showNext: showNext, news: news };

  function hud(state, spinEvent, spinZone) {
    var career = state.career;
    var y = hudYear(state, spinEvent);
    var overall = Dopa.view.overall(state.player.stats);
    var flags = spinZone ? zoneFlags(spinZone.zoneYears, spinZone.luck) : zoneFlags(career.zoneYears, career.luck);
    return el('header', { class: 'phud', 'data-school-type': career.school.type, 'data-stage': y.stage, 'data-year': String(y.year) }, [
      gradeNode(y),
      el('div', { class: 'phud__school' }, [
        el('span', { class: 'phud__name', text: career.school.name }),
        // 学校の種類（schoolTypeLabel。U11）と守備位置。2行目にまとめて帯を低くする（T-919）
        el('span', { class: 'phud__sub' }, [
          el('span', { class: 'phud__type', text: Dopa.view.schoolTypeLabel(career.school.type, career.stage) }),
          el('span', { class: 'phud__pos', 'data-nowrap': true, text: ui.positionLabel(state.player.position) }),
        ]),
      ]),
      // W2（M13）：音のオン・オフは帯の1行目の右端（リールとスピンのボタンから離れた所）。
      // 所属の幅を残すため、立場の札は2行目の左（ゾーン・貧乏校の札の前）に置く
      ui.sound.toggleButton(),
      el('div', { class: 'phud__row' }, [
        el('div', { class: 'phud__flags' }, [roleTag(y.role)].concat(flags)),
        el('div', { class: 'phud__overall' }, [
          el('span', { class: 'phud__overall-label', text: '総合' }),
          ui.rankBadge(Dopa.view.overallRank(state.player.stats)),
          el('span', { class: 'phud__overall-value', text: String(Dopa.view.statValue(overall)) }),
        ]),
      ]),
      scoutRow(state),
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
  // M9 の U7：その年の立場（spin イベントの role）を渡す。ベンチ外の年は「練習 ＜格＞」（試合の成績を出さない）
  // M10（T-1004）：段階（spin イベントの stage）も渡し、数を数える指標は段階ごとの物差しで出す（数はエンジンが決める）
  // M11（T-1109。V4・V5・V6）：ランクずらし・段階ごとの球速・公式戦に出られない年の「練習」・ベンチ入りの年の半分は
  // すべて Dopa.view.reelLine の中で決まる。画面は role（ui.reelRole）と stage を渡して、返り値をそのまま描くだけ
  function reelFace(r, position, role, stage) {
    if (!r) return el('span', { class: 'reel__face', text: '—' });
    var line = Dopa.view.reelLine(r, position, role || null, stage || null);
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

  // 「半減」「上限」の札（M9 の U4）：札のあるリールは押せる（role="button"、[data-note]="halved capped" の形）。
  // 押すと Dopa.view.gainNote の文を出す（札は小さいので、リール全体を押せる所にする。回っている間は出さない）
  // M14（X4・X5）：上限の数は能力ごと（cap = Dopa.engine.statCapOf。突破した能力は120、ほかは100）。札の data-cap とリールの data-cap に置く
  function reel(key, r, index, talent, position, role, stage, cap) {
    var outcome = r ? r.outcome : 'idle';
    var marks = [];
    var notes = [];
    if (r && r.halved) {
      notes.push('halved');
      marks.push(el('span', { class: 'reel__mark reel__mark--halved', 'data-note': 'halved', text: '半減' }));
    }
    if (r && r.capped) {
      notes.push('capped');
      marks.push(el('span', { class: 'reel__mark reel__mark--capped', 'data-note': 'capped', 'data-cap': cap ? String(cap) : null, text: '上限' }));
    }
    return el(
      'div',
      {
        class: 'reel reel--' + outcome + (r && isBig(outcome) ? ' reel--big' : '') + (notes.length ? ' reel--note' : ''),
        'data-reel': String(index),
        'data-stat': key,
        'data-outcome': r ? outcome : null,
        'data-grade': r ? String(outcomeIndex(outcome)) : null,
        'data-note': notes.length ? notes.join(' ') : null,
        'data-cap': notes.length && cap ? String(cap) : null,
        role: notes.length ? 'button' : null,
        tabindex: notes.length ? '0' : null,
        'aria-label': notes.length ? ui.statLabel(key) + 'の「' + marks.map(function (m) { return m.textContent; }).join('」「') + '」の意味を見る' : null,
      },
      [
        el('span', { class: 'reel__stat', text: ui.statLabel(key) }),
        ui.outcomeSvg(outcome, 'reel__icon'),
        reelFace(r, position, role, stage),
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
        return reel(key, byStat[key] || null, i, talents[key] || null, state.player.position, ui.reelRole(spinEvent), spinEvent ? spinEvent.stage : null, Dopa.engine.statCapOf(state.player, key, state.mode));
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
  // 形は「パワー ホームラン20本！！」（高校の超特大。能力名のあとに空白1つ、指標と成績は続けて、印を付ける。PO の決定）。
  // 数は段階ごとの物差し（M10、spin イベントの stage）。M11（V6）：公式戦に出られない年はリールと同じ「練習 ＜格＞」
  ui.reelTagText = function (spinEvent, position, kind) {
    var keys = cfg().player.stats[kind];
    var top = null;
    keys.forEach(function (key) {
      spinEvent.reels.forEach(function (r) {
        if (r.stat === key && (!top || outcomeIndex(r.outcome) > outcomeIndex(top.outcome))) top = r;
      });
    });
    if (!top) return null;
    var line = Dopa.view.reelLine(top, position, ui.reelRole(spinEvent), spinEvent.stage || null);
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
      // M9 の U4：押すと倍率の内訳（growthBreakdown）を出す。見た目は小さな札で、押せる所は 44px（play.css）
      el('button', { class: 'pcap__mult', type: 'button', 'data-breakdown': true, 'aria-label': '伸びの倍率 ' + fmtMult(spinEvent.mult) + ' の内訳を見る' }, [
        el('span', { class: 'pcap__mult-pill', 'data-nowrap': true }, [el('span', { text: '伸び' + fmtMult(spinEvent.mult) }), el('span', { class: 'pcap__mult-i', 'aria-hidden': 'true', text: '?' })]),
      ]),
    ]);
  }

  // ---- 説明の札（M9 の U4。tip.js） ----

  // 倍率の内訳（Dopa.view.growthBreakdown の行）。成長型がまだ分かっていない年の成長型の行（hidden）は倍率を「？」にし、
  // 文と注（伸び悩みの数）を出さない（D-084 (1)）。ゾーンの行は倍率ではない（mult が null）ので文だけ
  function breakdownBody(spinEvent) {
    var b = Dopa.view.growthBreakdown(spinEvent);
    // 「？」の注は、成長型を伏せている年（hidden の行がある年）だけ出す
    var anyHidden = b.rows.some(function (row) {
      return row.hidden;
    });
    var rows = b.rows.map(function (row) {
      var multText = row.hidden ? '？' : typeof row.mult === 'number' ? row.text : null;
      return el('li', { class: 'breakdown__row' + (row.hidden ? ' breakdown__row--hidden' : ''), 'data-row': row.id, 'data-hidden': row.hidden ? '1' : null }, [
        el('span', { class: 'breakdown__label', text: row.label }),
        multText !== null ? el('span', { class: 'breakdown__mult', 'data-nowrap': true, text: multText }) : null,
        !row.hidden && (row.note || (typeof row.mult !== 'number' && row.text)) ? el('span', { class: 'breakdown__note', text: row.note || row.text }) : null,
      ]);
    });
    return [
      el('ul', { class: 'breakdown', 'data-mult': String(b.mult) }, rows.concat([
        el('li', { class: 'breakdown__row breakdown__row--total', 'data-total': true }, [
          el('span', { class: 'breakdown__label', text: '合わせて' }),
          el('span', { class: 'breakdown__mult', 'data-nowrap': true, text: fmtMult(b.mult) }),
        ]),
      ])),
      el('p', { class: 'tip__text', text: '役の伸びに、この倍率をかけた分だけ能力が伸びる' + (anyHidden ? '。成長型の「？」は判明するまでわからない' : '') }),
    ];
  }

  function openBreakdown(spinEvent, from) {
    return ui.tip.open({ kind: 'breakdown', title: '伸びの倍率の内訳', body: breakdownBody(spinEvent), from: from });
  }

  // 「半減」「上限」の意味（Dopa.view.gainNote）
  function openNote(kinds, mode, from, cap) {
    var names = { halved: '半減', capped: '上限' };
    var body = el(
      'ul',
      { class: 'tip-notes' },
      kinds.map(function (k) {
        return el('li', { class: 'tip-note', 'data-note': k }, [
          el('span', { class: 'reel__mark reel__mark--' + k, 'data-nowrap': true, text: names[k] || k }),
          el('span', { class: 'tip-note__text', text: Dopa.view.gainNote(k, mode, cap) }),
        ]);
      }),
    );
    return ui.tip.open({ kind: 'note', title: '伸びの札の意味', body: body, from: from });
  }

  // 出来事の文（最大 NEWS_MAX 行。残りは「ほか N件」）。M9：社会人の年の終わりの戦力外の判定（releaseCheck。残ったら「契約更新」）も出す
  var NEWS_TYPES = ['abilityGained', 'abilityMissed', 'abilityLost', 'zone', 'poorLuck', 'tournamentSkipped', 'growthTypeRevealed', 'stageEnded', 'routeDecided', 'releaseCheck'];
  var NEWS_MAX = 2;
  // 背の低い画面（高さ 600 以下。play.css の max-height: 600px と同じ境目）では1行にする（リールの高さを残す。T-919）
  var NEWS_SHORT_QUERY = '(max-height: 600px)';
  function newsMax() {
    return window.matchMedia && window.matchMedia(NEWS_SHORT_QUERY).matches ? 1 : NEWS_MAX;
  }

  // V2（T-1107）：前の年の大会で勝ち上がっていたら、その結果を1行残す（いちばん下の段の年は出さない）。
  // 押しっぱなしで大会を越えて連続させているときでも、勝ち上がった年を見逃さないため。
  // どの大会を残すか：
  // - 大会の直後のプレイ画面（まだ回していない年）は、前の step の events にある tournament（この年の出来事ではないので
  //   shownEvents が外している＝ shown に入っていないもの）
  // - その年を回したあとの画面（ctx.fresh。events はスピンの step だけなので tournament がない）は、回す前の画面から
  //   持ち越したもの（ctx.lastTour）。押しっぱなしで流していると回す前の画面は一瞬で消えるので、ここで初めて目に入る
  // 持ち越しは1年だけ（ctx.fresh の画面からスピンするときは渡さない）
  function lastTourEvent(ctx, shown) {
    if (ctx.lastTour) return ctx.lastTour;
    var ev = ui.findEvent(ctx.events, 'tournament');
    if (!ev || !ev.tier || shown.indexOf(ev) >= 0) return null;
    return ev;
  }

  // その大会の1行（文は tournament イベントの値を ui.tierLabel などで描くだけ。規則は持たない）
  function lastTourItem(ev) {
    if (!ev) return null;
    var top = ev.tier === cfg().tournament.tiers.length - 1;
    return {
      text: Dopa.view.gradeLabel(ev.stage, ev.year) + 'の大会：' + ui.tierLabel(ev.tier, ev.stage),
      type: 'tournament',
      hot: top || !!ev.upset,
    };
  }

  // M12（Z2・Z3）：ゾーンの行は zone イベントごとではなく、ui.playFx.zoneNotice の知らせ1つ（再突入は1行にまとめる）。
  // ゾーンの行は「ほか N件」に入れない（表示する行に必ず残し、足りなければほかの行を押し出す）。max は自己テストが渡す
  function news(events, extra, tail, maxRows) {
    var items = [];
    var zoneItem = null;
    var notice = ui.playFx.zoneNotice(events);
    (events || []).forEach(function (ev) {
      if (!ev || NEWS_TYPES.indexOf(ev.type) < 0) return;
      if (ev.type === 'zone') {
        if (zoneItem || !notice) return;
        // 知らせの行は、最初の zone イベントの位置に1つだけ置く
        zoneItem = { text: ui.playFx.zoneText(notice), type: 'zone', hot: notice.status === 'enter' || notice.status === 'reenter', keep: true };
        items.push(zoneItem);
        return;
      }
      var text = ui.eventText(ev);
      if (!text) return;
      var hot = (ev.type === 'abilityGained' && ev.source === 'homeRun') || (ev.type === 'poorLuck' && ev.luck === 'jackpot');
      items.push({ text: text, type: ev.type, hot: hot });
    });
    // V2（T-1107）：前の年の大会の1行（extra）は、同じ強さの行より先に出す（1行しか入らない背の低い画面でも
    // 残りやすくする。超特大以上の才・ゾーン突入・大当たりには譲る）
    if (extra) items.unshift(extra);
    // 超特大以上の才・ゾーン突入・大当たりを先に
    var ordered = items.filter(function (x) { return x.hot; }).concat(items.filter(function (x) { return !x.hot; }));
    var max = maxRows || newsMax();
    // ゾーンの行が入りきらない位置なら、入る最後の位置へ移す（ほかの行を「ほか N件」へ押し出す）
    var zi = zoneItem ? ordered.indexOf(zoneItem) : -1;
    if (zi >= max) {
      ordered.splice(zi, 1);
      ordered.splice(max - 1, 0, zoneItem);
    }
    var rest = Math.max(0, ordered.length - max);
    // V8（M11、T-1110）：「大学で伸ばす道」の1行（tail）は、その年の出来事を1つも押しのけないときだけ出す
    // （行の数も画面の高さも増やさない。出来事が多い年は出さない）
    if (tail && ordered.length < max) ordered = ordered.concat([tail]);
    var shown = ordered.slice(0, max);
    return el(
      'ul',
      { class: 'pnews' },
      shown.map(function (x, i) {
        var text = x.text + (rest > 0 && i === shown.length - 1 ? '（ほか' + rest + '件）' : '');
        return el('li', { class: 'pnews__item pnews__item--' + x.type + (x.hot ? ' pnews__item--hot' : ''), 'data-zone-status': x === zoneItem ? notice.status : null, text: text });
      }),
    );
  }

  // ---- 能力一覧と特殊能力 ----

  function statList(state, spinEvent) {
    var kind = state.player.kind;
    var keys = cfg().player.stats[kind];
    var velocityKey = ui.velocityStat();
    // M11（V5）：球速の km/h は段階ごとの式。スピンの結果を見せている間はその年の段階（上の帯の学年と同じ決め方）
    var stage = ui.velocityStage(state, spinEvent);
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
        isVelocity ? el('span', { class: 'pstat__kmh', text: Dopa.view.velocityKmh(v, stage) + 'km/h' }) : null,
        up ? el('span', { class: 'pstat__up', text: 'UP' }) : null,
        ui.rankBadge(rank),
        el('span', { class: 'pstat__value', text: String(Dopa.view.statValue(v)) }),
      ]);
    });
    return el('ul', { class: 'pstats pstats--' + keys.length }, items);
  }

  // 特殊能力の札（M9 の U5：押すと効果の説明。parts.js の abilityChips と tip.js）
  function abilities(state, events) {
    var fresh = {};
    (events || []).forEach(function (ev) {
      if (ev && ev.type === 'abilityGained' && ev.ability) fresh[ev.ability.id] = true;
    });
    return ui.abilityChips(state.player.abilities || [], { className: 'pabil', fresh: fresh, emptyText: '特殊能力なし' });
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

  // 大会へ入るのを待っている間の主ボタンの文字（V2。押すと待たずに進む。画面の演出 beats.js と同じ）
  var SKIP_LABEL = '早送り';

  // スピンのあとの主ボタンの文字（次の画面）。tournament は見本と仮の状態だけ（V2：遊んでいるときは自動で入る）
  var NEXT_LABELS = {
    regular: '年の始めへ',
    tournament: '大会へ',
    school: '進学先選びへ',
    draft: 'ドラフト会議へ',
    result: '結果へ',
  };

  // 見せる出来事のゾーンの知らせの状態（enter | reenter | continue | end。なければ null。M12：ui.playFx.zoneNotice）
  function zoneStatus(events) {
    var n = ui.playFx.zoneNotice(events);
    return n ? n.status : null;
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

  // ---- 押しっぱなし（U3、D-082 (4)）と、大会へ自動で進む（V2、T-1107） ----
  // 見た目の時間（ミリ秒）。dwell：全リールが止まってから次の年を回し始めるまで（結果を読む間。動きを減らす設定は reduceDwell）。
  // 大会の年は、スピンの結果を読む間と、大会の結果を読む間にも同じ dwell を使う。
  // skip：続けて回した年のリールを早送りするまで（回っている絵を少し見せる）。tourSkip・tourWinSkip：押しっぱなしのとき、
  // 大会の勝ち上がりの演出を早送りするまで（勝ち上がった年は長めに見せる。いちばん上の段と下剋上は早送りしない）。
  // swallow：スピンを始めた押下を離したあとの click を捨てる間
  // zoneWaitMax：ゾーンの演出を待つ長さの上限（M12。null なら演出の長さそのまま。自己テストが短くして試す口）
  var AUTO = { dwellMs: 700, reduceDwellMs: 450, skipMs: 300, tourSkipMs: 300, tourWinSkipMs: 1000, swallowMs: 400, zoneWaitMax: null };
  // 続けて回すのを止める出来事（企画書：節目で止まる）
  var AUTO_STOP_EVENTS = ['milestone', 'growthTypeRevealed', 'stageEnded', 'gameEnded'];
  // いまスピンのボタンを押している指（1本だけ）。{ id, acted（この押下でスピンを始めた）, auto（続けて回した年の数） }
  var press = null;
  var swallowUntil = 0;
  var autoTimer = null;
  var autoPending = null;
  // いま待っている仕事の種類。'tour'：大会へ入る（指を離しても続ける。押さなくても進むのが V2）。
  // 'spin'：押しっぱなしの続き（指を離したらやめる）
  var autoKind = null;
  var autoSkipTimer = null;
  // いまのプレイ画面で、押しっぱなしのまま大会から戻ってきた年を回す口（大会の画面から呼ばれる。render が入れ替える）
  var autoResume = null;
  // M12（Z2）：いまのプレイ画面に入ったときに出したゾーンの演出の長さ（ミリ秒。出していなければ0。render が入れ替える）
  var entryBannerMs = 0;

  function now() {
    return Date.now();
  }

  // M12（Z2）：ゾーンの演出を待つ長さ（演出の長さ。自己テストは AUTO.zoneWaitMax で短くする）
  function zoneWait(ms) {
    var max = AUTO.zoneWaitMax;
    return typeof max === 'number' ? Math.min(ms, max) : ms;
  }

  function clearAutoTimers() {
    if (autoTimer) clearTimeout(autoTimer);
    if (autoSkipTimer) clearTimeout(autoSkipTimer);
    autoTimer = autoSkipTimer = autoPending = autoKind = null;
  }

  // 結果を読む間（動きを減らす設定では短く）
  function dwell() {
    return ui.fx && ui.fx.reduced && ui.fx.reduced() ? AUTO.reduceDwellMs : AUTO.dwellMs;
  }

  // 少し間を置いてから fn を行う（待っている間に押下・画面の移動があれば、呼ぶ側が見張る）。
  // kind は 'tour'（大会へ入る）か 'spin'（押しっぱなしの続き）。指を離したときの扱いが違う（release）。
  // ui.playAuto.flush() で、待ち時間を飛ばしてその場で行える（自己テストと eval。本物の操作の順番は変えない）
  function later(kind, fn, ms) {
    clearAutoTimers();
    autoPending = fn;
    autoKind = kind;
    autoTimer = setTimeout(function () {
      autoTimer = autoPending = autoKind = null;
      fn();
    }, ms);
  }

  // 指を離した（取り消された）：続けて回すのをやめる。続けて回している年が回っていれば、その場で止める（早送り）
  function release(e) {
    if (!press || (e && e.pointerId !== press.id)) return;
    var p = press;
    press = null;
    // V2（T-1107）：大会へ入る待ちは、指を離しても続ける（押さなくても進むのが V2。
    // ここで消すと、スピンを押しっぱなしにしてから結果の間に離した年だけ「大会へ」のタップが戻ってしまう）。
    // 押しっぱなしの続き（'spin'）の待ちは消す
    if (autoKind === 'tour') {
      if (autoSkipTimer) clearTimeout(autoSkipTimer);
      autoSkipTimer = null;
    } else clearAutoTimers();
    if (p.acted) swallowUntil = now() + AUTO.swallowMs;
    if (p.auto > 0 && ui.playFx.running && ui.playFx.running()) ui.playFx.skip();
    var section = document.querySelector('.play[data-auto]');
    if (section) section.removeAttribute('data-auto');
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
  }

  // 自己テストが時間を短くして試すための口
  ui.playAuto = {
    AUTO: AUTO,
    pressing: function () {
      return !!press;
    },
    // 押している状態と、離したあとの click を捨てる間をなくす（作りものの押下で試した自己テストのあと片付け。
    // 名残があると、すぐあとの本物の click が1回捨てられる）
    reset: function () {
      press = null;
      swallowUntil = 0;
      clearAutoTimers();
    },
    // 押しっぱなしで続けて回してよい年か（スピンした直後の events と、次の画面から決める）
    canContinue: function (state, events, next) {
      if (next || !state || state.phase !== 'spin') return false;
      return !(events || []).some(function (e) { return e && AUTO_STOP_EVENTS.indexOf(e.type) >= 0; });
    },
    // 待っている間（大会へ入る・次の年を回す）を飛ばして、その場で行う。何も待っていなければ false。
    // 自己テスト（ui.selftestPlay）と eval が、本物の待ち時間を待たずに通すために使う
    flush: function () {
      var fn = autoPending;
      if (!fn) return false;
      clearAutoTimers();
      fn();
      return true;
    },
    // V2（T-1107）：大会の結果の演出が終わったときに、大会の画面（tournament.js）が呼ぶ。
    // 押しっぱなしのときだけ、結果を読む間を置いてから次の年へ進み、続けて回す。
    // 進む先がプレイ画面でないとき（進学先選び・ドラフト・結果・年の初めの発表）は、そこで止まる
    afterTournament: function () {
      var p = press;
      if (!p) return false;
      later('spin', function () {
        if (press !== p || ui.currentScreen() !== 'tournament') return;
        var state = ui.game.state;
        if (!state || state.phase !== 'spin' || ui.screenFor(state, ui.game.events) !== 'play') return;
        ui.proceed();
        // M12（Z2）：入ったときにゾーンの演出を出したら、演出の長さだけ待ってから続けて回す（演出を省かない）。
        // 待っている間に離したら回さない（'spin' の待ちは release が消す）
        var wait = zoneWait(entryBannerMs);
        if (wait > 0) {
          later('spin', function () {
            if (press !== p || ui.currentScreen() !== 'play') return;
            if (autoResume) autoResume();
          }, wait);
        } else if (autoResume) autoResume();
      }, dwell());
      return true;
    },
    // V2（T-1107）：押しっぱなしのとき、大会の勝ち上がりの演出を早送りするまでの時間（ミリ秒）。
    // いちばん上の段と下剋上は早送りしない（いちばんの読みどころを省かない）。null は早送りしない
    tourSkipMs: function (ev) {
      if (!press || !ev) return null;
      var top = cfg().tournament.tiers.length - 1;
      if (ev.tier === top || ev.upset) return null;
      return ev.tier > 0 ? AUTO.tourWinSkipMs : AUTO.tourSkipMs;
    },
  };

  ui.registerScreen('play', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player || !state.career) return ui.show('title');
      var events = shownEvents(ctx);
      var spinEvent = ui.findEvent(events, 'spin');
      var best = bestOutcome(spinEvent);
      var talents = homeRunTalents(events);
      var next = nextScreen(ctx);
      // V2（T-1107）：出来事に1行残す、前の年の大会（勝ち上がった年だけ）
      var tourSeen = lastTourEvent(ctx, events);
      var busy = false;
      var section;
      // M12（Z1）：スピンの結果を見せている間の札と台の光（スピンした年の値）。null なら state の値
      var spinZone = spinZoneOf(spinEvent, ctx.fresh);
      // M12（Z2）：見せるゾーンの知らせと、止まりきったあとに出したゾーンの演出が消える時刻（Date.now() の値）
      var notice = ui.playFx.zoneNotice(events);
      var zoneShowUntil = 0;
      entryBannerMs = 0;

      // スピンを送る（auto：押しっぱなしで続けて回した年）。送れたら true
      function spinNow(auto) {
        if (busy || next || state.phase !== 'spin') return false;
        busy = true;
        var grade = Dopa.view.gradeLabel(state.career.stage, state.career.year);
        // 失敗したら（ui.act が null）この画面に残るので、もう一度押せるように戻す
        // played：自分で遊んでいるスピン（見本と仮の状態には付かない。V2 の自動で大会へ進むのはこの年だけ）。
        // lastTour：前の年の大会の1行を、回したあとの画面にも1年だけ持ち越す（ctx.fresh の画面からは渡さない）
        if (!ui.act({ type: 'spin' }, { stay: 'play', extra: { fresh: true, spinGrade: grade, played: true, lastTour: ctx.fresh ? null : tourSeen, auto: auto ? true : null } })) {
          busy = false;
          return false;
        }
        return true;
      }

      // click（キーボード・自己テスト・押しっぱなしにしなかった押下）
      function tap() {
        if (swallowUntil && now() <= swallowUntil) {
          swallowUntil = 0;
          return;
        }
        if (busy) return;
        if (toTournament()) return;
        if (next) {
          busy = true;
          ui.show(next);
          return;
        }
        spinNow(false);
      }

      // スピンのボタンの上で押した瞬間にスピン（U3）。次の画面へ進むボタンのときは click で進む（押した瞬間には進まない）
      function down(e) {
        if (e.isPrimary === false || (e.button !== undefined && e.button !== 0)) return;
        if (next) return;
        clearAutoTimers();
        press = { id: e.pointerId, acted: false, auto: 0 };
        // 演出の途中に押したときは、止まったあとも押していれば続けて回す（早送りは長押しの hold.js）
        if (busy) return;
        if (spinNow(false)) press.acted = true;
      }

      // 大会の演出に入る（U1：大会の前の確認の画面は出さず、大会画面で演出から結果まで進める）。送ったら true
      function toTournament() {
        if (busy || next !== 'tournament' || state.phase !== 'tournament' || !state.pending || state.pending.type !== 'playTournament') return false;
        busy = true;
        if (!ui.act({ type: 'playTournament' }, { stay: 'tournament' })) busy = false;
        return true;
      }

      // V2（T-1107）：大会のある年は、スピンの結果を読む間を置いたら、タップを挟まずに大会の演出へ入る。
      // 自分で遊んでいる年（ctx.played）だけ。見本（fxFreeze・?preset=）と仮の状態は「大会へ」のボタンのまま。
      // 待っている間の主ボタンは「早送り」にする（押すと待たずに大会へ入る。押さなくても進むので、ここにタップは要らない。
      // 画面の演出 beats.js と同じ見せ方）
      function tournamentLater() {
        if (!ctx.played || ctx.fxFreeze || next !== 'tournament') return false;
        var hint = section.querySelector('.play__hint-main');
        if (hint) hint.textContent = SKIP_LABEL;
        if (button) {
          button.setAttribute('data-fx-skip', '');
          button.setAttribute('aria-label', SKIP_LABEL);
        }
        later('tour', function () {
          if (!section || !section.isConnected || busy || ui.currentScreen() !== 'play') return;
          toTournament();
        }, dwell());
        return true;
      }

      // 全リールが止まったあとも押していれば、少し間を置いて次の年を回す。
      // M12（Z2）：止まりきったあとにゾーンの演出を出した年は、演出が消えるまでは待つ（演出を途中で消さない）
      function continueLater() {
        var p = press;
        if (!p || !ui.playAuto.canContinue(state, events, next)) return;
        later('spin', function () {
          if (press !== p || !section || !section.isConnected || busy) return;
          p.acted = true;
          p.auto++;
          spinNow(true);
        }, Math.max(dwell(), zoneWait(Math.max(0, zoneShowUntil - Date.now()))));
      }

      // 押しっぱなしのまま大会から戻ってきた年を、続けて回す口（ui.playAuto.afterTournament が呼ぶ）
      autoResume = function () {
        if (!press || !section || !section.isConnected || busy || next || state.phase !== 'spin') return false;
        press.acted = true;
        press.auto++;
        return spinNow(true);
      };

      var label = next ? NEXT_LABELS[next] || 'つぎへ' : 'スピン';
      var button = el(
        'button',
        {
          class: 'play__spin' + (next ? ' play__spin--next' : ''),
          type: 'button',
          'aria-label': next ? label : 'スピンする',
          'data-primary': true,
          'data-action': next ? 'next' : 'spin',
          onclick: tap,
          onpointerdown: down,
          oncontextmenu: function (e) { e.preventDefault(); },
        },
        [
          el('span', { class: 'play__hint' + (next ? ' play__hint--next' : '') }, [
            el('span', { class: 'play__hint-main', 'data-nowrap': true, text: label }),
            next ? null : el('span', { class: 'play__hint-sub', 'data-nowrap': true, text: '押し続けると連続' }),
          ]),
          // 回っている間の文字（結果と次の画面を明かさない）
          el('span', { class: 'play__spin-busy', 'aria-hidden': 'true', text: ctx.auto ? '連続スピン中' : '回転中' }),
        ],
      );

      var board = el('div', { class: 'play__board' }, [
        el('div', { class: 'play__machine' }, [caption(ctx, spinEvent, best), reels(state, spinEvent, talents)]),
        news(events, lastTourItem(tourSeen), univPathItem(state)),
        el('div', { class: 'play__lower' }, [statList(state, spinEvent), abilities(state, events)]),
      ]);

      section = el(
        'section',
        {
          class: 'screen play',
          'data-kind': state.player.kind,
          'data-best': best,
          'data-big': best && isBig(best) ? '1' : null,
          // M12（Z1）：台の光と無名校の年の印は、スピンの結果を見せている間はスピンした年の値（data-zone-hud="spin"）。
          // ゾーンの演出が結果を出す時刻（W5。演出のない年は止まりきったとき）に play-fx.js が ui.playHud.showNext で
          // 次の年（state）の値へ切り替える
          'data-zone-years': (spinZone ? spinZone.zoneYears : state.career.zoneYears) > 0 ? String(spinZone ? spinZone.zoneYears : state.career.zoneYears) : null,
          'data-zone-hud': spinZone ? 'spin' : null,
          // 見せる出来事のドパゾーンの知らせ（enter | reenter | continue | end。なければ付けない。ui.playFx.zoneNotice）。
          // 演出（play-fx.js、T-402）が使う
          'data-zone-status': notice ? notice.status : null,
          'data-luck': spinZone ? spinZone.luck : state.career.luck,
          // W6（T-1314）：超接待だけの上乗せの印（ゾーン中の背景をいちばん派手にする。通常と接待は付けない）
          'data-vx': ui.playShow && ui.playShow.vx && ui.playShow.vx(state.mode) ? '1' : null,
          'data-fresh': ctx.fresh ? '1' : null,
          // 押しっぱなしで続けて回した年（U3）。離すと外す
          'data-auto': ctx.auto && (press || ctx.fxFreeze || ctx.zoneHold) ? '1' : null,
          'data-allow-scroll': window.matchMedia && window.matchMedia(SCROLL_BELOW_QUERY).matches ? '1' : null,
        },
        [hud(state, spinEvent, spinZone), board, button],
      );
      root.appendChild(section);

      // 説明の札（U4）：「伸び×」で倍率の内訳、「半減」「上限」の札のあるリールで意味。回っている間は出さない（結果を先に見せない）
      function reelSpinning(node) {
        var f = node && node.getAttribute('data-fx');
        return f === 'spin' || f === 'hold';
      }
      function openFor(target) {
        if (!target || !target.closest) return null;
        var mult = target.closest('[data-breakdown]');
        if (mult && spinEvent) {
          if (section.getAttribute('data-fx') === 'spin') return null;
          return openBreakdown(spinEvent, mult);
        }
        var r = target.closest('.reel[data-note]');
        if (r && !reelSpinning(r)) return openNote(r.getAttribute('data-note').split(' '), state.mode, r, Number(r.getAttribute('data-cap')) || null);
        return null;
      }
      board.addEventListener('click', function (e) {
        if (openFor(e.target)) e.stopPropagation();
      });
      board.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.reel[data-note]')) {
          e.preventDefault();
          openFor(e.target);
        }
      });
      // 見本（play:breakdown・play:note・play:ability）：演出が終わったら札を開いた形にする
      function presetTip() {
        if (!ctx.openTip || !section.isConnected) return;
        if (ctx.openTip === 'breakdown') openFor(section.querySelector('[data-breakdown]'));
        else if (ctx.openTip === 'note') openFor(section.querySelector('.reel[data-note][data-cap="' + ctx.noteCap + '"]') || section.querySelector('.reel[data-note]'));
        else if (ctx.openTip === 'ability') {
          var chip = section.querySelector('[data-abilities] [data-ability]');
          if (chip) chip.click();
        }
        // 見本の札は出る動きを付けない（動きを減らさない設定でも、撮る絵が出る途中にならないように）
        var tipNode = ui.tip && ui.tip.current();
        if (tipNode) tipNode.setAttribute('data-instant', '');
      }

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
          if (!ctl.signal.aborted || ctl.skipped) {
            // 大会のある年は大会へ（V2）、そうでなければ押しっぱなしの続きへ
            if (!tournamentLater()) continueLater();
            presetTip();
          }
        };
        ctl.settleNow = settle;
        current = ctl;
        try {
          // onZoneShow：止まりきったあとのゾーンの演出が消える時刻（Date.now() の値。M12 の Z2：押しっぱなしの続きが待つ）
          var info = {
            state: state, events: events, spin: spinEvent, best: best, next: next, signal: ctl.signal, freeze: ctx.fxFreeze || null,
            onZoneShow: function (at) { zoneShowUntil = at; },
          };
          waiting = Promise.resolve(ui.playFx.onResult(root, info)).then(settle, settle);
          // 自己テストとスクリーンショットは演出が終わってから測る（selftest.js の ui.screenBusy）。途中で止める見本は待たない
          if (current === ctl && !ctx.fxFreeze) ui.screenBusy = waiting;
        } catch (e) {
          settle();
        }
        // 押しっぱなしで続けて回した年は、回る絵を少し見せてから早送りする（押している間は早送り）
        if (ctx.auto && press && current === ctl && !ctx.fxFreeze) {
          autoSkipTimer = setTimeout(function () {
            autoSkipTimer = null;
            if (current === ctl && press) ui.playFx.skip();
          }, AUTO.skipMs);
        }
        // 画面を離れるとき（ui.show が呼ぶ）：演出を止めて後片付け
        return function () {
          if (autoSkipTimer) clearTimeout(autoSkipTimer);
          autoSkipTimer = null;
          if (current !== ctl) return;
          ctl.abort();
          current = null;
          busy = false;
          if (ui.screenBusy === waiting) ui.screenBusy = null;
        };
      }
      presetTip();
      // W5・M12（Z2）：スピンしていない描画（大会・進学先・ドラフト・チームメイトのあとに入ったとき）で、その年のゾーンの知らせ
      // （zoneNotice）をまだ見せていなければ、入ったときに同じ中央の演出で1回だけ見せる（リールは回さない。play-show.js の
      // ui.playShow.arrive）。年の始めの発表を通ったとき（ui.screenFor が 'regular'）は発表の画面で見せたので出さない。
      // 見本（ctx.zoneHold）は演出を結果で止めたまま出す。出した長さは押しっぱなしの続きが待つ（ui.playAuto.afterTournament）
      if (!ctx.fresh && notice && ui.screenFor(state, ctx.events) !== 'regular') entryBannerMs = ui.playShow.arrive(root, ctx, notice);
      return null;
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
    // W5：止まりきったあとの見せ場（当たりの文字・ゾーンの演出）もすぐ終わらせる
    var ended = ui.playShow && ui.playShow.endAll ? ui.playShow.endAll() : false;
    var ctl = current;
    if (!ctl) return ended;
    ctl.skipped = true;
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
        if (action.type === 'createPlayer' && ui.longNames()) action.name = ui.autoName();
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
    var key = ui.velocityStat();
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
        // M15（Y1）：年の始めのガチャ（regular）を通る年は、ゾーンの知らせをガチャの画面で見せるので外す
        return a.type === 'spin' && sp && sp.zone && r.state.phase === 'spin' && r.state.career.zoneYears >= 2 && ui.screenFor(r.state, r.events) === 'play';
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
  // fx-zone-enter / fx-zone-end：スピンのあと次の年にドパゾーンへ入る・ゾーンが終わる場面で、止まりきったあとの演出
  function bigFreeze(params, outcome, freeze, play) {
    var extra = findScene(params, {
      position: 'third',
      play: play,
      match: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || ui.screenFor(r.state, r.events) !== 'play' || bestOutcome(sp) !== outcome) return false;
        var keys = cfg().player.stats[r.state.player.kind];
        return sp.reels.some(function (x) { return x.outcome === outcome && keys.indexOf(x.stat) >= FX_BIG_FROM_REEL; });
      },
    });
    if (!extra) return { presetMissing: outcomeLabel(outcome) + 'の場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.fxFreeze = freeze || 'flash';
    return extra;
  }

  function topOutcome() {
    var list = outcomeList();
    return list[list.length - 1].id;
  }

  ui.registerPreset('play', 'fx-flash-homerun', function (params) {
    return bigFreeze(params, cfg().slot.homeRunOrBetterFrom);
  });

  ui.registerPreset('play', 'fx-flash-grandslam', function (params) {
    return bigFreeze(params, topOutcome());
  });

  // W5（T-1312、play-show.js）の見本。演出の時計を止めて撮る。
  // fx-color-<色>：ドパ級のリールを溜めている途中で、期待度の色がその色の時刻（青・緑・赤・金・虹）
  // fx-stamp：超特大の文字（伸びの数え上げの終わり）、fx-dopa：ドパ級の暗転のあとの虹の文字、
  // fx-chain：1回のスピンで2つ目の超特大以上が止まった直後（「2連」）
  ui.playShow.COLORS.forEach(function (name, k) {
    ui.registerPreset('play', 'fx-color-' + name, function (params) {
      return bigFreeze(params, topOutcome(), 'color-' + k);
    });
  });

  ui.registerPreset('play', 'fx-stamp', function (params) {
    return bigFreeze(params, cfg().slot.homeRunOrBetterFrom, 'stamp');
  });

  ui.registerPreset('play', 'fx-dopa', function (params) {
    return bigFreeze(params, topOutcome(), 'dopa');
  });

  ui.registerPreset('play', 'fx-chain', function (params) {
    var extra = findScene(params, {
      position: 'third',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && !!sp && ui.screenFor(r.state, r.events) === 'play' && sp.reels.filter(function (x) { return isBig(x.outcome); }).length >= 2;
      },
    });
    if (!extra) return { presetMissing: outcomeLabel(cfg().slot.homeRunOrBetterFrom) + '以上が2つの場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.fxFreeze = 'chain';
    return extra;
  });

  // ドパゾーンの見本：スピンのあと次の年にドパゾーンへ入る・続く・終わる場面で、止まりきったあとの演出を止めて出す。
  // fx-zone-enter（突入）、fx-zone-continue（「ドパ継続!!」2連目）、fx-zone-continue-3（3連目）、fx-zone-end（終了と成果）、
  // fx-zone-tease（継続か終了かの煽りの途中。ランプが2つ灯った形）
  function zoneScene(params, test, freeze, play) {
    var extra = findScene(params, {
      position: 'outfield',
      play: play,
      match: function (prev, r, a) {
        var ev = ui.playFx.zoneEvent(r.events);
        return a.type === 'spin' && !!spinOf(r) && !!ev && ui.screenFor(r.state, r.events) === 'play' && test(ev, spinOf(r));
      },
    });
    if (!extra) return { presetMissing: 'ドパゾーンの場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.fxFreeze = freeze;
    return extra;
  }

  [
    ['enter', function (ev) { return ev.status === 'enter'; }, 'zone'],
    ['continue', function (ev) { return ev.status === 'continue' && ev.years === 2; }, 'zone'],
    ['continue-3', function (ev) { return ev.status === 'continue' && ev.years === 3; }, 'zone'],
    ['end', function (ev) { return ev.status === 'end' && !!ev.summary && ev.summary.bigHits > 0; }, 'zone'],
    ['tease', function (ev, sp) { return ui.playFx.zoneTease(ev, ui.playFx.spinYears(sp, ev, null)); }, 'zone-tease'],
  ].forEach(function (z) {
    ui.registerPreset('play', 'fx-zone-' + z[0], function (params) {
      return zoneScene(params, z[1], z[2]);
    });
  });

  // W6（T-1314）：超接待だけの上乗せの見本（同じ見せ方の W5 の見本と撮り比べる。止める時刻は W5 と同じ名前）。
  // fx-vx-stamp（超特大。W5 の fx-stamp）、fx-vx-dopa（ドパ級。fx-dopa）、fx-vx-large（特大の「特大！」。W5 にはない）、
  // fx-vx-blue（大が止まる直前の青。W5 にはない）、fx-vx-zone-enter・fx-vx-zone-continue・fx-vx-zone-end（fx-zone-…）、
  // fx-vx-zone（ゾーン中の背景。W5 の zone と同じ探し方。2年目以上が続いている）
  var VX_PLAY = { policy: 'smart', mode: 'veryEasy' };
  var LARGE = outcomeList()[outcomeIndex(cfg().slot.homeRunOrBetterFrom) - 1].id;
  var DOUBLE = outcomeList()[outcomeIndex(cfg().slot.homeRunOrBetterFrom) - 2].id;

  ui.registerPreset('play', 'fx-vx-stamp', function (params) {
    return bigFreeze(params, cfg().slot.homeRunOrBetterFrom, 'stamp', VX_PLAY);
  });

  ui.registerPreset('play', 'fx-vx-dopa', function (params) {
    return bigFreeze(params, topOutcome(), 'dopa', VX_PLAY);
  });

  ui.registerPreset('play', 'fx-vx-large', function (params) {
    return bigFreeze(params, LARGE, 'big', VX_PLAY);
  });

  ui.registerPreset('play', 'fx-vx-blue', function (params) {
    return bigFreeze(params, DOUBLE, 'vx-blue', VX_PLAY);
  });

  [
    ['enter', function (ev) { return ev.status === 'enter'; }],
    ['continue', function (ev) { return ev.status === 'continue' && ev.years === 2; }],
    ['end', function (ev) { return ev.status === 'end' && !!ev.summary && ev.summary.bigHits > 0; }],
  ].forEach(function (z) {
    ui.registerPreset('play', 'fx-vx-zone-' + z[0], function (params) {
      return zoneScene(params, z[1], 'zone', VX_PLAY);
    });
  });

  ui.registerPreset('play', 'fx-vx-zone', function (params) {
    return findScene(params, {
      position: 'outfield',
      play: VX_PLAY,
      match: function (prev, r, a) {
        var sp = spinOf(r);
        // M15（Y1）：年の始めのガチャ（regular）を通る年は、ゾーンの知らせをガチャの画面で見せるので外す
        return a.type === 'spin' && sp && sp.zone && r.state.phase === 'spin' && r.state.career.zoneYears >= 2 && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  });

  // 能力が高い投手（S ランク、球速 150km/h 以上）。いちばん球速の高い場面を採る
  ui.registerPreset('play', 'high', function (params) {
    var key = ui.velocityStat();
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

  // 無名校のハズレ年
  ui.registerPreset('play', 'bust', function (params) {
    return findScene(params, {
      position: 'catcher',
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
      match: function (prev, r, a) {
        return r.state.phase === 'spin' && r.state.career.luck === 'bust' && r.events.some(function (e) { return e.type === 'poorLuck'; });
      },
    });
  });

  // M15（Y4）：無名校の当たり年・ふつうの年・大ハズレ年（上の帯の5段階の札。大当たり年と外れ年は上の jackpot・bust）
  ['good', 'normal', 'bigBust'].forEach(function (id) {
    ui.registerPreset('play', id, function (params) {
      return findScene(params, {
        position: 'third',
        play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
        match: function (prev, r) {
          return r.state.phase === 'spin' && r.state.career.luck === id && r.events.some(function (e) { return e.type === 'poorLuck'; });
        },
      });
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

  // V2（T-1107）：勝ち上がった大会の次の年のプレイ画面（まだ回していない）。出来事に前の年の大会の結果が1行残る。
  // 押しっぱなしで大会を越えて流しているときに、勝ち上がった年を見逃さないための1行（lastTourEvent）
  ui.registerPreset('play', 'aftertour', function (params) {
    var scene = ui.findScene(params, {
      position: 'pitcher',
      play: ELITE_ALL,
      seeds: 60,
      match: function (prev, r, a) {
        var ev = ui.findEvent(r.events, 'tournament');
        return a.type === 'playTournament' && !!ev && ev.tier > 0 && ui.screenFor(r.state, r.events) === 'play';
      },
    });
    if (!scene) return ui.sceneMissing('勝ち上がった大会のあとの年');
    ui.useScene(scene);
    return null;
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

  // 上限の札（M14 の X4・X5。D-160 (A)）：札が出るのは、どのモードでも100（壁）に届いたときと、通常で突破した能力が120に届いたとき。
  // 通しプレイでは稀なので、限界突破の起きた1プレイ（ui.strongPlay。強豪へ進み強いチームメイトを連れていく）の突破のあとのスピンの
  // 直前の局面で、突破した能力をその上限（Dopa.engine.statCapOf）の CAP_NEAR 下、まだ突破していない能力でいちばん高いものを
  // 壁の CAP_NEAR 下に置いてから回す（見本の都合で能力を動かすだけ。伸び・半減・上限の判定はエンジン）。120と100の両方の札が出たスピンを使う
  var CAP_NEAR = 0.3;
  var capCache = {};
  function capTry(state, action, seed) {
    var prev = JSON.parse(JSON.stringify(state));
    var p = prev.player;
    var top = null;
    Dopa.config.player.stats[p.kind].forEach(function (k) {
      if (p.breakthroughs.indexOf(k) >= 0) p.stats[k] = Math.max(p.stats[k], Dopa.engine.statCapOf(p, k, prev.mode) - CAP_NEAR);
      else if (!top || p.stats[k] > p.stats[top]) top = k;
    });
    if (top) p.stats[top] = Math.max(p.stats[top], Dopa.engine.statCapOf(p, top, prev.mode) - CAP_NEAR);
    var r = Dopa.engine.step(prev, action);
    var sp = spinOf(r);
    var caps = {};
    (sp ? sp.reels : []).forEach(function (x) { if (x.capped) caps[Dopa.engine.statCapOf(p, x.stat, prev.mode)] = true; });
    return Object.keys(caps).length >= 2 ? { prev: prev, r: r, action: action, seed: seed } : null;
  }
  function cappedScene(params) {
    var start = seedOf(params);
    var key = String(start) + (ui.longNames() ? 'L' : '');
    if (capCache[key] !== undefined) return capCache[key];
    var found = null;
    var play = ui.strongPlay();
    for (var i = 0; i < SEARCH_SEEDS && !found; i++) {
      play.name = ui.sampleName(start + i);
      var state = Dopa.engine.newGame({ seed: start + i, now: 0 }).state;
      for (var g = 0; g < STEP_GUARD && state.phase !== 'result' && !found; g++) {
        var action = Dopa.sim.autoAction(state, play);
        if (action.type === 'spin' && state.player.breakthroughs && state.player.breakthroughs.length) found = capTry(state, action, start + i);
        state = Dopa.engine.step(state, action).state;
      }
    }
    capCache[key] = found;
    return found;
  }

  function cappedPreset(params) {
    var found = cappedScene(params);
    if (!found) return { presetMissing: '上限（100・120）の札のあるスピンが作れませんでした（ふつうの状態を表示）' };
    return useScene(found);
  }

  ui.registerPreset('play', 'capped', cappedPreset);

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

  // 特殊能力の数（M16 の Q4 で持てる数の上限はなくなった。ここは前の上限の5つのまま。候補のすべてにするのは T-1608）
  var CROWDED_ABILITIES = 5;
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
    longestAbilityIds(owned, CROWDED_ABILITIES - owned.length).forEach(function (id) {
      st.player.abilities.push({ id: id, kind: Dopa.view.abilityKind(id), source: 'start', from: null, stage: null, year: 0 });
    });
    st.career.zoneYears = 3;
    st.career.luck = 'jackpot';
    ui.game = { state: st, events: ui.game.events };
    return found;
  });

  // U3：押しっぱなしで次の年も続けて回っている途中（.play[data-auto="1"]）。前の年から続けて回せる年（同じ段階で、
  // 年の始めの発表も節目もない）のスピンを、左上から半分止まった時刻で止めて撮る
  ui.registerPreset('play', 'auto', function (params) {
    var extra = findScene(params, {
      position: 'short',
      match: function (prev, r, a) {
        if (a.type !== 'spin' || !spinOf(r) || prev.career.year < 2 || prev.career.stage !== r.state.career.stage) return false;
        var to = ui.screenFor(r.state, r.events);
        return ui.playAuto.canContinue(r.state, r.events, to === 'play' ? null : to);
      },
    });
    if (!extra) return { presetMissing: '続けて回せる年の場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.auto = true;
    extra.fxFreeze = 'partial';
    return extra;
  });

  // ---- M12 の見本（T-1202。Z1・Z2・Z3。T-1321 で W5 の演出に合わせた） ----
  var POOR_ALL = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };

  // Z1：ゾーンの最後の年に回した（次の年は「終了」）。回っている間（zone-last-spin）と止まった時刻（zone-last-landed）は
  // 上の帯に「ドパゾーン N年目」が残る。結果の時刻の絵は既存の fx-zone-end（札が消えて「ドパゾーン終了」の演出）
  function zoneLastScene(params) {
    return findScene(params, {
      position: 'outfield',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && !!sp && sp.zoneYears > 1 && zoneStatus(r.events) === 'end' && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  }
  // Z1：ゾーンの1年目に回した（次の年は「継続 2年目」）。回っている間（zone-first-spin）は「ドパゾーン 1年目」、
  // 結果の時刻（zone-first）で「ドパゾーン 2年目」の札と「ドパ継続!! 2連目」の演出
  function zoneFirstScene(params) {
    return findScene(params, {
      position: 'outfield',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && !!sp && sp.zoneYears === 1 && zoneStatus(r.events) === 'continue' && ui.screenFor(r.state, r.events) === 'play';
      },
    });
  }
  function frozenAt(name, scene, label) {
    if (!scene) return { presetMissing: label + 'の場面が見つかりませんでした（ふつうの状態を表示）' };
    scene.fxFreeze = name;
    return scene;
  }
  ui.registerPreset('play', 'zone-last-spin', function (params) {
    return frozenAt('spin', zoneLastScene(params), 'ゾーンの最後の年');
  });
  ui.registerPreset('play', 'zone-last-landed', function (params) {
    return frozenAt('landed', zoneLastScene(params), 'ゾーンの最後の年');
  });
  ui.registerPreset('play', 'zone-first-spin', function (params) {
    return frozenAt('spin', zoneFirstScene(params), 'ゾーンの1年目');
  });
  ui.registerPreset('play', 'zone-first', function (params) {
    return frozenAt('zone', zoneFirstScene(params), 'ゾーンの1年目');
  });

  // Z2：大会のあとにプレイ画面に入ったところ（年の始めの発表なし）で、ゾーンの演出が出た形（演出を結果で止めて撮る）
  function zoneEnterScene(params, prefer) {
    var scene = ui.findScene(params, {
      position: 'pitcher',
      match: function (prev, r, a) {
        var n = ui.playFx.zoneNotice(r.events);
        return a.type === 'playTournament' && !!n && (!prefer || n.status === prefer) && ui.screenFor(r.state, r.events) === 'play';
      },
    });
    if (!scene) return null;
    ui.useScene(scene);
    return { zoneHold: true };
  }
  ui.registerPreset('play', 'zone-aftertour', function (params) {
    return zoneEnterScene(params, 'continue') || zoneEnterScene(params, null) || ui.sceneMissing('大会のあとにゾーンの知らせがある年');
  });
  // Z2：押しっぱなしで大会を越えて、次の年に入ったところ（演出を出したまま。演出の長さだけ待ってから続けて回す）
  ui.registerPreset('play', 'zone-auto', function (params) {
    var extra = zoneEnterScene(params, 'enter') || zoneEnterScene(params, null);
    if (!extra) return ui.sceneMissing('大会のあとにゾーンの知らせがある年');
    extra.auto = true;
    return extra;
  });

  // Z3：ゾーンが終わった年に大当たり年でまた入った（年の始めの発表のあとのプレイ画面）。
  // 出来事の行は「ドパゾーン再突入！」1つ、上の帯は「ドパゾーン 1年目」（演出は発表の画面で見せたので出さない）
  ui.registerPreset('play', 'zone-reenter', function (params) {
    var scene = ui.findScene(params, {
      play: POOR_ALL,
      match: function (prev, r) {
        var n = ui.playFx.zoneNotice(r.events);
        return r.state.phase === 'spin' && !!n && n.status === 'reenter';
      },
    });
    if (!scene) return ui.sceneMissing('ドパゾーン再突入の年');
    ui.useScene(scene);
    return null;
  });

  // ---- M9 の追加の見本（T-919。U4・U5・U9・U10・U11） ----

  function multInfoOf(sp) {
    return (sp && sp.multInfo) || {};
  }

  // U4：「伸び×」を押して内訳が開いた形。成長型が判明したあとの年で、伸び悩みか貧乏校の当たり年・外れ年のある場面を選ぶ
  ui.registerPreset('play', 'breakdown', function (params) {
    var extra = findScene(params, {
      position: 'short',
      seeds: 80,
      play: { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } },
      score: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || ui.screenFor(r.state, r.events) !== 'play') return null;
        var info = multInfoOf(sp);
        if (info.growthTypeRevealed !== true) return null;
        return (info.plateau ? 10 : 0) + (info.poorLuck && info.poorLuck !== 'normal' ? 10 : 0) + (sp.zone ? 3 : 0) + (r.state.teammates && r.state.teammates.length ? 1 : 0);
      },
    });
    if (!extra) return { presetMissing: '成長型が判明したあとのスピンが見つかりませんでした（ふつうの状態を表示）' };
    extra.openTip = 'breakdown';
    return extra;
  });

  // U4（D-084 (1)）：成長型がまだ分かっていない年（小学・中学）の内訳。成長型の行の倍率が「？」
  ui.registerPreset('play', 'breakdown-early', function (params) {
    var extra = findScene(params, {
      position: 'second',
      match: function (prev, r, a) {
        var sp = spinOf(r);
        return a.type === 'spin' && !!sp && multInfoOf(sp).growthTypeRevealed === false && sp.stage === 'junior' && ui.screenFor(r.state, r.events) === 'play';
      },
    });
    if (!extra) return { presetMissing: '成長型がまだ分かっていない年のスピンが見つかりませんでした（ふつうの状態を表示）' };
    extra.openTip = 'breakdown';
    return extra;
  });

  // U4：「半減」と「上限」の札のあるリールを押して、札の意味が出た形。上の capped と同じスピンで、
  // note は突破した能力（上限120）、note-wall はまだ突破していない能力（上限100）のリール（M14、D-160 (A)）
  [['note', 'cap'], ['note-wall', 'wall']].forEach(function (n) {
    ui.registerPreset('play', n[0], function (params) {
      var extra = cappedPreset(params);
      if (extra.presetMissing) return extra;
      extra.openTip = 'note';
      extra.noteCap = n[1] === 'cap' ? Dopa.config.breakthrough.cap : Dopa.config.modes[ui.game.state.mode].statCap;
      return extra;
    });
  });

  // U5：特殊能力の札を押して、効果の説明が出た形（特殊能力が2つ以上ある場面）
  ui.registerPreset('play', 'ability', function (params) {
    var extra = findScene(params, {
      position: 'outfield',
      seeds: 40,
      score: function (prev, r, a) {
        if (a.type !== 'spin' || !spinOf(r) || ui.screenFor(r.state, r.events) !== 'play') return null;
        var list = r.state.player.abilities || [];
        if (list.length < 2) return null;
        var kinds = {};
        list.forEach(function (x) { kinds[Dopa.view.abilityKind(x.id)] = true; });
        return Object.keys(kinds).length * 10 + Math.min(list.length, 4);
      },
    });
    if (!extra) return { presetMissing: '特殊能力が2つ以上ある場面が見つかりませんでした（ふつうの状態を表示）' };
    extra.openTip = 'ability';
    return extra;
  });

  // U9：高校の年の上の帯（スカウトの注目度と大学進学の目安）。注目以上で、大学の目安に届いた場面を優先する
  ui.registerPreset('play', 'outlook', function (params) {
    return findScene(params, {
      position: 'catcher',
      seeds: 40,
      score: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || sp.stage !== 'high' || r.state.career.stage !== 'high' || ui.screenFor(r.state, r.events) !== 'play') return null;
        var o = outlookOf(r.state);
        if (!o || !o.university) return null;
        return (o.level !== 'none' ? 10 : 0) + (o.university.reached ? 5 : 0) + sp.year;
      },
    });
  });

  // V8（M11、T-1110）：高卒での指名が遠い高校の年（注目度が圏外）の「大学で伸ばす道」の1行が出た形。
  // その年の出来事が少ない（1行が出る）場面を優先する。目安に届いた形は play:outlook-univ-reached で見る
  function univPathScene(params, reached) {
    return findScene(params, {
      position: 'catcher',
      seeds: 60,
      // 無名校は毎年「その年の運」の行が出て出来事が0件にならないので、見本はふつうの高校にする
      play: { policy: 'smart', mode: 'normal', forcedSchools: { high: 'public' } },
      // 回す前の年も含めて見る（高校は毎年大会があるので、回したあとはふつう大会の画面に移る）
      score: function (prev, r) {
        if (ui.screenFor(r.state, r.events) !== 'play') return null;
        if (!r.state.career || r.state.career.stage !== 'high') return null;
        var o = outlookOf(r.state);
        if (!o || !o.university || o.level !== 'none') return null;
        // 出来事が0件の年を強く選ぶ（背の低い画面は出来事の行が1行なので、0件の年でないと見本にならない）
        var items = r.events.filter(function (e) { return e && NEWS_TYPES.indexOf(e.type) >= 0 && ui.eventText(e); }).length;
        return (items === 0 ? 1000 : 0) + (o.university.reached === reached ? 100 : 0) + (r.state.career.year || 0);
      },
    });
  }
  ui.registerPreset('play', 'outlook-univ', function (params) {
    return univPathScene(params, false);
  });
  ui.registerPreset('play', 'outlook-univ-reached', function (params) {
    return univPathScene(params, true);
  });

  // U9・U11：社会人の年の上の帯（「社1」などの短い学年と注目度）
  ui.registerPreset('play', 'outlook-work', function (params) {
    return findScene(params, {
      position: 'pitcher',
      seeds: 60,
      play: { policy: 'smart', mode: 'normal', forcedSchools: { workHigh: 'elite', workUniv: 'elite' } },
      score: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || (sp.stage !== 'workHigh' && sp.stage !== 'workUniv') || ui.screenFor(r.state, r.events) !== 'play') return null;
        var o = outlookOf(r.state);
        if (!o) return null;
        return (o.level !== 'none' ? 10 : 0) + (sp.stage === 'workHigh' ? 2 : 0);
      },
    });
  });

  // U10：ドパゾーンの中で、リールの成績が長い（投手の球速の km/h など）年。止まりきったあとのゾーンの帯を止めて出し、
  // 帯とリールの成績が重ならないことを見る
  ui.registerPreset('play', 'zone-reel', function (params) {
    var extra = findScene(params, {
      position: 'pitcher',
      seeds: 80,
      score: function (prev, r, a) {
        var sp = spinOf(r);
        var status = zoneStatus(r.events);
        if (a.type !== 'spin' || !sp || !sp.zone || !status || ui.screenFor(r.state, r.events) !== 'play') return null;
        var longest = 0;
        sp.reels.forEach(function (x) {
          var l = Dopa.view.reelLine(x, r.state.player.position, ui.reelRole(sp), sp.stage || null);
          longest = Math.max(longest, Array.from(l.metric).length + Array.from(l.value + l.mark).length);
        });
        return longest * 10 + (status === 'continue' ? 5 : status === 'enter' ? 3 : 0);
      },
    });
    if (!extra) return { presetMissing: 'ドパゾーンの中のスピンが見つかりませんでした（ふつうの状態を表示）' };
    extra.fxFreeze = 'zone';
    return extra;
  });

  // M10（T-1004）：段階ごとの物差しの見本。数を数える指標（物差しの表のある能力）のリールに大以上がある、その段階のスピンの直後
  function stageStats(stage, position, play) {
    return function (params) {
      var big = outcomeIndex(cfg().slot.doubleOrBetterFrom);
      return findScene(params, {
        position: position,
        play: play,
        match: function (prev, r, a) {
          var sp = spinOf(r);
          var table = sp && cfg().slot.reelStats.byStage[sp.stage];
          return a.type === 'spin' && sp.stage.indexOf(stage) === 0 && r.state.phase === 'spin' && ui.screenFor(r.state, r.events) === 'play' &&
            sp.reels.some(function (x) { return table[x.stat] && outcomeIndex(x.outcome) >= big; });
        },
      });
    };
  }
  // 小学の年（小学の物差し）
  ui.registerPreset('play', 'kids-stats', stageStats('elementary', 'first'));
  // 社会人の年（社会人の物差し。高卒・大卒で同じ表）
  ui.registerPreset('play', 'work-stats', stageStats('work', 'first', { policy: 'smart', mode: 'normal', forcedSchools: { workHigh: 'elite', workUniv: 'elite' } }));

  // ---- M11 の追加の見本（T-1109。V4・V5・V6） ----

  // V4：成績の段が能力ランクでずれたリールの数（ずらしを外した答えと比べる。数はエンジンが決める）。
  // dir が 1 なら上へずれる年（能力が高い）、−1 なら下へずれる年（能力が低い）
  function shiftedCount(r, sp, dir) {
    var S = cfg().slot.reelStats.rankShift;
    var pos = r.state.player.position;
    var role = ui.reelRole(sp);
    var n = 0;
    sp.reels.forEach(function (x) {
      if (typeof x.before !== 'number') return;
      if (dir > 0 ? x.before < S.upFrom : x.before > S.downTo) return;
      var line = Dopa.view.reelLine(x, pos, role, sp.stage);
      var plain = Dopa.view.reelLine({ stat: x.stat, outcome: x.outcome, gain: x.gain, after: x.after }, pos, role, sp.stage);
      if (line.value !== plain.value) n++;
    });
    return n;
  }

  // V4：ずらしが効いた年（上＝能力が高い年、下＝能力が低い年）。ずれたリールがいちばん多い場面を採る
  function shiftScene(dir, position, play) {
    return function (params) {
      var extra = findScene(params, {
        position: position,
        seeds: 60,
        play: play,
        // 能力が高い年は大会のある段階ばかりなので、次の画面がプレイ画面であることは求めない（少しだけ点を足す）
        score: function (prev, r, a) {
          var sp = spinOf(r);
          if (a.type !== 'spin' || !sp) return null;
          if (ui.reelRole(sp) === 'out' || ui.reelRole(sp) === 'none') return null;
          var n = shiftedCount(r, sp, dir);
          if (n === 0) return null;
          return n * 10 + (sp.reels.some(function (x) { return isBig(x.outcome); }) ? 2 : 0) + (ui.screenFor(r.state, r.events) === 'play' ? 1 : 0);
        },
      });
      return extra || { presetMissing: '成績の段がずれた年が見つかりませんでした（ふつうの状態を表示）' };
    };
  }
  // 能力が高い年（A 以上のリールが1段上の成績）
  ui.registerPreset('play', 'rank-up', shiftScene(1, 'third'));
  // 能力が低い年（E 以下のリールが1段下の成績）
  ui.registerPreset('play', 'rank-down', shiftScene(-1, 'short'));

  // V5：段階ごとの球速の式（小学・中学）。投手で、球速のリールが伸びた（「最速更新」）年を採る
  function velocityScene(stage, position) {
    return function (params) {
      var key = ui.velocityStat();
      var extra = findScene(params, {
        position: position,
        seeds: 40,
        score: function (prev, r, a) {
          var sp = spinOf(r);
          if (a.type !== 'spin' || !sp || sp.stage !== stage) return null;
          // 「練習」の年はリールに km/h が出ないので外す（V6）
          if (ui.reelRole(sp) === 'out' || ui.reelRole(sp) === 'none') return null;
          var v = null;
          sp.reels.forEach(function (x) { if (x.stat === key) v = x; });
          if (!v) return null;
          // 中学は毎年大会があるので、次の画面がプレイ画面であることは求めない（少しだけ点を足す）
          return (v.gain > 0 ? 100 : 0) + outcomeIndex(v.outcome) * 10 + sp.year + (ui.screenFor(r.state, r.events) === 'play' ? 1 : 0);
        },
      });
      return extra || { presetMissing: ui.stageLabel(stage) + 'の投手の年が見つかりませんでした（ふつうの状態を表示）' };
    };
  }
  ui.registerPreset('play', 'velocity-kids', velocityScene('elementary', 'pitcher'));
  ui.registerPreset('play', 'velocity-junior', velocityScene('junior', 'pitcher'));

  // V6：公式戦に出られない年（急成長新設の1・2年目。spin の playsGames が false）。全リールが「練習 ＜役＞」
  var RISING_ALL = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'rising', high: 'rising', university: 'rising', workHigh: 'rising', workUniv: 'rising' } };
  ui.registerPreset('play', 'nogames', function (params) {
    var extra = findScene(params, {
      position: 'first',
      seeds: 40,
      play: RISING_ALL,
      score: function (prev, r, a) {
        var sp = spinOf(r);
        if (a.type !== 'spin' || !sp || sp.playsGames !== false || sp.role === 'out' || ui.screenFor(r.state, r.events) !== 'play') return null;
        // 大きな役があるほど「練習 特大！」の形が分かりやすい
        var best = 0;
        sp.reels.forEach(function (x) { best = Math.max(best, outcomeIndex(x.outcome)); });
        return best;
      },
    });
    return extra || { presetMissing: '公式戦に出られない年が見つかりませんでした（ふつうの状態を表示）' };
  });

  // V6：ベンチ入りの年（数を数える成績が半分）。半分になったリールがいちばん多い場面を採る
  ui.registerPreset('play', 'bench-half', function (params) {
    var extra = findScene(params, {
      position: 'first',
      seeds: 60,
      play: ELITE_ALL,
      score: function (prev, r, a) {
        var sp = spinOf(r);
        // ベンチ入りの年は大会のある年ばかりなので、次の画面がプレイ画面であることは求めない（既存の bench の見本と同じ）
        if (a.type !== 'spin' || !sp || sp.role !== 'bench') return null;
        var pos = r.state.player.position;
        var n = 0;
        var best = 0;
        sp.reels.forEach(function (x) {
          if (Dopa.view.reelLine(x, pos, 'bench', sp.stage).value !== Dopa.view.reelLine(x, pos, 'regular', sp.stage).value) n++;
          best = Math.max(best, outcomeIndex(x.outcome));
        });
        // 数が大きいほど半分が分かりやすいので、まず小学より上の段階、次に半分になった本数と大きな役
        return n > 0 ? (sp.stage === 'elementary' ? 0 : 1000) + n * 10 + best : null;
      },
    });
    return extra || { presetMissing: 'ベンチ入りの年が見つかりませんでした（ふつうの状態を表示）' };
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
