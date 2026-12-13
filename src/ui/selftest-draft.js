// 自己テスト：ドラフトのあとの選択（M6、T-602。D-053〜D-058）。?selftest のときだけ動く。
// - 「ドラフトのあとの選択」（タイトルで動く）：高校のドラフトの場面を Dopa.sim.autoAction で作り（ui.findScene）、
//   画面のボタンだけで4通り（入団する・指名を拒否して進む・進む・やめる）を通す。拒否とやめるは2回押しで、
//   1回目では進まない。入団は名鑑に入り、入団したときの伸びの帯が出る。引退は名鑑に入らず「残りません」と出て、
//   結果カードからもう一度遊べる。社会人のドラフト（最後）には選択のボタンが出ない
// - 「ドラフトの選択の押し間違い対策」（タイトルで動く。D-059）：選択のボタンが出た直後（タップの早送り・演出の終わり・
//   長押しの早送りを離したあと）の押下は無視され、ボタンが薄い。2回押しの速すぎる2回目は無視され、時間切れで元の形に戻る。
//   入団の目安はモード補正後の pending.joinGrowth（なければ joinBonus）
// - 「名鑑の上限（maxPlayers 人）と前の版で超えた名鑑の帯」（タイトルで動く）：上限ちょうどから addPlayer で1人足すと超え
//   （前の版の決まりで残った名鑑と同じ形。M14 の X2 からは本物の保存では足さず rosterFull で選ぶ）、名鑑に帯と「古い順に並べる」が出る
// - 「球団・育成・打球の名前の文字がない」（全画面）：画面の文字に「球団」「育成」と打球の名前（M7、D-062）が出ない（D-055・D-057）
// どれも終わったら ui.game・名鑑・書き込み先・保存の状態を元に戻し、テストの前の画面を描き直す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var click = ui.selftestClick;

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function snapshot() {
    return { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, ctx: ui.currentContext() };
  }

  function restore(saved, ctx) {
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
    ui.beats.skip();
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  // ドラフトの行動の直後の場面（ui.findScene）。test(ev, r) で選ぶ
  function draftScene(seed, test) {
    return ui.findScene({ seed: seed }, {
      match: function (prev, r, action) {
        if (action.type !== 'draft') return false;
        var ev = ui.findEvent(r.events, 'draft');
        return !!ev && test(ev, r);
      },
    });
  }

  // 場面を遊んでいる1プレイにしてドラフト会議の画面を描き、演出を早送りする（社会人は局面が result でもドラフト会議の画面で見せる）。
  // 早送りの直後の受け付け待ち（D-059）は、ここでは解く（待ちそのものは「押し間違い対策」の自己テストで確かめる）
  function open(scene) {
    ui.game = { state: scene.state, events: scene.events };
    ui.show('draft');
    ui.beats.skip();
    ui.choiceGuard.release();
  }

  function choiceButton(choice) {
    return q('[data-choice="' + choice + '"]');
  }

  // 2回押しの確かめ：1回目は進まず、ボタンが確かめの形になる。2回目で送る
  function pressTwice(choice, bad, tag) {
    var game = ui.game;
    var b = choiceButton(choice);
    if (!b) {
      bad.push(tag + '：「' + choice + '」のボタンがない');
      return false;
    }
    b.click();
    if (ui.game !== game || ui.currentScreen() !== 'draft') bad.push(tag + '：1回押しただけで進んだ');
    b = choiceButton(choice);
    if (!b || !b.hasAttribute('data-armed') || b.textContent.indexOf('もう一度') < 0) bad.push(tag + '：確かめの表示にならない（' + (b ? b.textContent : 'なし') + '）');
    if (b) b.click();
    return true;
  }

  function banned(bad, tag) {
    var words = ui.selftestBannedWords(app());
    if (words.length) bad.push(tag + 'に「' + words.join('・') + '」');
  }

  ui.registerSelfTest(
    'ドラフトのあとの選択（4通り・2回押し・引退は保存しない）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var seed = seedOf(ctx);
      // 2回押しの2回目は続けて押す（間の決まり GUARD.gapMs は「押し間違い対策」の自己テストで確かめる）
      var G = ui.choiceGuard.GUARD;
      var gap = G.gapMs;
      G.gapMs = 0;
      try {
        ui.setPlayers([]);
        ui.closeStore(null);
        var pick = draftScene(seed, function (ev, r) { return ev.kind === 'high' && ev.drafted && r.state.phase === 'draftChoice'; });
        var miss = draftScene(seed, function (ev, r) { return ev.kind === 'high' && !ev.drafted && r.state.phase === 'draftChoice'; });
        // 社会人の最後のドラフト（M9、D-078：高卒社会人の3・4年目の指名漏れは選択になるので、結果カードへ進む場面だけ）
        var work = draftScene(seed, function (ev, r) { return (ev.kind === 'workHigh' || ev.kind === 'workUniv') && r.state.phase === 'result'; });
        if (!pick || !miss || !work) return '場面が見つからない（指名 ' + !!pick + '・指名漏れ ' + !!miss + '・社会人 ' + !!work + '）';

        // 指名された：ボタンは options と同じ顔ぶれで、主ボタン（入団する）がいちばん下（V1、M11）。拒否のボタンに進む先
        open(pick);
        var opts = pick.state.pending.options;
        var shown = Array.prototype.map.call(app().querySelectorAll('[data-choice]'), function (b) { return b.getAttribute('data-choice'); });
        if (shown.slice().sort().join(',') !== opts.slice().sort().join(',')) bad.push('指名：ボタン ' + shown.join(',') + '（options は ' + opts.join(',') + '）');
        if (shown[shown.length - 1] !== 'join') bad.push('指名：いちばん下が「' + shown[shown.length - 1] + '」（主ボタンでない）');
        var primary = q('[data-primary]');
        if (!primary || primary.getAttribute('data-choice') !== 'join' || primary.textContent !== '入団する') bad.push('指名：主ボタンが「' + (primary ? primary.textContent : '') + '」');
        var refuseBtn = choiceButton('refuse');
        var nextLabel = ui.stageLabel(pick.state.pending.nextRoute);
        if (!refuseBtn || refuseBtn.textContent.indexOf('拒否') < 0 || refuseBtn.textContent.indexOf(nextLabel) < 0) bad.push('指名：拒否のボタン「' + (refuseBtn ? refuseBtn.textContent : 'なし') + '」');
        banned(bad, '指名の画面');

        // (1) 指名を拒否して進む（2回押し）→ 進学先選び。routeDecided の reason は refused
        if (pressTwice('refuse', bad, '拒否')) {
          var route = ui.findEvent(ui.game.events, 'routeDecided');
          if (ui.currentScreen() !== 'school' || !route || route.reason !== 'refused' || route.next !== pick.state.pending.nextRoute) bad.push('拒否：進学先選びへ進まない（' + ui.currentScreen() + '）');
          else if (app().textContent.indexOf('指名を拒否') < 0) bad.push('拒否：進学先選びに「指名を拒否」の知らせがない');
          else notes.push('拒否→' + nextLabel);
        }

        // (2) 入団する（拒否を1回押したあとでも、入団は1回で決まる）→ 結果カード。名鑑に入り、伸びの帯が出る
        open(pick);
        choiceButton('refuse').click();
        choiceButton('join').click();
        var st = ui.game.state;
        if (ui.currentScreen() !== 'result' || !st.ending || st.ending.type !== 'joined') bad.push('入団：結果カードへ進まない（' + ui.currentScreen() + '）');
        else {
          if (!st.result || !ui.hasPlayer(st.result.id)) bad.push('入団：名鑑に入らない');
          var bonus = ui.findEvent(ui.game.events, 'draftBonus');
          if (!bonus || !q('.rbonus')) bad.push('入団：伸びの帯がない');
          else if (app().querySelectorAll('.stat__gain').length !== Object.keys(bonus.gains).filter(function (k) { return bonus.gains[k] > 0; }).length) bad.push('入団：能力の +値の数');
          if (q('section.result').getAttribute('data-ending') !== 'joined') bad.push('入団：data-ending');
          banned(bad, '入団の結果カード');
          notes.push('入団→名鑑' + ui.players().length + '人');
        }

        // 指名漏れ：ボタンは options と同じ顔ぶれ（やめる・進む）で、主ボタン「〇〇へ進む」がいちばん下（V1、M11）
        open(miss);
        var missShown = Array.prototype.map.call(app().querySelectorAll('[data-choice]'), function (b) { return b.getAttribute('data-choice'); });
        if (missShown.slice().sort().join(',') !== miss.state.pending.options.slice().sort().join(',')) bad.push('指名漏れ：ボタン ' + missShown.join(','));
        if (missShown[missShown.length - 1] !== 'continue') bad.push('指名漏れ：いちばん下が「' + missShown[missShown.length - 1] + '」（主ボタンでない）');
        primary = q('[data-primary]');
        var missNext = ui.stageLabel(miss.state.pending.nextRoute);
        if (!primary || primary.getAttribute('data-choice') !== 'continue' || primary.textContent.indexOf(missNext) < 0) bad.push('指名漏れ：主ボタンが「' + (primary ? primary.textContent : '') + '」');
        if (!choiceButton('retire') || choiceButton('retire').textContent.indexOf('やめる') < 0) bad.push('指名漏れ：やめるのボタンがない');

        // (3) 進む → 進学先選び。reason は undrafted
        primary.click();
        var route2 = ui.findEvent(ui.game.events, 'routeDecided');
        if (ui.currentScreen() !== 'school' || !route2 || route2.reason !== 'undrafted') bad.push('進む：進学先選びへ進まない（' + ui.currentScreen() + '）');
        else notes.push('進む→' + missNext);

        // (4) やめる（2回押し）→ 引退の結果カード。名鑑に入らず「残りません」。もう一度遊べる
        open(miss);
        var before = ui.players().length;
        if (pressTwice('retire', bad, 'やめる')) {
          st = ui.game.state;
          if (ui.currentScreen() !== 'result' || !st.ending || st.ending.type !== 'retired' || st.result !== null) bad.push('やめる：引退の結果カードにならない（' + ui.currentScreen() + '）');
          else {
            if (ui.players().length !== before || ui.hasPlayer(st.player.id)) bad.push('やめる：名鑑に入った');
            var sec = q('section.result');
            if (!sec || sec.getAttribute('data-ending') !== 'retired' || sec.getAttribute('data-saved') !== '0') bad.push('やめる：結果カードの印');
            if (app().textContent.indexOf('名鑑に残りません') < 0) bad.push('やめる：保存しない旨がない');
            if (!q('.rcard .career__row')) bad.push('やめる：経歴が描かれない');
            banned(bad, '引退の結果カード');
            if (!click('[data-action="again"]') || ui.currentScreen() !== 'mode') bad.push('やめる：「もう一度遊ぶ」で始められない（' + ui.currentScreen() + '）');
            else notes.push('やめる→引退（保存なし）→もう一度遊ぶ');
          }
        }

        // 社会人のドラフト（最後。指名か、最後の年の指名漏れ）：選択のボタンはなく「結果カードへ」
        open(work);
        if (app().querySelector('[data-choice]')) bad.push('社会人：選択のボタンが出た');
        var next = q('[data-primary]');
        if (!next || next.textContent !== '結果カードへ') bad.push('社会人：主ボタン「' + (next ? next.textContent : '') + '」');
        else {
          next.click();
          var end = ui.game.state.ending;
          if (ui.currentScreen() !== 'result' || !end || end.type !== (ui.findEvent(work.events, 'draft').drafted ? 'joined' : 'retired')) bad.push('社会人：結果カードの終わり方');
          else notes.push('社会人は選択なしで' + (end.type === 'joined' ? '入団' : '引退'));
        }
      } finally {
        G.gapMs = gap;
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : notes.join('・') };
    },
    { screen: 'title' },
  );

  // ---- 押し間違い対策（D-059） ----

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  // 待ちの余裕（タイマーの遅れを見込む。ミリ秒）
  var SLACK = 60;
  // 長押しの早送りを試すときの長押しの時間・受け付け待ち（待ち時間を短くするため、一時的に縮める）
  var TEST_HOLD_MS = 20;
  var TEST_LOCK_MS = 80;
  var TEST_ARM_MS = 80;

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: 9, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  ui.registerSelfTest(
    'ドラフトの選択の押し間違い対策（D-059）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var seed = seedOf(ctx);
      var G = ui.choiceGuard.GUARD;
      var orig = { lockMs: G.lockMs, gapMs: G.gapMs, armMs: G.armMs };
      var holdMs = ui.hold.HOLD.ms;
      var origAct = ui.act;
      var acts = [];
      // 画面のボタンが送った行動を記録するだけ（エンジンには送らない。保存にも触れない）
      ui.act = function (a) { acts.push(a); };
      // 演出を短くして試す（動きを減らす設定の長さ）
      var undoMotion = ui.forceMotion('reduce');
      var pick = draftScene(seed, function (ev, r) { return ev.kind === 'high' && ev.drafted && r.state.phase === 'draftChoice'; });
      var miss = draftScene(seed, function (ev, r) { return ev.kind === 'high' && !ev.drafted && r.state.phase === 'draftChoice'; });
      var cheap = ui.findScene({ seed: seed }, {
        play: { policy: 'smart', mode: 'veryEasy' },
        match: function (prev, r, action) {
          return action.type === 'draft' && r.state.phase === 'draftChoice' && r.state.pending.drafted;
        },
      });
      function show(scene) {
        acts.length = 0;
        ui.game = { state: scene.state, events: scene.events };
        ui.show('draft');
      }
      function lockedLook() {
        var btns = app().querySelectorAll('[data-choice]');
        return btns.length > 0 && Array.prototype.every.call(btns, function (b) { return b.hasAttribute('data-locked') && b.getAttribute('aria-disabled') === 'true'; });
      }
      function anyLocked() {
        return !!app().querySelector('[data-choice][data-locked]');
      }
      if (!pick || !miss || !cheap) {
        ui.act = origAct;
        undoMotion();
        return '場面が見つからない（指名 ' + !!pick + '・指名漏れ ' + !!miss + '・超接待の指名 ' + !!cheap + '）';
      }
      var primary;
      return Promise.resolve()
        .then(function () {
          // (1) 早送りのタップの直後：同じ位置の「入団する」をすぐ押しても選択にならない（qa の T-603 の再現）
          show(pick);
          primary = q('[data-primary]');
          if (!ui.beats.running() || !primary.hasAttribute('data-fx-skip')) bad.push('演出が動いていない');
          primary.click(); // 1回目：早送り
          if (ui.beats.running()) bad.push('タップで早送りにならない');
          if (primary.textContent !== '入団する') bad.push('早送りのあとの主ボタン「' + primary.textContent + '」');
          primary.click(); // 素早い2回目
          choiceButton('refuse').click();
          if (acts.length) bad.push('早送りの直後の押下が選択になった（' + acts.map(function (a) { return a.choice; }).join(',') + '）');
          if (choiceButton('refuse').hasAttribute('data-armed')) bad.push('早送りの直後の押下で2回押しの1回目になった');
          if (!lockedLook()) bad.push('受け付け待ちのボタンが薄くならない');
          if (!ui.choiceGuard.locked()) bad.push('ui.choiceGuard.locked() が false');
          return wait(G.lockMs + SLACK);
        })
        .then(function () {
          if (anyLocked() || ui.choiceGuard.locked()) bad.push(G.lockMs + 'ms たっても受け付け待ちが解けない');
          primary.click();
          if (acts.length !== 1 || acts[0].choice !== 'join') bad.push('受け付け待ちのあと「入団する」が送られない');
          else notes.push('早送りの直後は無視・' + G.lockMs + 'ms 後に入団');
          // (2) 演出が時間で終わった直後も同じ
          show(pick);
          var busy = ui.screenBusy;
          return Promise.race([busy || Promise.resolve(), wait(8000)]);
        })
        .then(function () {
          if (ui.beats.running()) bad.push('演出が終わらない');
          primary = q('[data-primary]');
          primary.click();
          if (acts.length) bad.push('演出が終わった直後の押下が選択になった');
          if (!lockedLook()) bad.push('演出が終わった直後のボタンが薄くならない');
          return wait(G.lockMs + SLACK);
        })
        .then(function () {
          primary.click();
          if (acts.length !== 1) bad.push('演出の終わりのあと受け付け待ちが解けない');
          else notes.push('演出の終わりの直後も無視');
          // (3) 長押しの早送り：押している間は受け付けず、離してから数える（離したあとの click は hold.js が捨てる）
          ui.hold.HOLD.ms = TEST_HOLD_MS;
          G.lockMs = TEST_LOCK_MS;
          show(pick);
          primary = q('[data-primary]');
          pointer(primary, 'pointerdown');
          return wait(TEST_HOLD_MS + SLACK);
        })
        .then(function () {
          if (ui.beats.running() || !ui.hold.active()) bad.push('長押しで早送りにならない');
          return wait(TEST_LOCK_MS + SLACK);
        })
        .then(function () {
          if (!lockedLook()) bad.push('長押しを押している間に受け付け待ちが解けた');
          pointer(primary, 'pointerup');
          primary.click(); // 離したときの click（hold.js が捨てる）
          primary.click(); // 離した直後の素早いタップ
          if (acts.length) bad.push('長押しの早送りを離した直後の押下が選択になった');
          if (!lockedLook()) bad.push('長押しを離した直後のボタンが薄くない');
          return wait(TEST_LOCK_MS + SLACK);
        })
        .then(function () {
          primary.click();
          if (acts.length !== 1) bad.push('長押しを離してから受け付け待ちが解けない');
          else notes.push('長押しの早送りは離してから数える');
          ui.hold.HOLD.ms = holdMs;
          G.lockMs = orig.lockMs;
          // (4) 2回押し：速すぎる2回目は無視（押した形のまま）。間を置くと送る
          show(miss);
          ui.beats.skip();
          ui.choiceGuard.release();
          var retire = choiceButton('retire');
          retire.click();
          retire.click();
          if (acts.length) bad.push('2回押しの速すぎる2回目が送られた');
          if (!retire.hasAttribute('data-armed')) bad.push('速すぎる2回目で押した形が消えた');
          return wait(G.gapMs + SLACK);
        })
        .then(function () {
          var retire = choiceButton('retire');
          retire.click();
          if (acts.length !== 1 || acts[0].choice !== 'retire') bad.push(G.gapMs + 'ms 後の2回目が送られない');
          else notes.push('2回押しは ' + G.gapMs + 'ms 未満の2回目を無視');
          // (5) 時間切れ：1回目から armMs たつと元の形に戻り、次の押下は1回目になる
          G.armMs = TEST_ARM_MS;
          show(miss);
          ui.beats.skip();
          ui.choiceGuard.release();
          choiceButton('retire').click();
          if (!choiceButton('retire').hasAttribute('data-armed')) bad.push('時間切れ：1回目で押した形にならない');
          return wait(TEST_ARM_MS + SLACK);
        })
        .then(function () {
          var retire = choiceButton('retire');
          if (retire.hasAttribute('data-armed') || retire.classList.contains('btn--danger') || retire.textContent.indexOf('もう一度') >= 0) bad.push('時間切れで元の形に戻らない（' + retire.textContent + '）');
          retire.click();
          if (acts.length) bad.push('時間切れのあとの押下が送られた');
          if (!retire.hasAttribute('data-armed')) bad.push('時間切れのあとの押下が1回目にならない');
          else notes.push('1回目から ' + orig.armMs + 'ms で元に戻る（試しは ' + TEST_ARM_MS + 'ms）');
          G.armMs = orig.armMs;
          // (6) 入団の目安はモード補正後の pending.joinGrowth（丸めは結果カードの帯と同じ）。なければ joinBonus
          show(cheap);
          ui.beats.skip();
          var p = cheap.state.pending;
          var val = q('.dr__opt--join .dr__opt-value > span');
          var want = '全能力 +' + ui.gainText(p.joinGrowth) + '（目安）';
          if (typeof p.joinGrowth !== 'number') bad.push('pending.joinGrowth がない（エンジン）');
          else if (!val || val.textContent !== want) bad.push('目安「' + (val ? val.textContent : 'なし') + '」（期待「' + want + '」）');
          else if (ui.gainText(p.joinGrowth) === String(p.joinBonus)) bad.push('超接待で目安が joinBonus と同じ（' + p.joinBonus + '）');
          else notes.push('超接待の' + p.rank + '位で目安 +' + ui.gainText(p.joinGrowth) + '（joinBonus ' + p.joinBonus + '）');
          var old = Object.assign({}, cheap.state.pending);
          delete old.joinGrowth;
          show({ state: Object.assign({}, cheap.state, { pending: old }), events: cheap.events });
          ui.beats.skip();
          val = q('.dr__opt--join .dr__opt-value > span');
          if (!val || val.textContent !== '全能力 +' + p.joinBonus + '（目安）') bad.push('joinGrowth がないときの目安「' + (val ? val.textContent : 'なし') + '」');
        })
        .then(
          function () { return null; },
          function (e) { bad.push('例外 ' + (e && e.message)); },
        )
        .then(function () {
          G.lockMs = orig.lockMs;
          G.gapMs = orig.gapMs;
          G.armMs = orig.armMs;
          ui.hold.HOLD.ms = holdMs;
          ui.act = origAct;
          undoMotion();
          restore(saved, ctx);
          return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : notes.join('・') };
        });
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '名鑑の上限（maxPlayers 人）と前の版で超えた名鑑の帯',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var max = Dopa.config.save.maxPlayers;
      try {
        ui.closeStore(null);
        var players = Dopa.fixtures.samplePlayers(seedOf(ctx), max + 1);
        if (players.length !== max + 1) return '見本の選手が ' + players.length + '人';
        if (players.some(function (p) { return p.drafted !== true || typeof p.draftRank !== 'number'; })) bad.push('見本に入団していない選手がいる');
        ui.setPlayers(players.slice(0, max));
        var r = ui.addPlayer(players[max]);
        if (!r || !r.overLimit || r.excess !== 1) bad.push(max + '人に1人足しても上限超えにならない');
        ui.show('roster');
        var count = q('.roster__count');
        if (!count || count.textContent !== max + 1 + ' / ' + max + '人') bad.push('人数の表示「' + (count ? count.textContent : '') + '」');
        var warn = q('.roster__warn');
        if (!warn || warn.textContent.indexOf(max + '人まで') < 0) bad.push('上限超えの帯がない');
        if (!click('[data-action="sort-old"]') || q('[data-sort="old"]').getAttribute('aria-pressed') !== 'true') bad.push('「古い順に並べる」で並ばない');
        var first = q('[data-player]');
        var oldest = Dopa.view.sortPlayers(ui.players(), 'old')[0];
        if (!first || first.getAttribute('data-player') !== oldest.id) bad.push('古い順の先頭が違う');
        ui.removePlayer(oldest.id);
        ui.show('roster');
        if (q('.roster__warn')) bad.push('1人消しても帯が残る');
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : max + '人に1人足すと上限超え。帯と「古い順に並べる」が出て、1人消すと帯が消える' };
    },
    { screen: 'title' },
  );

  // M7：打球の名前（D-062）も同じ一覧で見る（ui.selftestBannedWords）
  ui.registerSelfTest('球団・育成・打球の名前の文字がない', function (ctx) {
    var words = ui.selftestBannedWords(ctx.root);
    return { ok: words.length === 0, detail: words.length ? '「' + words.join('・') + '」が出ている' : '「球団」「育成」と打球の名前' + ui.selftestHitWords().length + 'つは出ていない（D-055・D-057・D-062）' };
  });
})();
