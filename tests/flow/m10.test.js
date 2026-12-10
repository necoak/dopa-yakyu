'use strict';
// T-1003（M10「入力の手間を減らす」のエンジンの部分、T-1001 の検証）の通しプレイの検査。
// 企画書「リールの見せ方 ＞ 段階ごとの物差し」「プレイヤーが決めるもの」、D-095、docs/api.md 9・10・11・16節の M10。
//
// tests/engine/m10.test.js（dev-engine）とは別に、通しプレイで次を確かめる。期待する値は docs/game-design.md の表を
// この検査の中で読み直したもの（config を読み替えただけにしない）。
//   1. 企画書の表（高校と段階ごとの物差し）が config の byStat・byStage と同じ。各表が役の並びで減らない。小学の四球は20個以下
//   2. 通しプレイ：spin の stage ごとに、数を数える指標の reelLine の値が企画書の表の stage の行の役の番号の値と同じ（範囲に収まる）。
//      率の指標・ベンチ外の「練習」・捕手の肩力は、段階を変えても同じ。M11：成績の段は能力のランクで1段ずれ（V4）、ベンチ入りは数を半分（V6）、球速は段階ごとの式（V5）
//   3. 通しプレイ：randomName の名前（直前の名前を avoid に渡す）で遊ばせ、名前が validateName を通り、直前と同じにならず、
//      選手・結果・保存データ（serialize → parse）に同じ名前で残る。randomName を呼んでも通しプレイの state は変わらない
//   4. 通しプレイの全局面で lastSetupOf が null（mode・create・teammates）か、parseLastSetup で往復できる形。lastTeammates の並びと欠け
//   5. parseLastSetup に乱れたデータを多数渡しても例外を投げない
//
// 回数：DOPA_FLOW_N（既定 300。1万回は DOPA_FLOW_N=10000 node --test tests/flow/m10.test.js）、最初のシード：DOPA_FLOW_SEED（既定 700000）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, playThrough, makeRand, json } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const V = Dopa.view;
const E = Dopa.engine;
const S = Dopa.save;
const MODES = Object.keys(C.modes);
const COMBOS = [];
for (const mode of MODES) for (const kind of ['batter', 'pitcher']) for (const policy of ['smart', 'random']) COMBOS.push({ mode, kind, policy });

const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 300);
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 700000;

// ---------------------------------------------------------------------------
// 企画書の表を読む（docs/game-design.md。「リールの見せ方」の節）
// ---------------------------------------------------------------------------
const DESIGN = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'game-design.md'), 'utf8');
const STAT_BY_LABEL = { パワー: 'power', 走力: 'speed', '肩力（捕手以外）': 'arm', 守備: 'defense', 選球眼: 'eye', スタミナ: 'stamina', 変化球: 'breaking' };
const COUNT_STATS = Object.values(STAT_BY_LABEL);
const STAGES_OF_LABEL = { 小学: ['elementary'], 中学: ['junior'], 大学: ['university'], 社会人: ['workHigh', 'workUniv'] };

function cells(line) {
  return line.split('|').slice(1, -1).map((s) => s.trim());
}
const DOC_HIGH = {}; // stat → 7つ（企画書「リールの見せ方」の表。高校）
const DOC_STAGE = {}; // stage → stat → 7つ
const DOC_HIGH_METRIC = {}; // stat → 指標の名前（企画書の表の2列目。V7 で肩力は「本塁補殺」）
const DOC_RATE = {}; // 指標の名前 → 7つ（率の指標）
{
  const start = DESIGN.indexOf('#### リールの見せ方');
  const end = DESIGN.indexOf('### ドパゾーン', start);
  assert.ok(start >= 0 && end > start, '企画書に「リールの見せ方」の節がない');
  for (const line of DESIGN.slice(start, end).split('\n')) {
    if (!line.startsWith('|')) continue;
    const c = cells(line);
    if (c.length === 9 && STAT_BY_LABEL[c[0]] && c[1] !== '指標') {
      DOC_HIGH[STAT_BY_LABEL[c[0]]] = c.slice(2);
      DOC_HIGH_METRIC[STAT_BY_LABEL[c[0]]] = c[1];
    } else if (c.length === 9 && STAGES_OF_LABEL[c[0]] && STAT_BY_LABEL[c[1]]) {
      for (const st of STAGES_OF_LABEL[c[0]]) {
        DOC_STAGE[st] = DOC_STAGE[st] || {};
        DOC_STAGE[st][STAT_BY_LABEL[c[1]]] = c.slice(2);
      }
    } else if (c.length === 9 && ['打率', '盗塁阻止率', 'ストライク率', '被打率'].includes(c[1])) {
      DOC_RATE[c[1]] = c.slice(2);
    }
  }
}
const num = (s) => parseInt(String(s).replace(/[^0-9]/g, ''), 10);
const OUTCOME_IDS = C.slot.outcomes.map((o) => o.id);

test('企画書の表（高校・段階ごとの物差し）を読めている（7つの指標 × 7つの役、4つの段階の表と社会人は高卒・大卒で同じ）', () => {
  sdeq(Object.keys(DOC_HIGH).sort(), [...COUNT_STATS].sort());
  for (const stat of COUNT_STATS) assert.equal(DOC_HIGH[stat].length, 7, '高校 ' + stat);
  sdeq(Object.keys(DOC_STAGE).sort(), ['elementary', 'junior', 'university', 'workHigh', 'workUniv']);
  for (const st of Object.keys(DOC_STAGE)) {
    sdeq(Object.keys(DOC_STAGE[st]).sort(), [...COUNT_STATS].sort(), st);
    for (const stat of COUNT_STATS) assert.equal(DOC_STAGE[st][stat].length, 7, st + ' ' + stat);
  }
  sdeq(DOC_STAGE.workHigh, DOC_STAGE.workUniv);
  sdeq(Object.keys(DOC_RATE).sort(), ['ストライク率', '打率', '被打率', '盗塁阻止率'].sort());
});

test('企画書の表と config が同じ：byStat（高校）と byStage（全段階 × 7つの指標 × 7つの役）。各表は役の並びで減らず、単位は高校の表と同じ', () => {
  const R = C.slot.reelStats;
  for (const stat of COUNT_STATS) sdeq(R.byStat[stat].values, DOC_HIGH[stat], '高校 ' + stat);
  sdeq(Object.keys(R.byStage).sort(), ['elementary', 'junior', 'university', 'workHigh', 'workUniv']);
  for (const st of Object.keys(R.byStage)) {
    sdeq(Object.keys(R.byStage[st]).sort(), [...COUNT_STATS].sort(), st + ' の指標');
    for (const stat of COUNT_STATS) {
      sdeq(R.byStage[st][stat], DOC_STAGE[st][stat], st + ' ' + stat);
      const unit = DOC_HIGH[stat][0].replace(/[0-9]/g, '');
      const ns = R.byStage[st][stat].map(num);
      for (let i = 0; i < 7; i++) assert.equal(R.byStage[st][stat][i].replace(/[0-9]/g, ''), unit, st + ' ' + stat + ' の単位');
      for (let i = 1; i < 7; i++) assert.ok(ns[i] >= ns[i - 1], st + ' ' + stat + ' が役の並びで減る: ' + R.byStage[st][stat].join(','));
      assert.ok(ns[6] > ns[3], st + ' ' + stat + ' のドパ級は大より大きい');
    }
  }
  // 率の指標は表を段階の側に持たない
  for (const st of Object.keys(R.byStage)) for (const k of Object.keys(R.byStage[st])) assert.ok(COUNT_STATS.includes(k), '段階の表に数でない指標 ' + k);
  // 小学の四球は20個以下（企画書の P4。T-1005 の確認の元）
  assert.ok(Math.max(...R.byStage.elementary.eye.map(num)) <= 20);
  // 段階の大小：同じ指標・同じ役でドパ級の数は 小学 ≤ 中学 ≤ 高校 ≤ 社会人（ホームラン・盗塁・四球・奪三振）。1年の試合の目安の並び
  for (const stat of ['power', 'speed', 'eye', 'breaking']) {
    const top = [R.byStage.elementary, R.byStage.junior, { [stat]: R.byStat[stat].values }, R.byStage.workHigh].map((t) => num(t[stat][6]));
    for (let i = 1; i < top.length; i++) assert.ok(top[i] >= top[i - 1], stat + ' のドパ級が段階で減る: ' + top.join(','));
  }
});

// ---------------------------------------------------------------------------
// 通しプレイ
// ---------------------------------------------------------------------------
// 名鑑（12人）：チームメイトに選ぶ
function makeStore(count) {
  let store = S.emptyStore();
  for (let i = 0; store.players.length < count; i++) {
    assert.ok(i < 800, '入団する選手が見つからない');
    const combo = COMBOS[i % COMBOS.length];
    const res = playThrough(Dopa, { seed: SEED0 + 900000 + i, mode: combo.mode, kind: combo.kind, policy: combo.policy }).state.result;
    if (res) store = S.addPlayer(store, res).store;
  }
  return store;
}

const sdeq = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code || 'NOCODE:' + e.message;
  }
  return null;
};

// V4 のずらし（-1・0・+1）：config.slot.reelStats.rankShift から引く（70 以上で1段上、39 以下で1段下）
function rankShiftOf(before) {
  const S = C.slot.reelStats.rankShift;
  if (typeof before !== 'number') return 0;
  return before >= S.upFrom ? 1 : before <= S.downTo ? -1 : 0;
}

// reelLine の確認（spin イベント1つ）
function checkSpin(e, position, stats) {
  const stage = e.stage;
  assert.ok(Object.keys(C.timeline.stages).includes(stage), '知らない段階 ' + stage);
  for (const reel of e.reels) {
    const idx = OUTCOME_IDS.indexOf(reel.outcome);
    assert.ok(idx >= 0);
    // 画面が渡す立場：公式戦に出られない年（playsGames が false。ベンチ外を除く）は 'none'（docs/api.md 10節 M11 V6）
    const role = e.role !== 'out' && e.playsGames === false ? 'none' : e.role;
    const line = V.reelLine(reel, position, role, stage);
    const base = V.reelLine(reel, position, role); // 段階を渡さない（高校の物差し）
    const catcherArm = reel.stat === 'arm' && position === 'catcher';
    if (role === 'out' || role === 'none') {
      assert.equal(line.metric, C.slot.reelStats.practiceMetric, '公式戦に出ない年は「練習」');
      assert.equal(line.value, C.slot.outcomes[idx].label);
      sdeq(line, base, '公式戦に出ない年は段階で変わらない');
      if (role === 'out') stats.out++;
      else stats.none = (stats.none || 0) + 1;
      continue;
    }
    if (COUNT_STATS.includes(reel.stat) && !catcherArm) {
      const docStage = stage === 'high' ? DOC_HIGH : DOC_STAGE[stage];
      assert.ok(docStage, '企画書の表にない段階 ' + stage);
      // 成績の段：役の番号を、スピンの前の能力のランクで1段ずらす（V4。config.slot.reelStats.rankShift。表の両端は超えない）。
      // ずらすのは成績の段だけで、格の名前と印（！・！！）は役のまま
      const shift = rankShiftOf(reel.before);
      const at = Math.max(0, Math.min(docStage[reel.stat].length - 1, idx + shift));
      let want = docStage[reel.stat][at];
      // ベンチ入りの年は、数を数える指標の数を半分（切り捨て）にする（V6。config.slot.reelStats.benchHalf・countedStats）
      const halved = role === 'bench' && C.slot.reelStats.benchHalf && C.slot.reelStats.countedStats.includes(reel.stat);
      if (halved) want = want.replace(/^\d+/, (n) => String(Math.floor(Number(n) / 2)));
      assert.equal(line.value, want, stage + ' ' + reel.stat + ' ' + reel.outcome + ' before=' + reel.before + ' role=' + role);
      assert.equal(line.grade, C.slot.outcomes[idx].label, '格の名前はずらさない');
      assert.equal(line.mark, C.slot.outcomes[idx].mark, '印はずらさない');
      const ns = docStage[reel.stat].map(num);
      assert.ok(num(line.value) >= (halved ? 0 : ns[0]) && num(line.value) <= ns[6], '範囲の外');
      assert.equal(line.metric, DOC_HIGH_METRIC[reel.stat]);
      assert.equal(line.mark, base.mark);
      assert.equal(line.metric, base.metric);
      stats.shifted[shift] = (stats.shifted[shift] || 0) + 1;
      if (halved) stats.halved++;
      const key = stage + ':' + reel.stat;
      stats.max[key] = Math.max(stats.max[key] || 0, num(line.value));
      stats.counted++;
    } else {
      if (reel.stat === 'velocity') {
        // 球速（V5）：段階ごとの式 min(cap, floor(base + v × per))（config.player.velocity.byStage。段階を省くと defaultStage の行）。
        // 球速は段階を渡すと表示が変わる（式が違う）ので、段階で変わらない検査から外す。ランクのずらし・ベンチ入りの半分もかけない
        const vel = C.player.velocity;
        const kmh = (v, st) => {
          const row = vel.byStage[st] || vel.byStage[vel.defaultStage];
          return Math.min(row.cap, Math.floor(row.base + v * row.per));
        };
        assert.equal(line.value, kmh(reel.after, stage) + 'km/h', stage + ' の球速');
        assert.equal(base.value, kmh(reel.after) + 'km/h', '段階を渡さないと既定の段階の式');
        const vrow = C.slot.reelStats.byStat.velocity;
        assert.equal(line.metric, kmh(reel.after, stage) > kmh(reel.before, stage) ? vrow.metric : vrow.metricNoGain);
        assert.equal(line.mark, C.slot.outcomes[idx].mark);
        stats.velocity = (stats.velocity || 0) + 1;
      } else {
        // 率の指標・捕手の肩力：段階を渡しても渡さなくても、どの段階でも同じ
        sdeq(line, base, '率の指標は段階で変わらない: ' + reel.stat + ' ' + stage);
        for (const st of Object.keys(C.timeline.stages)) sdeq(V.reelLine(reel, position, role, st), base, reel.stat + ' を ' + st + ' で引くと違う');
        stats.rate++;
      }
    }
    assert.ok(line.text.includes(line.metric) && line.text.includes(line.value));
    assert.ok(!/空振り|ゴロ|ヒット|二塁打|三塁打|本塁打|満塁弾/.test(line.text), '打球の名前: ' + line.text);
  }
}

// LastSetup の確認（state 1つ）
function checkLastSetup(state, store, stats) {
  const before = JSON.stringify(state);
  const before2 = JSON.stringify(state.rng);
  const setup = S.lastSetupOf(state);
  assert.equal(JSON.stringify(state), before, 'lastSetupOf が state を変えた');
  assert.equal(JSON.stringify(state.rng), before2);
  if (['mode', 'create', 'teammates'].includes(state.phase)) {
    assert.equal(setup, null, state.phase + ' では null');
    stats.nullPhases++;
    return;
  }
  assert.ok(setup, state.phase + ' では LastSetup');
  sdeq(Object.keys(setup), ['v', 'mode', 'name', 'position', 'teammates']);
  assert.equal(setup.v, 1);
  assert.equal(setup.mode, state.mode);
  assert.equal(setup.name, state.player.name);
  assert.equal(setup.position, state.player.position);
  sdeq(setup.teammates, state.teammates.map((t) => t.id));
  const text = S.serializeLastSetup(setup);
  assert.equal(typeof text, 'string');
  const back = S.parseLastSetup(text);
  assert.equal(back.ok, true);
  assert.equal(back.error, null);
  assert.equal(JSON.stringify(back.setup), JSON.stringify(setup), '往復');
  assert.equal(S.serializeLastSetup(back.setup), text);
  assert.ok(E.validateName(back.setup.name).ok && E.validateName(back.setup.name).name === back.setup.name);
  // lastTeammates：名鑑にいる分を id の並びで返す
  const got = S.lastTeammates(store, setup);
  const want = setup.teammates.map((id) => store.players.find((p) => p.id === id)).filter(Boolean);
  sdeq(got.map((p) => p.id), want.map((p) => p.id));
  stats.roundtrip++;
}

test('通しプレイ（randomName の名前・段階ごとの物差し・前回の設定）：例外なし、不変の性質がすべて保たれる（DOPA_FLOW_N 回。既定 300）', () => {
  const rand = makeRand(1003);
  const store = makeStore(12);
  const stats = { runs: 0, shifted: {}, halved: 0, counted: 0, rate: 0, out: 0, roundtrip: 0, nullPhases: 0, max: {}, names: new Set(), avoidHits: 0, stages: new Set(), withMates: 0, storeRoundtrip: 0 };
  let prevName = null;
  let saved = S.emptyStore();
  for (let i = 0; i < N; i++) {
    const combo = COMBOS[i % COMBOS.length];
    const seed = SEED0 + i;
    // randomName：直前の名前を avoid に渡す（おまかせを続けて押したときと同じ）。ときどき素の seed 以外の数も使う
    const nameSeed = i % 7 === 0 ? seed * 13 + 0.5 : seed;
    const name = E.randomName(nameSeed, prevName);
    assert.ok(E.validateName(name).ok);
    assert.equal(E.validateName(name).name, name);
    assert.ok([...name].length <= 6, '6文字以内: ' + name);
    if (prevName !== null) assert.notEqual(name, prevName, '直前と同じ名前');
    assert.equal(E.randomName(nameSeed, prevName), name, '同じ seed・同じ avoid なら同じ');
    prevName = name;
    stats.names.add(name);

    const want = rand.int(0, 3);
    const pool = store.players.slice();
    const chosen = [];
    while (chosen.length < want && pool.length > 0) chosen.push(pool.splice(rand.int(0, pool.length - 1), 1)[0]);
    if (chosen.length > 0) stats.withMates++;

    const states = [];
    const opts = { seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, name, teammates: json(chosen), back: i % 3 === 0 };
    opts.onStep = (st) => states.push(st);
    const r = playThrough(Dopa, opts);
    assert.equal(r.state.player.name, name, '選手の名前がおまかせの名前のまま');
    // randomName は state に触らない：同じ名前・同じ操作でもう一度遊ぶと同じ結果（間に randomName を挟む）
    if (i % 41 === 0) {
      E.randomName(seed + 1);
      const again = playThrough(Dopa, { seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, name, teammates: json(chosen), back: i % 3 === 0 });
      assert.equal(JSON.stringify(again.state), JSON.stringify(r.state), 'randomName を呼んだあとで結果が変わった');
    }

    // 段階ごとの物差し
    const position = r.state.player.position;
    for (const l of r.log) {
      for (const e of l.events) {
        if (e.type !== 'spin') continue;
        stats.stages.add(e.stage);
        checkSpin(e, position, stats);
      }
    }

    // 前回の設定：全局面
    const first = E.newGame({ seed, now: 1000 + seed }).state;
    checkLastSetup(first, store, stats);
    for (const st of states) checkLastSetup(st, store, stats);
    // 終わった state からの LastSetup は、読み直して同じモード・名前・守備位置・チームメイト
    const last = S.parseLastSetup(S.serializeLastSetup(S.lastSetupOf(r.state))).setup;
    assert.equal(last.name, name);
    sdeq(last.teammates, chosen.map((p) => p.id));
    sdeq(S.lastTeammates(store, last).map((p) => p.id), chosen.map((p) => p.id), 'lastTeammates の並び');
    // 名鑑から1人消えたら、その人だけ欠ける
    if (chosen.length > 0) {
      const gone = chosen[rand.int(0, chosen.length - 1)];
      const store2 = S.removePlayer(store, gone.id);
      sdeq(S.lastTeammates(store2, last).map((p) => p.id), chosen.filter((p) => p.id !== gone.id).map((p) => p.id));
    }

    // 入団した選手：保存データを往復しても名前が validateName を通る
    if (r.state.result) {
      assert.equal(r.state.result.name, name);
      saved = S.addPlayer(saved, r.state.result).store;
      while (saved.players.length > C.save.maxPlayers) saved = S.removePlayer(saved, saved.players[0].id);
    }
    if (i % 25 === 24 || i === N - 1) {
      const back = S.parse(S.serialize(saved));
      assert.equal(back.ok, true);
      assert.equal(back.dropped, 0);
      for (const p of back.store.players) {
        const v = E.validateName(p.name);
        assert.ok(v.ok && v.name === p.name, '保存データの名前が validateName を通らない: ' + p.name);
      }
      assert.equal(JSON.stringify(back.store), JSON.stringify(saved));
      saved = back.store;
      stats.storeRoundtrip++;
    }
    stats.runs++;
  }
  assert.equal(stats.runs, N);
  if (N >= 300) {
    for (const st of Object.keys(C.timeline.stages)) assert.ok(stats.stages.has(st), '通しプレイに段階 ' + st + ' が出ない');
    assert.ok(stats.counted > 0 && stats.rate > 0 && stats.out > 0 && stats.roundtrip > 0 && stats.nullPhases > 0 && stats.withMates > 0);
    // V4 のずらし（1段下・そのまま・1段上）とベンチ入りの半分が、通しプレイで実際に確かめられている
    for (const sh of [-1, 0, 1]) assert.ok(stats.shifted[sh] > 0, 'ランクずらし ' + sh + ' の場合が通しプレイに出ない');
    assert.ok(stats.velocity > 0, '球速の場合が通しプレイに出ない');
    assert.ok(stats.halved > 0, 'ベンチ入りの半分の場合が通しプレイに出ない');
  }
  if (process.env.DOPA_FLOW_VERBOSE) {
    process.stderr.write(`m10 通しプレイ ${N}回 / 数の指標 ${stats.counted} / 率の指標 ${stats.rate} / ベンチ外 ${stats.out} / 公式戦に出ない年 ${stats.none || 0} / ずらし ${JSON.stringify(stats.shifted)} / ベンチ入りの半分 ${stats.halved} / LastSetup の往復 ${stats.roundtrip}（null の局面 ${stats.nullPhases}）/ 名前の種類 ${stats.names.size} / 段階 ${[...stats.stages].join(',')} / チームメイトあり ${stats.withMates} / 保存の往復 ${stats.storeRoundtrip}\n`);
    const mx = Object.keys(stats.max).sort().map((k) => k + '=' + stats.max[k]);
    process.stderr.write('  段階ごとの最大の数 ' + mx.join(' ') + '\n');
  }
  // 小学の年の四球は20個以下
  if (stats.max['elementary:eye'] !== undefined) assert.ok(stats.max['elementary:eye'] <= 20, '小学の四球 ' + stats.max['elementary:eye']);
});

// ---------------------------------------------------------------------------
// parseLastSetup に乱れたデータ
// ---------------------------------------------------------------------------
test('parseLastSetup：乱れたデータ（壊した JSON・型違い・多数のでたらめ）を渡しても例外を投げず、結果の形が決まりどおり', () => {
  const rand = makeRand(31003);
  const store = makeStore(4);
  const good = { v: 1, mode: 'easy', name: 'ドパ太郎', position: 'short', teammates: store.players.map((p) => p.id).slice(0, 3) };
  const goodText = JSON.stringify(good);
  assert.equal(S.parseLastSetup(goodText).ok, true);
  const junk = [null, undefined, '', ' ', 'null', '[]', '{}', '5', '"x"', 'undefined', '{"v":1}', '{"v":2,"mode":"easy","name":"a","position":"short"}',
    '{"v":1,"mode":"hard","name":"a","position":"short"}', '{"v":1,"mode":"easy","name":"123456789","position":"short"}',
    '{"v":1,"mode":"easy","name":"a","position":"nope"}', '{"v":1,"mode":"easy","name":"a","position":"short","teammates":"x"}',
    '{"v":1,"mode":"easy","name":"","position":"short"}', '{"v":"1","mode":"easy","name":"a","position":"short"}',
    '{"v":1,"mode":"__proto__","name":"a","position":"short"}', '{"v":1,"mode":"easy","name":"a","position":"constructor"}',
    '{"__proto__":{"v":1}}', '{"v":1,"mode":"easy","name":"a\\nb","position":"short"}', '{"v":1,"mode":"easy","name":"\\u0000","position":"short"}',
    5, 0, NaN, true, false, {}, [], () => 1, Symbol('x'), { toString() { throw new Error('boom'); } }, new Date(), 10n];
  const check = (text, label) => {
    let r;
    assert.doesNotThrow(() => { r = S.parseLastSetup(text); }, label);
    assert.equal(typeof r.ok, 'boolean', label);
    sdeq(Object.keys(r).sort(), ['error', 'ok', 'setup'], label);
    if (r.ok) {
      assert.equal(r.error, null, label);
      sdeq(Object.keys(r.setup), ['v', 'mode', 'name', 'position', 'teammates'], label);
      assert.equal(r.setup.v, 1);
      assert.ok(Object.keys(C.modes).includes(r.setup.mode));
      assert.ok(Object.keys(C.player.positions).includes(r.setup.position));
      const v = E.validateName(r.setup.name);
      assert.ok(v.ok && v.name === r.setup.name, label + ' 名前');
      assert.ok(Array.isArray(r.setup.teammates) && r.setup.teammates.length <= C.teammates.maxCount);
      assert.equal(new Set(r.setup.teammates).size, r.setup.teammates.length);
      for (const id of r.setup.teammates) assert.match(id, /^p[0-9a-z]{8}$/);
      // 読めたものは、書いて読み直しても同じ
      assert.equal(JSON.stringify(S.parseLastSetup(S.serializeLastSetup(r.setup)).setup), JSON.stringify(r.setup), label);
      return 'ok';
    }
    assert.equal(r.setup, null, label);
    assert.ok(['empty', 'json', 'shape', 'version'].includes(r.error), label + ' error ' + r.error);
    return r.error;
  };
  const seen = {};
  junk.forEach((t, i) => { const k = check(t, 'junk ' + i); seen[k] = (seen[k] || 0) + 1; });
  // 期待する error の例
  assert.equal(S.parseLastSetup(null).error, 'empty');
  assert.equal(S.parseLastSetup('').error, 'empty');
  assert.equal(S.parseLastSetup('{x').error, 'json');
  assert.equal(S.parseLastSetup('[]').error, 'shape');
  assert.equal(S.parseLastSetup('{"v":2,"mode":"easy","name":"a","position":"short"}').error, 'version');
  assert.equal(S.parseLastSetup('{"v":1,"mode":"easy","name":"123456789","position":"short"}').error, 'shape');
  const N2 = Math.max(3000, Math.min(20000, N * 4));
  for (let i = 0; i < N2; i++) {
    let text = goodText;
    const how = i % 8;
    if (how === 0) text = goodText.slice(0, rand.int(0, goodText.length - 1)); // 途中で切れた
    else if (how === 1) { // 1文字を壊す
      const at = rand.int(0, goodText.length - 1);
      text = goodText.slice(0, at) + String.fromCharCode(rand.int(0, 65535)) + goodText.slice(at + 1);
    } else if (how === 2) { // 項目を消す・型を変える
      const o = JSON.parse(goodText);
      const keys = Object.keys(o);
      const k = keys[rand.int(0, keys.length - 1)];
      if (rand.next() < 0.4) delete o[k];
      else o[k] = [null, 'x', -1, 0, 1, {}, [], true, 'easy', 'short', 'ドパ太郎', 1e308][rand.int(0, 11)];
      text = JSON.stringify(o);
    } else if (how === 3) { // teammates を乱す
      const o = JSON.parse(goodText);
      const pick = () => [null, 5, 'x', 'p12345678', 'pABCDEFGH', 'p1234567', 'p123456789', {}, [], good.teammates[0], good.teammates[1] || 'p00000000'][rand.int(0, 10)];
      o.teammates = rand.next() < 0.2 ? pick() : Array.from({ length: rand.int(0, 8) }, pick);
      text = JSON.stringify(o);
    } else if (how === 4) { // 知らないキーを足す
      const o = JSON.parse(goodText);
      o['k' + rand.int(0, 9)] = { a: 1 };
      o.__proto__ = { v: 9 };
      text = JSON.stringify(o);
    } else if (how === 5) { // ランダムな文字列
      let s = '';
      const len = rand.int(0, 60);
      for (let k = 0; k < len; k++) s += String.fromCharCode(rand.int(0, 65535));
      text = s;
    } else if (how === 6) { // ランダムな JSON の値
      const pickv = () => [null, true, 0, 1, -1, 1.5, 'x', '', [], {}, 'easy', 'normal', 'veryEasy', 'short', 'pitcher'][rand.int(0, 14)];
      text = JSON.stringify({ v: pickv(), mode: pickv(), name: pickv(), position: pickv(), teammates: pickv() });
    } else text = JSON.stringify({ v: 1, mode: ['normal', 'easy', 'veryEasy'][rand.int(0, 2)], name: [...'ドパ太郎あいう球野薫'].sort(() => rand.next() - 0.5).slice(0, rand.int(0, 12)).join(''), position: Object.keys(C.player.positions)[rand.int(0, 6)], teammates: [] });
    const k = check(text, 'fuzz ' + i + ' ' + String(text).slice(0, 40));
    seen[k] = (seen[k] || 0) + 1;
  }
  for (const k of ['ok', 'empty', 'json', 'shape', 'version']) assert.ok(seen[k] > 0, k + ' の例がない: ' + JSON.stringify(seen));
});

test('lastSetupOf：読めない state・乱れた state を渡しても例外を投げない（null か決まりどおりの形）', () => {
  const rand = makeRand(5003);
  const real = playThrough(Dopa, { seed: SEED0 + 77, mode: 'easy', kind: 'batter', policy: 'smart' }).state;
  const vals = [null, undefined, 5, 'x', [], {}, { phase: 5 }, { phase: 'spin' }, { phase: 'spin', player: null }, { phase: 'spin', player: {} }, { phase: 'spin', mode: 'easy', player: { name: 'a', position: 'short' }, teammates: 'x' }];
  for (const v of vals) assert.doesNotThrow(() => S.lastSetupOf(v));
  for (let i = 0; i < 2000; i++) {
    const s = json(real);
    const keys = ['mode', 'player', 'teammates', 'phase'];
    const k = keys[rand.int(0, 3)];
    s[k] = [null, 'x', 1, [], {}, undefined, [null], [{ id: 5 }], { name: 5 }][rand.int(0, 8)];
    let r;
    assert.doesNotThrow(() => { r = S.lastSetupOf(s); }, JSON.stringify(s).slice(0, 80));
    if (r !== null) {
      assert.equal(S.parseLastSetup(S.serializeLastSetup(r)).ok, true, '作った LastSetup が読めない');
    }
  }
  assert.equal(code(() => S.parseLastSetup({ get toString() { throw new Error('x'); } })), null);
});
