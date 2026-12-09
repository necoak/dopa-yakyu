'use strict';
// T-1204：エンジンの純粋さの見張り（M12 の W1 で、乱数を引かない関数が増えたので足した）。
// src/engine/ の本体のコードに、シードなしの乱数（Math.random）と時刻（Date.now・new Date・performance.now）が
// ないことを、コメントと文字列を除いて確かめる。エンジンの乱数の関数を数えるテスト（tests/engine/m12-t1202.test.js）は、
// Math.random を直接呼ぶ不具合を見つけられないので、ここで押さえる。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ENGINE_DIR = path.resolve(__dirname, '..', '..', 'src', 'engine');
const FORBIDDEN = /\bMath\s*\.\s*random\b|\bDate\s*\.\s*now\b|\bnew\s+Date\b|\bperformance\s*\.\s*now\b|\bcrypto\s*\.\s*getRandomValues\b/;

// コメント（// と /* */）と文字列・テンプレートの中身を空にする（簡単な走査。正規表現リテラルは文字列として扱わない）
function stripCommentsAndStrings(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
    } else if (c === "'" || c === '"' || c === '`') {
      const q = c;
      i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\') i++;
        i++;
      }
      i++;
      out += q + q;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

test('src/engine/ のコードに Math.random・時刻・crypto の乱数がない', () => {
  const files = fs.readdirSync(ENGINE_DIR).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 15, 'エンジンのファイルが見つかる');
  const found = [];
  for (const f of files) {
    const code = stripCommentsAndStrings(fs.readFileSync(path.join(ENGINE_DIR, f), 'utf8'));
    code.split('\n').forEach((line, k) => {
      if (FORBIDDEN.test(line)) found.push(f + ':' + (k + 1) + ' ' + line.trim());
    });
  }
  assert.deepEqual(found, []);
});

test('見張りが効く：Math.random・Date.now を含むコードは見つかり、コメントと文字列の中は見逃す', () => {
  assert.ok(FORBIDDEN.test(stripCommentsAndStrings('const x = Math.random();')));
  assert.ok(FORBIDDEN.test(stripCommentsAndStrings('const t = Date.now();')));
  assert.ok(FORBIDDEN.test(stripCommentsAndStrings('const t = new Date();')));
  assert.ok(!FORBIDDEN.test(stripCommentsAndStrings('// Math.random は使わない\nconst s = "Date.now";')));
  assert.ok(!FORBIDDEN.test(stripCommentsAndStrings('/* new Date */ const a = 1;')));
});
