// 全画面と全見本を開き、自己テストの合否・横スクロール・例外・外部への通信を確かめてから、基準画像と比べる（D-105。持ち主：e2e）
// プレイ画面は shot.mjs と同じく、360×640 の環境で 360×560 も撮る
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { SHOT, guard, loadTargets, readSelftest, settle, shotFor } from './support.mjs';

function check(r, net) {
  expect.soft(r.failed).toEqual([]); // 自己テストの不合格
  expect.soft(r.scrollWidth).toBeLessThanOrEqual(r.innerWidth); // 横スクロール
  expect.soft([...r.problems, ...net]).toEqual([]); // 例外・console.error・外部への通信
}

for (const t of loadTargets()) {
  test(t.name, async ({ app, screen, browser }) => {
    const net = await guard(browser);
    await app.open(t.path);
    const r = await readSelftest(browser);
    check(r, net);
    await settle(browser);
    await expect(screen).toHaveScreenshot(`${t.name}.png`, shotFor(t.name, browser.name, r.innerWidth, r.innerHeight)); // D-190 (3) の2見本だけ別

    if (t.screen === 'play' && r.innerWidth === 360 && r.innerHeight === 640) {
      await browser.setViewport({ width: 360, height: 560 });
      await app.open(t.path);
      const short = await readSelftest(browser);
      check(short, net);
      await settle(browser);
      await expect(screen).toHaveScreenshot(`${t.name}-360x560.png`, SHOT);
    }
  });
}
