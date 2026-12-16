// 大会（T-205。勝ち上がりの動きと全国優勝の演出は T-403。リーグ戦と段階ごとの段の名前は M7、T-702）。
// M9 の U1（D-080・D-081 (4)）：大会の前の確認の画面はなくした。プレイ画面が playTournament を送り、
// この画面は大会の結果（tournament イベント）を演出から見せる。pending（playTournament）のまま開かれたとき（確認用の URL など）は、
// その場で playTournament を送って結果を見せる（押下なし）。
// M11 の V2（T-1107、D-107 (4)）：プレイ画面はタップを挟まずにこの画面へ入る（「大会へ」のボタンはない）。
// 大会のある年に要るタップは、この画面の「つぎの年へ」の1回だけ（結果は必ず見せる。タップ0にはしない）。
// スピンのボタンを押しっぱなしのときは、ここでも止まらずに次の年へ続ける（ui.playAuto.afterTournament）。
// そのときも結果を見逃さないように、勝ち上がりの演出は短くするだけで省かず（ui.playAuto.tourSkipMs）、
// いちばん上の段と下剋上は早送りしない。勝ち上がった年は次の年のプレイ画面の出来事にも1行残る（screens/play.js の lastTour）。
// M9（D-074）：ベンチ入りで出た大会（イベントの role が 'bench'）は、その旨と、伸びと評価が半分であることを出す。
// 結果：tournament イベントの結果の段まで道のりを点け、結果を大きく見せる。いちばん上の段は最大の扱い（金色の帯とトロフィー）。
// 下剋上（upset）、本番に弱いで下がったこと（choked、naturalTier）、伸びた能力（gains）も見せる。
// 形式（pending・イベントの format）：'cup' トーナメント（小学・中学・高校）は地方（地区）大会から全国大会へ勝ち上がる道のり、
// 'league' リーグ戦（大学・社会人）は順位が1つずつ上がる道のり（トーナメントの言葉「全国」「地方」「地区」を出さない。D-063）。
// 段の名前は ui.tierLabel(tier, stage)（段階ごと）。大会名は pending・イベントの名前を使う。規則は持たない。
// 演出（T-403、beats.js）：結果の段まで、大きなリール1本と道のりをいちばん下から1段ずつ上げる（上の段ほど間を長く）。
// 本番に弱いで下がったときは、本来の段まで上げてから1段落とす。結果を出したあとに伸びた能力を見せる。
// いちばん上の段は段階によらず画面の光・振動・音（ui.fx.celebrate('champion')）とトロフィー、下剋上は光と帯。
// M14 の X5（T-1413。D-155 (3)）：events に breakthrough があれば、結果のあとに「限界突破！」と能力の名前
// （config.player.statLabels。同じ年の複数の能力は1回にまとめる）を真ん中に出す（拍 brk〜brk-end、2秒まで。
// 長押し・タップで早送り、動きを減らす設定では短く）。終わったあとも結果の札に「限界突破！能力の名前」を残す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // トーナメントの段の並びのうち、全国大会の段の始まり（config の段の並びで、地方大会優勝の次から全国大会）。
  // 見た目のまとまりを分けるだけで、規則ではない
  var NATIONAL_FROM_ID = 'nationalTop8';

  function tiers() {
    return Dopa.config.tournament.tiers;
  }

  function nationalFrom() {
    var list = tiers();
    for (var i = 0; i < list.length; i++) if (list[i].id === NATIONAL_FROM_ID) return i;
    return list.length;
  }

  // 大会の情報（pending か tournament イベント）から、見せ方に使う形式と名前をまとめる
  function info(src) {
    var format = src.format || Dopa.view.tournamentFormat(src.stage);
    var league = format === 'league';
    var title = src.title || src.localName;
    return {
      stage: src.stage,
      format: format,
      league: league,
      title: title,
      local: src.localName,
      national: src.nationalName,
      // リーグ戦の道のりの見出し：まとめの名前と、前半・後半の名前（「星彩大学リーグ 春・秋」）
      leagueHead: league ? title + ' ' + [src.localName, src.nationalName].map(function (n) { return shortName(n, title); }).join('・') : null,
    };
  }

  // 「星彩大学リーグ 春」から、まとめの名前を除いた「春」（除けなければそのまま）
  function shortName(name, title) {
    var s = String(name || '');
    return title && s.indexOf(title) === 0 && s.length > title.length ? s.slice(title.length).replace(/^\s+/, '') : s;
  }

  // 段の道のり（上がいちばん上の段）。result がなければ全部消えた形
  function path(t, result) {
    var list = tiers();
    var top = list.length - 1;
    var split = t.league ? list.length : nationalFrom();
    var reached = result ? result.tier : null;
    var natural = result && result.choked ? result.naturalTier : null;
    var climb = natural !== null ? natural : reached;
    function rung(i) {
      var cls = 'path__step' + (result && i <= climb ? ' fx-lit' : '');
      if (reached !== null && i <= reached) cls += ' path__step--on';
      if (i === reached) cls += ' path__step--here';
      if (i === natural) cls += ' path__step--lost';
      if (i === top) cls += ' path__step--top';
      return el('li', { class: cls, 'data-tier': String(i), 'data-fx-at': result && i <= climb ? 't' + i : null }, [
        el('span', { class: 'path__dot', 'aria-hidden': 'true' }),
        el('span', { class: 'path__label', 'data-nowrap': true, text: ui.tierLabel(i, t.stage) }),
        i === natural ? el('span', { class: 'path__mark', 'data-nowrap': true, text: '本番に弱い' }) : null,
        i === reached && natural === null ? el('span', { class: 'path__mark path__mark--here', 'data-nowrap': true, text: 'ここまで' }) : null,
      ]);
    }
    var upper = [];
    var lower = [];
    for (var i = top; i >= 0; i--) (i >= split ? upper : lower).push(rung(i));
    var cls = 'path path--' + t.format + (result ? ' path--done' : '');
    if (t.league) {
      return el('div', { class: cls }, [
        el('p', { class: 'path__group', 'data-nowrap': true, text: t.leagueHead }),
        el('ol', { class: 'path__list' }, lower),
      ]);
    }
    return el('div', { class: cls }, [
      el('p', { class: 'path__group', 'data-nowrap': true, text: t.national }),
      el('ol', { class: 'path__list' }, upper),
      el('p', { class: 'path__group', 'data-nowrap': true, text: t.local }),
      el('ol', { class: 'path__list' }, lower),
    ]);
  }

  function trophy() {
    var span = el('span', { class: 'champ__trophy', 'aria-hidden': 'true' });
    span.innerHTML =
      '<svg viewBox="0 0 64 64">' +
      '<path d="M18 8h28v12a14 14 0 0 1-28 0z" fill="#ffd95c" stroke="#b37400" stroke-width="2.5"/>' +
      '<path d="M18 12H9v4a9 9 0 0 0 10 9M46 12h9v4a9 9 0 0 1-10 9" fill="none" stroke="#b37400" stroke-width="3"/>' +
      '<path d="M28 34h8v10h-8z" fill="#ffb300"/>' +
      '<path d="M20 52h24l-3-8H23z" fill="#ffd95c" stroke="#b37400" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M32 13l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#fff6c8"/>' +
      '</svg>';
    return span;
  }

  // いちばん上の段の見出し（「全国優勝！」「春秋連覇！」「前後期完全優勝！」）。長い名前は少し小さくする
  var LONG_TOP = 5;

  // 結果の大きな一言
  // 限界突破（M14 の X5）の能力の名前（「ミート・パワー」）
  function brkNames(brk) {
    return brk.stats.map(function (k) { return ui.statLabel(k); }).join('・');
  }

  function brkWord() {
    return Dopa.config.breakthrough.label + '！';
  }

  function announce(ev, t, brk) {
    var top = tiers().length - 1;
    var champion = ev.tier === top;
    var growth = Math.round(ev.growth * 10) / 10;
    var big = champion ? ui.tierLabel(top, ev.stage) + '！' : ui.tierLabel(ev.tier, ev.stage);
    var cls = 'announce tres' + (champion ? ' tres--champ' : ev.tier > 0 ? ' announce--win' : ' announce--lose');
    if (champion && Array.from(big).length > LONG_TOP + 1) cls += ' tres--long';
    var anim = champion || ev.upset ? 'fx-gone fx-slam' : ev.tier > 0 && !ev.choked ? 'fx-gone' : 'fx-gone fx-fade';
    return ui.beats.mark(el('div', { class: cls, 'data-tier-result': String(ev.tier) }, [
      champion ? trophy() : null,
      champion ? el('p', { class: 'tres__name', text: t.league ? t.title : ev.nationalName }) : null,
      el('p', { class: 'announce__big', text: big }),
      el('div', { class: 'tres__tags' }, [
        ev.role === 'bench' ? el('span', { class: 'tag tag--bench', 'data-role': 'bench', 'data-nowrap': true, text: 'ベンチ入りで出場' }) : null,
        ev.upset ? el('span', { class: 'tag tag--gold', 'data-nowrap': true, text: '下剋上！' }) : null,
        ev.choked
          ? el('span', { class: 'tag tag--minus tag--wrap', text: '本番に弱い…本来は' + ui.tierLabel(ev.naturalTier, ev.stage) })
          : null,
        brk ? ui.beats.mark(el('span', { class: 'tag tag--brk tag--wrap', 'data-brk': brk.stats.join(' '), text: brkWord() + brkNames(brk) }), 'brk', 'fx-gone') : null,
      ]),
      el('p', { class: 'announce__sub', text: growth > 0 ? '全能力 +' + growth : '能力の伸びなし' }),
      // M9（D-074）：ベンチ入りで出た大会は、伸びとスカウトの評価が半分（伸びの数は ev.growth をそのまま出す）
      ev.role === 'bench' ? el('p', { class: 'tres__bench', 'data-role': 'bench', text: 'ベンチ入りの大会は、伸びとスカウトの評価が半分' }) : null,
    ]), 'result', anim);
  }

  // 演出の拍（ミリ秒。見た目の値）。CLIMB[i] は i 段目に上がる時刻（上の段ほど間が長い）
  var CLIMB = [0, 500, 1080, 1760, 2600];
  var CHOKE_GAP = 650; // 本来の段から1段落ちるまで
  var RESULT_GAP = { normal: 600, choke: 750, champion: 850 };
  var CHAMP_SETTLE = 1100;

  // リール：0 段目は「試合開始」（リーグ戦は「開幕」）、i + 1 段目に段 i の名前。
  // いちばん下の段（地方大会で敗退・リーグ4位以下）は、本番に弱いで落ちたときだけ止まる
  var REEL_START = { cup: '試合開始', league: '開幕' };
  function reelLabels(t) {
    return [REEL_START[t.format] || REEL_START.cup].concat(tiers().map(function (x, i) { return ui.tierLabel(i, t.stage); }));
  }

  function reelStop(ev) {
    return ev.tier === 0 && !ev.choked ? 0 : ev.tier + 1;
  }

  function tourBeats(section, ev, reel, brk) {
    var top = tiers().length - 1;
    var climb = ev.choked ? ev.naturalTier : ev.tier;
    var beats = [];
    function cur(i, k) {
      return function () {
        ui.beats.reelTo(reel, k);
        Array.prototype.forEach.call(section.querySelectorAll('.path__step'), function (n) {
          n.classList.toggle('fx-cur', n.getAttribute('data-tier') === String(i));
        });
      };
    }
    for (var i = 0; i <= climb; i++) {
      beats.push({ name: 't' + i, at: CLIMB[Math.min(i, CLIMB.length - 1)] + Math.max(0, i - CLIMB.length + 1) * CLIMB[1], sound: i ? 'holdTick' : 'start', level: i, fn: cur(i, i && i + 1) });
    }
    var t = beats[beats.length - 1].at;
    if (climb === 0) t = CLIMB[1];
    if (ev.choked) {
      t += CHOKE_GAP;
      beats.push({ name: 'choke', at: t, sound: 'zoneEnd', reveal: true, fn: cur(ev.tier, ev.tier + 1) });
    }
    var champion = ev.tier === top;
    t += ev.choked ? RESULT_GAP.choke : champion ? RESULT_GAP.champion : RESULT_GAP.normal;
    var b = { name: 'result', at: t, reveal: true };
    if (champion) b.fx = 'champion';
    else if (ev.upset) b.fx = 'homeRun';
    else b.sound = ev.tier > 0 && !ev.choked ? 'bigStop' : 'stop';
    b.climax = !!b.fx;
    beats.push(b);
    if (brk) {
      // 限界突破：結果の光が落ち着いてから出し、BRK.show で消す（2秒まで）。動きを減らす設定では reduceAt の時刻（短く）
      var at = t + (champion ? BRK.gap.champion : BRK.gap.normal);
      var rat = Math.round(t * ui.beats.REDUCE) + BRK.reduce.gap;
      beats.push({ name: 'brk', at: at, reduceAt: rat, sound: BRK.sound, vib: BRK.vib });
      beats.push({ name: 'brk-end', at: at + BRK.show, reduceAt: rat + BRK.reduce.show });
    }
    return beats;
  }

  // 限界突破の見せ場の時刻（ミリ秒。見た目の値）。gap は結果から出すまで、show は出している長さ（2秒まで。D-155 (3)）
  var BRK = { gap: { normal: 700, champion: 1500 }, show: 1700, reduce: { gap: 0, show: 450 }, sound: 'grandSlam', vib: 'homeRun' };
  ui.brkFx = BRK;

  // 限界突破の見せ場（真ん中に出す層。演出の間だけの層で、拍 brk のあいだ見せ〔.tour[data-fx-beat="brk"]〕、brk-end で消す。
  // 読み上げは結果の札が受け持つ）
  function brkShow(brk) {
    return ui.beats.until('brk-end', 'brk', [
      el('div', { class: 'brk__box' }, [
        el('span', { class: 'brk__rays' }),
        el('div', { class: 'brk__card' }, [
          el('p', { class: 'brk__big', 'data-nowrap': true, text: brkWord() }),
          el('p', { class: 'brk__stats', text: brkNames(brk) }),
        ]),
      ]),
    ]);
  }

  var NEXT_LABELS = { regular: 'つぎの年へ', play: 'つぎの年へ', school: '進学先選びへ', draft: 'ドラフト会議へ', result: '結果へ' };

  // V2（T-1107）：スピンのボタンを押しっぱなしのとき、大会を越えて次の年へ続ける。
  // 勝ち上がりの演出は ui.playAuto.tourSkipMs のあいだ見せてから早送りし（いちばん上の段と下剋上は早送りしない）、
  // 演出が終わったら（fxend）ui.playAuto.afterTournament が結果を読む間を置いて次の年へ進める。
  // 押していないとき（ふつうのタップの流れ）と見本では何もしない。戻り値は後片付けの関数（なければ null）
  function chain(section, ev, ctx, brk) {
    var auto = ui.playAuto;
    if (ctx.fxFreeze || !auto || !auto.pressing || !auto.pressing()) return null;
    // 限界突破の年は（いちばん上の段・下剋上と同じく）押しっぱなしでも早送りしない
    var ms = brk ? null : auto.tourSkipMs(ev);
    var timer = ms === null || ms === undefined ? null : setTimeout(function () {
      timer = null;
      if (auto.pressing() && section.isConnected) ui.beats.skip();
    }, ms);
    function onEnd() {
      section.removeEventListener('fxend', onEnd);
      auto.afterTournament();
    }
    section.addEventListener('fxend', onEnd);
    return function () {
      if (timer) clearTimeout(timer);
      timer = null;
      section.removeEventListener('fxend', onEnd);
    };
  }

  ui.registerScreen('tournament', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player) return ui.show('title');
      var ev = ui.findEvent(ctx.events, 'tournament');
      var brk = ev ? ui.findEvent(ctx.events, 'breakthrough') : null;
      var body;
      var button;
      var title;
      var sub;
      var t;
      var champion = false;
      if (ev) {
        t = info(ev);
        champion = ev.tier === tiers().length - 1;
        title = t.league ? t.title : ev.localName;
        sub = [Dopa.view.gradeLabel(ev.stage, ev.year) + '　', ui.nameEl('span', null, state.player.name, 'inline')];
        // M11（V5）：球速の km/h はその大会の年の段階の式
        var gains = ev.growth > 0 ? ui.beats.mark(ui.statList(state.player.stats, state.player.kind, { compact: true, gains: ev.gains, stage: ev.stage }), 'result', 'fx-gone') : null;
        var reel = ui.beats.reel(reelLabels(t), reelStop(ev), 'tour__reel');
        body = [
          path(t, ev),
          ui.beats.until('result', 'fx-box', [el('p', { class: 'fx-box__label', 'data-nowrap': true, text: t.league ? t.leagueHead : ev.localName }), reel]),
          announce(ev, t, brk),
          gains,
        ];
        var next = ui.screenFor(state, ctx.events);
        button = ui.button(NEXT_LABELS[next] || 'つぎへ', function () { ui.proceed(); }, { primary: true, action: 'next' });
      } else {
        // 大会の前（pending）のまま開かれた：その場で大会を行い、結果の画面を描き直す（U1）
        var pending = state.pending;
        if (!pending || pending.type !== 'playTournament') return ui.show('title');
        if (ui.act({ type: 'playTournament' }, { stay: 'tournament', extra: ctx.fxFreeze ? { fxFreeze: ctx.fxFreeze } : null })) return null;
        // 送れなかった（ui.act が知らせを出した）：もう一度送るボタンだけ置く
        t = info(pending);
        title = t.league ? t.title : pending.localName;
        sub = [Dopa.view.gradeLabel(pending.stage, pending.year) + '　', ui.nameEl('span', null, state.player.name, 'inline')];
        body = [path(t, null)];
        button = ui.button('大会へ', function () {
          ui.act({ type: 'playTournament' }, { stay: 'tournament' });
        }, { primary: true, action: 'play' });
      }
      var section = root.appendChild(
        el('section', { class: 'screen tour', 'data-format': t.format, 'data-role': ev ? ev.role || null : (state.pending && state.pending.role) || null, 'data-done': ev ? '1' : null, 'data-champion': champion ? '1' : null, 'data-brk': brk ? brk.stats.join(' ') : null }, [
          ui.head(title, sub),
          // T-1319：中身が下のボタンに重ならないこと（ui.fitProblems）を測る印
          el('div', { class: 'body tour__body', 'data-fit-body': true }, body),
          ui.foot([button]),
          brk ? brkShow(brk) : null,
        ]),
      );
      if (!ev) return null;
      var stopBeats = ui.beats.start(section, tourBeats(section, ev, section.querySelector('.tour__reel'), brk), ctx, champion ? CHAMP_SETTLE : undefined);
      var stopChain = chain(section, ev, ctx, brk);
      if (!stopChain) return stopBeats;
      return function () {
        stopChain();
        if (stopBeats) stopBeats();
      };
    },
  });

  // ---- 見本（?screen=tournament&preset=…） ----

  function tournamentScene(params, label, test, play) {
    var scene = ui.findScene(params, {
      play: play,
      match: function (prev, r, action) {
        if (action.type !== 'playTournament') return false;
        var ev = ui.findEvent(r.events, 'tournament');
        return !!ev && test(ev, r);
      },
    });
    return ui.useScene(scene) ? null : ui.sceneMissing(label);
  }

  var ELITE = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } };
  var POOR = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };

  // 地方大会の途中で負けた結果（ふつうの結果）
  ui.registerPreset('tournament', 'result', function (params) {
    return tournamentScene(params, '地方大会ベスト8', function (ev) {
      return ev.format !== 'league' && ev.tier === 1 && !ev.upset && !ev.choked;
    });
  });

  // 地方大会で敗退
  ui.registerPreset('tournament', 'out', function (params) {
    return tournamentScene(params, '地方大会で敗退', function (ev) {
      return ev.format !== 'league' && ev.tier === 0;
    });
  });

  // 全国ベスト8（全国大会の段まで点く）
  ui.registerPreset('tournament', 'national', function (params) {
    return tournamentScene(params, '全国ベスト8', function (ev) {
      return ev.format !== 'league' && ev.tier === tiers().length - 2;
    }, ELITE);
  });

  // 全国優勝（最大の扱い）。championScene は下の演出の見本と共通
  ui.registerPreset('tournament', 'champion', function (params) {
    return championScene(params);
  });

  // 貧乏校の下剋上
  ui.registerPreset('tournament', 'upset', function (params) {
    return tournamentScene(params, '下剋上', function (ev) {
      return ev.upset;
    }, POOR);
  });

  // 本番に弱いで1段下がった
  function chokedScene(params) {
    return tournamentScene(params, '本番に弱いで下がった大会', function (ev) {
      return ev.choked;
    });
  }
  ui.registerPreset('tournament', 'choked', chokedScene);

  // リーグ戦（M7、D-063）。大学のリーグ戦の結果（順位が上がる見せ方。いちばん上の段ではない）
  function isLeague(ev) {
    return ev.format === 'league';
  }
  ui.registerPreset('tournament', 'league-univ', function (params) {
    return tournamentScene(params, '大学のリーグ戦', function (ev) {
      return isLeague(ev) && ev.stage === 'university' && ev.tier >= 2 && ev.tier < tiers().length - 1 && !ev.choked;
    });
  });

  // 社会人のリーグ戦の結果
  ui.registerPreset('tournament', 'league-work', function (params) {
    return tournamentScene(params, '社会人のリーグ戦', function (ev) {
      return isLeague(ev) && ev.stage !== 'university' && ev.tier >= 1 && ev.tier < tiers().length - 1 && !ev.choked;
    });
  });

  // リーグ戦のいちばん上の段（春秋連覇か前後期完全優勝）。最大の演出の止まった形
  ui.registerPreset('tournament', 'league-champion', function (params) {
    return tournamentScene(params, 'リーグ戦のいちばん上の段', function (ev) {
      return isLeague(ev) && ev.tier === tiers().length - 1;
    });
  });

  // M15 の Y2（T-1509）：小1〜小5のレギュラーの年の大会（ベンチ入りが出られる学年 benchTournamentFromYear より前。
  // 演出は今の小学の大会と同じ）。勝ち上がった年を先に探す
  function kidsEarly(ev) {
    var from = (Dopa.config.schools.types.kids || {}).benchTournamentFromYear;
    return ev.stage === 'elementary' && ev.role === 'regular' && typeof from === 'number' && ev.year < from;
  }
  ui.registerPreset('tournament', 'kids', function (params) {
    var r = tournamentScene(params, '小1〜小5の大会', function (ev) { return kidsEarly(ev) && ev.tier >= 1; });
    return r ? tournamentScene(params, '小1〜小5の大会', kidsEarly) : null;
  });

  // M9（D-074）：ベンチ入りで出た大会の結果（伸び・評価が半分であることがわかる形）。伸びのあった大会を選ぶ
  ui.registerPreset('tournament', 'bench', function (params) {
    return tournamentScene(params, 'ベンチ入りの大会', function (ev) {
      return ev.role === 'bench' && ev.growth > 0 && ev.format !== 'league';
    }, ELITE);
  });

  // T-1319（D-139）：いちばん上の段をベンチ入りで出た大会（トロフィー・ベンチ入りの札と一言・能力の一覧が全部そろう、
  // 大会の画面でいちばん背の高い最後の形）。トーナメントとリーグ戦の2つ
  ui.registerPreset('tournament', 'champion-bench', function (params) {
    return tournamentScene(params, 'ベンチ入りで全国優勝', function (ev) {
      return ev.format !== 'league' && ev.role === 'bench' && ev.growth > 0 && ev.tier === tiers().length - 1;
    }, ELITE);
  });
  ui.registerPreset('tournament', 'league-champion-bench', function (params) {
    return tournamentScene(params, 'ベンチ入りでリーグ戦のいちばん上の段', function (ev) {
      return isLeague(ev) && ev.role === 'bench' && ev.growth > 0 && ev.tier === tiers().length - 1;
    }, ELITE);
  });

  // 演出（T-403）の途中。全国優勝の場面で、勝ち上がっている最中（fx-climb：地方大会優勝まで）、
  // 全国優勝の段に届いた瞬間（fx-top）、結果が出て光った瞬間（fx-champion）。本番に弱いで1段落ちた瞬間（fx-choke）
  function championScene(params) {
    return tournamentScene(params, '全国優勝', function (ev) {
      return ev.format !== 'league' && ev.tier === tiers().length - 1;
    }, ELITE);
  }
  [['fx-climb', 't2'], ['fx-top', 't' + (tiers().length - 1)], ['fx-champion', 'result']].forEach(function (p) {
    ui.registerPreset('tournament', p[0], function (params) {
      return championScene(params) || { fxFreeze: p[1] };
    });
  });
  ui.registerPreset('tournament', 'fx-choke', function (params) {
    return chokedScene(params) || { fxFreeze: 'choke' };
  });

  // ---- 限界突破（M14 の X5、T-1413） ----
  // brk：突破の起きた大会の終わりの形（結果の札に「限界突破！能力の名前」）。brk-show：見せ場の途中（拍 brk で止めた形）
  function brkScene(params) {
    return ui.useScene(ui.breakthroughScene(params)) ? null : ui.sceneMissing('限界突破');
  }
  ui.registerPreset('tournament', 'brk', brkScene);
  ui.registerPreset('tournament', 'brk-show', function (params) {
    return brkScene(params) || { fxFreeze: 'brk' };
  });

  // brk-multi・brk-multi-show：同じ年に2つ以上の能力が突破した形（1回にまとめて出す）。通しプレイでは稀なので、
  // 突破の起きた大会の直前の局面で、まだ突破していない能力のうち高い順に1つを壁（モードの上限）に置いてから大会を行う
  // （見本の都合で能力を動かすだけ。突破するかどうか・どの能力かはエンジンが決める）
  function brkMultiScene(params) {
    var scene = ui.breakthroughScene(params);
    if (!scene) return ui.sceneMissing('限界突破');
    var prev = JSON.parse(JSON.stringify(scene.prev));
    var p = prev.player;
    var done = (p.breakthroughs || []).concat(ui.findEvent(scene.events, 'breakthrough').stats);
    var keys = Dopa.config.player.stats[p.kind].filter(function (k) { return done.indexOf(k) < 0; });
    keys.sort(function (a, b) { return p.stats[b] - p.stats[a]; });
    if (keys.length) p.stats[keys[0]] = Math.max(p.stats[keys[0]], Dopa.engine.statCapOf(p, keys[0], prev.mode));
    var r = Dopa.engine.step(prev, scene.action);
    var b = ui.findEvent(r.events, 'breakthrough');
    if (!b || b.stats.length < 2) {
      ui.useScene(scene);
      return ui.sceneMissing('2つ以上の能力の限界突破');
    }
    ui.useScene({ state: r.state, events: r.events, seed: scene.seed });
    return null;
  }
  ui.registerPreset('tournament', 'brk-multi', brkMultiScene);
  ui.registerPreset('tournament', 'brk-multi-show', function (params) {
    return brkMultiScene(params) || { fxFreeze: 'brk' };
  });
})();
