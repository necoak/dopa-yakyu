// 特殊能力の識別子と持ち物の扱い（T-101、T-102）と、スロット以外の効果（T-106）。Dopa.core.abilities
//
// 企画書：特殊能力 ＞ 一覧、手に入れ方
// - スロットに効くもの（〇〇の才・練習の鬼・波が大きい・ケガがち・伸びしろ無限・伸び悩み）は core.slot、
//   ゾーン体質は core.zone にある。ここにはスカウト評価・大会・チームメイトに効くものを置く
// - 節目の抽選（克服・ひらめき）は core.milestone
// - 識別子は docs/api.md 3節：通常は 'talent:<能力>'、レアとマイナスは config.abilities.rare / minus のキー
// - 持てるのは config.abilities.maxCount（5）つまで。同じものは2つ持たない
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  const TALENT_PREFIX = 'talent:';

  function cfg(config) {
    return config || Dopa.config;
  }

  function talentId(stat) {
    return TALENT_PREFIX + stat;
  }

  // 'talent:power' → 'power'。才でなければ null
  function talentStat(id) {
    return typeof id === 'string' && id.startsWith(TALENT_PREFIX) ? id.slice(TALENT_PREFIX.length) : null;
  }

  // 'talent' | 'rare' | 'minus'。知らない識別子は null
  function kindOf(id, config) {
    const C = cfg(config);
    const stat = talentStat(id);
    if (stat !== null) return Object.prototype.hasOwnProperty.call(C.abilities.talent.names, stat) ? 'talent' : null;
    if (Object.prototype.hasOwnProperty.call(C.abilities.rare, id)) return 'rare';
    if (Object.prototype.hasOwnProperty.call(C.abilities.minus, id)) return 'minus';
    return null;
  }

  // その区分（batter / pitcher）の選手が持てる「〇〇の才」の識別子（能力の並び順）
  function talentIdsFor(kind, config) {
    return cfg(config).player.stats[kind].map(talentId);
  }

  function rareIds(config) {
    return Object.keys(cfg(config).abilities.rare);
  }

  function minusIds(config) {
    return Object.keys(cfg(config).abilities.minus);
  }

  // abilities は AbilityEntry の配列（docs/api.md 4節）
  function has(abilities, id) {
    return abilities.some((a) => a.id === id);
  }

  function makeEntry(id, source, stage, year, from, config) {
    return {
      id,
      kind: kindOf(id, config),
      source,
      from: from ? { id: from.id, name: from.name } : null,
      stage: stage === undefined ? null : stage,
      year: year === undefined ? 0 : year,
    };
  }

  // 特殊能力を1つ足す。元の配列は変えない。
  // 戻り値 { abilities, result }：result は 'added'（足した）/ 'owned'（もう持っている）/ 'full'（上限で足せない）
  function add(abilities, entry, config) {
    if (has(abilities, entry.id)) return { abilities, result: 'owned' };
    if (abilities.length >= cfg(config).abilities.maxCount) return { abilities, result: 'full' };
    return { abilities: abilities.concat([entry]), result: 'added' };
  }

  // 特殊能力を1つ除く。元の配列は変えない。戻り値 { abilities, removed }
  function remove(abilities, id) {
    if (!has(abilities, id)) return { abilities, removed: false };
    return { abilities: abilities.filter((a) => a.id !== id), removed: true };
  }

  // ---------------------------------------------------------------------------
  // 効果（T-106）。abilities は識別子の配列でも AbilityEntry の配列でもよい
  // ---------------------------------------------------------------------------

  function idsOf(abilities) {
    return (abilities || []).map((a) => (typeof a === 'string' ? a : a.id));
  }

  function hasId(abilities, id) {
    return idsOf(abilities).includes(id);
  }

  // 1つの特殊能力のスカウト評価の補正（一覧の「スカウト評価」の列 + スカウト注目株の extraScout）。
  // 知らない識別子は 0
  function scoutOf(id, config) {
    const C = cfg(config);
    const kind = kindOf(id, C);
    if (kind === 'talent') return C.abilities.talent.scout;
    if (kind === 'rare') {
      const a = C.abilities.rare[id];
      return a.scout + (a.extraScout || 0);
    }
    if (kind === 'minus') return C.abilities.minus[id].scout;
    return 0;
  }

  // 特殊能力の補正の合計（docs/api.md 9節 ScoutBreakdown.abilities）
  function scoutBonus(abilities, config) {
    const C = cfg(config);
    return idsOf(abilities).reduce((sum, id) => sum + scoutOf(id, C), 0);
  }

  // 大舞台の申し子：地方ベスト8以上の各結果の確率にかける倍率（持っていなければ 1）。
  // かけ方（敗退から引くか割り戻すか）はチームメイトの大会補正と同じ（T-104）
  function tournamentUpperMult(abilities, config) {
    const C = cfg(config);
    return hasId(abilities, 'bigStage') ? C.abilities.rare.bigStage.tournamentUpperMult : 1;
  }

  // 本番に弱い：大会の結果（段）を下げるか。地方で敗退（段0）以外のとき、dropProb で dropTiers 段下げる（0 未満にしない）。
  // 乱数は「本番に弱いを持っていて、段が0より上」のときだけ1つ引く。
  // 戻り値 { tier, naturalTier, choked, rng }（docs/api.md 8節 tournament の tier・naturalTier・choked）
  function applyChoke(tier, abilities, rng, config) {
    const C = cfg(config);
    if (!hasId(abilities, 'chokes') || tier <= 0) return { tier, naturalTier: tier, choked: false, rng };
    const c = C.abilities.minus.chokes;
    const r = core.rng.stream(rng);
    if (!r.chance(c.dropProb)) return { tier, naturalTier: tier, choked: false, rng: r.state() };
    return { tier: Math.max(0, tier - c.dropTiers), naturalTier: tier, choked: true, rng: r.state() };
  }

  // 頼れる先輩：チームメイトになったときの成長ボーナスの上乗せ（持っていなければ 0）。
  // 合計の上限（teammates.bonusCap）は足したあとにかける（D-020。T-107）
  function teammateBonusAdd(abilities, config) {
    const C = cfg(config);
    return hasId(abilities, 'reliableSenior') ? C.abilities.rare.reliableSenior.teammateBonusAdd : 0;
  }

  core.abilities = {
    TALENT_PREFIX,
    talentId,
    talentStat,
    kindOf,
    talentIdsFor,
    rareIds,
    minusIds,
    has,
    makeEntry,
    add,
    remove,
    idsOf,
    scoutOf,
    scoutBonus,
    tournamentUpperMult,
    applyChoke,
    teammateBonusAdd,
  };
})(globalThis.Dopa);
