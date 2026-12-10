// T-1203（M12 Z2・Z3）を M13 の W5（画面の中央のゾーンの演出）に合わせた、qa の独立の確認（T-1323 で書き直し）。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/zone-m12.eval.js
// 企画書「M12 との合わせ方」（PO、2026-12-09）：M12 の Z2 の「帯」は W5 の中央の演出に読み替える。確かめる性質：
//   (1) どの道筋で次の年のプレイ画面に入っても、ゾーンの出入りの演出が「ちょうど1回」出る（同じ events で描き直しても増えない）
//   (2) 次の画面が年の始めの発表（regular）の年は、プレイ画面に演出を出さず、発表の画面だけで見せる（知らせの行は1つ）
//   (3) 再突入（同じ年の終了 → 大当たりで突入）は「再突入」として1回だけ出る（Z3）。煽りは継続・終了と同じ形（演出の要素は1つ）
//   (4) 入ったときにリールは回らない（結果を先に見せない）。スピンの年は止まりきるまで次の年の札にならない
// dev-ui の自己テスト（selftest-m12.js・selftest-w5.js）は ui.playFx の記録を数えるが、ここは記録を使わず、#app に足された
// 演出の要素（.fxo--zone。1つの演出で1つの要素で、煽り → 結果は同じ要素の data-show が変わるだけ）そのものを MutationObserver で数える。
// ふつうに開いたゲームの params（ui.parseParams('')）に差し替える（確認用の URL のときは arrive が動かない）。
// 道筋は、スピンのあと・大会のあと・進学先のあと・ドラフトのあと（発表なしでプレイ画面に入る年）、チームメイトを決めたあと・
// 発表へ進む年（スピン・大会）。ゾーンの知らせは ui.playFx.zoneNotice（M12。なければ zoneEvent）で決める
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const notice = (events) => (ui.playFx.zoneNotice || ui.playFx.zoneEvent)(events);
  if (!ui.playShow || !ui.playFx || !ui.findScene) return { ok: true, note: 'W5 の部品なし' };
  const saved = { game: ui.game, store: ui.store, ctx: ui.currentContext(), params: ui.params };
  ui.params = ui.parseParams('');
  const shows = []; // 足された演出の要素
  const isZoneShow = (n) => n.nodeType === 1 && n.matches && (n.matches('.fxo--zone') || (n.matches('.fxo') && /^(enter|reenter|tease|continue|end)$/.test(n.getAttribute('data-show') || '')));
  const mo = new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const hit = isZoneShow(n) ? [n] : Array.from(n.querySelectorAll ? n.querySelectorAll('.fxo--zone') : []);
      for (const b of hit) if (!shows.includes(b)) shows.push(b);
    }
  });
  mo.observe(app(), { childList: true, subtree: true });
  const reset = () => { shows.length = 0; };
  const finals = () => shows.map((n) => n.getAttribute('data-show'));
  const settle = async () => {
    await sleep(150);
    if (ui.playShow.endAll) ui.playShow.endAll();
    ui.fx.clear(true);
    await sleep(60);
  };
  // 演出の最後の data-show が、知らせの状態と合うか（再突入は専用の値か、突入のどちらか）
  const matches = (n, status) => (status === 'reenter' ? n === 'reenter' || n === 'enter' : n === status);

  function find(type, choice, to, seeds, pred) {
    return ui.findScene({ seed: 1 }, {
      seeds: seeds || 150,
      match: (prev, r, a) => {
        if (a.type !== type || (choice && a.choice !== choice)) return false;
        const n = notice(r.events);
        return !!n && ui.screenFor(r.state, r.events) === to && (!pred || pred(n));
      },
    });
  }

  // チームメイトを決めた直後（1年目の始め）にゾーンの知らせがある場面（段階の最初の年は発表が必ず出るので、画面は regular になる）
  function findTeammates() {
    for (let seed = 1; seed <= 3000; seed++) {
      let state = Dopa.engine.newGame({ seed, now: 0 }).state;
      for (let g = 0; g < 12 && state.phase !== 'result'; g++) {
        const action = Dopa.sim.autoAction(state, { policy: 'smart', mode: 'normal', name: ui.sampleName(seed) });
        const r = Dopa.engine.step(state, action);
        if (action.type === 'chooseTeammates') {
          if (notice(r.events)) return { prev: state, state: r.state, events: r.events, action, seed };
          break;
        }
        state = r.state;
      }
    }
    return null;
  }

  // 発表なしでプレイ画面に入る道筋を1つ確かめる
  async function arriveCheck(label, sc) {
    const n = notice(sc.events);
    ui.fx.clear(true);
    ui.game = { state: sc.state, events: sc.events };
    reset();
    ui.proceed();
    ui.beats.skip();
    await sleep(120);
    if (ui.currentScreen() !== 'play') { err(label + '：play に入らない ' + ui.currentScreen()); return; }
    await settle();
    const first = finals();
    ui.show('play', ui.currentContext());   // 同じ events で描き直す
    await settle();
    ui.show('play', ui.context());          // context から作り直す（同じ ui.game.events）
    await settle();
    const sec = app().querySelector('.play');
    if (first.length !== 1 || !matches(first[0], n.status)) err(label + '：入ったときの演出 ' + JSON.stringify(first) + '（' + n.status + ' が1回のはず）');
    else if (shows.length !== 1) err(label + '：描き直しで演出が増えた ' + JSON.stringify(finals()));
    else out.push(label + '（seed ' + sc.seed + '、' + n.status + '）：演出1回（' + first[0] + '）、描き直しても増えない');
    if (app().querySelector('.reel__roll')) err(label + '：入ったときにリールが回った');
    if (sec && sec.getAttribute('data-zone-hud')) err(label + '：スピンしていないのに札が「スピンした年」の印');
    return n.status;
  }

  try {
    const statuses = new Set();
    const paths = [['大会のあと', 'playTournament', null], ['進学先のあと', 'chooseSchool', null], ['ドラフトのあと', 'decideDraft', 'continue']];
    for (const [label, type, choice] of paths) {
      const sc = find(type, choice, 'play', type === 'decideDraft' ? 400 : 150);
      if (!sc) { err(label + 'の場面が見つからない'); continue; }
      const st = await arriveCheck(label, sc);
      if (st) statuses.add(st);
    }

    // 再突入（Z3）：どの道筋でもよい。演出が1つだけ（終了と突入が別々に出ない）
    {
      const sc = find('playTournament', null, 'play', 400, (n) => n.status === 'reenter')
        || find('spin', null, 'play', 400, (n) => n.status === 'reenter')
        || find('decideDraft', 'continue', 'play', 600, (n) => n.status === 'reenter');
      if (!sc) out.push('再突入：スピンなしで play に入る道筋に再突入の年が見つからない（確認できず。スピンの道筋は下）');
      else if (sc.action.type !== 'spin') { const st = await arriveCheck('再突入（' + sc.action.type + 'のあと）', sc); if (st) statuses.add(st); }
    }

    // チームメイトを決めたあと：1年目の始めは発表の画面を通る。play に演出を出さず、発表の画面に知らせが1つ
    {
      const sc = findTeammates();
      if (!sc) err('チームメイトを決めたあとにゾーンの知らせがある年が見つからない');
      else {
        ui.fx.clear(true);
        ui.game = { state: sc.state, events: sc.events };
        reset();
        ui.proceed();
        ui.beats.skip();
        await sleep(120);
        const onPlay = shows.length;
        const zones = app().querySelectorAll('.yr__zone').length;
        const scr = ui.currentScreen();
        await settle();
        const nx = app().querySelector('[data-action="next"]');
        if (nx) nx.click();
        await sleep(150);
        await settle();
        if (scr !== 'regular') err('チームメイトのあと発表の画面にならない ' + scr);
        else if (zones !== 1 || onPlay !== 0) err('チームメイトのあと：発表の知らせ ' + zones + ' 個・play 前の演出 ' + onPlay);
        else if (ui.currentScreen() === 'play' && shows.length > 1) err('チームメイトのあと：演出が重なった ' + JSON.stringify(finals()));
        else out.push('チームメイトを決めたあと（seed ' + sc.seed + '）：発表の画面に知らせ1つ、発表の前に演出なし、発表のあとの演出 ' + shows.length + ' 回以下');
      }
    }

    // 発表の画面へ進む年：play に演出を出さない（発表の画面だけで見せる）
    for (const [label, type] of [['スピン', 'spin'], ['大会', 'playTournament']]) {
      const sc = find(type, null, 'regular', 200);
      if (!sc) { err(label + 'のあと発表へ進むゾーンの年が見つからない'); continue; }
      ui.fx.clear(true);
      ui.game = { state: sc.state, events: sc.events };
      reset();
      if (type === 'spin') {
        const c = sc.prev.career;
        ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) }));
        ui.playFx.skip();
        await settle();
      } else {
        ui.proceed();
        ui.beats.skip();
        await settle();
      }
      const onPlay = shows.length;
      if (type === 'spin') {
        const b = app().querySelector('[data-primary]');
        if (b) b.click();
        ui.beats.skip();
        await sleep(120);
      }
      const zones = app().querySelectorAll('.yr__zone').length;
      const onRegular = ui.currentScreen() === 'regular';
      await settle();
      if (onRegular) {
        const nx = app().querySelector('[data-action="next"]');
        if (nx) nx.click();
        await sleep(150);
        await settle();
      }
      if (onPlay !== 0) err(label + 'のあと発表へ進む年に play で演出が出た ' + JSON.stringify(finals()));
      else if (!onRegular) err(label + 'のあと発表の画面にならない ' + ui.currentScreen());
      else if (zones !== 1) err(label + 'のあと発表の画面の知らせが ' + zones + ' 個');
      else if (shows.length > 1) err(label + 'のあと発表へ進む年：演出が ' + shows.length + ' 回（' + JSON.stringify(finals()) + '）');
      else out.push(label + 'のあと発表へ進む年（seed ' + sc.seed + '）：play に演出なし、発表の知らせ1つ（演出 ' + shows.length + ' 回）');
    }

    // スピンのあと（発表なし）：止まりきったあとに演出1回、描き直しても増えない
    {
      const sc = find('spin', null, 'play', 200);
      if (!sc) err('スピンのあとにゾーンの知らせがある年が見つからない');
      else {
        const n = notice(sc.events);
        ui.fx.clear(true);
        ui.game = { state: sc.state, events: sc.events };
        reset();
        const c = sc.prev.career;
        ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) }));
        ui.playFx.skip();
        await settle();
        ui.show('play', ui.currentContext());
        ui.playFx.skip();
        await settle();
        const f = finals();
        if (shows.length !== 1 || !matches(f[0], n.status)) err('スピンのあと：演出 ' + JSON.stringify(f) + '（' + n.status + ' が1回のはず）');
        else out.push('スピンのあと（seed ' + sc.seed + '、' + n.status + '）：演出1回（' + f[0] + '）、描き直しても増えない');
        statuses.add(n.status);
      }
    }
    out.push('演出が出た状態：' + Array.from(statuses).join('・'));
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    mo.disconnect();
    ui.params = saved.params;
    ui.game = saved.game;
    ui.store = saved.store;
    ui.show((saved.ctx && saved.ctx.screen) || 'title');
    ui.beats.skip();
    ui.fx.clear(true);
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
