// 選手の名前の折れ・はみ出し（M10、T-1002、D-093 (1)、T-1003）の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs --no-build --no-extra --sizes 320x568 --name long --eval tests/flow/eval/name-fit.eval.js   （全画面・全見本。幅 320px の8文字の名前）
//   node tools/shot.mjs --no-build --no-extra --sizes 320x568 --eval tests/flow/eval/name-fit.eval.js              （名前の見本なし。「ドパ太郎」などの短い名前）
//   node tools/shot.mjs --no-build --sizes 360x640,390x844 --name long --eval tests/flow/eval/name-fit.eval.js
// dev-ui の自己テスト（Dopa.ui.nameFitProblems）とは別に、`[data-name]` を使わず、画面の文字（text node）から名前を探して調べる：
//   画面にある名前（ui.game.state の自分の選手、名鑑・チームメイトの選手、config の sim.sampleNames・sim.autoPlayerName、?name=long の見本、「ドパ太郎」）が、
//   1. 1行で出ている（Range の行の数が1）。ただし「…」で省いた名前（text-overflow: ellipsis で中身が入れ物より広い）は除く
//   2. 省いた名前は、その要素か親に title か aria-label があり、全文が入っている
//   3. 名前の文字が画面の幅（横スクロールなし）からはみ出さない（省いた名前は、入れ物の中）
//   4. 見える名前の文字が 12px 以上（幅 360px 以上のとき。U6、D-090）。幅 320px は 11px 以上を目安に件数だけ出す
//   5. 横にスクロールできない
// 見つけた名前の数（画面ごと）と、省いた数を出す。名前が1つも見つからない画面は「名前なし」と数える（合否には関係しない）。
(async () => {
  const ui = Dopa.ui;
  const params = new URLSearchParams(location.search);
  const vw = document.documentElement.clientWidth;
  const bad = [];
  const err = (m) => { if (bad.length < 30) bad.push(m); };
  const app = document.getElementById('app');
  const names = new Set(['ドパ太郎', 'ドパ球のエース君', '速水ハヤテ']);
  const add = (n) => { if (typeof n === 'string' && n.length >= 2) names.add(n); };
  try {
    const C = Dopa.config;
    add(C.sim.autoPlayerName);
    (C.sim.sampleNames || []).forEach(add);
  } catch (e) { /* なし */ }
  ['剛速球ドパ之介丸', '快足ドパ走之助丸', 'ゾーン突入彦太郎', 'リール大回転之介'].forEach(add);
  try {
    const st = ui.game && ui.game.state;
    if (st && st.player) add(st.player.name);
    if (st && st.teammates) st.teammates.forEach((t) => add(t.name));
    if (st && st.result) { add(st.result.name); (st.result.teammates || []).forEach((t) => add(t.name)); }
    if (ui.store && ui.store.players) ui.store.players.forEach((p) => add(p.name));
  } catch (e) { /* なし */ }
  // 長い名前から先に探す（短い名前が長い名前の一部のとき、長いほうで数える）
  const list = Array.from(names).sort((a, b) => b.length - a.length);

  const shown = (n) => {
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = getComputedStyle(x);
      if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
    }
    const r = n.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  };
  const labelOf = (n) => {
    for (let x = n; x && x !== document.body; x = x.parentElement) {
      const t = (x.getAttribute('title') || '') + '|' + (x.getAttribute('aria-label') || '');
      if (t !== '|') return t;
    }
    return '';
  };
  const where = (p) => (p.className && typeof p.className === 'string' ? p.tagName.toLowerCase() + '.' + p.className.split(/\s+/).join('.') : p.tagName.toLowerCase());
  let found = 0;
  let clipped = 0;
  let small = 0;
  let tiny = 0;
  const w = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) {
    const p = t.parentElement;
    if (!p || !shown(p)) continue;
    if (p.closest('[aria-hidden="true"]') && !p.closest('[data-name]')) { /* 飾りの文字も名前なら調べる */ }
    const s = t.nodeValue;
    for (const name of list) {
      let from = 0;
      let at;
      while ((at = s.indexOf(name, from)) >= 0) {
        from = at + name.length;
        found++;
        const range = document.createRange();
        range.setStart(t, at);
        range.setEnd(t, at + name.length);
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5);
        // 同じ行の rect はまとめて数える（行の top で数える）
        const tops = new Set(rects.map((r) => Math.round(r.top)));
        const cs = getComputedStyle(p);
        const isClip = cs.textOverflow === 'ellipsis' && p.scrollWidth > p.clientWidth + 1;
        const tag = where(p) + '「' + name + '」';
        if (isClip) {
          clipped++;
          const lab = labelOf(p);
          if (lab.indexOf(name) < 0) err(tag + ' を「…」で省いているが title か aria-label に全文がない');
          const pr = p.getBoundingClientRect();
          if (pr.left < -0.5 || pr.right > vw + 0.5) err(tag + ' の入れ物が画面の外 ' + Math.round(pr.left) + '〜' + Math.round(pr.right));
        } else {
          if (tops.size > 1) err(tag + ' が' + tops.size + '行に折れている');
          const last = rects[rects.length - 1];
          const first = rects[0];
          if (first && (first.left < -0.5 || last.right > vw + 0.5)) err(tag + ' が画面の幅からはみ出す ' + Math.round(first.left) + '〜' + Math.round(last.right) + '（幅 ' + vw + '）');
          // 入れ物（overflow が hidden の祖先）の中に収まる
          for (let x = p; x && x !== document.body; x = x.parentElement) {
            const c = getComputedStyle(x);
            if (c.overflowX === 'hidden' || c.overflowX === 'auto' || c.overflowX === 'scroll') {
              if (x === app || x.id === 'app') break;
              const xr = x.getBoundingClientRect();
              if (last && (last.right > xr.right + 1 || first.left < xr.left - 1) && c.overflowX === 'hidden' && !(c.textOverflow === 'ellipsis')) {
                err(tag + ' が入れ物 ' + where(x) + ' からはみ出す（' + Math.round(last.right) + ' > ' + Math.round(xr.right) + '）');
              }
              break;
            }
          }
        }
        const fs = parseFloat(cs.fontSize);
        if (fs < 12) { small++; if (vw >= 360) err(tag + ' の字が ' + fs + 'px（12px 未満）'); }
        if (fs < 11) tiny++;
      }
    }
  }
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) err('横にスクロールできる（scrollWidth ' + de.scrollWidth + ' > ' + de.clientWidth + '）');
  const label = params.get('screen') || 'title';
  return {
    ok: bad.length === 0,
    text: 'name-fit ' + label + (params.get('preset') ? ':' + params.get('preset') : '') + '（幅 ' + vw + 'px、' + (params.get('name') || '短い名前') + '）：名前 ' + found + '個（「…」で省いた ' + clipped + '・12px 未満 ' + small + '・11px 未満 ' + tiny + '）' + (found === 0 ? ' 名前なし' : '') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : ''),
  };
})()
