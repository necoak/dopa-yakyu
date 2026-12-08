// 回転中の画面下の能力一覧（D-046、T-404）の通し確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/pstat.eval.js
// 本物のゲームをプレイ画面で多数回スピンさせ、リールが回っている間の能力一覧が、結果を先に見せないことを確かめる：
//   A. スピンの直後（回転中）：どの能力も、数値・km/h・ランクの文字・UP の印が「伸びる前」の値（spin イベントの r.before）。UP は見えない
//   B. 回転の途中（30ms ごと）：リールが回っている（[data-fx] が spin か hold）能力は伸びる前の値、止まった（land）能力は伸びたあとの値
//   C. 早送り・最後まで待ったあと：すべて伸びたあとの値（state の値）、UP の印はランクが上がった能力だけ
//   D. 画面を離れる（回転の途中）：離れても能力一覧が壊れない。描き直した次のスピン前の画面は state の値
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const V = Dopa.view;
  const vk = Dopa.config.player.velocity.stat;
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const stat = { games: 0, spins: 0, polls: 0, mixed: 0, rankDiff: 0, maxMs: 0, zoneOff: 0 };

  // 一覧の1行が、値 v（小数）の見え方か
  // M11（V5）：球速の km/h は段階ごとの式なので、その年の段階（spin イベントの stage）を渡す
  function rowIs(row, v, stage) {
    const t = norm($('.pstat__value', row) && $('.pstat__value', row).textContent);
    if (t !== String(V.statValue(v))) return 'value ' + t + '（期待 ' + V.statValue(v) + '）';
    const kmh = $('.pstat__kmh', row);
    if (kmh && norm(kmh.textContent) !== V.velocityKmh(v, stage) + 'km/h') return 'km/h ' + kmh.textContent;
    const badge = row.querySelector('[class*="rank"]');
    if (badge && norm(badge.textContent) !== V.rank(v)) return 'rank ' + badge.textContent + '（期待 ' + V.rank(v) + '）';
    return '';
  }
  const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';

  async function oneSpin(tag, mode) {
    const board = $('.play__spin[data-action="spin"]', app());
    if (!board) return false;
    const stBefore = JSON.parse(JSON.stringify(ui.game.state.player.stats));
    board.click();
    const section = $('.play[data-fx]', app());
    const spin = ui.findEvent(ui.currentContext().events, 'spin');
    if (!section || !spin) return true; // 演出がない（動きを減らす設定など）。次へ
    stat.spins++;
    const reels = {};
    spin.reels.forEach((r) => { reels[r.stat] = r; });
    const after = ui.game.state.player.stats;
    // 伸びた能力が state の値と spin の after で合っている
    spin.reels.forEach((r) => { if (Math.abs(after[r.stat] - r.after) > 1e-6 && !r.capped) err(tag + ' ' + r.stat + ' state と spin.after が違う ' + after[r.stat] + ' / ' + r.after); });
    const check = (when, wantFn) => {
      $$('.pstat', section).forEach((row) => {
        const key = row.getAttribute('data-stat');
        const r = reels[key];
        if (!r) return;
        const node = $('.reel[data-stat="' + key + '"]', section);
        const st = node && node.getAttribute('data-fx');
        const want = wantFn(st, r);
        if (want === null) return;
        const diff = rowIs(row, want, spin.stage);
        if (diff) err(tag + ' ' + when + ' ' + key + '（リール ' + st + '）の一覧が' + (want === r.before ? '伸びる前' : '伸びたあと') + 'の値でない: ' + diff);
        const up = !!$('.pstat__up', row);
        if (st !== 'land' && up && visible($('.pstat__up', row))) err(tag + ' ' + when + ' ' + key + ' の UP が回転中に見える');
      });
    };
    // 突入の年（回っている間の data-zone-fx が off）は、止まるまでゾーンの印を見せない
    if (section.getAttribute('data-zone-fx') === 'off') {
      if ((ui.currentContext().events || []).some((e) => e.type === 'zone' && e.status === 'enter')) stat.zoneOff++;
      $$('.flag--zone', section).forEach((n) => { if (visible(n)) err(tag + ' 突入の年なのに回転中にゾーンの印が見える'); });
    }
    // A：スピン直後
    check('直後', (st, r) => (st === 'spin' || st === 'hold' ? r.before : null));
    if (mode === 'poll') {
      const t0 = performance.now();
      let n = 0;
      while (ui.playFx.running() && performance.now() - t0 < 12000) {
        check('途中', (st, r) => (st === 'spin' || st === 'hold' ? r.before : st === 'land' ? r.after : null));
        n++;
        await sleep(30);
      }
      stat.polls += n;
      stat.maxMs = Math.max(stat.maxMs, Math.round(performance.now() - t0));
      await ui.screenBusy;
    } else if (mode === 'leave') {
      await sleep(150);
      ui.show('title');
      await sleep(30);
      if (ui.playFx.running() || ui.screenBusy) err(tag + ' 離れても演出が残る');
      ui.show('play', ui.context());
    } else {
      ui.playFx.skip();
    }
    await sleep(40);
    // C：終わったあと
    const sec2 = $('.play', app());
    if (sec2 && mode !== 'leave') {
      $$('.pstat', sec2).forEach((row) => {
        const key = row.getAttribute('data-stat');
        const diff = rowIs(row, after[key], spin.stage);
        if (diff) err(tag + ' 終わりの ' + key + ' が state の値でない: ' + diff);
        const r = reels[key];
        const up = !!$('.pstat__up', row);
        const wantUp = !!r && V.rank(r.before) !== V.rank(r.after);
        if (up !== wantUp) err(tag + ' 終わりの ' + key + ' の UP ' + up + '（期待 ' + wantUp + '）');
        if (V.rank(stBefore[key]) !== V.rank(after[key]) && !wantUp) err(tag + ' ランクが変わったのに UP がない ' + key);
        if (wantUp) stat.rankDiff++;
      });
    }
    return true;
  }

  try {
    const N = 14;
    for (let g = 0; g < N; g++) {
      ui.params = Object.assign({}, ui.params, { seed: 9100 + g * 7 });
      ui.startNewGame(9100 + g * 7);
      stat.games++;
      let clicks = 0;
      let spinsHere = 0;
      while (ui.currentScreen() !== 'result' && clicks < 500) {
        const screen = ui.currentScreen();
        const st = ui.game.state;
        if (ui.beats && ui.beats.running()) ui.beats.skip();
        if (screen === 'mode') { ui.act({ type: 'chooseMode', mode: g % 3 === 0 ? 'easy' : 'normal' }); clicks++; continue; }
        if (screen === 'create' && st.phase === 'create') {
          const input = $('#create-name'); input.value = 'p' + g; input.dispatchEvent(new Event('input'));
          const pos = $$('[data-position]', app()); if (pos.length) pos[g % pos.length].click();
        } else if (screen === 'teammates') { const t = $('[data-player]', app()); if (t) t.click(); }
        else if (screen === 'school') { const o = $$('[data-offer]', app()); if (o.length) o[g % o.length].click(); }
        if (screen === 'play') {
          const modes = ['poll', 'skip', 'poll', 'leave', 'skip'];
          const mode = modes[(g + spinsHere) % modes.length];
          if (spinsHere < 6 + g % 3) {
            if (await oneSpin('g' + g + 's' + spinsHere, mode)) { spinsHere++; clicks++; if (mode === 'poll' || mode === 'skip') continue; }
          } else if ($('.play__spin[data-action="spin"]', app())) {
            $('.play__spin[data-action="spin"]', app()).click(); ui.playFx.skip(); clicks++; continue;
          }
          if (ui.playFx.running()) ui.playFx.skip();
          if (!$('.play__spin[data-action="spin"]', app())) {
            const prim = $('[data-primary]', app());
            if (prim && !prim.disabled) { prim.click(); clicks++; }
          }
          continue;
        }
        const prim = $('[data-primary]', app());
        if (!prim || prim.disabled) break;
        prim.click(); clicks++;
      }
    }
    out.push('プレイ ' + stat.games + '回・スピン ' + stat.spins + '回（突入の年 ' + stat.zoneOff + '回、途中の確認 ' + stat.polls + '回、ランクの上がった能力 ' + stat.rankDiff + '個、一番長い回転 ' + stat.maxMs + 'ms）' + (reduced ? '（動きを減らす設定）' : ''));
    if (stat.zoneOff < 1) err('突入の年が1回もない（ゾーンの印の確認ができていない）');
    if (stat.rankDiff < 3) err('ランクが上がる場面が少ない（' + stat.rankDiff + '）');
    if (!reduced && stat.polls < 50) err('途中の確認が少ない（' + stat.polls + '）');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
