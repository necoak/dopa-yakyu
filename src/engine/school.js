// 進学先とレギュラー（T-103）。Dopa.core.school
//
// 企画書：進学先とレギュラー ＞ 進学先の種類、種類ごとの違い（貧乏校の表）、レギュラー（基準の総合の表）
//         基本ゲームループ ＞ 年表（小学は地元の少年野球チームで、進学先選びなし）
// docs/api.md 4節（School、StageRecord）、6節（SchoolOffer）、7節（年の始めの順番）、8節（stageStarted、
// regularCheck、poorLuck、zone）、9節（regularChance）
//
// - 候補：config.schools.alwaysOffered（public）が必ず index 0。残り2つは randomOfferTypes から重ならずに
//   2つを乱数で選び、選んだ順に index 1・2
// - 学校の名前：schools.namePool（架空の造語）。prefix + 時期の suffix。同じ候補の3校は prefix が重ならない
// - レギュラー：確率 = 1 / (1 + exp(−(総合 − 基準) / regularLogisticScale))、基準 = 段階の基準 + 学校の加減。
//   regularOffset が null の学校（rising・poor・kids）は1年から確定。一度取れば段階の終わりまで外れない
// - 練習の倍率：レギュラーなら growthRegular、そうでなければ growthBench。貧乏校はその年の当たり年の倍率
// - 公式戦に出られる最初の学年：min(学校の tournamentFromYear, 段階の年数)（D-021）
// - 年の始め（7節）：regularCheck → zone → poorLuck（→ 大当たりでゾーン外なら zone）。
//   当たり年の抽選をするのは types.<type>.yearlyLuck が true の学校（poor）。
//   乱数もこの順に引く（参照シミュレーションの stage() と同じ順：レギュラー → ゾーン → 当たり年）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  function typeOf(schoolType, C) {
    const t = C.schools.types[schoolType];
    if (!t) throw new Error('知らない学校の種類です: ' + schoolType);
    return t;
  }

  function stageOf(stage, C) {
    const s = C.timeline.stages[stage];
    if (!s) throw new Error('知らない段階です: ' + stage);
    return s;
  }

  // 段階の呼び名の時期（junior / high / university / work）。小学は 'elementary'
  function periodOf(stage, C) {
    stageOf(stage, C);
    return C.timeline.growthPeriodOfStage[stage];
  }

  // レギュラーが1年から確定する学校か（regularOffset が null）
  function isGuaranteed(schoolType, config) {
    return typeOf(schoolType, cfg(config)).regularOffset === null;
  }

  // レギュラーの基準の総合（段階の基準 + 学校の加減）。確定の学校は null
  function regularBase(schoolType, stage, config) {
    const C = cfg(config);
    const off = typeOf(schoolType, C).regularOffset;
    if (off === null) return null;
    const base = C.schools.regularBase[stage];
    if (base === undefined) throw new Error('レギュラーの基準がない段階です: ' + stage);
    return base + off;
  }

  // いまの総合でのレギュラー確率（docs/api.md 9節 regularChance）。確定の学校は 1
  function regularChance(overall, schoolType, stage, config) {
    const C = cfg(config);
    const base = regularBase(schoolType, stage, C);
    if (base === null) return 1;
    return 1 / (1 + Math.exp(-(overall - base) / C.schools.regularLogisticScale));
  }

  // 公式戦に出られる最初の学年（D-021 を当てはめたあと）。
  // 参照モード（schools.clampTournamentFromYear: false）は切り詰めない（段階の年数より大きければ一度も出られない）
  function tournamentFromYear(schoolType, stage, config) {
    const C = cfg(config);
    const from = typeOf(schoolType, C).tournamentFromYear;
    const spins = stageOf(stage, C).spins;
    return C.schools.clampTournamentFromYear ? Math.min(from, spins) : from;
  }

  // その年の大会に出られるか。
  // input：{ schoolType, stage, year, regular }
  // 戻り値 { held, ok, reason }：held はその学年に大会があるか（年表）。ok は出られるか。
  //   reason は出られないときの tournamentSkipped の理由（'notRegular' | 'notYet'）、大会がない年と出られる年は null
  function tournamentEntry(input, config) {
    const C = cfg(config);
    const held = stageOf(input.stage, C).tournamentYears.includes(input.year);
    if (!held) return { held: false, ok: false, reason: null };
    if (!input.regular) return { held: true, ok: false, reason: 'notRegular' };
    if (input.year < tournamentFromYear(input.schoolType, input.stage, C)) return { held: true, ok: false, reason: 'notYet' };
    return { held: true, ok: true, reason: null };
  }

  // 練習の倍率（スロットの伸びの「進学先とレギュラー」の分）。
  // input：{ schoolType, regular, luck }（luck は貧乏校のその年の id。貧乏校以外は null）
  // 貧乏校（types.<type>.yearlyLuck）は当たり年の倍率。luck がなければ growthRegular（1.0）
  function practiceMult(input, config) {
    const C = cfg(config);
    if (input.luck !== undefined && input.luck !== null) return poorLuckOf(input.luck, C).growthMult;
    const t = typeOf(input.schoolType, C);
    return input.regular ? t.growthRegular : t.growthBench;
  }

  function poorLuckOf(id, C) {
    const l = C.schools.poorLuck.find((x) => x.id === id);
    if (!l) throw new Error('知らない当たり年です: ' + id);
    return l;
  }

  // 学校の呼び名（config.schools.names。kids は types.kids.label）
  function schoolLabel(schoolType, stage, config) {
    const C = cfg(config);
    if (schoolType === 'kids') return typeOf('kids', C).label;
    const names = C.schools.names[schoolType];
    if (!names) throw new Error('呼び名のない学校の種類です: ' + schoolType);
    const label = names[periodOf(stage, C)];
    if (label === undefined) throw new Error(schoolType + ' に ' + stage + ' の呼び名がありません');
    return label;
  }

  function makeSchool(schoolType, stage, name, config) {
    return { type: schoolType, stage, name, label: schoolLabel(schoolType, stage, config) };
  }

  // 名前を1つ作る（stream のカーソル r から読む）。usedPrefixes の prefix は避ける（使い切ったら避けない）
  function rollName(r, schoolType, stage, usedPrefixes, C) {
    const pool = C.schools.namePool;
    const src = schoolType === 'kids' ? pool.kids : { prefixes: pool.prefixes, suffixes: pool.suffixes[periodOf(stage, C)] };
    if (!src.suffixes) throw new Error('学校の名前の材料がない段階です: ' + stage);
    const fresh = src.prefixes.filter((p) => !usedPrefixes.includes(p));
    const prefix = r.pick(fresh.length > 0 ? fresh : src.prefixes);
    const suffix = r.pick(src.suffixes);
    return { prefix, name: prefix + suffix };
  }

  // 小学の地元チーム（選択なし）。戻り値 { school, rng }
  function kidsSchool(rng, config) {
    const C = cfg(config);
    const r = core.rng.stream(rng);
    const { name } = rollName(r, 'kids', 'elementary', [], C);
    return { school: makeSchool('kids', 'elementary', name, C), rng: r.state() };
  }

  // 進学先カードの1枚（docs/api.md 6節 SchoolOffer）
  function makeOffer(index, school, overall, config) {
    const C = cfg(config);
    const t = typeOf(school.type, C);
    const isPoor = !!t.yearlyLuck;
    return {
      index,
      school,
      regularBase: regularBase(school.type, school.stage, C),
      regularChance: regularChance(overall, school.type, school.stage, C),
      growthRegular: isPoor ? null : t.growthRegular,
      growthBench: isPoor ? null : t.growthBench,
      scout: t.scout,
      tournamentFromYear: tournamentFromYear(school.type, school.stage, C),
      tournamentDist: C.tournament.dist[school.type].slice(),
      stars: Object.assign({}, t.stars),
    };
  }

  // 進学先の候補3つ。input：{ stage, overall }（overall はいまの総合。regularChance の目安に使う）
  // 戻り値 { offers: SchoolOffer[], rng }
  // 乱数の順：ランダム枠の種類（1つ目 → 2つ目）→ 各候補の名前（index 順に prefix → suffix）
  function rollOffers(input, rng, config) {
    const C = cfg(config);
    const stage = input.stage;
    if (!stageOf(stage, C).chooseSchool) throw new Error('進学先を選ばない段階です: ' + stage);
    const r = core.rng.stream(rng);
    const S = C.schools;
    const types = [S.alwaysOffered];
    const rest = S.randomOfferTypes.slice();
    while (types.length < S.offerCount && rest.length > 0) {
      const i = Math.floor(r.float() * rest.length);
      types.push(rest.splice(i, 1)[0]);
    }
    const used = [];
    const offers = types.map((type, index) => {
      const { prefix, name } = rollName(r, type, stage, used, C);
      used.push(prefix);
      return makeOffer(index, makeSchool(type, stage, name, C), input.overall, C);
    });
    return { offers, rng: r.state() };
  }

  // 段階の始まり。戻り値 { record: StageRecord, event: stageStarted }
  function startStage(stage, school, config) {
    stageOf(stage, cfg(config));
    const record = { stage, school: Object.assign({}, school), regularYear: null, years: [], bestTier: -1, tournamentScout: null, draft: null };
    return { record, event: { type: 'stageStarted', stage, school: Object.assign({}, school) } };
  }

  // その年のレギュラー判定（年の始め）。
  // input：{ schoolType, stage, year, overall, regular }（regular は前の年までにレギュラーを取ったか）
  // 戻り値 { regular, event, rng }：event は regularCheck（8節）か null（7節の条件）
  //   - kids：判定しない（常にレギュラー、event なし）
  //   - 確定の学校：1年目だけ guaranteed: true の event。乱数は引かない
  //   - それ以外：まだレギュラーでなければ毎年判定（乱数を1つ引く）。レギュラーなら何もしない
  function rollRegular(input, rng, config) {
    const C = cfg(config);
    const { schoolType, stage, year } = input;
    if (schoolType === 'kids') return { regular: true, event: null, rng };
    if (isGuaranteed(schoolType, C)) {
      const event = year === 1 ? { type: 'regularCheck', chance: 1, success: true, guaranteed: true } : null;
      return { regular: true, event, rng };
    }
    if (input.regular) return { regular: true, event: null, rng };
    const r = core.rng.stream(rng);
    const chance = regularChance(input.overall, schoolType, stage, C);
    const success = r.float() < chance;
    return { regular: success, event: { type: 'regularCheck', chance, success, guaranteed: false }, rng: r.state() };
  }

  // 貧乏校のその年（年の始め、ゾーンの判定のあと）。
  // input：{ zoneYears }（ゾーンの判定のあとの年数）
  // 戻り値 { luck, growthMult, zoneYears, events, rng }：events は [poorLuck] か、大当たりでゾーン外なら
  //   [poorLuck, zone（enter、cause: 'jackpot'）]。poorLuck.zone は大当たりでゾーンに入ったときだけ true
  function rollPoorLuck(input, rng, config) {
    const C = cfg(config);
    const r = core.rng.stream(rng);
    const table = C.schools.poorLuck;
    const l = table[r.weightedIndex(table.map((x) => x.prob))];
    let zoneYears = input.zoneYears || 0;
    let zoneEvent = null;
    if (l.zone) {
      const z = core.zone.enterByJackpot(zoneYears);
      zoneYears = z.zoneYears;
      zoneEvent = z.event;
    }
    const events = [{ type: 'poorLuck', luck: l.id, growthMult: l.growthMult, zone: zoneEvent !== null }];
    if (zoneEvent) events.push(zoneEvent);
    return { luck: l.id, growthMult: l.growthMult, zoneYears, events, rng: r.state() };
  }

  // 年の始めの抽選をまとめて行う（7節の 2〜4。yearStarted は呼ぶ側が先に出す）。
  // input：{ schoolType, stage, year, overall, regular, zoneYears, mode, abilities }
  // 戻り値 { regular, zoneYears, luck, schoolMult, events, rng }
  //   schoolMult はその年の練習の倍率（core.slot.spin の input.schoolMult に渡す）
  function yearStart(input, rng, config) {
    const C = cfg(config);
    const events = [];
    const reg = rollRegular(input, rng, C);
    if (reg.event) events.push(reg.event);
    const z = core.zone.yearStart({ zoneYears: input.zoneYears, mode: input.mode, abilities: input.abilities }, reg.rng, C);
    if (z.event) events.push(z.event);
    let zoneYears = z.zoneYears;
    let luck = null;
    let next = z.rng;
    if (typeOf(input.schoolType, C).yearlyLuck) {
      const p = rollPoorLuck({ zoneYears }, next, C);
      luck = p.luck;
      zoneYears = p.zoneYears;
      next = p.rng;
      for (const e of p.events) events.push(e);
    }
    const schoolMult = practiceMult({ schoolType: input.schoolType, regular: reg.regular, luck }, C);
    return { regular: reg.regular, zoneYears, luck, schoolMult, events, rng: next };
  }

  core.school = {
    isGuaranteed,
    regularBase,
    regularChance,
    tournamentFromYear,
    tournamentEntry,
    practiceMult,
    schoolLabel,
    makeSchool,
    kidsSchool,
    makeOffer,
    rollOffers,
    startStage,
    rollRegular,
    rollPoorLuck,
    yearStart,
  };
})(globalThis.Dopa);
