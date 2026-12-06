// 保存の自己テスト（T-302、T-303、T-301 の残り、T-309）。?screen=title&selftest のときだけ動く。
// 本物の localStorage の dopadama.v1（と控えの dopadama.v1.bak）は読み書きしない：往復と控えの確認は
// テスト用のキー（storageKey + SELFTEST_SUFFIX と、その .bak）を使い、終わったら消す。
// ほかの項目はメモリの上の入れ物（ui.memoryStorage）を使う。localStorage の getItem/removeItem も例外を受け止める。
// どの項目も、終わったら ui.game・ui.store・書き込み先・保存の状態を元に戻し、タイトルを描き直す。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var click = ui.selftestClick;

  var SELFTEST_SUFFIX = '.selftest';
  // 前からある控えに今回の分が入っていないときの知らせ（storage.js の saveProblems。T-406）
  var OLD_BACKUP_TEXT = '今回読めなかった分は控えにありません';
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

  // storage の k を読む。読めなければ '(読めない)'（getItem が例外の環境でも自己テストを止めない）
  function read(storage, k) {
    try {
      return storage.getItem(k);
    } catch (e) {
      return '(読めない)';
    }
  }

  // storage の k を消す。消せなければ bad に書く
  function remove(storage, k, bad) {
    try {
      storage.removeItem(k);
    } catch (e) {
      bad.push(k + ' を消せない');
    }
  }

  // 本物の dopadama.v1 と控え（.bak）を読む（読めなければ '(読めない)'）。自己テストの前後で変わっていないことを確かめる
  function realValue() {
    var s = ui.browserStorage();
    if (!s) return '(読めない)';
    return JSON.stringify([read(s, key()), read(s, ui.backupKeyOf(key()))]);
  }

  // 往復の手順：storage のテスト用のキー（testKey）だけを使って、書いて読み直すと同じ、削除も残る。
  // 途中の誤りは bad に足す。終わったらテスト用のキーを消す
  function roundTrip(storage, testKey, players, label, bad) {
    try {
      remove(storage, testKey, bad);
      var st = ui.openStore(storage, testKey);
      if (st.mode !== 'local' || ui.players().length !== 0) bad.push(label + '空のキーを開いて mode=' + st.mode + '、' + ui.players().length + '人');
      players.forEach(function (p) {
        var r = ui.addPlayer(p);
        if (!r || !r.persisted) bad.push(label + p.name + ' を書けなかった');
      });
      if (read(storage, testKey) !== Dopa.save.serialize(ui.store)) bad.push(label + '書いた文字列が serialize と違う');
      st = ui.openStore(storage, testKey);
      if (st.mode !== 'local' || st.reason || st.dropped) bad.push(label + '読み直して mode=' + st.mode + ' reason=' + st.reason + ' dropped=' + st.dropped);
      if (!same(ui.players(), players)) bad.push(label + '読み直した選手が書いたものと違う（' + ui.players().length + '人）');
      ui.removePlayer(players[1].id);
      ui.openStore(storage, testKey);
      var ids = ui.players().map(function (p) { return p.id; });
      if (!same(ids, [players[0].id, players[2].id])) bad.push(label + '削除のあと読み直すと ' + ids.join(','));
    } catch (e) {
      bad.push(label + '例外 ' + ((e && e.message) || e));
    } finally {
      remove(storage, testKey, bad);
    }
  }

  // (1) 保存と読み込みの往復：テスト用のキーに書いて読み直すと同じ。削除も残る。
  // 本物の localStorage のほかに、本物のキーにデータが入っている見本の入れ物でも回し、本物のキーを汚さないことを確かめる
  ui.registerSelfTest(
    '保存と読み込みの往復',
    function (ctx) {
      var testKey = key() + SELFTEST_SUFFIX;
      var before = realValue();
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var players = Dopa.fixtures.samplePlayers(seedOf(ctx), ROUND_TRIP_PLAYERS);
      try {
        // 見本の入れ物：本物のキー（と控え）に空でないデータがある
        var realText = Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: Dopa.fixtures.samplePlayers(seedOf(ctx) + 100, 2) });
        var init = {};
        init[key()] = realText;
        init[ui.backupKeyOf(key())] = 'ひかえ';
        var mem = ui.memoryStorage(init);
        roundTrip(mem, testKey, players, '見本の入れ物：', bad);
        if (mem.raw(key()) !== realText || mem.raw(ui.backupKeyOf(key())) !== 'ひかえ') bad.push('見本の入れ物：本物のキーにあったデータが変わった');
        if (!same(mem.keys(), [key(), ui.backupKeyOf(key())].sort())) bad.push('見本の入れ物：キーが ' + mem.keys().join(','));
        notes.push('本物のキーにデータがある見本の入れ物');

        var storage = ui.browserStorage();
        if (storage) {
          roundTrip(storage, testKey, players, 'localStorage：', bad);
          notes.push('localStorage');
        } else {
          notes.push('localStorage は使えない（この環境では見本の入れ物だけ）');
        }
      } finally {
        restore(saved, ctx);
      }
      if (realValue() !== before) bad.push('本物の ' + key() + ' か控えが変わった');
      return result(bad, ROUND_TRIP_PLAYERS + '人を書いて読み直すと同じ。削除も残る（' + notes.join('・') + '。テスト用のキーだけを使い、本物の ' + key() + ' は変わらない）');
    },
    { screen: 'title' },
  );

  // 読めなかった選手がいるときの控え（D-039）の手順。storage の k に読めない選手を2人含むデータを入れて始める。
  // 最初の保存の前に元の文字列が k.bak に入り、2回目以降の保存・開き直しでは控えが変わらない
  function backupCase(storage, k, players, label, bad) {
    var bak = ui.backupKeyOf(k);
    var ver = Dopa.config.save.storeVersion;
    var raw = Dopa.save.serialize({ v: ver, players: [players[0], { v: 1, id: 'broken' }, players[0]] });
    try {
      remove(storage, bak, bad);
      storage.setItem(k, raw);
      var st = ui.openStore(storage, k);
      if (st.mode !== 'local' || st.dropped !== 2 || st.backup !== 'pending') bad.push(label + '開いて mode=' + st.mode + ' dropped=' + st.dropped + ' backup=' + st.backup);
      if (read(storage, bak) !== null) bad.push(label + '保存の前に控えができた');
      var note = ui.saveNote();
      if (!note || note.textContent.indexOf('次の保存で控えに残します') < 0) bad.push(label + '保存の前の知らせ：' + (note ? note.textContent : 'なし'));

      var r = ui.addPlayer(players[1]);
      if (!r || !r.persisted) bad.push(label + '1回目の保存ができない');
      if (read(storage, bak) !== raw) bad.push(label + '控えが元の文字列と違う');
      if (read(storage, k) !== Dopa.save.serialize(ui.store)) bad.push(label + '1回目の保存が書かれていない');
      note = ui.saveNote();
      if (!note || note.textContent.indexOf('控えに残しています') < 0) bad.push(label + '保存のあとの知らせ：' + (note ? note.textContent : 'なし'));
      if (ui.saveStatus.backupOld || note.textContent.indexOf(OLD_BACKUP_TEXT) >= 0) bad.push(label + '今回書いた控えを「以前の控え」と言った');

      ui.addPlayer(players[2]);
      ui.removePlayer(players[0].id);
      if (read(storage, bak) !== raw) bad.push(label + '2回目の保存で控えが変わった');

      // 控えがあるところへ、また読めない選手を含むデータ：控えは最初のまま（上書きしない）
      var raw2 = Dopa.save.serialize({ v: ver, players: [players[1], { v: 1, id: 'broken2' }] });
      storage.setItem(k, raw2);
      st = ui.openStore(storage, k);
      if (st.dropped !== 1 || st.backup !== 'done') bad.push(label + '控えがあるとき開いて dropped=' + st.dropped + ' backup=' + st.backup);
      // 前からある控えには今回読めなかった分が入っていない。知らせはそう言う（T-406）
      note = ui.saveNote();
      if (!st.backupOld || !note || note.textContent.indexOf(OLD_BACKUP_TEXT) < 0) bad.push(label + '前からある控えの知らせ：' + (note ? note.textContent : 'なし'));
      ui.addPlayer(players[0]);
      if (read(storage, bak) !== raw) bad.push(label + '控えがあるのに上書きした');
      if (!ui.saveStatus.backupOld) bad.push(label + '保存のあと「以前の控え」の印が消えた');

      // 控えが今回の元の文字列と同じ（控えは書けたが本体を書けなかった次の起動）：以前の控えとは言わない
      storage.setItem(k, raw);
      storage.setItem(bak, raw);
      st = ui.openStore(storage, k);
      if (st.backup !== 'done' || st.backupOld) bad.push(label + '同じ中身の控えで backup=' + st.backup + ' backupOld=' + st.backupOld);

      // 読めない選手がいなければ控えを作らない
      remove(storage, bak, bad);
      storage.setItem(k, Dopa.save.serialize({ v: ver, players: [players[0]] }));
      st = ui.openStore(storage, k);
      ui.addPlayer(players[1]);
      if (st.backup !== null || read(storage, bak) !== null) bad.push(label + '読めない選手がいないのに控えを作った');
    } catch (e) {
      bad.push(label + '例外 ' + ((e && e.message) || e));
    } finally {
      remove(storage, k, bad);
      remove(storage, bak, bad);
    }
  }

  // (1b) D-039：読めなかった選手がいるとき、最初に上書きする前に元の文字列を .bak に1回だけ控える。
  // 控えを書けなければ上書きしない（データを失わない側）
  ui.registerSelfTest(
    '読めなかった選手を控える',
    function (ctx) {
      var testKey = key() + SELFTEST_SUFFIX;
      var before = realValue();
      var saved = snapshot();
      var bad = [];
      var notes = [];
      var players = Dopa.fixtures.samplePlayers(seedOf(ctx), 3);
      try {
        backupCase(ui.memoryStorage(), key(), players, '見本の入れ物：', bad);
        notes.push('見本の入れ物');
        var storage = ui.browserStorage();
        if (storage) {
          backupCase(storage, testKey, players, 'localStorage（テスト用のキー）：', bad);
          notes.push('localStorage のテスト用のキー');
        }

        // 控えを書けない（.bak への setItem だけ例外）：上書きせず、知らせる。元のデータはそのまま
        var raw = Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: [players[0], { v: 1, id: 'broken' }] });
        var failing = storageWith(raw, { failSetKey: ui.backupKeyOf(key()) });
        ui.openStore(failing, key());
        var r = ui.addPlayer(players[1]);
        if (!r || r.persisted) bad.push('控えを書けないのに保存できた扱い');
        if (failing.raw(key()) !== raw) bad.push('控えを書けないのに元のデータを上書きした');
        if (!ui.saveStatus.backupFailed || ui.isPersisted()) bad.push('控えを書けないときの状態 backupFailed=' + ui.saveStatus.backupFailed);
        var note = ui.saveNote();
        if (!note || note.getAttribute('data-save-note').indexOf('memory') < 0 || note.textContent.indexOf('控えを残せない') < 0) bad.push('控えを書けないときの知らせ：' + (note ? note.textContent : 'なし'));
        if (!ui.hasPlayer(players[1].id)) bad.push('控えを書けないとき、メモリの名鑑に入っていない');
      } finally {
        restore(saved, ctx);
      }
      if (realValue() !== before) bad.push('本物の ' + key() + ' か控えが変わった');
      return result(bad, notes.join('・') + 'で、最初の保存の前に元の文字列を .bak に控え、2回目の保存・開き直しでは変わらない。控えを書けなければ上書きせず知らせる');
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
          var play = ui.selftestPlay({ name: 'ほぞんなし', join: true });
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
        var play = ui.selftestPlay({ name: 'いちねんめ', pickTeammates: function () {}, join: true });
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
          join: true,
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
  // (5) D-043：確認用の ?seed=N の URL では localStorage を読みも書きもしない。結果カードは「保存しました」と言わない
  ui.registerSelfTest(
    '確認用の URL では保存しない',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var before = realValue();
      var cases = [
        ['', true],
        ['?seed=5', false],
        ['?seed=-3&x=1', false],
        ['?screen=title', false],
        ['?preset=a', false],
        ['?selftest', false],
        ['?sim=10', false],
        ['?x=1', true],
      ];
      cases.forEach(function (c) {
        if (ui.usesBrowserStorage(c[0]) !== c[1]) bad.push('usesBrowserStorage(' + (c[0] || '空') + ') が ' + !c[1]);
      });
      if (!ui.isSeedOnly('?seed=5') || ui.isSeedOnly('?screen=title&seed=5') || ui.isSeedOnly('')) bad.push('isSeedOnly の判定');
      try {
        ui.setPlayers([]);
        ui.closeStore('seed');
        if (ui.isPersisted()) bad.push('?seed だけで開いたのに isPersisted が true');
        if (ui.saveProblems().length) bad.push('?seed だけで開いたのに保存の知らせが出る');
        var play = ui.selftestPlay({ name: 'かくにん', join: true });
        if (!play.ok) bad.push('遊べない：' + play.error);
        else {
          var sec = document.querySelector('#app section.result');
          var sub = sec && sec.querySelector('.head__sub');
          var text = sub ? sub.textContent : '';
          if (!sec || sec.getAttribute('data-saved') !== '0') bad.push('結果カードが保存済みになっている');
          if (text.indexOf('保存しません') < 0) bad.push('結果カードの文：' + (text || 'なし'));
          if (!ui.hasPlayer(ui.game.state.result.id)) bad.push('この回の名鑑（メモリ）に入っていない');
        }
      } finally {
        restore(saved, ctx);
      }
      if (realValue() !== before) bad.push('本物の保存データが変わった');
      return result(bad, cases.length + '通りの URL を判定し、?seed だけの状態で1プレイ遊んで結果カードは「保存しません」、本物の保存データは不変');
    },
    { screen: 'title' },
  );
})();
