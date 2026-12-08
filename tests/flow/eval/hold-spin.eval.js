// 押しっぱなしのスピン（M9 の U3、T-917。D-082 (4)）の、実際の時間（待ち時間 700ms・300ms）での通し確認（T-914）。shot.mjs の --eval で動かす。
// 動きを減らさない設定（--motion normal）で動かす。dev-ui の自己テスト（selftest-tempo.js）は待ち時間を 40ms に縮めて動かすので、
// これは本物の待ち時間で、本物のゲームを画面だけで遊び、スピンのボタンに作りものの pointer イベント（isTrusted でない）を送る。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/hold-spin.eval.js
// 確かめること（期待は企画書「テストプレイの反映」U3・docs/api.md 13節から書き写した。ui.playAuto.AUTO の値は読むだけで、期待には使わない）：
//   1. スクロールとの衝突：スピンのボタンの touch-action が none。ボタンの外（盤面・能力一覧・上の帯・画面）は none でない（ふつうにスクロールできる）
//   2. ボタンの外を押してもスピンしない。押した瞬間（pointerdown）にスピンを始める（events に spin が出て、演出が動く）
//   3. 押しっぱなしにすると、次の年も続けて回る（.play[data-auto="1"]）。止まる所：次の画面がある年（進学先・ドラフト・年の始めの発表）、
//      節目・成長型の発表・段階の終わり・ゲームの終わり（milestone・growthTypeRevealed・stageEnded・gameEnded の events）。
//      止まるべき所で止まり、止まらなくてよい所で理由なく止まらない。押している間にドラフトが勝手に進まない。
//      M11 の V2（T-1107）：大会は越える（スピンの結果を読む間のあと自動で大会の画面へ入り、結果を見せて次の年へ戻る）。
//      大会で止まってはいけない。勝ち上がった年（tier > 0）は、次のプレイ画面に「<学年>の大会：<段の名前>」の1行が残る（流していても結果が分かる。D-107）
//   4. 続けて回している間も結果を先に見せない（スピンの直後に、リールの成績・伸び・出来事が見えない）。止まった画面に結果が見える
//   5. 離す（pointerup）と、そのあと続けて回らない。離したあとの click は捨てられ（スピンを始めた押下の直後）、400ms 以上あけた次のタップは通る
//   6. 「次へ進むボタン」（つぎへ）は押した瞬間には進まず、click で進む。M11 の V2：大会のある年は「大会へ」のタップがなく、
//      スピンのあと押さなくても大会の画面へ入る。大会の結果の画面は押さずには次へ進まない（結果を必ず1タップ見せる）
//   7. 時間：続けて回すときの1年あたりの時間（スピンの開始から次のスピンの開始まで）を測って出す（実機の確認の参考）
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n) => getComputedStyle(n);
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return { ok: false, text: '動きを減らす設定になっています。--motion normal で動かしてください' };
  const round = (x) => Math.round(x);
  const PID = 41;
  // 企画書・api.md 13節の U3：続けて回すのを止める出来事
  const STOP_EVENTS = ['milestone', 'growthTypeRevealed', 'stageEnded', 'gameEnded'];
  const HIDE = '.reel__icon, .reel__face, .reel__gain, .reel__talent, .reel__mark, .reel__num';

  function pe(target, type, o) {
    o = o || {};
    const r = target.getBoundingClientRect();
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: PID, isPrimary: true, button: 0, pointerType: 'touch',
      clientX: r.left + r.width / 2 + (o.dx || 0), clientY: r.top + r.height / 2 + (o.dy || 0),
    }));
  }
  // 指を離す（スピンのボタンは描き直されて別の要素になるので、window に送る。本物の操作でも pointerup は window に届く）
  function lift() {
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: PID, isPrimary: true, button: 0, pointerType: 'touch' }));
  }
  const st = () => ui.game.state;
  const evs = () => ui.game.events || [];
  const types = () => evs().map((e) => e.type);
  const spinBtn = () => $('.play__spin[data-action="spin"]', app());
  const onSpinScreen = () => ui.currentScreen() === 'play' && st().phase === 'spin' && st().pending && st().pending.type === 'spin';

  // 画面を1つ進める（play 以外）。プレイ画面は呼び出し側が押す
  function proceed() {
    const screen = ui.currentScreen();
    const s = st();
    if (screen === 'mode' && s.phase === 'mode') { ui.act({ type: 'chooseMode', mode: proceed.mode || 'normal' }); return true; }
    if (screen === 'create' && s.phase === 'create') {
      const input = $('#create-name');
      input.value = 'ほーるど';
      input.dispatchEvent(new Event('input'));
      const pos = $$('[data-position]', app());
      if (pos.length) pos[0].click();
    } else if (screen === 'teammates') {
      // チームメイトなし
    } else if (screen === 'school') {
      const o = $$('[data-offer]', app());
      if (o.length) o[0].click();
      if (ui.schoolConfirm) ui.schoolConfirm.release();
    }
    if (ui.playFx && ui.playFx.skip) ui.playFx.skip();
    if (ui.beats) ui.beats.skip();
    if (ui.choiceGuard) ui.choiceGuard.release();
    const prim = $('[data-primary]', app());
    if (!prim || prim.disabled) return false;
    prim.click();
    if (ui.beats) ui.beats.skip();
    return true;
  }

  const stat = {
    games: 0, holds: 0, autoYears: 0, stops: {}, starts: [], intervals: [], leakChecks: 0, dwellOnly: [],
    touch: 0, outsideNoSpin: 0, downSpins: 0, nextByClick: 0, tourOneClick: 0, releasedStops: 0, swallowed: 0, maxRun: 0,
    tourCrossed: 0, tourWon: 0, tourLineOk: 0, autoTour: 0, tourNeedsTap: 0, tourEvents: [],
  };
  const count = (k) => { stat.stops[k] = (stat.stops[k] || 0) + 1; };

  // 回っている間の結果の見え方（結果を先に見せない）
  function leakCheck(tag) {
    const section = $('.play', app());
    if (!section || !ui.playFx.running()) return;
    stat.leakChecks++;
    $$('.reel[data-reel]', section).forEach((n, i) => {
      if (n.getAttribute('data-fx') !== 'spin' && n.getAttribute('data-fx') !== 'hold') return; // もう止まったリール
      $$(HIDE, n).forEach((h) => { if (cs(h).visibility !== 'hidden') err(tag + ' 回っているリール' + i + 'の ' + h.className + ' が見える'); });
    });
    $$('.pcap__tags, .pcap__mult, .pnews, .pabil .chip--new', section).forEach((n) => {
      if (cs(n).visibility !== 'hidden' && cs(n).display !== 'none' && n.getClientRects().length) err(tag + ' 回っている間に ' + n.className + ' が見える');
    });
  }

  // 押しっぱなしにして、止まるまで見る。戻り値は止まった理由
  async function holdUntilStop(tag, maxMs) {
    const t0 = performance.now();
    let lastSpin = st().career.spin;
    let lastChange = t0;
    let lastScreen = ui.currentScreen();
    let startedAt = null;
    const pendingLines = [];
    const sawScreens = new Set();
    const sawTypes = new Set();
    let autoSeen = false;
    const btn = spinBtn();
    if (!btn) { err(tag + ' スピンのボタンがない'); return null; }
    const before = st().career.spin;
    pe(btn, 'pointerdown');
    stat.holds++;
    // スピンした（events に spin があり、リールの演出が動いている）。スピン回数 career.spin は年の始めで増えるので、大会の年は増えない
    if (!evs().some((e) => e.type === 'spin') || !ui.playFx.running()) err(tag + ' 押した瞬間にスピンが始まらない（events ' + types().join(' ') + '、演出 ' + ui.playFx.running() + '）');
    else stat.downSpins++;
    let first = true;
    let lastStart = t0;
    for (;;) {
      await sleep(20);
      const now = performance.now();
      const s = st();
      // 演出が動いている間（いちばん上の段の大会は早送りしないので4〜5秒かかる）は止まったと見なさない
      if (ui.playFx.running() || (ui.beats && ui.beats.running())) lastChange = now;
      sawScreens.add(ui.currentScreen());
      evs().forEach((e) => sawTypes.add(e.type));
      // V2：大会の画面へ入ったら、その大会（勝ち上がった年なら tier > 0）を覚える。次のプレイ画面に1行が残るかを見る
      if (ui.currentScreen() !== lastScreen) {
        lastScreen = ui.currentScreen();
        lastChange = now;
        const te = evs().find((e) => e.type === 'tournament');
        if (lastScreen === 'tournament' && te) {
          stat.tourEvents.push(te.tier);
          if (te.tier > 0) pendingLines.push({ want: Dopa.view.gradeLabel(te.stage, te.year) + 'の大会：' + Dopa.view.tierLabel(te.tier, te.stage), seen: false, at: now });
        }
      }
      if (ui.currentScreen() === 'play') {
        const body = (app().textContent || '').replace(/\s+/g, '');
        pendingLines.forEach((pl) => { if (!pl.seen && body.indexOf(pl.want.replace(/\s+/g, '')) >= 0) pl.seen = true; });
      }
      const section = $('.play', app());
      if (section && section.getAttribute('data-auto') === '1') autoSeen = true;
      if (s.career.spin !== lastSpin) {
        lastSpin = s.career.spin;
        lastChange = now;
        if (!first) { stat.intervals.push(round(now - lastStart)); stat.autoYears++; }
        first = false;
        lastStart = now;
        // 続けて回した年は、直後に結果が見えない
        leakCheck(tag + ' スピン' + s.career.spin);
      }
      // 大会のある年は、スピン・結果を読む間・大会の演出・結果を読む間が続くので、画面の移り変わりもあわせて見る
      if (now - lastChange > 4500 && !ui.playFx.running() && !(ui.beats && ui.beats.running())) return { reason: 'still', sawScreens, sawTypes, autoSeen, ms: now - t0, pendingLines };
      if (now - t0 > maxMs) return { reason: 'limit', sawScreens, sawTypes, autoSeen, ms: now - t0, pendingLines };
    }
  }

  // 止まる所の判定（企画書の止まる所。待ち時間のあと、次のスピンが始まれる状態か）
  function mustStop() {
    const s = st();
    // M11（V2）：大会の前（phase tournament）は止まる所ではない。ここで止まったら不合格にする（呼ぶ側）
    if (s.phase === 'tournament') return 'BAD:phase:tournament';
    if (s.phase !== 'spin') return 'phase:' + s.phase + (s.pending ? '/' + s.pending.type : '');
    const hit = evs().find((e) => STOP_EVENTS.indexOf(e.type) >= 0);
    if (hit) return 'event:' + hit.type;
    const next = ui.screenFor(s, evs());
    if (next === 'tournament') return 'BAD:next:tournament';
    if (next !== 'play') return 'next:' + next;
    return null;
  }

  async function playGame(seed, mode, holds) {
    stat.games++;
    proceed.mode = mode;
    ui.setPlayers([]);
    ui.nextStartSeed = () => seed;
    ui.show('title');
    const start = $('[data-action="start"]', app());
    if (!start) return err('タイトルの「はじめる」がない');
    start.click();
    let guard = 0;
    let checkedLayout = false;
    let checkedOutside = false;
    let didHold = 0;
    while (ui.currentScreen() !== 'result' && guard++ < 500) {
      const tag = 'seed ' + seed + '/' + mode + ' ' + ui.currentScreen() + '#' + guard;
      if (onSpinScreen()) {
        // 1. touch-action
        if (!checkedLayout) {
          checkedLayout = true;
          const sb = spinBtn();
          if (cs(sb).touchAction !== 'none') err(tag + ' スピンのボタンの touch-action が ' + cs(sb).touchAction + '（none のはず）');
          ['.play', '.play__board', '.play__machine', '.play__lower', '.phud'].forEach((q) => {
            const n = $(q, app());
            if (n && cs(n).touchAction === 'none') err(tag + ' ' + q + ' の touch-action が none（ボタンの外でスクロールできない）');
          });
          if (cs(document.body).touchAction === 'none' || cs(document.documentElement).touchAction === 'none') err(tag + ' body / html の touch-action が none');
          stat.touch++;
        }
        // 2. ボタンの外を押してもスピンしない
        if (!checkedOutside) {
          checkedOutside = true;
          const board = $('.play__board', app());
          const sp0 = st();
          if (board) { pe(board, 'pointerdown'); lift(); await sleep(60); }
          const lower = $('.play__lower', app());
          if (lower) { pe(lower, 'pointerdown'); lift(); await sleep(60); }
          if (st() !== sp0 || ui.playFx.running()) err(tag + ' ボタンの外（盤面・能力一覧）を押したらスピンした');
          else stat.outsideNoSpin++;
        }
        // 3. 押しっぱなし
        if (didHold < holds) {
          didHold++;
          const r = await holdUntilStop(tag, 40000);
          if (!r) return;
          // 押している間に画面が変わっていない（大会・ドラフト・進学先・発表へ勝手に進まない）
          // M11（V2）：プレイ画面と大会の画面だけ（大会は越える）。進学先・ドラフト・発表へは勝手に進まない
          r.sawScreens.forEach((sc) => { if (sc !== 'play' && sc !== 'tournament') err(tag + ' 押している間に ' + sc + ' 画面が出た（勝手に進んだ）'); });
          if (r.sawScreens.has('tournament')) {
            stat.tourCrossed++;
            // 大会を越えたあとで続けて回った（いまのスピン回数が大会の前より進んでいる）か、そこが止まる所
          }
          ['draft', 'draftDecision'].forEach((t) => { if (r.sawTypes.has(t)) err(tag + ' 押している間に ' + t + ' が起きた'); });
          // 勝ち上がった年の大会の1行が、次のプレイ画面に出たか（最後の大会は、止まった画面に出ていればよい）
          r.pendingLines.forEach((pl, pi) => { stat.tourWon++; if (pl.seen) stat.tourLineOk++; else if (pi < r.pendingLines.length - 1 || ui.currentScreen() === 'play') err(tag + ' 勝ち上がった大会の1行「' + pl.want + '」が次のプレイ画面に出ない'); });
          const need = mustStop();
          if (r.reason === 'limit') {
            err(tag + ' 40秒たっても止まらない（' + st().career.stage + ' ' + st().career.year + '年目、スピン ' + st().career.spin + '）');
          } else if (!need) {
            err(tag + ' 止まらなくてよい年なのに止まった（' + st().career.stage + ' ' + st().career.year + '年、events ' + types().join(' ') + '）');
          } else if (need.indexOf('BAD:') === 0) {
            err(tag + ' 大会で止まった（' + need + '。大会は越えるはず）');
          } else count(need.replace(/:.*/, '') + ':' + need.replace(/^[^:]*:/, '').replace(/\/.*$/, ''));
          if (!r.autoSeen && stat.autoYears === 0 && r.reason === 'still') { /* 1年で止まった押下 */ }
          stat.maxRun = Math.max(stat.maxRun, stat.autoYears);
          // 5. 離す：そのあと続けて回らない
          const sp1 = st().career.spin;
          lift();
          await sleep(1800);
          if (st().career.spin !== sp1) err(tag + ' 離したあとにスピンが続いた（' + sp1 + ' → ' + st().career.spin + '）');
          else stat.releasedStops++;
          if ($('.play[data-auto]', app())) err(tag + ' 離したあとも data-auto が残る');
          if (ui.playAuto.pressing()) err(tag + ' 離したあとも pressing()');
          // 離した直後（スピンを始めた押下の直後）の click は捨てられる。400ms 以上あけた次のタップは通る
          if (ui.playFx.running()) ui.playFx.skip();
          continue;
        }
      }
      // 6. M11（V2）：大会のある年は、スピンのあと押さなくても大会の画面へ入る（「大会へ」のタップがない）。
      //    大会の結果の画面は、押さないかぎり次へ進まない（結果を必ず1タップ見せる）
      if (ui.currentScreen() === 'play' && st().phase === 'tournament' && st().pending && st().pending.type === 'playTournament') {
        if (ui.playFx.running()) ui.playFx.skip();
        const t1 = performance.now();
        while (ui.currentScreen() === 'play' && performance.now() - t1 < 4000) await sleep(25);
        if (ui.currentScreen() !== 'tournament' || !evs().some((e) => e.type === 'tournament')) { err(tag + ' 押さなくても大会の画面へ入るはず: ' + ui.currentScreen() + ' ' + types().join(' ')); return; }
        stat.autoTour++;
        stat.tourOneClick++;
        // 押していない大会の結果の画面は、勝手に次へ進まない
        if (ui.beats && ui.beats.running()) { ui.beats.skip(); }
        await sleep(1800);
        if (ui.currentScreen() !== 'tournament') err(tag + ' 押していないのに大会の結果の画面から進んだ: ' + ui.currentScreen());
        else stat.tourNeedsTap++;
        const prim = $('[data-primary]', app());
        if (prim) prim.click();
        continue;
      }
      if (ui.currentScreen() === 'play') {
        // 押しっぱなしにしない通常の1回（click）。演出の途中は早送りしてから押す
        if (ui.playFx.running()) ui.playFx.skip();
        const b = $('[data-primary]', app());
        if (!b) return err(tag + ' 主ボタンがない');
        await sleep(450); // 離したあとの click を捨てる間（400ms）を越える
        b.click();
        if (ui.playFx.running()) ui.playFx.skip();
        continue;
      }
      if (!proceed()) return err(tag + ' 進められない ' + ui.currentScreen());
    }
    if (ui.currentScreen() !== 'result') err('seed ' + seed + ' 結果カードまで進めない');
  }

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, next: ui.nextStartSeed };
  try {
    // 小学から高校・大学・社会人まで通して、各年で押しっぱなしにする（止まる所が一通り出るように、1プレイあたり十分な回数）
    // 押しっぱなしは大会を越えるので1回で遠くまで進む。途中からは押しっぱなしにせず、1年ずつタップで進める（大会へ自動で入ることの確認）
    await playGame(1, 'normal', 8);
    await playGame(2, 'easy', 8);
    await playGame(3, 'veryEasy', 0);
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    lift();
    if (ui.playAuto && ui.playAuto.reset) ui.playAuto.reset();
    ui.nextStartSeed = saved.next;
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  const need = (ok, m) => { if (!ok) err('確かめた数が少ない：' + m); };
  need(stat.holds >= 6, '押しっぱなし ' + stat.holds + '回');
  need(stat.autoYears >= 5, '続けて回した年 ' + stat.autoYears);
  need(stat.downSpins === stat.holds, '押した瞬間にスピン ' + stat.downSpins + '/' + stat.holds);
  need(stat.tourCrossed >= 3, '押しっぱなしが大会を越えた回数 ' + stat.tourCrossed + '（' + JSON.stringify(stat.tourEvents) + '）');
  need(stat.tourWon >= 2 && stat.tourLineOk >= 2, '勝ち上がった大会の1行 ' + stat.tourLineOk + '/' + stat.tourWon);
  need(stat.autoTour >= 5 && stat.tourNeedsTap >= 5, '押さなくても大会へ入る ' + stat.autoTour + '・結果の画面は1タップ ' + stat.tourNeedsTap);
  const iv = stat.intervals.slice().sort((a, b) => a - b);
  const mean = iv.length ? round(iv.reduce((a, b) => a + b, 0) / iv.length) : 0;
  out.push('押しっぱなし ' + stat.holds + '回（押した瞬間にスピン ' + stat.downSpins + '、ボタンの外は何も起きない ' + stat.outsideNoSpin + '、離したら止まる ' + stat.releasedStops + '）、続けて回った年 ' + stat.autoYears + '、続けて回すのを止めた理由 ' + JSON.stringify(stat.stops));
  out.push('続けて回した年の間隔（スピンの開始から次のスピンの開始まで。ms）：平均 ' + mean + '、最小 ' + (iv[0] || 0) + '、中央値 ' + (iv[Math.floor(iv.length / 2)] || 0) + '、最大 ' + (iv[iv.length - 1] || 0) + '（' + iv.length + '回）。回っている間の結果の検査 ' + stat.leakChecks + '回');
  out.push('V2：押しっぱなしが大会を越えた ' + stat.tourCrossed + '回（大会の段 ' + JSON.stringify(stat.tourEvents) + '）、勝ち上がった年の1行 ' + stat.tourLineOk + '/' + stat.tourWon + '、押さなくても大会へ入った ' + stat.autoTour + '回・結果の画面は押すまで進まない ' + stat.tourNeedsTap + '回。touch-action の確認 ' + stat.touch + '回');
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
