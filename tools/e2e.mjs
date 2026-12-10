// e2e（画面の回帰テスト）の入口。npm run e2e から呼ぶ（D-105。持ち主：e2e）
//
//   npm run e2e                         ビルドしてから全部を回す
//   npm run e2e -- --grep play          画面を絞る（後ろの引数はそのまま e2e run に渡す）
//   npm run e2e -- --target webkit-390x844
//   npm run e2e:update                  意図した見た目の変化を基準画像にする（--update-snapshots）
//   npm run e2e:targets                 画面と見本の一覧（tests/e2e/targets.json）を dist から作り直す
//   --no-build                          ビルドを省く
//
// e2e の利用統計と新しい版の確認は、ここで環境変数を付けて止める（設定ファイルでは止められない）。
// パッケージとブラウザは入れない。クラウドでは環境のセットアップスクリプト（tools/cloud-setup.sh）が入れる。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const take = (flag) => {
  const i = args.indexOf(flag);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const noBuild = take('--no-build');
const writeTargets = take('--write-targets');

const [major, minor, patch] = process.versions.node.split('.').map(Number);
const nodeOk = major > 24 || (major === 24 && minor >= 8) || (major === 22 && (minor > 22 || (minor === 22 && patch >= 3)));
if (!nodeOk) {
  console.error(`e2e: Node ${process.versions.node} では動きません（22.22.3 以上、24 系なら 24.8 以上）`);
  process.exit(2);
}

const cli = join(root, 'node_modules', 'e2e', 'dist', 'cli', 'bin.js');
if (!existsSync(cli)) {
  console.error('e2e: node_modules に e2e がありません。クラウドでは環境のセットアップスクリプト（tools/cloud-setup.sh）が入れます。');
  console.error('e2e: エージェントは自分で入れず（npm install・npm ci・npx は禁止）、このことを報告してください。');
  process.exit(2);
}

const env = { ...process.env, E2E_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', NO_UPDATE_NOTIFIER: '1' };

let runArgs = ['run', ...args];
if (writeTargets) {
  env.DOPA_WRITE_TARGETS = '1';
  runArgs = ['run', '--target', 'chromium-390x844', '--grep', '^targets$', ...args];
}

// 使うブラウザがそろっているかを先に確かめる。e2e は足りないブラウザを実行のたびに自動で取得し、
// それを止める設定がない（同梱の説明書 reference/web.mdx「Installing browsers」）。エージェントがブラウザを取得しないように、ここで止める。
// ブラウザの置き場は、次の順に探して、使うブラウザが全部そろっている最初の場所にする（T-1316）：
//   1. 環境にある PLAYWRIGHT_BROWSERS_PATH
//   2. /opt/ms-playwright（セットアップスクリプト tools/cloud-setup.sh が入れる場所。D-106）
//   3. /opt/pw-browsers（クラウドの環境にもとからあるブラウザの置き場。2026-12-09 の環境では、
//      PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright なのにそこは無く、同じ版のブラウザがここにあった）
//   4. Playwright の既定の置き場（~/.cache/ms-playwright など）
// どこにもそろっていなければ、取得せずに止まる
const { cache, missing } = pickBrowsers(runArgs);
if (cache) env.PLAYWRIGHT_BROWSERS_PATH = cache;
if (missing.length) {
  console.error(`e2e: ブラウザがありません：${missing.join('、')}`);
  console.error('e2e: クラウドでは環境のセットアップスクリプト（tools/cloud-setup.sh）が入れます。エージェントは自分で取得せず、このことを報告してください。');
  console.error('e2e: 足りない環境を外して回すときは --target で選びます（例：--target chromium-390x844）。');
  process.exit(2);
}

if (!noBuild) {
  const b = spawnSync(process.execPath, [join(root, 'tools', 'build.mjs')], { cwd: root, stdio: 'inherit', env });
  if (b.status !== 0) process.exit(b.status ?? 1);
}

// 撮る1枚を .e2e/app/ に写して、それを開かせる（e2e.config.mjs の DOPA_E2E_APP）。作業ツリーを共有するほかのエージェントが
// 回している途中で dist をビルドし直しても、撮る1枚が途中で変わらない（T-1316）。開いた1枚の sha256 を出しておく。
// DOPA_E2E_APP がすでにあれば、その1枚をそのまま開く（例：HEAD から別の場所でビルドした1枚。プロジェクトのフォルダの中に置く）
if (!env.DOPA_E2E_APP) {
  const dir = join(root, '.e2e', 'app');
  mkdirSync(dir, { recursive: true });
  for (const f of ['index.html', 'index.test.html']) {
    if (!existsSync(join(root, 'dist', f))) {
      console.error(`e2e: dist/${f} がありません（ビルドしてください）`);
      process.exit(2);
    }
    copyFileSync(join(root, 'dist', f), join(dir, f));
  }
  env.DOPA_E2E_APP = join(dir, 'index.test.html');
}
const opened = resolve(root, env.DOPA_E2E_APP);
console.log(`e2e: 開く1枚 ${relative(root, opened)}（sha256 ${createHash('sha256').update(readFileSync(opened)).digest('hex')}）`);

const r = spawnSync(process.execPath, [cli, ...runArgs], { cwd: root, stdio: 'inherit', env });
process.exit(r.status ?? 1);

// 選んだ環境（--target。なければ e2e.config.mjs の全部）のブラウザがそろっている置き場と、足りないもの。
// 環境の名前は「ブラウザ名-幅x高さ」（e2e.config.mjs）。ブラウザの版は e2e が使う playwright-core の browsers.json から読む
function pickBrowsers(list) {
  const targets = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === '--target' && list[i + 1]) targets.push(...list[++i].split(','));
    else if (a.startsWith('--target=')) targets.push(...a.slice('--target='.length).split(','));
  }
  const names = targets.length ? targets : configTargets();
  const browsers = [...new Set(names.map((n) => n.split('-')[0]))];

  const pwDir = [join(root, 'node_modules', '@e2e-dev', 'web', 'node_modules', 'playwright-core'), join(root, 'node_modules', 'playwright-core')]
    .find((d) => existsSync(join(d, 'browsers.json')));
  if (!pwDir) return { cache: null, missing: ['playwright-core の browsers.json が見つからない'] };
  const rev = Object.fromEntries(JSON.parse(readFileSync(join(pwDir, 'browsers.json'), 'utf8')).browsers.map((b) => [b.name, b.revision]));
  const dirOf = { chromium: `chromium_headless_shell-${rev['chromium-headless-shell']}`, webkit: `webkit-${rev.webkit}`, firefox: `firefox-${rev.firefox}` };

  const fallback = process.platform === 'win32'
    ? join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'ms-playwright')
    : process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Caches', 'ms-playwright')
      : join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright');
  const given = env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== '0' ? env.PLAYWRIGHT_BROWSERS_PATH : null;
  const places = [...new Set([given, ...(process.platform === 'linux' ? ['/opt/ms-playwright', '/opt/pw-browsers'] : []), fallback].filter(Boolean))];

  const lacking = (place) => browsers.filter((b) => !dirOf[b] || !existsSync(join(place, dirOf[b], 'INSTALLATION_COMPLETE')));
  const found = places.find((p) => lacking(p).length === 0);
  if (found) return { cache: found, missing: [] };
  return {
    cache: null,
    missing: lacking(places[0]).map((b) => `${b}（${dirOf[b] || '不明な環境の名前'}、探した置き場 ${places.join('・')}）`),
  };
}

// e2e.config.mjs の環境の名前（name: '...'）。設定を import すると e2e のパッケージを読み込むので、文字として読む
function configTargets() {
  const text = readFileSync(join(root, 'e2e.config.mjs'), 'utf8');
  const names = [...text.matchAll(/name:\s*'([^']+)'/g)].map((m) => m[1]);
  return names.length ? names : ['chromium', 'webkit'];
}
