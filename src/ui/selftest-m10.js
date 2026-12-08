// 自己テスト：入力の手間を減らす（M10、T-1004。D-095・D-096、docs/api.md 13節「名前のおまかせ・前回と同じ設定・成績の物差し」）。
// ?selftest のときだけ動く。規則は持たない（答えは Dopa.engine・Dopa.save・config から引く）。
// - 「おまかせ」（選手作成の入力）：入る名前が validateName を通り、2回押すと別の名前、押してもエンジンの state が JSON で同じ
// - 「前回と同じ設定」（タイトル）：画面のボタンだけで1プレイ目を1年目まで進めると前回の設定が書かれ、タイトルにボタンと中身の1行。
//   押すとモード・名前・守備位置が同じで別の選手の抽選の結果。結果 → 入力（前回の名前と守備位置）→ モード選択 → タイトルと戻れる。
//   チームメイトは名鑑にいる選手だけが選ばれ、いない人の知らせが出て、chooseTeammates に同じ id を送らない。1年目のあとは「‹」がない。
//   タイトルから1年目までの主ボタンの押下の数を detail に書く
// - 読めない・書けない入れ物、壊れた前回の設定ではボタンが出ず（teammates が文字列なら parseLastSetup が [] として読むので
//   チームメイトなしで出る）、ふつうに遊べる。確認用の URL（このページ）では localStorage を読み書きしない（タイトル）
// - リールの成績が Dopa.view.reelLine の答えどおり（プレイ）：段階の物差し（M10）、能力ランクでのずらし・
//   ベンチ入りの年の半分・公式戦に出られない年の「練習」（M11 の V4・V6）。画面は数を決めず、
//   reelLine に渡す役の値（ui.reelRole・spin イベントの stage）だけを決める（T-1109）
// 前回の設定は memoryStorage（ui.lastStorage）に置き、終わったら ui.game・名鑑・保存の状態・画面を元に戻す。見本では回さない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var NAME = 'ゼンカイ球児';
  var POS = 'short';
  var MODE = 'easy';

  function q(sel) {
    return document.getElementById('app').querySelector(sel);
  }
  function json(v) {
    return JSON.stringify(v);
  }
  function click(sel) {
    var ok = ui.selftestClick(sel);
    ui.beats.skip();
    return ok;
  }
  function done(bad, okText) {
    return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : okText };
  }
  // 状態を覚えて fn を回し、元に戻して描き直す
  function guarded(ctx, fn) {
    if (ui.params.preset) return { ok: true, detail: '見本では回さない' };
    var saved = [ui.game, ui.store, ui.saveBackend, ui.saveStatus, ui.lastStorage, ui.lastRun, ui.currentContext()];
    var bad = [];
    var text;
    try {
      text = fn(bad);
    } catch (e) {
      bad.push('例外: ' + ((e && e.message) || e));
    } finally {
      ui.game = saved[0];
      ui.store = saved[1];
      ui.saveBackend = saved[2];
      ui.saveStatus = saved[3];
      ui.lastStorage = saved[4];
      ui.lastRun = saved[5];
      ui.show(ctx.screen, saved[6] || undefined);
    }
    return done(bad, text);
  }

  ui.registerSelfTest(
    'おまかせで名前が入り、エンジンの state は変わらない（M10）',
    function (ctx) {
      if (!ui.game.state || ui.game.state.phase !== 'create') return { ok: true, detail: '入力の局面ではない' };
      return guarded(ctx, function (bad) {
        var before = json(ui.game.state);
        var input = document.getElementById('create-name');
        var names = [];
        for (var i = 0; i < 2; i++) {
          if (!click('[data-action="omakase"]')) return bad.push('「おまかせ」が押せない');
          var v = Dopa.engine.validateName(input.value);
          if (!v.ok || v.name !== input.value) bad.push('「' + input.value + '」が validateName を通らない');
          names.push(input.value);
        }
        if (names[0] === names[1]) bad.push('2回押しても同じ名前「' + names[0] + '」');
        if (json(ui.game.state) !== before) bad.push('押すと state が変わった');
        var count = q('.field__count');
        if (!count || count.textContent.indexOf(Array.from(names[1]).length + '/') !== 0) bad.push('文字数の表示が更新されない');
        input.value = names[1] + '改';
        input.dispatchEvent(new Event('input'));
        if (document.getElementById('create-name').value !== names[1] + '改') bad.push('入れたあとに書き直せない');
        return '「' + names.join('」→「') + '」（書き直せる、state は同じ）';
      });
    },
    { screen: 'create' },
  );

  ui.registerSelfTest(
    '前回と同じ設定で始められ、戻れて、チームメイトは名鑑にいる選手だけ（M10）',
    function (ctx) {
      return guarded(ctx, function (bad) {
        var mem = ui.memoryStorage();
        var key = ui.prefKeyOf('last');
        ui.lastStorage = mem;
        var players = Dopa.fixtures.samplePlayers(7, 3);
        ui.setPlayers(players);
        // 1プレイ目：ふつうに始めて、名鑑の2人と1年目へ
        ui.show('title');
        if (q('[data-action="last"]')) bad.push('前回の設定がないのにボタンがある');
        click('[data-action="start"]');
        click('[data-mode="' + MODE + '"]');
        var input = document.getElementById('create-name');
        input.value = NAME;
        input.dispatchEvent(new Event('input'));
        click('.pos-btn[data-position="' + POS + '"]');
        click('[data-action="create"]');
        click('[data-action="next"]');
        var cards = document.querySelectorAll('#app [data-player]');
        cards[0].click();
        cards[1].click();
        click('[data-action="start"]');
        var first = ui.game.state;
        var r = Dopa.save.parseLastSetup(mem.raw(key));
        var ids = first.teammates.map(function (t) { return t.id; });
        if (!r.ok || r.setup.mode !== MODE || r.setup.name !== NAME || r.setup.position !== POS || json(r.setup.teammates) !== json(ids)) {
          bad.push('1年目が始まっても前回の設定が書かれない（' + mem.raw(key) + '）');
        }
        // タイトルのボタンと中身の1行。押すと同じ設定で別の選手
        ui.show('title');
        var sum = q('[data-last-summary]');
        if (!q('[data-action="last"]') || !sum || sum.textContent.indexOf(NAME) < 0) bad.push('タイトルにボタンか中身の1行がない');
        var presses = 0;
        if (click('[data-action="last"]')) presses++;
        var st = ui.game.state;
        if (ui.currentScreen() !== 'create' || !q('.reveal') || st.mode !== MODE || st.player.name !== NAME || st.player.position !== POS) bad.push('押しても同じ設定の抽選の結果にならない');
        else if (st.player.id === first.player.id) bad.push('抽選が前回と同じ（同じ選手 id）');
        // 戻る：結果 → 入力（前回の名前と守備位置）→ モード選択 → タイトル
        click('[data-action="back"]');
        input = document.getElementById('create-name');
        var pressed = q('.pos-btn[aria-pressed="true"]');
        if (!input || input.value !== NAME || !pressed || pressed.getAttribute('data-position') !== POS) bad.push('結果の「‹」で前回の名前と守備位置の入力にならない');
        click('[data-action="back"]');
        if (ui.currentScreen() !== 'mode') bad.push('入力の「‹」でモード選択にならない');
        click('[data-action="back"]');
        if (ui.currentScreen() !== 'title') bad.push('モード選択の「‹」でタイトルにならない');
        // 名鑑から前回のチームメイトを1人消して、もう一度
        ui.removePlayer(ids[1]);
        presses = 0;
        if (click('[data-action="last"]')) presses++;
        if (click('[data-action="next"]')) presses++;
        var note = q('.tm__last-note');
        var picked = Array.prototype.map.call(document.querySelectorAll('#app [data-player][aria-pressed="true"]'), function (c) { return c.getAttribute('data-player'); });
        if (json(picked) !== json([ids[0]])) bad.push('選んだ形が ' + json(picked) + '（' + ids[0] + ' だけのはず）');
        if (!note || note.getAttribute('data-missing') !== '1') bad.push('名鑑にいない人の知らせがない');
        // チームメイト → 結果 → チームメイトでも選んだ形のまま
        click('[data-action="back"]');
        click('[data-action="next"]');
        if (document.querySelectorAll('#app [data-player][aria-pressed="true"]').length !== 1) bad.push('結果から戻ってきたチームメイト選択で選んだ形にならない');
        if (click('[data-action="start"]')) presses++;
        st = ui.game.state;
        if (ui.selftestStartPhases.indexOf(st.phase) >= 0 || json(st.teammates.map(function (t) { return t.id; })) !== json([ids[0]])) bad.push('1年目のチームメイトが ' + json(st.teammates.map(function (t) { return t.id; })));
        if (q('[data-action="back"]')) bad.push('1年目が始まったあとに「‹」がある');
        if (q('.notice')) bad.push('エラー表示: ' + q('.notice').textContent);
        return '書いた前回の設定で同じモード・名前・守備位置の別の選手、結果→入力→モード→タイトルと戻れ、いない1人を知らせて名鑑の1人だけ連れた。タイトルから1年目まで ' + presses + '回';
      });
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '読めない・壊れた前回の設定でもふつうに遊べ、確認用の URL では読み書きしない（M10）',
    function (ctx) {
      return guarded(ctx, function (bad) {
        var key = ui.prefKeyOf('last');
        var good = { v: Dopa.config.save.lastSetup.version, mode: MODE, name: NAME, position: POS, teammates: [] };
        function text(over) {
          var o = JSON.parse(json(good));
          Object.keys(over).forEach(function (k) { o[k] = over[k]; });
          return json(o);
        }
        // [名前, 中身, 入れ物の opts, ボタンが出るか]
        var cases = [
          ['読めない入れ物', null, { failGet: true }, false],
          ['JSON でない', '{前回', null, false],
          ['v: 2', text({ v: 2 }), null, false],
          ['知らないモード', text({ mode: 'hard' }), null, false],
          ['9文字の名前', text({ name: 'あいうえおかきくけ' }), null, false],
          ['teammates が文字列', text({ teammates: 'p0000000' }), null, true],
        ];
        cases.forEach(function (c) {
          var init = {};
          if (c[1] !== null) init[key] = c[1];
          ui.lastStorage = ui.memoryStorage(init, c[2]);
          ui.show('title');
          var btn = q('[data-action="last"]');
          if (!!btn !== c[3]) bad.push(c[0] + '：ボタンが' + (btn ? '出た' : '出ない'));
          click(btn ? '[data-action="last"]' : '[data-action="start"]');
          var want = btn ? 'create' : 'mode';
          if (ui.currentScreen() !== want || q('.notice')) bad.push(c[0] + '：始められない（' + ui.currentScreen() + '）');
        });
        var state = ui.game.state;
        if (ui.writeLastSetup(state, ui.memoryStorage(null, { failSet: true })) !== false) bad.push('書けない入れ物で true');
        // 確認用の URL（?seed= や このページ）では localStorage を使わない
        ui.lastStorage = undefined;
        if (ui.usesBrowserStorage('?seed=3') || ui.prefStorage() !== null || ui.readLastSetup() !== null) bad.push('確認用の URL で localStorage を読む');
        var ls = ui.browserStorage();
        if (ls && ls.getItem(key) !== null) bad.push('localStorage に ' + key + ' がある');
        return cases.length + '通りでボタンの有無が正しく、どれも始められる。書けない入れ物は false、確認用の URL では読み書きしない';
      });
    },
    { screen: 'title' },
  );

  // 答えはエンジンの Dopa.view.reelLine だけから取る（config の表から自分で数を組み立てない。api.md 13節 V4：
  // 「画面は reelLine を呼ぶだけで数を決めない」）。渡すのは画面が渡すのと同じ役の値（ui.reelRole・spin.stage）。
  // どの決まりが効いたかは、引数を1つだけ外した答えと比べて数える（段階の物差し＝stage なし、
  // ベンチ入りの半分＝レギュラー、ランクずらし＝スピンの前の能力なし）
  function reelRules(r, pos, role, stage, line) {
    var out = [];
    if (role === 'out' || role === 'none') return ['練習'];
    if (Dopa.view.reelLine(r, pos, role, null).value !== line.value) out.push('段階');
    if (role === 'bench' && Dopa.view.reelLine(r, pos, 'regular', stage).value !== line.value) out.push('半分');
    var plain = { stat: r.stat, outcome: r.outcome, gain: r.gain, after: r.after };
    if (Dopa.view.reelLine(plain, pos, role, stage).value !== line.value) out.push('ずらし');
    return out;
  }

  ui.registerSelfTest(
    'リールの成績が reelLine の答えどおり（段階の物差し・ランクずらし・ベンチ入りの半分・練習。M10・M11）',
    function () {
      var c = ui.currentContext();
      var spin = ui.findEvent(c.events, 'spin');
      if (!spin) return { ok: true, detail: 'スピンの前' };
      var pos = c.state.player.position;
      var role = ui.reelRole(spin);
      var stage = spin.stage || null;
      var bad = [];
      var rules = {};
      var n = 0;
      spin.reels.forEach(function (r) {
        var reel = q('.reel[data-stat="' + r.stat + '"]');
        var value = reel && reel.querySelector('.reel__value');
        var metric = reel && reel.querySelector('.reel__metric');
        if (!value) return; // まだ回していないリールは成績を出さない
        var line = Dopa.view.reelLine(r, pos, role, stage);
        n++;
        if (value.textContent !== line.value + line.mark) bad.push(r.stat + ' の成績：' + value.textContent + '（' + line.value + line.mark + '）');
        else if (!metric || metric.textContent !== line.metric) bad.push(r.stat + ' の指標：' + (metric && metric.textContent) + '（' + line.metric + '）');
        else reelRules(r, pos, role, stage, line).forEach(function (k) { rules[k] = (rules[k] || 0) + 1; });
      });
      var kinds = Object.keys(rules).map(function (k) { return k + ' ' + rules[k] + '本'; });
      return done(bad, ui.stageLabel(stage) + '・立場 ' + role + ' の ' + n + '本が reelLine どおり（効いた決まり：' + (kinds.join('・') || 'なし') + '）');
    },
    { screen: 'play' },
  );
})();
