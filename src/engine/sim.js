// 自動プレイとバランス検証の集計（T-108、T-109）。Dopa.core.sim（公開名 Dopa.sim は public.js でつなぐ）
//
// docs/api.md 14節（Dopa.sim）、12節（fixtures が smart の autoAction で進める）
// docs/dev-plan.md 5節「バランス検証の2段階」（段階1の3基準、段階2の不変条件 I1〜I10）
// 企画書：バランス設計 ＞ 試算の前提（進学先の選び方）、最強の選手が生まれる筋道、進学先の選び分け、
//         ルートごとの結果 / 難易度モード ＞ 試算の結果
//
// autoAction(state, opts, config)：いまの pending に対する行動を返す（state は書き換えない、乱数も進めない）
//   opts：{ policy: 'smart' | 'random', mode, teammates, forcedSchools, name, position }
//   - chooseMode：opts.mode（既定 normal）
//   - createPlayer：名前 opts.name（既定 config.sim.autoPlayerName）、守備位置 opts.position
//     （既定は config.sim.autoPosition、それも null なら pending.positions の seed % 個数 番目。docs/api.md 12節）
//   - chooseTeammates：opts.teammates（既定は空）
//   - chooseSchool：forcedSchools[stage] が候補にあればそれ。なければ
//     smart：総合 − その段階のレギュラーの基準 で config.sim.schoolChoice のしきい値と好みの順に選ぶ（参照シミュレーションの choose）
//     random：候補から等確率（乱数は state.seed と state.rng から作った別の乱数。state の乱数は進めない）
//   - decideDraft（M6、D-054）：smart は指名なら join、指名漏れなら continue（指名率などの不変条件の測り方を
//     M5 までと同じにする。M9：高卒社会人の3・4年目の指名漏れも continue＝続ける）。random は pending.options から等確率で1つ（乱数の取り方は random の進学先選びと同じ）
//   - そのほか：{ type: pending.type }
//
// playOne(opts, config)：newGame から autoAction で最後まで進める。
//   opts.rerollBest が回数 N（1以上の整数）なら（M14、X3、D-150 (6)。参考の測定だけ）、選手を作った直後に N 回引き直し
//   （M16 の Q1：引き直しの上限がなくなったので、回数は config.sim.rerollBest.counts で決める。D-183 (4)。上限が数で
//   N 回に届かなければ使い切ったところで止める）、最初の抽選と引き直しの中から天才型 → 初期の総合 → （才の数 − マイナスの数）
//   の順でいちばんよい抽選（同じなら先の抽選）の state から続ける（pickBestDraw。ゲームでは前の抽選に戻れないので、届く上限の参考）。
//   ふだん（rerollBest なし）は引き直さない（不変条件は引き直さない選手で測る）
//   opts.forcedSchoolsStrict が true なら、forcedSchools の種類が候補になくても、候補の最後の1枚をその種類に
//   差し替えてから選ぶ（参照シミュレーションの school 分析と同じく「4種類を固定して選ばせる」ため。sim 専用）
//
// 集計（run・overview・schools）：
//   i 人目は seed + i で1プレイ。1人ごとの記録（下の PlayerRecord）を列ごとの配列（Acc）にためてから、
//   finish でまとめて集計する。足し算は必ず人の順に行うので、分けて計算しても（ブラウザの job、
//   tools/sim.mjs の並列）同じ seed なら同じ結果になる
//
//   PlayerRecord：route（ROUTE_KEYS の番号。入団したドラフトの種類、引退は undrafted。state.ending から）、
//     overall（最終総合。入団した人は入団時の伸び〔D-056〕のあと。小数のまま）、
//     evalScore（補正後の評価 = 最終総合 + 伸びしろ補正。引退は null〔保存しないので評価はない〕）、genius、eliteYear1（高校の強豪で1年からレギュラー）、
//     hsWins（高校での全国優勝の回数）、hsStreak（高校での全国優勝の最長連続）、
//     hIn（高校の進学先を選ぶときの総合 = 高校入学時の総合）、h3（高校ドラフトのときの総合）。
//     M9（D-078）：hsWins・hsStreak はベンチ入りで出た大会も数える（チームとして勝った大会）。
//     hsWinsReg・hsStreakReg はレギュラーで出た大会だけ（参考）。endReason（ENDINGS の番号）、draftAge（最後に受けた
//     ドラフトの年齢）、workStage（入った社会人の段階 WORK_STAGES の番号、入っていなければ −1）、relStage・relYear
//     （戦力外になった段階の WORK_STAGES の番号と学年。戦力外でなければ −1 と 0）、roleCode（段階ごとの立場の年数を
//     7進数で詰めた数。段階 i・立場 j の年数が 7^(i×3+j) の桁。1段階は最長6年なので桁があふれない）。
//     M14（X5、D-152 (3)）：breaks（最後の state で突破していた能力の数。player.breakthroughs の長さ）
//
// M15（D-172 (1)。docs/api.md 19.6）：PlayerRecord に kidsRoles（小学の学年ごとの立場を3進数で詰めた数。小 y の立場
//   ROLES の番号が 3^(y−1) の桁。記録のない学年は数えない〔kidsYears〕）・kidsYears（小学の年数）・kidsTours（小学で出た大会の数）・
//   tierCode（全段階で出た大会の段ごとの回数を TIER_BASE 進数で詰めた数）・luckCode（部費ガチャの段階ごとの年数を
//   LUCK_BASE 進数で詰めた数。段階は config.schools.poorLuck の並び）を足した。SimReport.extra.m15 に、小学の学年ごとの
//   立場の割合（天才型・天才型でない選手・全体）、小学で出た大会の回数の分布、大会の段の分布、部費ガチャの段階ごとの年数。
//   stage2 の戻り値の m15Goals に「M15 の目標」（Y2a・Y2b・Y2c・Y2d・Y4a・Y4b・Y5・N1）の合否
//
// M16（D-187 (1)・D-188 (2)。docs/api.md 20.4）：PlayerRecord に zoneYears（ゾーンの年の数）・zoneEligibleYears（そのうち判定の
//   対象の年：ケガの年でなく、スピンの前に core.slot.zoneCandidates が1つ以上ある年）・zoneHitYears（対象の年のうち特大以上の
//   リールが1本以上あった年）・zoneBoosts（保証が起きた年）・zoneBoostGainSum（保証で置き換えたリールの gain の和）・
//   zoneBoostSmall（そのうち gain が m16Reference.smallGain 未満の年）・zoneGainSum（ゾーンの年の全リールの gain の和）・
//   abilityCount（最後に持っている特殊能力の数。マイナスを含む）を足した。SimReport.extra.m16 に特殊能力の数の分布とゾーンの年の
//   集計。stage2 の戻り値の m16Goals に「M16 の目標」（Q3）の合否。stage2Plan の reference に参考の行（3モード ×
//   config.sim.referenceTeammateBonuses）、rerollBest は config.sim.rerollBest.counts の回数ごとに1行
//
// M14 の目標（D-152 (2)(3)。docs/api.md 18.9）：stage2 の戻り値の goals に、X4a（上位1%の 通常 − 接待）・
//   X4b（通常 − 超接待）・X5（通常 +9% で突破した選手の割合）の合否。I1〜I10 の items・pass とは別に数える。
//   SimReport.extra.breakthrough に突破した選手の人数・割合・内訳（天才型・強豪の1年レギュラー・両方の割合）
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  // 1プレイの行動の数の上限（無限ループよけ。ゲームの数値ではない。1プレイは多くても40回ほど）
  const MAX_STEPS = 500;
  const ROUTE_KEYS = ['high', 'university', 'workHigh', 'workUniv', 'undrafted'];
  const UNDRAFTED = ROUTE_KEYS.indexOf('undrafted');
  const COLUMNS = [
    'route', 'overall', 'evalScore', 'genius', 'eliteYear1', 'hsWins', 'hsStreak', 'hIn', 'h3',
    // M9（D-078）
    'hsWinsReg', 'hsStreakReg', 'endReason', 'draftAge', 'workStage', 'relStage', 'relYear', 'roleCode',
    // M14（X5）
    'breaks',
    // M14（T-1405、D-157 (4)）：段階ごとの突破の回数（イベントの数）と突破した能力の数。BREAK_BASE 進数で段階ごとに詰める
    'breakEvents', 'breakStats',
    // M15（D-172 (1)）：小学の学年ごとの立場・小学の年数・小学で出た大会の数・大会の段ごとの回数・部費ガチャの段階ごとの年数
    'kidsRoles', 'kidsYears', 'kidsTours', 'tierCode', 'luckCode',
    // M16（D-187 (1)・D-188 (2)）：ゾーンの年の保証の集計と、最後に持っている特殊能力の数
    'zoneYears', 'zoneEligibleYears', 'zoneHitYears', 'zoneBoosts', 'zoneBoostGainSum', 'zoneBoostSmall', 'zoneGainSum', 'abilityCount',
  ];
  // 終わり方の理由（docs/api.md 4節 Ending.reason。M9）と、社会人の段階、立場の並び（集計の番号）
  const ENDINGS = ['joined', 'quit', 'lastDraft', 'released'];
  const WORK_STAGES = ['workHigh', 'workUniv'];
  const ROLES = ['regular', 'bench', 'out'];
  const ROLE_BASE = 7;
  // 段階ごとの突破の数を詰める進数（1段階の年数と能力の数〔6〕より大きい数。集計の番号で、ゲームの数値ではない）
  const BREAK_BASE = 8;
  // M15：小学の段階（config の識別子）と、大会の段・部費ガチャの段階ごとの回数を詰める進数（1プレイの大会は最多で
  // 6 + 3 + 3 + 4 + 5 = 21 回、無名校の年は最多で 3 + 3 + 4 + 5 = 15 年なので、桁があふれない。集計の番号で、ゲームの数値ではない）
  const ELEMENTARY = 'elementary';
  const TIER_BASE = 32;
  const LUCK_BASE = 16;
  // 高校の段階と、強豪の種類の識別子（config の識別子。docs/api.md 3節）
  const HIGH = 'high';
  const ELITE = 'elite';
  const NATIONAL_WIN = 'nationalWin';
  // 判定の境目で小数の誤差を吸収する幅（ゲームの数値ではない）。0.29 − 0.30 が −0.0100…01 になる類い
  const EPS = 1e-9;

  function cfg(config) {
    return config || Dopa.config;
  }

  // ---------------------------------------------------------------------------
  // 自動の行動
  // ---------------------------------------------------------------------------

  function chooseSmart(state, C) {
    const pending = state.pending;
    const types = pending.offers.map((o) => o.school.type);
    const sc = C.sim.schoolChoice;
    const diff = core.draft.overall(state.player.stats) - C.schools.regularBase[pending.stage];
    const t = sc.thresholds;
    const want = diff >= t.elite ? 'elite' : diff >= t.rising ? 'rising' : diff >= t.public ? 'public' : 'poor';
    for (const type of sc.preference[want]) {
      const i = types.indexOf(type);
      if (i >= 0) return i;
    }
    return 0;
  }

  // 0〜count−1 の番号を1つ。state の乱数とは別の流れ（seed と今の乱数の状態から作る）。state.rng は進めない
  function randomIndex(state, count) {
    const r = core.rng.stream(core.rng.create((state.seed ^ state.rng.b) >>> 0));
    return r.int(0, count - 1);
  }

  function chooseRandom(state) {
    return randomIndex(state, state.pending.offers.length);
  }

  // decideDraft の自動の選択。smart：指名なら入団（choices.drafted の1つ目）、指名漏れなら進む（choices.undrafted の2つ目）
  function decideDraftChoice(state, policy, C) {
    const p = state.pending;
    if (policy === 'random') return p.options[randomIndex(state, p.options.length)];
    const ch = C.draft.choices;
    return p.drafted ? ch.drafted[0] : ch.undrafted[1];
  }

  function autoAction(state, opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const pending = state && state.pending;
    if (!pending) return null;
    switch (pending.type) {
      case 'chooseMode':
        return { type: 'chooseMode', mode: o.mode || pending.modes[0] };
      case 'createPlayer':
        return {
          type: 'createPlayer',
          name: o.name || C.sim.autoPlayerName,
          position: o.position || C.sim.autoPosition || pending.positions[state.seed % pending.positions.length],
        };
      case 'chooseTeammates':
        return { type: 'chooseTeammates', teammates: (o.teammates || []).slice() };
      case 'chooseSchool': {
        const forced = o.forcedSchools && o.forcedSchools[pending.stage];
        const types = pending.offers.map((x) => x.school.type);
        if (forced && types.includes(forced)) return { type: 'chooseSchool', index: types.indexOf(forced) };
        const index = o.policy === 'random' ? chooseRandom(state) : chooseSmart(state, C);
        return { type: 'chooseSchool', index };
      }
      case 'decideDraft':
        return { type: 'decideDraft', choice: decideDraftChoice(state, o.policy, C) };
      default:
        return { type: pending.type };
    }
  }

  // 候補に type がなければ、最後の候補をその種類に差し替える（s をその場で書き換える。sim 専用）
  function forceOffer(s, type, C) {
    const offers = s.pending.offers;
    if (offers.some((x) => x.school.type === type)) return;
    const i = offers.length - 1;
    const old = offers[i].school;
    const school = core.school.makeSchool(type, old.stage, old.name, C);
    offers[i] = core.school.makeOffer(i, school, core.draft.overall(s.player.stats), C, { mode: s.mode });
  }

  // 抽選のよさ（M14、X3、D-150 (6)）：[天才型か, 初期の総合, 才の数 − マイナスの数]。大きいほどよい
  function drawKey(player, C) {
    let talents = 0;
    for (const a of player.abilities) {
      const kind = core.abilities.kindOf(a.id, C);
      if (kind === 'minus') talents--;
      else if (kind) talents++;
    }
    return [player.genius ? 1 : 0, core.draft.overall(player.initialStats), talents];
  }

  function betterDraw(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  }

  // 引き直しの回数（rerollBest）を読む。1以上の整数でなければ例外（M16：上限なしで無限に回さないため、回数は必ず決める）
  function rerollCountOf(v) {
    if (!Number.isInteger(v) || v < 1) throw new Error('rerollBest は引き直しの回数（1以上の整数）にしてください: ' + v);
    return v;
  }

  // 選手を作った直後の state（phase 'teammates'）から count 回引き直し（引き直せなくなったらそこまで）、
  // いちばんよい抽選の state を返す（s は変えない）。M16（D-183 (4)・D-188 (1)）：上限なし（player.reroll.max が null）でも
  // count の回数で必ず止める。引き直せるかは pending.canReroll（core.game.rerollInfo）
  function pickBestDraw(s, count, C) {
    const times = rerollCountOf(count);
    let best = s;
    let bestKey = drawKey(s.player, C);
    let cur = s;
    for (let k = 0; k < times && cur.pending.canReroll; k++) {
      cur = core.game.step(cur, { type: 'reroll' }, C).state;
      const key = drawKey(cur.player, C);
      if (betterDraw(key, bestKey)) {
        best = cur;
        bestKey = key;
      }
    }
    return best;
  }

  // M16（D-187 (1)・D-188 (2)）：ゾーンの年の集計（PlayerRecord の zone…）の入れ物
  function emptyZone() {
    return { zoneYears: 0, zoneEligibleYears: 0, zoneHitYears: 0, zoneBoosts: 0, zoneBoostGainSum: 0, zoneBoostSmall: 0, zoneGainSum: 0 };
  }

  // 特大以上の役の識別子（slot.tripleOrBetterFrom から後ろ）。outcomes の配列ごとに覚えておく
  const tripleIdsCache = new WeakMap();
  function tripleIdsOf(C) {
    const outcomes = C.slot.outcomes;
    let set = tripleIdsCache.get(outcomes);
    if (!set) {
      const from = outcomes.findIndex((x) => x.id === C.slot.tripleOrBetterFrom);
      set = new Set(outcomes.slice(from).map((x) => x.id));
      tripleIdsCache.set(outcomes, set);
    }
    return set;
  }

  // 1回のスピンをゾーンの年の集計に足す（z をその場で書き換える）。candidates はスピンの前の core.slot.zoneCandidates の数
  function addZoneSpin(z, e, candidates, C) {
    if (!e || !e.zone) return;
    z.zoneYears++;
    let gain = 0;
    for (const reel of e.reels) gain += reel.gain;
    z.zoneGainSum += gain;
    if (!e.injured && candidates > 0) {
      z.zoneEligibleYears++;
      const triple = tripleIdsOf(C);
      if (e.reels.some((reel) => triple.has(reel.outcome))) z.zoneHitYears++;
    }
    if (e.zoneBoost) {
      const reel = e.reels.find((x) => x.stat === e.zoneBoost);
      z.zoneBoosts++;
      z.zoneBoostGainSum += reel.gain;
      if (reel.gain < C.sim.m16Reference.smallGain) z.zoneBoostSmall++;
    }
  }

  // newGame から最後まで進めた state と、高校入学時の総合（hIn）と、ゾーンの年の集計（zone。M16）
  function playTracked(o, C) {
    const g = core.game;
    // newGame の state は新しく作ったものなので、写さずにその場で進めてよい
    let s = g.newGame({ seed: o.seed, now: o.now || 0, id: o.id, teammateBonus: o.teammateBonus }, C).state;
    let hIn = null;
    const zone = emptyZone();
    for (let i = 0; s.phase !== 'result'; i++) {
      if (i >= MAX_STEPS) throw new Error('自動プレイが終わりません（seed ' + o.seed + '）');
      // M14（X3）：参考の「いちばんよい抽選」（opts.rerollBest。ふだんは通らない）
      if (o.rerollBest && s.pending.type === 'chooseTeammates' && s.setup.rerolls === 0) s = pickBestDraw(s, o.rerollBest, C);
      if (s.pending.type === 'chooseSchool') {
        if (s.pending.stage === HIGH) hIn = core.draft.overall(s.player.stats);
        const forced = o.forcedSchools && o.forcedSchools[s.pending.stage];
        if (forced && o.forcedSchoolsStrict) forceOffer(s, forced, C);
      }
      const action = autoAction(s, o, C);
      // M16（D-188 (2)）：判定の対象の年は、スピンの前の値と上限で数える（乱数は引かない）
      const zoneSpin = action.type === 'spin' && s.career && s.career.zoneYears > 0;
      const candidates = zoneSpin ? core.slot.zoneCandidates(s.player, s.mode, C).length : 0;
      const events = g.apply(s, action, C);
      if (zoneSpin) addZoneSpin(zone, events.find((e) => e.type === 'spin'), candidates, C);
    }
    return { state: s, hIn, zone };
  }

  // newGame から autoAction で最後まで進める。戻り値 { state, saved }（saved は SavedPlayer、引退なら null）
  // opts：{ seed, now, id, teammateBonus, forcedSchoolsStrict } と autoAction の opts
  function playOne(opts, config) {
    const s = playTracked(opts || {}, cfg(config)).state;
    return { state: s, saved: s.result };
  }

  // ---------------------------------------------------------------------------
  // 1人の記録と、列ごとの配列（Acc）
  // ---------------------------------------------------------------------------

  function tierIndex(id, C) {
    const i = C.tournament.tiers.findIndex((t) => t.id === id);
    if (i < 0) throw new Error('config.tournament.tiers にない段です: ' + id);
    return i;
  }

  // 高校の全国優勝の回数と最長の連続。onlyRegular なら レギュラーで出た年だけを勝ちに数える
  function winsOf(years, win, onlyRegular) {
    let wins = 0;
    let streak = 0;
    let run = 0;
    for (const y of years) {
      if (y.tier === win && (!onlyRegular || y.role === undefined || y.role === 'regular')) {
        wins++;
        run++;
        if (run > streak) streak = run;
      } else {
        run = 0;
      }
    }
    return { wins, streak };
  }

  // 段階ごとの立場の年数を7進数で詰めた数（上の説明）
  function roleCodeOf(stages, C) {
    const keys = Object.keys(C.timeline.stages);
    let code = 0;
    for (const r of stages) {
      const si = keys.indexOf(r.stage);
      for (const y of r.years) {
        const ri = ROLES.indexOf(y.role);
        if (si < 0 || ri < 0) continue;
        code += Math.pow(ROLE_BASE, si * ROLES.length + ri);
      }
    }
    return code;
  }

  // 段階ごとの突破の回数（イベントの数）と突破した能力の数を BREAK_BASE 進数で詰めた数（段階は timeline.stages の順）
  function breakCodesOf(stages, C) {
    const keys = Object.keys(C.timeline.stages);
    let events = 0;
    let stats = 0;
    for (const r of stages) {
      const si = keys.indexOf(r.stage);
      if (si < 0) continue;
      for (const y of r.years) {
        if (!y.breakthrough || y.breakthrough.length === 0) continue;
        events += Math.pow(BREAK_BASE, si);
        stats += y.breakthrough.length * Math.pow(BREAK_BASE, si);
      }
    }
    return { events, stats };
  }

  // 詰めた数から段階ごとの数を取り出す
  function unpackBreaks(code, si) {
    return Math.floor(code / Math.pow(BREAK_BASE, si)) % BREAK_BASE;
  }

  // M15（D-172 (1)）：小学の学年ごとの立場（3進数）・年数・出た大会の数、全段階の大会の段ごとの回数、部費ガチャの段階ごとの年数
  function m15CodesOf(stages, C) {
    let kidsRoles = 0;
    let kidsYears = 0;
    let kidsTours = 0;
    let tierCode = 0;
    let luckCode = 0;
    const lucks = C.schools.poorLuck.map((l) => l.id);
    for (const r of stages) {
      for (const y of r.years) {
        if (r.stage === ELEMENTARY) {
          const ri = ROLES.indexOf(y.role);
          if (ri >= 0 && y.year >= 1) {
            kidsRoles += ri * Math.pow(ROLES.length, y.year - 1);
            kidsYears = Math.max(kidsYears, y.year);
          }
          if (y.tier !== null && y.tier !== undefined) kidsTours++;
        }
        if (y.tier !== null && y.tier !== undefined && y.tier >= 0) tierCode += Math.pow(TIER_BASE, y.tier);
        const li = y.luck ? lucks.indexOf(y.luck) : -1;
        if (li >= 0) luckCode += Math.pow(LUCK_BASE, li);
      }
    }
    return { kidsRoles, kidsYears, kidsTours, tierCode, luckCode };
  }

  // 最後まで進めた state から PlayerRecord を作る。zone は playTracked のゾーンの年の集計（M16。省くと0）
  function recordOf(s, hIn, C, zone) {
    const z = zone || emptyZone();
    const ending = s.ending;
    const joined = ending.type === 'joined';
    const route = joined ? ROUTE_KEYS.indexOf(ending.route) : UNDRAFTED;
    const overall = core.draft.overall(s.player.stats);
    const evalScore = joined ? overall + core.teammates.potentialAdjustOf(s.result, C) : null;
    const high = s.career.stages.find((r) => r.stage === HIGH);
    const win = tierIndex(NATIONAL_WIN, C);
    const all = winsOf(high.years, win, false);
    const reg = winsOf(high.years, win, true);
    const work = s.career.stages.find((r) => WORK_STAGES.includes(r.stage));
    const rel = ending.release;
    const bc = breakCodesOf(s.career.stages, C);
    const m15 = m15CodesOf(s.career.stages, C);
    const reasonKey = ending.reason || (joined ? 'joined' : 'quit');
    return {
      route,
      overall,
      evalScore,
      genius: s.player.genius ? 1 : 0,
      eliteYear1: high.school.type === ELITE && high.regularYear === 1 ? 1 : 0,
      hsWins: all.wins,
      hsStreak: all.streak,
      hIn,
      h3: high.draft.scout.average,
      hsWinsReg: reg.wins,
      hsStreakReg: reg.streak,
      endReason: ENDINGS.indexOf(reasonKey),
      draftAge: ending.draftAge,
      workStage: work ? WORK_STAGES.indexOf(work.stage) : -1,
      relStage: rel ? WORK_STAGES.indexOf(rel.stage) : -1,
      relYear: rel ? rel.year : 0,
      roleCode: roleCodeOf(s.career.stages, C),
      breaks: core.slot.breakthroughsOf(s.player).length,
      breakEvents: bc.events,
      breakStats: bc.stats,
      kidsRoles: m15.kidsRoles,
      kidsYears: m15.kidsYears,
      kidsTours: m15.kidsTours,
      tierCode: m15.tierCode,
      luckCode: m15.luckCode,
      zoneYears: z.zoneYears,
      zoneEligibleYears: z.zoneEligibleYears,
      zoneHitYears: z.zoneHitYears,
      zoneBoosts: z.zoneBoosts,
      zoneBoostGainSum: z.zoneBoostGainSum,
      zoneBoostSmall: z.zoneBoostSmall,
      zoneGainSum: z.zoneGainSum,
      abilityCount: (s.player.abilities || []).length,
    };
  }

  function emptyAcc() {
    const acc = {};
    for (const k of COLUMNS) acc[k] = [];
    return acc;
  }

  function pushRecord(acc, rec) {
    for (const k of COLUMNS) acc[k].push(rec[k]);
  }

  // b を a の後ろにつなぐ（a をその場で書き換えて返す）。人の順を保つ
  function mergeAcc(a, b) {
    for (const k of COLUMNS) {
      const dst = a[k];
      const src = b[k];
      for (let i = 0; i < src.length; i++) dst.push(src[i]);
    }
    return a;
  }

  // 集計の条件（RunSpec）。opts：{ n, seed, mode, teammateBonus, policy, forcedSchools, forcedSchoolsStrict }
  function specOf(opts, C) {
    const o = opts || {};
    const spec = {
      n: o.n || C.sim.browser.defaultN,
      seed: o.seed === undefined || o.seed === null ? 1 : o.seed,
      mode: o.mode || Object.keys(C.modes)[0],
      teammateBonus: o.teammateBonus || 0,
      policy: o.policy || 'smart',
      forcedSchools: o.forcedSchools || null,
      forcedSchoolsStrict: !!o.forcedSchoolsStrict,
    };
    // M14（X3、D-150 (6)）：参考の「いちばんよい抽選」の行だけキーを足す（ふだんの spec の形は変えない）。
    // M16（D-183 (4)）：値は引き直しの回数（1以上の整数）
    if (o.rerollBest) spec.rerollBest = rerollCountOf(o.rerollBest);
    return spec;
  }

  // spec の from 人目から to 人目の手前までを回して Acc に足す（acc を省くと新しく作る）。戻り値 acc
  function simulate(spec, from, to, config, acc) {
    const C = cfg(config);
    const out = acc || emptyAcc();
    for (let i = from; i < to; i++) {
      const o = {
        seed: spec.seed + i,
        mode: spec.mode,
        teammateBonus: spec.teammateBonus,
        policy: spec.policy,
        forcedSchools: spec.forcedSchools || undefined,
        forcedSchoolsStrict: spec.forcedSchoolsStrict,
        rerollBest: spec.rerollBest || 0,
      };
      const t = playTracked(o, C);
      pushRecord(out, recordOf(t.state, t.hIn, C, t.zone));
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // V8 の「拒否して進んだときの見込み」の測定（M11、T-1106。D-110 (1)）
  //
  // 測るのは「高校（大学）のドラフトで指名された選手が、その指名を拒否して進んだとき、最後までに
  // どこかのドラフトで指名されて入団する割合」。ふだんの自動プレイ（policy: 'smart'）とまったく同じ道を進み、
  // kind のドラフトで初めて指名された場面だけ 'refuse'（config.draft.choices.drafted[1]）を選ぶ。
  // そのあとの選択は smart のまま（指名されたら入団、指名漏れなら進む・続ける）。
  //   reached：その場面に来た人数（= その種類のドラフトで指名された人数）
  //   joined ：そのうち最後に入団して終わった人数
  // 割合 joined / reached を config.draft.refuseOutlook[kind].chance に写す（Dopa.engine.refuseOutlook が返す値）。
  //
  // この測定は tools/sim.mjs の --refuse だけが使う。段階2（既定）・--stage1・--overview の集計には入らないので、
  // それらの出力（指名率と不変条件 I1〜I10）は変わらない
  // ---------------------------------------------------------------------------

  // 1人を回す。kind のドラフトで初めて指名されたら拒否する。戻り値 { reached, joined }
  function playRefuse(o, kind, C) {
    const g = core.game;
    const refuse = C.draft.choices.drafted[1];
    const s = g.newGame({ seed: o.seed, now: o.now || 0, id: o.id, teammateBonus: o.teammateBonus }, C).state;
    let reached = false;
    for (let i = 0; s.phase !== 'result'; i++) {
      if (i >= MAX_STEPS) throw new Error('自動プレイが終わりません（seed ' + o.seed + '）');
      const p = s.pending;
      let action;
      if (!reached && p.type === 'decideDraft' && p.drafted && p.kind === kind && p.options.includes(refuse)) {
        reached = true;
        action = { type: 'decideDraft', choice: refuse };
      } else {
        action = autoAction(s, o, C);
      }
      g.apply(s, action, C);
    }
    return { reached, joined: s.ending.type === 'joined' };
  }

  // 測定の条件（RefuseSpec）。opts：{ n, seed, mode, teammateBonus, kind }
  function refuseSpecOf(opts, C) {
    const o = opts || {};
    const spec = specOf(o, C);
    return { n: spec.n, seed: spec.seed, mode: spec.mode, teammateBonus: spec.teammateBonus, kind: o.kind };
  }

  function emptyRefuseAcc() {
    return { reached: 0, joined: 0 };
  }

  // spec の from 人目から to 人目の手前まで。戻り値 acc（足すだけなので、分けて回しても同じ値になる）
  function refuseSimulate(spec, from, to, config, acc) {
    const C = cfg(config);
    const out = acc || emptyRefuseAcc();
    for (let i = from; i < to; i++) {
      const r = playRefuse({ seed: spec.seed + i, mode: spec.mode, teammateBonus: spec.teammateBonus, policy: 'smart' }, spec.kind, C);
      if (!r.reached) continue;
      out.reached++;
      if (r.joined) out.joined++;
    }
    return out;
  }

  function mergeRefuseAcc(a, b) {
    a.reached += b.reached;
    a.joined += b.joined;
    return a;
  }

  // 測定の結果：{ kind, n, reached, joined, chance }（reached が0なら chance は null）
  function finishRefuse(spec, acc) {
    return {
      kind: spec.kind,
      n: spec.n,
      reached: acc.reached,
      joined: acc.joined,
      chance: acc.reached > 0 ? acc.joined / acc.reached : null,
    };
  }

  // ---------------------------------------------------------------------------
  // 集計（finish）
  // ---------------------------------------------------------------------------

  // 分位点（参照シミュレーションの pct と同じ：並べた配列の min(n−1, floor(q × n)) 番目）
  function quantile(sorted, q) {
    if (sorted.length === 0) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  }

  function ascending(list) {
    return list.slice().sort((a, b) => a - b);
  }

  function rateOf(count, n) {
    return n > 0 ? count / n : null;
  }

  // 上位 share の内訳（最終総合の高い順。同じ値は先の人が上）
  function topBreakdown(acc, order, share) {
    const n = order.length;
    const count = Math.floor(n * share);
    const out = { share, count, threshold: null, genius: null, eliteYear1: null, both: null, hsNationalWin: null, routes: {} };
    for (const k of ROUTE_KEYS) out.routes[k] = 0;
    if (count === 0) return out;
    let g = 0;
    let e = 0;
    let b = 0;
    let w = 0;
    for (let j = 0; j < count; j++) {
      const i = order[j];
      g += acc.genius[i];
      e += acc.eliteYear1[i];
      b += acc.genius[i] && acc.eliteYear1[i] ? 1 : 0;
      w += acc.hsWins[i] > 0 ? 1 : 0;
      out.routes[ROUTE_KEYS[acc.route[i]]]++;
    }
    out.threshold = acc.overall[order[count - 1]];
    out.genius = g / count;
    out.eliteYear1 = e / count;
    out.both = b / count;
    out.hsNationalWin = w / count;
    return out;
  }

  // Acc を SimReport（docs/api.md 14節）にまとめる
  function finish(spec, acc, config) {
    const C = cfg(config);
    const n = acc.route.length;
    const routes = {};
    for (const k of ROUTE_KEYS) routes[k] = { count: 0, rate: 0, meanOverall: 0, meanEval: 0 };
    let drafted = 0;
    let sumOverall = 0;
    let genius = 0;
    let eliteYear1 = 0;
    let both = 0;
    let hsWin = 0;
    const maxSpins = C.timeline.stages[HIGH].spins;
    const byWins = new Array(maxSpins + 1).fill(0);
    const byStreak = new Array(maxSpins + 1).fill(0);
    const regWins = new Array(maxSpins + 1).fill(0);
    const regStreak = new Array(maxSpins + 1).fill(0);
    for (let i = 0; i < n; i++) {
      const r = routes[ROUTE_KEYS[acc.route[i]]];
      r.count++;
      r.meanOverall += acc.overall[i];
      if (acc.evalScore[i] !== null) r.meanEval += acc.evalScore[i];
      if (acc.route[i] !== UNDRAFTED) drafted++;
      sumOverall += acc.overall[i];
      genius += acc.genius[i];
      eliteYear1 += acc.eliteYear1[i];
      both += acc.genius[i] && acc.eliteYear1[i] ? 1 : 0;
      hsWin += acc.hsWins[i] > 0 ? 1 : 0;
      byWins[acc.hsWins[i]]++;
      byStreak[acc.hsStreak[i]]++;
      regWins[acc.hsWinsReg[i]]++;
      regStreak[acc.hsStreakReg[i]]++;
    }
    for (const k of ROUTE_KEYS) {
      const r = routes[k];
      if (r.count > 0) {
        r.meanOverall /= r.count;
        r.meanEval /= r.count;
      }
      r.rate = n > 0 ? r.count / n : 0;
    }
    // 引退した人は保存しないので評価はない（docs/api.md 14節：undrafted.meanEval は null。M6）
    routes.undrafted.meanEval = null;
    const finals = ascending(acc.overall);
    const Q = C.sim.quantiles;
    const quantiles = {};
    for (const k of Object.keys(Q)) quantiles[k] = quantile(finals, Q[k]);

    // 上位の内訳（最終総合の高い順、同じ値は番号の小さい人が上）
    const order = acc.overall.map((_, i) => i).sort((a, b) => acc.overall[b] - acc.overall[a] || a - b);
    const top = C.sim.topShares.map((share) => topBreakdown(acc, order, share));

    // 大学に進む境目の前後（高校ドラフトで指名されなかった人の、高校ドラフトのときの総合）
    const threshold = C.draft.universityThreshold;
    const w = C.sim.boundaryWidth;
    const below = { lo: threshold - w, hi: threshold, n: 0, drafted: 0, rate: null };
    const above = { lo: threshold, hi: threshold + w, n: 0, drafted: 0, rate: null };
    const highIndex = ROUTE_KEYS.indexOf(HIGH);
    for (let i = 0; i < n; i++) {
      if (acc.route[i] === highIndex) continue;
      const h3 = acc.h3[i];
      const band = h3 >= below.lo && h3 < below.hi ? below : h3 >= above.lo && h3 < above.hi ? above : null;
      if (!band) continue;
      band.n++;
      if (acc.route[i] !== UNDRAFTED) band.drafted++;
    }
    below.rate = rateOf(below.drafted, below.n);
    above.rate = rateOf(above.drafted, above.n);

    // 高校入学時の総合（− 高校のレギュラーの基準）の帯ごと
    const base = C.schools.regularBase[HIGH];
    const edges = C.sim.entryBandEdges;
    const bandFinals = [];
    const entryBands = [];
    for (let b = 0; b + 1 < edges.length; b++) {
      entryBands.push({ lo: edges[b], hi: edges[b + 1], n: 0, drafted: 0, rate: null, p50: null, p95: null });
      bandFinals.push([]);
    }
    for (let i = 0; i < n; i++) {
      if (acc.hIn[i] === null || acc.hIn[i] === undefined) continue;
      const d = acc.hIn[i] - base;
      for (let b = 0; b < entryBands.length; b++) {
        if (d >= entryBands[b].lo && d < entryBands[b].hi) {
          entryBands[b].n++;
          if (acc.route[i] !== UNDRAFTED) entryBands[b].drafted++;
          bandFinals[b].push(acc.overall[i]);
          break;
        }
      }
    }
    entryBands.forEach((band, b) => {
      band.rate = rateOf(band.drafted, band.n);
      if (band.n > 0) {
        const f = ascending(bandFinals[b]);
        band.p50 = quantile(f, Q.p50);
        band.p95 = quantile(f, Q.p95);
      }
    });

    const m9 = m9Extra(acc, n, C);
    const breakthrough = breakthroughExtra(spec, acc, n, C);
    const m15 = m15Extra(acc, n, C);
    const m16 = m16Extra(acc, n, C);

    const report = {
      n,
      mode: spec.mode,
      teammateBonus: spec.teammateBonus,
      seed: spec.seed,
      draftRate: n > 0 ? drafted / n : 0,
      routes,
      finalOverall: {
        mean: n > 0 ? sumOverall / n : 0,
        p50: quantiles.p50,
        p99: quantiles.p99,
        max: n > 0 ? finals[finals.length - 1] : 0,
      },
      extra: {
        policy: spec.policy,
        forcedSchools: spec.forcedSchools,
        forcedSchoolsStrict: spec.forcedSchoolsStrict,
        quantiles,
        population: {
          genius: rateOf(genius, n),
          eliteYear1: rateOf(eliteYear1, n),
          both: rateOf(both, n),
          hsNationalWin: rateOf(hsWin, n),
        },
        top,
        hsNationalWins: { byWins, byStreak, regularOnly: { byWins: regWins, byStreak: regStreak } },
        boundary: { threshold, below, above },
        entryBase: base,
        entryBands,
        routesByAge: m9.routesByAge,
        endings: m9.endings,
        released: m9.released,
        roles: m9.roles,
        breakthrough,
        m15,
        m16,
      },
    };
    // M14（X3、D-150 (6)）：参考の「いちばんよい抽選」の行の印（docs/api.md 18.9 SimReport.extra.rerollBest）。
    // M16（D-183 (4)）：値は引き直しの回数
    if (spec.rerollBest) report.extra.rerollBest = spec.rerollBest;
    return report;
  }

  // M16（D-187 (2)・D-188 (2)。docs/api.md 20.4）：SimReport.extra.m16。
  // abilityCounts[k]：最後に持っている特殊能力の数が k の人数（k は 0〜abilityCountTop。abilityCountTop の欄はそれ以上の全部）、
  // abilityMax：いちばん多い数、abilityMean：平均。
  // zone：{ years（ゾーンの年の数）, eligible（判定の対象の年）, hit（対象の年のうち特大以上があった年）, hitRate（hit / eligible）,
  //   boosts（保証が起きた年）, boostRate（boosts / years）, gainMean（ゾーンの年の全リールの伸びの和の平均）,
  //   boostGainMean（保証で置き換えたリールの伸びの平均）, boostSmall（そのうち smallGain 未満の年）, boostSmallRate }。
  // 古い記録（acc に列がない）は数えない（null）
  function m16Extra(acc, n, C) {
    const R = C.sim.m16Reference;
    const has = (k) => Array.isArray(acc[k]) && acc[k].length === n;
    const out = { abilityCounts: new Array(R.abilityCountTop + 1).fill(0), abilityMax: null, abilityMean: null, zone: null };
    if (has('abilityCount')) {
      let sum = 0;
      let max = 0;
      for (let i = 0; i < n; i++) {
        const k = acc.abilityCount[i];
        out.abilityCounts[Math.min(k, R.abilityCountTop)]++;
        sum += k;
        if (k > max) max = k;
      }
      out.abilityMax = n > 0 ? max : null;
      out.abilityMean = n > 0 ? sum / n : null;
    }
    if (has('zoneYears')) {
      const z = { years: 0, eligible: 0, hit: 0, boosts: 0, gainSum: 0, boostGainSum: 0, boostSmall: 0 };
      for (let i = 0; i < n; i++) {
        z.years += acc.zoneYears[i];
        z.eligible += acc.zoneEligibleYears[i];
        z.hit += acc.zoneHitYears[i];
        z.boosts += acc.zoneBoosts[i];
        z.gainSum += acc.zoneGainSum[i];
        z.boostGainSum += acc.zoneBoostGainSum[i];
        z.boostSmall += acc.zoneBoostSmall[i];
      }
      out.zone = {
        years: z.years,
        eligible: z.eligible,
        hit: z.hit,
        hitRate: rateOf(z.hit, z.eligible),
        boosts: z.boosts,
        boostRate: rateOf(z.boosts, z.years),
        gainMean: z.years > 0 ? z.gainSum / z.years : null,
        boostGainMean: z.boosts > 0 ? z.boostGainSum / z.boosts : null,
        boostSmall: z.boostSmall,
        boostSmallRate: rateOf(z.boostSmall, z.boosts),
      };
    }
    return out;
  }

  // M14（X5、D-152 (3)）：突破した選手（1つ以上の能力が突破）の人数と割合、その内訳。
  // enabled はそのモードで突破が起きうるか（breakthrough.modes にある）。genius・eliteYear1・both は突破した選手の中の割合
  // （突破した選手がいなければ null）、stats は突破した能力の数の平均（同じく null）、byCount[k] は k 個突破した人数
  function breakthroughExtra(spec, acc, n, C) {
    const out = { enabled: C.breakthrough.modes.includes(spec.mode), count: 0, rate: null, genius: null, eliteYear1: null, both: null, stats: null, byCount: [], byStage: {} };
    // M14（T-1405、D-157 (4)）：段階ごとの突破の回数（events：突破のイベントの数）と突破した能力の数（stats）。全員の合計
    const stageKeys = Object.keys(C.timeline.stages);
    for (const st of stageKeys) out.byStage[st] = { events: 0, stats: 0 };
    for (let i = 0; i < n; i++) {
      const ev = acc.breakEvents ? acc.breakEvents[i] : 0;
      if (!ev) continue;
      stageKeys.forEach((st, si) => {
        out.byStage[st].events += unpackBreaks(ev, si);
        out.byStage[st].stats += unpackBreaks(acc.breakStats[i], si);
      });
    }
    let g = 0;
    let e = 0;
    let b = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const k = acc.breaks[i] || 0;
      while (out.byCount.length <= k) out.byCount.push(0);
      out.byCount[k]++;
      if (k === 0) continue;
      out.count++;
      sum += k;
      g += acc.genius[i];
      e += acc.eliteYear1[i];
      b += acc.genius[i] && acc.eliteYear1[i] ? 1 : 0;
    }
    out.rate = rateOf(out.count, n);
    if (out.count > 0) {
      out.genius = g / out.count;
      out.eliteYear1 = e / out.count;
      out.both = b / out.count;
      out.stats = sum / out.count;
    }
    return out;
  }

  // M15（D-172 (1)。docs/api.md 19.6）：SimReport.extra.m15。
  // kidsRoles：{ genius, nonGenius, all } のそれぞれが学年ごと（小1〜小6）の { n, regular, bench, out }（割合。n はその学年の
  //   記録がある人数。n が0なら割合は null）。kidsTournaments[k]：小学で k 回大会に出た人数。
  // tiers[i]：全段階で出た大会のうち段 i の回数（tournament.tiers の並び）と tiersTotal。
  // poorLuck：{ ids（schools.poorLuck の並び）, years[i]（その段階の年数）, total }。古い記録（acc に列がない）は数えない
  function m15Extra(acc, n, C) {
    const spins = C.timeline.stages[ELEMENTARY].spins;
    const empty = () => Array.from({ length: spins }, () => [0, 0, 0]);
    const counts = { genius: empty(), nonGenius: empty() };
    const kidsTournaments = new Array(spins + 1).fill(0);
    const tiers = C.tournament.tiers.map(() => 0);
    const lucks = C.schools.poorLuck.map((l) => l.id);
    const luckYears = lucks.map(() => 0);
    const has = (k) => Array.isArray(acc[k]) && acc[k].length === n;
    for (let i = 0; i < n; i++) {
      if (has('kidsRoles')) {
        const rows = acc.genius[i] ? counts.genius : counts.nonGenius;
        let code = acc.kidsRoles[i];
        for (let y = 0; y < acc.kidsYears[i] && y < spins; y++) {
          rows[y][code % ROLES.length]++;
          code = Math.floor(code / ROLES.length);
        }
      }
      if (has('kidsTours')) {
        const k = acc.kidsTours[i];
        while (kidsTournaments.length <= k) kidsTournaments.push(0);
        kidsTournaments[k]++;
      }
      if (has('tierCode')) {
        let code = acc.tierCode[i];
        for (let t = 0; t < tiers.length; t++) {
          tiers[t] += code % TIER_BASE;
          code = Math.floor(code / TIER_BASE);
        }
      }
      if (has('luckCode')) {
        let code = acc.luckCode[i];
        for (let l = 0; l < lucks.length; l++) {
          luckYears[l] += code % LUCK_BASE;
          code = Math.floor(code / LUCK_BASE);
        }
      }
    }
    const rates = (rows) =>
      rows.map((c) => {
        const total = c[0] + c[1] + c[2];
        const out = { n: total };
        ROLES.forEach((r, ri) => (out[r] = total > 0 ? c[ri] / total : null));
        return out;
      });
    const all = counts.genius.map((c, y) => c.map((v, ri) => v + counts.nonGenius[y][ri]));
    return {
      kidsRoles: { genius: rates(counts.genius), nonGenius: rates(counts.nonGenius), all: rates(all) },
      kidsTournaments,
      tiers,
      tiersTotal: tiers.reduce((a, b) => a + b, 0),
      poorLuck: { ids: lucks, years: luckYears, total: luckYears.reduce((a, b) => a + b, 0) },
    };
  }

  // M9（docs/api.md 14節 SimReport.extra の routesByAge・endings・released・roles。D-078）
  function m9Extra(acc, n, C) {
    // ルートごと・入団の年齢ごと（年齢は段階の draftYears から。高卒社会人は 21・22・23）
    const routesByAge = {};
    for (const k of ROUTE_KEYS) {
      if (k === 'undrafted') continue;
      routesByAge[k] = {};
      const stage = Object.keys(C.timeline.stages).find((x) => C.timeline.stages[x].draft === k);
      for (const y of C.timeline.stages[stage].draftYears) {
        routesByAge[k][core.draft.ageAt(stage, y, C)] = { count: 0, rate: 0, meanOverall: 0, meanEval: 0 };
      }
    }
    const endings = {};
    for (const k of ENDINGS) endings[k] = 0;
    const released = { entered: {} };
    for (const st of WORK_STAGES) {
      const th = C.draft.release.thresholds[st] || [];
      released[st] = new Array(th.length).fill(0);
      released.entered[st] = 0;
    }
    const keys = Object.keys(C.timeline.stages);
    const roleCount = keys.map(() => ROLES.map(() => 0));
    for (let i = 0; i < n; i++) {
      if (acc.route[i] !== UNDRAFTED) {
        const byAge = routesByAge[ROUTE_KEYS[acc.route[i]]];
        let row = byAge[acc.draftAge[i]];
        if (!row) row = byAge[acc.draftAge[i]] = { count: 0, rate: 0, meanOverall: 0, meanEval: 0 };
        row.count++;
        row.meanOverall += acc.overall[i];
        row.meanEval += acc.evalScore[i];
      }
      if (acc.endReason[i] >= 0) endings[ENDINGS[acc.endReason[i]]]++;
      if (acc.workStage[i] >= 0) released.entered[WORK_STAGES[acc.workStage[i]]]++;
      if (acc.relStage[i] >= 0) {
        const list = released[WORK_STAGES[acc.relStage[i]]];
        const j = acc.relYear[i] - 1;
        while (list.length <= j) list.push(0);
        list[j]++;
      }
      let code = acc.roleCode[i];
      for (let si = 0; si < keys.length; si++) {
        for (let ri = 0; ri < ROLES.length; ri++) {
          roleCount[si][ri] += code % ROLE_BASE;
          code = Math.floor(code / ROLE_BASE);
        }
      }
    }
    for (const k of Object.keys(routesByAge)) {
      for (const a of Object.keys(routesByAge[k])) {
        const r = routesByAge[k][a];
        if (r.count > 0) {
          r.meanOverall /= r.count;
          r.meanEval /= r.count;
        }
        r.rate = n > 0 ? r.count / n : 0;
      }
    }
    const roles = {};
    keys.forEach((st, si) => {
      const total = roleCount[si].reduce((a, b) => a + b, 0);
      roles[st] = {};
      ROLES.forEach((r, ri) => (roles[st][r] = total > 0 ? roleCount[si][ri] / total : null));
      roles[st].years = total;
    });
    return { routesByAge, endings, released, roles };
  }

  // ---------------------------------------------------------------------------
  // 分けて進める集計（ブラウザの ?sim が固まらないように。docs/api.md 14節）
  // ---------------------------------------------------------------------------

  // specs（RunSpec の配列）を順に回す job。job.step(count) で最大 count 人進め、終わったら true。
  // job.done / job.total で進み具合、job.reports() で SimReport の配列（終わってから）
  function makeJob(specs, C) {
    const accs = specs.map(() => emptyAcc());
    let k = 0;
    let i = 0;
    const job = {
      total: specs.reduce((a, s) => a + s.n, 0),
      done: 0,
      finished: specs.length === 0,
      step(count) {
        let left = count === undefined || count === null ? Infinity : count;
        while (left > 0 && k < specs.length) {
          const spec = specs[k];
          const to = Math.min(spec.n, i + left);
          simulate(spec, i, to, C, accs[k]);
          left -= to - i;
          job.done += to - i;
          i = to;
          if (i >= spec.n) {
            k++;
            i = 0;
          }
        }
        job.finished = k >= specs.length;
        return job.finished;
      },
      reports() {
        if (!job.finished) throw new Error('集計がまだ終わっていません');
        return specs.map((spec, j) => finish(spec, accs[j], C));
      },
    };
    return job;
  }

  // 1つの条件の job。result() は SimReport
  function runJob(opts, config) {
    const C = cfg(config);
    const job = makeJob([specOf(opts, C)], C);
    job.result = () => job.reports()[0];
    return job;
  }

  // 概要の行の条件。opts：{ n, seed, policy, modes, bonuses }（modes・bonuses を省くと全モード × overviewTeammateBonuses）
  function overviewSpecs(opts, C) {
    const o = opts || {};
    const modes = o.modes || Object.keys(C.modes);
    const bonuses = o.bonuses || C.sim.overviewTeammateBonuses;
    const specs = [];
    for (const mode of modes) {
      for (const teammateBonus of bonuses) {
        specs.push(specOf({ n: o.n, seed: o.seed, mode, teammateBonus, policy: o.policy, forcedSchools: o.forcedSchools, forcedSchoolsStrict: o.forcedSchoolsStrict }, C));
      }
    }
    return specs;
  }

  // 概要の job。result() は { rows: SimReport[] }
  function overviewJob(opts, config) {
    const C = cfg(config);
    const job = makeJob(overviewSpecs(opts, C), C);
    job.result = () => ({ rows: job.reports() });
    return job;
  }

  // docs/api.md 14節 SimReport
  function run(opts, config) {
    const job = runJob(opts, config);
    job.step(Infinity);
    return job.result();
  }

  // 3モード × チームメイトボーナス（config.sim.overviewTeammateBonuses）の行
  function overview(opts, config) {
    const job = overviewJob(opts, config);
    job.step(Infinity);
    return job.result();
  }

  // 高校の進学先の種類（普通・強豪・急成長新設・貧乏）
  function schoolTypes(C) {
    return [C.schools.alwaysOffered].concat(C.schools.randomOfferTypes);
  }

  // 高校の進学先を4種類それぞれに固定した条件（企画書：バランス設計 ＞ 進学先の選び分け）
  function schoolSpecs(opts, C) {
    const o = opts || {};
    return schoolTypes(C).map((type) =>
      specOf({ n: o.n, seed: o.seed, mode: o.mode, teammateBonus: o.teammateBonus, policy: o.policy, forcedSchools: { [HIGH]: type }, forcedSchoolsStrict: true }, C)
    );
  }

  // 戻り値 { stage: 'high', rows: { public: SimReport, elite, rising, poor } }
  function schools(opts, config) {
    const C = cfg(config);
    const specs = schoolSpecs(opts, C);
    const job = makeJob(specs, C);
    job.step(Infinity);
    const reports = job.reports();
    const rows = {};
    specs.forEach((s, j) => {
      rows[s.forcedSchools[HIGH]] = reports[j];
    });
    return { stage: HIGH, rows };
  }

  // ---------------------------------------------------------------------------
  // 段階2：不変条件 I1〜I10 の判定（docs/dev-plan.md 5節）。judge.* は数を受け取って { value, pass } を返す
  // ---------------------------------------------------------------------------

  function inv(C) {
    return C.sim.invariants;
  }

  const judge = {
    // I1：通常モード・チームメイトなしの指名率が 30〜42%
    I1(rate, config) {
      const t = inv(cfg(config)).I1;
      return { value: rate, pass: rate >= t.min - EPS && rate <= t.max + EPS };
    },
    // I2：接待・チームメイトなしが 60〜80%、超接待が 80% 以上
    I2(easyRate, veryEasyRate, config) {
      const t = inv(cfg(config)).I2;
      const easy = easyRate >= t.easy.min - EPS && easyRate <= t.easy.max + EPS;
      const veryEasy = veryEasyRate >= t.veryEasy.min - EPS;
      return { value: { easy: easyRate, veryEasy: veryEasyRate }, pass: easy && veryEasy };
    },
    // I3：最終総合の上位1%（チームメイト+9%）が 通常 > 接待 > 超接待 で、それぞれ minGap 以上の差。p99ByMode：{ normal, easy, veryEasy }
    I3(p99ByMode, config) {
      const t = inv(cfg(config)).I3;
      const gaps = [];
      for (let i = 0; i + 1 < t.order.length; i++) gaps.push(p99ByMode[t.order[i]] - p99ByMode[t.order[i + 1]]);
      return { value: { p99: p99ByMode, gaps }, pass: gaps.every((g) => g >= t.minGap - EPS) };
    },
    // I4：大学に進む境目のすぐ上の指名率が、すぐ下より maxDrop 以上低くない。byMode：{ normal: { below, above }, easy: ... }（rate）
    I4(byMode, config) {
      const t = inv(cfg(config)).I4;
      const diffs = {};
      let pass = true;
      for (const m of t.modes) {
        const b = byMode[m];
        if (!b || b.below === null || b.above === null) {
          diffs[m] = null;
          pass = false;
          continue;
        }
        diffs[m] = b.above - b.below;
        if (diffs[m] < -t.maxDrop - EPS) pass = false;
      }
      return { value: { byMode, diffs }, pass };
    },
    // I5：強豪は、高い帯（highFrom 以上）で指名率が4種類中最高、低い帯（lowUpTo 以下）で最低。high・low：{ 種類: rate }
    I5(high, low, config) {
      const others = (m) => Object.keys(m).filter((k) => k !== ELITE).map((k) => m[k]);
      const okHigh = others(high).every((r) => high[ELITE] >= r - EPS);
      const okLow = others(low).every((r) => low[ELITE] <= r + EPS);
      return { value: { high, low }, pass: okHigh && okLow };
    },
    // I6：貧乏は、最終総合の中央値が普通以下、上位5%が普通以上。fromBand 以上の各帯で指名率が単独の最高にならない。
    // 上位5%だけは測定のゆれの幅（topTolerance、D-177）を入れ、貧乏 − 普通 が −topTolerance 以上で合格。中央値と帯は厳密。
    // poor・pub：{ p50, p95 }、bands：[{ lo, rates: { 種類: rate } }]
    I6(poor, pub, bands, config) {
      const t = inv(cfg(config)).I6;
      const POOR = 'poor';
      const medianOk = poor.p50 <= pub.p50 + EPS;
      const topDiff = poor.p95 - pub.p95;
      const topOk = topDiff >= -t.topTolerance - EPS;
      const bandOk = bands.map((b) => {
        const others = Object.keys(b.rates).filter((k) => k !== POOR).map((k) => b.rates[k]);
        return { lo: b.lo, hi: b.hi, ok: !(b.rates[POOR] > Math.max.apply(null, others) + EPS) };
      });
      return {
        value: { poor, public: pub, topDiff, topTolerance: t.topTolerance, medianOk, topOk, bands: bandOk },
        pass: medianOk && topOk && bandOk.every((b) => b.ok),
      };
    },
    // I7：普通と急成長新設は、どこかの帯で指名率に minDiff 以上の差。bands：[{ lo, hi, public, rising }]
    I7(bands, config) {
      const t = inv(cfg(config)).I7;
      let best = null;
      for (const b of bands) {
        const d = Math.abs(b.public - b.rising);
        if (best === null || d > best.diff) best = { lo: b.lo, hi: b.hi, diff: d };
      }
      return { value: best, pass: best !== null && best.diff >= t.minDiff - EPS };
    },
    // I8：上位0.1% で「天才型 × 高校の強豪で1年からレギュラー」の割合が、全体での割合の minRatio 倍以上
    I8(topShare, population, config) {
      const t = inv(cfg(config)).I8;
      const ratio = population > 0 && topShare !== null ? topShare / population : null;
      return { value: { top: topShare, population, ratio }, pass: ratio !== null && ratio >= t.minRatio - EPS };
    },
    // I9：高校での全国大会3連覇は、10万人で0〜5人（count 人 / n 人を per 人あたりに直す）
    I9(count, n, config) {
      const t = inv(cfg(config)).I9;
      const perUnit = n > 0 ? (count / n) * t.per : null;
      return { value: { count, n, perUnit }, pass: perUnit !== null && perUnit >= 0 && perUnit <= t.max + EPS };
    },
    // M14 の目標 X4（D-152 (2)）：最終総合の上位1%（m14Goals.bonus）の 通常 − 接待 が easyGap、通常 − 超接待 が veryEasyGap
    // の範囲。p99ByMode：{ normal, easy, veryEasy }。戻り値 { value: { p99, easy, veryEasy }, pass: { easy, veryEasy } }
    X4(p99ByMode, config) {
      const t = cfg(config).sim.m14Goals;
      const inRange = (v, r) => v !== null && Number.isFinite(v) && v >= r.min - EPS && v <= r.max + EPS;
      const easy = p99ByMode.normal - p99ByMode.easy;
      const veryEasy = p99ByMode.normal - p99ByMode.veryEasy;
      return { value: { p99: p99ByMode, easy, veryEasy }, pass: { easy: inRange(easy, t.easyGap), veryEasy: inRange(veryEasy, t.veryEasyGap) } };
    },
    // M14 の目標 X5（D-152 (2)）：突破した選手の割合が m14Goals.breakthrough の min〜max
    X5(rate, config) {
      const t = cfg(config).sim.m14Goals.breakthrough;
      return { value: rate, pass: rate !== null && Number.isFinite(rate) && rate >= t.min - EPS && rate <= t.max + EPS };
    },
    // I10：補正後の評価の平均が、高卒・大卒・大卒社会人で maxSpread 以内。means：{ ルート: 平均 }
    I10(means, config) {
      const t = inv(cfg(config)).I10;
      const v = t.routes.map((k) => means[k]);
      if (v.some((x) => x === null || x === undefined || !Number.isFinite(x))) return { value: { means, spread: null }, pass: false };
      const spread = Math.max.apply(null, v) - Math.min.apply(null, v);
      return { value: { means, spread }, pass: spread <= t.maxSpread + EPS };
    },
  };

  function sameBonus(a, b) {
    return Math.abs(a - b) < 1e-9;
  }

  function findRow(rows, mode, bonus) {
    return rows.find((r) => r.mode === mode && sameBonus(r.teammateBonus, bonus)) || null;
  }

  // 段階2で回す条件。opts：{ seed, n, nBig, nSchool, nI9, nRerollBest, scale }（省くと config.sim.cli.stage2）。
  // 戻り値 { overview: RunSpec[]（9行。I4・I8 に使う行は nBig 人、I9 に使う行は nI9 人〔nBig 未満なら nBig〕）,
  //          schools: RunSpec[]（4種類、nSchool 人）,
  //          rerollBest: RunSpec[]（M14、X3、D-150 (6)。参考の「いちばんよい抽選」。config.sim.rerollBest の
  //                      モード・ボーナスで nRerollBest 人。M16：counts の回数ごとに1行。不変条件の判定には使わない）,
  //          reference: RunSpec[]（M16、D-184 (5)。参考の行：3モード × config.sim.referenceTeammateBonuses、n 人。合否なし） }
  // I9 の行は I8 と同じ条件（通常 +9%）なので、別に回さず1行を大きくする（同じ seed の先頭 nBig 人は共通）
  function stage2Plan(opts, config) {
    const C = cfg(config);
    const o = opts || {};
    const d = C.sim.cli.stage2;
    const scale = o.scale || 1;
    const size = (v, def) => Math.max(1, Math.round((v || def) * scale));
    const n = size(o.n, d.n);
    const nBig = size(o.nBig, d.nBig);
    const nSchool = size(o.nSchool, d.nSchool);
    const nI9 = size(o.nI9, d.nI9);
    const I = inv(C);
    const big = I.I4.modes.map((m) => [m, I.I4.bonus]).concat([[I.I8.mode, I.I8.bonus], [I.I9.mode, I.I9.bonus]]);
    const isBig = (s) => big.some(([m, b]) => s.mode === m && sameBonus(s.teammateBonus, b));
    const isI9 = (s) => s.mode === I.I9.mode && sameBonus(s.teammateBonus, I.I9.bonus);
    const sizeOf = (s) => (isI9(s) ? Math.max(nBig, nI9) : isBig(s) ? nBig : n);
    const overviewList = overviewSpecs({ n, seed: o.seed }, C).map((s) => Object.assign(s, { n: sizeOf(s) }));
    const schoolList = schoolSpecs({ n: nSchool, seed: o.seed, mode: I.I1.mode, teammateBonus: 0 }, C);
    const rb = C.sim.rerollBest;
    const nRerollBest = size(o.nRerollBest, d.nRerollBest);
    const rerollBest = rb.counts.map((count) => specOf({ n: nRerollBest, seed: o.seed, mode: rb.mode, teammateBonus: rb.bonus, rerollBest: count }, C));
    const reference = overviewSpecs({ n, seed: o.seed, bonuses: C.sim.referenceTeammateBonuses }, C);
    return { overview: overviewList, schools: schoolList, rerollBest, reference };
  }

  // 帯をまとめた指名率（種類ごと）。select(band) が true の帯だけ
  function pooledRates(rows, types, select) {
    const out = {};
    for (const t of types) {
      let n = 0;
      let d = 0;
      for (const b of rows[t].extra.entryBands) {
        if (!select(b)) continue;
        n += b.n;
        d += b.drafted;
      }
      out[t] = n > 0 ? d / n : null;
    }
    return out;
  }

  // 段階2の判定。results：{ overview: SimReport[], schools: { 種類: SimReport } }
  // 戻り値 { items: [{ id, label, value, pass, detail }], pass }（pass は全部合格か）
  function stage2(results, config) {
    const C = cfg(config);
    const I = inv(C);
    const rows = results.overview;
    const sch = results.schools;
    const items = [];
    const need = (mode, bonus) => {
      const r = findRow(rows, mode, bonus);
      if (!r) throw new Error('段階2の判定に要る行がありません: ' + mode + ' +' + bonus);
      return r;
    };

    const r1 = need(I.I1.mode, I.I1.bonus);
    items.push({ id: 'I1', label: '通常・チームメイトなしの指名率が30〜42%', n: r1.n, result: judge.I1(r1.draftRate, C) });

    const e2 = need('easy', I.I2.bonus);
    const v2 = need('veryEasy', I.I2.bonus);
    items.push({ id: 'I2', label: '接待・なしが60〜80%、超接待が80%以上', n: Math.min(e2.n, v2.n), result: judge.I2(e2.draftRate, v2.draftRate, C) });

    const p99 = {};
    for (const m of I.I3.order) p99[m] = need(m, I.I3.bonus).finalOverall.p99;
    items.push({ id: 'I3', label: '上位1%（+9%）が通常＞接待＞超接待で各3以上の差', n: need(I.I3.order[0], I.I3.bonus).n, result: judge.I3(p99, C) });

    const b4 = {};
    let n4 = Infinity;
    for (const m of I.I4.modes) {
      const r = need(m, I.I4.bonus);
      n4 = Math.min(n4, r.n);
      b4[m] = { below: r.extra.boundary.below.rate, above: r.extra.boundary.above.rate, nBelow: r.extra.boundary.below.n, nAbove: r.extra.boundary.above.n };
    }
    items.push({ id: 'I4', label: '大学の境目のすぐ上がすぐ下より1pt以上低くない', n: n4, result: judge.I4(b4, C) });

    const types = schoolTypes(C);
    const nSchool = Math.min.apply(null, types.map((t) => sch[t].n));
    // 帯ごとの比較（I6 の帯、I7）は、4種類とも minBandCount 人以上の帯だけ
    const bandOf = (i) => sch[types[0]].extra.entryBands[i];
    const bandIdx = sch[types[0]].extra.entryBands
      .map((b, i) => i)
      .filter((i) => types.every((t) => sch[t].extra.entryBands[i].n >= I.minBandCount));

    // I5 は該当する帯をまとめた指名率で比べる
    const high5 = pooledRates(sch, types, (b) => b.lo >= I.I5.highFrom);
    const low5 = pooledRates(sch, types, (b) => b.hi <= I.I5.lowUpTo);
    items.push({ id: 'I5', label: '強豪は+13以上の帯で最高、−3以下の帯で最低', n: nSchool, result: judge.I5(high5, low5, C) });

    const bands6 = bandIdx
      .filter((i) => bandOf(i).lo >= I.I6.fromBand)
      .map((i) => {
        const rates = {};
        for (const t of types) rates[t] = sch[t].extra.entryBands[i].rate;
        return { lo: bandOf(i).lo, hi: bandOf(i).hi, rates };
      });
    const poorQ = { p50: sch.poor.extra.quantiles.p50, p95: sch.poor.extra.quantiles.p95 };
    const pubQ = { p50: sch.public.extra.quantiles.p50, p95: sch.public.extra.quantiles.p95 };
    items.push({ id: 'I6', label: '貧乏は中央値≦普通・上位5%≧普通（ゆれの幅内は同じ）、+3以上の帯で最高にならない', n: nSchool, result: judge.I6(poorQ, pubQ, bands6, C) });

    const bands7 = bandIdx.map((i) => ({ lo: bandOf(i).lo, hi: bandOf(i).hi, public: sch.public.extra.entryBands[i].rate, rising: sch.rising.extra.entryBands[i].rate }));
    items.push({ id: 'I7', label: '普通と新設に、どこかの帯で3pt以上の差', n: nSchool, result: judge.I7(bands7, C) });

    const r8 = need(I.I8.mode, I.I8.bonus);
    const top8 = r8.extra.top.find((t) => sameBonus(t.share, I.I8.topShare));
    if (!top8) throw new Error('config.sim.topShares に I8 の割合がありません: ' + I.I8.topShare);
    items.push({ id: 'I8', label: '上位0.1%（通常+9%）の「天才×強豪1年レギュラー」が全体の10倍以上', n: r8.n, result: judge.I8(top8.both, r8.extra.population.both, C) });

    const r9 = need(I.I9.mode, I.I9.bonus);
    const streak = r9.extra.hsNationalWins.byStreak;
    const count9 = streak.slice(I.I9.wins).reduce((a, b) => a + b, 0);
    items.push({ id: 'I9', label: '高校の全国3連覇が10万人で0〜5人', n: r9.n, result: judge.I9(count9, r9.n, C) });

    const r10 = need(I.I10.mode, I.I10.bonus);
    const means = {};
    for (const k of I.I10.routes) means[k] = r10.routes[k].count > 0 ? r10.routes[k].meanEval : null;
    items.push({ id: 'I10', label: '補正後の評価の平均が高卒・大卒・大卒社会人で3以内', n: r10.n, result: judge.I10(means, C) });

    return { items, pass: items.every((x) => x.result.pass), goals: m14Goals(rows, C), m15Goals: m15Goals(rows, C), m16Goals: m16Goals(rows, C) };
  }

  // M16 の目標（D-187 (1)・D-188 (2)。docs/api.md 20.4）。rows は概要の SimReport。戻り値 { items: [{ id, label, n, result }], pass }。
  // Q3：m16Goals.mode・bonus の行で、ゾーンの年のうち判定の対象の年（SimReport.extra.m16.zone.eligible）に特大以上のリールが
  // 1本以上ある割合（hitRate）が zoneHit.min 以上。対象の年が0なら判定できないので不合格。detail は extra.m16.zone
  function m16Goals(rows, config) {
    const C = cfg(config);
    const G = C.sim.m16Goals;
    const r = findRow(rows, G.mode, G.bonus);
    if (!r) throw new Error('M16 の目標の判定に要る行がありません: ' + G.mode + ' +' + G.bonus);
    const pctText = (v) => String(Math.round(v * 1000) / 10) + '%';
    const z = r.extra.m16 ? r.extra.m16.zone : null;
    const value = z ? z.hitRate : null;
    const pass = value !== null && value !== undefined && Number.isFinite(value) && value >= G.zoneHit.min - EPS;
    const label = C.modes[G.mode].label + '・' + (G.bonus > 0 ? '+' + pctText(G.bonus) : 'チームメイトなし') +
      'のゾーンの年（ケガの年と、伸ばせる能力がない年を除く）のうち、特大以上のリールが1本以上ある年が' + pctText(G.zoneHit.min) + '以上';
    const items = [{ id: 'Q3', label, n: z ? z.eligible : 0, result: { value, pass, detail: z } }];
    return { items, pass: items.every((x) => x.result.pass) };
  }

  // 部費ガチャの期待値（M15、D-170）。probs は確率（schools.poorLuck の並び）。倍率は各行の growthMult
  function poorLuckMean(probs, C) {
    return C.schools.poorLuck.reduce((a, l, i) => a + probs[i] * l.growthMult, 0);
  }

  // 部費ガチャの形（M15、D-170。Y4b）。戻り値 { normal, veryEasy, checks: { bigBust, jackpotSmallest, veryEasyHigher }, pass }。
  // 表に bigBust・jackpot がない（参照モードの3段階）ときは、その項目を false にする
  function poorLuckShape(C) {
    const G = C.sim.m15Goals.poorLuckShape;
    const table = C.schools.poorLuck;
    const ids = table.map((l) => l.id);
    const probs = table.map((l) => l.prob);
    const other = core.school.poorLuckProbs(G.mode, C);
    const at = (id) => ids.indexOf(id);
    const big = at('bigBust');
    const jp = at('jackpot');
    const rivals = ['good', 'normal', 'bust'].map(at).filter((i) => i >= 0);
    const bigBust = big >= 0 && probs[big] > 0 && probs[big] <= G.bigBustMax + EPS;
    const jackpotSmallest = jp >= 0 && rivals.length > 0 && rivals.every((i) => probs[jp] < probs[i] - EPS);
    const normalMean = poorLuckMean(probs, C);
    const otherMean = poorLuckMean(other, C);
    const veryEasyHigher = otherMean > normalMean + EPS;
    return {
      normal: { probs, mean: normalMean },
      veryEasy: { probs: other, mean: otherMean },
      checks: { bigBust, jackpotSmallest, veryEasyHigher },
      pass: bigBust && jackpotSmallest && veryEasyHigher,
    };
  }

  // M15 の目標（D-172 (1)。docs/api.md 19.6）。rows は概要の SimReport。戻り値 { items: [{ id, label, n, result }], pass }。
  // result は { value, pass, detail? }。Y2a〜Y2d・N1 は m15Goals.mode・bonus の行、Y5 は veryEasyGap.bonus の行
  function m15Goals(rows, config) {
    const C = cfg(config);
    const G = C.sim.m15Goals;
    const need = (mode, bonus) => {
      const r = findRow(rows, mode, bonus);
      if (!r) throw new Error('M15 の目標の判定に要る行がありません: ' + mode + ' +' + bonus);
      return r;
    };
    const inRange = (v, r) => v !== null && v !== undefined && Number.isFinite(v) && (r.min === undefined || v >= r.min - EPS) && (r.max === undefined || v <= r.max + EPS);
    const pctText = (v) => String(Math.round(v * 1000) / 10) + '%';
    const label = (m) => C.modes[m].label;
    const base = need(G.mode, G.bonus);
    const kr = base.extra.m15.kidsRoles;
    const items = [];
    const y1g = kr.genius[0].regular;
    const y1n = kr.nonGenius[0].regular;
    items.push({ id: 'Y2a', label: '小1の年のレギュラー：天才型が' + pctText(G.kidsYear1.genius.min) + '以上', n: kr.genius[0].n, result: { value: y1g, pass: inRange(y1g, G.kidsYear1.genius) } });
    items.push({ id: 'Y2b', label: '小1の年のレギュラー：天才型でない選手が' + pctText(G.kidsYear1.nonGenius.max) + '以下', n: kr.nonGenius[0].n, result: { value: y1n, pass: inRange(y1n, G.kidsYear1.nonGenius) } });
    const last = kr.all.length - 1;
    const y6 = kr.all[last].regular;
    items.push({ id: 'Y2c', label: '小6の年のレギュラーが' + pctText(G.kidsYear6.min) + '〜' + pctText(G.kidsYear6.max), n: kr.all[last].n, result: { value: y6, pass: inRange(y6, G.kidsYear6) } });
    const outs = kr.all.map((x) => x.out);
    const maxOut = outs.some((x) => x === null) ? null : Math.max.apply(null, outs);
    items.push({ id: 'Y2d', label: '小学のどの学年でもベンチ外が' + pctText(G.kidsOut.max) + '以下', n: base.n, result: { value: maxOut, pass: inRange(maxOut, G.kidsOut), detail: outs } });
    const shape = poorLuckShape(C);
    items.push({ id: 'Y4a', label: '部費ガチャの通常の期待値（config から計算）が' + G.poorLuckMean.min + '〜' + G.poorLuckMean.max, n: null, result: { value: shape.normal.mean, pass: inRange(shape.normal.mean, G.poorLuckMean) } });
    items.push({ id: 'Y4b', label: '部費ガチャの形：大ハズレは0より大きく' + pctText(G.poorLuckShape.bigBustMax) + '以下、大当たりは上の4段でいちばん少ない、' + label(G.poorLuckShape.mode) + 'の期待値が通常より大きい', n: null, result: { value: shape, pass: shape.pass } });
    const gb = G.veryEasyGap.bonus;
    const pn = need('normal', gb);
    const pv = need('veryEasy', gb);
    const gap = pn.finalOverall.p99 - pv.finalOverall.p99;
    items.push({ id: 'Y5', label: '上位1%（+' + pctText(gb) + '）の ' + label('normal') + ' − ' + label('veryEasy') + ' が' + G.veryEasyGap.min + '〜' + G.veryEasyGap.max + '（M14 の X4b と同じ値）', n: Math.min(pn.n, pv.n), result: { value: { gap, normal: pn.finalOverall.p99, veryEasy: pv.finalOverall.p99 }, pass: inRange(gap, G.veryEasyGap) } });
    items.push({ id: 'N1', label: label(G.mode) + '・チームメイトなしの指名率が' + pctText(G.draftRate.min) + '〜' + pctText(G.draftRate.max), n: base.n, result: { value: base.draftRate, pass: inRange(base.draftRate, G.draftRate) } });
    return { items, pass: items.every((x) => x.result.pass) };
  }

  // M14 の目標（D-152 (2)(3)。docs/api.md 18.9）。rows は概要の SimReport。戻り値 { items: [{ id, label, n, result }], pass }。
  // result は { value, pass, detail? }。X5 の detail は突破した選手の内訳（SimReport.extra.breakthrough）
  function m14Goals(rows, config) {
    const C = cfg(config);
    const G = C.sim.m14Goals;
    const need = (mode, bonus) => {
      const r = findRow(rows, mode, bonus);
      if (!r) throw new Error('M14 の目標の判定に要る行がありません: ' + mode + ' +' + bonus);
      return r;
    };
    const p99 = {};
    for (const m of ['normal', 'easy', 'veryEasy']) p99[m] = need(m, G.bonus).finalOverall.p99;
    const x4 = judge.X4(p99, C);
    const n4 = Math.min(need('normal', G.bonus).n, need('easy', G.bonus).n, need('veryEasy', G.bonus).n);
    const pctText = (v) => String(Math.round(v * 1000) / 10) + '%';
    const label = (m) => C.modes[m].label;
    const head = '上位1%（+' + pctText(G.bonus) + '）の ' + label('normal') + ' − ';
    const items = [
      { id: 'X4a', label: head + label('easy') + ' が' + G.easyGap.min + '〜' + G.easyGap.max, n: n4, result: { value: { p99, gap: x4.value.easy, range: G.easyGap }, pass: x4.pass.easy } },
      { id: 'X4b', label: head + label('veryEasy') + ' が' + G.veryEasyGap.min + '〜' + G.veryEasyGap.max, n: n4, result: { value: { p99, gap: x4.value.veryEasy, range: G.veryEasyGap }, pass: x4.pass.veryEasy } },
    ];
    const r5 = need(G.breakthrough.mode, G.breakthrough.bonus);
    const bt = r5.extra.breakthrough;
    const x5 = judge.X5(bt ? bt.rate : null, C);
    const b5 = G.breakthrough;
    const label5 = label(b5.mode) + ' +' + pctText(b5.bonus) + ' で1つ以上の能力が突破した選手が' + pctText(b5.min) + '〜' + pctText(b5.max);
    items.push({ id: 'X5', label: label5, n: r5.n, result: { value: x5.value, pass: x5.pass, detail: bt } });
    return { items, pass: items.every((x) => x.result.pass) };
  }

  // ---------------------------------------------------------------------------
  // 段階1：参照シミュレーションとの比較（docs/dev-plan.md 5節）
  // engineRows・refRows：{ mode, teammateBonus, draftRate, routes: { ルート: { count, meanOverall } }, finalOverall: { p99 } } の配列
  // 戻り値 { draftRate: [...], routeOverall: [...], p99: [...], pass: { draftRate, routeOverall, p99, all } }
  // ---------------------------------------------------------------------------

  function stage1(engineRows, refRows, config) {
    const C = cfg(config);
    const T = C.sim.stage1;
    const out = { draftRate: [], routeOverall: [], p99: [] };
    for (const e of engineRows) {
      const r = findRow(refRows, e.mode, e.teammateBonus);
      if (!r) throw new Error('参照シミュレーションの行がありません: ' + e.mode + ' +' + e.teammateBonus);
      const key = { mode: e.mode, teammateBonus: e.teammateBonus };
      const dr = e.draftRate - r.draftRate;
      out.draftRate.push(Object.assign({}, key, { engine: e.draftRate, ref: r.draftRate, diff: dr, pass: Math.abs(dr) <= T.draftRateDiff + EPS }));
      for (const k of ROUTE_KEYS) {
        if (k === 'undrafted') continue;
        const ec = e.routes[k].count;
        const rc = r.routes[k] ? r.routes[k].count : 0;
        // 両方が minRouteCount 以上なら平均を比べる。両方とも少なければ対象外（pass: null）。
        // 片方だけ少ないときは、ルートの人数が大きくずれている（片方でルートがほとんど消えた）ので不合格（T-308）
        const counted = ec >= T.minRouteCount && rc >= T.minRouteCount;
        const oneSided = !counted && (ec >= T.minRouteCount || rc >= T.minRouteCount);
        const diff = counted ? e.routes[k].meanOverall - r.routes[k].meanOverall : null;
        out.routeOverall.push(
          Object.assign({}, key, {
            route: k,
            engineCount: ec,
            refCount: rc,
            engine: ec > 0 ? e.routes[k].meanOverall : null,
            ref: rc > 0 ? r.routes[k].meanOverall : null,
            diff,
            pass: counted ? Math.abs(diff) <= T.routeOverallDiff + EPS : oneSided ? false : null,
          })
        );
      }
      const dp = e.finalOverall.p99 - r.finalOverall.p99;
      out.p99.push(Object.assign({}, key, { engine: e.finalOverall.p99, ref: r.finalOverall.p99, diff: dp, pass: Math.abs(dp) <= T.p99Diff + EPS }));
    }
    const ok = (list) => list.every((x) => x.pass !== false);
    out.pass = { draftRate: ok(out.draftRate), routeOverall: ok(out.routeOverall), p99: ok(out.p99) };
    out.pass.all = out.pass.draftRate && out.pass.routeOverall && out.pass.p99;
    return out;
  }

  core.sim = {
    ROUTE_KEYS,
    COLUMNS,
    ENDINGS,
    WORK_STAGES,
    autoAction,
    playOne,
    playTracked,
    pickBestDraw, // M14（X3、D-150 (6)）。M16：pickBestDraw(s, count, config)
    recordOf,
    emptyAcc,
    mergeAcc,
    specOf,
    simulate,
    // M11（T-1106、V8・D-110 (1)）：拒否して進んだときの見込みの測定（tools/sim.mjs --refuse）
    playRefuse,
    refuseSpecOf,
    emptyRefuseAcc,
    refuseSimulate,
    mergeRefuseAcc,
    finishRefuse,
    finish,
    quantile,
    runJob,
    overviewJob,
    overviewSpecs,
    run,
    overview,
    schoolTypes,
    schoolSpecs,
    schools,
    judge,
    stage2Plan,
    stage2,
    m14Goals, // M14（D-152 (3)）
    m15Goals, // M15（D-172 (1)）
    m16Goals, // M16（D-187 (1)）
    m16Extra, // M16（D-187 (2)）
    poorLuckMean, // M15（D-170）
    poorLuckShape, // M15（D-170）
    stage1,
  };
})(globalThis.Dopa);
