'use strict';
// M8 の形の保存データ（tests/flow/fixtures/m8-store.json）を作った道具（T-911）。テストからは読まない。
// M8 の最後のコミット（59a7edb）の src/engine を取り出し、その実エンジンで遊んで Store を作る：
//   mkdir /tmp/m8 && git archive 59a7edb src | tar -x -C /tmp/m8
//   node tests/flow/fixtures/gen-m8-store.js /tmp/m8 tests/flow/fixtures/m8-store.json
// M8 の形：経歴に roles・drafts がなく、draft に year・age がない。高卒社会人は3年（tiers が3つ）。
// 前半の選手（チームメイトなし）を、後半の選手が連れている（teammates のつながり）。拒否（refuse）・指名漏れで進んだ（continue）を含む
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.argv[2];
const out = process.argv[3];
const dir = path.join(root, 'src', 'engine');
const ctx = vm.createContext({});
for (const f of JSON.parse(fs.readFileSync(path.join(dir, 'order.json'), 'utf8'))) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
const Dopa = vm.runInContext('globalThis.Dopa', ctx);

const modes = ['normal', 'easy', 'veryEasy'];
const positions = Object.keys(Dopa.config.player.positions);
function play(seed, mode, position, teammates, refuseEvery) {
  let { state } = Dopa.engine.newGame({ seed, now: 1000 + seed });
  let n = 0;
  while (state.phase !== 'result' && n++ < 300) {
    let a = Dopa.sim.autoAction(state, { policy: 'smart', mode, position, teammates });
    if (state.pending.type === 'decideDraft' && state.pending.drafted && refuseEvery && (seed + n) % refuseEvery === 0 && state.pending.options.includes('refuse')) a = { type: 'decideDraft', choice: 'refuse' };
    state = Dopa.engine.step(state, a).state;
  }
  return state.result;
}

const kept = [];
const want = { high: 4, university: 3, workHigh: 5, workUniv: 2 };
const have = { high: 0, university: 0, workHigh: 0, workUniv: 0 };
const routeOf = (p) => p.career[p.career.length - 1].stage === 'high' ? 'high' : p.career[p.career.length - 1].stage;
for (let seed = 1; seed < 4000 && kept.length < 14; seed++) {
  const mode = modes[seed % 3];
  const position = positions[seed % positions.length];
  const p = play(seed, mode, position, [], 3);
  if (!p) continue;
  const r = routeOf(p);
  const key = r === 'university' ? 'university' : r;
  if (have[key] >= want[key]) continue;
  have[key]++;
  kept.push(p);
}
// 後半：前半の選手を連れて入団した選手（つながりが入る）
const lead = kept.slice();
for (let seed = 5000, got = 0; seed < 8000 && got < 4; seed++) {
  const mode = modes[seed % 3];
  const mates = [lead[got % lead.length], lead[(got + 3) % lead.length]].slice(0, 1 + (got % 2));
  const p = play(seed, mode, positions[seed % positions.length], mates, 0);
  if (!p) continue;
  kept.push(p);
  got++;
}
const store = { v: Dopa.config.save.storeVersion, players: kept };
fs.writeFileSync(out, Dopa.save.serialize(store));
console.log(kept.length, JSON.stringify(have), kept.map((p) => p.career.map((c) => c.stage[0] + c.tiers.length).join('>')).join(' | '));
