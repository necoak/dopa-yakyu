// W6（T-1315、D-124 (2)(3)）：ふつうの年（特大より下の役だけ）の時刻表が M11 と同じことと、青の光が止まる時刻を変えないことの独立の確認。
// shot.mjs の --eval で動かす（どの画面でもよい。時刻表の関数だけ使う）：
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/w6-timeline.eval.js
// M11 の時刻（このファイルに直接書く）：normal は最初 480、次から 150 刻み、溜めは特大 380・超特大 760・ドパ級 1150、終わりは最後の止まる +360。
//   reduce は 60・40 刻み、溜め 50・100・150、終わりは +0。
// 1. ふつうの年（ドパ級・超特大・特大を含まない）の時刻表は、どのモード（通常・接待・超接待）でも M11 と同じ（止まる時刻・終わり・溜めの始まり）
// 2. 特大などを含む年でも、止まる時刻はモードで変わらない
// 3. 超接待の大には止まる直前の青（glowFrom）が付き、止まる時刻より前で 140ms（reduce は 40ms）以内。ほかの役・ほかのモードには付かない
// 4. 期待度の色：役ごとの最後の色が通常・接待は 特大→赤・超特大→金・ドパ級→虹で、超接待だけ大→青が足される。青から1段ずつ
(() => {
  const ui = Dopa.ui;
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const outs = Dopa.config.slot.outcomes;
  const ids = outs.map((o) => o.id);
  const label = (id) => outs.find((o) => o.id === id).label;
  const from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom);
  const M11 = { normal: { first: 480, step: 150, hold: [0, 380, 760, 1150], land: 360 }, reduce: { first: 60, step: 40, hold: [0, 50, 100, 150], land: 0 } };
  const holdOf = (id) => { const k = ids.indexOf(id); const lv = Math.max(0, Math.min(3, k - (from - 2))); return lv; };
  const expected = (list, m) => {
    const T = M11[m];
    let t = 0;
    const reels = list.map((id, i) => { const h = T.hold[holdOf(id)]; const stopAt = (i === 0 ? T.first : t + T.step) + h; t = stopAt; return [stopAt - h, stopAt]; });
    return { reels, end: t + T.land };
  };
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let plain = 0, mixed = 0, glows = 0;
  for (let n = 0; n < 400; n++) {
    const low = n % 2 === 0; // 偶数回は特大より下の役だけ（ふつうの年）
    const list = [0, 1, 2, 3, 4, 5].map(() => ids[Math.floor(rnd() * (low ? from - 1 : ids.length))]);
    ['normal', 'reduce'].forEach((m) => {
      const base = ui.playFx.timeline(list, m, 'normal');
      ['normal', 'easy', 'veryEasy'].forEach((mode) => {
        const tl = ui.playFx.timeline(list, m, mode);
        const got = tl.reels.map((x) => [x.holdFrom, x.stopAt]);
        const want = expected(list, m);
        if (low) {
          plain++;
          if (JSON.stringify(got) !== JSON.stringify(want.reels) || tl.end !== want.end) err(`ふつうの年の時刻表が M11 と違う（${m}・${mode}・${list.map(label).join(',')}）`);
        } else {
          mixed++;
          if (JSON.stringify(got) !== JSON.stringify(base.reels.map((x) => [x.holdFrom, x.stopAt])) || tl.end !== base.end) err(`止まる時刻がモードで変わる（${m}・${mode}）`);
        }
        tl.reels.forEach((x) => {
          const isLarge = ids.indexOf(x.outcome) === from - 2;
          const has = typeof x.glowFrom === 'number';
          const should = mode === 'veryEasy' && isLarge;
          if (has !== should) err(`青の光 ${has}（${m}・${mode}・${label(x.outcome)}。${should} のはず）`);
          if (has) { glows++; const len = x.stopAt - x.glowFrom; if (!(len > 0 && len <= (m === 'normal' ? 140 : 40))) err(`青の光の長さ ${len}ms`); }
        });
      });
    });
  }
  // 4：最後の色
  const FIN = { 特大: 'red', 超特大: 'gold', ドパ級: 'rainbow' };
  const ORDER = ['blue', 'green', 'red', 'gold', 'rainbow'];
  ['normal', 'easy', 'veryEasy'].forEach((mode) => {
    ids.forEach((id) => {
      const got = ui.playFx.expectColors(id, mode);
      const want = FIN[label(id)] || (mode === 'veryEasy' && label(id) === '大' ? 'blue' : null);
      const last = got.length ? got[got.length - 1] : null;
      if (last !== want) err(`${mode} の${label(id)}の最後の色 ${last}（${want} のはず）`);
      if (got.length && JSON.stringify(got) !== JSON.stringify(ORDER.slice(0, got.length))) err(`${mode} の${label(id)}の色の上がり方 ${got}`);
    });
  });
  return bad.length ? { ok: false, bad } : { ok: true, plain, mixed, glows, labels: ids.map(label).join('<') };
})()
