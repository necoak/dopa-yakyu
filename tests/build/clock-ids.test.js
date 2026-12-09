'use strict';
// T-1320：時計の番号の取り違えの静的な確かめ。
// requestAnimationFrame の番号と setTimeout・setInterval の番号は別々に 1, 2, 3… と振られるので、
// rAF の番号を clearTimeout に渡す（またはその逆）と、関係のない時計が消える（T-1316 の e2e で WebKit の
// 自己テストが終わらなかった原因。src/ui/play-fx.js の stopClock）。
// src/ui/ の .js を読み、次のどれかがあれば不合格にする。
//   (1) 1つの代入の右辺に requestAnimationFrame( と setTimeout( / setInterval( の両方がある（1つの入れ物に2種類の番号を入れる）
//   (2) requestAnimationFrame の番号を入れた入れ物を、同じファイルで clearTimeout / clearInterval に渡している
//   (3) setTimeout / setInterval の番号を入れた入れ物を、同じファイルで cancelAnimationFrame に渡している
// 実行時の見張りは src/ui/selftest-clock.js（?selftest の「時計の番号を取り違えない」）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const UI = path.join(__dirname, '..', '..', 'src', 'ui');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return jsFiles(p);
    return d.name.endsWith('.js') ? [p] : [];
  });
}

// 代入（「入れ物 = 右辺」。右辺は ; か行末まで）を並べる。push(...) で配列に入れるものも拾う
function assignments(code) {
  const out = [];
  const re = /([A-Za-z_$][\w$.]*)\s*=(?!=)\s*([^;\n]*)/g;
  let m;
  while ((m = re.exec(code))) out.push({ target: m[1], rhs: m[2] });
  const push = /([A-Za-z_$][\w$.]*)\.push\(\s*((?:requestAnimationFrame|setTimeout|setInterval)\s*\()/g;
  while ((m = push.exec(code))) out.push({ target: m[1], rhs: m[2] });
  return out;
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 入れ物を止める関数に渡しているか（clearTimeout(x)、x.forEach(clearTimeout) の両方）
function passedTo(code, fn, target) {
  const t = escape(target);
  return new RegExp(`\\b${fn}\\(\\s*${t}\\s*\\)`).test(code) || new RegExp(`${t}\\.forEach\\(\\s*${fn}\\s*\\)`).test(code);
}

function problems(code) {
  const bad = [];
  const raf = new Set();
  const tmo = new Set();
  for (const a of assignments(code)) {
    const hasRaf = /\brequestAnimationFrame\s*\(/.test(a.rhs);
    const hasTmo = /\b(setTimeout|setInterval)\s*\(/.test(a.rhs);
    if (hasRaf && hasTmo) bad.push(`${a.target} に rAF と setTimeout の番号の両方を入れている`);
    if (hasRaf) raf.add(a.target);
    if (hasTmo) tmo.add(a.target);
  }
  for (const t of raf) {
    for (const fn of ['clearTimeout', 'clearInterval']) if (passedTo(code, fn, t)) bad.push(`rAF の番号 ${t} を ${fn} に渡している`);
  }
  for (const t of tmo) {
    if (passedTo(code, 'cancelAnimationFrame', t)) bad.push(`setTimeout の番号 ${t} を cancelAnimationFrame に渡している`);
  }
  return bad;
}

test('確かめ方が取り違えを見つける（T-1316 で見つかった形）', () => {
  const old = [
    'function stopClock() {',
    '  if (timer === null) return;',
    "  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(timer);",
    '  clearTimeout(timer);',
    '  timer = null;',
    '}',
    'function schedule() {',
    "  timer = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(tick) : setTimeout(tick, 16);",
    '}',
  ].join('\n');
  const bad = problems(old);
  assert.ok(bad.some((s) => s.includes('両方')), bad.join(' / '));
  assert.ok(bad.some((s) => s.includes('clearTimeout に渡している')), bad.join(' / '));
  assert.ok(problems('var t = setTimeout(f, 1);\ncancelAnimationFrame(t);').length > 0);
  assert.ok(problems('h.timers.push(requestAnimationFrame(f));\nh.timers.forEach(clearTimeout);').length > 0);
  // 分けて持てば合格
  const good = [
    'if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(tick);',
    'else timer = setTimeout(tick, 16);',
    'if (frame !== null) cancelAnimationFrame(frame);',
    'if (timer !== null) clearTimeout(timer);',
  ].join('\n');
  assert.deepEqual(problems(good), []);
});

test('src/ui/ の .js に時計の番号の取り違えがない', () => {
  const bad = [];
  for (const file of jsFiles(UI)) {
    const rel = path.relative(UI, file);
    for (const p of problems(fs.readFileSync(file, 'utf8'))) bad.push(`${rel}: ${p}`);
  }
  assert.deepEqual(bad, []);
});
