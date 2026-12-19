// 節目の抽選（T-106）：克服 → ひらめき →（継承）と、成長型が分かる時期。Dopa.core.milestone
//
// 企画書：特殊能力 ＞ 手に入れ方（ひらめき、克服）/ チームメイト ＞ 特殊能力の継承（実体は T-107）/
//         選手作成 ＞ 成長型（中学卒業時に判明）/ 進学先とレギュラー（貧乏校はひらめき2倍）
// docs/api.md 7節「年の終わり」、8節（milestone、abilityLost、abilityGained、abilityMissed、growthTypeRevealed）
// D-019（ひらめきの通常とレアは独立に抽選）、D-026（順番は 克服 → ひらめき → 継承。ドラフトの前）
//
// - 節目は config.acquisition.milestoneStages の段階の終わり（小6・中3・高3・大学4年）
// - 克服：持っているマイナス能力ごとに（持っている順に）overcomeProb で消える
// - ひらめき：通常（inspirationTalentProb）→ レア（inspirationRareProb）の順に独立に抽選する。
//   確率は学校の inspirationMult 倍（貧乏校2倍、ほかは1倍。1を超えたら1）。
//   当たったら、まだ持っていないもの（通常は自分の区分の「〇〇の才」、レアはレア能力）から等確率で1つ。
//   全部持っていれば何も起きない。持てる数の上限（abilities.maxCount）に届いていれば abilityMissed（reason: 'full'）。
//   M16（Q4、D-186）：上限なし（null）では 'full' にならないので、候補が残るかぎり得る
// - 継承：input.inherit があれば最後に呼ぶ（中身は core.teammates.inheritHook。T-107）
//
// 乱数を引く順番：克服（マイナス能力ごとに1つ）→ 通常のひらめきの当たり → （当たれば）どの才 →
//   レアのひらめきの当たり →（当たれば）どのレア → 継承（input.inherit が引く）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  function isMilestone(stage, config) {
    return cfg(config).acquisition.milestoneStages.includes(stage);
  }

  // ひらめきの確率にかける倍率（学校の種類の inspirationMult、なければ1）
  function inspirationMult(schoolType, config) {
    const t = cfg(config).schools.types[schoolType];
    if (!t) throw new Error('知らない学校の種類です: ' + schoolType);
    return t.inspirationMult === undefined ? 1 : t.inspirationMult;
  }

  // ひらめきの確率 { talent, rare }
  function inspirationProbs(schoolType, config) {
    const C = cfg(config);
    const m = inspirationMult(schoolType, C);
    return {
      talent: Math.min(1, C.acquisition.inspirationTalentProb * m),
      rare: Math.min(1, C.acquisition.inspirationRareProb * m),
    };
  }

  // 克服。r は stream のカーソル。戻り値 { abilities, events }
  function rollOvercome(abilities, r, C) {
    const A = core.abilities;
    let out = abilities;
    const events = [];
    for (const a of abilities) {
      if (A.kindOf(a.id, C) !== 'minus') continue;
      if (!r.chance(C.acquisition.overcomeProb)) continue;
      out = A.remove(out, a.id).abilities;
      events.push({ type: 'abilityLost', abilityId: a.id, reason: 'overcome' });
    }
    return { abilities: out, events };
  }

  // ひらめき1回分（通常かレア）。candidates は候補の識別子。戻り値 { abilities, events }
  function rollOneInspiration(abilities, prob, candidates, ctx, r, C) {
    const A = core.abilities;
    if (!r.chance(prob)) return { abilities, events: [] };
    const fresh = candidates.filter((id) => !A.has(abilities, id));
    if (fresh.length === 0) return { abilities, events: [] };
    const id = r.pick(fresh);
    const entry = A.makeEntry(id, 'inspiration', ctx.stage, ctx.year, null, C);
    const added = A.add(abilities, entry, C);
    if (added.result === 'full') {
      return { abilities, events: [{ type: 'abilityMissed', abilityId: id, source: 'inspiration', reason: 'full' }] };
    }
    return {
      abilities: added.abilities,
      events: [{ type: 'abilityGained', ability: Object.assign({}, entry), source: 'inspiration', from: null }],
    };
  }

  // 節目の抽選。
  // input：{
  //   player,      // Player（docs/api.md 4節）
  //   stage,       // 終わる段階（節目でなければ何もしない）
  //   year,        // その段階の最終学年（得た特殊能力の AbilityEntry.year に入れる）
  //   schoolType,  // その段階の学校の種類（貧乏校はひらめき2倍）
  //   inherit,     // 任意。inherit(player, rng, config) → { player, events, rng, teammates? }。
  //                // 継承は core.teammates.inheritHook(teammates, stage, year) で作る（T-107）
  // }
  // 戻り値 { player, events, rng, teammates? }：events は [milestone, abilityLost…, abilityGained / abilityMissed…, 継承の events…]。
  //   inherit が teammates を返したときだけ teammates（受け継いだ印を付けた TeammateEntry[]）が入る。
  //   節目でなければ { player, events: [], rng }（入力をそのまま返す）
  function run(input, rng, config) {
    const C = cfg(config);
    const A = core.abilities;
    const player = input.player;
    if (!isMilestone(input.stage, C)) return { player, events: [], rng };
    const r = core.rng.stream(rng);
    const events = [{ type: 'milestone', stage: input.stage }];
    const ctx = { stage: input.stage, year: input.year };

    const over = rollOvercome(player.abilities, r, C);
    let abilities = over.abilities;
    events.push(...over.events);

    const probs = inspirationProbs(input.schoolType, C);
    const talent = rollOneInspiration(abilities, probs.talent, A.talentIdsFor(player.kind, C), ctx, r, C);
    abilities = talent.abilities;
    events.push(...talent.events);
    const rare = rollOneInspiration(abilities, probs.rare, A.rareIds(C), ctx, r, C);
    abilities = rare.abilities;
    events.push(...rare.events);

    let next = Object.assign({}, player, { abilities });
    let nextRng = r.state();
    const inherit = input.inherit;
    if (typeof inherit === 'function') {
      const inh = inherit(next, nextRng, C);
      next = inh.player;
      nextRng = inh.rng;
      events.push(...inh.events);
      // 継承でチームメイトの inherited が変わる（core.teammates.inheritHook）。そのまま呼び出し元へ返す
      if (inh.teammates !== undefined) return { player: next, events, rng: nextRng, teammates: inh.teammates };
    }
    return { player: next, events, rng: nextRng };
  }

  // 成長型が分かる（config.growthTypeRevealAfterStage の段階の終わり）。乱数は使わない。
  // 戻り値 { player, event }：event は growthTypeRevealed か、その段階でなければ（またはもう分かっていれば）null
  function revealGrowthType(player, stage, config) {
    const C = cfg(config);
    if (stage !== C.growthTypeRevealAfterStage || player.growthTypeRevealed) return { player, event: null };
    return {
      player: Object.assign({}, player, { growthTypeRevealed: true }),
      event: { type: 'growthTypeRevealed', growthType: player.growthType },
    };
  }

  core.milestone = { isMilestone, inspirationMult, inspirationProbs, run, revealGrowthType };
})(globalThis.Dopa);
