'use strict';
// T-1306（M13、W4・W5。GitHub Issue #12・#13）
//   (W5) ドパゾーンの成果：Career の zoneRun と、zone の end イベントの summary: { years, bigHits, gain }（D-122）
//   (W4) 共有の文：Dopa.view.shareText(kind, state) と config.share（D-123）
// 企画書：画面構成・UI ＞ 改善の反映（M13）W4・W5
// 決定：D-115（数値と乱数を変えない・保存の形を変えない）、D-122、D-123
// docs/api.md 4節（Career.zoneRun）、8節（zone の summary）、10節（shareText）、16節 M13（share）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { stepDigest, stripM13State, withM13Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const SIM = Dopa.sim;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

const MODES = ['normal', 'easy', 'veryEasy'];
const POSITIONS = Object.keys(C.player.positions);
// 超特大以上の役（slot.homeRunOrBetterFrom から上）。テストでは config の役の並びから直接決める
const OUTCOME_IDS = C.slot.outcomes.map((o) => o.id);
const BIG = new Set(OUTCOME_IDS.slice(OUTCOME_IDS.indexOf(C.slot.homeRunOrBetterFrom)));

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// 通しプレイ。ドラフトのあとの選択は i から決める（入団・拒否・やめる・続けるを散らす）。
// onStep(before, action, r) を各 step で呼ぶ。戻り値は最後の state
function play(i, onStep) {
  const seed = 52000 + i;
  const opts = {
    mode: MODES[i % 3],
    policy: i % 2 ? 'random' : 'smart',
    position: POSITIONS[Math.floor(i / 6) % POSITIONS.length],
    teammateBonus: [0, 0.09, 0.15][Math.floor(i / 3) % 3],
  };
  let state = E.newGame({ seed, now: 0, teammateBonus: opts.teammateBonus }).state;
  let drafts = 0;
  for (let k = 0; state.phase !== 'result'; k++) {
    if (k > 500) throw new Error('終わらない: seed ' + seed);
    let action = SIM.autoAction(state, opts);
    if (action.type === 'decideDraft') {
      const o = state.pending.options;
      // i % 4：0 はいつも1つ目（入団・やめる）、1 はいつも2つ目（拒否して進む・続ける）、2・3 は交互
      const plan = i % 4;
      const pick = plan === 0 ? 0 : plan === 1 ? 1 : (drafts + plan) % 2;
      action = { type: 'decideDraft', choice: o[pick % o.length] };
      drafts++;
    }
    const r = E.step(state, action);
    if (onStep) onStep(state, action, r);
    state = r.state;
  }
  return state;
}

// ---------------------------------------------------------------------------
// W5：ゾーンの成果（D-122）
// ---------------------------------------------------------------------------

test('W5：zone の end の summary が、ゾーン中の spin イベントから数え直した値と一致する（通しプレイ 900人）', () => {
  const tally = {};
  const add = (k) => (tally[k] = (tally[k] || 0) + 1);
  let checkedEnds = 0;
  for (let i = 0; i < 900; i++) {
    // 数え直し：ゾーンに入ってからの spin（zone: true）の数・超特大以上のリールの数・リールの gain の和
    let run = null;
    let enterCause = null;
    let stagesCrossed = 0;
    let tournamentGain = 0;
    const final = play(i, (before, action, r) => {
      for (const e of r.events) {
        if (e.type === 'zone') {
          if (e.status === 'enter') {
            assert.equal(run, null, 'ゾーン外から入る');
            assert.ok(!('summary' in e), 'enter に summary は付けない');
            run = { years: 0, bigHits: 0, gain: 0 };
            enterCause = e.cause;
            stagesCrossed = 0;
            tournamentGain = 0;
          } else if (e.status === 'continue') {
            assert.ok(!('summary' in e), 'continue に summary は付けない');
            assert.ok(run, 'ゾーン中に続く');
            assert.equal(e.years, run.years + 1, 'continue の years は続いた年数（それまでのゾーン中のスピンの数 + 1）');
          } else {
            assert.equal(e.status, 'end');
            assert.ok(run, 'ゾーン中に終わる');
            assert.ok('summary' in e, 'end に summary が付く');
            const s = e.summary;
            deq(Object.keys(s), ['years', 'bigHits', 'gain'], 'summary の形');
            assert.equal(s.years, run.years, 'years：ゾーン中のスピンの数');
            assert.equal(s.bigHits, run.bigHits, 'bigHits：超特大以上のリールの数');
            assert.ok(Math.abs(s.gain - run.gain) < 1e-9, 'gain：リールの gain の和 ' + s.gain + ' / ' + run.gain);
            assert.ok(s.years >= 1 && s.years <= C.zone.maxYears, 'years は 1〜zone.maxYears');
            checkedEnds++;
            add('end:years' + s.years);
            add('end:cause:' + enterCause);
            if (s.bigHits > 0) add('end:bigHits>0');
            if (stagesCrossed > 0) add('end:crossStage');
            if (tournamentGain > 0) add('end:withTournament');
            run = null;
          }
        } else if (e.type === 'spin') {
          assert.equal(e.zone, run !== null, 'spin の zone はゾーン中かどうかと同じ');
          if (e.zone) {
            run.years += 1;
            for (const reel of e.reels) {
              if (BIG.has(reel.outcome)) run.bigHits += 1;
              run.gain += reel.gain;
            }
            if (e.injured) add('zoneSpin:injured');
          }
        } else if (e.type === 'stageStarted' && run) {
          stagesCrossed++;
        } else if (e.type === 'tournament' && run && e.gains) {
          // 大会の伸びは summary に含めない（上の数え直しに入れない。ここでは大会があったことだけを数える）
          tournamentGain += Object.keys(e.gains).reduce((a, k) => a + e.gains[k], 0);
        }
      }
      // state の career.zoneRun は、数え直しと同じ値（ゾーン外は null）
      const c = r.state.career;
      if (c) {
        assert.equal(c.zoneYears > 0, run !== null, 'zoneYears とゾーンの数え直しが合う');
        if (run === null) assert.equal(c.zoneRun, null, 'ゾーン外は zoneRun が null');
        else {
          assert.equal(c.zoneRun.years, run.years);
          assert.equal(c.zoneRun.bigHits, run.bigHits);
          assert.ok(Math.abs(c.zoneRun.gain - run.gain) < 1e-9);
        }
      }
    });
    // ゲームがゾーン中に終わったら end は出ない（成果も出ない。D-122 (3)）
    if (run !== null) {
      add('endedInZone');
      assert.ok(final.career.zoneRun, 'ゾーン中に終わった state には成果が残る');
    }
  }
  assert.ok(checkedEnds > 1000, 'end を十分に確かめた: ' + checkedEnds);
  // 年の抽選での突入・貧乏校の大当たりでの突入・最長3年・段階をまたぐゾーン・超特大以上を含むゾーン・大会のあるゾーン・
  // ゾーン中のけが・ゾーン中に終わったプレイを通った
  for (const k of ['end:cause:roll', 'end:cause:jackpot', 'end:years1', 'end:years2', 'end:years' + C.zone.maxYears, 'end:crossStage', 'end:bigHits>0', 'end:withTournament', 'zoneSpin:injured', 'endedInZone']) {
    assert.ok(tally[k] > 0, k + ' を通る（' + JSON.stringify(tally) + '）');
  }
});

test('W5：summary の gain は大会の伸びを含まない（スロットの伸びだけ）', () => {
  // ゾーン中に大会で伸びたゾーンを探し、summary.gain が spin の gain の和だけで、大会の分を足すと合わないことを確かめる
  let found = 0;
  for (let i = 0; i < 300 && found < 20; i++) {
    let run = null;
    play(i, (before, action, r) => {
      for (const e of r.events) {
        if (e.type === 'zone' && e.status === 'enter') run = { spin: 0, tour: 0 };
        else if (e.type === 'spin' && e.zone) run.spin += e.reels.reduce((a, x) => a + x.gain, 0);
        else if (e.type === 'tournament' && run && e.gains) run.tour += Object.keys(e.gains).reduce((a, k) => a + e.gains[k], 0);
        else if (e.type === 'zone' && e.status === 'end') {
          assert.ok(Math.abs(e.summary.gain - run.spin) < 1e-9);
          if (run.tour > 1e-6) {
            assert.ok(Math.abs(e.summary.gain - (run.spin + run.tour)) > 1e-6);
            found++;
          }
          run = null;
        }
      }
    });
  }
  assert.ok(found > 0, '大会で伸びたゾーンを通る');
});

test('W5：zoneRun は enter で { years: 0, bigHits: 0, gain: 0 }、ゾーン中のスピンで増え、end で null に戻る', () => {
  let enters = 0;
  for (let i = 0; i < 120; i++) {
    play(i, (before, action, r) => {
      const ev = r.events;
      const enterAt = ev.findIndex((e) => e.type === 'zone' && e.status === 'enter');
      if (enterAt < 0) return;
      // 入った年はまだスピンしていない（phase: 'spin'）。成果は 0 から
      assert.equal(r.state.phase, 'spin');
      deq(r.state.career.zoneRun, { years: 0, bigHits: 0, gain: 0 });
      enters++;
    });
  }
  assert.ok(enters > 20);
  // 新しいゲームの career は zoneRun: null から（Career の項目の並びは zoneYears のすぐあと）
  let s = E.newGame({ seed: 7, now: 0 }).state;
  for (const a of [{ type: 'chooseMode', mode: 'normal' }, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' }, { type: 'chooseTeammates', teammates: [] }]) {
    s = E.step(s, a).state;
  }
  const keys = Object.keys(s.career);
  assert.equal(keys[keys.indexOf('zoneYears') + 1], 'zoneRun');
  if (s.career.zoneYears === 0) assert.equal(s.career.zoneRun, null);
});

test('W5：zoneRun のない古い state（見本など）では、end の summary は null で、ゾーンの途中から成果を作らない', () => {
  let checked = 0;
  for (let i = 0; i < 200 && checked < 15; i++) {
    let state = null;
    // ゾーン中の spin の局面を1つ取り出す
    play(i, (before, action, r) => {
      if (!state && r.state.phase === 'spin' && r.state.career.zoneYears > 0) state = r.state;
    });
    if (!state) continue;
    const old = JSON.parse(JSON.stringify(state));
    delete old.career.zoneRun; // M13 の前の形
    const opts = { mode: state.mode, policy: 'smart', position: state.player.position };
    let s = old;
    let ended = false;
    for (let k = 0; k < 500 && s.phase !== 'result' && !ended; k++) {
      const r = E.step(s, SIM.autoAction(s, opts));
      for (const e of r.events) {
        if (e.type === 'zone' && e.status === 'end') {
          assert.equal(e.summary, null, '古い state の end の summary は null');
          ended = true;
        }
      }
      if (!ended && r.state.career && r.state.career.zoneYears > 0) {
        assert.ok(!r.state.career.zoneRun, 'ゾーンの途中から成果を作らない');
      }
      if (ended) assert.equal(r.state.career.zoneRun, null, 'end のあとは null');
      s = r.state;
    }
    if (ended) checked++;
  }
  assert.ok(checked > 5, '古い state でゾーンが終わるところを確かめた: ' + checked);
});

test('W5：乱数の並びと state が M13 の起点（d2f1b32）と同じ（zone の summary と career.zoneRun を除く。600人の全 step）', () => {
  // M13 の起点のエンジン（git archive d2f1b32 の src/engine）で stepDigest(Dopa, Dopa.config, 600) を回した値（T-1306 の作業で測った）
  const HEAD_DIGEST = { hash: '09d21be79bb4e784d756afe8121568566b0392fa2af4a3b15e74b20b934378ba', steps: 18075, plays: 600, zoneEnds: 1182 };
  // M14（T-1403、D-149 (3)）：M14 で変える値を M13 の値に戻した config で比べる
  deq(stepDigest(Dopa, withM13Values(C), 600), HEAD_DIGEST);
});

test('W5：保存データ（toSavedPlayer・state.result）に zoneRun と summary は入らず、zoneRun を除いた state と同じ', () => {
  let joined = 0;
  for (let i = 0; i < 150; i++) {
    const s = play(i);
    if (s.ending.type !== 'joined') continue;
    joined++;
    const saved = E.toSavedPlayer(s);
    const text = JSON.stringify(saved);
    assert.ok(!text.includes('zoneRun') && !text.includes('summary'), '保存データに入らない');
    deq(saved, E.toSavedPlayer(stripM13State(s)), 'zoneRun を除いた state から作っても同じ');
    deq(saved, s.result);
  }
  assert.ok(joined > 20);
});

test('W5：core.zone.addSpin・summaryOf は入力を変えず、乱数を引かない', () => {
  const Z = Dopa.core.zone;
  const run = deepFreeze(Z.newRun());
  const big = C.slot.homeRunOrBetterFrom;
  const spinEvent = deepFreeze({
    type: 'spin',
    zone: true,
    reels: [
      { stat: 'contact', outcome: big, gain: 10.5 },
      { stat: 'power', outcome: OUTCOME_IDS[OUTCOME_IDS.length - 1], gain: 20 },
      { stat: 'speed', outcome: OUTCOME_IDS[0], gain: 0 },
      { stat: 'arm', outcome: OUTCOME_IDS[OUTCOME_IDS.indexOf(big) - 1], gain: 4.25 },
    ],
  });
  const a = Z.addSpin(run, spinEvent);
  deq(a, { years: 1, bigHits: 2, gain: 34.75 });
  deq(Z.addSpin(a, spinEvent), { years: 2, bigHits: 4, gain: 69.5 });
  deq(Z.summaryOf(a), a);
  assert.notEqual(Z.summaryOf(a), a, '写しを返す');
  assert.equal(Z.summaryOf(null), null);
  assert.equal(Z.summaryOf(undefined), null);
});

// ---------------------------------------------------------------------------
// W4：共有の文（D-123）
// ---------------------------------------------------------------------------

test('W4：config.share（titleText・resultTexts の5つ・hashtag）。どの文にも http・URL がない', () => {
  assert.equal(C.share.titleText, '1タップで1年が進む育成スロット野球『ドパ球』');
  assert.equal(C.share.hashtag, '#ドパ球');
  deq(Object.keys(C.share.resultTexts), ['joined', 'quit', 'lastDraft', 'released', 'retired']);
  assert.equal(C.share.resultTexts.joined, '{name}（{position}）が{route}{rank}指名で入団！ 総合{overall}（{overallRank}）');
  for (const [k, t] of Object.entries(C.share.resultTexts)) {
    assert.ok(t.startsWith('{name}（{position}）'), k + '：名前と守備位置から始まる');
    assert.ok(t.endsWith('総合{overall}（{overallRank}）'), k + '：総合とランクで終わる');
    assert.ok(!t.includes('#'), k + '：ハッシュタグは shareText が付ける');
  }
  const all = JSON.stringify(C.share);
  assert.ok(!/https?:|www\.|:\/\//i.test(all), 'URL の文字がない');
  // 参照モードでも同じ（表示だけの値）
  deq(Dopa.createConfig(Dopa.configPatches.reference).share, C.share);
});

test('W4：shareText(title) はタイトルの文 + 半角の空白 + #ドパ球。state はいらない', () => {
  const want = '1タップで1年が進む育成スロット野球『ドパ球』 #ドパ球';
  assert.equal(V.shareText('title'), want);
  assert.equal(V.shareText('title', null), want);
  assert.equal(V.shareText('title', { phase: 'spin' }), want);
});

// 結果の文の期待値を config と表示の補助関数から組み立てる（shareText の実装とは別に書く）
function expectedResult(s) {
  const e = s.ending;
  const ov = s.result ? s.result.overall : V.overall(s.player.stats);
  const head = s.player.name + '（' + C.player.positions[s.player.position].label + '）';
  const tail = '総合' + V.statValue(ov) + '（' + V.rank(ov) + '） #ドパ球';
  switch (e.reason) {
    case 'joined':
      return head + 'が' + V.routeLabel(e.route, true) + V.draftRankLabel(e.draftRank) + '指名で入団！ ' + tail;
    case 'quit':
      return head + 'は' + e.draftAge + '歳で指名されず、引退を選んだ。 ' + tail;
    case 'lastDraft':
      return head + 'は' + e.draftAge + '歳の最後のドラフトでも指名されず、引退。 ' + tail;
    case 'released':
      return head + 'は' + V.gradeLabel(e.release.stage, e.release.year) + 'で退団して引退。 ' + tail;
    default:
      throw new Error('知らない終わり方: ' + e.reason);
  }
}

test('W4：shareText(result) が全部の終わり方（入団の4ルート・quit・lastDraft・released）で文を返す', () => {
  const seen = {};
  const KEYS = [
    'joined:high', 'joined:university', 'joined:workHigh', 'joined:workUniv',
    'quit:high', 'quit:university', 'quit:workHigh',
    'lastDraft:workHigh', 'lastDraft:workUniv',
    'released:workHigh', 'released:workUniv',
  ];
  // 900人は必ず回し、全部の終わり方がそろうまで続ける（3000人まで）。大卒社会人の戦力外はまれで、T-1405 で
  // 接待・超接待の値（M14 の X4）が変わって900人の中に入らなくなったため
  for (let i = 0; i < 3000 && (i < 900 || !KEYS.every((k) => seen[k] > 0)); i++) {
    const s = deepFreeze(play(i));
    const e = s.ending;
    const key = e.reason + ':' + (e.reason === 'released' ? e.release.stage : e.route);
    const text = V.shareText('result', s);
    assert.equal(text, expectedResult(s), key);
    assert.ok(!/https?:|:\/\//.test(text), 'URL を含まない');
    assert.ok(text.endsWith(' #ドパ球'));
    assert.ok(!text.includes('{') && !text.includes('undefined') && !text.includes('null') && !text.includes('NaN'), '埋め残しがない：' + text);
    seen[key] = (seen[key] || 0) + 1;
  }
  for (const k of KEYS) {
    assert.ok(seen[k] > 0, k + ' を通る（' + JSON.stringify(seen) + '）');
  }
});

// 結果の局面の state を作る（入団・引退）。overall は能力をそろえて決める
function resultState(over) {
  const o = Object.assign({ name: 'ドパ太郎', position: 'short', overall: 72.4, reason: 'joined', route: 'high', rank: 2, age: 18 }, over || {});
  const kind = C.player.positions[o.position].kind;
  const statKeys = kind === 'pitcher' ? ['velocity', 'control', 'stamina', 'breaking', 'stuff'] : ['contact', 'power', 'speed', 'arm', 'defense', 'eye'];
  const stats = {};
  for (const k of statKeys) stats[k] = o.overall;
  const joined = o.reason === 'joined';
  return {
    phase: 'result',
    mode: 'normal',
    player: { name: o.name, kind, position: o.position, pitcherStyle: kind === 'pitcher' ? 'power' : null, stats, abilities: [] },
    career: { stages: [] },
    ending: {
      type: o.reason === undefined ? o.type : joined ? 'joined' : 'retired',
      reason: o.reason,
      release: o.release || null,
      route: o.route,
      drafted: joined,
      draftRank: joined ? o.rank : null,
      draftAge: o.age,
    },
    result: joined ? { overall: o.resultOverall === undefined ? o.overall : o.resultOverall } : null,
  };
}

test('W4：企画書の例の形「ドパ太郎（遊撃手）が高卒2位指名で入団！ 総合72（A） #ドパ球」', () => {
  assert.equal(V.shareText('result', resultState()), 'ドパ太郎（遊撃手）が高卒2位指名で入団！ 総合72（A） #ドパ球');
  assert.equal(
    V.shareText('result', resultState({ name: 'ゼンカイ', position: 'pitcher', route: 'workUniv', rank: 1, overall: 80.9 })),
    'ゼンカイ（投手）が大卒社会人1位指名で入団！ 総合80（S） #ドパ球'
  );
  assert.equal(
    V.shareText('result', resultState({ reason: 'quit', route: 'university', age: 22, overall: 58.7 })),
    'ドパ太郎（遊撃手）は22歳で指名されず、引退を選んだ。 総合58（C） #ドパ球'
  );
  assert.equal(
    V.shareText('result', resultState({ reason: 'lastDraft', route: 'workHigh', age: 23, overall: 61 })),
    'ドパ太郎（遊撃手）は23歳の最後のドラフトでも指名されず、引退。 総合61（B） #ドパ球'
  );
  assert.equal(
    V.shareText('result', resultState({ reason: 'released', route: 'high', age: 18, overall: 39.99, release: { stage: 'workHigh', year: 2, age: 20, overall: 39.99, threshold: 44, released: true } })),
    'ドパ太郎（遊撃手）は社会人2年目で退団して引退。 総合39（E） #ドパ球'
  );
});

test('W4：総合とランクは結果カードと同じ（入団は保存データの総合、引退は能力から出した総合を切り捨て）', () => {
  // 入団：保存データの総合（小数第2位に丸めた値）で切り捨てる。79.996 は保存で 80 になり、カードは 80（S）
  assert.equal(V.shareText('result', resultState({ overall: 79.996, resultOverall: 80 })), 'ドパ太郎（遊撃手）が高卒2位指名で入団！ 総合80（S） #ドパ球');
  // 引退：能力の平均をそのまま切り捨てる
  assert.equal(V.shareText('result', resultState({ reason: 'quit', overall: 69.999 })), 'ドパ太郎（遊撃手）は18歳で指名されず、引退を選んだ。 総合69（B） #ドパ球');
});

test('W4：reason のない古い形の終わり方は type から（入団 → joined の文、引退 → retired の文）', () => {
  const j = resultState();
  delete j.ending.reason;
  j.ending.type = 'joined';
  assert.equal(V.shareText('result', j), 'ドパ太郎（遊撃手）が高卒2位指名で入団！ 総合72（A） #ドパ球');
  const r = resultState({ reason: 'quit' });
  delete r.ending.reason;
  assert.equal(V.shareText('result', r), 'ドパ太郎（遊撃手）は引退。 総合72（A） #ドパ球');
  // 知らない reason も type から
  const u = resultState({ reason: 'quit' });
  u.ending.reason = 'toString';
  assert.equal(V.shareText('result', u), 'ドパ太郎（遊撃手）は引退。 総合72（A） #ドパ球');
});

test('W4：長い名前（8文字）・記号を含む名前もそのまま入り、ほかの埋め字や置換の記号として読まない', () => {
  const long = 'ドパドパドパドパ';
  assert.equal(Array.from(long).length, C.player.nameMaxLength);
  assert.equal(V.shareText('result', resultState({ name: long })), long + '（遊撃手）が高卒2位指名で入団！ 総合72（A） #ドパ球');
  for (const name of ['{rank}', "$&$'$1", '{name}{age}', 'A　B　C', '𠮷野家𠮷野家𠮷野']) {
    const t = V.shareText('result', resultState({ name, reason: 'quit' }));
    assert.ok(t.startsWith(name + '（遊撃手）は18歳で'), name + ' → ' + t);
  }
  // 全部の守備位置
  for (const pos of POSITIONS) {
    assert.ok(V.shareText('result', resultState({ position: pos })).startsWith('ドパ太郎（' + C.player.positions[pos].label + '）が'));
  }
});

test('W4：shareText は state を書き換えず、結果の局面でない・知らない kind は Error', () => {
  const s = deepFreeze(resultState());
  const before = JSON.stringify(s);
  V.shareText('result', s);
  assert.equal(JSON.stringify(s), before);
  // エンジンは vm の別の領域で動くので、Error の種類ではなく文で確かめる
  const notResult = /結果の局面ではありません/;
  assert.throws(() => V.shareText('result', Object.assign({}, resultState(), { phase: 'spin' })), notResult);
  assert.throws(() => V.shareText('result', null), /状態がありません/);
  assert.throws(() => V.shareText('result', undefined), /状態がありません/);
  assert.throws(() => V.shareText('result', Object.assign({}, resultState(), { ending: null })), notResult);
  assert.throws(() => V.shareText('other', resultState()), /知らない共有の種類です/);
  assert.throws(() => V.shareText(undefined, resultState()), /知らない共有の種類です/);
  // 通しプレイの途中の state（phase が result でない）も Error
  const mid = E.newGame({ seed: 3, now: 0 }).state;
  assert.throws(() => V.shareText('result', mid), notResult);
  // 公開の名前（Dopa.view）にある
  assert.equal(typeof Dopa.view.shareText, 'function');
});

test('W4：config を渡すと、その config の言い回しを使う', () => {
  const c = Dopa.createConfig({ share: { titleText: 'あ', hashtag: '#い', resultTexts: { joined: '{name}:{rank}:{overall}' } } });
  assert.equal(V.shareText('title', null, c), 'あ #い');
  assert.equal(V.shareText('result', resultState(), c), 'ドパ太郎:2位:72 #い');
});
