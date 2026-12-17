// 自己テスト：テストプレイの反映のテンポ（M9 の U1・U2・U3・U8、T-917。D-080〜D-082、docs/api.md 13節「テストプレイの反映」）。
// ?selftest のときだけ動く。場面はエンジンの1プレイを自動で進めて探し（ui.findScene・Dopa.sim.autoAction）、その state と events を
// 描いた画面を、ボタンを押して調べる。規則は持たない（画面の出し方・押した結果がエンジンの値と合うかを見るだけ）。
// 終わったら元の状態に戻す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var ELITE = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } };
  var POOR = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };
  var RISING = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'rising', high: 'rising', university: 'rising', workHigh: 'rising', workUniv: 'rising' } };

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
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
    ui.playFx.skip();
  }

  function shown(n) {
    if (!n || n.closest('[hidden]') || !n.getClientRects().length) return false;
    var cs = getComputedStyle(n);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
  }

  // ---- U1：年の始めの発表の出し方 ----
  // エンジンの1プレイを何人分も進め、regularCheck のある年の始めで画面（ui.screenFor）が regular になるかを、
  // api.md 13節の条件（段階の最初の年で確定でない・立場が変わった・貧乏校の大当たり年と外れ年）と比べる
  var U1_SEEDS = 12;
  var U1_STEPS = 200;

  // M15 の Y1・Y4（D-167 (1)）で決まりを変えた：確定でない regularCheck は毎年（立場が同じ年も）、poorLuck は毎年出す。
  // 確定の学校の1年目の regularCheck だけの年は出さない
  ui.registerSelfTest(
    'U1・Y1：まだレギュラーでない年は毎年ガチャを出し、確定の学校の1年目だけの年は出さない（M15）',
    function (ctx) {
      var bad = [];
      var n = { sureFirst: 0, same: 0, changed: 0, first: 0, luck: 0, none: 0 };
      var seed = seedOf(ctx);
      [{ policy: 'smart', mode: 'normal' }, ELITE, POOR, RISING].forEach(function (play) {
        for (var i = 0; i < U1_SEEDS; i++) {
          var opts = {};
          Object.keys(play).forEach(function (k) { opts[k] = play[k]; });
          opts.name = 'しらべ';
          var state = Dopa.engine.newGame({ seed: seed + i, now: 0 }).state;
          for (var g = 0; g < U1_STEPS && state.phase !== 'result'; g++) {
            var r = Dopa.engine.step(state, Dopa.sim.autoAction(state, opts));
            state = r.state;
            if (state.phase !== 'spin') continue;
            var rc = ui.findEvent(r.events, 'regularCheck');
            var luck = !!ui.findEvent(r.events, 'poorLuck');
            var got = ui.screenFor(state, r.events) === 'regular';
            var kind = !rc ? 'none' : rc.guaranteed ? 'sureFirst' : rc.prevRole === null ? 'first' : rc.role === rc.prevRole ? 'same' : 'changed';
            var want = (!!rc && !rc.guaranteed) || luck;
            n[kind]++;
            if (luck) n.luck++;
            if (got !== want && bad.length < 6) bad.push(Dopa.view.gradeLabel(state.career.stage, state.career.year) + ' ' + kind + (luck ? '+部費' : '') + ' で発表 ' + (got ? 'あり' : 'なし'));
          }
        }
      });
      ['sureFirst', 'same', 'changed', 'first', 'luck'].forEach(function (k) { if (!n[k]) bad.push(k + ' の年が1つも通らない'); });
      return {
        ok: bad.length === 0,
        detail: bad.length ? bad.join(' / ') : '最初の年 ' + n.first + '・同じ立場 ' + n.same + '・変わった年 ' + n.changed + '・無名校の毎年 ' + n.luck + ' は出し、確定の1年目 ' + n.sureFirst + '（部費の年を除く）と判定のない年は出さない',
      };
    },
    { screen: 'title' },
  );

  // ---- V2（M11、T-1107）：大会の年はタップを挟まずに大会の結果まで進み、タップは結果の「つぎの年へ」の1回だけ ----
  // 「大会へ」のボタンを押さずに（flush で待ち時間だけ飛ばして）大会の結果の画面になることを確かめる。
  // 結果の画面は必ず出る（タップ0にはしない。D-107 (4)）ので、そこで1回押すと次へ進む
  ui.registerSelfTest(
    'V2：大会の年はタップを挟まずに大会の結果まで進み、押すのは結果の1回だけ（M11）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      try {
        [['トーナメント', null, function (st) { return st.career.stage === 'high'; }], ['リーグ戦', null, function (st) { return st.career.stage === 'university'; }]].forEach(function (c) {
          var scene = ui.findScene({ seed: seed }, {
            play: c[1],
            match: function (prev, r, a) {
              return a.type === 'spin' && r.state.phase === 'tournament' && c[2](r.state);
            },
          });
          if (!scene) return bad.push(c[0] + 'の大会の年が見つからない');
          ui.game = { state: scene.state, events: scene.events };
          var pc = scene.prev.career;
          // played：自分で遊んでいるスピン（ui.act の extra と同じ。見本には付かない）
          ui.show('play', ui.context({ fresh: true, played: true, spinGrade: Dopa.view.gradeLabel(pc.stage, pc.year) }));
          ui.playFx.skip();
          var btn = q('[data-primary]');
          if (btn && btn.textContent.indexOf('大会へ') >= 0) bad.push(c[0] + '：スピンのあとに「大会へ」のボタンが出ている');
          if (!btn || !btn.hasAttribute('data-fx-skip')) bad.push(c[0] + '：待っている間の主ボタンが早送りの形でない（' + (btn && btn.textContent) + '）');
          if (ui.currentScreen() !== 'play') bad.push(c[0] + '：スピンの結果を見せる間がない（すぐ大会に入った）');
          // 押さずに、待ち時間だけ飛ばす
          if (!ui.playAuto.flush()) bad.push(c[0] + '：大会へ進む待ち時間がない（自動で進まない）');
          ui.beats.skip();
          var ev = ui.findEvent(ui.game.events, 'tournament');
          if (ui.currentScreen() !== 'tournament' || !ev || !q('section.tour[data-done="1"]')) bad.push(c[0] + '：タップなしで大会の結果まで進まない（' + ui.currentScreen() + '）');
          else if (ui.game.state.phase === 'tournament') bad.push(c[0] + '：大会が終わっていない');
          else done.push(c[0] + '（' + ui.tierLabel(ev.tier, ev.stage) + '）');
          if (app().textContent.indexOf('大会に挑む') >= 0) bad.push(c[0] + '：「大会に挑む」が残っている');
          // 結果の画面の主ボタン1回で次へ進む（結果を飛ばさない）
          var after = q('[data-primary]');
          var game = ui.game;
          if (!after || after.getAttribute('data-action') !== 'next') bad.push(c[0] + '：大会の結果に次へ進む主ボタンがない');
          else {
            after.click();
            if (ui.game === game && ui.currentScreen() === 'tournament') bad.push(c[0] + '：大会の結果の主ボタンで次へ進まない');
          }
        });
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : done.join('・') + 'とも、タップなしで結果まで進み、結果の1回で次へ' };
    },
    { screen: 'title' },
  );

  // ---- V2（M11、T-1107）：結果を見逃さない仕掛けと、指を離しても大会へ入ること ----
  // (1) 勝ち上がった年（いちばん下の段より上）は、次の年のプレイ画面の出来事に1行残る。回す前の画面だけでなく、
  //     回したあとの画面（押しっぱなしで流しているときに目に入るのはこちら）にも出る
  // (2) スピンを押しっぱなしにしてから、結果を読む間に指を離しても「大会へ」のタップは戻らない（自動で大会へ入る）
  ui.registerSelfTest(
    'V2：勝ち上がった大会は次の年の出来事に残り、指を離しても大会へ入る（M11）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      var savedDwell = { dwellMs: ui.playAuto.AUTO.dwellMs, reduceDwellMs: ui.playAuto.AUTO.reduceDwellMs };
      // 出来事の行があるか。背の低い画面は1行しか入らないので、先に出す読みどころ（超特大の才・ゾーン突入・大当たり）や
      // ゾーンの行（M12）があると大会の行は「ほか N件」に押し出される。その年の結果は大会の画面で見せているので、そのときは押し出しを認める
      function newsHas(label, want) {
        var list = q('.pnews');
        var text = list ? list.textContent : '';
        if (text.indexOf(want) >= 0) return true;
        // M12（Z2）：ゾーンの行は「ほか N件」に入れないので、1行の画面ではゾーンの行にも譲る
        if (list && list.querySelector('.pnews__item--hot, .pnews__item--zone') && text.indexOf('ほか') >= 0) {
          done.push(label + 'は読みどころ・ゾーンの行に譲って「ほか」に入った（' + text + '）');
          return true;
        }
        bad.push(label + 'に「' + want + '」がない（' + text + '）');
        return false;
      }
      return Promise.resolve()
        .then(function () {
          // (1) 勝ち上がった大会（tier が1以上）のあと、次がプレイ画面になる場面（強豪校なら早く見つかる）
          var scene = ui.findScene({ seed: seed }, {
            play: ELITE,
            seeds: 40,
            match: function (prev, r, a) {
              if (a.type !== 'playTournament') return false;
              var ev = ui.findEvent(r.events, 'tournament');
              return !!ev && ev.tier > 0 && ui.screenFor(r.state, r.events) === 'play';
            },
          });
          if (!scene) return bad.push('勝ち上がった大会のあとにプレイ画面になる場面が見つからない');
          ui.game = { state: scene.state, events: scene.events };
          var ev = ui.findEvent(scene.events, 'tournament');
          var want = Dopa.view.gradeLabel(ev.stage, ev.year) + 'の大会：' + ui.tierLabel(ev.tier, ev.stage);
          // 回す前の画面（大会の結果から「つぎの年へ」で来たところ）
          ui.show('play', ui.context());
          ui.playFx.skip();
          var before = newsHas('大会のあとのプレイ画面', want);
          // 回したあとの画面（持ち越し。押しっぱなしで流していると目に入るのはこちら）
          var btn = q('[data-primary]');
          if (!btn || btn.getAttribute('data-action') !== 'spin') return bad.push('大会のあとのプレイ画面にスピンのボタンがない');
          btn.click();
          ui.playFx.skip();
          if (newsHas('回したあとの画面', want) && before) done.push('「' + want + '」が回す前と回したあとの画面に出る');
          // さらに次の年には持ち越さない（1年だけ）
          var btn2 = q('[data-primary]');
          if (btn2 && btn2.getAttribute('data-action') === 'spin') {
            btn2.click();
            ui.playFx.skip();
            var news3 = q('.pnews');
            if (news3 && news3.textContent.indexOf(want) >= 0) bad.push('2年あとの画面にも「' + want + '」が残る（持ち越しは1年だけ）');
          }
          return null;
        })
        .then(function () {
          // (2) 押しっぱなし → 結果を読む間に離す → それでも大会へ入る（タップなし）
          var scene = ui.findScene({ seed: seed }, {
            seeds: 10,
            match: function (prev, r, a) {
              return a.type === 'spin' && r.state.phase === 'tournament';
            },
          });
          if (!scene) return bad.push('大会の年が見つからない');
          ui.game = { state: scene.prev, events: [] };
          ui.playAuto.AUTO.dwellMs = ui.playAuto.AUTO.reduceDwellMs = 60;
          ui.show('play', ui.context());
          var btn = q('[data-primary]');
          if (!btn || btn.getAttribute('data-action') !== 'spin') return bad.push('大会の年のプレイ画面にスピンのボタンがない');
          pointer(btn, 'pointerdown'); // 押しっぱなしでスピン（早送り）
          ui.playFx.skip();
          if (ui.currentScreen() !== 'play') return bad.push('スピンの結果を見せる間がない');
          // 結果を読む間に離す（描き直したあとのボタンに送る。離れたボタンのイベントは window に届かない）
          pointer(q('[data-primary]') || app(), 'pointerup');
          var game = ui.game;
          return wait(ui.playAuto.AUTO.dwellMs * 4).then(function () {
            if (ui.currentScreen() !== 'tournament' || ui.game === game) bad.push('離したら大会へ入らなくなった（' + ui.currentScreen() + '）。「大会へ」のタップが戻ってしまう');
            else done.push('結果を読む間に離しても大会へ入る');
            ui.beats.skip();
          });
        })
        .then(
          function () { return null; },
          function (e) { bad.push('例外 ' + (e && e.message)); },
        )
        .then(function () {
          ui.playAuto.AUTO.dwellMs = savedDwell.dwellMs;
          ui.playAuto.AUTO.reduceDwellMs = savedDwell.reduceDwellMs;
          if (ui.playAuto.reset) ui.playAuto.reset();
          restore(saved, ctx);
          return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : done.join('。') };
        });
    },
    { screen: 'title' },
  );

  // ---- U2：注目度が圏外のドラフトの短い演出、指名漏れの選択は出た拍から押せる ----
  function missScene(seed, none) {
    return ui.findScene({ seed: seed }, {
      match: function (prev, r, a) {
        if (a.type !== 'draft' || r.state.phase !== 'draftChoice') return false;
        var ev = ui.findEvent(r.events, 'draft');
        return !!ev && !ev.drafted && (ui.draftLevelOf(prev) === 'none') === none;
      },
    });
  }

  ui.registerSelfTest(
    'U2：注目度が圏外のドラフトは短い演出、指名漏れは進むボタンが結果の拍から押せる',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var done = [];
      var seed = seedOf(ctx);
      try {
        [true, false].forEach(function (none) {
          var tag = none ? '圏外' : '圏外でない';
          var scene = missScene(seed, none);
          if (!scene) return bad.push(tag + 'の指名漏れの場面が見つからない');
          var level = ui.draftLevelOf(scene.prev);
          var outlook = Dopa.engine.scoutOutlook(scene.prev);
          if (!outlook || outlook.level !== level) bad.push(tag + '：注目度が scoutOutlook と違う');
          function render(extra) {
            ui.game = { state: scene.state, events: scene.events };
            var x = { draftLevel: level };
            if (extra) Object.keys(extra).forEach(function (k) { x[k] = extra[k]; });
            ui.show('draft', ui.context(x));
            return q('section.dr');
          }
          // 演出の始め：短い印、結果を先に見せない（主ボタンは「早送り」、ほかの選択は隠す）
          var sec = render(null);
          if ((sec.getAttribute('data-short') === '1') !== none) bad.push(tag + '：data-short が ' + sec.getAttribute('data-short'));
          var main = q('[data-primary]');
          var sub = q('[data-choice]:not([data-primary])');
          if (!ui.beats.running()) bad.push(tag + '：演出が動かない');
          else {
            if (!main || main.textContent !== '早送り') bad.push(tag + '：演出の始めの主ボタン「' + (main && main.textContent) + '」');
            if (sub && shown(sub)) bad.push(tag + '：演出の始めにやめるのボタンが見える');
          }
          ui.beats.skip();
          // 指名漏れが出た拍で止めた形：選択のボタンが全部見えて、早送りにならない
          sec = render({ fxFreeze: 'miss' });
          main = q('[data-primary]');
          sub = q('[data-choice]:not([data-primary])');
          if (!main || main.getAttribute('data-fx-pass') !== 'on' || main.textContent === '早送り') bad.push(tag + '：指名漏れの拍で主ボタンが押せる形でない（' + (main && main.textContent) + '）');
          if (!sub || !shown(sub) || sub.getAttribute('data-fx-pass') !== 'on') bad.push(tag + '：指名漏れの拍でやめるのボタンが出ない');
          // 演出を終えた直後：受け付け待ちなしで押せる（2回押しは残る）
          render(null);
          ui.beats.skip();
          if (ui.choiceGuard.locked()) bad.push(tag + '：終わった直後に受け付け待ち');
          var retire = q('[data-choice="retire"]');
          var game = ui.game;
          if (retire) {
            retire.click();
            if (ui.game !== game) bad.push(tag + '：やめるを1回押しただけで進んだ');
          }
          main = q('[data-primary]');
          main.click();
          if (ui.game === game) bad.push(tag + '：終わった直後の主ボタンで進まない');
          done.push(tag + '（' + Dopa.view.routeLabel(ui.findEvent(scene.events, 'draft').kind, true) + '）');
        });
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('・') + '：結果の拍から進む・やめるが押せ、やめるは2回押し' };
    },
    { screen: 'title' },
  );

  // ドラフト画面の見本：data-short は注目度（ctx.draftLevel）が圏外のときだけ
  ui.registerSelfTest(
    'U2：ドラフトの短い演出の印が注目度と合う',
    function (ctx) {
      var sec = ctx.root.querySelector('section.dr');
      var c = ui.currentContext() || {};
      if (!sec || !sec.hasAttribute('data-drafted')) return { ok: true, detail: '指名のあとの画面ではない' };
      var want = c.draftLevel === 'none';
      if ((sec.getAttribute('data-short') === '1') !== want) return '注目度 ' + c.draftLevel + ' で data-short=' + sec.getAttribute('data-short');
      return { ok: true, detail: '注目度 ' + (c.draftLevel || 'なし') + '、短い演出 ' + (want ? 'あり' : 'なし') };
    },
    { screen: 'draft' },
  );

  // ---- U3：押しっぱなし（M11 の V2 で大会を越える） ----
  // スピンのボタンに作りものの pointer イベントを送る。待ち時間は短くして試す（ui.playAuto.AUTO・ui.hold.HOLD）
  var POINTER_ID = 31;
  // zoneWaitMax（M12）：ゾーンの帯を待つ長さも短くする（帯の待ちを「止まった」と数えないように）
  var TEST_AUTO = { dwellMs: 40, reduceDwellMs: 40, skipMs: 15, tourSkipMs: 15, tourWinSkipMs: 15, zoneWaitMax: 40 };
  var POLL_MS = 15;
  var STILL_MS = 240; // これだけ何も変わらなければ止まったとみなす（演出が動いている間は数えない）
  var HOLD_LIMIT_MS = 9000;
  // 何回押して試すか。ドラフトまで来たら押しっぱなしで見ることはもうない（この自己テストの時間を抑える。
  // tools/shot.mjs の1画面の上限 PAGE_TIMEOUT_MS に収めるため）
  var HOLD_ROUNDS = 6;
  var HOLD_END_SCREENS = ['draft', 'result'];

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: POINTER_ID, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  ui.registerSelfTest(
    'U3：押しっぱなしで続けて回り、大会を越え、発表・進学先・節目で止まる。離すと止まる（M11 の V2）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seed = seedOf(ctx);
      var savedAuto = {};
      Object.keys(TEST_AUTO).forEach(function (k) { savedAuto[k] = ui.playAuto.AUTO[k]; ui.playAuto.AUTO[k] = TEST_AUTO[k]; });
      var savedHold = ui.hold.HOLD.ms;
      ui.hold.HOLD.ms = 20;
      var log = { holds: 0, best: 0, stops: [], autoSeen: false, leak: 0, tours: [], tourSeen: 0 };
      // M15（Y1・Y2）：まだレギュラーでない年は毎年ガチャ（regular）で止まるので、レギュラーの年が続く所（中学1年でレギュラー）から押す
      var scene = ui.findScene({ seed: seed }, {
        match: function (prev, r) {
          return r.state.phase === 'spin' && r.state.career.stage === 'junior' && r.state.career.year === 1 && r.state.career.role === 'regular';
        },
      });
      if (!scene) {
        restoreAll();
        return '中学1年でレギュラーの場面が見つからない';
      }
      ui.game = { state: scene.state, events: [] };
      ui.show('play');

      function restoreAll() {
        Object.keys(savedAuto).forEach(function (k) { ui.playAuto.AUTO[k] = savedAuto[k]; });
        ui.hold.HOLD.ms = savedHold;
        if (ui.playAuto.reset) ui.playAuto.reset();
      }

      // 押して、止まるまで（STILL_MS 変わらない）見る。戻り値は押している間に回した年の数。
      // V2：大会のある年は、押したままで大会の画面に入って結果まで進み、次の年へ続く（タップなし）。
      // 大会の画面を通ったら、結果が出ていること（section.tour[data-done]）を確かめて数える
      function holdOnce() {
        var btn = q('[data-primary]');
        if (!btn || btn.getAttribute('data-action') !== 'spin') return Promise.resolve(-1);
        var spin0 = ui.game.state.career.spin;
        var last = spin0;
        var still = 0;
        var t = 0;
        var tourDone = null;
        log.holds++;
        pointer(btn, 'pointerdown');
        function poll() {
          return wait(POLL_MS).then(function () {
            t += POLL_MS;
            var screen = ui.currentScreen();
            var sec = q('.play');
            if (sec && sec.getAttribute('data-auto') === '1') log.autoSeen = true;
            // 回っている間に結果を見せない（次の画面の名前・倍率・出来事）
            if (sec && sec.getAttribute('data-fx') === 'spin') {
              ['.play__hint', '.pcap__mult', '.pnews'].forEach(function (s) { var n = q(s); if (n && shown(n)) log.leak++; });
            }
            // 大会の画面：結果が出たら数える（押したまま越えても、結果の画面は必ず通る）
            if (screen === 'tournament') {
              var ev = ui.findEvent(ui.currentContext().events, 'tournament');
              if (ev && q('section.tour[data-done="1"]') && tourDone !== ev) {
                tourDone = ev;
                log.tourSeen++;
                log.tours.push(Dopa.view.gradeLabel(ev.stage, ev.year) + '→' + ui.tierLabel(ev.tier, ev.stage));
              }
            }
            var now = ui.game.state.career.spin;
            if (now !== last) {
              last = now;
              still = 0;
            } else if (!ui.playFx.running() && !ui.beats.running()) {
              still += POLL_MS;
            }
            if (still >= STILL_MS || t >= HOLD_LIMIT_MS) return last - spin0;
            return poll();
          });
        }
        return poll();
      }

      // 止まった理由（いまの画面と、スピンした年の出来事から）。止まってはいけない所なら null。
      // 大会の画面で止まったのは、大会のあとが進学先・ドラフト・結果・年の初めの発表のときだけ正しい（V2）
      function stopReason() {
        var c = ui.currentContext();
        var screen = ui.currentScreen();
        if (screen === 'tournament') {
          var to = ui.screenFor(c.state, c.events);
          return to === 'play' ? null : '大会のあと→' + to;
        }
        if (screen !== 'play') return screen;
        var btn = q('[data-primary]');
        var next = btn && btn.getAttribute('data-action') === 'next' ? ui.screenFor(c.state, c.events) : null;
        if (next && next !== 'play') return next;
        if (!ui.playAuto.canContinue(c.state, c.events, null)) return '節目';
        return null;
      }

      // 離す：続けて回らず、離したあとの click も次へ進めない（同じ画面のまま）
      function releaseCheck(tag) {
        var screen = ui.currentScreen();
        var btn = q('[data-primary]');
        pointer(btn || app(), 'pointerup');
        var spin = ui.game.state.career.spin;
        var game = ui.game;
        var b2 = q('[data-primary]');
        if (b2) b2.click();
        if (ui.game !== game || ui.currentScreen() !== screen) bad.push(tag + '：離したあとの click で進んだ（' + screen + '→' + ui.currentScreen() + '）');
        return wait(TEST_AUTO.dwellMs * 4).then(function () {
          if (ui.game.state.career.spin !== spin) bad.push(tag + '：離したあとも回った');
          if (q('.play[data-auto]')) bad.push(tag + '：離しても data-auto が残る');
        });
      }

      // 止まった所（発表・大会の結果・進学先）から、主ボタンでプレイ画面のスピンまで戻る
      function advance() {
        var guard = 0;
        while (guard++ < 8) {
          ui.playFx.skip();
          ui.beats.skip();
          if (ui.playAuto.flush) ui.playAuto.flush();
          var b = q('[data-primary]');
          if (!b || (ui.currentScreen() === 'play' && b.getAttribute('data-action') === 'spin')) break;
          if (ui.currentScreen() === 'school') {
            var offer = q('[data-offer]');
            if (offer) offer.click();
            if (ui.schoolConfirm) ui.schoolConfirm.release();
            b = q('[data-primary]');
          }
          if (ui.choiceGuard) ui.choiceGuard.release();
          if (!b || b.disabled) break;
          b.click();
        }
        ui.playFx.skip();
        ui.beats.skip();
      }

      var round = 0;
      function loop() {
        if (round++ >= HOLD_ROUNDS || HOLD_END_SCREENS.indexOf(ui.currentScreen()) >= 0) return Promise.resolve();
        return holdOnce().then(function (n) {
          if (n < 0) {
            advance();
            return loop();
          }
          if (n > log.best) log.best = n;
          var why = stopReason();
          log.stops.push(n + '年→' + (why || '理由なし'));
          if (!why) bad.push('止まる所でないのに止まった（' + n + '年回したあと、' + ui.currentScreen() + '）');
          return releaseCheck(n + '年回したあと').then(function () {
            advance();
            return loop();
          });
        });
      }

      return loop()
        .then(
          function () { return null; },
          function (e) { bad.push('例外 ' + (e && e.message)); },
        )
        .then(function () {
          restoreAll();
          if (log.best < 2) bad.push('押したまま続けて回ったのが ' + log.best + '年（2年以上のはず）');
          if (!log.autoSeen) bad.push('続けて回している印（data-auto）が出ない');
          if (log.leak) bad.push('回っている間に次の画面・倍率・出来事が見えた（' + log.leak + '回）');
          // V2：押したままで大会を越える（大会で止まらない）。結果の画面は必ず通る
          if (!log.tourSeen) bad.push('押したままで大会の結果の画面を通らない（' + log.stops.join('、') + '）');
          if (log.stops.some(function (s) { return s.indexOf('→tournament') >= 0; })) bad.push('大会で止まった（V2 では越える）：' + log.stops.join('、'));
          restore(saved, ctx);
          return {
            ok: bad.length === 0,
            detail: bad.length ? bad.slice(0, 6).join(' / ') : log.holds + '回押して最大 ' + log.best + '年続けて回り、大会を ' + log.tourSeen + '回越え（' + log.tours.slice(0, 4).join('、') + '）、止まった所 ' + log.stops.join('、') + '。離すと止まり、離したあとの click は捨てる',
          };
        });
    },
    { screen: 'title' },
  );

  // ---- U8：進学先の確認 ----
  function warned(offer) {
    return !!offer.roleChances && Dopa.view.roleWarning(offer.roleChances) === true;
  }

  ui.registerSelfTest(
    'U8：レギュラーもベンチ入りも20%未満の進学先は確認が出て、1回では決まらない',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seed = seedOf(ctx);
      var detail = '';
      try {
        var scene = ui.findScene({ seed: seed }, {
          match: function (prev, r) {
            return r.state.phase === 'school' && r.state.pending.offers.some(warned) && r.state.pending.offers.some(function (o) { return !warned(o); });
          },
        });
        if (!scene) return '確認の出る進学先と出ない進学先が並ぶ場面が見つからない';
        var offers = scene.state.pending.offers;
        var bad1 = offers.filter(warned)[0];
        var good = offers.filter(function (o) { return !warned(o); })[0];
        function open() {
          ui.game = { state: scene.state, events: scene.events };
          ui.show('school', ui.context({ summarySeen: true }));
        }
        open();
        var card = q('[data-offer="' + bad1.index + '"]');
        card.click();
        var warn = q('.school__warn[data-confirm]');
        var submit = q('[data-primary]');
        var rc = bad1.roleChances;
        if (!warn || !shown(warn)) bad.push('確認の知らせが出ない');
        else if (warn.textContent.indexOf(ui.pct(rc.regular)) < 0 || warn.textContent.indexOf(ui.pct(rc.regular + rc.bench)) < 0) bad.push('確認の文に確率がない「' + warn.textContent + '」');
        if (!submit.hasAttribute('data-confirm')) bad.push('決めるボタンに data-confirm がない');
        var game = ui.game;
        submit.click();
        if (ui.game !== game) bad.push('1回押しただけで決まった');
        if (!q('[data-primary][data-armed]')) bad.push('1回押しても確かめの形にならない');
        q('[data-primary]').click();
        if (ui.game !== game) bad.push('間を置かない2回目で決まった');
        // 同じカードをもう一度押しても確かめは残る。別のカードに替えると消える
        card.click();
        if (!q('[data-primary][data-armed]')) bad.push('同じカードを押し直したら確かめが消えた');
        ui.schoolConfirm.release();
        q('[data-primary]').click();
        if (ui.game === game || ui.game.state.phase === 'school') bad.push('確かめのあとの2回目で決まらない');
        else if (ui.game.state.career.school.name !== bad1.school.name) bad.push('決めた学校が違う');
        // 確認の出ない進学先は、カードのあと1回で決まる（今までどおり）
        open();
        q('[data-offer="' + good.index + '"]').click();
        if (shown(q('.school__warn'))) bad.push(good.school.label + 'で確認が出た');
        game = ui.game;
        q('[data-primary]').click();
        if (ui.game === game) bad.push(good.school.label + 'がカードのあと1回で決まらない');
        detail = bad1.school.label + '（レギュラー ' + ui.pct(rc.regular) + '・ベンチ入り ' + ui.pct(rc.bench) + '）は確認と2回押し、' + good.school.label + 'は1回';
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : detail };
    },
    { screen: 'title' },
  );
})();
