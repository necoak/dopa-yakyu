// テンポ（1プレイの主ボタンの押下の数）の測定（T-920 第2段、D-081 (6)）。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/tempo.eval.js
// T-912 のあとの dist（前）と、T-919 のあとの dist（後。T-914）で同じ eval を回して比べる。
// 測り方（前後で同じ）：
//   - seed 1〜30（`ui.nextStartSeed` を seed に差し替える。タイトルの「はじめる」から始める）、チームメイトなし（名鑑を空にする）
//   - モードは通常（normal）。参考に接待（easy）・超接待（veryEasy）も同じ seed で測る
//   - `Dopa.ui.selftestPlay({ mode })` の `clicks`（主ボタンの押下の数。モード選択はモードのボタン、選手作成・進学先・チームメイトのカードを押した数と
//     タイトルの「はじめる」は入れない）と `byScreen`（画面ごとの押下の数）。join は使わない（1 seed 1プレイ）。
//     ドラフトのあとの選択は主ボタン（指名なら「入団する」、指名漏れなら「〇〇へ進む」「続ける」）
//   - ルート別：終わり方（`state.ending`）の route（最後に受けたドラフトの種類）と入団・引退・理由
// 結果は {{ ok, text }}。text に 平均・ルート別・画面別 を出す。同じ dist・同じ seed なら同じ数になる（乱数は seed で決まる）。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const SEEDS = 30;
  const MODES = ['normal', 'easy', 'veryEasy'];
  const MODE_LABEL = { normal: '通常', easy: '接待', veryEasy: '超接待' };
  const round1 = (x) => Math.round(x * 10) / 10;
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, next: ui.nextStartSeed };
  const result = {};
  try {
    for (const mode of MODES) {
      const runs = [];
      for (let seed = 1; seed <= SEEDS; seed++) {
        ui.setPlayers([]); // チームメイトなし
        ui.nextStartSeed = () => seed;
        const play = ui.selftestPlay({ mode, name: 'そくてい' });
        if (!play.ok) { err(mode + ' seed ' + seed + ': ' + play.error); continue; }
        const st = ui.game.state;
        const e = st.ending;
        const sumScreens = Object.values(play.byScreen).reduce((a, b) => a + b, 0);
        if (sumScreens !== play.clicks) err(mode + ' seed ' + seed + ': byScreen の和 ' + sumScreens + ' ≠ clicks ' + play.clicks);
        runs.push({
          seed,
          clicks: play.clicks,
          byScreen: play.byScreen,
          spins: st.career.spin,
          route: e.route + (e.type === 'joined' ? '+入団' : '-' + (e.reason || '引退')),
          joined: e.type === 'joined',
        });
      }
      result[mode] = runs;
    }
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    ui.nextStartSeed = saved.next;
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  for (const mode of MODES) {
    const runs = result[mode] || [];
    if (!runs.length) continue;
    const screens = {};
    runs.forEach((r) => Object.keys(r.byScreen).forEach((k) => { screens[k] = (screens[k] || 0) + r.byScreen[k]; }));
    const routes = {};
    runs.forEach((r) => { (routes[r.route] = routes[r.route] || []).push(r); });
    out.push('【' + MODE_LABEL[mode] + '（' + mode + '）・チームメイトなし・seed 1〜' + SEEDS + '・' + runs.length + 'プレイ】');
    out.push('  1プレイの主ボタンの押下 平均 ' + round1(mean(runs.map((r) => r.clicks))) + '（最小 ' + Math.min(...runs.map((r) => r.clicks)) + '・最大 ' + Math.max(...runs.map((r) => r.clicks)) + '）、1プレイのスピン 平均 ' + round1(mean(runs.map((r) => r.spins))) + '、入団 ' + runs.filter((r) => r.joined).length + '・引退 ' + runs.filter((r) => !r.joined).length);
    out.push('  画面別（1プレイ平均） ' + Object.keys(screens).sort().map((k) => k + ' ' + round1(screens[k] / runs.length)).join('、'));
    out.push('  ルート別（ルート:人数:平均押下） ' + Object.keys(routes).sort().map((k) => k + ':' + routes[k].length + ':' + round1(mean(routes[k].map((r) => r.clicks)))).join('、'));
    if (mode === 'normal') out.push('  seed ごと（seed:押下:スピン:ルート） ' + runs.map((r) => r.seed + ':' + r.clicks + ':' + r.spins + ':' + r.route).join(' '));
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
