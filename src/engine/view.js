// 表示の補助（T-108）。Dopa.core.view（公開名 Dopa.view は public.js でつなぐ）
//
// docs/api.md 10節。規則は持たず、数値の見せ方だけを決める。
// - 能力・総合は切り捨てて見せ、ランクも切り捨てた値で決める（D-022。79.9 は A）
// - 名前（学年・特殊能力・ルート・指名順位）は config から読む
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  // 整数（切り捨て）
  function statValue(v) {
    return Math.floor(v);
  }

  // 'S'〜'G'（切り捨てた値で決める）
  function rank(v, config) {
    return core.teammates.rankOf(v, cfg(config));
  }

  // 全能力の平均（小数。規則で使う値と同じ）
  function overall(stats) {
    return core.draft.overall(stats);
  }

  function overallRank(stats, config) {
    return rank(overall(stats), config);
  }

  // 球速の表示（km/h、整数）：min(max, floor(base + v × perPoint))
  function velocityKmh(v, config) {
    const d = cfg(config).stats.velocityDisplay;
    return Math.min(d.max, Math.floor(d.base + v * d.perPoint));
  }

  // '小1'〜'小6'、'中1'〜、'高1'〜、'大1'〜、'社会人1年目'〜（config.timeline.gradeLabels）
  function gradeLabel(stage, year, config) {
    const g = cfg(config).timeline.gradeLabels[stage];
    if (!g) throw new Error('知らない段階です: ' + stage);
    return g.prefix + year + g.suffix;
  }

  // 特殊能力の名前（'talent:power' → '長打の才'）。知らない識別子はそのまま返す
  function abilityLabel(id, config) {
    const C = cfg(config);
    const A = core.abilities;
    const kind = A.kindOf(id, C);
    if (kind === 'talent') return C.abilities.talent.names[A.talentStat(id)];
    if (kind === 'rare') return C.abilities.rare[id].label;
    if (kind === 'minus') return C.abilities.minus[id].label;
    return String(id);
  }

  // 'talent' | 'rare' | 'minus'（知らない識別子は null）
  function abilityKind(id, config) {
    return core.abilities.kindOf(id, cfg(config));
  }

  // '高卒'、'大卒'、'高卒社会人'、'大卒社会人'。drafted が false なら '引退'
  function routeLabel(route, drafted, config) {
    return core.draft.routeLabel(route, drafted, cfg(config));
  }

  // '1位'〜'6位'、'育成'、null なら '指名なし'
  function draftRankLabel(rank, config) {
    const D = cfg(config).draft;
    if (rank === null || rank === undefined) return D.noRankLabel;
    if (rank === core.draft.DEVELOPMENT) return D.developmentLabel;
    return rank + D.rankSuffix;
  }

  // 並べ替えた新しい配列（元の配列は変えない）。
  // by：'new'（作成の新しい順）/ 'old'（古い順）/ 'eval'（評価の高い順）/ 'overall'（総合の高い順）。
  // 同じ値どうしは、'old' は保存の古い順、ほかは保存の新しい順（配列の後ろほど新しい）
  function sortPlayers(players, by, config) {
    const C = cfg(config);
    const list = (players || []).map((p, i) => ({ p, i }));
    let key;
    let asc = false;
    if (by === 'old') {
      key = (p) => p.createdAt;
      asc = true;
    } else if (by === 'eval') key = (p) => core.teammates.evalOf(p, C).score;
    else if (by === 'overall') key = (p) => p.overall;
    else key = (p) => p.createdAt;
    const keys = list.map((x) => key(x.p));
    list.sort((a, b) => {
      const d = keys[a.i] - keys[b.i];
      if (d !== 0) return asc ? d : -d;
      return asc ? a.i - b.i : b.i - a.i;
    });
    return list.map((x) => x.p);
  }

  core.view = {
    statValue,
    rank,
    overall,
    overallRank,
    velocityKmh,
    gradeLabel,
    abilityLabel,
    abilityKind,
    routeLabel,
    draftRankLabel,
    sortPlayers,
  };
})(globalThis.Dopa);
