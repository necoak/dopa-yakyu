// M16 の Q4（T-1608。特殊能力が多いときの収まり。D-186 (4)・D-130）の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs play:crowded result:abilities roster:abilities roster:detail-abilities roster:detail-long teammates:abilities rosterFull:abilities --no-extra --no-build --sizes 320x568,360x640,390x844 --eval tests/flow/eval/m16-q4.eval.js
//   （低い画面は --sizes 375x553,320x553,360x560 を足して回す。ふつうの見本も同じ eval に通して、5つ以下が前と同じかを見る）
// dev-ui の自己テスト「Q4：特殊能力が多いとき（M16）」とは別に、画面をひとつずつ本当に操作して確かめる（自己テストの関数は使わない）。
// 開いた画面（見本）ごとに次を見る。
//   A. 見えている特殊能力の札の一覧（.chips[data-abilities]）：持つ数 ≤ 5 なら全部を出して「ほか」を出さない（前と同じ）。
//      6つ以上：結果カード（.rcard。結果の画面と名鑑の詳しい表示）は全部を折り返す、ほかは4つ＋「ほか◯つ」（10以上は「ほか◯個」。
//      数は 持つ数 − 4）。見える札の字は 12px 以上、札が一覧の箱からも画面の幅からもはみ出さない。札の途中で切れない（一覧が自分の中身より低くない）。
//      一覧の箱の高さは 44px 以上（押せる所）。横スクロールなし
//   B. 本物の押し方：一覧の中の「ほか◯つ」（なければ先頭の札）の中心の点を elementFromPoint で当て、その点の要素が同じ一覧の中であることを確かめてから、
//      pointer・mouse の列と click をその要素に送る。説明の札（.tip）が開き、行の数が持つ数と同じ（全部が並ぶ）で、行の名前が一覧と同じ集合、
//      札が画面の中、閉じるボタンが見えて 44px 以上、行を最後までスクロールすると最後の行が箱の中に入る。押したのがカード（名鑑のボタンなど）の中でも
//      画面が変わらない（data-screen・詳しい表示・押した一覧の親が動かない）。閉じるで札が消える
//   C. 名鑑の詳しい表示（D-130）：高さ 844px 未満ではカードの中でスクロールしてよい。見出し（.head）・結果の段（.rcard__outcome）・下のボタン（.foot）は
//      スクロールなしで画面の中に見え、互いに重ならない。カードの中を最後までスクロールすると特殊能力の一覧の最後の札が見える。ページ全体は縦スクロールしない
// 結果は { ok, text }。壊すと気づくことは、QA が dist のコピーを壊して実演した（docs/qa/log.md の T-1610）
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n) => getComputedStyle(n);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const FOLD = 5;
  const app = document.getElementById('app');

  const seen = (n) => {
    if (!n || !n.getClientRects().length) return false;
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = cs(x);
      if (c.visibility === 'hidden' || c.display === 'none') return false;
    }
    return true;
  };
  const inView = (r) => r.left >= -0.5 && r.right <= W + 0.5 && r.top >= -0.5 && r.bottom <= H + 0.5;
  const fire = (el, type, init) => {
    const C = type.indexOf('pointer') === 0 ? PointerEvent : MouseEvent;
    el.dispatchEvent(new C(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, button: 0, isPrimary: true, pointerType: 'touch' }, init)));
  };
  const press = (el, x, y) => {
    const o = { clientX: x, clientY: y };
    fire(el, 'pointerdown', o); fire(el, 'mousedown', o); fire(el, 'pointerup', o); fire(el, 'mouseup', o); fire(el, 'click', o);
  };

  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) err('横スクロール（' + de.scrollWidth + ' > ' + de.clientWidth + '）');

  const screenName = app.getAttribute('data-screen');
  // 絞り込みで外した一覧・演出の途中で札を伏せている一覧（自己テストと同じ扱い）は見ない
  const lists = $$('.chips[data-abilities]').filter((l) => seen(l) && !$$('[data-ability]', l).some((c) => !c.classList.contains('chip--fold') && !seen(c)));
  // 説明の札（.tip）が最初から開いている見本（play:ability・breakdown・note など）は、一覧が札に隠れているので押す確認をしない
  const tipOpen = !!ui.tip.current() || $$('.tip, [data-tip]').some(seen);
  let totals = [];
  for (const list of lists) {
    const ids = list.getAttribute('data-abilities').split(' ').filter(Boolean);
    const n = ids.length;
    const tag = '[' + screenName + ' ' + n + 'つ]';
    const chips = $$('[data-ability]', list);
    const shown = chips.filter(seen);
    const more = $('.chip--more', list);
    const moreSeen = seen(more);
    const inCard = !!list.closest('.rcard');
    if (chips.length !== n) err(tag + ' 札の数 ' + chips.length + '（持つ数 ' + n + '）');
    if (n <= FOLD) {
      if (more || $('.chip--fold', list)) err(tag + ' 5つ以下で省いた');
      if (shown.length !== n) err(tag + ' 5つ以下で ' + shown.length + '個しか見えない');
    } else if (inCard) {
      if (moreSeen) err(tag + ' 結果カードに「ほか」が見える');
      if (shown.length !== n) err(tag + ' 結果カードで ' + shown.length + '個しか見えない（全部 ' + n + '）');
    } else {
      const hide = n - (FOLD - 1);
      const want = 'ほか' + hide + (hide < 10 ? 'つ' : '個');
      if (!moreSeen) err(tag + ' 「ほか」が見えない');
      else if (more.textContent !== want) err(tag + ' 「' + more.textContent + '」（期待 ' + want + '）');
      if (shown.length !== FOLD - 1) err(tag + ' 見える札 ' + shown.length + '個（期待 ' + (FOLD - 1) + '）');
    }
    const box = list.getBoundingClientRect();
    const items = shown.concat(moreSeen ? [more] : []);
    items.forEach((c) => {
      const r = c.getBoundingClientRect();
      const fs = parseFloat(cs(c).fontSize);
      if (fs + 0.01 < 12) err(tag + ' 「' + c.textContent + '」の字 ' + fs + 'px');
      if (r.left < box.left - 1 || r.right > box.right + 1) err(tag + ' 「' + c.textContent + '」が一覧の横からはみ出す');
      if (r.left < -0.5 || r.right > W + 0.5) err(tag + ' 「' + c.textContent + '」が画面の横からはみ出す');
      if (c.scrollWidth > c.clientWidth + 1) err(tag + ' 「' + c.textContent + '」の字が札に入りきらない');
    });
    if (list.scrollHeight > list.clientHeight + 1) err(tag + ' 一覧が中身より低い（' + list.clientHeight + ' < ' + list.scrollHeight + '）');
    if (box.height + 0.5 < 44) err(tag + ' 一覧の高さ ' + Math.round(box.height) + 'px（44px 未満）');
    totals.push(n + '→' + shown.length + (moreSeen ? '+' + more.textContent : ''));
  }
  if (!lists.length) out.push('特殊能力の札の一覧なし');

  // C. 名鑑の詳しい表示（D-130）
  let cardNote = '';
  const rcard = $('.rcard');
  const tagC = '[roster 詳しい表示]';
  const isDetail = screenName === 'roster' && rcard && seen(rcard);
  if (isDetail) {
    const tag = tagC;
    const parts = ['.head', '.rcard__outcome', '.foot'];
    const rects = [];
    parts.forEach((s) => {
      const nodes = $$(s).filter(seen);
      if (!nodes.length) { err(tag + ' ' + s + ' が見えない'); return; }
      nodes.forEach((nd) => {
        const r = nd.getBoundingClientRect();
        rects.push({ s, r });
        if (!inView(r)) err(tag + ' ' + s + ' が画面の外（' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') + '）');
        // 祖先のスクロールの箱の中で切れていない
        for (let p = nd.parentElement; p && p !== document.body; p = p.parentElement) {
          const o = cs(p);
          if (/(auto|scroll|hidden|clip)/.test(o.overflowY)) {
            const pr = p.getBoundingClientRect();
            if (r.top < pr.top - 1 || r.bottom > pr.bottom + 1) err(tag + ' ' + s + ' が ' + p.className + ' の箱で切れる');
          }
        }
      });
    });
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i].r, b = rects[j].r;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) err(tag + ' ' + rects[i].s + ' と ' + rects[j].s + ' が重なる');
    }
    if (de.scrollHeight > de.clientHeight + 1 && H >= 553) err(tag + ' ページ全体が縦にスクロールする（' + de.scrollHeight + ' > ' + de.clientHeight + '）');
  }

  // B. 本物の押し方
  const before = { screen: screenName, html: app.innerHTML.length };
  const probed = [];
  for (const list of tipOpen ? [] : lists) {
    const ids = list.getAttribute('data-abilities').split(' ').filter(Boolean);
    const n = ids.length;
    if (!n) continue;
    const tag = '[' + screenName + ' ' + n + 'つ 押す]';
    const more = $('.chip--more', list);
    const target = seen(more) ? more : $$('[data-ability]', list).filter(seen)[0];
    if (!target) { err(tag + ' 押す札がない'); continue; }
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    await sleep(30);
    const r = target.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || x > W || y < 0 || y > H) { err(tag + ' 中心が画面の外（' + Math.round(x) + ',' + Math.round(y) + '）'); continue; }
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest('[data-abilities]') !== list) { err(tag + ' 中心の点に別の要素：' + (hit ? hit.tagName + '.' + hit.className : 'なし')); continue; }
    press(hit, x, y);
    await sleep(120);
    const tip = ui.tip.current();
    if (!tip) { err(tag + ' 説明の札が開かない'); continue; }
    const rows = $$('.tip-ability', tip);
    const rowIds = rows.map((q) => q.getAttribute('data-ability'));
    if (rows.length !== n) err(tag + ' 説明の行 ' + rows.length + '（持つ数 ' + n + '）');
    if (rowIds.slice().sort().join() !== ids.slice().sort().join()) err(tag + ' 説明の行の名前が一覧と違う');
    if (rows.some((q) => !($('.tip-ability__text', q) || { textContent: '' }).textContent.trim())) err(tag + ' 説明の文が空の行');
    const card = $('.tip__card', tip) || tip;
    const cr = card.getBoundingClientRect();
    if (!inView(cr)) err(tag + ' 説明の札が画面の外（' + [cr.left, cr.top, cr.right, cr.bottom].map(Math.round).join(',') + '）');
    const closeBtn = $('.tip__close', tip);
    if (!closeBtn || !seen(closeBtn)) err(tag + ' 閉じるボタンが見えない');
    else {
      const b = closeBtn.getBoundingClientRect();
      if (b.height + 0.5 < 44 || !inView(b)) err(tag + ' 閉じるボタン ' + Math.round(b.width) + 'x' + Math.round(b.height) + (inView(b) ? '' : '（画面の外）'));
    }
    // 行を最後までスクロールして、最後の行が箱の中に入ること
    const body = $('.tip__body', tip) || card;
    const canScroll = body.scrollHeight > body.clientHeight + 1;
    body.scrollTop = body.scrollHeight;
    await sleep(30);
    const last = rows[rows.length - 1].getBoundingClientRect();
    const bb = body.getBoundingClientRect();
    if (last.bottom > bb.bottom + 1 || last.top < bb.top - 1) err(tag + ' 最後の行が箱の外（行 ' + Math.round(last.top) + '〜' + Math.round(last.bottom) + '、箱 ' + Math.round(bb.top) + '〜' + Math.round(bb.bottom) + '）');
    // 押したことで画面が変わっていない
    if (app.getAttribute('data-screen') !== before.screen) err(tag + ' 画面が変わった：' + before.screen + ' → ' + app.getAttribute('data-screen'));
    if (!list.isConnected) err(tag + ' 押した一覧が画面から外れた');
    // 閉じる
    if (closeBtn) press(closeBtn, 0, 0);
    await sleep(60);
    if (ui.tip.current()) { ui.tip.close(); err(tag + ' 閉じるを押しても札が残る'); }
    probed.push(n + '→説明 ' + rows.length + '行' + (canScroll ? '（札の中をスクロール）' : ''));
  }

  if (isDetail) {
    const tag = tagC;
    // カードの中のスクロール：スクロールの箱を探し、最後まで動かして最後の札が見えること
    let scroller = null;
    for (let p = rcard; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(cs(p).overflowY) && p.scrollHeight > p.clientHeight + 1) { scroller = p; break; }
    }
    const inner = $$('.rcard .chips[data-abilities]').filter(seen).pop();
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
      await sleep(30);
      const sr = scroller.getBoundingClientRect();
      if (inner) {
        const lastChip = $$('[data-ability]', inner).filter(seen).pop();
        const lr = lastChip.getBoundingClientRect();
        if (lr.bottom > sr.bottom + 1 || lr.top < sr.top - 1) err(tag + ' 最後までスクロールしても特殊能力の最後の札が箱の外');
      }
      cardNote = 'カードの中をスクロール（' + scroller.clientHeight + '→' + scroller.scrollHeight + 'px）';
      scroller.scrollTop = 0;
    } else cardNote = 'スクロールなし（収まる）';
    if (H >= 844 && scroller) err(tag + ' 高さ ' + H + 'px でもカードの中をスクロールする（D-130 は 844px 以上で全部が収まる）');
  }

  const text = (bad.length ? 'NG ' + bad.join(' / ') + '\n' : '') + '札 ' + (totals.join('・') || 'なし') + (probed.length ? '。押す：' + probed.join('・') : '') + (cardNote ? '。' + cardNote : '') + (out.length ? '。' + out.join('・') : '');
  return { ok: !bad.length, text };
})()
