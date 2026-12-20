// 自己テスト：改善の反映（M16）の Q1・Q2（と Q3・Q4 の遊び方の文）。T-1605、docs/api.md 20.5、D-183 (5)・D-184 (6)・D-188 (5)(6)。
// ?selftest のときだけ動く（検査用の1枚 dist/index.test.html にだけ入る。D-108）。規則は持たない。
//
// - 「Q1：引き直しは何回でも・連打（M16）」（create:reveal）：天才型でない抽選から、演出の途中で「引き直す」を
//   REROLLS 回以上押す（受け付けた押下ごとに reroll を1回だけ送る〔ui.act を数える〕、pending.rerolls と「N回目」が合う、
//   前の演出の画面が残らず新しいリールが回る、音を止める〔ui.sound.cut〕、画面の値は state.player を止まった形で描いたものと同じ、
//   「あと」の字がない）。途中で天才型が出たら、その押下は止めて見せるだけで引き直さない
// - 「Q1：回っている間のタップ（M16）」（create:reveal）：音の切り替えは演出を飛ばさない、「つぎへ」「‹」と地は最後まで飛ばす
//   だけ（進まない・戻らない）、長押しで早送りした押下は引き直しにしない、「演出なし」をオンにするとその場で止まった形
// - 「Q1：天才型の直後の守り（M16）」（create:reveal）：天才型の抽選の演出の途中で「引き直す」を押すと止めて見せるだけ、
//   止まった形から config.player.reroll.guardAfterGeniusMs のあいだは押しても送らない、過ぎると送る。天才型でなければ守らない
// - 「Q1：演出なし（M16）」（create:reveal）：pref drawFx が 'off' なら入力からの最初の抽選も引き直しも回さずに止まった形
//   （[data-draw-quick]、リールが見えない）、天才型は「天才型！」、才・レアは短い札、ほかは札なし。切り替えで pref を書く
//   （ui.prefStorage をメモリの入れ物に差し替える。見本は pref を読まない）。pref が使えなくても例外なく、その場では効く
// - 「Q1：演出なしの見本（M16）」（create:nofx・nofx-genius）：見本の引数で止まった形
// - 「Q2：チームメイトの合計に上限の字がない（M16）」（teammates の全部の見本）：「上限」の字と bonus--cap がない。
//   teammates:bonus-max では合計が Dopa.engine.teammateBonusMax() と同じ文（+36% など）で、メーターが満タン
// - 「Q4：特殊能力が多いとき（M16）」（全部の画面。T-1608）：特殊能力の札の一覧は ui.ABILITY_FOLD 以下なら省かない、多いときは
//   「ほか◯つ」（結果の画面などは全部）、見える札の字 12px 以上・一覧からはみ出さない・横スクロールなし。すべて持つ見本
//   （play:crowded、result・roster・teammates・rosterFull の abilities、roster:detail-abilities）では押すと説明に全部
// - 「Q1〜Q4：遊び方の文（M16）」（howto）：何回でも・演出なし、ゾーンの「必ず1つ以上」、合計の上限なし、特殊能力の数の上限なし
// どれも終わったら ui.game・pref の差し替え・音の設定を元に戻し、テストの前の画面を描き直す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 見た目の確かめの値（ゲームの数値ではない）
  var REROLLS = 12;
  var CLICK_GUARD = 40;
  var SCENE_SEEDS = 400;
  var HOLD_TEST_MS = 20;
  var SLACK_MS = 80;
  var NAME = 'ドパ引き君';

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

  function wait(t) {
    return new Promise(function (r) { setTimeout(r, t); });
  }

  // 抽選の結果の局面（pred に合う最初の seed）
  function scene(seed, pred) {
    for (var i = 0; i < SCENE_SEEDS; i++) {
      var f = Dopa.fixtures.forScreen('create', seed + i);
      if (!f.state || f.state.phase !== 'create') continue;
      var pos = f.state.pending.positions[(seed + i) % f.state.pending.positions.length];
      var r = Dopa.engine.step(f.state, { type: 'createPlayer', name: NAME, position: pos });
      if (!pred || pred(r)) return { state: r.state, events: r.events };
    }
    return null;
  }

  function level(r) {
    return ui.drawFx.level(r.events, r.state.player);
  }

  function snapshot() {
    return { game: ui.game, ctx: ui.currentContext(), act: ui.act, cut: ui.sound.cut, prefStorage: ui.prefStorage, muted: ui.sound.muted(), hold: ui.hold.HOLD.ms };
  }

  function restore(saved, ctx) {
    ui.act = saved.act;
    ui.sound.cut = saved.cut;
    ui.prefStorage = saved.prefStorage;
    ui.hold.HOLD.ms = saved.hold;
    if (ui.sound.muted() !== saved.muted) ui.sound.setMuted(saved.muted, null);
    ui.drawPref.reset();
    ui.beats.skip();
    ui.game = saved.game;
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
    ui.beats.skip();
  }

  // ui.act を数える（中身は本物）
  function countActs(saved) {
    var sent = [];
    ui.act = function (action, opts) {
      sent.push(action.type);
      return saved.act.call(ui, action, opts);
    };
    return sent;
  }

  function section() {
    return q('.screen.create');
  }

  // 抽選の結果の見えている値（回るリール・引っ張っている間の表示は除く）
  function cardText() {
    var card = q('.card.reveal');
    if (!card) return null;
    var c = card.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('.sroll, .greel, [data-fx-until], .draw-hit'), function (n) { n.remove(); });
    return c.textContent.replace(/\s+/g, '');
  }

  // state.player を止まった形で描いた値（いまの画面を描き直して読み、演出ありでもう一度描く）
  function stillText() {
    ui.show('create', ui.context({ still: true }));
    return cardText();
  }

  function rerollBtn() {
    return q('[data-action="reroll"]');
  }

  function countText() {
    var c = q('.create__count');
    return c ? c.textContent : '';
  }

  function pointer(target, type) {
    var r = target.getBoundingClientRect();
    var init = { bubbles: true, cancelable: true, pointerId: 16, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  // ---- Q1：何回でも・連打 ----
  ui.registerSelfTest('Q1：引き直しは何回でも・連打（M16）', function (ctx) {
    if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
    var saved = snapshot();
    var bad = [];
    var cuts = 0;
    var geniusSeen = 0;
    try {
      var game = scene(seedOf(ctx), function (r) { return !r.state.player.genius; });
      if (!game) return '抽選の結果の局面が作れません';
      var sent = countActs(saved);
      ui.sound.cut = function () {
        cuts++;
        return saved.cut.call(ui.sound);
      };
      ui.game = game;
      ui.show('create');
      if (!ui.beats.running()) bad.push('最初の抽選の演出が始まらない');
      var accepted = 0;
      for (var k = 0; k < CLICK_GUARD && accepted < REROLLS; k++) {
        var sec = section();
        var btn = rerollBtn();
        var before = ui.game.state.pending.rerolls;
        var genius = sec.getAttribute('data-genius') === '1';
        if (!btn || btn.disabled) {
          bad.push(before + '回目のあと：押せない');
          break;
        }
        if (/あと/.test(btn.textContent)) bad.push('残りの回数が出る「' + btn.textContent + '」');
        var running = ui.beats.running();
        btn.click();
        if (genius && running) {
          // 天才型の演出の途中：止めて見せるだけ（引き直さない）
          geniusSeen++;
          if (ui.game.state.pending.rerolls !== before || ui.beats.running()) bad.push('天才型の演出の途中の押下で引き直した・止まらない');
          ui.rerollGuard.release();
          continue;
        }
        accepted++;
        var st = ui.game.state;
        if (st.pending.rerolls !== before + 1) bad.push('押下1回で rerolls が ' + before + ' → ' + st.pending.rerolls);
        if (sent.filter(function (t) { return t === 'reroll'; }).length !== accepted) bad.push(accepted + '回目：reroll を送った数が ' + sent.length);
        if (cuts !== accepted) bad.push(accepted + '回目：音を止めた数が ' + cuts);
        if (document.contains(sec) || qa('.screen.create').length !== 1) bad.push(accepted + '回目：前の抽選の画面が残る');
        if (!ui.beats.running()) bad.push(accepted + '回目：新しいリールが回らない');
        if (countText() !== st.pending.rerolls + '回目') bad.push(accepted + '回目：「' + countText() + '」（rerolls ' + st.pending.rerolls + '）');
        var shown = cardText();
        var want = stillText();
        if (shown !== want) bad.push(accepted + '回目：画面の値が state と違う');
        // 次の押下も演出の途中で（描き直すと演出ありで回る）
        ui.show('create');
        if (!ui.beats.running() && !ui.drawPref.off()) bad.push(accepted + '回目：描き直しても回らない');
      }
      if (accepted < REROLLS) bad.push('引き直せたのは ' + accepted + ' 回');
      if (!ui.game.state.pending.canReroll) bad.push(accepted + '回のあと canReroll が false');
      return { ok: !bad.length, detail: bad.slice(0, 6).join(' / ') || '演出の途中で ' + accepted + ' 回続けて引き直し（押下1回に reroll 1回・音を止める・前の画面なし・値は state と同じ・「' + ui.game.state.pending.rerolls + '回目」）' + (geniusSeen ? '、途中の天才型 ' + geniusSeen + ' 回は止めて見せるだけ' : '') };
    } catch (e) {
      return '例外 ' + ((e && e.message) || e);
    } finally {
      restore(saved, ctx);
    }
  }, { screen: 'create' });

  // ---- Q1：回っている間のタップ ----
  ui.registerSelfTest('Q1：回っている間のタップ（M16）', function (ctx) {
    if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
    var saved = snapshot();
    var bad = [];
    var game = scene(seedOf(ctx), function (r) { return !r.state.player.genius; });
    if (!game) return '抽選の結果の局面が作れません';
    var sent = countActs(saved);
    ui.prefStorage = function () { return ui.memoryStorage(); };
    function done() {
      restore(saved, ctx);
      return { ok: !bad.length, detail: bad.join(' / ') || '音は飛ばさない、つぎへ・‹・地は飛ばすだけ、演出なしオンで止まる、長押しの押下は引き直さない' };
    }
    function fresh() {
      ui.drawPref.reset();
      ui.game = game;
      ui.show('create');
      return ui.beats.running();
    }
    try {
      // 音の切り替え：演出は飛ばさない
      if (!fresh()) bad.push('演出が始まらない');
      var m0 = ui.sound.muted();
      q('[data-action="sound"]').click();
      if (ui.sound.muted() === m0 || !ui.beats.running()) bad.push('音の切り替えが効かない・演出を飛ばした');
      q('[data-action="sound"]').click();
      // 「つぎへ」「‹」と地：飛ばすだけ
      [['[data-action="next"]', 'つぎへ'], ['[data-action="back"]', '‹'], ['.card.reveal', '地'], ['.reveal-box', '地（カードの外）']].forEach(function (t) {
        fresh();
        var node = q(t[0]);
        if (!node) return bad.push(t[1] + 'がない');
        node.click();
        if (ui.game.state !== game.state || ui.currentScreen() !== 'create' || !section() || section().querySelector('#create-name')) bad.push(t[1] + 'で進んだ・戻った');
        if (ui.beats.running() || section().getAttribute('data-fx') !== 'end') bad.push(t[1] + 'で最後まで飛ばない');
      });
      if (sent.length) bad.push('行動を送った ' + sent.join(','));
      // 「演出なし」をオン：その場で止まった形、pref を書く
      fresh();
      q('[data-action="draw-fx"]').click();
      if (!ui.drawPref.off() || q('[data-action="draw-fx"]').getAttribute('aria-pressed') !== 'true') bad.push('「演出なし」がオンにならない');
      if (ui.beats.running() || ui.game.state !== game.state) bad.push('「演出なし」をオンにしても回り続ける・引き直した');
      ui.drawPref.reset();
      // 長押し（早送り）した押下は引き直しにしない
      ui.hold.HOLD.ms = HOLD_TEST_MS;
      fresh();
      var btn = rerollBtn();
      pointer(btn, 'pointerdown');
      return wait(HOLD_TEST_MS * 4).then(function () {
        if (ui.beats.running()) bad.push('長押しで早送りしない');
        pointer(btn, 'pointerup');
        btn.click();
        if (ui.game.state !== game.state || sent.length) bad.push('長押しの押下で引き直した');
        // そのあとのふつうの押下は引き直す
        var b2 = rerollBtn();
        if (b2) b2.click();
        if (ui.game.state.pending.rerolls !== game.state.pending.rerolls + 1) bad.push('長押しのあとのタップで引き直さない');
        return done();
      }, function (e) {
        bad.push('例外 ' + ((e && e.message) || e));
        return done();
      });
    } catch (e) {
      bad.push('例外 ' + ((e && e.message) || e));
      return done();
    }
  }, { screen: 'create' });

  // ---- Q1：天才型の直後の守り ----
  ui.registerSelfTest('Q1：天才型の直後の守り（M16）', function (ctx) {
    if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
    var saved = snapshot();
    var bad = [];
    var ms = Dopa.config.player.reroll.guardAfterGeniusMs;
    var g = scene(seedOf(ctx), function (r) { return r.state.player.genius; });
    var plain = scene(seedOf(ctx), function (r) { return !r.state.player.genius; });
    if (!g || !plain) return '天才型・天才型でない抽選の局面が作れません';
    var sent = countActs(saved);
    function done() {
      restore(saved, ctx);
      return { ok: !bad.length, detail: bad.join(' / ') || '天才型の演出の途中の押下は止めて見せるだけ、止まってから ' + ms + 'ms は送らない、過ぎると送る。天才型でなければすぐ送る' };
    }
    try {
      ui.game = g;
      ui.show('create');
      if (!ui.beats.running()) bad.push('天才型の演出が始まらない');
      rerollBtn().click();
      if (sent.length || ui.beats.running()) bad.push('天才型の演出の途中の押下で引き直した・止まらない');
      rerollBtn().click();
      if (sent.length) bad.push('止まった直後に引き直した');
      if (!rerollBtn().hasAttribute('data-guard')) bad.push('守りの印がない');
      return wait(ms + SLACK_MS).then(function () {
        if (rerollBtn().hasAttribute('data-guard')) bad.push(ms + 'ms を過ぎても守りの印が残る');
        rerollBtn().click();
        if (sent.length !== 1) bad.push(ms + 'ms を過ぎても引き直さない');
        // 天才型でない抽選：止めてすぐ押せる
        ui.game = plain;
        ui.show('create');
        ui.beats.skip();
        if (rerollBtn().hasAttribute('data-guard')) bad.push('天才型でないのに守る');
        rerollBtn().click();
        if (sent.length !== 2) bad.push('天才型でない結果のあとすぐ押して引き直さない');
        return done();
      }, function (e) {
        bad.push('例外 ' + ((e && e.message) || e));
        return done();
      });
    } catch (e) {
      bad.push('例外 ' + ((e && e.message) || e));
      return done();
    }
  }, { screen: 'create' });

  // ---- Q1：演出なし ----
  ui.registerSelfTest('Q1：演出なし（M16）', function (ctx) {
    if (presetName() !== 'reveal') return { ok: true, detail: '見本 create:reveal で回す' };
    var saved = snapshot();
    var bad = [];
    var notes = [];
    try {
      var mem = ui.memoryStorage();
      ui.prefStorage = function () { return mem; };
      ui.drawPref.reset();
      ui.writePref('drawFx', 'off', mem);
      var cases = [[0, ''], [1, '特殊能力！'], [2, '天才型！']];
      cases.forEach(function (c) {
        var r = scene(seedOf(ctx), function (x) { return level(x) === c[0]; });
        if (!r) return bad.push('段階 ' + c[0] + ' の抽選が作れない');
        ui.game = r;
        ui.show('create');
        var sec = section();
        if (ui.beats.running() || sec.hasAttribute('data-fx') || !sec.hasAttribute('data-draw-quick')) bad.push('段階 ' + c[0] + '：回る');
        if (qa('.sroll, .greel').some(function (n) { return !n.hidden; })) bad.push('段階 ' + c[0] + '：リールが見える');
        var hit = q('.draw-hit');
        if ((hit ? hit.textContent : '') !== c[1]) bad.push('段階 ' + c[0] + '：札「' + (hit ? hit.textContent : '') + '」');
        if (cardText() !== stillText()) bad.push('段階 ' + c[0] + '：止まった形と違う');
      });
      // 引き直しも回らない
      var plain = scene(seedOf(ctx), function (x) { return !x.state.player.genius; });
      ui.game = plain;
      ui.show('create');
      rerollBtn().click();
      if (ui.game.state.pending.rerolls !== plain.state.pending.rerolls + 1 || ui.beats.running() || !section().hasAttribute('data-draw-quick')) bad.push('演出なしの引き直しが回る・引き直さない');
      // 入力の画面からの最初の抽選も回らない
      q('[data-action="back"]').click();
      if (!document.getElementById('create-name')) bad.push('入力に戻れない');
      else {
        q('[data-action="create"]').click();
        if (ui.beats.running() || !section() || !section().hasAttribute('data-draw-quick')) bad.push('入力からの最初の抽選が回る');
      }
      // 切り替えで pref を書く（オフ → 'on'、オン → 'off'）
      var sw = q('[data-action="draw-fx"]');
      if (!sw || sw.getAttribute('aria-pressed') !== 'true' || !/演出なし/.test(sw.textContent)) bad.push('切り替えがオンの形でない');
      else {
        sw.click();
        if (ui.readPref('drawFx', mem) !== 'on' || sw.getAttribute('aria-pressed') !== 'false') bad.push('オフにして pref が ' + ui.readPref('drawFx', mem));
        sw.click();
        if (ui.readPref('drawFx', mem) !== 'off') bad.push('オンにして pref が ' + ui.readPref('drawFx', mem));
        notes.push('pref drawFx を書く');
      }
      // pref が使えない（読めない・書けない）：例外なし、その場では効く
      var broken = ui.memoryStorage(null, { failGet: true, failSet: true });
      ui.prefStorage = function () { return broken; };
      ui.drawPref.reset();
      ui.game = plain;
      ui.show('create');
      if (!ui.beats.running()) bad.push('pref が読めないのに演出なし');
      q('[data-action="draw-fx"]').click();
      ui.show('create');
      if (ui.beats.running() || !section().hasAttribute('data-draw-quick')) bad.push('pref が書けないとその場で効かない');
      notes.push('pref が使えなくても例外なし');
      return { ok: !bad.length, detail: bad.join(' / ') || '最初の抽選・引き直しとも回らない、札は天才型！・特殊能力！・なし、' + notes.join('、') };
    } catch (e) {
      return '例外 ' + ((e && e.message) || e);
    } finally {
      restore(saved, ctx);
    }
  }, { screen: 'create' });

  ui.registerSelfTest('Q1：演出なしの見本（M16）', function () {
    var name = presetName();
    if (name !== 'nofx' && name !== 'nofx-genius') return { ok: true, detail: '見本 create:nofx・nofx-genius で見る' };
    var sec = section();
    var bad = [];
    if (!sec || !sec.hasAttribute('data-draw-quick') || ui.beats.running()) bad.push('止まった形でない');
    var sw = q('[data-action="draw-fx"]');
    if (!sw || sw.getAttribute('aria-pressed') !== 'true') bad.push('「演出なし」がオンでない');
    var hit = q('.draw-hit');
    if (name === 'nofx-genius' && (!hit || hit.textContent !== '天才型！')) bad.push('天才型の札がない');
    return { ok: !bad.length, detail: bad.join(' / ') || '止まった形・切り替えはオン' + (hit ? '・札「' + hit.textContent + '」' : '') };
  }, { screen: 'create' });

  // ---- Q2：チームメイトの合計 ----
  ui.registerSelfTest('Q2：チームメイトの合計に上限の字がない（M16）', function (ctx) {
    var bad = [];
    var sec = ctx.root.querySelector('.screen');
    if (sec && /上限/.test(sec.textContent)) bad.push('「上限」の字がある');
    if (ctx.root.querySelector('.bonus--cap, .bonus__note')) bad.push('上限の印がある');
    var detail = '「上限」の字と印なし';
    if (presetName() === 'bonus-max') {
      var full = Dopa.engine.teammateBonusMax();
      var want = Dopa.view.bonusText(full);
      var v = ctx.root.querySelector('.bonus__value');
      var fill = ctx.root.querySelector('.bonus__fill');
      if (!v || v.textContent !== want) bad.push('合計「' + (v && v.textContent) + '」（' + want + '）');
      if (!fill || fill.style.width !== '100%') bad.push('メーターが満タンでない ' + (fill && fill.style.width));
      if (qa('[data-picked]').length !== 3) bad.push('3人を選んでいない');
      detail += '、3人で ' + want + '・メーター満タン';
    }
    return { ok: !bad.length, detail: bad.join(' / ') || detail };
  }, { screen: 'teammates' });

  // ---- Q4：特殊能力が多いとき（T-1608。D-186 (4)） ----
  // どの画面でも、特殊能力の札の一覧（.chips[data-abilities]）は ui.ABILITY_FOLD 以下なら全部を出して省かない（前と同じ）。
  // それより多いときは fold − 1 個と「ほか◯つ」（結果カード〔結果の画面と名鑑の詳しい表示〕は全部を折り返す）。
  // 見せない札も一覧に残り、押すと説明に全部が並ぶ。見える札の字は 12px 以上で、一覧の箱からはみ出さない。横スクロールなし。
  // 特殊能力をすべて持つ見本（ALL_PRESETS）では、すべて（ui.allAbilities）を持つ一覧があり、押すと説明に全部が並ぶ
  var ALL_PRESETS = ['abilities', 'detail-abilities', 'crowded'];
  var CHIP_MIN_PX = 12;

  function seen(n) {
    return !!n && n.getClientRects().length > 0;
  }

  function isAll(ids) {
    return Object.keys(Dopa.config.player.stats).some(function (k) {
      var all = ui.allAbilities(k);
      return all.length === ids.length && all.every(function (id) { return ids.indexOf(id) >= 0; });
    });
  }

  ui.registerSelfTest('Q4：特殊能力が多いとき（M16）', function () {
    var bad = [];
    var fold = ui.ABILITY_FOLD;
    var full = null;
    var counts = [];
    qa('.chips[data-abilities]').forEach(function (list) {
      var ids = list.getAttribute('data-abilities').split(' ');
      var chips = Array.prototype.slice.call(list.querySelectorAll('[data-ability]'));
      // 絞り込みで外したカード・演出の途中で伏せた札など、まわりの都合で見えない一覧は見ない
      if (!seen(list) || chips.some(function (c) { return !c.classList.contains('chip--fold') && !seen(c); })) return;
      var shown = chips.filter(seen);
      var more = list.querySelector('.chip--more');
      var moreSeen = seen(more);
      var n = ids.length - fold + 1;
      if (chips.length !== ids.length) bad.push('札 ' + chips.length + '／' + ids.length);
      if (ids.length <= fold && (more || list.querySelector('.chip--fold'))) bad.push(ids.length + 'つで省いた');
      else if (moreSeen && (shown.length !== fold - 1 || more.textContent !== 'ほか' + n + (n < 10 ? 'つ' : '個'))) bad.push(ids.length + 'つで ' + shown.length + '個と「' + more.textContent + '」');
      else if (!moreSeen && shown.length !== ids.length) bad.push(ids.length + 'つで ' + shown.length + '個だけ（「ほか」なし）');
      var box = list.getBoundingClientRect();
      shown.concat(moreSeen ? [more] : []).forEach(function (c) {
        var r = c.getBoundingClientRect();
        if (parseFloat(getComputedStyle(c).fontSize) + 0.01 < CHIP_MIN_PX) bad.push('「' + c.textContent + '」の字が ' + getComputedStyle(c).fontSize);
        if (r.left < box.left - 1 || r.right > box.right + 1) bad.push('「' + c.textContent + '」が一覧からはみ出す');
      });
      if (!full && isAll(ids)) full = list;
      counts.push(shown.length + (moreSeen ? '+' + more.textContent : '') + '／' + ids.length);
    });
    var de = document.documentElement;
    if (de.scrollWidth > de.clientWidth + 1) bad.push('横スクロール（' + de.scrollWidth + ' > ' + de.clientWidth + '）');
    if (ALL_PRESETS.indexOf(presetName()) >= 0) {
      if (!full) bad.push('特殊能力をすべて持つ一覧がない');
      else {
        full.click();
        var tip = ui.tip.current();
        var rows = tip ? tip.querySelectorAll('.tip-ability').length : 0;
        ui.tip.close();
        if (rows !== full.getAttribute('data-abilities').split(' ').length) bad.push('押したときの説明が ' + rows + '行');
      }
    }
    return { ok: !bad.length, detail: bad.slice(0, 4).join(' / ') || (counts.length ? '札（見える数／持つ数）' + counts.slice(0, 6).join('・') : '特殊能力の札なし') + (full ? '。すべて持つ一覧を押すと説明に全部' : '') };
  });

  // ---- 遊び方の文 ----
  ui.registerSelfTest('Q1〜Q4：遊び方の文（M16）', function (ctx) {
    var t = ctx.root.textContent;
    var want = ['何回でも引き直せます', '「演出なし」', '必ず1つ以上の能力が', '成長ボーナスの合計に上限はありません', '特殊能力はいくつでも持てます'];
    var bad = want.filter(function (w) { return t.indexOf(w) < 0; }).map(function (w) { return '「' + w + '」がない'; });
    if (/特殊能力は\d+つまで|null/.test(t)) bad.push('特殊能力の数の上限の文・null が残る');
    if (/最大\+?15%/.test(t)) bad.push('「最大+15%」が残る');
    return { ok: !bad.length, detail: bad.join(' / ') || 'Q1〜Q4 の文あり' };
  }, { screen: 'howto' });
})();
