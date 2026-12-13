// X4・X5 の画面（M14、T-1413。D-155・D-160・D-161 (2)）の独立の確認。T-1415 で QA が書いた。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 390x844 --motion normal --eval tests/flow/eval/m14-x45.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 360x640,375x553,320x568 --motion normal --eval tests/flow/eval/m14-x45.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --no-build --sizes 390x844 --motion reduce --eval tests/flow/eval/m14-x45.eval.js
// dev-ui の自己テスト（selftest-m14.js）と、見本を作る口（src/ui/scene.js）は使わない。エンジンを自前の操作で進めて本物の画面に描く。
//   A. 限界突破の演出：通常・強豪・強いチームメイトで seed を進め、大会のあとの画面に描く。breakthrough のイベントがある年だけ
//      .brk（1つ）と .tag--brk（1つ）が出る（複数の能力は1つにまとめる）。ない年は出ない。文は「限界突破！」＋能力の名前
//   B. 本物の時計で：層が見えている長さが2秒以内、長押し（本物の HOLD.ms）で短くなる、動きを減らす設定（--motion reduce）で短い
//   C. 上限の札の数：スピンで capped になったリールの札の data-cap・押したときの文の数が Dopa.engine.statCapOf と同じ（100・120）。
//      capped のリールの能力は上限ちょうどに届いている
//   D. SS：能力・総合に100超えのある選手の結果カード・名鑑・チームメイト選択で、数値が101以上の能力の札は SS（rank--SS）、S の札と別の色、
//      地と文字の差 4.5:1 以上。100以下の能力に SS が付かない
//   E. 球速：高校以上で 120 → 170km/h、100 → 160km/h（M13 までの 140 と別）、小学・中学は M13 までの式
//   F. モード選択：どのモードの札にも数字・「上限」がない
//   G. 結果カードの見出しの下の文：8文字の名前で、1字だけの行がない（保存・入れ替え・保存しないの文）
//   H. 演出中の「引き直す」：disabled のボタンと同じ見た目（opacity・影）で aria-disabled、終わると元に戻る
// 結果は { ok, text }
(async () => {
  const ui = Dopa.ui;
  const cfg = Dopa.config;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n, p) => getComputedStyle(n, p);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = innerWidth;
  const H = innerHeight;
  const WORD = cfg.breakthrough.label + '！';
  const label = (k) => cfg.player.statLabels[k];

  const E = { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' };
  const mates = ui.fixtures.samplePlayers(1, 10).filter((p) => p.mode === 'normal').sort((a, b) => b.overall - a.overall).slice(0, 3);
  const saved = { game: ui.game, players: ui.players().slice() };

  // ---- エンジンを進めて、場面を集める ----
  const tours = []; // { state, events, prev }
  const spins = []; // { state, events }
  const results = []; // state（結果）
  const SEEDS = 500;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const play = { policy: 'smart', mode: 'normal', forcedSchools: E, teammates: mates, name: ui.sampleName(seed) };
    let state = Dopa.engine.newGame({ seed: 880000 + seed, now: 0 }).state;
    for (let g = 0; g < 600 && state.phase !== 'result'; g++) {
      const action = Dopa.sim.autoAction(state, play);
      const r = Dopa.engine.step(state, action);
      if (action.type === 'playTournament') tours.push({ prev: state, state: r.state, events: r.events });
      if (action.type === 'spin') spins.push({ prev: state, state: r.state, events: r.events });
      state = r.state;
    }
    if (state.phase === 'result' && state.result) results.push(state);
  }
  const brkTours = tours.filter((t) => t.events.some((e) => e.type === 'breakthrough'));
  const multi = brkTours.filter((t) => t.events.find((e) => e.type === 'breakthrough').stats.length >= 2);
  out.push('大会 ' + tours.length + '回、突破の年 ' + brkTours.length + '（複数 ' + multi.length + '）、スピン ' + spins.length + '、入団の結果 ' + results.length);
  if (!brkTours.length) err('突破の年が1つもなかった（seed を増やす）');

  const timeline = []; // 実時間の記録
  try {
    // ---- A：突破の年だけ出る ----
    let withLayer = 0;
    let withoutLayer = 0;
    const sample = tours.filter((t, i) => i % 4 === 0 || t.events.some((e) => e.type === 'breakthrough'));
    for (const t of sample) {
      ui.game = { state: t.state, events: t.events };
      ui.show('tournament');
      ui.beats.skip();
      const sec = $('.screen.tour');
      const ev = t.events.find((e) => e.type === 'breakthrough');
      const layers = $$('.brk', sec);
      const tags = $$('.tag--brk', sec);
      if (ev) {
        const text = WORD + ev.stats.map(label).join('・');
        if (layers.length !== 1 || tags.length !== 1) err('突破の年に層 ' + layers.length + '・札 ' + tags.length + '（' + ev.stats.join(',') + '）');
        else {
          if (layers[0].textContent !== text) err('層の文「' + layers[0].textContent + '」≠「' + text + '」');
          if (tags[0].textContent !== text) err('札の文「' + tags[0].textContent + '」≠「' + text + '」');
        }
        if (ev.stats.length < 1 || ev.cap !== 120 || ev.wall !== 100) err('イベントの cap・wall ' + ev.cap + '・' + ev.wall);
        withLayer++;
      } else {
        if (layers.length || tags.length || sec.hasAttribute('data-brk')) err('突破のない年に限界突破が出た');
        withoutLayer++;
      }
    }
    out.push('A：層・札の数と文：突破の年 ' + withLayer + '、ない年 ' + withoutLayer);

    // ---- B：本物の時計 ----
    const pick = (multi[0] || brkTours[0]);
    if (pick) {
      const run = async (hold) => {
        ui.game = { state: pick.state, events: pick.events };
        const marks = {};
        const t0 = performance.now();
        let vis = null;
        let rect = null;
        const prevMotion = null;
        ui.show('tournament');
        const sec = $('.screen.tour');
        const mo = new MutationObserver(() => {
          const b = sec.getAttribute('data-fx-beat');
          if (b && marks[b] === undefined) {
            marks[b] = performance.now() - t0;
            if (b === 'brk') {
              if (hold) sec.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 31, isPrimary: true, button: 0, pointerType: 'touch', clientX: 20, clientY: 400 }));
              setTimeout(() => {
                const box = $('.brk__box', sec);
                vis = box && cs(box).visibility === 'visible' && Number(cs(box).opacity) > 0.2;
                const card = $('.brk__card', sec);
                if (card) { const r = card.getBoundingClientRect(); rect = { l: r.left, r: r.right, t: r.top, b: r.bottom }; }
              }, 400);
            }
          }
        });
        mo.observe(sec, { attributes: true, attributeFilter: ['data-fx-beat'] });
        await Promise.race([ui.screenBusy, sleep(9000)]);
        marks.end = performance.now() - t0;
        mo.disconnect();
        if (hold) sec.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 31, isPrimary: true, button: 0, pointerType: 'touch', clientX: 20, clientY: 400 }));
        const showMs = (marks['brk-end'] !== undefined ? marks['brk-end'] : marks.end) - marks.brk;
        const gone = !$('.brk', sec) || cs($('.brk__box', sec)).visibility === 'hidden';
        ui.beats.skip();
        return { marks, showMs, vis, rect, gone, end: marks.end };
      };
      const n = await run(false);
      if (marks0(n) === undefined) err('拍 brk が来ない');
      if (!(n.showMs > 0 && n.showMs <= 2000)) err('層の長さ ' + Math.round(n.showMs) + 'ms（2秒以内でない）');
      if (!n.vis) err('拍 brk のとき層が見えない');
      if (!n.gone) err('終わっても層が残る');
      if (n.rect && (n.rect.l < -1 || n.rect.r > W + 1 || n.rect.b > H + 1 || n.rect.t < -1)) err('カードが画面からはみ出す ' + JSON.stringify(n.rect));
      timeline.push('通常 層 ' + Math.round(n.showMs) + 'ms（結果→突破 ' + Math.round(n.marks.brk - n.marks.result) + 'ms、全体 ' + Math.round(n.end) + 'ms）');
      if (!reduced) {
        const h = await run(true);
        if (!(h.showMs < n.showMs / 2)) err('長押しで短くならない ' + Math.round(h.showMs) + 'ms（通常 ' + Math.round(n.showMs) + 'ms）');
        timeline.push('長押し 層 ' + Math.round(h.showMs) + 'ms（全体 ' + Math.round(h.end) + 'ms、HOLD.ms ' + ui.hold.HOLD.ms + '）');
      } else if (!(n.showMs < 1000)) err('動きを減らす設定で層 ' + Math.round(n.showMs) + 'ms');
      function marks0(r) { return r.marks.brk; }
    }
    out.push('B：' + (timeline.join(' / ') || '突破の年なし') + (reduced ? '（動きを減らす設定）' : ''));

    // ---- C：上限の札の数 ----
    let capMarks = 0;
    const capSeen = {};
    const checkMark = async (m, state) => {
      capMarks++;
      const reel = m.closest('.reel');
      const stat = reel.getAttribute('data-stat');
      const want = Dopa.engine.statCapOf(state.player, stat, state.mode);
      if (m.getAttribute('data-cap') !== String(want) || reel.getAttribute('data-cap') !== String(want)) err(stat + ' の data-cap ' + m.getAttribute('data-cap') + '（' + want + '）');
      const need = '能力の上限 ' + want + ' に届いた';
      let tip = null;
      for (let i = 0; i < 4 && !tip; i++) {
        ui.tip.close();
        reel.click();
        tip = ui.tip.current();
        if (!tip) await sleep(250);
      }
      if (!tip || tip.textContent.indexOf(need) < 0) err(stat + ' の文に「' + need + '」がない: ' + (tip && tip.textContent) + '（reel fx=' + reel.getAttribute('data-fx') + '）');
      ui.tip.close();
    };
    for (const s of spins) {
      const sp = s.events.find((e) => e.type === 'spin');
      if (!sp) continue;
      const cappedReels = sp.reels.filter((x) => x.capped);
      if (!cappedReels.length) continue;
      cappedReels.forEach((x) => {
        const cap = Dopa.engine.statCapOf(s.state.player, x.stat, s.state.mode);
        if (Math.abs(s.state.player.stats[x.stat] - cap) > 1e-6) err('capped なのに上限に届いていない ' + x.stat + ' ' + s.state.player.stats[x.stat] + '/' + cap);
        capSeen[cap] = (capSeen[cap] || 0) + 1;
      });
      if (capMarks < 40) {
        ui.game = { state: s.state, events: s.events };
        // 本物の spin のあとの描き方（app.js の ui.act の extra：fresh と spinGrade）
        ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(s.prev.career.stage, s.prev.career.year), played: true }));
        if (ui.playFx && ui.playFx.skip) ui.playFx.skip();
        ui.beats.skip();
        await sleep(300);
        const marksEl = $$('.reel .reel__mark--capped', app());
        if (marksEl.length !== cappedReels.length) {
          const seen = $$('.reel__mark', app()).map((m) => m.textContent + '@' + m.closest('.reel').getAttribute('data-stat'));
          err('札の数 ' + marksEl.length + '（capped ' + cappedReels.map((x) => x.stat).join(',') + '、phase ' + s.state.phase + '、events ' + s.events.map((e) => e.type).join(',') + '、画面の札 ' + seen.join(',') + '）');
        }
        for (const m of marksEl) await checkMark(m, s.state);
      }
    }
    // 突破した能力が120に届く場面：突破の年の直後の局面から、次のスピンの直前に、突破した能力と壁に近い能力を上限の少し下に置いて回す
    // （この確認の中だけの操作。伸び・半減・上限の判定はエンジンの step）
    for (const t of brkTours.slice(0, 6)) {
      let st = JSON.parse(JSON.stringify(t.state));
      const play = { policy: 'smart', mode: 'normal', forcedSchools: E, teammates: mates, name: ui.sampleName(1) };
      for (let g = 0; g < 80 && st.phase !== 'result'; g++) {
        const action = Dopa.sim.autoAction(st, play);
        if (action.type === 'spin') {
          const prev = JSON.parse(JSON.stringify(st));
          const p = prev.player;
          (p.breakthroughs || []).forEach((k) => { p.stats[k] = Math.max(p.stats[k], Dopa.engine.statCapOf(p, k, prev.mode) - 0.3); });
          const wallKeys = cfg.player.stats[p.kind].filter((k) => (p.breakthroughs || []).indexOf(k) < 0);
          wallKeys.sort((a, b) => p.stats[b] - p.stats[a]);
          if (wallKeys.length) p.stats[wallKeys[0]] = Math.max(p.stats[wallKeys[0]], cfg.modes[prev.mode].statCap - 0.3);
          const r = Dopa.engine.step(prev, action);
          const sp = r.events.find((e) => e.type === 'spin');
          const cr = sp ? sp.reels.filter((x) => x.capped) : [];
          if (cr.length) {
            cr.forEach((x) => {
              const cap = Dopa.engine.statCapOf(r.state.player, x.stat, r.state.mode);
              capSeen[cap] = (capSeen[cap] || 0) + 1;
              if (Math.abs(r.state.player.stats[x.stat] - cap) > 1e-6) err('capped なのに上限に届いていない（突破後）' + x.stat);
            });
            ui.game = { state: r.state, events: r.events };
            ui.show('play', ui.context({ fresh: true, spinGrade: Dopa.view.gradeLabel(prev.career.stage, prev.career.year), played: true }));
            if (ui.playFx && ui.playFx.skip) ui.playFx.skip();
            ui.beats.skip();
            await sleep(300);
            const me = $$('.reel .reel__mark--capped', app());
            if (me.length !== cr.length) err('突破後の札の数 ' + me.length + '（capped ' + cr.length + '）');
            for (const m of me) await checkMark(m, r.state);
            break;
          }
        }
        st = Dopa.engine.step(st, action).state;
      }
    }
    out.push('C：上限の札 ' + capMarks + '枚を確認、capped の上限の内訳 ' + JSON.stringify(capSeen));
    if (!capSeen[100]) err('上限100の札の場面がなかった');
    if (!capSeen[120]) err('上限120の札の場面がなかった');

    // ---- D：SS ----
    const ssResults = results.filter((st) => Object.keys(st.result.stats).some((k) => st.result.stats[k] > 100) || st.result.overall > 100);
    out.push('D：入団した選手 ' + results.length + '人のうち100超えの能力か総合のある選手 ' + ssResults.length + '人');
    if (!ssResults.length) err('100超えの選手が出なかった');
    const lum = (hex) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
      const n = parseInt(m[1], 16);
      return [n >> 16, (n >> 8) & 255, n & 255].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
    };
    const root = getComputedStyle(document.documentElement);
    const ink = root.getPropertyValue('--rank-SS-ink').trim();
    ['--rank-SS', '--rank-SS-2'].forEach((v) => {
      const c = root.getPropertyValue(v).trim();
      const a = lum(ink), b = lum(c);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) err(v + ' と文字の差 ' + ratio.toFixed(2));
      out.push('D：' + v + ' ' + c + ' 文字 ' + ink + ' 差 ' + ratio.toFixed(2) + ':1');
    });
    const checkRanks = (scope, where, player) => {
      const rows = $$('.stat[data-stat]', scope);
      rows.forEach((row) => {
        const k = row.getAttribute('data-stat');
        const v = player.stats[k];
        const badge = $('.rank', row);
        const want = Dopa.view.rank(v);
        if (!badge || badge.textContent !== want) err(where + ' ' + k + ' の札「' + (badge && badge.textContent) + '」（' + want + '）');
        else if (!badge.classList.contains('rank--' + want)) err(where + ' ' + k + ' の class');
        if (v <= 100 && badge && badge.textContent === 'SS') err(where + ' ' + k + ' 100以下に SS');
      });
      return rows.length;
    };
    let ssBadgesSeen = 0;
    const sPaint = (() => { const b = ui.rankBadge('S'); b.style.cssText = 'position:absolute;left:-999px'; app().appendChild(b); const p = cs(b).backgroundImage; b.remove(); return p; })();
    const ssPaint = (() => { const b = ui.rankBadge('SS'); b.style.cssText = 'position:absolute;left:-999px'; app().appendChild(b); const p = cs(b).backgroundImage; b.remove(); return p; })();
    if (sPaint === ssPaint) err('SS と S の地が同じ');
    for (const st of ssResults.slice(0, 6)) {
      ui.game = { state: st, events: [] };
      ui.setPlayers(saved.players.concat([st.result]));
      ui.show('result');
      ui.beats.skip();
      const n1 = checkRanks(app(), '結果', st.result);
      const ssCount = $$('.rank--SS', app()).length;
      ssBadgesSeen += ssCount;
      const big = $('.rank--big', app());
      if (big && big.textContent !== Dopa.view.rank(st.result.overall)) err('結果の総合の札 ' + big.textContent + '（' + Dopa.view.rank(st.result.overall) + '）');
      $$('.rank--SS', app()).forEach((b) => { if (cs(b).backgroundImage === sPaint) err('結果の SS が S と同じ地'); if (cs(b).color === 'rgb(16, 19, 28)') err('結果の SS の文字が濃い色'); });
      // 名鑑
      ui.show('roster');
      ui.beats.skip();
      const names = $$('.rank', app()).map((b) => b.textContent);
      const rosterSS = $$('.rank--SS', app()).length;
      const ev = Dopa.engine.teammateEval(st.result);
      if (ev.rank === 'SS' && !rosterSS) err('名鑑に SS の札がない（評価 SS の選手）: ' + names.join(','));
      ssBadgesSeen += rosterSS;
      out.push('D：結果 ' + n1 + '行・SS札 ' + ssCount + '、名鑑の評価 ' + ev.rank + '・SS札 ' + rosterSS);
    }
    out.push('D：SS の札を ' + ssBadgesSeen + '枚見た');

    // ---- E：球速 ----
    const vel = ui.velocityStat();
    const probe = (v, stage) => {
      const o = {}; o[vel] = v;
      const ul = ui.statList(o, 'pitcher', { stage });
      return $('.stat__kmh', ul).textContent;
    };
    const exp = (v, stage) => Dopa.view.velocityKmh(v, stage) + 'km/h';
    ['high', 'university', 'workHigh', 'workUniv'].forEach((stg) => {
      if (probe(120, stg) !== '170km/h') err(stg + ' 120→' + probe(120, stg));
      if (probe(100, stg) !== '160km/h') err(stg + ' 100→' + probe(100, stg));
      if (probe(60, stg) !== exp(60, stg)) err(stg + ' 60 の表示');
    });
    ['elementary', 'junior'].forEach((stg) => { out.push('E：' + stg + ' 60→' + probe(60, stg) + '・100→' + probe(100, stg)); });
    out.push('E：高校 100→' + probe(100, 'high') + '・120→' + probe(120, 'high'));

    // ---- F：モード選択 ----
    ui.params = Object.assign({}, ui.params, { seed: 4242 });
    ui.startNewGame(4242);
    if (ui.currentScreen() !== 'mode') err('モード選択の画面が出ない（' + ui.currentScreen() + '）');
    $$('[data-mode]', app()).forEach((b) => {
      if (/\d|上限/.test(b.textContent)) err('モード札に数字・上限「' + b.textContent + '」');
      if (b.querySelector('[data-cap], .mode-btn__cap')) err('モード札に data-cap');
    });
    const note = $('.mode-note', app());
    if (!note || note.textContent.indexOf('1回の伸びが少ない') < 0) err('モードの注が X4 の文でない: ' + (note && note.textContent));
    if (/上限|小粒/.test(app().textContent)) err('モード選択に「上限」「小粒」が残る');
    out.push('F：モード札 ' + $$('[data-mode]', app()).map((b) => b.textContent.replace(/\s+/g, '')).join(' / '));

    // ---- G：結果カードの見出しの下の文 ----
    const lineCounts = (node) => {
      const tops = []; const counts = [];
      const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        for (let i = 0; i < t.data.length; i++) {
          if (/\s/.test(t.data[i])) continue;
          range.setStart(t, i); range.setEnd(t, i + 1);
          const rect = range.getClientRects()[0];
          if (!rect) continue;
          let k = -1;
          for (let j = 0; j < tops.length; j++) if (Math.abs(tops[j] - rect.top) < rect.height / 2) k = j;
          if (k < 0) { tops.push(rect.top); counts.push(0); k = tops.length - 1; }
          counts[k]++;
        }
      }
      return counts;
    };
    const longName = '一二三四五六七八';
    const st0 = results[0];
    const gLines = [];
    for (const kind of ['saved', 'replaced', 'skipped', 'notsaved']) {
      const r0 = JSON.parse(JSON.stringify(st0.result));
      r0.name = longName;
      const stx = Object.assign({}, st0, { result: r0, player: Object.assign({}, st0.player, { name: longName }) });
      ui.game = { state: stx, events: [] };
      ui.setPlayers(kind === 'saved' || kind === 'replaced' ? saved.players.concat([r0]) : saved.players);
      ui.saveChoice = kind === 'replaced' ? { id: r0.id, kind: 'replaced', removedName: longName } : kind === 'skipped' ? { id: r0.id, kind: 'skipped' } : null;
      ui.show('result');
      ui.beats.skip();
      const sub = $('.result .head__sub');
      if (!sub) { err('結果カードの見出しの下の文がない'); continue; }
      const c = lineCounts(sub);
      gLines.push(kind + ':' + c.join('・') + '「' + sub.textContent + '」');
      if (c.slice(1).some((n) => n === 1)) err('結果の文（' + kind + '）に1字だけの行 ' + c.join('・') + '「' + sub.textContent + '」');
    }
    ui.saveChoice = null;
    out.push('G：' + gLines.join(' / '));

    // ---- H：演出中の引き直す ----
    ui.params = Object.assign({}, ui.params, { seed: 5151 });
    ui.startNewGame(5151);
    ui.act({ type: 'chooseMode', mode: 'normal' });
    const input = $('#create-name');
    input.value = 'リールH'; input.dispatchEvent(new Event('input'));
    $$('[data-position]:not([data-kind])', app())[0].click();
    $('[data-action="create"]', app()).click();
    const btn = $('[data-action="reroll"]', app());
    if (!btn) err('引き直すボタンがない');
    else {
      const sec = $('.screen.create', app());
      const off = btn.cloneNode(true);
      off.disabled = true; off.removeAttribute('data-action'); off.style.cssText = 'position:absolute;left:-999px';
      sec.appendChild(off);
      const onSig = (n) => [cs(n).opacity, cs(n).boxShadow, cs(n).cursor].join('|');
      const run = onSig(btn);
      const dis = onSig(off);
      if (sec.getAttribute('data-fx') === 'run') {
        if (run !== dis) err('演出中のボタン ' + run + '（disabled は ' + dis + '）');
        if (btn.getAttribute('aria-disabled') !== 'true') err('演出中に aria-disabled がない');
      } else err('演出が動いていない（data-fx=' + sec.getAttribute('data-fx') + '）');
      off.remove();
      ui.beats.skip();
      await sleep(500);
      const after = onSig(btn);
      if (cs(btn).opacity !== '1' || btn.hasAttribute('aria-disabled')) err('終わっても押せない見た目のまま ' + after);
      out.push('H：演出中 ' + run + ' ＝ disabled ' + dis + '、終わると ' + after);
    }
  } catch (e) {
    err('例外 ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' / ') : e));
  } finally {
    ui.beats.skip();
    ui.game = saved.game;
    try { ui.setPlayers(saved.players); } catch (e) { /* 見本の名鑑を戻す */ }
    ui.show('title');
  }
  return { ok: bad.length === 0, text: (bad.length ? 'NG ' + bad.slice(0, 14).join('\n  ') : 'OK') + '\n  ' + out.join('\n  ') + '\n  サイズ ' + W + 'x' + H + (reduced ? ' reduce' : ' normal') };
})();
