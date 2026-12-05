// 大会（T-205。勝ち上がりの動きと全国優勝の演出は T-403）。
// 行動の前：pending の大会名（地方大会と全国大会）と、地方大会から全国優勝までの段の道のり、「大会に挑む」。
// 行動のあと：tournament イベントの結果の段まで道のりを点け、結果を大きく見せる。全国優勝は最大の扱い（金色の帯とトロフィー）。
// 下剋上（upset）、本番に弱いで下がったこと（choked、naturalTier）、伸びた能力（gains）も見せる。
// 大会名は pending・イベントの名前を使う。規則は持たない（段の名前は config.tournament.tiers）。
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
    function rung(i) {
      var cls = 'path__step';
      if (reached !== null && i <= reached) cls += ' path__step--on';
      if (i === reached) cls += ' path__step--here';
      if (i === natural) cls += ' path__step--lost';
      if (i === top) cls += ' path__step--top';
      return el('li', { class: cls, 'data-tier': String(i) }, [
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
    return el('div', { class: cls, 'data-tier-result': String(ev.tier) }, [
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
    ]);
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
        var gains = ev.growth > 0 ? ui.statList(state.player.stats, state.player.kind, { compact: true, gains: ev.gains }) : null;
        body = [path({ local: ev.localName, national: ev.nationalName }, ev), announce(ev), gains];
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
      root.appendChild(
        el('section', { class: 'screen tour', 'data-done': ev ? '1' : null, 'data-champion': champion ? '1' : null }, [
          ui.head(title, sub),
          el('div', { class: 'body tour__body' }, body),
          ui.foot([button]),
        ]),
      );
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

  // 全国優勝（最大の扱い）
  ui.registerPreset('tournament', 'champion', function (params) {
    return tournamentScene(params, '全国優勝', function (ev) {
      return ev.tier === tiers().length - 1;
    }, ELITE);
  });

  // 貧乏校の下剋上
  ui.registerPreset('tournament', 'upset', function (params) {
    return tournamentScene(params, '下剋上', function (ev) {
      return ev.upset;
    }, POOR);
  });

  // 本番に弱いで1段下がった（仮のエンジンでは起きない。そのときはふつうの結果を出して画面に知らせる）
  ui.registerPreset('tournament', 'choked', function (params) {
    var missing = tournamentScene(params, '本番に弱いで下がった大会', function (ev) {
      return ev.choked;
    });
    if (missing) {
      tournamentScene(params, '大会', function () {
        return true;
      });
    }
    return missing;
  });
})();
