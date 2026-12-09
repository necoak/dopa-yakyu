'use strict';
// T-1213（M12 の W5、D-122 (4)）：画面全体の光の「1回の光の山の間隔」が 333ms 以上（点滅は1秒に3回まで）であることを、
// 本番の1枚（dist/index.html）の CSS と JS から独立に確かめる。
//
// 経緯：dev-ui の自己テスト（src/ui/selftest-w5.js の cssBlinkProblems）は、規則に animation-duration がある光だけを見る。
// ドパ級・全国優勝の光（.fx-flash--grandSlam・--champion の fx-flash-gs）は、長さを ui.fx.flash が style.animationDuration
// （FX_BIG の ms）で入れるので規則に長さがなく、自己テストは見逃す。QA が keyframes を壊して（2つ目の山を早める）試し、
// 自己テストが気づかないことを見つけた。そこで、光の名前 → keyframes → 長さ（FX_BIG）を結んで山の間隔を測る検査をここに置く。
// 旧版（M11）は fx-flash-gs の山の間隔が 1250ms で 312.5ms だった（T-1212 で 500ms に直した）。
//
// dist/index.html が無ければ（ビルド前）飛ばす。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const MAIN = path.join(ROOT, 'dist', 'index.html');
const MIN_PERIOD_MS = 333;

const have = fs.existsSync(MAIN);
const html = have ? fs.readFileSync(MAIN, 'utf8') : '';

function styleText(h) {
  return [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
}

// @keyframes NAME{ ...{...} ... } を取り出す（入れ子は1段）
function keyframesOf(css, name) {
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

// opacity の点 [割合, 値] を割合の順に
function opacityPoints(body) {
  const pts = [];
  for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const o = /opacity:\s*([\d.]+)/.exec(m[2]);
    if (!o) continue;
    for (const k of m[1].split(',')) {
      const p = k.trim();
      pts.push([p === 'from' ? 0 : p === 'to' ? 1 : parseFloat(p) / 100, parseFloat(o[1])]);
    }
  }
  return pts.sort((a, b) => a[0] - b[0]);
}

// 光の山（前後より高い点）の割合
function peaksOf(pts) {
  const peaks = [];
  for (let j = 0; j < pts.length; j++) {
    const lo = j === 0 ? -1 : pts[j - 1][1];
    const hi = j === pts.length - 1 ? -1 : pts[j + 1][1];
    if (pts[j][1] > lo && pts[j][1] > hi) peaks.push(pts[j][0]);
  }
  return peaks;
}

// FX_BIG（光の名前 → { ms, softMs }）
function flashTimes(h) {
  const out = {};
  for (const m of h.matchAll(/(\w+):\s*\{\s*ms:\s*(\d+),\s*softMs:\s*(\d+)/g)) out[m[1]] = { ms: Number(m[2]), softMs: Number(m[3]) };
  return out;
}

// 光の名前 → 通常の keyframes の名前、動きを減らす設定の keyframes の名前
function flashFrames(css, names) {
  const baseRule = /\.fx-flash\{([^{}]*)\}/.exec(css);
  const baseName = baseRule && /animation:\s*([\w-]+)/.exec(baseRule[1]);
  const softRule = /\.fx-flash\[data-soft\]\{([^{}]*)\}/.exec(css);
  const softName = softRule && /animation-name:\s*([\w-]+)/.exec(softRule[1]);
  const out = {};
  for (const n of names) {
    let normal = baseName ? baseName[1] : null;
    for (const m of css.matchAll(/([^{}]*\.fx-flash--[\w-]+[^{}]*)\{([^{}]*)\}/g)) {
      if (/::|\[data-/.test(m[1])) continue;
      if (!new RegExp('\\.fx-flash--' + n + '(?![\\w-])').test(m[1])) continue;
      const a = /animation-name:\s*([\w-]+)/.exec(m[2]);
      if (a) normal = a[1];
    }
    out[n] = { normal, soft: softName ? softName[1] : null };
  }
  return out;
}

// 山の間隔の問題の一覧（空なら問題なし）
function problems(h) {
  const css = styleText(h);
  const times = flashTimes(h);
  const names = Object.keys(times);
  const frames = flashFrames(css, names);
  const bad = [];
  for (const n of names) {
    for (const kind of ['normal', 'soft']) {
      const kf = frames[n][kind];
      if (!kf) {
        bad.push(`${n}（${kind}）の keyframes が見つからない`);
        continue;
      }
      const body = keyframesOf(css, kf);
      if (!body) {
        bad.push(`${n}（${kind}）の @keyframes ${kf} が見つからない`);
        continue;
      }
      const d = kind === 'normal' ? times[n].ms : times[n].softMs;
      const peaks = peaksOf(opacityPoints(body));
      for (let i = 1; i < peaks.length; i++) {
        const gap = (peaks[i] - peaks[i - 1]) * d;
        if (gap < MIN_PERIOD_MS) bad.push(`${n}（${kind}）の ${kf} の光の山の間隔 ${Math.round(gap)}ms（${d}ms の ${Math.round(peaks[i - 1] * 100)}% と ${Math.round(peaks[i] * 100)}%）`);
      }
    }
  }
  return { bad, names, frames, times };
}

test('光の名前（homeRun・grandSlam・champion）が見つかり、keyframes とつながる', { skip: !have }, () => {
  const p = problems(html);
  assert.deepEqual(p.names.sort(), ['champion', 'grandSlam', 'homeRun']);
  assert.equal(p.frames.grandSlam.normal, 'fx-flash-gs', 'ドパ級の光は fx-flash-gs');
  assert.equal(p.frames.champion.normal, 'fx-flash-gs', '全国優勝の光は fx-flash-gs');
  assert.equal(p.frames.homeRun.normal, 'fx-flash-hr', '超特大の光は fx-flash-hr');
});

test('画面全体の光の山の間隔は 333ms 以上（通常と、動きを減らす設定の両方。D-122 (4)）', { skip: !have }, () => {
  const p = problems(html);
  assert.deepEqual(p.bad, [], p.bad.join(' / '));
});

test('ドパ級の光は2つの山があり、間隔が 333ms を大きくは超えない（山を1つにして誤魔化していない）', { skip: !have }, () => {
  const css = styleText(html);
  const body = keyframesOf(css, 'fx-flash-gs');
  const peaks = peaksOf(opacityPoints(body));
  assert.equal(peaks.length, 2, '山の数');
  const gap = (peaks[1] - peaks[0]) * flashTimes(html).grandSlam.ms;
  assert.ok(gap >= MIN_PERIOD_MS && gap <= 1000, `間隔 ${gap}ms`);
});

test('実演：fx-flash-gs の2つ目の山を早める（M11 の 312.5ms 相当・175ms）と、この検査は気づく', { skip: !have }, () => {
  const css = styleText(html);
  const body = keyframesOf(css, 'fx-flash-gs');
  assert.ok(body, 'fx-flash-gs がある');
  // 山を 14%（175ms）と 20% に早めた壊れた版
  const broken = '0%{opacity:0}6%{opacity:1}14%{opacity:0.45}20%{opacity:0.9}100%{opacity:0}';
  const h2 = html.replace(body, broken);
  assert.notEqual(h2, html, '置き換えられた');
  const p = problems(h2);
  assert.ok(p.bad.some((b) => /grandSlam（normal）/.test(b)), '壊すと気づく：' + p.bad.join(' / '));
  assert.ok(p.bad.some((b) => /champion（normal）/.test(b)), '全国優勝の光にも気づく');
  // M11 の値（5% と 30%、1250ms で 312.5ms）も落ちる
  const m11 = '0%{opacity:0}5%{opacity:1}18%{opacity:0.35}30%{opacity:0.95}100%{opacity:0}';
  const p2 = problems(html.replace(body, m11));
  assert.ok(p2.bad.some((b) => /grandSlam（normal）.*313ms|grandSlam（normal）.*312ms/.test(b)), 'M11 の 313ms に気づく：' + p2.bad.join(' / '));
});
