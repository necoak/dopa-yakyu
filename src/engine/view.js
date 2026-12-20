// 表示の補助（T-108）。Dopa.core.view（公開名 Dopa.view は public.js でつなぐ）
//
// docs/api.md 10節。規則は持たず、数値の見せ方だけを決める。
// - 能力・総合は切り捨てて見せ、ランクも切り捨てた値で決める（D-022。79.9 は A）
// - 名前（学年・特殊能力・ルート・指名順位・役の格・大会の段）は config から読む
// - M7（D-061〜D-065）：versionLabel・outcomeLabel・reelLine・tierLabel・tournamentFormat
// - M8（D-068・D-071）：teammateMatchLabel・bonusText
// - M9（D-074・D-076・D-078）：roleLabel・endingLabel
// - M9 の追加（T-918、D-081。企画書 テストプレイの反映 U4・U5・U7・U8・U10・U11）：growthBreakdown・gainNote・
//   abilityDescription・gradeShortLabel・stageWords・schoolTypeLabel・roleWarning、reelLine の role と球速の「最速更新」
// - M10（T-1001、D-095）：reelLine の stage（段階ごとの物差し。config.slot.reelStats.byStage）
// - M11（T-1103、D-107。企画書 テストプレイの反映 V4・V5・V6）：velocityKmh の stage（段階ごとの球速の式）、
//   reelLine の能力ランクでのずらし・公式戦に出られない年（role 'none'）・ベンチ入りの年の半分
// - M11（T-1106、D-109。企画書 テストプレイの反映 V9）：titles（結果カードの称号）・recordUpdates（名鑑の記録の更新）
// - M13（T-1302、D-121。企画書 改善の反映 W1）：sortTeammates・teammateFilters・teammateFilterMatch
// - M14（T-1403、D-151。企画書 改善の反映 X5）：rank の SS（切り捨てて101以上。config.stats.ranks の先頭）、
//   gainNote の第3引数 cap（能力ごとの上限）、velocityKmh の高校以上の上限170（config の値）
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

  // 'SS'〜'G'（切り捨てた値で決める。SS は101以上。M14、X5）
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

  // 自分のキーか（プロトタイプの名前〔toString など〕を表の引き当てに使わない）
  function has(obj, key) {
    return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
  }

  // 球速の表示（km/h、整数）：min(cap, floor(base + v × per))。
  // M11（T-1103、V5）：段階ごとの式（config.player.velocity.byStage。企画書「能力項目」の表）。
  // 小学 70 + v × 0.8（上限115）／中学 90 + v × 0.7（上限140）／高校・大学・社会人 110 + v × 0.5（上限170。M14 の X5 で
  // 160 から上げた。突破した球速 120 で 170）。
  // stage を省く・null・知らない段階なら byStage[config.player.velocity.defaultStage]（高校の行＝高校以降と
  // 同じ式。M10 までと同じ見え方）。M11（T-1110、PO の決定）で旧キー stats.velocityDisplay は消したので、
  // 既定もこの表から読む。
  // 2番目の引数が object なら config として読む（M10 までの呼び方 velocityKmh(v, config) も動く）
  function velocityKmh(v, stage, config) {
    if (stage !== null && typeof stage === 'object') {
      config = stage;
      stage = null;
    }
    const C = cfg(config);
    const vel = C.player.velocity;
    const byStage = vel ? vel.byStage : null;
    const row = (has(byStage, stage) ? byStage[stage] : null) || (vel && has(byStage, vel.defaultStage) ? byStage[vel.defaultStage] : null);
    if (!row) throw new Error('球速の表示の式がありません（config.player.velocity.byStage）');
    return Math.min(row.cap, Math.floor(row.base + v * row.per));
  }

  // '小1'〜'小6'、'中1'〜、'高1'〜、'大1'〜、'社会人1年目'〜（config.timeline.gradeLabels）
  function gradeLabel(stage, year, config) {
    const g = cfg(config).timeline.gradeLabels[stage];
    if (!g) throw new Error('知らない段階です: ' + stage);
    return g.prefix + year + g.suffix;
  }

  // 短い学年の呼び名（M9 の追加、T-918。U11）：gradeLabels[stage].short があれば short.prefix + 学年 + short.suffix
  // （社会人は '社1'〜）、なければ gradeLabel と同じ
  function gradeShortLabel(stage, year, config) {
    const C = cfg(config);
    const g = C.timeline.gradeLabels[stage];
    if (!g) throw new Error('知らない段階です: ' + stage);
    if (!g.short) return gradeLabel(stage, year, C);
    return g.short.prefix + year + g.short.suffix;
  }

  // 段階ごとのことば（M9 の追加、T-918。U11）：{ join, choose, place }（config.timeline.stageWords の写し）
  function stageWords(stage, config) {
    const W = cfg(config).timeline.stageWords;
    const w = Object.prototype.hasOwnProperty.call(W, stage) ? W[stage] : null;
    if (!w) throw new Error('知らない段階です: ' + stage);
    return { join: w.join, choose: w.choose, place: w.place };
  }

  // 学校の種類の段階ごとの呼び名（M9 の追加、T-918。U11）。School の label と同じ値（core.school.schoolLabel）
  function schoolTypeLabel(type, stage, config) {
    return core.school.schoolLabel(type, stage, cfg(config));
  }

  // 進学先を選ぶときに確認を出すか（M9 の追加、T-918。U8）：レギュラーもベンチ入りも schools.roleWarnBelow 未満なら true
  function roleWarning(roleChances, config) {
    const w = cfg(config).schools.roleWarnBelow;
    const rc = roleChances || {};
    return rc.regular < w && rc.bench < w;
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

  // 'ver 0.2' など（config.meta.versionPrefix + version。M7、D-061）
  function versionLabel(config) {
    const m = cfg(config).meta;
    return m.versionPrefix + m.version;
  }

  // 役の格の名前（config.slot.outcomes の label。M7、D-062）。知らない id はそのまま文字にする
  function outcomeLabel(id, config) {
    const o = cfg(config).slot.outcomes.find((x) => x.id === id);
    return o ? o.label : String(id);
  }

  // リールの「今年の成績」（M7、D-062・D-065。docs/api.md 10節）。reelLine(reel, position, role?, config?)。
  // reel は spin イベントのリール（stat・outcome・gain・before・after を読む）、position は state.player.position。
  // 戻り値 { stat, outcome, grade, metric, value, mark, text }。成績は config.slot.reelStats の表を
  // 役の並びの番号で引く（能力の値やランクとは関係しない）。肩力は捕手なら byPosition.catcher.arm。
  // 球速だけは value が伸びたあとの km/h。metric は km/h の表示が上がったとき（velocityKmh(after) > velocityKmh(before)）
  // だけ metric（最速更新）、そうでなければ metricNoGain（最速）（M9 の追加、U10。before がなければ M7 のとおり gain > 0）。
  // M9 の追加（T-918、U7）：role（spin イベントの role）が 'out'（ベンチ外）なら、どの能力も metric は
  // reelStats.practiceMetric（練習）、value は役の格の名前（試合の成績は出さない）。
  // 3番目の引数が object なら config として読む（M7 の呼び方 reelLine(reel, position, config)）
  // M10（T-1001、D-095）：reelLine(reel, position, role?, stage?, config?)。stage（spin イベントの stage）があれば、
  // 数を数える指標の成績を reelStats.byStage[stage][stat] から引く。表の引き方は 守備位置の表 → 段階の表 → byStat。
  // stage を省く・null・知らない段階なら byStat（高校の物差し）。3番目か4番目の引数が object なら config として読む
  // M11（T-1103。V4・V5・V6。企画書「リールの見せ方」）。どれも表示だけの変更で、伸びの量・確率・乱数には関係しない：
  // - V4：成績を引く段を reel.before（スピンの前の能力）のランクで1段ずらす（reelStats.rankShift）。
  //   upFrom（70。A 以上）以上なら1段上、downTo（39。E 以下）以下なら1段下、その間（B〜D）はその段のまま。
  //   表の両端は超えない。grade（格の名前）と mark（！・！！）はずらさない。before がない古いイベントはずらさない。
  //   球速と「練習」の年にはかけない
  // - V6：role に 'none'（その年は公式戦に出られない。spin イベントの playsGames が false）を渡せる。'out' と同じ
  //   「練習 ＜格＞」の出し方（ずらしもしない）
  // - V6：role が 'bench'（ベンチ入り）なら、数を数える指標（reelStats.countedStats）の数を半分にして切り捨てる
  //   （reelStats.benchHalf）。率の指標と球速、捕手の肩力（byPosition が先に当たる）はそのまま。
  //   順は「表を引く（守備位置 → 段階 → byStat）→ V4 のずらし → 半分」
  // - V5：球速は段階ごとの式（velocityKmh(値, stage)）。「最速更新」の比較も同じ段階の式で行う
  function reelLine(reel, position, role, stage, config) {
    if (role !== null && typeof role === 'object') {
      config = role;
      role = null;
      stage = null;
    } else if (stage !== null && typeof stage === 'object') {
      config = stage;
      stage = null;
    }
    const C = cfg(config);
    const outcomes = C.slot.outcomes;
    const index = outcomes.findIndex((x) => x.id === reel.outcome);
    if (index < 0) throw new Error('知らない役です: ' + reel.outcome);
    const o = outcomes[index];
    const R = C.slot.reelStats;
    const byPos = (has(R.byPosition, position) && R.byPosition[position]) || null;
    const posRow = (byPos && has(byPos, reel.stat) && byPos[reel.stat]) || null;
    const row = posRow || (has(R.byStat, reel.stat) ? R.byStat[reel.stat] : null);
    if (!row) throw new Error('成績の表がない能力です: ' + reel.stat);
    const byStage = (!posRow && R.byStage && has(R.byStage, stage) && R.byStage[stage]) || null;
    const stageValues = (byStage && has(byStage, reel.stat) && byStage[reel.stat]) || null;
    const values = stageValues || row.values;
    // 試合の成績を出さない年（ベンチ外 'out'、公式戦に出られない年 'none'）
    const practice = role === 'out' || role === 'none';
    let metric;
    let value;
    if (practice) {
      metric = R.practiceMetric;
      value = o.label;
    } else if (values === null) {
      // 球速（伸びたあとの km/h。段階ごとの式。V5）
      const up = typeof reel.before === 'number'
        ? velocityKmh(reel.after, stage, C) > velocityKmh(reel.before, stage, C)
        : reel.gain > 0;
      metric = up ? row.metric : row.metricNoGain;
      value = velocityKmh(reel.after, stage, C) + 'km/h';
    } else {
      metric = row.metric;
      value = values[shiftIndex(index, reel.before, values.length, R)];
      if (role === 'bench' && R.benchHalf && !posRow && isCounted(reel.stat, R)) value = halfCount(value);
    }
    const mark = o.mark;
    return { stat: reel.stat, outcome: o.id, grade: o.label, metric, value, mark, text: metric + ' ' + value + mark };
  }

  // V4（M11、T-1103）：成績を引く段をスピンの前の能力のランクで1段ずらした番号（表の両端は超えない）。
  // before が数でない（古いイベント）か rankShift がなければ、そのままの番号
  function shiftIndex(index, before, length, R) {
    const S = R.rankShift;
    if (!S || typeof before !== 'number') return index;
    let i = index;
    if (before >= S.upFrom) i += 1;
    else if (before <= S.downTo) i -= 1;
    return Math.max(0, Math.min(length - 1, i));
  }

  // V6（M11、T-1103）：数を数える指標か（reelStats.countedStats）
  function isCounted(stat, R) {
    const list = R.countedStats;
    return !!list && list.indexOf(stat) >= 0;
  }

  // V6（M11、T-1103）：数を半分にして切り捨てる（単位はそのまま。'7本' → '3本'）。数で始まらない成績はそのまま
  function halfCount(text) {
    return String(text).replace(/^\d+/, (n) => String(Math.floor(Number(n) / 2)));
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

  // {name} と {name%} を vars の値で埋める（M9 の追加、T-918）。数は小数2桁まで（末尾の0は付けない）、
  // {name%} は百分率（0.05 → '5%'）。負の数は '−'（全角のマイナス）で書く。vars にない名前はそのまま残す
  function numText(v) {
    const r = Math.round(v * 100) / 100;
    const t = String(r === 0 ? 0 : Math.abs(r));
    return r < 0 ? '\u2212' + t : t;
  }

  function fillText(template, vars) {
    return String(template).replace(/\{([A-Za-z0-9_]+)(%?)\}/g, (m, name, pct) => {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) return m;
      const v = vars[name];
      if (typeof v !== 'number') return String(v);
      return pct ? numText(v * 100) + '%' : numText(v);
    });
  }

  // 倍率の文字（M9 の追加、T-918）：'×' + 小数2桁まで（末尾の0は付けない）。1.0999999 → '×1.1'
  function multText(mult, C) {
    return C.slot.breakdownLabels.multPrefix + numText(mult);
  }

  // 伸びの倍率の内訳（docs/api.md 10節 growthBreakdown。M9 の追加、T-918。U4）。
  // 戻り値 { mult, rows: [{ id, label, mult, text, note, hidden }] }。行は school（学校と立場）・growthType（成長型）・
  // mode（モード）・teammates（チームメイト）、ゾーン中なら zone（倍率ではない。mult: null）。
  // mult が数の行の積は spinEvent.mult と同じ（multParts の4つ）。multInfo のない古いイベントは multParts から作れる行だけ
  // M9 の追加（T-921、D-084 (1)）：各行に hidden。成長型の行は multInfo.growthTypeRevealed === false（成長型がまだ
  //   分かっていない年）のとき true、ほかの行と、multInfo や growthTypeRevealed のない古いイベントは false。
  //   hidden の行も mult・text・note は内部の値のまま（数を伏せて「？」にするのは画面）
  function growthBreakdown(spinEvent, config) {
    const C = cfg(config);
    const L = C.slot.breakdownLabels;
    const e = spinEvent || {};
    const parts = e.multParts || {};
    const info = e.multInfo || null;
    const growthTypeHidden = !!info && info.growthTypeRevealed === false;
    const rows = [];
    const row = (id, label, mult, note, hidden) => {
      rows.push({ id, label, mult, text: typeof mult === 'number' ? multText(mult, C) : null, note: note || null, hidden: !!hidden });
    };

    let schoolLabelText = L.school;
    if (info && info.schoolType && e.stage) {
      const head = core.school.schoolLabel(info.schoolType, e.stage, C);
      let tail = null;
      if (info.poorLuck) {
        const l = C.schools.poorLuck.find((x) => x.id === info.poorLuck);
        tail = l ? l.label : String(info.poorLuck);
      } else if (info.role) {
        tail = roleLabel(info.role, C);
      }
      schoolLabelText = tail ? head + L.separator + tail : head;
    }
    row('school', schoolLabelText, parts.school);

    const plateauNote = info && info.plateau ? fillText(L.plateauNote, { delta: info.plateau }) : null;
    row('growthType', L.growthType, parts.growthType, plateauNote, growthTypeHidden);

    const modeId = info ? info.mode : null;
    const modeLabel = modeId && C.modes[modeId] ? fillText(L.mode, { mode: C.modes[modeId].label }) : L.modeUnknown;
    row('mode', modeLabel, parts.mode);

    const tLabel = info && typeof info.teammateBonus === 'number' ? fillText(L.teammates, { bonus: bonusText(info.teammateBonus) }) : L.teammatesUnknown;
    row('teammates', tLabel, parts.teammates);

    const zone = info ? info.zone : e.zone;
    if (zone) rows.push({ id: 'zone', label: L.zone, mult: null, text: fillText(L.zoneText, { mult: C.zone.tripleOrBetterMult }), note: null, hidden: false });

    return { mult: e.mult, rows: rows.filter((r) => r.id === 'zone' || typeof r.mult === 'number') };
  }

  // 「半減」「上限」の札の意味（M9 の追加、T-918。U4）。kind：'halved' | 'capped'。知らない kind は空文字。
  // M14（X5、docs/api.md 18.5）：gainNote(kind, mode, cap?, config?)。cap はその能力の上限（Dopa.engine.statCapOf の値。
  // 突破した能力は120）。省く・null なら modes[mode].statCap。3番目の引数が object なら config として読む
  // （M13 までの呼び方 gainNote(kind, mode, config) も動く）
  function gainNote(kind, mode, cap, config) {
    if (cap !== null && typeof cap === 'object') {
      config = cap;
      cap = null;
    }
    const C = cfg(config);
    const N = C.slot.gainNotes;
    if (kind === 'halved') return fillText(N.halved, { threshold: C.slot.highStatThreshold });
    if (kind === 'capped') {
      const m = C.modes[mode];
      if (!m) throw new Error('知らないモードです: ' + mode);
      return fillText(N.capped, { cap: typeof cap === 'number' && Number.isFinite(cap) ? cap : m.statCap });
    }
    return '';
  }

  // 特殊能力の効果の説明（M9 の追加、T-918。U5）。config の description の {…} に、その能力の行の値を差し込む。
  // 〇〇の才は {stat}（能力の名前）と {mult}（doubleOrBetterMult）。{threshold} は slot.highStatThreshold。知らない id は空文字
  function abilityDescription(id, config) {
    const C = cfg(config);
    const A = core.abilities;
    const kind = A.kindOf(id, C);
    const common = { threshold: C.slot.highStatThreshold };
    if (kind === 'talent') {
      const T = C.abilities.talent;
      const stat = A.talentStat(id);
      return fillText(T.description, Object.assign(common, { stat: C.player.statLabels[stat], mult: T.doubleOrBetterMult }));
    }
    if (kind === 'rare' || kind === 'minus') {
      const row = C.abilities[kind][id];
      return fillText(row.description, Object.assign(common, row));
    }
    return '';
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

  // ---------------------------------------------------------------------------
  // V9 の称号と記録の更新（M11、T-1106。docs/api.md 10節 titles・recordUpdates。D-109）
  //
  // 企画書 テストプレイの反映（M11）V9「結果カードに、条件を満たしたときだけ称号の小札」「指名漏れでも
  // 『最高総合更新！』は出す」。バランスには一切触らない（乱数を引かず、state も config の調整の対象の値も見ない）。
  // 条件は config.result.titles の表だけで決める（16節）
  // ---------------------------------------------------------------------------

  // 結果の state から、称号の条件を見るのに要る値を集める（phase: 'result' の state）
  function resultFacts(state, C) {
    const player = state.player || null;
    const ending = state.ending || null;
    const stages = state.career && Array.isArray(state.career.stages) ? state.career.stages : [];
    const top = C.tournament.tiers.length - 1;
    let topCount = 0;
    let topStreak = 0;
    const schoolTypes = {};
    const bestTiers = {};
    let draftCount = 0;
    for (const r of stages) {
      if (!r) continue;
      draftCount += core.save.careerDrafts(r).length;
      if (r.school && typeof r.stage === 'string') schoolTypes[r.stage] = r.school.type;
      let run = 0;
      let best = -1;
      for (const y of Array.isArray(r.years) ? r.years : []) {
        if (y && typeof y.tier === 'number' && y.tier > best) best = y.tier;
        if (y && y.tier === top) {
          topCount++;
          run++;
          if (run > topStreak) topStreak = run;
        } else {
          run = 0;
        }
      }
      if (typeof r.stage === 'string') bestTiers[r.stage] = best;
    }
    const values = player && player.stats ? Object.keys(player.stats).map((k) => player.stats[k]) : [];
    return {
      joined: !!ending && ending.type === 'joined',
      route: ending ? ending.route : null,
      draftRank: ending ? ending.draftRank : null,
      endingReason: ending ? (typeof ending.reason === 'string' ? ending.reason : ending.type) : null,
      topCount,
      topStreak,
      bestTiers,
      draftCount,
      maxStat: values.length ? Math.max.apply(null, values) : null,
      minStat: values.length ? Math.min.apply(null, values) : null,
      schoolTypes,
      abilityCount: player && Array.isArray(player.abilities) ? player.abilities.length : 0,
      genius: !!(player && player.genius),
    };
  }

  // tierAtLeast（{ tier, stages? }）：stages のどれかの段階で、大会の段が tier 以上に届いたか。
  // stages を省いたら全段階。段の意味は段階で違うので（高校の段2は「地方優勝＝全国出場」、大学の段2は「リーグ2位」）、
  // 段階をしぼれるようにしてある
  function reachedTier(f, cond) {
    const keys = Array.isArray(cond.stages) ? cond.stages : Object.keys(f.bestTiers);
    return keys.some((st) => typeof f.bestTiers[st] === 'number' && f.bestTiers[st] >= cond.tier);
  }

  // 称号1つの条件を満たすか（config.result.titles の行。書いてある条件だけを見る）
  function titleMatches(row, f) {
    if (row.joined === true && !f.joined) return false;
    if (Array.isArray(row.routes) && !row.routes.includes(f.route)) return false;
    if (typeof row.draftRankAtMost === 'number' && !(Number.isInteger(f.draftRank) && f.draftRank <= row.draftRankAtMost)) return false;
    if (typeof row.topTierCount === 'number' && f.topCount < row.topTierCount) return false;
    if (typeof row.topTierStreak === 'number' && f.topStreak < row.topTierStreak) return false;
    if (row.tierAtLeast && !reachedTier(f, row.tierAtLeast)) return false;
    if (Array.isArray(row.endingReasons) && !row.endingReasons.includes(f.endingReason)) return false;
    if (typeof row.minDrafts === 'number' && f.draftCount < row.minDrafts) return false;
    if (typeof row.anyStatAtLeast === 'number' && !(f.maxStat !== null && f.maxStat >= row.anyStatAtLeast)) return false;
    if (typeof row.allStatsAtLeast === 'number' && !(f.minStat !== null && f.minStat >= row.allStatsAtLeast)) return false;
    if (row.schoolTypes && !row.schoolTypes.types.includes(f.schoolTypes[row.schoolTypes.stage])) return false;
    if (typeof row.minAbilities === 'number' && f.abilityCount < row.minAbilities) return false;
    if (row.genius === true && !f.genius) return false;
    return true;
  }

  // 結果カードに出す称号（docs/api.md 10節 titles）。条件を満たしたものだけを config.result.titles の順で返す。
  // phase が 'result' でなければ空の配列。入団した周回だけでなく、引退・指名漏れの周回でも返す（V9 の趣旨）
  function titles(state, config) {
    const C = cfg(config);
    if (state === null || typeof state !== 'object') throw new Error('状態がありません');
    if (state.phase !== 'result') return [];
    const rows = C.result.titles;
    const f = resultFacts(state, C);
    const met = {};
    for (const row of rows) met[row.id] = titleMatches(row, f);
    const out = [];
    for (const row of rows) {
      if (!met[row.id]) continue;
      if (Array.isArray(row.hiddenBy) && row.hiddenBy.some((id) => met[id])) continue;
      out.push({ id: row.id, label: row.label, note: row.note });
    }
    return out;
  }

  // その周回の総合（保存する選手は保存データと同じ丸めた値、引退・指名漏れは同じ丸め方で出した値）
  function resultOverall(state, C) {
    if (state.result && typeof state.result.overall === 'number') return state.result.overall;
    if (!state.player || !state.player.stats) return null;
    return core.save.round(overall(state.player.stats), C);
  }

  // 名鑑の記録を超えたか（docs/api.md 10節 recordUpdates。D-109）。records は Dopa.save.rosterRecords(...)。
  // 名鑑が空（bestOverall が null）のときは、総合があれば更新とする。指名漏れ・引退の周回でも出す（保存はしない）
  function recordUpdates(state, records, config) {
    const C = cfg(config);
    if (state === null || typeof state !== 'object') throw new Error('状態がありません');
    const none = { bestOverall: false, bestRank: false, championship: false };
    if (state.phase !== 'result') return none;
    const r = records && typeof records === 'object' ? records : {};
    const f = resultFacts(state, C);
    const ov = resultOverall(state, C);
    const best = typeof r.bestOverall === 'number' ? r.bestOverall : null;
    const rank = typeof r.bestRank === 'number' ? r.bestRank : null;
    const champs = typeof r.championships === 'number' ? r.championships : 0;
    return {
      bestOverall: typeof ov === 'number' && (best === null || ov > best),
      bestRank: Number.isInteger(f.draftRank) && (rank === null || f.draftRank < rank),
      championship: f.topCount > 0 && f.topCount > champs,
    };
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

  // チームメイト選択の並び（M13、W1。docs/api.md 10節）。相性のあとのボーナス → 評価 → 新しい順 → 元の並び
  function sortTeammates(player, players, config) {
    return core.teammates.sortFor(player, players, cfg(config));
  }

  // 絞り込みのボタンの並び [{ id, label }]（M13、W1）
  function teammateFilters(config) {
    return core.teammates.filterList(cfg(config));
  }

  // その選手が絞り込みに入るか（M13、W1）。知らない区分は 'all'
  function teammateFilterMatch(player, savedPlayer, filterId, config) {
    return core.teammates.filterMatch(player, savedPlayer, filterId, cfg(config));
  }

  // ---------------------------------------------------------------------------
  // W4 の共有の文（M13、T-1306。docs/api.md 10節 shareText。D-123）
  // 言い回しは config.share。URL は含めない（UI が実行時の location から足す）。乱数を引かず state に触らない
  // ---------------------------------------------------------------------------

  // 結果の文の終わり方のキー：Ending.reason（joined・quit・lastDraft・released）。reason のない古い形は
  // type から（joined → joined、それ以外 → retired）
  function shareReason(ending, T) {
    const reason = typeof ending.reason === 'string' ? ending.reason : null;
    if (reason !== null && has(T, reason)) return reason;
    return ending.type === 'joined' ? 'joined' : 'retired';
  }

  // 結果の文に埋める値。総合とランクは結果カードと同じ（入団は保存データの総合、引退は能力から出した総合を切り捨て）
  function shareVars(state, C) {
    const p = state.player;
    const e = state.ending;
    const pos = has(C.player.positions, p.position) ? C.player.positions[p.position].label : String(p.position);
    const ov = state.result && typeof state.result.overall === 'number' ? state.result.overall : overall(p.stats);
    const vars = {
      name: String(p.name),
      position: pos,
      route: '',
      rank: '',
      age: typeof e.draftAge === 'number' ? String(e.draftAge) : '',
      grade: '',
      overall: String(statValue(ov)),
      overallRank: rank(ov, C),
    };
    if (typeof e.route === 'string' && has(C.draft.routeLabels, e.route)) vars.route = C.draft.routeLabels[e.route];
    if (Number.isInteger(e.draftRank)) vars.rank = draftRankLabel(e.draftRank, C);
    const rel = e.release && typeof e.release === 'object' ? e.release : null;
    if (rel && has(C.timeline.gradeLabels, rel.stage) && Number.isInteger(rel.year)) vars.grade = gradeLabel(rel.stage, rel.year, C);
    return vars;
  }

  // 共有する文（docs/api.md 10節 shareText）。kind：'title'（タイトルの文）か 'result'（phase: 'result' の結果の文）
  function shareText(kind, state, config) {
    const C = cfg(config);
    const S = C.share;
    let text;
    if (kind === 'title') {
      text = S.titleText;
    } else if (kind === 'result') {
      if (state === null || typeof state !== 'object') throw new Error('状態がありません');
      if (state.phase !== 'result' || !state.ending || !state.player) throw new Error('結果の局面ではありません（phase: ' + state.phase + '）');
      const T = S.resultTexts;
      text = fillText(T[shareReason(state.ending, T)], shareVars(state, C));
    } else {
      throw new Error('知らない共有の種類です: ' + kind);
    }
    return text + ' ' + S.hashtag;
  }

  core.view = {
    statValue,
    rank,
    overall,
    overallRank,
    velocityKmh,
    gradeLabel,
    gradeShortLabel,
    stageWords,
    schoolTypeLabel,
    roleWarning,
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
    growthBreakdown,
    gainNote,
    abilityDescription,
    routeLabel,
    draftRankLabel,
    titles, // M11（T-1106、V9・D-109）
    recordUpdates, // M11（T-1106、V9・D-109）
    sortPlayers,
    // M13（W1、T-1302、D-121）：チームメイト選択の並び・絞り込み（中身は src/engine/teammates.js）
    sortTeammates,
    teammateFilters,
    teammateFilterMatch,
    shareText, // M13（W4、T-1306、D-123）
  };
})(globalThis.Dopa);
