'use strict';
// T-921：乱数を引かない追加で、state と乱数の並びが変わらないことを確かめるための要約（sha256）。
// 決まった通しプレイ（seed・モード・成長ボーナス・学校の選び方・ポジションを変えた PLAYS 人）を最後まで進め、
// 各 step の events と、そのあとの state.rng、最後の state を順に JSON にして sha256 に通す。
// T-921 で足した項目（spin の multInfo.growthTypeRevealed、regularCheck の roleChances）と、M11 の T-1103 で
// 足した項目（spin の playsGames。V6）と M12 の T-1201 で足した項目（spin の zoneYears。Z1）と M13 の T-1306 で足した項目
// （zone の end の summary、career.zoneRun。W5）と M14 の T-1401 で足した項目（setup.draws・setup.rerolls、
// pending の rerollsLeft・rerollsMax。X3）は除いてから要約するので、前のコミットのエンジンで同じ関数を回した値と比べられる。
// config は呼ぶ側が渡す（T-916 で config の値が変わっても比べられるよう、比べるときの config を固定するため）。
// M11（T-1103、V7）で変わった学校の名前と進学先の呼び名は、withM10Names で M10 の値に戻してから比べる。
// M14（T-1403、D-149 (3)）：M14 で変える値（接待・超接待の statCap・growthMult、draftLineShift、genius.veryEasy、突破）は
// withM13Values で M13 の値に戻した config で回し、M14 で足した項目（player.breakthroughs〔playerCreated の player の中も〕、
// YearRecord の breakthrough）を除いてから要約する。これで M14 の前のエンジンと同じ要約になる
// M15（T-1501、D-172 (2)）：M15 で変える値（候補4つ、小学の大会を毎年、小学の基準・幅・ベンチ入りの加減、部費ガチャ5段階、
// 超接待の寄せ方）は withM14Values で M14 の値に戻す（withM13Values もはじめに withM14Values を通すので、M14 より前の要約の
// テストもそのまま比べられる）。M15 で足した項目（poorLuck の probs）は除いてから要約する
// M16（T-1601、docs/api.md 20節の冒頭）：M16 で変える値（引き直しの上限、チームメイトの成長ボーナスの上限と SS、ゾーンの年の
// 保証、特殊能力の持てる数）は withM15Values で M15 の値に戻す（withM14Values もはじめに withM15Values を通すので、M15 より前の
// 要約のテストもそのまま比べられる）。M16 で足した項目（spin の zoneBoost、pending chooseTeammates の rerolls・canReroll）は
// 除いてから要約する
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

// T-921 と M11（T-1103）で足した項目を除いた写し（入力は変えない）
function stripT921(events) {
  return JSON.parse(JSON.stringify(events)).map((e) => {
    if (e.type === 'spin' && e.multInfo) delete e.multInfo.growthTypeRevealed;
    if (e.type === 'regularCheck') delete e.roleChances;
    if (e.type === 'spin') delete e.playsGames; // M11（T-1103、V6）
    if (e.type === 'spin') delete e.zoneYears; // M12（T-1201、Z1）
    if (e.type === 'zone') delete e.summary; // M13（T-1306、W5）
    if (e.type === 'playerCreated' && e.player) delete e.player.breakthroughs; // M14（T-1403、X5）
    if (e.type === 'poorLuck') delete e.probs; // M15（T-1501、D-167 (3)）
    if (e.type === 'spin') delete e.zoneBoost; // M16（T-1601、Q3）
    return e;
  });
}

// M13（T-1306、W5）で足した state の項目（career.zoneRun）を除いた写し（入力は変えない）。
// M14（T-1401、X3。D-149 (3)）で足した state の項目（setup.draws・setup.rerolls〔setup.prev の入れ子の中も〕、
// pending chooseTeammates の rerollsLeft・rerollsMax）も除く。引き直さない通しプレイでは、これらを除けば
// M14 の前のエンジンと同じ state になる
function stripM13State(state) {
  const s = JSON.parse(JSON.stringify(state));
  if (s.career) delete s.career.zoneRun;
  stripM14State(s);
  return s;
}

// M14（T-1401、X3）で足した state の項目をその場で除く（setup.prev の入れ子もたどる）。戻り値は s。
// M14（T-1403、X5）で足した player.breakthroughs と YearRecord の breakthrough も除く
function stripM14State(s) {
  for (let x = s; x && typeof x === 'object'; x = x.setup ? x.setup.prev : null) {
    if (x.setup && typeof x.setup === 'object') {
      delete x.setup.draws;
      delete x.setup.rerolls;
    }
    if (x.player && typeof x.player === 'object') delete x.player.breakthroughs;
    if (x.career && Array.isArray(x.career.stages)) {
      for (const r of x.career.stages) for (const y of r.years || []) delete y.breakthrough;
    }
    if (x.pending && x.pending.type === 'chooseTeammates') {
      delete x.pending.rerollsLeft;
      delete x.pending.rerollsMax;
      delete x.pending.rerolls; // M16（T-1601、Q1）
      delete x.pending.canReroll; // M16（T-1601、Q1）
    }
  }
  return s;
}

// M11（T-1103、V7）で変わった学校の名前の材料と進学先の呼び名を、M10 の値に戻した config の写し（入力は変えない）。
// 名前の末尾を引く回数（pick）は M10 と同じなので、乱数の並びは変わらず、選ばれる文字だけが変わる。
// 要約には events と state の学校名・呼び名が入るので、M10 までのエンジンと比べるにはここで戻す
const M10_SUFFIXES = {
  junior: ['中学校', '学園中等部', '学院中学'],
  high: ['高校', '学園', '学院', '学園高校'],
  university: ['大学', '学院大学', '学園大学'],
  work: ['製作所', '工業', '電機', '倶楽部'],
};
const M10_POOR_NAMES = { junior: '貧乏私立中', high: '貧乏私立高', university: '貧乏私大', work: '貧乏クラブチーム' };

function withM10Names(config) {
  const c = JSON.parse(JSON.stringify(config));
  c.schools.namePool.suffixes = JSON.parse(JSON.stringify(M10_SUFFIXES));
  delete c.schools.namePool.suffixesByType.public;
  c.schools.names.poor = Object.assign({}, M10_POOR_NAMES);
  c.schools.types.poor.label = '貧乏';
  return c;
}

// M13 までの値（D-149 (3)）。M14 で変える値（T-1403 の突破、T-1405 の調整）をここに戻す
const M13_VALUES = {
  modes: {
    normal: { growthMult: 1.0, statCap: 100, draftLineShift: 0 },
    easy: { growthMult: 0.8, statCap: 85, draftLineShift: -12 },
    veryEasy: { growthMult: 0.65, statCap: 75, draftLineShift: -18 },
  },
  geniusVeryEasy: { prob: 0.2, initialBonus: 5, tripleOrBetterMult: 1.2 },
};

// M14 の値（D-172 (2)）。M15 で変える値をここに戻す（参照モードの M14 の値とは別。外れ年は 0.5倍）
const M14_VALUES = {
  offerCount: 3,
  elementaryTournamentYears: [6],
  kidsTournamentFromYear: 6,
  poorLuck: [
    { id: 'jackpot', label: '大当たり年', prob: 0.15, growthMult: 1.8, zone: true },
    { id: 'normal', label: 'ふつうの年', prob: 0.45, growthMult: 1.0, zone: false },
    { id: 'bust', label: '外れ年', prob: 0.40, growthMult: 0.5, zone: false },
  ],
  // T-1503（M15 の調整、D-173）で変えた値の M14 の値：指名ライン、年齢ごとのライン、強豪の大会の表、接待・超接待の
  // 成長の補正と指名ラインの補正
  draftLines: { high: 77, workHigh: 75, university: 81, workUniv: 86 },
  linesByAge: { workHigh: { 22: 82, 23: 86 } },
  eliteDist: [0.30, 0.30, 0.25, 0.10, 0.05],
  modes: {
    easy: { growthMult: 0.87, draftLineShift: -8 },
    veryEasy: { growthMult: 0.70, draftLineShift: -18 },
  },
};

// M15 の値（docs/api.md 20節の冒頭）。M16 で変える値をここに戻す
const M15_VALUES = {
  rerollMax: 3,
  bonusCap: 0.15,
  bonusSS: 0.05,
  guaranteeTripleOrBetter: false,
  abilitiesMaxCount: 5,
  // T-1603（M16 の調整、D-188 (3)）で変えた値の M15 の値：指名ライン、年齢ごとのライン、接待・超接待の成長の補正
  draftLines: { high: 77, workHigh: 78, university: 84, workUniv: 90 },
  linesByAge: { workHigh: { 22: 85, 23: 89 } },
  easyGrowthMult: 0.85,
  veryEasyGrowthMult: 0.65,
  // T-1603 の再調整（I6 の帯）で変えた部費ガチャの M15 の値（大当たり年 2.0・当たり年 20% 1.25・ふつうの年 35%・ハズレ年 0.45）
  poorLuck: [
    { id: 'jackpot', label: '大当たり年', prob: 0.10, growthMult: 2.0, zone: true },
    { id: 'good', label: '当たり年', prob: 0.20, growthMult: 1.25, zone: false },
    { id: 'normal', label: 'ふつうの年', prob: 0.35, growthMult: 1.0, zone: false },
    { id: 'bust', label: 'ハズレ年', prob: 0.30, growthMult: 0.45, zone: false },
    { id: 'bigBust', label: '大ハズレ年', prob: 0.05, growthMult: 0.2, zone: false },
  ],
};

// T-1603 の値（M16 の既定）。withM15Values はこの値のときだけ M15 の値に戻す（参照モードの config は
// 指名ラインと成長の補正を別の値に固定しているので、そのまま残す）
const M16_TUNED = {
  draftLines: { high: 77, workHigh: 80, university: 86, workUniv: 92 },
  linesByAge: { workHigh: { 22: 87, 23: 91 } },
  easyGrowthMult: 0.86,
  veryEasyGrowthMult: 0.66,
  poorLuck: [
    { id: 'jackpot', label: '大当たり年', prob: 0.10, growthMult: 1.6, zone: true },
    { id: 'good', label: '当たり年', prob: 0.15, growthMult: 1.45, zone: false },
    { id: 'normal', label: 'ふつうの年', prob: 0.40, growthMult: 1.0, zone: false },
    { id: 'bust', label: 'ハズレ年', prob: 0.30, growthMult: 0.5, zone: false },
    { id: 'bigBust', label: '大ハズレ年', prob: 0.05, growthMult: 0.2, zone: false },
  ],
};
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// M16 で変える値を M15 の値に戻した config の写し（入力は変えない。docs/api.md 20節の冒頭）：player.reroll.max 3、
// teammates.bonusCap 0.15、bonusByRank.SS 0.05、zone.guaranteeTripleOrBetter false、abilities.maxCount 5。
// T-1603：調整で変えた値（draft.lines・draft.linesByAge・modes.easy.growthMult・modes.veryEasy.growthMult・schools.poorLuck）も、
// T-1603 の値（M16_TUNED）のときだけ M15 の値に戻す（参照モードの固定の値は変えない）。
// ほかの値は渡した config のまま（withM14Values などと重ねられる）。M16 の前のエンジンの config に通しても同じ値になる
// （zone.guaranteeTripleOrBetter は前のエンジンでは読まれない）ので、前のエンジンで測った要約と比べられる
function withM15Values(config) {
  const c = JSON.parse(JSON.stringify(config));
  c.player.reroll.max = M15_VALUES.rerollMax;
  c.teammates.bonusCap = M15_VALUES.bonusCap;
  c.teammates.bonusByRank.SS = M15_VALUES.bonusSS;
  c.zone.guaranteeTripleOrBetter = M15_VALUES.guaranteeTripleOrBetter;
  c.abilities.maxCount = M15_VALUES.abilitiesMaxCount;
  if (sameJson(c.draft.lines, M16_TUNED.draftLines)) c.draft.lines = JSON.parse(JSON.stringify(M15_VALUES.draftLines));
  if (sameJson(c.draft.linesByAge, M16_TUNED.linesByAge)) c.draft.linesByAge = JSON.parse(JSON.stringify(M15_VALUES.linesByAge));
  if (c.modes.easy.growthMult === M16_TUNED.easyGrowthMult) c.modes.easy.growthMult = M15_VALUES.easyGrowthMult;
  if (c.modes.veryEasy.growthMult === M16_TUNED.veryEasyGrowthMult) c.modes.veryEasy.growthMult = M15_VALUES.veryEasyGrowthMult;
  if (sameJson(c.schools.poorLuck, M16_TUNED.poorLuck)) c.schools.poorLuck = JSON.parse(JSON.stringify(M15_VALUES.poorLuck));
  return c;
}

// M15 で変える値を M14 の値に戻した config の写し（入力は変えない。D-172 (2)）：候補3つ（offerOrder なし、offerCount 3）、
// 小学の大会は小6だけ（tournamentYears [6]、kids.tournamentFromYear 6、benchTournamentFromYear なし）、小学の基準・幅・
// ベンチ入りの加減の段階ごとの値なし、部費ガチャは M14 の3段階、超接待の寄せ方（modes.*.luck）なし。
// T-1503：指名ライン・年齢ごとのライン・強豪の大会の表・接待と超接待の成長の補正と指名ラインの補正も M14 の値に戻す。
// ほかの値は渡した config のまま（withM10Names・withM13Values と重ねられる）。
// M16（T-1601）：はじめに withM15Values で M16 の値も戻す（M14 では M16 で変える値は M15 と同じ）
function withM14Values(config) {
  const c = withM15Values(config);
  c.schools.offerCount = M14_VALUES.offerCount;
  delete c.schools.offerOrder;
  c.timeline.stages.elementary.tournamentYears = M14_VALUES.elementaryTournamentYears.slice();
  c.schools.types.kids.tournamentFromYear = M14_VALUES.kidsTournamentFromYear;
  delete c.schools.types.kids.benchTournamentFromYear;
  delete c.schools.regularBaseByYear;
  delete c.schools.regularLogisticScaleByStage;
  delete c.schools.benchOffsetByStage;
  c.schools.poorLuck = JSON.parse(JSON.stringify(M14_VALUES.poorLuck));
  for (const m of Object.keys(c.modes)) delete c.modes[m].luck;
  // T-1503：調整で変えた値も M14 の値に戻す
  c.draft.lines = JSON.parse(JSON.stringify(M14_VALUES.draftLines));
  c.draft.linesByAge = JSON.parse(JSON.stringify(M14_VALUES.linesByAge));
  c.tournament.dist.elite = M14_VALUES.eliteDist.slice();
  for (const m of Object.keys(M14_VALUES.modes)) Object.assign(c.modes[m], M14_VALUES.modes[m]);
  return c;
}

// M14 で変える値を M13 の値に戻した config の写し（入力は変えない。D-149 (3)）：modes.*.statCap・growthMult・draftLineShift、
// genius.veryEasy の prob・initialBonus・tripleOrBetterMult、breakthrough.modes を []（突破なし）。
// M15（D-172 (2)）：はじめに withM14Values で M15 の値も戻す（M13 では M15 で変える値は M14 と同じ）。
// ほかの値（学校の名前など）は渡した config のまま（withM10Names と重ねられる）
function withM13Values(config) {
  const c = withM14Values(config);
  for (const m of Object.keys(M13_VALUES.modes)) Object.assign(c.modes[m], M13_VALUES.modes[m]);
  Object.assign(c.genius.veryEasy, M13_VALUES.geniusVeryEasy);
  if (c.breakthrough) c.breakthrough.modes = [];
  return c;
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
    h.update(JSON.stringify(stripM13State(state)));
  }
  return { hash: h.digest('hex'), steps, plays: PLAYS };
}

// M13（T-1306、W5・D-115・D-122）：乱数を引かない追加（zone の end の summary、career.zoneRun）の前後で、同じ seed・
// 同じ行動の通しプレイが同じに進むことを確かめるための要約。rngDigest より強く、各 step の events（summary を除く）と、
// 各 step のあとの state 全体（career.zoneRun を除く）を順に sha256 に通す。M11 までに足した項目は除かない
// （比べる相手は M13 の起点のエンジン。そこにもある項目なので）。M12 の T-1201 で足した spin の zoneYears（Z1）は、
// M13 の起点（M12 のマージ前）にはないので除く（main の M12 とのマージ、T-1322）。
// 戻り値 { hash, steps, plays, zoneEnds }（zoneEnds は zone の end の数。通しプレイがゾーンを通ることの確かめ）
function stepDigest(Dopa, config, plays) {
  const E = Dopa.engine;
  const SIM = Dopa.sim;
  const h = crypto.createHash('sha256');
  let steps = 0;
  let zoneEnds = 0;
  for (let i = 0; i < plays; i++) {
    const opts = playOptions(i);
    opts.seed = 91000 + i;
    let state = E.newGame({ seed: opts.seed, now: 0, teammateBonus: opts.teammateBonus }, config).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const action = SIM.autoAction(state, opts, config);
      const r = E.step(state, action, config);
      const events = JSON.parse(JSON.stringify(r.events)).map((e) => {
        if (e.type === 'zone' && e.status === 'end') zoneEnds++;
        if (e.type === 'zone') delete e.summary;
        if (e.type === 'spin') delete e.zoneYears; // M12（T-1201、Z1）
        if (e.type === 'playerCreated' && e.player) delete e.player.breakthroughs; // M14（T-1403、X5）
        if (e.type === 'poorLuck') delete e.probs; // M15（T-1501、D-167 (3)）
        if (e.type === 'spin') delete e.zoneBoost; // M16（T-1601、Q3）
        return e;
      });
      h.update(JSON.stringify(events));
      h.update(JSON.stringify(stripM13State(r.state)));
      state = r.state;
      steps++;
    }
    if (state.phase !== 'result') throw new Error('通しプレイが終わらない: seed ' + opts.seed);
  }
  return { hash: h.digest('hex'), steps, plays, zoneEnds };
}

module.exports = { rngDigest, stepDigest, stripT921, stripM13State, stripM14State, withM10Names, withM13Values, withM14Values, withM15Values, M13_VALUES, M14_VALUES, M15_VALUES, playOptions, PLAYS };
