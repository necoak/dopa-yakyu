'use strict';
// T-1702（D-198、docs/api.md 21.2）：dist の版の印の回帰テスト。
// 本番の1枚 dist/index.html の <head> の中に <meta name="dopa-version" content="（config.meta.version）"> が
// ちょうど1つあることを保つ。ハブの公開の仕組みがこれを読む。
// 版はこのテストも src/engine/config.js を node:vm で評価して読む（版の数字をここに書かない）。
//
// dist は `node tools/build.mjs` が作る。無ければ、このテストが一度だけビルドする。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const MAIN = path.join(ROOT, 'dist', 'index.html');
const TEST_PAGE = path.join(ROOT, 'dist', 'index.test.html');
const CONFIG = path.join(ROOT, 'src', 'engine', 'config.js');
const TEMPLATE = path.join(ROOT, 'src', 'index.html');
const BUILD = path.join(ROOT, 'tools', 'build.mjs');

const META_RE = /<meta\s+name="dopa-version"\s+content="([^"]*)"\s*>/g;

function configVersion(file = CONFIG) {
  const sandbox = { Dopa: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  return sandbox.Dopa.config.meta.version;
}

function ensureBuilt() {
  if (fs.existsSync(MAIN) && fs.existsSync(TEST_PAGE)) return true;
  const r = spawnSync(process.execPath, [BUILD], { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 && fs.existsSync(MAIN) && fs.existsSync(TEST_PAGE);
}

const built = ensureBuilt();
const read = (p) => fs.readFileSync(p, 'utf8');

// <script>…</script> の中身を空にした HTML（script の中の文字を数えないため）
function withoutScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>');
}

test('config.meta.version は版の形（^\\d+\\.\\d+(\\.\\d+)?$）', () => {
  const v = configVersion();
  assert.equal(typeof v, 'string');
  assert.match(v, /^\d+\.\d+(\.\d+)?$/);
});

for (const [label, file] of [['本番 dist/index.html', MAIN], ['検査用 dist/index.test.html', TEST_PAGE]]) {
  test(`${label}：dopa-version の meta が </head> より前にちょうど1つあり、content が config の版`, { skip: !built }, () => {
    const html = read(file);
    const headEnd = html.indexOf('</head>');
    const headStart = html.indexOf('<head>');
    assert.ok(headStart >= 0 && headEnd > headStart, '<head>…</head> が見つかりません');
    const all = [...html.matchAll(META_RE)];
    assert.equal(all.length, 1, `dopa-version の meta が ${all.length} 個あります`);
    assert.equal((html.match(/name="dopa-version"/g) || []).length, 1, 'name="dopa-version" の文字がほかにもあります');
    const m = all[0];
    assert.ok(m.index > headStart && m.index < headEnd, 'dopa-version の meta が <head> の中にありません');
    assert.equal(m[1], configVersion(), 'content が config.meta.version と違います');
  });

  test(`${label}：dopa-version の meta は <script> の中にない`, { skip: !built }, () => {
    const html = read(file);
    assert.equal([...withoutScripts(html).matchAll(META_RE)].length, 1, 'script の外にちょうど1つではありません');
    const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
    for (const s of scripts) assert.ok(!s.includes('dopa-version'), 'script の中に dopa-version があります');
  });
}

test('src/index.html と tools/build.mjs に版の数字を書いていない（目印から作る）', () => {
  const v = configVersion();
  const template = read(TEMPLATE);
  assert.equal((template.match(/<!-- @@DOPA_VERSION_META@@ -->/g) || []).length, 1, '目印がちょうど1つではありません');
  assert.ok(!template.includes('dopa-version'), 'src/index.html に dopa-version の meta が直書きされています');
  const head = template.slice(template.indexOf('<head>'), template.indexOf('</head>'));
  assert.ok(head.includes('<!-- @@DOPA_VERSION_META@@ -->'), '目印が <head> の中にありません');
  const build = read(BUILD);
  assert.ok(!build.includes(`'${v}'`) && !build.includes(`"${v}"`), 'tools/build.mjs に版の文字が直書きされています');
});

// 版が形に合わないとビルドを止める。src と tools を一時ディレクトリに写し、config.js の版だけを壊して走らせる
function buildWithVersion(versionLiteral) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dopa-version-'));
  try {
    fs.cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'tools'), path.join(dir, 'tools'), { recursive: true });
    const cfg = path.join(dir, 'src', 'engine', 'config.js');
    const text = fs.readFileSync(cfg, 'utf8');
    const replaced = text.replace(/(meta:\s*\{\s*version:\s*)'[^']*'/, `$1${versionLiteral}`);
    assert.notEqual(replaced, text, 'config.js の meta.version を置き換えられませんでした');
    fs.writeFileSync(cfg, replaced);
    const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'build.mjs')], { cwd: dir, encoding: 'utf8' });
    return { status: r.status, stderr: r.stderr, wrote: fs.existsSync(path.join(dir, 'dist', 'index.html')) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

for (const [label, literal] of [
  ['形に合わない（1.2.3.4）', "'1.2.3.4'"],
  ['形に合わない（v1.0）', "'v1.0'"],
  ['文字列でない（数）', '1.5'],
]) {
  test(`config の版が${label}ときはビルドを止める`, () => {
    const r = buildWithVersion(literal);
    assert.notEqual(r.status, 0, 'ビルドが止まりませんでした');
    assert.match(r.stderr, /ビルド失敗: .*meta\.version/);
    assert.equal(r.wrote, false, 'dist が書かれています');
  });
}
