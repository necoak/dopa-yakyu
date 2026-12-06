// 自己テスト：画面の短い演出（T-403、beats.js）。演出のある画面（天才型・レギュラー発表・大会・ドラフト会議・段階のまとめ）で動く。
// ほかの画面の項目（selftest-screens.js など）が描き直したあとに走るよう、自己テストの最後に読み込む。
// 終わったら同じ ctx で描き直して早送りし、終わりの見た目に戻す（スクリーンショットは自己テストのあと）。見本で止めた絵はそのまま。
//   - 終わりの見た目：拍がすべて来ている（隠した要素がみな見え、引っ張る表示が消え、リールは結果の段）。大会の段・指名が結果どおり
//   - 描き直すと始まる：拍の前の要素は隠れている（結果が先に見えない）。ui.screenBusy が立つ
//   - 演出中のタップは次へ進まず早送りになり、早送りの見た目は最後まで待った見た目と同じ
//   - 画面を離れると時計が止まり、ui.screenBusy が残らない
//   - 見本で止めた絵：止めた拍までの要素だけが見える
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function all(root, sel) {
    return Array.prototype.slice.call(root.querySelectorAll(sel));
  }

  function visible(n) {
    return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  }

  // 拍の来た要素だけが見えている（.fx-lit は隠さない要素なので比べない）
  function checkMarks(section, bad, tag) {
    all(section, '[data-fx-at]:not(.fx-lit)').forEach(function (n) {
      if (n.hasAttribute('data-fx-on') !== visible(n)) bad.push(tag + ' ' + n.className + '[' + n.getAttribute('data-fx-at') + '] の見え方');
    });
  }

  // 終わりの見た目と、結果どおりか（大会の段・指名）
  function checkEnd(screen, section, c, bad) {
    if (section.getAttribute('data-fx') !== 'end' || !section.hasAttribute('data-fx-shown')) bad.push('終わりの印がない');
    if (section.querySelector('[data-fx-at]:not([data-fx-on])')) bad.push('来ていない拍がある');
    if (all(section, '[data-fx-until]').some(function (n) { return !n.hidden; })) bad.push('引っ張る表示が残る');
    all(section, '.breel').forEach(function (n) {
      if (n.getAttribute('data-k') !== n.getAttribute('data-final')) bad.push('リールの段 ' + n.getAttribute('data-k'));
    });
    checkMarks(section, bad, '終わり');
    var ev = screen === 'tournament' && ui.findEvent(c.events, 'tournament');
    if (ev && section.querySelectorAll('.path__step[data-fx-on]').length !== (ev.choked ? ev.naturalTier : ev.tier) + 1) bad.push('上がった段の数');
    if (ev) return '段 ' + ev.tier;
    ev = screen === 'draft' && ui.findEvent(c.events, 'draft');
    if (ev && !!section.querySelector('.dr__pick') !== ev.drafted) bad.push('指名の表示');
    return ev ? '指名 ' + ev.rank : '';
  }

  ui.registerSelfTest('画面の演出（T-403：引っ張り・早送り・後片付け）', function (ctx) {
    var root = ctx.root;
    var screen = ctx.screen;
    var section = root.querySelector('.screen[data-beats]');
    if (!section) return ui.beats.running() ? '演出の印がないのに動いている' : { ok: true, detail: 'この画面に演出なし' };
    var bad = [];
    var frozen = section.getAttribute('data-fx-frozen');
    if (frozen) {
      if (section.getAttribute('data-fx-beat') !== frozen || ui.screenBusy) bad.push('止めた拍 ' + section.getAttribute('data-fx-beat'));
      checkMarks(section, bad, frozen);
      return { ok: !bad.length, detail: bad.join(' / ') || '「' + frozen + '」の拍で止めた絵（後の要素は隠れている）' };
    }
    var c = ui.currentContext();
    var result = checkEnd(screen, section, c, bad);
    var endHtml = section.outerHTML;
    var game = ui.game;
    var hidden = 0;
    try {
      ui.show(screen, c);
      var run = root.querySelector('.screen[data-beats][data-fx="run"]');
      if (!run || !ui.beats.running() || !ui.screenBusy || run.hasAttribute('data-fx-shown')) bad.push('描き直しても始まらない・始めから結果を見せる');
      if (run) {
        checkMarks(run, bad, '始まり');
        hidden = run.querySelectorAll('[data-fx-at]:not([data-fx-on])').length;
        run.querySelector('[data-primary]').click();
        if (ui.game !== game || ui.currentScreen() !== screen) bad.push('演出中のタップで次へ進んだ');
        if (ui.beats.running() || ui.screenBusy) bad.push('タップで早送りにならない');
        if (root.querySelector('.screen[data-beats]').outerHTML !== endHtml) bad.push('早送りの見た目が最後まで待った見た目と違う');
        ui.show(screen, c);
        ui.show('title');
        if (ui.beats.running() || ui.screenBusy || ui.beats.skip()) bad.push('画面を離れても演出が残る');
      }
    } finally {
      ui.game = game;
      ui.show(screen, c);
      ui.beats.skip();
    }
    return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '結果どおりに終わる' + (result ? '（' + result + '）' : '') + '、始めは' + hidden + 'つを隠す、タップは早送り、離れると止まる' };
  });
})();
