// 年の始めのガチャ（T-205。動きは T-403、beats.js。M15 の Y1・Y4 で T-1505 がガチャにした。docs/api.md 19.5）。
// - (Y1) レギュラー入りガチャ：確定でない学校で、まだレギュラーでない年は毎年。回す前に「レギュラー X%・ベンチ入り以上 Y%」
//   （roleChances。D-084 (3)）を見せ、段の札（ベンチ外・ベンチ入り・レギュラー）を下から1段ずつ光らせて、regularCheck.role で止める。
//   レギュラーを取った年は「レギュラー獲得！」で祝う。確定の学校の1年目は「レギュラー確定」の札だけ（無名校は同じ年の部費ガチャで出る）。
// - (Y4) 部費ガチャ：無名校の毎年。5段階（config.schools.poorLuck）の札を下（大ハズレ）から1段ずつ光らせ、poorLuck.luck で止める。
//   確率は poorLuck.probs（エンジンの値。ないときは出さない）。大ハズレには短く明るい「ガーン！」の演出。
// - 期待度の色（M13 の W5 の決まり）：段ごとの色はいつも同じ（ui.gacha.ROLE_COLORS・LUCK_COLORS）。光らせるのは止まる段まで
//   （止まる段より上の色は出さない。ガセなし）。1回は reveal まで 1300ms、終わるまで 1900ms（2秒まで）。長押しとタップで早送り、
//   動きを減らす設定では beats.js が時刻を縮める。押すのは今までどおり主ボタン「今年のスロットへ」の1回（回す操作は足さない）。
// 出すとき（app.js の ui.hasYearAnnouncement、D-167 (1)）。見せる順（D-032）：ガチャ → 部費 → ドパゾーンの出入り。
// ここでは最後の yearStarted より後の regularCheck・poorLuck・zone（入学した年は stageStarted も）を描く。
// 規則は持たない。確率・倍率・結果はイベントの値を見せるだけ（UI は乱数を引かない）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 無名校のその年のひとこと（企画書 Y4 の表の言葉。見た目だけの対応。表にない id は「ふつうの年」と同じ扱い）
  var LUCK_FLAVOR = {
    jackpot: '伝説のOBがコーチに来た！',
    good: 'OB会から差し入れ！',
    normal: 'いつもどおりの練習',
    bust: '部費が足りない…',
    bigBust: '部費が尽きた！ボール1箱でがんばる',
  };
  // 期待度の色（W5 の並び 青 → 緑 → 赤 → 金 → 虹 の上で、段が上ほど上の色。大ハズレだけ青の下の灰）
  var ROLE_COLORS = { out: 'blue', bench: 'green', regular: 'gold' };
  var LUCK_COLORS = { bigBust: 'gray', bust: 'blue', normal: 'green', good: 'gold', jackpot: 'rainbow' };
  var COLOR_LEVEL = { gray: 0, blue: 0, green: 1, red: 2, gold: 3, rainbow: 4 };
  var ROLE_ORDER = ['out', 'bench', 'regular'];

  function luckDef(id) {
    var list = Dopa.config.schools.poorLuck;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // 表にない id は「ふつうの年」と同じ扱い（api.md 19.1）
  function luckId(id) {
    return luckDef(id) ? id : 'normal';
  }

  // 小数2桁まで（1.25 → ×1.25、1 → ×1.0）
  function fmtMult(v) {
    return '×' + (Math.round(v * 100) / 100).toFixed(2).replace(/0$/, '');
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

  // 立場（M9、D-074）：regularCheck の role で3通り。role のない古いイベントは success から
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

  // ---- ガチャの段の札（下の段から右へ並ぶ。[data-on] は光った段、[data-hit] は止まった段） ----
  // tiers：[{ id, label, color, prob? }]（下の段から）。final：止まる段の番号
  function ladder(kind, tiers, final) {
    var node = el('ol', { class: 'gacha gacha--' + kind, 'data-gacha': kind, 'data-final': tiers[final].id, 'data-final-color': tiers[final].color }, tiers.map(function (t, i) {
      return el('li', { class: 'gacha__tier', 'data-tier': t.id, 'data-color': t.color, 'data-i': String(i) }, [
        el('span', { class: 'gacha__lamp', 'aria-hidden': 'true' }),
        el('span', { class: 'gacha__label', 'data-nowrap': true, text: t.label }),
        typeof t.prob === 'number' ? el('span', { class: 'gacha__prob', 'data-nowrap': true, text: ui.pct(t.prob) }) : null,
      ]);
    }));
    light(node, final, true);
    return node;
  }

  // k 段目まで光らせる（-1 は全部消す）。hit なら k 段目で止まった形
  function light(node, k, hit) {
    var list = node.children;
    for (var i = 0; i < list.length; i++) {
      if (i <= k) list[i].setAttribute('data-on', '');
      else list[i].removeAttribute('data-on');
      if (hit && i === k) list[i].setAttribute('data-hit', '');
      else list[i].removeAttribute('data-hit');
    }
    if (k >= 0) node.setAttribute('data-fx-color', list[k].getAttribute('data-color'));
    else node.removeAttribute('data-fx-color');
    if (hit) node.setAttribute('data-stopped', '');
    else node.removeAttribute('data-stopped');
  }

  function roleTiers() {
    return ROLE_ORDER.map(function (id) { return { id: id, label: Dopa.view.roleLabel(id), color: ROLE_COLORS[id] }; });
  }

  // 部費ガチャの段（config の並びは上の段から。下から並べ直す）。確率は poorLuck.probs（同じ並び）
  function luckTiers(ev) {
    var list = Dopa.config.schools.poorLuck;
    var probs = ev && Array.isArray(ev.probs) && ev.probs.length === list.length ? ev.probs : null;
    return list.map(function (l, i) {
      return { id: l.id, label: l.label.replace(/の?年$/, ''), color: LUCK_COLORS[l.id] || LUCK_COLORS.normal, prob: probs ? probs[i] : null };
    }).reverse();
  }

  function indexOf(tiers, id) {
    for (var i = 0; i < tiers.length; i++) if (tiers[i].id === id) return i;
    return 0;
  }

  function gachaTitle(icon, text) {
    return el('p', { class: 'yr__title', 'data-nowrap': true }, [ui.icon(icon, 'yr__title-icon'), el('span', { text: text })]);
  }

  // M15 の Y2（D-176 (4)）：ベンチ入りでも大会に出られない学年なら、その学年から出られる学年（config の
  // schools.types.<type>.benchTournamentFromYear。kids は小6）を返す。出られる学年・キーのない学校は null。
  // 段階と学年は yearStarted（なければ state）の値
  function benchNoTourFrom(state, y) {
    var c = state.career;
    var t = c && c.school && Dopa.config.schools.types[c.school.type];
    var from = t && t.benchTournamentFromYear;
    var year = y.year ? y.year.year : c.year;
    return typeof from === 'number' && year < from ? { stage: y.year ? y.year.stage : c.stage, year: from } : null;
  }

  function regularBlock(check, parts, noTour) {
    if (!check) return null;
    var cls = checkKind(check);
    var chances = chancesOf(check);
    var mark = ui.beats.mark;
    if (cls === 'sure') {
      return mark(el('div', { class: 'yr__regular yr__regular--sure', 'data-regular-result': cls, 'data-role': 'regular' }, [
        ui.icon('uniform', 'yr__regular-icon'),
        el('p', { class: 'yr__big', 'data-nowrap': true, text: 'レギュラー確定' }),
        el('p', { class: 'yr__sub', text: '入ってすぐレギュラー' }),
      ]), 'check', 'fx-slam');
    }
    var role = checkRole(check);
    var big;
    var sub;
    if (cls === 'win') {
      big = 'レギュラー獲得！';
      sub = '確率 ' + ui.pct(chances.regular) + ' をつかんだ';
    } else if (cls === 'bench') {
      big = 'ベンチ入り';
      sub = noTour
        // 語の途中で折らない（句の切れ目でだけ折る。T-1509 追加2）。textContent は1つの文のまま
        ? ['レギュラーにはとどかず。', '今年は', '大会に', '出られない', '（' + Dopa.view.roleLabel('bench') + 'で', '出られるのは', Dopa.view.gradeLabel(noTour.stage, noTour.year) + 'から）'].map(function (w) {
          return el('span', { class: 'nobr', text: w });
        })
        : 'レギュラーにはとどかず。大会にはベンチから出る（伸びと評価は半分）';
    } else {
      big = 'ベンチ外';
      sub = 'レギュラーにもベンチ入りにもとどかず。今年は大会に出られない';
    }
    var tiers = roleTiers();
    parts.roleLadder = ladder('role', tiers, indexOf(tiers, role));
    var anim = cls === 'win' ? ' fx-slam' : cls === 'bench' ? ' fx-fade' : ' fx-droop';
    return mark(el('div', { class: 'yr__regular yr__regular--' + cls, 'data-regular-result': cls, 'data-role': role }, [
      gachaTitle('uniform', 'レギュラー入りガチャ'),
      el('span', { class: 'yr__odds' }, [
        chanceRow('レギュラー', chances.regular, cls === 'win'),
        chances.benchUp !== null ? chanceRow('ベンチ入り以上', chances.benchUp, cls === 'bench') : null,
      ]),
      parts.roleLadder,
      mark(el('p', { class: 'yr__big', 'data-nowrap': true, text: big }), 'check', 'fx-gone' + anim),
      ui.beats.until('check', 'yr__big yr__drum', [el('span', { 'data-nowrap': true, text: '抽選中…' })]),
      mark(typeof sub === 'string' ? el('p', { class: 'yr__sub', text: sub }) : el('p', { class: 'yr__sub' }, sub), 'check'),
    ]), 'check', 'fx-lit');
  }

  function luckBlock(ev, parts) {
    if (!ev) return null;
    var id = luckId(ev.luck);
    var def = luckDef(id);
    var tiers = luckTiers(ev);
    parts.luckLadder = ladder('luck', tiers, indexOf(tiers, id));
    var anim = id === 'jackpot' || id === 'good' ? 'fx-slam' : id === 'bigBust' ? 'fx-dud' : id === 'bust' ? 'fx-droop' : 'fx-fade';
    return el('div', { class: 'yr__gacha', 'data-gacha-luck': id }, [
      gachaTitle('dice', '部費ガチャ'),
      parts.luckLadder,
      ui.beats.until('luck', 'yr__luck yr__luck-roll', [
        ui.icon('dice', 'yr__luck-icon'),
        el('span', { class: 'yr__luck-label', 'data-nowrap': true, text: '今年の部は…' }),
      ]),
      ui.beats.mark(el('div', { class: 'yr__luck yr__luck--' + id, 'data-luck': id }, [
        ui.icon('dice', 'yr__luck-icon'),
        el('span', { class: 'yr__luck-text' }, [
          el('span', { class: 'yr__luck-label', 'data-nowrap': true, text: def.label + (id === 'jackpot' || id === 'good' ? '！' : '') }),
          el('span', { class: 'yr__luck-flavor', text: LUCK_FLAVOR[id] || '' }),
        ]),
        el('span', { class: 'yr__luck-mult' }, [
          el('span', { class: 'yr__luck-mult-label', 'data-nowrap': true, text: '練習の伸び' }),
          el('span', { class: 'yr__luck-mult-value', 'data-nowrap': true, text: fmtMult(ev.growthMult) }),
        ]),
        id === 'bigBust' ? el('span', { class: 'yr__dud', 'aria-hidden': 'true', 'data-nowrap': true, text: 'ガーン！' }) : null,
      ]), 'luck', 'fx-gone ' + anim),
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

  // 拍（beats.js）。時刻はミリ秒（見た目の値）。ガチャは CLIMB_FROM から段ごとに STEP ずつ光らせ、REVEAL で止める。
  // 1回のガチャは REVEAL + beats.SETTLE ＝ 1900ms で終わる（2秒まで。Y1・Y4）
  var MS = { sure: 250, climbFrom: 420, step: { role: 300, luck: 190 }, reveal: 1300, zoneGap: 650 };
  var ZONE_SOUND = { enter: 'zoneEnter', reenter: 'zoneEnter', continue: 'zoneContinue', end: 'zoneEnd' };
  var LUCK_SOUND = { good: 'bigStop', normal: 'stop', bust: 'stop', bigBust: 'dud' };

  // ladder の段を下から光らせる拍（prefix + 1 から）。最初の拍（prefix + 0）は全部消して始まりの音
  function climb(beats, prefix, node, step) {
    beats.push({ name: prefix + '0', at: 0, sound: 'start', fn: function () { light(node, -1, false); } });
    var final = 0;
    for (var j = 0; j < node.children.length; j++) if (node.children[j].getAttribute('data-tier') === node.getAttribute('data-final')) final = j;
    for (var i = 0; i <= final; i++) {
      (function (k) {
        var color = node.children[k].getAttribute('data-color');
        beats.push({ name: prefix + (k + 1), at: MS.climbFrom + k * step, sound: 'colorUp', level: COLOR_LEVEL[color] || 0, fn: function () { light(node, k, false); } });
      })(i);
    }
    return function () { light(node, final, true); };
  }

  function yearBeats(check, luck, zone, section, parts) {
    var beats = [];
    var t = 0;
    if (check && parts.roleLadder) {
      var stopRole = climb(beats, 'r', parts.roleLadder, MS.step.role);
      var b = { name: 'check', at: MS.reveal, reveal: true, fn: stopRole };
      var role = checkRole(check);
      if (role === 'regular') {
        b.fx = 'homeRun';
        b.climax = true;
      } else {
        b.sound = role === 'bench' ? 'bigStop' : 'stop';
      }
      beats.push(b);
      t = MS.reveal;
    } else if (check) {
      // 確定の学校の1年目（無名校は同じ年に部費ガチャ）。札は始めてすぐ出す
      beats.push({ name: 'check', at: MS.sure, sound: 'bigStop', reveal: true });
    }
    if (luck && parts.luckLadder) {
      var stopLuck = climb(beats, 'l', parts.luckLadder, MS.step.luck);
      var id = luckId(luck.luck);
      var lb = { name: 'luck', at: MS.reveal, reveal: true, fn: stopLuck };
      if (id === 'jackpot') {
        lb.fx = 'homeRun';
        lb.climax = true;
      } else {
        lb.sound = LUCK_SOUND[id];
      }
      beats.push(lb);
      t = MS.reveal;
    }
    if (zone) {
      beats.push({ name: 'zone', at: t + MS.zoneGap, sound: ZONE_SOUND[zone.status], fn: function () { section.removeAttribute('data-fx-zone-wait'); } });
    }
    // 拍の時刻の順に並べる（同じ時刻は積んだ順）
    return beats.map(function (x, i) { return [x, i]; }).sort(function (a, c) { return a[0].at - c[0].at || a[1] - c[1]; }).map(function (x) { return x[0]; });
  }

  // 自己テスト（selftest-m15.js）と見本が読む口
  ui.gacha = { ROLE_COLORS: ROLE_COLORS, LUCK_COLORS: LUCK_COLORS, MS: MS, benchNoTourFrom: benchNoTourFrom };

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
      var mood = check && !(check.guaranteed && luck) ? checkKind(check) : luck ? luckId(luck.luck) : 'none';
      // 立場（M9）：発表の立場。発表がない年（無名校の部費だけ）は state の立場
      var role = check ? checkRole(check) : ui.roleOf(state.career);
      var parts = {};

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
            regularBlock(check, parts, benchNoTourFrom(state, y)),
            luckBlock(luck, parts),
            zoneBlock(zone),
          ]),
          ui.foot([ui.button('今年のスロットへ', function () { ui.show('play'); }, { primary: true, action: 'next' })]),
        ]),
      );
      return ui.beats.start(section, yearBeats(check, luck, zone, section, parts), ctx);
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

  // 無名校に進む遊び方
  var POOR = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };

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

  // M15 の Y2（T-1509）：小1〜小5（benchTournamentFromYear より前）のベンチ入り。大会に出られない年の文
  ui.registerPreset('regular', 'kids-bench', function (params) {
    return yearScene(params, '小1〜小5のベンチ入り', function (rest, r) {
      return kidsCheck(function (e) { return e.role === 'bench'; })(rest, r) && !!benchNoTourFrom(r.state, yearEvents(r.events));
    });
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

  // 新設・無名の「1年目からレギュラー確定」。確定の1年目だけでは発表を出さないので、無名校の1年目（同じ年に部費ガチャ）を探す
  ui.registerPreset('regular', 'sure', function (params) {
    return yearScene(params, 'レギュラー確定', function (rest) {
      return has(rest, 'regularCheck', function (e) { return e.guaranteed; });
    }, POOR);
  });

  // M15（Y4）：部費ガチャの5段階で止まった形（regular:jackpot・good・normal・bust・bigBust）。無名校で、レギュラーの判定のない年
  function luckPreset(name, id, label) {
    ui.registerPreset('regular', name, function (params) {
      return yearScene(params, label, function (rest) {
        return has(rest, 'poorLuck', function (e) { return e.luck === id; }) && !has(rest, 'regularCheck');
      }, POOR);
    });
  }
  luckPreset('jackpot', 'jackpot', '無名校の大当たり年');
  luckPreset('good', 'good', '無名校の当たり年');
  luckPreset('normal', 'normal', '無名校のふつうの年');
  luckPreset('bust', 'bust', '無名校のハズレ年');
  luckPreset('bigBust', 'bigBust', '無名校の大ハズレ年');

  // 演出（T-403）の途中：レギュラー入りガチャが回っている最中（ベンチ入りの段まで光った時刻）
  ui.registerPreset('regular', 'fx-drum', function (params) {
    var r = yearScene(params, 'レギュラー獲得', function (rest) {
      return has(rest, 'regularCheck', function (e) { return !e.guaranteed && e.success; });
    });
    return r || { fxFreeze: 'r2' };
  });

  // M15（Y4）：部費ガチャの回っている途中（大当たりの年の、ふつうの段まで光った時刻）
  ui.registerPreset('regular', 'fx-luck', function (params) {
    var r = yearScene(params, '無名校の大当たり年', function (rest) {
      return has(rest, 'poorLuck', function (e) { return e.luck === 'jackpot'; }) && !has(rest, 'regularCheck');
    }, POOR);
    return r || { fxFreeze: 'l3' };
  });

  // M15（Y4）：大ハズレの「ガーン！」が出た瞬間で止めた形
  ui.registerPreset('regular', 'fx-dud', function (params) {
    var r = yearScene(params, '無名校の大ハズレ年', function (rest) {
      return has(rest, 'poorLuck', function (e) { return e.luck === 'bigBust'; }) && !has(rest, 'regularCheck');
    }, POOR);
    return r || { fxFreeze: 'luck' };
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
    }, POOR);
  });
})();
