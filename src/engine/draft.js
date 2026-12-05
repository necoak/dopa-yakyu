// 進路とドラフト（T-105）。Dopa.core.draft
//
// 企画書：能力値システム ＞ 総合とスカウト評価 / 進路とドラフト（フローチャート、指名ラインの表）/
//         難易度モード（指名ライン）/ バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）
// docs/api.md 4節（StageRecord.draft、DraftResult）、7節（ドラフト）、8節（draft、routeDecided、gameEnded）、
//   9節（scoutBreakdown、draftChance、ScoutBreakdown）、11節（potentialAdjust）、16節（draft.teams、draft.routeLabels）
// 決定：D-001（指名漏れの伸びしろ補正 −5）、D-002（指名順位）、D-003（架空の12球団）、D-016（出なかった段階）、
//   D-024（接待・超接待は伸びしろ補正なし）、D-026（節目の抽選はドラフトの前。その特殊能力も評価に入る）
//
// スカウト評価（scoutBreakdown）：
//   average（全能力の平均）× scout.averageWeight + top2（上位 scout.topCount 能力の平均）× scout.topWeight
//   + tournament（大会の実績）+ school（学校のスカウト補正）+ abilities（特殊能力の補正）
//   大会の実績と学校の補正は「ドラフトのある段階そのもの」（state.career.stages の最後の記録）の値を使う。
//   高校ドラフトなら高校、大学ドラフトなら大学、社会人ドラフトならその社会人の段階。前の段階の実績は持ち越さない
//   （参照シミュレーションの stage() が返す tb をその直後のドラフトに使うのと同じ）。
//   大会の実績は core.tournament.stageScout、学校の補正は core.tournament.schoolScout（D-016 の扱いもそちら）
//
// 指名（decide）：
//   ライン = draft.lines[種類] + modes[モード].draftLineShift
//   確率 = 1 / (1 + exp(−(スカウト評価 − ライン) / draft.logisticScale))
//   乱数1つ（float）が確率より小さければ指名。指名なら順位を「スカウト評価 − ライン」で決め（D-002）、
//   球団を乱数1つ（int）で draft.teams から等確率で選ぶ
//   乱数を引く順番：指名の判定（必ず1つ）→ 球団（指名されたときだけ1つ）
//
// 指名漏れの行き先（nextRoute）：
//   draft.routeByOverall にある種類（高校）は、総合が draft.universityThreshold 以上なら atOrAbove、未満なら below。
//   それ以外は draft.nextStageIfUndrafted（大学 → 社会人（大卒）、社会人 → null＝引退）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  // 育成指名の順位の識別子（docs/api.md 4節 DraftResult.rank、8節 gameEnded.draftRank）
  const DEVELOPMENT = 'development';

  function cfg(config) {
    return config || Dopa.config;
  }

  function kindOf(kind, C) {
    if (!Object.prototype.hasOwnProperty.call(C.draft.lines, kind)) throw new Error('知らないドラフトの種類です: ' + kind);
    return kind;
  }

  function modeOf(mode, C) {
    const m = C.modes[mode];
    if (!m) throw new Error('知らないモードです: ' + mode);
    return m;
  }

  function statValues(stats) {
    const values = Object.keys(stats || {}).map((k) => stats[k]);
    if (values.length === 0) throw new Error('能力がありません');
    return values;
  }

  // 総合 = 全能力の平均（小数のまま。D-022）
  function overall(stats) {
    const values = statValues(stats);
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  // 上位 count 能力の平均
  function topAverage(stats, count) {
    const values = statValues(stats).slice().sort((a, b) => b - a);
    const n = Math.min(count, values.length);
    if (!(n > 0)) throw new Error('上位の数は1以上にしてください: ' + count);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += values[i];
    return sum / n;
  }

  // スカウト評価の内訳（docs/api.md 9節 ScoutBreakdown）。
  // input：{ stats, abilities, bestTier, schoolType }
  //   stats・abilities は選手のいまの能力と特殊能力、bestTier と schoolType はドラフトのある段階（いまの段階）の
  //   最高成績（-1〜4。-1 は一度も出ていない）と学校の種類
  function scoutBreakdown(input, config) {
    const C = cfg(config);
    const S = C.scout;
    const average = overall(input.stats);
    const top2 = topAverage(input.stats, S.topCount);
    const base = average * S.averageWeight + top2 * S.topWeight;
    const place = { bestTier: input.bestTier, schoolType: input.schoolType };
    const tournament = core.tournament.stageScout(place, C);
    const school = core.tournament.schoolScout(place, C);
    const abilities = core.abilities.scoutBonus(input.abilities, C);
    return { average, top2, base, tournament, school, abilities, total: base + tournament + school + abilities };
  }

  // state からスカウト評価の内訳を出す（docs/api.md 9節 scoutBreakdown(state)）。
  // いまの段階（state.career.stages の最後の記録）の最高成績と学校を使う。段階の途中なら、その時点で
  // 一度も出ていなければ −3 として計算する
  function scoutBreakdownOfState(state, config) {
    if (!state || !state.player) throw new Error('選手がまだいません');
    const career = state.career;
    if (!career || !career.stages || career.stages.length === 0) throw new Error('段階の記録がまだありません');
    const record = career.stages[career.stages.length - 1];
    return scoutBreakdown(
      { stats: state.player.stats, abilities: state.player.abilities, bestTier: record.bestTier, schoolType: record.school.type },
      config
    );
  }

  // 指名ライン（モードの補正を足したあと）
  function line(kind, mode, config) {
    const C = cfg(config);
    return C.draft.lines[kindOf(kind, C)] + modeOf(mode, C).draftLineShift;
  }

  // 「スカウト評価 − ライン」から指名される確率
  function chanceOfMargin(margin, config) {
    return 1 / (1 + Math.exp(-margin / cfg(config).draft.logisticScale));
  }

  // 指名される確率（docs/api.md 9節 draftChance）
  function chance(scoutTotal, kind, mode, config) {
    const C = cfg(config);
    return chanceOfMargin(scoutTotal - line(kind, mode, C), C);
  }

  // 指名順位（D-002）。margin = スカウト評価 − ライン。戻り値 1〜6 か 'development'
  function rankFor(margin, config) {
    for (const t of cfg(config).draft.rankTiers) {
      if (margin >= t.minMargin) return t.rank;
    }
    return DEVELOPMENT;
  }

  // 球団を等確率で1つ選ぶ。戻り値 { team: { index, name }, rng }
  function rollTeam(rng, config) {
    const teams = cfg(config).draft.teams;
    const r = core.rng.stream(rng);
    const index = r.int(0, teams.length - 1);
    return { team: { index, name: teams[index] }, rng: r.state() };
  }

  // 指名漏れのあとの段階。null なら引退。overall は判定に使う総合（いまの総合）
  // 戻り値 { next, threshold }：threshold は総合で分かれたときの境目（それ以外は null）
  function nextRoute(kind, overallValue, config) {
    const C = cfg(config);
    const D = C.draft;
    kindOf(kind, C);
    const split = D.routeByOverall[kind];
    if (split) {
      return { next: overallValue >= D.universityThreshold ? split.atOrAbove : split.below, threshold: D.universityThreshold };
    }
    const next = D.nextStageIfUndrafted[kind];
    return { next: next === undefined ? null : next, threshold: null };
  }

  // 伸びしろ補正（docs/api.md 11節 potentialAdjust）。route は最後に受けたドラフトの種類
  // teammates.potentialAdjustModes にないモード（接待・超接待）は 0（指名漏れの −5 も付けない。D-024）
  function potentialAdjust(route, drafted, mode, config) {
    const C = cfg(config);
    const T = C.teammates;
    modeOf(mode, C);
    if (!T.potentialAdjustModes.includes(mode)) return 0;
    if (!drafted) return T.potentialAdjust.undrafted;
    const v = T.potentialAdjust[kindOf(route, C)];
    if (typeof v !== 'number') throw new Error('伸びしろ補正がないルートです: ' + route);
    return v;
  }

  // ルートの表示名（docs/api.md 10節 routeLabel）。drafted が false なら引退
  function routeLabel(route, drafted, config) {
    const L = cfg(config).draft.routeLabels;
    if (drafted === false) return L.undrafted;
    const label = L[route];
    if (typeof label !== 'string') throw new Error('知らないルートです: ' + route);
    return label;
  }

  // ドラフト会議（docs/api.md 7節 ドラフト）。
  // input：{
  //   kind,        // ドラフトの種類（high / university / workHigh / workUniv）
  //   mode,
  //   player,      // Player（stats、abilities を使う。節目の抽選のあとの状態。D-026）
  //   record,      // ドラフトのある段階の StageRecord（bestTier、school.type を使う）
  // }
  // 戻り値 {
  //   result,      // DraftResult（4節）
  //   record,      // draft を入れた新しい StageRecord（入力は変えない）
  //   events,      // [draft, routeDecided] / [draft, gameEnded]
  //   next,        // 指名漏れで次に進む段階（なければ null）
  //   ended,       // ゲームが終わったか（指名、または引退）
  //   rng,
  // }
  function decide(input, rng, config) {
    const C = cfg(config);
    const kind = kindOf(input.kind, C);
    const mode = input.mode;
    const scout = scoutBreakdown(
      {
        stats: input.player.stats,
        abilities: input.player.abilities,
        bestTier: input.record.bestTier,
        schoolType: input.record.school.type,
      },
      C
    );
    const l = line(kind, mode, C);
    const margin = scout.total - l;
    const p = chanceOfMargin(margin, C);

    const r = core.rng.stream(rng);
    const drafted = r.float() < p;
    let rank = null;
    let team = null;
    let nextRng = r.state();
    if (drafted) {
      rank = rankFor(margin, C);
      const t = rollTeam(nextRng, C);
      team = t.team;
      nextRng = t.rng;
    }

    const result = { kind, age: C.draft.ages[kind], scout, line: l, chance: p, drafted, rank, team };
    const events = [Object.assign({ type: 'draft' }, cloneResult(result))];
    let next = null;
    let ended = true;
    if (drafted) {
      events.push({ type: 'gameEnded', route: kind, drafted: true, draftRank: rank });
    } else {
      const ov = overall(input.player.stats);
      const route = nextRoute(kind, ov, C);
      if (route.next) {
        next = route.next;
        ended = false;
        events.push({ type: 'routeDecided', from: kind, next, overall: ov, threshold: route.threshold });
      } else {
        events.push({ type: 'gameEnded', route: kind, drafted: false, draftRank: null });
      }
    }
    const record = Object.assign({}, input.record, { draft: cloneResult(result) });
    return { result, record, events, next, ended, rng: nextRng };
  }

  function cloneResult(result) {
    return Object.assign({}, result, {
      scout: Object.assign({}, result.scout),
      team: result.team ? Object.assign({}, result.team) : null,
    });
  }

  core.draft = {
    DEVELOPMENT,
    overall,
    topAverage,
    scoutBreakdown,
    scoutBreakdownOfState,
    line,
    chanceOfMargin,
    chance,
    rankFor,
    rollTeam,
    nextRoute,
    potentialAdjust,
    routeLabel,
    decide,
  };
})(globalThis.Dopa);
