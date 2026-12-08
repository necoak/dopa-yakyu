'use strict';
// M11 は「見せ方」だけを変えたはずなので、M10 の先端（bfe807a）のエンジンと、いまのエンジンを、同じ seed・同じ操作で通しプレイさせて、
// 乱数の並び（各 step のあとの state.rng）・各 step の phase・events・最後の state を比べる（T-1112。D-107 (3)）。
// rng-compare.eval.js（M9 の受け入れ用）は M11 のことばの変更で名前が違うので使えない。これは次を除いて比べる：
//   - 名前・呼び名の文字（name・localName・label・school の名前）。M11 の V7 で学校の名前の付け方が変わった
//   - spin の playsGames（M11 で足した表示用の項目。乱数を引かない）
// 使い方：
//   git archive bfe807a | tar -x -C <置き場>
//   DOPA_BASE_ENGINE=<置き場>/src/engine DOPA_FLOW_N=3000 node tests/flow/eval/rng-compare-m10.eval.js
// 環境変数：DOPA_BASE_ENGINE（必須）、DOPA_FLOW_N（既定 1000）、DOPA_FLOW_SEED（既定 500000）。違いがあれば最初の違いを出して終了コード1。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(dir) {
  const ctx = vm.createContext({});
  const order = JSON.parse(fs.readFileSync(path.join(dir, 'order.json'), 'utf8'));
  for (const f of order) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: path.join(dir, f) });
  return vm.runInContext('globalThis.Dopa', ctx);
}
const base = process.env.DOPA_BASE_ENGINE;
if (!base) { console.error('DOPA_BASE_ENGINE（基準の src/engine のパス）が要ります'); process.exit(2); }
const A = load(base);
const B = load(path.resolve(__dirname, '..', '..', '..', 'src', 'engine'));
const N = parseInt(process.env.DOPA_FLOW_N, 10) || 1000;
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 500000;
const MODES = ['normal', 'easy', 'veryEasy'];
const SKIP_KEYS = new Set(['name', 'localName', 'label', 'playsGames']);
const text = (v) => JSON.stringify(v, (k, x) => (SKIP_KEYS.has(k) ? undefined : x));

function play(D, opts) {
  let { state } = D.engine.newGame({ seed: opts.seed, now: 1000 + opts.seed });
  const out = [];
  let k = 0;
  while (state.phase !== 'result') {
    if (++k > 400) throw new Error('終わらない');
    const action = D.sim.autoAction(state, opts);
    const r = D.engine.step(state, action);
    out.push({ action, events: r.events, phase: r.state.phase, rng: r.state.rng, stats: r.state.player && r.state.player.stats });
    state = r.state;
  }
  return { state, out };
}

let bad = 0;
let steps = 0;
let rngSteps = 0;
const positions = Object.keys(B.config.player.positions);
for (let i = 0; i < N && bad < 5; i++) {
  const opts = { seed: SEED0 + i, mode: MODES[i % 3], policy: i % 2 ? 'random' : 'smart', position: positions[i % positions.length], teammates: [] };
  const a = play(A, opts);
  const b = play(B, opts);
  if (a.out.length !== b.out.length) { bad++; console.log('step 数が違う seed ' + opts.seed + ' ' + a.out.length + ' / ' + b.out.length); continue; }
  let found = false;
  for (let k = 0; k < a.out.length && !found; k++) {
    steps++;
    const x = a.out[k];
    const y = b.out[k];
    if (JSON.stringify(x.rng) !== JSON.stringify(y.rng)) { found = true; bad++; console.log('乱数の並びが違う seed ' + opts.seed + ' step ' + k + ' ' + x.action.type); break; }
    rngSteps++;
    if (text(x) !== text(y)) {
      found = true;
      bad++;
      const sx = text(x);
      const sy = text(y);
      let at = 0;
      while (at < sx.length && sx[at] === sy[at]) at++;
      console.log('events・phase・能力が違う seed ' + opts.seed + ' step ' + k + ' ' + x.action.type + '\n  M10 …' + sx.slice(Math.max(0, at - 80), at + 120) + '\n  M11 …' + sy.slice(Math.max(0, at - 80), at + 120));
    }
  }
  if (!found && text(a.state) !== text(b.state)) { bad++; console.log('最後の state が違う seed ' + opts.seed); }
}
console.log('比べた ' + N + ' 回（seed ' + SEED0 + '〜）・' + steps + ' step（乱数の並びが同じ ' + rngSteps + '）：違い ' + bad + ' 回');
process.exit(bad ? 1 : 0);
