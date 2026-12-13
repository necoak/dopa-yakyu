// 選手作成（T-101）。Dopa.core.player
//
// 企画書：選手作成 ＞ プレイヤーが決めるもの、初期能力、成長型、天才型、最初から持つ特殊能力
// - 初期能力：各能力 config.player.initialStatMin〜initialStatMax の整数（両端を含む）＋ポジションの +5
//   （参照モードの player.initialStatInteger: false では小数。T-109）
//   （投手は速球派 / 技巧派を抽選し、その型の2能力に +5）。天才型はさらに全項目に genius[mode].initialBonus
// - 成長型：config.growthTypes の prob で抽選。最初は伏せる（growthTypeRevealed: false）
// - 天才型：config.genius[mode].prob。天才型はレアの特殊能力を startingRareCount 個だけ持って始まる
// - 天才型以外：通常の特殊能力（自分の区分の「〇〇の才」から1つ）を talentProb、マイナス能力を minusProb で
//   それぞれ独立に抽選する（D-019。両方持って始まることがある）
//
// 乱数を引く順番（同じシードで同じ選手になるための決まり）：
//   ID（opts.id がないとき）→ 投手の型（投手だけ）→ 成長型 → 天才型 → 初期能力（能力の並び順）
//   → 天才型ならレア → 天才型以外なら通常（当たればどの才か）→ マイナス（当たればどれか）
// M10（T-1001）：おまかせの名前 randomName（自分専用の乱数。state.rng は使わない）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

  function cfg(config) {
    return config || Dopa.config;
  }

  function actionError(message) {
    const err = new Error(message);
    err.code = 'BAD_ACTION';
    return err;
  }

  // 名前に入れられない文字：制御文字（改行・タブなど。Unicode の Cc）と、行・段落の区切り（U+2028・U+2029）（T-308）
  const CONTROL_CHAR = /[\p{Cc}\u2028\u2029]/u;

  // 名前を整えて確かめる（docs/api.md 9節 validateName）。文字数は Array.from で数える。
  // error：'empty'（空）/ 'tooLong'（nameMaxLength を超える）/ 'badChar'（制御文字を含む。T-308）
  function validateName(name, config) {
    const C = cfg(config);
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (trimmed.length === 0) return { ok: false, name: trimmed, error: 'empty' };
    if (Array.from(trimmed).length > C.player.nameMaxLength) return { ok: false, name: trimmed, error: 'tooLong' };
    if (CONTROL_CHAR.test(trimmed)) return { ok: false, name: trimmed, error: 'badChar' };
    return { ok: true, name: trimmed, error: null };
  }

  // 'p' で始まる英数字の ID。戻り値 { id, rng }
  function makeId(rng, config) {
    const C = cfg(config);
    const r = core.rng.stream(rng);
    let id = C.player.id.prefix;
    for (let i = 0; i < C.player.id.length; i++) id += ID_ALPHABET[Math.floor(r.float() * ID_ALPHABET.length)];
    return { id, rng: r.state() };
  }

  // 以下の roll* は stream（core.rng.stream のカーソル）から読み進める内部の部品

  function rollGrowthType(r, C) {
    const ids = Object.keys(C.growthTypes);
    return ids[r.weightedIndex(ids.map((k) => C.growthTypes[k].prob))];
  }

  function rollPitcherStyle(r, C) {
    return r.chance(C.player.pitcherPowerStyleProb) ? 'power' : 'finesse';
  }

  function bonusStatsOf(position, pitcherStyle, C) {
    const pos = C.player.positions[position];
    if (pos.kind === 'pitcher') return C.player.pitcherStyles[pitcherStyle].bonusStats;
    return pos.bonusStats;
  }

  function rollInitialStats(r, kind, bonusStats, geniusBonus, mode, C) {
    const cap = C.modes[mode].statCap;
    const stats = {};
    const P = C.player;
    for (const stat of P.stats[kind]) {
      // 整数（D-022）。参照モード（initialStatInteger: false）は参照シミュレーションと同じ小数（min + (max − min) × float）
      let v = P.initialStatInteger
        ? r.int(P.initialStatMin, P.initialStatMax)
        : P.initialStatMin + (P.initialStatMax - P.initialStatMin) * r.float();
      if (bonusStats.includes(stat)) v += C.player.positionBonus;
      v += geniusBonus;
      stats[stat] = Math.min(cap, v);
    }
    return stats;
  }

  function rollStartingAbilities(r, kind, genius, mode, C) {
    const A = core.abilities;
    const ids = [];
    if (genius) {
      const rares = A.rareIds(C);
      const count = C.genius[mode].startingRareCount;
      while (ids.length < count && ids.length < rares.length) {
        const id = r.pick(rares.filter((x) => !ids.includes(x)));
        ids.push(id);
      }
    } else {
      if (r.chance(C.startingAbilities.talentProb)) ids.push(r.pick(A.talentIdsFor(kind, C)));
      if (r.chance(C.startingAbilities.minusProb)) ids.push(r.pick(A.minusIds(C)));
    }
    return ids;
  }

  // 選手を作る。opts：{ name, position, mode, id? }（id がなければ乱数で決める）
  // 戻り値 { player, events, rng }。events は docs/api.md 8節の playerCreated、geniusRevealed、abilityGained
  function create(opts, rng, config) {
    const C = cfg(config);
    const { position, mode } = opts || {};
    if (!Object.prototype.hasOwnProperty.call(C.modes, mode)) throw actionError('知らないモードです: ' + mode);
    if (!Object.prototype.hasOwnProperty.call(C.player.positions, position)) {
      throw actionError('知らない守備位置です: ' + position);
    }
    const checked = validateName(opts.name, C);
    if (!checked.ok) throw actionError('名前が正しくありません: ' + checked.error);

    let id = opts.id;
    if (id === undefined || id === null) {
      const made = makeId(rng, C);
      id = made.id;
      rng = made.rng;
    }
    const r = core.rng.stream(rng);
    const kind = C.player.positions[position].kind;
    const pitcherStyle = kind === 'pitcher' ? rollPitcherStyle(r, C) : null;
    const growthType = rollGrowthType(r, C);
    const g = C.genius[mode];
    const genius = r.chance(g.prob);
    const initialStats = rollInitialStats(r, kind, bonusStatsOf(position, pitcherStyle, C), genius ? g.initialBonus : 0, mode, C);
    const abilityIds = rollStartingAbilities(r, kind, genius, mode, C);

    const A = core.abilities;
    let abilities = [];
    for (const aid of abilityIds) abilities = A.add(abilities, A.makeEntry(aid, 'start', null, 0, null, C), C).abilities;

    const player = {
      id: String(id),
      name: checked.name,
      kind,
      position,
      pitcherStyle,
      growthType,
      growthTypeRevealed: false,
      genius,
      initialStats,
      stats: Object.assign({}, initialStats),
      abilities,
      // M14（X5、docs/api.md 18.1）：突破した能力の識別子（起きた順）。キーのない古い state は [] と読む（core.slot.breakthroughsOf）
      breakthroughs: [],
    };

    const events = [{ type: 'playerCreated', player: clonePlayer(player) }];
    if (genius) events.push({ type: 'geniusRevealed', mode, initialBonus: g.initialBonus });
    for (const a of abilities) events.push({ type: 'abilityGained', ability: Object.assign({}, a), source: a.source, from: null });

    return { player, events, rng: r.state() };
  }

  function clonePlayer(p) {
    return JSON.parse(JSON.stringify(p));
  }

  // 選手作成の「おまかせ」の架空の名前（M10、T-1001、D-095。M12、T-1201、D-112。docs/api.md 9節 randomName）。
  // randomName(seed, avoid?, config?)。2番目の引数が配列でない object なら config として読む。
  // 材料は config.player.namePool（造語の姓 family × よくある名 given）。seed から自分専用の乱数を作って
  // 姓 → 名の順に1回ずつ（いつも2回）引く（state と state.rng は読まず書かない。ゲームの乱数の並びと sim の値は変わらない）。
  // avoid：文字列1つか文字列の配列（M12。集合として扱う。文字列でない要素は無視、前後の空白は除いて比べる）。
  //   1. avoid の名前の姓（材料の姓のうち長いものから先に当てる）を「使われた姓」とし、まだ使われていない姓だけを
  //      候補にする（全部使われていたら全部の姓が候補）。姓は候補の中から引き、名は全部の名から引く
  //   2. 引いた名前が avoid にあれば、名の番号を1つずつ進め、その姓の名を一周したら候補の次の姓（同じ名の番号から）へ。
  //      候補の姓をすべて回っても見つからなければ全部の姓で同じように探し、それでもなければ（材料の全組み合わせが avoid に
  //      ある）引いた名前のまま
  //   avoid がない・使われた姓がないときの引き方は M10 と同じ（同じ seed なら M10 と同じ番号）。
  // 戻り値は validateName を通った、整えたあとの形。seed が有限の number でなければ BAD_ACTION
  function randomName(seed, avoid, config) {
    if (avoid !== null && typeof avoid === 'object' && !Array.isArray(avoid)) {
      config = avoid;
      avoid = null;
    }
    if (typeof seed !== 'number' || !Number.isFinite(seed)) {
      throw actionError('randomName の seed は有限の数にしてください: ' + String(seed));
    }
    const C = cfg(config);
    const pool = C.player.namePool;
    const family = pool.family;
    const given = pool.given;

    const avoidSet = avoidNameSet(avoid);
    const usedFamily = usedFamilies(avoidSet, family);
    const allIdx = family.map((_, i) => i);
    const fresh = allIdx.filter((i) => !usedFamily.has(i));
    const candidates = fresh.length > 0 ? fresh : allIdx;

    const r = core.rng.stream(core.rng.create(seed));
    const f0 = candidates[r.int(0, candidates.length - 1)];
    const g0 = r.int(0, given.length - 1);

    const pick =
      searchName(candidates, f0, g0, family, given, avoidSet) ||
      (candidates === allIdx ? null : searchName(allIdx, f0, g0, family, given, avoidSet)) ||
      family[f0] + given[g0];
    const checked = validateName(pick, C);
    if (!checked.ok) throw new Error('config.player.namePool の名前が validateName を通りません: ' + checked.name);
    return checked.name;
  }

  // avoid（文字列1つ・文字列の配列・それ以外）を、前後の空白を除いた名前の集合にする（文字列でない要素は無視）
  function avoidNameSet(avoid) {
    const list = Array.isArray(avoid) ? avoid : [avoid];
    const set = new Set();
    for (const a of list) if (typeof a === 'string') set.add(a.trim());
    return set;
  }

  // avoid の名前の「使われた姓」（材料の姓の番号の集合）。長い姓から先に当て、どの姓でも始まらない名前は数えない
  function usedFamilies(avoidSet, family) {
    const order = family.map((_, i) => i).sort((a, b) => family[b].length - family[a].length || a - b);
    const used = new Set();
    for (const name of avoidSet) {
      for (const i of order) {
        if (name.startsWith(family[i])) {
          used.add(i);
          break;
        }
      }
    }
    return used;
  }

  // 姓の候補 list を f0 の位置から順に、各姓で名を g0 から順に見て、avoid にない最初の名前（なければ null）
  function searchName(list, f0, g0, family, given, avoidSet) {
    const start = Math.max(0, list.indexOf(f0));
    for (let k = 0; k < list.length; k++) {
      const f = list[(start + k) % list.length];
      for (let j = 0; j < given.length; j++) {
        const name = family[f] + given[(g0 + j) % given.length];
        if (!avoidSet.has(name)) return name;
      }
    }
    return null;
  }

  core.player = { validateName, makeId, create, clonePlayer, randomName };
})(globalThis.Dopa);
