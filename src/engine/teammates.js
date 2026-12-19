// チームメイト（T-107）：評価ランク、成長ボーナス、継承。Dopa.core.teammates
//
// 企画書：チームメイト ＞ 成長ボーナス（評価ランクの表）、特殊能力の継承（継承率の表）、接待・超接待で作った選手 /
//         バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）
// docs/api.md 4節（state.teammates、TeammateEntry、teammateBonus）、5節（chooseTeammates）、
//   8節（teammatesJoined、abilityGained の source: 'inherit' と from）、9節（teammateEval、teammateBonusTotal、
//   M8：teammateMatch、teammateBonusTotalFor）
// 決定：D-053（チームメイトにできるのは入団した選手だけ。補正 −5 はない）、D-006・D-024（接待・超接待の
//   選手は伸びしろ補正なし）、D-020（頼れる先輩の +2% も上限15%に含める。M16 の Q2 で上限は null〔なし〕になった。D-184）、D-022（ランクは切り捨てた値で決める）、
//   D-026（継承は節目の最後。ドラフトの前）、D-067（同じ選手を2つ以上の枠に選べない）、D-068（ポジションの相性）
//
// 評価（evalOf）：
//   score = 総合（保存データの overall）+ 伸びしろ補正（保存データの potentialAdjust）
//   ただし teammates.potentialAdjustModes にないモード（接待・超接待）で作った選手は、保存データの値によらず補正0。
//   rank は floor(score) を stats.ranks に当てて決める（0未満は最下位のランク）。
//   bonus = teammates.bonusByRank[rank] + 頼れる先輩なら abilities.rare.reliableSenior.teammateBonusAdd
// 合計（bonusTotal）：各人の bonus の和に teammates.bonusCap の上限をかける（頼れる先輩込み。D-020）。
//   M16（Q2、D-184・D-188 (1)。docs/api.md 20.1）：bonusCap は null（上限なし）になりうる。bonusCap を読むのは
//   clampBonus・bonusLimit・bonusRangeMax だけ（null なら下の0だけで切る）。大会・スロット・newGame もここを使う
//   M8 からは相性をかけない合計として残すだけ（画面では使わない。docs/api.md 9節）
//
// ポジションの相性（M8、D-068。matchOf = docs/api.md 9節 teammateMatch）：
//   type = 守備位置（position）が同じなら 'same'（投手は 'pitcher' 1つなので速球派・技巧派によらず同じ）、
//          kind が同じで守備位置が違えば 'otherField'（野手どうしだけ）、kind が違えば 'cross'
//   mult = teammates.positionMatch[type].mult、baseBonus = evalOf(saved).bonus（ランク + 頼れる先輩）、
//   bonus = baseBonus × mult（丸めない）
// 相性のあとの合計（bonusTotalFor = teammateBonusTotalFor）：各人の matchOf(...).bonus の和に bonusCap の上限。
//   chooseTeammates のあとの state.teammateBonus はこの値（sim の固定値がないとき）。継承率（inheritProb）は変えない
//
// チームメイトを決める（join）：同じ id の選手が2人以上いれば BAD_ACTION（M8、D-067）
//
// 継承（rollInherit）：節目ごとに、チームメイトの並び順に1人ずつ
//   - そのチームメイトから、このプレイでまだ何も受け継いでいない（inherited が null）こと
//   - 候補 = チームメイトの特殊能力のうち、マイナス以外・知っている識別子・自分がまだ持っていないもの。
//     「〇〇の才」は自分の区分（野手 / 投手）の能力のものだけ
//   - 候補がなければ抽選しない（乱数も引かない）
//   - 継承率 = inherit.baseProb + 同じポジションなら samePositionAdd + 高卒で入団していれば highSchoolDraftedAdd
//     （高卒で入団＝入団したドラフト〔route〕が高校。高校で指名を拒否してあとで入団した選手は高卒扱いにしない）
//   - 当たったら、候補から等確率で1つ（チームメイトの特殊能力の並び順の中から pick）
//   - 自分が持てる数の上限（abilities.maxCount）に届いていたら abilityMissed（reason: 'full'）。その場合は受け継いだことに
//     ならない（inherited は null のまま）。M16（Q4、D-186）：上限なし（null）では起きない
//   乱数を引く順番：チームメイトの並び順に、当たりの判定（float 1つ）→（当たれば）どれか（float 1つ）
//
// チームメイト選択を選びやすくする（M13、W1。T-1302、D-121）：乱数を引かず state に触らない表示・おすすめの補助
//   sortFor（view.sortTeammates）：相性のあとのボーナス → 評価 → 新しい順 → 元の並び（「同じ」は差 1e-9 未満）
//   filterList・filterMatch（view.teammateFilters・teammateFilterMatch）：config.teammates.filters の6区分
//   recommend（engine.recommendTeammates）：0〜max 人のすべての組み合わせから、合計（上限で切る。M16：上限なしなら切らない）→ 継承の数の和
//     （各人 min(受け継げる候補の数, inherit.maxPerTeammate) の和。2026-12-09 の PO 判断：実際の効き目に合わせる）
//     → 評価の和 → sortFor の並びの番号の列の辞書順 で1つ選ぶ。
//     M14（X1、D-153 (3)）：結果を変えずに速くした（配列を作らずに数える。100人で約16万通り）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  function actionError(message) {
    const err = new Error(message);
    err.code = 'BAD_ACTION';
    return err;
  }

  function isFiniteNumber(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  // 総合（stats から計算する。保存データに overall がなければこちら）
  function overallOf(saved) {
    if (isFiniteNumber(saved.overall)) return saved.overall;
    return core.draft.overall(saved.stats);
  }

  // ランク（切り捨てた値で決める。D-022）。どのランクの min にも届かなければ最下位
  function rankOf(value, config) {
    const ranks = cfg(config).stats.ranks;
    const v = Math.floor(value);
    for (const r of ranks) {
      if (v >= r.min) return r.rank;
    }
    return ranks[ranks.length - 1].rank;
  }

  // 伸びしろ補正（評価に使う値）。接待・超接待の選手は 0（D-006、D-024）
  function potentialAdjustOf(saved, config) {
    const C = cfg(config);
    if (!C.teammates.potentialAdjustModes.includes(saved.mode)) return 0;
    return isFiniteNumber(saved.potentialAdjust) ? saved.potentialAdjust : 0;
  }

  // 1人あたりの成長ボーナス（ランクの値 + 頼れる先輩）
  function bonusOfRank(rank, abilities, config) {
    const C = cfg(config);
    const base = C.teammates.bonusByRank[rank];
    if (!isFiniteNumber(base)) throw new Error('成長ボーナスのないランクです: ' + rank);
    return base + core.abilities.teammateBonusAdd(abilities, C);
  }

  // docs/api.md 9節 teammateEval。saved は SavedPlayer（11節）
  function evalOf(saved, config) {
    const C = cfg(config);
    if (!saved || typeof saved !== 'object') throw new Error('チームメイトの保存データがありません');
    const overall = overallOf(saved);
    const potentialAdjust = potentialAdjustOf(saved, C);
    const score = overall + potentialAdjust;
    const rank = rankOf(score, C);
    const bonus = bonusOfRank(rank, saved.abilities, C);
    return { overall, potentialAdjust, score, rank, bonus };
  }

  // 成長ボーナスの合計の上限（M16、D-184 (1)。docs/api.md 20.1）：teammates.bonusCap が数ならその値、null（上限なし）なら Infinity
  function bonusLimit(config) {
    const cap = cfg(config).teammates.bonusCap;
    return cap === null || cap === undefined ? Infinity : cap;
  }

  // 成長ボーナスの合計を収める（M16、D-184 (1)。docs/api.md 20.1 core.teammates.clampBonus）：
  // bonusCap が数なら min(bonusCap, max(0, b))、null なら max(0, b)。b が数でなければ0とみなす
  function clampBonus(b, config) {
    const v = Math.max(0, b || 0);
    const cap = bonusLimit(config);
    return v < cap ? v : cap;
  }

  // 成長ボーナスの合計の理論上いちばん大きい値（M16、D-184 (4)。docs/api.md 20.1 Dopa.engine.teammateBonusMax）：
  // (ランクのボーナスの最大 + 頼れる先輩) × 相性の倍率の最大 × 人数の上限。小数のゆれは 1e-6 で丸める。
  // bonusCap は読まない（上限なしの合計の目安。UI のメーターの満タン）
  function teammateBonusMax(config) {
    const C = cfg(config);
    const T = C.teammates;
    const rank = Math.max.apply(null, Object.keys(T.bonusByRank).map((k) => T.bonusByRank[k]));
    const mult = Math.max.apply(null, Object.keys(T.positionMatch).map((k) => T.positionMatch[k].mult));
    const raw = (rank + C.abilities.rare.reliableSenior.teammateBonusAdd) * mult * T.maxCount;
    return Math.round(raw * ROUND) / ROUND;
  }

  // 成長ボーナスの合計として受け付ける範囲の上限（M16、D-184。tools/sim.mjs の --big-bonus の検査）：
  // bonusCap が数ならその値、null なら teammateBonusMax
  function bonusRangeMax(config) {
    const cap = bonusLimit(config);
    return cap === Infinity ? teammateBonusMax(config) : cap;
  }

  // 上限をかけた合計（D-020）。bonuses は1人あたりのボーナスの配列。M16：上限なしなら max(0, 和)
  function capTotal(bonuses, config) {
    const sum = bonuses.reduce((a, b) => a + b, 0);
    return clampBonus(sum, config);
  }

  // docs/api.md 9節 teammateBonusTotal（相性をかけない合計。M7 までの値。互換のために残す）。
  // savedPlayers は SavedPlayer の配列（重複の検査はしない）
  function bonusTotal(savedPlayers, config) {
    const C = cfg(config);
    return capTotal((savedPlayers || []).map((s) => evalOf(s, C).bonus), C);
  }

  // 自分（Player。kind と position を読む）が読めなければ例外（docs/api.md 9節 teammateMatch）
  function checkSelf(player) {
    if (!player || typeof player !== 'object' || typeof player.kind !== 'string' || typeof player.position !== 'string') {
      throw new Error('相性を決める自分の選手（kind・position）がありません');
    }
  }

  // 相性の種類（'same' | 'otherField' | 'cross'）。other は SavedPlayer か TeammateEntry（kind と position を読む）
  function matchType(player, other) {
    checkSelf(player);
    if (!other || typeof other !== 'object') throw new Error('チームメイトの保存データがありません');
    if (player.position === other.position) return 'same';
    if (player.kind === other.kind) return 'otherField';
    return 'cross';
  }

  // docs/api.md 9節 teammateMatch（M8、D-068）。戻り値 TeammateMatch { type, mult, baseBonus, bonus }
  function matchOf(player, saved, config) {
    const C = cfg(config);
    const type = matchType(player, saved);
    const row = C.teammates.positionMatch[type];
    if (!row || !isFiniteNumber(row.mult)) throw new Error('相性の倍率がありません: ' + type);
    const baseBonus = evalOf(saved, C).bonus;
    return { type, mult: row.mult, baseBonus, bonus: baseBonus * row.mult };
  }

  // docs/api.md 9節 teammateBonusTotalFor（M8）。相性をかけたあとの和に上限。重複の検査はしない（拒むのは step）
  function bonusTotalFor(player, savedPlayers, config) {
    const C = cfg(config);
    checkSelf(player);
    return capTotal((savedPlayers || []).map((s) => matchOf(player, s, C).bonus), C);
  }

  // そのチームメイトが高卒で入団したか（継承率の上乗せ）。route は入団したドラフトの種類なので、
  // 高校で指名を拒否して大学・社会人で入団した選手は当たらない（経歴の高校の draft.drafted は見ない）
  function isHighSchoolDrafted(saved) {
    return saved.drafted === true && saved.route === 'high';
  }

  // SavedPlayer → TeammateEntry（docs/api.md 4節）。player は自分（相性 match を決める。M8）
  function toEntry(saved, player, config) {
    const C = cfg(config);
    return {
      id: saved.id,
      name: saved.name,
      kind: saved.kind,
      position: saved.position,
      abilities: (saved.abilities || []).slice(),
      highSchoolDrafted: isHighSchoolDrafted(saved),
      eval: evalOf(saved, C),
      match: matchOf(player, saved, C),
      inherited: null,
    };
  }

  // チームメイトを決める（chooseTeammates の中身）。player は自分（state.player）。
  // 戻り値 { teammates: TeammateEntry[], bonusTotal, event: teammatesJoined }。
  // 人数が teammates.maxCount を超える、保存データとして読めない選手がいる、
  // または同じ id の選手が2人以上いる（M8、D-067）と BAD_ACTION
  function join(savedPlayers, player, config) {
    const C = cfg(config);
    checkSelf(player);
    if (!Array.isArray(savedPlayers)) throw actionError('チームメイトは配列で渡してください');
    if (savedPlayers.length > C.teammates.maxCount) {
      throw actionError('チームメイトは' + C.teammates.maxCount + '人までです');
    }
    // 保存データは normalizePlayer で正規の形にしてから写す（知らない特殊能力の識別子や余計な項目を持ち込まない。T-108）
    const normalized = savedPlayers.map((s) => {
      const n = core.save.normalizePlayer(s, C);
      if (!n) throw actionError('チームメイトの保存データの形が正しくありません');
      return n;
    });
    const seen = [];
    for (const n of normalized) {
      if (seen.includes(n.id)) throw actionError('同じ選手を2つ以上の枠に選ぶことはできません: ' + n.id);
      seen.push(n.id);
    }
    const teammates = normalized.map((n) => toEntry(n, player, C));
    const total = capTotal(teammates.map((t) => t.match.bonus), C);
    const event = {
      type: 'teammatesJoined',
      teammates: teammates.map((t) => ({
        id: t.id,
        name: t.name,
        evalRank: t.eval.rank,
        match: t.match.type,
        mult: t.match.mult,
        baseBonus: t.match.baseBonus,
        bonus: t.match.bonus,
      })),
      bonusTotal: total,
    };
    return { teammates, bonusTotal: total, event };
  }

  // 継承率（player は自分の Player、entry は TeammateEntry）
  function inheritProb(player, entry, config) {
    const I = cfg(config).teammates.inherit;
    let p = I.baseProb;
    if (player.position === entry.position) p += I.samePositionAdd;
    if (entry.highSchoolDrafted) p += I.highSchoolDraftedAdd;
    return Math.min(1, p);
  }

  // 受け継げる候補（チームメイトの特殊能力の並び順）
  function inheritCandidates(player, entry, config) {
    const C = cfg(config);
    const A = core.abilities;
    const ownStats = C.player.stats[player.kind] || [];
    const out = [];
    for (const id of entry.abilities || []) {
      const kind = A.kindOf(id, C);
      if (kind === null || kind === 'minus') continue;
      if (kind === 'talent' && !ownStats.includes(A.talentStat(id))) continue;
      if (A.has(player.abilities, id) || out.includes(id)) continue;
      out.push(id);
    }
    return out;
  }

  // このプレイでまだ受け継げるか（1人から受け継ぐのは inherit.maxPerTeammate つまで）
  function canStillInherit(entry, config) {
    const max = cfg(config).teammates.inherit.maxPerTeammate;
    const count = entry.inherited === null || entry.inherited === undefined ? 0 : 1;
    return count < max;
  }

  // 節目の継承。
  // input：{ player, teammates（TeammateEntry[]）, stage, year }
  // 戻り値 { player, teammates, events, rng }：events は abilityGained（source: 'inherit'、from 付き）/ abilityMissed。
  //   受け継いだチームメイトは inherited にその識別子が入る（入力は書き換えない）
  function rollInherit(input, rng, config) {
    const C = cfg(config);
    const A = core.abilities;
    const r = core.rng.stream(rng);
    let player = input.player;
    const teammates = [];
    const events = [];
    for (const entry of input.teammates || []) {
      let next = entry;
      const candidates = canStillInherit(entry, C) ? inheritCandidates(player, entry, C) : [];
      if (candidates.length > 0 && r.chance(inheritProb(player, entry, C))) {
        const id = r.pick(candidates);
        const from = { id: entry.id, name: entry.name };
        const ability = A.makeEntry(id, 'inherit', input.stage, input.year, from, C);
        const added = A.add(player.abilities, ability, C);
        if (added.result === 'added') {
          player = Object.assign({}, player, { abilities: added.abilities });
          next = Object.assign({}, entry, { inherited: id });
          const copy = Object.assign({}, ability, { from: Object.assign({}, ability.from) });
          events.push({ type: 'abilityGained', ability: copy, source: 'inherit', from: Object.assign({}, from) });
        } else {
          events.push({ type: 'abilityMissed', abilityId: id, source: 'inherit', reason: 'full' });
        }
      }
      teammates.push(next);
    }
    return { player, teammates, events, rng: r.state() };
  }

  // milestone.run の input.inherit に入れる関数を作る（docs/api.md 7節 年の終わり 1-3）。
  // 戻り値の関数 (player, rng, config) → { player, teammates, events, rng }。
  // milestone.run は teammates をそのまま戻り値に入れる
  function inheritHook(teammates, stage, year) {
    return function (player, rng, config) {
      return rollInherit({ player, teammates, stage, year }, rng, config);
    };
  }

  // ---------------------------------------------------------------------------
  // チームメイト選択を選びやすくする（M13、W1。T-1302、D-121。docs/api.md 9節 recommendTeammates、
  // 10節 sortTeammates・teammateFilters・teammateFilterMatch）。どれも乱数を引かず、state にも触らない
  // （sim の出力は変わらない。D-115）
  // ---------------------------------------------------------------------------

  // 「同じ値」とみなす差（D-121。ゲームの数値ではなく、小数の誤差を吸収するための幅）
  const TIE_EPS = 1e-9;
  // teammateBonusMax の丸めの桁（M16。小数のゆれを消すための幅で、ゲームの数値ではない）
  const ROUND = 1e6;

  // a と b の大きい順の比較（差が TIE_EPS 未満なら同じ＝0）。大きいほうが前（負の値）
  function descByValue(a, b) {
    const d = b - a;
    if (Math.abs(d) < TIE_EPS) return 0;
    return d;
  }

  function createdAtOf(saved) {
    return isFiniteNumber(saved.createdAt) ? saved.createdAt : -Infinity;
  }

  // docs/api.md 10節 sortTeammates（view.sortTeammates）：相性のあとのボーナスの大きい順 → 評価（score）の
  // 高い順 → 新しい順（createdAt の大きい順）→ 元の並び。入力の配列は書き換えない
  function sortFor(player, players, config) {
    const C = cfg(config);
    checkSelf(player);
    const list = (players || []).map((p, i) => {
      const match = matchOf(player, p, C);
      return { p, i, bonus: match.bonus, score: evalOf(p, C).score, createdAt: createdAtOf(p) };
    });
    list.sort((a, b) => {
      const byBonus = descByValue(a.bonus, b.bonus);
      if (byBonus !== 0) return byBonus;
      const byScore = descByValue(a.score, b.score);
      if (byScore !== 0) return byScore;
      // createdAt のない選手（-Infinity）はいちばん古い扱い。どちらもなければ同じ
      if (a.createdAt !== b.createdAt) {
        const byNew = descByValue(a.createdAt, b.createdAt);
        if (byNew !== 0) return byNew;
      }
      return a.i - b.i;
    });
    return list.map((x) => x.p);
  }

  // docs/api.md 10節 teammateFilters：絞り込みのボタンの並び [{ id, label }]
  function filterList(config) {
    return cfg(config).teammates.filters.map((f) => ({ id: f.id, label: f.label }));
  }

  // docs/api.md 10節 teammateFilterMatch：その選手が絞り込み filterId に入るか。
  // all（と知らない区分）は常に true、same は相性の type が 'same'、ほかは区分の positions に守備位置があるか
  function filterMatch(player, saved, filterId, config) {
    const C = cfg(config);
    const row = C.teammates.filters.find((f) => f.id === filterId) || null;
    if (!row || row.id === 'all') return true;
    if (row.id === 'same') return matchType(player, saved) === 'same';
    if (!Array.isArray(row.positions)) return true;
    if (!saved || typeof saved !== 'object') return false;
    return row.positions.includes(saved.position);
  }

  // 受け継げる特殊能力の数（inheritCandidates と同じ決まり。自分の abilities がなければ何も持っていない扱い）
  function inheritCountOf(player, saved, config) {
    const self = Array.isArray(player.abilities) ? player : Object.assign({}, player, { abilities: [] });
    const entry = { abilities: Array.isArray(saved.abilities) ? saved.abilities : [] };
    return inheritCandidates(self, entry, config).length;
  }

  // おすすめで数える継承の数（1人あたり）：受け継げる候補の数を teammates.inherit.maxPerTeammate で切った値。
  // 実際の継承は1人から maxPerTeammate つまでなので、候補をそれより多く持っていても効き目は上限まで
  function inheritEffectOf(player, saved, config) {
    const max = cfg(config).teammates.inherit.maxPerTeammate;
    return Math.max(0, Math.min(inheritCountOf(player, saved, config), max));
  }

  // docs/api.md 9節 recommendTeammates（engine.recommendTeammates）。戻り値 RecommendResult
  // { ids（sortFor の並び）, total（上限のあと）, inheritCount（各人の inheritEffectOf の和）, evalSum }。
  // max は省くと teammates.maxCount。0〜maxCount に収める（小数は切り捨て）。3番目の引数が object なら config として読む
  function recommend(player, savedPlayers, max, config) {
    if (max !== null && typeof max === 'object' && !Array.isArray(max) && config === undefined) {
      config = max;
      max = undefined;
    }
    const C = cfg(config);
    checkSelf(player);
    const limit = C.teammates.maxCount;
    const count = isFiniteNumber(max) ? Math.max(0, Math.min(limit, Math.floor(max))) : limit;
    // object でない要素は無視し、同じ id は最初の1人だけ
    const seen = new Set();
    const pool = [];
    for (const s of Array.isArray(savedPlayers) ? savedPlayers : []) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      pool.push(s);
    }
    const sorted = sortFor(player, pool, C);
    const info = sorted.map((s) => ({
      id: s.id,
      bonus: matchOf(player, s, C).bonus,
      inherit: inheritEffectOf(player, s, C),
      score: evalOf(s, C).score,
    }));
    // M14（X1、D-153 (3)）：100人で重くならないよう、配列を作らずに数える。調べる組み合わせとその順番
    // （0人 → 番号の小さい順の深さ優先：[0]、[0,1]、[0,1,2]、…）、足し算の順番（並びの順に左から足す）、
    // 比べ方（D-121 の4段：合計 → 継承の数 → 評価の和 → 並びの番号の列の辞書順）は M13 の全部を調べる実装と同じなので、結果は同じ（tests/engine/m14-t1401.test.js で
    // 全部を調べる実装と照らし合わせる）。部分の和は左から足した途中の値なので、M13 の reduce と同じ小数になる
    const n = info.length;
    const bonusOf = info.map((x) => x.bonus);
    const inheritOf = info.map((x) => x.inherit);
    const scoreOf = info.map((x) => x.score);
    // M16（D-184・D-188 (1)）：上限なし（bonusCap が null）なら Infinity で、下の比べは max(0, 和) と同じになる
    const cap = bonusLimit(C);
    const idx = new Array(count);
    let best = { idx: [], total: capTotal([], C), inheritCount: 0, evalSum: 0 };
    // 番号の列の辞書順で、いまの組み合わせ idx[0..len−1] が best.idx より前か（短いほうが前の一部なら短いほうが前）
    const beforeBest = (len) => {
      const b = best.idx;
      const m = Math.min(len, b.length);
      for (let j = 0; j < m; j++) if (idx[j] !== b[j]) return idx[j] < b[j];
      return len < b.length;
    };
    const walk = (start, depth, bonusSum, inheritSum, evalSum) => {
      for (let k = start; k < n; k++) {
        idx[depth] = k;
        const bs = bonusSum + bonusOf[k];
        const is = inheritSum + inheritOf[k];
        const es = evalSum + scoreOf[k];
        // capTotal と同じ min(cap, max(0, 和))（cap が Infinity なら max(0, 和)）。数は有限なので比べるだけで同じ値になる（Math を引かないのは、
        // vm で読み込んだとき〔tools/sim.mjs・テスト〕に大域の名前を引くのが遅いため）
        const total = bs > 0 ? (bs < cap ? bs : cap) : 0;
        // いまの組み合わせが best より良いか（D-121 の4段。合計と評価の和は差 TIE_EPS 未満を同じとみなす。
        // descByValue と同じ：差 d が −TIE_EPS < d < TIE_EPS なら同じ、d < 0 なら いまのほうが大きい）
        let better;
        const dTotal = best.total - total;
        if (dTotal >= TIE_EPS || dTotal <= -TIE_EPS) better = dTotal < 0;
        else if (is !== best.inheritCount) better = is > best.inheritCount;
        else {
          const dEval = best.evalSum - es;
          better = dEval >= TIE_EPS || dEval <= -TIE_EPS ? dEval < 0 : beforeBest(depth + 1);
        }
        if (better) best = { idx: idx.slice(0, depth + 1), total, inheritCount: is, evalSum: es };
        if (depth + 1 < count) walk(k + 1, depth + 1, bs, is, es);
      }
    };
    if (count > 0) walk(0, 0, 0, 0, 0);
    return {
      ids: best.idx.map((k) => info[k].id),
      total: best.total,
      inheritCount: best.inheritCount,
      evalSum: best.evalSum,
    };
  }

  core.teammates = {
    sortFor,
    filterList,
    filterMatch,
    inheritCountOf,
    inheritEffectOf,
    recommend,
    rankOf,
    potentialAdjustOf,
    evalOf,
    bonusTotal,
    capTotal,
    bonusLimit, // M16（D-184）
    clampBonus, // M16（D-184・D-188 (1)）
    teammateBonusMax, // M16（D-184 (4)）
    bonusRangeMax, // M16（tools/sim.mjs の --big-bonus）
    matchType,
    matchOf,
    bonusTotalFor,
    isHighSchoolDrafted,
    toEntry,
    join,
    inheritProb,
    inheritCandidates,
    rollInherit,
    inheritHook,
  };
})(globalThis.Dopa);
