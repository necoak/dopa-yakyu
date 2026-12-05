// レギュラー発表（T-205。動きは T-403）。年の始めの短い画面。
// 出すとき（app.js の screenFor、D-032）：events に regularCheck があるか、貧乏校の大当たり年・外れ年（poorLuck）があるとき。
// 見せる順（D-032）：前の年のスピンの結果はプレイ画面で見せ終わっているので、ここでは年の始めの出来事だけ
// （最後の yearStarted より後の regularCheck・poorLuck・zone。入学した年は stageStarted も）。
// 規則は持たない。確率・倍率はイベントの値を見せるだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 貧乏校のその年のひとこと（企画書「種類ごとの違い」の表の言葉。見た目だけの対応）
  var LUCK_FLAVOR = { jackpot: '伝説のOBがコーチに来た！', normal: 'いつもどおりの練習', bust: '部費が尽きた…' };

  function luckDef(id) {
    var list = Dopa.config.schools.poorLuck;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function fmtMult(v) {
    return '×' + (Math.round(v * 100) / 100).toFixed(1);
  }

  // 最後の yearStarted から後の出来事（入学した年は、その前の stageStarted も）
  function yearEvents(events) {
    var list = events || [];
    var from = -1;
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].type === 'yearStarted') {
        from = i;
        break;
      }
    }
    if (from < 0) return { year: null, started: null, rest: list };
    var started = from > 0 && list[from - 1] && list[from - 1].type === 'stageStarted' ? list[from - 1] : null;
    return { year: list[from], started: started, rest: list.slice(from + 1) };
  }

  function regularBlock(check) {
    if (!check) return null;
    var cls;
    var big;
    var sub;
    if (check.guaranteed) {
      cls = 'sure';
      big = 'レギュラー確定';
      sub = '入ってすぐレギュラー';
    } else if (check.success) {
      cls = 'win';
      big = 'レギュラー獲得！';
      sub = '確率 ' + ui.pct(check.chance) + ' をつかんだ';
    } else {
      cls = 'lose';
      big = 'ベンチスタート';
      sub = '確率 ' + ui.pct(check.chance) + ' にとどかず';
    }
    return el('div', { class: 'yr__regular yr__regular--' + cls, 'data-regular-result': cls }, [
      ui.icon('uniform', 'yr__regular-icon'),
      el('p', { class: 'yr__big', 'data-nowrap': true, text: big }),
      check.guaranteed ? null : ui.meter(check.chance, 'yr__meter' + (check.success ? ' meter--gold' : '')),
      el('p', { class: 'yr__sub', text: sub }),
    ]);
  }

  function luckBlock(ev) {
    if (!ev) return null;
    var def = luckDef(ev.luck);
    var label = def ? def.label : String(ev.luck);
    return el('div', { class: 'yr__luck yr__luck--' + ev.luck, 'data-luck': ev.luck }, [
      ui.icon('dice', 'yr__luck-icon'),
      el('span', { class: 'yr__luck-text' }, [
        el('span', { class: 'yr__luck-label', 'data-nowrap': true, text: label + (ev.luck === 'jackpot' ? '！' : '') }),
        el('span', { class: 'yr__luck-flavor', text: LUCK_FLAVOR[ev.luck] || '' }),
      ]),
      el('span', { class: 'yr__luck-mult' }, [
        el('span', { class: 'yr__luck-mult-label', 'data-nowrap': true, text: '練習の伸び' }),
        el('span', { class: 'yr__luck-mult-value', 'data-nowrap': true, text: fmtMult(ev.growthMult) }),
      ]),
    ]);
  }

  function zoneBlock(ev) {
    if (!ev) return null;
    var text = ui.eventText(ev);
    return el('div', { class: 'yr__zone yr__zone--' + ev.status, 'data-zone-status': ev.status }, [
      ui.icon('spark', 'yr__zone-icon'),
      el('span', { class: 'yr__zone-text', text: text }),
    ]);
  }

  ui.registerScreen('regular', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.career) return ui.show('title');
      var y = yearEvents(ctx.events);
      var check = ui.findEvent(y.rest, 'regularCheck');
      var luck = ui.findEvent(y.rest, 'poorLuck');
      var zone = ui.findEvent(y.rest, 'zone');
      var grade = y.year ? y.year.grade : Dopa.view.gradeLabel(state.career.stage, state.career.year);
      var mood = check ? (check.guaranteed ? 'sure' : check.success ? 'win' : 'lose') : luck ? luck.luck : 'none';

      root.appendChild(
        el('section', { class: 'screen yr', 'data-mood': mood }, [
          ui.statusBar(state),
          el('div', { class: 'body body--center yr__body' }, [
            el('div', { class: 'yr__head' }, [
              el('p', { class: 'yr__grade', 'data-nowrap': true, text: grade + 'の春' }),
              y.started ? el('p', { class: 'yr__enter', text: y.started.school.name + '（' + y.started.school.label + '）に入学' }) : null,
            ]),
            regularBlock(check),
            luckBlock(luck),
            zoneBlock(zone),
          ]),
          ui.foot([ui.button('今年のスロットへ', function () { ui.show('play'); }, { primary: true, action: 'next' })]),
        ]),
      );
    },
  });

  // ---- 見本（?screen=regular&preset=…） ----
  // 年の始めで止まった step（regular を出す step）のうち、条件に合うものを探す

  function yearScene(params, label, test, play) {
    var scene = ui.findScene(params, {
      play: play,
      match: function (prev, r) {
        return r.state.phase === 'spin' && ui.screenFor(r.state, r.events) === 'regular' && test(yearEvents(r.events).rest, r);
      },
    });
    return ui.useScene(scene) ? null : ui.sceneMissing(label);
  }

  function has(list, type, pred) {
    return list.some(function (e) { return e && e.type === type && (!pred || pred(e)); });
  }

  ui.registerPreset('regular', 'win', function (params) {
    return yearScene(params, 'レギュラー獲得', function (rest) {
      return has(rest, 'regularCheck', function (e) { return !e.guaranteed && e.success; }) && !has(rest, 'zone');
    });
  });

  ui.registerPreset('regular', 'lose', function (params) {
    return yearScene(params, 'ベンチスタート', function (rest) {
      return has(rest, 'regularCheck', function (e) { return !e.guaranteed && !e.success; });
    });
  });

  // 新設・貧乏の「1年目からレギュラー確定」（貧乏校ならその年の抽選も並ぶ）
  ui.registerPreset('regular', 'sure', function (params) {
    return yearScene(params, 'レギュラー確定', function (rest) {
      return has(rest, 'regularCheck', function (e) { return e.guaranteed; });
    }, { policy: 'smart', mode: 'normal', forcedSchools: { high: 'rising' } });
  });

  ui.registerPreset('regular', 'jackpot', function (params) {
    return yearScene(params, '貧乏校の大当たり年', function (rest) {
      return has(rest, 'poorLuck', function (e) { return e.luck === 'jackpot'; }) && !has(rest, 'regularCheck');
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
  });

  ui.registerPreset('regular', 'bust', function (params) {
    return yearScene(params, '貧乏校の外れ年', function (rest) {
      return has(rest, 'poorLuck', function (e) { return e.luck === 'bust'; }) && !has(rest, 'regularCheck');
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
  });

  // レギュラー判定とドパゾーン突入が同じ年
  ui.registerPreset('regular', 'zone', function (params) {
    return yearScene(params, 'ドパゾーン突入の年', function (rest) {
      return has(rest, 'regularCheck') && has(rest, 'zone', function (e) { return e.status === 'enter'; });
    });
  });
})();
