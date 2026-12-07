'use strict';
// T-921：乱数を引かない追加で、state と乱数の並びが変わらないことを確かめるための要約（sha256）。
// 決まった通しプレイ（seed・モード・成長ボーナス・学校の選び方・ポジションを変えた PLAYS 人）を最後まで進め、
// 各 step の events と、そのあとの state.rng、最後の state を順に JSON にして sha256 に通す。
// T-921 で足した項目（spin の multInfo.growthTypeRevealed、regularCheck の roleChances）は除いてから要約するので、
// T-918 のコミット（1e7f071）のエンジンで同じ関数を回した値と比べられる。
// config は呼ぶ側が渡す（T-916 で config の値が変わっても比べられるよう、比べるときの config を固定するため）。
const crypto = require('node:crypto');

const PLAYS = 160;
const MODES = ['normal', 'easy', 'veryEasy'];
const POSITIONS = ['pitcher', 'catcher', 'short', 'outfield'];

function playOptions(i) {
  return {
    seed: 47000 + i,
    mode: MODES[i % 3],
    teammateBonus: [0, 0.09, 0.15][Math.floor(i / 3) % 3],
    policy: i % 2 ? 'random' : 'smart',
    position: POSITIONS[Math.floor(i / 9) % 4],
  };
}

// T-921 で足した項目を除いた写し（入力は変えない）
function stripT921(events) {
  return JSON.parse(JSON.stringify(events)).map((e) => {
    if (e.type === 'spin' && e.multInfo) delete e.multInfo.growthTypeRevealed;
    if (e.type === 'regularCheck') delete e.roleChances;
    return e;
  });
}

// 戻り値 { hash, steps, plays }
function rngDigest(Dopa, config) {
  const E = Dopa.engine;
  const SIM = Dopa.sim;
  const h = crypto.createHash('sha256');
  let steps = 0;
  for (let i = 0; i < PLAYS; i++) {
    const opts = playOptions(i);
    let state = E.newGame({ seed: opts.seed, now: 0, teammateBonus: opts.teammateBonus }, config).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const action = SIM.autoAction(state, opts, config);
      const r = E.step(state, action, config);
      h.update(JSON.stringify(stripT921(r.events)));
      h.update(JSON.stringify(r.state.rng));
      state = r.state;
      steps++;
    }
    if (state.phase !== 'result') throw new Error('通しプレイが終わらない: seed ' + opts.seed);
    h.update(JSON.stringify(state));
  }
  return { hash: h.digest('hex'), steps, plays: PLAYS };
}

module.exports = { rngDigest, stripT921, playOptions, PLAYS };
