// スロットと成長（T-102）。Dopa.core.slot
//
// 企画書：基本ゲームループ ＞ スロットの役、ドパゾーン / 選手作成 ＞ 成長型、天才型 / 難易度モード /
//         特殊能力 ＞ 一覧（〇〇の才・練習の鬼・伸びしろ無限・ケガがち・波が大きい・伸び悩み）、手に入れ方
//
// 役の確率（リールごと）：config.slot.outcomes の prob に次の倍率をかけ、合計が1になるよう割り戻す
//   - 特大以上（triple〜）：モード（modes[mode].tripleOrBetterMult）× 天才型（genius[mode].tripleOrBetterMult）
//                 × ドパゾーン中（zone.tripleOrBetterMult）
//   - 大以上（double〜）：そのリールの能力の「〇〇の才」を持っていれば abilities.talent.doubleOrBetterMult
//   - 伸びなし（miss）：練習の鬼（missMult）、波が大きい（missMult）
//   - 超特大以上（homeRun〜）：波が大きい（homeRunOrBetterMult）
// 伸び：役の伸び（min〜max の整数）× 倍率の積（成長型 × 練習の倍率 × (1 + チームメイト) × モード）
//   - 成長型：growthTypes[type].mult[時期]。伸び悩みなら fromStages の段階で growthMultDelta を足す
//   - 練習の倍率：進学先とレギュラーで決まる値（T-103 で計算して渡す。貧乏校は当たり年の倍率）
//   - チームメイト：成長ボーナスの合計。スロットの伸びにだけかける（D-017）
//   - そのあと、能力が slot.highStatThreshold（80）以上なら highStatGainMult（半分）。80ちょうども対象（D-018）。
//     伸びしろ無限は例外。最後にその能力の上限（statCapOf。M14 の X5：突破した能力は breakthrough.cap、
//     ほかはモードの上限 modes[mode].statCap）で切る
//   - 能力は小数のまま持つ（D-022）
// ケガがち：その年のはじめに yearlyProb で全リールが伸びなし
// 超特大以上が出たリールは acquisition.homeRunTalentProb でその能力の「〇〇の才」を得る（上限5つ）
//
// 乱数を引く順番：ケガがちの抽選（持っているときだけ）→ リールごとに（役 → 伸びの値）→
//   超特大以上のリールごとに才の抽選（その才をまだ持っていないときだけ）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  // 役の番号。outcomes の配列ごとに id → 番号の表を覚えておく（sim で毎リール探し直さないため。T-109）。
  // config は凍結されているので、同じ配列なら中身は変わらない
  const indexCache = new WeakMap();

  function outcomeIndex(id, C) {
    const outcomes = C.slot.outcomes;
    let table = indexCache.get(outcomes);
    if (!table) {
      table = new Map(outcomes.map((o, i) => [o.id, i]));
      indexCache.set(outcomes, table);
    }
    const i = table.get(id);
    if (i === undefined) throw new Error('config.slot.outcomes にない役です: ' + id);
    return i;
  }

  function abilityIdsOf(abilities) {
    return (abilities || []).map((a) => (typeof a === 'string' ? a : a.id));
  }

  // 1本のリールの役の確率表。ctx：{ mode, genius, zone, abilities }（abilities は識別子か AbilityEntry の配列）
  // 戻り値：[{ id, min, max, prob }]（outcomes と同じ順、prob の合計は1）
  function outcomeTable(ctx, stat, config) {
    const C = cfg(config);
    const ids = abilityIdsOf(ctx.abilities);
    const iDouble = outcomeIndex(C.slot.doubleOrBetterFrom, C);
    const iTriple = outcomeIndex(C.slot.tripleOrBetterFrom, C);
    const iHomeRun = outcomeIndex(C.slot.homeRunOrBetterFrom, C);
    const iMiss = outcomeIndex('miss', C);

    let tripleMult = C.modes[ctx.mode].tripleOrBetterMult;
    if (ctx.genius) tripleMult *= C.genius[ctx.mode].tripleOrBetterMult;
    if (ctx.zone) tripleMult *= C.zone.tripleOrBetterMult;
    const doubleMult =
      stat !== undefined && stat !== null && ids.includes(core.abilities.talentId(stat))
        ? C.abilities.talent.doubleOrBetterMult
        : 1;
    let missMult = 1;
    let homeRunMult = 1;
    if (ids.includes('practiceDemon')) missMult *= C.abilities.rare.practiceDemon.missMult;
    if (ids.includes('streaky')) {
      missMult *= C.abilities.minus.streaky.missMult;
      homeRunMult *= C.abilities.minus.streaky.homeRunOrBetterMult;
    }

    const raw = C.slot.outcomes.map((o, i) => {
      let w = o.prob;
      if (i === iMiss) w *= missMult;
      if (i >= iDouble) w *= doubleMult;
      if (i >= iTriple) w *= tripleMult;
      if (i >= iHomeRun) w *= homeRunMult;
      return w;
    });
    const total = raw.reduce((a, b) => a + b, 0);
    return C.slot.outcomes.map((o, i) => ({ id: o.id, min: o.min, max: o.max, prob: raw[i] / total }));
  }

  // その年のスロットの伸びにかかる倍率。
  // input：{ growthType, stage, abilities, mode, schoolMult, teammateBonus }
  // 戻り値 { mult, multParts: { growthType, school, teammates, mode }, info }（docs/api.md 8節 spin の mult と multParts）。
  // info（M9 の追加、T-918）：{ growthTypeBase（伸び悩みを引く前の成長型の倍率）, plateau（伸び悩みで足した値。−0.1 か 0）,
  //   teammateBonus（上限のあとの成長ボーナスの合計） }。spin イベントの multInfo に入れる
  function growthMult(input, config) {
    const C = cfg(config);
    const period = C.timeline.growthPeriodOfStage[input.stage];
    if (period === undefined) throw new Error('知らない段階です: ' + input.stage);
    const typeBase = C.growthTypes[input.growthType].mult[period];
    let typeMult = typeBase;
    let plateauDelta = 0;
    const plateau = C.abilities.minus.plateau;
    if (abilityIdsOf(input.abilities).includes('plateau') && plateau.fromStages.includes(input.stage)) {
      typeMult += plateau.growthMultDelta;
      plateauDelta = plateau.growthMultDelta;
    }
    const school = input.schoolMult === undefined ? 1 : input.schoolMult;
    const bonus = Math.min(C.teammates.bonusCap, Math.max(0, input.teammateBonus || 0));
    const multParts = {
      growthType: typeMult,
      school,
      teammates: 1 + bonus,
      mode: C.modes[input.mode].growthMult,
    };
    return {
      mult: multParts.growthType * multParts.school * multParts.teammates * multParts.mode,
      multParts,
      info: { growthTypeBase: typeBase, plateau: plateauDelta, teammateBonus: bonus },
    };
  }

  // 選手の突破した能力の識別子の配列（M14、X5）。キーのない古い state の選手は []
  function breakthroughsOf(player) {
    return player && Array.isArray(player.breakthroughs) ? player.breakthroughs : [];
  }

  // 能力ごとの上限（M14、X5、D-151 (3)。docs/api.md 18.4 Dopa.engine.statCapOf）：
  // player.breakthroughs に stat があれば breakthrough.cap、なければモードの上限（壁）modes[mode].statCap
  function statCapOf(player, stat, mode, config) {
    const C = cfg(config);
    if (breakthroughsOf(player).includes(stat)) return C.breakthrough.cap;
    const m = C.modes[mode];
    if (!m) throw new Error('知らないモードです: ' + mode);
    return m.statCap;
  }

  // 能力1つに伸びを足す（スロット・大会・入団時の伸びで共通）。amount は倍率をかけたあとの伸び。
  // opts：{ mode, limitless, cap }。cap はその能力の上限（M14、X5：呼ぶ側が statCapOf で渡す）。
  // 省くと（null も）モードの上限 modes[mode].statCap。戻り値 { gain, after, halved, capped }
  function applyGain(before, amount, opts, config) {
    const C = cfg(config);
    let g = amount;
    let halved = false;
    if (g > 0 && before >= C.slot.highStatThreshold && !opts.limitless) {
      g *= C.slot.highStatGainMult;
      halved = true;
    }
    const cap = opts.cap === undefined || opts.cap === null ? C.modes[opts.mode].statCap : opts.cap;
    let after = before + g;
    let capped = false;
    if (g > 0 && after > cap) {
      after = Math.max(before, cap);
      g = after - before;
      capped = true;
    }
    return { gain: g, after, halved, capped };
  }

  // 1年分のスピン。
  // input：{
  //   player,         // Player（docs/api.md 4節）
  //   mode,           // モード
  //   stage, year,    // いまの段階と学年（才を得たときの AbilityEntry に入れる）
  //   zone,           // その年がドパゾーン中か（core.zone.yearStart の結果）
  //   schoolMult,     // 練習の倍率（T-103。レギュラー / 控えの伸び、貧乏校は当たり年の倍率）。省略時 1
  //   teammateBonus,  // 成長ボーナスの合計（0〜0.15）。省略時 0
  //   schoolType, role, luck,  // M9 の追加（T-918）：その年の学校の種類・立場・貧乏校の運（spin イベントの role と multInfo
  //                            // に入れるだけ。倍率は schoolMult で渡す）。省略時 null
  // }
  // 戻り値 { player, events, rng }：player は能力と特殊能力を更新した新しいオブジェクト（入力は変えない）。
  //   events は [spin, abilityGained / abilityMissed …]（docs/api.md 8節）。
  //   M9 の追加（T-918、D-081）：spin に stage・year・grade（スピンした年）・role・multInfo（倍率の内訳の元）。乱数は引かない
  //   M9 の追加（T-921、D-084 (1)）：multInfo に growthTypeRevealed（player.growthTypeRevealed）。乱数は引かない
  //   M11 の追加（T-1103、V6）：spin に playsGames（その年、公式戦に出られるか）。乱数は引かない
  function spin(input, rng, config) {
    const C = cfg(config);
    const A = core.abilities;
    const player = input.player;
    const ids = abilityIdsOf(player.abilities);
    const r = core.rng.stream(rng);
    const statList = C.player.stats[player.kind];

    const injured = ids.includes('injuryProne') && r.chance(C.abilities.minus.injuryProne.yearlyProb);
    const { mult, multParts, info } = growthMult(
      {
        growthType: player.growthType,
        stage: input.stage,
        abilities: ids,
        mode: input.mode,
        schoolMult: input.schoolMult,
        teammateBonus: input.teammateBonus,
      },
      C
    );
    const limitless = ids.includes('limitless');
    const zone = !!input.zone;
    const iMiss = outcomeIndex('miss', C);
    const iHomeRun = outcomeIndex(C.slot.homeRunOrBetterFrom, C);
    const ctx = { mode: input.mode, genius: player.genius, zone, abilities: ids };

    const stats = Object.assign({}, player.stats);
    const reels = [];
    const homeRunStats = [];
    for (const stat of statList) {
      let index = iMiss;
      let roll = 0;
      if (!injured) {
        const table = outcomeTable(ctx, stat, C);
        index = r.weightedIndex(table.map((t) => t.prob));
        roll = r.int(table[index].min, table[index].max);
      }
      const before = stats[stat];
      const applied = applyGain(before, roll * mult, { mode: input.mode, limitless, cap: statCapOf(player, stat, input.mode, C) }, C);
      stats[stat] = applied.after;
      reels.push({
        stat,
        outcome: C.slot.outcomes[index].id,
        roll,
        gain: applied.gain,
        before,
        after: applied.after,
        halved: applied.halved,
        capped: applied.capped,
      });
      if (index >= iHomeRun) homeRunStats.push(stat);
    }

    const role = input.role === undefined ? null : input.role;
    const year = input.year === undefined ? null : input.year;
    const multInfo = {
      schoolType: input.schoolType === undefined ? null : input.schoolType,
      role,
      poorLuck: input.luck === undefined ? null : input.luck,
      growthType: player.growthType,
      growthTypeBase: info.growthTypeBase,
      // M9 の追加（T-921、D-084 (1)）：スピンした年の始めに成長型が分かっているか（中学卒業で分かるので、小学・中学は false）
      growthTypeRevealed: !!player.growthTypeRevealed,
      plateau: info.plateau,
      teammateBonus: info.teammateBonus,
      mode: input.mode,
      zone,
    };
    const grade = Number.isInteger(year) ? core.view.gradeLabel(input.stage, year, C) : null;
    // M11 の追加（T-1103、V6）：その年、公式戦に出られるか（core.school.playsGames）。乱数は引かない。
    // 学校の種類が分からない呼び方（単体のテストなど）では、立場だけで決める
    const playsGames = input.schoolType === undefined || input.schoolType === null
      ? role !== 'out'
      : core.school.playsGames({ schoolType: input.schoolType, stage: input.stage, year, role }, C);
    const events = [{ type: 'spin', reels, injured, zone, mult, multParts, stage: input.stage, year, grade, role, multInfo, playsGames }];

    let abilities = player.abilities;
    for (const stat of homeRunStats) {
      const tid = A.talentId(stat);
      if (A.has(abilities, tid)) continue;
      if (!r.chance(C.acquisition.homeRunTalentProb)) continue;
      const entry = A.makeEntry(tid, 'homeRun', input.stage, input.year, null, C);
      const added = A.add(abilities, entry, C);
      if (added.result === 'added') {
        abilities = added.abilities;
        events.push({ type: 'abilityGained', ability: Object.assign({}, entry), source: 'homeRun', from: null });
      } else if (added.result === 'full') {
        events.push({ type: 'abilityMissed', abilityId: tid, source: 'homeRun', reason: 'full' });
      }
    }

    const next = Object.assign({}, player, { stats, abilities });
    return { player: next, events, rng: r.state() };
  }

  core.slot = { outcomeTable, growthMult, applyGain, spin, statCapOf, breakthroughsOf };
})(globalThis.Dopa);
