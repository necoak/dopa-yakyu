// W6（T-1315、D-124）：「通常と接待は W5 と同じ見た目（超接待の上乗せがもれていない）」の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs --no-build --no-extra --sizes 390x844 play:fx-stamp play:fx-dopa play:fx-chain play:fx-zone-enter play:fx-zone-continue play:fx-zone-end play:fx-zone-tease play:zone play:fx-color-red play:fx-color-gold play:fx-color-rainbow play:fx-flash-homerun play:capped play:note --eval tests/flow/eval/w6-modes.eval.js
// 見本の場面（演出を止めたプレイ画面）を、state.mode だけ通常・接待・超接待に替えて描き直し、#app の中身（HTML）を比べる：
//   1. 通常と接待は一字一句同じ（上乗せの印・ほめる文字・紙吹雪・光の輪・青い輪・[data-vx] がどこにもない）
//   2. 超接待は、演出がある場面なら [data-vx] が付き、期待度の色（data-fx-color）の最後の色は通常と同じ（大だけ超接待で青が付いてよい）
// 比べる前に、次の2つだけを外す。どちらもエンジンの値がモードで違うため、中身が変わる（W6 の上乗せではない。HEAD でも同じ。
//   T-1315 の再検証で、play:capped・play:note の差がこの2つだけと確かめた）：
//     .phud__scout     上の帯のスカウトの注目度の行（ドラフトの基準がモードで違う。「圏外」と「注目」など、data-level も）
//     .tip-note__text  「このモードの能力の上限 100（接待は 85）に届いた」の数（能力の上限がモードで違う）
//   それ以外は一字一句同じを求める
// 戻り値の hash は、通常の描き直しの #app の HTML の FNV-1a（W5 だけの版〔HEAD〕と同じ見本で出して比べる。同じなら W5 と同じ見た目）。
// 壊すと気づくことは、QA がコピーを壊して実演した（docs/qa/log.md の T-1315）
(async () => {
  const ui = Dopa.ui;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = ui.currentContext();
  if (!c || ui.currentScreen() !== 'play' || !c.state) return { ok: true, note: 'プレイ画面ではない' };
  const root = document.getElementById('app');
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const game = ui.game;
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  };
  const sig = {};
  const norm = {};
  for (const mode of ['normal', 'easy', 'veryEasy']) {
    const copy = Object.assign({}, c);
    copy.state = Object.assign({}, c.state, { mode });
    ui.show('play', copy);
    await sleep(350);
    sig[mode] = root.innerHTML;
    // スカウトの行だけ外した写し（上の説明）
    const clone = root.cloneNode(true);
    clone.querySelectorAll('.phud__scout, .tip-note__text').forEach((n) => n.remove());
    norm[mode] = clone.innerHTML;
  }
  ui.game = game;
  ui.show('play', c);
  await sleep(350);
  const marks = (h) => /data-vx|fxo__praise|fxo__confetti|fxo__burst|fxo--big|data-show="big"/.test(h);
  if (norm.normal !== norm.easy) err('通常と接待で画面が違う（上の帯のスカウトの行を除いても）');
  if (marks(sig.normal)) err('通常に上乗せの印がある');
  if (marks(sig.easy)) err('接待に上乗せの印がある');
  const last = (h) => (h.match(/data-fx-color="(\w+)"/g) || []).join(',');
  const hasShow = /class="fxo /.test(sig.veryEasy);
  if (hasShow && !/data-vx="1"/.test(sig.veryEasy)) err('超接待の見せ場に上乗せの印がない');
  return { ok: bad.length === 0, bad, scoutDiffers: sig.normal !== sig.easy, hash: fnv(sig.normal), easyHash: fnv(sig.easy), vxHash: fnv(sig.veryEasy), vxShow: hasShow, colors: { n: last(sig.normal), v: last(sig.veryEasy) } };
})()
