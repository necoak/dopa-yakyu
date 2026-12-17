// 自己テスト：改善の反映（M15）の Y1・Y4（T-1505。docs/api.md 19.5、D-167）。?selftest のときだけ動く
// （検査用の1枚 dist/index.test.html にだけ入る。D-108）。規則は持たない。
//
// - 「ガチャ：止まった段がイベントと同じ（M15）」（regular の全部の見本で動く）：いま描いているガチャの段の札が
//   regularCheck.role・poorLuck.luck で止まり（[data-final]・[data-hit]）、光っている段は止まる段まで、色の対応が ui.gacha のとおり
// - 「Y1・Y4：発表を出すか（M15）」：ui.hasYearAnnouncement を作ったイベントで確かめる（確定の1年目だけは出さない、
//   確定でない判定は立場が同じ年も出す、部費ガチャは5段階と古い3段階の id のどれでも出す）
// - 以下は regular の既定の見本（?preset なし）でだけ回す（場面さがしが重いので、サイズの数だけ回る見本では回さない）
//   「Y1：レギュラー入りガチャの立場・確率・押す回数（M15）」：レギュラー・ベンチ入り・ベンチ外・小学の場面で、止まる立場、
//     「レギュラー X%・ベンチ入り以上 Y%」が roleChances と同じ、ボタンは主ボタン1つで、1回押すとプレイ画面。
//     レギュラーを取った次の年（同じ段階）はガチャを出さない
//   「Y4：部費ガチャの5段階・色・札（M15）」：5段階それぞれの場面で、止まる段、確率の文が poorLuck.probs と同じ、色の対応、
//     大ハズレだけ「ガーン！」、プレイ画面の上の帯の札（flag--<id> と config の名前）と「伸び×」の内訳の名前。
//     古い3段階の id（probs なし）と表にない id でも描ける
//   「ガセなし：回っている間に光るのは止まる段まで（M15）」：各段の拍で止めた絵で、止まる段より上が光らない、色が上がらない
//   「長さ：2秒まで・早送り・動きを減らす設定（M15）」：時刻表の上限、本当に回した長さ、早送り（ui.beats.skip。長押しと同じ口）
//     とタップで終わりの絵になる
// - 「Y3：進学先の4枚の並び・2列×2段・1画面（M15）」（school の全部の見本。T-1507）：カードの数と並びが pending.offers・
//   config の offerOrder と同じ、4枚なら2列×2段、押す前とどのカードを押したあとも1画面に収まる
// - T-1509（Y2・Y5）：
//   「Y2：小1〜小5のレギュラーの年に大会の画面（M15）」（tournament の既定の見本）：小1〜小5でレギュラーの年のスピンのあとは
//     大会の画面へ進み（ui.screenFor）、大会の画面が今の小学の大会と同じ形（結果の札・学年・大会名）で描ける。
//     小1〜小5のベンチ入りの年は大会へ進まない
//   「Y2：小1〜小5のベンチ入りの年の説明（M15）」（regular の既定の見本）：小1〜小5のベンチ入りは「今年は大会に出られない」、
//     同じ場面を benchTournamentFromYear の学年にした形と小学以外のベンチ入りは今の「大会にはベンチから出る」
//   「Y5：超接待の一言（M15）」（mode・howto）：「超接待はレギュラー・部費・大会の運もよくなる」がある。遊び方は
//     小学の大会の文（レギュラーなら毎年、ベンチ入りの学年）
// どれも終わったら ui.game と画面を元に戻す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var POOR = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };
  var ELITE = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } };
  // W5 の色の並び（灰は青の下）。段が上ほど上の色
  var LEVEL = { gray: -1, blue: 0, green: 1, red: 2, gold: 3, rainbow: 4 };
  // 本当に回した長さの許し（タイマーの遅れ。ミリ秒。見た目の確かめの値）
  var SLACK_MS = 250;
  var LIMIT_MS = 2000;

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function qa(sel) {
    return Array.prototype.slice.call(app().querySelectorAll(sel));
  }

  function presetName() {
    return document.documentElement.getAttribute('data-preset');
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function snapshot() {
    return { game: ui.game, ctx: ui.currentContext() };
  }

  function restore(saved, ctx) {
    ui.beats.skip();
    ui.game = saved.game;
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
    ui.beats.skip();
  }

  function yearRest(events) {
    var from = -1;
    for (var i = events.length - 1; i >= 0; i--) if (events[i] && events[i].type === 'yearStarted') { from = i; break; }
    return events.slice(from + 1);
  }

  function scene(seed, play, test) {
    return ui.findScene({ seed: seed }, {
      play: play,
      match: function (prev, r) {
        return r.state.phase === 'spin' && ui.screenFor(r.state, r.events) === 'regular' && test(yearRest(r.events), r, prev);
      },
    });
  }

  function open(sc, extra) {
    ui.game = { state: sc.state, events: sc.events };
    ui.show('regular', ui.context(extra || {}));
  }

  function find(list, type) {
    return ui.findEvent(list, type);
  }

  function tierIds(ladder) {
    return Array.prototype.map.call(ladder.children, function (n) { return n.getAttribute('data-tier'); });
  }

  // 段の札の検査。want：止まる段の id、colors：id → 色、stopped：止まった形か
  function checkLadder(ladder, want, colors, stopped, tag, bad) {
    if (!ladder) return bad.push(tag + '：段の札がない');
    var ids = tierIds(ladder);
    var k = ids.indexOf(want);
    if (k < 0) return bad.push(tag + '：止まる段 ' + want + ' が札にない（' + ids.join(',') + '）');
    if (ladder.getAttribute('data-final') !== want) bad.push(tag + '：[data-final]=' + ladder.getAttribute('data-final') + '（' + want + '）');
    Array.prototype.forEach.call(ladder.children, function (n, i) {
      var id = n.getAttribute('data-tier');
      if (n.getAttribute('data-color') !== colors[id]) bad.push(tag + '：' + id + ' の色 ' + n.getAttribute('data-color') + '（いつも ' + colors[id] + '）');
      if (i > k && n.hasAttribute('data-on')) bad.push(tag + '：止まる段より上の ' + id + ' が光っている（ガセ）');
      if (stopped && i <= k && !n.hasAttribute('data-on')) bad.push(tag + '：' + id + ' が光っていない');
      if (n.hasAttribute('data-hit') !== (stopped && i === k)) bad.push(tag + '：' + id + ' の [data-hit]');
    });
    var c = ladder.getAttribute('data-fx-color');
    if (stopped && c !== colors[want]) bad.push(tag + '：止まった色 ' + c + '（' + colors[want] + '）');
    if (c && LEVEL[c] > LEVEL[colors[want]]) bad.push(tag + '：色 ' + c + ' が止まる段の色 ' + colors[want] + ' より上（ガセ）');
  }

  function luckIds() {
    return Dopa.config.schools.poorLuck.map(function (l) { return l.id; });
  }

  // ---- いま描いているガチャ（regular の全部の見本） ----
  ui.registerSelfTest(
    'ガチャ：止まった段がイベントと同じ（M15）',
    function () {
      var c = ui.currentContext() || {};
      var rest = yearRest(c.events || []);
      var check = find(rest, 'regularCheck');
      var luck = find(rest, 'poorLuck');
      var bad = [];
      var sec = q('section.yr');
      var stopped = !!sec && !sec.hasAttribute('data-fx-frozen') && sec.getAttribute('data-fx') !== 'run';
      var frozen = sec && sec.getAttribute('data-fx-frozen');
      var role = q('.gacha--role');
      if (check && !check.guaranteed) checkLadder(role, check.role, ui.gacha.ROLE_COLORS, stopped || frozen === 'check', '立場', bad);
      else if (role) bad.push('判定のない年（か確定の年）にレギュラー入りガチャがある');
      var lk = q('.gacha--luck');
      if (luck) {
        var id = Dopa.config.schools.poorLuck.some(function (l) { return l.id === luck.luck; }) ? luck.luck : 'normal';
        checkLadder(lk, id, ui.gacha.LUCK_COLORS, stopped || frozen === 'luck', '部費', bad);
        if (stopped && !!q('.yr__dud') !== (id === 'bigBust')) bad.push('「ガーン！」は大ハズレだけ');
      } else if (lk) bad.push('部費ガチャのない年に段の札がある');
      var detail = [check && !check.guaranteed ? '立場 ' + check.role : null, luck ? '部費 ' + luck.luck : null, frozen ? '「' + frozen + '」で止めた絵' : null].filter(Boolean).join('・');
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : detail || 'ガチャなし' };
    },
    { screen: 'regular' },
  );

  // ---- 発表を出すか（D-167 (1)） ----
  ui.registerSelfTest(
    'Y1・Y4：発表を出すか（M15）',
    function () {
      var bad = [];
      var y = { type: 'yearStarted' };
      function rc(o) {
        return Object.assign({ type: 'regularCheck', chance: 0.5, success: false, guaranteed: false, role: 'bench', prevRole: 'bench' }, o);
      }
      var cases = [
        ['確定の1年目だけ', [y, rc({ guaranteed: true, success: true, role: 'regular', prevRole: null })], false],
        ['判定のない年', [y], false],
        ['段階の最初の年', [y, rc({ prevRole: null })], true],
        ['ベンチ入りが続く年', [y, rc({})], true],
        ['ベンチ外が続く年', [y, rc({ role: 'out', prevRole: 'out' })], true],
        ['レギュラーを取った年', [y, rc({ success: true, role: 'regular' })], true],
        ['prevRole のない古いイベント', [y, { type: 'regularCheck', chance: 0.5, success: false, guaranteed: false }], true],
        ['確定の1年目と部費', [y, rc({ guaranteed: true, success: true, role: 'regular', prevRole: null }), { type: 'poorLuck', luck: 'normal', growthMult: 1 }], true],
      ];
      luckIds().concat(['jackpot', 'normal', 'bust', 'unknownLuck']).forEach(function (id) {
        cases.push(['部費 ' + id, [y, { type: 'poorLuck', luck: id, growthMult: 1 }], true]);
      });
      cases.forEach(function (c) {
        var got = ui.hasYearAnnouncement(c[1]);
        if (got !== c[2]) bad.push(c[0] + ' で ' + (got ? '出す' : '出さない'));
      });
      if (ui.announcedCheck(rc({ guaranteed: true, prevRole: null })) || !ui.announcedCheck(rc({}))) bad.push('ui.announcedCheck が hasYearAnnouncement と違う');
      return { ok: !bad.length, detail: bad.length ? bad.join(' / ') : cases.length + '通り（確定の1年目だけ・判定なしは出さない、ほかは出す）' };
    },
    { screen: 'title' },
  );

  function onlyDefault() {
    return presetName() ? { ok: true, detail: '既定の見本（?preset なし）でだけ回す' } : null;
  }

  // ---- Y1 ----
  ui.registerSelfTest(
    'Y1：レギュラー入りガチャの立場・確率・押す回数（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      try {
        var cases = [
          ['レギュラー', 'regular', null, function (s) { return s !== 'elementary'; }],
          ['ベンチ入り', 'bench', null, function (s) { return s !== 'elementary'; }],
          ['ベンチ外', 'out', ELITE, function (s) { return s !== 'elementary'; }],
          ['小学', null, null, function (s) { return s === 'elementary'; }],
        ];
        cases.forEach(function (c) {
          var sc = scene(seed, c[2], function (rest, r) {
            var ev = find(rest, 'regularCheck');
            return !!ev && !ev.guaranteed && (!c[1] || ev.role === c[1]) && c[3](r.state.career.stage);
          });
          if (!sc) return bad.push(c[0] + 'の場面が見つからない');
          var ev = find(yearRest(sc.events), 'regularCheck');
          open(sc);
          ui.beats.skip();
          checkLadder(q('.gacha--role'), ev.role, ui.gacha.ROLE_COLORS, true, c[0], bad);
          var ch = ui.regularChances(ev);
          var vals = qa('.yr__odds-value').map(function (n) { return n.textContent; });
          var want = [ui.pct(ev.roleChances.regular), ui.pct(ev.roleChances.regular + ev.roleChances.bench)];
          if (vals.join('・') !== want.join('・') || ui.pct(ch.regular) !== want[0]) bad.push(c[0] + '：確率 ' + vals.join('・') + '（' + want.join('・') + '）');
          var big = q('.yr__big:not(.yr__drum)');
          if ((ev.role === 'regular') !== (!!big && big.textContent === 'レギュラー獲得！')) bad.push(c[0] + '：「レギュラー獲得！」は取った年だけ');
          // 押せるのは主ボタン1つ（上の帯の音のボタンを除く）。1回でプレイ画面
          var btns = qa('section.yr .body button, section.yr .foot button');
          if (btns.length !== 1 || !btns[0].hasAttribute('data-primary')) bad.push(c[0] + '：押す所が ' + btns.length + 'つ');
          else {
            btns[0].click();
            if (ui.currentScreen() !== 'play') bad.push(c[0] + '：1回押してプレイ画面へ進まない（' + ui.currentScreen() + '）');
          }
          done.push(c[0] + (c[1] ? '' : '（' + ev.role + '）') + ' ' + sc.state.career.stage + sc.state.career.year + '年');
        });
        // レギュラーを取った次の年（同じ段階、無名校でない）はガチャを出さない
        var after = 0;
        var state = Dopa.engine.newGame({ seed: seed, now: 0 }).state;
        var opts = { policy: 'smart', mode: 'normal', name: 'しらべ' };
        for (var g = 0; g < 400 && state.phase !== 'result'; g++) {
          var before = state.career ? { stage: state.career.stage, role: state.career.role } : null;
          var r = Dopa.engine.step(state, Dopa.sim.autoAction(state, opts));
          if (r.state.phase === 'spin' && before && before.role === 'regular' && r.state.career.stage === before.stage && !find(r.events, 'stageStarted')) {
            after++;
            if (ui.screenFor(r.state, r.events) === 'regular' && !find(r.events, 'poorLuck')) bad.push('レギュラーのあとの ' + r.state.career.stage + r.state.career.year + '年にガチャ');
          }
          state = r.state;
        }
        if (!after) bad.push('レギュラーのあとの年が通らない');
        else done.push('取ったあとの年 ' + after + ' は出さない');
      } finally {
        restore(saved, ctx);
      }
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('、') };
    },
    { screen: 'regular' },
  );

  // ---- Y4 ----
  function luckScene(seed, id) {
    return scene(seed, POOR, function (rest) {
      var ev = find(rest, 'poorLuck');
      return !!ev && ev.luck === id && !find(rest, 'regularCheck');
    });
  }

  ui.registerSelfTest(
    'Y4：部費ガチャの5段階・色・札（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      var C = Dopa.config.schools.poorLuck;
      try {
        // 色の対応：config の並び（上の段から）で色が下がる。5つとも違う
        var colors = C.map(function (l) { return ui.gacha.LUCK_COLORS[l.id]; });
        colors.forEach(function (c, i) { if (i && !(LEVEL[c] < LEVEL[colors[i - 1]])) bad.push('色の並び ' + colors.join('>')); });
        var flagBg = {};
        var first = null;
        C.forEach(function (l, i) {
          var sc = luckScene(seed, l.id);
          if (!sc) return bad.push(l.label + 'の場面が見つからない');
          if (!first) first = sc;
          var ev = find(yearRest(sc.events), 'poorLuck');
          open(sc);
          ui.beats.skip();
          checkLadder(q('.gacha--luck'), l.id, ui.gacha.LUCK_COLORS, true, l.label, bad);
          var probs = qa('.gacha--luck .gacha__prob').map(function (n) { return n.textContent; });
          var want = (ev.probs || []).map(ui.pct).reverse();
          if (!ev.probs || probs.join(',') !== want.join(',')) bad.push(l.label + '：確率 ' + probs.join(',') + '（probs ' + want.join(',') + '）');
          var label = q('.yr__luck[data-luck] .yr__luck-label');
          if (!label || label.textContent.indexOf(l.label) !== 0) bad.push(l.label + '：結果の名前「' + (label && label.textContent) + '」');
          if (!!q('.yr__dud') !== (l.id === 'bigBust')) bad.push(l.label + '：「ガーン！」');
          q('[data-primary]').click();
          if (ui.currentScreen() !== 'play') return bad.push(l.label + '：1回押してプレイ画面へ進まない');
          var flag = q('[data-flag="luck"]');
          if (!flag || !flag.classList.contains('flag--' + l.id) || flag.textContent !== l.label) bad.push(l.label + '：上の帯の札 ' + (flag ? flag.className + '「' + flag.textContent + '」' : 'なし'));
          else flagBg[l.id] = getComputedStyle(flag).backgroundImage + getComputedStyle(flag).backgroundColor;
          done.push(l.label + (i ? '' : '（' + sc.state.career.stage + sc.state.career.year + '年）'));
        });
        var bgs = Object.keys(flagBg).map(function (k) { return flagBg[k]; });
        if (bgs.length === C.length && bgs.some(function (b, i) { return bgs.indexOf(b) !== i; })) bad.push('上の帯の札の色が5つで分かれていない');
        // 「伸び×」の内訳の名前（エンジンの growthBreakdown。config の label）
        C.forEach(function (l) {
          var b = Dopa.view.growthBreakdown({ mult: l.growthMult, stage: 'high', multParts: { school: l.growthMult }, multInfo: { schoolType: 'poor', poorLuck: l.id } });
          var txt = JSON.stringify(b);
          if (txt.indexOf(l.label) < 0) bad.push('内訳に「' + l.label + '」がない');
        });
        // 古い3段階の id（probs なし）と表にない id
        if (first) {
          [['bust', 'bust'], ['normal', 'normal'], ['jackpot', 'jackpot'], ['oldUnknown', 'normal']].forEach(function (c) {
            var evs = first.events.map(function (e) { return e && e.type === 'poorLuck' ? { type: 'poorLuck', luck: c[0], growthMult: 0.5, zone: false } : e; });
            open({ state: first.state, events: evs });
            ui.beats.skip();
            checkLadder(q('.gacha--luck'), c[1], ui.gacha.LUCK_COLORS, true, '古い id ' + c[0], bad);
            if (q('.gacha__prob')) bad.push('古い id ' + c[0] + '：probs がないのに確率がある');
          });
          done.push('古い3段階と表にない id');
        }
      } finally {
        restore(saved, ctx);
      }
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('・') };
    },
    { screen: 'regular' },
  );

  // ---- ガセなし ----
  ui.registerSelfTest(
    'ガセなし：回っている間に光るのは止まる段まで（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      var saved = snapshot();
      var bad = [];
      var n = 0;
      var seed = seedOf(ctx);
      try {
        var cases = ['regular', 'bench', 'out'].map(function (role) {
          return { kind: 'role', want: role, prefix: 'r', reveal: 'check', colors: ui.gacha.ROLE_COLORS, sc: scene(seed, role === 'out' ? ELITE : null, function (rest) {
            var ev = find(rest, 'regularCheck');
            return !!ev && !ev.guaranteed && ev.role === role;
          }) };
        }).concat(luckIds().map(function (id) {
          return { kind: 'luck', want: id, prefix: 'l', reveal: 'luck', colors: ui.gacha.LUCK_COLORS, sc: luckScene(seed, id) };
        }));
        cases.forEach(function (c) {
          if (!c.sc) return bad.push(c.want + 'の場面が見つからない');
          var k = Object.keys(c.colors).length;
          var names = [];
          for (var i = 0; i <= k; i++) names.push(c.prefix + i);
          names.push(c.reveal);
          names.forEach(function (name) {
            open(c.sc, { fxFreeze: name });
            var sec = q('section.yr');
            if (sec.getAttribute('data-fx-frozen') !== name) return; // その拍がない（止まる段より上の段の拍は作らない）
            n++;
            var lad = q('.gacha--' + c.kind);
            checkLadder(lad, c.want, c.colors, name === c.reveal, c.want + '「' + name + '」', bad);
            var lit = lad.querySelectorAll('[data-on]').length;
            var want = name === c.reveal ? tierIds(lad).indexOf(c.want) + 1 : Number(name.slice(1));
            if (lit !== want) bad.push(c.want + '「' + name + '」：光った段 ' + lit + '（' + want + '）');
          });
          // 止まる段より上の拍はない
          var over = c.prefix + (tierIds(q('.gacha--' + c.kind)).indexOf(c.want) + 2);
          open(c.sc, { fxFreeze: over });
          if (q('section.yr').getAttribute('data-fx-frozen') === over) bad.push(c.want + '：止まる段より上の拍「' + over + '」がある');
          ui.beats.skip();
        });
      } finally {
        restore(saved, ctx);
      }
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : cases.length + '通り・' + n + 'の拍で、止まる段より上は光らず色も上がらない' };
    },
    { screen: 'regular' },
  );

  // ---- 長さ ----
  function timed(sc, poke) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      open(sc);
      var busy = ui.screenBusy;
      if (poke) setTimeout(poke, 0);
      if (!busy) return resolve({ ms: 0, busy: false });
      busy.then(function () { resolve({ ms: Date.now() - t0, busy: true }); });
    });
  }

  ui.registerSelfTest(
    '長さ：2秒まで・早送り・動きを減らす設定（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      var MS = ui.gacha.MS;
      var scale = ui.fx.reduced() ? ui.beats.REDUCE : 1;
      var plan = MS.reveal + ui.beats.SETTLE;
      if (plan > LIMIT_MS) bad.push('時刻表 ' + plan + 'ms（2秒まで）');
      if ((MS.climbFrom + 4 * MS.step.luck) >= MS.reveal || (MS.climbFrom + 2 * MS.step.role) >= MS.reveal) bad.push('段が止まる時刻より後に光る');
      if (plan * ui.beats.REDUCE > 400) bad.push('動きを減らす設定で ' + Math.round(plan * ui.beats.REDUCE) + 'ms');
      var win = scene(seed, null, function (rest) {
        var ev = find(rest, 'regularCheck');
        return !!ev && !ev.guaranteed && ev.role === 'regular' && !find(rest, 'zone');
      });
      var jack = luckScene(seed, 'bigBust');
      var list = [['レギュラー入り', win, 'role'], ['部費', jack, 'luck']];
      var chain = Promise.resolve();
      list.forEach(function (c) {
        chain = chain.then(function () {
          if (!c[1]) return bad.push(c[0] + 'の場面が見つからない');
          return timed(c[1]).then(function (r) {
            var limit = (c[1] === jack && find(yearRest(jack.events), 'zone') ? LIMIT_MS + MS.zoneGap : LIMIT_MS) * scale + SLACK_MS;
            if (!r.busy || r.ms > limit) bad.push(c[0] + '：回した長さ ' + r.ms + 'ms（' + Math.round(limit) + 'ms まで）');
            done.push(c[0] + ' ' + r.ms + 'ms');
            // 早送り（長押しと同じ ui.beats.skip）：すぐ終わりの絵
            return timed(c[1], function () { ui.beats.skip(); }).then(function (s) {
              var sec = q('section.yr');
              if (s.ms > 150 || !sec || sec.getAttribute('data-fx') !== 'end' || !q('.gacha--' + c[2] + '[data-stopped]')) bad.push(c[0] + '：早送りで終わらない（' + s.ms + 'ms）');
              // タップ（段の札の上）：早送りで、画面は変わらない
              open(c[1]);
              var lad = q('.gacha--' + c[2]);
              lad.click();
              if (ui.currentScreen() !== 'regular' || q('section.yr').getAttribute('data-fx') !== 'end') bad.push(c[0] + '：タップで早送りにならない');
              ui.beats.skip();
            });
          });
        });
      });
      return chain.then(function () {
        restore(saved, ctx);
        return { ok: !bad.length, detail: bad.length ? bad.join(' / ') : '時刻表 ' + plan + 'ms（動きを減らす設定 ' + Math.round(plan * ui.beats.REDUCE) + 'ms）、' + (scale === 1 ? 'ふつう' : '動きを減らす設定') + 'で ' + done.join('・') + '、早送りとタップで終わる' };
      }, function (e) {
        restore(saved, ctx);
        throw e;
      });
    },
    { screen: 'regular' },
  );

  // Y3（T-1507。D-169 (5)、api.md 19.5）：進学先のカード。school の全部の見本・全部のサイズで動く（DOM を見るだけで軽い）。
  // カードの数と並びが pending.offers と同じで、config の offerOrder（普通・急成長新設・無名・強豪）のとおり。
  // 4枚なら2列×2段（上の段に1・2枚目、下の段に3・4枚目）。どのカードを押しても（確認の知らせが出ても）1画面に収まる
  // （ui.oneScreenProblems。「1画面に収める（M13）」と同じ物差し）。終わったら押す前の形に描き直す
  ui.registerSelfTest(
    'Y3：進学先の4枚の並び・2列×2段・1画面（M15）',
    function (ctx) {
      var st = ui.game && ui.game.state;
      if (!st || st.phase !== 'school' || !st.pending) return { ok: true, detail: '進学先の局面でない' };
      var cards = qa('[data-offer]');
      if (!cards.length) return { ok: true, detail: '段階のまとめ（カードの前）' };
      var bad = [];
      var offers = st.pending.offers;
      var order = ui.cfg().schools.offerOrder;
      if (cards.length !== offers.length) bad.push('カード ' + cards.length + '枚（候補は ' + offers.length + 'つ）');
      if (order && offers.length !== order.length) bad.push('候補が ' + offers.length + 'つ（offerOrder は ' + order.length + 'つ）');
      var types = cards.map(function (c) { return c.getAttribute('data-type'); });
      var want = offers.map(function (o) { return o.school.type; });
      if (types.join() !== want.join()) bad.push('カードの並び ' + types.join('・') + '（pending.offers は ' + want.join('・') + '）');
      if (order && want.join() !== order.join()) bad.push('候補の並び ' + want.join('・') + '（offerOrder は ' + order.join('・') + '）');
      cards.forEach(function (c, i) {
        if (c.getAttribute('data-offer') !== String(offers[i] && offers[i].index)) bad.push((i + 1) + '枚目の data-offer ' + c.getAttribute('data-offer'));
      });
      if (cards.length === 4) {
        var r = cards.map(function (c) { return c.getBoundingClientRect(); });
        var near = function (a, b) { return Math.abs(a - b) < 1; };
        if (!near(r[0].top, r[1].top) || !near(r[2].top, r[3].top)) bad.push('段がそろっていない（上 ' + Math.round(r[0].top) + '・' + Math.round(r[1].top) + '、下 ' + Math.round(r[2].top) + '・' + Math.round(r[3].top) + '）');
        if (!(r[2].top >= r[0].bottom - 1)) bad.push('3・4枚目が下の段にない');
        if (!near(r[0].left, r[2].left) || !near(r[1].left, r[3].left) || !(r[1].left >= r[0].right - 1)) bad.push('2列になっていない');
        if (r.some(function (x) { return x.height < 44; })) bad.push('押す場所が 44px より低いカードがある');
      }
      var cur = ui.currentContext() || {};
      var before = ui.oneScreenProblems(ctx.root);
      if (before.length) bad.push('押す前：' + before[0]);
      var pressed = 0;
      try {
        cards.forEach(function (c, i) {
          c.click();
          pressed++;
          var p = ui.oneScreenProblems(ctx.root);
          var warn = q('.school__warn[data-confirm]');
          if (p.length) bad.push((i + 1) + '枚目（' + types[i] + (warn && !warn.hidden ? '、確認あり' : '') + '）を押したとき：' + p[0]);
          if (c.getAttribute('aria-pressed') !== 'true') bad.push((i + 1) + '枚目を押しても選ばれない');
        });
      } finally {
        ui.show('school', cur);
      }
      return {
        ok: !bad.length,
        detail: bad.length ? bad.slice(0, 6).join(' / ') : cards.length + '枚（' + types.join('・') + '）が pending.offers の並びで' + (cards.length === 4 ? '2列×2段、' : '、') + '押す前と ' + pressed + '枚それぞれを押したときに1画面（見える高さ ' + window.innerHeight + 'px）',
      };
    },
    { screen: 'school' },
  );

  // ---- T-1509：Y2（小学の毎年の大会と、小1〜小5のベンチ入りの説明）・Y5（超接待の一言） ----
  function kidsBenchFrom() {
    var v = (Dopa.config.schools.types.kids || {}).benchTournamentFromYear;
    return typeof v === 'number' ? v : null;
  }

  // 小学の、benchTournamentFromYear より前の学年のスピンを1プレイずつ探す。found(prev, r) が true で止める
  function kidsSpin(seed, found) {
    return ui.findScene({ seed: seed }, {
      match: function (prev, r, a) {
        var from = kidsBenchFrom();
        return a.type === 'spin' && !!prev.career && prev.career.stage === 'elementary' && from !== null && prev.career.year < from && found(prev, r);
      },
    });
  }

  ui.registerSelfTest(
    'Y2：小1〜小5のレギュラーの年に大会の画面（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      if (kidsBenchFrom() === null) return { ok: true, detail: 'benchTournamentFromYear がない（参照モード）' };
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      try {
        var sc = kidsSpin(seed, function (prev) { return prev.career.role === 'regular'; });
        if (!sc) bad.push('小1〜小5のレギュラーの年が見つからない');
        else {
          var grade = Dopa.view.gradeLabel('elementary', sc.prev.career.year);
          if (ui.screenFor(sc.state, sc.events) !== 'tournament') bad.push(grade + '：スピンのあと ' + ui.screenFor(sc.state, sc.events) + '（大会へ進まない）');
          ui.game = { state: sc.state, events: sc.events };
          ui.show('tournament', ui.context({}));
          ui.beats.skip();
          var ev = find(ui.game.events, 'tournament');
          var sec = q('section.tour');
          if (!ev || !sec || !sec.hasAttribute('data-done')) bad.push(grade + '：大会の結果が描けない');
          else {
            if (ev.stage !== 'elementary' || ev.year !== sc.prev.career.year) bad.push('大会の学年 ' + ev.stage + ev.year);
            var head = (q('.head') || sec).textContent;
            if (head.indexOf(grade) < 0) bad.push('見出しに学年「' + grade + '」がない');
            if (sec.getAttribute('data-format') !== ev.format) bad.push('形式 ' + sec.getAttribute('data-format') + '（' + ev.format + '）');
            if (sec.textContent.indexOf(ui.tierLabel(ev.tier, ev.stage)) < 0) bad.push('結果の段「' + ui.tierLabel(ev.tier, ev.stage) + '」がない');
            if (!q('section.tour .foot button[data-primary]')) bad.push('「つぎ」のボタンがない');
            done.push(grade + 'のレギュラー → ' + ev.title + '「' + ui.tierLabel(ev.tier, ev.stage) + '」');
          }
        }
        var bn = kidsSpin(seed, function (prev) { return prev.career.role === 'bench'; });
        if (!bn) bad.push('小1〜小5のベンチ入りの年が見つからない');
        else if (ui.screenFor(bn.state, bn.events) === 'tournament' || find(bn.events, 'tournamentSkipped')) bad.push(Dopa.view.gradeLabel('elementary', bn.prev.career.year) + 'のベンチ入りで大会へ進む');
        else done.push(Dopa.view.gradeLabel('elementary', bn.prev.career.year) + 'のベンチ入りは大会なし');
      } finally {
        restore(saved, ctx);
      }
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('、') };
    },
    { screen: 'tournament' },
  );

  ui.registerSelfTest(
    'Y2：小1〜小5のベンチ入りの年の説明（M15）',
    function (ctx) {
      var skip = onlyDefault();
      if (skip) return skip;
      var from = kidsBenchFrom();
      if (from === null) return { ok: true, detail: 'benchTournamentFromYear がない（参照モード）' };
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      var NO = '今年は大会に出られない';
      var YES = '大会にはベンチから出る';
      function sub() {
        ui.beats.skip();
        var n = q('.yr__regular .yr__sub');
        return n ? n.textContent : '';
      }
      try {
        var sc = scene(seed, null, function (rest, r) {
          var ev = find(rest, 'regularCheck');
          return !!ev && ev.role === 'bench' && r.state.career.stage === 'elementary' && r.state.career.year < from;
        });
        if (!sc) bad.push('小1〜小5のベンチ入りの場面が見つからない');
        else {
          var g = Dopa.view.gradeLabel('elementary', sc.state.career.year);
          open(sc);
          var t = sub();
          if (t.indexOf(NO) < 0 || t.indexOf(YES) >= 0) bad.push(g + '：「' + t + '」');
          if (t.indexOf(Dopa.view.gradeLabel('elementary', from)) < 0) bad.push(g + '：出られる学年がない「' + t + '」');
          else done.push(g + '「' + t + '」');
          // 同じ場面の学年だけを benchTournamentFromYear にした形（小6のベンチ入り）は今の文
          var evs = sc.events.map(function (e) { return e && e.type === 'yearStarted' ? Object.assign({}, e, { year: from, grade: Dopa.view.gradeLabel('elementary', from) }) : e; });
          open({ state: Object.assign({}, sc.state, { career: Object.assign({}, sc.state.career, { year: from }) }), events: evs });
          t = sub();
          if (t.indexOf(YES) < 0) bad.push(Dopa.view.gradeLabel('elementary', from) + '：「' + t + '」');
          else done.push(Dopa.view.gradeLabel('elementary', from) + 'は今の文');
        }
        var hi = scene(seed, ELITE, function (rest, r) {
          var ev = find(rest, 'regularCheck');
          return !!ev && ev.role === 'bench' && r.state.career.stage !== 'elementary';
        });
        if (!hi) bad.push('小学以外のベンチ入りの場面が見つからない');
        else {
          open(hi);
          var h = sub();
          if (h.indexOf(YES) < 0) bad.push(hi.state.career.stage + '：「' + h + '」');
          else done.push(hi.state.career.stage + 'は今の文');
        }
      } finally {
        restore(saved, ctx);
      }
      return { ok: !bad.length, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('、') };
    },
    { screen: 'regular' },
  );

  function luckWordsTest(ctx) {
      var bad = [];
      var words = ui.veryEasyLuckWords();
      var want = Dopa.config.modes.veryEasy.label + 'はレギュラー・部費・大会の運もよくなる';
      if (words !== want) bad.push('文が「' + words + '」');
      var text = ctx.root.textContent;
      if (text.indexOf(want) < 0) bad.push('画面に「' + want + '」がない');
      var screen = ui.currentScreen();
      if (screen === 'mode') {
        var n = q('[data-luck-note]');
        if (!n || n.textContent !== want) bad.push('モード選択の注に一言がない');
      } else {
        var el6 = ui.elementaryTournamentWords();
        if (text.indexOf(el6) < 0) bad.push('遊び方に「' + el6 + '」がない');
        var years = Dopa.config.timeline.stages.elementary.tournamentYears;
        var from = kidsBenchFrom();
        if (years.length > 1 && el6.indexOf('レギュラーなら' + Dopa.view.gradeLabel('elementary', years[0]) + 'から毎年') < 0) bad.push('「レギュラーなら毎年」がない');
        if (from !== null && el6.indexOf(Dopa.view.gradeLabel('elementary', from)) < 0) bad.push('ベンチ入りの学年がない');
        if (/小学の大会は小\d(・小\d)+だけ/.test(text)) bad.push('「小学の大会は…だけ」の古い文が残る');
      }
      return { ok: !bad.length, detail: bad.length ? bad.join(' / ') : '「' + want + '」' + (screen === 'mode' ? '' : '、「' + ui.elementaryTournamentWords() + '」') };
  }
  ui.registerSelfTest('Y5：超接待の一言（M15）', luckWordsTest, { screen: 'mode' });
  ui.registerSelfTest('Y2・Y5：遊び方の小学の大会と超接待の一言（M15）', luckWordsTest, { screen: 'howto' });
})();
