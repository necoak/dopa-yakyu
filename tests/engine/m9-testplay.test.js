'use strict';
// T-918（M9 の追加）：テストプレイの反映のエンジンの部分（乱数は引かず、バランスに影響しない）
// 企画書：画面構成・UI ＞ テストプレイの反映（M9）U2・U4・U5・U7・U8・U9・U10・U11
// 決定：D-080（U1〜U11）、D-081（実装の形）、D-082 (2)(3)（注目度のしきい値、進学先の確認のしきい値）
// docs/api.md 8節（spin の stage・year・grade・role・multInfo、regularCheck の prevRole）、9節（scoutOutlook）、
//   10節（growthBreakdown・gainNote・abilityDescription・gradeShortLabel・stageWords・schoolTypeLabel・roleWarning、
//   reelLine の role と球速の「最速更新」）、16節（scout.outlook・schools.roleWarnBelow・namePool.suffixesByType・
//   slot.reelStats.practiceMetric・slot.breakdownLabels・slot.gainNotes・特殊能力の description・gradeLabels.*.short・stageWords）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { withM15Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const core = Dopa.core;
const E = Dopa.engine;
const V = Dopa.view;
const SIM = Dopa.sim;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' ' + a + ' / ' + b);
const MODES = ['normal', 'easy', 'veryEasy'];

function lastRecord(s) {
  return s.career.stages[s.career.stages.length - 1];
}

// 1プレイを最後まで進め、各 step で cb({ before, action, events, after }) を呼ぶ
function play(opts, cb, config) {
  let state = E.newGame({ seed: opts.seed, now: 0, teammateBonus: opts.teammateBonus }, config).state;
  for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
    const action = SIM.autoAction(state, opts, config);
    const r = E.step(state, action, config);
    if (cb) cb({ before: state, action, events: r.events, after: r.state });
    state = r.state;
  }
  assert.equal(state.phase, 'result', 'seed ' + opts.seed);
  return state;
}

// 選手を作った直後に伸び悩みを持つか（その seed と opts で）
function startsWithPlateau(opts, config) {
  let state = E.newGame({ seed: opts.seed, now: 0 }, config).state;
  state = E.step(state, SIM.autoAction(state, opts, config), config).state;
  state = E.step(state, SIM.autoAction(state, opts, config), config).state;
  return state.player.abilities.some((a) => a.id === 'plateau');
}

// M16（T-1601）：ゾーンの年の保証で選手が強くなり、決まったシードの通しプレイが伸び悩みの年（大学・社会人）を通らなく
// なったので、通しプレイは M16 で変える値を M15 の値に戻した config（helpers/rng-digest.js の withM15Values）で回す
// （このファイルが確かめる spin の印と倍率の内訳は、M16 の値によらない）
const VARIED_CONFIG = withM15Values(C);

// 多様な通しプレイ（3モード × 成長ボーナス 0・0.09・0.15 × 学校の選び方 random・smart × 野手・投手）。
// 伸び悩みは大学より前に持っていないと効かないので、最初から持つ seed も extra 個まぜる（高校のあとは大学へ寄せる）
function variedPlays(n, cb, extra) {
  const config = VARIED_CONFIG;
  const list = [];
  const make = (i) => ({
    seed: 18000 + i,
    mode: MODES[i % 3],
    teammateBonus: [0, 0.09, 0.15][Math.floor(i / 3) % 3],
    policy: i % 2 ? 'random' : 'smart',
    position: i % 4 < 2 ? 'pitcher' : 'catcher',
  });
  for (let i = 0; i < n; i++) list.push(make(i));
  let found = 0;
  for (let i = n; i < n + 5000 && found < (extra || 0); i++) {
    const o = Object.assign(make(i), { policy: 'smart' });
    if (startsWithPlateau(o, config)) {
      list.push(o);
      found++;
    }
  }
  for (const opts of list) play(opts, (ctx) => cb(ctx, opts), config);
}

// ---------------------------------------------------------------------------
// config（16節の M9 の追加）
// ---------------------------------------------------------------------------

test('config：注目度の段（当確 0.95・有力 0.5・注目 0.1・圏外）と進学先の確認 0.2（D-082 (2)(3)）', () => {
  deq(C.scout.outlook, [
    { id: 'sure', label: '当確', minChance: 0.95 },
    { id: 'strong', label: '有力', minChance: 0.5 },
    { id: 'watch', label: '注目', minChance: 0.1 },
    { id: 'none', label: '圏外', minChance: 0 },
  ]);
  assert.equal(C.schools.roleWarnBelow, 0.2);
  // M11（T-1103、V7）：公立の末尾（学園・学院・中等部を使わない）を足した
  deq(C.schools.namePool.suffixesByType, { public: { junior: ['中学校'], high: ['高校'], university: ['大学'] }, poor: { work: ['クラブ'] } });
  assert.equal(C.slot.reelStats.practiceMetric, '練習');
  deq(C.timeline.gradeLabels.workHigh.short, { prefix: '社', suffix: '' });
  deq(C.timeline.gradeLabels.workUniv.short, { prefix: '社', suffix: '' });
  assert.equal(C.draft.universityThreshold, 50);
});

// ---------------------------------------------------------------------------
// spin イベントの stage・year・grade・role・multInfo と regularCheck の prevRole（8節）
// ---------------------------------------------------------------------------

test('spin：stage・year・grade・role は同じ年の yearStarted と YearRecord の値。multInfo は multParts と矛盾しない', () => {
  let spins = 0;
  const seen = { regular: 0, bench: 0, out: 0, jackpot: 0, bust: 0, normalLuck: 0, plateau: 0, zone: 0 };
  let lastYearStarted = null;
  variedPlays(60, ({ before, events, after }, opts) => {
    for (const e of events) {
      if (e.type === 'yearStarted') lastYearStarted = e;
      if (e.type !== 'spin') continue;
      spins++;
      const c = before.career;
      const yr = lastRecord(before).years[lastRecord(before).years.length - 1];
      // スピンした年の値（state はもう次の年でも、イベントはこの年）
      assert.equal(e.stage, c.stage);
      assert.equal(e.year, c.year);
      assert.equal(e.stage, lastYearStarted.stage);
      assert.equal(e.year, lastYearStarted.year);
      assert.equal(e.grade, lastYearStarted.grade);
      assert.equal(e.grade, V.gradeLabel(c.stage, c.year));
      assert.equal(e.role, yr.role);
      assert.equal(e.role, c.role);
      // multInfo（倍率の内訳の元）
      const m = e.multInfo;
      deq(Object.keys(m), ['schoolType', 'role', 'poorLuck', 'growthType', 'growthTypeBase', 'growthTypeRevealed', 'plateau', 'teammateBonus', 'mode', 'zone']);
      assert.equal(m.growthTypeRevealed, before.player.growthTypeRevealed); // T-921
      assert.equal(m.schoolType, c.school.type);
      assert.equal(m.role, e.role);
      assert.equal(m.poorLuck, c.luck);
      assert.equal(m.poorLuck, yr.luck);
      assert.equal(m.growthType, before.player.growthType);
      assert.equal(m.growthTypeBase, C.growthTypes[m.growthType].mult[C.timeline.growthPeriodOfStage[c.stage]]);
      near(m.growthTypeBase + m.plateau, e.multParts.growthType, 1e-12, 'growthType');
      near(1 + m.teammateBonus, e.multParts.teammates, 1e-12, 'teammates');
      near(m.teammateBonus, opts.teammateBonus, 1e-12, 'teammateBonus');
      assert.equal(m.mode, opts.mode);
      assert.equal(m.zone, e.zone);
      assert.equal(m.zone, c.zoneYears > 0);
      // 通しプレイは VARIED_CONFIG（withM15Values。T-1603 の再調整で部費ガチャも M15 の値に戻る）で回すので、同じ config で引く
      assert.equal(e.multParts.school, core.school.practiceMult({ schoolType: m.schoolType, role: m.role, luck: m.poorLuck }, VARIED_CONFIG));
      seen[e.role]++;
      if (m.poorLuck === 'jackpot') seen.jackpot++;
      if (m.poorLuck === 'bust') seen.bust++;
      if (m.poorLuck === 'normal') seen.normalLuck++;
      if (m.plateau !== 0) seen.plateau++;
      if (m.zone) seen.zone++;
    }
  }, 8);
  assert.ok(spins > 600, String(spins));
  for (const k of Object.keys(seen)) assert.ok(seen[k] > 0, '通しプレイで ' + k + ' を通った: ' + JSON.stringify(seen));
});

test('regularCheck の prevRole：同じ段階の前の年の立場、段階の最初の年は null（高卒社会人の続ける年も同じ段階）', () => {
  let checks = 0;
  let firstYear = 0;
  let continued = 0;
  for (let i = 0; i < 80; i++) {
    // 高卒社会人は強豪に固定（レギュラーを取れずに続ける年が出やすい）
    const opts = { seed: 21000 + i, mode: MODES[i % 3], policy: 'random', forcedSchools: { workHigh: 'elite' } };
    play(opts, ({ before, events, after }) => {
      for (const e of events) {
        if (e.type !== 'regularCheck') continue;
        checks++;
        const years = lastRecord(after).years;
        const prev = years.length >= 2 ? years[years.length - 2].role : null;
        assert.equal(e.prevRole, prev, 'seed ' + opts.seed);
        assert.equal(e.role, years[years.length - 1].role);
        if (prev === null) firstYear++;
        if (before.phase === 'draftChoice' && prev !== null) continued++;
        deq(Object.keys(e), ['type', 'chance', 'success', 'guaranteed', 'role', 'benchChance', 'benchSuccess', 'prevRole', 'roleChances']);
      }
    });
  }
  assert.ok(checks > 300 && firstYear > 50, checks + ' / ' + firstYear);
  // 高卒社会人の3・4年目の指名漏れから続けた年（レギュラーでなく、もう一度判定する年）は少ないので、見つかるまで seed を足す
  for (let i = 80; i < 3000 && continued < 3; i++) {
    const opts = { seed: 21000 + i, mode: 'normal', policy: 'random', forcedSchools: { workHigh: 'elite' } };
    play(opts, ({ before, events, after }) => {
      if (before.phase !== 'draftChoice') return;
      for (const e of events) {
        if (e.type !== 'regularCheck') continue;
        const years = lastRecord(after).years;
        assert.equal(after.career.stage, 'workHigh');
        assert.ok(years.length >= 4);
        assert.equal(e.prevRole, years[years.length - 2].role);
        assert.notEqual(e.prevRole, 'regular');
        continued++;
      }
    });
  }
  assert.ok(continued >= 3, '高卒社会人の3・4年目の指名漏れから続けた年の prevRole を確かめた: ' + continued);
});

test('spin の追加は乱数を引かない：slot.spin に schoolType・role・luck を渡しても渡さなくても、乱数と選手は同じ', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const p = core.player.create({ name: 'テスト', position: seed % 2 ? 'pitcher' : 'first', mode: 'normal', id: 'ptest' }, core.rng.create(seed)).player;
    const base = { player: p, mode: 'normal', stage: 'high', year: 2, zone: seed % 5 === 0, schoolMult: 1.4, teammateBonus: 0.09 };
    const a = core.slot.spin(base, core.rng.create(seed * 7));
    const b = core.slot.spin(Object.assign({ schoolType: 'elite', role: 'regular', luck: null }, base), core.rng.create(seed * 7));
    deq(a.rng, b.rng);
    deq(a.player, b.player);
    deq(a.events[0].reels, b.events[0].reels);
    assert.equal(a.events[0].role, null);
    assert.equal(a.events[0].multInfo.schoolType, null);
    assert.equal(b.events[0].grade, '高2');
  }
});

// ---------------------------------------------------------------------------
// growthBreakdown（10節。U4）
// ---------------------------------------------------------------------------

function product(rows) {
  return rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1);
}

test('growthBreakdown：通しプレイの全 spin で、数のある行の積が spin.mult と 1e-9 以内で一致（3モード・チームメイト・貧乏校・ゾーン・伸び悩み）', () => {
  const seen = { modes: new Set(), jackpot: 0, bust: 0, zone: 0, plateau: 0, teammates: 0 };
  let n = 0;
  variedPlays(60, ({ events }) => {
    for (const e of events) {
      if (e.type !== 'spin') continue;
      n++;
      const b = V.growthBreakdown(e);
      assert.equal(b.mult, e.mult);
      near(product(b.rows), e.mult, 1e-9, 'product');
      const ids = b.rows.map((r) => r.id);
      deq(ids, e.zone ? ['school', 'growthType', 'mode', 'teammates', 'zone'] : ['school', 'growthType', 'mode', 'teammates']);
      for (const r of b.rows) {
        deq(Object.keys(r), ['id', 'label', 'mult', 'text', 'note', 'hidden']);
        assert.ok(typeof r.label === 'string' && r.label.length > 0 && !r.label.includes('{'), r.label);
      }
      seen.modes.add(e.multInfo.mode);
      if (e.multInfo.poorLuck === 'jackpot') seen.jackpot++;
      if (e.multInfo.poorLuck === 'bust') seen.bust++;
      if (e.zone) seen.zone++;
      if (e.multInfo.plateau !== 0) {
        seen.plateau++;
        assert.ok(b.rows[1].note && b.rows[1].note.includes('伸び悩み'), b.rows[1].note);
      } else assert.equal(b.rows[1].note, null);
      if (e.multInfo.teammateBonus > 0) seen.teammates++;
    }
  }, 8);
  assert.ok(n > 600);
  assert.equal(seen.modes.size, 3);
  for (const k of ['jackpot', 'bust', 'zone', 'plateau', 'teammates']) assert.ok(seen[k] > 0, k + ' ' + JSON.stringify(seen));
});

test('growthBreakdown：伸び悩みを持つ選手の大学・社会人（slot.spin を直接）でも積が一致し、note に「伸び悩み −0.1」', () => {
  for (const stage of ['university', 'workHigh', 'workUniv', 'high']) {
    for (const type of Object.keys(C.growthTypes)) {
      for (const mode of MODES) {
        const p = core.player.create({ name: 'テスト', position: 'first', mode, id: 'ptest' }, core.rng.create(3)).player;
        const player = Object.assign({}, p, { growthType: type, abilities: [core.abilities.makeEntry('plateau', 'start', 'elementary', 1, null, C)] });
        const r = core.slot.spin(
          { player, mode, stage, year: 1, zone: true, schoolMult: 0.3, teammateBonus: 0.15, schoolType: 'elite', role: 'out', luck: null },
          core.rng.create(11)
        );
        const e = r.events[0];
        const b = V.growthBreakdown(e);
        near(product(b.rows), e.mult, 1e-9, stage + ' ' + type + ' ' + mode);
        if (stage === 'high') assert.equal(b.rows[1].note, null);
        else assert.equal(b.rows[1].note, '伸び悩み −0.1');
        assert.equal(b.rows[0].label, V.schoolTypeLabel('elite', stage) + '・ベンチ外');
        assert.equal(b.rows[0].mult, 0.3);
      }
    }
  }
});

test('growthBreakdown：行の名前と文字（学校と立場・貧乏校の運・モード・チームメイト・ゾーン）。倍率は小数2桁まで', () => {
  const ev = (over) =>
    Object.assign(
      {
        type: 'spin',
        stage: 'high',
        year: 2,
        zone: false,
        mult: 1.4 * 1.2 * 1.09 * 1,
        multParts: { growthType: 1.2, school: 1.4, teammates: 1.09, mode: 1 },
        multInfo: { schoolType: 'elite', role: 'regular', poorLuck: null, growthType: 'normal', growthTypeBase: 1.2, plateau: 0, teammateBonus: 0.09, mode: 'normal', zone: false },
      },
      over
    );
  const b = V.growthBreakdown(ev());
  deq(b.rows, [
    { id: 'school', label: '強豪私立高・レギュラー', mult: 1.4, text: '×1.4', note: null, hidden: false },
    { id: 'growthType', label: '成長型', mult: 1.2, text: '×1.2', note: null, hidden: false },
    { id: 'mode', label: 'モード（通常）', mult: 1, text: '×1', note: null, hidden: false },
    { id: 'teammates', label: 'チームメイト +9%', mult: 1.09, text: '×1.09', note: null, hidden: false },
  ]);
  // ベンチ入り（api.md の例「強豪私立高・ベンチ入り」）
  assert.equal(V.growthBreakdown(ev({ multInfo: Object.assign({}, ev().multInfo, { role: 'bench' }) })).rows[0].label, '強豪私立高・ベンチ入り');
  // 貧乏校は立場ではなくその年の運（api.md の例「貧乏私立高・大当たり年」。M11 の V7 で表示は「無名私立高」）
  const poor = ev({ multParts: { growthType: 1.2, school: 1.8, teammates: 1.09, mode: 1 }, multInfo: Object.assign({}, ev().multInfo, { schoolType: 'poor', poorLuck: 'jackpot' }) });
  assert.equal(V.growthBreakdown(poor).rows[0].label, '無名私立高・大当たり年');
  const bust = ev({ multInfo: Object.assign({}, ev().multInfo, { schoolType: 'poor', poorLuck: 'bust' }) });
  // M15（Y4、D-167 (2)）：前の版の id 'bust' は5段階の表の「ハズレ年」（同じ0.5倍）として読む
  assert.equal(V.growthBreakdown(bust).rows[0].label, '無名私立高・ハズレ年');
  const big = ev({ multInfo: Object.assign({}, ev().multInfo, { schoolType: 'poor', poorLuck: 'bigBust' }) });
  assert.equal(V.growthBreakdown(big).rows[0].label, '無名私立高・大ハズレ年');
  const good = ev({ multInfo: Object.assign({}, ev().multInfo, { schoolType: 'poor', poorLuck: 'good' }) });
  assert.equal(V.growthBreakdown(good).rows[0].label, '無名私立高・当たり年');
  // 小学（少年野球チーム）、社会人（企業チーム）
  assert.equal(V.growthBreakdown(ev({ stage: 'elementary', multInfo: Object.assign({}, ev().multInfo, { schoolType: 'kids', role: 'out' }) })).rows[0].label, '少年野球チーム・ベンチ外');
  assert.equal(V.growthBreakdown(ev({ stage: 'workHigh', multInfo: Object.assign({}, ev().multInfo, { schoolType: 'public' }) })).rows[0].label, '一般企業チーム・レギュラー');
  // モードの名前、チームメイト0
  assert.equal(V.growthBreakdown(ev({ multInfo: Object.assign({}, ev().multInfo, { mode: 'veryEasy', teammateBonus: 0 }) })).rows[2].label, 'モード（超接待）');
  assert.equal(V.growthBreakdown(ev({ multInfo: Object.assign({}, ev().multInfo, { teammateBonus: 0 }) })).rows[3].label, 'チームメイト +0%');
  // ゾーンは倍率でない行（最後）
  const z = V.growthBreakdown(ev({ zone: true, multInfo: Object.assign({}, ev().multInfo, { zone: true }) }));
  // M16（T-1601、Q3・D-185 (5)）：ゾーンの年は必ず1つ以上が特大以上（slot.breakdownLabels.zoneText）
  deq(z.rows[4], { id: 'zone', label: 'ドパゾーン', mult: null, text: '特大以上が出やすい（2.5倍）。必ず1つ以上', note: null, hidden: false });
  // 倍率の文字：小数2桁まで、末尾の0なし。誤差の付いた値も丸める
  const t = V.growthBreakdown(ev({ multParts: { growthType: 1.2 - 0.1, school: 0.3, teammates: 1.135, mode: 0.65 } })).rows.map((r) => r.text);
  deq(t, ['×0.3', '×1.1', '×0.65', '×1.14']);
  // 入力は変えない
  const e0 = ev();
  const before = json(e0);
  V.growthBreakdown(e0);
  deq(e0, before);
});

test('growthBreakdown：multInfo のない古いイベントは multParts から作れる行だけ（名前は汎用）', () => {
  const old = { type: 'spin', zone: true, mult: 1.1 * 1.2, multParts: { growthType: 1.2, school: 1.1, teammates: 1, mode: 1 } };
  const b = V.growthBreakdown(old);
  deq(b.rows.map((r) => r.id), ['school', 'growthType', 'mode', 'teammates', 'zone']);
  deq(b.rows.map((r) => r.label), ['学校と立場', '成長型', 'モード', 'チームメイト', 'ドパゾーン']);
  near(product(b.rows), old.mult, 1e-12);
  // multParts もなければ倍率の行は出ない
  deq(V.growthBreakdown({ type: 'spin', mult: 1, zone: false }).rows, []);
});

// ---------------------------------------------------------------------------
// gainNote・abilityDescription（10節。U4・U5）
// ---------------------------------------------------------------------------

test('gainNote：半減は「能力が80以上なので伸びが半分」、上限は cap（省くとモードの statCap）を差し込む。知らない kind は空文字', () => {
  assert.equal(C.slot.highStatGainMult, 0.5, '「半分」の言い方は highStatGainMult 0.5 に合わせている');
  for (const mode of MODES) {
    assert.equal(V.gainNote('halved', mode), '能力が80以上なので伸びが半分');
    assert.equal(V.gainNote('capped', mode), '能力の上限 ' + C.modes[mode].statCap + ' に届いた');
  }
  assert.equal(V.gainNote('capped', 'easy'), '能力の上限 ' + C.modes.easy.statCap + ' に届いた');
  // M14（X5、docs/api.md 18.5）：第3引数 cap（突破した能力は120）。null・数でないものはモードの上限
  assert.equal(V.gainNote('capped', 'normal', 120), '能力の上限 120 に届いた');
  assert.equal(V.gainNote('capped', 'normal', null), '能力の上限 100 に届いた');
  assert.equal(V.gainNote('halved', 'normal', 120), '能力が80以上なので伸びが半分');
  assert.equal(V.gainNote('nope', 'normal'), '');
  assert.throws(() => V.gainNote('capped', 'nope'));
  // config の値を差し込む
  const X = Dopa.createConfig({ slot: { highStatThreshold: 70 }, modes: { normal: { statCap: 90 } } });
  assert.equal(V.gainNote('halved', 'normal', X), '能力が70以上なので伸びが半分');
  assert.equal(V.gainNote('capped', 'normal', X), '能力の上限 90 に届いた');
  assert.equal(V.gainNote('capped', 'normal', null, X), '能力の上限 90 に届いた');
  assert.equal(V.gainNote('capped', 'normal', 110, X), '能力の上限 110 に届いた');
});

test('abilityDescription：全特殊能力に1行の説明があり、数は config の値と同じ。知らない id は空文字', () => {
  const ids = [];
  for (const kind of ['batter', 'pitcher']) for (const stat of C.player.stats[kind]) ids.push(core.abilities.talentId(stat));
  ids.push(...Object.keys(C.abilities.rare), ...Object.keys(C.abilities.minus));
  assert.equal(ids.length, 11 + 6 + 4);
  for (const id of ids) {
    const d = V.abilityDescription(id);
    assert.ok(typeof d === 'string' && d.length > 0 && d.length <= 40, id + ' ' + d);
    assert.ok(!/[{}\n]/.test(d), id + ' ' + d);
  }
  // 〇〇の才：能力の名前と 1.3倍
  assert.equal(V.abilityDescription('talent:power'), 'パワーの大以上が出やすい（1.3倍）');
  assert.equal(V.abilityDescription('talent:velocity'), '球速の大以上が出やすい（1.3倍）');
  // レア・マイナス（企画書の一覧の効果と、config の数）
  assert.equal(C.abilities.rare.practiceDemon.missMult, 0.5);
  assert.equal(V.abilityDescription('practiceDemon'), '伸びなしの確率が半分');
  assert.equal(V.abilityDescription('bigStage'), '大会でいちばん下より上の結果が出やすい（1.3倍）');
  assert.equal(V.abilityDescription('scoutFavorite'), 'スカウト評価がさらに+2');
  assert.equal(V.abilityDescription('zoneBody'), 'ドパゾーンに入る確率が2倍');
  assert.equal(C.abilities.rare.limitless.highStatGainMult, 1);
  assert.equal(V.abilityDescription('limitless'), '能力80以上でも伸びが半分にならない');
  assert.equal(V.abilityDescription('reliableSenior'), 'チームメイトになると成長ボーナスが+2%');
  assert.equal(V.abilityDescription('injuryProne'), '毎年5%で、その年の全リールが伸びなし');
  assert.equal(V.abilityDescription('chokes'), '大会でいちばん下より上の結果のとき、25%で1段下がる');
  assert.equal(V.abilityDescription('streaky'), '伸びなしが1.5倍、超特大以上が1.3倍出やすい');
  assert.equal(V.abilityDescription('plateau'), '大学と社会人の成長倍率が−0.1');
  assert.equal(V.abilityDescription('nope'), '');
  assert.equal(V.abilityDescription('talent:nope'), '');
  // config の数を差し込む（値を変えると文も変わる）
  const X = Dopa.createConfig({ abilities: { talent: { doubleOrBetterMult: 1.25 }, minus: { injuryProne: { yearlyProb: 0.075 } } } });
  assert.equal(V.abilityDescription('talent:contact', X), 'ミートの大以上が出やすい（1.25倍）');
  assert.equal(V.abilityDescription('injuryProne', X), '毎年7.5%で、その年の全リールが伸びなし');
});

// ---------------------------------------------------------------------------
// gradeShortLabel・stageWords・schoolTypeLabel・roleWarning（10節。U8・U11）
// ---------------------------------------------------------------------------

test('gradeShortLabel：社会人は「社1」〜、ほかは gradeLabel と同じ', () => {
  for (let y = 1; y <= 5; y++) assert.equal(V.gradeShortLabel('workHigh', y), '社' + y);
  for (let y = 1; y <= 2; y++) assert.equal(V.gradeShortLabel('workUniv', y), '社' + y);
  assert.equal(V.gradeLabel('workHigh', 1), '社会人1年目');
  for (const stage of ['elementary', 'junior', 'high', 'university']) {
    for (let y = 1; y <= C.timeline.stages[stage].spins; y++) assert.equal(V.gradeShortLabel(stage, y), V.gradeLabel(stage, y));
  }
  assert.equal(V.gradeShortLabel('high', 3), '高3');
  assert.throws(() => V.gradeShortLabel('nope', 1));
});

test('stageWords：小学は入団、中学〜大学は入学・進学先、社会人は入社・所属先', () => {
  assert.equal(V.stageWords('elementary').join, '入団');
  for (const stage of ['junior', 'high', 'university']) deq(V.stageWords(stage), { join: '入学', choose: '進学先を選ぶ', place: '進学先' });
  for (const stage of ['workHigh', 'workUniv']) deq(V.stageWords(stage), { join: '入社', choose: '所属先を選ぶ', place: '所属先' });
  for (const stage of Object.keys(C.timeline.stages)) deq(Object.keys(V.stageWords(stage)), ['join', 'choose', 'place']);
  assert.throws(() => V.stageWords('nope'));
});

test('schoolTypeLabel：School の label と同じ（進学先の候補・小学のチーム）', () => {
  let rng = core.rng.create(5);
  for (let i = 0; i < 300; i++) {
    const stage = ['junior', 'high', 'university', 'workHigh', 'workUniv'][i % 5];
    const r = core.school.rollOffers({ stage, overall: 40 }, rng);
    rng = r.rng;
    for (const o of r.offers) assert.equal(V.schoolTypeLabel(o.school.type, stage), o.school.label);
  }
  assert.equal(V.schoolTypeLabel('kids', 'elementary'), core.school.kidsSchool(core.rng.create(1)).school.label);
  assert.equal(V.schoolTypeLabel('poor', 'workHigh'), '無名クラブチーム'); // M11（T-1103、V7・D-111）
  assert.equal(V.schoolTypeLabel('elite', 'high'), '強豪私立高');
  assert.throws(() => V.schoolTypeLabel('nope', 'high'));
});

test('roleWarning：レギュラーもベンチ入りも 0.2 未満なら true（ちょうど 0.2 は false）。進学先カードの roleChances で使える', () => {
  assert.equal(V.roleWarning({ regular: 0.19, bench: 0.19, out: 0.62 }), true);
  assert.equal(V.roleWarning({ regular: 0.2, bench: 0, out: 0.8 }), false);
  assert.equal(V.roleWarning({ regular: 0, bench: 0.2, out: 0.8 }), false);
  assert.equal(V.roleWarning({ regular: 0.1999999, bench: 0.1999999, out: 0.6 }), true);
  assert.equal(V.roleWarning({ regular: 1, bench: 0, out: 0 }), false);
  // 強豪で総合が低いと出る、確定の学校では出ない
  assert.equal(V.roleWarning(E.roleChances(20, 'elite', 'high')), true);
  assert.equal(V.roleWarning(E.roleChances(60, 'elite', 'high')), false);
  assert.equal(V.roleWarning(E.roleChances(0, 'rising', 'high')), false);
  // 進学先カード（SchoolOffer.roleChances）と同じ値で判定できる
  const r = core.school.rollOffers({ stage: 'high', overall: 22 }, core.rng.create(9));
  for (const o of r.offers) {
    const rc = o.roleChances;
    assert.equal(V.roleWarning(rc), rc.regular < 0.2 && rc.bench < 0.2);
  }
  const X = Dopa.createConfig({ schools: { roleWarnBelow: 0.5 } });
  assert.equal(V.roleWarning({ regular: 0.4, bench: 0.4, out: 0.2 }, X), true);
});

// ---------------------------------------------------------------------------
// reelLine の role（ベンチ外）と球速の「最速更新」（10節。U7・U10）
// ---------------------------------------------------------------------------

function reel(stat, outcome, over) {
  const o = C.slot.outcomes.find((x) => x.id === outcome);
  return Object.assign({ stat, outcome, roll: o.min, gain: o.min, before: 40, after: 40 + o.min, halved: false, capped: false }, over);
}

test('reelLine：ベンチ外（role "out"）は全能力・全役で「練習 ＜格＞」（試合の成績を出さない）', () => {
  for (const position of Object.keys(C.player.positions)) {
    const kind = C.player.positions[position].kind;
    for (const stat of C.player.stats[kind]) {
      C.slot.outcomes.forEach((o) => {
        const l = V.reelLine(reel(stat, o.id), position, 'out');
        deq(Object.keys(l), ['stat', 'outcome', 'grade', 'metric', 'value', 'mark', 'text']);
        assert.equal(l.metric, '練習');
        assert.equal(l.value, o.label);
        assert.equal(l.grade, o.label);
        assert.equal(l.mark, o.mark);
        assert.equal(l.text, '練習 ' + o.label + o.mark);
        assert.ok(!/km\/h|本|割|個|回|%/.test(l.text), l.text);
      });
    }
  }
  assert.equal(V.reelLine(reel('power', 'triple'), 'first', 'out').text, '練習 特大！');
  assert.equal(V.reelLine(reel('velocity', 'homeRun', { before: 40, after: 52 }), 'pitcher', 'out').text, '練習 超特大！！');
});

// M11（T-1103、V6）：ベンチ入り（'bench'）は数を数える指標の数が半分になるので、ここでは率の指標と球速で比べる
// （数を数える指標の半分は tests/engine/m11.test.js）
test('reelLine：role が regular・null・省略なら M7 と同じ。3番目が object なら config として読む', () => {
  const X = Dopa.createConfig({ slot: { reelStats: { practiceMetric: '自主練', byStat: { contact: { metric: '打率X' } } } } });
  for (const stat of ['contact', 'stuff', 'velocity']) {
    for (const o of C.slot.outcomes) {
      const r = reel(stat, o.id);
      const pos = C.player.stats.batter.includes(stat) ? 'first' : 'pitcher';
      const plain = json(V.reelLine(r, pos));
      for (const role of ['regular', 'bench', null, undefined]) deq(V.reelLine(r, pos, role), plain, String(role));
      // M7 の呼び方 reelLine(reel, position, config)
      deq(V.reelLine(r, pos, X), V.reelLine(r, pos, null, X));
      deq(V.reelLine(r, pos, C), plain);
    }
  }
  assert.equal(V.reelLine(reel('contact', 'double'), 'first', X).metric, '打率X');
  assert.equal(V.reelLine(reel('contact', 'double'), 'first', 'out', X).text, '自主練 大！');
  // 入力は変えない
  const r = reel('contact', 'double');
  const before = json(r);
  V.reelLine(r, 'first', 'out');
  deq(r, before);
});

test('reelLine：球速の「最速更新」は km/h の表示（切り捨て）が上がったときだけ。before がなければ gain > 0', () => {
  // 110 + v × 0.5 の切り捨て：51 → 135、51.9 → 135（同じ）、52 → 136
  assert.equal(V.velocityKmh(51), 135);
  assert.equal(V.velocityKmh(51.9), 135);
  assert.equal(V.velocityKmh(52), 136);
  const same = V.reelLine(reel('velocity', 'grounder', { gain: 0.9, before: 51, after: 51.9 }), 'pitcher');
  assert.equal(same.metric, '最速');
  assert.equal(same.text, '最速 135km/h');
  const up = V.reelLine(reel('velocity', 'grounder', { gain: 1, before: 51, after: 52 }), 'pitcher');
  assert.equal(up.metric, '最速更新');
  assert.equal(up.text, '最速更新 136km/h');
  // 160km/h で頭打ち：after が上がっても km/h が同じなら「最速」
  assert.equal(V.reelLine(reel('velocity', 'homeRun', { gain: 5, before: 100, after: 100 }), 'pitcher').metric, '最速');
  assert.equal(V.reelLine(reel('velocity', 'homeRun', { gain: 8, before: 92, after: 100 }), 'pitcher').metric, '最速更新');
  // before のない古いリールは M7 のとおり gain > 0
  const noBefore = (over) => {
    const r = reel('velocity', 'single', over);
    delete r.before;
    return r;
  };
  assert.equal(V.reelLine(noBefore({ gain: 0.5, after: 51.9 }), 'pitcher').metric, '最速更新');
  assert.equal(V.reelLine(noBefore({ gain: 0, after: 51.9 }), 'pitcher').metric, '最速');
  // 通しプレイ：km/h が同じで gain > 0 の年が実際にあり、そこで「最速」になる
  let sameKmh = 0;
  for (let seed = 1; seed <= 40; seed++) {
    play({ seed, mode: MODES[seed % 3], position: 'pitcher' }, ({ events }) => {
      for (const e of events) {
        if (e.type !== 'spin') continue;
        for (const rl of e.reels) {
          if (rl.stat !== 'velocity') continue;
          const up2 = V.velocityKmh(rl.after) > V.velocityKmh(rl.before);
          assert.equal(V.reelLine(rl, 'pitcher', e.role).metric, e.role === 'out' ? '練習' : up2 ? '最速更新' : '最速');
          if (rl.gain > 0 && !up2) sameKmh++;
        }
      }
    });
  }
  assert.ok(sameKmh > 0, String(sameKmh));
});

// ---------------------------------------------------------------------------
// scoutOutlook（9節。U9・U2）
// ---------------------------------------------------------------------------

function expectedLevel(chance, config) {
  for (const l of (config || C).scout.outlook) if (chance >= l.minChance) return l;
  return null;
}

test('scoutOutlook：高校・大学・社会人の各局面で、draftChance と同じ確率・注目度の段・学年と年齢。小学・中学・結果は null', () => {
  const seen = { high: 0, university: 0, workHigh: 0, workUniv: 0, nullStages: 0, draft: 0, levels: new Set(), ages: new Set() };
  for (let i = 0; i < 90; i++) {
    const opts = { seed: 24000 + i, mode: MODES[i % 3], policy: i % 2 ? 'random' : 'smart' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    while (state.phase !== 'result') {
      const frozen = json(state);
      const o = E.scoutOutlook(state);
      deq(state, frozen, '入力は変えない');
      const c = state.career;
      const st = c ? C.timeline.stages[c.stage] : null;
      if (!c || !st.draft) {
        assert.equal(o, null, 'ドラフトのない段階・始まる前は null: ' + state.phase + ' ' + (c && c.stage));
        if (c) seen.nullStages++;
      } else if (o === null) {
        // 残りのドラフトがない：その段階のドラフトをもう全部受けた（進学先選び・ドラフトのあとの選択）
        const taken = lastRecord(state).drafts.map((d) => d.year);
        assert.ok(st.draftYears.filter((y) => y >= c.year).every((y) => taken.includes(y)), state.phase + ' ' + c.stage + ' ' + c.year);
        assert.ok(['school', 'draftChoice'].includes(state.phase), state.phase);
      } else {
        deq(Object.keys(o), ['stage', 'draftKind', 'year', 'age', 'chance', 'level', 'label', 'university']);
        assert.equal(o.stage, c.stage);
        assert.equal(o.draftKind, st.draft);
        if (state.phase === 'draft') {
          assert.equal(o.year, state.pending.year);
          assert.equal(o.age, state.pending.age);
        } else {
          const taken = lastRecord(state).drafts.map((d) => d.year);
          assert.equal(o.year, st.draftYears.find((y) => y >= c.year && !taken.includes(y)));
        }
        assert.equal(o.age, core.draft.ageAt(c.stage, o.year));
        const total = E.scoutBreakdown(state).total;
        assert.equal(o.chance, E.draftChance(total, o.draftKind, state.mode, o.age));
        const l = expectedLevel(o.chance);
        assert.equal(o.level, l.id);
        assert.equal(o.label, l.label);
        if (c.stage === 'high') {
          const ov = V.overall(state.player.stats);
          deq(o.university, { threshold: 50, overall: ov, reached: ov >= 50 });
        } else assert.equal(o.university, null);
        seen[c.stage]++;
        seen.levels.add(o.level);
        seen.ages.add(c.stage + ':' + o.age);
      }
      const action = SIM.autoAction(state, opts);
      const r = E.step(state, action);
      if (state.phase === 'draft') {
        // ドラフト会議の前の目安は、その会議の指名の確率と同じ値
        const d = r.events.find((e) => e.type === 'draft');
        assert.equal(o.chance, d.chance, 'draft の chance と一致');
        assert.equal(o.age, d.age);
        assert.equal(o.year, d.year);
        seen.draft++;
      }
      state = r.state;
    }
    assert.equal(E.scoutOutlook(state), null, '結果の局面は null');
  }
  for (const k of ['high', 'university', 'workHigh', 'workUniv', 'nullStages', 'draft']) assert.ok(seen[k] > 0, k + ' ' + JSON.stringify(seen));
  assert.equal(seen.levels.size, 4, [...seen.levels].join(','));
  for (const a of ['workHigh:21', 'workHigh:22', 'workHigh:23', 'high:18', 'university:22', 'workUniv:24']) assert.ok(seen.ages.has(a), a + ' ' + [...seen.ages].join(','));
});

// 高校の段階を進めた state（seed から高校の1年目の spin の局面まで）
function stateAt(pred, seed, opts) {
  let state = E.newGame({ seed, now: 0 }).state;
  const o = Object.assign({ seed, mode: 'normal' }, opts);
  while (state.phase !== 'result') {
    if (pred(state)) return state;
    state = E.step(state, SIM.autoAction(state, o)).state;
  }
  return null;
}

test('scoutOutlook：段の境目は minChance ちょうどで上の段（>=）、それ未満は下の段', () => {
  const s = stateAt((x) => x.career && x.career.stage === 'high' && x.phase === 'spin', 5);
  const p = E.scoutOutlook(s).chance;
  assert.ok(p > 0 && p < 1);
  const mk = (sure, strong, watch) =>
    Dopa.createConfig({
      scout: {
        outlook: [
          { id: 'sure', label: '当確', minChance: sure },
          { id: 'strong', label: '有力', minChance: strong },
          { id: 'watch', label: '注目', minChance: watch },
          { id: 'none', label: '圏外', minChance: 0 },
        ],
      },
    });
  const at = (cfg) => core.draft.scoutOutlook(s, cfg).level;
  assert.equal(at(mk(p, p, p)), 'sure');
  assert.equal(at(mk(p + 1e-12, p, p)), 'strong');
  assert.equal(at(mk(p + 1e-12, p + 1e-12, p)), 'watch');
  assert.equal(at(mk(p + 1e-12, p + 1e-12, p + 1e-12)), 'none');
  assert.equal(E.scoutOutlook(s, mk(p + 1e-12, p + 1e-12, p + 1e-12)).label, '圏外');
  // 既定のしきい値（0.95・0.5・0.1）の境目
  for (const [ch, id] of [[0.95, 'sure'], [0.9499, 'strong'], [0.5, 'strong'], [0.4999, 'watch'], [0.1, 'watch'], [0.0999, 'none'], [0, 'none']]) {
    assert.equal(expectedLevel(ch).id, id, String(ch));
  }
});

test('scoutOutlook：高卒社会人の学年ごとの次のドラフト（1・2年目は3年目21歳、続けた4年目は22歳、5年目は23歳）', () => {
  let found = 0;
  for (let seed = 1; seed <= 400 && found < 3; seed++) {
    let state = E.newGame({ seed, now: 0 }).state;
    const opts = { seed, mode: 'normal', forcedSchools: {} };
    let ok = false;
    while (state.phase !== 'result') {
      const c = state.career;
      if (c && c.stage === 'workHigh') {
        ok = true;
        const o = E.scoutOutlook(state);
        if (state.phase === 'spin' || state.phase === 'tournament') {
          const y = Math.max(3, c.year);
          assert.equal(o.year, y, 'year ' + c.year);
          assert.equal(o.age, 21 + (y - 3));
        }
        if (state.phase === 'draftChoice') {
          // 3・4年目の指名漏れで残ったとき：次の年のドラフト
          assert.equal(o.year, c.year + 1);
          assert.equal(o.age, 21 + (c.year + 1 - 3));
          assert.equal(state.pending.nextYear, o.year);
        }
      }
      state = E.step(state, SIM.autoAction(state, opts)).state;
    }
    if (ok) found++;
  }
  assert.ok(found >= 3, String(found));
});

// ---------------------------------------------------------------------------
// 貧乏の社会人の名前「〇〇クラブ」と乱数の並び（16節 schools.namePool.suffixesByType。U11）
// ---------------------------------------------------------------------------

// T-910 の名前の材料（suffixesByType を外した config）
const T910 = Dopa.createConfig({ schools: { namePool: { suffixesByType: { poor: { work: null } } } } });

test('学校の名前：貧乏の社会人は「〇〇クラブ」、ほかの種類と時期は今までの材料', () => {
  let rng = core.rng.create(77);
  let poorWork = 0;
  for (let i = 0; i < 600; i++) {
    const stage = ['junior', 'high', 'university', 'workHigh', 'workUniv'][i % 5];
    const r = core.school.rollOffers({ stage, overall: 45 }, rng);
    rng = r.rng;
    const period = C.timeline.growthPeriodOfStage[stage];
    for (const o of r.offers) {
      const name = o.school.name;
      const prefix = C.schools.namePool.prefixes.find((p) => name.startsWith(p));
      assert.ok(prefix, name);
      const suffix = name.slice(prefix.length);
      if (o.school.type === 'poor' && period === 'work') {
        assert.equal(suffix, 'クラブ', name);
        poorWork++;
      } else assert.ok(C.schools.namePool.suffixes[period].includes(suffix), name);
    }
  }
  assert.ok(poorWork > 20, String(poorWork));
  deq(core.school.suffixesOf('poor', 'work', C), ['クラブ']);
  deq(core.school.suffixesOf('poor', 'high', C), C.schools.namePool.suffixes.high);
  deq(core.school.suffixesOf('poor', 'work', T910), C.schools.namePool.suffixes.work);
});

test('乱数の並びは T-910 と同じ：同じ seed で newGame から最後まで、state は学校の名前のほか同じ（貧乏の社会人を通るプレイを含む）', () => {
  const work = C.schools.namePool.suffixes.work.concat(['クラブ']);
  const strip = (s) => {
    let t = JSON.stringify(s);
    for (const suf of work) t = t.split(suf + '"').join('*"');
    return t;
  };
  let poorWorkPlays = 0;
  let offersSeen = 0;
  for (let i = 0; i < 120; i++) {
    const seed = 30000 + i;
    const opts = { seed, mode: MODES[i % 3], policy: 'random', forcedSchools: i % 2 ? { workHigh: 'poor', workUniv: 'poor' } : {} };
    let a = E.newGame({ seed, now: 0 }).state;
    let b = E.newGame({ seed, now: 0 }, T910).state;
    let poorWork = false;
    while (a.phase !== 'result') {
      const act = SIM.autoAction(a, opts);
      deq(act, SIM.autoAction(b, opts, T910), 'seed ' + seed);
      const ra = E.step(a, act);
      const rb = E.step(b, act, T910);
      deq(ra.state.rng, rb.state.rng, 'seed ' + seed + ' 乱数');
      assert.equal(strip(ra.events), strip(rb.events), 'seed ' + seed + ' events');
      a = ra.state;
      b = rb.state;
      if (a.phase === 'school' && ['workHigh', 'workUniv'].includes(a.pending.stage)) {
        for (const o of a.pending.offers) {
          offersSeen++;
          if (o.school.type === 'poor') assert.ok(o.school.name.endsWith('クラブ'), o.school.name);
        }
      }
      if (a.career && a.career.school.type === 'poor' && ['workHigh', 'workUniv'].includes(a.career.stage)) poorWork = true;
    }
    assert.equal(b.phase, 'result');
    assert.equal(strip(a), strip(b), 'seed ' + seed + ' 最後の state');
    if (poorWork) poorWorkPlays++;
  }
  assert.ok(offersSeen > 30 && poorWorkPlays > 3, offersSeen + ' / ' + poorWorkPlays);
});

// ---------------------------------------------------------------------------
// 公開名（9節・10節）
// ---------------------------------------------------------------------------

test('公開名：Dopa.engine.scoutOutlook と Dopa.view の M9 の追加の関数', () => {
  assert.equal(typeof E.scoutOutlook, 'function');
  for (const f of ['growthBreakdown', 'gainNote', 'abilityDescription', 'gradeShortLabel', 'stageWords', 'schoolTypeLabel', 'roleWarning', 'reelLine']) {
    assert.equal(typeof V[f], 'function', f);
  }
  assert.ok(Object.isFrozen(E) && Object.isFrozen(V));
});
