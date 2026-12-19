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
//   M15（Y5、D-171 (2)。docs/api.md 19.1）：input.mode のモードに luck.tournamentLowCut（超接待だけ）があれば、1. の表の
//   いちばん下の段（index 0）を (1 − cut) 倍にし、減らした分を上の段（index 1 以上）へ元の比で足してから 2. をかける
//   （lowCut。mode を省くと寄せない）
//
// 1回の大会（play）：
//   1. 上の確率で段を引く（乱数1つ）= naturalTier
//   2. 本番に弱い：naturalTier が0より上なら dropProb で1段下げる（乱数1つ。core.abilities.applyChoke）= tier
//      → 大舞台の申し子（抽選前の確率）→ 本番に弱い（抽選後の段）の順。両方持っていれば、上げた確率で引いた段を下げる
//   3. 下剋上：学校が tournament.upset.schoolType（貧乏）で、tier が0より上なら伸びを growthMult 倍
//   4. 伸び growth = 段の伸び × 下剋上 × モードの成長の補正 × 立場の倍率（M9：ベンチ入りは tournament.bench.growthMult）。
//      全能力に core.slot.applyGain で足す
//      （80以上の半減、伸びしろ無限、能力ごとの上限〔core.slot.statCapOf〕はスロットと共通。チームメイトの成長ボーナスはかけない）
//   5. その段階の最高成績 bestTier = max(これまで, tier)（立場によらない。表示用）
//   6. 突破（M14、X5、D-151 (4)。breakthroughOf）：伸びを足したあと、モードが breakthrough.modes にあり、立場が
//      breakthrough.role（レギュラー）で、段が breakthrough.minTier[段階] 以上なら、壁（modes[mode].statCap）に届いた
//      まだ突破していない能力を、能力の並び順にすべて player.breakthroughs に足す。乱数は引かない。
//      突破があれば戻り値の breakthrough にイベント（type 'breakthrough'）を入れる
//
// 大会の実績のスカウト点（stageScout。M9、D-074・D-078）：
//   その段階で出た大会ごとの「段のスカウト点 × 下剋上（貧乏校は upset.scoutMult 倍）× 立場の倍率（ベンチ入りは
//   tournament.bench.scoutMult、レギュラーは1）」の最大（yearScout）。一度も出なければ scout.noTournamentPenalty（−3）。
//   学校のスカウト補正（schoolScout）は別に足す。ただし一度も出ていなくて scout.noTournamentAddsSchoolScout が
//   false（参照モード）なら 0（D-016）。段階の途中（高卒社会人の3・4年目のドラフト、scoutBreakdown）は、
//   その時点までの記録で同じ計算をする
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

  // 成長ボーナス合計（0〜teammates.bonusCap に収める）。M16（Q2、D-188 (1)。docs/api.md 20.1）：自前の式をやめて
  // core.teammates.clampBonus を使う（bonusCap が null〔上限なし〕のとき Math.min(null, x) ＝ 0 で大会への効果が黙って
  // 0 にならないように）
  function clampBonus(bonus, C) {
    return core.teammates.clampBonus(bonus, C);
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

  // いちばん下の段を (1 − cut) 倍にし、減らした分を上の段へ元の比で足した表（M15、D-171 (2)）。合計は変わらない。
  // cut が0か、上の段の合計が0なら元の表の写し
  function lowCut(dist, cut) {
    if (!(cut >= 0 && cut <= 1)) throw new Error('いちばん下の段を減らす割合は0〜1にしてください: ' + cut);
    const upper = dist.slice(1).reduce((a, b) => a + b, 0);
    if (cut === 0 || upper <= 0) return dist.slice();
    const removed = dist[0] * cut;
    return dist.map((p, i) => (i === 0 ? p - removed : p + (removed * p) / upper));
  }

  // その大会の結果の確率（tiers と同じ順、合計1）。input：{ schoolType, teammateBonus, abilities, mode }
  // （mode は M15 の寄せ方。省くと寄せない）
  function distFor(input, config) {
    const C = cfg(config);
    let d = baseDist(input.schoolType, C);
    const luck = core.school.luckOf(input.mode, C);
    if (luck && typeof luck.tournamentLowCut === 'number') d = lowCut(d, luck.tournamentLowCut);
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

  // 立場の倍率（M9）。{ growth, scout }：ベンチ入りは tournament.bench の倍率、レギュラーは1
  function roleMults(role, C) {
    if (role === undefined || role === null || role === 'regular') return { growth: 1, scout: 1 };
    if (role === 'bench') return { growth: C.tournament.bench.growthMult, scout: C.tournament.bench.scoutMult };
    throw new Error('大会に出られない立場です: ' + role);
  }

  // 段 tier を取った年の伸び（全能力に足す前）。role は立場（省くとレギュラー）。戻り値 { growth, upset, roleMult }
  function growthFor(tier, schoolType, mode, config, role) {
    const C = cfg(config);
    const t = tierOf(tier, C);
    const m = C.modes[mode];
    if (!m) throw new Error('知らないモードです: ' + mode);
    const upset = tier > 0 && isUpsetSchool(schoolType, C);
    const upsetMult = upset ? C.tournament.upset.growthMult : 1;
    const roleMult = roleMults(role, C).growth;
    return { growth: t.growth * upsetMult * m.growthMult * roleMult, upset, roleMult };
  }

  // 1回の大会のスカウト点（M9）：段のスカウト点 × 下剋上（貧乏校は upset.scoutMult）× 立場の倍率
  function yearScout(tier, schoolType, role, config) {
    const C = cfg(config);
    const mult = isUpsetSchool(schoolType, C) ? C.tournament.upset.scoutMult : 1;
    return tierOf(tier, C).scout * mult * roleMults(role, C).scout;
  }

  // 大会の年に出られるか（core.school.tournamentEntry を使う）。
  // input：{ schoolType, stage, year, role }（role がなければ regular。M9：レギュラーとベンチ入りが出られる）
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
  //   teammateBonus,   // 成長ボーナスの合計（0〜teammates.bonusCap。M16：上限なしなら0以上〔最大 teammateBonusMax〕）。省略時 0
  //   bestTier,        // この段階のこれまでの最高成績（-1〜4）。省略時 -1
  //   role,            // M9：'regular' | 'bench'（ベンチ入りは控えとして出る）。省略時 'regular'
  // }
  // 出られない年（大会がない、新設で公式戦の前）に呼ぶとエラー。立場（ベンチ外）は呼ぶ側が entry で確かめる
  // 戻り値 { player, event, bestTier, rng }：player は能力を更新した新しいオブジェクト（入力は変えない）
  // 乱数を引く順番：段（1つ）→ 本番に弱い（持っていて段が0より上のときだけ1つ）
  function play(input, rng, config) {
    const C = cfg(config);
    const player = input.player;
    const role = input.role === undefined || input.role === null ? 'regular' : input.role;
    // M15（D-168 (1)）：ベンチ入りは、ベンチ入りが出られない学年（小1〜小5）ならエラー（立場のベンチ外は呼ぶ側が確かめる）
    const e = core.school.tournamentEntry(
      { schoolType: input.schoolType, stage: input.stage, year: input.year, role: role === 'bench' ? 'bench' : 'regular' },
      C
    );
    if (!e.ok) {
      throw new Error('この年は大会に出られません: ' + input.schoolType + ' ' + input.stage + ' ' + input.year + '年');
    }
    const ids = abilityIdsOf(player.abilities);
    const dist = distFor({ schoolType: input.schoolType, teammateBonus: input.teammateBonus, abilities: ids, mode: input.mode }, C);

    const r = core.rng.stream(rng);
    const drawn = r.weightedIndex(dist);
    const choke = core.abilities.applyChoke(drawn, ids, r.state(), C);
    const tier = choke.tier;

    const { growth, upset, roleMult } = growthFor(tier, input.schoolType, input.mode, C, role);
    const limitless = ids.includes('limitless');
    const stats = Object.assign({}, player.stats);
    const gains = {};
    for (const stat of C.player.stats[player.kind]) {
      const cap = core.slot.statCapOf(player, stat, input.mode, C);
      const applied = core.slot.applyGain(stats[stat], growth, { mode: input.mode, limitless, cap }, C);
      stats[stat] = applied.after;
      gains[stat] = applied.gain;
    }
    let next = Object.assign({}, player, { stats });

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
      role,
      roleMult,
      scout: yearScout(tier, input.schoolType, role, C),
      growth,
      gains,
      bestTier,
    };
    // M14（X5）：突破（乱数は引かない）
    const broken = breakthroughOf({ player: next, mode: input.mode, stage: input.stage, role, tier }, C);
    let breakthrough = null;
    if (broken.length > 0) {
      next = Object.assign(next, { breakthroughs: core.slot.breakthroughsOf(player).concat(broken) });
      breakthrough = {
        type: 'breakthrough',
        stage: input.stage,
        year: input.year,
        tier,
        stats: broken.slice(),
        cap: C.breakthrough.cap,
        wall: C.modes[input.mode].statCap,
      };
    }
    return { player: next, event, bestTier, rng: choke.rng, breakthrough };
  }

  // 突破する能力（M14、X5、D-151 (4)。docs/api.md 18.3）。input：{ player（大会の伸びを足したあと）, mode, stage, role, tier }。
  // 戻り値は今回突破する能力の識別子の配列（能力の並び順。なければ []）。乱数は引かない。
  // 条件：mode が breakthrough.modes にある、role が breakthrough.role、tier が breakthrough.minTier[stage] 以上
  // （minTier にない段階では突破しない）。そのうえで stats[stat] >= modes[mode].statCap で、まだ突破していない能力
  function breakthroughOf(input, config) {
    const C = cfg(config);
    const B = C.breakthrough;
    if (!B.modes.includes(input.mode)) return [];
    const role = input.role === undefined || input.role === null ? 'regular' : input.role;
    if (role !== B.role) return [];
    const minTier = B.minTier[input.stage];
    if (typeof minTier !== 'number' || !(input.tier >= minTier)) return [];
    const wall = C.modes[input.mode].statCap;
    const done = core.slot.breakthroughsOf(input.player);
    const out = [];
    for (const stat of C.player.stats[input.player.kind]) {
      if (done.includes(stat)) continue;
      if (input.player.stats[stat] >= wall) out.push(stat);
    }
    return out;
  }

  // 大会の実績のスカウト点（docs/api.md 4節 tournamentScout、9節 ScoutBreakdown.tournament）。
  // input：{ bestTier, schoolType, years }。years（YearRecord の配列）があれば、出た大会（tier が null でない年）ごとの
  // yearScout（立場の倍率を含む）の最大（M9）。years がなければ bestTier をレギュラーで出たものとして計算する。
  // 一度も出ていない（bestTier が -1）なら scout.noTournamentPenalty
  function stageScout(input, config) {
    const C = cfg(config);
    const best = input.bestTier === undefined || input.bestTier === null ? -1 : input.bestTier;
    if (Array.isArray(input.years)) {
      let max = null;
      for (const y of input.years) {
        if (y.tier === null || y.tier === undefined) continue;
        const v = yearScout(y.tier, input.schoolType, y.role === 'bench' ? 'bench' : 'regular', C);
        if (max === null || v > max) max = v;
      }
      // 大会の記録が years にない（best だけがある）記録は、best をレギュラーで出たものとして読む
      if (max !== null) return max;
      return best < 0 ? C.scout.noTournamentPenalty : yearScout(best, input.schoolType, 'regular', C);
    }
    if (best < 0) return C.scout.noTournamentPenalty;
    return yearScout(best, input.schoolType, 'regular', C);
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
    const tournamentScout = stageScout({ bestTier: record.bestTier, schoolType: record.school.type, years: record.years }, C);
    const next = Object.assign({}, record, { tournamentScout });
    return { record: next, event: { type: 'stageEnded', stage: record.stage, bestTier: record.bestTier, tournamentScout } };
  }

  core.tournament = {
    upperMult,
    scaleDist,
    lowCut, // M15（D-171 (2)）
    distFor,
    names,
    isUpsetSchool,
    growthFor,
    yearScout,
    entry,
    play,
    breakthroughOf, // M14（X5、D-151 (4)）
    stageScout,
    schoolScout,
    recordResult,
    endStage,
  };
})(globalThis.Dopa);
