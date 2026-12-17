'use strict';
// 通しプレイの自動テスト（T-108 の検証で作り始めた。T-304 の前段で、回数はここでは数百〜千回台）。
// エンジンをランダムな操作で最後まで遊ばせ、各 step で次を確かめる（helpers.js）：
//   例外が出ない / 能力が 0〜モードの上限で NaN なし / phase と pending の対応 / events の並び（api.md 7節）
//   特殊能力が5つ以下で重複なく、増減が events と合う / 年表とスピン数 / ルートの種類 / 大会の結果が経歴と合う
//   SavedPlayer が Dopa.save で往復して同じ / 入力の state を書き換えない / 同じ入力なら同じ結果
// M6（D-053〜D-058）：ドラフトのあとの選択（入団・拒否・やめる・進む）、入団した選手だけ保存（引退は state.result が null）、
//   入団時の伸び（draftBonus と SavedPlayer の能力の一致）、育成・球団なし。random の方針で4つの選択がすべて通る
// M9（D-074〜D-078、T-911）：立場の3段階、高卒社会人の最長5年と毎年のドラフト、戦力外、3・4年目のやめる／続ける。
//   新しい終わり方（戦力外の各年、3・4年目のやめる、5年目の指名漏れ、22歳・23歳の入団）がすべて通ることを数える
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, assertResult, makeRand, json, endingKey, NEW_ENDINGS, ALL_ENDINGS } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const MODES = Object.keys(C.modes);

// 「違う種類の選手を作ったことがある」チームメイトの候補（通しプレイで作る。保存されるのは入団した選手だけなので、
// 引退した回は数えずに次のシードを試す）
function teammatePool(count) {
  const pool = [];
  for (let i = 0; pool.length < count; i++) {
    assert.ok(i < count * 50, '入団する選手が見つからない');
    const mode = MODES[pool.length % MODES.length];
    const res = playThrough(Dopa, { seed: 90000 + i, mode, kind: 'any', policy: 'smart' }).state.result;
    if (res) pool.push(res);
  }
  return pool;
}

function summarize(runs) {
  const out = {};
  for (const { mode, route, joined } of runs) {
    const k = mode + ':' + route + (joined ? '+' : '-');
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

test('通しプレイ：3モード × 投手・野手 × smart・random（チームメイトなし）', () => {
  const runs = [];
  const choices = { join: 0, refuse: 0, retire: 0, continue: 0, autoJoin: 0, autoRetire: 0 };
  const endings = {};
  let seed = 1;
  for (const mode of MODES) {
    for (const kind of ['batter', 'pitcher']) {
      for (const policy of ['smart', 'random']) {
        for (let i = 0; i < 40; i++, seed++) {
          const r = playThrough(Dopa, { seed, mode, kind, policy });
          const route = assertResult(Dopa, r.state, mode, r.log);
          assert.equal(r.state.player.kind, kind);
          runs.push({ mode, route, joined: r.state.ending.type === 'joined' });
          const ek = endingKey(r.state);
          endings[ek] = (endings[ek] || 0) + 1;
          for (const l of r.log) {
            for (const e of l.events) {
              if (e.type !== 'draftDecision') continue;
              if (e.auto) choices[e.choice === 'join' ? 'autoJoin' : 'autoRetire']++;
              else choices[e.choice]++;
            }
          }
        }
      }
    }
  }
  assert.equal(runs.length, 480);
  // 4つのルートすべてが現れる（通常モード）。超接待はほとんど高卒、通常はほとんど指名されない道に偏る
  const s = summarize(runs);
  const has = (m, route) => Object.keys(s).filter((k) => k.startsWith(m + ':' + route)).reduce((a, k) => a + s[k], 0);
  for (const route of ['high', 'university', 'workHigh', 'workUniv']) assert.ok(has('normal', route) > 0, '通常モードで ' + route + ' が出ない: ' + JSON.stringify(s));
  assert.ok(has('veryEasy', 'high') > has('normal', 'high'), '超接待のほうが高卒が多い: ' + JSON.stringify(s));
  // M6：random の方針で、ドラフトのあとの選択の4通りと、社会人の自動の入団・引退がすべて通っている
  for (const [k, n] of Object.entries(choices)) assert.ok(n > 0, k + ' が1回も通らなかった: ' + JSON.stringify(choices));
  // 引退（保存しない）で終わった回と、入団で終わった回の両方がある
  assert.ok(runs.some((r) => !r.joined) && runs.some((r) => r.joined));
  // M9：戦力外・3・4年目のやめる・最後のドラフトの指名漏れ・3年目以降の入団が、この回数でも出ている（全部の終わり方は下の別のテスト）
  const n = (re) => Object.keys(endings).filter((k) => re.test(k)).reduce((a, k) => a + endings[k], 0);
  assert.ok(n(/^released:/) > 0 && n(/^quit:workHigh/) > 0 && n(/^lastDraft:/) > 0 && n(/^joined:workHigh/) > 0, '新しい終わり方: ' + JSON.stringify(endings));
});

test('M9：新しい終わり方をすべて通る（戦力外の各年・3・4年目のやめる・5年目の指名漏れ・21〜23歳の入団・大卒社会人）', () => {
  // 終わり方ごとに、見つかるまで seed を変えて遊ぶ（ふつうは数百回のうちに全部出る）。見つけた回は playThrough が不変の性質をすべて調べる。
  // 「続ける」を選び続ける方針（smart）と、やめる・続けるを乱数で選ぶ方針（random）、3つのモードを混ぜる
  const found = {};
  const counts = {};
  const seen = new Set();
  const modes = ['normal', 'easy', 'veryEasy'];
  const want = ALL_ENDINGS.length;
  for (let i = 0; i < 40000 && Object.keys(found).length < want; i++) {
    const mode = modes[i % 3];
    const policy = i % 4 < 2 ? 'smart' : 'random';
    // 高卒社会人の22・23歳の入団と戦力外の3・4年目は通常モードでもまれ。続ける方針を強めに混ぜる
    const choose = i % 4 === 1 || i % 4 === 3 ? (st) => (st.pending.drafted ? 'join' : 'continue') : undefined;
    const r = playThrough(Dopa, { seed: 300000 + i, mode, kind: 'any', policy, choose });
    assertResult(Dopa, r.state, mode, r.log);
    const k = endingKey(r.state);
    counts[k] = (counts[k] || 0) + 1;
    if (!(k in found)) found[k] = 300000 + i;
    for (const l of r.log) for (const e of l.events) if (e.type === 'draftDecision' && e.kind === 'workHigh' && e.choice === 'continue' && !e.auto) seen.add('continue:' + e.year);
  }
  const missing = ALL_ENDINGS.filter((k) => !(k in found));
  assert.deepEqual(missing, [], '通らなかった終わり方: ' + JSON.stringify(missing) + ' / 通った回数 ' + JSON.stringify(counts));
  // 想定外の名前の終わり方がない
  for (const k of Object.keys(counts)) assert.ok(ALL_ENDINGS.includes(k), '知らない終わり方 ' + k);
  // 高卒社会人の3年目・4年目の「続ける」が、どちらも通っている
  assert.ok(seen.has('continue:3') && seen.has('continue:4'), '続けるを選んだ回: ' + [...seen]);
  assert.equal(NEW_ENDINGS.length, 13);
});

test('ドラフトのあとの選択を4通りに固定して通す：入団or拒否 × やめるor進む（それぞれの終わり方と道筋が決まりどおり）', () => {
  // [指名されたとき, 指名漏れのとき] の組。helpers.js の playThrough が、そのつど不変の性質を調べる
  const patterns = [['join', 'continue'], ['refuse', 'continue'], ['join', 'retire'], ['refuse', 'retire']];
  const seen = {};
  for (const [onDrafted, onUndrafted] of patterns) {
    const key = onDrafted + '/' + onUndrafted;
    seen[key] = { runs: 0, joined: 0, retired: 0, routes: {} };
    for (const mode of MODES) {
      for (let i = 0; i < 60; i++) {
        const seed = 7000 + i;
        const r = playThrough(Dopa, {
          seed, mode, kind: 'any', policy: 'smart',
          choose: (st) => (st.pending.drafted ? onDrafted : onUndrafted),
        });
        const route = assertResult(Dopa, r.state, mode, r.log);
        const end = r.state.ending;
        const kinds = r.state.career.stages.filter((c) => c.draft).map((c) => c.draft.kind);
        const rec = seen[key];
        rec.runs++;
        rec[end.type === 'joined' ? 'joined' : 'retired']++;
        rec.routes[route] = (rec.routes[route] || 0) + 1;
        // 選択の組ごとの道筋
        if (onDrafted === 'join' && onUndrafted === 'retire') {
          // 高校で入団かやめるで必ず終わる（拒否も進むもない）
          assert.equal(route, 'high', key);
          assert.equal(r.state.career.spin, 12);
          assert.equal(end.type === 'joined', r.state.career.stages[2].draft.drafted);
        }
        if (onUndrafted === 'continue' && onDrafted === 'refuse') {
          // 一度も入団・やめるを選ばないので、必ず社会人のドラフトまで進む（そこだけが自動で終わる）
          assert.ok(route === 'workHigh' || route === 'workUniv', key + ' の終わり: ' + route);
          // M9：社会人で最初のドラフトの前に戦力外になったときは、最後に受けたドラフトは前の段階（高卒社会人なら高校、大卒社会人なら大学）
          const lastStage = r.state.career.stages[r.state.career.stages.length - 1];
          if (end.reason === 'released' && lastStage.drafts.length === 0) assert.equal(kinds[kinds.length - 1], route === 'workHigh' ? 'high' : 'university');
          else assert.equal(kinds[kinds.length - 1], route);
          assert.equal(end.refused.length, r.state.career.stages.filter((c) => c.draft && c.draft.drafted && c.draft.kind !== route).length);
        }
        if (onDrafted === 'refuse' && onUndrafted === 'retire') {
          // 入団できるのは社会人のドラフトだけ。高校・大学で指名漏れならやめて終わる
          if (end.type === 'joined') assert.ok(route === 'workHigh' || route === 'workUniv', key + ' で入団: ' + route);
          else assert.ok(['high', 'university', 'workHigh', 'workUniv'].includes(route));
        }
        if (onDrafted === 'join') assert.equal(end.refused.length, 0, '拒否しない組で拒否の記録がある');
        if (onUndrafted === 'continue' && end.type === 'retired') assert.ok(route === 'workHigh' || route === 'workUniv', '進む組で引退するのは社会人の指名漏れだけ');
      }
    }
  }
  // どの組でも、入団と引退の両方（あるいは決まった側）が出て、組の性質が出ている
  assert.ok(seen['join/continue'].joined > 0 && seen['join/continue'].retired > 0);
  assert.ok(seen['join/retire'].retired > 0 && seen['join/retire'].joined > 0);
  assert.ok(seen['refuse/continue'].joined > 0 && seen['refuse/continue'].retired > 0);
  assert.ok(seen['refuse/retire'].joined > 0 && seen['refuse/retire'].retired > 0);
});

test('通しプレイ：チームメイトを0〜3人連れていく（接待・超接待で作った選手も含む）', () => {
  const pool = teammatePool(9);
  const rand = makeRand(4242);
  let inherited = 0;
  for (let i = 0; i < 150; i++) {
    const n = rand.int(0, 3);
    // 同じ選手は1枠だけ（M8、D-067）。重ならないように選ぶ
    const left = pool.slice();
    const mates = [];
    for (let k = 0; k < n; k++) mates.push(left.splice(rand.int(0, left.length - 1), 1)[0]);
    const mode = MODES[i % 3];
    const r = playThrough(Dopa, { seed: 5000 + i, mode, kind: 'any', policy: i % 2 ? 'smart' : 'random', teammates: json(mates), back: true });
    assertResult(Dopa, r.state, mode, r.log);
    assert.equal(r.state.teammates.length, n);
    if (r.state.result) assert.equal(r.state.result.teammates.length, n); // 引退したら保存しないので result はない
    // 1人から受け継ぐのは1つまで。受け継いだものは本人の特殊能力に入っている
    for (const t of r.state.teammates) {
      if (t.inherited !== null) {
        inherited++;
        assert.ok(r.state.player.abilities.some((a) => a.id === t.inherited && a.source === 'inherit' && a.from.id === t.id));
      }
    }
    assert.equal(r.state.player.abilities.filter((a) => a.source === 'inherit').length, r.state.teammates.filter((t) => t.inherited !== null).length);
  }
  assert.ok(inherited > 0, '継承が1回も起きなかった');
});

test('同じシードと同じ操作なら同じ結果（最後の state まで一致）', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const mode = MODES[seed % 3];
    const a = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'random' });
    const b = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'random' });
    assert.equal(JSON.stringify(a.state), JSON.stringify(b.state));
    assert.equal(JSON.stringify(a.log), JSON.stringify(b.log));
  }
});

test('途中の state を JSON で写して続けても、続きは同じ結果（どの局面からでも）', () => {
  const E = Dopa.engine;
  for (let seed = 1; seed <= 24; seed++) {
    const mode = MODES[seed % 3];
    // 通しで進めて、全 step の state を残す
    const states = [];
    const actions = [];
    const r0 = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', onStep: (st, a) => { states.push(st); actions.push(a); } });
    // どの途中 state から続けても、同じ最後の state になる
    for (let cut = 0; cut < states.length - 1; cut += 3) {
      let s = JSON.parse(JSON.stringify(states[cut]));
      for (let i = cut + 1; i < actions.length; i++) s = E.step(s, JSON.parse(JSON.stringify(actions[i]))).state;
      assert.equal(JSON.stringify(s), JSON.stringify(r0.state), 'seed ' + seed + ' の ' + cut + ' 番目から続けると違う');
    }
  }
});

test('深く凍結した state でも step が動き、書き換えない', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const mode = MODES[seed % 3];
    playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', freeze: true });
  }
});

test('正しくない行動は例外（BAD_PHASE / BAD_ACTION）で、state は変わらない（全局面で）', () => {
  const E = Dopa.engine;
  const pool = teammatePool(4);
  const bads = (state) => {
    const t = state.pending ? state.pending.type : null;
    const all = [
      { type: 'chooseMode', mode: 'normal' },
      { type: 'createPlayer', name: 'ドパ', position: 'short' },
      { type: 'chooseTeammates', teammates: [] },
      { type: 'chooseSchool', index: 0 },
      { type: 'spin' },
      { type: 'playTournament' },
      { type: 'draft' },
      { type: 'decideDraft', choice: 'join' },
    ].filter((a) => a.type !== t);
    return { wrongType: all, nonsense: [null, undefined, 5, 'spin', {}, { type: 1 }, { type: 'nope' }, [], { type: '__proto__' }, { type: 'constructor' }, { type: 'toString' }] };
  };
  const code = (fn) => { try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; } return null; };
  for (let seed = 1; seed <= 12; seed++) {
    let s = E.newGame({ seed: seed, now: 5 }).state;
    const mode = MODES[seed % 3];
    for (let i = 0; i < 100 && s.phase !== 'result'; i++) {
      const before = JSON.stringify(s);
      const b = bads(s);
      for (const a of b.wrongType) assert.equal(code(() => E.step(s, a)), 'BAD_PHASE', JSON.stringify(a) + ' in ' + s.phase);
      for (const a of b.nonsense) {
        const c = code(() => E.step(s, a));
        assert.ok(c === 'BAD_PHASE' || c === 'BAD_ACTION', 'nonsense ' + JSON.stringify(a) + ' → ' + c);
      }
      // 中身の誤り
      const t = s.pending.type;
      const insideBad = {
        chooseMode: [{ type: 'chooseMode', mode: 'hard' }, { type: 'chooseMode' }, { type: 'chooseMode', mode: 'toString' }],
        createPlayer: [
          { type: 'createPlayer', name: '', position: 'short' }, { type: 'createPlayer', name: '   ', position: 'short' },
          { type: 'createPlayer', name: '123456789', position: 'short' }, { type: 'createPlayer', name: 'ドパ', position: 'nope' },
          { type: 'createPlayer', name: 'ドパ' }, { type: 'createPlayer', position: 'short' }, { type: 'createPlayer', name: 5, position: 'short' },
          { type: 'createPlayer', name: 'ドパ', position: 'constructor' },
        ],
        chooseTeammates: [
          { type: 'chooseTeammates', teammates: pool.concat(pool) }, { type: 'chooseTeammates', teammates: 'x' }, { type: 'chooseTeammates' },
          { type: 'chooseTeammates', teammates: [{ id: 'p1' }] }, { type: 'chooseTeammates', teammates: [null] },
          { type: 'chooseTeammates', teammates: [pool[0], pool[1], pool[2], pool[3]] },
          // 同じ選手を2枠・3枠に（M8、D-067）
          { type: 'chooseTeammates', teammates: [pool[0], pool[0]] }, { type: 'chooseTeammates', teammates: [pool[0], pool[1], pool[0]] },
          { type: 'chooseTeammates', teammates: [pool[2], pool[2], pool[2]] },
          { type: 'chooseTeammates', teammates: [pool[0], Object.assign({}, pool[1], { id: pool[0].id })] },
        ],
        chooseSchool: [
          { type: 'chooseSchool', index: -1 }, { type: 'chooseSchool', index: (s.pending.offers || []).length }, { type: 'chooseSchool', index: (s.pending.offers || []).length + 1 }, { type: 'chooseSchool', index: 0.5 },
          { type: 'chooseSchool', index: '0' }, { type: 'chooseSchool' }, { type: 'chooseSchool', index: NaN }, { type: 'chooseSchool', index: Infinity },
        ],
        spin: [], playTournament: [], draft: [],
        // options にない選択・形の違う選択は BAD_ACTION（指名なら retire・continue が、指名漏れなら join・refuse が選べない）
        decideDraft: (s.pending.options || []).includes('join')
          ? [{ type: 'decideDraft', choice: 'retire' }, { type: 'decideDraft', choice: 'continue' }, { type: 'decideDraft' }, { type: 'decideDraft', choice: 'nope' }, { type: 'decideDraft', choice: 1 }, { type: 'decideDraft', choice: ['join'] }, { type: 'decideDraft', choice: '__proto__' }, { type: 'decideDraft', choice: 'toString' }, { type: 'decideDraft', choice: null }, { type: 'decideDraft', choice: 'JOIN' }]
          : [{ type: 'decideDraft', choice: 'join' }, { type: 'decideDraft', choice: 'refuse' }, { type: 'decideDraft' }, { type: 'decideDraft', choice: 'nope' }, { type: 'decideDraft', choice: 1 }, { type: 'decideDraft', choice: 'constructor' }, { type: 'decideDraft', choice: undefined }],
      }[t];
      for (const a of insideBad) {
        assert.equal(code(() => E.step(s, a)), 'BAD_ACTION', JSON.stringify(a).slice(0, 80));
      }
      assert.equal(JSON.stringify(s), before, 'state が変わった');
      const action = Dopa.sim.autoAction(s, { policy: 'smart', mode });
      s = E.step(s, action).state;
    }
    // 結果の state（pending なし）へは何を渡しても BAD_PHASE
    assert.equal(s.phase, 'result');
    for (const a of [{ type: 'spin' }, { type: 'draft' }, { type: 'decideDraft', choice: 'join' }, null, { type: 'chooseMode', mode: 'normal' }]) {
      assert.equal(code(() => E.step(s, a)), 'BAD_PHASE');
    }
  }
});

test('公開名：Dopa.engine・view・save・fixtures・sim。kind は real', () => {
  assert.equal(Dopa.engine.kind, 'real');
  for (const k of ['newGame', 'step', 'validateName', 'teammateEval', 'teammateBonusTotal', 'regularChance', 'scoutBreakdown', 'draftChance', 'toSavedPlayer']) {
    assert.equal(typeof Dopa.engine[k], 'function', 'engine.' + k);
  }
  for (const k of ['statValue', 'rank', 'overall', 'overallRank', 'velocityKmh', 'gradeLabel', 'abilityLabel', 'abilityKind', 'routeLabel', 'draftRankLabel', 'sortPlayers']) {
    assert.equal(typeof Dopa.view[k], 'function', 'view.' + k);
  }
  for (const k of ['emptyStore', 'parse', 'serialize', 'addPlayer', 'removePlayer', 'findPlayer']) assert.equal(typeof Dopa.save[k], 'function', 'save.' + k);
  for (const k of ['forScreen', 'samplePlayers']) assert.equal(typeof Dopa.fixtures[k], 'function', 'fixtures.' + k);
  for (const k of ['autoAction', 'playOne', 'run', 'overview']) assert.equal(typeof Dopa.sim[k], 'function', 'sim.' + k);
});

test('ドパゾーン：段階の最終年にゾーン中なら、次の段階の1年目は continue か end（PO の暫定決定：段階をまたいで続く）', () => {
  let crossed = 0;
  let continued = 0;
  for (let seed = 1; seed <= 300; seed++) {
    let prev = null;
    playThrough(Dopa, {
      seed, mode: 'veryEasy', kind: 'any', policy: 'smart',
      onStep: (after, action, events) => {
        if (action.type === 'chooseSchool' && prev && prev.career.zoneYears > 0) {
          crossed++;
          const z = events.filter((e) => e.type === 'zone');
          assert.ok(z.length >= 1, '前の段階の最終年にゾーン中だったのに、次の段階の1年目に zone がない');
          assert.ok(z[0].status === 'continue' || z[0].status === 'end', 'ゾーン中からの zone は continue か end: ' + z[0].status);
          assert.equal(z[0].status === 'continue', after.career.zoneYears > 0 || z.length > 1);
          if (z[0].status === 'continue') {
            continued++;
            assert.equal(z[0].years, prev.career.zoneYears + 1);
          }
        }
        prev = after;
      },
    });
  }
  assert.ok(crossed > 20, '段階をまたぐゾーンの例が少ない: ' + crossed);
  assert.ok(continued > 3, '段階をまたいで続いた例がない: ' + continued);
});

test('乱数を引く順番：段階の終わり（大会 → 節目 → 次の進学先）。game.js の冒頭の決まりどおり', () => {
  // 中学の最終年の大会で、core の部品を同じ順に呼んで、state の乱数・進学先と一致するか確かめる
  const core = Dopa.core;
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const mode = MODES[seed % 3];
    let prev = null;
    playThrough(Dopa, {
      seed, mode, kind: 'any', policy: 'smart',
      onStep: (after, action) => {
        if (action.type === 'playTournament' && after.phase === 'school' && prev.career.stage === 'junior') {
          const c = prev.career;
          const rec = c.stages[c.stages.length - 1];
          const t = core.tournament.play({ player: prev.player, mode, stage: c.stage, year: c.year, schoolType: c.school.type, teammateBonus: prev.teammateBonus, bestTier: rec.bestTier }, prev.rng, C);
          const m = core.milestone.run({ player: t.player, stage: c.stage, year: c.year, schoolType: c.school.type, inherit: core.teammates.inheritHook(prev.teammates, c.stage, c.year) }, t.rng, C);
          const g = core.milestone.revealGrowthType(m.player, c.stage, C);
          const offers = core.school.rollOffers({ stage: 'high', overall: core.draft.overall(g.player.stats), mode }, m.rng, C);
          assert.equal(JSON.stringify(after.rng), JSON.stringify(offers.rng), 'seed ' + seed + ' の乱数の状態');
          assert.equal(JSON.stringify(after.pending.offers), JSON.stringify(offers.offers));
          assert.equal(JSON.stringify(after.player), JSON.stringify(g.player));
          checked++;
        }
        prev = after;
      },
    });
  }
  assert.equal(checked, 60);
});

test('乱数を引く順番：ドラフト（判定の1つだけ。球団の抽選はない）、入団・やめるは引かない、進む・拒否は次の進学先の候補だけ、続けるは次の年の始めだけ、戦力外の判定は引かない（docs/api.md 7節）', () => {
  const core = Dopa.core;
  const seen = { draft: 0, join: 0, retire: 0, offers: 0, continueMid: 0, releasedYearEnd: 0, releasedAfterDraft: 0, keptYearEnd: 0 };
  for (let seed = 1; seed <= 1100; seed++) {
    const mode = MODES[seed % 3];
    playThrough(Dopa, {
      seed, mode, kind: 'any', policy: 'random',
      beforeStep: (before, action) => {
        const r = Dopa.engine.step(before, action);
        const c = before.career;
        if (action.type === 'draft') {
          const probe = core.rng.stream(before.rng);
          probe.float();
          assert.equal(JSON.stringify(r.state.rng), JSON.stringify(probe.state()), 'ドラフトで乱数を1つより多く引いた（球団の抽選や戦力外の判定で引いていない？）');
          seen.draft++;
          if (r.events.some((e) => e.type === 'releaseCheck' && e.released)) seen.releasedAfterDraft++;
        } else if (action.type === 'decideDraft' && (action.choice === 'join' || action.choice === 'retire')) {
          assert.equal(JSON.stringify(r.state.rng), JSON.stringify(before.rng), action.choice + ' で乱数を引いた');
          seen[action.choice]++;
        } else if (action.type === 'decideDraft' && before.pending.nextYear !== null) {
          // M9：高卒社会人の3・4年目の「続ける」は進学先の候補を引かず、次の年の始め（レギュラー → ベンチ入り → ゾーン → 当たり年）だけ引く
          const y = core.school.yearStart(
            { schoolType: c.school.type, stage: c.stage, year: c.year + 1, overall: core.draft.overall(before.player.stats), regular: c.regular, zoneYears: c.zoneYears, mode, abilities: before.player.abilities },
            before.rng,
            C
          );
          assert.equal(JSON.stringify(r.state.rng), JSON.stringify(y.rng), '続けるの乱数の状態（次の年の始めだけ）');
          assert.equal(r.state.career.role, y.role);
          assert.equal(r.state.career.zoneYears, y.zoneYears, '続けるときのゾーンは次の年の始めの判定のとおり');
          assert.equal(r.state.pending.type, 'spin');
          seen.continueMid++;
        } else if (action.type === 'decideDraft') {
          const o = core.school.rollOffers({ stage: before.pending.nextRoute, overall: core.draft.overall(before.player.stats), mode: before.mode }, before.rng, C);
          assert.equal(JSON.stringify(r.state.rng), JSON.stringify(o.rng), action.choice + ' の乱数の状態');
          assert.equal(JSON.stringify(r.state.pending.offers), JSON.stringify(o.offers));
          seen.offers++;
        } else if ((action.type === 'spin' || action.type === 'playTournament') && (c.stage === 'workHigh' || c.stage === 'workUniv')) {
          const rc = r.events.find((e) => e.type === 'releaseCheck');
          if (rc && rc.released) {
            // 戦力外の判定は乱数を引かない：その年のスピン・大会までの乱数の状態のまま終わる
            let rng;
            if (action.type === 'playTournament') {
              const rec = c.stages[c.stages.length - 1];
              rng = core.tournament.play({ player: before.player, mode, stage: c.stage, year: c.year, schoolType: c.school.type, teammateBonus: before.teammateBonus, bestTier: rec.bestTier, role: c.role }, before.rng, C).rng;
            } else {
              const sm = core.school.practiceMult({ schoolType: c.school.type, role: c.role, luck: c.luck }, C);
              rng = core.slot.spin({ player: before.player, mode, stage: c.stage, year: c.year, zone: c.zoneYears > 0, schoolMult: sm, teammateBonus: before.teammateBonus }, before.rng, C).rng;
            }
            assert.equal(JSON.stringify(r.state.rng), JSON.stringify(rng), '戦力外の判定で乱数を引いた');
            seen.releasedYearEnd++;
          } else if (rc) seen.keptYearEnd++;
        }
      },
    });
  }
  // M15：候補が4つ（いつも急成長新設・無名がある）になり、ランダムの選び方でも入団が増えて、ドラフトのあとの戦力外の例は 20 → 9 前後に減った（M14 の最後は 1100 シードで 20）。
  // 1100 シードで出る例が 5 を切ったら通らない道が減ったとみなす
  for (const [k, n] of Object.entries(seen)) assert.ok(n > (k === 'releasedAfterDraft' ? 5 : 10), k + ' の例が少ない: ' + JSON.stringify(seen));
});

test('Dopa.engine.scoutBreakdown・draftChance：ドラフト会議の前の値が、draft イベントの中身と一致する。途中の局面でも例外なし', () => {
  const E = Dopa.engine;
  let drafts = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const mode = MODES[seed % 3];
    let prev = null;
    playThrough(Dopa, {
      seed, mode, kind: 'any', policy: 'smart',
      onStep: (after, action, events) => {
        if (after.career) {
          // どの局面でも計算できて、有限の数
          const b = E.scoutBreakdown(after);
          for (const k of ['average', 'top2', 'base', 'tournament', 'school', 'abilities', 'total']) assert.ok(Number.isFinite(b[k]), k);
        }
        if (action.type === 'draft') {
          const d = events.find((e) => e.type === 'draft');
          const b = E.scoutBreakdown(prev);
          assert.equal(JSON.stringify(b), JSON.stringify(d.scout), 'ドラフト前の scoutBreakdown と draft イベントの scout');
          assert.equal(E.draftChance(b.total, d.kind, mode, d.age), d.chance, 'draftChance(…, age)');
          drafts++;
        }
        prev = after;
      },
    });
  }
  assert.ok(drafts >= 120);
});

test('draftChance に age を渡す：高卒社会人は21・22・23歳でラインが違い、年齢を省くと最初のドラフトのライン。ほかの種類は年齢によらない', () => {
  const E = Dopa.engine;
  for (const mode of MODES) {
    for (const total of [60, 70, 76, 80, 85, 90]) {
      const c21 = E.draftChance(total, 'workHigh', mode, 21);
      const c22 = E.draftChance(total, 'workHigh', mode, 22);
      const c23 = E.draftChance(total, 'workHigh', mode, 23);
      assert.ok(c21 > c22 && c22 > c23, '年齢が上がるほど指名されにくい（ラインが上がる）: ' + [c21, c22, c23] + ' ' + mode + ' ' + total);
      assert.equal(E.draftChance(total, 'workHigh', mode), c21, '年齢を省くと最初のドラフト（21歳）');
      assert.equal(E.draftChance(total, 'workHigh', mode, null), c21);
      for (const k of ['high', 'university', 'workUniv']) {
        assert.equal(E.draftChance(total, k, mode, 18), E.draftChance(total, k, mode), k + ' は年齢によらない');
        assert.equal(E.draftChance(total, k, mode, 30), E.draftChance(total, k, mode));
      }
    }
  }
  // 企画書の「ちょうどで50%」の形：その年齢のラインでの確率が0.5。ライン = 年齢ごとの表 + モードの補正
  const C0 = Dopa.config;
  for (const mode of MODES) {
    for (const age of [21, 22, 23]) {
      const base = C0.draft.linesByAge.workHigh[age] === undefined ? C0.draft.lines.workHigh : C0.draft.linesByAge.workHigh[age];
      const line = base + C0.modes[mode].draftLineShift;
      assert.ok(Math.abs(E.draftChance(line, 'workHigh', mode, age) - 0.5) < 1e-12, mode + ' ' + age + '歳のラインでちょうど50%');
    }
  }
});

test('戦力外の基準：未満で戦力外、ちょうどは残る。ドラフトのない年・最後の年の扱い。モードの補正。乱数を使わない（関数の境目）', () => {
  const core = Dopa.core;
  const E = Dopa.engine;
  const BASE = { workHigh: [44, 48, 52, 56], workUniv: [60] }; // 企画書の表（仮）
  for (const mode of MODES) {
    const shift = C.draft.release.modeShift[mode];
    assert.ok(typeof shift === 'number' && shift <= 0, mode + ' の補正は 0 以下（接待ほど甘い）: ' + shift);
    for (const [stage, list] of Object.entries(BASE)) {
      list.forEach((b, i) => {
        const year = i + 1;
        const th = b + shift;
        assert.equal(E.releaseThreshold(stage, year, mode), th, 'releaseThreshold ' + stage + ' ' + year + ' ' + mode);
        const at = core.draft.releaseCheck({ stage, year, overall: th, mode }, C);
        assert.equal(at.released, false, '基準ちょうどは残る');
        assert.equal(core.draft.releaseCheck({ stage, year, overall: th - 1e-9, mode }, C).released, true, '基準未満は戦力外');
        assert.equal(core.draft.releaseCheck({ stage, year, overall: th + 1e-9, mode }, C).released, false);
        assert.equal(at.threshold, th);
        assert.equal(at.year, year);
      });
      // 配列にない学年（最後の年・段階の外）は判定しない
      for (const year of [list.length + 1, list.length + 2, 0, -1, 99]) {
        assert.equal(E.releaseThreshold(stage, year, mode), null, stage + ' ' + year + ' は判定しない');
        assert.equal(core.draft.releaseCheck({ stage, year, overall: 0, mode }, C), null);
      }
    }
    for (const stage of ['elementary', 'junior', 'high', 'university', 'nope']) {
      assert.equal(E.releaseThreshold(stage, 1, mode), null, stage + ' は判定しない');
      assert.equal(core.draft.releaseCheck({ stage, year: 1, overall: 0, mode }, C), null);
    }
  }
  // 関数は入力を書き換えず、同じ入力に同じ答え
  const a = core.draft.releaseCheck({ stage: 'workHigh', year: 2, overall: 47.9, mode: 'normal' }, C);
  const b = core.draft.releaseCheck({ stage: 'workHigh', year: 2, overall: 47.9, mode: 'normal' }, C);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.released, true);
  assert.equal(a.age, 20, '高卒社会人の2年目は20歳');
});

test('M9 の規則の値（企画書の表）：基準の総合でちょうど50%、5上回ると約85%・下回ると約15%。ベンチ入りは基準 −8（小学は M15 で学年ごとの基準・幅・加減）。小学の少年野球チームの基準は M14 まで15', () => {
  const E = Dopa.engine;
  // 小学は M15 で別の規則（下の別のテスト）。ここは中学以上
  const BASES = { junior: { public: 25, elite: 40 }, high: { public: 35, elite: 50 }, university: { public: 47, elite: 62 }, workHigh: { public: 37, elite: 52 }, workUniv: { public: 55, elite: 70 } };
  for (const [stage, types] of Object.entries(BASES)) {
    for (const [type, base] of Object.entries(types)) {
      const at = E.roleChances(base, type, stage);
      assert.ok(Math.abs(at.regular - 0.5) < 1e-9, stage + ' ' + type + ' の基準 ' + base + ' でレギュラー50%');
      assert.ok(Math.abs(E.regularChance(base + 5, type, stage) - 0.85) < 0.02, '5上回ると約85%');
      assert.ok(Math.abs(E.regularChance(base - 5, type, stage) - 0.15) < 0.02, '5下回ると約15%');
      // ベンチ入りの判定の確率（レギュラーに外れたとき）は、基準 −8 でちょうど50%：総合 = 基準 − 8 のとき bench = (1 − regular) × 0.5
      const lo = E.roleChances(base - 8, type, stage);
      assert.ok(Math.abs(lo.bench - (1 - lo.regular) * 0.5) < 1e-9, stage + ' ' + type + ' のベンチ入りの基準は −8');
      for (const ov of [0, 10, 25, 40, 55, 70, 90, 100]) {
        const rc = E.roleChances(ov, type, stage);
        assert.ok(Math.abs(rc.regular + rc.bench + rc.out - 1) < 1e-9 && rc.regular >= 0 && rc.bench >= 0 && rc.out >= 0, '確率の和は1');
      }
    }
  }
  // M15（Y2、D-168 (2)）：小学は学年ごとの基準（regularBaseByYear）と小学だけの幅・ベンチ入りの加減。期待値は config から組み立てる
  const SC = C.schools;
  const scale = SC.regularLogisticScaleByStage.elementary;
  const benchOff = SC.benchOffsetByStage.elementary;
  assert.equal(SC.regularBaseByYear.elementary.length, 6, '小1〜小6の6つ');
  SC.regularBaseByYear.elementary.forEach((base, i) => {
    const o = { year: i + 1 };
    const at = E.roleChances(base, 'kids', 'elementary', undefined, o);
    assert.ok(Math.abs(at.regular - 0.5) < 1e-9, '小' + (i + 1) + ' の基準 ' + base + ' でレギュラー50%');
    assert.ok(Math.abs(E.regularChance(base + 5, 'kids', 'elementary', undefined, o) - 1 / (1 + Math.exp(-5 / scale))) < 1e-9, '小学の幅');
    const lo = E.roleChances(base + benchOff, 'kids', 'elementary', undefined, o);
    assert.ok(Math.abs(lo.bench - (1 - lo.regular) * 0.5) < 1e-9, '小学のベンチ入りの基準は ' + benchOff);
    for (const ov of [0, 10, 25, 40, 55, 70, 90, 100]) {
      const rc = E.roleChances(ov, 'kids', 'elementary', undefined, o);
      assert.ok(Math.abs(rc.regular + rc.bench + rc.out - 1) < 1e-9 && rc.regular >= 0 && rc.bench >= 0 && rc.out >= 0, '確率の和は1');
    }
  });
  // opts を省くと1年目（M15）。参照モードの config（段階ごとの値なし）では M14 までの基準 15・幅 3・ベンチ入り −8
  assert.equal(E.regularChance(40, 'kids', 'elementary'), E.regularChance(40, 'kids', 'elementary', undefined, { year: 1 }));
  const RC = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(RC.schools.regularBase.elementary, 15);
  assert.equal(Dopa.core.school.regularBase('kids', 'elementary', RC, { year: 1 }), null, '参照モードの小学は確定（M14 まで）');
  assert.equal(RC.schools.regularBaseByYear == null && RC.schools.regularLogisticScaleByStage == null && RC.schools.benchOffsetByStage == null, true, '参照モードに小学の段階ごとの値はない');
  assert.equal(JSON.stringify(Dopa.core.school.roleChances(33, 'public', 'high', RC)), JSON.stringify(Dopa.core.school.roleChances(33, 'public', 'high', RC, { year: 3, mode: 'veryEasy' })), '参照モードは学年・モードで変わらない');
  for (const type of ['rising', 'poor']) assert.equal(JSON.stringify(E.roleChances(10, type, 'high')), JSON.stringify({ regular: 1, bench: 0, out: 0 }), type + ' は確定');
  // 立場の確率は総合が高いほどレギュラーが増える（単調）
  for (let ov = 0; ov < 100; ov++) assert.ok(E.roleChances(ov + 1, 'elite', 'high').regular >= E.roleChances(ov, 'elite', 'high').regular);
  // ベンチ入りの大会の倍率（企画書：伸びとスカウト評価は半分）、小学の基準 15 は config にも同じ値
  assert.equal(C.tournament.bench.growthMult, 0.5);
  assert.equal(C.tournament.bench.scoutMult, 0.5);
  assert.equal(C.schools.benchOffset, -8);
  assert.equal(C.schools.regularBase.elementary, 15);
  assert.equal(C.schools.types.kids.regularOffset, 0);
  assert.equal(JSON.stringify(Object.keys(C.schools.roles)), JSON.stringify(['regular', 'bench', 'out']));
  assert.equal(C.timeline.stages.workHigh.spins, 5);
  assert.equal(C.timeline.stages.workUniv.spins, 2);
  assert.equal(C.timeline.maxSpins, 18, '最長は大卒社会人の18スピン（高卒社会人は最長17）');
});
