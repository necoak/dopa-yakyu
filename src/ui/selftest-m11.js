// 自己テスト：ストレスを減らす（M11、T-1104。V1・V3。D-107、docs/api.md 13節「テストプレイの反映（M11）」）。
// ?selftest のときだけ動く。規則は持たない（答えは events と Dopa.engine・Dopa.save から引く）。
// - 「まとめは中身があるときだけ出る（M11）」（タイトルで動く。V3）：段階の終わりの場面を Dopa.sim.autoAction で作り
//   （ui.findScene）、中身（成長型の判明・ひらめき・克服・継承・その段階の大会の最高成績）のない段階では
//   「〇〇を終えて」のまとめ（[data-step="summary"]）を出さずに学校カード（[data-step="offers"]）へ進み、
//   中身のある段階では今までどおりまとめを出すことを確かめる。ドラフト会議の最初のまとめも同じ
// - 「拒否のボタンをいちばん下にすると気づく（M11）」（タイトルで動く。V1）：ドラフトで指名された画面の
//   いちばん下のボタンを、2回押しの「指名を拒否して〇〇へ進む」と入れ替えると、ui.bottomActionProblems が
//   それを見つける（全画面で回っている「いちばん下のボタンが主ボタン（M11）」が本当に効いていることの確かめ）
// - 「V7 の古い言い方が出ない（M11）」（全画面・全見本で動く。V7、T-1109）：直す前の言い方が、画面の文字と
//   読み上げの文字（title・aria-label）のどこにも出ていないこと。新しい言い方は config から読む
// 上の2つは終わったら ui.game とテストの前の画面を元に戻す。見本では回さない。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function app() {
    return document.getElementById('app');
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  // ui.game と画面を覚えて fn を回し、元に戻して描き直す
  function guarded(ctx, fn) {
    if (ui.params.preset) return { ok: true, detail: '見本では回さない' };
    var saved = { game: ui.game, ctx: ui.currentContext() };
    var bad = [];
    var text = '';
    try {
      text = fn(bad) || '';
    } catch (e) {
      bad.push('例外: ' + ((e && e.message) || e));
    } finally {
      ui.game = saved.game;
      ui.show(ctx.screen || 'title', saved.ctx || undefined);
      ui.beats.skip();
    }
    return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : text };
  }

  // 段階が終わった直後の場面（stageEnded がある step）を、まとめの中身の有無で探す
  function endedScene(seed, want) {
    return ui.findScene({ seed: seed }, {
      seeds: 120,
      match: function (prev, r) {
        if (r.state.phase !== 'school' && r.state.phase !== 'draft') return false;
        if (!ui.findEvent(r.events, 'stageEnded')) return false;
        return ui.stageEndHasContent(r.events) === want;
      },
    });
  }

  // 場面を1プレイにして、局面に合う画面を描く（まとめを見た印は立てない）
  function openScene(scene) {
    ui.game = { state: scene.state, events: scene.events };
    ui.show(ui.screenFor(scene.state, scene.events));
    ui.beats.skip();
  }

  function stepOf() {
    var node = app().querySelector('[data-step]');
    return node ? node.getAttribute('data-step') : null;
  }

  ui.registerSelfTest(
    'まとめは中身があるときだけ出る（M11）',
    function (ctx) {
      return guarded(ctx, function (bad) {
        var seed = seedOf(ctx);
        var empty = endedScene(seed, false);
        var full = endedScene(seed, true);
        if (!full) bad.push('中身のある段階の場面が見つからない');
        if (!empty) bad.push('中身のない段階の場面が見つからない');
        var notes = [];
        if (empty) {
          openScene(empty);
          var step = stepOf();
          if (step === 'summary') bad.push('中身のない段階でまとめが出た');
          else if (app().textContent.indexOf('ひらめき・克服・継承はなかった') >= 0) bad.push('中身のない段階に「なかった」の一文が出た');
          else notes.push('中身なし→' + step);
        }
        if (full) {
          openScene(full);
          var step2 = stepOf();
          if (step2 !== 'summary') bad.push('中身のある段階でまとめが出ない（' + step2 + '）');
          else if (!app().querySelector('.sum')) bad.push('まとめの中身がない');
          else notes.push('中身あり→まとめ');
        }
        return notes.join('・');
      });
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '拒否のボタンをいちばん下にすると気づく（M11）',
    function (ctx) {
      return guarded(ctx, function (bad) {
        var seed = seedOf(ctx);
        var pick = ui.findScene({ seed: seed }, {
          match: function (prev, r, action) {
            var ev = ui.findEvent(r.events, 'draft');
            return action.type === 'draft' && !!ev && ev.drafted && r.state.phase === 'draftChoice';
          },
        });
        if (!pick) {
          bad.push('指名されて選ぶ場面が見つからない');
          return '';
        }
        openScene(pick);
        ui.choiceGuard.release();
        if (ui.bottomActionProblems(app()).length) bad.push('いまの並びで問題が出た');
        var refuse = app().querySelector('[data-choice][data-confirm]');
        var foot = refuse && refuse.parentElement;
        if (!refuse || !foot) {
          bad.push('2回押しのボタンが見つからない');
          return '';
        }
        // わざと最下段に移してみる（この画面だけの入れ替え。送る行動は変えない）
        foot.appendChild(refuse);
        var found = ui.bottomActionProblems(app());
        if (found.length === 0) bad.push('最下段を2回押しのボタンにしても気づかない');
        return found.length ? '入れ替えると不合格（' + found[0] + '）' : '';
      });
    },
    { screen: 'title' },
  );

  // V7（M11、T-1109）：直す前の言い方の一覧。新しい言い方はすべて config にあり、画面は config から読む
  // （下の「新しい言い方」は、この一覧が古くなっていないかを detail に出すためだけに引く）。
  // ・バックホーム刺殺 → slot.reelStats.byStat.arm.metric（本塁補殺）
  // ・戦力外通告／契約更新 → draft.release.labels の released／kept（退団・残留）
  // ・高卒ドラフト会議／大卒ドラフト会議 → draft.meetingLabel（ドラフト会議。種類を付けない）
  // ・倶楽部 → schools.namePool.suffixesByType（企業チームに使わない）
  // ・貧乏〜 → schools.names.poor と schools.types.poor.label（無名〜。内部の識別子 poor はそのまま）
  var OLD_WORDS = ['バックホーム刺殺', '戦力外通告', '契約更新', '高卒ドラフト', '大卒ドラフト', '倶楽部', '貧乏'];

  // 画面の文字と、読み上げのための文字（title・aria-label）を1つにつなげる
  function allText(root) {
    var text = root.textContent;
    ['title', 'aria-label'].forEach(function (attr) {
      Array.prototype.forEach.call(root.querySelectorAll('[' + attr + ']'), function (n) {
        text += '\n' + n.getAttribute(attr);
      });
    });
    return text;
  }

  ui.registerSelfTest('V7 の古い言い方が出ない（M11）', function (ctx) {
    if (!ctx.root) return '#app がない';
    var text = allText(ctx.root);
    var found = OLD_WORDS.filter(function (w) { return text.indexOf(w) >= 0; });
    var C = Dopa.config;
    var now = [C.slot.reelStats.byStat.arm.metric, C.draft.release.labels.released, C.draft.release.labels.kept, C.draft.meetingLabel, C.schools.types.poor.label].join('・');
    return {
      ok: found.length === 0,
      detail: found.length ? '「' + found.join('・') + '」が出ている' : OLD_WORDS.length + '語なし（いまの言い方は ' + now + '）',
    };
  });
})();
