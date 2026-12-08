// 1プレイの画面のタップの数の実測（T-1112。M10 と M11 を同じ数え方で比べる）。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --dist dist/index.html --no-build --eval tests/flow/eval/taps.eval.js
//   M10 の1枚（git archive bfe807a で展開したもの）に対しても、そのまま動く（--dist <展開先>/dist/index.html）。
//
// 数え方（dev-ui の ui.selftestPlay とは別に、人が押すとおりに書いた）：
//   - 本物のゲームを画面のボタンの click だけで、チームメイトなし（チームメイトは名鑑の数に左右されるので外す）・シード固定で、
//     結果カードが出るまで遊ぶ。タイトル〜モード選択〜選手作成〜チームメイト選択（どの版でも同じ）は数えない。
//   - 人が押すボタンだけを数える。演出（スピン・ドラフト・大会）は待って、終わってから押す（途中の「早送り」のタップは数えない＝
//     最短の操作）。M11 の V2 の自動で大会へ入る待ち（主ボタンが「早送り」の間）は押さずに待つ。待ち時間は 10ms に縮める
//     （数えるタップは変わらない。M10 の版にはこの口がないので何もしない）。
//   - 押すボタン：主ボタン（[data-primary]）、なければスピンのボード。進学先は、カードを1枚押して（数える）から主ボタン。
//     主ボタンが2回押し（[data-confirm]）なら、間（300ms 超）を置いて2回押す（2回とも数える）。
//     ドラフトのあとの選択は主ボタン（入団する・進む）。拒否・やめるは選ばない。押し間違い対策の受け付け待ち（400ms）は待つ。
//   - 数える数（結果）：1プレイごとの総タップ、画面ごとのタップ、大会のある年の「大会に関わるタップ」。
// 下の定数だけ書き換えて、範囲を分けて回してよい（1回の eval は 300 秒まで）。
const SEED_FROM = 1;
const SEED_TO = 40;
const MODE = 'normal';
const DEADLINE_MS = 270000; // 1回の eval の上限（300秒）の手前で打ち切る。足りなければ範囲を分けて回す
const TRACE = false; // true にすると、1回ごとの押した順を出す（確認用）
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const STABLE_MS = 40;
  const MAX_TAPS = 600;

  // 待ち時間を縮める（M11 の口。なければ何もしない）
  const auto = ui.playAuto && ui.playAuto.AUTO;
  const savedAuto = auto ? Object.assign({}, auto) : null;
  if (auto) { auto.dwellMs = 10; auto.reduceDwellMs = 10; auto.skipMs = 10; auto.tourSkipMs = 10; auto.tourWinSkipMs = 10; }

  const busy = () => !!(ui.screenBusy || (ui.playFx && ui.playFx.running && ui.playFx.running()) || (ui.beats && ui.beats.running && ui.beats.running()));
  const sig = () => ui.currentScreen() + '|' + (ui.game && ui.game.state ? ui.game.state.phase : '') + '|' + app().innerHTML.length + '|' + (busy() ? 1 : 0);
  // 画面が落ち着くまで待つ（STABLE_MS のあいだ変わらず、演出も動いていない）
  async function settle() {
    let last = sig();
    let since = performance.now();
    const t0 = since;
    while (performance.now() - t0 < 20000) {
      await sleep(8);
      const now = sig();
      if (now !== last) { last = now; since = performance.now(); continue; }
      if (!busy() && performance.now() - since >= STABLE_MS) return true;
    }
    return false;
  }
  const usable = (b) => b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.hasAttribute('data-locked') && b.getClientRects().length > 0;

  const t00 = performance.now();
  let unsettled = 0;
  const trace = [];
  const totals = [];
  const byScreen = {};
  const tourTaps = [];
  let plays = 0;
  let okPlays = 0;
  try {
    for (let seed = SEED_FROM; seed <= SEED_TO; seed++) {
      if (performance.now() - t00 > DEADLINE_MS) { err('時間切れ（seed ' + seed + ' から先は回していない）'); break; }
      ui.setPlayers([]);
      ui.params = Object.assign({}, ui.params, { seed });
      ui.startNewGame(seed);
      plays++;
      let taps = 0;
      let counting = false;
      const mine = {};
      const hit = (screen, n) => { taps += n; mine[screen] = (mine[screen] || 0) + n; };
      let guard = 0;
      while (ui.currentScreen() !== 'result' && guard++ < 1500 && taps < MAX_TAPS && performance.now() - t00 < DEADLINE_MS) {
        if (!(await settle())) unsettled++;
        const screen = ui.currentScreen();
        const st = ui.game.state;
        if (screen === 'result') break;
        // 準備（数えない）：モード → 名前と守備位置 → チームメイト
        if (screen === 'mode' && st.phase === 'mode') { ui.act({ type: 'chooseMode', mode: MODE }); continue; }
        if (screen === 'create' && st.phase === 'create') {
          const input = $('#create-name'); input.value = 'たっぷ'; input.dispatchEvent(new Event('input'));
          const pos = $$('[data-position]', app()); if (pos.length) pos[seed % pos.length].click();
        }
        if (screen === 'create' || screen === 'teammates') {
          const p = $('[data-primary]', app());
          if (!usable(p)) { err('seed ' + seed + ' ' + screen + ' で押せない'); break; }
          p.click();
          continue;
        }
        if (screen === 'title') { err('seed ' + seed + ' タイトルに戻った'); break; }
        counting = true;
        // 数える操作
        if (screen === 'school') {
          const offers = $$('[data-offer]', app()).filter((o) => o.getClientRects().length > 0);
          const sel = offers.find((o) => o.hasAttribute('data-selected') || o.getAttribute('aria-pressed') === 'true' || o.getAttribute('aria-checked') === 'true');
          if (!$('[data-step="summary"]', app()) && offers.length && !sel) { offers[0].click(); hit(screen, 1); await settle(); }
        }
        let b = $('[data-primary]', app());
        if (!b) b = $('.play__spin[data-action="spin"]', app());
        // 押し間違い対策の受け付け待ち（400ms）を待つ
        for (let k = 0; k < 80 && b && !usable(b); k++) { await sleep(10); b = $('[data-primary]', app()) || $('.play__spin[data-action="spin"]', app()); }
        if (!usable(b)) { err('seed ' + seed + ' ' + screen + '/' + st.phase + ' で押すボタンがない'); break; }
        const need2 = b.hasAttribute('data-confirm') && !b.hasAttribute('data-armed');
        b.click();
        hit(screen, 1);
        if (TRACE) trace.push(seed + ':' + screen + '/' + st.phase + ':' + (b.getAttribute('data-action') || '') + Math.round(performance.now() - t00));
        if (need2) {
          await sleep(340);
          const b2 = $('[data-primary]', app());
          if (b2 && b2.hasAttribute('data-confirm') && b2.hasAttribute('data-armed')) { b2.click(); hit(screen, 1); }
        }
        const notice = $('.notice', app());
        if (notice) { err('seed ' + seed + ' エラー表示 ' + notice.textContent); break; }
      }
      if (ui.currentScreen() === 'result') {
        okPlays++;
        totals.push(taps);
        Object.keys(mine).forEach((k) => { byScreen[k] = (byScreen[k] || 0) + mine[k]; });
        tourTaps.push(mine.tournament || 0);
      } else err('seed ' + seed + ' 結果まで行けない（' + ui.currentScreen() + ' ' + taps + '回）');
    }
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    if (auto && savedAuto) Object.assign(auto, savedAuto);
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const mean = (a) => (a.length ? sum(a) / a.length : 0);
  const sorted = totals.slice().sort((x, y) => x - y);
  const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const per = {};
  Object.keys(byScreen).forEach((k) => { per[k] = Math.round((byScreen[k] / Math.max(1, okPlays)) * 100) / 100; });
  const out = [];
  out.push('TAPS ' + JSON.stringify({ mode: MODE, seeds: [SEED_FROM, SEED_TO], plays, ok: okPlays, sumTaps: sum(totals), sumByScreen: byScreen, mean: Math.round(mean(totals) * 100) / 100, median: med, min: sorted[0], max: sorted[sorted.length - 1], perPlayByScreen: per, unsettled, ms: Math.round(performance.now() - t00), list: totals }));
  if (TRACE) out.push('TRACE ' + trace.join(' '));
  return { ok: bad.length === 0 && okPlays === plays, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
