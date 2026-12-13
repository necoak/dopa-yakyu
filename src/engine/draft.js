// 進路とドラフト（T-105、M6 の T-601）。Dopa.core.draft
//
// 企画書：能力値システム ＞ 総合とスカウト評価 / 進路とドラフト（フローチャート、ドラフトのあとの選択、
//         指名ラインと指名順位の表、指名されたときの伸び）/ 難易度モード（指名ライン）/
//         バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）
// docs/api.md 4節（StageRecord.draft、DraftResult、Ending）、6節（draftChoice の pending）、7節（ドラフト、
//   ドラフトのあとの選択）、8節（draft、draftDecision、draftBonus、routeDecided、gameEnded）、
//   9節（scoutBreakdown、draftChance、ScoutBreakdown）、11節（potentialAdjust）、16節（draft.*）
// 決定：D-002・D-055（指名順位。育成はなく、−3 未満でも6位）、D-016（出なかった段階）、D-024（接待・超接待は
//   伸びしろ補正なし）、D-026（節目の抽選はドラフトの前。その特殊能力も評価に入る）、D-030（進む先は総合で決まる）、
//   D-053（社会人で指名漏れなら引退。−5 の補正はない）、D-054（高校・大学のドラフトのあとの選択）、
//   D-056（入団時の伸び）、D-057（球団はない）
//
// スカウト評価（scoutBreakdown）：
//   average（全能力の平均）× scout.averageWeight + top2（上位 scout.topCount 能力の平均）× scout.topWeight
//   + tournament（大会の実績）+ school（学校のスカウト補正）+ abilities（特殊能力の補正）
//   大会の実績と学校の補正は「ドラフトのある段階そのもの」（state.career.stages の最後の記録）の値を使う。
//   高校ドラフトなら高校、大学ドラフトなら大学、社会人ドラフトならその社会人の段階。前の段階の実績は持ち越さない
//   （参照シミュレーションの stage() が返す tb をその直後のドラフトに使うのと同じ）。
//   大会の実績は core.tournament.stageScout、学校の補正は core.tournament.schoolScout（D-016 の扱いもそちら）
//
// 社会人の年数とドラフト（M9、D-075・D-078）：
//   ドラフトのある学年は timeline.stages[段階].draftYears（高卒社会人は 3・4・5 年目）。年齢は
//   draft.ages[種類] + (学年 − draftYears[0])（ageAt）。年齢ごとのライン draft.linesByAge、伸びしろ補正
//   teammates.potentialAdjustByAge（ない年齢は lines・potentialAdjust の種類の値）
//
// 戦力外（M9、D-076。releaseCheck）：
//   基準 = draft.release.thresholds[段階][学年 − 1] + draft.release.modeShift[モード]（配列にない学年は判定しない）。
//   総合（小数のまま）が基準未満なら戦力外（基準ちょうどは残留）。乱数は使わない
//
// 指名（decide）：
//   ライン = draft.lines[種類]（M9：その年齢の draft.linesByAge があればそれ）+ modes[モード].draftLineShift
//   確率 = 1 / (1 + exp(−(スカウト評価 − ライン) / draft.logisticScale))
//   乱数1つ（float）が確率より小さければ指名。指名なら順位を「スカウト評価 − ライン」で決める（D-002・D-055）
//   乱数を引く順番：指名の判定（必ず1つ）だけ（M6：球団の抽選はない。D-057）
//
// ドラフトのあとの選択（D-054。流れは game.js）：
//   次の段階があるドラフト（高校・大学。hasChoice）は選択の局面（draftChoice）で止まる。選択肢は draft.choices
//   （指名なら join・refuse、指名漏れなら retire・continue）。次の段階がないドラフト（社会人）は選択なしで、
//   指名なら join、指名漏れなら retire
//
// 進む先（nextRoute。refuse・continue のとき）：
//   draft.routeByOverall にある種類（高校）は、総合が draft.universityThreshold 以上なら atOrAbove、未満なら below。
//   それ以外は draft.nextStageIfUndrafted（大学 → 社会人（大卒）、社会人 → null＝次はない）
//
// V8 の見込み（M11、T-1106。D-110）：refuseOutlook（拒否して進んだときに最後までに指名される見込み。
//   config.draft.refuseOutlook の測った値）と continueOutlook（高卒社会人の「続ける」の来年の見込みと、
//   2年続けて見込みが低いときの silent）。どちらも表示だけの目安で、乱数を引かず state を変えない
//
// 入団時の伸び（joinBonus。D-056）：
//   amount = draft.joinBonusByRank[rank − 1]、growth = amount × modes[モード].growthMult（PO の決定：大会の伸びと
//   同じくモードの補正をかける）。全能力に core.slot.applyGain で足す（80以上は半分。伸ばす前の値で判定し、
//   伸びしろ無限は半分にしない。能力ごとの上限〔M14 の X5：core.slot.statCapOf〕で切る）。チームメイト・成長型の倍率はかけない。乱数は使わない
//   draftChoice の pending と ending には amount（joinBonus）と、モードの補正後の growth（joinGrowth。半減・上限の
//   前。D-059：画面の「目安」）を入れる。growth は draftBonus と同じ joinGrowth 関数で出す
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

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
  // input：{ stats, abilities, bestTier, schoolType, years }
  //   stats・abilities は選手のいまの能力と特殊能力、bestTier と schoolType はドラフトのある段階（いまの段階）の
  //   最高成績（-1〜4。-1 は一度も出ていない）と学校の種類。years（M9）はその段階の YearRecord の配列
  //   （大会の実績を大会ごとのスカウト点〔ベンチ入りは半分〕の最大で出す。省くと bestTier をレギュラーとして計算）
  function scoutBreakdown(input, config) {
    const C = cfg(config);
    const S = C.scout;
    const average = overall(input.stats);
    const top2 = topAverage(input.stats, S.topCount);
    const base = average * S.averageWeight + top2 * S.topWeight;
    const place = { bestTier: input.bestTier, schoolType: input.schoolType, years: input.years };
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
      { stats: state.player.stats, abilities: state.player.abilities, bestTier: record.bestTier, schoolType: record.school.type, years: record.years },
      config
    );
  }

  // 注目度（docs/api.md 9節 scoutOutlook。M9 の追加、T-918。企画書 テストプレイの反映 U9・U2、D-081・D-082 (2)）。
  // 次に受けるドラフトについて、いまの scoutBreakdown(state).total でそのドラフトを受けたときの指名の確率の目安と、
  // config.scout.outlook の段（上から順に、確率が minChance 以上の最初の行）。高校の間は大学進学の目安も出す。
  // - phase: 'draft' は pending のドラフト（kind・year・age）
  // - それ以外は、いまの段階（career.stage）の draftYears のうち、いまの学年以上でまだ受けていない（StageRecord.drafts に
  //   その学年がない）最も近い学年。年齢は ageAt
  // - null：phase: 'result'、段階がまだない、いまの段階にドラフトがない（小学・中学）、その段階に残りのドラフトがない
  // 乱数は引かない。state は変えない
  function scoutOutlook(state, config) {
    const C = cfg(config);
    if (!state || state.phase === 'result' || !state.player || !state.career) return null;
    const career = state.career;
    const stages = career.stages;
    if (!stages || stages.length === 0) return null;
    const stage = career.stage;
    const st = C.timeline.stages[stage];
    if (!st || !st.draft) return null;
    let kind = st.draft;
    let year;
    let age;
    const p = state.pending;
    if (state.phase === 'draft' && p && p.type === 'draft') {
      kind = p.kind;
      year = p.year;
      age = p.age === undefined ? ageAt(stage, year, C) : p.age;
    } else {
      const record = stages[stages.length - 1];
      const taken = (record.drafts || []).map((d) => d.year);
      if (record.draft && !taken.includes(record.draft.year)) taken.push(record.draft.year);
      year = null;
      for (const y of st.draftYears) {
        if (y >= career.year && !taken.includes(y)) {
          year = y;
          break;
        }
      }
      if (year === null) return null;
      age = ageAt(stage, year, C);
    }
    const total = scoutBreakdownOfState(state, C).total;
    const p0 = chance(total, kind, state.mode, age, C);
    const levels = C.scout.outlook;
    let row = levels[levels.length - 1];
    for (const l of levels) {
      if (p0 >= l.minChance) {
        row = l;
        break;
      }
    }
    let university = null;
    if (C.draft.routeByOverall[kind]) {
      const ov = overall(state.player.stats);
      const threshold = C.draft.universityThreshold;
      university = { threshold, overall: ov, reached: ov >= threshold };
    }
    return { stage, draftKind: kind, year, age, chance: p0, level: row.id, label: row.label, university };
  }

  // ---------------------------------------------------------------------------
  // V8 の見込み（M11、T-1106。docs/api.md 9節 refuseOutlook・continueOutlook。D-110 (1)(2)(3)）
  //
  // どちらも「表示だけの目安」で、乱数を引かず、state も調整の対象の値も変えない（sim の出力は変わらない）。
  // 企画書 テストプレイの反映（M11）V8：12年育てた末に確率0%と告げられる／0%のまま3年「続ける？」と聞かれる／
  // 拒否が損に読めるのに実は得、という3つのストレスへの答え。見込みを正直に先に出す
  // ---------------------------------------------------------------------------

  // draftChoice の pending（decideDraft）か。合わなければ null
  function choicePendingOf(state) {
    if (state === null || typeof state !== 'object') throw new Error('状態がありません');
    const p = state.pending;
    if (state.phase !== 'draftChoice' || !p || p.type !== 'decideDraft' || !Array.isArray(p.options)) return null;
    return p;
  }

  // config.draft.refuseOutlook[種類][モード] の行（ないときは null）。
  // モード別にしたのは PO の決定（2026-12-08。V8 は「見込みを正直に出す」ことが趣旨で、モードで大きく違う）
  function refuseOutlookRow(kind, mode, C) {
    const table = C.draft.refuseOutlook || {};
    const byMode = Object.prototype.hasOwnProperty.call(table, kind) ? table[kind] : null;
    if (!byMode || !Object.prototype.hasOwnProperty.call(byMode, mode)) return null;
    return byMode[mode];
  }

  // 「指名を拒否して進む」を選んだ場合に、最後までに指名される見込み（docs/api.md 9節 RefuseOutlook。D-110 (1)）。
  // 値は config.draft.refuseOutlook[種類][モード]（tools/sim.mjs --refuse で測った値。調整の対象ではない）。
  // phase が draftChoice で options に 'refuse' があるときだけ返し、ほかは null
  function refuseOutlook(state, config) {
    const C = cfg(config);
    const p = choicePendingOf(state);
    if (!p) return null;
    const refuse = C.draft.choices.drafted[1];
    if (!p.options.includes(refuse)) return null;
    const row = refuseOutlookRow(p.kind, state.mode, C);
    return {
      kind: p.kind,
      mode: state.mode,
      nextRoute: p.nextRoute === undefined ? null : p.nextRoute,
      chance: row ? row.chance : null,
      measuredN: row ? row.n : null,
    };
  }

  // 高卒社会人の「続ける」の来年の見込み（docs/api.md 9節 ContinueOutlook。D-110 (2)(3)）。
  // いまのスカウト評価のまま、今年と来年のラインで受けたときの確率の目安（draft.linesByAge）。
  // どちらも config.draft.outlookSilentBelow 未満なら silent（画面は「もう声はかからない」と言い切る）。
  // phase が draftChoice で options に 'continue' があり、pending.nextYear があるときだけ返す
  // （高校・大学の「進む」は段階が変わるので来年の見込みは出さない＝null）
  function continueOutlook(state, config) {
    const C = cfg(config);
    const p = choicePendingOf(state);
    if (!p) return null;
    const cont = C.draft.choices.undrafted[1];
    if (!p.options.includes(cont) || typeof p.nextYear !== 'number') return null;
    const career = state.career;
    if (!career || !career.stage) return null;
    const stage = career.stage;
    const total = scoutBreakdownOfState(state, C).total;
    const nowAge = ageAt(stage, p.nextYear - 1, C);
    const age = ageAt(stage, p.nextYear, C);
    const nowChance = chance(total, p.kind, state.mode, nowAge, C);
    const next = chance(total, p.kind, state.mode, age, C);
    const below = C.draft.outlookSilentBelow;
    return { year: p.nextYear, age, nowChance, chance: next, silent: nowChance < below && next < below };
  }

  // 省ける引数（年齢など）の位置に config が来たら（M8 までの呼び方 f(..., config)）、config として読む
  function splitOpt(v, config) {
    if (v !== null && typeof v === 'object') return { v: null, C: cfg(v) };
    return { v: v === undefined ? null : v, C: cfg(config) };
  }

  // 種類 kind のドラフトがある段階（timeline.stages の draft が kind の段階）
  function stageOfKind(kind, C) {
    for (const k of Object.keys(C.timeline.stages)) if (C.timeline.stages[k].draft === kind) return k;
    throw new Error('ドラフトのある段階がない種類です: ' + kind);
  }

  // その段階の学年 year の年齢（M9）：draft.ages[段階のドラフトの種類] + (学年 − draftYears[0])。
  // ドラフトのない段階は null
  function ageAt(stage, year, config) {
    const C = cfg(config);
    const st = C.timeline.stages[stage];
    if (!st) throw new Error('知らない段階です: ' + stage);
    if (!st.draft || st.draftYears.length === 0) return null;
    return C.draft.ages[st.draft] + (year - st.draftYears[0]);
  }

  // 指名ライン（モードの補正を足す前）。age（M9）の draft.linesByAge[種類][年齢] があればそれ、なければ draft.lines[種類]
  function baseLine(kind, age, C) {
    const byAge = C.draft.linesByAge[kindOf(kind, C)];
    if (age !== null && byAge && typeof byAge[age] === 'number') return byAge[age];
    return C.draft.lines[kind];
  }

  // 指名ライン（モードの補正を足したあと）。line(kind, mode, age?, config?)。age を省く・null なら最初のドラフトのライン
  function line(kind, mode, age, config) {
    const o = splitOpt(age, config);
    return baseLine(kind, o.v, o.C) + modeOf(mode, o.C).draftLineShift;
  }

  // 「スカウト評価 − ライン」から指名される確率
  function chanceOfMargin(margin, config) {
    return 1 / (1 + Math.exp(-margin / cfg(config).draft.logisticScale));
  }

  // 指名される確率（docs/api.md 9節 draftChance）。chance(scoutTotal, kind, mode, age?, config?)。
  // M9：age（そのドラフトの年齢。pending.age）で年齢ごとのラインを使う。省く・null なら draft.lines[kind]
  function chance(scoutTotal, kind, mode, age, config) {
    const o = splitOpt(age, config);
    return chanceOfMargin(scoutTotal - line(kind, mode, o.v, o.C), o.C);
  }

  // 指名順位（D-002・D-055）。margin = スカウト評価 − ライン。戻り値 1〜6（minMargin が null の行は「それ未満すべて」）
  function rankFor(margin, config) {
    const tiers = cfg(config).draft.rankTiers;
    for (const t of tiers) {
      if (t.minMargin === null || margin >= t.minMargin) return t.rank;
    }
    return tiers[tiers.length - 1].rank;
  }

  // 指名順位の一覧（1〜6。draft.rankTiers の順位を小さい順に）
  function ranks(config) {
    const out = [];
    for (const t of cfg(config).draft.rankTiers) if (!out.includes(t.rank)) out.push(t.rank);
    return out.sort((a, b) => a - b);
  }

  // ドラフトのあとに進む段階（指名漏れで進む・指名を拒否して進む）。null なら次はない（社会人）。
  // overall は判定に使う総合（ドラフトのときの総合）。戻り値 { next, threshold }：threshold は総合で分かれたときの境目（それ以外は null）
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

  // 伸びしろ補正（docs/api.md 11節 potentialAdjust）。route は入団したドラフトの種類。potentialAdjust(route, mode, age?, config?)
  // M9：age（入団したときの年齢）の teammates.potentialAdjustByAge[種類][年齢] があればそれ（高卒社会人の22歳 +2、23歳 +1）。
  // teammates.potentialAdjustModes にないモード（接待・超接待）は 0（D-024）。D-053：指名されなかった選手は
  // 保存しないので、指名漏れの補正はない
  function potentialAdjust(route, mode, age, config) {
    const o = splitOpt(age, config);
    const C = o.C;
    const T = C.teammates;
    modeOf(mode, C);
    let v = T.potentialAdjust[kindOf(route, C)];
    const byAge = T.potentialAdjustByAge[route];
    if (o.v !== null && byAge && typeof byAge[o.v] === 'number') v = byAge[o.v];
    if (typeof v !== 'number') throw new Error('伸びしろ補正がないルートです: ' + route);
    if (!T.potentialAdjustModes.includes(mode)) return 0;
    return v;
  }

  // 戦力外の基準（docs/api.md 9節 releaseThreshold。M9、D-076）。releaseThreshold(stage, year, mode?, config?)。
  // draft.release.thresholds[stage][year − 1] に、mode があれば draft.release.modeShift[mode] を足した値。
  // 判定しない段階・学年は null
  function releaseThreshold(stage, year, mode, config) {
    const o = splitOpt(mode, config);
    const C = o.C;
    const R = C.draft.release;
    const list = Object.prototype.hasOwnProperty.call(R.thresholds, stage) ? R.thresholds[stage] : null;
    if (!list || !Number.isInteger(year) || year < 1) return null;
    const base = list[year - 1];
    if (typeof base !== 'number') return null;
    if (o.v === null) return base;
    modeOf(o.v, C);
    const shift = R.modeShift[o.v];
    return base + (typeof shift === 'number' ? shift : 0);
  }

  // その年の終わりの戦力外の判定（M9、D-076）。input：{ stage, year, overall, mode }。
  // 戻り値 ReleaseCheck（docs/api.md 4節。type なし）か、判定しない学年なら null。乱数は使わない
  function releaseCheck(input, config) {
    const C = cfg(config);
    const threshold = releaseThreshold(input.stage, input.year, input.mode, C);
    if (threshold === null) return null;
    return {
      stage: input.stage,
      year: input.year,
      age: ageAt(input.stage, input.year, C),
      overall: input.overall,
      threshold,
      released: input.overall < threshold,
    };
  }

  // ルートの表示名（docs/api.md 10節 routeLabel）。drafted が false なら引退
  function routeLabel(route, drafted, config) {
    const L = cfg(config).draft.routeLabels;
    if (drafted === false) return L.undrafted;
    const label = L[route];
    if (typeof label !== 'string') throw new Error('知らないルートです: ' + route);
    return label;
  }

  // ドラフト会議（docs/api.md 7節 ドラフト）。指名の判定だけを行う（そのあとの選択と流れは game.js）。
  // input：{
  //   kind,        // ドラフトの種類（high / university / workHigh / workUniv）
  //   mode,
  //   player,      // Player（stats、abilities を使う。節目の抽選のあとの状態。D-026）
  //   record,      // ドラフトのある段階の StageRecord（bestTier、school.type、years を使う）
  //   year,        // M9：その段階の何年目の終わりのドラフトか（省くと draftYears の最初。高校・大学・大卒社会人は1つだけ）
  //   age,         // M9：年齢（省くと ageAt(段階, year)）
  // }
  // 戻り値 {
  //   result,      // DraftResult（4節。decision は null）
  //   record,      // draft を入れ、drafts の末尾に足した新しい StageRecord（入力は変えない）
  //   events,      // [draft]
  //   rng,
  // }
  function decide(input, rng, config) {
    const C = cfg(config);
    const kind = kindOf(input.kind, C);
    const mode = input.mode;
    const stage = stageOfKind(kind, C);
    const draftYears = C.timeline.stages[stage].draftYears;
    const year = input.year === undefined || input.year === null ? draftYears[0] : input.year;
    const age = input.age === undefined || input.age === null ? ageAt(stage, year, C) : input.age;
    const scout = scoutBreakdown(
      {
        stats: input.player.stats,
        abilities: input.player.abilities,
        bestTier: input.record.bestTier,
        schoolType: input.record.school.type,
        years: input.record.years,
      },
      C
    );
    const l = line(kind, mode, age, C);
    const margin = scout.total - l;
    const p = chanceOfMargin(margin, C);

    const r = core.rng.stream(rng);
    const drafted = r.float() < p;
    const rank = drafted ? rankFor(margin, C) : null;

    const result = { kind, year, age, scout, line: l, chance: p, drafted, rank, decision: null };
    const events = [Object.assign({ type: 'draft' }, cloneResult(result))];
    const drafts = (input.record.drafts || []).map(cloneResult).concat([cloneResult(result)]);
    const record = Object.assign({}, input.record, { draft: cloneResult(result), drafts });
    return { result, record, events, rng: r.state() };
  }

  function cloneResult(result) {
    return Object.assign({}, result, { scout: Object.assign({}, result.scout) });
  }

  // そのドラフトのあとに選択があるか（次の段階がある＝高校・大学。D-054）
  function hasChoice(kind, config) {
    const D = cfg(config).draft;
    kindOf(kind, cfg(config));
    if (D.routeByOverall[kind]) return true;
    const next = D.nextStageIfUndrafted[kind];
    return next !== undefined && next !== null;
  }

  // 選択肢（docs/api.md 6節 pending.options）。指名なら ['join', 'refuse']、指名漏れなら ['retire', 'continue']
  function choiceOptions(drafted, config) {
    const ch = cfg(config).draft.choices;
    return (drafted ? ch.drafted : ch.undrafted).slice();
  }

  // 社会人のドラフト（選択なし）の自動の選択：指名なら join、指名漏れなら retire（D-053・D-054）。
  // draft.choices の並び（1つ目が入団・やめる）から取る
  function autoChoice(drafted, config) {
    return choiceOptions(drafted, config)[0];
  }

  // 入団時の伸びの量（D-056。半減・上限・モードの補正の前）。rank は 1〜6
  function joinBonusAmount(rank, config) {
    const v = cfg(config).draft.joinBonusByRank[rank - 1];
    if (typeof v !== 'number') throw new Error('入団時の伸びがない順位です: ' + rank);
    return v;
  }

  // 入団時の伸びのモード補正後の値（D-056・D-059。半減・上限の前）＝ joinBonusAmount × modes[mode].growthMult。
  // draftBonus の growth、draftChoice の pending と ending の joinGrowth はこれで出す
  function joinGrowth(rank, mode, config) {
    const C = cfg(config);
    return joinBonusAmount(rank, C) * modeOf(mode, C).growthMult;
  }

  // draftChoice の pending（docs/api.md 6節）。result は DraftResult、overallValue はドラフトのときの総合、
  // mode はモード（joinGrowth のため）。高校・大学のドラフトのあと（nextYear・release は null）
  function choicePending(result, overallValue, mode, config) {
    const C = cfg(config);
    const route = nextRoute(result.kind, overallValue, C);
    return {
      type: 'decideDraft',
      kind: result.kind,
      drafted: result.drafted,
      rank: result.drafted ? result.rank : null,
      options: choiceOptions(result.drafted, C),
      nextRoute: route.next,
      nextYear: null,
      release: null,
      overall: overallValue,
      threshold: route.threshold,
      joinBonus: result.drafted ? joinBonusAmount(result.rank, C) : null,
      joinGrowth: result.drafted ? joinGrowth(result.rank, mode, C) : null,
    };
  }

  // 高卒社会人の3・4年目の指名漏れで残ったときの draftChoice の pending（M9、D-075・D-078）。
  // options は ['retire', 'continue']、nextRoute は null（段階は変わらない）、nextYear は次の学年、release はその年の判定
  function continuePending(result, overallValue, release, config) {
    const C = cfg(config);
    return {
      type: 'decideDraft',
      kind: result.kind,
      drafted: false,
      rank: null,
      options: choiceOptions(false, C),
      nextRoute: null,
      nextYear: result.year + 1,
      release: release ? Object.assign({}, release) : null,
      overall: overallValue,
      threshold: null,
      joinBonus: null,
      joinGrowth: null,
    };
  }

  // 入団時の伸びを当てる（D-056）。input：{ player, rank, mode }。
  // 戻り値 { player（能力を更新した新しいオブジェクト。入力は変えない）, event（draftBonus） }
  function applyJoinBonus(input, config) {
    const C = cfg(config);
    const player = input.player;
    const amount = joinBonusAmount(input.rank, C);
    const mult = modeOf(input.mode, C).growthMult;
    const growth = joinGrowth(input.rank, input.mode, C);
    const limitless = core.abilities.idsOf(player.abilities).includes('limitless');
    const stats = Object.assign({}, player.stats);
    const gains = {};
    const halved = [];
    const capped = [];
    for (const stat of C.player.stats[player.kind]) {
      // M14（X5、D-151 (3)）：上限は能力ごと（突破した能力は breakthrough.cap）
      const cap = core.slot.statCapOf(player, stat, input.mode, C);
      const applied = core.slot.applyGain(stats[stat], growth, { mode: input.mode, limitless, cap }, C);
      stats[stat] = applied.after;
      gains[stat] = applied.gain;
      if (applied.halved) halved.push(stat);
      if (applied.capped) capped.push(stat);
    }
    const event = {
      type: 'draftBonus',
      rank: input.rank,
      amount,
      mult,
      growth,
      gains,
      halved,
      capped,
      overallBefore: overall(player.stats),
      overallAfter: overall(stats),
    };
    return { player: Object.assign({}, player, { stats }), event };
  }

  core.draft = {
    overall,
    topAverage,
    scoutBreakdown,
    scoutBreakdownOfState,
    scoutOutlook,
    refuseOutlook, // M11（T-1106、V8・D-110 (1)）
    refuseOutlookRow,
    continueOutlook, // M11（T-1106、V8・D-110 (2)(3)）
    ageAt,
    line,
    chanceOfMargin,
    chance,
    rankFor,
    ranks,
    nextRoute,
    potentialAdjust,
    releaseThreshold,
    releaseCheck,
    routeLabel,
    decide,
    hasChoice,
    choiceOptions,
    autoChoice,
    joinBonusAmount,
    joinGrowth,
    choicePending,
    continuePending,
    applyJoinBonus,
  };
})(globalThis.Dopa);
