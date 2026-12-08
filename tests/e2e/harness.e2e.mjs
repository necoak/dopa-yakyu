// 下ごしらえ（support.mjs の guard）が効いているかの対照（D-105。持ち主：e2e）
// e2e の版を上げたときなどに、網や固定が黙って外れて「0件で合格」になるのを防ぐ
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { APP_PAGE, guard, waitReady } from './support.mjs';

test('harness net', async ({ app, browser }) => {
  const net = await guard(browser);
  await app.open(APP_PAGE);
  await waitReady(browser);
  await browser.evaluate(() => {
    console.error('わざとのエラー');
    setTimeout(() => {
      throw new Error('わざとの例外');
    }, 0);
    new Image().src = 'https://example.invalid/harness.png';
    fetch('https://example.invalid/harness').catch(() => {});
  });
  await new Promise((r) => setTimeout(r, 1500));
  const problems = await browser.evaluate(() => window.__dopaProblems);
  expect(problems.some((p) => p.includes('わざとのエラー'))).toBe(true);
  // 例外は捕まえられるが、本文は環境によって違う。WebKit は file:// のページの例外を「Script error.」にして本文を伏せる
  // （切り分け：ページの中の <script> から投げても同じ。Chromium は「Uncaught Error: わざとの例外」）。
  // 捕まえているかどうかが対照の目的なので、本文は WebKit の伏せ字も通す。網そのものは緩めない
  expect(problems.some((p) => p.startsWith('例外: ') && (p.includes('わざとの例外') || p.includes('Script error.')))).toBe(true);
  expect(net.some((n) => n.endsWith('https://example.invalid/harness.png'))).toBe(true); // 画像
  expect(net.some((n) => n.endsWith('https://example.invalid/harness'))).toBe(true); // fetch
});

test('harness activation', async ({ app, browser }) => {
  await guard(browser);
  await app.open(APP_PAGE);
  await waitReady(browser);
  // e2e の evaluate はページを「操作の直後」にする。固定が効いていれば、ここで読む値は false のまま
  const act = await browser.evaluate(() => [navigator.userActivation.isActive, navigator.userActivation.hasBeenActive]);
  expect(act).toEqual([false, false]);
});
