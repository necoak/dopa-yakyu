// e2e（e2e.com のテストランナー）の設定。画面の回帰テストに使う（D-105。持ち主：e2e）
// 回すときは npm run e2e（tools/e2e.mjs がビルドしてから、利用統計を止めて e2e を動かす）
import { web } from '@e2e-dev/web';
import { pathToFileURL } from 'node:url';

// dist の1枚をサーバーなしで直接開く。開けるのはこのファイルのフォルダの中だけ。
// 開くのは自己テスト入りの dist/index.test.html（M11・D-108。本番の dist/index.html からは自己テストを外した）。
// どちらもビルド（node tools/build.mjs）で作る。index.test.html は git に入れない
// npm run e2e の入口（tools/e2e.mjs）は、ビルドした2枚を .e2e/app/ に写してから、その写しを開かせる（DOPA_E2E_APP）。
// 回している間にほかのエージェントがビルドし直しても、撮る1枚が途中で変わらないようにするため（T-1316）
const app = { url: pathToFileURL(process.env.DOPA_E2E_APP || 'dist/index.test.html').href };

// スマホの縦画面として撮る。e2e はタッチを模擬しない（中身はパソコンのブラウザ）。サイズ・密度・設定だけを合わせる
const phone = { deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' };
const at = (browser, width, height) => web({ browser, viewport: { width, height }, ...phone });

export default {
  tests: 'tests/e2e/**/*.e2e.mjs', // tests/index.js が拾う *.test.js とは混ざらない
  retries: 0, // 落ちたら再実行で済ませず、原因を直す
  workers: 2, // メモリの少ない環境でも回るように
  targets: [
    { name: 'chromium-390x844', engine: at('chromium', 390, 844), app },
    { name: 'chromium-360x640', engine: at('chromium', 360, 640), app },
    // 高さの低いスマホ（ブラウザのバーが出ている iPhone SE など）。W3 の「1画面に収める」の境目（D-119 (2)・D-125。T-1316 で足した）
    { name: 'chromium-375x553', engine: at('chromium', 375, 553), app },
    { name: 'webkit-390x844', engine: at('webkit', 390, 844), app },
  ],
};
