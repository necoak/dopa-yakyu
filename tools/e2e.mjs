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
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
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
// クラウドでは、セットアップスクリプトがブラウザを /opt/ms-playwright に入れる
if (!env.PLAYWRIGHT_BROWSERS_PATH && process.platform === 'linux' && existsSync('/opt/ms-playwright')) {
  env.PLAYWRIGHT_BROWSERS_PATH = '/opt/ms-playwright';
}

let runArgs = ['run', ...args];
if (writeTargets) {
  env.DOPA_WRITE_TARGETS = '1';
  runArgs = ['run', '--target', 'chromium-390x844', '--grep', '^targets$', ...args];
}

// 使うブラウザがそろっているかを先に確かめる。e2e は足りないブラウザを実行のたびに自動で取得し、
// それを止める設定がない（同梱の説明書 reference/web.mdx「Installing browsers」）。エージェントがブラウザを取得しないように、ここで止める
const missing = missingBrowsers(runArgs);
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

const r = spawnSync(process.execPath, [cli, ...runArgs], { cwd: root, stdio: 'inherit', env });
process.exit(r.status ?? 1);

// 選んだ環境（--target。なければ e2e.config.mjs の全部）のブラウザのうち、入っていないもの。
// 環境の名前は「ブラウザ名-幅x高さ」（e2e.config.mjs）。ブラウザの版は e2e が使う playwright-core の browsers.json から読む
function missingBrowsers(list) {
  const targets = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === '--target' && list[i + 1]) targets.push(...list[++i].split(','));
    else if (a.startsWith('--target=')) targets.push(...a.slice('--target='.length).split(','));
  }
  const names = targets.length ? targets : ['chromium-390x844', 'chromium-360x640', 'webkit-390x844'];
  const browsers = [...new Set(names.map((n) => n.split('-')[0]))];

  const pwDir = [join(root, 'node_modules', '@e2e-dev', 'web', 'node_modules', 'playwright-core'), join(root, 'node_modules', 'playwright-core')]
    .find((d) => existsSync(join(d, 'browsers.json')));
  if (!pwDir) return ['playwright-core の browsers.json が見つからない'];
  const rev = Object.fromEntries(JSON.parse(readFileSync(join(pwDir, 'browsers.json'), 'utf8')).browsers.map((b) => [b.name, b.revision]));
  const dirOf = { chromium: `chromium_headless_shell-${rev['chromium-headless-shell']}`, webkit: `webkit-${rev.webkit}`, firefox: `firefox-${rev.firefox}` };

  const cache = env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== '0'
    ? env.PLAYWRIGHT_BROWSERS_PATH
    : process.platform === 'win32'
      ? join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'ms-playwright')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Caches', 'ms-playwright')
        : join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright');
  return browsers
    .filter((b) => !dirOf[b] || !existsSync(join(cache, dirOf[b], 'INSTALLATION_COMPLETE')))
    .map((b) => `${b}（${dirOf[b] || '不明な環境の名前'}、置き場 ${cache}）`);
}
