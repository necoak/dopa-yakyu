// 保存の自己テスト（T-302、T-303、T-301 の残り）。?screen=title&selftest のときだけ動く。
// 本物の localStorage の dopadama.v1 は読み書きしない：往復の確認はテスト用のキー（storageKey + SELFTEST_SUFFIX）を使い、
// 終わったら消す。ほかの項目はメモリの上の入れ物（ui.memoryStorage）を使う。
// どの項目も、終わったら ui.game・ui.store・書き込み先・保存の状態を元に戻し、タイトルを描き直す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var click = ui.selftestClick;

  var SELFTEST_SUFFIX = '.selftest';
  // 往復の確認で使う見本の選手の数
  var ROUND_TRIP_PLAYERS = 3;

  function key() {
    return Dopa.config.save.storageKey;
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function snapshot() {
    return { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, ctx: ui.currentContext() };
  }

  // 元に戻して、テストの前の画面を同じ ctx で描き直す（スクリーンショットは自己テストのあとに撮る）
  function restore(saved, ctx) {
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
  }

  // key() に text を入れたメモリの入れ物
  function storageWith(text, opts) {
    var init = {};
    init[key()] = text;
    return ui.memoryStorage(init, opts);
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function result(bad, okText) {
    return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : okText };
  }

  // 本物の dopadama.v1 を読む（読めなければ '(読めない)'）。自己テストの前後で変わっていないことを確かめる
  function realValue() {
    var s = ui.browserStorage();
    if (!s) return '(読めない)';
    try {
      return s.getItem(key());
    } catch (e) {
      return '(読めない)';
    }
  }

  // (1) 保存と読み込みの往復：localStorage のテスト用のキーに書いて読み直すと同じ。削除も残る
  ui.registerSelfTest(
    '保存と読み込みの往復',
    function (ctx) {
      var storage = ui.browserStorage();
      if (!storage) return 'localStorage が使えません（この環境では往復を確かめられない）';
      var testKey = key() + SELFTEST_SUFFIX;
      var before = realValue();
      var saved = snapshot();
      var bad = [];
      var players = Dopa.fixtures.samplePlayers(seedOf(ctx), ROUND_TRIP_PLAYERS);
      try {
        storage.removeItem(testKey);
        var st = ui.openBrowserStore(testKey);
        if (st.mode !== 'local' || ui.players().length !== 0) bad.push('空のキーを開いて mode=' + st.mode + '、' + ui.players().length + '人');
        players.forEach(function (p) {
          var r = ui.addPlayer(p);
          if (!r || !r.persisted) bad.push(p.name + ' を書けなかった');
        });
        var text = storage.getItem(testKey);
        if (text !== Dopa.save.serialize(ui.store)) bad.push('書いた文字列が serialize と違う');
        st = ui.openBrowserStore(testKey);
        if (st.mode !== 'local' || st.reason || st.dropped) bad.push('読み直して mode=' + st.mode + ' reason=' + st.reason + ' dropped=' + st.dropped);
        if (!same(ui.players(), players)) bad.push('読み直した選手が書いたものと違う（' + ui.players().length + '人）');
        ui.removePlayer(players[1].id);
        ui.openBrowserStore(testKey);
        var ids = ui.players().map(function (p) { return p.id; });
        if (!same(ids, [players[0].id, players[2].id])) bad.push('削除のあと読み直すと ' + ids.join(','));
      } finally {
        try {
          storage.removeItem(testKey);
        } catch (e) {
          bad.push('テスト用のキーを消せない');
        }
        restore(saved, ctx);
      }
      if (realValue() !== before) bad.push('本物の ' + key() + ' が変わった');
      return result(bad, ROUND_TRIP_PLAYERS + '人を書いて読み直すと同じ。削除も残る（テスト用のキー。本物の ' + key() + ' は変わらない）');
    },
    { screen: 'title' },
  );

  // (2) localStorage が使えないとき（読み出し・書き込みが例外）でも、最後まで遊べる
  ui.registerSelfTest(
    '保存できなくても遊べる',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var notes = [];
      try {
        [
          { label: '読み書きとも例外', opts: { failGet: true, failSet: true }, reason: 'unavailable' },
          { label: '書き込みだけ例外（容量超え）', opts: { failSet: true }, reason: null },
        ].forEach(function (c) {
          var st;
          try {
            st = ui.openStore(ui.memoryStorage(null, c.opts), key());
          } catch (e) {
            bad.push(c.label + '：開くときに例外 ' + e.message);
            return;
          }
          if (st.reason !== c.reason) bad.push(c.label + '：reason=' + st.reason);
          var play = ui.selftestPlay({ name: 'ほぞんなし' });
          if (!play.ok) {
            bad.push(c.label + '：' + play.error);
            return;
          }
          var r = ui.game.state.result;
          if (!ui.hasPlayer(r.id)) bad.push(c.label + '：メモリの名鑑に入っていない');
          var root = document.getElementById('app');
          var head = root.querySelector('.head__sub');
          if (!head || head.textContent.indexOf('保存はできていません') < 0) bad.push(c.label + '：結果の見出しが「' + (head ? head.textContent : '') + '」');
          if (!root.querySelector('[data-save-note~="memory"]')) bad.push(c.label + '：結果に保存できない知らせがない');
          click('[data-action="roster"]');
          if (!root.querySelector('[data-save-note~="memory"]')) bad.push(c.label + '：名鑑に保存できない知らせがない');
          if (!root.querySelector('[data-player="' + r.id + '"]')) bad.push(c.label + '：名鑑に選手が出ない');
          ui.show('title');
          if (!root.querySelector('[data-save-note]')) bad.push(c.label + '：タイトルに知らせがない');
          notes.push(c.label);
        });
        // localStorage そのものがない（プロパティを読むと例外の環境など。ui.browserStorage が null を返す）
        var none = ui.openStore(null, key());
        if (none.reason !== 'unavailable' || ui.players().length !== 0) bad.push('localStorage がない：reason=' + none.reason);
        else notes.push('localStorage がない');
      } finally {
        restore(saved, ctx);
      }
      return result(bad, notes.join('・') + 'で、結果カードまで遊べ、メモリの名鑑に入り、結果・名鑑・タイトルに知らせが出る');
    },
    { screen: 'title' },
  );

  // (3) 壊れたデータ・版違いのデータが入っているとき、上書きしない（D-031）。空はふつうに保存する。読めなかった選手は知らせる
  ui.registerSelfTest(
    '壊れたデータを上書きしない',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var players = Dopa.fixtures.samplePlayers(seedOf(ctx), 2);
      var ver = Dopa.config.save.storeVersion;
      try {
        [
          { label: '壊れた JSON', text: '{"v":1,"players":[', reason: 'json' },
          { label: '版違い', text: JSON.stringify({ v: ver + 1, players: [] }), reason: 'version' },
          { label: '形が違う', text: JSON.stringify({ v: ver, players: 'x' }), reason: 'shape' },
          { label: '配列', text: '[1,2]', reason: 'shape' },
        ].forEach(function (c) {
          var storage = storageWith(c.text);
          var st = ui.openStore(storage, key());
          if (st.reason !== c.reason) bad.push(c.label + '：reason=' + st.reason + '（' + c.reason + ' のはず）');
          ui.addPlayer(players[0]);
          ui.addPlayer(players[1]);
          ui.removePlayer(players[0].id);
          if (storage.writes() !== 0) bad.push(c.label + '：' + storage.writes() + '回書いた');
          if (storage.raw(key()) !== c.text) bad.push(c.label + '：元のデータが変わった');
          if (ui.players().length !== 1) bad.push(c.label + '：メモリの名鑑が ' + ui.players().length + '人');
          if (ui.isPersisted()) bad.push(c.label + '：保存できている扱い');
          var note = ui.saveNote();
          if (!note || note.getAttribute('data-save-note').indexOf('memory') < 0) bad.push(c.label + '：知らせがない');
        });

        // まだ何もない（'empty'）は、ふつうに保存する
        var empty = ui.memoryStorage();
        ui.openStore(empty, key());
        ui.addPlayer(players[0]);
        var back = Dopa.save.parse(empty.raw(key()));
        if (!back.ok || back.store.players.length !== 1) bad.push('空のとき保存されない');
        if (ui.saveNote()) bad.push('空のとき知らせが出る');

        // 形の正しくない選手と同じ id の2人目は捨て、その人数を知らせる
        var raw = Dopa.save.serialize({ v: ver, players: [players[0], { v: 1, id: 'broken' }, players[1], players[0]] });
        var mixed = storageWith(raw);
        var st = ui.openStore(mixed, key());
        if (st.dropped !== 2 || ui.players().length !== 2) bad.push('読めなかった選手：dropped=' + st.dropped + '、' + ui.players().length + '人');
        var dn = ui.saveNote();
        if (!dn || dn.getAttribute('data-save-note') !== 'dropped' || dn.textContent.indexOf('2人') < 0) bad.push('読めなかった選手の知らせ: ' + (dn ? dn.textContent : 'なし'));
      } finally {
        restore(saved, ctx);
      }
      return result(bad, '壊れた JSON・版違い・形違い・配列で一度も書かず元のまま。空は保存し、読めなかった2人は知らせる');
    },
    { screen: 'title' },
  );

  // (4) T-301 の残り・T-303：タイトルから画面の操作だけで1プレイを最後まで遊び、結果が名鑑に保存され、
  // 読み直したあと、その選手をチームメイトに選んで次のプレイを始め、最後まで遊べる
  ui.registerSelfTest(
    '遊んだ選手を次のチームメイトに',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var storage = ui.memoryStorage();
      var first = null;
      var second = null;
      try {
        ui.openStore(storage, key());
        var play = ui.selftestPlay({ name: 'いちねんめ', pickTeammates: function () {} });
        if (!play.ok) return '1回目：' + play.error;
        first = ui.game.state.result;
        var root = document.getElementById('app');
        if (root.querySelector('section.result').getAttribute('data-saved') !== '1') bad.push('結果カードが保存済みになっていない');
        var stored = Dopa.save.parse(storage.raw(key()));
        if (!stored.ok || !Dopa.save.findPlayer(stored.store, first.id)) return '1回目の結果が保存されていない';

        // 起動し直したつもりで読み直す
        ui.openStore(storage, key());
        if (!ui.hasPlayer(first.id)) return '読み直すと名鑑にいない';
        ui.game = { state: null, events: [] };
        ui.show('title');
        if (!click('[data-action="roster"]')) bad.push('タイトルから名鑑を開けない');
        else if (!root.querySelector('[data-player="' + first.id + '"]')) bad.push('名鑑に1回目の選手が出ない');

        var picked = false;
        play = ui.selftestPlay({
          name: 'にねんめ',
          pickTeammates: function (r) {
            picked = !!r.querySelector('[data-player="' + first.id + '"]');
            click('[data-player="' + first.id + '"]');
          },
        });
        if (!picked) bad.push('チームメイト選択に1回目の選手が出ない');
        if (!play.ok) {
          bad.push('2回目：' + play.error);
        } else {
          second = ui.game.state.result;
          var mates = (second.teammates || []).map(function (t) { return t.id; });
          if (mates.indexOf(first.id) < 0) bad.push('2回目の結果のチームメイトに1回目の選手がいない（' + mates.join(',') + '）');
          stored = Dopa.save.parse(storage.raw(key()));
          var ids = stored.store.players.map(function (p) { return p.id; });
          if (!same(ids, [first.id, second.id])) bad.push('保存した選手が ' + ids.join(','));
        }
      } finally {
        restore(saved, ctx);
      }
      return result(
        bad,
        '1回目（' + first.name + '）を保存して読み直し、名鑑に出て、2回目のチームメイトに選んで最後まで遊べた（2回目の結果に ' + first.id + '）',
      );
    },
    { screen: 'title' },
  );
})();
