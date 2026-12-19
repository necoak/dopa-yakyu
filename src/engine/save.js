// 保存データ（T-107）：Store と SavedPlayer（dopadama.v1）。Dopa.core.save
//
// 企画書：実装方針とMVPスコープ ＞ 技術方針、保存する選手データ / 未決事項（保存できる選手の上限）
// docs/api.md 11節（Store、SavedPlayer、Dopa.save の関数、伸びしろ補正）、9節（toSavedPlayer）
// 決定：D-006・D-024（接待・超接待は補正0）、D-053（保存するのは入団した選手だけ。補正 −5 はない）、
//   D-055（育成はない）、D-057（球団はない）、D-058（20人まで。超えても足し、削除を促すのは UI）、
//   D-153（M14 の X1・X2：100人まで。上限で止めるのは UI。isFull・replacePlayer）、
//   D-151 (7)（M14 の X5：100を超える能力か総合がある選手は SavedPlayer.v を 2 にする。下の説明）
//
// SavedPlayer の版（M14、X5。docs/api.md 18.6）：形（キー）は同じで、能力・総合の範囲だけが違う。
//   v: 1（save.playerVersion）            … 能力・総合 stats.min〜stats.max（0〜100）
//   v: 2（save.breakthroughPlayerVersion）… 能力・総合 stats.min〜breakthrough.cap（0〜120）
//   toSavedPlayer は、丸めたあとの能力か総合が stats.max を超える選手だけ v: 2 で書く（ほかは v: 1。前の版のアプリでも読める）。
//   parse・addPlayer・replacePlayer は両方を読み、版ごとの範囲で検査する（v: 1 で100を超える選手は形が正しくないとして捨てる）。
//   Store の版（storeVersion、1）は変えない
//
// 古い保存データの読み替え（M6。parse だけが行う。addPlayer と chooseTeammates は読み替えずに検査する）：
//   M5 までの選手は版（v: 1）を変えずに次のように読む
//   - 指名されなかった選手（drafted: false）は捨てる（dropped に数える）
//   - 育成（draftRank・経歴の draft.rank が 'development'）は最も下の順位（6位）として読む
//   - 球団（team）は読まない（読んだ選手からキーを除く）
//   - 経歴の draft.decision がなければ、指名された段階は 'join'、指名されなかった段階は 'continue'
//
// M9（D-074・D-075・D-078）：形と版（v: 1）は変えず、経歴の各段階に任意の項目 roles（年ごとの立場）と drafts（その段階の
//   ドラフトの全部）、draft に year・age を足す。読むとき（parse・addPlayer とも）：
//   - roles があれば tiers と同じ長さで、各値が立場の識別子か null。drafts があれば配列で、長さはその段階の draftYears の数以内
//   - 古いデータ（M8 まで。roles・drafts がない）には parse で項目を足さない（PO の決定 2026-12-06。parse → serialize で
//     元の文字列と同じ）。読む側は careerRoles（なければ null）・careerDrafts（なければ [draft] か []）で解釈する
//   - draft の year・age がなければそのまま（足さない）
//   戦力外の判定の記録は保存しない（戦力外の選手は保存されず、保存される選手の判定はすべて残留のため）
//
// - localStorage には触らない（読み書きは UI の T-302。ここは文字列と Store の変換と、Store の操作だけ）
// - すべて純粋な関数。引数の Store・選手を書き換えず、新しいものを返す
// - parse は例外を外に出さない。読めないときは空の Store と ok: false、error に理由を返す
//     error：'empty'（null・空文字）/ 'json'（壊れた JSON）/ 'shape'（Store の形でない）/ 'version'（知らない版）
//   Store として読めたら ok: true。形の正しくない選手と、同じ id の2人目以降は捨て、その人数を dropped に入れる
//   選手の中の知らない特殊能力の識別子は捨てる（選手は残す）
// - 公開名 Dopa.save は public.js でつなぐ（T-108。emptyStore・parse・serialize・addPlayer・removePlayer・findPlayer）
// - M10（T-1001、D-095）：前回の設定（LastSetup。キー dopadama.v1.last）の lastSetupOf・parseLastSetup・
//   serializeLastSetup・lastTeammates（下の節）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  // M5 までの保存データの育成指名の順位（M6 で廃止。D-055）。parse で最も下の順位として読む
  const LEGACY_DEVELOPMENT = 'development';

  function cfg(config) {
    return config || Dopa.config;
  }

  const has = (obj, key) => obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;
  const isIntIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  // 能力・総合の範囲（config.stats.min〜max。T-308）。M14（X5）：max は版ごと（statMaxOfVersion）
  const isStatValue = (v, C, max) => isFiniteNumber(v) && v >= C.stats.min && v <= (max === undefined ? C.stats.max : max);

  // SavedPlayer の版ごとの能力・総合の上限（M14、X5）。知らない版は null
  function statMaxOfVersion(v, C) {
    if (v === C.save.playerVersion) return C.stats.max;
    if (v === C.save.breakthroughPlayerVersion) return C.breakthrough.cap;
    return null;
  }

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

  // 指名順位：1〜6（draft.rankTiers の順位）か null。legacy なら 'development' を最も下の順位として読む
  function normalizeRank(v, C, legacy) {
    if (v === null) return null;
    const ranks = core.draft.ranks(C);
    if (legacy && v === LEGACY_DEVELOPMENT) return ranks[ranks.length - 1];
    return ranks.includes(v) ? v : undefined;
  }

  // 経歴の draft.decision（保存されるのは 'join'・'refuse'・'continue'。'retire' の選手は保存しない）。
  // 指名されたら join・refuse、指名されなかったら continue だけ
  function normalizeDecision(v, drafted, C, legacy) {
    const ch = C.draft.choices;
    if (legacy && v === undefined) return drafted ? ch.drafted[0] : ch.undrafted[1];
    if (drafted) return ch.drafted.includes(v) ? v : undefined;
    return v === ch.undrafted[1] ? v : undefined;
  }

  // spins はその段階の年数（year の範囲。M9）
  function normalizeStageDraft(d, C, legacy, spins) {
    if (d === null) return null;
    if (!isObject(d)) return undefined;
    if (!has(C.draft.lines, d.kind)) return undefined;
    if (!isFiniteNumber(d.scout) || !isFiniteNumber(d.line) || typeof d.drafted !== 'boolean') return undefined;
    // M9：year・age は任意（M8 までのデータにはない）。あれば year はその段階の学年、age は有限の数
    if (d.year !== undefined && !isIntIn(d.year, 1, spins)) return undefined;
    if (d.age !== undefined && !isFiniteNumber(d.age)) return undefined;
    const rank = normalizeRank(d.rank, C, legacy);
    if (rank === undefined || (d.drafted ? rank === null : rank !== null)) return undefined;
    const decision = normalizeDecision(d.decision, d.drafted, C, legacy);
    if (decision === undefined) return undefined;
    const out = { kind: d.kind };
    if (d.year !== undefined) out.year = d.year;
    if (d.age !== undefined) out.age = d.age;
    return Object.assign(out, { scout: d.scout, line: d.line, drafted: d.drafted, rank, decision });
  }

  // 年ごとの立場（M9、任意）。ない（undefined）・null なら null。あれば tiers と同じ長さで、各値が立場の識別子か null
  function normalizeRoles(roles, length, C) {
    if (roles === undefined || roles === null) return null;
    if (!Array.isArray(roles) || roles.length !== length) return undefined;
    if (!roles.every((r) => r === null || (typeof r === 'string' && has(C.schools.roles, r)))) return undefined;
    return roles.slice();
  }

  function normalizeCareerEntry(e, C, legacy) {
    if (!isObject(e) || !has(C.timeline.stages, e.stage)) return null;
    if (!isObject(e.school) || !has(C.schools.types, e.school.type) || typeof e.school.name !== 'string') return null;
    const st = C.timeline.stages[e.stage];
    const spins = st.spins;
    const topTier = C.tournament.tiers.length - 1;
    if (!(e.regularYear === null || isIntIn(e.regularYear, 1, spins))) return null;
    if (!Array.isArray(e.tiers) || e.tiers.length > spins || !e.tiers.every((t) => t === null || isIntIn(t, 0, topTier))) return null;
    if (!isIntIn(e.bestTier, -1, topTier)) return null;
    const roles = normalizeRoles(e.roles, e.tiers.length, C);
    if (roles === undefined) return null;
    const draft = normalizeStageDraft(e.draft === undefined ? null : e.draft, C, legacy, spins);
    if (draft === undefined) return null;
    let drafts;
    if (e.drafts !== undefined) {
      if (!Array.isArray(e.drafts) || e.drafts.length > st.draftYears.length) return null;
      drafts = e.drafts.map((d) => normalizeStageDraft(d, C, legacy, spins));
      if (drafts.some((d) => d === undefined || d === null)) return null;
    }
    // M9（PO の決定 2026-12-06）：roles・drafts がない古いデータ（M8 まで）には項目を足さない（parse → serialize で
    // 元の文字列と同じ）。読む側は careerRoles・careerDrafts で解釈する
    const out = {
      stage: e.stage,
      school: { type: e.school.type, name: e.school.name },
      regularYear: e.regularYear,
      tiers: e.tiers.slice(),
    };
    if (e.roles !== undefined) out.roles = roles;
    out.bestTier = e.bestTier;
    out.draft = draft;
    if (drafts !== undefined) out.drafts = drafts;
    return out;
  }

  // 経歴の1段階（保存データの career の要素、または StageRecord）の年ごとの立場（M9）。
  // roles があればその写し、ない（M8 までのデータ）・null なら null（立場はわからない。UI は立場を出さない）
  function careerRoles(entry) {
    if (!isObject(entry) || !Array.isArray(entry.roles)) return null;
    return entry.roles.slice();
  }

  // 経歴の1段階のドラフトの全部（M9、古い順）。drafts があればその写し、ない（M8 までのデータ）なら
  // draft があれば [draft]、なければ []
  function careerDrafts(entry) {
    if (!isObject(entry)) return [];
    if (Array.isArray(entry.drafts)) return entry.drafts.map((d) => Object.assign({}, d));
    return isObject(entry.draft) ? [Object.assign({}, entry.draft)] : [];
  }

  function normalizeTeammateLink(t) {
    if (!isObject(t) || !isNonEmptyString(t.id) || typeof t.name !== 'string' || typeof t.evalRank !== 'string') return null;
    if (!(t.inherited === null || typeof t.inherited === 'string')) return null;
    return { id: t.id, name: t.name, evalRank: t.evalRank, inherited: t.inherited };
  }

  function normalizeStats(stats, kind, C, max) {
    if (!isObject(stats)) return null;
    const keys = C.player.stats[kind];
    if (Object.keys(stats).length !== keys.length) return null;
    const out = {};
    for (const k of keys) {
      if (!isStatValue(stats[k], C, max)) return null;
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
  // opts.legacy が true なら M5 までの形を読み替える（parse だけ。上の説明）。
  // M6：入団した選手だけ（drafted: true、draftRank 1〜6）。経歴の draft.decision が要る。team は読まない。
  // 範囲の検査（T-308）：能力と総合は config.stats.min〜max、名前は validateName を通る（空でなく
  // nameMaxLength 文字以内、制御文字なし、前後に空白なし）、配列の長さは 経歴 ≤ 段階の数、
  // 各段階の tiers ≤ その段階のスピン数、特殊能力 ≤ core.abilities.lengthLimit（abilities.maxCount。M16 で null〔上限なし〕なら
  // config にある特殊能力の識別子の数。D-186 (2)）、チームメイト ≤ teammates.maxCount
  function normalizePlayer(p, config, opts) {
    const C = cfg(config);
    const legacy = !!(opts && opts.legacy);
    if (!isObject(p)) return null;
    // M14（X5）：v: 1 は 0〜100、v: 2 は 0〜breakthrough.cap。ほかの版は読まない
    const statMax = statMaxOfVersion(p.v, C);
    if (statMax === null) return null;
    if (!isNonEmptyString(p.id) || !p.id.startsWith(C.player.id.prefix) || !isValidName(p.name, C)) return null;
    if (!has(C.player.stats, p.kind)) return null;
    const pos = has(C.player.positions, p.position) ? C.player.positions[p.position] : null;
    if (!pos || pos.kind !== p.kind) return null;
    if (p.kind === 'pitcher' ? !(p.pitcherStyle === null || has(C.player.pitcherStyles, p.pitcherStyle)) : p.pitcherStyle !== null) return null;
    if (!isFiniteNumber(p.createdAt)) return null;
    const stats = normalizeStats(p.stats, p.kind, C, statMax);
    if (!stats || !isStatValue(p.overall, C, statMax)) return null;
    if (Array.isArray(p.abilities) && p.abilities.length > core.abilities.lengthLimit(C)) return null;
    const abilities = normalizeAbilities(p.abilities, C);
    if (!abilities) return null;
    if (!has(C.growthTypes, p.growthType) || typeof p.genius !== 'boolean') return null;
    if (!Array.isArray(p.career) || p.career.length > Object.keys(C.timeline.stages).length) return null;
    const career = p.career.map((e) => normalizeCareerEntry(e, C, legacy));
    if (career.some((e) => e === null)) return null;
    if (!has(C.modes, p.mode) || !has(C.draft.lines, p.route) || p.drafted !== true) return null;
    const draftRank = normalizeRank(p.draftRank, C, legacy);
    if (draftRank === undefined || draftRank === null) return null;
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
        const p = normalizePlayer(raw, C, { legacy: true });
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
  // 戻り値 { store, overLimit, excess }。上限（save.maxPlayers）を超えても足す（D-008・D-058）。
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

  // docs/api.md 18.6 isFull（M14、X2、D-153）：選手の数が save.maxPlayers 以上なら true
  function isFull(store, config) {
    return playersOf(store).length >= cfg(config).save.maxPlayers;
  }

  // docs/api.md 18.6 replacePlayer（M14、X2、D-153）：removeId の選手を消し、player を末尾に足した新しい Store。
  // 戻り値 { store, removed }（removed は消した SavedPlayer）。元の Store と player は変えない。
  // player の形が正しくなければ BAD_PLAYER、removeId の選手がいなければ NOT_FOUND、
  // player.id が removeId と違う id で名鑑にいれば BAD_PLAYER（同じ id が2人になるため）
  function replacePlayer(store, removeId, player, config) {
    const C = cfg(config);
    const p = normalizePlayer(player, C);
    if (!p) {
      const err = new Error('保存する選手の形が正しくありません');
      err.code = 'BAD_PLAYER';
      throw err;
    }
    const list = playersOf(store);
    const at = list.findIndex((x) => x.id === removeId);
    if (at < 0) {
      const err = new Error('入れ替える選手が名鑑にいません: ' + removeId);
      err.code = 'NOT_FOUND';
      throw err;
    }
    if (p.id !== removeId && list.some((x) => x.id === p.id)) {
      const err = new Error('保存する選手はすでに名鑑にいます: ' + p.id);
      err.code = 'BAD_PLAYER';
      throw err;
    }
    const players = list.filter((x, i) => i !== at).concat([p]);
    return { store: { v: C.save.storeVersion, players }, removed: list[at] };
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
  // 名鑑の記録（docs/api.md 11節 rosterRecords。M11、T-1106。V9・D-109）
  //
  // 企画書 テストプレイの反映（M11）V9「名鑑の先頭に『最高総合・最高順位・全国優勝の通算・入団人数』」。
  // 呼び方（PO の決定 2026-12-08）：全段階を通した「いちばん上の段」の通算は「大会制覇」と出す
  // （段4は大学では「春秋連覇」、社会人では「前後期完全優勝」なので「全国優勝」は不正確）。見出しの文は
  // config.result.recordLabels。内部の名前 championships はそのまま。
  // 保存データ（Store.players）だけから集める。新しい localStorage のキーは作らない（D-109）。
  // 古い形の保存データ（M6〜M10）でも壊れないように、読めない項目は数えない（parse が形の正しくない選手を
  // 先に捨てている前提だが、ここでも1人ずつ確かめる）。乱数を引かず、players を書き換えない
  // ---------------------------------------------------------------------------

  // 大会のいちばん上の段（config.tournament.tiers の最後の番号）
  function topTier(C) {
    return C.tournament.tiers.length - 1;
  }

  // 1人の経歴の中で、大会のいちばん上の段だった年の数（全段階の通算）
  function topTierYears(player, C) {
    const top = topTier(C);
    let count = 0;
    if (!isObject(player) || !Array.isArray(player.career)) return 0;
    for (const e of player.career) {
      if (!isObject(e) || !Array.isArray(e.tiers)) continue;
      for (const t of e.tiers) if (t === top) count++;
    }
    return count;
  }

  // docs/api.md 11節 rosterRecords。戻り値 { count, bestOverall, bestRank, championships }
  function rosterRecords(players, config) {
    const C = cfg(config);
    const list = Array.isArray(players) ? players : [];
    let bestOverall = null;
    let bestRank = null;
    let championships = 0;
    for (const p of list) {
      if (!isObject(p)) continue;
      if (isFiniteNumber(p.overall) && (bestOverall === null || p.overall > bestOverall)) bestOverall = p.overall;
      if (Number.isInteger(p.draftRank) && (bestRank === null || p.draftRank < bestRank)) bestRank = p.draftRank;
      championships += topTierYears(p, C);
    }
    return { count: list.length, bestOverall, bestRank, championships };
  }

  // ---------------------------------------------------------------------------
  // state → SavedPlayer（docs/api.md 9節 toSavedPlayer）
  // ---------------------------------------------------------------------------

  // 経歴の draft（M9：year・age を足す。ない記録〔M8 までの形の state〕では足さない）
  function stageDraftOf(d, C) {
    if (!d) return null;
    const out = { kind: d.kind };
    if (d.year !== undefined && d.year !== null) out.year = d.year;
    if (d.age !== undefined && d.age !== null) out.age = d.age;
    return Object.assign(out, { scout: round(d.scout.total, C), line: d.line, drafted: d.drafted, rank: d.rank, decision: d.decision });
  }

  function careerEntryOf(record, C) {
    const spins = C.timeline.stages[record.stage].spins;
    const tiers = [];
    const roles = [];
    for (let y = 1; y <= spins; y++) {
      const yr = (record.years || []).find((x) => x.year === y);
      tiers.push(yr && yr.tier !== undefined ? yr.tier : null);
      roles.push(yr && typeof yr.role === 'string' ? yr.role : null);
    }
    const drafts = Array.isArray(record.drafts) ? record.drafts : record.draft ? [record.draft] : [];
    return {
      stage: record.stage,
      school: { type: record.school.type, name: record.school.name },
      regularYear: record.regularYear === undefined ? null : record.regularYear,
      tiers,
      roles,
      bestTier: record.bestTier,
      draft: stageDraftOf(record.draft, C),
      drafts: drafts.map((d) => stageDraftOf(d, C)),
    };
  }

  // 最後に受けたドラフト（DraftResult）。なければエラー
  function lastDraftOf(stages) {
    for (let i = stages.length - 1; i >= 0; i--) {
      if (stages[i].draft) return stages[i].draft;
    }
    throw new Error('ドラフトをまだ受けていません');
  }

  // SavedPlayer の版（M14、X5、D-151 (7)）：丸めたあとの能力か総合が stats.max（100）を超えれば
  // save.breakthroughPlayerVersion（2）、ほかは save.playerVersion（1）
  function savedVersionOf(stats, overall, C) {
    const over = overall > C.stats.max || Object.keys(stats).some((k) => stats[k] > C.stats.max);
    return over ? C.save.breakthroughPlayerVersion : C.save.playerVersion;
  }

  // 入団して終わったプレイの state から SavedPlayer を作る（docs/api.md 9節 toSavedPlayer）。
  // 引退（ending.type が 'retired'）と、まだ終わっていない state（ending がない）では null（D-053）
  function toSavedPlayer(state, config) {
    const C = cfg(config);
    if (!state || !state.ending || state.ending.type !== 'joined') return null;
    if (!state.player || !state.career || !Array.isArray(state.career.stages)) {
      throw new Error('保存できる状態ではありません');
    }
    const player = state.player;
    const last = lastDraftOf(state.career.stages);
    if (last.drafted !== true) throw new Error('入団していない選手は保存しません');
    const stats = {};
    for (const k of C.player.stats[player.kind]) stats[k] = round(player.stats[k], C);
    const route = last.kind;
    const overall = round(core.draft.overall(stats), C);
    return {
      v: savedVersionOf(stats, overall, C),
      id: player.id,
      name: player.name,
      kind: player.kind,
      position: player.position,
      pitcherStyle: player.pitcherStyle === undefined ? null : player.pitcherStyle,
      createdAt: isFiniteNumber(state.createdAt) ? state.createdAt : 0,
      stats,
      overall,
      abilities: player.abilities.map((a) => a.id),
      growthType: player.growthType,
      genius: player.genius === true,
      career: state.career.stages.map((r) => careerEntryOf(r, C)),
      mode: state.mode,
      route,
      drafted: true,
      draftRank: last.rank,
      draftAge: last.age,
      potentialAdjust: core.draft.potentialAdjust(route, state.mode, last.age, C),
      teammates: (state.teammates || []).map((t) => ({
        id: t.id,
        name: t.name,
        evalRank: t.eval.rank,
        inherited: t.inherited === undefined ? null : t.inherited,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // 前回の設定（LastSetup。M10、T-1001、D-095。docs/api.md 11節）
  // 選手の保存（Store）とは別のキー（config.save.storageKey + '.' + config.save.lastSetup.pref）に置く文字列の形と検査。
  // localStorage の読み書きは UI。ここは純粋な関数だけ（乱数は引かない）
  // ---------------------------------------------------------------------------

  // 1年目が始まる前の局面（この局面の state からは前回の設定を作らない）
  const BEFORE_FIRST_YEAR = ['mode', 'create', 'teammates'];

  // チームメイトの id の並びを読む：配列でなければ []。id の形（config.player.id）でない値・重なりの2つめ以降・
  // 上限（teammates.maxCount）を超えた分を捨てる
  function normalizeLastTeammates(list, C) {
    if (!Array.isArray(list)) return [];
    const P = C.player.id;
    const out = [];
    for (let i = 0; i < list.length && out.length < C.teammates.maxCount; i++) {
      const id = list[i];
      if (!isPlayerId(id, P) || out.includes(id)) continue;
      out.push(id);
    }
    return out;
  }

  // 'p' で始まり、英小文字と数字が length 文字（player.makeId の形）
  function isPlayerId(v, P) {
    if (typeof v !== 'string' || v.length !== P.prefix.length + P.length || !v.startsWith(P.prefix)) return false;
    return /^[0-9a-z]*$/.test(v.slice(P.prefix.length));
  }

  // LastSetup として読めれば正規の形の新しいオブジェクト（知らないキーは写さない）。mode・name・position が
  // 正しくなければ null（版は見ない）
  function normalizeLastSetup(d, C) {
    if (!isObject(d)) return null;
    if (typeof d.mode !== 'string' || !has(C.modes, d.mode)) return null;
    if (!isValidName(d.name, C)) return null;
    if (typeof d.position !== 'string' || !has(C.player.positions, d.position)) return null;
    return {
      v: C.save.lastSetup.version,
      mode: d.mode,
      name: d.name,
      position: d.position,
      teammates: normalizeLastTeammates(d.teammates, C),
    };
  }

  // docs/api.md 11節 lastSetupOf：1年目が始まったあとの state から前回の設定を作る。それ以外は null
  function lastSetupOf(state, config) {
    const C = cfg(config);
    if (!isObject(state) || typeof state.phase !== 'string' || BEFORE_FIRST_YEAR.includes(state.phase)) return null;
    if (!isObject(state.player)) return null;
    const teammates = Array.isArray(state.teammates) ? state.teammates.map((t) => (isObject(t) ? t.id : null)) : [];
    return normalizeLastSetup({ mode: state.mode, name: state.player.name, position: state.player.position, teammates }, C);
  }

  function failedLastSetup(error) {
    return { setup: null, ok: false, error };
  }

  // docs/api.md 11節 parseLastSetup。戻り値 { setup, ok, error }。例外を投げない
  function parseLastSetup(text, config) {
    try {
      const C = cfg(config);
      if (text === null || text === undefined || text === '') return failedLastSetup('empty');
      if (typeof text !== 'string') return failedLastSetup('shape');
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        return failedLastSetup('json');
      }
      if (!isObject(data)) return failedLastSetup('shape');
      if (data.v !== C.save.lastSetup.version) return failedLastSetup('version');
      const setup = normalizeLastSetup(data, C);
      if (!setup) return failedLastSetup('shape');
      return { setup, ok: true, error: null };
    } catch (e) {
      // 想定していない形（getter で例外を投げるオブジェクトなど）でも外に出さない
      return failedLastSetup('shape');
    }
  }

  // docs/api.md 11節 serializeLastSetup
  function serializeLastSetup(setup) {
    return JSON.stringify(setup);
  }

  // docs/api.md 11節 lastTeammates：setup.teammates の id のうち store にいる選手を、id の並びで返す（いない id は飛ばす）
  function lastTeammates(store, setup) {
    if (!isObject(setup) || !Array.isArray(setup.teammates)) return [];
    const out = [];
    for (const id of setup.teammates) {
      const p = findPlayer(store, id);
      if (p && !out.includes(p)) out.push(p);
    }
    return out;
  }

  core.save = {
    lastSetupOf,
    parseLastSetup,
    serializeLastSetup,
    lastTeammates,
    emptyStore,
    normalizePlayer,
    isValidPlayer,
    parse,
    serialize,
    addPlayer,
    isFull, // M14（X2、D-153）
    replacePlayer, // M14（X2、D-153）
    removePlayer,
    findPlayer,
    toSavedPlayer,
    savedVersionOf, // M14（X5）
    round,
    careerRoles,
    careerDrafts,
    rosterRecords, // M11（T-1106、V9・D-109）：名鑑の記録（保存データから集める）
    topTierYears,
  };
})(globalThis.Dopa);
