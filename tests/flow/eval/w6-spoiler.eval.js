// W6（T-1315、D-124・D-134 (1)(i)）：超接待でも「結果を先に見せない」ことの独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs --no-build --no-extra --motion normal --sizes 390x844 play:fx-vx-zone-continue play:fx-vx-zone-end play:fx-vx-zone-enter --eval tests/flow/eval/w6-spoiler.eval.js
// 1. 超接待の煽り（ui.playShow.zone に vx: true）は、継続と終了で同じ形（HTML が同じ）で、ほめる文字・紙吹雪・光の輪がない
// 2. 実時間で回し、煽りの間（.fxo[data-show="tease"]）には、ほめる文字・紙吹雪・「ナイスゾーン！」が画面に出ない。
//    結果の演出（continue・end・enter）が出てから、ほめる文字（継続「ナイスドパ！」、終了「ナイスゾーン！」、突入「接待中！」）が出る
(async () => {
  const ui = Dopa.ui;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = ui.currentContext();
  const root = document.getElementById('app');
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  if (!c || ui.currentScreen() !== 'play' || !c.state) return { ok: true, note: 'プレイ画面ではない' };
  const norm = (n) => n.outerHTML.replace(/ data-step="\w+"/g, '');
  const maxYears = Dopa.config.zone.maxYears;
  // 1：形（最後の年は煽らないので、1年目の煽りで比べる）
  const shape = (status) => {
    const zev = { type: 'zone', status, years: status === 'end' ? 0 : 2, summary: status === 'end' ? { years: 1, bigHits: 1, gain: 3 } : null };
    const o = Object.assign({}, ui.playFx.zoneOpts(zev, 1), { held: 'tease', silent: true, motion: 'normal', vx: true });
    const h = ui.playShow.zone(root, o);
    const html = norm(h.node);
    const extra = h.node.querySelectorAll('.fxo__praise, .fxo__confetti, .fxo__burst').length;
    h.end();
    return { html, extra };
  };
  const a = shape('continue');
  const b = shape('end');
  if (a.html !== b.html) err('超接待の煽りの形が継続と終了で違う');
  if (a.extra || b.extra) err('超接待の煽りにほめる文字・紙吹雪・光の輪がある');
  ui.playShow.endAll();
  // 2：実時間
  const ev = ui.playFx.zoneEvent(c.events);
  if (!ev || !c.fresh || !root.querySelector('.reel[data-outcome]')) return bad.length ? { ok: false, bad } : { ok: true, note: 'ゾーンの出入りのない見本（煽りの形だけ確認）' };
  const plain = {};
  Object.keys(c).forEach((k) => { if (k !== 'fxFreeze') plain[k] = c[k]; });
  const game = ui.game;
  const undo = ui.forceMotion('normal');
  const log = [];
  let iv = null;
  try {
    ui.show('play', Object.assign({}, plain, { state: Object.assign({}, c.state, { mode: 'veryEasy' }) }));
    const t0 = performance.now();
    iv = setInterval(() => {
      const fxo = Array.from(root.querySelectorAll('.fxo')).map((x) => ({ show: x.getAttribute('data-show'), praise: (x.querySelector('.fxo__praise') || {}).textContent || '', confetti: x.querySelectorAll('.fxo__confetti > i').length, burst: !!x.querySelector('.fxo__burst') }));
      log.push({ t: Math.round(performance.now() - t0), fxo, body: document.body.innerText });
    }, 30);
    await sleep(ev.status === 'enter' ? 5600 : 7500);
  } catch (e) {
    err('例外 ' + (e && e.message));
  } finally {
    if (iv) clearInterval(iv);
    undo();
    ui.game = game;
    ui.show('play', c);
    if (!c.fxFreeze) ui.playFx.skip();
    await sleep(150);
    ui.fx.clear();
  }
  let teased = false;
  let praised = null;
  const want = { continue: 'ナイスドパ！', end: 'ナイスゾーン！', enter: '接待中！' }[ev.status];
  log.forEach((r) => {
    r.fxo.forEach((x) => {
      if (x.show === 'tease') {
        teased = true;
        if (x.praise || x.confetti || x.burst) err(`煽りの間にほめる文字・紙吹雪が出た（${r.t}ms：「${x.praise}」${x.confetti}枚）`);
      }
      if (x.show === ev.status && x.praise === want && praised === null) praised = r.t;
    });
    if (ev.status === 'end' && !r.fxo.some((x) => x.show === 'end') && /ナイスゾーン/.test(r.body)) err(`終了の結果の前に「ナイスゾーン！」が出た（${r.t}ms）`);
  });
  if (praised === null) err(`結果の演出（${ev.status}）にほめる文字「${want}」が出なかった`);
  return bad.length ? { ok: false, bad, samples: log.length } : { ok: true, status: ev.status, teased, praisedAt: praised, samples: log.length };
})()
