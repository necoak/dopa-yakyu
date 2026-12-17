// 自己テスト：ゲームの仕組みの再点検（M12、T-1202。Z1〜Z3・N1・N3。D-112、docs/api.md 13節「ゲームの仕組みの再点検（M12）」）。
// ?selftest のときだけ動く（タイトルの画面で回す。見本では回さない）。規則は持たない：答えはエンジンのイベント
// （spin.zoneYears・spin.multInfo.poorLuck・zone）と state、Dopa.engine.randomName と config の名前の材料から引く。
// T-1321（M13 とのマージ）：M12 の台の上の帯（.zone-banner）は W5 の画面の中央の演出（.fxo--zone。play-show.js）に替わった。
// 確かめる性質は M12 のまま（1回だけ・どの道筋でも・regular の前は出さない・再突入・札の切り替えの時刻）で、数えるのは
// ui.playShow.zoneLog（知らせの演出を出した記録）と .fxo--zone[data-zone-via]。札の文字は W5 の「ドパゾーン N年目」。
// 「1回だけ」の印と大会のあとの演出は確認用の URL（?selftest など）では動かさない決まり（D-134 (1)(a)）なので、Z2 は
// ふつうに開いたときの params（ui.parseParams('')）に差し替えて回し、終わったら戻す（w5-arrive.eval.js と同じやり方）。
// - 「Z1：札と台の光はスピンした年、結果の時刻に次の年（M12）」：ゾーンの最後の年・ゾーンの1年目・無名校の運が変わる年に
//   回した場面で、回っている間（見本の 'spin'）と止まった時刻（'landed'）はスピンした年の値、結果の時刻（'zone'）と
//   早送りしたあとは次の年（state）の値
// - 「Z2：ゾーンの知らせはどの道筋でも1回（M12）」：大会のない年のスピンのあと・大会のあと・進学先のあと・ドラフトのあと
//   （発表なし）は play でゾーンの演出がちょうど1回（同じ events で描き直しても増えない）。発表（regular）へ進む年は、スピンの
//   あとも大会のあとも play で出さず、発表の画面に知らせが1つ。押しっぱなしで大会を越えるときも演出が出て、演出の長さだけ
//   待ってから続けて回る。出来事の行でゾーンの行が「ほか N件」に入らない
// - 「Z3：再突入は1つにまとまる（M12）」：zoneNotice の決まり、本物の再突入の年で発表の画面・出来事の行が1つで「再突入」、
//   上の帯の札は1年目。演出は「ドパゾーン再突入!!」で、煽りは継続・終了と同じ形（結果を先に見せない）
// - 「N1・N3：おまかせは名鑑の名前と直前の姓を避ける（M12）」：名鑑に20人いる入力の画面で30回続けて押し、
//   名鑑と同じ名前・名鑑の姓・直前と同じ姓が出ない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var POOR = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } };
  var POINTER_ID = 41;
  // 演出はフレームの処理のあと（setTimeout 0）に出ることがあるので、数える前に少し待つ
  var TICK_MS = 30;

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function snapshot() {
    return { game: ui.game, store: ui.store, ctx: ui.currentContext() };
  }

  function restore(saved, ctx) {
    ui.game = saved.game;
    ui.store = saved.store;
    if (ui.playAuto.reset) ui.playAuto.reset();
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
    ui.beats.skip();
    ui.fx.clear();
  }

  // 非同期の自己テストの包み。見本では回さない
  function run(ctx, fn) {
    if (ui.params.preset) return { ok: true, detail: '見本では回さない' };
    var saved = snapshot();
    var bad = [];
    var done = [];
    return Promise.resolve()
      .then(function () { return fn(bad, done); })
      .then(null, function (e) { bad.push('例外 ' + ((e && e.message) || e)); })
      .then(function () {
        restore(saved, ctx);
        return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : done.join('。') };
      });
  }

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: POINTER_ID, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  // スピンした直後の画面（fresh）を描く。freeze は見本の止める時刻（なければ本物の演出）
  function renderSpin(scene, freeze) {
    ui.game = { state: scene.state, events: scene.events };
    var c = scene.prev.career;
    var extra = { fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) };
    if (freeze) extra.fxFreeze = freeze;
    ui.show('play', ui.context(extra));
  }

  // ゾーンの知らせの演出を出した数（ui.playShow.zoneLog。見本で止めたものも数える）
  function banners() {
    return ui.playShow.zoneLog.length;
  }

  function clearLog() {
    ui.playShow.zoneLog.length = 0;
  }

  // ---- Z1 ----

  // 上の帯の札と台の光の見た目
  function hudLook() {
    var sec = q('.play');
    var zf = q('[data-flag="zone"]');
    var lf = q('[data-flag="luck"]');
    var luck = null;
    if (lf) Dopa.config.schools.poorLuck.forEach(function (l) { if (lf.classList.contains('flag--' + l.id)) luck = l.id; });
    return {
      zone: zf ? zf.textContent : null,
      years: sec ? sec.getAttribute('data-zone-years') : null,
      luck: sec ? sec.getAttribute('data-luck') : null,
      luckFlag: lf ? luck : null,
    };
  }

  // zoneYears と luck から、出るはずの見た目
  function wantLook(zoneYears, luck) {
    return {
      zone: zoneYears > 0 ? 'ドパゾーン ' + zoneYears + '年目' : null,
      years: zoneYears > 0 ? String(zoneYears) : null,
      luck: luck || null,
      luckFlag: luck || null,
    };
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function spinOf(scene) {
    return ui.findEvent(scene.events, 'spin');
  }

  ui.registerSelfTest(
    'Z1：札と台の光はスピンした年、結果の時刻に次の年（M12）',
    function (ctx) {
      return run(ctx, function (bad, done) {
        var seed = seedOf(ctx);
        var cases = [
          ['ゾーンの最後の年', null, function (sp, r) { var n = ui.playFx.zoneNotice(r.events); return sp.zoneYears > 1 && !!n && n.status === 'end'; }],
          ['ゾーンの1年目', null, function (sp, r) { var n = ui.playFx.zoneNotice(r.events); return sp.zoneYears === 1 && !!n && n.status === 'continue'; }],
          // 無名校の年の運は大会のあと（年の始め）に決まり、大会のある年はスピンの step が大会の前で止まるので、
          // ふつうはスピンした年と state の運が同じ。運が変わったときの描き分けは、無名校の年のスピンの写しの state の
          // 運だけを別の id にして確かめる（描くだけの確かめ。エンジンには戻さない）
          ['無名校の運が変わる年（写しの state の運を変えた）', POOR, function (sp) { return !!sp.multInfo && !!sp.multInfo.poorLuck; }, true],
        ];
        cases.forEach(function (k) {
          var scene = ui.findScene({ seed: seed }, {
            play: k[1] || undefined,
            seeds: 80,
            match: function (prev, r, a) {
              var sp = ui.findEvent(r.events, 'spin');
              return a.type === 'spin' && !!sp && typeof sp.zoneYears === 'number' && k[2](sp, r);
            },
          });
          if (!scene) return bad.push(k[0] + 'の場面が見つからない');
          var sp = spinOf(scene);
          if (k[3]) {
            var st = JSON.parse(JSON.stringify(scene.state));
            var other = Dopa.config.schools.poorLuck.filter(function (l) { return l.id !== sp.multInfo.poorLuck; })[0];
            st.career.luck = other.id;
            scene = { prev: scene.prev, state: st, events: scene.events, seed: scene.seed };
          }
          var spinLook = wantLook(sp.zoneYears, sp.multInfo && sp.multInfo.poorLuck);
          var nextLook = wantLook(scene.state.career.zoneYears, scene.state.career.luck);
          if (same(spinLook, nextLook)) return bad.push(k[0] + '：スピンした年と次の年の札が同じ（場面の選び方が違う）');
          var got = {};
          ['spin', 'landed', 'zone'].forEach(function (f) {
            renderSpin(scene, f);
            got[f] = hudLook();
          });
          // 本物の演出：回っている間はスピンした年、早送り（止まりきって結果を出す）で次の年
          renderSpin(scene, null);
          got.live = hudLook();
          var running = ui.playFx.running();
          ui.playFx.skip();
          got.skipped = hudLook();
          var ok = true;
          [['spin', spinLook], ['landed', spinLook], ['zone', nextLook], ['skipped', nextLook]].forEach(function (w) {
            if (!same(got[w[0]], w[1])) {
              ok = false;
              bad.push(k[0] + ' の ' + w[0] + '：' + JSON.stringify(got[w[0]]) + '（' + JSON.stringify(w[1]) + ' のはず）');
            }
          });
          if (running && !same(got.live, spinLook)) {
            ok = false;
            bad.push(k[0] + ' の回っている間：' + JSON.stringify(got.live) + '（' + JSON.stringify(spinLook) + ' のはず）');
          }
          if (ok) done.push(k[0] + '：回っている間・止まった時刻は「' + (spinLook.zone || spinLook.luck || 'なし') + '」、結果の時刻と早送りで「' + (nextLook.zone || nextLook.luck || 'なし') + '」');
        });
      });
    },
    { screen: 'title' },
  );

  // ---- Z2 ----

  // 発表なしでプレイ画面に入る場面（action の種類と、その知らせ）
  function enterScene(seed, type, choice, to) {
    return ui.findScene({ seed: seed }, {
      seeds: 120,
      match: function (prev, r, a) {
        if (a.type !== type || (choice && a.choice !== choice)) return false;
        return !!ui.playFx.zoneNotice(r.events) && ui.screenFor(r.state, r.events) === to;
      },
    });
  }

  // 場面の state にしてから、局面の画面へ進む（大会の結果の「つぎの年へ」などと同じ ui.proceed）
  function proceedTo(scene) {
    ui.game = { state: scene.state, events: scene.events };
    ui.playShow.endAll();
    clearLog();
    ui.proceed();
    ui.beats.skip();
  }

  // 発表の画面のゾーンの知らせ（数と状態）
  function yearZone() {
    var list = app().querySelectorAll('.yr__zone');
    return { n: list.length, status: list.length ? list[0].getAttribute('data-zone-status') : null };
  }

  // 出来事の行（行の数を max にして描き直す。ui.playHud.news）
  function newsOf(events, max) {
    var ul = ui.playHud.news(events, null, null, max);
    var items = Array.prototype.map.call(ul.querySelectorAll('.pnews__item'), function (li) { return li.textContent; });
    return items;
  }

  // ふつうに開いたときの params で fn を回す（1回だけの印と大会のあとの演出は、確認用の URL では動かさない決まりのため）
  function asPlayed(fn) {
    var params = ui.params;
    ui.params = ui.parseParams('');
    return Promise.resolve()
      .then(fn)
      .then(
        function (v) { ui.params = params; return v; },
        function (e) { ui.params = params; throw e; },
      );
  }

  // 知らせの演出が出ている（.fxo--zone[data-zone-via]）。via と状態の配列
  function zoneNodes() {
    return Array.prototype.map.call(app().querySelectorAll('.fxo--zone[data-zone-via]'), function (n) {
      return n.getAttribute('data-zone-via') + '/' + n.getAttribute('data-show');
    });
  }

  ui.registerSelfTest(
    'Z2：ゾーンの知らせはどの道筋でも1回（M12）',
    function (ctx) {
      return run(ctx, function (bad, done) {
        var seed = seedOf(ctx);
        var chain = Promise.resolve();

        // (1) 大会のない年のスピン → play：止まりきったあとに演出が1回。同じ events で描き直しても増えない
        chain = chain.then(function () {
          var scene = enterScene(seed, 'spin', null, 'play');
          if (!scene) return bad.push('スピンのあとにゾーンの知らせがある年が見つからない');
          var n = ui.playFx.zoneNotice(scene.events);
          clearLog();
          renderSpin(scene, null);
          ui.playFx.skip();
          return wait(TICK_MS).then(function () {
            var shown = zoneNodes();
            ui.show('play', ui.currentContext());
            ui.playFx.skip();
            return wait(TICK_MS).then(function () {
              var log = ui.playShow.zoneLog;
              if (log.length !== 1 || log[0].status !== n.status || log[0].via !== 'spin') bad.push('スピンのあと：演出 ' + JSON.stringify(log) + '（' + n.status + ' が1回のはず）');
              else if (shown.length !== 1 || shown[0] !== 'spin/' + n.status) bad.push('スピンのあと：画面の演出 ' + JSON.stringify(shown));
              else done.push('スピンのあと：演出 ' + n.status + ' が1回（描き直しても増えない）');
            });
          });
        });

        // (2) 大会・進学先・ドラフトのあと（発表なし）→ play：入ったときに演出が1回。描き直しても増えない
        [['大会のあと', 'playTournament', null], ['進学先のあと', 'chooseSchool', null], ['ドラフトのあと', 'decideDraft', 'continue']].forEach(function (k) {
          chain = chain.then(function () {
            var scene = enterScene(seed, k[1], k[2], 'play');
            if (!scene) return bad.push(k[0] + 'にゾーンの知らせがある年が見つからない');
            var n = ui.playFx.zoneNotice(scene.events);
            proceedTo(scene);
            if (ui.currentScreen() !== 'play') return bad.push(k[0] + '：プレイ画面に入らない（' + ui.currentScreen() + '）');
            return wait(TICK_MS).then(function () {
              var b = q('.fxo--zone[data-zone-via="enter"]');
              var shownNow = !!b && b.getAttribute('data-show') === n.status;
              ui.show('play', ui.currentContext());
              return wait(TICK_MS).then(function () {
                var log = ui.playShow.zoneLog;
                if (!shownNow || log.length !== 1 || log[0].via !== 'enter' || log[0].status !== n.status) {
                  bad.push(k[0] + '：演出 ' + JSON.stringify(log) + '（' + n.status + ' が入ったときに1回のはず）');
                } else done.push(k[0] + '：入ったときに演出 ' + n.status + ' が1回');
                if (q('.reel__roll')) bad.push(k[0] + '：入ったときにリールが回った');
                if (q('.play[data-zone-hud]')) bad.push(k[0] + '：スピンしていないのに札がスピンした年の印');
                ui.playShow.endAll();
              });
            });
          });
        });

        // (3) 年の始めの発表へ進む年：スピンのあと・大会のあとのどちらも play で演出を出さず、発表の画面に知らせが1つ
        chain = chain.then(function () {
          var scene = enterScene(seed, 'spin', null, 'regular');
          if (!scene) return bad.push('スピンのあとに発表へ進むゾーンの年が見つからない');
          var n = ui.playFx.zoneNotice(scene.events);
          clearLog();
          renderSpin(scene, null);
          ui.playFx.skip();
          return wait(TICK_MS).then(function () {
            var after = banners();
            var btn = q('[data-primary]');
            if (btn) btn.click();
            ui.beats.skip();
            if (ui.currentScreen() !== 'regular') return bad.push('スピンのあと発表の画面へ進まない（' + ui.currentScreen() + '）');
            var yz = yearZone();
            var next = q('[data-action="next"]');
            if (next) next.click();
            return wait(TICK_MS).then(function () {
              if (after !== 0 || banners() !== 0) bad.push('発表へ進む年に play で演出が出た（スピンのあと ' + after + '、発表のあと ' + (banners() - after) + '）');
              if (yz.n !== 1 || yz.status !== n.status) bad.push('発表の画面の知らせ ' + yz.n + '個・' + yz.status + '（' + n.status + ' が1つのはず）');
              if (after === 0 && banners() === 0 && yz.n === 1) done.push('発表へ進む年（スピンのあと）は発表の画面だけに ' + n.status);
            });
          });
        });
        chain = chain.then(function () {
          var scene = enterScene(seed, 'playTournament', null, 'regular');
          if (!scene) return bad.push('大会のあとに発表へ進むゾーンの年が見つからない');
          var n = ui.playFx.zoneNotice(scene.events);
          proceedTo(scene);
          if (ui.currentScreen() !== 'regular') return bad.push('大会のあと発表の画面へ進まない（' + ui.currentScreen() + '）');
          var yz = yearZone();
          var next = q('[data-action="next"]');
          if (next) next.click();
          return wait(TICK_MS).then(function () {
            if (ui.currentScreen() !== 'play' || banners() !== 0) bad.push('発表のあとの play で演出が出た（' + banners() + '）');
            else if (yz.n !== 1 || yz.status !== n.status) bad.push('大会のあとの発表の知らせ ' + yz.n + '個・' + yz.status);
            else done.push('発表へ進む年（大会のあと）も発表の画面だけ');
          });
        });

        // (4) 押しっぱなしで大会を越える：入ったときに演出が出て、演出の長さだけ待ってから続けて回る（離さなければ）
        chain = chain.then(function () {
          var scene = ui.findScene({ seed: seed }, {
            seeds: 120,
            match: function (prev, r, a) {
              if (a.type !== 'spin' || r.state.phase !== 'tournament') return false;
              var t = Dopa.engine.step(r.state, { type: 'playTournament' });
              // 入った年のあとに同じ段階の年があること（段階の最後の年は回したあと進学先などで止まり、次の年を数えられない。
              // M15 の Y1 で発表の年が増え、小学5年の大会のあと〔小6〕を選ぶことがあった）
              var st = Dopa.config.timeline.stages[t.state.career.stage];
              if (st && t.state.career.year >= st.spins) return false;
              return !!ui.playFx.zoneNotice(t.events) && ui.screenFor(t.state, t.events) === 'play';
            },
          });
          if (!scene) return bad.push('押しっぱなしで大会を越えてゾーンの知らせが出る年が見つからない');
          var A = ui.playAuto.AUTO;
          var savedAuto = { dwellMs: A.dwellMs, reduceDwellMs: A.reduceDwellMs, skipMs: A.skipMs, tourSkipMs: A.tourSkipMs, tourWinSkipMs: A.tourWinSkipMs, zoneWaitMax: A.zoneWaitMax };
          A.dwellMs = A.reduceDwellMs = 40;
          A.skipMs = A.tourSkipMs = A.tourWinSkipMs = 15;
          A.zoneWaitMax = null; // 演出の長さそのまま待つことを確かめる
          ui.game = { state: scene.prev, events: [] };
          ui.show('play', ui.context());
          clearLog();
          var btn = q('[data-primary]');
          if (!btn || btn.getAttribute('data-action') !== 'spin') return bad.push('押しっぱなしの年にスピンのボタンがない');
          pointer(btn, 'pointerdown');
          var firstSpin = ui.game.state.career.spin;
          // 時間は実際の時刻（Date.now()）で測る（WebKit はタイマーが遅れるので、待った回数では短く数えてしまう）。
          // 演出を待った長さは、演出を出した時刻（zoneLog の at）から、次の年を回したのに気づいた時刻まで（気づくのが遅れても長く出るだけ）
          var entered = null;
          var spins = null;
          var t0 = Date.now();
          var LIMIT = 6000;
          function poll() {
            return wait(20).then(function () {
              var t = Date.now() - t0;
              if (ui.currentScreen() === 'tournament') ui.beats.skip();
              var c = ui.currentContext();
              if (!entered && ui.currentScreen() === 'play' && c && !c.fresh && ui.game.state.phase === 'spin') {
                entered = { at: t, spin: ui.game.state.career.spin, log: ui.playShow.zoneLog.slice() };
              }
              if (entered && ui.game.state.career.spin !== entered.spin) {
                var shown = ui.playShow.zoneLog.filter(function (x) { return x.via === 'enter'; })[0];
                spins = Date.now() - (shown ? shown.at : t0 + entered.at);
                return null;
              }
              // 大会のあとの画面を見る前に次の年まで回った（演出を待たなかった）
              if (!entered && ui.currentScreen() === 'play' && c && c.fresh && ui.game.state.career.spin > firstSpin) return null;
              if (t >= LIMIT) return null;
              return poll();
            });
          }
          return poll().then(function () {
            var log = ui.playShow.zoneLog.filter(function (x) { return x.via === 'enter'; });
            var ms = entered && log.length ? ui.playShow.zoneMs({ status: log[0].status }) : 0;
            if (!entered && ui.game.state.career.spin > firstSpin) bad.push('押しっぱなしで大会を越えたあと、入ったときの演出を待たずに続けて回った');
            else if (!entered) bad.push('押しっぱなしで大会のあとのプレイ画面に入らない（' + ui.currentScreen() + '）');
            else if (log.length !== 1) bad.push('押しっぱなしで大会を越えたとき演出が ' + log.length + '回');
            else if (spins === null) bad.push('演出のあと続けて回らない（' + ui.currentScreen() + ' ' + ui.game.state.career.stage + ui.game.state.career.year + '）');
            else if (spins < ms - 60) bad.push('演出の長さ（' + ms + 'ms）を待たずに回った（' + spins + 'ms）');
            else done.push('押しっぱなしで大会を越えて演出 ' + log[0].status + ' が1回、' + spins + 'ms 待って続けて回る（演出 ' + ms + 'ms）');
          }).then(function () {
            // 後片付け：押しっぱなしの続き（大会のあと・次の年を回す待ち）を残さない（次の自己テストの画面を動かさないように）
            pointer(q('[data-primary]') || app(), 'pointerup');
            Object.keys(savedAuto).forEach(function (k) { A[k] = savedAuto[k]; });
            if (ui.playAuto.reset) ui.playAuto.reset();
            ui.playFx.skip();
            ui.playShow.endAll();
            ui.beats.skip();
            // 長押しを離したすぐあとの click は捨てる決まり（hold.js の HOLD.swallowMs）なので、その間が過ぎるまで待つ
            // （待たないと、次の自己テストの最初のタップが捨てられる。WebKit で起きた）
            var swallow = ui.hold && ui.hold.HOLD ? ui.hold.HOLD.swallowMs : 400;
            return wait(Math.max(swallow, A.swallowMs || 0) + 100).then(function () {
              if (ui.playAuto.reset) ui.playAuto.reset();
              ui.playFx.skip();
              ui.playShow.endAll();
            });
          });
        });

        // (5) 出来事の行：ゾーンの行は「ほか N件」に入らない（読みどころの行が多くても、1行の画面でも残る）
        chain = chain.then(function () {
          var talents = Object.keys(Dopa.config.abilities.talent.names).slice(0, 3);
          var ev = talents.map(function (k) { return { type: 'abilityGained', source: 'homeRun', ability: { id: 'talent:' + k } }; });
          ev.push({ type: 'abilityLost', abilityId: 'talent:' + talents[0] });
          ev.push({ type: 'yearStarted' }, { type: 'zone', status: 'continue', years: 2 });
          var zt = ui.playFx.zoneText({ status: 'continue', years: 2 });
          [1, 2].forEach(function (max) {
            var items = newsOf(ev, max);
            var has = items.some(function (x) { return x.indexOf(zt) === 0; });
            if (items.length !== max || !has) bad.push('出来事の行（' + max + '行）にゾーンの行がない：' + items.join(' | '));
          });
          if (!bad.length) done.push('出来事の行は1行・2行ともゾーンの行が残る（ほかの行を「ほか N件」へ）');
        });
        return asPlayed(function () { return chain; });
      });
    },
    { screen: 'title' },
  );

  // ---- Z3 ----

  ui.registerSelfTest(
    'Z3：再突入は1つにまとまる（M12）',
    function (ctx) {
      return run(ctx, function (bad, done) {
        var N = ui.playFx.zoneNotice;
        var P = ui.playShow;
        var end = { type: 'zone', status: 'end', years: 0, summary: { years: 2, bigHits: 1, gain: 5 } };
        var enterJ = { type: 'zone', status: 'enter', years: 1, cause: 'jackpot' };
        var luck = { type: 'poorLuck', luck: 'jackpot', growthMult: 1, zone: true };
        var checks = [
          [[{ type: 'yearStarted' }, end, luck, enterJ], 'reenter'],
          [[{ type: 'yearStarted' }, end], 'end'],
          [[{ type: 'yearStarted' }, luck, enterJ], 'enter'],
          // 前の年の終わりは見ない（最後の yearStarted よりあとだけ）
          [[end, { type: 'yearStarted' }, luck, enterJ], 'enter'],
          [[{ type: 'yearStarted' }], null],
        ];
        checks.forEach(function (c, i) {
          var got = N(c[0]);
          if ((got ? got.status : null) !== c[1]) bad.push('zoneNotice ' + i + ' が ' + (got && got.status) + '（' + c[1] + ' のはず）');
          if (c[1] === 'reenter' && got.years !== 1) bad.push('再突入の年数 ' + got.years);
        });
        // W5 の演出：煽りは継続・終了と同じ形（「再突入」の文字を先に見せない）、結果は「ドパゾーン再突入!!」1つ
        var max = Dopa.config.zone.maxYears;
        var notice = N(checks[0][0]);
        var box = app();
        for (var y = 1; y <= max; y++) {
          var o = ui.playFx.zoneOpts(notice, y);
          if (o.tease !== y < max) bad.push('再突入のスピンした年 ' + y + ' の煽り ' + o.tease + '（継続・終了と同じはず）');
          if (P.zoneMs(Object.assign({}, o, { motion: 'normal' })) > 3000) bad.push('再突入の演出が 3.0 秒を超える');
        }
        var tease = P.zone(box, Object.assign(ui.playFx.zoneOpts(notice, 1), { held: 'tease', silent: true }));
        var teaseEnd = P.zone(box, Object.assign(ui.playFx.zoneOpts(end, 1), { held: 'tease', silent: true }));
        if (tease.node.getAttribute('data-show') !== 'tease' || tease.node.textContent.indexOf('再突入') >= 0) bad.push('再突入の煽りに結果が出ている「' + tease.node.textContent + '」');
        if (tease.node.innerHTML !== teaseEnd.node.innerHTML || tease.node.getAttribute('data-tone') !== teaseEnd.node.getAttribute('data-tone')) bad.push('再突入の煽りの形が終了と違う');
        tease.end();
        teaseEnd.end();
        var shown = P.zone(box, Object.assign(ui.playFx.zoneOpts(notice, 1), { held: true, silent: true }));
        if (shown.node.getAttribute('data-show') !== 'reenter' || shown.node.textContent.indexOf(P.WORDS.reenter) !== 0) bad.push('再突入の結果「' + shown.node.textContent + '」');
        shown.end();
        // 本物の再突入の年（貧乏校）
        var scene = ui.findScene({ seed: seedOf(ctx) }, {
          play: POOR,
          match: function (prev, r) {
            var n = N(r.events);
            return r.state.phase === 'spin' && !!n && n.status === 'reenter';
          },
        });
        if (!scene) return bad.push('再突入の年が見つからない');
        var want = ui.playFx.zoneText({ status: 'reenter' });
        // 前の自己テストの押しっぱなしの続きや演出が残っていても、この場面の画面を動かさないように止めてから
        if (ui.playAuto.reset) ui.playAuto.reset();
        ui.playFx.skip();
        P.clearAll();
        ui.game = { state: scene.state, events: scene.events };
        clearLog();
        ui.proceed();
        ui.beats.skip();
        if (ui.currentScreen() !== 'regular') return bad.push('再突入の年が発表の画面にならない（' + ui.currentScreen() + '）');
        var blocks = app().querySelectorAll('.yr__zone');
        if (blocks.length !== 1 || blocks[0].getAttribute('data-zone-status') !== 'reenter' || blocks[0].textContent.indexOf(want) < 0) {
          bad.push('発表の画面の知らせ ' + blocks.length + '個「' + (blocks[0] && blocks[0].textContent) + '」');
        }
        var next = q('[data-action="next"]');
        if (next) next.click();
        return wait(TICK_MS).then(function () {
          var cur = ui.currentContext();
          if (ui.currentScreen() !== 'play' || !cur || cur.events !== scene.events) bad.push('発表のあとの画面が再突入の年の play でない（' + ui.currentScreen() + '）');
          var items = Array.prototype.filter.call(app().querySelectorAll('.pnews__item--zone'), function () { return true; });
          if (items.length !== 1 || items[0].textContent.indexOf(want) !== 0) bad.push('出来事のゾーンの行 ' + items.length + '個「' + (items[0] && items[0].textContent) + '」');
          var sec = q('.play');
          if (!sec || sec.getAttribute('data-zone-status') !== 'reenter') bad.push('.play[data-zone-status] が ' + (sec && sec.getAttribute('data-zone-status')));
          var flag = q('[data-flag="zone"]');
          if (!flag || flag.textContent !== 'ドパゾーン 1年目' || scene.state.career.zoneYears !== 1) bad.push('上の帯の札「' + (flag && flag.textContent) + '」（1年目のはず）');
          if (banners() !== 0) bad.push('発表のあとの play で演出が出た');
          // スピンしないで来たときの形（ui.playShow.arrive。見本で止めた演出）：再突入の演出が1つ
          P.arrive(app(), { events: scene.events, state: scene.state, zoneHold: true }, N(scene.events));
          return wait(TICK_MS).then(function () {
            var b = zoneNodes();
            if (b.length !== 1 || b[0] !== 'enter/reenter' || q('.fxo--zone').textContent.indexOf(P.WORDS.reenter) !== 0) bad.push('再突入の演出 ' + JSON.stringify(b));
            P.clearAll();
            if (!bad.length) done.push('zoneNotice の5例、煽りは終了と同じ形、seed ' + scene.seed + ' の再突入の年で発表・出来事の行が「' + want + '」1つ、札は1年目、演出は「' + P.WORDS.reenter + '」1つ');
          });
        });
      });
    },
    { screen: 'title' },
  );

  // ---- N1・N3 ----

  var ROSTER_N = 20;
  var PRESSES = 30;

  // 名前の姓（材料の姓のうち長いものから先に当てる。どれでも始まらなければ null）
  function familyOf(name) {
    var fam = Dopa.config.player.namePool.family.slice().sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < fam.length; i++) if (name.indexOf(fam[i]) === 0) return fam[i];
    return null;
  }

  ui.registerSelfTest(
    'N1・N3：おまかせは名鑑の名前と直前の姓を避ける（M12）',
    function (ctx) {
      return run(ctx, function (bad, done) {
        var roster = ui.omakaseRoster(seedOf(ctx), ROSTER_N);
        ui.setPlayers(roster);
        var names = roster.map(function (p) { return p.name; });
        var fams = names.map(familyOf);
        // 入力の画面（モードを選んだところ）
        var f = ui.fixtures.forScreen('create', seedOf(ctx));
        ui.game = { state: f.state, events: f.events || [] };
        ui.show('create');
        var input = document.getElementById('create-name');
        var btn = q('[data-action="omakase"]');
        if (!input || !btn) return bad.push('入力の画面に名前の欄か「おまかせ」がない');
        var prev = null;
        var got = [];
        for (var i = 0; i < PRESSES; i++) {
          btn.click();
          var v = input.value;
          var fam = familyOf(v);
          got.push(v);
          if (names.indexOf(v) >= 0) bad.push(i + 1 + '回目「' + v + '」が名鑑と同じ名前');
          if (fams.indexOf(fam) >= 0) bad.push(i + 1 + '回目「' + v + '」の姓が名鑑の姓（まだ使われていない姓があるのに）');
          if (prev !== null && fam === familyOf(prev)) bad.push(i + 1 + '回目「' + v + '」が直前「' + prev + '」と同じ姓');
          if (!Dopa.engine.validateName(v).ok) bad.push('「' + v + '」が validateName を通らない');
          prev = v;
        }
        // localStorage が使えない（名鑑が読めない）ときも押せる
        var savedPlayers = ui.players;
        ui.players = function () { throw new Error('読めない'); };
        try {
          btn.click();
          if (!Dopa.engine.validateName(input.value).ok) bad.push('名鑑が読めないとき名前が入らない');
        } finally {
          ui.players = savedPlayers;
        }
        if (!bad.length) done.push('名鑑' + ROSTER_N + '人で' + PRESSES + '回押して、名鑑の名前・姓と直前の姓を避けた（例「' + got.slice(0, 3).join('」「') + '」）。名鑑が読めなくても名前が入る');
      });
    },
    { screen: 'title' },
  );
})();
