// 大会（T-205。勝ち上がりの動きと全国優勝の演出は T-403）。
// 行動の前：pending の大会名（地方大会と全国大会）と、地方大会から全国優勝までの段の道のり、「大会に挑む」。
// 行動のあと：tournament イベントの結果の段まで道のりを点け、結果を大きく見せる。全国優勝は最大の扱い（金色の帯とトロフィー）。
// 下剋上（upset）、本番に弱いで下がったこと（choked、naturalTier）、伸びた能力（gains）も見せる。
// 大会名は pending・イベントの名前を使う。規則は持たない（段の名前は config.tournament.tiers）。
// 演出（T-403、beats.js）：結果の段まで、大きなリール1本と道のりを地方大会から1段ずつ上げる（上の段ほど間を長く）。
// 本番に弱いで下がったときは、本来の段まで上げてから1段落とす。結果を出したあとに伸びた能力を見せる。
// 全国優勝は画面の光・振動・音（ui.fx.celebrate('champion')）とトロフィー、下剋上は光と帯。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 段の並びのうち、全国大会の段の始まり（config の段の並びで、地方大会優勝の次から全国大会）。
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

  // 段の道のり（上が全国優勝）。result がなければ全部消えた形
  function path(names, result) {
    var list = tiers();
    var top = list.length - 1;
    var split = nationalFrom();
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
        el('span', { class: 'path__label', 'data-nowrap': true, text: list[i].label }),
        i === natural ? el('span', { class: 'path__mark', 'data-nowrap': true, text: '本番に弱い' }) : null,
        i === reached && natural === null ? el('span', { class: 'path__mark path__mark--here', 'data-nowrap': true, text: 'ここまで' }) : null,
      ]);
    }
    var national = [];
    var local = [];
    for (var i = top; i >= 0; i--) (i >= split ? national : local).push(rung(i));
    return el('div', { class: 'path' + (result ? ' path--done' : '') }, [
      el('p', { class: 'path__group', 'data-nowrap': true, text: names.national }),
      el('ol', { class: 'path__list' }, national),
      el('p', { class: 'path__group', 'data-nowrap': true, text: names.local }),
      el('ol', { class: 'path__list' }, local),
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

  // 結果の大きな一言
  function announce(ev) {
    var top = tiers().length - 1;
    var champion = ev.tier === top;
    var growth = Math.round(ev.growth * 10) / 10;
    var cls = 'announce tres' + (champion ? ' tres--champ' : ev.tier > 0 ? ' announce--win' : ' announce--lose');
    var anim = champion || ev.upset ? 'fx-gone fx-slam' : ev.tier > 0 && !ev.choked ? 'fx-gone' : 'fx-gone fx-fade';
    return ui.beats.mark(el('div', { class: cls, 'data-tier-result': String(ev.tier) }, [
      champion ? trophy() : null,
      champion ? el('p', { class: 'tres__name', text: ev.nationalName }) : null,
      el('p', { class: 'announce__big', text: champion ? '全国優勝！' : ui.tierLabel(ev.tier) }),
      el('div', { class: 'tres__tags' }, [
        ev.upset ? el('span', { class: 'tag tag--gold', 'data-nowrap': true, text: '下剋上！' }) : null,
        ev.choked
          ? el('span', { class: 'tag tag--minus tag--wrap', text: '本番に弱い…本来は' + ui.tierLabel(ev.naturalTier) })
          : null,
      ]),
      el('p', { class: 'announce__sub', text: growth > 0 ? '全能力 +' + growth : '能力の伸びなし' }),
    ]), 'result', anim);
  }

  // 演出の拍（ミリ秒。見た目の値）。CLIMB[i] は i 段目に上がる時刻（上の段ほど間が長い）
  var CLIMB = [0, 500, 1080, 1760, 2600];
  var CHOKE_GAP = 650; // 本来の段から1段落ちるまで
  var RESULT_GAP = { normal: 600, choke: 750, champion: 850 };
  var CHAMP_SETTLE = 1100;

  // リール：0 段目は「試合開始」、i + 1 段目に段 i の名前。地方大会で敗退は、本番に弱いで落ちたときだけ止まる
  function reelLabels() {
    return ['試合開始'].concat(tiers().map(function (t) { return t.label; }));
  }

  function reelStop(ev) {
    return ev.tier === 0 && !ev.choked ? 0 : ev.tier + 1;
  }

  function tourBeats(section, ev, reel) {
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
    return beats;
  }

  var NEXT_LABELS = { regular: 'つぎの年へ', play: 'つぎの年へ', school: '進学先選びへ', draft: 'ドラフト会議へ', result: '結果へ' };

  ui.registerScreen('tournament', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player) return ui.show('title');
      var ev = ui.findEvent(ctx.events, 'tournament');
      var body;
      var button;
      var title;
      var sub;
      var champion = false;
      if (ev) {
        champion = ev.tier === tiers().length - 1;
        title = ev.localName;
        sub = Dopa.view.gradeLabel(ev.stage, ev.year) + '　' + state.player.name;
        var gains = ev.growth > 0 ? ui.beats.mark(ui.statList(state.player.stats, state.player.kind, { compact: true, gains: ev.gains }), 'result', 'fx-gone') : null;
        var reel = ui.beats.reel(reelLabels(), reelStop(ev), 'tour__reel');
        body = [
          path({ local: ev.localName, national: ev.nationalName }, ev),
          ui.beats.until('result', 'fx-box', [el('p', { class: 'fx-box__label', 'data-nowrap': true, text: ev.localName }), reel]),
          announce(ev),
          gains,
        ];
        var next = ui.screenFor(state, ctx.events);
        button = ui.button(NEXT_LABELS[next] || 'つぎへ', function () { ui.proceed(); }, { primary: true, action: 'next' });
      } else {
        var pending = state.pending;
        if (!pending || pending.type !== 'playTournament') return ui.show('title');
        title = pending.localName;
        sub = Dopa.view.gradeLabel(pending.stage, pending.year) + '　' + state.player.name;
        body = [
          path({ local: pending.localName, national: pending.nationalName }, null),
          el('p', { class: 'tour__goal' }, [ui.icon('trophy'), el('span', { text: 'めざせ ' + pending.nationalName + ' 優勝' })]),
        ];
        button = ui.button('大会に挑む', function () {
          ui.act({ type: 'playTournament' }, { stay: 'tournament' });
        }, { primary: true, action: 'play' });
      }
      var section = root.appendChild(
        el('section', { class: 'screen tour', 'data-done': ev ? '1' : null, 'data-champion': champion ? '1' : null }, [
          ui.head(title, sub),
          el('div', { class: 'body tour__body' }, body),
          ui.foot([button]),
        ]),
      );
      return ev ? ui.beats.start(section, tourBeats(section, ev, section.querySelector('.tour__reel')), ctx, champion ? CHAMP_SETTLE : undefined) : null;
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
      return ev.tier === 1 && !ev.upset && !ev.choked;
    });
  });

  // 地方大会で敗退
  ui.registerPreset('tournament', 'out', function (params) {
    return tournamentScene(params, '地方大会で敗退', function (ev) {
      return ev.tier === 0;
    });
  });

  // 全国ベスト8（全国大会の段まで点く）
  ui.registerPreset('tournament', 'national', function (params) {
    return tournamentScene(params, '全国ベスト8', function (ev) {
      return ev.tier === tiers().length - 2;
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

  // 演出（T-403）の途中。全国優勝の場面で、勝ち上がっている最中（fx-climb：地方大会優勝まで）、
  // 全国優勝の段に届いた瞬間（fx-top）、結果が出て光った瞬間（fx-champion）。本番に弱いで1段落ちた瞬間（fx-choke）
  function championScene(params) {
    return tournamentScene(params, '全国優勝', function (ev) {
      return ev.tier === tiers().length - 1;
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
})();
