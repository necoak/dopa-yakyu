'use strict';
// 乱数の並びの不変の確認（T-920 第1段。T-918 は乱数を引かない約束、D-081 (2)）。
// 基準にするエンジン（コミット済みの HEAD など）を別のディレクトリに取り出し、いまの作業ツリーのエンジンと、同じ seed・同じ操作で
// 通しプレイを何回も遊ばせて、最後の state と全 events を比べる。比べる前に、T-918 で足した項目（spin の stage・year・grade・role・multInfo、
// regularCheck の prevRole）を取り除き、貧乏の社会人の名前の「クラブ」を基準の名前に戻す（名前の材料の差し替えだけが違う）。
//   git archive HEAD | tar -x -C /tmp/head   # 例：基準のエンジンの置き場
//   DOPA_BASE_ENGINE=/tmp/head/src/engine DOPA_FLOW_N=3000 node tests/flow/eval/rng-compare.eval.js
// T-921（regularCheck の roleChances、multInfo の growthTypeRevealed。乱数を引かない）も同じく取り除いて比べる。
// 環境変数 DOPA_LINE23（任意。T-916 前後を比べるとき 88）。DOPA_BASE_ENGINE（必須。基準の src/engine のパス）、DOPA_FLOW_N（既定 1000）、DOPA_FLOW_SEED（既定 500000）。
// ふつうの `node --test tests/` では走らない（*.eval.js）。違いがあれば、最初の違いを出して終了コード1。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(dir, patch) {
  const ctx = vm.createContext({});
  const order = JSON.parse(fs.readFileSync(path.join(dir, 'order.json'), 'utf8'));
  for (const f of order) {
    let code = fs.readFileSync(path.join(dir, f), 'utf8');
    if (patch && f === 'config.js') code = patch(code);
    vm.runInContext(code, ctx, { filename: path.join(dir, f) });
  }
  return vm.runInContext('globalThis.Dopa', ctx);
}
const base = process.env.DOPA_BASE_ENGINE;
if (!base) { console.error('DOPA_BASE_ENGINE（基準の src/engine のパス）が要ります'); process.exit(2); }
const A = load(base);
const ENGINE = path.resolve(__dirname, '..', '..', '..', 'src', 'engine');
// T-921 の確認（T-914）：T-916 の指名ラインの変更（高卒社会人 23歳 86）は指名の結果を変えるので、DOPA_LINE23=88 のときは 86 → 88 に戻して比べる
const B = load(ENGINE, process.env.DOPA_LINE23 ? (code) => {
  const out = code.replace(/workHigh:\s*\{\s*22:\s*82,\s*23:\s*86\s*\}/, 'workHigh: { 22: 82, 23: ' + parseInt(process.env.DOPA_LINE23, 10) + ' }');
  if (out === code) throw new Error('config.js の linesByAge.workHigh 23歳 86 が見つからない');
  return out;
} : null);
// 名前の材料の差し替え（suffixesByType）だけを外した作業ツリーのエンジン。これが基準と文字列で完全に同じなら、違いは名前の差し替えだけ
// 基準がすでに名前の材料の差し替え（T-918 以降）を持つときは、外したエンジンと比べない（B0 = B）
const BASE_HAS_SUFFIXES = /suffixesByType:\s*\{\s*\n/.test(fs.readFileSync(path.join(base, 'config.js'), 'utf8'));
const B0 = BASE_HAS_SUFFIXES ? B : load(ENGINE, (code0) => {
  const code = process.env.DOPA_LINE23 ? code0.replace(/23:\s*86\s*\}/, '23: ' + parseInt(process.env.DOPA_LINE23, 10) + ' }') : code0;
  const out = code.replace(/suffixesByType:\s*\{[^]*?\n        \},/, 'suffixesByType: {},');
  if (out === code) throw new Error('config.js の suffixesByType が見つからない（この評価の書き換えを直す）');
  return out;
});
const N = parseInt(process.env.DOPA_FLOW_N, 10) || 1000;
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 500000;
const MODES = ['normal', 'easy', 'veryEasy'];

function play(D, opts) {
  let { state } = D.engine.newGame({ seed: opts.seed, now: 1000 + opts.seed });
  const out = [];
  let k = 0;
  while (state.phase !== 'result') {
    if (++k > 300) throw new Error('終わらない');
    const action = D.sim.autoAction(state, opts);
    const r = D.engine.step(state, action);
    out.push({ action, events: r.events, phase: r.state.phase });
    state = r.state;
  }
  return { state, out };
}

// 新しい項目を取り除く：spin の stage・year・grade・role、multInfo、prevRole（yearStarted など他のイベントの同名の項目は残す）
function strip(out) {
  const ev = (e) => {
    if (e && e.type === 'spin') {
      const c = Object.assign({}, e);
      delete c.stage; delete c.year; delete c.grade; delete c.role;
      return c;
    }
    return e;
  };
  return out.map((x) => Object.assign({}, x, { events: x.events.map(ev) }));
}
const text = (v) => JSON.stringify(v, (k, x) => (k === 'multInfo' || k === 'prevRole' || k === 'roleChances' ? undefined : x));
// 名前の末尾を落として、prefix だけ比べる（名前の差し替えを外したエンジンとは別に、差し替えたエンジンでも prefix は同じ）
const prefixOnly = (s) => s.replace(/"name":"([^"]*?)(クラブ|製作所|工業|電機|倶楽部)"/g, '"name":"$1"');

let bad = 0;
let nameDiff = 0;
const positions = Object.keys(B.config.player.positions);
for (let i = 0; i < N && bad < 5; i++) {
  const opts = { seed: SEED0 + i, mode: MODES[i % 3], policy: i % 2 ? 'random' : 'smart', position: positions[i % positions.length], teammates: [] };
  const a = play(A, opts);
  const b = play(B, opts);
  const b0 = play(B0, opts);
  const sa = text(strip(a.out));
  const sb = text(strip(b.out));
  const fa = text(a.state);
  const fb = text(b.state);
  // 名前の材料を差し替えないエンジンは、基準と文字列で完全に同じ（乱数の並びと結果が同じ）
  if (text(strip(b0.out)) !== sa || text(b0.state) !== fa) {
    bad++;
    console.log('違い（名前の差し替えを外しても違う） seed ' + opts.seed + ' mode ' + opts.mode);
    continue;
  }
  if (sa === sb && fa === fb) continue;
  // 違いは貧乏の社会人の名前（末尾）だけか
  if (prefixOnly(sa) === prefixOnly(sb) && prefixOnly(fa) === prefixOnly(fb)) {
    nameDiff++;
    continue;
  }
  bad++;
  const x = prefixOnly(sa) !== prefixOnly(sb) ? [prefixOnly(sa), prefixOnly(sb)] : [prefixOnly(fa), prefixOnly(fb)];
  let at = 0;
  while (at < x[0].length && x[0][at] === x[1][at]) at++;
  console.log('違い seed ' + opts.seed + ' mode ' + opts.mode + '\n  基準 …' + x[0].slice(Math.max(0, at - 80), at + 120) + '\n  作業 …' + x[1].slice(Math.max(0, at - 80), at + 120));
}
console.log('比べた ' + N + ' 回（seed ' + SEED0 + '〜）：違い ' + bad + ' 回、名前の末尾だけの違い ' + nameDiff + ' 回');
process.exit(bad ? 1 : 0);
