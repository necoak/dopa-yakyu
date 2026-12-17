// 進学先とレギュラー（T-103）。Dopa.core.school
//
// 企画書：進学先とレギュラー ＞ 進学先の種類、種類ごとの違い（貧乏校の表）、レギュラー（基準の総合の表）
//         基本ゲームループ ＞ 年表（小学は地元の少年野球チームで、進学先選びなし）
// docs/api.md 4節（School、StageRecord）、6節（SchoolOffer）、7節（年の始めの順番）、8節（stageStarted、
// regularCheck、poorLuck、zone）、9節（regularChance）
//
// - 候補（M14 まで。M15 は下の Y3）：config.schools.alwaysOffered（public）が必ず index 0。残り2つは randomOfferTypes から
//   重ならずに2つを乱数で選び、選んだ順に index 1・2
// - 学校の名前：schools.namePool（架空の造語）。prefix + 時期の suffix。同じ候補の3校は prefix が重ならない。
//   M9 の追加（T-918、U11）：namePool.suffixesByType にある種類と時期は末尾をそれに差し替える（貧乏の社会人は「〇〇クラブ」）
// - 立場（M9、D-074・D-078）：'regular' レギュラー / 'bench' ベンチ入り / 'out' ベンチ外（config.schools.roles）
//   レギュラー：確率 = 1 / (1 + exp(−(総合 − 基準) / regularLogisticScale))、基準 = 段階の基準 + 学校の加減。
//   regularOffset が null の学校（rising・poor。参照モードでは kids も）は1年から確定。一度取れば段階の終わりまで外れない。
//   レギュラーに外れたら、ベンチ入りを 基準 + schools.benchOffset（−8）で同じ式で判定し、外れたらベンチ外。
//   ベンチ入り・ベンチ外は毎年判定し直す（翌年もまずレギュラーを判定する）。benchOffset が null（参照モード）なら
//   ベンチ入りの判定をせず、レギュラーに外れたらベンチ外。小学の少年野球チーム（kids）も判定する（M8 までは確定）
// - 練習の倍率：立場ごとに growthRegular / growthBench / growthOut。貧乏校はその年の当たり年の倍率
// - 大会：レギュラーとベンチ入りが出られる（ベンチ外は notRegular で出られない）
// - 公式戦に出られる最初の学年：min(学校の tournamentFromYear, 段階の年数)（D-021）
// - M11 の追加（T-1103、V6）：playsGames（その年、公式戦に出られるか。spin イベントに入れて、画面はその年の
//   リールを「練習 ＜格＞」で出す）
// - 年の始め（7節）：regularCheck → zone → poorLuck（→ 大当たりでゾーン外なら zone）。
//   当たり年の抽選をするのは types.<type>.yearlyLuck が true の学校（poor）。
//   乱数もこの順に引く（参照シミュレーションの stage() と同じ順：レギュラー →〔外れたら〕ベンチ入り → ゾーン → 当たり年）
//
// M15（Y2〜Y5。D-168〜D-171、docs/api.md 19.1）：
// - (Y2) 判定の関数（regularBase・regularChance・benchBase・benchChance・roleChances）は5番目の引数 opts（{ year, mode }）を
//   受ける。基準 = regularBaseByYear[stage][year − 1]（あれば）か regularBase[stage]、＋ 学校の regularOffset、
//   ＋ modes[mode].luck.regularBaseShift（あれば）。幅 = regularLogisticScaleByStage[stage]（あれば）か regularLogisticScale。
//   ベンチ入りの基準 = レギュラーの基準 + (benchOffsetByStage[stage] か benchOffset)。year を省くと1年目、mode を省くと寄せない
// - (Y2) 小学の大会：types.<type>.benchTournamentFromYear（kids は6）より前の学年で、立場がベンチ入りかベンチ外なら
//   「その学年の大会はない」扱い（tournamentEntry が held: false、reason: null）
// - (Y3) schools.offerOrder があれば候補はその並び（種類を選ぶ乱数を引かない）。名前は index の順に prefix → suffix
// - (Y4) 部費ガチャ（poorLuck）は5段階。確率は modes[mode].luck.poorLuckProbs（あれば）か各行の prob。poorLuck イベントに
//   その年の抽選に使った確率 probs（乱数は引かない）
// - (Y5) 超接待の寄せ方は modes[mode].luck（上の基準の加減と部費の確率。大会は tournament.js の distFor）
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

  // 段階ごとの表（regularBaseByYear など。null・undefined は「ない」）から stage の値を読む。なければ undefined
  function byStage(table, stage) {
    if (table === null || table === undefined) return undefined;
    return Object.prototype.hasOwnProperty.call(table, stage) ? table[stage] : undefined;
  }

  // opts（M15、D-168 (3)）の学年。省くと1年目
  function yearOf(opts) {
    return opts && opts.year !== undefined && opts.year !== null ? opts.year : 1;
  }

  // モードの寄せ方（M15、D-171。modes[mode].luck）。mode を省いたとき・キーがないとき（通常・接待・参照モード）は null
  function luckOf(mode, C) {
    if (mode === undefined || mode === null) return null;
    const m = C.modes[mode];
    if (!m) throw new Error('知らないモードです: ' + mode);
    return m.luck || null;
  }

  // 段階・学年の基準の総合（学校の加減の前）。regularBaseByYear[stage][year − 1] があればそれ、なければ regularBase[stage]
  function stageBase(stage, year, C) {
    const list = byStage(C.schools.regularBaseByYear, stage);
    if (Array.isArray(list)) {
      const v = list[year - 1];
      if (typeof v !== 'number') throw new Error(stage + ' の ' + year + '年目の基準がありません');
      return v;
    }
    const base = C.schools.regularBase[stage];
    if (base === undefined) throw new Error('レギュラーの基準がない段階です: ' + stage);
    return base;
  }

  // レギュラーの基準の総合（段階・学年の基準 + 学校の加減 + モードの寄せ方）。確定の学校は null。
  // opts（M15）：{ year, mode }。year を省くと1年目、mode を省くと寄せない
  function regularBase(schoolType, stage, config, opts) {
    const C = cfg(config);
    const off = typeOf(schoolType, C).regularOffset;
    if (off === null) return null;
    const luck = luckOf(opts && opts.mode, C);
    const shift = luck && typeof luck.regularBaseShift === 'number' ? luck.regularBaseShift : 0;
    return stageBase(stage, yearOf(opts), C) + off + shift;
  }

  // ロジスティックの幅（M15、D-168 (2)）：regularLogisticScaleByStage[stage] があればそれ、なければ regularLogisticScale
  function scaleOf(stage, C) {
    const v = byStage(C.schools.regularLogisticScaleByStage, stage);
    return typeof v === 'number' ? v : C.schools.regularLogisticScale;
  }

  function logistic(overall, base, scale) {
    return 1 / (1 + Math.exp(-(overall - base) / scale));
  }

  // いまの総合でのレギュラー確率（docs/api.md 9節 regularChance）。確定の学校は 1
  function regularChance(overall, schoolType, stage, config, opts) {
    const C = cfg(config);
    const base = regularBase(schoolType, stage, C, opts);
    if (base === null) return 1;
    return logistic(overall, base, scaleOf(stage, C));
  }

  // ベンチ入りの基準の加減（M15、D-168 (2)）：benchOffset が null（参照モード）なら null。
  // そうでなければ benchOffsetByStage[stage]（あれば）か benchOffset
  function benchOffsetOf(stage, C) {
    if (C.schools.benchOffset === null) return null;
    const v = byStage(C.schools.benchOffsetByStage, stage);
    return typeof v === 'number' ? v : C.schools.benchOffset;
  }

  // ベンチ入りの基準の総合（レギュラーの基準 + ベンチ入りの加減。M9）。
  // 確定の学校と、ベンチ入りの判定がないとき（benchOffset が null。参照モード）は null
  function benchBase(schoolType, stage, config, opts) {
    const C = cfg(config);
    const base = regularBase(schoolType, stage, C, opts);
    const off = benchOffsetOf(stage, C);
    if (base === null || off === null) return null;
    return base + off;
  }

  // ベンチ入りの判定の確率（レギュラーに外れたときの条件付き確率）。判定しないときは null
  function benchChance(overall, schoolType, stage, config, opts) {
    const C = cfg(config);
    const base = benchBase(schoolType, stage, C, opts);
    return base === null ? null : logistic(overall, base, scaleOf(stage, C));
  }

  // その年の立場の確率の目安（docs/api.md 9節 roleChances。M9）。{ regular, bench, out }（和は1）
  function roleChances(overall, schoolType, stage, config, opts) {
    const C = cfg(config);
    if (isGuaranteed(schoolType, C)) return { regular: 1, bench: 0, out: 0 };
    const regular = regularChance(overall, schoolType, stage, C, opts);
    const b = benchChance(overall, schoolType, stage, C, opts);
    const bench = b === null ? 0 : (1 - regular) * b;
    return { regular, bench, out: Math.max(0, 1 - regular - bench) };
  }

  // 立場（'regular' | 'bench' | 'out'）。input.role がなければ input.regular（true ならレギュラー、そうでなければベンチ外）
  function roleOf(input) {
    if (input.role !== undefined && input.role !== null) return input.role;
    return input.regular ? 'regular' : 'out';
  }

  // 公式戦に出られる最初の学年（D-021 を当てはめたあと）。
  // 参照モード（schools.clampTournamentFromYear: false）は切り詰めない（段階の年数より大きければ一度も出られない）
  function tournamentFromYear(schoolType, stage, config) {
    const C = cfg(config);
    const from = typeOf(schoolType, C).tournamentFromYear;
    const spins = stageOf(stage, C).spins;
    return C.schools.clampTournamentFromYear ? Math.min(from, spins) : from;
  }

  // レギュラーでない（ベンチ入り・ベンチ外の）年に大会の年として扱う最初の学年（M15、D-168 (1)）。
  // types.<type>.benchTournamentFromYear がない学校は null（tournamentFromYear と同じ扱い。制限なし）
  function benchTournamentFromYear(schoolType, config) {
    const v = typeOf(schoolType, cfg(config)).benchTournamentFromYear;
    return typeof v === 'number' ? v : null;
  }

  // その年の大会に出られるか。
  // input：{ schoolType, stage, year, role }（role がなければ regular。M9：レギュラーとベンチ入りが出られる）
  // 戻り値 { held, ok, reason }：held はその学年に大会があるか（年表）。ok は出られるか。
  //   reason は出られないときの tournamentSkipped の理由（'notRegular'〔M9：ベンチ外〕| 'notYet'）、大会がない年と出られる年は null
  // M15（Y2、D-168 (1)）：立場がベンチ入りかベンチ外で、学年が学校の benchTournamentFromYear（キーがあるときだけ。kids は6）
  //   より前なら、その学年の大会はない扱い（held: false、reason: null。tournamentSkipped を出さない）
  function tournamentEntry(input, config) {
    const C = cfg(config);
    const held = stageOf(input.stage, C).tournamentYears.includes(input.year);
    if (!held) return { held: false, ok: false, reason: null };
    const role = roleOf(input);
    const benchFrom = role !== 'regular' ? benchTournamentFromYear(input.schoolType, C) : null;
    if (benchFrom !== null && input.year < benchFrom) return { held: false, ok: false, reason: null };
    if (role !== 'regular' && role !== 'bench') return { held: true, ok: false, reason: 'notRegular' };
    if (input.year < tournamentFromYear(input.schoolType, input.stage, C)) return { held: true, ok: false, reason: 'notYet' };
    return { held: true, ok: true, reason: null };
  }

  // その年、公式戦に出られるか（M11、T-1103。V6。spin イベントの playsGames）。
  // input：tournamentEntry と同じ（{ schoolType, stage, year, role }）。乱数は引かない。
  // 出られないのは、立場がベンチ外（role === 'out'）か、大会のある学年なのに公式戦に出られる学年より前
  // （急成長新設の1・2年目。tournamentSkipped の reason が 'notYet' になる年）のとき。
  // その学年に大会がない年（大会として扱わない年。M15〔Y2、D-168 (1)〕からは小学のレギュラーは小1から毎年大会があり、
  // 小1〜小5でレギュラーでない年〔kids.benchTournamentFromYear より前〕がこれに当たる。参照モードは小6だけが大会の年）は
  // 「公式戦に出られない年」とは言わない
  // （企画書 V6 が挙げるのは急成長新設の出られない年とベンチ入りの年で、小学の物差しは練習試合を含めた表になっている）
  function playsGames(input, config) {
    const C = cfg(config);
    if (roleOf(input) === 'out') return false;
    return tournamentEntry(input, C).reason !== 'notYet';
  }

  // 練習の倍率（スロットの伸びの「進学先とレギュラー」の分）。
  // input：{ schoolType, role, luck }（role がなければ regular。luck は貧乏校のその年の id。貧乏校以外は null）
  // 立場ごとに growthRegular（レギュラー）/ growthBench（ベンチ入り）/ growthOut（ベンチ外）（M9）。
  // 貧乏校（types.<type>.yearlyLuck）は当たり年の倍率。luck がなければ growthRegular（1.0）
  function practiceMult(input, config) {
    const C = cfg(config);
    if (input.luck !== undefined && input.luck !== null) return poorLuckOf(input.luck, C).growthMult;
    const t = typeOf(input.schoolType, C);
    const role = roleOf(input);
    if (role === 'regular') return t.growthRegular;
    if (role === 'bench') return t.growthBench;
    if (role === 'out') return t.growthOut;
    throw new Error('知らない立場です: ' + role);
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

  // 名前の末尾の材料（時期の suffixes。M9 の追加〔T-918、U11〕：namePool.suffixesByType[種類][時期] があればそれ）
  function suffixesOf(schoolType, period, C) {
    const pool = C.schools.namePool;
    const byType = pool.suffixesByType && Object.prototype.hasOwnProperty.call(pool.suffixesByType, schoolType)
      ? pool.suffixesByType[schoolType]
      : null;
    const own = byType && Object.prototype.hasOwnProperty.call(byType, period) ? byType[period] : null;
    return Array.isArray(own) && own.length > 0 ? own : pool.suffixes[period];
  }

  // 名前を1つ作る（stream のカーソル r から読む）。usedPrefixes の prefix は避ける（使い切ったら避けない）。
  // 乱数は prefix と suffix で1つずつ（suffix の材料を suffixesByType で差し替えても回数は同じ。T-918）
  function rollName(r, schoolType, stage, usedPrefixes, C) {
    const pool = C.schools.namePool;
    const src = schoolType === 'kids' ? pool.kids : { prefixes: pool.prefixes, suffixes: suffixesOf(schoolType, periodOf(stage, C), C) };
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

  // 進学先カードの1枚（docs/api.md 6節 SchoolOffer）。
  // opts（M15、D-168 (3)）：{ mode }。基準・確率は1年目・そのモードの値（mode を省くと寄せない）
  function makeOffer(index, school, overall, config, opts) {
    const C = cfg(config);
    const t = typeOf(school.type, C);
    const isPoor = !!t.yearlyLuck;
    const o = { year: 1, mode: opts && opts.mode };
    return {
      index,
      school,
      regularBase: regularBase(school.type, school.stage, C, o),
      regularChance: regularChance(overall, school.type, school.stage, C, o),
      growthRegular: isPoor ? null : t.growthRegular,
      growthBench: isPoor ? null : t.growthBench,
      growthOut: isPoor ? null : t.growthOut,
      benchBase: benchBase(school.type, school.stage, C, o),
      roleChances: roleChances(overall, school.type, school.stage, C, o),
      scout: t.scout,
      tournamentFromYear: tournamentFromYear(school.type, school.stage, C),
      tournamentDist: C.tournament.dist[school.type].slice(),
      stars: Object.assign({}, t.stars),
    };
  }

  // 候補の種類の並び（M15、D-169）。schools.offerOrder があればその並び（乱数を引かない）。
  // なければ（参照モード）alwaysOffered ＋ randomOfferTypes から重ならずに offerCount − 1 個（乱数で選んだ順）
  function offerTypes(r, C) {
    const S = C.schools;
    if (Array.isArray(S.offerOrder)) {
      for (const type of S.offerOrder) typeOf(type, C);
      return S.offerOrder.slice();
    }
    const types = [S.alwaysOffered];
    const rest = S.randomOfferTypes.slice();
    while (types.length < S.offerCount && rest.length > 0) {
      const i = Math.floor(r.float() * rest.length);
      types.push(rest.splice(i, 1)[0]);
    }
    return types;
  }

  // 進学先の候補（M15：4つ。参照モードは3つ）。input：{ stage, overall, mode }（overall はいまの総合。regularChance の目安に使う。
  // mode はそのプレイのモード〔M15、D-168 (3)。基準の寄せ方。省くと寄せない〕）
  // 戻り値 { offers: SchoolOffer[], rng }
  // 乱数の順：（offerOrder がないときだけ）ランダム枠の種類（1つ目 → 2つ目）→ 各候補の名前（index 順に prefix → suffix）
  function rollOffers(input, rng, config) {
    const C = cfg(config);
    const stage = input.stage;
    if (!stageOf(stage, C).chooseSchool) throw new Error('進学先を選ばない段階です: ' + stage);
    const r = core.rng.stream(rng);
    const types = offerTypes(r, C);
    const used = [];
    const offers = types.map((type, index) => {
      const { prefix, name } = rollName(r, type, stage, used, C);
      used.push(prefix);
      return makeOffer(index, makeSchool(type, stage, name, C), input.overall, C, { mode: input.mode });
    });
    return { offers, rng: r.state() };
  }

  // 段階の始まり。戻り値 { record: StageRecord, event: stageStarted }
  function startStage(stage, school, config) {
    stageOf(stage, cfg(config));
    const record = { stage, school: Object.assign({}, school), regularYear: null, years: [], bestTier: -1, tournamentScout: null, draft: null, drafts: [] };
    return { record, event: { type: 'stageStarted', stage, school: Object.assign({}, school) } };
  }

  // その年の立場の判定（年の始め。M9、D-074）。
  // input：{ schoolType, stage, year, overall, regular, mode }（regular は前の年までにレギュラーを取ったか。
  //   M15：確率はその学年・そのモードの値〔mode を省くと寄せない〕）
  // 戻り値 { role, regular, event, rng }：event は regularCheck（8節）か null（7節の条件）
  //   - 確定の学校：1年目だけ guaranteed: true の event。乱数は引かない
  //   - それ以外：まだレギュラーでなければ毎年判定（レギュラーの乱数を1つ。外れて、ベンチ入りの判定があれば
  //     ベンチ入りの乱数をもう1つ）。レギュラーなら何もしない（段階の終わりまで外れない）
  function rollRole(input, rng, config) {
    const C = cfg(config);
    const { schoolType, stage, year } = input;
    if (isGuaranteed(schoolType, C)) {
      const event =
        year === 1
          ? { type: 'regularCheck', chance: 1, success: true, guaranteed: true, role: 'regular', benchChance: null, benchSuccess: null }
          : null;
      return { role: 'regular', regular: true, event, rng };
    }
    if (input.regular) return { role: 'regular', regular: true, event: null, rng };
    const r = core.rng.stream(rng);
    const opts = { year, mode: input.mode };
    const chance = regularChance(input.overall, schoolType, stage, C, opts);
    const success = r.float() < chance;
    let role = 'regular';
    let bChance = null;
    let bSuccess = null;
    if (!success) {
      bChance = benchChance(input.overall, schoolType, stage, C, opts);
      if (bChance !== null) bSuccess = r.float() < bChance;
      role = bSuccess ? 'bench' : 'out';
    }
    const event = { type: 'regularCheck', chance, success, guaranteed: false, role, benchChance: bChance, benchSuccess: bSuccess };
    return { role, regular: success, event, rng: r.state() };
  }

  // M8 までの名前（レギュラーかどうかだけを返す形）。rollRole と同じ判定
  function rollRegular(input, rng, config) {
    return rollRole(input, rng, config);
  }

  // 部費ガチャの確率（M15、D-170・D-171 (3)）：modes[mode].luck.poorLuckProbs（あれば）か各行の prob。
  // 並びは schools.poorLuck と同じ。mode を省くと各行の prob
  function poorLuckProbs(mode, config) {
    const C = cfg(config);
    const table = C.schools.poorLuck;
    const luck = luckOf(mode, C);
    const probs = luck && Array.isArray(luck.poorLuckProbs) ? luck.poorLuckProbs : null;
    if (probs === null) return table.map((x) => x.prob);
    if (probs.length !== table.length) throw new Error('部費ガチャの確率の数が schools.poorLuck と違います: ' + mode);
    return probs.slice();
  }

  // 貧乏校のその年（年の始め、ゾーンの判定のあと）。
  // input：{ zoneYears, mode }（zoneYears はゾーンの判定のあとの年数。mode は M15 の寄せ方〔省くと寄せない〕）
  // 戻り値 { luck, growthMult, zoneYears, events, rng }：events は [poorLuck] か、大当たりでゾーン外なら
  //   [poorLuck, zone（enter、cause: 'jackpot'）]。poorLuck.zone は大当たりでゾーンに入ったときだけ true。
  //   M15（D-167 (3)）：poorLuck.probs はその年の抽選に使った確率（schools.poorLuck の並び。モードの寄せ方を入れたあと）
  function rollPoorLuck(input, rng, config) {
    const C = cfg(config);
    const r = core.rng.stream(rng);
    const table = C.schools.poorLuck;
    const probs = poorLuckProbs(input.mode, C);
    const l = table[r.weightedIndex(probs)];
    let zoneYears = input.zoneYears || 0;
    let zoneEvent = null;
    if (l.zone) {
      const z = core.zone.enterByJackpot(zoneYears);
      zoneYears = z.zoneYears;
      zoneEvent = z.event;
    }
    const events = [{ type: 'poorLuck', luck: l.id, growthMult: l.growthMult, zone: zoneEvent !== null, probs }];
    if (zoneEvent) events.push(zoneEvent);
    return { luck: l.id, growthMult: l.growthMult, zoneYears, events, rng: r.state() };
  }

  // 年の始めの抽選をまとめて行う（7節の 2〜4。yearStarted は呼ぶ側が先に出す）。
  // input：{ schoolType, stage, year, overall, regular, zoneYears, mode, abilities }
  // 戻り値 { role, regular, zoneYears, luck, schoolMult, events, rng }
  //   schoolMult はその年の練習の倍率（core.slot.spin の input.schoolMult に渡す）
  function yearStart(input, rng, config) {
    const C = cfg(config);
    const events = [];
    const reg = rollRole(input, rng, C);
    if (reg.event) events.push(reg.event);
    const z = core.zone.yearStart({ zoneYears: input.zoneYears, mode: input.mode, abilities: input.abilities }, reg.rng, C);
    if (z.event) events.push(z.event);
    let zoneYears = z.zoneYears;
    let luck = null;
    let next = z.rng;
    if (typeOf(input.schoolType, C).yearlyLuck) {
      const p = rollPoorLuck({ zoneYears, mode: input.mode }, next, C);
      luck = p.luck;
      zoneYears = p.zoneYears;
      next = p.rng;
      for (const e of p.events) events.push(e);
    }
    const schoolMult = practiceMult({ schoolType: input.schoolType, role: reg.role, luck }, C);
    return { role: reg.role, regular: reg.regular, zoneYears, luck, schoolMult, events, rng: next };
  }

  core.school = {
    isGuaranteed,
    regularBase,
    regularChance,
    benchBase,
    benchChance,
    roleChances,
    roleOf,
    tournamentFromYear,
    benchTournamentFromYear, // M15（D-168 (1)）
    tournamentEntry,
    playsGames,
    practiceMult,
    schoolLabel,
    suffixesOf,
    makeSchool,
    kidsSchool,
    makeOffer,
    rollOffers,
    startStage,
    rollRole,
    rollRegular,
    rollPoorLuck,
    poorLuckProbs, // M15（D-170・D-171）
    luckOf, // M15（D-171）
    yearStart,
  };
})(globalThis.Dopa);
