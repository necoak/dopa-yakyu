// 大会（T-104）。Dopa.core.tournament
//
// 企画書：大会 ＞ 結果とボーナス、学校ごとの勝ち上がりやすさ / チームメイト ＞ 成長ボーナス（大会への効果）/
//         特殊能力 ＞ 一覧（大舞台の申し子、本番に弱い）/ 能力値システム ＞ 総合とスカウト評価（大会の実績）
// docs/api.md 4節（StageRecord.bestTier・tournamentScout、YearRecord.tier）、6節（pending の localName・nationalName）、
//   7節（大会、年の終わりの stageEnded）、8節（tournament、tournamentSkipped、stageEnded）
// 決定：D-015（チームメイトの補正）、D-016（出なかった段階の −3）、D-017（大会の伸びにチームメイトの成長ボーナスを
//   かけない。80以上の半減はかける）、D-021（新設の公式戦）、D-023（大舞台の申し子・本番に弱いの仮の値）
//
// 結果の確率（distFor）：
//   1. 学校の種類の表 config.tournament.dist[type]（小学 kids は普通と同じ、新設は出られる年から同じ表）
//   2. 地方ベスト8以上（tournament.upperFromTier 以上）の各段に倍率 m をかける。
//      m = (1 + teammates.tournament.perBonus × 成長ボーナス合計) × 大舞台の申し子の倍率
//   3. 増えた分の扱いは teammates.tournament.normalize：
//      'absorbLoss'（既定）：敗退から引く。上位の合計が1を超えたら上位だけで割り戻し、敗退は0
//      'renormalize'（参照モード）：全体を合計で割り戻す（参照シミュレーションの roll_tier）
//   倍率はすべての上位の段に同じだけかかるので、チームメイトと大舞台の申し子を順にかけても、
//   まとめてかけても同じ確率になる（どちらの割り戻し方でも）。そこで1つの倍率にまとめてかける
//
// 1回の大会（play）：
//   1. 上の確率で段を引く（乱数1つ）= naturalTier
//   2. 本番に弱い：naturalTier が0より上なら dropProb で1段下げる（乱数1つ。core.abilities.applyChoke）= tier
//      → 大舞台の申し子（抽選前の確率）→ 本番に弱い（抽選後の段）の順。両方持っていれば、上げた確率で引いた段を下げる
//   3. 下剋上：学校が tournament.upset.schoolType（貧乏）で、tier が0より上なら伸びを growthMult 倍
//   4. 伸び growth = 段の伸び × 下剋上 × モードの成長の補正。全能力に core.slot.applyGain で足す
//      （80以上の半減、伸びしろ無限、モードの上限はスロットと共通。チームメイトの成長ボーナスはかけない）
//   5. その段階の最高成績 bestTier = max(これまで, tier)
//
// 大会の実績のスカウト点（stageScout）：
//   一度でも出たら tiers[bestTier].scout × 下剋上（貧乏校は upset.scoutMult 倍）。一度も出なければ
//   scout.noTournamentPenalty（−3）。学校のスカウト補正（schoolScout）は別に足す。ただし一度も出ていなくて
//   scout.noTournamentAddsSchoolScout が false（参照モード）なら 0（D-016）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  function baseDist(schoolType, C) {
    const d = C.tournament.dist[schoolType];
    if (!d) throw new Error('大会の確率の表がない学校の種類です: ' + schoolType);
    if (d.length !== C.tournament.tiers.length) throw new Error('大会の確率の表の長さが段の数と違います: ' + schoolType);
    return d;
  }

  function tierOf(tier, C) {
    const t = C.tournament.tiers[tier];
    if (!t) throw new Error('知らない大会の段です: ' + tier);
    return t;
  }

  function abilityIdsOf(abilities) {
    return (abilities || []).map((a) => (typeof a === 'string' ? a : a.id));
  }

  // 成長ボーナス合計（0〜teammates.bonusCap に収める）
  function clampBonus(bonus, C) {
    return Math.min(C.teammates.bonusCap, Math.max(0, bonus || 0));
  }

  // 地方ベスト8以上の各段にかける倍率。input：{ teammateBonus, abilities }
  // 戻り値 { mult, teammates, bigStage }（mult = teammates × bigStage）
  function upperMult(input, config) {
    const C = cfg(config);
    const teammates = 1 + C.teammates.tournament.perBonus * clampBonus(input.teammateBonus, C);
    const bigStage = core.abilities.tournamentUpperMult(abilityIdsOf(input.abilities), C);
    return { mult: teammates * bigStage, teammates, bigStage };
  }

  // 確率の表 dist に、上位の段の倍率 mult をかけた表（合計1）。normalize は 'absorbLoss' | 'renormalize'
  function scaleDist(dist, mult, normalize, config) {
    const C = cfg(config);
    const from = C.tournament.upperFromTier;
    if (!(mult >= 0) || !Number.isFinite(mult)) throw new Error('倍率は0以上の有限の数にしてください: ' + mult);
    const raw = dist.map((p, i) => (i >= from ? p * mult : p));
    if (normalize === 'renormalize') {
      const total = raw.reduce((a, b) => a + b, 0);
      return raw.map((p) => p / total);
    }
    if (normalize !== 'absorbLoss') throw new Error('知らない割り戻し方です: ' + normalize);
    const lower = dist.slice(0, from).reduce((a, b) => a + b, 0);
    const upper = raw.slice(from).reduce((a, b) => a + b, 0);
    const baseUpper = dist.slice(from).reduce((a, b) => a + b, 0);
    if (upper >= 1) {
      // 上位だけで割り戻す（敗退は0）
      return raw.map((p, i) => (i >= from ? p / upper : 0));
    }
    // 増えた分（upper − baseUpper）を下の段（地方で敗退）から引く。下の段が複数あるときは比で分ける
    const removed = upper - baseUpper;
    return raw.map((p, i) => (i >= from ? p : lower > 0 ? p - (removed * p) / lower : 0));
  }

  // その大会の結果の確率（tiers と同じ順、合計1）。input：{ schoolType, teammateBonus, abilities }
  function distFor(input, config) {
    const C = cfg(config);
    const d = baseDist(input.schoolType, C);
    const { mult } = upperMult(input, C);
    return scaleDist(d, mult, C.teammates.tournament.normalize, C);
  }

  // 段階ごとの架空の大会名 { format, title, localName, nationalName }（docs/api.md 6節 pending、8節 tournament）。
  // M7（D-063・D-065）：format は 'cup' トーナメント / 'league' リーグ戦、title は大会のまとめの名前。
  // リーグ戦の localName・nationalName は前半と後半のリーグの名前
  function names(stage, config) {
    const n = cfg(config).tournament.names[stage];
    if (!n) throw new Error('大会名がない段階です: ' + stage);
    return { format: n.format, title: n.title, localName: n.local, nationalName: n.national };
  }

  // 下剋上の学校か（貧乏校）
  function isUpsetSchool(schoolType, config) {
    return schoolType === cfg(config).tournament.upset.schoolType;
  }

  // 段 tier を取った年の伸び（全能力に足す前）。戻り値 { growth, upset }
  function growthFor(tier, schoolType, mode, config) {
    const C = cfg(config);
    const t = tierOf(tier, C);
    const m = C.modes[mode];
    if (!m) throw new Error('知らないモードです: ' + mode);
    const upset = tier > 0 && isUpsetSchool(schoolType, C);
    const upsetMult = upset ? C.tournament.upset.growthMult : 1;
    return { growth: t.growth * upsetMult * m.growthMult, upset };
  }

  // 大会の年に出られるか（core.school.tournamentEntry を使う）。
  // input：{ schoolType, stage, year, regular }
  // 戻り値 { held, ok, event }：event は出られないときの tournamentSkipped（8節）、ほかは null
  function entry(input, config) {
    const e = core.school.tournamentEntry(input, cfg(config));
    const event = e.held && !e.ok ? { type: 'tournamentSkipped', reason: e.reason } : null;
    return { held: e.held, ok: e.ok, event };
  }

  // 1回の大会。
  // input：{
  //   player,          // Player（stats、abilities、kind を使う）
  //   mode,
  //   stage, year,     // いまの段階と学年
  //   schoolType,      // 学校の種類
  //   teammateBonus,   // 成長ボーナスの合計（0〜0.15）。省略時 0
  //   bestTier,        // この段階のこれまでの最高成績（-1〜4）。省略時 -1
  // }
  // 出られない年（大会がない、新設で公式戦の前）に呼ぶとエラー。レギュラーかどうかは呼ぶ側が entry で確かめる
  // 戻り値 { player, event, bestTier, rng }：player は能力を更新した新しいオブジェクト（入力は変えない）
  // 乱数を引く順番：段（1つ）→ 本番に弱い（持っていて段が0より上のときだけ1つ）
  function play(input, rng, config) {
    const C = cfg(config);
    const player = input.player;
    const e = core.school.tournamentEntry(
      { schoolType: input.schoolType, stage: input.stage, year: input.year, regular: true },
      C
    );
    if (!e.ok) {
      throw new Error('この年は大会に出られません: ' + input.schoolType + ' ' + input.stage + ' ' + input.year + '年');
    }
    const ids = abilityIdsOf(player.abilities);
    const dist = distFor({ schoolType: input.schoolType, teammateBonus: input.teammateBonus, abilities: ids }, C);

    const r = core.rng.stream(rng);
    const drawn = r.weightedIndex(dist);
    const choke = core.abilities.applyChoke(drawn, ids, r.state(), C);
    const tier = choke.tier;

    const { growth, upset } = growthFor(tier, input.schoolType, input.mode, C);
    const limitless = ids.includes('limitless');
    const stats = Object.assign({}, player.stats);
    const gains = {};
    for (const stat of C.player.stats[player.kind]) {
      const applied = core.slot.applyGain(stats[stat], growth, { mode: input.mode, limitless }, C);
      stats[stat] = applied.after;
      gains[stat] = applied.gain;
    }

    const prevBest = input.bestTier === undefined || input.bestTier === null ? -1 : input.bestTier;
    const bestTier = Math.max(prevBest, tier);
    const n = names(input.stage, C);
    const event = {
      type: 'tournament',
      stage: input.stage,
      year: input.year,
      format: n.format,
      title: n.title,
      localName: n.localName,
      nationalName: n.nationalName,
      tier,
      tierId: tierOf(tier, C).id,
      naturalTier: choke.naturalTier,
      choked: choke.choked,
      upset,
      growth,
      gains,
      bestTier,
    };
    return { player: Object.assign({}, player, { stats }), event, bestTier, rng: choke.rng };
  }

  // 大会の実績のスカウト点（docs/api.md 4節 tournamentScout、9節 ScoutBreakdown.tournament）。
  // input：{ bestTier, schoolType }。bestTier が -1（一度も出ていない）なら scout.noTournamentPenalty
  function stageScout(input, config) {
    const C = cfg(config);
    const best = input.bestTier === undefined || input.bestTier === null ? -1 : input.bestTier;
    if (best < 0) return C.scout.noTournamentPenalty;
    const mult = isUpsetSchool(input.schoolType, C) ? C.tournament.upset.scoutMult : 1;
    return tierOf(best, C).scout * mult;
  }

  // 学校のスカウト補正（9節 ScoutBreakdown.school）。一度も出ていなくて
  // scout.noTournamentAddsSchoolScout が false（参照モード）なら 0（D-016）
  function schoolScout(input, config) {
    const C = cfg(config);
    const t = C.schools.types[input.schoolType];
    if (!t) throw new Error('知らない学校の種類です: ' + input.schoolType);
    const best = input.bestTier === undefined || input.bestTier === null ? -1 : input.bestTier;
    if (best < 0 && !C.scout.noTournamentAddsSchoolScout) return 0;
    return t.scout;
  }

  // 大会の結果を段階の記録（StageRecord）に入れる。元の記録は変えない。
  // bestTier を更新し、最後の YearRecord（その年）があれば tier を入れる
  function recordResult(record, tier) {
    const years = record.years.slice();
    if (years.length > 0) years[years.length - 1] = Object.assign({}, years[years.length - 1], { tier });
    return Object.assign({}, record, { years, bestTier: Math.max(record.bestTier, tier) });
  }

  // 段階の終わり：大会の実績のスカウト点を確定する。
  // 戻り値 { record, event }：event は stageEnded（8節。stage、bestTier、tournamentScout）
  function endStage(record, config) {
    const C = cfg(config);
    const tournamentScout = stageScout({ bestTier: record.bestTier, schoolType: record.school.type }, C);
    const next = Object.assign({}, record, { tournamentScout });
    return { record: next, event: { type: 'stageEnded', stage: record.stage, bestTier: record.bestTier, tournamentScout } };
  }

  core.tournament = {
    upperMult,
    scaleDist,
    distFor,
    names,
    isUpsetSchool,
    growthFor,
    entry,
    play,
    stageScout,
    schoolScout,
    recordResult,
    endStage,
  };
})(globalThis.Dopa);
