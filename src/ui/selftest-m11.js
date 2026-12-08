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
// - 「V8：ドラフトの選択の見込みがエンジンと同じ（M11）」（ドラフト会議の画面。V8、T-1110）：
//   画面に出ている見込みが Dopa.engine.refuseOutlook・continueOutlook の値と同じで、silent のときは
//   config.draft.outlookSilentLabel の言い切る文が出ること。「ライン」の言葉を出さないこと
// - 「V9：結果カードの称号と記録の更新がエンジンと同じ（M11）」（結果カードの画面。V9、T-1110）：
//   小札が Dopa.view.titles・Dopa.view.recordUpdates と同じ並び・同じ数で、文は config から読んでいること
// - 「V9：名鑑の先頭の記録が rosterRecords と同じ（M11）」（選手名鑑の画面。V9、T-1110）：
//   4つの値が Dopa.save.rosterRecords と同じで、見出しは config.result.recordLabels から読んでいること
// 最初の2つは終わったら ui.game とテストの前の画面を元に戻す。見本では回さない。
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

  // ---- V8（T-1110）：ドラフトの選択の見込み ----
  // 画面に出ている見込みが、エンジン（Dopa.engine.refuseOutlook・continueOutlook）の値と同じであること。
  // 「ライン」の言葉を出していないこと（企画書の決まり）。局面が合わないときは何も出ていないこと

  function stateNow() {
    var c = ui.currentContext();
    return c ? c.state : null;
  }

  // その選択の見込みの行（なければ null）
  function outlookNode(root, choice) {
    return root.querySelector('.dr__opt--' + choice + ' .dr__opt-outlook');
  }

  ui.registerSelfTest(
    'V8：ドラフトの選択の見込みがエンジンと同じ（M11）',
    function (ctx) {
      var root = ctx.root;
      var state = stateNow();
      if (!state) return '局面がない';
      var refuse = Dopa.engine.refuseOutlook(state);
      var cont = Dopa.engine.continueOutlook(state);
      var bad = [];
      var notes = [];
      var rNode = outlookNode(root, 'refuse');
      if (refuse && typeof refuse.chance === 'number') {
        if (!rNode) bad.push('拒否の見込みが出ていない');
        else if (rNode.textContent.indexOf(ui.pct(refuse.chance)) < 0) bad.push('拒否の見込み「' + rNode.textContent + '」（' + ui.pct(refuse.chance) + '）');
        else notes.push('拒否 ' + ui.pct(refuse.chance));
      } else if (rNode) {
        bad.push('見込みのない場面で拒否の見込みが出ている');
      }
      var cNode = outlookNode(root, 'continue');
      if (cont) {
        var label = Dopa.config.draft.outlookSilentLabel;
        if (!cNode) bad.push('続けるの見込みが出ていない');
        else if (cont.silent && (cNode.textContent.indexOf(label) < 0 || cNode.getAttribute('data-outlook') !== 'down')) bad.push('言い切り「' + cNode.textContent + '」（' + label + '）');
        else if (!cont.silent && cNode.textContent.indexOf(cont.chance < 0.01 && cont.chance > 0 ? '1%未満' : ui.pct(cont.chance)) < 0) bad.push('来年の見込み「' + cNode.textContent + '」（' + ui.pct(cont.chance) + '）');
        else notes.push(cont.silent ? '言い切り' : '来年 ' + ui.pct(cont.chance));
      } else if (cNode) {
        bad.push('見込みのない場面で続けるの見込みが出ている');
      }
      // 「ライン」の言葉とその数は出さない（U9 からの決まり）
      [rNode, cNode].forEach(function (n) {
        if (n && n.textContent.indexOf('ライン') >= 0) bad.push('「ライン」が出ている');
      });
      if (!refuse && !cont) return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '見込みを出す場面ではない（' + state.phase + '）' };
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : notes.join('・') };
    },
    { screen: 'draft' },
  );

  // ---- V9（T-1110）：結果カードの称号と記録の更新、名鑑の先頭の記録 ----

  function marksIn(root, sel, attr) {
    return Array.prototype.map.call(root.querySelectorAll(sel), function (n) { return n.getAttribute(attr); });
  }

  ui.registerSelfTest(
    'V9：結果カードの称号と記録の更新がエンジンと同じ（M11）',
    function (ctx) {
      var root = ctx.root;
      var state = stateNow();
      if (!state || state.phase !== 'result') return { ok: true, detail: '結果の局面ではない' };
      var marks = ui.resultMarks(state);
      var bad = [];
      var want = marks.titles.map(function (t) { return t.id; });
      var got = marksIn(root, '.rmark--title', 'data-title');
      if (want.join(',') !== got.join(',')) bad.push('称号 [' + got.join('・') + ']（[' + want.join('・') + ']）');
      var labels = Dopa.config.result.updateLabels;
      var wantUp = Object.keys(labels).filter(function (k) { return marks.updates && marks.updates[k]; });
      var gotUp = marksIn(root, '.rmark--update', 'data-update');
      if (wantUp.join(',') !== gotUp.join(',')) bad.push('更新 [' + gotUp.join('・') + ']（[' + wantUp.join('・') + ']）');
      // ことばは config から読む（画面に直書きしない）
      Array.prototype.forEach.call(root.querySelectorAll('.rmark--update'), function (n) {
        if (n.textContent !== labels[n.getAttribute('data-update')]) bad.push('更新の文「' + n.textContent + '」が config と違う');
      });
      return {
        ok: bad.length === 0,
        detail: bad.length ? bad.join(' / ') : '称号 ' + want.length + '件・更新 ' + wantUp.length + '件（' + state.ending.type + '）',
      };
    },
    { screen: 'result' },
  );

  ui.registerSelfTest(
    'V9：名鑑の先頭の記録が rosterRecords と同じ（M11）',
    function (ctx) {
      var root = ctx.root;
      var box = root.querySelector('[data-records]');
      if (!box) return root.querySelector('[data-step="detail"]') ? { ok: true, detail: '詳しい表示には出さない' } : '記録の行（[data-records]）がない';
      var rec = Dopa.save.rosterRecords(ui.players());
      var labels = Dopa.config.result.recordLabels;
      var bad = [];
      var seen = [];
      Object.keys(labels).forEach(function (k) {
        var item = box.querySelector('[data-record="' + k + '"]');
        if (!item) {
          bad.push(k + ' の項目がない');
          return;
        }
        var dt = item.querySelector('dt');
        var dd = item.querySelector('dd');
        if (!dt || dt.textContent !== labels[k]) bad.push(k + ' の見出し「' + (dt && dt.textContent) + '」が config と違う');
        var v = rec[k];
        var want = v === null || v === undefined ? '—' : k === 'bestOverall' ? String(Dopa.view.statValue(v)) : k === 'bestRank' ? Dopa.view.draftRankLabel(v) : String(v);
        if (!dd || dd.textContent.indexOf(want) < 0) bad.push(k + ' の値「' + (dd && dd.textContent) + '」（' + want + '）');
        else seen.push(labels[k] + ' ' + dd.textContent);
      });
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : seen.join('・') };
    },
    { screen: 'roster' },
  );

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
