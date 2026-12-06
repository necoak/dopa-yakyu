// 本物の localStorage（クエリなしで開いたときの経路）の通し確認。shot.mjs の自己テストはテスト用のキーとメモリの入れ物を使うので、
// ui.start() の「ふつうに開く」経路（本物のキー dopadama.v1 を読む・書く）はこれで確かめる。
//   node tools/shot.mjs title --no-presets --sizes 390x844 --eval tests/flow/eval/real-storage.eval.js
// ページを開いたあと history.replaceState でクエリを消し、ui.start() を呼び直して「開き直し」にする。終わったら localStorage を空にする。
// 確かめること：初回→1回目を遊ぶ→保存→開き直し→名鑑に残る→チームメイトに選んで2回目→名鑑で削除→壊れたデータ・版違いは上書きしない→一部不正は知らせ、最初の保存の前に .bak へ控える（D-039。控え済み・控え失敗・本体失敗・名鑑の削除・控え不要）→localStorage が使えない→確認用の ?seed=N は読み書きしない（D-043）
(async () => {
  const ui = Dopa.ui, K = Dopa.config.save.storageKey, out = [], bad = [];
  const reopen = (q) => { history.replaceState(null, '', location.pathname + (q || '')); ui.start(); };
  try {
    localStorage.clear();
    // 1. クエリなしで開く（初回）
    reopen('');
    if (ui.saveStatus.mode !== 'local' || ui.players().length !== 0) bad.push('初回 mode=' + ui.saveStatus.mode);
    let p = ui.selftestPlay({ join: true, name: 'じつき1' });
    if (!p.ok) bad.push('1回目 ' + p.error);
    const id1 = ui.game.state.result.id;
    let parsed = Dopa.save.parse(localStorage.getItem(K));
    if (!parsed.ok || parsed.store.players.length !== 1 || parsed.store.players[0].id !== id1) bad.push('本物のキーに1人書かれていない');
    out.push('初回→1回目を遊ぶ→本物のキー ' + K + ' に1人（' + (localStorage.getItem(K) || '').length + '文字）');
    // 2. 開き直し（リロード相当）
    reopen('');
    if (!ui.hasPlayer(id1)) bad.push('開き直すと名鑑にいない');
    p = ui.selftestPlay({ join: true, name: 'じつき2', pickTeammates: (r) => { r.querySelector('[data-player="' + id1 + '"]').click(); } });
    if (!p.ok) bad.push('2回目 ' + p.error);
    const r2 = ui.game.state.result;
    if (!(r2.teammates || []).some((t) => t.id === id1)) bad.push('2回目のチームメイトに1回目がいない');
    parsed = Dopa.save.parse(localStorage.getItem(K));
    if (parsed.store.players.length !== 2) bad.push('2人になっていない');
    out.push('開き直し→名鑑に残る→チームメイトに選んで最後まで→2人');
    // 3. 名鑑から削除して保存
    reopen('');
    ui.selftestPlay({ join: true, name: 'x' }); // 3人目
    reopen('');
    document.querySelector('[data-action="roster"]').click();
    const before = ui.players().length;
    const target = ui.players()[0].id;
    const del = document.querySelector('#app [data-player="' + target + '"] [data-action="delete"]');
    if (!del) bad.push('名鑑に削除ボタンがない');
    else {
      del.click(); // 1回目は確認
      document.querySelector('#app [data-player="' + target + '"] [data-action="delete"]').click(); // 2回目で削除
      const left = Dopa.save.parse(localStorage.getItem(K)).store.players.map((x) => x.id);
      if (left.length !== before - 1 || left.includes(target)) bad.push('名鑑で削除しても保存に反映されない');
      reopen('');
      if (ui.hasPlayer(target)) bad.push('開き直すと削除した選手が戻る');
      out.push('名鑑で削除（2回押し）→保存に反映、開き直しても戻らない（' + before + '人→' + ui.players().length + '人）');
    }
    // 4. 壊れたデータ
    const broken = '{"v":1,"players":[';
    localStorage.setItem(K, broken);
    reopen('');
    if (ui.saveStatus.reason !== 'json') bad.push('壊れたデータ reason=' + ui.saveStatus.reason);
    p = ui.selftestPlay({ join: true, name: 'こわれ' });
    if (!p.ok) bad.push('壊れたデータでの遊び ' + p.error);
    if (localStorage.getItem(K) !== broken) bad.push('壊れたデータが上書きされた');
    out.push('壊れたデータ→最後まで遊べ、元の文字列のまま');
    // 5. 版違い
    const newer = JSON.stringify({ v: Dopa.config.save.storeVersion + 1, players: [], extra: 'keep' });
    localStorage.setItem(K, newer);
    reopen('');
    p = ui.selftestPlay({ join: true, name: 'しんばん' });
    if (!p.ok || localStorage.getItem(K) !== newer || ui.saveStatus.reason !== 'version') bad.push('版違いの扱い');
    out.push('版違い→最後まで遊べ、元のまま');
    // 6. 一部の選手が読めない（D-039：最初の保存の前に元の文字列を .bak に1回だけ控える）
    const BAK = ui.backupKeyOf(K);
    const good = Dopa.fixtures.samplePlayers(3, 2);
    const mk = (extra) => Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: [good[0], { v: 1, id: 'bad' }, good[1]] }) + (extra || '');
    const goodIds = [good[0].id, good[1].id];
    const noteText = () => { const n = ui.saveNote(); return n ? n.textContent : ''; };
    const setItemPatch = (failKeys) => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (failKeys.indexOf(k) >= 0) throw new Error('容量超え（確認用）'); return orig.call(this, k, v); };
      return () => { Storage.prototype.setItem = orig; };
    };
    // 6a. 控えなし → 開いて知らせ → 1回遊ぶ → .bak が元の文字列、本体は読めた2人＋新しい1人
    localStorage.clear();
    const raw6 = mk();
    localStorage.setItem(K, raw6);
    reopen('');
    out.push('一部不正: mode=' + ui.saveStatus.mode + ' dropped=' + ui.saveStatus.dropped + ' backup=' + ui.saveStatus.backup + ' 人数=' + ui.players().length);
    if (ui.saveStatus.dropped !== 1 || ui.players().length !== 2) bad.push('一部不正の数');
    if (ui.saveStatus.backup !== 'pending') bad.push('開いた直後の backup=' + ui.saveStatus.backup);
    if (!/次の保存で控えに残します/.test(noteText())) bad.push('開いた直後の知らせ「' + noteText() + '」');
    if (localStorage.getItem(BAK) !== null) bad.push('開いただけで .bak が書かれた');
    if (localStorage.getItem(K) !== raw6) bad.push('開いただけで本体が変わった');
    p = ui.selftestPlay({ join: true, name: 'ぶぶん' });
    if (!p.ok) bad.push('一部不正のあとの遊び ' + p.error);
    const newId = ui.game.state.result.id;
    if (localStorage.getItem(BAK) !== raw6) bad.push('.bak が元の文字列と同じでない');
    parsed = Dopa.save.parse(localStorage.getItem(K));
    const ids6 = parsed.store.players.map((x) => x.id).sort();
    if (!parsed.ok || parsed.dropped !== 0 || !ids6.includes(goodIds[0]) || !ids6.includes(goodIds[1]) || !ids6.includes(newId) || ids6.length !== 3) bad.push('本体が読めた2人と新しい1人でない ' + ids6.join(','));
    if (ui.saveStatus.backup !== 'done' || ui.saveStatus.backupFailed || ui.saveStatus.writeFailed) bad.push('保存後の状態 ' + JSON.stringify(ui.saveStatus));
    out.push('一部不正→1回遊ぶ→.bak は元の文字列と同じ（' + (localStorage.getItem(BAK) || '').length + '文字）、本体は ' + ids6.length + '人（読めた2人＋新しい1人）');
    // 6b. もう1回遊ぶ・開き直しても .bak は変わらない
    ui.selftestPlay({ join: true, name: 'ぶぶん2' });
    reopen('');
    if (localStorage.getItem(BAK) !== raw6) bad.push('2回目以降の保存で .bak が変わった');
    if (ui.saveStatus.dropped !== 0 || ui.saveStatus.backup !== null || ui.saveProblems().length !== 0) bad.push('控えを書いたあとの再起動でも知らせが残る ' + JSON.stringify(ui.saveStatus));
    out.push('2回目の保存と開き直しで .bak は不変、知らせは消える');
    // 6c. すでに .bak がある（別の内容）→ 上書きしない。本体は更新される。
    //     前からある控えは今回読めなかった分を含まないので、backupOld と「今回読めなかった分は控えにありません」で知らせる（T-406）
    localStorage.clear();
    localStorage.setItem(BAK, 'むかしの控え');
    localStorage.setItem(K, raw6);
    reopen('');
    if (ui.saveStatus.backup !== 'done') bad.push('控えがあるのに backup=' + ui.saveStatus.backup);
    if (ui.saveStatus.backupOld !== true) bad.push('前からある別の控えなのに backupOld=' + ui.saveStatus.backupOld);
    if (!/以前のデータは控えに残しています。今回読めなかった分は控えにありません/.test(noteText())) bad.push('前からある控えの知らせ「' + noteText() + '」');
    ui.selftestPlay({ join: true, name: 'ぶぶん3' });
    if (localStorage.getItem(BAK) !== 'むかしの控え') bad.push('すでにある .bak を上書きした');
    if (Dopa.save.parse(localStorage.getItem(K)).store.players.length !== 3) bad.push('控えがあるとき本体が更新されない');
    out.push('すでに .bak があれば上書きしない（本体は更新される）。前からある別の控えは backupOld=true と「今回読めなかった分は控えにありません」');
    // 6c2. .bak が今回の元の文字列と同じ（前回開いただけで控えた後、保存せずに開き直した）→ backupOld は false、「以前の」とは言わない
    localStorage.clear();
    localStorage.setItem(BAK, raw6);
    localStorage.setItem(K, raw6);
    reopen('');
    if (ui.saveStatus.backup !== 'done' || ui.saveStatus.backupOld !== false) bad.push('控えが元と同じ backupOld=' + ui.saveStatus.backupOld);
    if (!/データは控えに残しています/.test(noteText()) || /以前|控えにありません/.test(noteText())) bad.push('控えが元と同じときの知らせ「' + noteText() + '」');
    out.push('.bak が元の文字列と同じなら backupOld=false、「データは控えに残しています」のまま');
    // 6d. 控えを書けない（.bak だけ setItem が例外）→ 本体を上書きしない。遊びは止まらない。知らせる。直ったら次の保存で控えて保存
    localStorage.clear();
    localStorage.setItem(K, raw6);
    reopen('');
    let restore = setItemPatch([BAK]);
    try {
      p = ui.selftestPlay({ join: true, name: 'ひかえなし' });
      if (!p.ok) bad.push('控えを書けないとき遊べない ' + p.error);
      if (localStorage.getItem(K) !== raw6) bad.push('控えを書けないのに本体を上書きした');
      if (localStorage.getItem(BAK) !== null) bad.push('控えを書けないはずが .bak がある');
      if (!ui.saveStatus.backupFailed || !ui.saveStatus.writeFailed) bad.push('控え失敗の状態 ' + JSON.stringify(ui.saveStatus));
      if (ui.isPersisted()) bad.push('控え失敗なのに「保存済み」扱い');
      if (!/控えを残せない/.test(noteText())) bad.push('控え失敗の知らせ「' + noteText() + '」');
      if (!ui.hasPlayer(ui.game.state.result.id)) bad.push('控え失敗でもメモリの名鑑には入る');
    } finally { restore(); }
    const keptId = ui.game.state.result.id;
    p = ui.selftestPlay({ join: true, name: 'ひかえなおり' });
    if (localStorage.getItem(BAK) !== raw6) bad.push('直ったあとの .bak が元の文字列でない');
    parsed = Dopa.save.parse(localStorage.getItem(K));
    if (!parsed.ok || !parsed.store.players.some((x) => x.id === keptId)) bad.push('直ったあとの保存にメモリの選手が入っていない');
    out.push('.bak だけ書けない→本体は元のまま・遊べる・知らせあり→直ると .bak を書いて本体を更新（メモリにいた選手も入る）');
    // 6e. 本体の書き込みだけ失敗 → .bak は書かれ、本体は元のまま
    localStorage.clear();
    localStorage.setItem(K, raw6);
    reopen('');
    restore = setItemPatch([K]);
    try {
      ui.selftestPlay({ join: true, name: 'ほんたいしっぱい' });
      if (localStorage.getItem(K) !== raw6) bad.push('本体の書き込み失敗のはずが変わった');
      if (localStorage.getItem(BAK) !== raw6) bad.push('本体失敗でも .bak は元の文字列になる');
      if (!ui.saveStatus.writeFailed || ui.saveStatus.backupFailed) bad.push('本体失敗の状態 ' + JSON.stringify(ui.saveStatus));
    } finally { restore(); }
    out.push('本体の書き込みだけ失敗→.bak は元の文字列、本体は元のまま');
    // 6f. 名鑑で削除しても、最初の保存の前に控える
    localStorage.clear();
    localStorage.setItem(K, raw6);
    reopen('');
    document.querySelector('[data-action="roster"]').click();
    const tid = goodIds[0];
    const dbtn = () => document.querySelector('#app [data-player="' + tid + '"] [data-action="delete"]');
    if (!dbtn()) bad.push('名鑑に読めた選手の削除ボタンがない');
    else {
      dbtn().click();
      dbtn().click();
      if (localStorage.getItem(BAK) !== raw6) bad.push('名鑑の削除でも .bak は元の文字列になる');
      const left = Dopa.save.parse(localStorage.getItem(K));
      if (left.store.players.length !== 1 || left.dropped !== 0) bad.push('名鑑の削除後の保存 ' + left.store.players.length);
    }
    out.push('名鑑で削除（保存の最初）でも .bak に元の文字列');
    // 6g. 読めなかった選手がいないときは .bak を作らない
    localStorage.clear();
    localStorage.setItem(K, Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: good }));
    reopen('');
    ui.selftestPlay({ join: true, name: 'せいじょう' });
    if (localStorage.getItem(BAK) !== null) bad.push('読めなかった選手がいないのに .bak ができた');
    localStorage.clear();
    reopen('');
    ui.selftestPlay({ join: true, name: 'はじめて' });
    if (localStorage.getItem(BAK) !== null) bad.push('初回に .bak ができた');
    out.push('読めなかった選手がない・初回は .bak を作らない');
    // 6h. 壊れた・版違いは .bak も書かない（元のデータをそのまま残す）
    localStorage.clear();
    localStorage.setItem(K, '{"v":1,"players":[');
    reopen('');
    ui.selftestPlay({ join: true, name: 'こわれ2' });
    if (localStorage.getItem(BAK) !== null || localStorage.getItem(K) !== '{"v":1,"players":[') bad.push('壊れたデータで .bak が書かれた／本体が変わった');
    out.push('壊れたデータは .bak も本体も触らない');
    // 8. 確認用の ?seed=N（D-043）：本物の localStorage を読みも書きもしない。保存の状態は 'off'・reason 'seed'。結果カードは「保存しません」
    {
      const BAK8 = ui.backupKeyOf(K);
      const stored = Dopa.fixtures.samplePlayers(77, 2);
      const storedIds = stored.map((x) => x.id);
      const raw8 = Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: stored });
      const calls = [];
      const proto = Storage.prototype, orig = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem };
      const watch = () => ['getItem', 'setItem', 'removeItem'].forEach((m) => { proto[m] = function (k) { if (k === K || k === BAK8) calls.push(m + ':' + k); return orig[m].apply(this, arguments); }; });
      const unwatch = () => Object.assign(proto, orig);
      const snap = () => localStorage.getItem(K) + '|' + localStorage.getItem(BAK8);
      const cases = [['?seed=5', raw8, null], ['?seed=5', raw6, null], ['?seed=0', raw8, 'むかしの控え'], ['?seed=abc', raw8, null], ['?seed', raw8, null]];
      for (const [q, body, bak] of cases) {
        localStorage.clear();
        localStorage.setItem(K, body);
        if (bak !== null) localStorage.setItem(BAK8, bak);
        const before = snap();
        calls.length = 0;
        watch();
        try {
          reopen(q);
          const st = ui.saveStatus;
          if (st.mode !== 'off' || st.reason !== 'seed') bad.push(q + ' の保存の状態 ' + st.mode + '/' + st.reason);
          if (ui.isPersisted()) bad.push(q + ' で isPersisted が true');
          if (ui.saveProblems().length !== 0) bad.push(q + ' で保存の知らせが出る ' + JSON.stringify(ui.saveProblems()));
          if (ui.players().some((x) => storedIds.includes(x.id))) bad.push(q + ' で本物の保存の選手を読んでいる');
          const p8 = ui.selftestPlay({ join: true, name: 'かくにんよう' });
          if (!p8.ok) bad.push(q + ' で遊べない ' + p8.error);
          const rid = ui.game.state.result && ui.game.state.result.id;
          const card = document.querySelector('#app .result');
          const sub = (document.querySelector('#app .head__sub') || {}).textContent || '';
          if (!card || card.getAttribute('data-saved') !== '0') bad.push(q + ' の結果カード data-saved=' + (card && card.getAttribute('data-saved')));
          if (!/名鑑に入れました（確認用の URL なので保存しません）/.test(sub)) bad.push(q + ' の結果カードの文言「' + sub + '」');
          if (/保存しました/.test(sub)) bad.push(q + ' の結果カードが「保存しました」と言う');
          if (!rid || !ui.hasPlayer(rid)) bad.push(q + ' でメモリの名鑑に入らない');
          // 名鑑を開いて、いまの選手を消しても保存に触れない
          document.querySelector('[data-action="roster"]') || ui.show('title');
          ui.show('title');
          document.querySelector('[data-action="roster"]').click();
          const d = () => document.querySelector('#app [data-player="' + rid + '"] [data-action="delete"]');
          if (d()) { d().click(); d().click(); }
        } finally {
          unwatch();
        }
        if (calls.length) bad.push(q + ' で localStorage に触れた ' + calls.slice(0, 4).join(','));
        if (snap() !== before) bad.push(q + ' で保存が変わった');
      }
      out.push('?seed=…（5・0・abc・値なし。控えあり・一部不正も）：Storage の getItem/setItem/removeItem が本物のキーに0回、本体と .bak は不変、mode=off reason=seed、結果カードは「確認用の URL なので保存しません」data-saved=0、名鑑の削除でも保存に触れない');
      // そのあとクエリなしで開けば、保存は今までどおり読み書きされる
      localStorage.clear();
      localStorage.setItem(K, raw8);
      reopen('?seed=5');
      ui.selftestPlay({ join: true, name: 'a' });
      reopen('');
      if (ui.saveStatus.mode !== 'local' || !storedIds.every((id) => ui.hasPlayer(id)) || ui.players().length !== 2) bad.push('?seed のあとクエリなしで保存を読めない ' + ui.saveStatus.mode + '/' + ui.players().length);
      ui.selftestPlay({ join: true, name: 'b' });
      const after = Dopa.save.parse(localStorage.getItem(K));
      if (!after.ok || after.store.players.length !== 3 || !storedIds.every((id) => after.store.players.some((x) => x.id === id))) bad.push('?seed のあとクエリなしで保存できない');
      out.push('?seed のあとクエリなしで開く→保存の2人を読み、1回遊ぶと3人に（今までどおり）');
      // ?seed と ?screen の組み合わせも保存しない（見本の経路）
      reopen('?screen=title&seed=3');
      if (ui.saveStatus.mode !== 'off' || ui.saveStatus.reason === 'seed') bad.push('?screen=…&seed の状態 ' + ui.saveStatus.mode + '/' + ui.saveStatus.reason);
      out.push('?screen=title&seed=3 は mode=off（reason は seed ではない）');
    }
    // 7. localStorage が使えない（プロパティの参照で例外）→ メモリで遊べる
    localStorage.clear();
    let unavailable = 'skip';
    try {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError（確認用）'); } });
      reopen('');
      p = ui.selftestPlay({ join: true, name: 'つかえない' });
      unavailable = ui.saveStatus.reason + '/' + (p.ok ? '遊べた' : p.error) + '/知らせ=' + (noteText() ? 'あり' : 'なし');
      if (ui.saveStatus.reason !== 'unavailable' || !p.ok || !noteText()) bad.push('localStorage が使えないとき ' + unavailable);
    } finally {
      try { delete window.localStorage; } catch (e) {}
    }
    out.push('localStorage 参照で例外：' + unavailable);
  } catch (e) {
    bad.push('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) {}
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG: ' + bad.join(' / ') : '') };
})()
