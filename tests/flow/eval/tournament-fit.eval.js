// 大会の画面の収まり（T-1219、D-137）の独立の確認。T-1217 で QA が書いた。shot.mjs の --eval で動かす（どの画面のページでもよい。終わりに画面をタイトルへ戻す）：
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 360x560 --eval tests/flow/eval/tournament-fit.eval.js
//   （--sizes は 320x568・360x560・360x640・390x844・375x553 の5つで回す。1回 1分ほど）
// エンジンで seed 5001〜5120 × 4通りの遊び方（smart・random × ふつう・強豪固定、超接待を含む）を進め、大会の結果をすべて大会の画面に描いて
// 最後の形（演出を早送り）で、(1) ui.fitProblems（枠・本体の下端）、(2) 窓（#app の下端）からのはみ出し、(3) 本体（.tour__body）の下へのはみ出しを別々に測る。
// 戻り値の例：{"tours":3208,"champ":83,"champBench":29,"bad":0,...}（champBench はいちばん上の段をベンチ入りで出た数＝いちばん背の高い最後の形）。
// 直す前（T-1219 の前）の版では 360x560 で frame 28・over 84 が出る（実演済み。docs/qa/log.md の T-1217）。
// 差し戻し後の再確認では、同じ seed の範囲を使えば直接比べられる。
// エンジンで seed 1〜300 × 4通りの遊び方（smart・random × ふつう・強豪固定）を進め、大会の結果をすべて大会の画面に描いて
// 最後の形（演出を早送り）で ui.fitProblems を測る。いちばん上の段・ベンチ入りの数も数える
(() => {
  const ui = Dopa.ui;
  const E = { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' };
  const PLAYS = [{ policy: 'smart', mode: 'normal' }, { policy: 'random', mode: 'easy' }, { policy: 'smart', mode: 'normal', forcedSchools: E }, { policy: 'smart', mode: 'veryEasy', forcedSchools: E }];
  const c = { tours: 0, champ: 0, champBench: 0, bad: 0 };
  const ex = [];
  const saved = { game: ui.game };
  let maxOver = -999;
  for (let seed = 5001; seed <= 5120; seed++) for (const base of PLAYS) {
    const play = Object.assign({ name: ui.sampleName(seed) }, base);
    let state = Dopa.engine.newGame({ seed, now: 0 }).state;
    for (let g = 0; g < 400 && state.phase !== 'result'; g++) {
      const action = Dopa.sim.autoAction(state, play);
      const r = Dopa.engine.step(state, action);
      const ev = action.type === 'playTournament' && r.events.find((e) => e.type === 'tournament');
      if (ev) {
        ui.game = { state: r.state, events: r.events };
        ui.show('tournament');
        ui.beats.skip();
        c.tours++;
        const champ = ev.tier === Dopa.config.tournament.tiers.length - 1;
        if (champ) { c.champ++; if (ev.role === 'bench') c.champBench++; }
        const app = document.getElementById('app');
        const body = app.querySelector('.tour__body');
        let o = -999; Array.from(body.children).forEach((n) => { const rr = n.getBoundingClientRect(); if (rr.height) o = Math.max(o, rr.bottom - body.getBoundingClientRect().bottom); });
        maxOver = Math.max(maxOver, o);
        const fit = ui.fitProblems(app);
        let fr = 0; const box = app.getBoundingClientRect(); const lim = Math.min(innerHeight, box.bottom);
        app.querySelectorAll('*').forEach((n) => { const r2 = n.getBoundingClientRect(); if (r2.height > 0 && getComputedStyle(n).display !== 'none') fr = Math.max(fr, r2.bottom - lim - 1); });
        if (fr > 0) { c.frame = (c.frame || 0) + 1; }
        if (o > 1) { c.over = (c.over || 0) + 1; }
        c.tallest = Math.max(c.tallest || 0, Math.round(app.querySelector('.tour__body').scrollHeight));
        if (fit.length) { c.bad++; if (ex.length < 4) ex.push(JSON.stringify({up:ev.upset,ch:ev.choked,nat:ev.naturalTier,fmt:ev.format,kind:r.state.player.kind}) + ' ' + Array.from(app.querySelectorAll('.tour__body > *, .tres > *')).map((n)=>n.className.split(' ')[0]+':'+Math.round(n.getBoundingClientRect().height)).join(',') + ' ' + ev.stage + '/' + ev.tier + '/' + ev.role + ' s' + seed + ': ' + fit[0]); }
      }
      state = r.state;
    }
  }
  ui.game = saved.game; ui.show('title');
  return { ok: c.bad === 0 && !c.frame && !c.over, text: innerWidth + 'x' + innerHeight + ' ' + JSON.stringify(c) + ' 本体の下端との差の最大 ' + Math.round(maxOver) + 'px' + (ex.length ? ' 例: ' + ex.join(' | ') : '') };
})()
