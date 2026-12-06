// 表示の補助（T-108）。Dopa.core.view（公開名 Dopa.view は public.js でつなぐ）
//
// docs/api.md 10節。規則は持たず、数値の見せ方だけを決める。
// - 能力・総合は切り捨てて見せ、ランクも切り捨てた値で決める（D-022。79.9 は A）
// - 名前（学年・特殊能力・ルート・指名順位・役の格・大会の段）は config から読む
// - M7（D-061〜D-065）：versionLabel・outcomeLabel・reelLine・tierLabel・tournamentFormat
// - M8（D-068・D-071）：teammateMatchLabel・bonusText
// - M9（D-074・D-076・D-078）：roleLabel・endingLabel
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

  // 'ver 0.1'（config.meta.versionPrefix + version。M7、D-061）
  function versionLabel(config) {
    const m = cfg(config).meta;
    return m.versionPrefix + m.version;
  }

  // 役の格の名前（config.slot.outcomes の label。M7、D-062）。知らない id はそのまま文字にする
  function outcomeLabel(id, config) {
    const o = cfg(config).slot.outcomes.find((x) => x.id === id);
    return o ? o.label : String(id);
  }

  // リールの「今年の成績」（M7、D-062・D-065。docs/api.md 10節）。
  // reel は spin イベントのリール（stat・outcome・gain・after を読む）、position は state.player.position。
  // 戻り値 { stat, outcome, grade, metric, value, mark, text }。成績は config.slot.reelStats の表を
  // 役の並びの番号で引く（能力の値やランクとは関係しない）。肩力は捕手なら byPosition.catcher.arm。
  // 球速だけは value が伸びたあとの km/h、metric は gain > 0 なら metric（最速更新）、そうでなければ metricNoGain（最速）
  function reelLine(reel, position, config) {
    const C = cfg(config);
    const outcomes = C.slot.outcomes;
    const index = outcomes.findIndex((x) => x.id === reel.outcome);
    if (index < 0) throw new Error('知らない役です: ' + reel.outcome);
    const o = outcomes[index];
    const R = C.slot.reelStats;
    const byPos = (position && R.byPosition[position]) || null;
    const row = (byPos && byPos[reel.stat]) || R.byStat[reel.stat];
    if (!row) throw new Error('成績の表がない能力です: ' + reel.stat);
    let metric;
    let value;
    if (row.values === null) {
      // 球速（伸びたあとの km/h）
      metric = reel.gain > 0 ? row.metric : row.metricNoGain;
      value = velocityKmh(reel.after, C) + 'km/h';
    } else {
      metric = row.metric;
      value = row.values[index];
    }
    const mark = o.mark;
    return { stat: reel.stat, outcome: o.id, grade: o.label, metric, value, mark, text: metric + ' ' + value + mark };
  }

  // 大会の段の名前（M7、D-063）。config.tournament.tierLabels[stage][tier]。
  // stage がないか知らなければ tournament.tiers[tier].label（高校の名前）。tier が null・undefined・負なら noTierLabel
  function tierLabel(tier, stage, config) {
    const T = cfg(config).tournament;
    if (tier === null || tier === undefined || tier < 0) return T.noTierLabel;
    const labels = stage !== undefined && stage !== null && Object.prototype.hasOwnProperty.call(T.tierLabels, stage)
      ? T.tierLabels[stage]
      : null;
    if (labels) return labels[tier];
    return T.tiers[tier].label;
  }

  // 'cup' か 'league'（config.tournament.names[stage].format。知らない段階は 'cup'。M7）
  function tournamentFormat(stage, config) {
    const N = cfg(config).tournament.names;
    const n = Object.prototype.hasOwnProperty.call(N, stage) ? N[stage] : null;
    return n ? n.format : 'cup';
  }

  // チームメイトの相性と倍率の文字（M8、D-068）：config.teammates.positionMatch[type].label + ' ×' + mult。
  // 倍率は数の文字にそのまま（1.5 → '1.5'、0.75 → '0.75'。末尾の0は付かない）。知らない type はそのまま文字にする
  function teammateMatchLabel(type, config) {
    const P = cfg(config).teammates.positionMatch;
    const row = Object.prototype.hasOwnProperty.call(P, type) ? P[type] : null;
    if (!row) return String(type);
    return row.label + ' ×' + String(row.mult);
  }

  // 成長ボーナスの百分率の文字（M8、D-071）：'+' + 百分率を小数2桁で四捨五入し、末尾の0と小数点を省いた数 + '%'。
  // 0.045 → '+4.5%'、0.0075 → '+0.75%'、0.09 → '+9%'、0.13499999999999998 → '+13.5%'、0 → '+0%'
  function bonusText(x) {
    const v = Math.round(x * 10000) / 100;
    return '+' + String(v === 0 ? 0 : v) + '%';
  }

  // 立場の名前（M9、D-074）：config.schools.roles[role].label。知らない値はそのまま文字にする
  function roleLabel(role, config) {
    const R = cfg(config).schools.roles;
    const row = typeof role === 'string' && Object.prototype.hasOwnProperty.call(R, role) ? R[role] : null;
    return row ? row.label : String(role);
  }

  // 終わり方の文（M9、D-076・D-078）：config.draft.endingLabels[ending.reason]。
  // reason がない古い形は type から（joined → endingLabels.joined、retired → endingLabels.retired）。
  // 知らない reason・type はそのまま文字にする
  function endingLabel(ending, config) {
    const L = cfg(config).draft.endingLabels;
    const e = ending || {};
    const key = typeof e.reason === 'string' ? e.reason : e.type;
    if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(L, key)) return L[key];
    return String(key);
  }

  // '高卒'、'大卒'、'高卒社会人'、'大卒社会人'。drafted が false なら '引退'
  function routeLabel(route, drafted, config) {
    return core.draft.routeLabel(route, drafted, cfg(config));
  }

  // '1位'〜'6位'、null なら '指名なし'（D-055：育成はない）
  function draftRankLabel(rank, config) {
    const D = cfg(config).draft;
    if (rank === null || rank === undefined) return D.noRankLabel;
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
    versionLabel,
    outcomeLabel,
    reelLine,
    tierLabel,
    tournamentFormat,
    teammateMatchLabel,
    bonusText,
    roleLabel,
    endingLabel,
    routeLabel,
    draftRankLabel,
    sortPlayers,
  };
})(globalThis.Dopa);
