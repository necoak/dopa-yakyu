// プレイ画面のリールの演出（T-401）の振る舞いの通し確認。shot.mjs の --eval で動かす。動きを減らさない設定で動かすこと：
//   node tools/shot.mjs title --no-presets --sizes 390x844 --motion normal --eval tests/flow/eval/fx.eval.js
// 本物の操作（ボタンを押す）で多数のプレイを進め、スピンのたびに次を確かめる（演出は実時間で動く。早送りで進める）。
//   A. スピンの直後（t=0）：全リールが回っている。役・伸び・印・タグ・出来事が見えない（visibility と、リールの見た目が役によらず同じ）。
//      台の色が役で変わらない。演出中のタップは通らない。ui.screenBusy が立つ。
//   B. 早送り（skip）：全部止まり、すぐタップできる。止まった画面は、演出なしで描いた画面と同じ（印・数字が同じ）。
//   C. 実時間：リールが左上から順に止まり、時刻表（ui.playFx.timeline）の時刻とずれが小さい。終わると ui.screenBusy が解ける。
//   D. 中断：途中でほかの画面へ行くと演出が残らない（タイマーが回り続けない）。描き直しても二重に動かない。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return { ok: false, text: '動きを減らす設定になっています。--motion normal で動かしてください' };
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const cs = (n) => getComputedStyle(n);
  const reelSig = (n) => { const c = cs(n); return [c.borderTopColor, c.backgroundImage, c.backgroundColor, c.boxShadow, c.color, c.animationName].join('|'); };
  const machineSig = (n) => { const c = cs(n); return [c.borderTopColor, c.backgroundImage, c.boxShadow].join('|'); };
  const HIDE = '.reel__icon, .reel__face, .reel__gain, .reel__talent, .reel__mark, .reel__num';
  const strip = (root) => {
    const c = root.cloneNode(true);
    $$('.reel__roll', c).forEach((n) => n.remove());
    // M11（V2）：大会のある年は、結果を読む間を置いて自動で大会へ入るので、その間の主ボタンは「早送り」（data-fx-skip）。
    // 描き直した画面は「大会へ」のボタンのまま。この1つのボタンの文字と印だけは違ってよい（押せることは同じ）
    $$('.play__spin--next', c).forEach((n) => {
      n.removeAttribute('data-fx-skip');
      n.removeAttribute('aria-label');
      const h = n.querySelector('.play__hint-main');
      if (h) h.textContent = '';
    });
    [c].concat($$('*', c)).forEach((n) => ['data-fx', 'data-fx-level', 'data-fx-hold', 'data-fx-frozen'].forEach((a) => n.removeAttribute(a)));
    return c.outerHTML;
  };
  const stat = { spins: 0, kinds: {}, big: 0, zone: 0, machineSigs: new Set(), reelSigs: new Set(), maxLevel: 0, skipped: 0, timed: 0 };
  const timed = [];
  const origRaf = window.requestAnimationFrame;
  let rafCalls = 0;
  window.requestAnimationFrame = function (fn) { rafCalls++; return origRaf.call(window, fn); };

  // 1回の操作（ボタン）。描き直しのあとに押す対象を取り直す
  // ドラフトの選択の画面（D-059）は、演出が終わって400ms は選択を受け付けない。この通しは待たない（ui.choiceGuard.release()）
  const press = (sel) => { const n = $(sel, app()); if (!n || n.disabled) return false; if (ui.choiceGuard) ui.choiceGuard.release(); n.click(); return true; };

  // スピンの直後の検査 A。戻り値は skip の前の情報
  function checkStart(tag) {
    const section = $('.play', app());
    const reels = $$('.reel[data-reel]', section).sort((a, b) => a.dataset.reel - b.dataset.reel);
    if (!section || !reels.length) return err(tag + ' プレイ画面にリールがない');
    stat.spins++;
    stat.kinds[reels.length] = (stat.kinds[reels.length] || 0) + 1;
    if (section.getAttribute('data-fx') !== 'spin') err(tag + ' 直後の data-fx=' + section.getAttribute('data-fx'));
    if (!ui.playFx.running()) err(tag + ' 直後に running でない');
    if (!ui.screenBusy) err(tag + ' 直後に ui.screenBusy がない');
    const outcomes = reels.map((n) => n.dataset.outcome);
    const big = outcomes.some((o) => o === 'homeRun' || o === 'grandSlam');
    if (big) stat.big++;
    if (section.hasAttribute('data-zone-years')) stat.zone++;
    reels.forEach((n, i) => {
      const f = n.getAttribute('data-fx');
      if (f !== 'spin') err(tag + ' リール' + i + ' 直後の data-fx=' + f + '（役 ' + outcomes[i] + '）');
      if (!$('.reel__roll', n)) err(tag + ' リール' + i + ' に回る絵柄がない');
      $$(HIDE, n).forEach((h) => { if (cs(h).visibility !== 'hidden') err(tag + ' リール' + i + '（' + outcomes[i] + '）の ' + h.className + ' が見える'); });
      stat.reelSigs.add(reelSig(n));
    });
    // 役によらずリールの見た目が同じ（役の色・光が出ていない）
    const sigs = new Set(reels.map(reelSig));
    if (sigs.size !== 1) err(tag + ' 回っているリールの見た目が役で違う ' + outcomes.join(','));
    // 台
    const machine = $('.play__machine', section);
    // ゾーンの見た目で回っている台（スピンした年がゾーン中。突入の年は回っている間はゾーンの見た目にしない）は除く
    if (section.getAttribute('data-zone-fx') !== 'on') stat.machineSigs.add(machineSig(machine));
    $$('.pcap__tags, .pcap__mult, .pnews, .pabil .chip--new, .play__hint', section).forEach((n) => {
      if (cs(n).visibility !== 'hidden') err(tag + ' ' + n.className + ' が見える（演出中）');
    });
    $$('.pstat[data-fx="wait"] .pstat__up', section).forEach((n) => { if (cs(n).visibility !== 'hidden') err(tag + ' UP が見える（演出中）'); });
    const rows = $$('.pstat', section);
    if (rows.some((r) => r.getAttribute('data-fx') !== 'wait')) err(tag + ' 回っているのに伸びの行が wait でない');
    // 演出中のタップは通らない
    const st = ui.game.state;
    $('.play__spin', section).click();
    $('.play__spin', section).click();
    if (ui.game.state !== st || ui.currentScreen() !== 'play') err(tag + ' 演出中のタップが通った');
    stat.maxLevel = Math.max(stat.maxLevel, Math.max.apply(null, reels.map((n) => Number(n.getAttribute('data-fx-level') || 0))));
    return { outcomes, big, section };
  }

  // 早送りの検査 B
  function checkSkip(tag) {
    const c = ui.currentContext();
    if (!ui.playFx.skip()) return err(tag + ' skip() が演出を見つけない');
    stat.skipped++;
    const section = $('.play', app());
    if (ui.playFx.running() || ui.screenBusy) err(tag + ' skip() のあと running/ui.screenBusy が残る');
    if (section.getAttribute('data-fx') !== 'end') err(tag + ' skip() のあと data-fx=' + section.getAttribute('data-fx'));
    if ($('.reel__roll', section) || section.hasAttribute('data-fx-hold')) err(tag + ' skip() のあと回る絵柄／溜めが残る');
    $$('.reel[data-reel]', section).forEach((n, i) => { if (n.getAttribute('data-fx') !== 'land') err(tag + ' skip() のあとリール' + i + ' が止まっていない'); $$(HIDE, n).forEach((h) => { if (cs(h).visibility === 'hidden') err(tag + ' skip() のあと ' + h.className + ' が隠れたまま'); }); });
    $$('.pcap__tags, .pcap__mult, .pnews, .play__hint, .pstat__up', section).forEach((n) => { if (cs(n).visibility === 'hidden') err(tag + ' skip() のあと ' + n.className + ' が隠れたまま'); });
    const fxHtml = strip(section);
    // 演出なしで描いた画面と同じか
    const keep = ui.playFx.onResult;
    ui.playFx.onResult = null;
    try { ui.show('play', c); } finally { ui.playFx.onResult = keep; }
    const plain = strip($('.play', app()));
    if (plain !== fxHtml) err(tag + ' 早送りのあとの画面が演出なしと違う');
    // タップが通る（次へ進める）
    return true;
  }

  // 1プレイを本物のボタン操作で進める。スピンごとに検査する。g はゲームの番号
  async function playGame(g, timedCount) {
    ui.params = Object.assign({}, ui.params, { seed: 9000 + g * 37 });
    ui.show('title');
    if (!press('[data-action="start"]')) return err('g' + g + ' はじめるが押せない');
    let clicks = 0;
    let spinsHere = 0;
    while (ui.currentScreen() !== 'result' && clicks < 400) {
      const screen = ui.currentScreen();
      if (screen === 'create' && ui.game.state.phase === 'create') {
        const input = $('#create-name');
        input.value = 'fx' + g;
        input.dispatchEvent(new Event('input'));
        const pos = $$('[data-position]', app());
        if (pos.length) pos[g % pos.length].click();
      } else if (screen === 'teammates') press('[data-player]');
      else if (screen === 'school') {
        const offers = $$('[data-offer]', app());
        if (offers.length) offers[g % offers.length].click();
      }
      const spinBtn = screen === 'play' && $('.play__spin[data-action="spin"]', app());
      if (spinBtn) {
        const tag = 'g' + g + 's' + spinsHere;
        spinsHere++;
        const t0 = performance.now();
        spinBtn.click();
        if (ui.currentScreen() === 'play' && $('.play[data-fx]', app())) {
          const info = checkStart(tag);
          if (info && timedCount.n > 0 && spinsHere % 5 === 1) {
            // 実時間で最後まで待つ（C）。途中でタップしても通らない
            timedCount.n--;
            await measureTimed(tag, info, t0);
          } else checkSkip(tag);
        }
        clicks++;
        continue;
      }
      if (!press('[data-primary]')) return err('g' + g + ' ' + screen + ' で主ボタンが押せない');
      clicks++;
      const notice = $('.notice', app());
      if (notice) return err('g' + g + ' ' + ui.currentScreen() + ' でエラー表示 ' + notice.textContent);
    }
    if (ui.currentScreen() !== 'result') err('g' + g + ' 結果カードまで進めない');
  }

  // C：実時間で止まる順と時刻
  async function measureTimed(tag, info, t0) {
    const section = $('.play', app());
    const reels = $$('.reel[data-reel]', section).sort((a, b) => a.dataset.reel - b.dataset.reel);
    const tl = ui.playFx.timeline(info.outcomes, 'normal');
    const land = {};
    const obs = new MutationObserver((recs) => {
      const now = performance.now() - t0;
      recs.forEach((r) => {
        const n = r.target;
        if (n.dataset && n.dataset.reel !== undefined && n.getAttribute('data-fx') === 'land' && land[n.dataset.reel] === undefined) land[n.dataset.reel] = now;
      });
    });
    obs.observe(section, { attributes: true, attributeFilter: ['data-fx'], subtree: true });
    const busy = ui.screenBusy;
    let doneAt = null;
    busy.then(() => { doneAt = performance.now() - t0; });
    // 途中（最初のリールが止まる前）でタップ
    await sleep(Math.min(200, tl.reels[0].stopAt / 2));
    const st = ui.game.state;
    $('.play__spin', section).click();
    if (ui.game.state !== st) err(tag + ' 実時間の途中のタップが通った');
    await busy;
    await sleep(60);
    obs.disconnect();
    stat.timed++;
    let prev = -1;
    reels.forEach((n, i) => {
      const a = land[i];
      const want = tl.reels[i].stopAt;
      if (a === undefined) return err(tag + ' リール' + i + ' が止まった印を観測できない');
      if (a < prev) err(tag + ' リール' + i + ' が前のリールより先に止まった');
      prev = a;
      if (Math.abs(a - want) > 120) err(tag + ' リール' + i + '（' + info.outcomes[i] + '）の止まる時刻 ' + Math.round(a) + 'ms（時刻表 ' + want + 'ms）');
    });
    if (doneAt === null || Math.abs(doneAt - tl.end) > 150) err(tag + ' 終わる時刻 ' + Math.round(doneAt) + 'ms（時刻表 ' + tl.end + 'ms）');
    timed.push(info.outcomes.join('/') + ' 終わり ' + Math.round(doneAt) + 'ms（時刻表 ' + tl.end + '）');
    if ($('.play', app()).getAttribute('data-fx') !== 'end') err(tag + ' 終わったあと data-fx=' + $('.play', app()).getAttribute('data-fx'));
    if (ui.playFx.running() || ui.screenBusy) err(tag + ' 終わったあと running/ui.screenBusy が残る');
  }

  try {
    const timedCount = { n: 6 };
    for (let g = 0; g < 24; g++) await playGame(g, timedCount);
    out.push('本物の操作で24プレイ・' + stat.spins + 'スピン（リール数 ' + JSON.stringify(stat.kinds) + '、超特大以上を含む ' + stat.big + '、ゾーン中 ' + stat.zone + '、溜めの最大段階 ' + stat.maxLevel + '）を検査、早送り ' + stat.skipped + '回、実時間 ' + stat.timed + '回');
    out.push('実時間：' + timed.join(' ／ '));
    if (stat.machineSigs.size !== 1) err('演出中の台の見た目が ' + stat.machineSigs.size + ' 通り（役で変わる）');
    if (stat.reelSigs.size !== 1) err('演出中のリールの見た目が全体で ' + stat.reelSigs.size + ' 通り');
    // D：中断と後片付け。スピンを1回して、演出中にほかの画面へ行く・描き直す
    ui.params = Object.assign({}, ui.params, { seed: 777 });
    ui.show('title');
    press('[data-action="start"]');
    let guard = 0;
    while (!$('.play__spin[data-action="spin"]', app()) && guard++ < 60) {
      const screen = ui.currentScreen();
      if (screen === 'create' && ui.game.state.phase === 'create') { const i = $('#create-name'); i.value = 'd'; i.dispatchEvent(new Event('input')); press('[data-position]'); }
      else if (screen === 'teammates') press('[data-player]');
      else if (screen === 'school') press('[data-offer]');
      if (!press('[data-primary]')) break;
    }
    if (!$('.play__spin[data-action="spin"]', app())) err('D：プレイ画面のスピンに着けない');
    else {
      $('.play__spin[data-action="spin"]', app()).click();
      checkStart('D1');
      const c = ui.currentContext();
      // 描き直しを重ねても1つだけ動く
      ui.show('play', c); ui.show('play', c); ui.show('play', c);
      if (!ui.playFx.running()) err('D 描き直したあと演出が動いていない');
      rafCalls = 0;
      await sleep(100);
      if (rafCalls > 10) err('D 描き直し3回のあと、100msに rAF が ' + rafCalls + '回（二重に動いている）');
      // 演出中にほかの画面へ
      ui.show('title');
      if (ui.playFx.running() || ui.screenBusy) err('D 画面を離れても running/ui.screenBusy が残る');
      rafCalls = 0;
      await sleep(250);
      if (rafCalls !== 0) err('D 画面を離れたあとも rAF が ' + rafCalls + '回動く');
      if ($('.reel__roll', document)) err('D 画面を離れたあとも回る絵柄が残る');
      // 離れたあとで戻って、演出なしの描画でも壊れない
      ui.show('play', Object.assign({}, c, { fresh: false }));
      if (ui.playFx.running() || $('.play[data-fx]', app())) err('D fresh でない描画で演出が動く');
      out.push('中断：描き直し3回でも二重に動かず、離れると演出・rAF・回る絵柄が残らない、fresh でない描画は演出なし、演出がないとき skip() は false');
    }
    // E：skip() を何もないときに呼ぶ
    ui.show('title');
    if (ui.playFx.skip() !== false) err('E 演出がないのに skip() が true');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    window.requestAnimationFrame = origRaf;
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
