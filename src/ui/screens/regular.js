// レギュラー発表（T-205。動きは T-403、beats.js）。年の始めの短い画面。
// M9（D-074）：立場は3通り（レギュラー・ベンチ入り・ベンチ外）。regularCheck の role で出し分け、小学でも出る。section[data-role]。
// 演出：立場は、確率の棒が伸びる間「立場の発表」で少し引っ張ってから出す。
// 貧乏校の大当たり年は帯がドンと出て光る、外れ年はしょんぼり沈む。ドパゾーンの出入りは最後。
// 出すとき（app.js の screenFor、D-032。M9 の U1）：regularCheck があり、段階の最初の年で確定でないか立場が前の年から変わったとき、
// または貧乏校の大当たり年・外れ年（poorLuck）のとき。確定の学校の1年目と、立場が同じ年は出さない（ui.hasYearAnnouncement）。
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

  // 立場の発表（M9、D-074）。regularCheck の role で3通り：レギュラー（確定・獲得）・ベンチ入り・ベンチ外。
  // success が false でも role が 'bench' ならベンチ入りの発表（外れの演出にしない）。確率は イベントの chance・benchChance を見せるだけ
  function checkRole(check) {
    if (typeof check.role === 'string') return check.role;
    return check.success || check.guaranteed ? 'regular' : 'out';
  }

  function checkKind(check) {
    if (check.guaranteed) return 'sure';
    var role = checkRole(check);
    return role === 'regular' ? 'win' : role;
  }

  function chanceRow(label, chance, gold) {
    return el('span', { class: 'yr__odds-row' }, [
      el('span', { class: 'yr__odds-label', 'data-nowrap': true, text: label }),
      ui.meter(chance, 'yr__meter' + (gold ? ' meter--gold' : '')),
      el('span', { class: 'yr__odds-value', 'data-nowrap': true, text: ui.pct(chance) }),
    ]);
  }

  // 発表の確率（PO の決定 D-084 (3)、T-919）：進学先カードと同じく「レギュラー X%」と「ベンチ入り以上 Y%」。
  // X は roleChances.regular、Y は roleChances.regular + roleChances.bench（判定の前のその年の確率。エンジンの値）。
  // roleChances のない古いイベント（見本など）は、benchChance があれば Y = chance + (1 − chance) × benchChance、なければ X だけ
  function chancesOf(check) {
    var rc = check.roleChances;
    if (rc && typeof rc.regular === 'number' && typeof rc.bench === 'number') return { regular: rc.regular, benchUp: rc.regular + rc.bench };
    var x = check.chance;
    if (typeof check.benchChance === 'number') return { regular: x, benchUp: x + (1 - x) * check.benchChance };
    return { regular: x, benchUp: null };
  }
  ui.regularChances = chancesOf;

  function regularBlock(check) {
    if (!check) return null;
    var cls = checkKind(check);
    var chances = chancesOf(check);
    var big;
    var sub;
    if (cls === 'sure') {
      big = 'レギュラー確定';
      sub = '入ってすぐレギュラー';
    } else if (cls === 'win') {
      big = 'レギュラー獲得！';
      sub = '確率 ' + ui.pct(chances.regular) + ' をつかんだ';
    } else if (cls === 'bench') {
      big = 'ベンチ入り';
      sub = 'レギュラーにはとどかず。大会にはベンチから出る（伸びと評価は半分）';
    } else {
      big = 'ベンチ外';
      sub = 'レギュラーにもベンチ入りにもとどかず。今年は大会に出られない';
    }
    var odds = null;
    if (cls !== 'sure') {
      odds = el('span', { class: 'yr__odds' }, [
        chanceRow('レギュラー', chances.regular, cls === 'win'),
        chances.benchUp !== null ? chanceRow('ベンチ入り以上', chances.benchUp, cls === 'bench') : null,
      ]);
    }
    var mark = ui.beats.mark;
    var anim = cls === 'win' || cls === 'sure' ? ' fx-slam' : cls === 'bench' ? ' fx-fade' : ' fx-droop';
    return mark(el('div', { class: 'yr__regular yr__regular--' + cls, 'data-regular-result': cls, 'data-role': checkRole(check) }, [
      ui.icon('uniform', 'yr__regular-icon'),
      mark(el('p', { class: 'yr__big', 'data-nowrap': true, text: big }), 'check', 'fx-gone' + anim),
      ui.beats.until('check', 'yr__big yr__drum', [el('span', { 'data-nowrap': true, text: '立場の発表' })]),
      odds,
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

  // ev は ui.playFx.zoneNotice の知らせ（M12：同じ年の「終了」→「大当たりで突入」は再突入の1つ）
  function zoneBlock(ev) {
    if (!ev) return null;
    var text = ui.playFx.zoneText(ev);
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
  var ZONE_SOUND = { enter: 'zoneEnter', reenter: 'zoneEnter', continue: 'zoneContinue', end: 'zoneEnd' };

  function yearBeats(check, luck, zone, section) {
    var beats = [];
    var t = 0;
    if (check && !check.guaranteed) {
      DRUM.forEach(function (at, i) { beats.push({ name: 'r' + i, at: at, sound: i ? 'tick' : 'start' }); });
      var role = checkRole(check);
      beats.push({ name: 'check', at: CHECK_AT, sound: role === 'regular' ? 'homeRun' : role === 'bench' ? 'bigStop' : 'stop', reveal: true });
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
      // M12（Z2・Z3）：どの知らせを出すかは ui.playFx.zoneNotice の1か所で決める（再突入は1つにまとめる）
      var zone = ui.playFx.zoneNotice(ctx.events);
      var grade = y.year ? y.year.grade : Dopa.view.gradeLabel(state.career.stage, state.career.year);
      var mood = check ? checkKind(check) : luck ? luck.luck : 'none';
      // 立場（M9）：発表の立場。発表がない年（貧乏校の年の運だけ）は state の立場
      var role = check ? checkRole(check) : ui.roleOf(state.career);

      // 上の帯のレギュラー・ドパゾーンの印も、発表の拍まで隠す（突入の年は背景もゾーンにしない。beats.css）
      var bar = ui.statusBar(state);
      var badges = bar.querySelectorAll('.badge');
      if (check) ui.beats.mark(badges[0], 'check');
      var entering = zone && (zone.status === 'enter' || zone.status === 'reenter');
      // W5・M12（Z2）：この step のゾーンの知らせはここで見せたので、プレイ画面へ来たときに出し直さない（play-show.js）
      if (zone && ui.playShow && ui.playShow.markSeen) ui.playShow.markSeen(ctx.events);
      if (entering) ui.beats.mark(badges[1], 'zone');
      var section = root.appendChild(
        el('section', { class: 'screen yr', 'data-mood': mood, 'data-role': role, 'data-fx-zone-wait': entering ? '1' : null }, [
          bar,
          el('div', { class: 'body body--center yr__body' }, [
            el('div', { class: 'yr__head' }, [
              el('p', { class: 'yr__grade', 'data-nowrap': true, text: grade + 'の春' }),
              y.started ? el('p', { class: 'yr__enter', text: y.started.school.name + '（' + Dopa.view.schoolTypeLabel(y.started.school.type, y.started.stage) + '）に' + Dopa.view.stageWords(y.started.stage).join }) : null,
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

  // レギュラーに外れた（M9：ベンチ入りかベンチ外）
  ui.registerPreset('regular', 'lose', function (params) {
    return yearScene(params, 'レギュラーに外れた年', function (rest) {
      return has(rest, 'regularCheck', function (e) { return !e.guaranteed && !e.success; });
    });
  });

  // M9（D-074）：小学（少年野球チーム）の年の初めの立場の発表。レギュラーに外れてベンチ入りの形を先に探す
  function kidsCheck(pred) {
    return function (rest, r) {
      return r.state.career.stage === 'elementary' && has(rest, 'regularCheck', pred);
    };
  }
  ui.registerPreset('regular', 'kids', function (params) {
    var r = yearScene(params, '小学のベンチ入り', kidsCheck(function (e) { return e.role === 'bench'; }));
    return r ? yearScene(params, '小学の立場の発表', kidsCheck(null)) : null;
  });

  // M9：中学・高校・大学・社会人で、レギュラーに外れてベンチ入り（role: 'bench'）
  ui.registerPreset('regular', 'bench', function (params) {
    return yearScene(params, 'ベンチ入りの発表', function (rest, r) {
      return r.state.career.stage !== 'elementary' && has(rest, 'regularCheck', function (e) { return e.role === 'bench'; });
    });
  });

  // M9：レギュラーにもベンチ入りにも外れてベンチ外（role: 'out'）。強豪で探す
  ui.registerPreset('regular', 'out', function (params) {
    return yearScene(params, 'ベンチ外の発表', function (rest, r) {
      return r.state.career.stage !== 'elementary' && has(rest, 'regularCheck', function (e) { return e.role === 'out'; });
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } });
  });

  // 新設・貧乏の「1年目からレギュラー確定」。M9 の U1 で確定の1年目だけでは発表を出さなくなったので、
  // 貧乏校の1年目で、その年の抽選が大当たりか外れ（発表が出る年）を探す
  ui.registerPreset('regular', 'sure', function (params) {
    return yearScene(params, 'レギュラー確定', function (rest) {
      return has(rest, 'regularCheck', function (e) { return e.guaranteed; });
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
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

  // M12（Z3）：ゾーンが終わった年に、貧乏校の大当たり年でまた突入した（「ドパゾーン再突入！」1つにまとめる）
  ui.registerPreset('regular', 'zone-reenter', function (params) {
    return yearScene(params, 'ドパゾーン再突入の年', function (rest, r) {
      var n = ui.playFx.zoneNotice(r.events);
      return !!n && n.status === 'reenter';
    }, { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
  });
})();
