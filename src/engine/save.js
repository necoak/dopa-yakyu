// 保存データ（T-107）：Store と SavedPlayer（dopadama.v1）。Dopa.core.save
//
// 企画書：実装方針とMVPスコープ ＞ 技術方針、保存する選手データ / 未決事項（保存できる選手の上限）
// docs/api.md 11節（Store、SavedPlayer、Dopa.save の関数、伸びしろ補正）、9節（toSavedPlayer）
// 決定：D-001（社会人でも指名されなかった選手も保存する。補正 −5）、D-006・D-024（接待・超接待は補正0）、
//   D-008（200人まで。超えても足し、削除を促すのは UI）
//
// - localStorage には触らない（読み書きは UI の T-302。ここは文字列と Store の変換と、Store の操作だけ）
// - すべて純粋な関数。引数の Store・選手を書き換えず、新しいものを返す
// - parse は例外を外に出さない。読めないときは空の Store と ok: false、error に理由を返す
//     error：'empty'（null・空文字）/ 'json'（壊れた JSON）/ 'shape'（Store の形でない）/ 'version'（知らない版）
//   Store として読めたら ok: true。形の正しくない選手と、同じ id の2人目以降は捨て、その人数を dropped に入れる
//   選手の中の知らない特殊能力の識別子は捨てる（選手は残す）
// - 公開名 Dopa.save は public.js でつなぐ（T-108。emptyStore・parse・serialize・addPlayer・removePlayer・findPlayer）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  const has = (obj, key) => obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;
  const isIntIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  // 能力・総合の範囲（config.stats.min〜max。T-308）
  const isStatValue = (v, C) => isFiniteNumber(v) && v >= C.stats.min && v <= C.stats.max;

  // 小数第 statDecimals 位に丸める
  function round(v, config) {
    const f = Math.pow(10, cfg(config).save.statDecimals);
    return Math.round(v * f) / f;
  }

  function emptyStore(config) {
    return { v: cfg(config).save.storeVersion, players: [] };
  }

  // ---------------------------------------------------------------------------
  // 形の確かめ（読めたら正規の形の新しいオブジェクト、読めなければ null）
  // ---------------------------------------------------------------------------

  // 指名順位：1〜6（draft.rankTiers の順位）、'development'、null
  function normalizeRank(v, C) {
    if (v === null || v === core.draft.DEVELOPMENT) return v;
    return C.draft.rankTiers.some((t) => t.rank === v) ? v : undefined;
  }

  function normalizeStageDraft(d, C) {
    if (d === null) return null;
    if (!isObject(d)) return undefined;
    if (!has(C.draft.lines, d.kind)) return undefined;
    if (!isFiniteNumber(d.scout) || !isFiniteNumber(d.line) || typeof d.drafted !== 'boolean') return undefined;
    const rank = normalizeRank(d.rank, C);
    if (rank === undefined) return undefined;
    return { kind: d.kind, scout: d.scout, line: d.line, drafted: d.drafted, rank };
  }

  function normalizeCareerEntry(e, C) {
    if (!isObject(e) || !has(C.timeline.stages, e.stage)) return null;
    if (!isObject(e.school) || !has(C.schools.types, e.school.type) || typeof e.school.name !== 'string') return null;
    const spins = C.timeline.stages[e.stage].spins;
    const topTier = C.tournament.tiers.length - 1;
    if (!(e.regularYear === null || isIntIn(e.regularYear, 1, spins))) return null;
    if (!Array.isArray(e.tiers) || e.tiers.length > spins || !e.tiers.every((t) => t === null || isIntIn(t, 0, topTier))) return null;
    if (!isIntIn(e.bestTier, -1, topTier)) return null;
    const draft = normalizeStageDraft(e.draft === undefined ? null : e.draft, C);
    if (draft === undefined) return null;
    return {
      stage: e.stage,
      school: { type: e.school.type, name: e.school.name },
      regularYear: e.regularYear,
      tiers: e.tiers.slice(),
      bestTier: e.bestTier,
      draft,
    };
  }

  function normalizeTeammateLink(t) {
    if (!isObject(t) || !isNonEmptyString(t.id) || typeof t.name !== 'string' || typeof t.evalRank !== 'string') return null;
    if (!(t.inherited === null || typeof t.inherited === 'string')) return null;
    return { id: t.id, name: t.name, evalRank: t.evalRank, inherited: t.inherited };
  }

  function normalizeStats(stats, kind, C) {
    if (!isObject(stats)) return null;
    const keys = C.player.stats[kind];
    if (Object.keys(stats).length !== keys.length) return null;
    const out = {};
    for (const k of keys) {
      if (!isStatValue(stats[k], C)) return null;
      out[k] = stats[k];
    }
    return out;
  }

  // 知っている特殊能力の識別子だけを残す（重ねない、得た順のまま）
  function normalizeAbilities(list, C) {
    if (!Array.isArray(list)) return null;
    const out = [];
    for (const id of list) {
      if (typeof id !== 'string' || core.abilities.kindOf(id, C) === null || out.includes(id)) continue;
      out.push(id);
    }
    return out;
  }

  // 名前として保存できる文字列か（選手作成と同じ決まりで、整えたあとの形のまま）
  function isValidName(name, C) {
    if (typeof name !== 'string') return false;
    const v = core.player.validateName(name, C);
    return v.ok && v.name === name;
  }

  // SavedPlayer として読めれば、正規の形の新しいオブジェクト。読めなければ null。
  // 範囲の検査（T-308）：能力と総合は config.stats.min〜max、名前は validateName を通る（空でなく
  // nameMaxLength 文字以内、制御文字なし、前後に空白なし）、配列の長さは 経歴 ≤ 段階の数、
  // 各段階の tiers ≤ その段階のスピン数、特殊能力 ≤ abilities.maxCount、チームメイト ≤ teammates.maxCount
  function normalizePlayer(p, config) {
    const C = cfg(config);
    if (!isObject(p) || p.v !== C.save.playerVersion) return null;
    if (!isNonEmptyString(p.id) || !p.id.startsWith(C.player.id.prefix) || !isValidName(p.name, C)) return null;
    if (!has(C.player.stats, p.kind)) return null;
    const pos = has(C.player.positions, p.position) ? C.player.positions[p.position] : null;
    if (!pos || pos.kind !== p.kind) return null;
    if (p.kind === 'pitcher' ? !(p.pitcherStyle === null || has(C.player.pitcherStyles, p.pitcherStyle)) : p.pitcherStyle !== null) return null;
    if (!isFiniteNumber(p.createdAt)) return null;
    const stats = normalizeStats(p.stats, p.kind, C);
    if (!stats || !isStatValue(p.overall, C)) return null;
    if (Array.isArray(p.abilities) && p.abilities.length > C.abilities.maxCount) return null;
    const abilities = normalizeAbilities(p.abilities, C);
    if (!abilities) return null;
    if (!has(C.growthTypes, p.growthType) || typeof p.genius !== 'boolean') return null;
    if (!Array.isArray(p.career) || p.career.length > Object.keys(C.timeline.stages).length) return null;
    const career = p.career.map((e) => normalizeCareerEntry(e, C));
    if (career.some((e) => e === null)) return null;
    if (!has(C.modes, p.mode) || !has(C.draft.lines, p.route) || typeof p.drafted !== 'boolean') return null;
    const draftRank = normalizeRank(p.draftRank, C);
    if (draftRank === undefined || (!p.drafted && draftRank !== null) || (p.drafted && draftRank === null)) return null;
    if (!(p.team === null || typeof p.team === 'string')) return null;
    if (!isFiniteNumber(p.draftAge) || !isFiniteNumber(p.potentialAdjust)) return null;
    if (!Array.isArray(p.teammates) || p.teammates.length > C.teammates.maxCount) return null;
    const teammates = p.teammates.map(normalizeTeammateLink);
    if (teammates.some((t) => t === null)) return null;
    return {
      v: p.v,
      id: p.id,
      name: p.name,
      kind: p.kind,
      position: p.position,
      pitcherStyle: p.pitcherStyle,
      createdAt: p.createdAt,
      stats,
      overall: p.overall,
      abilities,
      growthType: p.growthType,
      genius: p.genius,
      career,
      mode: p.mode,
      route: p.route,
      drafted: p.drafted,
      draftRank,
      team: p.team,
      draftAge: p.draftAge,
      potentialAdjust: p.potentialAdjust,
      teammates,
    };
  }

  function isValidPlayer(p, config) {
    return normalizePlayer(p, config) !== null;
  }

  // ---------------------------------------------------------------------------
  // 文字列との変換
  // ---------------------------------------------------------------------------

  function failed(error, C) {
    return { store: emptyStore(C), ok: false, error, dropped: 0 };
  }

  // docs/api.md 11節 parse。戻り値 { store, ok, error, dropped }
  function parse(text, config) {
    const C = cfg(config);
    try {
      if (text === null || text === undefined || text === '') return failed('empty', C);
      if (typeof text !== 'string') return failed('shape', C);
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        return failed('json', C);
      }
      if (!isObject(data)) return failed('shape', C);
      if (data.v !== C.save.storeVersion) return failed('version', C);
      if (!Array.isArray(data.players)) return failed('shape', C);
      const players = [];
      const seen = new Set();
      let dropped = 0;
      for (const raw of data.players) {
        const p = normalizePlayer(raw, C);
        if (!p || seen.has(p.id)) {
          dropped++;
          continue;
        }
        seen.add(p.id);
        players.push(p);
      }
      return { store: { v: C.save.storeVersion, players }, ok: true, error: null, dropped };
    } catch (e) {
      // 想定していない形（getter で例外を投げるオブジェクトなど）でも外に出さない
      return failed('shape', C);
    }
  }

  // docs/api.md 11節 serialize
  function serialize(store) {
    return JSON.stringify(store);
  }

  // ---------------------------------------------------------------------------
  // Store の操作
  // ---------------------------------------------------------------------------

  function playersOf(store) {
    return store && Array.isArray(store.players) ? store.players : [];
  }

  // docs/api.md 11節 addPlayer。末尾に足す。同じ id があればその場所で置き換える（並びは変えない）。
  // 戻り値 { store, overLimit, excess }。上限（save.maxPlayers）を超えても足す（D-008）。
  // 形の正しくない選手は足さずにエラー（code: 'BAD_PLAYER'）
  function addPlayer(store, player, config) {
    const C = cfg(config);
    const p = normalizePlayer(player, C);
    if (!p) {
      const err = new Error('保存する選手の形が正しくありません');
      err.code = 'BAD_PLAYER';
      throw err;
    }
    const list = playersOf(store);
    const at = list.findIndex((x) => x.id === p.id);
    const players = at >= 0 ? list.map((x, i) => (i === at ? p : x)) : list.concat([p]);
    const excess = Math.max(0, players.length - C.save.maxPlayers);
    return { store: { v: C.save.storeVersion, players }, overLimit: excess > 0, excess };
  }

  // docs/api.md 11節 removePlayer
  function removePlayer(store, id, config) {
    const C = cfg(config);
    return { v: C.save.storeVersion, players: playersOf(store).filter((x) => x.id !== id) };
  }

  // docs/api.md 11節 findPlayer
  function findPlayer(store, id) {
    return playersOf(store).find((x) => x.id === id) || null;
  }

  // ---------------------------------------------------------------------------
  // state → SavedPlayer（docs/api.md 9節 toSavedPlayer）
  // ---------------------------------------------------------------------------

  function stageDraftOf(d, C) {
    if (!d) return null;
    return { kind: d.kind, scout: round(d.scout.total, C), line: d.line, drafted: d.drafted, rank: d.rank };
  }

  function careerEntryOf(record, C) {
    const spins = C.timeline.stages[record.stage].spins;
    const tiers = [];
    for (let y = 1; y <= spins; y++) {
      const yr = (record.years || []).find((x) => x.year === y);
      tiers.push(yr && yr.tier !== undefined ? yr.tier : null);
    }
    return {
      stage: record.stage,
      school: { type: record.school.type, name: record.school.name },
      regularYear: record.regularYear === undefined ? null : record.regularYear,
      tiers,
      bestTier: record.bestTier,
      draft: stageDraftOf(record.draft, C),
    };
  }

  // 最後に受けたドラフト（DraftResult）。なければエラー
  function lastDraftOf(stages) {
    for (let i = stages.length - 1; i >= 0; i--) {
      if (stages[i].draft) return stages[i].draft;
    }
    throw new Error('ドラフトをまだ受けていません');
  }

  // 終わったプレイの state から SavedPlayer を作る。ドラフトを一度も受けていなければエラー
  function toSavedPlayer(state, config) {
    const C = cfg(config);
    if (!state || !state.player || !state.career || !Array.isArray(state.career.stages)) {
      throw new Error('保存できる状態ではありません');
    }
    const player = state.player;
    const last = lastDraftOf(state.career.stages);
    const stats = {};
    for (const k of C.player.stats[player.kind]) stats[k] = round(player.stats[k], C);
    const route = last.kind;
    const drafted = last.drafted === true;
    return {
      v: C.save.playerVersion,
      id: player.id,
      name: player.name,
      kind: player.kind,
      position: player.position,
      pitcherStyle: player.pitcherStyle === undefined ? null : player.pitcherStyle,
      createdAt: isFiniteNumber(state.createdAt) ? state.createdAt : 0,
      stats,
      overall: round(core.draft.overall(stats), C),
      abilities: player.abilities.map((a) => a.id),
      growthType: player.growthType,
      genius: player.genius === true,
      career: state.career.stages.map((r) => careerEntryOf(r, C)),
      mode: state.mode,
      route,
      drafted,
      draftRank: drafted ? last.rank : null,
      team: drafted && last.team ? last.team.name : null,
      draftAge: last.age,
      potentialAdjust: core.draft.potentialAdjust(route, drafted, state.mode, C),
      teammates: (state.teammates || []).map((t) => ({
        id: t.id,
        name: t.name,
        evalRank: t.eval.rank,
        inherited: t.inherited === undefined ? null : t.inherited,
      })),
    };
  }

  core.save = {
    emptyStore,
    normalizePlayer,
    isValidPlayer,
    parse,
    serialize,
    addPlayer,
    removePlayer,
    findPlayer,
    toSavedPlayer,
    round,
  };
})(globalThis.Dopa);
