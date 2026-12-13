// 抽選のリールと引き直し（M14 の X3、T-1410。D-150・D-154 (2)・D-156、W3・W5）の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 390x844 --motion normal --eval tests/flow/eval/draw-reel.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 375x553,390x664,360x640 --motion normal --eval tests/flow/eval/draw-reel.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 390x844,375x553 --motion reduce --eval tests/flow/eval/draw-reel.eval.js
// dev-ui の自己テスト（selftest-m14.js の X3 の3項目）とは別に、画面を本当に操作して確かめる（自己テストの関数は使わない）。
// 本物のゲーム（ui.startNewGame → モード → 名前と守備位置 → 決定）で抽選の結果の画面を出し、次を見る。
//   A. 結果を先に見せない（t=0）：能力の値・ランク・総合・特殊能力・天才型の帯と見出しが見えない。画面の文字・属性のどこにも成長型の名前がない。
//      結果によって見た目の署名（カード・帯・ボタン）が変わらない（色の溜めの前）
//   B. 色と結果（ガセなし）：色の印 data-fx-color の並びを、本物の時計で実際に記録する。天才型＝青→緑→赤→金、
//      才かレアを持つ（天才型でない）＝青→緑→赤、ほか（なし・マイナスだけ）＝色が出ない。虹・戻る色・飛ぶ色がない。
//      期待度は、エンジンの state（選手の genius・abilities と config.abilities の種類）から別に数える
//   C. 引き直し：演出中に押しても引き直さない（早送りだけ）。押すたびに rerollsLeft が1ずつ減り、ボタンの文・data-left がそのとおり。
//      名前・守備位置・モード・ID は同じで能力が変わる。0回で disabled・「引き直しは終わり」、押しても何も起きない。
//      戻って同じ名前と守備位置で作り直しても回数は戻らず、同じ選手。チームメイト選択から戻ると止まった形。
//      演出中の「‹」も受け付けない（早送りだけ）。続けて2回押しても1回しか引き直さない
//   D. 時間：本物の時計で演出が3秒以内に止まる。長押し（本物の HOLD.ms）で短くなる。動きを減らす設定（--motion reduce）で短い
//   E. 1画面（W3）：見える高さ 553px 以上で、リール・カード・下の2つのボタンが画面からはみ出さず、スクロールの箱が溢れない。
//      幅は横スクロールなし。演出中・止まったあと・引き直しが0回のどれでも。回る数字が行の外に出ない
// 結果は { ok, text }。壊すと気づくことは、QA が dist のコピーを壊して実演した（docs/qa/log.md の T-1412）
(async () => {
  const ui = Dopa.ui;
  const cfg = Dopa.config;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n, p) => getComputedStyle(n, p);
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MAX = cfg.player.reroll.max;
  const LIMIT = 3000;
  const H = window.innerHeight;
  const W = window.innerWidth;
  const ONE_SCREEN = H >= 553;

  function isVisible(n) {
    if (!n.getClientRects().length) return false;
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = cs(x);
      if (c.visibility === 'hidden' || c.display === 'none' || (Number(c.opacity) === 0 && !x.getAnimations().length)) return false;
      if (x.hasAttribute && x.hasAttribute('hidden')) return false;
    }
    return true;
  }
  function visText(root) {
    const parts = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const s = t.nodeValue.replace(/\s+/g, '');
      if (s && t.parentElement && !t.parentElement.closest('.sroll, .greel') && isVisible(t.parentElement)) parts.push(s);
    }
    return parts.join('|');
  }
  const sigOf = (n, pseudo) => {
    if (!n) return '-';
    const c = cs(n, pseudo);
    return [c.backgroundImage, c.backgroundColor, c.borderTopColor, c.boxShadow, c.color, c.opacity, c.transform].join('~');
  };

  // エンジンの state から別に数える期待度（0 なし・マイナスだけ、1 才かレア、2 天才型）
  function levelOf(player) {
    if (player.genius) return 2;
    const ids = (player.abilities || []).map((a) => (typeof a === 'string' ? a : a.id));
    const plus = ids.some((id) => {
      const k = Dopa.view.abilityKind(id);
      return k === 'talent' || k === 'rare';
    });
    return plus ? 1 : 0;
  }
  const SEQ = { 0: [], 1: ['blue', 'green', 'red'], 2: ['blue', 'green', 'red', 'gold'] };

  // ---- 抽選の結果の画面まで進める ----
  function enter(seed, mode, idx, name) {
    ui.params = Object.assign({}, ui.params, { seed });
    ui.startNewGame(seed);
    if (!ui.act({ type: 'chooseMode', mode })) throw new Error('モードを選べない');
    const input = $('#create-name');
    if (!input) throw new Error('選手作成の画面が出ない');
    input.value = name || ('リール' + 'ABCDEFGH'[seed % 8]);
    input.dispatchEvent(new Event('input'));
    const kinds = $$('[data-kind]', app());
    const poss = $$('[data-position]:not([data-kind])', app());
    if (idx % 4 === 0 && kinds.length) kinds.find((b) => b.getAttribute('data-kind') === 'pitcher').click();
    else poss[idx % poss.length].click();
    $('[data-action="create"]', app()).click();
    if (ui.currentScreen() !== 'create' || !ui.game.state.player) throw new Error('抽選の結果の画面に進まない（画面 ' + ui.currentScreen() + '、phase ' + ui.game.state.phase + '、seed ' + seed + '、idx ' + idx + '）');
  }
  const section = () => $('.screen.create', app());

  // 色の印の記録（時刻つき）
  function watchColors(sec) {
    const rec = [];
    const t0 = performance.now();
    const mo = new MutationObserver((list) => {
      list.forEach((m) => {
        const v = m.target.getAttribute('data-fx-color');
        if (v) rec.push({ t: Math.round(performance.now() - t0), on: m.target === sec ? 'sec' : 'greel', v });
      });
    });
    mo.observe(sec, { attributes: true, attributeFilter: ['data-fx-color'], subtree: true });
    return { rec, stop: () => mo.disconnect() };
  }

  // 成長型の名前が画面のどこにもない（文字・属性・隠れた要素を含む）
  function growthLeaks(sec) {
    const labels = Object.values(cfg.growthTypes).map((g) => g.label);
    const keys = Object.keys(cfg.growthTypes);
    const found = [];
    const html = sec.outerHTML;
    labels.forEach((l) => { if (html.indexOf(l) >= 0) found.push('文字・属性に「' + l + '」'); });
    $$('*', sec).concat([sec]).forEach((n) => {
      Array.from(n.attributes).forEach((a) => {
        const v = a.value.trim();
        if (keys.indexOf(v) >= 0 && /grow|type|mult|kind/i.test(a.name)) found.push(a.name + '="' + v + '"');
      });
    });
    const tag = $('.tag--growth', sec);
    if (!tag || tag.textContent.indexOf('？') < 0) found.push('成長型の札が「？？？」でない: ' + (tag && tag.textContent));
    return found;
  }

  // ---- E：1画面 ----
  function fit(tag, sec) {
    if (document.documentElement.scrollWidth > W + 1) err(tag + ' 横スクロール ' + document.documentElement.scrollWidth + ' > ' + W);
    const scroll = $('.scroll', sec);
    const foot = $('.foot', sec);
    const bs = $$('.btn', foot);
    bs.forEach((b) => {
      const r = b.getBoundingClientRect();
      if (r.bottom > H + 0.5 || r.top < 0 || r.left < -0.5 || r.right > W + 0.5) err(tag + ' ボタン ' + norm(b.textContent) + ' が画面外 ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) err(tag + ' ボタン ' + norm(b.textContent) + ' の文字があふれる ' + b.scrollWidth + 'x' + b.scrollHeight + ' / ' + b.clientWidth + 'x' + b.clientHeight);
    });
    if (bs.length === 2) {
      const a = bs[0].getBoundingClientRect();
      const b = bs[1].getBoundingClientRect();
      if (a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5) err(tag + ' 下の2つのボタンが重なる');
    } else err(tag + ' 下のボタンが2つでない: ' + bs.length);
    const card = $('.card.reveal', sec);
    const sr = scroll.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    const fr = foot.getBoundingClientRect();
    if (ONE_SCREEN) {
      if (scroll.scrollHeight > scroll.clientHeight + 1) err(tag + ' スクロールの箱が溢れる ' + scroll.scrollHeight + ' > ' + scroll.clientHeight);
      if (sec.scrollHeight > sec.clientHeight + 1) err(tag + ' 画面の根が溢れる ' + sec.scrollHeight + ' > ' + sec.clientHeight);
      if (cr.top < sr.top - 1 || cr.bottom > sr.bottom + 1) err(tag + ' カードが箱からはみ出す card ' + Math.round(cr.top) + '-' + Math.round(cr.bottom) + ' / box ' + Math.round(sr.top) + '-' + Math.round(sr.bottom));
      if (cr.bottom > fr.top + 1) err(tag + ' カードが下のボタンに重なる');
    }
    if (cr.left < -0.5 || cr.right > W + 0.5) err(tag + ' カードが横にはみ出す');
    // 能力の欄：中の要素が行の外に出ない。回る数字が行の外に出ない
    $$('.stat, .reveal__ov, .tag--growth', sec).forEach((li) => {
      const r = li.getBoundingClientRect();
      $$('.sroll', li).forEach((s) => {
        if (!s.getClientRects().length || !isVisible(s)) return;
        const q = s.getBoundingClientRect();
        if (q.left < r.left - 1 || q.right > r.right + 1 || q.top < r.top - 1 || q.bottom > r.bottom + 1) err(tag + ' 回る数字が行の外 ' + s.className + ' ' + [q.left, q.top, q.right, q.bottom].map(Math.round) + ' / ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
      });
    });
    const greel = $('.greel', sec);
    if (greel && isVisible(greel)) {
      const q = greel.getBoundingClientRect();
      if (q.left < cr.left || q.right > cr.right) err(tag + ' 素質のリールがカードの外');
    }
    $$('.stat', sec).forEach((li) => {
      const q = li.getBoundingClientRect();
      if (q.right > cr.right + 1 || q.left < cr.left - 1) err(tag + ' 能力の行がカードの外');
      Array.from(li.children).forEach((c) => {
        if (!isVisible(c) || c.classList.contains('sroll')) return;
        const x = c.getBoundingClientRect();
        if (x.right > q.right + 1 || x.left < q.left - 1) err(tag + ' 能力の行の中身がはみ出す ' + c.className);
      });
    });
  }

  // ---- A・B・E：始まりの瞬間と、本物の時計での色の並び、時間 ----
  const stat = { level: [0, 0, 0], times: [], holds: [], notes: [] };
  async function observe(seed, mode, idx, level) {
    const st = ui.game.state;
    const p = st.player;
    const tag = 'seed' + seed + '/' + mode + '/L' + level + '/' + p.position;
    stat.level[level]++;
    const sec = section();
    // 始まり
    if (sec.getAttribute('data-fx') !== 'run' || !ui.beats.running() || !ui.screenBusy) err(tag + ' 演出が始まらない');
    const txt = visText(sec);
    if (/天才|\d/.test(txt.replace(/（あと\d回）/, ''))) err(tag + ' 始まりに数字か天才の文字が見える: ' + txt.slice(0, 90));
    if ($$('.stat__value, .rank, .stat__kmh, .reveal__overall-value, .chips, .reveal__banner', $('.card.reveal', sec)).some(isVisible)) err(tag + ' 始まりに値・ランク・特殊能力・帯が見える');
    if (sec.hasAttribute('data-fx-color')) err(tag + ' 始まりから色が付いている');
    growthLeaks(sec).forEach((m) => err(tag + ' 成長型：' + m));
    const head = $('.head__title', sec);
    if (/天才/.test(visText(head))) err(tag + ' 始まりの見出しに天才型');
    if (sec.getAttribute('data-draw-level') !== String(level)) err(tag + ' data-draw-level ' + sec.getAttribute('data-draw-level') + '（' + level + ' のはず）');
    // 結果によらない見た目（カード・見出し・主ボタン・引き直しの背景）
    const sig = [sigOf($('.card.reveal', sec)), sigOf($('.reveal__name', sec)), sigOf($('[data-primary]', sec)), sigOf($('[data-action="reroll"]', sec)), sigOf(head), sigOf(app()), sigOf($('.tag--growth', sec))].join('|');
    const key = 'sig|' + mode;
    (observe.sigs[key] = observe.sigs[key] || new Map());
    if (![...observe.sigs[key].keys()].some((k) => k === sig)) observe.sigs[key].set(sig, tag);
    if (idx === 0) fit(tag + ' t0', sec);
    // 本物の時計で動かし、色の並びと時間を記録
    const w = watchColors(sec);
    const t0 = performance.now();
    const busy = ui.screenBusy;
    let mid = null;
    await sleep(reduced ? 40 : 1100);
    if (idx === 0 && ui.beats.running()) { mid = tag + ' mid'; fit(mid, sec); }
    await Promise.race([busy, sleep(LIMIT * 2)]);
    const ms = Math.round(performance.now() - t0);
    w.stop();
    stat.times.push(ms);
    if (ui.beats.running() || ui.screenBusy) err(tag + ' ' + ms + 'ms たっても止まらない');
    if (ms > LIMIT) err(tag + ' 演出が ' + ms + 'ms（3秒を超えた）');
    const seq = w.rec.filter((r) => r.on === 'sec').map((r) => r.v);
    const gseq = w.rec.filter((r) => r.on === 'greel').map((r) => r.v);
    if (reduced) {
      // 動きを減らす設定：拍が縮むが、色は並びの終わりの色に着く（途中の色は縮んで同じ時刻になってよい）
      const last = seq[seq.length - 1] || null;
      const want = SEQ[level].slice(-1)[0] || null;
      if (last !== want) err(tag + ' reduce の最後の色 ' + last + '（' + want + ' のはず）');
    } else {
      if (seq.join(',') !== SEQ[level].join(',')) err(tag + ' 色の並び「' + seq.join('→') + '」（「' + SEQ[level].join('→') + '」のはず）');
      if (gseq.join(',') !== SEQ[level].join(',')) err(tag + ' 素質のリールの色の並び「' + gseq.join('→') + '」');
      if (level) {
        const cOrder = w.rec.filter((r) => r.on === 'sec').map((r) => r.t);
        for (let i = 1; i < cOrder.length; i++) if (cOrder[i] < cOrder[i - 1]) err(tag + ' 色の時刻が戻る');
      }
    }
    if (seq.concat(gseq).some((c) => c === 'rainbow')) err(tag + ' 虹が出た（天才型でも金まで）');
    // 終わったあと：色の印は最後の色のまま、またはなし（どちらでも結果と食い違わない）。結果は出ている
    const end = section();
    const fin = end.getAttribute('data-fx-color');
    if (fin && fin !== (SEQ[level].slice(-1)[0] || null)) err(tag + ' 終わりの色 ' + fin);
    if (level === 2 && !$('.reveal__banner', end)) err(tag + ' 天才型なのに帯がない');
    if (level !== 2 && $('.reveal__banner', end)) err(tag + ' 天才型でないのに帯がある');
    if (!/天才型の選手が生まれた/.test(visText($('.head__title', end))) === (level === 2)) err(tag + ' 見出し（終わり）が結果と合わない');
    if ($$('.sroll, .greel', end).some(isVisible)) err(tag + ' 終わったのに回るリールが見える');
    growthLeaks(end).forEach((m) => err(tag + ' 終わり 成長型：' + m));
    if (idx === 0) fit(tag + ' end', end);
    return { level, ms, seq, state: st };
  }
  observe.sigs = {};

  // ---- 長押し ----
  function pointer(target, type) {
    const r = target.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, button: 0, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    target.dispatchEvent(typeof PointerEvent === 'function' ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }
  async function holdRun(seed, mode, idx) {
    enter(seed, mode, idx);
    const sec = section();
    const busy = ui.screenBusy;
    const t0 = performance.now();
    pointer($('.reveal', sec), 'pointerdown');
    await Promise.race([busy, sleep(LIMIT * 2)]);
    const ms = Math.round(performance.now() - t0);
    pointer($('.reveal', sec) || sec, 'pointerup');
    stat.holds.push(ms);
    await sleep(ui.hold.HOLD.swallowMs + 100); // 早送りした長押しを離したあとの click は捨てられる（hold.js）。次の操作はそのあと
    return ms;
  }

  // ---- C：引き直し ----
  function rerollFlow(seed, mode, idx) {
    enter(seed, mode, idx);
    const tag = 'reroll seed' + seed + '/' + mode;
    let sec = section();
    const g0 = ui.game.state;
    const p0 = g0.player;
    const modeId = g0.mode;
    const btn0 = () => $('[data-action="reroll"]', app());
    const textOf = (b) => norm(b && b.textContent);
    const wantText = (n) => (n > 0 ? '引き直す（あと' + n + '回）' : '引き直しは終わり');
    // 演出中に押しても引き直さない（早送りだけ）
    if (!ui.screenBusy) return err(tag + ' 演出が始まらない');
    btn0().click();
    if (ui.game.state !== g0) err(tag + ' 演出中に押して引き直した');
    if (ui.beats.running() || ui.screenBusy) err(tag + ' 演出中のタップが早送りにならない');
    if (ui.game.state.pending.rerollsLeft !== MAX) err(tag + ' はじめの rerollsLeft ' + ui.game.state.pending.rerollsLeft);
    // 演出中の「‹」も受け付けない
    ui.show('create', ui.context()); // 同じ state を描き直して、もう一度演出を始める
    if (!ui.screenBusy) return err(tag + ' 描き直しで演出が始まらない');
    const back = $('[data-action="back"]', app());
    back.click();
    if (ui.game.state.phase !== 'teammates' || !ui.game.state.player) err(tag + ' 演出中の「‹」で戻った');
    if (ui.beats.running()) err(tag + ' 演出中の「‹」が早送りにならない');
    ui.beats.skip();
    sec = section();
    const seen = [JSON.stringify(ui.game.state.player.stats)];
    let prev = ui.game.state;
    for (let i = 1; i <= MAX; i++) {
      const b = btn0();
      if (!b || b.disabled) return err(tag + ' ' + i + '回目：押せない');
      if (b.getAttribute('data-left') !== String(MAX - i + 1)) err(tag + ' ' + i + '回目の前：data-left ' + b.getAttribute('data-left'));
      if (textOf(b) !== wantText(MAX - i + 1)) err(tag + ' ' + i + '回目の前：文「' + textOf(b) + '」');
      b.click();
      const st = ui.game.state;
      if (st === prev) return err(tag + ' ' + i + '回目：state が変わらない');
      const ev = ui.findEvent(ui.game.events, 'playerRerolled');
      if (!ev || ev.reroll !== i || ev.left !== MAX - i) err(tag + ' ' + i + '回目：playerRerolled ' + JSON.stringify(ev));
      if (st.pending.rerollsLeft !== MAX - i) err(tag + ' ' + i + '回目：rerollsLeft ' + st.pending.rerollsLeft);
      if (st.setup && (st.setup.rerolls !== i || st.setup.draws !== i)) err(tag + ' ' + i + '回目：setup ' + JSON.stringify(st.setup && { d: st.setup.draws, r: st.setup.rerolls }));
      if (st.player.name !== p0.name || st.player.position !== p0.position || st.player.id !== p0.id || st.mode !== modeId) err(tag + ' ' + i + '回目：名前・守備位置・ID・モードが変わった');
      if (seen.indexOf(JSON.stringify(st.player.stats)) >= 0) err(tag + ' ' + i + '回目：前と同じ能力（引き直しなのに）');
      seen.push(JSON.stringify(st.player.stats));
      if (!ui.beats.running() || !ui.screenBusy) err(tag + ' ' + i + '回目：リールがもう一度回らない');
      sec = section();
      growthLeaks(sec).forEach((m) => err(tag + ' ' + i + '回目 成長型：' + m));
      if (sec.getAttribute('data-draw-level') !== String(levelOf(st.player))) err(tag + ' ' + i + '回目：段階 ' + sec.getAttribute('data-draw-level') + '（' + levelOf(st.player) + ' のはず）');
      // 続けて2回目を同じボタンに送っても、もう引き直さない（演出中）
      b.click();
      if (ui.game.state !== st && i < MAX + 1) err(tag + ' ' + i + '回目：続けて押して2回引き直した');
      if (ui.beats.running()) ui.beats.skip();
      prev = ui.game.state;
      const nb = btn0();
      if (textOf(nb) !== wantText(MAX - i) || nb.getAttribute('data-left') !== String(MAX - i)) err(tag + ' ' + i + '回目のあと：文「' + textOf(nb) + '」data-left ' + nb.getAttribute('data-left'));
      if (i === 1) {
        // 戻って同じ名前と守備位置で作り直す：同じ選手、回数は戻らない（D-156）
        const keep = JSON.stringify(ui.game.state.player);
        $('[data-action="back"]', app()).click();
        if (ui.game.state.phase !== 'create') err(tag + ' 「‹」で入力に戻らない');
        const input = $('#create-name');
        if (!input || input.value !== p0.name) err(tag + ' 戻った入力に名前が残らない');
        $('[data-action="create"]', app()).click();
        if (ui.currentScreen() !== 'create' || !ui.game.state.player) { err(tag + ' 作り直せない'); return; }
        if (JSON.stringify(ui.game.state.player) !== keep) err(tag + ' 戻って作り直した選手が違う');
        if (ui.game.state.pending.rerollsLeft !== MAX - 1) err(tag + ' 戻ったら回数が戻った ' + ui.game.state.pending.rerollsLeft);
        ui.beats.skip();
        const bb = btn0();
        if (textOf(bb) !== wantText(MAX - 1)) err(tag + ' 戻ったあとの文「' + textOf(bb) + '」');
        prev = ui.game.state;
        // さらに「戻る」をくり返しても抜け道にならない（もう1度戻って作り直し、回数は同じ）
        for (let k = 0; k < 3; k++) {
          $('[data-action="back"]', app()).click();
          $('[data-action="create"]', app()).click();
          ui.beats.skip();
        }
        if (ui.game.state.pending.rerollsLeft !== MAX - 1) err(tag + ' 戻るのくり返しで回数が戻った');
        prev = ui.game.state;
      }
    }
    // 0回
    const last = btn0();
    if (!last || !last.disabled || textOf(last) !== '引き直しは終わり' || last.getAttribute('data-left') !== '0') err(tag + ' 0回の形 disabled=' + (last && last.disabled) + ' 文「' + textOf(last) + '」');
    const endState = ui.game.state;
    last.click();
    last.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    if (ui.game.state !== endState) err(tag + ' 0回で押して引き直した');
    // エンジンも断る
    let refused = false;
    try {
      Dopa.engine.step(endState, { type: 'reroll' });
    } catch (e) {
      refused = true;
    }
    if (!refused) err(tag + ' エンジンが4回目の引き直しを断らない');
    fit(tag + ' 0回', section());
    // チームメイト選択へ進んで戻る：止まった形（演出なし）、回数はそのまま
    $('[data-action="next"]', app()).click();
    if (ui.currentScreen() !== 'teammates') return err(tag + ' チームメイト選択へ進まない ' + ui.currentScreen());
    $('[data-action="back"]', app()).click();
    if (ui.currentScreen() !== 'create' || ui.game.state.phase !== 'teammates') err(tag + ' チームメイト選択から戻れない');
    if (ui.beats.running() || ui.screenBusy) err(tag + ' 戻ったのに演出が動く');
    if ($$('.sroll, .greel', section()).some(isVisible)) err(tag + ' 戻ったのにリールが見える');
    const back2 = btn0();
    if (!back2 || !back2.disabled || textOf(back2) !== '引き直しは終わり') err(tag + ' 戻ったあとの引き直しの形「' + textOf(back2) + '」');
    if (JSON.stringify(ui.game.state.player.stats) !== seen[seen.length - 1]) err(tag + ' チームメイト選択から戻ると選手が変わった');
    growthLeaks(section()).forEach((m) => err(tag + ' 止まった形 成長型：' + m));
    fit(tag + ' still', section());
  }

  try {
    // A・B・E：段階ごとに本物の時計で見る（段階 0 と 1 は通常、2 は超接待で探す）
    const want = [0, 1, 2];
    const need = reduced ? 2 : 2;
    const got = [0, 0, 0];
    for (let s = 1; s <= 400 && want.some((l) => got[l] < need); s++) {
      const mode = s % 2 ? 'veryEasy' : 'normal';
      // 足りない段階だけを本物の時計で動かす（ほかは早送りで進める）
      enter(s, mode, s);
      const lv = levelOf(ui.game.state.player);
      if (got[lv] >= need) { ui.beats.skip(); continue; }
      const r = await observe(s, mode, got[lv], lv);
      if (r) got[r.level]++;
    }
    out.push('段階ごとの時計の観測 ' + got.join('/') + '（色なし/赤/金）、演出の長さ ' + stat.times.join(',') + 'ms（上限 ' + LIMIT + '）');
    if (got.some((n) => n < need)) err('段階の見本が足りない ' + got.join('/'));
    // 結果によらない見た目（mode ごとに、段階が違っても署名が同じ）
    Object.keys(observe.sigs).forEach((k) => {
      if (observe.sigs[k].size > 1) err('始まりの見た目が結果で変わる（' + k + '）: ' + [...observe.sigs[k].values()].join(' vs '));
    });
    // 長押し
    const holdMs = [];
    for (const [s, m] of [[3, 'veryEasy'], [8, 'normal']]) holdMs.push(await holdRun(s, m, s));
    ui.beats.skip();
    const full = reduced ? null : Math.max.apply(null, stat.times);
    out.push('長押し ' + holdMs.join(',') + 'ms（HOLD.ms ' + ui.hold.HOLD.ms + '）');
    holdMs.forEach((ms) => {
      if (!(ms > 0 && ms < ui.hold.HOLD.ms + 700)) err('長押しで早送りに ' + ms + 'ms かかった');
      if (full !== null && !(ms < full)) err('長押し ' + ms + 'ms が通常 ' + full + 'ms より短くない');
    });
    // 動きを減らす設定の長さ
    if (reduced && !stat.times.every((ms) => ms < 1000)) err('動きを減らす設定で 1 秒を超える ' + stat.times.join(','));
    // C
    for (const [s, m, i] of [[11, 'normal', 1], [12, 'easy', 2], [13, 'veryEasy', 4], [14, 'normal', 0]]) {
      rerollFlow(s, m, i);
      ui.beats.skip();
    }
    out.push('引き直し 4通り（3回まで・戻る・0回・チームメイト選択から戻る）');
  } catch (e) {
    err('例外 ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e));
  } finally {
    ui.beats.skip();
  }
  return { ok: bad.length === 0, text: (bad.length ? 'NG ' + bad.slice(0, 12).join('\n  ') : 'OK') + '\n  ' + out.join('\n  ') + '\n  サイズ ' + W + 'x' + H + (reduced ? ' reduce' : ' normal') };
})();
