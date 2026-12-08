// e2e のテストの共通の下ごしらえ（D-105。持ち主：e2e）
import { existsSync, readFileSync } from 'node:fs';

export const TARGETS_FILE = new URL('./targets.json', import.meta.url);

// app.open(path) の path は app.url からの相対で解かれる（同梱の説明書 reference/app.mdx の open）。
// app.url は dist/index.test.html（M11・D-108）なので、ここも同じ1枚を名ざす。
// index.html と書くと本番の1枚（自己テストなし）が開き、自己テストが終わらないまま基準画像が書かれる
export const APP_PAGE = 'index.test.html';

// 比較の設定。しきい値0.1・許容0画素で、揺れ0件と1文字の変化の検出を両立した（D-105 の PoC）。
// 0.26.1 は設定ファイルの expect でまとめて決められないので、ここから渡す。通すために緩めない
export const SHOT = { threshold: 0.1, maxDiffPixels: 0 };

// listScreens() と listPresets() から、撮る対象の一覧を作る（画面ごとに、画面そのもの → 見本の順）
export function toTargets({ screens, presets }) {
  const out = [];
  for (const screen of screens) {
    out.push({ screen, preset: null });
    for (const p of presets) if (p.screen === screen) out.push({ screen, preset: p.preset });
  }
  return out;
}

// 画面と見本の一覧（npm run e2e:targets で dist から作り直す。targets.e2e.mjs が実物との食い違いを検査する）
export function loadTargets() {
  if (!existsSync(TARGETS_FILE)) return []; // targets.e2e.mjs が落ちて、npm run e2e:targets で作るよう知らせる
  return JSON.parse(readFileSync(TARGETS_FILE, 'utf8')).map((t) => ({
    ...t,
    name: t.preset ? `${t.screen}-${t.preset}` : t.screen,
    path: `${APP_PAGE}?screen=${encodeURIComponent(t.screen)}${t.preset ? `&preset=${encodeURIComponent(t.preset)}` : ''}&selftest`,
  }));
}

// app.open の前に呼ぶ。返す配列に、外部への通信（止めたもの）が入る。
// - 例外、Promise の拒否、console.error を window.__dopaProblems に記録する（e2e には page.on('console') がない）
// - http・https・ws・wss の通信はすべて止めて記録する（dist は外部を参照しない。D-035・D-105）
// - e2e（の中の Playwright）がページで処理を動かすと、ページは「ユーザーの操作の直後」になる。
//   音や振動の自己テストが崩れるので、navigator.userActivation を「操作なし」に固定する（active: true は対照の実験用）
export async function guard(browser, { active = false } = {}) {
  const net = [];
  await browser.route(/^(https?|wss?):/, async (route) => {
    const r = route.request;
    net.push(`外部への通信: ${typeof r?.url === 'function' ? r.url() : (r?.url ?? String(r))}`);
    await route.abort();
  });
  await browser.addInitScript((act) => {
    const w = window;
    w.__dopaProblems = [];
    addEventListener('error', (e) => w.__dopaProblems.push(`例外: ${e.message || e}`));
    addEventListener('unhandledrejection', (e) => w.__dopaProblems.push(`Promise の拒否: ${String(e.reason)}`));
    const original = console.error.bind(console);
    console.error = (...a) => {
      w.__dopaProblems.push(`console.error: ${a.map(String).join(' ')}`);
      original(...a);
    };
    Object.defineProperty(navigator, 'userActivation', {
      value: { isActive: act, hasBeenActive: act },
      configurable: true,
      writable: true,
    });
  }, active);
  return net;
}

// ヘッドレスの WebKit では、新しいページの初めのうち requestAnimationFrame のコールバックが呼ばれないことがある。
// 自己テストもページの準備も rAF 待ち（selftest.js の nextFrame）を挟むので、そこで止まったままになる。
// 待っている間に1フレーム分を要求すると動き出す（切り分け：要求ありは5件とも1秒台、要求なしは同じ5件のうち2件が20秒で終わらない）。
// 空のコールバックを足すだけで、画面の見た目も自己テストの中身も変えない。しきい値の緩めや塗りつぶしではない

// ?selftest の結果（html[data-selftest] と pre#selftest-result）を待って読む。横スクロールと記録した問題も返す
export async function readSelftest(browser, { timeoutMs = 30_000 } = {}) {
  const until = Date.now() + timeoutMs;
  let state = null;
  while (Date.now() < until) {
    state = await browser.evaluate(() => {
      requestAnimationFrame(() => {});
      return document.documentElement.getAttribute('data-selftest');
    });
    if (state === 'pass' || state === 'fail') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const r = await browser.evaluate(() => {
    const pre = document.getElementById('selftest-result');
    const st = pre && pre.textContent ? JSON.parse(pre.textContent) : null;
    return {
      failed: st ? st.results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.detail}`) : null,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
      innerHeight,
      problems: window.__dopaProblems || ['記録がない（guard を呼んでいない）'],
    };
  });
  if (r.failed === null) r.failed = [state === 'pass' || state === 'fail' ? '自己テストの結果が読めない' : `自己テストが ${timeoutMs / 1000} 秒で終わらない`];
  return r;
}

// ページの準備（html[data-ready="1"]）を待つ。待っている間の rAF の要求は readSelftest と同じ理由
export async function waitReady(browser, { timeoutMs = 30_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const done = await browser.evaluate(() => {
      requestAnimationFrame(() => {});
      return document.documentElement.getAttribute('data-ready') === '1';
    });
    if (done) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`ページの準備が ${timeoutMs / 1000} 秒で終わらない`);
}

// 撮る直前に呼ぶ。自己テストがボタンを操作した跡（フォーカスの枠）は回によって残ったり消えたりするので、
// フォーカスを外し、描き終わるのを待つ（M9 の「伸び×」のボタンで、枠のある回とない回があった）。
// 画面そのものの見た目は変えない。通すための塗りつぶしやしきい値の緩めには使わない
export async function settle(browser) {
  await browser.evaluate(() => new Promise((done) => {
    const el = document.activeElement;
    if (el && el !== document.body && typeof el.blur === 'function') el.blur();
    requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
  }));
}
