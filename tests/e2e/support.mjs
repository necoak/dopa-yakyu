// e2e のテストの共通の下ごしらえ（D-105。持ち主：e2e）
import { existsSync, readFileSync } from 'node:fs';

export const TARGETS_FILE = new URL('./targets.json', import.meta.url);

// 比較の設定。しきい値0.1・許容0画素で、揺れ0件と1文字の変化の検出を両立した（D-105 の PoC）。
// 0.26.1 は設定ファイルの expect でまとめて決められないので、ここから渡す。通すために緩めない
export const SHOT = { threshold: 0.1, maxDiffPixels: 0 };

// D-190 (3)（PO の決定。暫定）：play-velocity-kids・play-velocity-junior の2見本は、chromium-390x844 だけで
// 読み込みごとに2通りの描き方になる（2〜3画素。アニメなし・配置は同じ）。その2見本・その環境に限って許す画素を10までにする。
// T-1609（PO の決定、2026-12-19）：play-rank-down・play-grandslam も同じ種類（角の丸みのにじみが読み込みごとに2通り、1画素。
// HEAD でも起き、待っても変わらない）なので、chromium-390x844 に限って同じく10までにする。
// しきい値とほかの見本・環境は SHOT のまま。広げない（広げるときは PO の決定が要る）
const ALLOW = [
  {
    names: ['play-velocity-kids', 'play-velocity-junior', 'play-rank-down', 'play-grandslam'],
    browser: 'chromium',
    width: 390,
    height: 844,
    maxDiffPixels: 10,
  },
];

// 見本の名前と環境（ブラウザの名前・窓の大きさ）から比較の設定を返す。e2e 0.26.1 にはテストから環境の名前を読む口がないので、
// ブラウザの名前（browser.name）と窓の大きさで chromium-390x844 を見分ける
export function shotFor(name, browserName, width, height) {
  const a = ALLOW.find((x) => x.names.includes(name) && x.browser === browserName && x.width === width && x.height === height);
  return a ? { ...SHOT, maxDiffPixels: a.maxDiffPixels } : SHOT;
}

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
    // 自己テスト入りの1枚（D-108）。index.html（本番）は ?selftest が動かず、自己テストの結果を待ったまま30秒で落ちる（T-1316 で直した）
    path: `index.test.html?screen=${encodeURIComponent(t.screen)}${t.preset ? `&preset=${encodeURIComponent(t.preset)}` : ''}&selftest`,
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
    // WebKit は file:// のページの例外の中身を隠し、message を「Script error.」にする（T-1316 で確かめた）。
    // 記録は残るので合否は変わらない。中身は trace.md の「App log」（uncaught error）にある
    addEventListener('error', (e) => w.__dopaProblems.push(`例外: ${e.message || e}${e.message === 'Script error.' ? '（中身は trace.md の App log）' : ''}`));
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

// ?selftest の結果（html[data-selftest] と pre#selftest-result）を待って読む。横スクロールと記録した問題も返す
export async function readSelftest(browser, { timeoutMs = 30_000 } = {}) {
  const until = Date.now() + timeoutMs;
  let state = null;
  while (Date.now() < until) {
    state = await browser.evaluate(() => document.documentElement.getAttribute('data-selftest'));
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

// ページの準備（html[data-ready="1"]）を待つ
export async function waitReady(browser, { timeoutMs = 30_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await browser.evaluate(() => document.documentElement.getAttribute('data-ready') === '1')) return;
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
