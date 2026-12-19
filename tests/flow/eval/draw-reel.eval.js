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
//   C. 引き直し（M16 の Q1。回数の上限なし）：何回でも押せる（rerolls・canReroll・setup と画面の「N回目」が合う）。演出中の押下は今の演出を止めて次を引く
//      （天才型の演出の途中だけは早送りだけ）。地・「次へ」・「‹」の押下は早送りだけ。連打（待たずに10回）で数がずれず、止まった形が state と同じ・前の画面が残らない。
//      戻って作り直しても回数は変わらず同じ選手。チームメイト選択から戻ると止まった形で、また引き直せる。
//      天才型の直後の守り（guardAfterGeniusMs）：演出中の押下は早送りだけ、止まった形から守りの間は引き直さず、明けたら引き直せる（演出ありとなし）。
//      「演出なし」：オンで回さず止まった形と短い札（天才型！・特殊能力！）、演出中にオンにすると止まる、オフに戻すとまた回る。下の3つのボタンの幅と重なり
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
    if (/天才|\d/.test(txt)) err(tag + ' 始まりに数字か天才の文字が見える: ' + txt.slice(0, 90));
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

  // ---- C：引き直し（M16 の Q1。回数の上限なし・演出なし・天才型の直後の守り・連打。D-183・D-188 (5)） ----
  const GUARD = cfg.player.reroll.guardAfterGeniusMs;
  const visibleStatValues = (sec) => $$('.stat__value', sec).filter(isVisible).map((n) => parseInt(n.textContent, 10)).sort((x, y) => x - y).join(',');
  // 画面の値・特殊能力が state.player と同じ（止まった形で見る）
  function matches(tag, sec) {
    const p = ui.game.state.player;
    const vals = Object.keys(p.stats).map((k) => p.stats[k]);
    const shown = $$('.stat__value', sec).map((n) => parseInt(n.textContent, 10));
    shown.forEach((v) => { if (vals.indexOf(v) < 0) err(tag + ' 画面の値 ' + v + ' が state にない'); });
    if (shown.length !== vals.length) err(tag + ' 能力の行の数 ' + shown.length + '（' + vals.length + ' のはず）');
    const box = $('.reveal__abilities', sec);
    const text = norm(box && box.textContent);
    (p.abilities || []).forEach((a) => {
      const id = typeof a === 'string' ? a : a.id;
      if (text.indexOf(norm(Dopa.view.abilityLabel(id))) < 0) err(tag + ' 特殊能力「' + id + '」が画面にない');
    });
    if (!!$('.reveal__banner', sec) !== !!p.genius) err(tag + ' 天才型の帯が state と合わない');
    if (($$('.screen.create', app()).length) !== 1 || $$('.card.reveal', app()).length !== 1) err(tag + ' 前の抽選の画面が残っている');
    if ($$('.sroll, .greel', sec).some(isVisible)) err(tag + ' 止まったのに回るリールが見える');
    void visibleStatValues;
  }
  const btnOf = () => $('[data-action="reroll"]', app());
  const textOf = (b) => norm(b && b.textContent);
  const wantText = (n) => '引き直す' + (n > 0 ? n + '回目' : '');
  // 結果が止まった形になった直後の天才型でなければ、守りは働かない（天才型だけ守りを外して連打する）
  const release = () => ui.rerollGuard.release();

  // 1) 演出中の押下で次を引く・何回でも続く・連打しても表示が state と合う
  function rerollFlow(seed, mode, idx) {
    enter(seed, mode, idx);
    const tag = 'reroll seed' + seed + '/' + mode;
    let sec = section();
    const g0 = ui.game.state;
    const p0 = g0.player;
    const modeId = g0.mode;
    const P0 = g0.pending;
    if (P0.canReroll !== true || P0.rerollsMax !== null || P0.rerollsLeft !== null || P0.rerolls !== 0) err(tag + ' はじめの pending ' + JSON.stringify({ c: P0.canReroll, m: P0.rerollsMax, l: P0.rerollsLeft, r: P0.rerolls }));
    const b0 = btnOf();
    if (!b0 || b0.disabled || textOf(b0) !== wantText(0)) err(tag + ' はじめのボタン「' + textOf(b0) + '」（回数は出さない）');
    const sw = $('[data-action="draw-fx"]', app());
    if (!sw || sw.getAttribute('aria-pressed') !== 'false' || norm(sw.textContent) !== '演出なし') err(tag + ' 「演出なし」の切り替えがない・オフでない');
    // 演出中の「‹」は早送りだけ
    if (!ui.screenBusy) return err(tag + ' 演出が始まらない');
    const back = $('[data-action="back"]', app());
    back.click();
    if (ui.game.state !== g0 || ui.beats.running()) err(tag + ' 演出中の「‹」が早送りだけにならない');
    // 地のタップも早送りだけ（引き直さない・進まない）
    ui.show('create', ui.context());
    if (!ui.screenBusy) return err(tag + ' 描き直しで演出が始まらない');
    $('.reveal', section()).click();
    if (ui.game.state !== g0 || ui.beats.running() || ui.currentScreen() !== 'create') err(tag + ' 地のタップが早送りだけにならない');
    // 回っている間に「次へ」も早送りだけ
    ui.show('create', ui.context());
    $('[data-action="next"]', app()).click();
    if (ui.game.state !== g0 || ui.beats.running() || ui.currentScreen() !== 'create') err(tag + ' 演出中の「次へ」が早送りだけにならない');
    ui.show('create', ui.context());
    // 回っている間の「引き直す」：非天才型なら止めて次を引く（M16）。天才型の結果なら早送りだけ（守りはそこから数える）
    const N = 24;
    const seen = [JSON.stringify(g0.player.stats)];
    let prev = ui.game.state;
    let idxPress = 0;
    for (let i = 1; i <= N; i++) {
      sec = section();
      const cur = prev.player;
      if (cur.genius) release(); // 天才型の守りは 2) で見る
      if (cur.genius) { ui.beats.skip(); release(); }
      const b = btnOf();
      if (!b || b.disabled) return err(tag + ' ' + i + '回目：押せない');
      if (textOf(b) !== wantText(i - 1)) err(tag + ' ' + i + '回目の前：文「' + textOf(b) + '」');
      if (b.getAttribute('data-rerolls') !== String(i - 1)) err(tag + ' ' + i + '回目の前：data-rerolls ' + b.getAttribute('data-rerolls'));
      // 偶数回は演出の途中で押す（止めて次を引く）、奇数回は止まってから押す
      if (i % 2 === 1 && ui.beats.running()) ui.beats.skip();
      const wasRunning = ui.beats.running();
      b.click();
      idxPress++;
      const st = ui.game.state;
      if (st === prev) return err(tag + ' ' + i + '回目：state が変わらない（演出中 ' + wasRunning + '）');
      const ev = ui.findEvent(ui.game.events, 'playerRerolled');
      if (!ev || ev.reroll !== i || ev.left !== null) err(tag + ' ' + i + '回目：playerRerolled ' + JSON.stringify(ev));
      if (st.pending.rerolls !== i || st.pending.canReroll !== true || st.pending.rerollsLeft !== null) err(tag + ' ' + i + '回目：pending ' + JSON.stringify({ r: st.pending.rerolls, c: st.pending.canReroll, l: st.pending.rerollsLeft }));
      if (st.setup && (st.setup.rerolls !== i || st.setup.draws !== i)) err(tag + ' ' + i + '回目：setup ' + JSON.stringify({ d: st.setup.draws, r: st.setup.rerolls }));
      if (st.player.name !== p0.name || st.player.position !== p0.position || st.player.id !== p0.id || st.mode !== modeId) err(tag + ' ' + i + '回目：名前・守備位置・ID・モードが変わった');
      if (seen.indexOf(JSON.stringify(st.player.stats)) >= 0) err(tag + ' ' + i + '回目：前と同じ能力（引き直しなのに）');
      seen.push(JSON.stringify(st.player.stats));
      if (!ui.beats.running() || !ui.screenBusy) err(tag + ' ' + i + '回目：リールがもう一度回らない');
      sec = section();
      if ($$('.screen.create', app()).length !== 1) err(tag + ' ' + i + '回目：前の画面が残っている');
      growthLeaks(sec).forEach((m) => err(tag + ' ' + i + '回目 成長型：' + m));
      if (sec.getAttribute('data-draw-level') !== String(levelOf(st.player))) err(tag + ' ' + i + '回目：段階 ' + sec.getAttribute('data-draw-level') + '（' + levelOf(st.player) + ' のはず）');
      const nb = btnOf();
      if (textOf(nb) !== wantText(i) || nb.getAttribute('data-rerolls') !== String(i)) err(tag + ' ' + i + '回目のあと：文「' + textOf(nb) + '」data-rerolls ' + nb.getAttribute('data-rerolls'));
      // 3回に1回は演出が終わる前に止めて、止まった形が state と同じことを見る
      if (i % 3 === 0) { ui.beats.skip(); matches(tag + ' ' + i + '回目', section()); }
      prev = ui.game.state;
    }
    ui.beats.skip();
    matches(tag + ' 最後', section());
    // 連打：続けて10回、毎回いまのボタンを押す（待たない）。押下の数だけ引き直し、数がずれない
    const before = ui.game.state.pending.rerolls;
    let sent = 0;
    for (let k = 0; k < 10; k++) {
      if (ui.game.state.player.genius) release();
      const st = ui.game.state;
      btnOf().click();
      if (ui.game.state !== st) sent++;
    }
    const after = ui.game.state;
    if (sent !== 10) err(tag + ' 連打 10回押して ' + sent + '回しか引き直さない');
    if (after.pending.rerolls !== before + sent || after.setup.rerolls !== before + sent || after.setup.draws !== before + sent) err(tag + ' 連打のあとの回数 ' + after.pending.rerolls + '（' + (before + sent) + ' のはず）');
    ui.beats.skip();
    matches(tag + ' 連打のあと', section());
    if (textOf(btnOf()) !== wantText(before + sent)) err(tag + ' 連打のあとの文「' + textOf(btnOf()) + '」');
    out.push(tag + ' 引き直し ' + (N + sent) + '回（演出中の押下を含む）');
    void idxPress;
    // 戻って同じ名前と守備位置で作り直す：同じ選手、回数は戻らない（D-156）
    const keep = JSON.stringify(ui.game.state.player);
    const keepN = ui.game.state.pending.rerolls;
    $('[data-action="back"]', app()).click();
    if (ui.game.state.phase !== 'create') err(tag + ' 「‹」で入力に戻らない');
    const input = $('#create-name');
    if (!input || input.value !== p0.name) err(tag + ' 戻った入力に名前が残らない');
    $('[data-action="create"]', app()).click();
    if (ui.currentScreen() !== 'create' || !ui.game.state.player) return err(tag + ' 作り直せない');
    if (JSON.stringify(ui.game.state.player) !== keep) err(tag + ' 戻って作り直した選手が違う');
    if (ui.game.state.pending.rerolls !== keepN) err(tag + ' 戻ったら回数が変わった ' + ui.game.state.pending.rerolls + '（' + keepN + '）');
    ui.beats.skip();
    if (textOf(btnOf()) !== wantText(keepN)) err(tag + ' 戻ったあとの文「' + textOf(btnOf()) + '」');
    for (let k = 0; k < 3; k++) {
      $('[data-action="back"]', app()).click();
      $('[data-action="create"]', app()).click();
      ui.beats.skip();
    }
    if (ui.game.state.pending.rerolls !== keepN) err(tag + ' 戻るのくり返しで回数が変わった');
    fit(tag + ' ' + keepN + '回目', section());
    // チームメイト選択へ進んで戻る：止まった形、引き直しは押せる（上限がない）
    if (ui.game.state.player.genius) release();
    $('[data-action="next"]', app()).click();
    if (ui.currentScreen() !== 'teammates') return err(tag + ' チームメイト選択へ進まない ' + ui.currentScreen());
    $('[data-action="back"]', app()).click();
    if (ui.currentScreen() !== 'create' || ui.game.state.phase !== 'teammates') err(tag + ' チームメイト選択から戻れない');
    if (ui.beats.running() || ui.screenBusy) err(tag + ' 戻ったのに演出が動く');
    const back2 = btnOf();
    if (!back2 || back2.disabled || textOf(back2) !== wantText(keepN)) err(tag + ' 戻ったあとの引き直しの形「' + textOf(back2) + '」');
    if (JSON.stringify(ui.game.state.player) !== keep) err(tag + ' チームメイト選択から戻ると選手が変わった');
    matches(tag + ' 戻った形', section());
    growthLeaks(section()).forEach((m) => err(tag + ' 止まった形 成長型：' + m));
    fit(tag + ' still', section());
    // 戻ったあとも引き直せる
    const st2 = ui.game.state;
    if (st2.player.genius) release();
    back2.click();
    if (ui.game.state === st2 || ui.game.state.pending.rerolls !== keepN + 1) err(tag + ' 戻ったあとに引き直せない');
    ui.beats.skip();
  }

  // 2) 天才型のあとの守り（guardAfterGeniusMs）：演出中の押下は早送りだけ、その時刻から守りの間は受け付けない
  async function guardFlow(mode, off) {
    const tag = 'guard/' + mode + (off ? '/演出なし' : '');
    ui.drawPref.set(!!off, null);
    let found = null;
    for (let s = 1; s <= 400 && !found; s++) {
      enter(s, mode, s);
      if (ui.game.state.player.genius) found = s;
      else ui.beats.skip();
    }
    if (!found) return err(tag + ' 天才型の選手が見つからない');
    let sec = section();
    const st0 = ui.game.state;
    const b = btnOf();
    if (!off) {
      if (!ui.beats.running()) return err(tag + ' 天才型の演出が動いていない');
      // 演出の途中の「引き直す」：最後まで飛ばすだけで引き直さない（引き直したら守りが空振りする）
      b.click();
      if (ui.game.state !== st0) err(tag + ' 天才型の演出の途中の押下で引き直した');
      if (ui.beats.running()) err(tag + ' 天才型の演出の途中の押下が早送りにならない');
    } else if (!sec.hasAttribute('data-draw-quick') || ui.beats.running()) err(tag + ' 演出なしなのに演出が動く');
    // 止まった形になった直後は受け付けない
    if (ui.game.state !== st0) return;
    const t0 = performance.now();
    btnOf().click();
    if (ui.game.state !== st0) err(tag + ' 天才型の直後の押下で引き直した');
    await sleep(Math.max(0, Math.min(GUARD * 0.5, GUARD - (performance.now() - t0) - 60)));
    btnOf().click();
    if (ui.game.state !== st0 && performance.now() - t0 < GUARD - 40) err(tag + ' 守りの間に引き直した（' + Math.round(performance.now() - t0) + 'ms）');
    // 守りが明けたら引き直せる
    if (ui.game.state === st0) {
      await sleep(Math.max(0, GUARD + 120 - (performance.now() - t0)));
      btnOf().click();
      if (ui.game.state === st0 || ui.game.state.pending.rerolls !== 1) err(tag + ' 守りが明けても引き直せない');
    }
    // 守りは天才型にだけ：引き直した結果が天才型でなければ、すぐ押せる
    ui.beats.skip();
    for (let i = 0; i < 30 && ui.game.state.player.genius; i++) { release(); btnOf().click(); ui.beats.skip(); }
    if (!ui.game.state.player.genius) {
      await sleep(30);
      const s1 = ui.game.state;
      btnOf().click();
      if (ui.game.state === s1) err(tag + ' 天才型でない結果の直後に押せない');
    }
    out.push(tag + ' 天才型の直後の守り ' + GUARD + 'ms（seed ' + found + '）');
    ui.drawPref.set(false, null);
    ui.beats.skip();
  }

  // 3) 「演出なし」：回さずに止まった形と短い札（天才型「天才型！」・才かレア「特殊能力！」）。押すと演出中でも止まる
  function noFxFlow(seed, mode, idx) {
    const tag = 'nofx seed' + seed + '/' + mode;
    enter(seed, mode, idx);
    const sw = $('[data-action="draw-fx"]', app());
    if (!sw || sw.getAttribute('aria-pressed') !== 'false') return err(tag + ' 切り替えが見つからない');
    if (!ui.screenBusy) return err(tag + ' 演出が始まらない（オフ）');
    // 演出中に「演出なし」をオン：その場で止まった形、押したあとも引き直しは押せる
    // 切り替えは pref drawFx を書く（メモリの入れ物に差し替えて見る。ページを開き直した想定で読み直しても同じ）
    const realPrefStorage = ui.prefStorage;
    const mem = ui.memoryStorage();
    ui.prefStorage = () => mem;
    try {
      sw.click();
      if (ui.readPref('drawFx', mem) !== 'off') err(tag + ' オンにしても pref が書かれない「' + ui.readPref('drawFx', mem) + '」');
      ui.drawPref.reset();
      if (!ui.drawPref.off()) err(tag + ' 読み直すと演出なしが覚えられていない');
    } finally {
      ui.prefStorage = realPrefStorage;
    }
    if (sw.getAttribute('aria-pressed') !== 'true' || !ui.drawPref.off()) err(tag + ' オンにならない');
    if (ui.beats.running() || ui.screenBusy) err(tag + ' オンにしても演出が止まらない');
    matches(tag + ' オン直後', section());
    let seenTag = { 0: 0, 1: 0, 2: 0 };
    for (let i = 1; i <= 16; i++) {
      if (ui.game.state.player.genius) release();
      const st = ui.game.state;
      btnOf().click();
      if (ui.game.state === st) return err(tag + ' ' + i + '回目：引き直せない');
      if (ui.beats.running() || ui.screenBusy) err(tag + ' ' + i + '回目：演出なしなのにリールが回る');
      const sec = section();
      if (!sec.hasAttribute('data-draw-quick')) err(tag + ' ' + i + '回目：data-draw-quick がない');
      matches(tag + ' ' + i + '回目', sec);
      const lv = levelOf(ui.game.state.player);
      seenTag[lv]++;
      const hit = $('.draw-hit', sec);
      const want = ['', '特殊能力！', '天才型！'][lv];
      if ((hit ? norm(hit.textContent) : '') !== want) err(tag + ' ' + i + '回目：札「' + (hit && hit.textContent) + '」（「' + want + '」のはず）');
      if (hit && !isVisible(hit)) err(tag + ' ' + i + '回目：札が見えない');
      if (sec.getAttribute('data-draw-level') !== String(lv)) err(tag + ' ' + i + '回目：段階');
      growthLeaks(sec).forEach((m) => err(tag + ' ' + i + '回目 成長型：' + m));
      if (i % 4 === 0) fit(tag + ' ' + i + '回目', sec);
    }
    // オフに戻すと、次の引き直しから演出が回る
    $('[data-action="draw-fx"]', app()).click();
    if (ui.drawPref.off()) err(tag + ' オフに戻らない');
    if (ui.game.state.player.genius) release();
    btnOf().click();
    if (!ui.beats.running()) err(tag + ' オフに戻したのに演出が回らない');
    ui.beats.skip();
    out.push(tag + ' 演出なし 16回（札 なし' + seenTag[0] + '・特殊能力' + seenTag[1] + '・天才型' + seenTag[2] + '）');
    // 戻って作り直す（演出なしのまま）でも止まった形
    ui.drawPref.set(true, null);
    $('[data-action="back"]', app()).click();
    $('[data-action="create"]', app()).click();
    if (ui.beats.running() || ui.screenBusy) err(tag + ' 演出なしで作り直したのに演出が回る');
    ui.drawPref.set(false, null);
  }

  // 4) 下の3つ（引き直す・演出なし・つぎへ）：幅と押しやすさ（情報。幅が足りないときだけ不合格にする）
  function footFit(tag) {
    const sec = section();
    const r = btnOf().getBoundingClientRect();
    const s = $('[data-action="draw-fx"]', sec).getBoundingClientRect();
    const n = $('[data-action="next"]', sec).getBoundingClientRect();
    const rects = [r, s, n].map((q) => [q.left, q.right]);
    for (let i = 0; i < 2; i++) if (rects[i][1] > rects[i + 1][0] + 0.5) err(tag + ' 下の3つが重なる ' + JSON.stringify(rects.map((x) => x.map(Math.round))));
    [r, s, n].forEach((q) => { if (q.left < -0.5 || q.right > W + 0.5 || q.bottom > H + 0.5) err(tag + ' 下の3つが画面外'); });
    if (r.width < 44 || r.height < 44) err(tag + ' 「引き直す」が小さい ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (s.width < 44 || s.height < 44) err(tag + ' 「演出なし」が小さい ' + Math.round(s.width) + 'x' + Math.round(s.height));
    const lab = $('.fx-switch__label', sec);
    if (lab && lab.getClientRects().length > 1) err(tag + ' 「演出なし」が折れる');
    return { reroll: [Math.round(r.width), Math.round(r.height)], sw: [Math.round(s.width), Math.round(s.height)], next: [Math.round(n.width), Math.round(n.height)] };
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
    // C（M16）
    ui.drawPref.set(false, null);
    for (const [s, m, i] of [[11, 'normal', 1], [12, 'easy', 2], [14, 'normal', 0]]) {
      rerollFlow(s, m, i);
      ui.beats.skip();
    }
    const foot = [];
    for (const [s, m, i, n] of [[21, 'normal', 1, 0], [22, 'normal', 2, 12]]) {
      enter(s, m, i);
      for (let k = 0; k < n; k++) { if (ui.game.state.player.genius) release(); btnOf().click(); }
      ui.beats.skip();
      foot.push(JSON.stringify(footFit('foot' + n + '回')));
    }
    out.push('下の3つ（引き直す・演出なし・つぎへ）の幅x高さ ' + foot.join(' / '));
    await guardFlow('veryEasy', false);
    await guardFlow('veryEasy', true);
    noFxFlow(31, 'normal', 1);
    noFxFlow(32, 'veryEasy', 2);
    ui.drawPref.set(false, null);
    out.push('引き直し（何回でも・演出中の押下・連打・戻る・チームメイト選択から戻る）、天才型の直後の守り、演出なし');
  } catch (e) {
    err('例外 ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e));
  } finally {
    ui.beats.skip();
  }
  return { ok: bad.length === 0, text: (bad.length ? 'NG ' + bad.slice(0, 12).join('\n  ') : 'OK') + '\n  ' + out.join('\n  ') + '\n  サイズ ' + W + 'x' + H + (reduced ? ' reduce' : ' normal') };
})();
