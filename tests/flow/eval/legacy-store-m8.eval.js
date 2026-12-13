// M8 までの保存データ（古い形）を、M9 の画面で開いたときの確認（M9、T-920 第2段。T-912 の受け入れ）。shot.mjs の --eval で動かす。
// 古い保存データ tests/flow/fixtures/m8-store.json（M8 の最後のコミット 59a7edb のエンジンで実際に遊んで作った18人。経歴に roles・drafts がなく、
// draft に year・age がない。高卒社会人は3年）を、globalThis.__M8_STORE（文字列）として先に差し込む。差し込みの手順（一時ファイルを作ってから動かす）：
//   node -e "const fs=require('fs');fs.writeFileSync(process.argv[1],'globalThis.__M8_STORE='+JSON.stringify(fs.readFileSync('tests/flow/fixtures/m8-store.json','utf8'))+';\n'+fs.readFileSync('tests/flow/eval/legacy-store-m8.eval.js','utf8'))" <一時>
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval <一時>
//   （360x640 と 320x568 でも回す：--sizes 360x640 / --sizes 320x568）
// 確かめること（D-078 (4)：保存データの形と版は変えず、古いデータには parse で項目を足さない）：
//   1. 開いただけで知らせは出ない（dropped 0）。本体は書き換わらない。名鑑は18人
//   2. 全員の詳しい表示（結果カード）が崩れない：経歴の行の数、最高成績の名前（企画書の表を書き写した値）、文字に undefined・null・NaN が出ない、
//      横にはみ出さない、立場の印（[data-role]）は roles のある選手だけ（古い選手には出ない）、画面に「控え」（立場の意味）が出ない、
//      打球の名前が出ない
//   3. チームメイト選択に18人が並ぶ。古い選手のカードを押すと選べ、もう一度押すと外れ（M9）、選び直して最後まで遊べる。結果カードが崩れない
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
  const RAW = globalThis.__M8_STORE;
  if (typeof RAW !== 'string' || RAW.length < 1000) return { ok: false, text: 'NG: globalThis.__M8_STORE がない（ファイルの冒頭の手順で差し込む）' };
  const raw = JSON.parse(RAW).players;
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
  const JUNK = ['undefined', 'null', 'NaN', '[object'];
  const banCheck = (tag) => {
    const t = text(app());
    HITS.concat(['球団', '育成', '控え']).forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 「' + w + '」が画面に出ている'); });
    JUNK.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 「' + w + '」が画面に出ている'); });
  };
  const overflow = (tag) => {
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w + 1) err(tag + ' 横にスクロールできる scrollWidth=' + document.documentElement.scrollWidth + ' > ' + w);
    let shown = false;
    $$('*', app()).forEach((n) => {
      const r = n.getBoundingClientRect();
      if (!shown && r.width > 0 && (r.right > w + 1 || r.left < -1)) {
        shown = true;
        err(tag + ' はみ出し ' + n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0] + ' right=' + Math.round(r.right) + ' w=' + w);
      }
    });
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
    overflow('名鑑');
    if ($$('[data-player]', app()).length !== raw.length) err('名鑑のカードの数');
    out.push('開いた直後：mode=' + s.mode + ' dropped=' + s.dropped + ' 名鑑 ' + raw.length + '人（本体は未変更・知らせなし）');
    // 2. 全員の詳しい表示
    let rowsN = 0;
    let oldNoRole = 0;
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
        const tier = text($('.career__tier', row));
        if (tier !== table[c.bestTier]) err(p.name + ' ' + c.stage + ' の最高成績 「' + tier + '」（期待 「' + table[c.bestTier] + '」）');
        if (c.roles) err('この見本に roles がある（M8 の形でない） ' + p.name);
        // 古い選手：立場の印は出ない
        const marks = $$('[data-role]', row);
        if (marks.length) err(p.name + ' ' + c.stage + ' に roles がないのに立場の印 ' + marks.length + '個');
        else oldNoRole++;
        rowsN++;
      });
      banCheck('詳しい表示 ' + p.name);
      overflow('詳しい表示 ' + p.name);
    }
    out.push('詳しい表示：全員 ' + raw.length + '人の経歴 ' + rowsN + '行を確かめた（立場の印なし ' + oldNoRole + '）。undefined・null・NaN・「控え」・打球の名前・横のはみ出しなし');
    // 3. チームメイト選択：選ぶ・外す・選び直す
    ui.show('title');
    $('[data-action="start"]').click();
    let unpicked = 0;
    const p = ui.selftestPlay({
      join: true,
      name: 'ふるい8',
      pickTeammates: (r) => {
        const n = $$('[data-player]', r).length;
        if (n !== raw.length) err('チームメイト選択に ' + n + '人（期待 ' + raw.length + '）');
        banCheck('チームメイト選択');
        overflow('チームメイト選択');
        const btn = (id) => {
          const c = r.querySelector('[data-player="' + id + '"]');
          if (!c) return null;
          return c.hasAttribute('aria-pressed') ? c : c.querySelector('[aria-pressed]') || c;
        };
        const a = btn(raw[0].id);
        const b = btn(raw[1].id);
        if (!a || !b) return err('古い選手のカードがない');
        a.click();
        if (a.getAttribute('aria-pressed') !== 'true') err('1回押して選べない aria-pressed=' + a.getAttribute('aria-pressed'));
        a.click();
        if (a.getAttribute('aria-pressed') !== 'false') err('もう一度押して外れない aria-pressed=' + a.getAttribute('aria-pressed'));
        else unpicked++;
        if (a.getAttribute('aria-disabled') === 'true') err('外したカードが aria-disabled のまま');
        a.click();
        b.click();
      },
    });
    if (!p.ok) err('M8 の保存データでの遊び ' + p.error);
    banCheck('結果カード');
    overflow('結果カード');
    out.push('チームメイト選択に ' + raw.length + '人が並び、選ぶ・外す（' + unpicked + '回）・選び直して最後まで遊べた（clicks ' + p.clicks + '）');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
