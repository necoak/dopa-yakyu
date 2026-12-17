// M15（T-1511、D-165〜D-176）：毎年のガチャ・小学の毎年の大会・進学先4枚・部費ガチャ5段階を、本物の入口
// （Dopa.engine.step と Dopa.sim.autoAction と ui.screenFor と regular 画面の描画）で確かめる独立の検査。
// dev-ui の自己テスト（selftest-m15.js）は見本の場面で確かめるが、ここは全部のモード・全部の学校の種類で1プレイずつ通しで遊び、
// 1年ごとに次を調べる（値は config から読む。学年や確率はここに書かない）。
// shot.mjs の --eval で動かす（どの画面のページでもよい。ページの状態は終わりに戻す）：
//   node tools/shot.mjs --no-build --no-extra --no-presets --sizes 390x844 mode --eval tests/flow/eval/m15-yearly.eval.js
//
//   Y1  確定でない学校（少年野球・普通・強豪）：まだレギュラーでない年は毎年 regularCheck（確定でない）が出て、画面は regular。
//       レギュラーを取った年からあとの年は regularCheck が出ない。確定の学校（新設・無名）は regularCheck があっても確定の1年目だけ
//   Y2  小学：ベンチ入り・ベンチ外は benchTournamentFromYear より前の学年で大会に進まない。レギュラーは小1〜小6の毎年大会へ進む
//   Y3  進学先：いつも4枚で、config の offerOrder の順
//   Y4  無名校：毎年 poorLuck（5段階のどれか）が出て画面は regular。ほかの学校では出ない。確率の並びは config（超接待だけ別）
//   画面 regular の描画：レギュラー入りガチャか部費ガチャが出る／部費ガチャの段の札は5枚で、止まる段が event と同じ／
//        小1〜小5のベンチ入りは「今年は大会に出られない」、それ以外のベンチ入りは「大会にはベンチから出る」
(() => {
  const ui = Dopa.ui;
  const C = Dopa.config;
  const bad = [];
  const err = (m) => { if (bad.length < 20) bad.push(m); };
  const notes = [];
  const N = (typeof window !== 'undefined' && window.__M15_N) || 360;
  const MODES = Object.keys(C.modes);
  const STAGES = Object.keys(C.timeline.stages).filter((s) => C.timeline.stages[s].chooseSchool);
  const TYPES = C.schools.offerOrder || ['public', 'rising', 'poor', 'elite'];
  const LUCK_IDS = C.schools.poorLuck.map((l) => l.id);
  const kidsFrom = (C.schools.types.kids || {}).benchTournamentFromYear;
  const GUARANTEED = (t) => t === 'rising' || t === 'poor';
  const tally = {
    steps: 0, plays: 0, kidsRegularYears: [0, 0, 0, 0, 0, 0], kidsYears: [0, 0, 0, 0, 0, 0],
    gachaYears: 0, poorYears: 0, luck: {}, offers: 0, tourEarly: 0,
  };
  const types = (events) => events.map((e) => e.type);
  const find = (events, t) => events.find((e) => e && e.type === t) || null;

  const savedGame = ui.game;
  const name = ui.currentScreen();
  const cur = ui.currentContext();
  const samples = { gacha: [], luck: [], benchEarly: [], benchLate: [], benchHigh: [] };

  try {
    for (let i = 0; i < N; i++) {
      const seed = 9100000 + i;
      const mode = MODES[i % MODES.length];
      const forced = {};
      STAGES.forEach((s, j) => { forced[s] = TYPES[(i + j) % TYPES.length]; });
      const play = { policy: 'smart', mode, forcedSchools: forced, name: 'テスト', teammates: [] };
      let state = Dopa.engine.newGame({ seed, now: 0 }).state;
      let regularInStage = null; // いまの段階でレギュラーを取った年（なければ null）
      let guard = 0;
      tally.plays++;
      while (state.phase !== 'result' && guard++ < 400) {
        const action = Dopa.sim.autoAction(state, play);
        const prev = state;
        const r = Dopa.engine.step(state, action);
        tally.steps++;
        const ev = r.events;
        // Y3：進学先の局面は4枚で、並びは config
        if (r.state.pending && r.state.pending.type === 'chooseSchool') {
          const offers = r.state.pending.offers.map((o) => o.school.type);
          tally.offers++;
          if (offers.join(',') !== TYPES.join(',')) err(`Y3 seed ${seed} ${r.state.pending.stage}：候補 ${offers.join(',')}（${TYPES.join(',')}）`);
          if (ui.screenFor(r.state, ev) !== 'school') err(`Y3 seed ${seed}：進学先の画面が school でない`);
        }
        const ys = find(ev, 'yearStarted');
        if (ys) {
          const career = r.state.career;
          const t = career.school.type;
          const stage = ys.stage;
          const year = ys.year;
          if (year === 1) regularInStage = null;
          const rc = find(ev, 'regularCheck');
          const pl = find(ev, 'poorLuck');
          const screen = ui.screenFor(r.state, ev);
          const tag = `seed ${seed} ${mode} ${t} ${stage}${year}`;
          // Y1
          if (!GUARANTEED(t)) {
            if (regularInStage === null) {
              if (!rc) err(`Y1 ${tag}：まだレギュラーでない年に regularCheck がない`);
              else {
                if (rc.guaranteed) err(`Y1 ${tag}：確定でない学校で guaranteed`);
                if (screen !== 'regular') err(`Y1 ${tag}：画面が ${screen}（regular でない）`);
                tally.gachaYears++;
                if (rc.role === 'regular') regularInStage = year;
              }
            } else if (rc) {
              err(`Y1 ${tag}：レギュラーを取った（${regularInStage}年）あとの年に regularCheck が出る`);
            }
          } else {
            if (rc && !(year === 1 && rc.guaranteed)) err(`Y1 ${tag}：確定の学校で ${year}年目に regularCheck（確定でない or 2年目以降）`);
            if (!pl && screen !== 'play') err(`Y1 ${tag}：確定の学校の年に画面が ${screen}`);
          }
          // Y4
          if (t === 'poor') {
            tally.poorYears++;
            if (!pl) err(`Y4 ${tag}：部費ガチャ（poorLuck）が出ない`);
            else {
              if (LUCK_IDS.indexOf(pl.luck) < 0) err(`Y4 ${tag}：知らない段 ${pl.luck}`);
              tally.luck[mode + ':' + pl.luck] = (tally.luck[mode + ':' + pl.luck] || 0) + 1;
              if (!Array.isArray(pl.probs) || pl.probs.length !== 5) err(`Y4 ${tag}：probs が5段でない`);
              else {
                const want = (mode === 'veryEasy' && C.modes.veryEasy.luck && C.modes.veryEasy.luck.poorLuckProbs) || C.schools.poorLuck.map((l) => l.prob);
                if (pl.probs.some((p, k) => Math.abs(p - want[k]) > 1e-9)) err(`Y4 ${tag}：確率 ${pl.probs} が config の ${want} と違う`);
              }
              if (screen !== 'regular') err(`Y4 ${tag}：画面が ${screen}（毎年 regular のはず）`);
            }
          } else if (pl) {
            err(`Y4 ${tag}：無名校でないのに poorLuck`);
          }
          if (stage === 'elementary') {
            tally.kidsYears[year - 1]++;
            if (career.role === 'regular') tally.kidsRegularYears[year - 1]++;
          }
          // 描画の見本
          if (rc && !rc.guaranteed && samples.gacha.length < 14) samples.gacha.push({ state: r.state, events: ev, tag });
          if (pl && samples.luck.length < 30 && (samples.luck.length < 12 || pl.luck === 'bigBust' || pl.luck === 'jackpot')) samples.luck.push({ state: r.state, events: ev, tag });
          if (rc && rc.role === 'bench' && !rc.guaranteed) {
            const bucket = stage === 'elementary' && typeof kidsFrom === 'number' && year < kidsFrom ? 'benchEarly' : stage === 'elementary' ? 'benchLate' : 'benchHigh';
            if (samples[bucket].length < 8) samples[bucket].push({ state: r.state, events: ev, tag });
          }
        }
        // Y2：小学の大会（spin のあと。立場は spin の前の state）
        if (action.type === 'spin' && prev.career && prev.career.stage === 'elementary' && typeof kidsFrom === 'number') {
          const y = prev.career.year;
          const role = prev.career.role;
          const goesTo = r.state.phase === 'tournament';
          const tag = `seed ${seed} ${mode} 小${y} ${role}`;
          const tourYears = C.timeline.stages.elementary.tournamentYears;
          if (role === 'regular') {
            if (!goesTo || ui.screenFor(r.state, ev) !== 'tournament') err(`Y2 ${tag}：レギュラーなのに大会へ進まない（phase ${r.state.phase}）`);
            if (tourYears.indexOf(y) < 0) err(`Y2 ${tag}：tournamentYears にない学年で大会`);
            if (y < kidsFrom) tally.tourEarly++;
          } else if (y < kidsFrom) {
            if (goesTo || find(ev, 'tournament')) err(`Y2 ${tag}：${role} が小${kidsFrom}より前に大会へ進む`);
          } else if (!goesTo && role === 'bench') {
            err(`Y2 ${tag}：小${kidsFrom}以降のベンチ入りが大会に出ない`);
          }
        }
        state = r.state;
      }
      if (state.phase !== 'result') err(`seed ${seed}：終わらない`);
    }

    // 画面の描画
    const app = document.getElementById('app');
    const q = (s) => app.querySelector(s);
    const qa = (s) => Array.from(app.querySelectorAll(s));
    const open = (sc) => {
      ui.game = { state: sc.state, events: sc.events };
      ui.show('regular', ui.context({}));
      ui.beats.skip();
    };
    const NO = '今年は大会に出られない';
    const YES = '大会にはベンチから出る';
    let rendered = 0;
    for (const sc of samples.gacha) {
      open(sc); rendered++;
      const text = app.textContent;
      if (text.indexOf('レギュラー入りガチャ') < 0) err(`画面 ${sc.tag}：「レギュラー入りガチャ」がない`);
      if (qa('[data-gacha="role"] .gacha__tier').length !== 3) err(`画面 ${sc.tag}：立場の札が3枚でない`);
      const rc = find(sc.events, 'regularCheck');
      const lad = q('[data-gacha="role"]');
      if (lad && lad.getAttribute('data-final') !== rc.role) err(`画面 ${sc.tag}：止まる札 ${lad.getAttribute('data-final')}（event ${rc.role}）`);
    }
    for (const sc of samples.luck) {
      open(sc); rendered++;
      const pl = find(sc.events, 'poorLuck');
      const text = app.textContent;
      if (text.indexOf('部費ガチャ') < 0) err(`画面 ${sc.tag}：「部費ガチャ」がない`);
      const lad = q('[data-gacha="luck"]');
      if (!lad) err(`画面 ${sc.tag}：部費ガチャの段の札がない`);
      else {
        if (lad.children.length !== 5) err(`画面 ${sc.tag}：段の札が ${lad.children.length} 枚（5枚のはず）`);
        if (lad.getAttribute('data-final') !== pl.luck) err(`画面 ${sc.tag}：止まる段 ${lad.getAttribute('data-final')}（event ${pl.luck}）`);
        const ids = Array.from(lad.children).map((n) => n.getAttribute('data-tier')).join(',');
        // 札の並びは 大ハズレ→大当たり（弱い順）。config の並び（大当たりから）の逆
        if (ids !== LUCK_IDS.slice().reverse().join(',')) err(`画面 ${sc.tag}：札の並び ${ids}`);
      }
      const label = C.schools.poorLuck.find((l) => l.id === pl.luck).label;
      if (text.indexOf(label.replace('年', '')) < 0) err(`画面 ${sc.tag}：「${label}」の文字がない`);
      if (pl.luck === 'bigBust' && text.indexOf('ガーン') < 0) err(`画面 ${sc.tag}：大ハズレの「ガーン！」がない`);
    }
    for (const sc of samples.benchEarly) {
      open(sc); rendered++;
      const sub = (q('.yr__regular .yr__sub') || {}).textContent || '';
      if (sub.indexOf(NO) < 0 || sub.indexOf(YES) >= 0) err(`画面 ${sc.tag}：小1〜小5のベンチ入りの文「${sub}」`);
      if (sub.indexOf(Dopa.view.gradeLabel('elementary', kidsFrom)) < 0) err(`画面 ${sc.tag}：出られる学年「小${kidsFrom}」の文字がない「${sub}」`);
    }
    for (const k of ['benchLate', 'benchHigh']) {
      for (const sc of samples[k]) {
        open(sc); rendered++;
        const sub = (q('.yr__regular .yr__sub') || {}).textContent || '';
        if (sub.indexOf(YES) < 0 || sub.indexOf(NO) >= 0) err(`画面 ${sc.tag}：ベンチ入りの文「${sub}」`);
      }
    }
    notes.push(`通し ${tally.plays} 人・${tally.steps} step、進学先の局面 ${tally.offers} 回（すべて4枚）`);
    notes.push(`Y1：レギュラー入りガチャの年 ${tally.gachaYears}、無名校の年（毎年ガチャ）${tally.poorYears}`);
    notes.push(`Y2：小学の学年ごとのレギュラー ${tally.kidsRegularYears.join('/')}（人数 ${tally.kidsYears.join('/')}）、小1〜小${(kidsFrom || 7) - 1}の大会 ${tally.tourEarly} 回`);
    notes.push(`Y4：段の出た数 ${Object.keys(tally.luck).sort().map((k) => k + '=' + tally.luck[k]).join(' ')}`);
    notes.push(`画面の描画 ${rendered} 件（ガチャ ${samples.gacha.length}・部費 ${samples.luck.length}・ベンチ小 ${samples.benchEarly.length}/小6 ${samples.benchLate.length}/小学以外 ${samples.benchHigh.length}）`);
    if (!tally.tourEarly) err('小1〜小5のレギュラーの大会が1回もない（通しで確かめられない）');
    if (!samples.benchEarly.length) err('小1〜小5のベンチ入りの描画の見本がない');
    if (!samples.luck.some((s) => find(s.events, 'poorLuck').luck === 'bigBust')) notes.push('大ハズレの描画の見本は出なかった（本物の通しでは約5%）');
  } catch (e) {
    err('例外 ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
  } finally {
    ui.beats.skip();
    ui.game = savedGame;
    if (name && cur) ui.show(name, cur);
    ui.beats.skip();
  }
  return bad.length ? { ok: false, bad, notes } : { ok: true, notes };
})()
