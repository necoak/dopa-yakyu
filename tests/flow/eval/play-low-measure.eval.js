// プレイ画面の低い高さでの収まりと下限の独立の確認（T-1220、D-137）。T-1217 で QA が書いた。shot.mjs の --eval で動かす：
//   node tools/shot.mjs play --no-build --sizes 375x553,320x553,360x553,390x664 --eval tests/flow/eval/play-low-measure.eval.js
// 見本ごとに、最小の字の大きさ（葉の要素）、スピンのボタンの高さ、押すものの 44px 未満、ui.fitProblems、箱の中のあふれ、横あふれを JSON で出す。
// 注意：shot.mjs の --eval は自己テストを走らせたあとのページで動く（ふだんの読み込み直後と同じ値を見るときは、別に開いて測る）。
// 結果（T-1217）：375x553 は 65 見本すべて収まる（字 12px 以上、スピン 44px）。320x553 は play:velocity-miss だけ約 6px 窓の下へはみ出す
// （直す前は約 11px。高さ 560px 未満で、PO の暫定の決定「高さ 560 以上は収める」の外）。幅 320px のリールの成績ラベルは 10.56px（直す前と同じ）。
(() => {
  const app = document.getElementById('app');
  const vis = (n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.01; };
  // 文字：葉の要素（子の要素なしで文字をもつもの）の最小の字の大きさ
  let minFont = 99, minFontEl = '';
  const sizes = {};
  document.querySelectorAll('#app *').forEach((n) => {
    if (!vis(n)) return;
    const own = Array.from(n.childNodes).filter((c) => c.nodeType === 3 && c.textContent.trim()).length;
    if (!own) return;
    const f = parseFloat(getComputedStyle(n).fontSize);
    sizes[f] = (sizes[f] || 0) + 1;
    if (f < minFont) { minFont = f; minFontEl = (n.className && n.className.baseVal === undefined ? String(n.className).split(' ')[0] : n.tagName) + ':' + n.textContent.trim().slice(0, 8); }
  });
  // 押すもの
  const taps = [];
  document.querySelectorAll('#app button, #app a[href], #app [role="button"], #app input, #app select').forEach((n) => {
    if (!vis(n)) return;
    const r = n.getBoundingClientRect();
    taps.push(((n.className && typeof n.className === 'string' ? n.className.split(' ')[0] : n.tagName) || n.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height * 10) / 10);
  });
  const small = taps.filter((t) => parseFloat(t.split('x')[1]) < 43.99);
  const spin = document.querySelector('.play__spin');
  const spinH = spin ? Math.round(spin.getBoundingClientRect().height * 10) / 10 : null;
  // はみ出し
  const fit = Dopa.ui.fitProblems ? Dopa.ui.fitProblems(app) : [];
  const scr = Array.from(document.querySelectorAll('#app .scroll, #app .body')).filter((n) => n.scrollHeight > n.clientHeight + 1).map((n) => n.className + ' +' + (n.scrollHeight - n.clientHeight));
  const doc = document.documentElement;
  const hs = doc.scrollWidth > doc.clientWidth;
  const out = { w: innerWidth, h: innerHeight, minFont, minFontEl, spinH, smallTaps: small.slice(0, 6), fit: fit.slice(0, 3), scr, hs, appH: Math.round(app.getBoundingClientRect().height), docScrollH: doc.scrollHeight };
  return { ok: fit.length === 0 && !hs && scr.length === 0, text: JSON.stringify(out) };
})()
