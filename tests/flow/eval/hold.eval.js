// 長押しの早送り（T-404、src/ui/hold.js）の、実際の時間（350ms）での通し確認。shot.mjs の --eval で動かす。
// 動きを減らさない設定（--motion normal）で動かす（reduce では演出が 0.15 倍で、350ms の間に終わってしまう）。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/hold.eval.js
//   node tools/shot.mjs tournament:champion create:genius draft:drafted regular:win school:growth --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/hold.eval.js
// 見本のページ（?screen=X&preset=名前）では、その画面の演出（ui.beats）で試す。見本でないページ（title）では、本物のゲームを
// プレイ画面まで進め、スピンのリール（ui.playFx）で試す。
//
// pointer イベントは作りもの（dispatchEvent。isTrusted でない）。ブラウザは本物の操作で pointerup のあとに click を出すので、
// pointerup のあとに target.click() を呼んで同じ並びにする。確かめること：
//   1. 短押し（100ms で離す）：早送りしない・印を出さない。続く click は捨てない（画面に届く）。
//   2. 長押し（350ms を実際に待つ）：早送りして印（.hold-ff）が出る。ui.screenBusy が残らない。離したあとの click で次へ進まず（捨てる）、
//      印が消える。400ms 以上あけた次のタップは今までどおり届く。
//   3. 指を動かす（10px を超える）：早送りしない・印を出さない。離しても何も起きない。小さな動き（5px）なら長押しのまま。
//   4. スクロール・pointercancel・右クリック・2本目の指：長押しにしない。
//   5. 演出がないとき：長押しは何もしない（印を出さず、続く click を捨てない）。
//   6. 画面を離れると、押している途中でも早送りの印・時計が残らない。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const err = (m) => { if (bad.length < 60) bad.push(m); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOLD = ui.hold.HOLD;
  const sleepHold = () => sleep(HOLD.ms + 100);
  const params = new URLSearchParams(location.search);
  const presetPage = !!params.get('preset');

  function pe(target, type, o) {
    o = o || {};
    const r = target.getBoundingClientRect();
    const init = {
      bubbles: true, cancelable: true, pointerId: o.id || 7, isPrimary: o.primary !== false, button: o.button || 0,
      pointerType: 'touch', clientX: r.left + r.width / 2 + (o.dx || 0), clientY: r.top + r.height / 2 + (o.dy || 0),
    };
    target.dispatchEvent(new PointerEvent(type, init));
  }
  const badge = () => !!$('.hold-ff');
  const running = () => ui.playFx.running() || ui.beats.running();
  const stamp = () => ({ game: ui.game, state: ui.game && ui.game.state, screen: ui.currentScreen() });
  const moved = (a) => ui.game !== a.game || (ui.game && ui.game.state !== a.state) || ui.currentScreen() !== a.screen;
  const log = [];
  // 光・振動・音は長押しの早送りで出さない（出すのは tap の climax だけ）
  const wrapped = [];
  const wrap = (obj, name, label) => {
    const orig = obj[name];
    obj[name] = function () { log.push(label); return orig.apply(this, arguments); };
    wrapped.push(() => { obj[name] = orig; });
  };
  wrap(ui.fx, 'celebrate', 'celebrate');
  wrap(ui.fx, 'flash', 'flash');
  wrap(ui.fx, 'vibrate', 'vibrate');

  // 演出の始まるところまで用意する。戻り値は、押す先（主ボタン）と、押したあとのタップを受ける要素
  let begin; // () => target
  let kindName;
  if (presetPage) {
    const screen = params.get('screen');
    kindName = screen + ':' + params.get('preset');
    const game0 = ui.game;
    begin = () => {
      ui.game = game0; // 前の試しで次へ進んでいても、見本の場面に戻す
      ui.show(screen, ui.context());
      if (!ui.beats.running()) { err(kindName + ' 見本の演出が始まらない'); return null; }
      return $('[data-primary]', app());
    };
  } else {
    kindName = 'play';
    ui.params = Object.assign({}, ui.params, { seed: 777 });
    ui.startNewGame(777);
    let guard = 0;
    while (ui.currentScreen() !== 'play' && guard++ < 40) {
      const screen = ui.currentScreen();
      const st = ui.game.state;
      if (ui.beats.running()) ui.beats.skip();
      if (screen === 'mode') { ui.act({ type: 'chooseMode', mode: 'normal' }); continue; }
      if (screen === 'create' && st.phase === 'create') {
        const input = $('#create-name'); input.value = 'hold'; input.dispatchEvent(new Event('input'));
        const pos = $$('[data-position]', app()); if (pos.length) pos[0].click();
      } else if (screen === 'teammates') { const t = $('[data-player]', app()); if (t) t.click(); }
      else if (screen === 'school') { const o = $$('[data-offer]', app()); if (o[0]) o[0].click(); }
      const prim = $('[data-primary]', app());
      if (!prim || prim.disabled) break;
      prim.click();
    }
    if (ui.currentScreen() !== 'play') return { ok: false, text: 'プレイ画面まで進めない: ' + ui.currentScreen() };
    // 最初のスピンを回して、リールの演出を始める。終わったら同じ年の次のスピンへ（演出が終わると次のスピンの盤面になる）
    begin = () => {
      let spin = null;
      for (let g = 0; g < 40 && !spin; g++) {
        if (ui.playFx.running()) ui.playFx.skip();
        if (ui.beats.running()) ui.beats.skip();
        spin = ui.currentScreen() === 'play' ? $('.play__board[data-action="spin"]', app()) : null;
        if (spin || ui.currentScreen() === 'result') break;
        // 年の終わり・次の画面は進める（この試しの対象は、スピンのリール）
        const screen = ui.currentScreen();
        if (screen === 'school') { const o = $$('[data-offer]', app()); if (o[0]) o[0].click(); }
        else if (screen === 'teammates') { const t = $('[data-player]', app()); if (t) t.click(); }
        const prim = $('[data-primary]', app());
        if (!prim || prim.disabled) break;
        prim.click();
      }
      if (!spin) { err('スピンの盤面がない（これ以上回せない）: ' + ui.currentScreen()); return null; }
      spin.click();
      if (!ui.playFx.running()) { err('スピンしても演出が動かない'); return null; }
      return $('.play__board', app());
    };
  }

  async function settle() {
    // 次の試しの前に、押している状態と印をなくす
    const t = $('.screen', app()) || document.body;
    pe(t, 'pointerup'); pe(t, 'pointercancel');
    await sleep(HOLD.swallowMs + 50);
  }

  try {
    if (reduced) err('動きを減らす設定では試せない（--motion normal で動かす）');
    // 値の範囲（長すぎると早送りに気づけず、短すぎると普通のタップを取り違える。離したあとの click を捨てる間が長いと次のタップを食う）
    if (HOLD.ms < 250 || HOLD.ms > 500) err('長押しの時間 ' + HOLD.ms + 'ms が 250〜500ms の外');
    if (HOLD.slop < 6 || HOLD.slop > 20) err('動いてよい距離 ' + HOLD.slop + 'px が 6〜20px の外');
    if (HOLD.swallowMs < 150 || HOLD.swallowMs > 600) err('離したあとの click を捨てる間 ' + HOLD.swallowMs + 'ms が 150〜600ms の外');
    const prefix = kindName + ' ';

    // 1. 短押し：早送りしない。続く click は捨てない
    {
      const a = stamp(); log.length = 0;
      const t = begin();
      if (t) {
        const a2 = stamp();
        pe(t, 'pointerdown'); await sleep(100); pe(t, 'pointerup');
        if (!running()) err(prefix + '短押しで早送りした');
        if (badge()) err(prefix + '短押しで印が出た');
        let got = 0; const count = () => { got++; };
        window.addEventListener('click', count, true);
        const before = running();
        t.click();
        window.removeEventListener('click', count, true);
        if (!got) err(prefix + '短押しの click を捨てた');
        void before; void a; void a2;
      }
      await settle();
      if (ui.beats.running()) ui.beats.skip();
      if (ui.playFx.running()) ui.playFx.skip();
    }

    // 基準：長押しなしで演出を早送りしてから主ボタンを押したとき、次へ進む画面か（段階のまとめは同じ画面で次の表示へ変わるだけのことがある）
    let baselineMoves = true;
    if (presetPage) {
      const t0 = begin();
      if (t0) { ui.beats.skip(); const b0 = stamp(); t0.click(); baselineMoves = moved(b0); }
      await settle();
    }

    // 2. 長押し（実際に 350ms 待つ）：早送り・印・次へ進まない。400ms あけたタップは届く
    for (let rep = 0; rep < 3; rep++) {
      log.length = 0;
      const t = begin();
      if (!t) break;
      const a = stamp();
      pe(t, 'pointerdown');
      await sleep(HOLD.ms - 120);
      if (!running()) err(prefix + '長押しの途中（' + (HOLD.ms - 120) + 'ms）で早送りした');
      if (badge()) err(prefix + '長押しの途中で印が出た');
      await sleep(240);
      if (running()) err(prefix + '長押し（' + HOLD.ms + 'ms）で早送りしない');
      if (!badge()) err(prefix + '長押しで印が出ない');
      if (ui.screenBusy) err(prefix + '長押しのあと ui.screenBusy が残る');
      if (moved(a)) err(prefix + '長押しの途中で次へ進んだ');
      const extra = log.slice();
      // ui.beats.skip() は光・振動・音を出さない（beats.js の約束）。スピンのリールの早送り（ui.playFx.skip）は、止まった瞬間の光を出す（T-402）
      if (presetPage && extra.length) err(prefix + '長押しの早送りで光・振動が出た: ' + extra.join(','));
      pe(t, 'pointerup');
      t.click(); // ブラウザが出す click
      if (moved(a)) err(prefix + '長押しを離したときの click で次へ進んだ');
      if (badge()) err(prefix + '離しても印が残る');
      if (ui.hold.active()) err(prefix + '離しても active のまま');
      // 400ms 以上あけたタップは届く（演出が終わっているので、主ボタン・盤面の通常の動作になる）
      await sleep(HOLD.swallowMs + 60);
      const section = $('.screen', app());
      const btn = presetPage ? $('[data-primary]', section) : $('.play__board[data-action="spin"]', app()) || $('[data-primary]', section);
      if (!btn) err(prefix + '次のタップの先がない');
      else {
        const b = stamp();
        btn.click();
        if (!moved(b) && presetPage && baselineMoves) err(prefix + "400ms あけたタップが捨てられた（次へ進まない）");
      }
      await settle();
      if (!presetPage) break; // play は進んでしまうので1回だけ
      // 見本は、次へ進んだあとの状態を戻す
      await sleep(10);
    }

    // 3. 指を動かす：長押しにしない
    {
      log.length = 0;
      const t = begin();
      if (t) {
        const a = stamp();
        pe(t, 'pointerdown');
        await sleep(60);
        pe(t, 'pointermove', { dx: HOLD.slop + 6 });
        await sleepHold();
        if (!running()) err(prefix + '指を動かしたのに早送りした');
        if (badge()) err(prefix + '指を動かしたのに印が出た');
        pe(t, 'pointerup', { dx: HOLD.slop + 6 });
        if (moved(a)) err(prefix + '指を動かして離したら進んだ（pointerup だけでは進まないはず）');
        await settle();
        if (ui.beats.running()) ui.beats.skip();
        if (ui.playFx.running()) ui.playFx.skip();
      }
      // 小さな動き（5px）なら長押しのまま
      const t2 = begin();
      if (t2) {
        pe(t2, 'pointerdown');
        await sleep(60);
        pe(t2, 'pointermove', { dx: 5, dy: 4 });
        await sleepHold();
        if (running()) err(prefix + '小さな動き（5px）で長押しが取り消された');
        pe(t2, 'pointerup');
        await settle();
      }
    }

    // 4. スクロール・pointercancel・右クリック・2本目の指
    {
      const cases = [
        ['スクロール', (t) => { pe(t, 'pointerdown'); window.dispatchEvent(new Event('scroll')); }],
        ['pointercancel', (t) => { pe(t, 'pointerdown'); pe(t, 'pointercancel'); }],
        ['右ボタン', (t) => { pe(t, 'pointerdown', { button: 2 }); }],
        ['2本目の指', (t) => { pe(t, 'pointerdown', { primary: false, id: 9 }); }],
      ];
      for (const [name, act] of cases) {
        const t = begin();
        if (!t) continue;
        act(t);
        await sleepHold();
        if (!running()) err(prefix + name + ' で早送りした');
        if (badge()) err(prefix + name + ' で印が出た');
        await settle();
        if (ui.beats.running()) ui.beats.skip();
        if (ui.playFx.running()) ui.playFx.skip();
      }
    }

    // 5. 演出がないとき：長押しは何もしない。続く click は捨てない
    {
      const t = begin();
      if (t) {
        if (ui.beats.running()) ui.beats.skip();
        if (ui.playFx.running()) ui.playFx.skip();
        await sleep(40);
        const target = presetPage ? $('[data-primary]', app()) : $('.play__board', app());
        const a = stamp();
        pe(target, 'pointerdown');
        await sleepHold();
        if (badge() || ui.hold.active()) err(prefix + '演出のないときの長押しで印が出た');
        pe(target, 'pointerup');
        let got = 0; const count = () => { got++; };
        window.addEventListener('click', count, true);
        target.click();
        window.removeEventListener('click', count, true);
        if (!got) err(prefix + '演出のないときの長押しのあとの click を捨てた');
        void a;
        await settle();
      }
    }

    // 6. 押している途中で画面を離れる：印・時計が残らない
    {
      const t = begin();
      if (t) {
        log.length = 0;
        pe(t, 'pointerdown');
        await sleep(HOLD.ms + 60);
        const was = badge();
        ui.show('title');
        await sleep(100);
        pe(document.body, 'pointerup');
        await sleep(100);
        if (was && badge()) err(prefix + '画面を離れて離したのに印が残る');
        if (ui.beats.running() || ui.playFx.running() || ui.screenBusy) err(prefix + '画面を離れても演出・ui.screenBusy が残る');
      }
    }

    out.push(kindName + '：短押し・長押し(350ms)・指を動かす・スクロール・cancel・右ボタン・2本目の指・演出なし・離れる を試した');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    wrapped.forEach((f) => f());
    document.querySelectorAll('.hold-ff').forEach((n) => n.remove());
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
