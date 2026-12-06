// 状態と操作（T-108）：newGame と step。Dopa.core.game（公開名 Dopa.engine は public.js でつなぐ）
//
// 企画書：基本ゲームループ ＞ 1回のプレイの流れ、年表 / 進路とドラフト（フローチャート、ドラフトのあとの選択、
//         指名されたときの伸び）
// docs/api.md 4節（State、Ending）、5節（newGame・step）、6節（phase と pending）、7節（1年の流れとイベントの順番）、8節
// 決定：D-021（新設の公式戦）、D-026（節目の抽選はドラフトの前）、D-030（進む先は総合で決まる）、
//   D-053（社会人で指名漏れなら引退。保存しない）、D-054（高校・大学のドラフトのあとの選択）、D-056（入団時の伸び）、
//   D-067・D-068（チームメイトの重複の禁止と相性。中身は teammates.js）、D-070・D-071（始めるまでの「戻る」）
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
//
// 戻る（back。M8）：pending.canBack が true の局面（create・teammates）だけで受け付け、ほかは BAD_PHASE。
//   setup.prev を写して新しい state にする（乱数の状態・選手ID・モードを含めて、その局面に最初に来たときの state と
//   JSON で同じ）。だから戻ってから同じ行動を送れば同じ結果になる。events は wentBack（from・to）
//
// 乱数を引く順番（同じシードと同じ行動で同じ結果にするための決まり）：
//   newGame        … 選手ID（opts.id がないときだけ。core.player.makeId）
//   chooseMode     … 引かない
//   back           … 引かない（乱数の状態は戻った先の state のもの）
//   createPlayer   … 選手の抽選（core.player.create）
//   chooseTeammates… 地元チームの名前（core.school.kidsSchool）→ 小1の年の始め
//   年の始め       … レギュラー → ゾーン → 当たり年（core.school.yearStart）
//   spin           … core.slot.spin（大会のない年・出られない年は、続けて年の終わりへ）
//   playTournament … core.tournament.play → 年の終わりへ
//   年の終わり     … 最終年でなければ次の年の始め。最終年なら 節目（克服 → ひらめき → 継承）→ 次の段階の候補
//                    （core.school.rollOffers。ドラフトのある段階はドラフトを待つ）
//   chooseSchool   … 引かない → 1年目の年の始め
//   draft          … core.draft.decide（指名の判定だけ）。社会人のドラフトは続けて自動の選択へ（乱数は引かない）
//   decideDraft    … refuse・continue なら次の段階の候補（core.school.rollOffers）。join・retire は引かない
//                    （入団時の伸びは乱数を使わない）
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
      fixedBonus = Math.min(C.teammates.bonusCap, Math.max(0, b));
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
      setup: { playerId, teammateBonus: fixedBonus, prev: null },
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

  // 次の段階の進学先を選ぶ局面へ
  function offerSchools(s, stage, C) {
    const r = core.school.rollOffers({ stage, overall: overallOf(s) }, s.rng, C);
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
      // ドパゾーンは段階をまたいで続く（参照シミュレーションと同じ）
      zoneYears: prev ? prev.zoneYears : 0,
      luck: null,
      stages: (prev ? prev.stages : []).concat([st.record]),
    };
    startYear(s, events, C);
  }

  // 年の始め（docs/api.md 7節）：yearStarted → regularCheck → zone → poorLuck（→ zone）。phase: 'spin' で止まる
  function startYear(s, events, C) {
    const c = s.career;
    c.year += 1;
    c.spin += 1;
    events.push({ type: 'yearStarted', stage: c.stage, year: c.year, spin: c.spin, grade: core.view.gradeLabel(c.stage, c.year, C) });
    const res = core.school.yearStart(
      {
        schoolType: c.school.type,
        stage: c.stage,
        year: c.year,
        overall: overallOf(s),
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
    c.zoneYears = res.zoneYears;
    c.luck = res.luck;
    record.years.push({ year: c.year, spin: c.spin, regular: c.regular, luck: c.luck, zone: c.zoneYears > 0, injured: false, tier: null });
    for (const e of res.events) events.push(e);
    setPhase(s, 'spin', { type: 'spin', reels: C.slot.reels[s.player.kind] });
  }

  // 年の終わり：最終年でなければ次の年、最終年なら段階の終わり
  function endYear(s, events, C) {
    const c = s.career;
    if (c.year < C.timeline.stages[c.stage].spins) {
      startYear(s, events, C);
      return;
    }
    endStage(s, events, C);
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
      setPhase(s, 'draft', { type: 'draft', kind: draftKind, age: C.draft.ages[draftKind] });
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

  function createPlayer(s, action, events, C) {
    const r = core.player.create({ name: action.name, position: action.position, mode: s.mode, id: s.setup.playerId }, s.rng, C);
    const prev = clone(s); // back で戻る先（M8。選手を作る前の state。その setup.prev も入ったまま）
    s.player = r.player;
    s.rng = r.rng;
    s.setup.prev = prev;
    for (const e of r.events) events.push(e);
    setPhase(s, 'teammates', { type: 'chooseTeammates', max: C.teammates.maxCount, canBack: true });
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
    const schoolMult = core.school.practiceMult({ schoolType: c.school.type, regular: c.regular, luck: c.luck }, C);
    const r = core.slot.spin(
      {
        player: s.player,
        mode: s.mode,
        stage: c.stage,
        year: c.year,
        zone: c.zoneYears > 0,
        schoolMult,
        teammateBonus: s.teammateBonus,
      },
      s.rng,
      C
    );
    s.player = r.player;
    s.rng = r.rng;
    lastYear(lastRecord(s)).injured = r.events[0].injured;
    for (const e of r.events) events.push(e);

    const entry = core.tournament.entry({ schoolType: c.school.type, stage: c.stage, year: c.year, regular: c.regular }, C);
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
      },
      s.rng,
      C
    );
    s.player = r.player;
    s.rng = r.rng;
    c.stages[c.stages.length - 1] = core.tournament.recordResult(record, r.event.tier);
    events.push(r.event);
    endYear(s, events, C);
  }

  // ドラフト会議（docs/api.md 7節）：draft → 高校・大学は draftChoice で止まる。社会人は選択なしで
  // 指名なら入団、指名漏れなら引退（draftDecision の auto: true）
  function draft(s, action, events, C) {
    const d = core.draft.decide({ kind: s.pending.kind, mode: s.mode, player: s.player, record: lastRecord(s) }, s.rng, C);
    s.rng = d.rng;
    s.career.stages[s.career.stages.length - 1] = d.record;
    for (const e of d.events) events.push(e);
    if (core.draft.hasChoice(d.result.kind, C)) {
      setPhase(s, 'draftChoice', core.draft.choicePending(d.result, overallOf(s), s.mode, C));
      return;
    }
    settleDraft(s, core.draft.autoChoice(d.result.drafted, C), true, events, C);
  }

  // ドラフトのあとの選択（docs/api.md 5節・7節。D-054）。choice は pending.options のどれか
  function decideDraft(s, action, events, C) {
    const options = s.pending.options;
    if (typeof action.choice !== 'string' || !options.includes(action.choice)) {
      throw badAction('選べない選択です: ' + action.choice + '（選べるもの: ' + options.join('・') + '）');
    }
    settleDraft(s, action.choice, false, events, C);
  }

  // 選択を記録して進める：draftDecision →（join）draftBonus → gameEnded /（retire）gameEnded /
  // （refuse・continue）routeDecided → 次の段階の進学先
  function settleDraft(s, choice, auto, events, C) {
    const record = lastRecord(s);
    const d = record.draft;
    d.decision = choice;
    events.push({ type: 'draftDecision', kind: d.kind, choice, drafted: d.drafted, rank: d.drafted ? d.rank : null, auto });
    const ch = C.draft.choices;
    if (choice === ch.drafted[0]) {
      // 入団（join）：入団時の伸び（D-056）を当てて終わる
      const b = core.draft.applyJoinBonus({ player: s.player, rank: d.rank, mode: s.mode }, C);
      s.player = b.player;
      events.push(b.event);
      endGame(s, true, events, C);
      return;
    }
    if (choice === ch.undrafted[0]) {
      // やめる・引退（retire）：保存しない（D-053・D-054）
      endGame(s, false, events, C);
      return;
    }
    // 指名を拒否して進む（refuse）・進む（continue）：進む先は総合で自動に決まる（D-030）。拒否しても伸びない
    const ov = overallOf(s);
    const route = core.draft.nextRoute(d.kind, ov, C);
    if (!route.next) throw new Error('次の段階がないドラフトです: ' + d.kind);
    const reason = choice === ch.drafted[1] ? 'refused' : 'undrafted';
    events.push({ type: 'routeDecided', from: d.kind, next: route.next, overall: ov, threshold: route.threshold, reason });
    offerSchools(s, route.next, C);
  }

  // 1プレイの終わり（docs/api.md 4節 Ending、8節 gameEnded）。joined なら state.result に SavedPlayer を入れる
  function endGame(s, joined, events, C) {
    const stages = s.career.stages;
    const d = lastRecord(s).draft;
    const refused = [];
    for (const r of stages) {
      if (r.draft && r.draft.decision === C.draft.choices.drafted[1]) refused.push({ kind: r.draft.kind, rank: r.draft.rank });
    }
    const type = joined ? 'joined' : 'retired';
    s.ending = {
      type,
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
    events.push({ type: 'gameEnded', ending: type, saved: joined, route: d.kind, drafted: joined, draftRank: joined ? d.rank : null });
    setPhase(s, 'result', null);
    s.result = joined ? core.save.toSavedPlayer(s, C) : null;
  }

  // 1つ前の局面に戻る（M8、D-070・D-071）。s をその場で setup.prev の写しに置き換える（キーの並びも prev のまま）
  function back(s, action, events) {
    const prev = s.setup && s.setup.prev;
    if (!prev || typeof prev !== 'object') throw badPhase('戻る先がありません（phase: ' + s.phase + '）');
    const from = s.phase;
    const next = clone(prev);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    events.push({ type: 'wentBack', from, to: s.phase });
  }

  const HANDLERS = { chooseMode, createPlayer, chooseTeammates, chooseSchool, spin, playTournament, draft, decideDraft };
  const BACK = 'back'; // 戻る行動の type（M8。pending.type とは別に、pending.canBack が true の局面で受け付ける）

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

  core.game = { STATE_VERSION, newGame, step, apply };
})(globalThis.Dopa);
