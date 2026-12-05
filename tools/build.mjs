#!/usr/bin/env node
// ドパ球のビルド。src/ を読み、CSS と JavaScript をすべて埋め込んだ dist/index.html を1枚作る。
// Node.js の標準機能だけを使う。出力にタイムスタンプなどの揺れる値を入れず、毎回同じ結果にする。
//
// 使い方: node tools/build.mjs [--no-minify]
//
// 小さくする変換（既定で行う。--no-minify で行わない）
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
import vm from 'node:vm';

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

// ---- 小さくする変換 ----

// CSS: コメントを消し、空白をまとめる。文字列（'…' と "…"）の中は変えない
function minifyCss(text, name) {
  let out = '';
  let i = 0;
  const n = text.length;
  let pendingSpace = false;
  // 前後の空白を消してよい区切り（: は「あと」だけ消す。セレクタの「a :hover」の前の空白は意味を持つため）
  const noSpaceAround = '{};,';
  const flushSpace = (next) => {
    if (!pendingSpace) return;
    pendingSpace = false;
    const last = out[out.length - 1];
    if (out === '' || noSpaceAround.includes(last) || last === ':' || noSpaceAround.includes(next)) return;
    out += ' ';
  };
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) fail(`${name}: 閉じていない CSS のコメントがあります`);
      i = end + 2;
      pendingSpace = true; // コメントは区切りとして働くので空白に置き換える
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f') {
      pendingSpace = true;
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      flushSpace(c);
      let j = i + 1;
      while (j < n && text[j] !== c) {
        if (text[j] === '\\') j++;
        else if (text[j] === '\n') fail(`${name}: 閉じていない CSS の文字列があります`);
        j++;
      }
      if (j >= n) fail(`${name}: 閉じていない CSS の文字列があります`);
      out += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    flushSpace(c);
    // 区切りの最後の ; は } の前では要らない
    if (c === '}' && out[out.length - 1] === ';') out = out.slice(0, -1);
    out += c;
    i++;
  }
  return out + '\n';
}

// JS の正規表現が始まりうる直前の記号と語（それ以外の / は割り算）
const REGEX_AFTER_CHARS = new Set('(,=:[!&|?{};+-*%<>~^'.split(''));
const REGEX_AFTER_WORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
const isIdentChar = (c) => /[A-Za-z0-9_$\u0080-￿]/.test(c);

// JS: コメント、行頭の字下げ、行末の空白を消す。改行は残す（行番号を src と同じに保つ）。
// 文字列・テンプレート文字列・正規表現は中身をそのまま写す
function minifyJs(text, name) {
  const lines = []; // 出力の行
  let line = ''; // いまの行
  let atLineStart = true; // 行頭の字下げを読み飛ばしている途中
  let i = 0;
  const n = text.length;
  let prev = ''; // 直前の意味のある文字（コメントと空白を除く）
  let prevWord = ''; // 直前の語（識別子・キーワード）
  const templateDepth = []; // テンプレート文字列の ${ の中にいるとき、その時点の { の深さ
  let braces = 0;
  const where = (k) => `${name}:${text.slice(0, k).split('\n').length}`;

  const newline = () => {
    lines.push(line.replace(/[ \t]+$/, ''));
    line = '';
    atLineStart = true;
  };
  const put = (s) => {
    line += s;
    atLineStart = false;
  };
  // 複数行にまたがる文字の塊（テンプレート文字列など）はそのまま写す。中の改行で行を区切る（字下げは消さない）
  const putVerbatim = (s) => {
    const parts = s.split('\n');
    for (let k = 0; k < parts.length; k++) {
      if (k > 0) {
        lines.push(line);
        line = '';
      }
      line += parts[k];
    }
    atLineStart = false;
  };

  // テンプレート文字列を、閉じる ` か ${ まで写す。${ で止まったら true
  const scanTemplate = () => {
    let j = i;
    while (j < n) {
      const c = text[j];
      if (c === '\\') {
        j += 2;
        continue;
      }
      if (c === '`') {
        putVerbatim(text.slice(i, j + 1));
        i = j + 1;
        return false;
      }
      if (c === '$' && text[j + 1] === '{') {
        putVerbatim(text.slice(i, j + 2));
        i = j + 2;
        return true;
      }
      j++;
    }
    fail(`${where(i)} 閉じていないテンプレート文字列があります`);
  };

  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === '\n') {
      newline();
      i++;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      if (!atLineStart && c !== '\r') put(c);
      i++;
      continue;
    }
    if (c === '/' && d === '/') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? n : end;
      continue;
    }
    if (c === '/' && d === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) fail(`${where(i)} 閉じていないコメントがあります`);
      const body = text.slice(i, end + 2);
      // 改行を含むコメントは改行として働く（自動セミコロン挿入）。行数も保つ
      const breaks = body.split('\n').length - 1;
      if (breaks === 0) {
        if (!atLineStart) put(' ');
      } else {
        for (let k = 0; k < breaks; k++) newline();
      }
      i = end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c) {
        if (text[j] === '\\') j++;
        else if (text[j] === '\n') fail(`${where(i)} 閉じていない文字列があります`);
        j++;
      }
      if (j >= n) fail(`${where(i)} 閉じていない文字列があります`);
      putVerbatim(text.slice(i, j + 1));
      i = j + 1;
      prev = c;
      prevWord = '';
      continue;
    }
    if (c === '`') {
      if (scanTemplate()) templateDepth.push(braces);
      prev = '`';
      prevWord = '';
      continue;
    }
    if (c === '}' && templateDepth.length > 0 && templateDepth[templateDepth.length - 1] === braces) {
      // ${ … } の終わり。テンプレート文字列の続きへ
      templateDepth.pop();
      put('}');
      i++;
      if (scanTemplate()) templateDepth.push(braces);
      prev = '`';
      prevWord = '';
      continue;
    }
    if (c === '/') {
      const regexStart =
        prev === '' || REGEX_AFTER_CHARS.has(prev) || prev === '}' || (isIdentChar(prev) && REGEX_AFTER_WORDS.has(prevWord));
      if (regexStart) {
        let j = i + 1;
        let inClass = false;
        while (j < n) {
          const r = text[j];
          if (r === '\n') fail(`${where(i)} 正規表現の終わりが見つかりません（割り算と見分けられない書き方かもしれません）`);
          if (r === '\\') {
            j += 2;
            continue;
          }
          if (r === '[') inClass = true;
          else if (r === ']') inClass = false;
          else if (r === '/' && !inClass) break;
          j++;
        }
        j++;
        while (j < n && /[A-Za-z]/.test(text[j])) j++; // フラグ
        put(text.slice(i, j));
        i = j;
        prev = '/';
        prevWord = '';
        continue;
      }
    }
    if (isIdentChar(c)) {
      let j = i + 1;
      while (j < n && isIdentChar(text[j])) j++;
      const word = text.slice(i, j);
      put(word);
      prev = word[word.length - 1];
      prevWord = word;
      i = j;
      continue;
    }
    if (c === '{') braces++;
    else if (c === '}') braces--;
    put(c);
    prev = c;
    prevWord = '';
    i++;
  }
  lines.push(line.replace(/[ \t]+$/, ''));
  // 末尾の空行は1つにまとめる（行番号には響かない）
  return lines.join('\n').replace(/\n+$/, '') + '\n';
}

// 変換のあとも構文として読めるか確かめる（実行はしない）。元が読めるのに変換後が読めなければ止める
function checkJs(original, minified, name) {
  const parses = (code) => {
    try {
      new vm.Script(code, { filename: name });
      return null;
    } catch (e) {
      return e;
    }
  };
  const after = parses(minified);
  if (after && !parses(original)) fail(`${name} を小さくしたら構文として読めなくなりました（${after.message}）。--no-minify で確かめてください`);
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
      const text = minify ? minifyCss(f.text, f.name) : f.text;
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
        text = minifyJs(f.text, f.name);
        checkJs(f.text, text, f.name);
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
