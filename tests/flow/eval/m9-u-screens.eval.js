// M9 のテストプレイの反映（T-917・T-919。U1・U2・U4・U5・U6・U8・U9）の画面の通し確認（T-914）。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/m9-u-screens.eval.js
//   node tools/shot.mjs --no-build --no-extra --sizes 360x640 --eval tests/flow/eval/m9-u-screens.eval.js   （全画面・全見本。U6 の文字の大きさだけ調べる）
// dev-ui の自己テストとは別に書いた。期待する値は企画書「テストプレイの反映」・api.md 13節から書き写した（config の値は読み替えない）。
// タイトルのページ（?screen=title、見本なし）では、本物のゲームを画面のボタンだけで seed 1〜30 × 通常・接待・超接待（90プレイ）遊び（`Dopa.ui.selftestPlay`）、
// 画面が変わるたびに次を確かめる：
//   U1 年の初めの発表（regular 画面。M15 の Y1・Y4 で「ガチャ」になった。T-1506 で M15 の決まりに直した）は、直前の events に
//      「確定でない regularCheck（guaranteed が false。レギュラー入りガチャ。立場や段階の最初の年かは問わない）」か「poorLuck（部費ガチャ。5段階のどれでも）」が
//      あるときだけ出る。それ以外の年は出ない（確定の学校の1年目の regularCheck だけの年）。止まる段は regularCheck.role・poorLuck.luck と同じ
//      大会の年は、プレイ画面の主ボタン1回で大会の結果（tournament イベント）の画面になる（大会の前の画面 pending のまま描く画面がない）
//   U2 ドラフトの画面の data-short ＝ そのドラフトの scoutOutlook(state).level が 'none'。data-level が level と同じ。ドラフト画面に「ライン」が出ない
//   U8 進学先：レギュラーもベンチ入りも 20% 未満（roleChances の regular・bench）のカードを押すと確認（.school__warn[data-confirm]）が出て、決めるボタンは1回では決まらない
//      （押すと「もう一度押す…」の形、state は同じ）。20%以上のカードは確認が出ない。確認の文のレギュラー・ベンチ入り以上の確率がカードと同じ
//   U9 プレイ画面（スピン前）の上の帯：scoutOutlook(state) があれば .phud__outlook[data-level] と文字が同じ、なければ出ない。高校は大学進学の目安
//      .phud__univ（data-reached と ○×が「いまの総合 ≥ university.threshold」と同じ）、高校以外は出ない
//   U4 プレイ画面（スピン後）の「伸び×」を押すと内訳（.breakdown の [data-row]）が出る。行は growthBreakdown(spin) の行と同じ id・並び。成長型が分かっていない年は
//      成長型の行が「？」で、倍率の数が出ない。分かっている年は数が出る。数の行の積が表示の「合わせて」と spin.mult と同じ（1e-9）。閉じるボタンで閉じる
//   U5 特殊能力の札を押すと説明（abilityDescription）が出る
//   U6 全画面で、見える文字の font-size が 12px 以上（幅 360px のとき）。13px 未満の文字の種類を一覧にして出す（ラベルと項目名の13px以上は一覧で確かめる）
// 見本のページ（?screen=X&preset=Y）と、タイトル以外の画面のページでは、U6 の文字の大きさだけを調べる。
(async () => {
  const ui = Dopa.ui;
  const V = Dopa.view;
  const E = Dopa.engine;
  const params = new URLSearchParams(location.search);
  const isTitlePage = (params.get('screen') || 'title') === 'title' && !params.get('preset');
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  const pct = (x) => Math.round(x * 100) + '%';
  const MODES = ['normal', 'easy', 'veryEasy'];
  const vw = document.documentElement.clientWidth;
  const MIN_FONT = 12;

  // ---- U6：見える文字の大きさ ----
  const small = {}; // "クラス|サイズ" → 件数（13px 未満）
  const tooSmall = {};
  let fontChecked = 0;
  function shown(n) {
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = getComputedStyle(x);
      if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
    }
    const r = n.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  }
  function fontScan(tag) {
    const root = app();
    if (!root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const s = t.nodeValue.replace(/\s+/g, '');
      const p = t.parentElement;
      if (!s || !p || !shown(p)) continue;
      if (p.closest('[aria-hidden="true"]') && !p.closest('.pcap__mult-pill')) continue; // 飾り（装飾の文字）
      const fs = parseFloat(getComputedStyle(p).fontSize);
      fontChecked++;
      if (fs >= 13) continue;
      const key = (p.className && String(p.className).split(' ')[0] ? p.tagName.toLowerCase() + '.' + String(p.className).split(' ')[0] : p.tagName.toLowerCase()) + '|' + fs;
      small[key] = (small[key] || 0) + 1;
      if (fs < MIN_FONT - 0.01) {
        if (!tooSmall[key]) tooSmall[key] = [];
        if (tooSmall[key].length < 2) tooSmall[key].push(tag + '「' + s.slice(0, 14) + '」');
      }
    }
  }

  if (!isTitlePage) {
    fontScan(params.get('screen') + (params.get('preset') ? ':' + params.get('preset') : ''));
    const bads = Object.keys(tooSmall);
    if (vw >= 360) bads.forEach((k) => err('12px 未満の文字 ' + k + ' ' + tooSmall[k].join(' ')));
    return { ok: bad.length === 0, text: '幅 ' + vw + 'px の文字 ' + fontChecked + '箇所、13px 未満の種類 ' + JSON.stringify(small) + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
  }

  // ---- タイトルのページ：通しプレイ ----
  const cnt = {
    plays: 0, steps: 0, regularShown: 0, noRegular: { guaranteedFirst: 0 }, regularKinds: { gacha: 0, luck: 0 }, gachaFinal: 0, regularAfterWin: 0,
    tourOne: 0, dr: { short: 0, long: 0 }, draftLines: 0, warnCards: 0, okCards: 0, warnArmed: 0, outlook: 0, outlookNone: 0, univ: 0,
    breakdown: 0, breakdownHidden: 0, breakdownShown: 0, ability: 0,
  };
  let lastDraftLevel = null;
  let announcedAtSpin = -1;
  let preferSure = false;
  let preferPoor = false; // M15（Y4）：無名校だけを選ぶ周（部費ガチャが毎年出ることを確かめる）

  function shouldAnnounce(events) {
    const rc = events.find((e) => e.type === 'regularCheck');
    const luck = events.find((e) => e.type === 'poorLuck');
    const kind = [];
    if (rc && rc.guaranteed === false) kind.push('gacha');
    if (luck) kind.push('luck');
    return kind;
  }

  function onScreen(tag) {
    cnt.steps++;
    const screen = ui.currentScreen();
    const st = ui.game && ui.game.state;
    const events = (ui.game && ui.game.events) || [];
    const root = app();
    fontScan(tag + ' ' + screen);
    if (!st || !st.career) return;
    // スピンの演出が動いていれば早送りして、結果を見せている画面にする（selftestPlay も次の操作の前に早送りする）
    if (screen === 'play' && ui.playFx && ui.playFx.running && ui.playFx.running()) ui.playFx.skip();

    // U1：年の初めの発表
    if (screen === 'regular') {
      const kind = shouldAnnounce(events);
      if (!kind.length) err(tag + ' 発表が出ているが、出る条件（最初の年・立場が変わった年・貧乏校の運）に当たらない ' + JSON.stringify(events.filter((e) => e.type === 'regularCheck' || e.type === 'poorLuck')));
      else {
        cnt.regularShown++; kind.forEach((k) => { cnt.regularKinds[k]++; });
        // 止まる段がイベントと同じ（ガセなし：止まる段より上は光らない）
        const rc = events.find((e) => e.type === 'regularCheck');
        const luck = events.find((e) => e.type === 'poorLuck');
        ui.beats.skip();
        if (rc && !rc.guaranteed) {
          const g = $('.gacha--role', root);
          if (!g || g.getAttribute('data-final') !== rc.role) err(tag + ' レギュラー入りガチャの止まる段 ' + (g && g.getAttribute('data-final')) + '（regularCheck.role ' + rc.role + '）');
          else cnt.gachaFinal++;
        } else if ($('.gacha--role', root)) err(tag + ' 確定の年にレギュラー入りガチャが出ている');
        if (luck) {
          const g = $('.gacha--luck', root);
          const want = Dopa.config.schools.poorLuck.some((l) => l.id === luck.luck) ? luck.luck : 'normal';
          if (!g || g.getAttribute('data-final') !== want) err(tag + ' 部費ガチャの止まる段 ' + (g && g.getAttribute('data-final')) + '（poorLuck.luck ' + luck.luck + '）');
          else cnt.gachaFinal++;
        } else if ($('.gacha--luck', root)) err(tag + ' 部費のない年に部費ガチャが出ている');
        // 押せる所は主ボタン1つ（押す回数が増えていない）
        const btns = $$('section.yr .body button, section.yr .foot button', root);
        if (btns.length !== 1) err(tag + ' ガチャの画面の押せる所が ' + btns.length + 'つ');
      }
      announcedAtSpin = st.career.spin;
    }
    if (screen === 'play' && st.phase === 'spin' && st.pending && st.pending.type === 'spin' && !events.some((e) => e.type === 'spin') && events.some((e) => e.type === 'yearStarted')) {
      const kind = shouldAnnounce(events);
      const rc = events.find((e) => e.type === 'regularCheck');
      if (kind.length && announcedAtSpin !== st.career.spin) err(tag + ' 発表が出るはずの年（' + kind + '）に、発表を飛ばしてプレイ画面になった');
      if (!kind.length && rc) { if (rc.guaranteed) cnt.noRegular.guaranteedFirst++; else err(tag + ' 確定でない判定の年に発表が出ない'); }
      // レギュラーを取ったあとの年（確定の学校でない）には、そもそも regularCheck も発表もない
      if (!rc && !events.some((e) => e.type === 'poorLuck') && st.career.regular && st.career.school.type !== 'rising' && st.career.school.type !== 'poor') cnt.regularAfterWin++;
      // U9：上の帯の注目度と大学進学の目安
      const o = E.scoutOutlook(st);
      const ol = $('.phud__outlook', root);
      if (o) {
        if (!ol) err(tag + ' 上の帯に注目度がない');
        else {
          if (ol.getAttribute('data-level') !== o.level) err(tag + ' 注目度 ' + ol.getAttribute('data-level') + '（scoutOutlook ' + o.level + '）');
          if (text(ol).indexOf(o.label) < 0) err(tag + ' 注目度の文字 ' + text(ol) + '（期待 ' + o.label + '）');
          cnt.outlook++;
        }
      } else {
        if (ol && !ol.closest('[hidden]')) err(tag + ' 注目度が出ない段階なのに出ている ' + text(ol));
        cnt.outlookNone++;
      }
      const un = $('.phud__univ', root);
      if (st.career.stage === 'high' && o) {
        // 高校：大学進学の目安（総合 50。企画書）。届いたか＝いまの総合が目安以上
        if (!un) err(tag + ' 高校の上の帯に大学進学の目安がない');
        else {
          const ov = V.overall(st.player.stats);
          const reached = ov >= o.university.threshold;
          if (un.getAttribute('data-reached') !== (reached ? '1' : '0')) err(tag + ' 大学進学の目安 data-reached ' + un.getAttribute('data-reached') + '（総合 ' + ov + ' 目安 ' + o.university.threshold + '）');
          if (text(un).indexOf(reached ? '○' : '×') < 0) err(tag + ' 大学進学の目安の印 ' + text(un));
          if (text(un).indexOf(String(o.university.threshold)) < 0) err(tag + ' 大学進学の目安の数 ' + text(un));
          cnt.univ++;
        }
      } else if (un && !un.closest('[hidden]') && st.career.stage !== 'high') err(tag + ' 高校以外の上の帯に大学進学の目安が出ている');
    }

    // U1：大会は主ボタン1回で結果の画面
    if (screen === 'tournament') {
      if (st.phase === 'tournament') err(tag + ' 大会の前（pending のまま）の画面がある');
      if (!events.some((e) => e.type === 'tournament')) err(tag + ' 大会の画面に tournament イベントがない');
      else cnt.tourOne++;
      if ($('[data-action="play"]', root)) err(tag + ' 大会の前の「大会へ」の画面が出ている');
    }

    // U2：ドラフト
    if (screen === 'draft' && st.pending && st.pending.type === 'draft' && $('.dr[data-step="before"]', root)) {
      const o = E.scoutOutlook(st);
      lastDraftLevel = o ? o.level : null;
    }
    if (screen === 'draft') {
      const t = text(root);
      if (t.indexOf('ライン') >= 0) err(tag + ' ドラフト画面に「ライン」が出ている');
      cnt.draftLines++;
      const dr = $('.dr', root);
      if (dr && events.some((e) => e.type === 'draft') && lastDraftLevel) {
        const wantShort = lastDraftLevel === 'none';
        if ((dr.getAttribute('data-short') === '1') !== wantShort) err(tag + ' data-short=' + dr.getAttribute('data-short') + '（注目度 ' + lastDraftLevel + '）');
        if (dr.getAttribute('data-level') && dr.getAttribute('data-level') !== lastDraftLevel) err(tag + ' data-level ' + dr.getAttribute('data-level') + '（注目度 ' + lastDraftLevel + '）');
        cnt.dr[wantShort ? 'short' : 'long']++;
      }
    }

    // U8：進学先の確認
    if (screen === 'school' && st.pending && st.pending.type === 'chooseSchool' && preferSure) {
      // 確定の学校（新設・貧乏）のカードを先頭に動かす（selftestPlay は先頭のカードを選ぶ）。1年目に発表が出ないことを確かめる
      const list = $$('[data-offer]', root);
      const at = list.findIndex((c, i) => { const o = st.pending.offers[i]; return o && (preferPoor ? o.school.type === 'poor' : (o.school.type === 'rising' || o.school.type === 'poor')); });
      if (at > 0) list[0].parentNode.insertBefore(list[at], list[0]);
    }
    if (screen === 'school' && st.pending && st.pending.type === 'chooseSchool' && !preferSure) {
      const cards = $$('[data-offer]', root);
      cards.forEach((card, i) => {
        const offer = st.pending.offers[i];
        const rc = offer.roleChances;
        const submit = $('[data-action="choose"]', root);
        card.click();
        const warnBox = $('.school__warn', root);
        const expectWarn = !!rc && rc.regular < 0.2 && rc.bench < 0.2;
        const shownWarn = !!warnBox && !warnBox.hidden && text(warnBox).length > 0;
        if (shownWarn !== expectWarn) err(tag + ' ' + offer.school.type + ' の確認が ' + (shownWarn ? '出た' : '出ない') + '（regular ' + (rc && rc.regular) + '・bench ' + (rc && rc.bench) + '）');
        if (submit.hasAttribute('data-confirm') !== expectWarn) err(tag + ' 決めるボタンの data-confirm');
        if (expectWarn && shownWarn) {
          const want = 'レギュラー' + pct(rc.regular) + '・ベンチ入り以上' + pct(rc.regular + rc.bench);
          if (text(warnBox).indexOf(want) < 0) err(tag + ' 確認の文 ' + text(warnBox) + '（期待 ' + want + '）');
          const before = ui.game;
          submit.click();
          if (ui.game !== before || ui.currentScreen() !== 'school') err(tag + ' 確認の1回目で進学先が決まった');
          if (!submit.hasAttribute('data-armed') || text(submit).indexOf('もう一度押すと') < 0) err(tag + ' 確認の1回目で「もう一度押すと…」の形にならない: ' + text(submit));
          cnt.warnArmed++;
        }
        if (expectWarn) cnt.warnCards++; else cnt.okCards++;
      });
      // 後の操作（selftestPlay が最初のカードを選ぶ）のために、押した形を戻す
      const first = cards[0];
      if (first) first.click();
    }

    // U4・U5：結果を見せているプレイ画面
    // 結果を見せている画面（「高1の結果」の見出しがある。年の初めの画面は events に前の年の spin が残るので、見出しで区別する）
    if (screen === 'play' && events.some((e) => e.type === 'spin') && text($('.pcap__title', root)).indexOf('の結果') >= 0 && !(ui.playFx.running && ui.playFx.running())) {
      const spin = events.find((e) => e.type === 'spin');
      // U10：結果を見せている間の上の帯は、スピンした年の学年・立場（spin.stage・year・role）。次の年の値ではない
      const hud = $('.phud', root);
      if (hud) {
        if (hud.getAttribute('data-stage') !== spin.stage || hud.getAttribute('data-year') !== String(spin.year)) err(tag + ' 結果を見せている間の上の帯 ' + hud.getAttribute('data-stage') + '/' + hud.getAttribute('data-year') + '（spin ' + spin.stage + '/' + spin.year + '。state は ' + st.career.stage + '/' + st.career.year + '）');
        const rb = $('.phud__regular', root);
        if (rb && rb.getAttribute('data-role') !== spin.role) err(tag + ' 結果を見せている間の立場 ' + rb.getAttribute('data-role') + '（spin.role ' + spin.role + '）');
        if (hud.getAttribute('data-year') !== String(st.career.year) || hud.getAttribute('data-stage') !== st.career.stage) cnt.hudPrev = (cnt.hudPrev || 0) + 1;
        cnt.hud = (cnt.hud || 0) + 1;
      }
      const mb = $('[data-breakdown]', root);
      if (!mb) err(tag + ' 「伸び×」の押せる札がない');
      else if (cnt.breakdown < 400 || cnt.steps % 7 === 0) {
        mb.click();
        const tip = $('.tip[data-tip="breakdown"]', root);
        if (!tip) err(tag + ' 「伸び×」を押しても内訳が出ない');
        else {
          const bd = V.growthBreakdown(spin);
          const rows = $$('[data-row]', tip);
          const ids = rows.map((r) => r.getAttribute('data-row'));
          const wantIds = bd.rows.map((r) => r.id);
          if (ids.join() !== wantIds.join()) err(tag + ' 内訳の行 ' + ids + '（growthBreakdown ' + wantIds + '）');
          const hidden = bd.rows.find((r) => r.hidden);
          const growthRow = rows.find((r) => r.getAttribute('data-row') === 'growthType');
          const g = growthRow && text($('.breakdown__mult', growthRow));
          if (spin.multInfo.growthTypeRevealed === false) {
            if (!hidden) err(tag + ' 成長型が分かっていない年なのに hidden の行がない');
            if (g !== '？') err(tag + ' 成長型が分かっていない年の成長型の行が「' + g + '」（？のはず）');
            const gr = bd.rows.find((r) => r.id === 'growthType');
            if (growthRow && gr && gr.text && text(growthRow).indexOf(gr.text) >= 0) err(tag + ' 伏せた成長型の倍率の数「' + gr.text + '」が出ている');
            cnt.breakdownHidden++;
          } else {
            if (hidden) err(tag + ' 分かっている年なのに hidden の行がある');
            if (g === '？') err(tag + ' 分かっている年の成長型の行が「？」');
            cnt.breakdownShown++;
          }
          // 表示の合わせた倍率と、数の行の積
          const total = text($('[data-total] .breakdown__mult', tip));
          const m = Math.round(spin.mult * 100) / 100;
          if (total.charAt(0) !== '×' || Math.abs(parseFloat(total.slice(1)) - m) > 1e-9) err(tag + ' 「合わせて」 ' + total + '（spin.mult ' + spin.mult + '）');
          const prod = bd.rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1);
          if (Math.abs(prod - spin.mult) > 1e-9) err(tag + ' 行の積 ' + prod + '（spin.mult ' + spin.mult + '）');
          fontScan(tag + ' 内訳');
          const close = $('[data-action="close-tip"]', tip);
          if (!close) err(tag + ' 内訳に閉じるボタンがない');
          else close.click();
          if ($('.tip', root)) err(tag + ' 閉じるボタンで閉じない');
          cnt.breakdown++;
        }
      }
      // U5：特殊能力の札
      const chip = $('[data-abilities] [data-ability]', root);
      if (chip && cnt.ability < 200) {
        const id = chip.getAttribute('data-ability');
        chip.click();
        const tip = $('.tip[data-tip="ability"]', root);
        if (!tip) err(tag + ' 特殊能力の札を押しても説明が出ない');
        else {
          const row = $('.tip-ability[data-current="1"]', tip);
          const want = V.abilityDescription(id);
          if (!row || text(row).indexOf(want.replace(/\s+/g, '')) < 0) err(tag + ' 特殊能力 ' + id + ' の説明 ' + (row && text(row)) + '（期待 ' + want + '）');
          fontScan(tag + ' 能力の説明');
          const close = $('[data-action="close-tip"]', tip);
          if (close) close.click();
          cnt.ability++;
        }
      }
    }
  }

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, next: ui.nextStartSeed };
  try {
    // 2周目：確定の学校を選んで遊ぶ（U1：確定の学校の1年目に発表が出ない）
    preferSure = true;
    for (let seed = 1; seed <= 40; seed++) {
      ui.setPlayers([]);
      ui.nextStartSeed = () => seed;
      announcedAtSpin = -1;
      const play = ui.selftestPlay({ mode: 'normal', name: 'かくにん', onStep: () => onScreen('sure#' + seed) });
      cnt.plays++;
      if (!play.ok) err('sure#' + seed + ' 遊べない ' + play.error);
    }
    // 3周目：無名校を選んで遊ぶ（M15 の Y4：部費ガチャが毎年・5段階のどれでも出る）
    preferPoor = true;
    for (let seed = 1; seed <= 40; seed++) {
      ui.setPlayers([]);
      ui.nextStartSeed = () => seed;
      announcedAtSpin = -1;
      const play = ui.selftestPlay({ mode: MODES[seed % 3], name: 'かくにん', onStep: () => onScreen('poor#' + seed) });
      cnt.plays++;
      if (!play.ok) err('poor#' + seed + ' 遊べない ' + play.error);
    }
    preferPoor = false;
    preferSure = false;
    for (const mode of MODES) {
      for (let seed = 1; seed <= 30; seed++) {
        const tag = mode + '#' + seed;
        ui.setPlayers([]);
        ui.nextStartSeed = () => seed;
        announcedAtSpin = -1;
        const play = ui.selftestPlay({ mode, name: 'かくにん', onStep: () => onScreen(tag) });
        cnt.plays++;
        if (!play.ok) err(tag + ' 遊べない ' + play.error);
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
  const need = (ok, m) => { if (!ok) err('確かめた数が少ない：' + m); };
  need(cnt.regularShown > 50 && cnt.regularKinds.gacha > 0 && cnt.regularKinds.luck > 0 && cnt.gachaFinal > 50, '発表 ' + JSON.stringify(cnt.regularKinds) + '・止まる段の確認 ' + cnt.gachaFinal);
  need(cnt.noRegular.guaranteedFirst > 0 && cnt.regularAfterWin > 0, '発表が出ない年 ' + JSON.stringify(cnt.noRegular) + '・取ったあとの年 ' + cnt.regularAfterWin);
  need(cnt.tourOne > 50, '大会 ' + cnt.tourOne);
  need(cnt.dr.short > 0 && cnt.dr.long > 0, 'ドラフトの短い・長い ' + JSON.stringify(cnt.dr));
  need(cnt.warnCards > 0 && cnt.okCards > 0 && cnt.warnArmed > 0, '進学先の確認 ' + cnt.warnCards + '/' + cnt.okCards);
  need(cnt.outlook > 100 && cnt.univ > 20, '注目度 ' + cnt.outlook + '・大学進学の目安 ' + cnt.univ);
  need(cnt.breakdownHidden > 20 && cnt.breakdownShown > 20 && cnt.ability > 10, '内訳 ' + cnt.breakdownHidden + '/' + cnt.breakdownShown + '・能力の説明 ' + cnt.ability);
  Object.keys(tooSmall).forEach((k) => { if (vw >= 360) err('12px 未満の文字 ' + k + ' ' + tooSmall[k].join(' ')); });
  out.push(cnt.plays + 'プレイ（seed 1〜30 × 通常・接待・超接待）、画面 ' + cnt.steps + '回を確かめた（幅 ' + vw + 'px）');
  out.push('U1・Y1・Y4 ガチャが出た ' + cnt.regularShown + '回 ' + JSON.stringify(cnt.regularKinds) + '（止まる段の確認 ' + cnt.gachaFinal + '回）、出なかった年：確定の1年目 ' + JSON.stringify(cnt.noRegular) + '・レギュラーを取ったあと ' + cnt.regularAfterWin + '年、大会の結果の画面（主ボタン1回） ' + cnt.tourOne + '回');
  out.push('U2 ドラフトの演出 ' + JSON.stringify(cnt.dr) + '（短い＝注目度「圏外」）、ドラフト画面の「ライン」なし ' + cnt.draftLines + '画面');
  out.push('U8 進学先カード 確認あり ' + cnt.warnCards + '・なし ' + cnt.okCards + '（1回では決まらない ' + cnt.warnArmed + '）');
  out.push('U9 注目度 ' + cnt.outlook + '回（出ない段階 ' + cnt.outlookNone + '）・大学進学の目安 ' + cnt.univ + '回');
  out.push('U4 内訳 ' + cnt.breakdown + '回（成長型を「？」 ' + cnt.breakdownHidden + '・数を出す ' + cnt.breakdownShown + '）、U5 特殊能力の説明 ' + cnt.ability + '回');
  out.push('U10 結果を見せている間の上の帯が spin の学年・立場と同じ ' + (cnt.hud || 0) + '回（そのうち state が次の年に進んでいた ' + (cnt.hudPrev || 0) + '回）');
  out.push('U6 文字 ' + fontChecked + '箇所、13px 未満の種類（クラス|px:件数） ' + JSON.stringify(small));
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
