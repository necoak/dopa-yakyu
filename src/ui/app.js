// 画面の土台。globalThis.Dopa.ui に登録する普通のスクリプト（モジュールではない）。
// UI はゲームのルールを持たない。エンジンの状態とイベントを描くだけにする。
(function () {
  'use strict';
  var Dopa = (globalThis.Dopa = globalThis.Dopa || {});
  var ui = (Dopa.ui = Dopa.ui || {});

  var DEFAULT_SCREEN = 'title';
  var screens = {};

  // 画面を登録する。def は { render(root, ctx) } を持つ。render は後片付け用の関数を返してよい
  ui.registerScreen = function (name, def) {
    if (!name || !def || typeof def.render !== 'function') {
      throw new Error('registerScreen: 画面の定義が正しくありません: ' + name);
    }
    screens[name] = def;
  };

  ui.listScreens = function () {
    return Object.keys(screens).sort();
  };

  // URL の ?screen=画面名&seed=数&selftest&sim=人数 を読む。
  // ?sim は ?screen=sim と同じ画面を開く（docs/api.md 14節）。sim は人数（整数）、値なしの ?sim は true、なければ null
  ui.parseParams = function (search) {
    var params = new URLSearchParams(search || '');
    var seedText = params.get('seed');
    var seed = seedText !== null && /^-?\d+$/.test(seedText) ? parseInt(seedText, 10) : null;
    var sim = null;
    if (params.has('sim')) {
      var simText = params.get('sim');
      sim = /^\d+$/.test(simText || '') && parseInt(simText, 10) > 0 ? parseInt(simText, 10) : true;
    }
    return {
      screen: params.get('screen') || (sim !== null ? 'sim' : DEFAULT_SCREEN),
      seed: seed,
      selftest: params.has('selftest'),
      sim: sim,
      // ?preset=名前：見た目の確認用に、仮の状態をさらに進めた見本を開く（ui.registerPreset）
      preset: params.get('preset') || null,
      // ?name=long：選手の名前を8文字の見本にする（名前の折れの確認用。M10、T-1002）。ほかの値は null
      name: params.get('name') === 'long' ? 'long' : null,
    };
  };

  // ---- 見本の名前（M10、T-1002。docs/api.md 12節「見本の名前」） ----
  // ?name=long のとき、自分の選手は LONG_NAME、見本の選手は LONG_SAMPLES をくり返す（どれも8文字）。
  // 仮の状態は config の sim.autoPlayerName・sim.sampleNames だけを差し替えて作る（エンジンは変えない）
  var LONG_NAME = '剛速球ドパ之介丸';
  var LONG_SAMPLES = [LONG_NAME, '快足ドパ走之助丸', 'ゾーン突入彦太郎', 'リール大回転之介'];
  var longConfig = null;
  ui.longNames = function () {
    return !!(ui.params && ui.params.name === 'long');
  };
  // 仮の状態に渡す config（?name=long でなければ既定の config）
  ui.fixtureConfig = function () {
    if (!ui.longNames()) return Dopa.config;
    if (!longConfig) longConfig = Dopa.createConfig({ sim: { autoPlayerName: LONG_NAME, sampleNames: LONG_SAMPLES } });
    return longConfig;
  };
  // 自分の選手の見本の名前
  ui.autoName = function () {
    return ui.longNames() ? LONG_NAME : Dopa.config.sim.autoPlayerName;
  };
  // 画面の見本の名前の一覧（list）の i 番目。?name=long なら長い名前に差し替える
  ui.sampleNameOf = function (list, i) {
    var names = ui.longNames() ? LONG_SAMPLES : list;
    return names[Math.abs(i) % names.length];
  };
  // 見本 *:long-name：?name=long と同じ長い名前に切り替えて、仮の状態を作り直す
  ui.useLongNames = function (screen, params) {
    ui.params.name = 'long';
    ui.loadFixture(screen, params.seed);
  };
  // Dopa.fixtures を、見本の名前の config で呼ぶ
  ui.fixtures = {
    forScreen: function (screen, seed) {
      return Dopa.fixtures.forScreen(screen, seed, ui.fixtureConfig());
    },
    samplePlayers: function (seed, count) {
      return Dopa.fixtures.samplePlayers(seed, count, ui.fixtureConfig());
    },
  };

  // ---- 遊んでいる1プレイ（エンジンの state と、直前の step の events） ----
  // UI は state を読むだけで書き換えない。進めるときは必ず Dopa.engine.step を呼ぶ
  ui.game = { state: null, events: [] };
  // 保存した選手（Store）。localStorage との読み書きは storage.js（ui.openStore、ui.persistStore）
  ui.store = null;

  function store() {
    if (!ui.store) ui.store = globalThis.Dopa.save.emptyStore();
    return ui.store;
  }

  ui.players = function () {
    return store().players;
  };

  // 見本と自己テストが選手を並べる（書き込みはしない）
  ui.setPlayers = function (players) {
    ui.store = { v: 1, players: (players || []).slice() };
  };

  // 選手を名鑑に足し、保存する（書き込み先がなければメモリの上だけ）。同じ id なら何もしない。
  // 戻り値は Dopa.save.addPlayer の { overLimit, excess } と、書けたか（persisted）。足さなかったら null
  ui.addPlayer = function (player) {
    if (!player || globalThis.Dopa.save.findPlayer(store(), player.id)) return null;
    var r = globalThis.Dopa.save.addPlayer(store(), player);
    ui.store = r.store;
    var persisted = ui.persistStore ? ui.persistStore() : false;
    return { overLimit: !!r.overLimit, excess: r.excess || 0, persisted: persisted };
  };

  // 名鑑がいっぱいのとき（M14 の X2、T-1407。D-153・D-154 (1)、docs/api.md 18.8）：removeId の選手を消し、player を末尾に足して保存する
  // （Dopa.save.replacePlayer → ui.persistStore）。戻り値は { removed（消した SavedPlayer）, persisted }。
  // 形の正しくない選手・名鑑にいない removeId はエンジンが例外を投げる（名鑑は変えない）
  ui.replacePlayer = function (removeId, player) {
    var r = globalThis.Dopa.save.replacePlayer(store(), removeId, player);
    ui.store = r.store;
    var persisted = ui.persistStore ? ui.persistStore() : false;
    return { removed: r.removed, persisted: persisted };
  };

  // 入団で終わったときに「名鑑がいっぱいです」（画面 rosterFull）を出すか（M14 の X2。docs/api.md 18.8）。
  // 書き込み先があり（saveStatus.mode が 'local'）、名鑑が上限（config.save.maxPlayers）以上で、まだ名鑑にいない選手のときだけ。
  // 上限未満・確認用の URL（mode 'off'、reason 'seed'）・localStorage が使えない（'memory'）・見本（'off'）は出さず、今までどおり足す。
  // 前の版の決まりで上限を超えて残っている名鑑も消さず、上限以上なら入団のたびに出す
  ui.needsFullChoice = function (player) {
    var s = ui.saveStatus;
    if (!player || !s || s.mode !== 'local') return false;
    if (globalThis.Dopa.save.findPlayer(store(), player.id)) return false;
    return globalThis.Dopa.save.isFull(store());
  };

  // 名鑑に入っているか（結果カードの「保存しました」の表示に使う）
  ui.hasPlayer = function (id) {
    return !!globalThis.Dopa.save.findPlayer(store(), id);
  };

  // 名鑑から消し、保存する
  ui.removePlayer = function (id) {
    ui.store = globalThis.Dopa.save.removePlayer(store(), id);
    if (ui.persistStore) ui.persistStore();
  };

  function findEvent(events, type) {
    var list = events || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].type === type) return list[i];
    return null;
  }

  // 年の始めの発表（regular の画面）を出すか（D-032、M9 の U1：D-080・D-081 (4)、docs/api.md 13節「テストプレイの反映」）：
  //   - regularCheck があり、段階の最初の年（prevRole が null）で確定でない（guaranteed が false）とき
  //   - regularCheck があり、立場が前の年（prevRole）から変わったとき
  //   - 貧乏校の大当たり年・外れ年（poorLuck の jackpot・bust。ふつうの年だけなら出さない）
  // 確定の学校の1年目と、立場が同じ年は出さない（立場は上の帯で見える）。prevRole を持たない古いイベントは M8 までと同じく出す。
  // 貧乏校のその年の id は config.schools.poorLuck の名前を使う
  var ANNOUNCED_LUCK = ['jackpot', 'bust'];
  function announcedCheck(e) {
    if (!('prevRole' in e)) return true;
    if (e.prevRole === null || e.prevRole === undefined) return !e.guaranteed;
    return e.role !== e.prevRole;
  }
  function hasYearAnnouncement(events) {
    return (events || []).some(function (e) {
      if (!e) return false;
      if (e.type === 'regularCheck') return announcedCheck(e);
      return e.type === 'poorLuck' && ANNOUNCED_LUCK.indexOf(e.luck) >= 0;
    });
  }
  ui.hasYearAnnouncement = hasYearAnnouncement;
  ui.announcedCheck = announcedCheck;

  // いまの局面に対応する画面（docs/api.md 6節の表）。ドラフトのあとの選択（draftChoice）はドラフト会議の画面の中で選ぶ（M6）
  var PHASE_SCREENS = { draftChoice: 'draft' };
  ui.screenFor = function (state, events) {
    if (!state) return DEFAULT_SCREEN;
    if (state.phase === 'spin') return hasYearAnnouncement(events) ? 'regular' : 'play';
    return PHASE_SCREENS[state.phase] || state.phase;
  };

  // タイトルの「はじめる」で使う seed（T-309）。?seed=N で開いたら、そのページで1回目は N、2回目は N+1、… と1つずつずらす。
  // 毎回 N を渡すと同じ選手ID（同じ seed なら同じID）になり、2回目の選手が名鑑に入らない（1回目と区別できない）。
  // ?seed がなければ null（startNewGame がその場で決める。ふつうの利用の振る舞いは変えない）
  var startCount = 0;
  ui.nextStartSeed = function () {
    var base = ui.params ? ui.params.seed : null;
    if (base === null || base === undefined) return null;
    return base + startCount++;
  };

  // 新しい1プレイを始める。seed を渡さなければその場で決める（乱数の種を選ぶだけで、規則ではない）
  ui.startNewGame = function (seed) {
    if (seed === null || seed === undefined) seed = Math.floor(Math.random() * 4294967296);
    var r = globalThis.Dopa.engine.newGame({ seed: seed, now: Date.now() });
    ui.game = { state: r.state, events: r.events };
    ui.lastRun = null;
    ui.pendingSave = null;
    ui.saveChoice = null;
    return ui.proceed();
  };

  // ---- 前回と同じ設定で始める（M10、T-1004。docs/api.md 13節） ----
  // モード選択の state から chooseMode・createPlayer を送った { state, events }（抽選は seed しだいで毎回新しい）。例外はそのまま投げる
  ui.lastGame = function (state, setup) {
    var step = globalThis.Dopa.engine.step;
    var r = step(step(state, { type: 'chooseMode', mode: setup.mode }).state, { type: 'createPlayer', name: setup.name, position: setup.position });
    return { state: r.state, events: r.events };
  };
  // タイトルの「前回と同じ設定で」。抽選の結果を演出ありで出す。途中で例外ならふつうのモード選択から。
  // ui.lastRun はチームメイト選択で前回のチームメイトを選んだ形にする印（1年目が始まるか、ふつうに始めると消える）
  ui.startWithLast = function (setup) {
    ui.startNewGame(ui.nextStartSeed());
    try {
      ui.game = ui.lastGame(ui.game.state, setup);
    } catch (e) {
      return ui.proceed();
    }
    ui.lastRun = { setup: setup };
    return ui.show('create');
  };

  // 行動をエンジンに渡し、結果の局面の画面へ進む。opts.stay を付けると、その画面で結果を見せる
  // （opts.extra は、そのときの画面に渡す ctx の追加分）
  ui.act = function (action, opts) {
    var r;
    try {
      r = globalThis.Dopa.engine.step(ui.game.state, action);
    } catch (e) {
      ui.notice((e && e.message) || String(e));
      return null;
    }
    ui.game = { state: r.state, events: r.events };
    // 1プレイが終わったら、結果を名鑑に足して保存する（描画ではなく行動の側で行う）。
    // 足すのは入団したとき（gameEnded の saved が true）だけ。引退は保存しない（D-053・D-054）。
    // M14 の X2（D-153）：書き込み先があって名鑑が上限以上なら足さず、今回の選手を ui.pendingSave に置く。
    // 結果カードへ進むとき（ui.proceed）に「名鑑がいっぱいです」（rosterFull）を先に出し、そこで入れ替えるか保存しないかを選ぶ
    var ended = findEvent(r.events, 'gameEnded');
    if (ended && ended.saved === true && r.state && r.state.result) {
      ui.saveChoice = null;
      if (ui.needsFullChoice(r.state.result)) {
        ui.pendingSave = { id: r.state.result.id, player: r.state.result };
        ui.lastSave = null;
      } else {
        ui.pendingSave = null;
        ui.lastSave = ui.addPlayer(r.state.result);
      }
    }
    if (opts && opts.stay) ui.show(opts.stay, ui.context(opts.extra));
    else ui.proceed();
    return r;
  };

  // いまの state に合った画面を出す。
  // M14 の X2：名鑑がいっぱいで保存を待っている選手（ui.pendingSave）がいれば、結果カードの前に rosterFull を出す
  ui.proceed = function () {
    var name = ui.screenFor(ui.game.state, ui.game.events);
    if (name === 'result' && ui.awaitingFullChoice()) name = 'rosterFull';
    return ui.show(name);
  };

  // 名鑑がいっぱいで、いまの1プレイの選手の保存を待っているか（rosterFull で決めると消える）
  ui.pendingSave = null;
  // rosterFull で決めたこと（結果カードの見出しの下の文に使う）：{ id, kind: 'replaced' | 'skipped', removedId, removedName, persisted }
  ui.saveChoice = null;
  ui.awaitingFullChoice = function () {
    var st = ui.game.state;
    return !!(ui.pendingSave && st && st.result && st.result.id === ui.pendingSave.id);
  };

  // 画面の下に短い知らせを出す（操作の誤りなど）
  ui.notice = function (text) {
    var root = document.getElementById('app');
    if (!root) return;
    var old = root.querySelector('.notice');
    if (old) old.remove();
    root.appendChild(ui.el('p', { class: 'notice', role: 'status', text: text }));
  };

  // 画面に渡す ctx。state と events は ui.game の写しではなく参照（画面は書き換えない）
  ui.context = function (extra) {
    var ctx = {
      seed: ui.params ? ui.params.seed : null,
      params: ui.params || {},
      state: ui.game.state,
      events: ui.game.events || [],
      players: ui.players(),
    };
    if (extra) Object.keys(extra).forEach(function (k) { ctx[k] = extra[k]; });
    return ctx;
  };

  var current = { name: null, cleanup: null };

  ui.currentScreen = function () {
    return current.name;
  };

  // いまの画面に渡した ctx（自己テストが描き直すときに使う）
  ui.currentContext = function () {
    return current.ctx || null;
  };

  ui.show = function (name, ctx) {
    var root = document.getElementById('app');
    if (!root) throw new Error('#app が見つかりません');
    var def = screens[name];
    if (!def) {
      root.setAttribute('data-screen-unknown', String(name));
      name = DEFAULT_SCREEN;
      def = screens[name];
    } else {
      root.removeAttribute('data-screen-unknown');
    }
    if (typeof current.cleanup === 'function') {
      try {
        current.cleanup();
      } catch (e) {
        console.error(e);
      }
    }
    root.textContent = '';
    root.setAttribute('data-screen', name);
    var st = ui.game.state;
    if (st && st.career && st.career.zoneYears > 0 && name !== 'title') root.setAttribute('data-zone', '1');
    else root.removeAttribute('data-zone');
    ctx = ctx || ui.context();
    current = { name: name, cleanup: null, ctx: ctx };
    var cleanup = def.render(root, ctx);
    if (current.name === name && current.ctx === ctx) current.cleanup = typeof cleanup === 'function' ? cleanup : null;
    return name;
  };

  // ---- 見本（?screen=X&preset=名前） ----
  // 見た目の確認とスクリーンショットのために、仮の状態（Dopa.fixtures）をさらに進めた見本を作る。
  // fn(params) は ui.game や ui.store を整え、画面に渡す ctx の追加分（なければ null）を返す。
  // 規則は持たない（エンジンの step と fixtures を呼ぶだけ）。tools/shot.mjs は ui.listPresets() で全部を撮る
  var presets = {};

  ui.registerPreset = function (screen, name, fn) {
    if (!screen || !name || typeof fn !== 'function') throw new Error('registerPreset: 画面名・名前・関数が要ります');
    presets[screen + ':' + name] = { screen: screen, name: name, fn: fn };
  };

  // [{ screen, preset }]（画面名、見本の名前の順）
  ui.listPresets = function () {
    return Object.keys(presets)
      .sort()
      .map(function (k) {
        return { screen: presets[k].screen, preset: presets[k].name };
      });
  };

  // ?screen= で直接開いたとき、Dopa.fixtures の仮の状態を読み込む（docs/api.md 12節）
  ui.loadFixture = function (screen, seed) {
    var f = ui.fixtures.forScreen(screen, seed === null || seed === undefined ? 1 : seed);
    ui.game = { state: f.state, events: f.events || [] };
    if (f.players && f.players.length) ui.setPlayers(f.players);
  };

  ui.start = function () {
    var params = ui.parseParams(location.search);
    ui.params = params;
    ui.blockZoom();
    try {
      var extra = null;
      // ふつうに開いたときだけ localStorage を読む。見本・自己テスト・検証・確認用の ?seed では読み書きしない（storage.js、D-043）
      var persistent = ui.usesBrowserStorage(location.search);
      if (persistent) ui.openBrowserStore();
      else ui.closeStore(ui.isSeedOnly(location.search) ? 'seed' : null);
      if (screens[params.screen] && !persistent) {
        ui.loadFixture(params.screen, params.seed);
        var preset = params.preset ? presets[params.screen + ':' + params.preset] : null;
        if (preset) {
          extra = preset.fn(params) || null;
          document.documentElement.setAttribute('data-preset', params.preset);
        }
      }
      ui.show(params.screen, ui.context(extra));
      if (params.preset && !(screens[params.screen] && presets[params.screen + ':' + params.preset])) {
        ui.notice('知らない見本です: ' + params.preset);
      } else if (extra && extra.presetMissing) {
        ui.notice(extra.presetMissing);
      }
      ui.watchKeyboard();
      document.documentElement.setAttribute('data-ready', '1');
    } finally {
      // 画面の描画で例外が出ても自己テストは走らせ、結果を DOM に残す（src/ui/selftest.js）
      if (params.selftest && typeof ui.runSelfTest === 'function') ui.runSelfTest();
    }
  };

  // ---- ピンチのズームを止める（D-164 (3)） ----
  // viewport の meta の user-scalable=no を iOS Safari は無視するので、JS でも止める。
  // iOS の gesturestart・gesturechange・gestureend と、指が2本以上の touchmove だけを preventDefault する。
  // 1本指の touchmove（スクロール）、pointerdown（スピン・長押しの早送り）、音の解錠（fx.js）には触らない
  var zoomBlocked = false;
  function stopGesture(e) {
    if (e && e.cancelable !== false && typeof e.preventDefault === 'function') e.preventDefault();
  }
  function stopPinch(e) {
    if (e && e.touches && e.touches.length > 1) stopGesture(e);
  }
  // 自己テスト用の口（作りもののイベントを渡して、止めるかを確かめる）
  ui.zoomGuard = { gesture: stopGesture, touchmove: stopPinch, installed: function () { return zoomBlocked; } };

  ui.blockZoom = function () {
    if (zoomBlocked || typeof document === 'undefined' || !document.addEventListener) return;
    zoomBlocked = true;
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
      document.addEventListener(type, stopGesture, { passive: false });
    });
    document.addEventListener('touchmove', stopPinch, { passive: false });
  };

  // ---- スマホのキーボード ----
  // 入力欄にいてキーボードが出ている間（visualViewport が表示領域より大きく縮んだとき）は、
  // html[data-keyboard] を付け、.app の高さを見えている高さ（--app-h）に合わせる。
  // 画面下のボタンがキーボードの裏に隠れないようにする。visualViewport がない端末では何もしない
  var KEYBOARD_MIN_PX = 120; // これより大きく縮んだらキーボードとみなす（アドレスバーの出入りは除く）
  var keyboardWatched = false;

  ui.watchKeyboard = function () {
    var vv = globalThis.visualViewport;
    if (keyboardWatched || !vv) return;
    keyboardWatched = true;
    var html = document.documentElement;
    function update() {
      var a = document.activeElement;
      var typing = !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
      var shrunk = window.innerHeight - vv.height > KEYBOARD_MIN_PX;
      if (typing && shrunk) {
        html.setAttribute('data-keyboard', '1');
        html.style.setProperty('--app-h', Math.round(vv.height) + 'px');
      } else if (html.hasAttribute('data-keyboard')) {
        html.removeAttribute('data-keyboard');
        html.style.removeProperty('--app-h');
      }
    }
    vv.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', function () {
      setTimeout(update, 0);
    });
  };

  // 小さな DOM 作成ヘルパー。文字は textContent で入れる
  ui.el = function (tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key.indexOf('on') === 0 && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? '' : String(value));
      });
    }
    (children || []).forEach(function (child) {
      if (child === null || child === undefined) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  };
})();
