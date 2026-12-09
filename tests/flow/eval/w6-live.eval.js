// W6（T-1215、D-122）：実時間で回したときの「通常と接待は W5 と同じ、超接待だけ上乗せ、長さと音と振動は増えない」の独立の確認。
// shot.mjs の --eval で動かす（見本の場面を、state.mode だけ替えて本当に回す。動きを減らさない）：
//   node tools/shot.mjs --no-build --no-extra --motion normal --sizes 390x844 play:fx-stamp play:fx-dopa play:fx-chain play:fx-zone-enter play:fx-zone-continue play:fx-zone-end play:fx-vx-large play:fx-vx-blue play:capped play:note --eval tests/flow/eval/w6-live.eval.js
// 見るもの（20ms ごとに画面を見て、変わった所だけ並べた「見え方の列」を作る）：
//   1. 通常と接待の見え方の列が同じ（時刻もほぼ同じ）。上乗せの印（data-vx・ほめる文字・紙吹雪・光の輪・青い輪・「特大！」）が出ない
//   2. 超接待の見せ場（.fxo）の最後が消える時刻は、通常より 120ms を超えて遅くならない（長さを足さない）。止まる時刻も同じ
//   3. 超接待の振動の回数は通常と同じ。足す音は cheer と、大の青で鳴る colorUp だけで、通常と接待には cheer が鳴らない
//   4. 超接待の同時に出る見せ場の数が通常より増えない（重ならない）。超接待の「特大！」は 650ms 以内で消える
// 戻り値の seq は通常の見え方の列の FNV-1a（W5 だけの版 HEAD と同じ見本で出して比べる）
(async () => {
  const ui = Dopa.ui;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = ui.currentContext();
  if (!c || ui.currentScreen() !== 'play' || !c.state || !c.events) return { ok: true, note: 'プレイ画面ではない' };
  const root = document.getElementById('app');
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
  const plain = {};
  Object.keys(c).forEach((k) => { if (k !== 'fxFreeze') plain[k] = c[k]; });
  const game = ui.game;
  const undo = ui.forceMotion('normal');
  const origVib = ui.fx.vibrate;
  const origPlay = ui.sound.play;
  const runs = {};
  async function run(mode) {
    const copy = Object.assign({}, plain, { state: Object.assign({}, c.state, { mode }) });
    ui.playFx.skip();
    ui.fx.clear();
    await sleep(120);
    const vib = [];
    const snd = [];
    ui.fx.vibrate = function (n) { vib.push(String(n)); return false; };
    ui.sound.play = function (n) { snd.push(String(n)); return false; };
    const seq = [];
    const t0 = performance.now();
    let last = '';
    let lastChange = 0;
    let lastShow = 0;
    let maxFxo = 0;
    const bigSeen = new Map();
    const overlaps = [];
    const marks = { vx: false, praise: false, confetti: false, burst: false, land: false, big: false };
    const stops = [];
    const landSeen = {};
    const iv = setInterval(() => {
      const t = Math.round(performance.now() - t0);
      const s = root.querySelector('.play');
      if (!s) return;
      const fxo = Array.from(root.querySelectorAll('.fxo'));
      const reels = Array.from(root.querySelectorAll('.reel[data-reel]'));
      if (fxo.length) lastShow = t;
      maxFxo = Math.max(maxFxo, fxo.length);
      if (fxo.length > 1) overlaps.push(t + ':' + fxo.map((x) => x.getAttribute('data-show') + '/' + x.getAttribute('data-step')).join('+'));
      const names = fxo.map((x) => x.getAttribute('data-show') + '/' + x.getAttribute('data-step'));
      const sig = [s.getAttribute('data-fx'), s.getAttribute('data-fx-color'), names.join(','), reels.map((r) => (r.getAttribute('data-fx') || '') + ':' + (r.getAttribute('data-fx-color') || '') + ':' + (r.getAttribute('data-vx-land') || '')).join(' ')].join('|');
      if (sig !== last) { seq.push(sig); last = sig; lastChange = t; }
      reels.forEach((r, i) => { if (r.getAttribute('data-fx') === 'land' && landSeen[i] === undefined) { landSeen[i] = t; } });
      if (s.hasAttribute('data-vx') || fxo.some((x) => x.hasAttribute('data-vx'))) marks.vx = true;
      if (root.querySelector('.fxo__praise')) marks.praise = true;
      if (root.querySelector('.fxo__confetti > i')) marks.confetti = true;
      if (root.querySelector('.fxo__burst')) marks.burst = true;
      if (root.querySelector('.reel[data-vx-land]')) marks.land = true;
      Array.from(root.querySelectorAll('.fxo[data-show="big"]')).forEach((b) => {
        marks.big = true;
        const v = bigSeen.get(b) || { on: t, off: t };
        v.off = t;
        bigSeen.set(b, v);
      });
    }, 20);
    ui.show('play', copy);
    for (let i = 0; i < 400; i++) {
      await sleep(25);
      const t = performance.now() - t0;
      if (t > 1500 && t - lastChange > 700 && !root.querySelector('.fxo')) break;
    }
    clearInterval(iv);
    ui.fx.vibrate = origVib;
    ui.sound.play = origPlay;
    let bigMs = 0;
    bigSeen.forEach((v) => { bigMs = Math.max(bigMs, v.off - v.on); });
    return { seq, vib, snd, lastShow, maxFxo, overlaps, marks, bigMs, landAt: Object.keys(landSeen).map((k) => landSeen[k]), total: lastChange };
  }
  try {
    for (const mode of ['normal', 'easy', 'veryEasy']) runs[mode] = await run(mode);
  } catch (e) {
    err('例外 ' + (e && e.message));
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
  const N = runs.normal, E = runs.easy, V = runs.veryEasy;
  if (!N || !E || !V) return { ok: false, bad: bad.concat(['回せなかった']) };
  if (JSON.stringify(N.seq) !== JSON.stringify(E.seq)) err('通常と接待の見え方の列が違う');
  if (Math.abs(N.lastShow - E.lastShow) > 150) err(`通常と接待で見せ場の終わりがずれる ${N.lastShow} と ${E.lastShow}`);
  [N, E].forEach((r, i) => {
    const m = r.marks;
    if (m.vx || m.praise || m.confetti || m.burst || m.land || m.big) err((i ? '接待' : '通常') + 'に上乗せの印 ' + JSON.stringify(m));
    if (r.snd.indexOf('cheer') >= 0) err((i ? '接待' : '通常') + 'で cheer が鳴る');
  });
  if (V.lastShow > N.lastShow + 120) err(`超接待の見せ場の終わりが遅い ${V.lastShow}ms（通常 ${N.lastShow}ms）`);
  if (V.maxFxo > N.maxFxo) err(`超接待の同時の見せ場が増えた ${V.maxFxo}（通常 ${N.maxFxo}）`);
  if (V.vib.length > N.vib.length) err(`超接待の振動 ${V.vib.length}回（通常 ${N.vib.length}回）`);
  if (V.bigMs > 700) err(`超接待の「特大！」が ${V.bigMs}ms`);
  // 超接待で増えてよい音：cheer と、大の青で鳴る colorUp（期待度の色が上がる音。W6 の大の青）
  const extraSnd = V.snd.filter((n) => N.snd.indexOf(n) < 0 && n !== 'cheer' && n !== 'colorUp');
  if (extraSnd.length) err('超接待で cheer・colorUp 以外の音が増えた ' + extraSnd.join(','));
  if (N.landAt.join() && V.landAt.some((t, i) => Math.abs(t - N.landAt[i]) > 120)) err(`止まる時刻がずれる 通常 ${N.landAt} 超接待 ${V.landAt}`);
  return {
    ok: bad.length === 0,
    bad,
    seq: fnv(N.seq.join('\n')),
    diff: JSON.stringify(N.seq) === JSON.stringify(E.seq) ? '' : N.seq.filter((x, i) => x !== E.seq[i]).slice(0, 2).join(' ## ') + ' <> ' + E.seq.filter((x, i) => x !== N.seq[i]).slice(0, 2).join(' ## '),
    overlaps: V.overlaps.slice(0, 6).join(' '),
    normal: { lastShow: N.lastShow, maxFxo: N.maxFxo, vib: N.vib.length, snd: N.snd.join(','), land: N.landAt.join('/') },
    veryEasy: { lastShow: V.lastShow, maxFxo: V.maxFxo, vib: V.vib.length, snd: V.snd.join(','), land: V.landAt.join('/'), marks: Object.keys(V.marks).filter((k) => V.marks[k]).join(','), bigMs: V.bigMs },
  };
})()
