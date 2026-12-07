// M7 までの保存データ（古い形。つながりに同じ選手が2〜3人並ぶ選手を含む）を M8 の画面で開いたときの確認（M8、T-804。D-067）。shot.mjs の --eval で動かす。
// tests/flow/fixtures/m7-dup-store.json（M7 のエンジンで実際に遊んで作った8人）を、globalThis.__M7DUP_STORE（文字列）として先に差し込む。手順：
//   node -e "const fs=require('fs');fs.writeFileSync(process.argv[1],'globalThis.__M7DUP_STORE='+JSON.stringify(fs.readFileSync('tests/flow/fixtures/m7-dup-store.json','utf8'))+';\n'+fs.readFileSync('tests/flow/eval/legacy-store-m7dup.eval.js','utf8'))" <一時>
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval <一時>
// 確かめること：
//   1. 開いただけで知らせは出ない（dropped 0）、本体は書き換わらない、名鑑は8人
//   2. 重複のつながりを持つ4人の詳しい表示（名鑑の詳細）に、チームメイトが保存した並びのまま（同じ選手が並ぶ）出る。人数・名前・評価ランク・継承
//   3. チームメイト選択に8人が並び、重複のつながりを持つ選手を1枠で選べる（もう一度押しても枠が増えない）。最後まで遊べて、結果カードのチームメイトは1人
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
  const RAW = globalThis.__M7DUP_STORE;
  if (typeof RAW !== 'string' || RAW.length < 1000) return { ok: false, text: 'NG: globalThis.__M7DUP_STORE がない（ファイルの冒頭の手順で差し込む）' };
  const raw = JSON.parse(RAW).players;
  const dups = raw.filter((p) => new Set(p.teammates.map((t) => t.id)).size < p.teammates.length);
  if (dups.length !== 4) return { ok: false, text: 'NG: 重複のある選手が4人でない ' + dups.length };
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
    $('[data-action="roster"]').click();
    if ($$('[data-player]', app()).length !== raw.length) err('名鑑のカードの数');
    out.push('開いた直後：dropped=' + s.dropped + '、名鑑 ' + raw.length + '人（本体は未変更・知らせなし）');
    // 2. 詳しい表示のチームメイトの並び
    let rows = 0;
    for (const p of dups) {
      ui.show('roster');
      const open = $('[data-player="' + p.id + '"] [data-action="open"]', app());
      if (!open) { err(p.id + ' のカードがない'); continue; }
      open.click();
      const mates = $$('.mates .mate', app());
      if (mates.length !== p.teammates.length) err(p.id + ' のチームメイト ' + mates.length + '人（期待 ' + p.teammates.length + '）');
      p.teammates.forEach((t, i) => {
        const m = mates[i];
        if (!m) return;
        rows++;
        if (text($('.mate__name', m)) !== t.name.replace(/\s+/g, '')) err(p.id + ' ' + (i + 1) + '人目の名前 ' + text($('.mate__name', m)));
        if (text(m).indexOf(t.evalRank) < 0) err(p.id + ' ' + (i + 1) + '人目の評価 ' + text(m) + '（期待 ' + t.evalRank + '）');
        const inh = $('.mate__inh', m);
        if (t.inherited && !inh) err(p.id + ' ' + (i + 1) + '人目の継承の表示がない');
        if (!t.inherited && inh) err(p.id + ' ' + (i + 1) + '人目に継承の表示が出ている');
      });
      if (text(app()).indexOf('同じ選手を何人分でも') >= 0) err('「同じ選手を何人分でも」が出ている');
    }
    if (rows !== 3 + 2 + 3 + 3) err('確かめた行数 ' + rows);
    out.push('詳しい表示：重複のある4人のチームメイト ' + rows + '行を、保存した並びのまま確かめた（人数・名前・評価・継承）');
    // 3. チームメイト選択
    ui.show('title');
    $('[data-action="start"]').click();
    let picked = null;
    const p = ui.selftestPlay({
      join: true,
      name: 'ふるい7',
      pickTeammates: (r) => {
        const n = $$('[data-player]', r).length;
        if (n !== raw.length) err('チームメイト選択に ' + n + '人（期待 ' + raw.length + '）');
        const c = r.querySelector('[data-player="' + dups[0].id + '"]');
        if (!c) return err('重複のつながりを持つ選手のカードがない');
        c.click();
        // M9（D-077）：選んだカードをもう一度押すと外れる。外したあとに押し直すと、同じ選手が1枠だけ入る（枠は増えない）
        c.click();
        if ($$('[data-picked]', r).length !== 0) err('選んだカードをもう一度押しても外れない');
        c.click();
        const filled = $$('[data-picked]', r).length;
        picked = filled;
        if (filled !== 1) err('選んだ選手の印が ' + filled + '個（期待 1）');
        if (text(r).indexOf('同じ選手を何人分でも') >= 0) err('チームメイト選択に「同じ選手を何人分でも」が出ている');
      },
    });
    if (!p.ok) err('古い保存データでの遊び ' + p.error);
    const mates = $$('.mates .mate', app());
    if (mates.length !== 1) err('結果カードのチームメイトが ' + mates.length + '人（期待 1）');
    out.push('チームメイト選択に ' + raw.length + '人が並び、重複のあった選手を1枠で選べて（印 ' + picked + '個）、最後まで遊べた。結果カードのチームメイトは ' + mates.length + '人');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
