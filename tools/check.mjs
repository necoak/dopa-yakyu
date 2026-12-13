#!/usr/bin/env node
// 静的チェック（T-004）。dist/index.html と src/ を検査して、結果を表で出す。
// Node.js の標準機能だけを使う。ネットワークには出ない。
//
// 使い方:
//   node tools/check.mjs                  既定（dist/index.html と src/）
//   node tools/check.mjs --dist PATH      検査する本番の1枚の場所（既定 dist/index.html）
//   node tools/check.mjs --test-dist PATH 検査用の1枚の場所（既定は --dist と同じディレクトリの index.test.html。なければ検査しない）
//   node tools/check.mjs --src DIR        検査するソースの場所（既定 src/）
//   node tools/check.mjs --no-src         src/ の検査をしない
//   node tools/check.mjs --max-kb N       本番の1枚のサイズの上限（既定 700）
//   node tools/check.mjs --max-test-kb N  検査用の1枚のサイズの見張り（既定 1152）
//   node tools/check.mjs --list-words     禁止語（と打球の名前）の一覧を出して終わる
//   node tools/check.mjs --help
//
// 終了コード: 0 全部合格 / 1 1つでも不合格 / 2 引数の誤りなど道具の失敗
//
// 検査（CLAUDE.md の「成果物の中に http:// や https:// の参照を入れない」、D-011、計画書の品質ゲート）
//   本番 dist/index.html  : 本番が1枚で完結している（dist/ は index.html と検査用の index.test.html だけ）/
//                           別ファイルを参照しない / 外部URLがない / 通信APIがない / 700KB以下 / viewport / 禁止語 / 打球の名前がない（M7）
//   検査用 dist/index.test.html（M11・D-108。自己テスト入りの1枚。あるときだけ）:
//                           別ファイルを参照しない / 外部URLがない / 通信APIがない / viewport / 禁止語 / 打球の名前がない
//                           サイズは 700KB ではなく、見張りの上限（既定 1152KB）を当てる（理由は下の DEFAULT_MAX_TEST_KB）
//   src : 外部URLがない / 別ファイルを参照しない（html と css）/ 禁止語がない
//   「通信APIがない」の範囲：外のサーバーへ送る道（fetch など）だけ。端末の共有シート・クリップボード・保存・blob: の URL は
//   通信ではないので許可（理由は NETWORK_APIS の上のコメント。M13 の W4、D-120、T-1311）
//
// 禁止語の考え方: 実在の大会・球団・球場・リーグ名、既存の野球ゲームの作品名と特殊能力名は使わない。
// 日常語と衝突する語は、誤検知が少なくなるよう記号付き（チャンス○）や単独の語（ノビ）だけに絞る。
// 禁止語を足すときは FORBIDDEN の該当グループに入れ、tests/static/ の「誤検知しない語」の例も見直す。

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIST = join(ROOT, 'dist', 'index.html');
const DEFAULT_SRC = join(ROOT, 'src');
const DEFAULT_MAX_KB = 700; // 1KB = 1024 バイト。本番の1枚（遊ぶ人に届けるもの）だけに当てる（D-072・D-108）
const TEST_NAME = 'index.test.html'; // 検査用の1枚（tools/build.mjs が dist/ に並べて出す）
// 検査用の1枚には 700KB の上限を当てない（M11・D-108）。
// 検査用は本番の1枚に自己テスト（src/ui/selftest*.js）を足したもので、遊ぶ人に届けるものではなく、
// 自己テストが増えるたびに大きくなる。700KB を当てると、本番の予算を自己テストが食う形になり、
// 本番が余裕でも検査用の1枚の増加で落ちる。本番の大きさの守りは本番の1枚の 700KB だけで行う。
// ただし際限なく太るのは見張りたいので、大きな上限（本番の上限の約1.5倍）を別に当てる。
// 超えたら、検査用に余計なものが入っていないか（自己テスト以外が混ざっていないか）を疑う
// M14（T-1409、D-148 (2)）：1024 → 1152KB。T-1407 の自己テスト込みで 1,033,162 バイト（1008.9KB）になり、残りが約15KB に減った。
// 見張りは製品の上限ではない（D-108）。M14 にはこのあと T-1410（抽選のリール）・T-1413（X4・X5 の画面）の自己テストが入るので、
// 超えて開発が止まらないよう、約 128KB の余裕を持たせて上げた。本番の1枚の 700KB（M14 の予算は 675,000 バイト）は変えない
const DEFAULT_MAX_TEST_KB = 1152;
const MAX_LISTED = 12; // 検査ごとに詳しく並べる違反の数

// ---------------------------------------------------------------------------
// 禁止語。pattern は正規表現の文字列（NFKC に正規化した行に、大文字小文字を区別せず当てる）
// ---------------------------------------------------------------------------
const FORBIDDEN = [
  {
    group: '実在の大会・リーグ・団体',
    words: [
      { pattern: '甲子園' },
      { pattern: 'センバツ' },
      { pattern: '選抜高校' },
      { pattern: '全国高等学校野球選手権' },
      { pattern: '全国高校野球選手権' },
      { pattern: '都市対抗' },
      { pattern: '六大学' },
      { pattern: '神宮大会' },
      { pattern: '全日本大学野球選手権' },
      { pattern: '日本シリーズ' },
      { pattern: '日本野球機構' },
      { pattern: '高野連' },
      { pattern: '侍ジャパン' },
      { pattern: 'セ・?リーグ' },
      { pattern: 'パ・?リーグ' },
      { pattern: 'セントラル・?リーグ' },
      { pattern: 'パシフィック・?リーグ' },
      { pattern: '\\bNPB\\b' },
      { pattern: '\\bMLB\\b' },
      { pattern: '\\bWBC\\b' },
      { pattern: 'koshien' },
    ],
  },
  {
    group: '実在の球場',
    words: [
      { pattern: '東京ドーム' },
      { pattern: '神宮球場' },
      { pattern: '横浜スタジアム' },
      { pattern: '京セラドーム' },
      { pattern: '札幌ドーム' },
      { pattern: '福岡ドーム' },
      { pattern: 'マツダスタジアム' },
    ],
  },
  {
    group: '実在のプロ球団（正式名・愛称・略称）',
    words: [
      { pattern: '読売' },
      { pattern: '巨人' },
      { pattern: 'ジャイアンツ' },
      { pattern: '阪神' },
      { pattern: 'タイガース' },
      { pattern: 'ドラゴンズ' },
      { pattern: '中日ドラ' },
      { pattern: '広島東洋' },
      { pattern: 'カープ' },
      { pattern: 'ヤクルト' },
      { pattern: 'スワローズ' },
      { pattern: '横浜DeNA' },
      { pattern: 'DeNA' },
      { pattern: 'ベイスターズ' },
      { pattern: '東北楽天' },
      { pattern: '楽天(?!的|家|主義|地)' }, // 「楽天的」は普通の語
      { pattern: 'ゴールデンイーグルス' },
      { pattern: 'ソフトバンク' },
      { pattern: 'ホークス' },
      { pattern: '日本ハム' },
      { pattern: '日ハム' },
      { pattern: 'ファイターズ' },
      { pattern: 'ロッテ' },
      { pattern: 'マリーンズ' },
      { pattern: '西武' },
      { pattern: 'ライオンズ' },
      { pattern: 'オリックス' },
      { pattern: 'バファローズ' },
      { pattern: 'ブルーウェーブ' },
      { pattern: '近鉄' },
    ],
  },
  {
    group: '既存の野球ゲームの作品名・参考作',
    words: [
      { pattern: '野球人生スロット' },
      { pattern: 'yakyu-?slot' },
      { pattern: 'パワプロ' },
      { pattern: 'パワフルプロ野球' },
      { pattern: '実況パワフル' },
      { pattern: 'プロスピ' },
      { pattern: 'プロ野球スピリッツ' },
      { pattern: '栄冠ナイン' },
    ],
  },
  {
    group: '既存の野球ゲームの特殊能力名',
    words: [
      { pattern: 'アベレージヒッター' },
      { pattern: 'パワーヒッター' },
      { pattern: 'プルヒッター' },
      { pattern: 'ホームランアーチスト' },
      { pattern: '広角打法' },
      { pattern: '流し打ち' },
      { pattern: '悪球打ち' },
      { pattern: '固め打ち' },
      { pattern: 'サヨナラ男' },
      { pattern: '精密機械' },
      { pattern: '守備職人' },
      { pattern: '重い球' },
      { pattern: '打たれ強さ' },
      { pattern: 'ケガしにくさ' },
      { pattern: '怪我しにくさ' },
      { pattern: '尻上がり' },
      { pattern: 'ささやき戦術' },
      { pattern: '緊急登板[○◎〇]' },
      // 日常語と衝突する語は、能力名の書き方（記号付き、または単独の語）だけを禁止する
      { pattern: '(?:チャンス|逆境|初球|盗塁|走塁|送球|回復|ノビ|キレ)[○◎〇×△]' },
      { pattern: 'チャンスメーカー' },
      { pattern: '(?<![ァ-ヶー])ノビ(?![ァ-ヶー])' }, // 単独の「ノビ」。「ノビノビ」は対象外
      { pattern: '(?<![ァ-ヶー])キレ(?![ァ-ヶー])' }, // 単独の「キレ」。「キレイ」は対象外
    ],
  },
  // M13 の W5（T-1313、D-124 (6)）：当たりとドパゾーンの演出は自前の言い方（「ドパ継続」「2連目」）にする。
  // パチンコ・パチスロの言葉と機種名は画面にもソースの説明にも出さない。
  // 足したのは、ほかの意味で使う場面がまずない言葉だけ（確変・激アツ・連チャンなど）。
  // 日常語として使う「大当たり」（企画書の貧乏校の「大当たり年」、モード選択の説明）・「リーチ」・「プレミア」・「フリーズ」・
  // 「天井」・「時短」・「保留」は足さない（誤検知が多い。決めぜりふとしての使い方は、演出の言葉の自己テストと QA の目視で見る）
  {
    group: '実在のパチンコ・スロットの言葉・機種名',
    words: [
      { pattern: '確変' },
      { pattern: '激アツ' },
      { pattern: '激熱' },
      { pattern: '連チャン' },
      { pattern: 'パチンコ' },
      { pattern: 'パチスロ' },
      { pattern: 'ジャグラー' },
      { pattern: '海物語' },
      { pattern: '北斗の拳' },
      { pattern: '沖ドキ' },
      { pattern: '花の慶次' },
      { pattern: '牙狼' },
    ],
  },
];

// 打球の名前（M7、D-062・D-065）。スロットの役は格（伸びなし・小・中・大・特大・超特大・ドパ級）で言うので、
// 成果物（minify のあとの dist/index.html）に出さない。内部の識別子（miss・homeRun など）とコメント（minify で消える）は対象外。
// 自己テストの禁止語の一覧は、この検査に引っかからないよう文字コード（\u）で持つ
const HIT_NAMES = ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾'];
const HIT_NAMES_RE = new RegExp(HIT_NAMES.join('|'), 'u');

const FORBIDDEN_COMPILED = FORBIDDEN.flatMap((g) =>
  g.words.map((w) => ({ group: g.group, source: w.pattern, re: new RegExp(w.pattern, 'iu') })),
);

// ---------------------------------------------------------------------------
// 共通の道具
// ---------------------------------------------------------------------------
const rel = (p) => {
  const r = relative(ROOT, p).split(sep).join('/');
  return r.startsWith('..') ? p : r || '.'; // リポジトリの外はそのまま出す
};

// 位置（文字の番号）から行番号（1始まり）を返す関数を作る
function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

function snippet(s, max = 60) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) + '…' : t;
}

function readTextOrNull(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// src/ 以下のファイルを集める（node_modules と . で始まるものは除く）
function listFilesRecursive(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(dir);
  return out;
}

const TEXT_EXT = /\.(html?|css|js|mjs|cjs|json|svg|txt|md)$/i;

// ---------------------------------------------------------------------------
// 検査の本体。どれも { problems: [{ where, what }] } を返す。problems が空なら合格
// ---------------------------------------------------------------------------

// 外部URL: scheme:// （http, https, ws, ftp, file など）と、// で始まるホスト名
const RE_SCHEME_URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>)]*/gi;
const RE_PROTOCOL_RELATIVE = /(?<![:\w/\\.])\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s'"<>)]*/gi;
// 許可する URL（名前空間など）。CLAUDE.md は http:// を一切禁じているので、既定は空。
// 増やすときはPOの判断を decisions.md に残してから足す
const ALLOWED_URLS = [];

function findExternalUrls(text, label) {
  const problems = [];
  const lineOf = lineIndex(text);
  for (const re of [RE_SCHEME_URL, RE_PROTOCOL_RELATIVE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (ALLOWED_URLS.includes(m[0])) continue;
      problems.push({ where: `${label}:${lineOf(m.index)}`, what: snippet(m[0]) });
    }
  }
  return problems;
}

const REF_ATTRS = new Set(['src', 'href', 'srcset', 'data', 'poster', 'action', 'formaction', 'xlink:href', 'background', 'manifest', 'ping']);

// 属性の値が、別ファイルを指していないか。data: とページ内（#）は許す
function isLocalOnly(value) {
  const v = value.trim();
  return v === '' || /^data:/i.test(v) || v.startsWith('#');
}

// srcset は「URL 幅, URL 幅」の並び。URL の部分をすべて確かめる
function srcsetUrls(value) {
  return value
    .split(',')
    .map((s) => s.trim().split(/\s+/)[0])
    .filter(Boolean);
}

// HTML の中で、別ファイルを読み込む記述を探す。
// script と style の中身と HTML コメントは、タグの検査から外して別に調べる
function findFileRefsInHtml(html, label) {
  const problems = [];
  const lineOf = lineIndex(html);

  // script / style の中身と、コメントを、同じ長さの空白にして位置（行番号）を保つ
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  let markup = html.replace(/<!--[\s\S]*?-->/g, blank);
  markup = markup.replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (all, open, _tag, body, close) => open + blank(body) + close);

  const TAG = /<([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
  const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = TAG.exec(markup))) {
    const tag = m[1].toLowerCase();
    const attrs = new Map();
    let a;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(m[2]))) {
      const value = a[2] ?? a[3] ?? a[4] ?? '';
      attrs.set(a[1].toLowerCase(), value);
    }
    const at = `${label}:${lineOf(m.index)}`;
    for (const [name, value] of attrs) {
      if (REF_ATTRS.has(name)) {
        const urls = name === 'srcset' ? srcsetUrls(value) : [value];
        for (const u of urls) {
          if (!isLocalOnly(u)) problems.push({ where: at, what: `<${tag} ${name}="${snippet(u, 50)}">` });
        }
      }
      if (name === 'style') problems.push(...findFileRefsInCss(value, at));
    }
    if (tag === 'meta' && (attrs.get('http-equiv') || '').toLowerCase() === 'refresh') {
      problems.push({ where: at, what: '<meta http-equiv="refresh">' });
    }
  }

  // <style> の中身
  const STYLE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, blank);
  while ((m = STYLE.exec(withoutComments))) {
    const bodyStart = m.index + m[0].indexOf('>') + 1;
    for (const p of findFileRefsInCss(m[1], label, (pos) => lineOf(bodyStart + pos))) problems.push(p);
  }
  return problems;
}

// CSS の @import と url()。data: と #（SVG の参照）は許す
function findFileRefsInCss(css, label, lineAt) {
  const problems = [];
  const lineOf = lineAt || (() => null);
  const where = (pos) => {
    const line = lineOf(pos);
    return line === null ? label : `${label.replace(/:\d+$/, '')}:${line}`;
  };
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '));
  let m;
  const IMPORT = /@import\b[^;]*/gi;
  while ((m = IMPORT.exec(noComments))) problems.push({ where: where(m.index), what: snippet(m[0]) });
  const URL_FN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
  while ((m = URL_FN.exec(noComments))) {
    const value = m[1] ?? m[2] ?? m[3] ?? '';
    if (!isLocalOnly(value)) problems.push({ where: where(m.index), what: `url(${snippet(value, 50)})` });
  }
  return problems;
}

// JavaScript の通信API。ファイルを直接開く前提なので、使うと外部か別ファイルに触ることになる
//
// 共有の API は検査しない＝許可する（M13 の W4、D-120。T-1311 で決めた）。理由：次の5つは、ページから外へ何かを送る通信ではない。
//   navigator.share           端末の共有シートを開く。渡した文・URL・画像を受け取って送るのは、ユーザーが選んだ端末側のアプリ
//   navigator.clipboard / document.execCommand('copy')   端末のクリップボードへ写す（書くだけ。読まない）
//   <a download href="blob:…">  端末への保存（ユーザーが押したとき）
//   URL.createObjectURL        ページの中だけの blob: の URL（外の URL ではない）
// ゲームから外のサーバーへ送る道（fetch・XMLHttpRequest・sendBeacon・WebSocket・EventSource・import()・Worker・serviceWorker）は、
// 下の一覧のとおり引き続き禁止。外の URL の文字（http:// https://）の検査も変えない（共有の URL は実行時の location から作る。
// 成果物には書かない）。許可の根拠の確認は tests/static/check.test.js の「共有の API は通信APIとして数えない」。
// 共有の API を一覧に足して禁止にしてはいけない（W4 が作れなくなる）。足すなら PO の決定（D-120 の見直し）が要る
const NETWORK_APIS = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bsendBeacon\b/,
  /\bimportScripts\b/,
  /\bimport\s*\(/,
  /\bnew\s+(?:Shared)?Worker\s*\(/,
  /\bserviceWorker\b/,
];

function findNetworkApis(html, label) {
  const problems = [];
  const lineOf = lineIndex(html);
  const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = SCRIPT.exec(html))) {
    const bodyStart = m.index + m[0].indexOf('>') + 1;
    const body = m[2];
    for (const re of NETWORK_APIS) {
      const g = new RegExp(re.source, 'g');
      let h;
      while ((h = g.exec(body))) {
        problems.push({ where: `${label}:${lineOf(bodyStart + h.index)}`, what: snippet(h[0]) });
      }
    }
  }
  return problems;
}

function findForbiddenWords(text, label) {
  const problems = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].normalize('NFKC');
    for (const f of FORBIDDEN_COMPILED) {
      const m = f.re.exec(line);
      if (m) problems.push({ where: `${label}:${i + 1}`, what: `「${m[0]}」（${f.group}）` });
    }
  }
  return problems;
}

function findHitNames(text, label) {
  const problems = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].normalize('NFKC');
    const g = new RegExp(HIT_NAMES_RE.source, 'gu');
    let m;
    while ((m = g.exec(line))) problems.push({ where: `${label}:${i + 1}`, what: `「${m[0]}」（打球の名前。格で言う）` });
  }
  return problems;
}

function hasViewport(html) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metas) {
    const name = /\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!name || (name[1] ?? name[2] ?? name[3]).toLowerCase() !== 'viewport') continue;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const value = content ? (content[1] ?? content[2] ?? content[3]) : '';
    if (/width\s*=\s*device-width/i.test(value)) return { ok: true, detail: value };
    return { ok: false, detail: `viewport の content に width=device-width がありません: "${value}"` };
  }
  return { ok: false, detail: '<meta name="viewport"> がありません' };
}

// ---------------------------------------------------------------------------
// 実行
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = { dist: DEFAULT_DIST, testDist: null, src: DEFAULT_SRC, maxKb: DEFAULT_MAX_KB, maxTestKb: DEFAULT_MAX_TEST_KB, help: false, listWords: false };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let value = null;
    const eq = arg.indexOf('=');
    if (arg.startsWith('--') && eq !== -1) {
      value = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }
    const takeValue = () => {
      if (value !== null) return value;
      if (i + 1 >= argv.length) throw new Error(`${arg} には値が要ります`);
      return argv[++i];
    };
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--list-words') opts.listWords = true;
    else if (arg === '--no-src') opts.src = null;
    else if (arg === '--dist') opts.dist = resolve(takeValue());
    else if (arg === '--test-dist') opts.testDist = resolve(takeValue());
    else if (arg === '--src') opts.src = resolve(takeValue());
    else if (arg === '--max-kb') {
      const v = Number(takeValue());
      if (!Number.isFinite(v) || v <= 0) throw new Error('--max-kb は正の数にしてください');
      opts.maxKb = v;
    } else if (arg === '--max-test-kb') {
      const v = Number(takeValue());
      if (!Number.isFinite(v) || v <= 0) throw new Error('--max-test-kb は正の数にしてください');
      opts.maxTestKb = v;
    } else throw new Error(`知らないオプションです: ${arg}`);
  }
  return opts;
}

function usage() {
  console.log(
    [
      '使い方: node tools/check.mjs [--dist PATH] [--test-dist PATH] [--src DIR | --no-src] [--max-kb N] [--max-test-kb N] [--list-words]',
      '  既定は dist/index.html（本番）と dist/index.test.html（検査用。あれば）と src/ を検査します。1つでも不合格なら終了コード1。',
    ].join('\n'),
  );
}

function cellWidth(s) {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return w;
}

function printTable(head, rows) {
  const widths = head.map((h, i) => Math.max(cellWidth(h), ...rows.map((r) => cellWidth(r[i]))));
  const line = (cells) => '| ' + cells.map((c, i) => c + ' '.repeat(widths[i] - cellWidth(c))).join(' | ') + ' |';
  console.log(line(head));
  console.log('|' + widths.map((w) => '-'.repeat(w + 2)).join('|') + '|');
  for (const r of rows) console.log(line(r));
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`引数の誤り: ${e.message}`);
    usage();
    return 2;
  }
  if (opts.help) {
    usage();
    return 0;
  }
  if (opts.listWords) {
    for (const g of FORBIDDEN) {
      console.log(`## ${g.group}`);
      for (const w of g.words) console.log(`  ${w.pattern}`);
    }
    console.log('## 打球の名前（dist の2枚のみ）');
    for (const w of HIT_NAMES) console.log(`  ${w}`);
    return 0;
  }

  const rows = []; // [検査, 結果, 詳細]
  const details = []; // 不合格の検査の違反の一覧

  function record(name, target, problems, okDetail, failSummary) {
    const ok = problems.length === 0;
    rows.push([name, target, ok ? '合格' : '不合格', ok ? okDetail : failSummary || `${problems.length}件`]);
    if (!ok) details.push({ name, target, problems });
  }

  // ---- dist ----
  // 本番の1枚と検査用の1枚に共通の検査（検査用も同じソースから出るので、同じ守りを当てる）
  function checkCommon(html, label) {
    record('別ファイルを参照しない（src/href/@import/url）', label, findFileRefsInHtml(html, label), 'なし');
    record('外部URLがない（http:// https:// // ホスト）', label, findExternalUrls(html, label), 'なし');
    record('通信APIを使わない（fetch など）', label, findNetworkApis(html, label), 'なし');
    const vp = hasViewport(html);
    record('viewport の指定がある', label, vp.ok ? [] : [{ where: label, what: vp.detail }], vp.detail, vp.detail);
    record('禁止語がない', label, findForbiddenWords(html, label), `${FORBIDDEN_COMPILED.length}パターン`);
    record('打球の名前がない（空振り・ゴロ・ヒット・二塁打・三塁打・本塁打・満塁弾）', label, findHitNames(html, label), `${HIT_NAMES.length}語`);
  }

  function checkSize(name, html, label, kb) {
    const bytes = Buffer.byteLength(html, 'utf8');
    const sizeText = `${bytes} バイト（${(bytes / 1024).toFixed(1)} KB / 上限 ${kb} KB）`;
    record(name, label, bytes > Math.round(kb * 1024) ? [{ where: label, what: sizeText }] : [], sizeText, sizeText);
  }

  const distLabel = rel(opts.dist);
  const html = existsSync(opts.dist) ? readTextOrNull(opts.dist) : null;
  if (html === null) {
    record('成果物がある', distLabel, [{ where: distLabel, what: 'ファイルがありません（先に node tools/build.mjs）' }], '', 'ファイルなし');
  } else {
    record('成果物がある', distLabel, [], 'あり');

    // 本番が1枚で完結している：dist/ にあってよいのは、本番の1枚と、検査用の1枚（index.test.html）だけ。
    // 本番の1枚が別ファイルを参照しないことは、下の「別ファイルを参照しない」で確かめる
    const distDir = dirname(opts.dist);
    const testPath = opts.testDist || join(distDir, TEST_NAME);
    const allowed = new Set([opts.dist, testPath]);
    const others = readdirSync(distDir).filter((n) => !allowed.has(join(distDir, n)));
    record(
      '本番が1枚で完結する（dist/ は index.html と検査用の index.test.html だけ）',
      rel(distDir) + '/',
      others.map((n) => ({ where: rel(join(distDir, n)), what: 'index.html と index.test.html 以外のファイル' })),
      'index.html（と検査用の index.test.html）だけ',
    );

    checkCommon(html, distLabel);
    checkSize(`本番のサイズが ${opts.maxKb}KB 以下`, html, distLabel, opts.maxKb);

    // 検査用の1枚（自己テスト入り）。ビルドしていなければ検査しない（git に入らない生成物なので）
    const testLabel = rel(testPath);
    const testHtml = existsSync(testPath) ? readTextOrNull(testPath) : null;
    if (testHtml === null) {
      record('検査用の1枚', testLabel, [], 'なし（検査しない。node tools/build.mjs で出る）');
    } else {
      checkCommon(testHtml, testLabel);
      checkSize(`検査用のサイズが見張りの ${opts.maxTestKb}KB 以下`, testHtml, testLabel, opts.maxTestKb);
    }
  }

  // ---- src ----
  if (opts.src) {
    const srcLabel = rel(opts.src) + '/';
    if (!existsSync(opts.src)) {
      record('ソースがある', srcLabel, [{ where: srcLabel, what: 'ディレクトリがありません' }], '', 'なし');
    } else {
      const files = listFilesRecursive(opts.src).filter((p) => TEXT_EXT.test(p));
      const urlProblems = [];
      const refProblems = [];
      const wordProblems = [];
      for (const file of files) {
        const text = readTextOrNull(file);
        if (text === null) continue;
        const label = rel(file);
        urlProblems.push(...findExternalUrls(text, label));
        wordProblems.push(...findForbiddenWords(text, label));
        if (/\.html?$/i.test(file)) refProblems.push(...findFileRefsInHtml(text, label));
        else if (/\.css$/i.test(file)) refProblems.push(...findFileRefsInCss(text, label, lineIndex(text)));
      }
      record('外部URLがない', srcLabel, urlProblems, `${files.length}ファイル`);
      record('別ファイルを参照しない（html と css）', srcLabel, refProblems, `${files.length}ファイル`);
      record('禁止語がない', srcLabel, wordProblems, `${files.length}ファイル`);
    }
  }

  console.log('ドパ球 静的チェック');
  printTable(['検査', '対象', '結果', '詳細'], rows);
  for (const d of details) {
    console.log('');
    console.log(`不合格: ${d.name}（${d.target}）`);
    for (const p of d.problems.slice(0, MAX_LISTED)) console.log(`  - ${p.where}  ${p.what}`);
    if (d.problems.length > MAX_LISTED) console.log(`  ... ほか${d.problems.length - MAX_LISTED}件`);
  }

  const failed = rows.filter((r) => r[2] !== '合格').length;
  console.log('');
  console.log(failed === 0 ? `結果: 全${rows.length}項目に合格` : `結果: ${failed}項目が不合格（全${rows.length}項目）`);
  return failed === 0 ? 0 : 1;
}

process.exitCode = main();
