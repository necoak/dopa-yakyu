'use strict';
// T-1315（M13 の W6、D-124）：超接待の上乗せ（show.css の W6 の節・play-show.js）の決まりを、本番の1枚（dist/index.html）から
// 独立に確かめる。dev-ui の自己テスト（selftest-w6.js）は検査用の1枚の中で動くので、ここでは本番の1枚の文字列と CSS だけを見る。
//   1. W6 の keyframes（vx-*）はくり返さない（infinite を付けない）。1回の動きは 2.5 秒以内
//   2. 台の枠の光の帯（zone-band）は不透明度・明るさを変えない（動きは位置だけ）。超接待で速くしても 1 秒より遅い
//   3. 動きを減らす設定（[data-soft]）と早送りのあと（[data-quick]）は、紙吹雪と光の輪を出さない（display: none）
//   4. ほめる文字（接待中！・ナイスドパ！・ドパドパ！・ナイスゾーン！）が本番にあり、遊技機の言葉（D-136。日常語の「大当たり」「リーチ」は
//      企画書に元からあるので数えない）がない
//   5. 自己テストの本体（ui.w6 など）は本番の1枚に入らない（D-108・D-137）
//
// dist/index.html が無ければ（ビルド前）飛ばす。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const MAIN = path.join(ROOT, 'dist', 'index.html');
const have = fs.existsSync(MAIN);
const html = have ? fs.readFileSync(MAIN, 'utf8') : '';
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');

function keyframesOf(name) {
  const start = css.indexOf('@keyframes ' + name + '{');
  if (start < 0) return null;
  let depth = 0;
  let i = css.indexOf('{', start);
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(from, i);
    }
  }
  return null;
}

// 1 つの規則（{ } の中）で、名前 name を使う animation の宣言を集める
function usesOf(name) {
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const d of m[2].split(';')) {
      if (/^\s*animation(-name)?\s*:/.test(d) && d.includes(name)) out.push({ rule: m[1].trim(), decl: d.trim() });
    }
  }
  return out;
}

function seconds(decl) {
  const m = /([\d.]+)(ms|s)\b/.exec(decl.replace(/^[^:]*:/, ''));
  return m ? (m[2] === 'ms' ? parseFloat(m[1]) / 1000 : parseFloat(m[1])) : null;
}

test('W6：vx-* の keyframes はくり返さず、1回の動きは 2.5 秒以内', { skip: !have }, () => {
  const names = [...new Set([...css.matchAll(/@keyframes (vx-[\w-]+)\{/g)].map((m) => m[1]))];
  assert.ok(names.length >= 4, 'W6 の keyframes が見つからない: ' + names.join(','));
  for (const n of names) {
    const uses = usesOf(n);
    assert.ok(uses.length > 0, n + ' を使う規則がない');
    for (const u of uses) {
      assert.ok(!/infinite/.test(u.decl), `${n} がくり返す（${u.rule}）`);
      const s = seconds(u.decl);
      if (s !== null) assert.ok(s <= 2.5, `${n} の長さ ${s}s（${u.rule}）`);
    }
  }
  // 不透明度を行き来させない（1回の薄れ・出現だけ）：vx-burst は 1→0 の一方向
  const burst = keyframesOf('vx-burst');
  assert.ok(burst && /opacity:\s*1/.test(burst) && /opacity:\s*0/.test(burst), 'vx-burst');
});

test('W6：台の枠の帯（zone-band）は位置だけ動く。超接待で速くしても 1 秒より遅い', { skip: !have }, () => {
  const kf = keyframesOf('zone-band');
  assert.ok(kf, 'zone-band の keyframes');
  assert.ok(!/opacity|brightness|filter/.test(kf), '帯の動きが不透明度・明るさを変える: ' + kf);
  const rule = [...css.matchAll(/([^{}]*\[data-vx\][^{}]*play__machine::after[^{}]*)\{([^{}]*)\}/g)].find((m) => /animation-duration/.test(m[2]));
  assert.ok(rule, '超接待の帯の規則（animation-duration）が見つからない');
  const s = seconds(rule[2].match(/animation-duration\s*:[^;]*/)[0]);
  assert.ok(s !== null && s >= 1, '超接待の帯が速すぎる ' + s + 's');
});

test('W6：動きを減らす設定と早送りのあとは、紙吹雪と光の輪を出さない', { skip: !have }, () => {
  for (const sel of ['.fxo[data-soft] .fxo__confetti', '.fxo[data-quick] .fxo__confetti', '.fxo[data-soft] .fxo__burst', '.fxo[data-quick] .fxo__burst', '.fxo--zone[data-soft]::after', '.fxo--zone[data-quick]::after']) {
    const hit = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((m) => m[1].split(',').some((x) => x.trim() === sel) && /display:\s*none/.test(m[2]));
    assert.ok(hit, sel + ' が display:none になっていない');
  }
});

test('W6：ほめる文字が本番にあり、遊技機の言葉を含まない', { skip: !have }, () => {
  const words = ['接待中！', 'ナイスドパ！', 'ドパドパ！', 'ナイスゾーン！'];
  for (const w of words) assert.ok(html.includes(w), w + ' が本番にない');
  const banned = ['確変', '連チャン', '激アツ', '激熱', 'プレミア', 'フリーズ', '保留', '天井', '時短', 'ジャックポット', 'フィーバー'];
  for (const b of banned) assert.ok(!html.includes(b), '禁止語 ' + b + ' が本番にある');
});

test('W6：自己テストの本体は本番の1枚に入らない', { skip: !have }, () => {
  assert.ok(!html.includes('ui.w6') && !html.includes('W6：超接待だけ上乗せ'), '本番に W6 の自己テストがある');
});
