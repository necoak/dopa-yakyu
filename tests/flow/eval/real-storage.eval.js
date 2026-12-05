// 本物の localStorage（クエリなしで開いたときの経路）の通し確認。shot.mjs の自己テストはテスト用のキーとメモリの入れ物を使うので、
// ui.start() の「ふつうに開く」経路（本物のキー dopadama.v1 を読む・書く）はこれで確かめる。
//   node tools/shot.mjs title --no-presets --sizes 390x844 --eval tests/flow/eval/real-storage.eval.js
// ページを開いたあと history.replaceState でクエリを消し、ui.start() を呼び直して「開き直し」にする。終わったら localStorage を空にする。
// 確かめること：初回→1回目を遊ぶ→保存→開き直し→名鑑に残る→チームメイトに選んで2回目→名鑑で削除→壊れたデータ・版違いは上書きしない→一部不正は知らせる
(async () => {
  const ui = Dopa.ui, K = Dopa.config.save.storageKey, out = [], bad = [];
  const reopen = (q) => { history.replaceState(null, '', location.pathname + (q || '')); ui.start(); };
  try {
    localStorage.clear();
    // 1. クエリなしで開く（初回）
    reopen('');
    if (ui.saveStatus.mode !== 'local' || ui.players().length !== 0) bad.push('初回 mode=' + ui.saveStatus.mode);
    let p = ui.selftestPlay({ name: 'じつき1' });
    if (!p.ok) bad.push('1回目 ' + p.error);
    const id1 = ui.game.state.result.id;
    let parsed = Dopa.save.parse(localStorage.getItem(K));
    if (!parsed.ok || parsed.store.players.length !== 1 || parsed.store.players[0].id !== id1) bad.push('本物のキーに1人書かれていない');
    out.push('初回→1回目を遊ぶ→本物のキー ' + K + ' に1人（' + (localStorage.getItem(K) || '').length + '文字）');
    // 2. 開き直し（リロード相当）
    reopen('');
    if (!ui.hasPlayer(id1)) bad.push('開き直すと名鑑にいない');
    p = ui.selftestPlay({ name: 'じつき2', pickTeammates: (r) => { r.querySelector('[data-player="' + id1 + '"]').click(); } });
    if (!p.ok) bad.push('2回目 ' + p.error);
    const r2 = ui.game.state.result;
    if (!(r2.teammates || []).some((t) => t.id === id1)) bad.push('2回目のチームメイトに1回目がいない');
    parsed = Dopa.save.parse(localStorage.getItem(K));
    if (parsed.store.players.length !== 2) bad.push('2人になっていない');
    out.push('開き直し→名鑑に残る→チームメイトに選んで最後まで→2人');
    // 3. 名鑑から削除して保存
    reopen('');
    ui.selftestPlay({ name: 'x' }); // 3人目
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
    p = ui.selftestPlay({ name: 'こわれ' });
    if (!p.ok) bad.push('壊れたデータでの遊び ' + p.error);
    if (localStorage.getItem(K) !== broken) bad.push('壊れたデータが上書きされた');
    out.push('壊れたデータ→最後まで遊べ、元の文字列のまま');
    // 5. 版違い
    const newer = JSON.stringify({ v: Dopa.config.save.storeVersion + 1, players: [], extra: 'keep' });
    localStorage.setItem(K, newer);
    reopen('');
    p = ui.selftestPlay({ name: 'しんばん' });
    if (!p.ok || localStorage.getItem(K) !== newer || ui.saveStatus.reason !== 'version') bad.push('版違いの扱い');
    out.push('版違い→最後まで遊べ、元のまま');
    // 6. 一部の選手が読めない
    const good = Dopa.fixtures.samplePlayers(3, 2);
    localStorage.setItem(K, Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: [good[0], { v: 1, id: 'bad' }, good[1]] }));
    reopen('');
    out.push('一部不正: mode=' + ui.saveStatus.mode + ' dropped=' + ui.saveStatus.dropped + ' 人数=' + ui.players().length + ' 知らせ=' + (ui.saveNote() ? 'あり' : 'なし'));
    if (ui.saveStatus.dropped !== 1 || ui.players().length !== 2) bad.push('一部不正の数');
    const rawBefore = localStorage.getItem(K);
    ui.selftestPlay({ name: 'ぶぶん' });
    const after = Dopa.save.parse(localStorage.getItem(K));
    out.push('一部不正のあと1回遊ぶと保存データは ' + after.store.players.length + '人（bad が消える。bak キー: ' + (localStorage.getItem('dopadama.v1.bak') ? 'あり' : 'なし') + '）');
  } catch (e) {
    bad.push('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) {}
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG: ' + bad.join(' / ') : '') };
})()
