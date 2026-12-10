// W5（T-1313、D-122・D-124）：ドパゾーンの演出で「結果を先に見せない」ことと、煽りの決まりの独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs --no-build --no-extra --sizes 390x844 play:fx-zone-end play:fx-zone-continue play:fx-zone-continue-3 play:fx-zone-enter play:fx-zone-tease --eval tests/flow/eval/w5-spoiler.eval.js
// dev-ui の自己テスト（selftest-w5.js）が見ていない次の3つを、実時間（動きを減らす設定にしない）で見る。ゾーンの見本の場面を本当に描き直して回す：
//   1. 回っている間・煽りの間・突入の暗転の間は、結果（「ドパゾーン終了」「ドパ継続!!」「ドパゾーン突入!!」・次の年の札）が画面の文字に出ない。
//      上の帯の札はスピンした年の「ドパゾーン N年目」のまま（突入の年は札なし）。出来事の行（.pnews）は結果の瞬間まで隠れる
//   2. 煽りの形は、継続と終了で同じ（ランプの数・文字・data-show・色〔data-tone。スピンした年の色〕。ui.playFx.zoneOpts で作る）。最後の年（zone.maxYears）は煽らない
//   3. 煽りの間のタップ（スピン）は受け付けない。結果が出たら受け付ける
// ゾーンの出入りのない見本では、2 と 3 の関数の確認だけして合格にする。
// 結果は { ok, ... }。壊すと気づくことは、QA が dist のコピーを壊して実演した（docs/qa/log.md の T-1313）
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = ui.currentContext();
  if (!c || ui.currentScreen() !== 'play' || !ui.playShow) return { ok: true, note: 'プレイ画面ではない' };
  const root = document.getElementById('app');
  const maxYears = Dopa.config.zone.maxYears;

  // ---- 2（関数）：最後の年は煽らない、それより前の継続・終了は煽る ----
  ['continue', 'end'].forEach((status) => {
    for (let y = 1; y <= maxYears; y++) {
      const want = y < maxYears;
      const got = ui.playFx.zoneTease({ type: 'zone', status, years: status === 'end' ? 0 : y + 1 }, y);
      if (got !== want) err(`煽りの有無：${status} のスピンした年 ${y}（最長 ${maxYears}）で ${got}（${want} のはず）`);
    }
  });
  if (ui.playFx.zoneTease({ type: 'zone', status: 'enter', years: 1 }, 1)) err('突入に煽りが付く');

  // ---- 2（形）：煽りの形は継続と終了で同じ。色（data-tone）も、ui.playFx.zoneOpts（本物の演出に渡す値）で作って比べる ----
  // （T-1313 の再検証：煽りの色が継続のときだけ次の年の色になっていて結果が先に分かった。直したので、色も同じでなければならない）
  const norm = (n) => n.outerHTML.replace(/ data-step="\w+"/g, '');
  const shape = (status, y) => {
    const zev = { type: 'zone', status, years: status === 'end' ? 0 : y + 1, summary: status === 'end' ? { years: y, bigHits: 1, gain: 3 } : null };
    const o = Object.assign({}, ui.playFx.zoneOpts(zev, y), { held: 'tease', silent: true, motion: 'normal' });
    const h = ui.playShow.zone(root, o);
    const html = norm(h.node);
    const lamps = h.node.querySelectorAll('.fxo__lamp').length;
    const show = h.node.getAttribute('data-show');
    const tone = h.node.getAttribute('data-tone');
    h.end();
    return { html, lamps, show, tone };
  };
  for (let y = 1; y < maxYears; y++) {
    const a = shape('continue', y);
    const b = shape('end', y);
    if (a.html !== b.html) err(`煽りの形が継続と終了で違う（スピンした年 ${y}）：` + a.html.slice(0, 120) + ' / ' + b.html.slice(0, 120));
    if (a.tone !== String(y) || b.tone !== String(y)) err(`煽りの色（data-tone）がスピンした年 ${y} と違う：継続 ${a.tone}・終了 ${b.tone}（結果が先に分かる）`);
    if (a.show !== 'tease' || b.show !== 'tease') err('煽りの data-show が tease でない（' + a.show + '・' + b.show + '）');
    if (a.lamps !== 3) err('煽りのランプが3つでない（' + a.lamps + '）');
  }

  // ---- 1・3：ゾーンの見本の場面を本当に回して、画面の文字を見る ----
  const ev = ui.playFx.zoneEvent(c.events);
  if (!ev || !c.fresh || !root.querySelector('.reel[data-outcome]')) {
    return bad.length ? { ok: false, bad } : { ok: true, note: 'ゾーンの出入りのない見本（煽りの形と有無の関数だけ確認）' };
  }
  const plain = {};
  Object.keys(c).forEach((k) => { if (k !== 'fxFreeze') plain[k] = c[k]; });
  const game = ui.game;
  const undo = ui.forceMotion('normal');
  const spinEv = (c.events || []).filter((e) => e && e.type === 'spin')[0] || null;
  const log = [];
  let iv = null;
  let tapNote = '';
  try {
    ui.show('play', plain);
    const t0 = performance.now();
    const spinCtx = ui.currentContext();
    const flagsOf = () => (root.querySelector('.phud__flags') || { innerText: '' }).innerText.replace(/\s+/g, ' ');
    iv = setInterval(() => {
      const s = root.querySelector('.play');
      if (!s) return;
      const fxo = Array.from(document.querySelectorAll('.fxo')).map((x) => x.getAttribute('data-show') + '/' + x.getAttribute('data-step'));
      log.push({ t: Math.round(performance.now() - t0), fx: s.getAttribute('data-fx'), wait: s.hasAttribute('data-zone-wait'), fxo, flags: flagsOf(), body: document.body.innerText, spinning: s.getAttribute('data-fx') === 'spin' });
    }, 30);
    // 煽りの途中でタップする
    let tapped = false;
    for (let i = 0; i < 260 && !tapped; i++) {
      await sleep(30);
      if (document.querySelector('.fxo[data-show="tease"]')) {
        await sleep(120);
        const btn = root.querySelector('.play__spin');
        const before = ui.currentContext();
        if (btn) btn.click();
        await sleep(60);
        tapNote = ui.currentContext() === before && ui.currentContext().events === spinCtx.events ? '煽りの間のタップは受け付けない' : '';
        if (!tapNote) err('煽りの間のタップで次へ進んだ');
        tapped = true;
      }
    }
    await sleep(ev.status === 'enter' ? 5200 : 6500);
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

  // 結果の文字：結果の演出（data-show が end / continue / enter の step=on）が出るまで、画面の文字に出ない
  const RESULT = { end: /ドパゾーン終了/, continue: /ドパ継続!!/, enter: /ドパゾーン突入/ };
  const re = RESULT[ev.status];
  let firstReveal = null;
  log.forEach((r) => {
    const revealShown = r.fxo.some((x) => x.indexOf(ev.status + '/on') === 0 || x.indexOf(ev.status + '/out') === 0);
    if (revealShown && firstReveal === null) firstReveal = r.t;
    if (firstReveal === null && re.test(r.body)) err(`結果の演出より先に「${ev.status}」の文字が画面に出た（${r.t}ms。fx=${r.fx} fxo=${r.fxo.join(',')}）`);
  });
  if (firstReveal === null) err('結果の演出が最後まで出なかった（' + ev.status + '）');
  // 札：結果の前は、スピンした年の札のまま。継続は新しい年（years）の札を、結果の前に出さない
  log.forEach((r) => {
    if (firstReveal !== null && r.t >= firstReveal) return;
    if (ev.status === 'continue' && new RegExp('ドパゾーン\\s*' + ev.years + '年目').test(r.flags)) err(`継続の新しい年の札「${ev.years}年目」が結果の前に出た（${r.t}ms：${r.flags}）`);
    if (ev.status === 'enter' && /ドパゾーン/.test(r.flags)) err(`突入の札が結果の前に出た（${r.t}ms：${r.flags}）`);
    if (ev.status === 'end' && r.t > 400 && r.fx !== null && !/ドパゾーン\s*\d年目/.test(r.flags)) err(`終了の年の札がスピンの間に消えた（${r.t}ms：${r.flags}）`);
  });
  // 煽りが出た見本：煽りの間は新しい年の見た目にならず、結果の瞬間に変わる
  const teased = log.some((r) => r.fxo.some((x) => x.indexOf('tease/') === 0));
  const shouldTease = ui.playFx.zoneTease(ev, ui.playFx.spinYears(spinEv, ev, c.state) || 1);
  if (teased && !shouldTease) err('煽らない年に煽りが出た');
  return bad.length ? { ok: false, bad, samples: log.length } : { ok: true, status: ev.status, teased, firstReveal, tap: tapNote, samples: log.length };
})()
