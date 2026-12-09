// W6（T-1215、D-122・D-132 (1)(b)）：「見せ場を重ねない」の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs play:fx-vx-stamp --no-build --no-extra --motion normal --sizes 390x844 --eval tests/flow/eval/w6-overlap.eval.js
// 経緯（T-1215 の差し戻し）：超接待で、超特大（またはドパ級）のあとに特大のリールが止まると、「特大！」の打ち込み（W6）が、まだ出ている
// 超特大の打ち込み・ドパ級の見せ場の上に重なり、文字が読めなかった（`bigShow` が、出ている見せ場を見ずに特大を出す）。
// 超接待の約11%のスピン（超特大以上のあとに特大が止まる）で起きる。通常と接待には「特大！」がないので起きない。
// 見本の場面（演出を止めたプレイ画面）のスピンのリールの役を、下の組み合わせに差し替えて実時間で回し、モードごとに
// 「同時に出ている見せ場（.fxo。消えかけの 'out' は数えない）が2つ以上になった時間」を測る。0 でなければ不合格。
(async () => {
  const ui = Dopa.ui;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = ui.currentContext();
  if (!c || ui.currentScreen() !== 'play' || !c.state || !c.events) return { ok: true, note: 'プレイ画面ではない' };
  const root = document.getElementById('app');
  const ids = Dopa.config.slot.outcomes.map((o) => o.id);
  const from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom); // 超特大
  const top = ids.length - 1; // ドパ級
  const spinIdx = c.events.findIndex((e) => e.type === 'spin');
  if (spinIdx < 0) return { ok: true, note: 'スピンのない見本' };
  const combos = {
    '超特大→特大': [from, from - 1, 0, 0, 0, 0],
    'ドパ級→特大': [top, from - 1, 0, 0, 0, 0],
    '超特大→超特大': [from, from, 0, 0, 0, 0],
    '特大→特大': [from - 1, from - 1, 0, 0, 0, 0],
    '特大→超特大': [from - 1, from, 0, 0, 0, 0],
  };
  const bad = [];
  const res = {};
  const game = ui.game;
  const undo = ui.forceMotion('normal');
  const origVib = ui.fx.vibrate;
  const origPlay = ui.sound.play;
  try {
    for (const name of Object.keys(combos)) {
      for (const mode of ['normal', 'easy', 'veryEasy']) {
        const outs = combos[name].map((k) => ids[k]);
        const evs = c.events.map((e, i) => (i !== spinIdx ? e : Object.assign({}, e, { reels: e.reels.map((r, k) => Object.assign({}, r, { outcome: outs[k] })) })));
        const copy = Object.assign({}, c, { events: evs, state: Object.assign({}, c.state, { mode }) });
        delete copy.fxFreeze;
        ui.playFx.skip();
        ui.fx.clear();
        await sleep(150);
        ui.fx.vibrate = () => false;
        ui.sound.play = () => false;
        let frames = 0;
        let first = null;
        const t0 = performance.now();
        const iv = setInterval(() => {
          // 消えかけ（data-step="out"。0.2 秒の薄れ）は数えない（次の見せ場と一瞬つながるのは W5 から。HEAD でも同じ）
          const f = Array.from(root.querySelectorAll('.fxo')).filter((x) => x.getAttribute('data-step') !== 'out').map((x) => x.getAttribute('data-show') + '/' + x.getAttribute('data-step'));
          if (f.length > 1) { frames++; if (first === null) first = Math.round(performance.now() - t0) + 'ms ' + f.join('+'); }
        }, 25);
        ui.show('play', copy);
        await sleep(6500);
        clearInterval(iv);
        ui.fx.vibrate = origVib;
        ui.sound.play = origPlay;
        res[name + '/' + mode] = frames * 25;
        if (frames > 0) bad.push(`${name}（${mode}）：見せ場が重なった ${frames * 25}ms（最初 ${first}）`);
      }
    }
  } catch (e) {
    bad.push('例外 ' + (e && e.message));
  } finally {
    ui.fx.vibrate = origVib;
    ui.sound.play = origPlay;
    undo();
    ui.game = game;
    ui.show('play', c);
    if (!c.fxFreeze) ui.playFx.skip();
    await sleep(150);
    ui.fx.clear();
  }
  return bad.length ? { ok: false, bad: bad.slice(0, 12), overlapMs: res } : { ok: true, overlapMs: res };
})()
