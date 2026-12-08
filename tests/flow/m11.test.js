'use strict';
// T-1112（M11 の全体の検証）の通しプレイの検査。企画書「画面構成・UI ＞ テストプレイの反映（M11）」V5・V7・V8・V9、D-109・D-110・D-111。
// tests/engine/ の単体テスト（dev-engine）とは別に、通しプレイの全局面で次を確かめる。期待は企画書の文と数から書いた（config を読み替えただけにしない）。
//   1. V9：称号（view.titles）と記録の更新（view.recordUpdates）は、入団・引退・指名漏れのどの周回でも結果の局面で返り、state を変えない。
//      名鑑に自分より強い選手がいれば「最高総合更新」は出ず、名鑑が空なら出る。結果の局面でなければ空・すべて false
//   2. V8：refuseOutlook・continueOutlook は、決める局面（draftChoice）でだけ値を返し、ほかは null。state を変えない（乱数も引かない）。確率は 0〜1
//   3. V5：球速の km/h は段階ごとの式（企画書「能力項目」。小学 70+v×0.8 上限115／中学 90+v×0.7 上限140／高校以降 110+v×0.5 上限160）
//   4. V7：本番の1枚に古い言い方（バックホーム刺殺・戦力外通告・契約更新・高卒ドラフト会議・貧乏私立）が出ない。ビルド済みのときだけ
//   5. V9：保存データの形は M10 のまま（新しい localStorage のキーを足していない。ソースの prefKey の名前は last・sound だけ）
// 回数：DOPA_FLOW_N（既定 300）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine, playThrough } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const V = Dopa.view;
const E = Dopa.engine;
const S = Dopa.save;
const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 300);
const MODES = Object.keys(C.modes);
const ROOT = path.resolve(__dirname, '..', '..');

test('V9：称号と記録の更新は、入団・引退・指名漏れの周回でも結果の局面で返り、state を変えない。強い名鑑があると最高総合は更新されない', () => {
  const empty = S.rosterRecords([]);
  assert.equal(empty.count, 0);
  const stats = { joined: 0, retired: 0, titlesRetired: 0, updatesRetired: 0, notUpdated: 0 };
  for (let i = 0; i < N; i++) {
    const r = playThrough(Dopa, { seed: 42000 + i, mode: MODES[i % MODES.length], kind: i % 2 ? 'batter' : 'pitcher', policy: i % 3 ? 'smart' : 'random' });
    const st = r.state;
    assert.equal(st.phase, 'result');
    const before = JSON.stringify(st);
    const titles = V.titles(st);
    const up = V.recordUpdates(st, empty);
    const strong = V.recordUpdates(st, S.rosterRecords([{ id: 'strong', overall: 999, draftRank: 1, career: [] }]));
    assert.equal(JSON.stringify(st), before, 'titles・recordUpdates が state を変えた');
    assert.ok(Array.isArray(titles));
    titles.forEach((t) => assert.ok(t.id && t.label && t.note, JSON.stringify(t)));
    assert.equal(new Set(titles.map((t) => t.id)).size, titles.length, '称号が重なる');
    const wantIds = C.result.titles.map((t) => t.id);
    assert.equal(JSON.stringify(titles.map((t) => t.id)), JSON.stringify(wantIds.filter((id) => titles.some((t) => t.id === id))), '並びが config の順でない');
    assert.equal(typeof up.bestOverall, 'boolean');
    assert.equal(strong.bestOverall, false, '強い選手のいる名鑑なのに最高総合が更新された');
    if (st.ending.type === 'retired') {
      stats.retired++;
      if (titles.length) stats.titlesRetired++;
      if (up.bestOverall) stats.updatesRetired++;
      // 引退・指名漏れの周回でも、名鑑が空なら「最高総合更新」（総合があるとき）
      assert.equal(up.bestOverall, true, '引退の周回で名鑑が空なのに最高総合が出ない seed ' + (42000 + i));
    } else stats.joined++;
    // 称号の「入団」の条件は、引退の周回では出ない
    if (st.ending.type === 'retired') {
      titles.forEach((t) => {
        const def = C.result.titles.find((d) => d.id === t.id);
        assert.ok(!def.joined, '引退の周回に入団の称号 ' + t.id);
      });
    }
  }
  if (N >= 300) assert.ok(stats.retired > 20 && stats.titlesRetired > 10 && stats.joined > 20, JSON.stringify(stats));
  // 結果の局面でなければ空・false
  const g = E.newGame({ seed: 1, now: 1 }).state;
  assert.equal(JSON.stringify(V.titles(g)), '[]');
  assert.equal(JSON.stringify(V.recordUpdates(g, empty)), JSON.stringify({ bestOverall: false, bestRank: false, championship: false }));
});

test('V8：refuseOutlook・continueOutlook は決める局面（draftChoice）でだけ値を返し、ほかは null。state を変えず、確率は 0〜1', () => {
  const seen = { refuse: 0, cont: 0, silent: 0, nullOutside: 0 };
  for (let i = 0; i < N; i++) {
    const mode = MODES[i % MODES.length];
    let state = E.newGame({ seed: 61000 + i, now: 0 }).state;
    const opts = { seed: 61000 + i, mode, policy: 'smart', position: i % 2 ? 'short' : 'pitcher', teammates: [] };
    for (let k = 0; k < 400 && state.phase !== 'result'; k++) {
      const before = JSON.stringify(state);
      const ro = E.refuseOutlook(state);
      const co = E.continueOutlook(state);
      assert.equal(JSON.stringify(state), before, 'outlook が state を変えた');
      const hasRefuse = state.phase === 'draftChoice' && state.pending && Array.isArray(state.pending.options) && state.pending.options.includes('refuse');
      const hasContinue = state.phase === 'draftChoice' && state.pending && Array.isArray(state.pending.options) && state.pending.options.includes('continue') && state.pending.nextYear;
      if (hasRefuse) {
        assert.ok(ro && ro.chance >= 0 && ro.chance <= 1, JSON.stringify(ro));
        seen.refuse++;
      } else { assert.equal(ro, null); seen.nullOutside++; }
      if (hasContinue) {
        assert.ok(co && co.chance >= 0 && co.chance <= 1, JSON.stringify(co));
        assert.equal(typeof co.silent, 'boolean');
        seen.cont++;
        if (co.silent) {
          seen.silent++;
          // 言い切るのは、今年も来年も見込みが低いとき（しきい値は config）
          assert.ok(co.chance < C.draft.outlookSilentBelow, '言い切るのに来年の見込みが低くない ' + JSON.stringify(co));
        }
      } else assert.equal(co, null);
      state = E.step(state, Dopa.sim.autoAction(state, opts)).state;
    }
  }
  if (N >= 300) assert.ok(seen.refuse > 20 && seen.cont > 5 && seen.nullOutside > 1000, JSON.stringify(seen));
});

test('V5：球速の km/h は段階ごとの式（小学 70+v×0.8 上限115、中学 90+v×0.7 上限140、高校以降 110+v×0.5 上限160）。段階を省くと高校以降の式', () => {
  const want = (v, st) => (st === 'elementary' ? Math.min(115, Math.floor(70 + v * 0.8)) : st === 'junior' ? Math.min(140, Math.floor(90 + v * 0.7)) : Math.min(160, Math.floor(110 + v * 0.5)));
  for (let v = 0; v <= 100; v += 0.5) {
    for (const st of ['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv']) assert.equal(V.velocityKmh(v, st), want(v, st), st + ' ' + v);
    assert.equal(V.velocityKmh(v), want(v, 'high'));
    assert.equal(V.velocityKmh(v, null), want(v, 'high'));
  }
  // 小2の投手が最速120km/hという指摘：小学の上限は115。12年育てて高校で160に届く
  assert.ok(V.velocityKmh(100, 'elementary') <= 115 && V.velocityKmh(100, 'junior') <= 140 && V.velocityKmh(100, 'high') === 160);
});

test('V7：本番の1枚に古い言い方がない（バックホーム刺殺・戦力外通告・契約更新・高卒ドラフト会議・貧乏私立・ライン）。ビルド済みのときだけ', { skip: !fs.existsSync(path.join(ROOT, 'dist', 'index.html')) }, () => {
  const html = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  for (const w of ['バックホーム刺殺', '戦力外通告', '契約更新', '高卒ドラフト会議', '貧乏私立', '貧乏クラブ', 'ライン']) assert.ok(!html.includes(w), '本番の1枚に「' + w + '」がある');
  // 新しい言い方
  for (const w of ['本塁補殺', '退団', '残留', 'ドラフト会議']) assert.ok(html.includes(w), '本番の1枚に「' + w + '」がない');
});

test('V9・D-109：新しい localStorage のキーを足していない（前回の設定・効果音の2つの付きキーだけ）', () => {
  const dir = path.join(ROOT, 'src', 'ui');
  const names = new Set();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.js$/.test(e.name) && !/^selftest/.test(e.name)) {
        const t = fs.readFileSync(f, 'utf8');
        for (const m of t.matchAll(/(?:readPref|writePref|prefKeyOf)\('([A-Za-z0-9_]+)'/g)) names.add(m[1]);
      }
    }
  };
  walk(dir);
  assert.equal(JSON.stringify([...names].sort()), JSON.stringify(['last', 'sound']));
  assert.equal(C.save.storageKey, 'dopadama.v1');
});
