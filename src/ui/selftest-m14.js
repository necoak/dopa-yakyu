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
})();
