'use strict';
// M6 の保存データ（HEAD af… の M6 のエンジンで実際に遊んで作った Store 18人）を、M7 のエンジンで読む確認（T-703 の (4)）。
// M7（D-061〜D-065）は保存データの形を変えない。大学・社会人の段の番号（bestTier・tiers）を持つ経歴が、そのまま読め、
// 段の名前がリーグ戦の名前で引けることを確かめる。画面（結果カード・名鑑）の確認は tests/flow/eval/legacy-store-m6.eval.js。
//
// tests/flow/fixtures/m6-store.json の中身：高校まで 8人、大学 5人、大学→社会人（大卒）1人、社会人（高卒）4人。
// 指名拒否（decision: 'refuse'）・指名漏れで進んだ（continue）を含む。M6 の形のまま（読み替えなし）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers.js');

const Dopa = loadEngine();
const TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'm6-store.json'), 'utf8');
const RAW = JSON.parse(TEXT);

// 企画書「大会 ＞ 結果とボーナス」の段の名前（段階ごと）
const LEAGUE = {
  university: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇'],
  workHigh: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
  workUniv: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
};
const CUP = {
  elementary: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
  junior: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
  high: ['地方大会で敗退', '地方大会ベスト8', '地方大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
};

test('M6 の保存データ：実例の中身（大学・社会人の経歴、拒否・指名漏れで進んだ選手を含む）', () => {
  assert.equal(RAW.players.length, 18);
  const stages = new Set(RAW.players.flatMap((p) => p.career.map((c) => c.stage)));
  for (const s of ['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv']) assert.ok(stages.has(s), s + ' の経歴がある');
  const decisions = new Set(RAW.players.flatMap((p) => p.career.map((c) => c.draft && c.draft.decision)));
  for (const d of ['join', 'refuse', 'continue']) assert.ok(decisions.has(d), 'decision ' + d);
  assert.ok(RAW.players.every((p) => !('team' in p)), 'M6 の形：球団（team）はない');
});

test('parse：M6 の形はそのまま読める（捨てない・書き換えない）。serialize すると元の文字列と同じ', () => {
  const r = Dopa.save.parse(TEXT);
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(r.dropped, 0);
  assert.equal(r.store.players.length, RAW.players.length);
  assert.equal(JSON.stringify(r.store), JSON.stringify(RAW), '読んだ形が元と同じ');
  assert.equal(Dopa.save.serialize(r.store), TEXT, '書き出すと元の文字列と同じ（M7 は保存の形を変えない）');
  assert.equal(Dopa.config.save.storeVersion, RAW.v);
  let store = Dopa.save.emptyStore();
  for (const p of r.store.players) store = Dopa.save.addPlayer(store, p).store;
  assert.equal(store.players.length, RAW.players.length);
});

test('M6 の経歴の段の名前：大学・社会人はリーグ戦の名前、小学・中学は地区大会、高校は地方大会で引ける', () => {
  const r = Dopa.save.parse(TEXT);
  let leagueRows = 0;
  for (const p of r.store.players) {
    for (const c of p.career) {
      const table = LEAGUE[c.stage] || CUP[c.stage];
      assert.ok(table, '知らない段階 ' + c.stage);
      assert.equal(Dopa.view.tierLabel(c.bestTier, c.stage), table[c.bestTier], p.id + ' ' + c.stage + ' の最高成績の名前');
      for (const t of c.tiers) assert.equal(Dopa.view.tierLabel(t, c.stage), t === null ? '出場なし' : table[t]); // null はその年の大会に出ていない
      if (LEAGUE[c.stage]) {
        leagueRows++;
        assert.ok(!/全国|地方|地区/.test(Dopa.view.tierLabel(c.bestTier, c.stage)), 'リーグ戦に全国・地方・地区が出る');
        assert.equal(Dopa.view.tournamentFormat(c.stage), 'league');
      } else assert.equal(Dopa.view.tournamentFormat(c.stage), 'cup');
    }
  }
  assert.ok(leagueRows >= 10, '大学・社会人の経歴の行が十分ある: ' + leagueRows);
});

test('M6 の選手はチームメイトにできて、最後まで遊べる（評価・成長ボーナスは M6 と同じ形）', () => {
  const r = Dopa.save.parse(TEXT);
  const mates = r.store.players.slice(0, 2);
  const { playThrough } = require('./helpers.js');
  const done = playThrough(Dopa, { seed: 4242, mode: 'normal', policy: 'smart', teammates: mates });
  assert.equal(done.state.phase, 'result');
  assert.equal(done.state.teammates.length, 2, 'チームメイトの2人が付く');
});
