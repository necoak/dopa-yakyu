'use strict';
// T-004：tools/check.mjs の自動テスト。
// 一時ディレクトリに作った dist と src を --dist / --src で渡して、検査が合格と不合格を正しく分けることを確かめる。
// リポジトリのファイルは書き換えない。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const CHECK = path.join(ROOT, 'tools', 'check.mjs');
const REAL_DIST = path.join(ROOT, 'dist', 'index.html');

const GOOD_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>テスト</title>
<style>
body { margin: 0; background: url(data:image/png;base64,AAAA); }
.a { fill: url(#grad); }
</style>
</head>
<body>
<div id="app"></div>
<img src="data:image/png;base64,AAAA" alt="">
<a href="#top">上へ</a>
<script>
// 通常のコメント。 // example.com のような文字列はコメントの中でも空白を置けば問題ない
var x = 1;
globalThis.Dopa = { x: x };
</script>
</body>
</html>
`;

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dopa-check-test-'));
}

// html を dist/index.html として書き、必要なら src/ のファイルも書いて、check を走らせる
function run({ html = GOOD_HTML, testHtml = null, src = null, extraArgs = [], extraDistFiles = {} } = {}) {
  const dir = tmpDir();
  try {
    const dist = path.join(dir, 'dist');
    fs.mkdirSync(dist);
    if (html !== null) fs.writeFileSync(path.join(dist, 'index.html'), html);
    // 検査用の1枚（M11・D-108）。null のときは置かない
    if (testHtml !== null) fs.writeFileSync(path.join(dist, 'index.test.html'), testHtml);
    for (const [name, text] of Object.entries(extraDistFiles)) fs.writeFileSync(path.join(dist, name), text);
    const args = [CHECK, '--dist', path.join(dist, 'index.html')];
    if (src === null) args.push('--no-src');
    else {
      const srcDir = path.join(dir, 'src');
      fs.mkdirSync(srcDir);
      for (const [name, text] of Object.entries(src)) {
        fs.mkdirSync(path.dirname(path.join(srcDir, name)), { recursive: true });
        fs.writeFileSync(path.join(srcDir, name), text);
      }
      args.push('--src', srcDir);
    }
    const r = spawnSync(process.execPath, [...args, ...extraArgs], { encoding: 'utf8' });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const withBody = (extra) => GOOD_HTML.replace('</body>', extra + '\n</body>');
const withScript = (js) => withBody(`<script>\n${js}\n</script>`);
const withHead = (extra) => GOOD_HTML.replace('</head>', extra + '\n</head>');

function assertFails(result, needle) {
  assert.equal(result.status, 1, '終了コードは1のはず\n' + result.out);
  if (needle) assert.ok(result.out.includes(needle), `出力に「${needle}」があるはず\n${result.out}`);
}

function assertPasses(result) {
  assert.equal(result.status, 0, '終了コードは0のはず\n' + result.out);
}

test('きれいな HTML は全項目に合格する', () => {
  const r = run();
  assertPasses(r);
  assert.match(r.out, /全\d+項目に合格/);
});

test('dist がないと不合格（終了コード1）', () => {
  assertFails(run({ html: null }), 'ファイルがありません');
});

test('知らないオプションは終了コード2', () => {
  assert.equal(run({ extraArgs: ['--nothing'] }).status, 2);
});

test('--list-words は禁止語を出して終了コード0', () => {
  const r = run({ extraArgs: ['--list-words'] });
  assert.equal(r.status, 0);
  assert.ok(r.out.includes('甲子園'));
});

// ---- 外部URL ----

test('わざと外部URL（script src の https）を入れると失敗する', () => {
  const r = run({ html: withBody('<script src="https://cdn.example.com/lib.js"></script>') });
  assertFails(r, 'https://cdn.example.com/lib.js');
  assert.match(r.out, /不合格: 外部URLがない/);
  assert.match(r.out, /不合格: 別ファイルを参照しない/);
});

test('http:// の文字列は、JS の文字列の中でも失敗する', () => {
  assertFails(run({ html: withScript("var u = 'http://example.com/';") }), 'http://example.com/');
});

test('SVG の xmlns の http:// も失敗する（CLAUDE.md は http:// を一切禁じる）', () => {
  assertFails(run({ html: withBody('<svg xmlns="http://www.w3.org/2000/svg"></svg>') }), 'http://www.w3.org/2000/svg');
});

test('// で始まるホスト名（プロトコル相対）は失敗する', () => {
  assertFails(run({ html: withBody('<script src="//cdn.example.com/a.js"></script>') }), '//cdn.example.com/a.js');
  assertFails(run({ html: withScript("var u = '//example.com/x';") }), '//example.com/x');
});

test('ws:// や ftp:// や file:// も失敗する', () => {
  assertFails(run({ html: withScript("var s = 'ws://localhost:1/';") }), 'ws://localhost:1/');
  assertFails(run({ html: withScript("var s = 'file:///etc/passwd';") }), 'file:///etc/passwd');
});

test('コメントの // や、空白つきの // は外部URLと見なさない', () => {
  assertPasses(run({ html: withScript('// 説明 //example が誤検知されないこと\nvar a = 1; // 行末のコメント') }));
  assertPasses(run({ html: withScript('var re = /a\\/\\/b/; var p = "a" + "//" + "b";') }));
});

// ---- 別ファイルの参照（1枚であること） ----

test('script src や link href や img src の別ファイル参照は失敗する', () => {
  assertFails(run({ html: withBody('<script src="app.js"></script>') }), '<script src="app.js">');
  assertFails(run({ html: withHead('<link rel="stylesheet" href="style.css">') }), '<link href="style.css">');
  assertFails(run({ html: withBody('<img src="ball.png" alt="">') }), '<img src="ball.png">');
  assertFails(run({ html: withBody('<iframe src="other.html"></iframe>') }), '<iframe src="other.html">');
  assertFails(run({ html: withBody('<a href="other.html">x</a>') }), '<a href="other.html">');
  assertFails(run({ html: withBody('<img srcset="a.png 1x, b.png 2x" alt="">') }), '<img srcset=');
});

test('属性の書き方（シングルクォート、引用符なし、大文字）でも別ファイル参照を見つける', () => {
  assertFails(run({ html: withBody("<script src='app.js'></script>") }), '<script src="app.js">');
  assertFails(run({ html: withBody('<script src=app.js></script>') }), '<script src="app.js">');
  assertFails(run({ html: withBody('<SCRIPT SRC="app.js"></SCRIPT>') }), '<script src="app.js">');
});

test('data: とページ内の # は別ファイル参照ではない', () => {
  assertPasses(run({ html: withBody('<img src="data:image/svg+xml;base64,AAAA" alt=""><a href="#x">x</a>') }));
});

test('CSS の @import と url() の別ファイル参照は失敗する', () => {
  assertFails(run({ html: withHead('<style>@import url(other.css);</style>') }), '@import');
  assertFails(run({ html: withHead('<style>@font-face { src: url("font.woff2"); }</style>') }), 'url(font.woff2)');
  assertFails(run({ html: withBody('<div style="background:url(bg.png)"></div>') }), 'url(bg.png)');
});

test('コメントの中の script src は無視する', () => {
  assertPasses(run({ html: withBody('<!-- <script src="app.js"></script> -->') }));
});

test('meta refresh は失敗する', () => {
  assertFails(run({ html: withHead('<meta http-equiv="refresh" content="0;url=other.html">') }), 'refresh');
});

test('dist/ に index.html と index.test.html 以外のファイルがあると失敗する', () => {
  assertFails(run({ extraDistFiles: { 'extra.js': '1' } }), 'index.html と index.test.html 以外のファイル');
  assertFails(run({ testHtml: GOOD_HTML, extraDistFiles: { 'extra.js': '1' } }), 'extra.js');
  assertFails(run({ extraDistFiles: { 'index.test.js': '1' } }), 'index.test.js');
  assertFails(run({ extraDistFiles: { 'index.min.html': GOOD_HTML } }), 'index.min.html');
});

// ---- 検査用の1枚（dist/index.test.html。M11・D-108） ----

test('検査用の1枚（index.test.html）が dist/ にあっても合格する。ないときも合格する', () => {
  const r = run({ testHtml: GOOD_HTML });
  assertPasses(r);
  assert.ok(r.out.includes('dist/index.test.html'), r.out);
  assertPasses(run({ testHtml: null }));
});

test('検査用の1枚にも、外部URL・通信API・別ファイル参照・viewport・禁止語・打球の名前の検査を当てる', () => {
  assertFails(run({ testHtml: withBody('<script src="https://cdn.example.com/lib.js"></script>') }), 'https://cdn.example.com/lib.js');
  assertFails(run({ testHtml: withScript("var u = 'http://example.com/';") }), 'http://example.com/');
  assertFails(run({ testHtml: withScript("fetch('a.json');") }), 'fetch(');
  assertFails(run({ testHtml: withBody('<img src="a.png">') }), '不合格: 別ファイルを参照しない');
  assertFails(run({ testHtml: GOOD_HTML.replace(/<meta name="viewport"[^>]*>/, '') }), '<meta name="viewport"> がありません');
  assertFails(run({ testHtml: withBody('<p>夏の甲子園</p>') }), '甲子園');
  assertFails(run({ testHtml: withBody('<p>ヒット</p>') }), '「ヒット」');
  // 失敗は検査用の1枚の行に出る（本番の1枚ではない）
  const r = run({ testHtml: withBody('<p>夏の甲子園</p>') });
  assert.match(r.out, /禁止語がない +\| \S*dist\/index\.test\.html +\| 不合格/);
  assert.match(r.out, /禁止語がない +\| \S*dist\/index\.html +\| 合格/);
});

test('本番の1枚だけに禁止語があると、本番の行が不合格になる（検査用がきれいでも）', () => {
  const r = run({ html: withBody('<p>夏の甲子園</p>'), testHtml: GOOD_HTML });
  assert.match(r.out, /禁止語がない +\| \S*dist\/index\.html +\| 不合格/);
  assert.match(r.out, /禁止語がない +\| \S*dist\/index\.test\.html +\| 合格/);
  assert.equal(r.status, 1);
});

test('700KB の上限は本番の1枚だけに当てる：検査用が700KBを超えても合格、本番が超えると不合格', () => {
  const limit = 700 * 1024;
  const head = GOOD_HTML.replace('</body>', '<!--');
  const tail = '-->\n</body>' + GOOD_HTML.split('</body>')[1];
  const fill = limit - Buffer.byteLength(head + tail, 'utf8');
  const exact = head + 'a'.repeat(fill) + tail;
  const over = head + 'a'.repeat(fill + 1) + tail;
  // 検査用が 700KB ちょうど・超えでも、本番が小さければ合格
  assertPasses(run({ testHtml: exact }));
  assertPasses(run({ testHtml: over }));
  // 本番が 700KB を超えれば、検査用が小さくても不合格
  assertFails(run({ html: over, testHtml: GOOD_HTML }), '本番のサイズが');
  assertPasses(run({ html: exact, testHtml: GOOD_HTML }));
});

test('検査用の1枚の見張り：既定の1152KB ちょうどは合格（M14 で1024から上げた。D-148 (2)）、1バイト超えは不合格（--max-test-kb で変えられる）', () => {
  const head = GOOD_HTML.replace('</body>', '<!--');
  const tail = '-->\n</body>' + GOOD_HTML.split('</body>')[1];
  const fillFor = (bytes) => bytes - Buffer.byteLength(head + tail, 'utf8');
  const at = (bytes) => head + 'a'.repeat(fillFor(bytes)) + tail;
  assertPasses(run({ testHtml: at(1152 * 1024) }));
  const r = run({ testHtml: at(1152 * 1024 + 1) });
  assertFails(r, '検査用のサイズが見張りの 1152KB 以下');
  assert.match(r.out, /不合格: 検査用のサイズ/);
  assertPasses(run({ testHtml: at(4 * 1024), extraArgs: ['--max-test-kb', '4'] }));
  assertFails(run({ testHtml: at(4 * 1024 + 1), extraArgs: ['--max-test-kb', '4'] }), '検査用のサイズが見張りの 4KB 以下');
  assert.equal(run({ extraArgs: ['--max-test-kb', '0'] }).status, 2);
});

test('通信API（fetch、XMLHttpRequest、WebSocket、import()）は失敗する', () => {
  assertFails(run({ html: withScript("fetch('a.json');") }), 'fetch(');
  assertFails(run({ html: withScript('var x = new XMLHttpRequest();') }), 'XMLHttpRequest');
  assertFails(run({ html: withScript('var w = new WebSocket(u);') }), 'WebSocket');
  assertFails(run({ html: withScript("import('./a.js');") }), 'import(');
});

// T-1311（M13 の W4、D-120）：共有の API は外へ送る通信ではない（端末の共有シート・クリップボード・保存・ページの中だけの blob）ので許可。
// 外のサーバーへ送る道と、外の URL の文字は、共有の API と一緒でも引き続き落とす。
const SHARE_JS = `
var data = { text: '文', url: location.origin + location.pathname };
if (navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
navigator.share(data).then(function () {}, function (e) { if (e.name !== 'AbortError') copy(); });
navigator.clipboard.writeText('文');
var ta = document.createElement('textarea'); document.body.appendChild(ta); ta.select(); document.execCommand('copy');
canvas.toBlob(function (blob) {
  var file = new File([blob], 'dopadama.png', { type: 'image/png' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dopadama.png'; a.click();
  URL.revokeObjectURL(a.href);
}, 'image/png');
`;

test('共有の API は通信APIとして数えない（navigator.share・clipboard・execCommand・<a download>・URL.createObjectURL）', () => {
  assertPasses(run({ html: withScript(SHARE_JS) }));
  assertPasses(run({ html: withScript(SHARE_JS), testHtml: withScript(SHARE_JS) }));
});

test('共有の API と一緒でも、外へ送る通信APIと外の URL は失敗する', () => {
  assertFails(run({ html: withScript(SHARE_JS + "fetch('/log');") }), 'fetch(');
  assertFails(run({ html: withScript(SHARE_JS + "navigator.sendBeacon('/log', 'x');") }), 'sendBeacon');
  assertFails(run({ html: withScript(SHARE_JS + 'var w = new WebSocket(u);') }), 'WebSocket');
  assertFails(run({ html: withScript(SHARE_JS + 'var x = new XMLHttpRequest();') }), 'XMLHttpRequest');
  // 共有用の投稿の URL を直書きする作り（W4 が避けたもの）は、外部 URL の検査で落ちる
  assertFails(run({ html: withScript(SHARE_JS + "var u = 'https://example.com/intent/post?text=1';") }), 'https://');
  assertFails(run({ html: withScript(SHARE_JS), testHtml: withScript(SHARE_JS + "fetch('/log');") }), 'fetch(');
});

// ---- サイズ ----

test('サイズの上限：ちょうどは合格、1バイト超えは不合格（--max-kb 4）', () => {
  const limit = 4 * 1024;
  const head = GOOD_HTML.replace('</body>', '<!--');
  const tail = '-->\n</body>' + GOOD_HTML.split('</body>')[1];
  const fill = limit - Buffer.byteLength(head + tail, 'utf8');
  assertPasses(run({ html: head + 'a'.repeat(fill) + tail, extraArgs: ['--max-kb', '4'] }));
  assertFails(run({ html: head + 'a'.repeat(fill + 1) + tail, extraArgs: ['--max-kb', '4'] }), 'バイト');
});

test('既定の上限は700KB：700KB ちょうどは合格、超えると不合格', () => {
  const limit = 700 * 1024;
  const head = GOOD_HTML.replace('</body>', '<!--');
  const tail = '-->\n</body>' + GOOD_HTML.split('</body>')[1];
  const fill = limit - Buffer.byteLength(head + tail, 'utf8');
  assertPasses(run({ html: head + 'a'.repeat(fill) + tail }));
  assertFails(run({ html: head + 'a'.repeat(fill + 1) + tail }), 'バイト');
});

// ---- viewport ----

test('viewport がない、または width=device-width がないと失敗する', () => {
  assertFails(run({ html: GOOD_HTML.replace(/<meta name="viewport"[^>]*>/, '') }), '<meta name="viewport"> がありません');
  assertFails(run({ html: GOOD_HTML.replace('width=device-width, initial-scale=1', 'initial-scale=1') }), 'width=device-width がありません');
});

test('viewport は属性の順が逆でも見つける', () => {
  assertPasses(run({ html: GOOD_HTML.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta content="width=device-width" name="viewport">') }));
});

// ---- 禁止語 ----

const MUST_FAIL = [
  ['甲子園', '夏の甲子園'],
  ['センバツ', 'センバツ出場'],
  ['都市対抗', '都市対抗野球'],
  ['六大学', '東京六大学'],
  ['読売', '読売ジャイアンツ'],
  ['巨人', '巨人軍'],
  ['タイガース', 'タイガース'],
  ['ヤクルト', 'ヤクルト戦'],
  ['楽天', '楽天イーグルス'],
  ['ソフトバンク', 'ソフトバンクホークス'],
  ['日本ハム', '北海道日本ハム'],
  ['ロッテ', '千葉ロッテ'],
  ['西武', '埼玉西武'],
  ['オリックス', 'オリックス・バファローズ'],
  ['NPB', 'NPBの球団'],
  ['MLB', 'MLB挑戦'],
  ['全角ＮＰＢ', 'ＮＰＢ'],
  ['野球人生スロット', '野球人生スロット'],
  ['パワプロ', 'パワプロ風'],
  ['アベレージヒッター', 'アベレージヒッター'],
  ['パワーヒッター', 'パワーヒッター'],
  ['精密機械', '精密機械'],
  ['重い球', '重い球'],
  ['ケガしにくさ', 'ケガしにくさ'],
  ['チャンス○', 'チャンス○'],
  ['チャンス◎', 'チャンス◎'],
  ['ノビ○', 'ノビ○'],
  ['キレ◎', 'キレ◎'],
  ['単独のノビ', '球のノビがいい'],
  ['単独のキレ', '変化球のキレ'],
  ['東京ドーム', '東京ドームで開催'],
  // M13 の W5（T-1313、D-124 (6)）：パチンコ・パチスロの言葉と機種名
  ['確変', '確変が続く'],
  ['激アツ', '激アツ演出'],
  ['激熱', '激熱の展開'],
  ['連チャン', '連チャン中'],
  ['パチンコ', 'パチンコ風'],
  ['パチスロ', 'パチスロ風'],
  ['ジャグラー', 'ジャグラー'],
  ['海物語', '海物語'],
  ['北斗の拳', '北斗の拳'],
  ['沖ドキ', '沖ドキ'],
  ['花の慶次', '花の慶次'],
  ['牙狼', '牙狼'],
];

for (const [label, text] of MUST_FAIL) {
  test(`禁止語：${label} は失敗する`, () => {
    assertFails(run({ html: withBody(`<p>${text}</p>`) }), '不合格: 禁止語がない');
  });
}

const MUST_PASS = [
  '大チャンス', 'チャンスが来た', '楽天的な選手', 'キレイな当たり', 'ノビノビ育つ', '広島', '中日', '阪急', '大会', '全国大会', '地方大会', '強豪私立高', '新設私立高', '貧乏私立中',
  '長打の才', '快足の才', '剛腕の才', '練習の鬼', '大舞台の申し子', 'スカウト注目株', 'ゾーン体質', '伸びしろ無限', '頼れる先輩', 'ケガがち', '本番に弱い', '波が大きい', '伸び悩み',
  'ドラフト会議', '指名', 'ドパゾーン', 'ドパ級', '超特大',
  // M13 の W5：演出の自前の言い方と、日常語・企画書の語（足していない語。check.mjs の FORBIDDEN の上のコメント）
  'ドパ継続', 'ドパゾーン突入', '2連目', '3連目', 'ドパゾーン終了', '大当たり年', '大当たり連発', 'リーチ', 'プレミア', '激しい練習', '熱い試合', '確かめる', '変化球', '連続', '架空の学園', 'チーム', 'ミート', 'パワー', '走力', '肩力', '守備', '選球眼', '球速', '制球', 'スタミナ', '変化球', '球威',
];

test('禁止語の誤検知がない：ゲーム内の語と、日常語は合格する', () => {
  const r = run({ html: withBody(`<p>${MUST_PASS.join('、')}</p>`) });
  assertPasses(r);
});

test('禁止語は src/ のソースでも見つける（行番号つき）', () => {
  const r = run({ src: { 'ui/screens/a.js': "// 説明\nvar s = '甲子園';\n" } });
  assertFails(r, '不合格: 禁止語がない');
  assert.match(r.out, /ui\/screens\/a\.js:2/);
});

test('外部URLは src/ のソースでも見つける', () => {
  assertFails(run({ src: { 'ui/a.js': "var u = 'https://example.com/';\n" } }), 'https://example.com/');
  assertFails(run({ src: { 'styles/a.css': '.a { background: url(https://example.com/a.png); }\n' } }), '不合格: 外部URLがない');
});

test('src/ の html と css の別ファイル参照も見つける', () => {
  assertFails(run({ src: { 'index.html': '<script src="x.js"></script>\n' } }), '<script src="x.js">');
  assertFails(run({ src: { 'styles/a.css': '@font-face { src: url(a.woff2); }\n' } }), 'url(a.woff2)');
});

test('きれいな src/ は合格する（html のテンプレートの目印コメントを含む）', () => {
  assertPasses(
    run({
      src: {
        'index.html': '<!doctype html>\n<meta name="viewport" content="width=device-width">\n<!-- @@DOPA_STYLES@@ -->\n<!-- @@DOPA_SCRIPTS@@ -->\n',
        'styles/base.css': 'body { margin: 0; }\n',
        'engine/a.js': 'globalThis.Dopa = {};\n',
        'engine/order.json': '["a.js"]\n',
      },
    }),
  );
});

// ---- リポジトリの現状 ----

test('現在のリポジトリの src/ は、外部URLと禁止語がない', { skip: !fs.existsSync(path.join(ROOT, 'src')) }, () => {
  const r = spawnSync(process.execPath, [CHECK, '--dist', path.join(os.tmpdir(), 'dopa-no-such-dist', 'index.html')], { encoding: 'utf8' });
  // dist が無いので全体は不合格になる。ここで見るのは src の3項目だけ
  const srcRows = r.stdout.split('\n').filter((l) => l.includes('| src/'));
  assert.equal(srcRows.length, 3, r.stdout);
  for (const row of srcRows) assert.ok(row.includes('合格') && !row.includes('不合格'), row);
});

// 本番の1枚と検査用の1枚が、いまのリポジトリのビルドで両方そろっているとき：どちらも全項目に合格する
test('現在の dist/（本番と検査用の2枚）は全項目に合格する', { skip: !(fs.existsSync(REAL_DIST) && fs.existsSync(path.join(ROOT, 'dist', 'index.test.html'))) }, () => {
  const r = spawnSync(process.execPath, [CHECK], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('dist/index.html') && r.stdout.includes('dist/index.test.html'), r.stdout);
});

test('現在の dist/index.test.html に外部URL・禁止語・打球の名前をわざと足すと失敗する（実演）', { skip: !fs.existsSync(path.join(ROOT, 'dist', 'index.test.html')) }, () => {
  const real = fs.readFileSync(path.join(ROOT, 'dist', 'index.test.html'), 'utf8');
  assertPasses(run({ html: GOOD_HTML, testHtml: real }));
  assertFails(run({ testHtml: real.replace('</body>', '<script src="https://example.com/x.js"></script>\n</body>') }), 'https://example.com/x.js');
  assertFails(run({ testHtml: real.replace('</title>', '甲子園</title>') }), '甲子園');
  assertFails(run({ testHtml: real.replace('</title>', '満塁弾</title>') }), '「満塁弾」');
});

test('現在の dist/index.html に外部URLをわざと足すと失敗する（実演）', { skip: !fs.existsSync(REAL_DIST) }, () => {
  const real = fs.readFileSync(REAL_DIST, 'utf8');
  assertPasses(run({ html: real, src: null }));
  assertFails(run({ html: real.replace('</body>', '<script src="https://example.com/x.js"></script>\n</body>'), src: null }), 'https://example.com/x.js');
  assertFails(run({ html: real.replace('</title>', '甲子園</title>'), src: null }), '甲子園');
});

// ---- 打球の名前（M7、D-062・D-065） ----

for (const name of ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾']) {
  test(`打球の名前：画面の文字の「${name}」は失敗する`, () => {
    assertFails(run({ html: withBody(`<p>${name}</p>`) }), '不合格: 打球の名前がない');
    assertFails(run({ html: withScript(`var label = '${name}';`) }), `「${name}」`);
  });
}

test('打球の名前：行番号つきで出る。全角・半角の揺れ（NFKC）に関係なく、カタカナの語は見つける', () => {
  const r = run({ html: withBody('<p>ok</p>\n<p>ヒット！</p>') });
  assertFails(r, '不合格: 打球の名前がない');
  assert.match(r.out, /dist\/index\.html:\d+ +「ヒット」/);
  // 半角カナ（ﾋｯﾄ）は NFKC で全角になって見つかる
  assertFails(run({ html: withBody('<p>ﾋｯﾄ</p>') }), '「ヒット」');
});

test('打球の名前：内部の識別子（homeRun・grandSlam など）、役の格は合格する', () => {
  assertPasses(run({ html: withScript("var o = { id: 'homeRun', label: '超特大' }; var g = 'grandSlam'; var m = 'miss'; var d = 'ドパ級';") }));
});

test('打球の名前：自己テストの禁止語の一覧のように、文字コード（\\u）で持てば合格する', () => {
  // 「ヒット」= ヒット（minify のあとも、文字のまま出ないので dist に残らない）
  assertPasses(run({ html: withScript("var BANNED = ['\\u30d2\\u30c3\\u30c8', '\\u672c\\u5841\\u6253'];") }));
});

test('打球の名前は dist だけの検査（src/ のコメントや内部の語には出ない）', () => {
  const r = run({
    src: {
      'index.html': '<!doctype html>\n<meta name="viewport" content="width=device-width">\n',
      'engine/a.js': '// 内部の識別子 homeRun（本塁打）はコメントに残してよい\nglobalThis.Dopa = {};\n',
    },
  });
  assertPasses(r);
  assert.ok(r.out.includes('打球の名前がない'), r.out);
});

test('現在の dist/index.html に打球の名前をわざと足すと失敗する（実演）', { skip: !fs.existsSync(REAL_DIST) }, () => {
  const real = fs.readFileSync(REAL_DIST, 'utf8');
  assertPasses(run({ html: real, src: null }));
  for (const name of ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾']) {
    assertFails(run({ html: real.replace('</title>', name + '</title>'), src: null }), `「${name}」`);
  }
});
