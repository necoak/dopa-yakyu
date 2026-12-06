'use strict';
// 保存データ（SavedPlayer）と、プレイが終わった state を手で作る道具（T-107 のテスト用）。
// 形は docs/api.md 4節・11節どおり。数値は config から読む

// 保存した選手（SavedPlayer）。over で項目を上書きする
function makeSaved(C, over) {
  const o = over || {};
  const kind = o.kind || 'batter';
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = o.statValue === undefined ? 60 : o.statValue;
  const base = {
    v: C.save.playerVersion,
    id: 'psaved001',
    name: '保存太郎',
    kind,
    position: kind === 'pitcher' ? 'pitcher' : 'short',
    pitcherStyle: kind === 'pitcher' ? 'power' : null,
    createdAt: 0,
    stats,
    overall: o.statValue === undefined ? 60 : o.statValue,
    abilities: [],
    growthType: 'normal',
    genius: false,
    career: [
      {
        stage: 'elementary',
        school: { type: 'kids', name: 'みどり台キッズ' },
        regularYear: null,
        tiers: [null, null, null, null, null, 1],
        bestTier: 1,
        draft: null,
      },
      {
        stage: 'high',
        school: { type: 'elite', name: '青嵐学園' },
        regularYear: 1,
        tiers: [2, 3, 4],
        bestTier: 4,
        draft: { kind: 'high', scout: 74.2, line: 71, drafted: true, rank: 2, decision: 'join' },
      },
    ],
    mode: 'normal',
    route: 'high',
    drafted: true,
    draftRank: 2,
    draftAge: C.draft.ages.high,
    potentialAdjust: C.teammates.potentialAdjust.high,
    teammates: [],
  };
  const out = Object.assign(base, o);
  delete out.statValue;
  return out;
}

// M5 までの形の保存した選手（古い保存データの読み替えのテスト用。M6、D-053〜D-057）。
// team を持ち、経歴の draft に decision がない。over で項目を上書きする
function makeLegacySaved(C, over) {
  const base = makeSaved(C);
  base.team = 'ドパ港ジャックポッツ';
  for (const e of base.career) if (e.draft) delete e.draft.decision;
  return Object.assign(base, over || {});
}

// プレイの終わった state（phase: 'result'。toSavedPlayer に渡す）。
// opts：{ mode, kind, drafted, route（最後のドラフトの種類）, teammates, stats }。
// drafted が true なら入団（ending.type 'joined'）、false なら引退（'retired'）。M6：途中のドラフトは指名漏れで進んだもの
function makeResultState(C, opts) {
  const o = opts || {};
  const kind = o.kind || 'batter';
  const mode = o.mode || 'normal';
  const route = o.route || 'high';
  const drafted = o.drafted === undefined ? true : o.drafted;
  const stats = o.stats || {};
  if (!o.stats) C.player.stats[kind].forEach((s, i) => (stats[s] = 50 + i + 0.123456));
  const school = (type, stage, name) => ({ type, stage, name, label: 'x' });
  const year = (y, tier) => ({ year: y, spin: y, regular: tier !== null, luck: null, zone: false, injured: false, tier });
  const draftResult = (k, d) => ({
    kind: k,
    age: C.draft.ages[k],
    scout: { average: 50, top2: 60, base: 55, tournament: 2, school: 0, abilities: 0, total: 57.456 },
    line: C.draft.lines[k] + C.modes[mode].draftLineShift,
    chance: 0.4,
    drafted: d,
    rank: d ? 3 : null,
    decision: d ? 'join' : k === route ? 'retire' : 'continue',
  });
  const stages = [
    {
      stage: 'elementary',
      school: school('kids', 'elementary', 'みどり台キッズ'),
      regularYear: null,
      years: [1, 2, 3, 4, 5, 6].map((y) => year(y, y === 6 ? 1 : null)),
      bestTier: 1,
      tournamentScout: 1,
      draft: null,
    },
    {
      stage: 'junior',
      school: school('public', 'junior', '桜坂中'),
      regularYear: 2,
      years: [year(1, null), year(2, 0), year(3, 2)],
      bestTier: 2,
      tournamentScout: 2,
      draft: null,
    },
    {
      stage: 'high',
      school: school('elite', 'high', '青嵐学園'),
      regularYear: 1,
      years: [year(1, 1), year(2, 3), year(3, 2)],
      bestTier: 3,
      tournamentScout: 3,
      draft: draftResult('high', route === 'high' ? drafted : false),
    },
  ];
  if (route === 'workUniv') {
    stages.push({
      stage: 'university',
      school: school('rising', 'university', '若葉台大'),
      regularYear: 1,
      years: [year(1, null), year(2, null), year(3, 2), year(4, 1)],
      bestTier: 2,
      tournamentScout: 2,
      draft: draftResult('university', false),
    });
  }
  if (route !== 'high') {
    stages.push({
      stage: route,
      school: school('public', route, '朝霧工業'),
      regularYear: null,
      years: Array.from({ length: C.timeline.stages[route].spins }, (_, i) => year(i + 1, null)),
      bestTier: -1,
      tournamentScout: C.scout.noTournamentPenalty,
      draft: draftResult(route, drafted),
    });
  }
  const abilities = (o.abilities || ['talent:power', 'bigStage']).map((id) => ({
    id,
    kind: null,
    source: 'start',
    from: null,
    stage: null,
    year: 0,
  }));
  const lastDraft = stages[stages.length - 1].draft;
  return {
    v: 1,
    seed: 1,
    rng: null,
    createdAt: 1764900000000,
    phase: 'result',
    pending: null,
    mode,
    player: {
      id: 'presult01',
      name: 'ドパ太郎',
      kind,
      position: kind === 'pitcher' ? 'pitcher' : 'short',
      pitcherStyle: kind === 'pitcher' ? 'finesse' : null,
      growthType: 'late',
      growthTypeRevealed: true,
      genius: true,
      initialStats: {},
      stats,
      abilities,
    },
    teammates: o.teammates || [],
    teammateBonus: 0,
    career: { stage: stages[stages.length - 1].stage, year: 1, spin: 15, school: stages[stages.length - 1].school, regular: false, zoneYears: 0, luck: null, stages },
    result: null,
    ending: {
      type: drafted ? 'joined' : 'retired',
      saved: drafted,
      stage: stages[stages.length - 1].stage,
      route,
      drafted,
      draftRank: drafted ? lastDraft.rank : null,
      draftAge: lastDraft.age,
      joinBonus: drafted ? C.draft.joinBonusByRank[lastDraft.rank - 1] : null,
      joinGrowth: drafted ? C.draft.joinBonusByRank[lastDraft.rank - 1] * C.modes[mode].growthMult : null,
      overall: 0,
      refused: [],
    },
  };
}

module.exports = { makeSaved, makeLegacySaved, makeResultState };
