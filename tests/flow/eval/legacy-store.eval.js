// M5 までの保存データ（古い形）を、本物の localStorage に入れて開いたときの画面の確認（M6、T-603）。shot.mjs の --eval で動かす。
// 古い保存データ tests/flow/fixtures/m5-store.json（M5 の最終コミット af73f66 のエンジンで実際に遊んで作った28人。指名漏れ5人・育成5人・球団付き・
// decision なし）を、globalThis.__M5_STORE（文字列）として先に差し込む。差し込みの手順（一時ファイルを作ってから動かす）：
//   node -e "const fs=require('fs');fs.writeFileSync(process.argv[1],'globalThis.__M5_STORE='+JSON.stringify(fs.readFileSync('tests/flow/fixtures/m5-store.json','utf8'))+';\n'+fs.readFileSync('tests/flow/eval/legacy-store.eval.js','utf8'))" <一時>/legacy-eval.js
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval <一時>/legacy-eval.js
// 確かめること（D-039・D-053・D-055・D-057、docs/api.md 11節「古い保存データの読み替え」）：
//   1. 開いただけでは本体も .bak も書かない。保存の状態は local・dropped=5（指名漏れの5人）・backup=pending。知らせ「名鑑に残せない選手が5人いました…
//      （データは次の保存で控えに残します）」がタイトルと名鑑に出る
//   2. 名鑑は23人（28人 − 指名漏れ5人）。上限（config.save.maxPlayers＝100人。M14 の X1）の内なので「23 / 100人」で、削除を促す帯は出ない
//      （M13 までは上限20人を超えて帯が出た。上限を超えた名鑑の帯は draft-choice.eval.js の F-4 で確かめる）。画面のどこにも「球団」「育成」が出ない。
//      もと育成の選手は「6位」で出て、詳しい表示の経歴は「6位指名・入団」。もと球団名（team）は画面に出ない
//   3. チームメイト選択に23人が並び、古い選手を選んで最後まで遊べる（評価・成長ボーナスが出る）
//   4. 最初の保存（1回遊ぶ）で .bak が元の文字列と同じになり、本体は書き直されて、読み直すと dropped=0・24人。知らせが消える。
//      2回目以降の保存で .bak は変わらない
(async () => {
  const ui = Dopa.ui;
  const K = Dopa.config.save.storageKey;
  const BAK = ui.backupKeyOf(K);
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  const reopen = (q) => { history.replaceState(null, '', location.pathname + (q || '')); ui.start(); };
  const RAW = globalThis.__M5_STORE;
  if (typeof RAW !== 'string' || RAW.length < 1000) return { ok: false, text: 'NG: globalThis.__M5_STORE がない（ファイルの冒頭の手順で差し込む）' };
  const raw = JSON.parse(RAW).players;
  const keep = raw.filter((p) => p.drafted);
  const devs = keep.filter((p) => p.draftRank === 'development');
  const teams = Array.from(new Set(keep.map((p) => p.team)));
  const BAN = ['球団', '育成'];
  const banCheck = (tag) => {
    const t = text(app());
    BAN.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 「' + w + '」が画面に出ている'); });
    teams.forEach((tm) => { if (tm && t.indexOf(tm) >= 0) err(tag + ' もとの球団名「' + tm + '」が画面に出ている'); });
  };
  try {
    localStorage.clear();
    localStorage.setItem(K, RAW);
    reopen('');
    const s = ui.saveStatus;
    if (s.mode !== 'local' || s.dropped !== raw.length - keep.length || s.backup !== 'pending' || s.reason) err('保存の状態 ' + JSON.stringify(s));
    if (ui.players().length !== keep.length) err('名鑑の人数 ' + ui.players().length + '（期待 ' + keep.length + '）');
    if (localStorage.getItem(K) !== RAW || localStorage.getItem(BAK) !== null) err('開いただけで本体または .bak が変わった');
    out.push('開いた直後：mode=' + s.mode + ' dropped=' + s.dropped + ' backup=' + s.backup + ' 名鑑 ' + ui.players().length + '人（本体・.bak は未変更）');
    // 1. 知らせ（タイトルと名鑑）
    ui.show('title');
    const tNote = $('[data-save-note]', app());
    if (!tNote || text(tNote).indexOf('名鑑に残せない選手がいました') < 0) err('タイトルの知らせ「' + text(tNote) + '」');
    banCheck('タイトル');
    $('[data-action="roster"]').click();
    const full = ui.saveNote();
    const note = text(full);
    if (note.indexOf('名鑑に残せない選手が' + s.dropped + '人いました') < 0) err('名鑑の知らせの文「' + note + '」');
    if (note.indexOf('次の保存で控えに残します') < 0) err('名鑑の知らせに控えの予告がない「' + note + '」');
    if (!$('[data-save-note]', app())) err('名鑑に知らせの箱がない');
    out.push('知らせ：' + (note.match(/名鑑に残せない[^。]*。/) || [''])[0] + '…');
    // 2. 名鑑
    const count = text($('.roster__count', app()));
    const MAXP = Dopa.config.save.maxPlayers;
    if (count !== keep.length + '/' + MAXP + '人') err('件数の表示 ' + count);
    const warn = $('.roster__warn', app());
    if (keep.length > MAXP ? !warn || !new RegExp(String(MAXP)).test(text(warn)) : warn) err('上限 ' + MAXP + ' 人に対して ' + keep.length + ' 人の帯の出方が違う');
    banCheck('名鑑');
    const cards = $$('[data-player]', app());
    if (cards.length !== keep.length) err('名鑑のカードの数 ' + cards.length);
    // もと育成の選手：カードは「6位」、詳しい表示の経歴は「6位指名・入団」。能力・総合は古い値のまま
    devs.forEach((p) => {
      const c = $('[data-player="' + p.id + '"]', app());
      if (!c) return err('もと育成の選手 ' + p.name + ' が名鑑にいない');
      if (!/6位/.test(text(c))) err(p.name + ' のカードに「6位」がない: ' + text(c).slice(0, 60));
      if (!new RegExp('総合' + Math.floor(p.overall)).test(text(c)) && text(c).indexOf('総合') < 0) err(p.name + ' のカードに総合がない');
    });
    // もと育成（高卒）の1人を開く
    const dev = devs[0];
    $('[data-player="' + dev.id + '"] [data-action="open"]', app()).click();
    const detail = text(app());
    banCheck('詳しい表示');
    if (!/ドラフト[^：]*：6位指名・入団/.test(detail)) err('もと育成の詳しい表示に「ドラフト…：6位指名・入団」がない（M11 以降の文は「ドラフト会議（18歳）：6位指名・入団」）');
    if (/ドラフト：[^ドラ]*育成/.test(detail)) err('育成の表示が残っている');
    // 途中で指名漏れしてから指名された選手（decision は continue 扱い）：指名漏れの行が出て、拒否は出ない
    const mid = keep.find((p) => p.career.some((c) => c.draft && c.draft.drafted === false));
    if (mid) {
      ui.show('roster');
      $('[data-player="' + mid.id + '"] [data-action="open"]', app()).click();
      const d2 = text(app());
      if (d2.indexOf('指名漏れ') < 0) err('途中で指名漏れした選手の経歴に指名漏れがない');
      if (d2.indexOf('拒否') >= 0) err('古いデータの「指名漏れで進んだ」が拒否と出ている');
      banCheck('途中の指名漏れ');
    } else err('途中で指名漏れした選手が見つからない');
    out.push('名鑑：' + count + '・帯なし（上限の内）・「球団」「育成」「もとの球団名」なし。もと育成 ' + devs.length + '人は6位・入団で出る');
    // 3. チームメイト選択：古い選手を選んで最後まで遊ぶ（1回遊ぶ＝最初の保存）
    ui.show('title');
    $('[data-action="start"]').click();
    const pickId = keep[0].id;
    const p = ui.selftestPlay({
      join: true,
      name: 'ふるい1',
      pickTeammates: (r) => {
        const n = $$('[data-player]', r).length;
        if (n !== keep.length) err('チームメイト選択に ' + n + '人（期待 ' + keep.length + '）');
        banCheck('チームメイト選択');
        const c = r.querySelector('[data-player="' + pickId + '"]');
        if (c) c.click(); else err('古い選手のカードがない');
      },
    });
    if (!p.ok) err('古い保存データでの遊び ' + p.error);
    const r1 = ui.game.state.result;
    if (!(r1.teammates || []).some((t) => t.id === pickId)) err('古い選手がチームメイトにならない');
    // 4. 最初の保存の結果
    if (localStorage.getItem(BAK) !== RAW) err('.bak が元の文字列と同じでない');
    const parsed = Dopa.save.parse(localStorage.getItem(K));
    if (!parsed.ok || parsed.dropped !== 0 || parsed.store.players.length !== keep.length + 1) err('書き直した本体 ok=' + parsed.ok + ' dropped=' + parsed.dropped + ' 人数=' + (parsed.store && parsed.store.players.length));
    if (parsed.store.players.some((x) => 'team' in x || x.drafted === false || x.draftRank === 'development')) err('書き直した本体に古い形（team・育成・指名漏れ）が残る');
    if (ui.saveStatus.backup !== 'done' || ui.saveStatus.writeFailed || ui.saveStatus.backupFailed) err('保存後の状態 ' + JSON.stringify(ui.saveStatus));
    ui.selftestPlay({ join: true, name: 'ふるい2' });
    if (localStorage.getItem(BAK) !== RAW) err('2回目の保存で .bak が変わった');
    reopen('');
    if (ui.saveStatus.dropped !== 0 || ui.saveProblems().length !== 0) err('書き直したあとの再起動でも知らせが残る ' + JSON.stringify(ui.saveStatus));
    if (ui.players().length !== keep.length + 2) err('再起動後の人数 ' + ui.players().length);
    ui.show('title');
    $('[data-action="roster"]').click();
    banCheck('書き直したあとの名鑑');
    out.push('古い選手をチームメイトにして最後まで遊べた→.bak は元の文字列と同じ（' + RAW.length + '文字）、本体は ' + parsed.store.players.length + '人・dropped=0・古い形なし→再起動で知らせは消え ' + ui.players().length + '人');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
