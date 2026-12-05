#!/usr/bin/env node
// ドパ球のビルド。src/ を読み、CSS と JavaScript をすべて埋め込んだ dist/index.html を1枚作る。
// Node.js の標準機能だけを使う。出力にタイムスタンプなどの揺れる値を入れず、毎回同じ結果にする。
//
// 使い方: node tools/build.mjs [--no-minify]
//
// 小さくする変換（既定で行う。--no-minify で行わない）。中身は tools/minify.mjs（回帰テストは tests/build/minify.test.js）
// - CSS: コメントを消し、空白をまとめ、{ } ; , の前後と : のあとの空白を消す。文字列の中は変えない
// - JS: 行コメントとブロックコメントを消し、行頭の字下げと行末の空白を消す。改行は消さない
//   （自動セミコロン挿入の意味を変えないため。行番号も src と同じに保ち、エラーの「ファイル名:行」がそのまま使える）。
//   文字列・テンプレート文字列・正規表現の中は変えない。変換後に構文として読めるかを確かめ、読めなければビルドを止める
//
// 埋め込みの約束
// - テンプレート: src/index.html。目印 <!-- @@DOPA_STYLES@@ --> と <!-- @@DOPA_SCRIPTS@@ --> を各1つ置く
// - CSS: src/styles/order.json の順。order.json がなければ src/styles/ 直下の *.css を名前順
// - スクリプト: src/engine/order.json → src/ui/order.json の順（各ディレクトリからの相対ファイル名の配列）
//   order.json がないときは空の配列として扱う。モジュールではなく普通のスクリプトとして埋め込む

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { minifyCss, minifyJs, checkJs, MinifyError } from './minify.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const TEMPLATE = join(SRC, 'index.html');
const OUT_DIR = join(ROOT, 'dist');
const OUT = join(OUT_DIR, 'index.html');

const MARK_STYLES = '<!-- @@DOPA_STYLES@@ -->';
const MARK_SCRIPTS = '<!-- @@DOPA_SCRIPTS@@ -->';

const warnings = [];

function fail(message) {
  console.error(`ビルド失敗: ${message}`);
  process.exit(1);
}

function rel(p) {
  return relative(ROOT, p).split(sep).join('/');
}

// 改行を LF にそろえ、BOM を外し、末尾の改行を1つにする
function readText(path) {
  let text = readFileSync(path, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.replace(/\r\n?/g, '\n');
  return text.replace(/\s+$/, '') + '\n';
}

// order.json を読む。ないときは null を返す
function readOrder(dir) {
  const path = join(dir, 'order.json');
  if (!existsSync(path)) return null;
  let list;
  try {
    list = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    fail(`${rel(path)} が JSON として読めません（${e.message}）`);
  }
  if (!Array.isArray(list) || !list.every((x) => typeof x === 'string' && x.length > 0)) {
    fail(`${rel(path)} は文字列の配列にしてください`);
  }
  const seen = new Set();
  for (const name of list) {
    const norm = posix.normalize(name.replace(/\\/g, '/'));
    if (norm.startsWith('../') || norm === '..' || posix.isAbsolute(norm)) {
      fail(`${rel(path)} の "${name}" はディレクトリの外を指しています`);
    }
    if (seen.has(norm)) fail(`${rel(path)} に "${name}" が2回あります`);
    seen.add(norm);
  }
  return list;
}

// ディレクトリ以下の指定拡張子のファイルを相対パスで返す（名前順）
function listFiles(dir, ext) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(ext)) out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

// order.json に従ってファイルを集める。載っていないファイルは警告する
function collect(dir, ext, { fallbackToAll }) {
  const order = readOrder(dir);
  const present = listFiles(dir, ext);
  let names;
  if (order === null) {
    names = fallbackToAll ? present : [];
    if (!fallbackToAll && existsSync(dir)) {
      warnings.push(`${rel(join(dir, 'order.json'))} がないため、${rel(dir)}/ のスクリプトは埋め込みません`);
    }
  } else {
    names = order;
    const listed = new Set(order.map((n) => posix.normalize(n.replace(/\\/g, '/'))));
    for (const p of present) {
      if (!listed.has(p)) warnings.push(`${rel(join(dir, p))} は order.json に載っていないため埋め込みません`);
    }
  }
  return names.map((name) => {
    const path = join(dir, name);
    if (!existsSync(path)) fail(`${rel(join(dir, 'order.json'))} にある ${name} が見つかりません`);
    return { path, name: rel(path), text: readText(path) };
  });
}

// ---- 小さくする変換（tools/minify.mjs）----

// 変換の失敗（MinifyError）はビルド失敗として止める
function minifyOrFail(fn, ...args) {
  try {
    return fn(...args);
  } catch (e) {
    if (e instanceof MinifyError) fail(e.message);
    throw e;
  }
}

// 埋め込み先のタグを途中で閉じてしまう並び（</script や </style）を無害にする。
// JS の文字列・正規表現・コメントの中では <\/ は </ と同じ意味になる
function escapeForTag(text, tag, name) {
  if (text.includes('<!--')) {
    warnings.push(`${name} に <!-- があります。HTML の解析を乱すことがあるので避けてください`);
  }
  const re = new RegExp(`</(${tag})`, 'gi');
  return text.replace(re, '<\\/$1');
}

function cssBlock(files, minify) {
  if (files.length === 0) return '';
  const body = files
    .map((f) => {
      const text = minify ? minifyOrFail(minifyCss, f.text, f.name) : f.text;
      return `/* ---- ${f.name} ---- */\n${escapeForTag(text, 'style', f.name)}`;
    })
    .join('\n');
  return `<style>\n${body}</style>`;
}

function scriptBlock(files, minify) {
  // ファイルごとに <script> を分ける。1つのファイルの例外がほかのファイルの読み込みを止めないようにし、
  // sourceURL でエラーの出どころをファイル名で分かるようにする。
  // 見出しのコメントは1行目に置き、ファイルの1行目が <script> の2行目になるよう行を合わせる
  return files
    .map((f) => {
      let text = f.text;
      if (minify) {
        text = minifyOrFail(minifyJs, f.text, f.name);
        minifyOrFail(checkJs, f.text, text, f.name);
      }
      return `<script>\n/* ---- ${f.name} ---- */\n${escapeForTag(text, 'script', f.name)}//# sourceURL=${f.name}\n</script>`;
    })
    .join('\n');
}

// String.prototype.replace の置換パターン（$& など）を解釈させないため、split/join で差し込む
function inject(template, mark, content) {
  const parts = template.split(mark);
  if (parts.length !== 2) fail(`src/index.html に目印 ${mark} がちょうど1つ必要です（${parts.length - 1}個あります）`);
  return parts[0] + content + parts[1];
}

function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== '--no-minify') fail(`知らないオプションです: ${a}（使えるのは --no-minify）`);
  const minify = !args.includes('--no-minify');
  if (!existsSync(TEMPLATE)) fail('src/index.html がありません');
  const template = readText(TEMPLATE);

  const styles = collect(join(SRC, 'styles'), '.css', { fallbackToAll: true });
  const engine = collect(join(SRC, 'engine'), '.js', { fallbackToAll: false });
  const ui = collect(join(SRC, 'ui'), '.js', { fallbackToAll: false });

  let html = template;
  html = inject(html, MARK_STYLES, cssBlock(styles, minify));
  html = inject(html, MARK_SCRIPTS, scriptBlock([...engine, ...ui], minify));

  if (/https?:\/\//i.test(html)) {
    warnings.push('出力に http:// または https:// の文字列があります（node tools/check.mjs で確認してください）');
  }

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT, html, 'utf8');

  const bytes = Buffer.byteLength(html, 'utf8');
  const hash = createHash('sha256').update(html).digest('hex').slice(0, 12);
  const show = (label, files) =>
    console.log(`  ${label}: ${files.length === 0 ? '(なし)' : files.map((f) => f.name).join(', ')}`);

  console.log('ビルド完了: dist/index.html');
  show('CSS', styles);
  show('エンジン', engine);
  show('UI', ui);
  console.log(`  サイズ: ${bytes} バイト（${(bytes / 1024).toFixed(1)} KB${minify ? '' : '、--no-minify'}）`);
  console.log(`  sha256: ${hash}`);
  for (const w of warnings) console.warn(`警告: ${w}`);
}

main();
