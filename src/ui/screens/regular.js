// レギュラー発表（T-205。動きは T-403、beats.js）。年の始めの短い画面。
// 演出：取れたか取れなかったかは、確率の棒が伸びる間「発表…」で少し引っ張ってから出す。
// 貧乏校の大当たり年は帯がドンと出て光る、外れ年はしょんぼり沈む。ドパゾーンの出入りは最後。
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
    var mark = ui.beats.mark;
    return mark(el('div', { class: 'yr__regular yr__regular--' + cls, 'data-regular-result': cls }, [
      ui.icon('uniform', 'yr__regular-icon'),
      mark(el('p', { class: 'yr__big', 'data-nowrap': true, text: big }), 'check', 'fx-gone' + (check.success ? ' fx-slam' : ' fx-fade')),
      ui.beats.until('check', 'yr__big yr__drum', [el('span', { 'data-nowrap': true, text: 'レギュラー発表' })]),
      check.guaranteed ? null : ui.meter(check.chance, 'yr__meter' + (check.success ? ' meter--gold' : '')),
      mark(el('p', { class: 'yr__sub', text: sub }), 'check'),
    ]), 'check', 'fx-lit');
  }

  function luckBlock(ev) {
    if (!ev) return null;
    var def = luckDef(ev.luck);
    var label = def ? def.label : String(ev.luck);
    var anim = ev.luck === 'jackpot' ? 'fx-slam' : ev.luck === 'bust' ? 'fx-droop' : '';
    return ui.beats.mark(el('div', { class: 'yr__luck yr__luck--' + ev.luck, 'data-luck': ev.luck }, [
      ui.icon('dice', 'yr__luck-icon'),
      el('span', { class: 'yr__luck-text' }, [
        el('span', { class: 'yr__luck-label', 'data-nowrap': true, text: label + (ev.luck === 'jackpot' ? '！' : '') }),
        el('span', { class: 'yr__luck-flavor', text: LUCK_FLAVOR[ev.luck] || '' }),
      ]),
      el('span', { class: 'yr__luck-mult' }, [
        el('span', { class: 'yr__luck-mult-label', 'data-nowrap': true, text: '練習の伸び' }),
        el('span', { class: 'yr__luck-mult-value', 'data-nowrap': true, text: fmtMult(ev.growthMult) }),
      ]),
    ]), 'luck', 'fx-gone ' + anim);
  }

  // 貧乏校の年の抽選を待つ間の表示
  function luckRoll(ev) {
    if (!ev) return null;
    return ui.beats.until('luck', 'yr__luck yr__luck-roll', [
      ui.icon('dice', 'yr__luck-icon'),
      el('span', { class: 'yr__luck-label', 'data-nowrap': true, text: '今年の部は…' }),
    ]);
  }

  function zoneBlock(ev) {
    if (!ev) return null;
    var text = ui.eventText(ev);
    return ui.beats.mark(el('div', { class: 'yr__zone yr__zone--' + ev.status, 'data-zone-status': ev.status }, [
      ui.icon('spark', 'yr__zone-icon'),
      el('span', { class: 'yr__zone-text', text: text }),
    ]), 'zone', ev.status === 'end' ? 'fx-fade' : 'fx-slam');
  }

  // 拍（beats.js）。時刻はミリ秒（見た目の値）
  var DRUM = [0, 320, 640, 960]; // 発表の前に鳴らす音の時刻（最初は始まりの音）
  var CHECK_AT = 1300;
  var SURE_AT = 250;
  var LUCK_GAP = 600; // レギュラーの発表から貧乏校の年の発表まで
  var LUCK_ROLL = [300, 600];
  var LUCK_AT = 900;
  var ZONE_GAP = 650;
  var ZONE_SOUND = { enter: 'zoneEnter', continue: 'zoneContinue', end: 'zoneEnd' };

  function yearBeats(check, luck, zone, section) {
    var beats = [];
    var t = 0;
    if (check && !check.guaranteed) {
      DRUM.forEach(function (at, i) { beats.push({ name: 'r' + i, at: at, sound: i ? 'tick' : 'start' }); });
      beats.push({ name: 'check', at: CHECK_AT, sound: check.success ? 'homeRun' : 'stop', reveal: true });
      t = CHECK_AT;
    } else if (check) {
      beats.push({ name: 'check', at: SURE_AT, sound: 'bigStop', reveal: true });
      t = SURE_AT;
    }
    if (luck) {
      var from = check ? t + LUCK_GAP - LUCK_AT : 0;
      if (!check) beats.push({ name: 'l0', at: 0, sound: 'start' });
      LUCK_ROLL.forEach(function (at, i) { beats.push({ name: 'l' + (i + 1), at: from + at, sound: 'tick' }); });
      t = from + LUCK_AT;
      var b = { name: 'luck', at: t, reveal: true };
      if (luck.luck === 'jackpot') {
        b.fx = 'homeRun';
        b.climax = true;
      } else {
        b.sound = luck.luck === 'bust' ? 'zoneEnd' : 'stop';
      }
      beats.push(b);
    }
    if (zone) {
      beats.push({ name: 'zone', at: t + ZONE_GAP, sound: ZONE_SOUND[zone.status], fn: function () { section.removeAttribute('data-fx-zone-wait'); } });
    }
    // 拍の時刻の順に並べる（レギュラーと貧乏校の待ちが重なるとき）
    return beats.sort(function (a, b) { return a.at - b.at; });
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

      // 上の帯のレギュラー・ドパゾーンの印も、発表の拍まで隠す（突入の年は背景もゾーンにしない。beats.css）
      var bar = ui.statusBar(state);
      var badges = bar.querySelectorAll('.badge');
      if (check) ui.beats.mark(badges[0], 'check');
      var entering = zone && zone.status === 'enter';
      if (entering) ui.beats.mark(badges[1], 'zone');
      var section = root.appendChild(
        el('section', { class: 'screen yr', 'data-mood': mood, 'data-fx-zone-wait': entering ? '1' : null }, [
          bar,
          el('div', { class: 'body body--center yr__body' }, [
            el('div', { class: 'yr__head' }, [
              el('p', { class: 'yr__grade', 'data-nowrap': true, text: grade + 'の春' }),
              y.started ? el('p', { class: 'yr__enter', text: y.started.school.name + '（' + y.started.school.label + '）に入学' }) : null,
            ]),
            regularBlock(check),
            luckRoll(luck),
            luckBlock(luck),
            zoneBlock(zone),
          ]),
          ui.foot([ui.button('今年のスロットへ', function () { ui.show('play'); }, { primary: true, action: 'next' })]),
        ]),
      );
      return ui.beats.start(section, yearBeats(check, luck, zone, section), ctx);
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

  // 演出（T-403）の途中：発表を引っ張っている最中（fx-drum）と、貧乏校の年の抽選を待っている最中（fx-luck）
  ui.registerPreset('regular', 'fx-drum', function (params) {
    var r = yearScene(params, 'レギュラー獲得', function (rest) {
      return has(rest, 'regularCheck', function (e) { return !e.guaranteed && e.success; });
    });
    return r || { fxFreeze: 'r2' };
  });

  ui.registerPreset('regular', 'fx-luck', function (params) {
    var r = yearScene(params, '貧乏校の大当たり年', function (rest) {
      return has(rest, 'poorLuck', function (e) { return e.luck === 'jackpot'; }) && !has(rest, 'regularCheck');
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
    return r || { fxFreeze: 'l2' };
  });

  // レギュラー判定とドパゾーン突入が同じ年
  ui.registerPreset('regular', 'zone', function (params) {
    return yearScene(params, 'ドパゾーン突入の年', function (rest) {
      return has(rest, 'regularCheck') && has(rest, 'zone', function (e) { return e.status === 'enter'; });
    });
  });
})();
