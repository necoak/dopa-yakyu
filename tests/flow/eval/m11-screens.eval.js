// M11（V1・V3・V7・V8・V9）の画面の通し確認（T-1112）。shot.mjs の --eval で動かす。dev-ui の自己テストとは別に、本物のゲームを画面のボタンだけで遊び、
// 画面が落ち着くたびに、画面の文字（DOM）と位置（getBoundingClientRect）を、企画書の文と別に書いた期待で確かめる。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/m11-screens.eval.js
//   （360x640・320x568 でも回す）
//   V1  いちばん下のボタン：ドラフト（指名・指名漏れの選択）・結果カード・名鑑の詳しい表示では、画面でいちばん下（bottom が最大）のボタンが
//       主ボタンで、2回押し（[data-confirm]）でなく、文言が拒否・やめる・削除・タイトルへでない。どの画面でも、いちばん下が2回押しのボタンなのは
//       進学先の主ボタン（自分で選んだ学校に決める）だけ。結果カードの最下段は「もう一度遊ぶ」で、「同じ設定でもう一度」がある（前回の設定が保存できるとき）
//   V3  まとめ（school の data-step="summary"）：出たときは中身がある（克服・ひらめき・継承・成長型の判明・大会の最高成績のどれか）。
//       「なかった」だけのまとめが出ない
//   V7  どの画面にも古い言い方が出ない：バックホーム刺殺・戦力外通告・契約更新・高卒ドラフト会議・倶楽部（企業チーム）・貧乏私立・「学園」「学院」（公立の名前）
//   V8  ドラフトの画面に「ライン」の言葉がない。拒否の見込み（.dr__opt-outlook）は拒否のボタンの説明に出る。高卒社会人の続けるは見込みか言い切り
//   V9  結果カード：入団でも指名漏れ・引退でも、称号の小札があるときは出る。localStorage のキーは増えない（dopadama.v1・.sound・.last・.bak だけ）
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  // 1回の eval は 300 秒まで。1プレイは約7秒なので、モードごとに分けて回してよい（MODES を書き換える）
  const MODES = ['normal', 'easy', 'veryEasy'];
  const SEED_FROM = 1;
  const SEEDS = 12;
  const DEADLINE_MS = 270000;
  const t00 = performance.now();
  const OLD_WORDS = ['バックホーム刺殺', '戦力外通告', '契約更新', '高卒ドラフト会議', '貧乏私立', 'ライン'];
  const BAD_BOTTOM = /拒否|やめる|削除|引退|タイトルへ/;
  const cnt = { plays: 0, screens: 0, bottomChecked: {}, summaries: 0, emptySummaries: 0, outlookRefuse: 0, outlookContinue: 0, silent: 0, titles: 0, resultsWithTitles: { joined: 0, retired: 0 }, updates: 0, againLast: 0, resultChecked: 0, rosterDetail: 0, names: 0, againOk: 0 };
  const busy = () => !!(ui.screenBusy || (ui.playFx && ui.playFx.running && ui.playFx.running()) || (ui.beats && ui.beats.running && ui.beats.running()));
  const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const sig = () => ui.currentScreen() + '|' + app().innerHTML.length;
  async function settle() {
    let last = sig();
    let since = performance.now();
    const t0 = since;
    while (performance.now() - t0 < 15000) {
      await sleep(8);
      const now = sig();
      if (now !== last) { last = now; since = performance.now(); continue; }
      if (!busy() && performance.now() - since >= 80) return true;
    }
    return false;
  }
  // 画面に出ている押せるボタンのうち、いちばん下の行
  function lowest(root) {
    const list = $$('button, [role="button"]', root).filter((b) => visible(b) && !b.disabled);
    // 画面に入っていて、実際に押せる（その場所をいちばん上で受けているのがそのボタン。スクロールの箱で切れていたり、下のボタンの陰なら外れる）
    const inView = list.filter((b) => {
      const r = b.getBoundingClientRect();
      if (r.bottom > innerHeight + 1 || r.top < -1) return false;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && (hit === b || b.contains(hit));
    });
    if (!inView.length) return { all: [], low: [] };
    const maxB = Math.max.apply(null, inView.map((b) => b.getBoundingClientRect().bottom));
    return { all: inView, low: inView.filter((b) => b.getBoundingClientRect().bottom >= maxB - 1) };
  }
  const label = (b) => text(b).slice(0, 14) + (b.hasAttribute('data-primary') ? '[主]' : '') + (b.hasAttribute('data-confirm') ? '[確]' : '');
  const count = (o, k) => { o[k] = (o[k] || 0) + 1; };

  function checkScreen(tag) {
    const root = app();
    const screen = ui.currentScreen();
    const st = ui.game && ui.game.state;
    cnt.screens++;
    const t = text(root);
    OLD_WORDS.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' ' + screen + ' に「' + w + '」が出ている'); });
    // 公立の学校名に「学園」「学院」「中等部」を付けない／クラブチーム以外に「倶楽部」を付けない：経歴の行（結果カード）で確かめる
    $$('.career__row', root).forEach((row) => {
      const nm = text($('.career__school', row));
      const ty = $('.career__type', row);
      const isPublic = ty && ty.className.indexOf('career__type--public') >= 0;
      if (isPublic && /学園|学院|中等部/.test(nm)) err(tag + ' 公立の名前に学園・学院・中等部「' + nm + '」');
      if (/倶楽部/.test(nm)) err(tag + ' 「倶楽部」がある「' + nm + '」');
      cnt.names++;
    });
    // V1：いちばん下のボタン
    const { low } = lowest(root);
    low.forEach((b) => {
      if (b.hasAttribute('data-confirm') && !b.hasAttribute('data-primary')) err(tag + ' ' + screen + ' いちばん下が2回押しのボタン「' + label(b) + '」');
    });
    const pend = st && st.pending ? st.pending.type : null;
    const strict = screen === 'draft' && pend === 'decideDraft';
    if (strict) {
      count(cnt.bottomChecked, 'draftChoice');
      if (!low.length || !low.every((b) => b.hasAttribute('data-primary') && !b.hasAttribute('data-confirm') && !BAD_BOTTOM.test(text(b)))) err(tag + ' ドラフトの選択：いちばん下が確かめの要らない主ボタンでない ' + low.map(label).join(','));
      // 拒否・やめるは上段にある（主ボタンより上）
      const prim = $('[data-choice][data-primary]', root);
      $$('[data-choice][data-confirm]', root).forEach((c) => { if (prim && c.getBoundingClientRect().bottom >= prim.getBoundingClientRect().bottom) err(tag + ' 確かめの要る「' + label(c) + '」が主ボタンより下にある'); });
      const t2 = t;
      // V8：見込み
      const refuse = $('[data-choice="refuse"]', root);
      if (refuse) {
        const o = $('.dr__opt--refuse .dr__opt-outlook', root);
        if (!o || !/拒否して進んだ選手の[0-9]+%.*最後までに指名/.test(o.textContent)) err(tag + ' 拒否の見込みの1行がない／形が違う「' + (o ? o.textContent : '') + '」');
        else cnt.outlookRefuse++;
      }
      if ($('[data-choice="continue"]', root) && st.pending.nextYear) {
        const o = $('.dr__opt--continue .dr__opt-outlook', root);
        if (!o) err(tag + ' 高卒社会人の「続ける」に来年の見込みがない');
        else if (/もう声はかからない/.test(o.textContent)) cnt.silent++;
        else if (/来年の指名の見込みは[0-9]+%|1%未満|0%/.test(o.textContent)) cnt.outlookContinue++;
        else err(tag + ' 続けるの見込みの形が違う「' + o.textContent + '」');
      }
      if (/ライン/.test(t2)) err(tag + ' ドラフトに「ライン」');
    }
    if (screen === 'draft' && !strict) {
      // 結果が決まった形・指名前の演出：ライン、の言葉がない
      if (/ライン/.test(t)) err(tag + ' ドラフトに「ライン」');
    }
    if (screen === 'school') {
      const sum = $('[data-step="summary"]', root);
      if (sum) {
        cnt.summaries++;
        const body = text(sum);
        // 中身のないときの定番の一文が出ていない
        if (/なかった/.test(body) && body.length < 80) { cnt.emptySummaries++; err(tag + ' 中身のないまとめが出た「' + body.slice(0, 60) + '」'); }
      }
    }
    if (screen === 'result') {
      cnt.resultChecked++;
      const sec = $('section.result', root);
      const joined = sec && sec.getAttribute('data-ending') === 'joined';
      // V1：最下段は「もう一度遊ぶ」（主ボタン）。名鑑・タイトルは上段
      const lb = low.filter((b) => b.hasAttribute('data-primary'));
      if (!lb.length || !low.every((b) => /もう一度遊ぶ/.test(text(b)) && b.hasAttribute('data-primary') && !b.hasAttribute('data-confirm'))) err(tag + ' 結果カードのいちばん下が「もう一度遊ぶ」でない ' + low.map(label).join(','));
      else count(cnt.bottomChecked, 'result');
      const again = $('[data-action="again-last"]', root);
      if (again) {
        cnt.againLast++;
        if (!/同じ設定でもう一度/.test(text(again))) err(tag + ' 同じ設定でもう一度の文言 ' + text(again));
        const primB = $('[data-primary]', root).getBoundingClientRect().bottom;
        if (again.getBoundingClientRect().bottom > primB) err(tag + ' 同じ設定でもう一度が最下段より下');
      }
      ['roster', 'title'].forEach((a) => { const b = $('[data-action="' + a + '"]', root); if (b && b.getBoundingClientRect().bottom > $('[data-primary]', root).getBoundingClientRect().bottom + 1) err(tag + ' ' + a + ' のボタンが最下段より下'); });
      // V9：称号の小札と最高総合更新（あれば出る）
      const wantTitles = Dopa.view.titles(st);
      const marks = $$('.rmark--title[data-title]', root);
      if (wantTitles.length) {
        cnt.titles++;
        count(cnt.resultsWithTitles, joined ? 'joined' : 'retired');
        const have = marks.map((n) => text(n)).join('|');
        wantTitles.forEach((w) => { if (have.indexOf(w.label) < 0) err(tag + ' 称号「' + w.label + '」が結果カードに出ない'); });
      } else if (marks.length) err(tag + ' 称号の条件を満たさないのに小札が出ている');
      if ($('.rmark--update', root)) cnt.updates++;
      if (!joined && wantTitles.length === 0 && t.indexOf('名鑑に残りません') < 0) err(tag + ' 引退の結果に名鑑に残らない旨がない');
    }
  }

  // 名鑑の詳しい表示（V1：最下段は削除でなく「名鑑へもどる」）
  async function rosterCheck(tag) {
    ui.show('roster');
    await settle();
    const open = $('[data-player] [data-action="open"]', app());
    if (!open) return;
    open.click();
    await settle();
    const { low } = lowest(app());
    cnt.rosterDetail++;
    if (!low.length || !low.every((b) => !b.hasAttribute('data-confirm') && !/削除/.test(text(b)))) err(tag + ' 名鑑の詳しい表示：いちばん下が削除（2回押し）になっている ' + low.map(label).join(','));
    else count(cnt.bottomChecked, 'rosterDetail');
    const del = $('[data-action="delete"], [data-confirm]', app());
    if (del) {
      const lb = Math.max.apply(null, low.map((b) => b.getBoundingClientRect().bottom));
      if (del.getBoundingClientRect().bottom > lb + 1) err(tag + ' 削除のボタンが最下段より下');
    }
    const t = text(app());
    if (/ライン/.test(t)) err(tag + ' 名鑑に「ライン」');
    OLD_WORDS.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 名鑑の詳しい表示に「' + w + '」'); });
  }

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, last: ui.lastStorage };
  ui.lastStorage = ui.memoryStorage(null); // 前回の設定の入れ物（確認用の URL では localStorage を使わないので、記憶だけ持つ入れ物に差し替える）
  let keysBefore = [];
  try {
    try { keysBefore = Object.keys(localStorage); } catch (e) { keysBefore = []; }
    for (const mode of MODES) {
      for (let seed = SEED_FROM; seed < SEED_FROM + SEEDS; seed++) {
        if (performance.now() - t00 > DEADLINE_MS) { err('時間切れ（' + mode + '#' + seed + ' から先は回していない）'); break; }
        const tag = mode + '#' + seed;
        cnt.plays++;
        ui.setPlayers([]);
        ui.params = Object.assign({}, ui.params, { seed });
        ui.startNewGame(seed);
        let guard = 0;
        while (ui.currentScreen() !== 'result' && guard++ < 900) {
          await settle();
          const screen = ui.currentScreen();
          const st = ui.game.state;
          if (screen === 'result') break;
          if (screen === 'mode' && st.phase === 'mode') { ui.act({ type: 'chooseMode', mode }); continue; }
          if (screen === 'create' && st.phase === 'create') {
            const input = $('#create-name'); input.value = 'かくにん'; input.dispatchEvent(new Event('input'));
            const pos = $$('[data-position]', app()); if (pos.length) pos[seed % pos.length].click();
          }
          if (screen === 'school' && !$('[data-step="summary"]', app())) { const o = $$('[data-offer]', app()); if (o.length) o[seed % o.length].click(); }
          if (screen !== 'play') checkScreen(tag);
          else if (guard % 3 === 0) checkScreen(tag);
          let b = $('[data-primary]', app()) || $('.play__spin[data-action="spin"]', app());
          for (let k = 0; k < 80 && b && (b.disabled || b.getAttribute('aria-disabled') === 'true' || b.hasAttribute('data-locked')); k++) { await sleep(10); b = $('[data-primary]', app()) || b; }
          if (!b) { err(tag + ' ' + screen + ' 押すボタンがない'); break; }
          const was = b.hasAttribute('data-confirm') && !b.hasAttribute('data-armed');
          b.click();
          if (was) { await sleep(340); const b2 = $('[data-primary]', app()); if (b2 && b2.hasAttribute('data-armed')) b2.click(); }
        }
        await settle();
        if (ui.currentScreen() === 'result') {
          checkScreen(tag);
          if (seed % 5 === 0) {
            const e = ui.game.state.ending;
            if (e && e.type === 'joined') await rosterCheck(tag);
          }
          // V1：「同じ設定でもう一度」を1タップ押すと、前回と同じモード・名前・守備位置で次の周回の抽選まで進む（保存した前回の設定。ui.lastStorage に記憶を置いた）
          ui.show('result');
          await settle();
          const again = $('[data-action="again-last"]', app());
          if (again) {
            const prev = ui.game.state.player;
            const modeWas = ui.game.state.mode;
            again.click();
            await settle();
            const cur = ui.game.state;
            if (cur.player && cur.player.name === prev.name && cur.player.position === prev.position && cur.mode === modeWas && cur.phase !== 'result' && ui.currentScreen() !== 'result') cnt.againOk++;
            else err(tag + ' 同じ設定でもう一度で前回と同じ設定にならない: screen=' + ui.currentScreen() + ' phase=' + cur.phase + ' name=' + (cur.player && cur.player.name) + ' mode=' + cur.mode);
          }
        } else err(tag + ' 結果まで行けない ' + ui.currentScreen());
      }
    }
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    ui.lastStorage = saved.last;
  }
  // V9：localStorage のキー
  let keysAfter = [];
  try { keysAfter = Object.keys(localStorage); } catch (e) { keysAfter = []; }
  const allowed = ['dopadama.v1', 'dopadama.v1.sound', 'dopadama.v1.last', 'dopadama.v1.bak'];
  keysAfter.forEach((k) => { if (allowed.indexOf(k) < 0) err('新しい localStorage のキー「' + k + '」'); });
  try { localStorage.clear(); } catch (e) { /* 使えない */ }
  const need = (ok, m) => { if (!ok) err('確かめた数が少ない：' + m); };
  // 数は MODES × SEEDS の合計に比例（既定は 3モード × 12）。モードを分けて回すときは合計を自分で見る
  need(cnt.bottomChecked.draftChoice >= 8, 'ドラフトの選択 ' + JSON.stringify(cnt.bottomChecked));
  need(cnt.bottomChecked.result >= SEEDS * MODES.length, '結果カード ' + cnt.resultChecked);
  need(cnt.summaries >= 5, 'まとめ ' + cnt.summaries);
  need(cnt.againLast >= SEEDS * MODES.length && cnt.againOk >= SEEDS * MODES.length - 1, '同じ設定でもう一度 ' + cnt.againOk + '/' + cnt.againLast);
  out.push('プレイ ' + cnt.plays + '回、画面 ' + cnt.screens + '回、いちばん下の確認 ' + JSON.stringify(cnt.bottomChecked) + '（名鑑の詳しい表示 ' + cnt.rosterDetail + '）');
  out.push('V3 まとめ ' + cnt.summaries + '回（空 ' + cnt.emptySummaries + '）、V8 拒否の見込み ' + cnt.outlookRefuse + '・続ける ' + cnt.outlookContinue + '・言い切り ' + cnt.silent + '、V9 称号あり ' + cnt.titles + '（入団 ' + cnt.resultsWithTitles.joined + '・引退 ' + cnt.resultsWithTitles.retired + '）・最高総合更新 ' + cnt.updates + '、同じ設定でもう一度 ' + cnt.againLast);
  out.push('localStorage のキー ' + JSON.stringify(keysAfter));
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
