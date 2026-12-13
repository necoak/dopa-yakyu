// M6 の保存データ（古い形）を M7 の画面で開いたときの確認（M7、T-703）。shot.mjs の --eval で動かす。
// 古い保存データ tests/flow/fixtures/m6-store.json（M6 のエンジンで実際に遊んで作った18人。大学・社会人の段の番号を持つ経歴を含む）を、
// globalThis.__M6_STORE（文字列）として先に差し込む。差し込みの手順（一時ファイルを作ってから動かす）：
//   node -e "const fs=require('fs');fs.writeFileSync(process.argv[1],'globalThis.__M6_STORE='+JSON.stringify(fs.readFileSync('tests/flow/fixtures/m6-store.json','utf8'))+';\n'+fs.readFileSync('tests/flow/eval/legacy-store-m6.eval.js','utf8'))" <一時>
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval <一時>
// 確かめること（D-063：保存データは段の番号だけで、形は変えない）：
//   1. 開いただけで知らせは出ない（dropped 0）。本体は書き換わらない。名鑑は18人
//   2. 全員の詳しい表示（結果カード）の経歴の行：大学・社会人の最高成績はリーグ戦の名前（企画書の表を書き写した値）。
//      「全国」「地方」「地区」が出ない。小学・中学は「地区大会」、高校は「地方大会」。画面のどこにも打球の名前が出ない
//   3. 経歴の年ごとの印（タイトル属性）も同じ名前
//   4. チームメイト選択に18人が並び、最後まで遊べる
(async () => {
  const ui = Dopa.ui;
  const K = Dopa.config.save.storageKey;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  const RAW = globalThis.__M6_STORE;
  if (typeof RAW !== 'string' || RAW.length < 1000) return { ok: false, text: 'NG: globalThis.__M6_STORE がない（ファイルの冒頭の手順で差し込む）' };
  const raw = JSON.parse(RAW).players;
  // 企画書の表（config を読まずに書き写した値）
  const LEAGUE = {
    university: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇'],
    workHigh: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
    workUniv: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
  };
  const CUP = {
    elementary: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
    junior: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
    high: ['地方大会で敗退', '地方大会ベスト8', '地方大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
  };
  const HITS = ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾'];
  const banCheck = (tag) => {
    const t = text(app());
    HITS.concat(['球団', '育成']).forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 「' + w + '」が画面に出ている'); });
  };
  const reopen = () => { history.replaceState(null, '', location.pathname); ui.start(); };
  try {
    localStorage.clear();
    localStorage.setItem(K, RAW);
    reopen();
    const s = ui.saveStatus;
    if (s.mode !== 'local' || s.dropped !== 0 || s.reason) err('保存の状態 ' + JSON.stringify(s));
    if (ui.players().length !== raw.length) err('名鑑の人数 ' + ui.players().length + '（期待 ' + raw.length + '）');
    if (localStorage.getItem(K) !== RAW) err('開いただけで本体が変わった');
    ui.show('title');
    if ($('[data-save-note]', app()) && text($('[data-save-note]', app()))) err('知らせが出ている「' + text($('[data-save-note]', app())) + '」');
    banCheck('タイトル');
    $('[data-action="roster"]').click();
    if (text($('.roster__count', app())) !== raw.length + '/' + Dopa.config.save.maxPlayers + '人') err('件数の表示 ' + text($('.roster__count', app())));
    banCheck('名鑑');
    if ($$('[data-player]', app()).length !== raw.length) err('名鑑のカードの数');
    out.push('開いた直後：mode=' + s.mode + ' dropped=' + s.dropped + ' 名鑑 ' + raw.length + '人（本体は未変更・知らせなし）');
    // 2・3. 全員の詳しい表示
    let leagueRows = 0;
    let cupRows = 0;
    let yearMarks = 0;
    for (const p of raw) {
      ui.show('roster');
      const open = $('[data-player="' + p.id + '"] [data-action="open"]', app());
      if (!open) { err(p.name + ' のカードがない'); continue; }
      open.click();
      const rows = $$('.career__row', app());
      if (rows.length !== p.career.length) err(p.name + ' の経歴の行 ' + rows.length + '（期待 ' + p.career.length + '）');
      p.career.forEach((c) => {
        const row = $('.career__row[data-stage="' + c.stage + '"]', app());
        if (!row) return err(p.name + ' の ' + c.stage + ' の行がない');
        const table = LEAGUE[c.stage] || CUP[c.stage];
        const want = table[c.bestTier];
        const tier = text($('.career__tier', row));
        if (tier !== want) err(p.name + ' ' + c.stage + ' の最高成績 「' + tier + '」（期待 「' + want + '」）');
        const league = !!LEAGUE[c.stage];
        if (league && /全国|地方|地区/.test(tier)) err(p.name + ' ' + c.stage + ' にリーグ戦なのに「' + tier + '」');
        // 年ごとの印（タイトル属性。「1年目：リーグ3位」など）
        $$('[title]', row).forEach((n) => {
          const t = n.getAttribute('title');
          const m = /^\d年目：(.+)$/.exec(t);
          if (!m) return;
          yearMarks++;
          if (league && /全国|地方|地区/.test(m[1])) err(p.name + ' ' + c.stage + ' の年の印 「' + t + '」');
          if (table.indexOf(m[1]) < 0 && m[1] !== '出場なし') err(p.name + ' ' + c.stage + ' の年の印が表にない名前 「' + t + '」');
        });
        if (league) leagueRows++; else cupRows++;
      });
      banCheck('詳しい表示 ' + p.name);
    }
    if (leagueRows < 10) err('大学・社会人の行を確かめた数が少ない ' + leagueRows);
    if (yearMarks < 20) err('年ごとの印を確かめた数が少ない ' + yearMarks);
    out.push('詳しい表示：全員 ' + raw.length + '人の経歴を確かめた（リーグ戦の行 ' + leagueRows + '、トーナメントの行 ' + cupRows + '、年の印 ' + yearMarks + '）。最高成績の名前は企画書の表どおり、リーグ戦に全国・地方・地区なし、打球の名前なし');
    // 4. チームメイト選択
    ui.show('title');
    $('[data-action="start"]').click();
    const p = ui.selftestPlay({
      join: true,
      name: 'ふるい6',
      pickTeammates: (r) => {
        const n = $$('[data-player]', r).length;
        if (n !== raw.length) err('チームメイト選択に ' + n + '人（期待 ' + raw.length + '）');
        banCheck('チームメイト選択');
        const c = r.querySelector('[data-player="' + raw[0].id + '"]');
        if (c) c.click(); else err('古い選手のカードがない');
      },
    });
    if (!p.ok) err('M6 の保存データでの遊び ' + p.error);
    banCheck('結果カード');
    out.push('チームメイト選択に ' + raw.length + '人が並び、最後まで遊べた');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
