// 下ごしらえ（support.mjs の guard）が効いているかの対照（D-105。持ち主：e2e）
// e2e の版を上げたときなどに、網や固定が黙って外れて「0件で合格」になるのを防ぐ
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { guard, waitReady } from './support.mjs';

test('harness net', async ({ app, browser }) => {
  const net = await guard(browser);
  await app.open('index.html');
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
  // WebKit は file:// のページの例外の中身を「Script error.」に隠す（support.mjs の guard）。記録されたことを確かめる
  expect(problems.some((p) => p.includes('わざとの例外') || p.startsWith('例外: Script error.'))).toBe(true);
  expect(net.some((n) => n.endsWith('https://example.invalid/harness.png'))).toBe(true); // 画像
  expect(net.some((n) => n.endsWith('https://example.invalid/harness'))).toBe(true); // fetch
});

test('harness activation', async ({ app, browser }) => {
  await guard(browser);
  await app.open('index.html');
  await waitReady(browser);
  // e2e の evaluate はページを「操作の直後」にする。固定が効いていれば、ここで読む値は false のまま
  const act = await browser.evaluate(() => [navigator.userActivation.isActive, navigator.userActivation.hasBeenActive]);
  expect(act).toEqual([false, false]);
});
