// T-1705（M17、D-198。企画書 S2）：タイトルのシリーズの案内を、見本に頼らず hostname の表で確かめる。
// shot.mjs の --eval で動かす（検査用の1枚。どの画面のページでもよい。終わりに元の画面へ戻す）：
//   node tools/shot.mjs --no-build --no-extra --sizes 360x640 title --eval tests/flow/eval/series-m17.eval.js
//
// ui.show('title', { seriesHost: h }) は見本と同じ道（title.js が ctx.seriesHost を ui.series.kind に渡す）。
// ここでは見本の名前（series-link・moved）を使わず、いろいろな hostname を直接渡して、DOM に出るものを見る。
// ctx に seriesHost を入れないときは location.hostname（この検査のページは file:// なので何も出ない）。
// 本物の location.hostname での確認は、ローカルの HTTPS サーバーと Chrome の --host-resolver-rules で別にやった（docs/qa/log.md の T-1705）。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const name = ui.currentScreen();
  const cur = ui.currentContext();
  const LINK = 'ドパシリーズのほかのゲーム';
  const MOVED = '新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）';
  const table = [
    ['dopa-games.pages.dev', 'link'], ['x.dopa-games.pages.dev', 'link'], ['a.b.pages.dev', 'link'], ['DOPA-GAMES.PAGES.DEV', 'link'],
    ['necoak.github.io', 'moved'], ['example.github.io', 'moved'],
    ['', null], ['localhost', null], ['127.0.0.1', null], ['[::1]', null], ['pages.dev', null], ['github.io', null],
    ['xpages.dev', null], ['xgithub.io', null], ['example.github.io.test', null], ['example.pages.dev.local', null],
    ['pages.dev.example.com', null], ['dopa-games.pages.dev:8080', null], ['192.168.0.10', null],
  ];
  try {
    for (const [host, want] of table) {
      ui.show('title', Object.assign({}, ui.context(), { seriesHost: host }));
      const root = document.getElementById('app');
      const nodes = root.querySelectorAll('[data-series]');
      const got = nodes.length ? nodes[0].getAttribute('data-series') : null;
      if (nodes.length > 1) err(`${JSON.stringify(host)}：案内が ${nodes.length} 個`);
      if (got !== want) { err(`${JSON.stringify(host)}：${got}（${want} のはず）`); continue; }
      if (ui.series.kind(host) !== want) err(`${JSON.stringify(host)}：ui.series.kind が ${ui.series.kind(host)}`);
      if (root.querySelectorAll('.title__series').length !== (want ? 1 : 0)) err(`${JSON.stringify(host)}：.title__series の数が合わない`);
      if (want === 'link') {
        const a = nodes[0];
        if (a.tagName !== 'A' || a.getAttribute('href') !== '../' || a.textContent !== LINK || a.hasAttribute('target')) err(`${host}：リンクの形が違う（${a.outerHTML}）`);
        if (a.href !== new URL('../', location.href).href) err(`${host}：解決した href が ../ でない`);
      } else if (want === 'moved') {
        const p = nodes[0];
        if (p.tagName === 'A' || p.hasAttribute('href') || p.querySelector('a, [href]') || p.closest('a, [href]')) err(`${host}：リンクになっている`);
        if (p.textContent !== MOVED) err(`${host}：文が違う（${p.textContent}）`);
      }
      // 「はじめる」より小さい・横にはみ出さない
      if (want) {
        const n = nodes[0];
        const startSpan = root.querySelector('[data-action="start"] span:not(.icon)') || root.querySelector('[data-action="start"]');
        const fs = parseFloat(getComputedStyle(n).fontSize);
        const big = parseFloat(getComputedStyle(startSpan).fontSize);
        if (!(fs < big) || fs < 12) err(`${host}：字 ${fs}px、はじめる ${big}px`);
        if (document.documentElement.scrollWidth > window.innerWidth + 1) err(`${host}：横スクロールがある`);
      }
      // 「はじめる」「選手名鑑」「遊び方」「ver」はそのまま
      if (!root.querySelector('[data-action="start"]') || !root.querySelector('[data-version]')) err(`${host}：はじめる／ver がない`);
    }
    // 文字でない hostname
    for (const bogus of [null, 42, {}, [], true]) {
      if (ui.series.kind(bogus) !== null) err(`kind(${JSON.stringify(bogus)}) が null でない`);
    }
    // ctx に seriesHost がない（ふつうのタイトル）：この検査のページの location.hostname
    ui.show('title', ui.context());
    const here = (() => { try { return location.hostname; } catch (e) { return null; } })();
    const want = ui.series.kind(here);
    const n = document.getElementById('app').querySelectorAll('[data-series]').length;
    if (n !== (want ? 1 : 0)) err(`seriesHost なし：hostname「${here}」で [data-series] が ${n} 個`);
  } finally {
    try { ui.show(name, cur || undefined); } catch (e) { err('元の画面へ戻せなかった：' + e.message); }
  }
  return bad.length ? { ok: false, bad } : { ok: true, note: `${table.length} 通りの hostname で、案内の出し分け・href・文・字の大きさが合う` };
})()
