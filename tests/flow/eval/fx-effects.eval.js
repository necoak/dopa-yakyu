// 光・振動・効果音・ドパゾーンの目印（T-402）の振る舞いの通し確認。shot.mjs の --eval で動かす。
// 作りものの AudioContext と navigator.vibrate を「ページのスクリプトより前に」差し込んだ HTML（--dist）で動かすこと。
// 差し込む部分は tests/flow/eval/fx-effects.spy.txt（<head> の直後に入れる）。手順：
//   node -e "..."（tests/flow/eval/fx-effects.spy.txt を dist/index.html の <head> の直後に入れて <一時>/index.html に書く）
//   node tools/shot.mjs title --no-build --dist <一時>/index.html --no-presets --sizes 390x844 [--motion normal] --eval tests/flow/eval/fx-effects.eval.js
// 動きを減らす設定（既定）と --motion normal の両方で動かす。
//
// 確かめること：
//   A. ページを開いただけ・プログラムからの操作（isTrusted でない click・pointerup・keydown）では AudioContext を作らない。
//      本物の操作の中（navigator.userActivation が active のときの音のオン）でだけ作る。音を消していれば作らない。
//   B. 本物のボタン操作で多数のプレイを遊び、スピンごとに：
//      光（.fx-flash）は超特大以上のリールがあるスピンだけで出る。ドパ級のあるスピンの一番強い光は grandSlam、
//      ドパ級がなく超特大があるスピンは homeRun だけ。光は同時に1枚まで（置き換え）、タップを止めない。
//      振動は光と同じ回数・同じパターン（ドパ級のほうが強い）。動きを減らす設定では振動しない・光は弱い（data-soft）。
//      超特大以上のないスピンでは超特大・ドパ級の音も光も振動も出ない。
//   C. ドパゾーンの目印：回っている間の .play[data-zone-fx] はスピンした年がゾーン中なら on、そうでなければ off。
//      止まったあとは外れ、.play[data-zone-status] と帯（.zone-banner）が出来事の zone と同じ（突入・継続 N年目・終了）。
//      .app[data-zone] は次の年のゾーンの状態。帯は台の中に収まり、タップを止めない。
//   E. 振動が例外・なし・操作の前のとき、ui.fx.vibrate と celebrate が例外を出さず振動しない（一度操作したあとの状態で確かめる）。
//   D. 音を消す設定：保存は dopadama.v1.sound に 'off' / 'on'。確認用の URL（?screen など）では localStorage に書かない。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const spy = window.__spy;
  if (!spy) return { ok: false, text: '作りものの AudioContext が差し込まれていません（fx-effects.spy.txt を入れた HTML で --dist 指定）' };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ids = Dopa.config.slot.outcomes.map((o) => o.id);
  const from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom);
  const slam = ids.length - 1;
  const rank = (id) => ids.indexOf(id);

  // ---- A. AudioContext を作る場面 ----
  if (spy.ac !== 0) err('A ページを開いて自己テストが動いたあとに AudioContext が ' + spy.ac + ' 個作られている');
  if (ui.sound.ready()) err('A ページを開いただけで ui.sound.ready()');
  spy.act.isActive = false;
  ['pointerup', 'touchend', 'click', 'keydown'].forEach((t) => {
    document.dispatchEvent(new Event(t, { bubbles: true }));
    document.body.dispatchEvent(new Event(t, { bubbles: true }));
  });
  document.body.click();
  if (spy.ac !== 0 || ui.sound.ready()) err('A 本物でない操作（click・pointerup・touchend・keydown）で AudioContext が作られた ' + spy.ac);
  // 画面のボタンを押す（プログラムからの click）でも作らない
  ui.show('title');
  const startBtn = $('[data-action="start"]', app());
  if (startBtn) startBtn.click();
  if (spy.ac !== 0) err('A はじめるをプログラムから押して AudioContext が作られた');
  ui.show('title');
  // 音を消した状態で操作の中のつもり（isActive）でも、作らない・鳴らさない
  const wasMuted = ui.sound.muted();
  ui.sound.setMuted(true, null);
  spy.act.isActive = true;
  ui.sound.setMuted(true, null);
  if (spy.ac !== 0 || ui.sound.unlock() !== false || ui.sound.play('homeRun') !== false) err('A 音を消しているのに AudioContext を作る・鳴らす');
  // 音を戻す操作（isActive）の中だけで作り、短く鳴らす
  ui.sound.setMuted(false, null);
  if (spy.ac !== 1) err('A 音を戻す操作の中で AudioContext が作られない（' + spy.ac + '個）');
  const oscAfterToggle = spy.osc;
  if (oscAfterToggle < 1) err('A 音を戻したときに鳴らない');
  spy.act.isActive = false;
  ui.sound.setMuted(wasMuted, null);
  ui.sound.setMuted(false, null);
  out.push('A：ページを開く・本物でない操作では AudioContext 0個、音を消していれば操作の中でも作らない、音を戻す操作の中で1個');

  // ---- D（先に）：保存 ----
  {
    const origSet = Storage.prototype.setItem;
    const origGet = Storage.prototype.getItem;
    const writes = [];
    const reads = [];
    Storage.prototype.setItem = function (k, v) { writes.push(k + '=' + v); return origSet.call(this, k, v); };
    Storage.prototype.getItem = function (k) { reads.push(k); return origGet.call(this, k); };
    try {
      // 確認用の URL（このページは ?screen=title&selftest）：書かない・読まない
      const before = location.search;
      ui.sound.setMuted(true);
      ui.sound.setMuted(false);
      const btn = $('[data-action="sound"]', app()) || ui.sound.toggleButton();
      btn.click();
      btn.click();
      if (writes.length || reads.some((k) => /sound/.test(k))) err('D 確認用の URL（' + before + '）で音の設定が localStorage に触った ' + writes.concat(reads).join(','));
      // ふつうに開いたとき（クエリなし）：本物のキーに 'off' / 'on'
      history.replaceState(null, '', location.pathname);
      const key = Dopa.config.save.storageKey + '.sound';
      origSet.call(localStorage, key, 'on');
      ui.sound.setMuted(true);
      if (localStorage.getItem(key) !== 'off') err('D 音を消しても ' + key + ' が off にならない：' + localStorage.getItem(key));
      if (ui.readPref('sound') !== 'off') err('D readPref が off を返さない');
      ui.sound.setMuted(false);
      if (localStorage.getItem(key) !== 'on') err('D 音を戻しても ' + key + ' が on にならない');
      // 書けない・読めない localStorage でも例外を出さない
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      Storage.prototype.getItem = function () { throw new Error('denied'); };
      let threw = false;
      try { ui.sound.setMuted(true); ui.readPref('sound'); ui.sound.setMuted(false); } catch (e) { threw = true; }
      if (threw) err('D localStorage が例外のとき音の設定で例外');
      // 選手の保存のキーには触れない
      localStorage.removeItem(key);
      history.replaceState(null, '', before);
    } finally {
      Storage.prototype.setItem = origSet;
      Storage.prototype.getItem = origGet;
      try { localStorage.removeItem(Dopa.config.save.storageKey + '.sound'); } catch (e) { /* なし */ }
    }
    out.push('D：確認用の URL では localStorage に触らない。ふつうに開いたときは dopadama.v1.sound に off / on。例外でも壊れない');
  }

  // ---- E. 振動が使えない・例外のとき（一度操作したあとの状態で。自己テストは操作前の状態で動くので、ここの経路は通らない） ----
  {
    const spyVibrate = navigator.vibrate;
    const set = (v) => Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: v });
    spy.act.hasBeenActive = true;
    try {
      let r;
      const call = () => { try { r = ui.fx.vibrate('grandSlam'); } catch (e) { r = '例外'; } return r; };
      set(function () { throw new Error('fail'); });
      if (call() !== false) err('E 振動が例外のとき ui.fx.vibrate が ' + r + '（false のはず）');
      let c;
      try { c = ui.fx.celebrate('grandSlam'); } catch (e) { c = null; err('E 振動が例外のとき celebrate が例外 ' + e.message); }
      ui.fx.clear(true);
      set(undefined);
      if (call() !== false) err('E navigator.vibrate がないとき ' + r);
      set(function () { return false; });
      if (call() !== false) err('E navigator.vibrate が false を返したとき ' + r);
      set(spyVibrate);
      spy.vib.length = 0;
      const ok = call();
      if (reduced ? ok !== false || spy.vib.length : ok !== true || spy.vib.length !== 1) err('E 振動できる環境で ' + ok + '、呼び出し ' + spy.vib.length);
      spy.act.hasBeenActive = false;
      spy.vib.length = 0;
      if (call() !== false || spy.vib.length) err('E 一度も操作していないのに振動した');
    } finally {
      set(spyVibrate);
      spy.act.hasBeenActive = false;
      spy.vib.length = 0;
    }
    out.push('E：振動が例外・なし・false・操作前でも例外を出さず振動しない');
  }

  // ---- B・C. 本物の操作で遊ぶ ----
  ui.sound.unlock(); // 操作の中のつもり（AudioContext を作る）。以降 ui.sound.play が鳴らせる
  const log = { sounds: [], flashes: [], maxFlashes: 0 };
  const origPlay = ui.sound.play;
  ui.sound.play = function (name, opts) { const r = origPlay.apply(this, arguments); log.sounds.push(name + (r ? '' : '!')); return r; };
  const onRecs = (recs) => {
    recs.forEach((r) => r.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('fx-flash')) log.flashes.push(n.getAttribute('data-fx-flash') + (n.hasAttribute('data-soft') ? ':soft' : '')); }));
    log.maxFlashes = Math.max(log.maxFlashes, $$('.fx-flash').length);
  };
  const mo = new MutationObserver(onRecs);
  mo.observe(document.body, { childList: true });
  // 前の画面（T-403 の演出のある画面の早送りの光など）で足された .fx-flash の記録は、await のない続けざまの操作のあいだ配られず
  // 溜まり、次のスピンの数え直しのあとに届く。数え直しの前に配って捨てる
  const resetLog = () => { onRecs(mo.takeRecords()); log.sounds.length = 0; log.flashes.length = 0; spy.vib.length = 0; };

  const stat = { spins: 0, big: 0, slam: 0, timed: 0, flashes: 0, vib: 0, zone: { enter: 0, continue: 0, end: 0 }, bannerShots: [] };
  const press = (sel) => { const n = $(sel, app()); if (!n || n.disabled) return false; n.click(); return true; };
  spy.act.hasBeenActive = true;

  async function checkSpin(tag, realTime) {
    const section = $('.play', app());
    const reels = $$('.reel[data-reel]', section).sort((a, b) => a.dataset.reel - b.dataset.reel);
    const outcomes = reels.map((n) => n.dataset.outcome);
    const c = ui.currentContext();
    const spinEv = (c.events || []).find((e) => e.type === 'spin');
    const zoneEv = ui.playFx.zoneEvent(c.events);
    stat.spins++;
    const bigs = outcomes.filter((o) => rank(o) >= from);
    const hasSlam = outcomes.some((o) => rank(o) === slam);
    if (bigs.length) stat.big++;
    if (hasSlam) stat.slam++;
    // C-1：回っている間のゾーンの見た目
    const zfx = section.getAttribute('data-zone-fx');
    if (spinEv && zfx !== (spinEv.zone ? 'on' : 'off')) err(tag + ' 回っている間の data-zone-fx=' + zfx + '（スピンした年のゾーン ' + spinEv.zone + '）');
    // 光はまだ出ていない（止まっていない）リールだけの間は出ない：t=0 で、全部止まる前に出た光は、止まったリールのぶんだけ
    if (realTime) {
      stat.timed++;
      await ui.screenBusy;
      await sleep(80);
    } else {
      if (!ui.playFx.skip()) err(tag + ' skip() できない');
      await sleep(40);
    }
    // B：光・振動・音
    const names = log.flashes.map((f) => f.split(':')[0]);
    const soft = log.flashes.every((f) => f.endsWith(':soft'));
    stat.flashes += log.flashes.length;
    stat.vib += spy.vib.length;
    if (!bigs.length) {
      if (log.flashes.length) err(tag + ' 超特大以上がないのに光 ' + log.flashes.join(',') + '（' + outcomes.join('/') + '）');
      if (spy.vib.length) err(tag + ' 超特大以上がないのに振動');
      if (log.sounds.some((s) => /^(homeRun|grandSlam)/.test(s))) err(tag + ' 超特大以上がないのに超特大・ドパ級の音');
    } else {
      if (!log.flashes.length) err(tag + ' 超特大以上があるのに光がない（' + outcomes.join('/') + '）');
      const hasHr = outcomes.some((o) => rank(o) >= from && rank(o) < slam);
      names.forEach((nm) => {
        if (nm !== 'homeRun' && nm !== 'grandSlam') err(tag + ' 超特大・ドパ級でない光 ' + nm);
        if (nm === 'grandSlam' && !hasSlam) err(tag + ' ドパ級がないのにドパ級の光');
        if (nm === 'homeRun' && !hasHr) err(tag + ' 超特大がないのに超特大の光');
      });
      const top = hasSlam ? 'grandSlam' : 'homeRun';
      if (!names.includes(top)) err(tag + ' いちばん強い光が ' + top + ' でない：' + names.join(','));
      if (!log.flashes.every((f) => f.endsWith(':soft') === reduced)) err(tag + ' 弱い光の印が動きを減らす設定と合わない ' + log.flashes.join(','));
      // 音：光の名前と同じ音が鳴る
      names.forEach((nm) => { if (!log.sounds.includes(nm)) err(tag + ' 光 ' + nm + ' の音が鳴らない：' + log.sounds.join(',')); });
      // 振動
      if (reduced) {
        if (spy.vib.length) err(tag + ' 動きを減らす設定なのに振動 ' + JSON.stringify(spy.vib));
      } else {
        if (spy.vib.length !== names.length) err(tag + ' 振動 ' + spy.vib.length + '回、光 ' + names.length + '回');
        names.forEach((nm, i) => { if (JSON.stringify(spy.vib[i]) !== JSON.stringify(ui.fx.BIG[nm].vib)) err(tag + ' 振動のパターンが ' + nm + ' と違う ' + JSON.stringify(spy.vib[i])); });
      }
      // 光はタップを止めない・画面いっぱい・同時に1枚まで
      const f = $('.fx-flash');
      if (f) {
        const cs = getComputedStyle(f);
        if (cs.pointerEvents !== 'none' || cs.position !== 'fixed') err(tag + ' 光が pointer-events:none・fixed でない');
        const top2 = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        if (top2 && top2.closest('.fx-flash')) err(tag + ' 光がタップを受ける');
      }
    }
    if (log.maxFlashes > 1) err(tag + ' 光が同時に ' + log.maxFlashes + ' 枚');
    // C-2：止まったあと
    const sec = $('.play', app());
    if (sec.hasAttribute('data-zone-fx')) err(tag + ' 止まったあとも data-zone-fx');
    const status = sec.getAttribute('data-zone-status');
    const wantStatus = zoneEv ? zoneEv.status : null;
    if (status !== wantStatus) err(tag + ' data-zone-status=' + status + '（出来事 ' + wantStatus + '）');
    const zy = c.state.career.zoneYears;
    const dz = app().getAttribute('data-zone');
    if ((dz === '1') !== zy > 0) err(tag + ' .app[data-zone]=' + dz + '（zoneYears ' + zy + '）');
    if (sec.hasAttribute('data-zone-years') !== zy > 0) err(tag + ' data-zone-years と zoneYears が合わない');
    const banner = $('.zone-banner', sec);
    if (zoneEv) {
      stat.zone[zoneEv.status]++;
      await sleep(120);
      const b = $('.zone-banner', app());
      if (!b) err(tag + ' ゾーン ' + zoneEv.status + ' なのに帯がない');
      else {
        if (b.getAttribute('data-zone-banner') !== zoneEv.status) err(tag + ' 帯の状態 ' + b.getAttribute('data-zone-banner'));
        const txt = b.textContent;
        if (zoneEv.status === 'enter' && !/突入/.test(txt)) err(tag + ' 突入の帯の文字 ' + txt);
        if (zoneEv.status === 'continue' && !(txt.indexOf(zoneEv.years + '年目') >= 0 && zoneEv.years === zy)) err(tag + ' 継続の帯の文字 ' + txt + '（years ' + zoneEv.years + '、zoneYears ' + zy + '）');
        if (zoneEv.status === 'end' && (!/終了/.test(txt) || zy !== 0)) err(tag + ' 終了の帯の文字 ' + txt + '（zoneYears ' + zy + '）');
        if (zoneEv.status === 'enter' && zy !== 1) err(tag + ' 突入なのに zoneYears ' + zy);
        const mr = $('.play__machine', sec).getBoundingClientRect();
        const br = b.getBoundingClientRect();
        // 動きの最中（拡大中）は台からはみ出して見えうるが、層が台で切る。ここでは層が台とほぼ同じ大きさ（枠の分の差だけ）かを見る
        const lr = b.parentNode.getBoundingClientRect();
        if (Math.abs(lr.width - mr.width) > 8 || Math.abs(lr.height - mr.height) > 8) err(tag + ' 帯の層が台と同じ大きさでない（層 ' + Math.round(lr.width) + 'x' + Math.round(lr.height) + '、台 ' + Math.round(mr.width) + 'x' + Math.round(mr.height) + '）');
        if (getComputedStyle(b.parentNode).pointerEvents !== 'none' || getComputedStyle(b).pointerEvents !== 'none') err(tag + ' 帯がタップを止める');
        const st0 = ui.game.state;
        // タップが帯の下に届く（演出は終わっている）
        const el0 = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        if (el0 && el0.closest('.zone-banner')) err(tag + ' 帯がタップを受ける');
        if (stat.bannerShots.length < 6) stat.bannerShots.push(zoneEv.status + '「' + txt.replace(/\s+/g, '') + '」 幅' + Math.round(br.width) + '/台' + Math.round(mr.width));
        void st0;
      }
    } else if (banner) err(tag + ' ゾーンの出来事がないのに帯 ' + banner.textContent);
    // 帯と光が引くのを待たずに次へ進む（タップできる）。進める前に光をすべて消し、次のスピンの数え直しを楽にする
    ui.fx.clear(true);
    $$('.zone-banner-layer', app()).forEach((n) => n.remove());
    resetLog();
  }

  async function playGame(g, budget) {
    ui.params = Object.assign({}, ui.params, { seed: 4000 + g * 53 });
    ui.show('title');
    if (!press('[data-action="start"]')) return err('g' + g + ' はじめるが押せない');
    let clicks = 0;
    let n = 0;
    while (ui.currentScreen() !== 'result' && clicks < 400) {
      const screen = ui.currentScreen();
      if (screen === 'create' && ui.game.state.phase === 'create') {
        const input = $('#create-name');
        input.value = 'e' + g;
        input.dispatchEvent(new Event('input'));
        const pos = $$('[data-position]', app());
        if (pos.length) pos[g % pos.length].click();
      } else if (screen === 'teammates') press('[data-player]');
      else if (screen === 'school') {
        const offers = $$('[data-offer]', app());
        if (offers.length) offers[g % offers.length].click();
      }
      const spinBtn = screen === 'play' && $('.play__board[data-action="spin"]', app());
      if (spinBtn) {
        resetLog();
        spinBtn.click();
        if (ui.currentScreen() === 'play' && $('.play[data-fx]', app())) {
          const outs = $$('.reel[data-reel]', app()).map((x) => x.dataset.outcome);
          const big = outs.some((o) => rank(o) >= from);
          const zoneNow = !!(ui.currentContext().events || []).some((e) => e.type === 'zone');
          // 超特大以上・ゾーンの出入りは実時間で（予算の範囲）。ほかは早送り
          const real = budget.n > 0 && (big || zoneNow || n % 9 === 0);
          if (real) budget.n--;
          await checkSpin('g' + g + 's' + n, real);
        }
        n++;
        clicks++;
        continue;
      }
      if (!press('[data-primary]')) return err('g' + g + ' ' + screen + ' で主ボタンが押せない');
      clicks++;
      const notice = $('.notice', app());
      if (notice) return err('g' + g + ' ' + ui.currentScreen() + ' でエラー表示 ' + notice.textContent);
    }
  }

  try {
    const budget = { n: reduced ? 70 : 28 };
    const games = reduced ? 30 : 22;
    for (let g = 0; g < games; g++) await playGame(g, budget);
    out.push(
      'B・C：本物の操作で' + games + 'プレイ・' + stat.spins + 'スピン（実時間 ' + stat.timed + '、超特大以上を含む ' + stat.big + '、ドパ級を含む ' + stat.slam + '）、光 ' + stat.flashes + '回、振動 ' + stat.vib + '回、ゾーンの帯 ' + JSON.stringify(stat.zone) + '、AudioContext ' + spy.ac + '個、鳴らした部品 ' + spy.osc
    );
    out.push('帯：' + stat.bannerShots.join(' ／ '));
    if (stat.big < 6) err('超特大以上を含むスピンが少ない（' + stat.big + '）');
    if (stat.slam < 1) err('ドパ級を含むスピンがない');
    if (!reduced && stat.vib < 1) err('振動が1回もない');
    if (stat.zone.enter < 1 || stat.zone.end < 1) err('ゾーンの突入と終了を両方は見られなかった ' + JSON.stringify(stat.zone));
    if (spy.ac !== 1) err('遊んでいる間に AudioContext が ' + spy.ac + ' 個');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    ui.sound.play = origPlay;
    mo.disconnect();
    ui.fx.clear(true);
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
