// 公開名をつなぐ（T-108）。docs/api.md 1節・9〜12節・14節・15節
//
// Dopa.engine・Dopa.view・Dopa.save・Dopa.fixtures・Dopa.sim を、Dopa.core の中身につなぐ。
// Dopa.engine.kind = 'real' を付ける（本物のエンジンの印。UI の仮のエンジンは M2 中に削除した。D-036、docs/api.md 15節）。
// このファイルは src/engine/order.json の最後に置く
(function (Dopa) {
  'use strict';

  const core = Dopa.core;

  Dopa.engine = Object.freeze({
    kind: 'real',
    newGame: core.game.newGame,
    step: core.game.step,
    validateName: core.player.validateName,
    teammateEval: core.teammates.evalOf,
    teammateBonusTotal: core.teammates.bonusTotal,
    teammateMatch: core.teammates.matchOf, // M8（D-068）
    teammateBonusTotalFor: core.teammates.bonusTotalFor, // M8
    regularChance: core.school.regularChance,
    roleChances: core.school.roleChances, // M9（D-074）
    releaseThreshold: core.draft.releaseThreshold, // M9（D-076）。releaseThreshold(stage, year, mode?, config?)
    scoutBreakdown: core.draft.scoutBreakdownOfState,
    scoutOutlook: core.draft.scoutOutlook, // M9 の追加（T-918、D-081）。scoutOutlook(state, config?)
    draftChance: core.draft.chance,
    toSavedPlayer: core.save.toSavedPlayer,
    randomName: core.player.randomName, // M10（T-1001、D-095）。randomName(seed, avoid?, config?)
    // M11（T-1106、V8・D-110）：ドラフトのあとの選択に出す見込み（表示だけの目安。乱数を引かない）
    refuseOutlook: core.draft.refuseOutlook,
    continueOutlook: core.draft.continueOutlook,
    // M13（T-1302、W1・D-121）：チームメイト選択の「おすすめで選ぶ」（乱数を引かない）。
    // recommendTeammates(player, savedPlayers, max?, config?) → RecommendResult
    recommendTeammates: core.teammates.recommend,
    // M14（X5、D-151 (3)。docs/api.md 18.4）：能力ごとの上限。statCapOf(player, stat, mode, config?) → 数
    // （突破した能力は breakthrough.cap、ほかは modes[mode].statCap。伸びの「上限」の札の数、能力の棒の目盛り）
    statCapOf: core.slot.statCapOf,
    // M16（Q2、D-184 (4)。docs/api.md 20.1）：成長ボーナスの合計の理論上いちばん大きい値（いまの値で 0.36）。
    // teammateBonusMax(config?) → 数。UI のメーターの満タンの目安（UI で式を持たない）
    teammateBonusMax: core.teammates.teammateBonusMax,
  });

  Dopa.view = Object.freeze(Object.assign({}, core.view));

  Dopa.save = Object.freeze({
    emptyStore: core.save.emptyStore,
    parse: core.save.parse,
    serialize: core.save.serialize,
    addPlayer: core.save.addPlayer,
    // M14（X2、D-153）：名鑑がいっぱいか、入れ替えて保存（上限で止めるのは UI。docs/api.md 18.6）
    isFull: core.save.isFull,
    replacePlayer: core.save.replacePlayer,
    removePlayer: core.save.removePlayer,
    findPlayer: core.save.findPlayer,
    careerRoles: core.save.careerRoles, // M9：経歴の年ごとの立場（古いデータは null）
    careerDrafts: core.save.careerDrafts, // M9：経歴のドラフトの全部（古いデータは [draft] か []）
    rosterRecords: core.save.rosterRecords, // M11（T-1106、V9・D-109）：名鑑の記録（保存のキーは増やさない）
    // M10（T-1001、D-095）：前回の設定（LastSetup。キー dopadama.v1.last）。読み書きは UI
    lastSetupOf: core.save.lastSetupOf,
    parseLastSetup: core.save.parseLastSetup,
    serializeLastSetup: core.save.serializeLastSetup,
    lastTeammates: core.save.lastTeammates,
  });

  Dopa.fixtures = Object.freeze({
    forScreen: core.fixtures.forScreen,
    samplePlayers: core.fixtures.samplePlayers,
  });

  // runJob・overviewJob・schools・stage2Plan・stage2・stage1・judge は T-109（ブラウザで分けて進める入口と、バランス検証の判定）
  Dopa.sim = Object.freeze({
    autoAction: core.sim.autoAction,
    playOne: core.sim.playOne,
    run: core.sim.run,
    overview: core.sim.overview,
    runJob: core.sim.runJob,
    overviewJob: core.sim.overviewJob,
    schools: core.sim.schools,
    stage2Plan: core.sim.stage2Plan,
    stage2: core.sim.stage2,
    stage1: core.sim.stage1,
    judge: core.sim.judge,
    m16Goals: core.sim.m16Goals, // M16（D-187 (1)。docs/api.md 20.4）。m16Goals(rows, config?)
  });
})(globalThis.Dopa);
