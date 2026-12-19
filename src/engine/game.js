// 状態と操作（T-108）：newGame と step。Dopa.core.game（公開名 Dopa.engine は public.js でつなぐ）
//
// 企画書：基本ゲームループ ＞ 1回のプレイの流れ、年表 / 進路とドラフト（フローチャート、ドラフトのあとの選択、
//         指名されたときの伸び）
// docs/api.md 4節（State、Ending）、5節（newGame・step）、6節（phase と pending）、7節（1年の流れとイベントの順番）、8節
// 決定：D-021（新設の公式戦）、D-026（節目の抽選はドラフトの前）、D-030（進む先は総合で決まる）、
//   D-053（社会人で指名漏れなら引退。保存しない）、D-054（高校・大学のドラフトのあとの選択）、D-056（入団時の伸び）、
//   D-067・D-068（チームメイトの重複の禁止と相性。中身は teammates.js）、D-070・D-071（始めるまでの「戻る」）、
//   D-074（立場の3段階。中身は school.js・tournament.js）、D-075（高卒社会人は最長5年、3〜5年目に毎年ドラフト）、
//   D-076（戦力外）、D-078（M9 の実装の形）
//
// 社会人の年の終わり（M9。endYear）：
//   - ドラフトのある学年で最後でない（高卒社会人の3・4年目）：段階を終えずに phase: 'draft'（pending.final: false）。
//     ドラフトで指名漏れなら戦力外の判定（releaseCheck）→ 戦力外なら引退（stageEnded → gameEnded、reason: 'released'）、
//     残ったら draftChoice（['retire', 'continue']）。continue は同じ段階の次の年の始め（routeDecided なし）、
//     retire は stageEnded → gameEnded（reason: 'quit'）
//   - ドラフトのない年（高卒社会人の1・2年目、大卒社会人の1年目）：戦力外の判定（draft.release.thresholds にある学年だけ）。
//     戦力外なら stageEnded → gameEnded（reason: 'released'）、残ったら次の年の始め
//   - 段階の最終年：これまでどおり段階の終わり → phase: 'draft'（final: true）。最後のドラフトの指名漏れは
//     reason: 'lastDraft' で引退
//
// - newGame と step は純粋な関数。step は受け取った state を JSON で写してから、その写しを進める
//   （例外が出たときは写しを捨てるので、元の state は変わらない）
// - 乱数は state.rng の1本だけを使い、各規則の関数に順に渡す（関数の中の引き方はそれぞれのファイルの説明）
// - state.setup はエンジンだけが読む（newGame の opts から決めた値）：
//     playerId       … 選手を作る前の選手ID（opts.id、なければ乱数で決めたもの）。createPlayer でこの ID を使う
//     teammateBonus  … sim 専用の成長ボーナスの固定値（opts.teammateBonus、なければ null）。相性のあとの合計として扱う
//     prev           … back で戻る先の state（M8、D-070・D-071）。chooseMode で直前の state（phase: 'mode'）を、
//                      createPlayer で直前の state（phase: 'create'。その setup.prev も入ったまま）を丸ごと写して入れる
//                      （入れ子は最大2段）。newGame の直後と chooseTeammates のあとは null
//     draws          … 抽選の番号（M14、X3。docs/api.md 18.1）。newGame で0。reroll のたびに +1（createPlayer では進めない）。
//                      createPlayer・reroll は core.rng.fork(選手を作る前の乱数, draws) の列で選手を抽選する
//     rerolls        … この1プレイで使った引き直しの回数（M14、X3）。newGame で0、reroll で +1。
//                      pending chooseTeammates の rerollsLeft は player.reroll.max − rerolls（M16：上限なしなら null。rerollInfo）
//   draws と rerolls は back で戻っても戻る前の値を持ち越す（PO の変更 2026-12-13。D-150 (4) を上書き。
//   企画書 X3「戻っても番号は進まず、残りの回数も3回に戻らない」）。キーのない古い state は0と読む
//
// 戻る（back。M8）：pending.canBack が true の局面（create・teammates）だけで受け付け、ほかは BAD_PHASE。
//   setup.prev を写して新しい state にする（乱数の状態・選手ID・モードを含めて、その局面に最初に来たときの state と
//   JSON で同じ。ただし setup.draws・setup.rerolls は戻る前の値。M14）。戻った先の createPlayer は今の番号の列で
//   抽選するので、戻ってから同じ行動を送れば同じ結果になる（D-071）。events は wentBack（from・to）
//
// 引き直し（reroll。M14、X3、D-150）：phase 'teammates' で引き直せるときだけ（ほかは BAD_PHASE）。
//   M16（Q1、D-183。docs/api.md 20.1）：引き直せるかは rerollInfo(s, C).canReroll（player.reroll.max が null〔上限なし〕なら
//   いつも true、数なら setup.rerolls < max）。player.reroll.max を読むのは rerollInfo だけ（D-188 (1)）
//   setup.prev（選手を作る前の局面、phase 'create'）の rng を基に、番号 draws + 1 の列（core.rng.fork）で、
//   いまの選手と同じ名前・守備位置・モード・選手IDの選手を core.player.create で作り直す。setup.prev は変えない。
//   events は playerRerolled（reroll・left〔上限なしなら null〕・draw）→ createPlayer と同じ playerCreated →（天才型なら）geniusRevealed →
//   abilityGained…
//
// 乱数を引く順番（同じシードと同じ行動で同じ結果にするための決まり）：
//   newGame        … 選手ID（opts.id がないときだけ。core.player.makeId）
//   chooseMode     … 引かない
//   back           … 引かない（乱数の状態は戻った先の state のもの）
//   createPlayer   … 選手の抽選（core.player.create。乱数は core.rng.fork(state.rng, setup.draws)。draws が0なら state.rng そのもの）
//   reroll         … 選手の抽選（core.player.create。乱数は core.rng.fork(setup.prev.rng, draws + 1)。M14）
//   chooseTeammates… 地元チームの名前（core.school.kidsSchool）→ 小1の年の始め
//   年の始め       … レギュラー →（外れて、ベンチ入りの判定があれば）ベンチ入り → ゾーン → 当たり年（core.school.yearStart）
//   spin           … core.slot.spin（大会のない年・出られない年は、続けて年の終わりへ）
//   playTournament … core.tournament.play（M14：突破は乱数を引かない）→ 年の終わりへ
//   年の終わり     … 最終年でなければ次の年の始め（M9：社会人の戦力外の判定は引かない）。最終年なら
//                    節目（克服 → ひらめき → 継承）→ 次の段階の候補（core.school.rollOffers。ドラフトのある段階はドラフトを待つ）
//   chooseSchool   … 引かない → 1年目の年の始め
//   draft          … core.draft.decide（指名の判定だけ）。社会人のドラフトは続けて自動の選択へ（乱数は引かない）
//   decideDraft    … refuse・continue なら次の段階の候補（core.school.rollOffers）。join・retire は引かない
//                    （入団時の伸びは乱数を使わない）。M9：高卒社会人の continue は候補を引かず、次の年の始め
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});
  const STATE_VERSION = 1; // docs/api.md 4節 State.v（状態の形の版）

  function cfg(config) {
    return config || Dopa.config;
  }

  function codedError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  const badAction = (m) => codedError('BAD_ACTION', m);
  const badPhase = (m) => codedError('BAD_PHASE', m);

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function lastRecord(s) {
    const stages = s.career.stages;
    return stages[stages.length - 1];
  }

  function lastYear(record) {
    return record.years[record.years.length - 1];
  }

  function overallOf(s) {
    return core.draft.overall(s.player.stats);
  }

  // ---------------------------------------------------------------------------
  // newGame
  // ---------------------------------------------------------------------------

  // docs/api.md 5節。opts：{ seed（必須）, now, id, teammateBonus（sim 専用） }
  function newGame(opts, config) {
    const C = cfg(config);
    const o = opts || {};
    // 数（number 型）の有限の値だけを受け付ける。'' や true は Number() で 0・1 になってしまうので拒む（T-308）
    if (typeof o.seed !== 'number' || !Number.isFinite(o.seed)) {
      throw badAction('newGame の seed は有限の数にしてください: ' + String(o.seed));
    }
    const seed = core.rng.normalizeSeed(o.seed);
    let rng = core.rng.create(seed);
    let playerId;
    if (o.id === undefined || o.id === null) {
      const made = core.player.makeId(rng, C);
      playerId = made.id;
      rng = made.rng;
    } else {
      // 保存データとして読める ID だけを受け付ける（'p' で始まる。docs/api.md 4節 Player.id）
      if (typeof o.id !== 'string' || !o.id.startsWith(C.player.id.prefix) || o.id.length <= C.player.id.prefix.length) {
        throw badAction('選手の ID は ' + C.player.id.prefix + ' で始まる文字列にしてください: ' + o.id);
      }
      playerId = o.id;
    }
    let fixedBonus = null;
    if (o.teammateBonus !== undefined && o.teammateBonus !== null) {
      const b = Number(o.teammateBonus);
      if (!Number.isFinite(b)) throw badAction('teammateBonus は有限の数にしてください: ' + o.teammateBonus);
      // M16（Q2、D-184・D-188 (1)）：上限は core.teammates.clampBonus（bonusCap が null なら下の0だけで切る）
      fixedBonus = core.teammates.clampBonus(b, C);
    }
    const now = Number(o.now);
    const state = {
      v: STATE_VERSION,
      seed,
      rng,
      createdAt: Number.isFinite(now) ? now : 0,
      phase: 'mode',
      pending: { type: 'chooseMode', modes: Object.keys(C.modes) },
      mode: null,
      player: null,
      teammates: [],
      teammateBonus: fixedBonus === null ? 0 : fixedBonus,
      career: null,
      result: null,
      ending: null,
      setup: { playerId, teammateBonus: fixedBonus, prev: null, draws: 0, rerolls: 0 },
    };
    return { state, events: [] };
  }

  // ---------------------------------------------------------------------------
  // 局面を作る部品（s は写した state。その場で書き換える）
  // ---------------------------------------------------------------------------

  function setPhase(s, phase, pending) {
    s.phase = phase;
    s.pending = pending;
  }

  // 次の段階の進学先を選ぶ局面へ（M15、D-168 (3)：カードの立場の確率は1年目・そのプレイのモードの値）
  function offerSchools(s, stage, C) {
    const r = core.school.rollOffers({ stage, overall: overallOf(s), mode: s.mode }, s.rng, C);
    s.rng = r.rng;
    setPhase(s, 'school', { type: 'chooseSchool', stage, offers: r.offers });
  }

  // 段階を始める（stageStarted）。そのあと1年目の年の始めへ
  function enterStage(s, stage, school, events, C) {
    const st = core.school.startStage(stage, school, C);
    events.push(st.event);
    const prev = s.career;
    s.career = {
      stage,
      year: 0,
      spin: prev ? prev.spin : 0,
      school: clone(school),
      regular: false,
      role: 'out', // M9：年の始めの判定で決まる（regular は role === 'regular' と同じ値）
      // ドパゾーンは段階をまたいで続く（参照シミュレーションと同じ）
      zoneYears: prev ? prev.zoneYears : 0,
      // M13（W5、D-122）：そのゾーンの成果。ゾーンと同じく段階をまたいで続く。ゾーン外は null
      zoneRun: prev && prev.zoneRun ? prev.zoneRun : null,
      luck: null,
      stages: (prev ? prev.stages : []).concat([st.record]),
    };
    startYear(s, events, C);
  }

  // 年の始め（docs/api.md 7節）：yearStarted → regularCheck → zone → poorLuck（→ zone）。phase: 'spin' で止まる
  // M9 の追加（T-918、D-081）：regularCheck に prevRole（同じ段階の前の年の立場。段階の最初の年は null）を足す
  // M9 の追加（T-921、D-084 (3)）：regularCheck に roleChances（判定の前のその年の立場の確率。engine.roleChances に
  //   スピンの前の総合を渡した値。確定の学校は { regular: 1, bench: 0, out: 0 }）を足す。乱数は引かない
  // M15（Y2・Y5、D-168 (3)）：判定と roleChances はその学年・そのプレイのモードの値（opts の year・mode）
  function startYear(s, events, C) {
    const c = s.career;
    const prevRole = c.year >= 1 ? c.role : null;
    c.year += 1;
    c.spin += 1;
    events.push({ type: 'yearStarted', stage: c.stage, year: c.year, spin: c.spin, grade: core.view.gradeLabel(c.stage, c.year, C) });
    const overall = overallOf(s);
    const res = core.school.yearStart(
      {
        schoolType: c.school.type,
        stage: c.stage,
        year: c.year,
        overall,
        regular: c.regular,
        zoneYears: c.zoneYears,
        mode: s.mode,
        abilities: s.player.abilities,
      },
      s.rng,
      C
    );
    s.rng = res.rng;
    const record = lastRecord(s);
    if (!c.regular && res.regular && record.regularYear === null) record.regularYear = c.year;
    c.regular = res.regular;
    c.role = res.role;
    c.zoneYears = res.zoneYears;
    c.luck = res.luck;
    record.years.push({
      year: c.year,
      spin: c.spin,
      regular: c.regular,
      role: c.role,
      luck: c.luck,
      zone: c.zoneYears > 0,
      injured: false,
      tier: null,
      release: null,
      // M14（X5、docs/api.md 18.1）：その年の大会で突破した能力の配列（なければ null）
      breakthrough: null,
    });
    for (const e of res.events) {
      if (e.type === 'zone') {
        events.push(trackZone(c, e));
        continue;
      }
      if (e.type !== 'regularCheck') {
        events.push(e);
        continue;
      }
      const roleChances = core.school.roleChances(overall, c.school.type, c.stage, C, { year: c.year, mode: s.mode });
      events.push(Object.assign({}, e, { prevRole, roleChances }));
    }
    setPhase(s, 'spin', { type: 'spin', reels: C.slot.reels[s.player.kind] });
  }

  // ゾーンの出入りで成果（career.zoneRun）を始める・締める（M13、W5。D-122）。乱数は引かない。
  // enter：成果を { years: 0, bigHits: 0, gain: 0 } にする。end：成果を summary に写した end イベントを返し、成果を null に戻す
  // （成果のない古い state では summary: null）。continue はそのまま
  function trackZone(c, e) {
    if (e.status === 'enter') {
      c.zoneRun = core.zone.newRun();
      return e;
    }
    if (e.status === 'end') {
      const summary = core.zone.summaryOf(c.zoneRun);
      c.zoneRun = null;
      return Object.assign({}, e, { summary });
    }
    return e;
  }

  // ドラフト会議の pending（M9：year・final を足す。age は年齢ごと）
  function draftPending(kind, stage, year, final, C) {
    return { type: 'draft', kind, age: core.draft.ageAt(stage, year, C), year, final };
  }

  // 年の終わり：最終年でなければ次の年、最終年なら段階の終わり。
  // M9：最終年でない年に、ドラフトがあれば（高卒社会人の3・4年目）段階の途中のドラフトへ。
  // ドラフトがなければ戦力外の判定（判定する学年だけ）をして、戦力外なら引退
  function endYear(s, events, C) {
    const c = s.career;
    const st = C.timeline.stages[c.stage];
    if (c.year < st.spins) {
      if (st.draft && st.draftYears.includes(c.year)) {
        setPhase(s, 'draft', draftPending(st.draft, c.stage, c.year, false, C));
        return;
      }
      const rc = checkRelease(s, events, C);
      if (rc && rc.released) {
        endReleased(s, rc, events, C);
        return;
      }
      startYear(s, events, C);
      return;
    }
    endStage(s, events, C);
  }

  // 戦力外の判定（M9、D-076）：判定する学年なら releaseCheck を出し、その年の YearRecord.release に入れる。
  // 戻り値 ReleaseCheck か null（判定しない学年）
  function checkRelease(s, events, C) {
    const c = s.career;
    const rc = core.draft.releaseCheck({ stage: c.stage, year: c.year, overall: overallOf(s), mode: s.mode }, C);
    if (!rc) return null;
    events.push(Object.assign({ type: 'releaseCheck' }, rc));
    lastYear(lastRecord(s)).release = Object.assign({}, rc);
    return rc;
  }

  // 段階の途中で終わるとき（戦力外、高卒社会人の3・4年目の指名漏れのあとの「やめる」）：段階の記録を確定して stageEnded
  function closeStageEarly(s, events, C) {
    const c = s.career;
    const ended = core.tournament.endStage(lastRecord(s), C);
    c.stages[c.stages.length - 1] = ended.record;
    events.push(ended.event);
  }

  // 戦力外で引退（ドラフトのない年）：stageEnded → gameEnded（reason: 'released'）
  function endReleased(s, rc, events, C) {
    closeStageEarly(s, events, C);
    endGame(s, false, events, C, 'released', rc);
  }

  // 小学 → 中学 → 高校（timeline.commonStages の並び）。ドラフトのない段階の次の段階
  function nextCommonStage(stage, C) {
    const list = C.timeline.commonStages;
    const i = list.indexOf(stage);
    if (i < 0 || i + 1 >= list.length) throw new Error('次の段階が決まっていない段階です: ' + stage);
    return list[i + 1];
  }

  // 段階の終わり（docs/api.md 7節）：milestone（克服 → ひらめき → 継承）→ growthTypeRevealed → stageEnded
  // → ドラフト（あれば）か、次の段階の進学先
  function endStage(s, events, C) {
    const c = s.career;
    const stage = c.stage;
    const m = core.milestone.run(
      {
        player: s.player,
        stage,
        year: c.year,
        schoolType: c.school.type,
        inherit: core.teammates.inheritHook(s.teammates, stage, c.year),
      },
      s.rng,
      C
    );
    s.player = m.player;
    s.rng = m.rng;
    if (m.teammates !== undefined) s.teammates = m.teammates;
    for (const e of m.events) events.push(e);

    const g = core.milestone.revealGrowthType(s.player, stage, C);
    s.player = g.player;
    if (g.event) events.push(g.event);

    const ended = core.tournament.endStage(lastRecord(s), C);
    c.stages[c.stages.length - 1] = ended.record;
    events.push(ended.event);

    const draftKind = C.timeline.stages[stage].draft;
    if (draftKind) {
      setPhase(s, 'draft', draftPending(draftKind, stage, c.year, true, C));
      return;
    }
    offerSchools(s, nextCommonStage(stage, C), C);
  }

  // ---------------------------------------------------------------------------
  // 行動
  // ---------------------------------------------------------------------------

  function chooseMode(s, action, events, C) {
    if (!Object.prototype.hasOwnProperty.call(C.modes, action.mode)) throw badAction('知らないモードです: ' + action.mode);
    const prev = clone(s); // back で戻る先（M8。この局面に来たときの state）
    s.mode = action.mode;
    s.setup.prev = prev;
    events.push({ type: 'modeChosen', mode: s.mode });
    setPhase(s, 'create', {
      type: 'createPlayer',
      positions: Object.keys(C.player.positions),
      nameMaxLength: C.player.nameMaxLength,
      canBack: true,
    });
  }

  // 抽選の番号と使った引き直しの回数（M14、X3）。キーのない古い state は0
  function drawsOf(s) {
    return s.setup && Number.isInteger(s.setup.draws) && s.setup.draws > 0 ? s.setup.draws : 0;
  }

  function rerollsOf(s) {
    return s.setup && Number.isInteger(s.setup.rerolls) && s.setup.rerolls > 0 ? s.setup.rerolls : 0;
  }

  // 引き直しの回数の情報（M16、D-183。docs/api.md 20.1）。player.reroll.max を読むのはここだけ（D-188 (1)）。
  // rerolls を引き直しの回数として数えたときの { rerollsMax（config の値。null か数）, rerollsLeft（上限なしなら null、
  // あれば max − rerolls〔0未満にしない〕）, rerolls, canReroll（上限なしか rerollsLeft > 0） }。rerolls を省くと setup.rerolls
  function rerollInfo(s, C, rerolls) {
    const max = cfg(C).player.reroll.max;
    const used = rerolls === undefined ? rerollsOf(s) : rerolls;
    const unlimited = max === null || max === undefined;
    const rerollsLeft = unlimited ? null : Math.max(0, max - used);
    return { rerollsMax: unlimited ? null : max, rerollsLeft, rerolls: used, canReroll: unlimited || rerollsLeft > 0 };
  }

  // チームメイト選択（抽選の結果）の pending。M14：rerollsLeft・rerollsMax（docs/api.md 18.2）。
  // M16（D-183 (2)。docs/api.md 20.1）：rerolls（このプレイで使った引き直しの回数）・canReroll（引き直せるか）を足した
  function teammatesPending(s, C) {
    const info = rerollInfo(s, C);
    return {
      type: 'chooseTeammates',
      max: C.teammates.maxCount,
      canBack: true,
      rerollsLeft: info.rerollsLeft,
      rerollsMax: info.rerollsMax,
      rerolls: info.rerolls,
      canReroll: info.canReroll,
    };
  }

  function createPlayer(s, action, events, C) {
    // M14（X3）：抽選の番号 setup.draws の列で抽選する（draws が0なら state.rng そのもの＝今までと同じ選手）
    const rng = core.rng.fork(s.rng, drawsOf(s));
    const r = core.player.create({ name: action.name, position: action.position, mode: s.mode, id: s.setup.playerId }, rng, C);
    const prev = clone(s); // back で戻る先（M8。選手を作る前の state。その setup.prev も入ったまま）
    s.player = r.player;
    s.rng = r.rng;
    s.setup.prev = prev;
    for (const e of r.events) events.push(e);
    setPhase(s, 'teammates', teammatesPending(s, C));
  }

  // 抽選を引き直す（M14、X3、D-150。docs/api.md 18.2）。上の「引き直し」の説明
  function reroll(s, action, events, C) {
    const base = s.setup && s.setup.prev;
    if (!base || typeof base !== 'object' || base.phase !== 'create' || !s.player) {
      throw badPhase('引き直す元の局面がありません（phase: ' + s.phase + '）');
    }
    // M16（D-183 (3)）：受け付けは rerollInfo の canReroll（config と setup.rerolls から決める。pending の値は使わない）
    const info = rerollInfo(s, C);
    const used = info.rerolls;
    if (!info.canReroll) throw badPhase('もう引き直せません（' + used + '/' + info.rerollsMax + '回）');
    const draw = drawsOf(s) + 1;
    const opts = { name: s.player.name, position: s.player.position, mode: s.mode, id: s.setup.playerId };
    const r = core.player.create(opts, core.rng.fork(base.rng, draw), C);
    s.setup.draws = draw;
    s.setup.rerolls = used + 1;
    events.push({ type: 'playerRerolled', reroll: used + 1, left: rerollInfo(s, C, used + 1).rerollsLeft, draw });
    s.player = r.player;
    s.rng = r.rng;
    for (const e of r.events) events.push(e);
    setPhase(s, 'teammates', teammatesPending(s, C));
  }

  function chooseTeammates(s, action, events, C) {
    const j = core.teammates.join(action.teammates, s.player, C);
    s.setup.prev = null; // 1年目が始まったら戻れない（M8、D-070）
    s.teammates = j.teammates;
    s.teammateBonus = s.setup.teammateBonus === null ? j.bonusTotal : s.setup.teammateBonus;
    events.push(j.event);
    const k = core.school.kidsSchool(s.rng, C);
    s.rng = k.rng;
    enterStage(s, C.timeline.commonStages[0], k.school, events, C);
  }

  function chooseSchool(s, action, events, C) {
    const offers = s.pending.offers;
    const i = action.index;
    if (!Number.isInteger(i) || i < 0 || i >= offers.length) throw badAction('候補にない番号です: ' + i);
    enterStage(s, s.pending.stage, offers[i].school, events, C);
  }

  function spin(s, action, events, C) {
    const c = s.career;
    const schoolMult = core.school.practiceMult({ schoolType: c.school.type, role: c.role, luck: c.luck }, C);
    const r = core.slot.spin(
      {
        player: s.player,
        mode: s.mode,
        stage: c.stage,
        year: c.year,
        zone: c.zoneYears > 0,
        schoolMult,
        teammateBonus: s.teammateBonus,
        // M9 の追加（T-918）：spin イベントの role・multInfo に入れる（乱数は引かない）
        schoolType: c.school.type,
        role: c.role,
        luck: c.luck,
      },
      s.rng,
      C
    );
    s.player = r.player;
    s.rng = r.rng;
    lastYear(lastRecord(s)).injured = r.events[0].injured;
    // M12 の追加（T-1201、D-112。Z1）：spin イベントにスピンした年のドパゾーンの年数（ゾーン外は0）。
    // スピンの前の career.zoneYears（スピンでは変わらない。次の年の判定は endYear のあとの startYear）。乱数は引かない
    r.events[0].zoneYears = c.zoneYears;
    for (const e of r.events) events.push(e);
    // M13（W5、D-122）：ゾーン中のスピンの成果を足す（スロットの伸びだけ。大会の伸びは足さない）
    if (r.events[0].zone && c.zoneRun) c.zoneRun = core.zone.addSpin(c.zoneRun, r.events[0], C);

    const entry = core.tournament.entry({ schoolType: c.school.type, stage: c.stage, year: c.year, role: c.role }, C);
    if (entry.ok) {
      const n = core.tournament.names(c.stage, C);
      setPhase(s, 'tournament', {
        type: 'playTournament',
        stage: c.stage,
        year: c.year,
        format: n.format,
        title: n.title,
        localName: n.localName,
        nationalName: n.nationalName,
        role: c.role,
      });
      return;
    }
    if (entry.event) events.push(entry.event);
    endYear(s, events, C);
  }

  function playTournament(s, action, events, C) {
    const c = s.career;
    const record = lastRecord(s);
    const r = core.tournament.play(
      {
        player: s.player,
        mode: s.mode,
        stage: c.stage,
        year: c.year,
        schoolType: c.school.type,
        teammateBonus: s.teammateBonus,
        bestTier: record.bestTier,
        role: c.role,
      },
      s.rng,
      C
    );
    s.player = r.player;
    s.rng = r.rng;
    c.stages[c.stages.length - 1] = core.tournament.recordResult(record, r.event.tier);
    events.push(r.event);
    // M14（X5、D-151 (4)）：突破は tournament のすぐあと（年の終わりのイベントより前）。YearRecord.breakthrough に入れる
    if (r.breakthrough) {
      events.push(r.breakthrough);
      lastYear(lastRecord(s)).breakthrough = r.breakthrough.stats.slice();
    }
    endYear(s, events, C);
  }

  // ドラフト会議（docs/api.md 7節）：draft → 高校・大学は draftChoice で止まる。社会人は選択なしで
  // 指名なら入団（draftDecision の auto: true）。最後のドラフト（final）の指名漏れは引退（reason: 'lastDraft'）。
  // M9：高卒社会人の3・4年目（final: false）の指名漏れは戦力外の判定 → 戦力外なら引退（'released'）、残ったら draftChoice
  function draft(s, action, events, C) {
    const p = s.pending;
    const d = core.draft.decide(
      { kind: p.kind, mode: s.mode, player: s.player, record: lastRecord(s), year: p.year, age: p.age },
      s.rng,
      C
    );
    s.rng = d.rng;
    s.career.stages[s.career.stages.length - 1] = d.record;
    for (const e of d.events) events.push(e);
    if (core.draft.hasChoice(d.result.kind, C)) {
      setPhase(s, 'draftChoice', core.draft.choicePending(d.result, overallOf(s), s.mode, C));
      return;
    }
    if (d.result.drafted) {
      settleDraft(s, C.draft.choices.drafted[0], true, events, C, null, null);
      return;
    }
    const final = p.final !== false;
    if (final) {
      settleDraft(s, C.draft.choices.undrafted[0], true, events, C, 'lastDraft', null);
      return;
    }
    const rc = checkRelease(s, events, C);
    if (rc && rc.released) {
      settleDraft(s, C.draft.choices.undrafted[0], true, events, C, 'released', rc);
      return;
    }
    setPhase(s, 'draftChoice', core.draft.continuePending(d.result, overallOf(s), rc, C));
  }

  // ドラフトのあとの選択（docs/api.md 5節・7節。D-054）。choice は pending.options のどれか
  function decideDraft(s, action, events, C) {
    const options = s.pending.options;
    if (typeof action.choice !== 'string' || !options.includes(action.choice)) {
      throw badAction('選べない選択です: ' + action.choice + '（選べるもの: ' + options.join('・') + '）');
    }
    settleDraft(s, action.choice, false, events, C, 'quit', null);
  }

  // 選択を記録して進める：draftDecision →（join）draftBonus → gameEnded /（retire）gameEnded /
  // （refuse・continue）routeDecided → 次の段階の進学先。
  // M9：retire の reason（'quit' | 'lastDraft' | 'released'）と release（戦力外の ReleaseCheck）。段階の途中の
  // retire は gameEnded の前に stageEnded。高卒社会人の段階の途中の continue は次の年の始め（routeDecided なし）
  function settleDraft(s, choice, auto, events, C, reason, release) {
    const record = lastRecord(s);
    const d = record.draft;
    d.decision = choice;
    if (Array.isArray(record.drafts) && record.drafts.length > 0) record.drafts[record.drafts.length - 1].decision = choice;
    events.push({ type: 'draftDecision', kind: d.kind, choice, drafted: d.drafted, rank: d.drafted ? d.rank : null, auto, year: d.year });
    const ch = C.draft.choices;
    const midStage = s.career.year < C.timeline.stages[s.career.stage].spins;
    if (choice === ch.drafted[0]) {
      // 入団（join）：入団時の伸び（D-056）を当てて終わる
      const b = core.draft.applyJoinBonus({ player: s.player, rank: d.rank, mode: s.mode }, C);
      s.player = b.player;
      events.push(b.event);
      // 段階の途中の入団（高卒社会人の3・4年目）でも stageEnded は出さない（docs/api.md 7節の events の例どおり）
      endGame(s, true, events, C, 'joined', null);
      return;
    }
    if (choice === ch.undrafted[0]) {
      // やめる・引退（retire）：保存しない（D-053・D-054）
      if (midStage) closeStageEarly(s, events, C);
      endGame(s, false, events, C, reason || 'quit', release || null);
      return;
    }
    if (midStage) {
      // 続ける（M9、高卒社会人の3・4年目）：同じ段階の次の年の始め
      startYear(s, events, C);
      return;
    }
    // 指名を拒否して進む（refuse）・進む（continue）：進む先は総合で自動に決まる（D-030）。拒否しても伸びない
    const ov = overallOf(s);
    const route = core.draft.nextRoute(d.kind, ov, C);
    if (!route.next) throw new Error('次の段階がないドラフトです: ' + d.kind);
    const why = choice === ch.drafted[1] ? 'refused' : 'undrafted';
    events.push({ type: 'routeDecided', from: d.kind, next: route.next, overall: ov, threshold: route.threshold, reason: why });
    offerSchools(s, route.next, C);
  }

  // 最後に受けたドラフト（M9：社会人で最初のドラフトの前に戦力外になったら、前の段階のドラフト）
  function lastDraftOf(stages) {
    for (let i = stages.length - 1; i >= 0; i--) if (stages[i].draft) return stages[i].draft;
    throw new Error('ドラフトをまだ受けていません');
  }

  // 1プレイの終わり（docs/api.md 4節 Ending、8節 gameEnded）。joined なら state.result に SavedPlayer を入れる。
  // reason（M9）：'joined' | 'quit' | 'lastDraft' | 'released'、release：戦力外の ReleaseCheck（ほかは null）
  function endGame(s, joined, events, C, reason, release) {
    const stages = s.career.stages;
    const d = lastDraftOf(stages);
    const refused = [];
    for (const r of stages) {
      if (r.draft && r.draft.decision === C.draft.choices.drafted[1]) refused.push({ kind: r.draft.kind, rank: r.draft.rank });
    }
    const type = joined ? 'joined' : 'retired';
    const why = joined ? 'joined' : reason || 'quit';
    const rel = release ? Object.assign({}, release) : null;
    s.ending = {
      type,
      reason: why,
      release: rel,
      saved: joined,
      stage: s.career.stage,
      route: d.kind,
      drafted: joined,
      draftRank: joined ? d.rank : null,
      draftAge: d.age,
      joinBonus: joined ? core.draft.joinBonusAmount(d.rank, C) : null,
      joinGrowth: joined ? core.draft.joinGrowth(d.rank, s.mode, C) : null,
      overall: overallOf(s),
      refused,
    };
    events.push({
      type: 'gameEnded',
      ending: type,
      saved: joined,
      route: d.kind,
      drafted: joined,
      draftRank: joined ? d.rank : null,
      reason: why,
      release: rel ? Object.assign({}, rel) : null,
    });
    setPhase(s, 'result', null);
    s.result = joined ? core.save.toSavedPlayer(s, C) : null;
  }

  // 1つ前の局面に戻る（M8、D-070・D-071）。s をその場で setup.prev の写しに置き換える（キーの並びも prev のまま）。
  // M14（X3。PO の変更）：抽選の番号 setup.draws と使った引き直しの回数 setup.rerolls は、戻る前の値を持ち越す
  function back(s, action, events) {
    const prev = s.setup && s.setup.prev;
    if (!prev || typeof prev !== 'object') throw badPhase('戻る先がありません（phase: ' + s.phase + '）');
    const from = s.phase;
    const carry = { draws: s.setup.draws, rerolls: s.setup.rerolls };
    const next = clone(prev);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    if (s.setup && typeof s.setup === 'object') {
      for (const k of Object.keys(carry)) if (carry[k] !== undefined) s.setup[k] = carry[k];
    }
    events.push({ type: 'wentBack', from, to: s.phase });
  }

  const HANDLERS = { chooseMode, createPlayer, chooseTeammates, chooseSchool, spin, playTournament, draft, decideDraft };
  const BACK = 'back'; // 戻る行動の type（M8。pending.type とは別に、pending.canBack が true の局面で受け付ける）
  // 引き直す行動の type（M14、X3。pending.type とは別に、pending chooseTeammates の局面で受け付ける）
  const REROLL = 'reroll';

  // 写した state を、その場で1回の行動ぶん進める（step の中身。sim は写しを1回だけ作ってこれを繰り返す）。
  // 戻り値は events
  function apply(s, action, config) {
    const C = cfg(config);
    if (!s || typeof s !== 'object' || !s.pending || typeof s.pending.type !== 'string') {
      throw badPhase('いまは行動を受け付けません（phase: ' + (s && s.phase) + '）');
    }
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') throw badAction('行動の形が正しくありません');
    if (action.type === BACK) {
      if (s.pending.canBack !== true) throw badPhase('いまは戻れません（phase: ' + s.phase + '）');
      const backEvents = [];
      back(s, action, backEvents);
      return backEvents;
    }
    if (action.type === REROLL) {
      if (s.pending.type !== 'chooseTeammates') throw badPhase('いまは引き直せません（phase: ' + s.phase + '）');
      const rerollEvents = [];
      reroll(s, action, rerollEvents, cfg(config));
      return rerollEvents;
    }
    if (action.type !== s.pending.type) {
      throw badPhase('いまは ' + s.pending.type + ' を待っています（受け取った行動: ' + action.type + '）');
    }
    const handler = Object.prototype.hasOwnProperty.call(HANDLERS, action.type) ? HANDLERS[action.type] : null;
    if (!handler) throw badAction('知らない行動です: ' + action.type);
    const events = [];
    handler(s, action, events, C);
    return events;
  }

  // docs/api.md 5節。state は書き換えず、新しい state を返す
  function step(state, action, config) {
    if (!state || typeof state !== 'object') throw badPhase('state がありません');
    const s = clone(state);
    const events = apply(s, action, config);
    return { state: s, events };
  }

  core.game = { STATE_VERSION, newGame, step, apply, rerollInfo };
})(globalThis.Dopa);
