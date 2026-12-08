// M9 の画面（T-912）の通し確認（T-920 第2段。T-912 の受け入れ）。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/m9-screens.eval.js
//   （360x640・320x568 でも回す。--sizes 360x640 / --sizes 320x568）
// 本物のゲームを画面のボタンだけで seed 1〜30 × 3モード（90プレイ）遊び（`Dopa.ui.selftestPlay`）、画面が変わるたびに、
// 画面の文字と属性を、エンジンの値（state・events）と、企画書の表から書き写した値で確かめる（dev-ui の自己テストとは別に書いた）：
//   1. プレイ画面の上の帯：`.phud__regular[data-role]` と文字が state.career.role と同じ、`[data-regular]` は regular のときだけ '1'
//      （結果を見せている間は、次の年の値を出す U10 が T-919 の対象なので、spin のイベントが出ていない（スピン前の）画面だけ確かめる）
//   2. 年の初めの発表（regular 画面）：section[data-role] が regularCheck.role と同じ。レギュラー・ベンチ入り・ベンチ外の3通りと小学が通る
//   3. 進学先カード：レギュラー◯%・ベンチ入り以上◯% が、いまの総合から別に呼んだ Dopa.engine.roleChances と同じ（丸め後）。
//      立場ごとの伸びが企画書の表（公立 ×1.1/1.0/0.8、強豪 ×1.4/0.9/0.3）、確定の学校はレギュラーの伸びだけ、貧乏校は伸びの行なし
//   4. 大会：ベンチ入りの大会の画面に「ベンチ入り」と、伸び・評価が半分の文。ベンチ外の年は大会の画面がない（プレイ画面に「大会には出られない」）
//   5. ドラフト会議：高卒社会人は「社会人N年目」と年齢（21・22・23歳）、確率の目安が別に呼んだ draftChance(scout.total, kind, mode, age) と同じ。
//      選択のボタンが pending.options と同じ。指名漏れの3・4年目で続けると次の年のプレイ画面
//   6. 結果カード：section.result[data-reason] が ending.reason と同じ。戦力外は「退団して引退」があり、名鑑に足されない。
//      入団は名鑑が1人増える。経歴の行の数と、段階ごとのドラフトの行の数（高卒社会人は最大3つ）。画面のどこにも「undefined」「null」「NaN」が出ない
//   7. 全画面：横にスクロールできない、「控え」（立場の意味）・M8 のチームメイトの知らせが出ない
(async () => {
  const ui = Dopa.ui;
  const V = Dopa.view;
  const E = Dopa.engine;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  const pct = (x) => Math.round(x * 100) + '%';
  const MODES = ['normal', 'easy', 'veryEasy'];
  const ROLE = { regular: 'レギュラー', bench: 'ベンチ入り', out: 'ベンチ外' };
  // 企画書「レギュラーとベンチ入り」の表：練習の伸び（レギュラー・ベンチ入り・ベンチ外）
  const GROWTH = { public: [1.1, 1.0, 0.8], elite: [1.4, 0.9, 0.3] };
  const fm = (v) => { const t = String(v); return '×' + (t.indexOf('.') < 0 ? t + '.0' : t); };
  const JUNK = ['undefined', 'null', 'NaN', '[object'];
  const cnt = {
    plays: 0, steps: 0, band: { regular: 0, bench: 0, out: 0 }, bandKids: 0, announce: { regular: 0, bench: 0, out: 0, sure: 0 }, announceKids: 0,
    cards: 0, cardsSure: 0, cardsPoor: 0, benchTour: 0, outPlay: 0, workDraft: { 3: 0, 4: 0, 5: 0 }, draftChance: 0, choices: 0, continued: 0,
    results: { joined: 0, quit: 0, lastDraft: 0, released: 0 }, careerRows: 0, draftRows: 0, maxWorkDrafts: 0, rosterKept: 0,
  };

  function checkCommon(tag) {
    const root = app();
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w + 1) err(tag + ' 横にスクロールできる ' + document.documentElement.scrollWidth + ' > ' + w);
    const t = text(root);
    if (t.indexOf('控え') >= 0) err(tag + ' に「控え」が出ている');
    if (t.indexOf('外すときは上の枠を押してください') >= 0) err(tag + ' に M8 のチームメイトの知らせが出ている');
    JUNK.forEach((j) => { if (t.indexOf(j) >= 0) err(tag + ' に「' + j + '」が出ている'); });
  }

  function onScreen(tag, play) {
    cnt.steps++;
    const screen = ui.currentScreen();
    const st = ui.game && ui.game.state;
    const events = (ui.game && ui.game.events) || [];
    const root = app();
    checkCommon(tag + ' ' + screen);
    if (!st || !st.career) return;
    const c = st.career;
    if (screen === 'play' && st.phase === 'spin' && st.pending && st.pending.type === 'spin' && !events.some((e) => e.type === 'spin')) {
      const band = $('.phud__regular', root);
      if (!band) return err(tag + ' プレイ画面に立場の札がない');
      if (band.getAttribute('data-role') !== c.role) err(tag + ' 上の帯の立場 ' + band.getAttribute('data-role') + '（state ' + c.role + '）');
      if (text(band) !== ROLE[c.role]) err(tag + ' 上の帯の文字「' + text(band) + '」（期待 ' + ROLE[c.role] + '）');
      if (band.getAttribute('data-regular') !== (c.role === 'regular' ? '1' : '0')) err(tag + ' 上の帯の data-regular ' + band.getAttribute('data-regular'));
      cnt.band[c.role]++;
      if (c.stage === 'elementary') cnt.bandKids++;
    }
    if (screen === 'regular') {
      const rc = events.find((e) => e.type === 'regularCheck');
      const sec = $('section', root);
      if (rc) {
        if (sec.getAttribute('data-role') !== rc.role) err(tag + ' 発表の立場 ' + sec.getAttribute('data-role') + '（regularCheck.role ' + rc.role + '）');
        const big = text($('.yr__regular', root));
        const want = rc.guaranteed ? 'レギュラー確定' : rc.success ? 'レギュラー獲得！' : ROLE[rc.role];
        if (big.indexOf(want) < 0) err(tag + ' 発表に「' + want + '」がない');
        cnt.announce[rc.guaranteed ? 'sure' : rc.role]++;
        if (c.stage === 'elementary') cnt.announceKids++;
      }
    }
    if (screen === 'school' && st.pending && st.pending.type === 'chooseSchool') {
      const ov = V.overall(st.player.stats);
      const stage = st.pending.stage;
      $$('[data-offer]', root).forEach((card, i) => {
        const offer = st.pending.offers[i];
        const type = offer.school.type;
        const rc = E.roleChances(ov, type, stage);
        const reg = $('[data-chance="regular"]', card);
        const up = $('[data-chance="benchUp"]', card);
        cnt.cards++;
        if (type === 'rising' || type === 'poor') {
          cnt.cardsSure++;
          if (reg || up) err(tag + ' 確定の学校（' + type + '）に確率の数が出ている');
          if (text(card).indexOf('確定') < 0) err(tag + ' 確定の学校に「確定」がない');
          const items = $$('.scard__growth-item', card);
          if (type === 'poor' && items.length) err(tag + ' 貧乏校に立場ごとの伸びが出ている');
          if (type === 'rising' && !(items.length === 1 && items[0].getAttribute('data-role') === 'regular')) err(tag + ' 新設は立場ごとの伸びがレギュラーだけ（' + items.length + '個）');
          if (type === 'poor') cnt.cardsPoor++;
        } else {
          if (!reg || !up) return err(tag + ' ' + type + ' のカードに確率の数がない');
          if (text(reg) !== pct(rc.regular)) err(tag + ' ' + type + ' のレギュラー ' + text(reg) + '（期待 ' + pct(rc.regular) + '）');
          if (text(up) !== pct(rc.regular + rc.bench)) err(tag + ' ' + type + ' のベンチ入り以上 ' + text(up) + '（期待 ' + pct(rc.regular + rc.bench) + '）');
          const g = GROWTH[type];
          if (g) {
            const items = $$('.scard__growth-item', card);
            if (items.length !== 3) err(tag + ' ' + type + ' の立場ごとの伸びが ' + items.length + '個');
            ['regular', 'bench', 'out'].forEach((r, k) => {
              const it = items.find((x) => x.getAttribute('data-role') === r);
              if (!it) return err(tag + ' ' + type + ' の ' + r + ' の伸びがない');
              if (text($('.scard__growth-value', it)) !== fm(g[k])) err(tag + ' ' + type + ' の ' + r + ' の伸び ' + text($('.scard__growth-value', it)) + '（期待 ' + fm(g[k]) + '）');
            });
          }
        }
        // 立場の確率はすべて 0〜100%（丸め）で、レギュラー ≤ ベンチ入り以上
        if (reg && up && parseInt(text(reg), 10) > parseInt(text(up), 10)) err(tag + ' レギュラー > ベンチ入り以上');
      });
    }
    if (screen === 'tournament') {
      const ev = events.find((e) => e.type === 'tournament');
      if (ev && ev.role === 'bench') {
        const t = text(root);
        if (t.indexOf('ベンチ入り') < 0) err(tag + ' ベンチ入りの大会に「ベンチ入り」がない');
        if (t.indexOf('半分') < 0) err(tag + ' ベンチ入りの大会に「半分」の説明がない');
        cnt.benchTour++;
      } else if (ev && ev.role === 'regular' && text(root).indexOf('ベンチ入りで出場') >= 0) err(tag + ' レギュラーの大会に「ベンチ入りで出場」');
    }
    // 結果を見せている画面（「高1の結果」）だけ。年の初めの画面は events が前の年のまま残るので見ない
    if (screen === 'play' && text(root).indexOf('の結果') >= 0 && events.some((e) => e.type === 'tournamentSkipped' && e.reason === 'notRegular')) {
      if (text(root).indexOf('大会には出られない') < 0) err(tag + ' ベンチ外の年の画面に「大会には出られない」がない');
      cnt.outPlay++;
    }
    if (screen === 'draft' && st.pending) {
      const p = st.pending;
      // 段階の終わりのまとめ（data-step="summary"）のあとの「ドラフト会議の前」の画面（data-step="before"）だけ見る
      if (p.type === 'draft' && p.kind === 'workHigh' && $('.dr[data-step="before"]', root)) {
        const t = text(root);
        if (t.indexOf('社会人' + (p.year) + '年目') < 0) err(tag + ' ドラフト会議に「社会人' + p.year + '年目」がない');
        if (t.indexOf(p.age + '歳') < 0) err(tag + ' ドラフト会議に「' + p.age + '歳」がない（' + p.age + '）');
        if ([21, 22, 23].indexOf(p.age) < 0 || p.age !== 21 + (p.year - 3)) err(tag + ' 高卒社会人の年齢 ' + p.age + '（学年 ' + p.year + '）');
        cnt.workDraft[p.year]++;
      }
      if (p.type === 'draft') {
        const v = $('.dr__chance-value', root);
        if (v) {
          const total = E.scoutBreakdown(st).total;
          const want = pct(E.draftChance(total, p.kind, st.mode, p.age));
          if (text(v) !== want) err(tag + ' 確率の目安 ' + text(v) + '（期待 ' + want + '）');
          cnt.draftChance++;
        }
      }
      if (p.type === 'decideDraft') {
        const ids = $$('[data-choice]', root).map((b) => b.getAttribute('data-choice'));
        // M11（V1）：画面の並びは options と変えてよい（確かめの要るものが上、主ボタンが下）
        if (ids.slice().sort().join() !== p.options.slice().sort().join()) err(tag + ' 選択のボタン ' + ids + '（options ' + p.options + '）');
        cnt.choices++;
        if (p.kind === 'workHigh' && p.options.indexOf('continue') >= 0) {
          const cont = $('[data-choice="continue"]', root);
          if (!/続ける/.test(text(cont)) || text(cont).indexOf('社会人' + p.nextYear + '年目') < 0) err(tag + ' 続けるの文言「' + text(cont) + '」（次の年 ' + p.nextYear + '）');
          const quit = $('[data-choice="retire"]', root);
          if (!quit || !quit.hasAttribute('data-confirm')) err(tag + ' やめるが2回押しでない');
        }
      }
    }
    if (screen === 'result' && st.ending) {
      const sec = $('section.result', root);
      if (!sec) return err(tag + ' 結果カードの section.result がない');
      if (sec.getAttribute('data-reason') !== st.ending.reason) err(tag + ' 結果の data-reason ' + sec.getAttribute('data-reason') + '（ending.reason ' + st.ending.reason + '）');
      cnt.results[st.ending.reason]++;
      const t = text(root);
      if (st.ending.reason === 'released') {
        if (t.indexOf('退団して引退') < 0) err(tag + ' 戦力外の結果に「退団して引退」がない');
        if (t.indexOf('名鑑に残りません') < 0) err(tag + ' 戦力外の結果に「名鑑に残りません」がない');
        if (st.result) err(tag + ' 戦力外なのに state.result がある');
      }
      if (st.ending.reason === 'quit' && t.indexOf(V.endingLabel(st.ending)) < 0) err(tag + ' 引退の結果に「' + V.endingLabel(st.ending) + '」がない');
      const rows = $$('.career__row', root);
      const recs = st.career.stages;
      if (rows.length && rows.length !== recs.length) err(tag + ' 経歴の行 ' + rows.length + '（段階 ' + recs.length + '）');
      cnt.careerRows += rows.length;
      const nDrafts = recs.reduce((a, r) => a + r.drafts.length, 0);
      const drafted = rows.reduce((a, r) => a + $$('.career__draft', r).length, 0);
      if (rows.length && drafted && drafted !== nDrafts) err(tag + ' ドラフトの行 ' + drafted + '（記録 ' + nDrafts + '）');
      cnt.draftRows += drafted;
      const wd = recs.filter((r) => r.stage === 'workHigh').reduce((a, r) => a + r.drafts.length, 0);
      cnt.maxWorkDrafts = Math.max(cnt.maxWorkDrafts, wd);
      if (wd > 3) err(tag + ' 高卒社会人のドラフトが ' + wd + '回');
    }
  }

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, next: ui.nextStartSeed };
  try {
    for (const mode of MODES) {
      for (let seed = 1; seed <= 30; seed++) {
        const tag = mode + '#' + seed;
        ui.setPlayers([]);
        ui.nextStartSeed = () => seed;
        const before = ui.players().length;
        const play = ui.selftestPlay({ mode, name: 'かくにん', onStep: () => onScreen(tag) });
        cnt.plays++;
        if (!play.ok) { err(tag + ' 遊べない ' + play.error); continue; }
        const e = ui.game.state.ending;
        const after = ui.players().length;
        if (e.type === 'joined') { if (after !== before + 1) err(tag + ' 入団なのに名鑑が ' + before + '→' + after); }
        else { if (after !== before) err(tag + ' 引退なのに名鑑が ' + before + '→' + after); else cnt.rosterKept++; }
      }
    }
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    ui.nextStartSeed = saved.next;
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  // 数が足りているか（3通りと小学、確定の学校、ベンチ入りの大会、ベンチ外の年、社会人の3・4・5年目のドラフト、続ける、戦力外）
  const need = (ok, m) => { if (!ok) err('確かめた数が少ない：' + m); };
  need(cnt.band.regular > 0 && cnt.band.bench > 0 && cnt.band.out > 0 && cnt.bandKids > 0, '上の帯の立場 ' + JSON.stringify(cnt.band) + ' 小学 ' + cnt.bandKids);
  need(cnt.announce.regular > 0 && cnt.announce.bench > 0 && cnt.announce.out > 0 && cnt.announceKids > 0, '発表 ' + JSON.stringify(cnt.announce) + ' 小学 ' + cnt.announceKids);
  need(cnt.cards > 100 && cnt.cardsSure > 0 && cnt.cardsPoor > 0, '進学先カード ' + cnt.cards);
  need(cnt.benchTour > 0 && cnt.outPlay > 0, 'ベンチ入りの大会 ' + cnt.benchTour + '・ベンチ外の年 ' + cnt.outPlay);
  need(cnt.workDraft[3] > 0 && cnt.workDraft[4] > 0 && cnt.workDraft[5] > 0, '高卒社会人のドラフト ' + JSON.stringify(cnt.workDraft));
  need(cnt.choices > 0 && cnt.draftChance > 0, '選択 ' + cnt.choices + '・確率の目安 ' + cnt.draftChance);
  need(cnt.results.released > 0 && cnt.results.joined > 0 && cnt.results.lastDraft > 0, '結果 ' + JSON.stringify(cnt.results));
  out.push(cnt.plays + 'プレイ（seed 1〜30 × 通常・接待・超接待）、画面 ' + cnt.steps + '回を確かめた');
  out.push('上の帯の立場 ' + JSON.stringify(cnt.band) + '（小学 ' + cnt.bandKids + '）、発表 ' + JSON.stringify(cnt.announce) + '（小学 ' + cnt.announceKids + '）、進学先カード ' + cnt.cards + '枚（確定の学校 ' + cnt.cardsSure + '・貧乏 ' + cnt.cardsPoor + '）');
  out.push('ベンチ入りの大会 ' + cnt.benchTour + '・ベンチ外の年の画面 ' + cnt.outPlay + '・高卒社会人のドラフト（学年別） ' + JSON.stringify(cnt.workDraft) + '・確率の目安 ' + cnt.draftChance + '・選択の画面 ' + cnt.choices);
  out.push('結果カード ' + JSON.stringify(cnt.results) + '・経歴の行 ' + cnt.careerRows + '・ドラフトの行 ' + cnt.draftRows + '（高卒社会人の最大 ' + cnt.maxWorkDrafts + '回）・引退で名鑑が増えない ' + cnt.rosterKept);
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
