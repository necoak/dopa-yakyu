'use strict';
// T-103：進学先とレギュラー（src/engine/school.js）
// 企画書：進学先とレギュラー（進学先の種類、種類ごとの違い、貧乏校の表、レギュラー）、年表（小学は地元チーム）
// 決定：D-009（強豪のベンチ外0.3倍、参照モード0.5倍）、D-011（架空の名前）、D-021（新設の公式戦）
// docs/api.md 4節 School・StageRecord、6節 SchoolOffer、7節 年の始めの順番、8節 regularCheck・poorLuck・zone
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');
const { withM14Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const SC = Dopa.core.school;
// M15（D-169・D-172 (2)）：M14 までの規則（候補は普通+ランダム2、小学の大会は小6だけ、3段階の当たり年）は M14 の値の config で確かめる
const M14C = withM14Values(C);

const EPS = 1e-12;
const CHOOSE_STAGES = ['junior', 'high', 'university', 'workHigh', 'workUniv'];
const logistic = (x, k) => 1 / (1 + Math.exp(-x / k));

// ---------------------------------------------------------------------------
// 候補
// ---------------------------------------------------------------------------

test('候補（M14 の値の config。参照モードと同じ）：3つで、普通（public）が必ず index 0、残り2つは強豪・新設・貧乏から重ならずに選ぶ', () => {
  let rng = R.create(1);
  for (let i = 0; i < 3000; i++) {
    const stage = CHOOSE_STAGES[i % CHOOSE_STAGES.length];
    const res = SC.rollOffers({ stage, overall: 40 }, rng, M14C);
    rng = res.rng;
    const types = res.offers.map((o) => o.school.type);
    assert.equal(types.length, 3);
    assert.equal(types[0], 'public');
    assert.ok(['elite', 'rising', 'poor'].includes(types[1]));
    assert.ok(['elite', 'rising', 'poor'].includes(types[2]));
    assert.notEqual(types[1], types[2]);
    res.offers.forEach((o, k) => assert.equal(o.index, k));
  }
});

test('候補（M14 の値の config）：ランダム枠の組と並び順はほぼ均等（6通りがそれぞれ約1/6）', () => {
  const n = 30000;
  const counts = {};
  let rng = R.create(2);
  for (let i = 0; i < n; i++) {
    const res = SC.rollOffers({ stage: 'high', overall: 40 }, rng, M14C);
    rng = res.rng;
    const key = res.offers[1].school.type + '/' + res.offers[2].school.type;
    counts[key] = (counts[key] || 0) + 1;
  }
  assert.equal(Object.keys(counts).length, 6);
  for (const k of Object.keys(counts)) assertRate(counts[k], n, 1 / 6, k);
  // 種類ごとに見ると、強豪から声がかかるのは 2/3
  const elite = Object.keys(counts).filter((k) => k.includes('elite')).reduce((a, k) => a + counts[k], 0);
  assertRate(elite, n, 2 / 3, '強豪が候補に入る割合');
});

test('候補：同じ乱数なら同じ候補、乱数を書き換えない、JSON で写せる', () => {
  const rng = R.create(77);
  const before = json(rng);
  const a = SC.rollOffers({ stage: 'university', overall: 55.5 }, rng);
  const b = SC.rollOffers({ stage: 'university', overall: 55.5 }, rng);
  assert.deepEqual(json(rng), before);
  assert.deepEqual(json(a), json(b));
  assert.deepEqual(JSON.parse(JSON.stringify(a.offers)), json(a.offers));
  assert.notDeepEqual(json(a.rng), before, '乱数は進む');
});

test('候補：進学先を選ばない段階（小学）では作れない', () => {
  assert.throws(() => SC.rollOffers({ stage: 'elementary', overall: 20 }, R.create(1)));
});

test('SchoolOffer の形と値（docs/api.md 6節）', () => {
  // M9（D-078）：growthOut・benchBase・roleChances を足した
  const keys = ['index', 'school', 'regularBase', 'regularChance', 'growthRegular', 'growthBench', 'growthOut', 'benchBase', 'roleChances', 'scout', 'tournamentFromYear', 'tournamentDist', 'stars'];
  let rng = R.create(3);
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const stage = CHOOSE_STAGES[i % CHOOSE_STAGES.length];
    const overall = 20 + (i % 50);
    const res = SC.rollOffers({ stage, overall }, rng);
    rng = res.rng;
    for (const o of json(res.offers)) {
      const type = o.school.type;
      const T = C.schools.types[type];
      seen.add(type);
      assert.deepEqual(Object.keys(o), keys);
      assert.deepEqual(Object.keys(o.school), ['type', 'stage', 'name', 'label']);
      assert.equal(o.school.stage, stage);
      assert.equal(o.school.label, C.schools.names[type][C.timeline.growthPeriodOfStage[stage]]);
      assert.equal(o.scout, T.scout);
      assert.deepEqual(o.tournamentDist, json(C.tournament.dist[type]));
      assert.deepEqual(o.stars, json(T.stars));
      assert.equal(o.tournamentFromYear, SC.tournamentFromYear(type, stage));
      if (T.regularOffset === null) {
        assert.equal(o.regularBase, null);
        assert.equal(o.regularChance, 1);
      } else {
        assert.equal(o.regularBase, C.schools.regularBase[stage] + T.regularOffset);
        assert.ok(Math.abs(o.regularChance - SC.regularChance(overall, type, stage)) < EPS, '9節 regularChance と同じ値');
      }
      if (type === 'poor') {
        assert.equal(o.growthRegular, null, '貧乏校は毎年抽選');
        assert.equal(o.growthBench, null);
        assert.equal(o.growthOut, null);
      } else {
        assert.equal(o.growthRegular, T.growthRegular);
        assert.equal(o.growthBench, T.growthBench);
        assert.equal(o.growthOut, T.growthOut);
      }
      assert.equal(o.benchBase, SC.benchBase(type, stage));
      assert.deepEqual(o.roleChances, json(SC.roleChances(overall, type, stage)));
      assert.ok(Math.abs(o.roleChances.regular - o.regularChance) < EPS);
    }
  }
  assert.deepEqual([...seen].sort(), ['elite', 'poor', 'public', 'rising']);
});

test('★：docs/api.md 16節の表どおり（0 は貧乏校の練習「毎年抽選」）', () => {
  const expected = {
    public: { regular: 2, growth: 2, tournament: 2, scout: 1 },
    elite: { regular: 1, growth: 3, tournament: 3, scout: 3 },
    rising: { regular: 3, growth: 3, tournament: 2, scout: 2 }, // T-501（D-045）：growth 2 → 3、tournament 1 → 2
    poor: { regular: 3, growth: 0, tournament: 1, scout: 1 },
  };
  for (const type of Object.keys(expected)) assert.deepEqual(json(C.schools.types[type].stars), expected[type], type);
});

test('★：config.js のコメントの規則どおりに、各学校の値から付いている（T-501、D-045）', () => {
  // 規則のしきい値は config.js の schools の「★の決め方」と同じ（表示の決め方で、ゲームの数値ではない）
  const steps = (v, two, three) => (v >= three - EPS ? 3 : v >= two - EPS ? 2 : 1);
  const tiers = C.tournament.tiers;
  for (const type of Object.keys(C.schools.names)) {
    const t = C.schools.types[type];
    const strength = C.tournament.dist[type].reduce((a, p, i) => a + p * tiers[i].growth, 0);
    const want = {
      regular: t.regularOffset === null ? 3 : t.regularOffset <= 0 ? 2 : 1,
      growth: t.yearlyLuck ? 0 : steps(t.growthRegular, 1.1, 1.3),
      tournament: steps(strength, 0.6, 1.2),
      scout: 1 + t.scout,
    };
    assert.deepEqual(json(t.stars), want, type + '（大会の強さ ' + strength.toFixed(3) + '）');
  }
});

// ---------------------------------------------------------------------------
// 名前
// ---------------------------------------------------------------------------

test('学校の名前：namePool の部品から作り、同じ候補の学校（M15 は4校）は名前の頭が重ならない', () => {
  const pool = C.schools.namePool;
  let rng = R.create(4);
  for (let i = 0; i < 2000; i++) {
    const stage = CHOOSE_STAGES[i % CHOOSE_STAGES.length];
    const res = SC.rollOffers({ stage, overall: 40 }, rng);
    rng = res.rng;
    const heads = res.offers.map((o) => {
      // M9 の追加（T-918、U11）：貧乏の社会人は suffixesByType（「〇〇クラブ」）
      const suffixes = SC.suffixesOf(o.school.type, C.timeline.growthPeriodOfStage[stage], C);
      const head = pool.prefixes.find((p) => o.school.name.startsWith(p) && suffixes.includes(o.school.name.slice(p.length)));
      assert.ok(head, '部品の組み合わせになっている: ' + o.school.name);
      return head;
    });
    assert.equal(heads.length, C.schools.offerCount);
    assert.equal(new Set(heads).size, heads.length, heads.join(','));
  }
});

test('学校の名前：実在の大会名・球団名などの禁止語を含まない（部品の全組み合わせ）', () => {
  // tools/check.mjs と同じ検査を、名前の部品の全組み合わせに当てる
  const banned = /甲子園|センバツ|選抜|都市対抗|六大学|神宮|ジャイアンツ|タイガース|ライオンズ|ホークス|カープ|ロッテ|西武|阪神|巨人|楽天|近鉄|日本ハム|オリックス|ヤクルト|読売/;
  const pool = C.schools.namePool;
  const names = [];
  for (const p of pool.prefixes) for (const per of Object.keys(pool.suffixes)) for (const s of pool.suffixes[per]) names.push(p + s);
  for (const t of Object.keys(pool.suffixesByType)) {
    for (const per of Object.keys(pool.suffixesByType[t])) for (const p of pool.prefixes) for (const s of pool.suffixesByType[t][per]) names.push(p + s);
  }
  for (const p of pool.kids.prefixes) for (const s of pool.kids.suffixes) names.push(p + s);
  for (const n of names) assert.ok(!banned.test(n), n);
  assert.ok(new Set(pool.prefixes).size === pool.prefixes.length, '頭の部品に重複がない');
  assert.ok(pool.prefixes.length >= C.schools.offerCount, '3校分の頭がある');
  for (const per of ['junior', 'high', 'university', 'work']) assert.ok(pool.suffixes[per].length > 0, per);
});

test('小学：地元チーム（kids）で選択なし。名前は kids の部品から、呼び名は少年野球チーム', () => {
  let rng = R.create(5);
  const pool = C.schools.namePool.kids;
  for (let i = 0; i < 300; i++) {
    const res = SC.kidsSchool(rng);
    rng = res.rng;
    const s = json(res.school);
    assert.deepEqual(Object.keys(s), ['type', 'stage', 'name', 'label']);
    assert.equal(s.type, 'kids');
    assert.equal(s.stage, 'elementary');
    assert.equal(s.label, C.schools.types.kids.label);
    assert.ok(pool.prefixes.some((p) => s.name.startsWith(p) && pool.suffixes.includes(s.name.slice(p.length))), s.name);
  }
  assert.equal(C.timeline.stages.elementary.chooseSchool, false);
});

test('段階の始まり：StageRecord の初期値と stageStarted イベント', () => {
  const school = SC.makeSchool('elite', 'high', '翠嶺学園');
  const { record, event } = SC.startStage('high', school);
  assert.deepEqual(json(record), { stage: 'high', school: json(school), regularYear: null, years: [], bestTier: -1, tournamentScout: null, draft: null, drafts: [] });
  assert.deepEqual(json(event), { type: 'stageStarted', stage: 'high', school: json(school) });
  assert.equal(school.label, '強豪私立高');
  assert.equal(SC.makeSchool('poor', 'workHigh', 'x').label, '無名クラブチーム'); // M11（T-1103、V7・D-111）
  assert.equal(SC.makeSchool('rising', 'workUniv', 'x').label, '新興企業チーム');
});

// ---------------------------------------------------------------------------
// レギュラー
// ---------------------------------------------------------------------------

test('レギュラーの確率：基準ちょうどで50%、+5で約85%、−5で約15%（企画書の表の基準）', () => {
  for (const stage of CHOOSE_STAGES) {
    for (const type of ['public', 'elite']) {
      const base = C.schools.regularBase[stage] + C.schools.types[type].regularOffset;
      assert.equal(SC.regularBase(type, stage), base);
      assert.ok(Math.abs(SC.regularChance(base, type, stage) - 0.5) < EPS);
      const up = SC.regularChance(base + 5, type, stage);
      const down = SC.regularChance(base - 5, type, stage);
      assert.ok(up > 0.83 && up < 0.87, `${stage} ${type} +5: ${up}`);
      assert.ok(down > 0.13 && down < 0.17, `${stage} ${type} −5: ${down}`);
      assert.ok(Math.abs(up + down - 1) < EPS, '上下で対称');
      assert.ok(Math.abs(SC.regularChance(base + 2.5, type, stage) - logistic(2.5, C.schools.regularLogisticScale)) < EPS, '小数のまま計算（D-022）');
    }
  }
  // 企画書の表：高校の普通35・強豪50
  assert.equal(SC.regularBase('public', 'high'), 35);
  assert.equal(SC.regularBase('elite', 'high'), 50);
  assert.equal(SC.regularBase('elite', 'workUniv'), 70);
});

test('レギュラーの確率：新設・貧乏は確定（1）、基準は null。小学は M9 から確定でない（M14 までは基準15、M15 は学年ごとの基準）', () => {
  for (const type of ['rising', 'poor']) {
    for (const stage of CHOOSE_STAGES) {
      assert.equal(SC.regularBase(type, stage), null);
      assert.equal(SC.regularChance(0, type, stage), 1);
      assert.equal(SC.isGuaranteed(type), true);
    }
  }
  // M9（D-074）：小学の少年野球チームも判定する（M14 の値で基準 15、ちょうどで50%）
  assert.equal(SC.isGuaranteed('kids'), false);
  assert.equal(SC.regularBase('kids', 'elementary', M14C), 15);
  assert.ok(Math.abs(SC.regularChance(15, 'kids', 'elementary', M14C) - 0.5) < EPS);
  // M15（Y2、D-168 (2)）：opts を省くと1年目の基準（regularBaseByYear.elementary[0]）
  const y1 = C.schools.regularBaseByYear.elementary[0];
  assert.equal(SC.regularBase('kids', 'elementary'), y1);
  assert.ok(Math.abs(SC.regularChance(y1, 'kids', 'elementary') - 0.5) < EPS);
  assert.equal(SC.isGuaranteed('public'), false);
  assert.equal(SC.isGuaranteed('elite'), false);
});

test('レギュラー判定：まだでなければ毎年判定し、成功率は確率どおり', () => {
  const n = 30000;
  for (const [type, d, expected] of [['public', 0, 0.5], ['elite', 5, logistic(5, 3)], ['elite', -5, logistic(-5, 3)]]) {
    let rng = R.create(10 + d);
    let ok = 0;
    const overall = SC.regularBase(type, 'high') + d;
    for (let i = 0; i < n; i++) {
      const res = SC.rollRegular({ schoolType: type, stage: 'high', year: 2, overall, regular: false }, rng);
      rng = res.rng;
      const e = json(res.event);
      assert.deepEqual(Object.keys(e), ['type', 'chance', 'success', 'guaranteed', 'role', 'benchChance', 'benchSuccess']);
      assert.equal(e.type, 'regularCheck');
      assert.equal(e.guaranteed, false);
      assert.equal(e.success, res.regular);
      assert.ok(Math.abs(e.chance - expected) < EPS);
      if (res.regular) ok++;
    }
    assertRate(ok, n, expected, `${type} ${d}`);
  }
});

test('レギュラー判定：一度取れば卒業まで（判定もイベントもなく、乱数を引かない）', () => {
  const rng = R.create(11);
  const res = SC.rollRegular({ schoolType: 'elite', stage: 'high', year: 2, overall: 0, regular: true }, rng);
  assert.equal(res.regular, true);
  assert.equal(res.event, null);
  assert.deepEqual(json(res.rng), json(rng));
});

test('レギュラー判定：新設・貧乏は1年目だけ guaranteed のイベント（7節）。小学は M9 から判定する', () => {
  const rng = R.create(12);
  for (const type of ['rising', 'poor']) {
    const y1 = SC.rollRegular({ schoolType: type, stage: 'high', year: 1, overall: 0, regular: false }, rng);
    assert.equal(y1.regular, true);
    assert.deepEqual(json(y1.event), { type: 'regularCheck', chance: 1, success: true, guaranteed: true, role: 'regular', benchChance: null, benchSuccess: null });
    assert.deepEqual(json(y1.rng), json(rng), '乱数を引かない');
    const y2 = SC.rollRegular({ schoolType: type, stage: 'high', year: 2, overall: 0, regular: true }, rng);
    assert.equal(y2.regular, true);
    assert.equal(y2.event, null);
  }
  // M9（D-074）：小学（kids）も毎年判定する（レギュラーになるまで。乱数を引く）
  for (let year = 1; year <= 6; year++) {
    const k = SC.rollRegular({ schoolType: 'kids', stage: 'elementary', year, overall: 0, regular: false }, rng);
    assert.equal(k.event.type, 'regularCheck');
    assert.equal(k.event.guaranteed, false);
    assert.notDeepEqual(json(k.rng), json(rng));
  }
  // 参照モードは M8 までと同じく小学は確定（1年目だけ guaranteed のイベント、乱数を引かない）
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  const k1 = SC.rollRegular({ schoolType: 'kids', stage: 'elementary', year: 1, overall: 0, regular: false }, rng, ref);
  assert.equal(k1.regular, true);
  assert.equal(k1.event.guaranteed, true);
  assert.deepEqual(json(k1.rng), json(rng));
});

// ---------------------------------------------------------------------------
// 練習の倍率
// ---------------------------------------------------------------------------

test('練習の倍率：普通 1.1/1.0/0.8、強豪 1.4/0.9/0.3、新設 1.3、小学 1.0/1.0/0.6（M9、D-074。新設は T-501、D-045）', () => {
  const pm = (schoolType, role) => SC.practiceMult({ schoolType, role, luck: null });
  assert.equal(pm('public', 'regular'), 1.1);
  assert.equal(pm('public', 'bench'), 1.0);
  assert.equal(pm('public', 'out'), 0.8);
  assert.equal(pm('elite', 'regular'), 1.4);
  assert.equal(pm('elite', 'bench'), 0.9);
  assert.equal(pm('elite', 'out'), 0.3);
  assert.equal(pm('rising', 'regular'), 1.3);
  assert.equal(pm('kids', 'regular'), 1.0);
  assert.equal(pm('kids', 'bench'), 1.0);
  assert.equal(pm('kids', 'out'), 0.6);
  // role がない古い呼び方：regular が true ならレギュラー、false ならベンチ外
  assert.equal(SC.practiceMult({ schoolType: 'elite', regular: true, luck: null }), 1.4);
  assert.equal(SC.practiceMult({ schoolType: 'elite', regular: false, luck: null }), 0.3);
  assert.throws(() => pm('public', 'coach'), /立場/);
});

test('練習の倍率：参照モードでは強豪のベンチ外が0.5倍（D-009）', () => {
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(SC.practiceMult({ schoolType: 'elite', regular: false, luck: null }, ref), 0.5);
  assert.equal(SC.practiceMult({ schoolType: 'elite', regular: true, luck: null }, ref), 1.4);
});

// T-1503（M15 の調整、D-173 (4)）：大当たり 1.8 → 2.0、ハズレ 0.5 → 0.45。T-1603 の再調整（M16、I6 の帯）：大当たり 1.6、ハズレ 0.5
test('練習の倍率：貧乏校は当たり年の倍率（大当たり1.6・当たり1.45・ふつう1.0・ハズレ0.5。外れは T-501・D-045、T-1503・T-1603 で調整）', () => {
  assert.equal(SC.practiceMult({ schoolType: 'poor', regular: true, luck: 'jackpot' }), 1.6);
  assert.equal(SC.practiceMult({ schoolType: 'poor', regular: true, luck: 'good' }), 1.45);
  assert.equal(SC.practiceMult({ schoolType: 'poor', regular: true, luck: 'normal' }), 1.0);
  assert.equal(SC.practiceMult({ schoolType: 'poor', regular: true, luck: 'bust' }), 0.5);
  assert.throws(() => SC.practiceMult({ schoolType: 'poor', regular: true, luck: 'unknown' }));
});

// ---------------------------------------------------------------------------
// 貧乏校の当たり年
// ---------------------------------------------------------------------------

test('貧乏校の当たり年：config の確率どおり（M15 は5段階）で、イベントの形（8節 poorLuck。M15 で probs を足した）', () => {
  const n = 40000;
  const counts = {};
  for (const l of C.schools.poorLuck) counts[l.id] = 0;
  let rng = R.create(20);
  for (let i = 0; i < n; i++) {
    const res = SC.rollPoorLuck({ zoneYears: 1 }, rng);
    rng = res.rng;
    counts[res.luck]++;
    const e = json(res.events[0]);
    assert.deepEqual(Object.keys(e), ['type', 'luck', 'growthMult', 'zone', 'probs']);
    assert.deepEqual(e.probs, json(C.schools.poorLuck.map((l) => l.prob)));
    assert.equal(e.type, 'poorLuck');
    assert.equal(e.luck, res.luck);
    assert.equal(e.growthMult, SC.practiceMult({ schoolType: 'poor', regular: true, luck: res.luck }));
    assert.equal(e.zone, false, 'ゾーン中なので大当たりでも突入しない');
    assert.equal(res.events.length, 1);
    assert.equal(res.zoneYears, 1, 'ゾーンの年数は変わらない');
  }
  for (const l of C.schools.poorLuck) assertRate(counts[l.id], n, l.prob, l.id);
});

test('貧乏校の当たり年：大当たりでゾーン外なら、続けて zone（enter、cause: jackpot）', () => {
  let rng = R.create(21);
  let jackpots = 0;
  for (let i = 0; i < 3000; i++) {
    const res = SC.rollPoorLuck({ zoneYears: 0 }, rng);
    rng = res.rng;
    if (res.luck === 'jackpot') {
      jackpots++;
      assert.equal(res.zoneYears, 1);
      assert.equal(res.events.length, 2);
      assert.equal(res.events[0].zone, true);
      assert.deepEqual(json(res.events[1]), { type: 'zone', status: 'enter', years: 1, cause: 'jackpot' });
    } else {
      assert.equal(res.zoneYears, 0);
      assert.equal(res.events.length, 1);
      assert.equal(res.events[0].zone, false);
    }
  }
  assert.ok(jackpots > 0);
});

// ---------------------------------------------------------------------------
// 公式戦に出られる学年（新設、D-021）
// ---------------------------------------------------------------------------

test('新設の公式戦：3年目から。3年に満たない段階（大卒社会人の2年）は最終年から（D-021）', () => {
  assert.equal(SC.tournamentFromYear('rising', 'junior'), 3);
  assert.equal(SC.tournamentFromYear('rising', 'high'), 3);
  assert.equal(SC.tournamentFromYear('rising', 'university'), 3);
  assert.equal(SC.tournamentFromYear('rising', 'workHigh'), 3);
  assert.equal(SC.tournamentFromYear('rising', 'workUniv'), 2);
  for (const type of ['public', 'elite', 'poor']) for (const stage of CHOOSE_STAGES) assert.equal(SC.tournamentFromYear(type, stage), 1);
  // M15（Y2、D-168 (1)）：小学は小1から（M14 までは小6から）
  assert.equal(SC.tournamentFromYear('kids', 'elementary'), 1);
  assert.equal(SC.tournamentFromYear('kids', 'elementary', M14C), 6);
});

test('大会に出られるか：新設の1・2年は notYet、控えは notRegular、大会のない年は held: false', () => {
  const e = (schoolType, stage, year, regular) => json(SC.tournamentEntry({ schoolType, stage, year, regular }));
  assert.deepEqual(e('rising', 'high', 1, true), { held: true, ok: false, reason: 'notYet' });
  assert.deepEqual(e('rising', 'high', 2, true), { held: true, ok: false, reason: 'notYet' });
  assert.deepEqual(e('rising', 'high', 3, true), { held: true, ok: true, reason: null });
  assert.deepEqual(e('rising', 'workUniv', 1, true), { held: true, ok: false, reason: 'notYet' });
  assert.deepEqual(e('rising', 'workUniv', 2, true), { held: true, ok: true, reason: null });
  assert.deepEqual(e('elite', 'high', 1, false), { held: true, ok: false, reason: 'notRegular' });
  assert.deepEqual(e('elite', 'high', 1, true), { held: true, ok: true, reason: null });
  assert.deepEqual(e('public', 'university', 4, true), { held: true, ok: true, reason: null });
  // M15（Y2、D-168 (1)）：小学はレギュラーなら小1から毎年。小1〜小5のベンチ入り・ベンチ外は大会のない年と同じ扱い。
  // 小6はベンチ入りも出られ、ベンチ外は notRegular
  const k = (year, role) => json(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year, role }));
  for (let y = 1; y <= 5; y++) {
    assert.deepEqual(e('kids', 'elementary', y, true), { held: true, ok: true, reason: null });
    assert.deepEqual(k(y, 'bench'), { held: false, ok: false, reason: null });
    assert.deepEqual(k(y, 'out'), { held: false, ok: false, reason: null });
  }
  assert.deepEqual(e('kids', 'elementary', 6, true), { held: true, ok: true, reason: null });
  assert.deepEqual(k(6, 'bench'), { held: true, ok: true, reason: null });
  assert.deepEqual(k(6, 'out'), { held: true, ok: false, reason: 'notRegular' });
  // M14 の値の config：小1〜小5は大会なし、小6だけ
  for (let y = 1; y <= 5; y++) assert.deepEqual(json(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: y, regular: true }, M14C)), { held: false, ok: false, reason: null });
  assert.deepEqual(json(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'bench' }, M14C)), { held: true, ok: true, reason: null });
});

// ---------------------------------------------------------------------------
// 年の始め（7節の順番）
// ---------------------------------------------------------------------------

function yearInput(over) {
  return Object.assign({ schoolType: 'public', stage: 'high', year: 1, overall: 35, regular: false, zoneYears: 0, mode: 'normal', abilities: [] }, over || {});
}

test('年の始め：イベントは regularCheck → zone → poorLuck（→ jackpot の zone）の順', () => {
  let rng = R.create(30);
  const order = { regularCheck: 0, zone: 1, poorLuck: 2 };
  let sawJackpotZone = false;
  for (let i = 0; i < 4000; i++) {
    const type = ['public', 'elite', 'rising', 'poor'][i % 4];
    const res = SC.yearStart(yearInput({ schoolType: type, year: 1 + (i % 3), zoneYears: i % 4 === 3 ? 0 : (i >> 2) % 3, mode: 'veryEasy' }), rng);
    rng = res.rng;
    const types = res.events.map((e) => e.type);
    // poorLuck のあとの zone（cause: jackpot）だけは順番の例外
    const head = types.slice(0, types.indexOf('poorLuck') >= 0 ? types.indexOf('poorLuck') + 1 : types.length);
    for (let k = 1; k < head.length; k++) assert.ok(order[head[k - 1]] < order[head[k]], types.join(','));
    if (types.indexOf('poorLuck') >= 0 && types.length > head.length) {
      assert.deepEqual(json(types.slice(head.length)), ['zone']);
      assert.equal(res.events[res.events.length - 1].cause, 'jackpot');
      sawJackpotZone = true;
    }
    if (type === 'poor') assert.ok(types.includes('poorLuck'));
    else {
      assert.ok(!types.includes('poorLuck'));
      assert.equal(res.luck, null);
    }
  }
  assert.ok(sawJackpotZone);
});

test('年の始め：練習の倍率（schoolMult）はレギュラー判定の結果と当たり年で決まる', () => {
  let rng = R.create(31);
  for (let i = 0; i < 2000; i++) {
    const type = ['public', 'elite', 'rising', 'poor'][i % 4];
    const res = SC.yearStart(yearInput({ schoolType: type, overall: 30 + (i % 30) }), rng);
    rng = res.rng;
    assert.equal(res.schoolMult, SC.practiceMult({ schoolType: type, role: res.role, luck: res.luck }));
    assert.equal(res.regular, res.role === 'regular');
    if (type === 'rising' || type === 'poor') assert.equal(res.regular, true);
  }
});

test('年の始め：乱数はレギュラー → ゾーン → 当たり年の順に引く（参照シミュレーションと同じ）', () => {
  const rng = R.create(32);
  const input = yearInput({ schoolType: 'poor', year: 2, regular: true, zoneYears: 0 });
  // 貧乏校の2年目はレギュラー判定で乱数を引かない → ゾーンが1つ目、当たり年が2つ目
  const res = SC.yearStart(input, rng);
  const r = R.stream(rng);
  const zoneHit = r.float() < C.modes.normal.zoneEnterProb;
  const luckRoll = r.float();
  let acc = 0;
  let luck = null;
  for (const l of C.schools.poorLuck) {
    acc += l.prob;
    if (luckRoll < acc) {
      luck = l.id;
      break;
    }
  }
  assert.equal(res.luck, luck);
  assert.equal(res.zoneYears > 0, zoneHit || luck === 'jackpot');
  assert.deepEqual(json(res.rng), json(r.state()));

  // 普通校で未レギュラー：レギュラー判定が1つ目、ゾーンが2つ目
  const res2 = SC.yearStart(yearInput({ schoolType: 'public', overall: 35 }), rng);
  const r2 = R.stream(rng);
  assert.equal(res2.regular, r2.float() < 0.5);
  assert.equal(res2.zoneYears > 0, r2.float() < C.modes.normal.zoneEnterProb);
  assert.deepEqual(json(res2.rng), json(r2.state()));
});

test('年の始め：同じ乱数なら同じ結果、入力と乱数を書き換えない', () => {
  const rng = R.create(33);
  const input = yearInput({ schoolType: 'poor', abilities: ['zoneBody'] });
  const snapshot = json(input);
  const before = json(rng);
  const a = SC.yearStart(input, rng);
  const b = SC.yearStart(input, rng);
  assert.deepEqual(json(a), json(b));
  assert.deepEqual(json(input), snapshot);
  assert.deepEqual(json(rng), before);
});

test('年の始め：貧乏校で大当たりの年の割合と、そのときの倍率2.0（T-1503。前は1.8）・ゾーン突入', () => {
  const n = 20000;
  let rng = R.create(34);
  let jackpot = 0;
  for (let i = 0; i < n; i++) {
    const res = SC.yearStart(yearInput({ schoolType: 'poor', year: 2, regular: true, zoneYears: 0 }), rng);
    rng = res.rng;
    if (res.luck === 'jackpot') {
      jackpot++;
      assert.equal(res.schoolMult, C.schools.poorLuck[0].growthMult);
      assert.ok(res.zoneYears >= 1, '大当たりの年はドパゾーン中');
    }
  }
  assertRate(jackpot, n, C.schools.poorLuck.find((l) => l.id === 'jackpot').prob, '大当たり年');
});

// ---------------------------------------------------------------------------
// T-108（QA から持ち越し）：ゾーン突入と大当たりの重なり、モード別のゾーン入り率
// ---------------------------------------------------------------------------

// 条件に合う年の始めが出るまで乱数を進めて探す
function findYearStart(input, match, seed) {
  let rng = R.create(seed);
  for (let i = 0; i < 200000; i++) {
    const res = SC.yearStart(input, rng);
    if (match(res)) return res;
    rng = res.rng;
  }
  throw new Error('条件に合う年の始めが見つかりません');
}

const zoneEvents = (res) => res.events.filter((e) => e.type === 'zone');

test('年の始め：同じ年にゾーン突入（抽選）と大当たりが重なっても、zone の enter は1回だけ（cause: roll）', () => {
  const input = yearInput({ schoolType: 'poor', zoneYears: 0, regular: true, mode: 'veryEasy' });
  const res = findYearStart(input, (r) => r.luck === 'jackpot' && zoneEvents(r).some((e) => e.cause === 'roll'), 101);
  const zones = zoneEvents(res);
  assert.equal(zones.length, 1);
  assert.deepEqual(json(zones[0]), { type: 'zone', status: 'enter', years: 1, cause: 'roll' });
  const luck = res.events.find((e) => e.type === 'poorLuck');
  assert.equal(luck.luck, 'jackpot');
  assert.equal(luck.zone, false, 'すでにゾーンに入っているので、大当たりによる突入ではない');
  assert.equal(res.zoneYears, 1);
  assert.equal(res.schoolMult, C.schools.poorLuck[0].growthMult);
  assert.deepEqual(json(res.events.map((e) => e.type)), ['regularCheck', 'zone', 'poorLuck']);
});

test('年の始め：ゾーンが終わった年に大当たりなら、end のあとに enter（cause: jackpot）', () => {
  const input = yearInput({ schoolType: 'poor', zoneYears: 2, regular: true });
  const res = findYearStart(input, (r) => r.luck === 'jackpot' && zoneEvents(r).some((e) => e.status === 'end'), 102);
  const steps = res.events.map((e) => e.type + (e.status ? ':' + e.status : '') + (e.luck ? ':' + e.luck : ''));
  assert.deepEqual(json(steps), ['regularCheck', 'zone:end', 'poorLuck:jackpot', 'zone:enter']);
  const zones = zoneEvents(res);
  assert.deepEqual(json(zones[1]), { type: 'zone', status: 'enter', years: 1, cause: 'jackpot' });
  assert.equal(res.events.find((e) => e.type === 'poorLuck').zone, true);
  assert.equal(res.zoneYears, 1);
});

test('年の始め：ゾーンが続いた年の大当たりでは enter を出さない（continue だけ）', () => {
  const input = yearInput({ schoolType: 'poor', zoneYears: 1, regular: true });
  const res = findYearStart(input, (r) => r.luck === 'jackpot' && zoneEvents(r).some((e) => e.status === 'continue'), 103);
  const zones = zoneEvents(res);
  assert.equal(zones.length, 1);
  assert.deepEqual(json(zones[0]), { type: 'zone', status: 'continue', years: 2, cause: null });
  assert.equal(res.events.find((e) => e.type === 'poorLuck').zone, false);
  assert.equal(res.zoneYears, 2);
});

test('年の始め経由：ゾーン外から入る割合はモードの確率（通常12%・接待20%・超接待30%）、ゾーン体質で2倍', () => {
  const n = 30000;
  const zoneBody = [{ id: 'zoneBody', kind: 'rare', source: 'start', from: null, stage: null, year: 0 }];
  for (const mode of Object.keys(C.modes)) {
    for (const abilities of [[], zoneBody]) {
      let rng = R.create(200 + abilities.length);
      let entered = 0;
      for (let i = 0; i < n; i++) {
        // 普通の学校でレギュラー済み（レギュラー判定の乱数を引かない）、ゾーン外
        const res = SC.yearStart(yearInput({ schoolType: 'public', regular: true, zoneYears: 0, mode, abilities }), rng);
        rng = res.rng;
        const z = zoneEvents(res);
        if (z.length > 0) {
          assert.deepEqual(json(z), [{ type: 'zone', status: 'enter', years: 1, cause: 'roll' }]);
          assert.equal(res.zoneYears, 1);
          entered++;
        } else assert.equal(res.zoneYears, 0);
      }
      const p = Math.min(1, C.modes[mode].zoneEnterProb * (abilities.length ? C.abilities.rare.zoneBody.zoneEnterMult : 1));
      assertRate(entered, n, p, mode + (abilities.length ? '（ゾーン体質）' : ''));
    }
  }
  assert.deepEqual(json(Object.keys(C.modes).map((m) => C.modes[m].zoneEnterProb)), [0.12, 0.2, 0.3]);
  assert.equal(C.abilities.rare.zoneBody.zoneEnterMult, 2);
});
