// 自己テスト：改善の反映（M14）。?selftest のときだけ動く（検査用の1枚 dist/index.test.html にだけ入る。D-108）。規則は持たない。
//
// X1・X2（T-1407。D-153・D-154 (1)、docs/api.md 18.8）
// - 「名鑑がいっぱいのときの分かれ（M14、X2）」（rosterFull の既定の見本で動く）：入団で終わる直前の局面から ui.act で
//   入団させ、5通りの保存の状態で行き先と名鑑を確かめる。保存の入れ物はメモリの上の見本（ui.memoryStorage）で、localStorage には触らない
//     上限ちょうど（書き込み先あり）            → rosterFull。addPlayer を呼ばない（名鑑は100人のまま、書き込み0回）
//     前の版で上限を超えて残っている名鑑（105人）→ rosterFull。読んだときに消さない（105人のまま）
//     上限未満（99人）                         → 結果カード。末尾に足して書く（100人）
//     確認用の URL（?seed=。保存しない）        → 結果カード。メモリの名鑑に足す（上限を超えても足す）
//     メモリだけ（localStorage が使えない）     → 結果カード。メモリの名鑑に足す
// - 「名鑑がいっぱい：2回押しの守りと入れ替え・保存しない（M14、X2）」（rosterFull の既定の見本で動く）：
//   入れ替えは選ぶまで押せない。1回目は文が変わるだけで名鑑は変わらず、ほかの所を押すと戻る。画面が出た直後（lockMs）と
//   速すぎる2回目（gapMs）は受け付けない。今回連れていったチームメイトも選べる。入れ替えると選んだ選手が消えて今回の選手が
//   末尾に入り（人数は同じ）、書き込み先にも書く。結果カードの見出しの下に「〇〇と入れ替えて保存しました」。
//   保存しないと名鑑も書き込み先も変わらず、結果カードに「保存しませんでした」
// - 「100人の名鑑・チームメイト選択の描画の時間（M14、X1。記録）」（roster:max・teammates:max・rosterFull の既定で動く）：
//   いまの画面を同じ ctx で描き直し、配置まで（getBoundingClientRect で強制）の時間を測る。合否ではなく記録（D-153 (4)）
// X3（T-1410）は下の「X3：抽選のリールと引き直し」の節。
// どれも終わったら ui.game・名鑑・書き込み先・保存の状態・押し間違い対策の時間を元に戻し、テストの前の画面を描き直す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 入団で終わる局面を探す seed の数・測る回数（見た目の確かめの値。ゲームの数値ではない）
  var SCENE_SEEDS = 200;
  var STEP_GUARD = 2000;
  var LEGACY_EXTRA = 5;
  var TIMING_RUNS = 5;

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
    return {
      game: ui.game,
      store: ui.store,
      backend: ui.saveBackend,
      status: ui.saveStatus,
      ctx: ui.currentContext(),
      pendingSave: ui.pendingSave,
      saveChoice: ui.saveChoice,
      guard: Object.assign({}, ui.choiceGuard.GUARD),
    };
  }

  function restore(saved, ctx) {
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    ui.pendingSave = saved.pendingSave;
    ui.saveChoice = saved.saveChoice;
    Object.assign(ui.choiceGuard.GUARD, saved.guard);
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
  }

  function ids(players) {
    return players.map(function (p) { return p.id; });
  }

  // 入団で終わる直前の局面と、終わらせる行動。チームメイト選択では mates（SavedPlayer）を連れていく
  function endScene(seed, mates) {
    var play = { policy: 'smart', mode: 'normal' };
    for (var i = 0; i < SCENE_SEEDS; i++) {
      var state = Dopa.engine.newGame({ seed: seed + i, now: 0 }).state;
      for (var g = 0; g < STEP_GUARD && state.phase !== 'result'; g++) {
        var action = Dopa.sim.autoAction(state, play);
        if (action.type === 'chooseTeammates') action = { type: 'chooseTeammates', teammates: mates };
        var r = Dopa.engine.step(state, action);
        if (r.state.phase === 'result') {
          if (r.state.ending && r.state.ending.type === 'joined' && r.state.result) return { prev: state, action: action, me: r.state.result };
          break;
        }
        state = r.state;
      }
    }
    return null;
  }

  // 見本の選手（上限 + 前の版の超過ぶん）と、そのうち2人を連れていって入団で終わる局面
  var cache = {};
  function material(seed) {
    var key = String(seed);
    if (cache[key]) return cache[key];
    var max = Dopa.config.save.maxPlayers;
    var players = Dopa.fixtures.samplePlayers(seed + 2000, max + LEGACY_EXTRA);
    var scene = endScene(seed + 7000, players.slice(0, 2));
    if (scene && players.some(function (p) { return p.id === scene.me.id; })) scene = null;
    cache[key] = { players: players, scene: scene, max: max };
    return cache[key];
  }

  var KEY = 'selftest.m14.store';
  function localStore(players) {
    var init = {};
    init[KEY] = Dopa.save.serialize({ v: 1, players: players });
    var storage = ui.memoryStorage(init);
    ui.openStore(storage, KEY);
    return storage;
  }

  // 入団で終わる行動を画面の口（ui.act）で送る
  function finish(scene) {
    ui.pendingSave = null;
    ui.saveChoice = null;
    ui.game = { state: scene.prev, events: [] };
    return ui.act(scene.action);
  }

  function noGuard() {
    var G = ui.choiceGuard.GUARD;
    G.lockMs = 0;
    G.gapMs = 0;
  }

  ui.registerSelfTest(
    '名鑑がいっぱいのときの分かれ（M14、X2）',
    function (ctx) {
      if (presetName()) return { ok: true, detail: '見本 ' + presetName() + ' では回さない（既定の見本で回す）' };
      var m = material(seedOf(ctx));
      if (!m.scene) return '入団で終わる局面が見つかりません';
      var max = m.max;
      var saved = snapshot();
      var bad = [];
      var notes = [];
      function check(label, setup, wantFull, wantCount) {
        var storage = setup();
        var mode = ui.saveStatus.mode;
        var before = ui.players().length;
        if (!finish(m.scene)) return bad.push(label + '：行動が通らない');
        var screen = ui.currentScreen();
        var count = ui.players().length;
        var has = ui.hasPlayer(m.scene.me.id);
        if (wantFull) {
          if (screen !== 'rosterFull') bad.push(label + '：' + screen + ' へ進んだ（rosterFull のはず）');
          if (has) bad.push(label + '：今回の選手が名鑑に入った（addPlayer を呼んだ）');
          if (count !== before) bad.push(label + '：名鑑が ' + before + '人 → ' + count + '人');
          if (storage && storage.writes() !== 0) bad.push(label + '：書き込み ' + storage.writes() + '回');
          if (!ui.pendingSave || ui.pendingSave.id !== m.scene.me.id) bad.push(label + '：ui.pendingSave に今回の選手がない');
          if (q('.rfull') && q('.rfull').getAttribute('data-count') !== String(before)) bad.push(label + '：画面の人数 ' + q('.rfull').getAttribute('data-count'));
        } else {
          if (screen !== 'result') bad.push(label + '：' + screen + ' へ進んだ（result のはず）');
          if (!has) bad.push(label + '：今回の選手が名鑑にない');
          else if (ui.players()[count - 1].id !== m.scene.me.id) bad.push(label + '：今回の選手が末尾にない');
          if (count !== wantCount) bad.push(label + '：名鑑 ' + count + '人（' + wantCount + '人のはず）');
          if (ui.pendingSave) bad.push(label + '：ui.pendingSave が残っている');
          if (storage) {
            var back = Dopa.save.parse(storage.raw(KEY));
            if (!back.ok || ids(back.store.players).join() !== ids(ui.players()).join()) bad.push(label + '：書き込み先の名鑑が画面の名鑑と違う');
          }
        }
        notes.push(label + '（' + mode + '・' + before + '人）→ ' + screen + '・' + count + '人');
      }
      try {
        check('上限ちょうど', function () { return localStore(m.players.slice(0, max)); }, true);
        check('前の版で超えた名鑑', function () { return localStore(m.players.slice(0, max + LEGACY_EXTRA)); }, true);
        check('上限未満', function () { return localStore(m.players.slice(0, max - 1)); }, false, max);
        check('確認用の URL', function () {
          ui.closeStore('seed');
          ui.setPlayers(m.players.slice(0, max));
          return null;
        }, false, max + 1);
        check('メモリだけ', function () {
          ui.openStore(ui.memoryStorage(null, { failGet: true }), KEY);
          ui.setPlayers(m.players.slice(0, max));
          if (ui.saveStatus.mode !== 'memory') bad.push('メモリだけ：保存の状態が ' + ui.saveStatus.mode);
          return null;
        }, false, max + 1);
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : notes.join('、') };
    },
    { screen: 'rosterFull' },
  );

  ui.registerSelfTest(
    '名鑑がいっぱい：2回押しの守りと入れ替え・保存しない（M14、X2）',
    function (ctx) {
      if (presetName()) return { ok: true, detail: '見本 ' + presetName() + ' では回さない（既定の見本で回す）' };
      var m = material(seedOf(ctx));
      if (!m.scene) return '入団で終わる局面が見つかりません';
      var max = m.max;
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var G = ui.choiceGuard.GUARD;
      function btn(action) {
        return q('[data-action="' + action + '"]');
      }
      function pressedIds() {
        return qa('.rfull__card[aria-pressed="true"]').map(function (c) { return c.getAttribute('data-player'); });
      }
      try {
        noGuard();
        var storage = localStore(m.players.slice(0, max));
        var before = ids(ui.players()).join();
        finish(m.scene);
        if (ui.currentScreen() !== 'rosterFull') throw new Error('rosterFull に進まない（' + ui.currentScreen() + '）');
        var me = m.scene.me;
        // 上のカードと一覧
        var top = q('.rfull__me');
        if (!top || top.getAttribute('data-player') !== me.id) bad.push('上のカードが今回の選手でない');
        else {
          if (!top.querySelector('.rank')) bad.push('上のカードに評価ランクがない');
          if (!top.querySelector('.mode-mark')) bad.push('上のカードに作成モードの印がない');
          if (top.textContent.indexOf('総合 ' + Dopa.view.statValue(me.overall)) < 0) bad.push('上のカードに総合がない');
          if (!top.querySelector('.chips')) bad.push('上のカードに特殊能力の欄がない');
        }
        var cards = qa('.rfull__card');
        if (cards.length !== max) bad.push('一覧の札 ' + cards.length + '枚（' + max + '枚のはず）');
        if (cards.some(function (c) { return c.disabled; })) bad.push('押せない札がある');
        var mate = q('.rfull__card[data-mate="1"]');
        if (!mate) bad.push('今回のチームメイトの札がない');
        // 選ぶまで入れ替えは押せない
        var replace = btn('replace-save');
        var skip = btn('skip-save');
        if (!replace || !replace.disabled) bad.push('選ぶ前に「入れ替えて保存」が押せる');
        if (!skip || skip.disabled) bad.push('「保存しない」が押せない');
        // 「保存しない」の1回目とほかを押したときの戻り
        skip.click();
        if (skip.textContent !== 'もう一度押すと保存せずに進みます' || !skip.hasAttribute('data-armed')) bad.push('「保存しない」の1回目の文「' + skip.textContent + '」');
        if (ui.currentScreen() !== 'rosterFull') bad.push('「保存しない」の1回目で進んだ');
        q('[data-sort="old"]').click();
        if (skip.hasAttribute('data-armed') || skip.textContent !== '今回の選手は保存しない') bad.push('ほか（並べ替え）を押しても「保存しない」が戻らない');
        // 1人を選ぶ（選び直すと1人だけ）
        cards.filter(function (c) { return !c.hasAttribute('data-mate'); })[0].click();
        mate.click();
        var p = pressedIds();
        if (p.length !== 1 || p[0] !== mate.getAttribute('data-player')) bad.push('選んだ札の aria-pressed が ' + p.join(','));
        if (replace.disabled) bad.push('選んでも「入れ替えて保存」が押せない');
        var target = Dopa.save.findPlayer(ui.store, mate.getAttribute('data-player'));
        // 1回目：文が変わるだけ
        replace.click();
        var want = 'もう一度押すと' + target.name + 'を消して保存します';
        if (replace.textContent !== want) bad.push('入れ替えの1回目の文「' + replace.textContent + '」');
        if (ids(ui.players()).join() !== before || storage.writes() !== 0) bad.push('1回目で名鑑が変わった');
        top.click();
        if (replace.hasAttribute('data-armed') || replace.textContent !== 'この選手と入れ替えて保存') bad.push('ほか（上のカード）を押しても入れ替えが戻らない');
        // 速すぎる2回目は受け付けない
        G.gapMs = 1e9;
        replace.click();
        replace.click();
        if (ui.currentScreen() !== 'rosterFull' || ids(ui.players()).join() !== before) bad.push('速すぎる2回目で決まった');
        G.gapMs = 0;
        // 画面が出た直後は受け付けない（前の画面の連打）
        G.lockMs = 1e9;
        ui.show('rosterFull');
        q('.rfull__card[data-mate="1"]').click();
        btn('replace-save').click();
        if (btn('replace-save').hasAttribute('data-armed')) bad.push('画面が出た直後の押下を受け付けた');
        G.lockMs = 0;
        ui.show('rosterFull');
        // 入れ替える（今回のチームメイトを消す）
        q('.rfull__card[data-player="' + target.id + '"]').click();
        btn('replace-save').click();
        btn('replace-save').click();
        var after = ui.players();
        if (ui.currentScreen() !== 'result') bad.push('2回押しても結果カードへ進まない（' + ui.currentScreen() + '）');
        if (after.length !== max) bad.push('入れ替えたあと ' + after.length + '人');
        if (ui.hasPlayer(target.id)) bad.push('選んだ選手が名鑑に残っている');
        if (!after.length || after[after.length - 1].id !== me.id) bad.push('今回の選手が末尾に入っていない');
        var kept = ids(after.slice(0, -1)).join();
        var wantKept = before.split(',').filter(function (id) { return id !== target.id; }).join();
        if (kept !== wantKept) bad.push('ほかの選手の並びが変わった');
        var back = Dopa.save.parse(storage.raw(KEY));
        if (!back.ok || ids(back.store.players).join() !== ids(after).join()) bad.push('書き込み先に入れ替えが書かれていない');
        if (ui.pendingSave) bad.push('入れ替えたあと ui.pendingSave が残っている');
        var sec = q('section.result');
        var sub = q('.head__sub');
        if (!sec || sec.getAttribute('data-save-choice') !== 'replaced') bad.push('結果カードの data-save-choice が replaced でない');
        if (!sub || sub.textContent !== target.name + 'と入れ替えて保存しました') bad.push('結果カードの文「' + (sub ? sub.textContent : '') + '」');
        notes.push('入れ替え：' + target.name + '（今回のチームメイト）を消して末尾に今回の選手、' + after.length + '人');
        // 保存しない
        storage = localStore(m.players.slice(0, max));
        before = ids(ui.players()).join();
        finish(m.scene);
        if (ui.currentScreen() !== 'rosterFull') throw new Error('2回目に rosterFull に進まない');
        btn('skip-save').click();
        if (ui.currentScreen() !== 'rosterFull') bad.push('「保存しない」の1回目で進んだ');
        btn('skip-save').click();
        if (ui.currentScreen() !== 'result') bad.push('「保存しない」を2回押しても結果カードへ進まない');
        if (ids(ui.players()).join() !== before) bad.push('保存しないのに名鑑が変わった');
        if (storage.writes() !== 0) bad.push('保存しないのに書き込み ' + storage.writes() + '回');
        if (ui.hasPlayer(me.id)) bad.push('保存しないのに今回の選手が名鑑にいる');
        sec = q('section.result');
        sub = q('.head__sub');
        if (!sec || sec.getAttribute('data-save-choice') !== 'skipped' || sec.getAttribute('data-saved') !== '0') bad.push('結果カードの data-save-choice・data-saved');
        if (!sub || sub.textContent !== '保存しませんでした') bad.push('結果カードの文「' + (sub ? sub.textContent : '') + '」');
        notes.push('保存しない：名鑑と書き込み先は変わらず「保存しませんでした」');
        notes.push('1回目は文だけ・ほかを押すと戻る・直後と速すぎる2回目は受け付けない');
      } catch (e) {
        bad.push((e && e.message) || String(e));
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : notes.join('。') };
    },
    { screen: 'rosterFull' },
  );

  // ---- 100人の描画の時間（記録。D-153 (4)） ----
  var TIMED = { 'roster:max': true, 'teammates:max': true, 'rosterFull:': true };

  function median(list) {
    var s = list.slice().sort(function (a, b) { return a - b; });
    return s[Math.floor(s.length / 2)];
  }

  function ms(v) {
    return Math.round(v * 10) / 10;
  }

  ui.registerSelfTest('100人の名鑑・チームメイト選択の描画の時間（M14、X1。記録）', function (ctx) {
    var key = ctx.screen + ':' + (presetName() || '');
    if (!TIMED[key]) return { ok: true, detail: '測る見本ではない（roster:max・teammates:max・rosterFull）' };
    var saved = snapshot();
    var times = [];
    var extra = '';
    try {
      for (var i = 0; i < TIMING_RUNS; i++) {
        var t0 = performance.now();
        ui.show(ctx.screen, saved.ctx || undefined);
        app().getBoundingClientRect();
        void document.body.offsetHeight;
        times.push(performance.now() - t0);
      }
      if (ctx.screen === 'teammates' && q('[data-action="recommend"]')) {
        var t1 = performance.now();
        q('[data-action="recommend"]').click();
        void document.body.offsetHeight;
        extra = '、「おすすめで選ぶ」を押して描き直すまで ' + ms(performance.now() - t1) + 'ms';
      }
    } finally {
      restore(saved, ctx);
    }
    var n = ui.players().length;
    return { ok: true, detail: (presetName() ? key : ctx.screen + '（既定）') + ' ' + n + '人：描画と配置 中央 ' + ms(median(times)) + 'ms（最大 ' + ms(Math.max.apply(null, times)) + 'ms、' + TIMING_RUNS + '回）' + extra };
  });
  // ---- X3：抽選のリールと引き直し（T-1410。D-154 (2)・D-156、docs/api.md 18.8） ----
  // - 「抽選の引き直し（M14、X3）」（create:reveal で動く）：押すと能力が変わり、名前・守備位置・モードはそのまま、
  //   「あと N 回」は pending.rerollsLeft どおりに減り、0回で押せない「引き直しは終わり」。演出中は押しても引き直さない。
  //   戻って同じ名前と守備位置で作り直すと同じ選手で、回数は戻らない（D-156）。成長型はリールでも「？」
  // - 「抽選の演出の長さ（M14、X3）」（create:genius で動く）：表（能力の数と色の段階のすべて）で3秒以内、
  //   段階0〜2の画面の時計の一番長い待ちが3秒以内、天才型を本当に動かして3秒以内に止まり、長押しで短く、動きを減らす設定で短い
  // - 「抽選の期待度の色と結果（M14、X3。ガセなし）」（create:reveal で動く）：色の並びは W5（ui.playFx.expectColors）と同じ、
  //   天才型は金・才やレアだけは赤・ほかは色なし。多くの seed で選手と色の段階を突き合わせ、画面の印も確かめる
  var DRAW_SEEDS = 400;
  var DRAW_MAX_MS = 3000;
  var HOLD_TEST_MS = 20;
  var DRAW_NAME = 'リール君';

  function wait(t) {
    return new Promise(function (r) { setTimeout(r, t); });
  }

  function drawScene(seed, pred) {
    for (var i = 0; i < DRAW_SEEDS; i++) {
      var f = Dopa.fixtures.forScreen('create', seed + i);
      if (!f.state || f.state.phase !== 'create') return null;
      var pos = f.state.pending.positions[(seed + i) % f.state.pending.positions.length];
      var r = Dopa.engine.step(f.state, { type: 'createPlayer', name: DRAW_NAME, position: pos });
      if (!pred || pred(r)) return { state: r.state, events: r.events };
    }
    return null;
  }

  function showDraw(game, extra) {
    ui.game = game;
    ui.show('create', extra);
  }

  function rerollText() {
    var b = q('[data-action="reroll"]');
    return b ? b.textContent.replace(/\s+/g, '') : null;
  }

  function wantText(left) {
    return left > 0 ? '引き直す（あと' + left + '回）' : '引き直しは終わり';
  }

  function growthLeak() {
    var tag = q('.tag--growth');
    if (!tag) return '成長型の札がない';
    var G = Dopa.config.growthTypes;
    var leak = Object.keys(G).filter(function (k) { return tag.textContent.indexOf(G[k].label) >= 0; });
    return tag.textContent.indexOf('？') < 0 || leak.length ? '成長型の札「' + tag.textContent + '」' : null;
  }

  ui.registerSelfTest(
    '抽選の引き直し（M14、X3）',
    function (ctx) {
      if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var max = Dopa.config.player.reroll.max;
      try {
        var game = drawScene(seedOf(ctx));
        if (!game) return '抽選の結果の局面が作れません';
        showDraw(game);
        // 演出中に押しても引き直さない（タップは早送り）
        if (!ui.beats.running() || !ui.screenBusy) bad.push('抽選の演出が始まらない');
        q('[data-action="reroll"]').click();
        if (ui.game.state !== game.state) bad.push('演出中に押して引き直した');
        ui.beats.skip();
        var first = JSON.stringify(ui.game.state.player);
        var p0 = ui.game.state.player;
        var mode = ui.game.state.mode;
        var leak = growthLeak();
        if (leak) bad.push(leak);
        var left = ui.game.state.pending.rerollsLeft;
        if (left !== max || rerollText() !== wantText(left)) bad.push('はじめの文「' + rerollText() + '」（あと ' + left + ' 回）');
        var seen = [first];
        var leftAtBack = null;
        var playerAtBack = null;
        for (var i = 1; i <= max; i++) {
          var before = JSON.stringify(ui.game.state.player.stats);
          if (!ui.selftestClick('[data-action="reroll"]')) {
            bad.push(i + '回目：押せない');
            break;
          }
          var st = ui.game.state;
          var ev = ui.findEvent(ui.game.events, 'playerRerolled');
          if (!ev || ev.reroll !== i) bad.push(i + '回目：playerRerolled がない');
          if (ui.currentScreen() !== 'create' || !ui.beats.running() || !ui.screenBusy) bad.push(i + '回目：リールがもう一度回らない');
          ui.beats.skip();
          if (JSON.stringify(st.player.stats) === before) bad.push(i + '回目：能力が変わらない');
          if (st.player.name !== p0.name || st.player.position !== p0.position || st.mode !== mode || st.player.id !== p0.id) bad.push(i + '回目：名前・守備位置・モード・ID が変わった');
          if (st.pending.rerollsLeft !== max - i || rerollText() !== wantText(max - i)) bad.push(i + '回目：文「' + rerollText() + '」（あと ' + st.pending.rerollsLeft + ' 回）');
          if (q('.reveal__name').textContent !== st.player.name) bad.push(i + '回目：画面の名前');
          leak = growthLeak();
          if (leak) bad.push(i + '回目：' + leak);
          seen.push(JSON.stringify(st.player));
          if (i === 1) {
            leftAtBack = st.pending.rerollsLeft;
            playerAtBack = JSON.stringify(st.player);
            // 戻って同じ名前と守備位置で作り直す：同じ選手、回数は戻らない（D-156）
            ui.selftestClick('[data-action="back"]');
            if (ui.game.state.phase !== 'create' || !document.getElementById('create-name')) bad.push('抽選の結果の「‹」で入力に戻らない');
            ui.selftestClick('[data-action="create"]');
            ui.beats.skip();
            if (JSON.stringify(ui.game.state.player) !== playerAtBack) bad.push('戻って作り直した選手が違う');
            if (ui.game.state.pending.rerollsLeft !== leftAtBack || rerollText() !== wantText(leftAtBack)) bad.push('戻って作り直すと回数が戻った「' + rerollText() + '」');
          }
        }
        var btn = q('[data-action="reroll"]');
        if (!btn || !btn.disabled || rerollText() !== '引き直しは終わり') bad.push('0回で押せる・文が違う「' + rerollText() + '」');
        var end = ui.game.state;
        if (btn) btn.click();
        if (ui.game.state !== end) bad.push('0回で押して引き直した');
        notes.push('引き直し ' + max + '回で能力が変わり、文は ' + wantText(max) + ' → ' + wantText(0) + '、戻って作り直しても あと' + leftAtBack + '回のまま同じ選手');
        // チームメイト選択から戻ったとき（ctx.still）は止まった形
        ui.show('create', { still: true });
        if (ui.beats.running() || ui.screenBusy) bad.push('止まった形で演出が動く');
        if (qa('.sroll, .greel').some(function (n) { return !n.hidden; })) bad.push('止まった形でリールが見える');
      } catch (e) {
        bad.push('例外 ' + ((e && e.message) || e));
      } finally {
        restore(saved, ctx);
        ui.beats.skip();
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : notes.join('、') };
    },
    { screen: 'create' },
  );

  // mode の設定で描いたときの、画面の時計の一番長い待ち（selftest-motion.js の measure と同じ考え）
  function longestTimer(game, mode) {
    var g = globalThis;
    var undo = ui.forceMotion(mode);
    var st = g.setTimeout;
    var max = 0;
    g.setTimeout = function (fn, t) {
      if (t > max) max = t;
      return st.apply(g, arguments);
    };
    try {
      showDraw(game);
    } finally {
      g.setTimeout = st;
      undo();
      ui.beats.skip();
    }
    return max;
  }

  function section() {
    return q('.screen.create');
  }

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: 9, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  // 本当に動かして、終わるまでの時間（ミリ秒）。hold なら始めてすぐ長押しする
  function runDraw(game, mode, hold) {
    var undo = ui.forceMotion(mode);
    var savedMs = ui.hold.HOLD.ms;
    if (hold) ui.hold.HOLD.ms = HOLD_TEST_MS;
    var t0 = performance.now();
    showDraw(game);
    var busy = ui.screenBusy;
    if (!busy || !ui.beats.running()) {
      undo();
      ui.hold.HOLD.ms = savedMs;
      return Promise.resolve(-1);
    }
    var target = section();
    if (hold) pointer(target, 'pointerdown');
    return Promise.race([busy, wait(DRAW_MAX_MS * 2)]).then(function () {
      var t = performance.now() - t0;
      if (hold) pointer(target, 'pointerup');
      undo();
      ui.hold.HOLD.ms = savedMs;
      ui.beats.skip();
      return Math.round(t);
    });
  }

  ui.registerSelfTest(
    '抽選の演出の長さ（M14、X3）',
    function (ctx) {
      if (presetName() !== 'genius') return { ok: true, detail: '見本 create:genius で回す' };
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var F = ui.drawFx;
      var kinds = Dopa.config.player.stats;
      Object.keys(kinds).forEach(function (k) {
        [0, 1, 2].forEach(function (lv) {
          if (!(F.total(kinds[k].length, lv) <= DRAW_MAX_MS)) bad.push('表 ' + k + ' 段階' + lv + '：' + F.total(kinds[k].length, lv) + 'ms');
        });
      });
      var seed = seedOf(ctx);
      var scenes = [0, 1, 2].map(function (lv) { return drawScene(seed, function (r) { return F.level(r.events, r.state.player) === lv; }); });
      var res = {};
      return Promise.resolve()
        .then(function () {
          scenes.forEach(function (g, lv) {
            if (!g) return bad.push('段階' + lv + 'の抽選が見つからない');
            var n = longestTimer(g, 'normal');
            var r = longestTimer(g, 'reduce');
            if (!(n <= DRAW_MAX_MS) || !(r < n)) bad.push('段階' + lv + '：時計 normal ' + n + 'ms・reduce ' + r + 'ms');
            notes.push('段階' + lv + ' ' + n + 'ms（reduce ' + r + 'ms）');
          });
          if (!scenes[2]) return null;
          return runDraw(scenes[2], 'normal', false)
            .then(function (t) {
              res.normal = t;
              return runDraw(scenes[2], 'normal', true);
            })
            .then(function (t) {
              res.hold = t;
              return runDraw(scenes[2], 'reduce', false);
            })
            .then(function (t) {
              res.reduce = t;
              if (!(res.normal > 0 && res.normal <= DRAW_MAX_MS)) bad.push('天才型の演出 ' + res.normal + 'ms');
              if (!(res.hold >= 0 && res.hold < res.normal / 2)) bad.push('長押しで短くならない ' + res.hold + 'ms');
              if (!(res.reduce >= 0 && res.reduce < res.normal / 2)) bad.push('動きを減らす設定で短くならない ' + res.reduce + 'ms');
              notes.push('天才型を動かして ' + res.normal + 'ms・長押し ' + res.hold + 'ms・動きを減らす設定 ' + res.reduce + 'ms');
            });
        })
        .then(null, function (e) { bad.push('例外 ' + ((e && e.message) || e)); })
        .then(function () {
          restore(saved, ctx);
          ui.beats.skip();
          return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : '上限 ' + DRAW_MAX_MS + 'ms：' + notes.join('、') };
        });
    },
    { screen: 'create' },
  );

  ui.registerSelfTest(
    '抽選の期待度の色と結果（M14、X3。ガセなし）',
    function (ctx) {
      if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
      var saved = snapshot();
      var bad = [];
      var F = ui.drawFx;
      var P = ui.playShow;
      // 色の並びは W5 と同じ：溜めの段階ごとの最後の色が同じ役の expectColors と一致する
      var ids = Dopa.config.slot.outcomes.map(function (o) { return o.id; });
      [1, 2].forEach(function (lv) {
        var want = F.colors(lv).join(',');
        var same = ids.filter(function (id) { return ui.playFx.expectColors(id, 'normal').join(',') === want; });
        if (!same.length || F.colors(lv)[F.colors(lv).length - 1] !== P.FINAL_BY_LEVEL[lv]) bad.push('段階' + lv + 'の色 ' + want + ' が W5 の並びと違う');
      });
      if (F.colors(0).length) bad.push('段階0に色がある');
      var count = [0, 0, 0];
      var seed = seedOf(ctx);
      for (var i = 0; i < DRAW_SEEDS; i++) {
        var g = drawScene(seed + i);
        if (!g) break;
        var p = g.state.player;
        var plus = p.abilities.some(function (a) { return a.kind === 'talent' || a.kind === 'rare'; });
        var want = p.genius ? 2 : plus ? 1 : 0;
        var lv = F.level(g.events, p);
        count[lv]++;
        if (lv !== want) bad.push('seed ' + (seed + i) + '：段階 ' + lv + '（' + want + ' のはず）');
        if (F.level([], p) !== lv) bad.push('seed ' + (seed + i) + '：events がないときの段階が違う');
      }
      try {
        [0, 1, 2].forEach(function (lv) {
          var g = drawScene(seed, function (r) { return F.level(r.events, r.state.player) === lv; });
          if (!g) return;
          showDraw(g);
          var greel = q('.greel');
          // 拍ごとに見て、色の印が段階の並びどおりに上がる（落ちない・飛ばない）
          var beats = F.beats(q('.stats').children.length, lv, null).filter(function (b) { return /^c\d/.test(b.name); });
          ui.beats.skip();
          var sec = section();
          var last = sec.getAttribute('data-fx-color');
          var fin = F.colors(lv);
          if (lv === 0 ? last !== null || (greel && greel.hasAttribute('data-fx-color')) : last !== fin[fin.length - 1] || greel.getAttribute('data-fx-color') !== last) bad.push('段階' + lv + '：画面の色 ' + last);
          if (beats.length !== fin.length) bad.push('段階' + lv + '：色の拍 ' + beats.length);
          if (sec.getAttribute('data-draw-level') !== String(lv)) bad.push('段階' + lv + '：data-draw-level');
          if ((lv === 2) !== !!q('.reveal__banner')) bad.push('段階' + lv + '：天才型の帯');
        });
      } finally {
        restore(saved, ctx);
        ui.beats.skip();
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : DRAW_SEEDS + ' seed で色の段階が結果どおり（色なし ' + count[0] + '・赤 ' + count[1] + '・金 ' + count[2] + '）、W5 と同じ並び' };
    },
    { screen: 'create' },
  );
})();

// ---- X4・X5（T-1413。D-155・D-160 (A)(D)・D-161 (2)、docs/api.md 18.8） ----
// - 「SS の色（M14、X5）」（全画面）：SS の札は S と違う地（--rank-SS〜--rank-SS-2）で、白い文字と地の差が 4.5:1 以上。
//   画面の札はどれも文字と class（rank--X）が同じで、SS の札は見本の SS の札と同じ地。SS の見本（result:ss・roster:ss・
//   roster:ss-detail・teammates:ss・play:capped）では SS の札が1つ以上ある
// - 「限界突破の演出（M14、X5）」（tournament:brk で回る）：突破のイベントの年だけ「限界突破！」の層と結果の札が出る
//   （イベントを除いて描き直すと出ない）。層は1つで、能力の名前は config.player.statLabels を「・」でつないだもの。
//   本当に動かして、層が出てから消えるまで 2000ms 以内。層が出たところで長押しすると早く終わる（ふつうの半分未満）。
//   動きを減らす設定では層の長さがふつうより短い
// - 「上限の札の数（M14、X4・X5）」（play:capped・play:note・play:note-wall で回る）：上限の札の data-cap は
//   Dopa.engine.statCapOf と同じで、capped には100と120の両方がある。リールを押すと gainNote('capped', mode, cap) の文が出る。
//   球速は高校以上で120なら170km/h（Dopa.view.velocityKmh と ui.statList）
// - 「モード選択に能力の上限がない（M14、X4）」（mode）：上限の札と数字がなく、X4 の文がある
// - 「演出中の引き直しは押せない見た目（M14、D-161 (2)）」（create:reveal で回る）：演出中は disabled の札と同じ不透明度で
//   aria-disabled="true"、終わると元に戻る
// - 「結果カードの見出しの下の文に1字だけの行がない（M14、D-160 (D)）」（result）：いまの文と、8文字の名前の入れ替えの文などを
//   見出しの幅で並べて、2行目からの行が1字だけにならない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 見本ごとの待ち時間の上限など（見た目の確かめの値。ゲームの数値ではない）
  var BRK_MAX_MS = 2000;
  var HOLD_MS = 20;
  var RUN_GUARD_MS = 12000;
  var MIN_CONTRAST = 4.5;
  var SS_PRESETS = { result: ['ss'], roster: ['ss', 'ss-detail'], teammates: ['ss'], play: ['capped', 'note', 'note-wall'] };
  var LONG_NAME = 'ながいなまえの子';
  var TRANSITION_WAIT_MS = 400;
  var LOOK_MS = 60;

  function app() {
    return document.getElementById('app');
  }

  function presetName() {
    return document.documentElement.getAttribute('data-preset');
  }

  function all(root, sel) {
    return Array.prototype.slice.call(root.querySelectorAll(sel));
  }

  function wait(t) {
    return new Promise(function (r) { setTimeout(r, t); });
  }

  function lum(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map(function (c) {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }).reduce(function (a, c, i) { return a + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }

  function contrast(a, b) {
    var x = lum(a);
    var y = lum(b);
    if (x === null || y === null) return 0;
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  function paint(n) {
    var cs = getComputedStyle(n);
    return cs.backgroundImage + '|' + cs.backgroundColor + '|' + cs.color;
  }

  ui.registerSelfTest('SS の色（M14、X5）', function (ctx) {
    var root = ctx.root;
    var bad = [];
    var box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:-999px;top:0';
    var ss = box.appendChild(ui.rankBadge('SS'));
    var s = box.appendChild(ui.rankBadge('S'));
    root.appendChild(box);
    var ssPaint = paint(ss);
    if (ssPaint === paint(s) || getComputedStyle(ss).backgroundImage === getComputedStyle(s).backgroundImage) bad.push('SS と S が同じ色');
    box.remove();
    var css = getComputedStyle(document.documentElement);
    var ink = css.getPropertyValue('--rank-SS-ink');
    ['--rank-SS', '--rank-SS-2'].forEach(function (v) {
      var c = contrast(ink, css.getPropertyValue(v));
      if (!(c >= MIN_CONTRAST)) bad.push(v + ' と文字の差 ' + c.toFixed(2));
    });
    var count = 0;
    all(root, '.rank').forEach(function (n) {
      var r = n.textContent;
      if (!n.classList.contains('rank--' + r)) bad.push('札「' + r + '」の class ' + n.className);
      if (r === 'SS') {
        count++;
        if (paint(n).split('|')[0] !== ssPaint.split('|')[0]) bad.push('SS の札の地が違う');
      }
    });
    var want = SS_PRESETS[ctx.screen];
    if (want && want.indexOf(presetName()) >= 0 && !count) bad.push('SS の見本に SS の札がない');
    return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || 'SS は S と違う地、文字との差 ' + MIN_CONTRAST + ':1 以上、画面の SS の札 ' + count + '個' };
  });

  // ---- 限界突破の演出 ----

  function tourSection() {
    return app().querySelector('.screen.tour');
  }

  // 動かして、拍の名前ごとに来た時刻（描き始めからのミリ秒）を記録する。atBrk(section) は拍 brk が来たとき1回呼ぶ
  function runTour(c, mode, atBrk) {
    var undo = ui.forceMotion(mode);
    var marks = {};
    var t0 = performance.now();
    var obs = null;
    try {
      ui.show('tournament', c);
    } finally {
      undo();
    }
    var sec = tourSection();
    var busy = ui.screenBusy;
    if (!sec || !busy || !ui.beats.running()) return Promise.resolve(null);
    var seen = { visible: false };
    obs = new MutationObserver(function () {
      var b = sec.getAttribute('data-fx-beat');
      if (b && marks[b] === undefined) {
        marks[b] = Math.round(performance.now() - t0);
        if (b === 'brk') {
          // 見え方は移り変わり（動きを減らす設定の CSS では 1ms の transition）が済んでから読む
          setTimeout(function () {
            var box = sec.querySelector('.brk__box');
            seen.visible = !!box && sec.getAttribute('data-fx-beat') === 'brk' && getComputedStyle(box).visibility === 'visible' && !box.closest('[hidden]');
          }, LOOK_MS);
          if (atBrk) atBrk(sec);
        }
      }
    });
    obs.observe(sec, { attributes: true, attributeFilter: ['data-fx-beat', 'data-fx'] });
    return Promise.race([busy, wait(RUN_GUARD_MS)]).then(function () {
      obs.disconnect();
      marks.end = Math.round(performance.now() - t0);
      ui.beats.skip();
      var brk = sec.querySelector('.brk');
      return { marks: marks, visible: seen.visible, goneAtEnd: !brk || brk.hidden };
    });
  }

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: 11, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  ui.registerSelfTest(
    '限界突破の演出（M14、X5）',
    function (ctx) {
      if (presetName() !== 'brk') return { ok: true, detail: '見本 tournament:brk で回る' };
      var c = ui.currentContext();
      var ev = ui.findEvent(c.events, 'breakthrough');
      if (!ev) return '見本に breakthrough のイベントがない';
      var bad = [];
      var notes = [];
      var names = ev.stats.map(function (k) { return Dopa.config.player.statLabels[k]; }).join('・');
      var word = Dopa.config.breakthrough.label + '！';
      var savedHold = ui.hold.HOLD.ms;
      function check(tag, withBrk) {
        var sec = tourSection();
        var layers = all(sec, '.brk');
        var tags = all(sec, '.tag--brk');
        if (withBrk) {
          if (layers.length !== 1 || tags.length !== 1) bad.push(tag + '：層 ' + layers.length + '・札 ' + tags.length);
          if (layers[0] && layers[0].textContent !== word + names) bad.push(tag + '：層の文「' + layers[0].textContent + '」');
          if (tags[0] && tags[0].textContent !== word + names) bad.push(tag + '：札の文「' + tags[0].textContent + '」');
          if (sec.getAttribute('data-brk') !== ev.stats.join(' ')) bad.push(tag + '：data-brk');
        } else if (layers.length || tags.length || sec.hasAttribute('data-brk')) bad.push(tag + '：突破のない年に限界突破が出た');
      }
      if (!(ui.brkFx.show <= BRK_MAX_MS)) bad.push('表の長さ ' + ui.brkFx.show + 'ms');
      check('終わりの形', true);
      var res = {};
      return Promise.resolve()
        .then(function () {
          // 突破のイベントを除くと（同じ大会の、突破のない年）出ない
          var plain = Object.assign({}, c, { events: c.events.filter(function (e) { return e.type !== 'breakthrough'; }) });
          ui.show('tournament', plain);
          var sawBrk = tourSection().getAttribute('data-fx-beat') === 'brk';
          ui.beats.skip();
          check('突破なし', false);
          if (sawBrk) bad.push('突破なしで拍 brk');
          return runTour(c, 'normal', null);
        })
        .then(function (r) {
          res.normal = r;
          ui.hold.HOLD.ms = HOLD_MS;
          return runTour(c, 'normal', function (sec) { pointer(sec, 'pointerdown'); });
        })
        .then(function (r) {
          res.hold = r;
          var sec = tourSection();
          if (sec) pointer(sec, 'pointerup');
          ui.hold.HOLD.ms = savedHold;
          return runTour(c, 'reduce', null);
        })
        .then(function (r) {
          res.reduce = r;
          ['normal', 'hold', 'reduce'].forEach(function (k) {
            if (!res[k] || res[k].marks.brk === undefined) bad.push(k + '：拍 brk が来ない');
          });
          if (bad.length) return;
          var n = res.normal.marks;
          var showN = n['brk-end'] - n.brk;
          var showH = res.hold.marks.end - res.hold.marks.brk;
          var r2 = res.reduce.marks;
          var showR = r2['brk-end'] - r2.brk;
          if (!res.normal.visible) bad.push('拍 brk で層が見えない');
          if (!res.normal.goneAtEnd) bad.push('終わっても層が残る');
          if (!(showN > 0 && showN <= BRK_MAX_MS)) bad.push('層の長さ ' + showN + 'ms');
          if (!(showH >= 0 && showH < showN / 2)) bad.push('長押しで短くならない ' + showH + 'ms');
          if (!(showR > 0 && showR < showN)) bad.push('動きを減らす設定で短くならない ' + showR + 'ms');
          notes.push('層 ' + showN + 'ms（結果から ' + (n.brk - n.result) + 'ms 後、全体 ' + n.end + 'ms）・長押し ' + showH + 'ms・動きを減らす設定 ' + showR + 'ms（全体 ' + r2.end + 'ms）');
        })
        .then(null, function (e) { bad.push('例外 ' + ((e && e.message) || e)); })
        .then(function () {
          ui.hold.HOLD.ms = savedHold;
          ui.show('tournament', c);
          ui.beats.skip();
          return { ok: !bad.length, detail: bad.slice(0, 6).join(' / ') || '「' + word + names + '」1回、突破のない年は出ない。' + notes.join('') };
        });
    },
    { screen: 'tournament' },
  );

  // ---- 上限の札 ----

  ui.registerSelfTest(
    '上限の札の数（M14、X4・X5）',
    function (ctx) {
      var bad = [];
      var C = Dopa.config;
      var vel = ui.velocityStat();
      var probe = {};
      probe[vel] = C.breakthrough.cap;
      var list = ui.statList(probe, 'pitcher', { stage: 'high' });
      var kmh = list.querySelector('.stat__kmh');
      if (Dopa.view.velocityKmh(C.breakthrough.cap, 'high') !== 170 || !kmh || kmh.textContent !== '170km/h') bad.push('球速 ' + C.breakthrough.cap + ' の表示 ' + (kmh && kmh.textContent));
      Object.keys(C.modes).forEach(function (m) {
        if (Dopa.view.gainNote('capped', m).indexOf(String(C.modes[m].statCap)) < 0) bad.push(m + ' の上限の文');
      });
      var p = presetName();
      if (['capped', 'note', 'note-wall'].indexOf(p) < 0) return { ok: !bad.length, detail: bad.join(' / ') || '球速 170km/h（見本 play:capped で札を見る）' };
      var state = ui.currentContext().state;
      var caps = {};
      var marks = all(ctx.root, '.reel .reel__mark--capped');
      marks.forEach(function (m) {
        var reel = m.closest('.reel');
        var stat = reel.getAttribute('data-stat');
        var want = Dopa.engine.statCapOf(state.player, stat, state.mode);
        caps[want] = true;
        if (m.getAttribute('data-cap') !== String(want) || reel.getAttribute('data-cap') !== String(want)) bad.push(stat + ' の札 ' + m.getAttribute('data-cap') + '（' + want + '）');
        ui.tip.close();
        reel.click();
        var tip = ui.tip.current();
        var text = Dopa.view.gainNote('capped', state.mode, want);
        if (!tip || tip.textContent.indexOf(text) < 0 || text.indexOf(String(want)) < 0) bad.push(stat + ' の文（' + text + '）');
      });
      ui.tip.close();
      if (!caps[C.modes[state.mode].statCap] || !caps[C.breakthrough.cap]) bad.push('100と120の札がそろわない（' + Object.keys(caps).join('・') + '）');
      ui.show('play', ui.currentContext());
      if (ui.playFx.skip) ui.playFx.skip();
      return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '上限の札 ' + marks.length + '枚（' + Object.keys(caps).join('・') + '）が statCapOf と同じ、球速 170km/h' };
    },
    { screen: 'play' },
  );

  // ---- モード選択 ----

  ui.registerSelfTest(
    'モード選択に能力の上限がない（M14、X4）',
    function (ctx) {
      var bad = [];
      var C = Dopa.config;
      all(ctx.root, '[data-mode]').forEach(function (b) {
        var id = b.getAttribute('data-mode');
        if (b.querySelector('.mode-btn__cap, [data-cap]') || /上限|\d/.test(b.textContent)) bad.push(id + '「' + b.textContent + '」');
      });
      var note = ctx.root.querySelector('.mode-note');
      if (!note || note.textContent.indexOf('当たりやすく指名されやすい代わりに、1回の伸びが少ない') < 0) bad.push('X4 の文がない');
      if (/上限|小粒/.test(ctx.root.textContent)) bad.push('上限・小粒の言葉が残る');
      if (!C.modes.easy || !C.modes.veryEasy) bad.push('モードがない');
      return { ok: !bad.length, detail: bad.join(' / ') || '接待・超接待とも数字なし、X4 の文あり' };
    },
    { screen: 'mode' },
  );

  // ---- 演出中の引き直し ----

  ui.registerSelfTest(
    '演出中の引き直しは押せない見た目（M14、D-161 (2)）',
    function (ctx) {
      if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
      var c = ui.currentContext();
      var bad = [];
      try {
        ui.show('create', c);
        var btn = app().querySelector('[data-action="reroll"]');
        if (!btn || btn.disabled) return '引き直せる見本でない';
        if (!ui.beats.running()) bad.push('演出が動いていない');
        var off = btn.cloneNode(true);
        off.disabled = true;
        off.removeAttribute('data-action');
        off.style.position = 'absolute';
        off.style.left = '-999px';
        app().querySelector('.create').appendChild(off);
        var csOn = getComputedStyle(btn);
        var csOff = getComputedStyle(off);
        var runOp = csOn.opacity;
        if (runOp !== csOff.opacity || csOn.boxShadow !== csOff.boxShadow) bad.push('演出中 opacity ' + runOp + '・影 ' + csOn.boxShadow + '（disabled は ' + csOff.opacity + '）');
        if (btn.getAttribute('aria-disabled') !== 'true') bad.push('演出中に aria-disabled がない');
        off.remove();
        ui.beats.skip();
        // 終わったあと（opacity の移り変わりが済んでから）は元の見た目
        return wait(TRANSITION_WAIT_MS).then(function () {
          if (getComputedStyle(btn).opacity !== '1' || btn.hasAttribute('aria-disabled')) bad.push('終わっても押せない見た目のまま（opacity ' + getComputedStyle(btn).opacity + '）');
          ui.show('create', c);
          ui.beats.skip();
          return { ok: !bad.length, detail: bad.join(' / ') || '演出中は disabled と同じ（opacity ' + runOp + '・aria-disabled）、終わると戻る' };
        });
      } catch (e) {
        ui.show('create', c);
        ui.beats.skip();
        throw e;
      }
    },
    { screen: 'create' },
  );

  // ---- 結果カードの見出しの下の文 ----

  // 文字ごとの行（上端）を数え、行ごとの字数の配列を返す
  function lineCounts(node) {
    var tops = [];
    var counts = [];
    var walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var range = document.createRange();
    for (var t = walk.nextNode(); t; t = walk.nextNode()) {
      for (var i = 0; i < t.data.length; i++) {
        if (/\s/.test(t.data[i])) continue;
        range.setStart(t, i);
        range.setEnd(t, i + 1);
        var rect = range.getClientRects()[0];
        if (!rect) continue;
        var k = -1;
        for (var j = 0; j < tops.length; j++) if (Math.abs(tops[j] - rect.top) < rect.height / 2) k = j;
        if (k < 0) {
          tops.push(rect.top);
          counts.push(0);
          k = tops.length - 1;
        }
        counts[k]++;
      }
    }
    return counts;
  }

  ui.registerSelfTest(
    '結果カードの見出しの下の文に1字だけの行がない（M14、D-160 (D)）',
    function (ctx) {
      var head = ctx.root.querySelector('.result .head');
      if (!head) return { ok: true, detail: '結果カードでない' };
      var bad = [];
      var sub = head.querySelector('.head__sub');
      var now = sub ? lineCounts(sub) : [];
      if (now.slice(1).some(function (n) { return n === 1; })) bad.push('いまの文 ' + now.join('・'));
      var who = function () { return ui.nameEl('span', null, LONG_NAME, 'inline'); };
      var texts = [
        [who(), 'と入れ替えて保存しました'],
        [who(), 'と入れ替えました（保存はできていません）'],
        '選手名鑑に保存しました（' + Dopa.config.save.maxPlayers + '人目）',
        '名鑑に入れました（確認用の URL なので保存しません）',
        '名鑑に入れました（保存はできていません）',
      ];
      var title = head.querySelector('.head__title').textContent;
      var tried = 0;
      texts.forEach(function (t) {
        var share = head.querySelector('.share-btn');
        var h = ui.head(title, ui.resultSubParts(t), { extra: share ? share.cloneNode(true) : null });
        h.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;width:' + head.getBoundingClientRect().width + 'px';
        head.parentNode.appendChild(h);
        var counts = lineCounts(h.querySelector('.head__sub'));
        tried++;
        if (counts.slice(1).some(function (n) { return n === 1; })) bad.push('「' + h.querySelector('.head__sub').textContent + '」' + counts.join('・'));
        h.remove();
      });
      return { ok: !bad.length, detail: bad.slice(0, 4).join(' / ') || 'いまの文 ' + (now.join('・') || 'なし') + '字の行、8文字の名前などの ' + tried + '文も1字だけの行なし' };
    },
    { screen: 'result' },
  );
})();
