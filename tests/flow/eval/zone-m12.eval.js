// T-1203（M12 Z2）：ゾーンの知らせの帯が、どの道筋で次の年に入っても「ちょうど1回」出ることの、qa の独立の確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/zone-m12.eval.js
// dev-ui の自己テスト（selftest-m12.js）は ui.playFx.zoneBanners（画面が付ける記録）を数えるが、ここは記録を使わず、
// #app に足された .zone-banner の要素そのものを MutationObserver で数える。道筋は、スピンのあと・大会のあと・進学先のあと・
// チームメイトを決めたあと・ドラフトのあと（それぞれ発表なしでプレイ画面に入る年）。同じ events で描き直しても増えないこと、
// 発表の画面（regular）へ進む年は play に帯を出さないこと、新しいゲーム（見本でない）でだけ動く。
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const saved = { game: ui.game, store: ui.store, ctx: ui.currentContext() };
  const counts = { added: [] };
  const mo = new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const hit = n.matches && n.matches('.zone-banner') ? [n] : Array.from(n.querySelectorAll ? n.querySelectorAll('.zone-banner') : []);
      for (const b of hit) counts.added.push(b.getAttribute('data-zone-banner') + '/' + (b.getAttribute('data-zone-via') || ''));
    }
  });
  mo.observe(app(), { childList: true, subtree: true });
  const reset = () => { counts.added.length = 0; };

  function find(type, choice, to, seeds) {
    return ui.findScene({ seed: 1 }, {
      seeds: seeds || 150,
      match: (prev, r, a) => {
        if (a.type !== type || (choice && a.choice !== choice)) return false;
        const n = ui.playFx.zoneNotice(r.events);
        return !!n && ui.screenFor(r.state, r.events) === to;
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
          if (ui.playFx.zoneNotice(r.events)) return { prev: state, state: r.state, events: r.events, action, seed };
          break;
        }
        state = r.state;
      }
    }
    return null;
  }

  try {
    // 発表なしでプレイ画面に入る道筋
    const paths = [['大会のあと', 'playTournament', null], ['進学先のあと', 'chooseSchool', null], ['ドラフトのあと', 'decideDraft', 'continue']];
    const statuses = new Set();
    for (const [label, type, choice] of paths) {
      const sc = find(type, choice, 'play', type === 'decideDraft' ? 400 : 150);
      if (!sc) { err(label + 'の場面が見つからない'); continue; }
      const n = ui.playFx.zoneNotice(sc.events);
      statuses.add(n.status);
      ui.game = { state: sc.state, events: sc.events };
      reset();
      ui.proceed();
      ui.beats.skip();
      await sleep(120);
      if (ui.currentScreen() !== 'play') { err(label + '：play に入らない ' + ui.currentScreen()); continue; }
      const first = counts.added.slice();
      ui.show('play', ui.currentContext());   // 同じ events で描き直す
      await sleep(120);
      ui.show('play', ui.context());          // context から作り直す（同じ ui.game.events）
      await sleep(120);
      const sec = app().querySelector('.play');
      if (first.length !== 1 || first[0].split('/')[0] !== n.status || first[0].split('/')[1] !== 'enter') err(label + '：入ったときの帯 ' + JSON.stringify(first) + '（' + n.status + ' が1回のはず）');
      else if (counts.added.length !== 1) err(label + '：描き直しで帯が増えた ' + JSON.stringify(counts.added));
      else out.push(label + '（seed ' + sc.seed + '、' + n.status + '）：帯1回、描き直しても増えない');
      if (app().querySelector('.reel__roll')) err(label + '：入ったときにリールが回った');
      if (sec && sec.getAttribute('data-zone-hud')) err(label + '：スピンしていないのに札が「スピンした年」の印');
      ui.playFx.skip();
    }

    // チームメイトを決めたあと：1年目の始めは発表の画面を通る。play に帯を出さず、発表の画面に知らせが1つ
    {
      const sc = findTeammates();
      if (!sc) err('チームメイトを決めたあとにゾーンの知らせがある年が見つからない');
      else {
        ui.game = { state: sc.state, events: sc.events };
        reset();
        ui.proceed();
        ui.beats.skip();
        await sleep(120);
        const zones = app().querySelectorAll('.yr__zone').length;
        const scr = ui.currentScreen();
        const nx = app().querySelector('[data-action="next"]');
        if (nx) nx.click();
        await sleep(150);
        if (scr !== 'regular') err('チームメイトのあと発表の画面にならない ' + scr);
        else if (zones !== 1 || counts.added.length !== 0) err('チームメイトのあと：発表の知らせ ' + zones + ' 個・帯 ' + JSON.stringify(counts.added));
        else out.push('チームメイトを決めたあと（seed ' + sc.seed + '）：発表の画面に知らせ1つ、play に帯なし（play 直行の道筋はない）');
      }
    }

    // 発表の画面へ進む年：play に帯を出さない
    for (const [label, type] of [['スピン', 'spin'], ['大会', 'playTournament']]) {
      const sc = find(type, null, 'regular', 200);
      if (!sc) { err(label + 'のあと発表へ進むゾーンの年が見つからない'); continue; }
      ui.game = { state: sc.state, events: sc.events };
      reset();
      if (type === 'spin') {
        const c = sc.prev.career;
        ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) }));
        ui.playFx.skip();
        await sleep(150);
      } else {
        ui.proceed();
        ui.beats.skip();
        await sleep(120);
      }
      const onPlay = counts.added.length;
      if (type === 'spin') {
        const b = app().querySelector('[data-primary]');
        if (b) b.click();
        ui.beats.skip();
        await sleep(120);
      }
      const zones = app().querySelectorAll('.yr__zone').length;
      if (ui.currentScreen() === 'regular') {
        const nx = app().querySelector('[data-action="next"]');
        if (nx) nx.click();
        await sleep(150);
      }
      if (onPlay !== 0 || counts.added.length !== 0) err(label + 'のあと発表へ進む年に帯が出た ' + JSON.stringify(counts.added));
      else if (zones !== 1) err(label + 'のあと発表の画面の知らせが ' + zones + ' 個');
      else out.push(label + 'のあと発表へ進む年（seed ' + sc.seed + '）：play に帯なし、発表の知らせ1つ');
    }

    // スピンのあと（発表なし）：止まりきったあとに帯1回、描き直しても増えない
    {
      const sc = find('spin', null, 'play', 200);
      if (!sc) err('スピンのあとにゾーンの知らせがある年が見つからない');
      else {
        const n = ui.playFx.zoneNotice(sc.events);
        ui.game = { state: sc.state, events: sc.events };
        reset();
        const c = sc.prev.career;
        ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(c.stage, c.year) }));
        ui.playFx.skip();
        await sleep(150);
        ui.show('play', ui.currentContext());
        ui.playFx.skip();
        await sleep(150);
        if (counts.added.length !== 1 || counts.added[0].split('/')[0] !== n.status) err('スピンのあと：帯 ' + JSON.stringify(counts.added) + '（' + n.status + ' が1回のはず）');
        else out.push('スピンのあと（seed ' + sc.seed + '、' + n.status + '）：帯1回、描き直しても増えない');
      }
    }
    out.push('帯が出た状態：' + Array.from(statuses).join('・'));
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    mo.disconnect();
    ui.game = saved.game;
    ui.store = saved.store;
    ui.show((saved.ctx && saved.ctx.screen) || 'title');
    ui.beats.skip();
    ui.fx.clear();
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
