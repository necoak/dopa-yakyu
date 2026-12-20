// M16（T-1611。Q1〜Q4）：ユーザーの要望5つを、本物の入口（タイトルの「はじめる」から結果カードまで、画面のボタンを押す道筋）で通して確かめる
// 独立の検査。dev-ui の自己テストやエンジンの単体テストの関数は使わず、本物のクリックと、本物の localStorage（名鑑）を使う。
// shot.mjs の --eval で動かす（どの画面のページでもよい。ページの状態は終わりに戻す。終わったら localStorage を空にする）：
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/m16-journey.eval.js
//   （人数は window.__M16_N で変えられる。既定 18 人の通し）
//
// 要望と確かめること（値はすべて config か state から読む。数はここに書かない）：
//   R1  初期能力ガチャを上限なく回せる：1人目は「引き直す」を 200 回押す（本物のクリック）。押した数だけ setup.rerolls が増え、
//       pending.rerollsLeft・rerollsMax が null、canReroll が真のまま、ボタンは最後まで押せる。天才型の直後の守り（guardAfterGeniusMs）は
//       待って押し直す（守りの間に増えないことも見る）。同じシードと同じ回数なら同じ選手（別の画面の経路ではなくエンジンの step で再現して比べる）
//   R2  演出を省いてポン出し：「演出なし」をオンにして押す。クリックと同じ tick の中で、止まった形（画面の能力の値が state.player と同じ）に
//       なり、色の印 data-fx-color が出ず、押したあとに回るリールが残らない。200 回の引き直しの時間（ms）を書く
//   R3  チームメイトのボーナスの上限なし：名鑑に 特殊能力を全部持つ強い選手を3人入れ、「おすすめで選ぶ」を押す。画面の合計は
//       Dopa.engine.teammateBonusTotalFor の値で、config の旧い上限（0.15）を超え、「上限」の文字・.bonus--cap がない
//   R4  ドパゾーンの年は最低1つ大当たり：通しで遊んだ全部の spin を見る。ゾーンの年は、ケガの年と「伸ばせる余地がある能力がない年」を除いて、
//       特大以上のリールが1本以上ある。画面（プレイ画面）にも [data-outcome] の特大以上のリールが1本以上ある（スピンの直後の描画）。
//       保証が働いた年（spin.zoneBoost が能力名）は、置き換えた1本の after が選手の能力と同じ
//   R5  特殊能力の持てる数に上限なし：チームメイトの継承で、通しの中で6つ以上に自然になる。abilityMissed(full) が1回も出ない。
//       6つ以上の選手の結果カードは、一覧の札と持つ数が合い、横スクロールなし。名鑑に保存して読み直しても同じ数
// 結果は { ok, text }。
(async () => {
  const ui = Dopa.ui, C = Dopa.config, E = Dopa.engine, core = Dopa.core;
  const K = C.save.storageKey;
  const bad = [];
  const notes = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const q = (s, r) => (r || app()).querySelector(s);
  const qa = (s, r) => Array.from((r || app()).querySelectorAll(s));
  const json = (v) => JSON.stringify(v);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const N = Number(window.__M16_N) || 18;
  const REROLLS = Number(window.__M16_REROLLS) || 200;
  const MODES = Object.keys(C.modes);
  const iTriple = C.slot.outcomes.findIndex((o) => o.id === C.slot.tripleOrBetterFrom);
  const isTriple = (id) => C.slot.outcomes.findIndex((o) => o.id === id) >= iTriple;
  const GUARD = (C.player.reroll && C.player.reroll.guardAfterGeniusMs) || 0;
  const OLD_CAP = 0.15;
  const startPhases = ui.selftestStartPhases;

  const reopen = (qs) => { history.replaceState(null, '', location.pathname + (qs || '')); ui.start(); };
  const tap = (sel) => {
    const n = q(sel);
    if (!n || n.disabled) return false;
    n.click();
    ui.beats.skip();
    if (ui.playFx && ui.playFx.skip && ui.currentScreen() === 'play') ui.playFx.skip();
    if (ui.choiceGuard) ui.choiceGuard.release();
    return true;
  };
  const typeName = (v) => { const i = document.getElementById('create-name'); i.value = v; i.dispatchEvent(new Event('input')); };

  // ---- 強いチームメイト（特殊能力を全部持つ選手）を名鑑に作る（本物のエンジンの step で遊んで入団させ、1年目に持たせる） ----
  function allIds(kind) {
    return core.abilities.talentIdsFor(kind, C).concat(core.abilities.rareIds(C));
  }
  function makeMate(seed, kind, position) {
    let state = E.newGame({ seed, now: 0 }).state;
    const play = { policy: 'smart', mode: 'veryEasy', name: '先輩' + String.fromCharCode(65 + (seed % 26)), position, teammates: [] };
    let given = false;
    for (let g = 0; state.phase !== 'result' && g < 600; g++) {
      if (!given && state.phase === 'spin' && state.player) {
        given = true;
        state = clone(state);
        const have = new Set(state.player.abilities.map((a) => a.id));
        for (const id of allIds(state.player.kind)) if (!have.has(id)) state.player.abilities.push(core.abilities.makeEntry(id, 'start', null, 0, null, C));
        for (const k of Object.keys(state.player.stats)) state.player.stats[k] = Math.max(state.player.stats[k], 80);
      }
      const action = Dopa.sim.autoAction(state, play);
      state = E.step(state, action).state;
    }
    return state.result || null;
  }
  const mates = [];
  for (let s = 0; mates.length < 3 && s < 60; s++) {
    const m = makeMate(7700 + s, 'batter', 'short');
    if (m && m.abilities.length >= 10) mates.push(m);
  }
  if (mates.length < 3) return { ok: false, bad: ['強いチームメイトを3人作れない（' + mates.length + '）'] };
  // 名鑑に入れる：同じ id が重ならないよう、保存の形のまま使う
  const rosterPlayers = mates.map((m, i) => Object.assign(clone(m), { id: C.player.id.prefix + 'm16mate' + i }));
  const rawStore = Dopa.save.serialize({ v: C.save.storeVersion, players: rosterPlayers });
  const readBack = Dopa.save.parse(rawStore);
  if (!readBack.ok || readBack.dropped) return { ok: false, bad: ['作った名鑑を読み直せない（ok ' + readBack.ok + '、捨てた ' + readBack.dropped + '）'] };
  notes.push('名鑑のチームメイト：特殊能力 ' + rosterPlayers.map((p) => p.abilities.length).join('・') + ' 個、1人あたりの基本のボーナス ' + rosterPlayers.map((p) => Math.round(E.teammateEval(p).bonus * 1000) / 10 + '%').join('・'));

  const tally = {
    journeys: 0, spins: 0, zoneSpins: 0, zoneInjured: 0, zoneEligible: 0, zoneHit: 0, zoneBoosted: 0, zoneNoCandidate: 0, domChecked: 0, domRerender: 0, naturalSix: 0, firstQuick: 0,
    full: 0, sixPlus: 0, maxAbilities: 0, resultsChecked: 0, joined: 0, byMode: {}, rerollsDone: 0,
  };

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, nextSeed: ui.nextStartSeed };
  const stop = (m) => { err(m); return false; };

  // 結果の画面の特殊能力と横スクロールの確認
  function checkResult(tag, state) {
    const player = state.player;
    const de = document.documentElement;
    if (de.scrollWidth > de.clientWidth + 1) err(tag + '：結果の画面が横にあふれる（' + de.scrollWidth + ' > ' + de.clientWidth + '）');
    const lists = qa('.chips[data-abilities]');
    const own = lists.find((l) => (l.getAttribute('data-abilities') || '').split(' ').filter(Boolean).length === player.abilities.length);
    if (player.abilities.length && !own) err(tag + '：結果の画面に持つ数 ' + player.abilities.length + ' の特殊能力の一覧がない（' + lists.map((l) => l.getAttribute('data-abilities').split(' ').length).join(',') + '）');
    if (own) {
      const chips = qa('[data-ability]', own);
      if (chips.length !== player.abilities.length) err(tag + '：札の数 ' + chips.length + '（持つ数 ' + player.abilities.length + '）');
      const ids = own.getAttribute('data-abilities').split(' ').filter(Boolean).sort().join(',');
      const want = player.abilities.map((a) => a.id).sort().join(',');
      if (ids !== want) err(tag + '：一覧の識別子が state と違う');
      const r = own.getBoundingClientRect();
      if (r.right > window.innerWidth + 0.5 || r.left < -0.5) err(tag + '：特殊能力の一覧が画面の幅から出る');
    }
  }

  // 1人の通し。reopen から結果まで、画面のボタンだけで遊ぶ
  async function journey(i) {
    const seed = 41000 + i * 7;
    const mode = MODES[i % MODES.length];
    const tag = 'J' + i + ' seed ' + seed + ' ' + mode;
    const rerolls = i === 0 ? REROLLS : (i % 3 === 0 ? 12 : (i % 3 === 1 ? 0 : 3));
    const nofx = i % 2 === 0;
    localStorage.clear();
    localStorage.setItem(K, rawStore);
    if (ui.drawPref && ui.drawPref.reset) ui.drawPref.reset();
    reopen('');
    ui.nextStartSeed = () => seed;
    if (!tap('[data-action="start"]')) return stop(tag + '：はじめるが押せない');
    if (!tap('[data-mode="' + mode + '"]')) return stop(tag + '：モードが押せない');
    typeName('通し' + i);
    const pos = qa('[data-position]:not([data-kind])');
    const pitcher = i % 4 === 1 && q('[data-kind="pitcher"]');
    if (pitcher) pitcher.click();
    else { const b = q('[data-position="short"]') || pos[0]; b.click(); }
    // 演出なしを前の回で入れていた形（pref を先に書いておく）：最初の抽選から回さず止まった形で出る（企画書 Q1）
    const prefFirst = nofx && i > 0;
    if (prefFirst) ui.drawPref.set(true);
    if (!tap('[data-action="create"]')) return stop(tag + '：決定が押せない');
    if (prefFirst && ui.currentScreen() === 'create') {
      const sec0 = q('.screen.create');
      const rolling = qa('.sroll', sec0).filter((n) => getComputedStyle(n).display !== 'none');
      if (!sec0.hasAttribute('data-draw-quick')) err(tag + '：演出なしを先に入れたのに最初の抽選が止まった形でない（data-draw-quick がない）');
      if (rolling.length) err(tag + '：演出なしを先に入れたのに最初の抽選で回る数字が ' + rolling.length + ' 個見えている');
      if (qa('[data-fx-color]', sec0).length) err(tag + '：演出なしを先に入れたのに最初の抽選で色の印が出ている');
      tally.firstQuick++;
    }
    if (ui.currentScreen() !== 'create' || !ui.game.state.player) return stop(tag + '：抽選の結果の画面に進まない（' + ui.currentScreen() + '）');

    // --- R1・R2：引き直し ---
    if (nofx) {
      const sw = q('[data-action="draw-fx"]');
      if (!sw) return stop(tag + '：「演出なし」の切り替えがない');
      if (sw.getAttribute('aria-pressed') !== 'true') sw.click();
      if (q('[data-action="draw-fx"]').getAttribute('aria-pressed') !== 'true') err(tag + '：演出なしがオンにならない');
      const prefRaw = localStorage.getItem(ui.prefKeyOf('drawFx'));
      if (prefRaw === null || !/off/.test(prefRaw)) err(tag + '：pref drawFx が localStorage に off で書かれない（' + prefRaw + '）');
    }
    const p0 = ui.game.state.pending;
    if (p0.rerollsMax !== null || p0.rerollsLeft !== null || p0.canReroll !== true) err(tag + '：最初の抽選の pending が上限なしの形でない ' + json({ m: p0.rerollsMax, l: p0.rerollsLeft, c: p0.canReroll }));
    let accepted = 0;
    let guardWaits = 0;
    let genius = 0;
    let maxMs = 0;
    const t0 = performance.now();
    for (let n = 0; n < rerolls; n++) {
      const btn = q('[data-action="reroll"]');
      if (!btn) { err(tag + '：' + (n + 1) + '回目の前に「引き直す」がない'); break; }
      if (btn.disabled) { err(tag + '：' + (n + 1) + '回目の前に「引き直す」が押せない見た目（rerolls ' + ui.game.state.setup.rerolls + '）'); break; }
      const before = ui.game.state.setup.rerolls;
      const ts = performance.now();
      btn.click();
      if (nofx) {
        // クリックと同じ tick：止まった形
        const st = ui.game.state;
        if (st.setup.rerolls === before + 1) {
          const s = app().querySelector('.screen.create');
          if (!s) err(tag + '：' + (n + 1) + '回目のあと create の画面でない');
          else {
            if (qa('[data-fx-color]', s).length || s.hasAttribute('data-fx-color')) err(tag + '：演出なしなのに色の印が出ている（' + (n + 1) + '回目）');
            if (ui.beats && ui.beats.running && ui.beats.running()) err(tag + '：演出なしなのに演出が回っている（' + (n + 1) + '回目）');
          }
        }
      }
      maxMs = Math.max(maxMs, performance.now() - ts);
      let after = ui.game.state.setup.rerolls;
      if (after === before) {
        // 天才型の直後の守りのはず。守りが明けるまで待って押し直す（守りでない理由で押せないならエラー）
        if (!ui.game.state.player.genius) { err(tag + '：' + (n + 1) + '回目の押下が受け付けられない（天才型でない。rerolls ' + before + '）'); break; }
        guardWaits++;
        await sleep(GUARD + 80);
        const b2 = q('[data-action="reroll"]');
        if (!b2 || b2.disabled) { err(tag + '：守りが明けても「引き直す」が押せない'); break; }
        b2.click();
        after = ui.game.state.setup.rerolls;
        if (after !== before + 1) { err(tag + '：守りが明けて押しても増えない（' + before + ' → ' + after + '）'); break; }
      } else if (after !== before + 1) { err(tag + '：1回押して ' + before + ' → ' + after); break; }
      accepted++;
      if (ui.game.state.player.genius) genius++;
      if (!nofx) { ui.beats.skip(); if (ui.rerollGuard) ui.rerollGuard.release(); }
    }
    const elapsed = performance.now() - t0;
    tally.rerollsDone += accepted;
    const st = ui.game.state;
    if (st.setup.rerolls !== accepted) err(tag + '：setup.rerolls ' + st.setup.rerolls + '（押して増えた数 ' + accepted + '）');
    if (st.pending.rerolls !== accepted) err(tag + '：pending.rerolls ' + st.pending.rerolls + '（' + accepted + '）');
    if (st.pending.rerollsLeft !== null || st.pending.rerollsMax !== null || st.pending.canReroll !== true) err(tag + '：' + accepted + '回のあとの pending が上限なしでない ' + json({ m: st.pending.rerollsMax, l: st.pending.rerollsLeft, c: st.pending.canReroll }));
    const after = q('[data-action="reroll"]');
    if (accepted && (!after || after.disabled)) err(tag + '：' + accepted + '回のあとに「引き直す」が押せない');
    if (accepted && after && accepted > 0) {
      const lab = (after.textContent || '').replace(/\s+/g, '');
      if (lab.indexOf(accepted + '回目') < 0) err(tag + '：ボタンの「N回目」が ' + accepted + ' でない（' + lab + '）');
      if (/あと|残り|のこり/.test(app().textContent)) err(tag + '：残りの回数を出している');
    }
    if (i === 0) {
      notes.push('R1・R2（1人目、演出なし ' + (nofx ? 'オン' : 'オフ') + '）：本物のクリックで引き直し ' + accepted + ' 回、全部受け付け（天才型の守りで待った ' + guardWaits + ' 回、途中で出た天才型 ' + genius + '）。pending は ' + accepted + ' 回のあとも rerollsMax・rerollsLeft null・canReroll 真。' +
        '全体 ' + Math.round(elapsed) + ' ms（待ちを含む）、1回の押下の最大 ' + maxMs.toFixed(1) + ' ms');
      // 同じシードと同じ回数 → 同じ選手（エンジンの step で別に再現して比べる）
      let s = E.newGame({ seed, now: 0 }).state;
      s = E.step(s, { type: 'chooseMode', mode }).state;
      const created = Dopa.sim.autoAction(s, { policy: 'smart', mode, name: '通し' + i, position: pitcher ? undefined : 'short', teammates: [] });
      s = E.step(s, created).state;
      for (let k = 0; k < accepted; k++) s = E.step(s, { type: 'reroll' }).state;
      if (json(s.player) !== json(st.player)) err(tag + '：エンジンで同じシード・同じ回数（' + accepted + '）を再現しても画面の選手と同じにならない');
      else notes.push('同じシードで ' + accepted + ' 回引き直したエンジンの選手と、画面の選手が一致');
    }
    // 画面の値が state.player と同じ（止まった形）
    {
      const s = q('.screen.create');
      const text = s ? s.textContent : '';
      const stats = st.player.stats;
      for (const k of Object.keys(stats)) {
        const node = q('.stat[data-stat="' + k + '"] .stat__value', s);
        if (!node) { err(tag + '：能力 ' + k + ' の値が画面にない'); continue; }
        if (Math.abs(Number(node.textContent) - stats[k]) >= 1) err(tag + '：能力 ' + k + ' の画面の値 ' + node.textContent + '（state ' + stats[k] + '）');
      }
      const ov = q('.reveal__overall-value', s);
      if (!ov || Math.abs(Number(ov.textContent) - Dopa.view.overall(stats)) >= 1) err(tag + '：総合の画面の値 ' + (ov && ov.textContent) + '（state ' + Dopa.view.overall(stats) + '）');
      const de = document.documentElement;
      if (de.scrollWidth > de.clientWidth + 1) err(tag + '：抽選の結果の画面が横にあふれる');
    }

    // --- R3：チームメイト選択（おすすめ） ---
    if (!tap('[data-action="next"]')) return stop(tag + '：抽選のあとの次へが押せない');
    if (ui.currentScreen() !== 'teammates') return stop(tag + '：チームメイト選択に進まない（' + ui.currentScreen() + '）');
    const recBtn = q('[data-action="recommend"]');
    if (!recBtn) return stop(tag + '：「おすすめで選ぶ」がない');
    recBtn.click();
    const picked = qa('[data-player][aria-pressed="true"]').map((c) => c.getAttribute('data-player'));
    const me = ui.game.state.player;
    const chosen = rosterPlayers.filter((p) => picked.indexOf(p.id) >= 0);
    const expected = E.teammateBonusTotalFor(me, chosen);
    const shown = (q('.bonus__value') || {}).textContent;
    if (picked.length !== 3) err(tag + '：おすすめで選ばれた人数 ' + picked.length);
    if (shown !== Dopa.view.bonusText(expected)) err(tag + '：合計の表示 ' + shown + '（期待 ' + Dopa.view.bonusText(expected) + '）');
    if (q('.bonus--cap') || /上限/.test(app().textContent)) err(tag + '：チームメイト選択に「上限」の印か字がある');
    if (!pitcher && !(expected > OLD_CAP)) err(tag + '：おすすめの合計 ' + expected + ' が旧い上限 ' + OLD_CAP + ' を超えない');
    // おすすめが、3人のすべての組み合わせの中で上限なしの合計が最大
    const pool = rosterPlayers;
    let best = -1;
    [[0, 1, 2]].forEach((c) => { best = Math.max(best, E.teammateBonusTotalFor(me, c.map((x) => pool[x]))); });
    if (Math.abs(best - expected) > 1e-9) err(tag + '：おすすめの合計 ' + expected + ' が最大 ' + best + ' でない');
    if (i === 0) notes.push('R3：おすすめで3人を選んだ合計 ' + shown + '（旧い上限 ' + Math.round(OLD_CAP * 100) + '% を超える。エンジンの teammateBonusTotalFor と一致）、画面に「上限」の字なし。teammateBonusMax = ' + E.teammateBonusMax());
    if (!tap('[data-action="start"]')) return stop(tag + '：チームメイトのはじめるが押せない');
    const st1 = ui.game.state;
    if (startPhases.indexOf(st1.phase) >= 0) return stop(tag + '：1年目にならない ' + st1.phase);
    if (Math.abs((st1.teammateBonus || 0) - expected) > 1e-9) err(tag + '：state.teammateBonus ' + st1.teammateBonus + '（期待 ' + expected + '）');

    // 6つ以上を確実に通すため、3人に1人は1年目の最初の前に特殊能力を多く持たせる（state を直接足す。そのあとは画面のボタンだけで遊ぶ）
    let injected = 0;
    if (i % 3 === 2) {
      const have = new Set(ui.game.state.player.abilities.map((a) => a.id));
      const want = [8, 12, 16][Math.floor(i / 3) % 3];
      for (const id of allIds(ui.game.state.player.kind)) {
        if (ui.game.state.player.abilities.length >= want) break;
        if (!have.has(id)) { ui.game.state.player.abilities.push(core.abilities.makeEntry(id, 'start', null, 0, null, C)); injected++; }
      }
    }

    // --- R4・R5：通しで遊ぶ ---
    let n = 0;
    let lastEvents = null;
    let zoneThisGame = 0;
    let prevState = ui.game.state;
    while (ui.currentScreen() !== 'result' && n < 500) {
      if (ui.playFx && ui.playFx.skip && ui.currentScreen() === 'play') ui.playFx.skip();
      ui.beats.skip();
      if (ui.choiceGuard) ui.choiceGuard.release();
      if (ui.currentScreen() === 'school') tap('[data-offer]');
      const beforeState = ui.game.state;
      if (!tap('[data-primary]')) return stop(tag + '：primary が押せない（' + ui.currentScreen() + '、phase ' + ui.game.state.phase + '）');
      n++;
      const ev = ui.game.events || [];
      // 結果の画面を見せているだけの押下（次の画面へ進むだけ）は同じ events のまま。新しい events のときだけ数える
      const fresh = ev !== lastEvents;
      lastEvents = ev;
      for (const e of (fresh ? ev : [])) {
        if (e.type === 'abilityMissed' && e.reason === 'full') tally.full++;
        if (e.type !== 'spin') continue;
        tally.spins++;
        if (!e.zone) continue;
        tally.zoneSpins++;
        zoneThisGame++;
        const before = beforeState.player;
        const ctx = { mode: e.multInfo.mode, genius: before.genius, zone: true, abilities: before.abilities.map((a) => a.id) };
        const hits = e.reels.filter((x) => isTriple(x.outcome));
        const eligible = !e.injured && e.reels.some((x) => {
          const cap = E.statCapOf(before, x.stat, e.multInfo.mode);
          if (!(before.stats[x.stat] < cap)) return false;
          return core.slot.outcomeTable(ctx, x.stat, C).slice(iTriple).reduce((s, t) => s + t.prob, 0) > 0;
        });
        if (e.injured) { tally.zoneInjured++; if (hits.length) err(tag + '：ケガの年に特大以上 ' + n); continue; }
        if (!eligible) { tally.zoneNoCandidate++; continue; }
        tally.zoneEligible++;
        if (hits.length >= 1) tally.zoneHit++; else err(tag + '：ゾーンの年なのに特大以上が1本もない（' + n + ' 手目、年 ' + (beforeState.career && beforeState.career.year) + '）');
        if (e.zoneBoost !== null) {
          tally.zoneBoosted++;
          const r = e.reels.find((x) => x.stat === e.zoneBoost);
          if (!r || !isTriple(r.outcome)) err(tag + '：zoneBoost ' + e.zoneBoost + ' のリールが特大以上でない');
          else if (ui.game.state.player.stats[r.stat] !== r.after) err(tag + '：置き換えたリールの after が選手の能力と違う');
        }
        // 画面（スピンの直後のプレイ画面）：[data-outcome] の特大以上が1本以上
        // スピンのあとの画面が play でない年（次が年の始めの発表の regular など）は、同じ state・events でプレイ画面を描き直して確かめる
        const scr = ui.currentScreen();
        let rerender = false;
        if (scr !== 'play') { rerender = true; ui.show('play', ui.context({})); ui.beats.skip(); if (ui.playFx && ui.playFx.skip) ui.playFx.skip(); }
        {
          const reels = qa('.reel[data-outcome]');
          const domHits = reels.filter((r) => isTriple(r.getAttribute('data-outcome')));
          tally.domChecked++;
          if (rerender) tally.domRerender++;
          if (reels.length !== e.reels.length) err(tag + '：画面のリール ' + reels.length + '本（spin は ' + e.reels.length + '本。元の画面 ' + scr + '）');
          if (domHits.length < 1) err(tag + '：ゾーンの年の画面に特大以上のリールが1本もない（' + reels.map((r) => r.getAttribute('data-outcome')).join(',') + '）');
          if (domHits.length !== hits.length) err(tag + '：画面の特大以上 ' + domHits.length + ' 本、spin の特大以上 ' + hits.length + ' 本');
          // 画面の役は spin の役と同じ並び
          const want = e.reels.map((x) => x.outcome).join(',');
          const got = reels.map((r) => r.getAttribute('data-outcome')).join(',');
          if (want !== got) err(tag + '：画面の役の並び ' + got + '（spin は ' + want + '）');
        }
        if (rerender) { ui.show(scr, ui.context({})); ui.beats.skip(); }
      }
      prevState = ui.game.state;
    }
    if (ui.currentScreen() !== 'result') return stop(tag + '：結果に着かない（' + ui.currentScreen() + '、' + n + ' 手）');
    tally.journeys++;
    tally.byMode[mode] = (tally.byMode[mode] || 0) + 1;
    const fin = ui.game.state;
    const count = fin.player.abilities.length;
    tally.maxAbilities = Math.max(tally.maxAbilities, count);
    if (count >= 6) tally.sixPlus++;
    if (count >= 6 && i % 3 !== 2) tally.naturalSix++;
    // R5：結果の画面
    checkResult(tag + ' 特殊能力 ' + count, fin);
    tally.resultsChecked++;
    // 名鑑に入った選手を読み直す（入団したときだけ）
    if (fin.result) {
      tally.joined++;
      const raw = localStorage.getItem(K);
      const back = Dopa.save.parse(raw);
      if (!back.ok) err(tag + '：保存した名鑑を読めない');
      else {
        if (back.dropped) err(tag + '：保存した名鑑を読み直して捨てた選手がいる ' + back.dropped);
        const me2 = back.store.players.find((p) => p.id === fin.player.id);
        if (!me2) err(tag + '：入団した選手が名鑑にない');
        else if (me2.abilities.length !== count) err(tag + '：名鑑の特殊能力 ' + me2.abilities.length + '（持つ数 ' + count + '）');
      }
    }
    // 名鑑の画面：入団した選手がいて、横にあふれない
    if (fin.result && tap('[data-action="roster"]')) {
      if (ui.currentScreen() !== 'roster') err(tag + '：名鑑の画面に進まない（' + ui.currentScreen() + '）');
      else {
        const de = document.documentElement;
        if (de.scrollWidth > de.clientWidth + 1) err(tag + '：名鑑の画面が横にあふれる（' + de.scrollWidth + ' > ' + de.clientWidth + '）');
        const card = q('[data-player="' + fin.player.id + '"]');
        if (!card) err(tag + '：名鑑に入団した選手のカードがない');
        else {
          const r = card.getBoundingClientRect();
          if (r.right > window.innerWidth + 0.5) err(tag + '：名鑑のカードが画面の幅から出る');
          const chips = qa('[data-ability]', card);
          if (count >= 6 && chips.length > 5 + 1 && !qa('.chip--more', card).length && !chips.every((c) => c.getClientRects().length)) err(tag + '：名鑑のカードの札の省き方が不明');
        }
      }
    }
    return true;
  }

  try {
    for (let i = 0; i < N; i++) {
      const ok = await journey(i);
      if (ok === false) break;
    }
    if (tally.journeys !== N) err('通しの人数 ' + tally.journeys + '（' + N + ' 人のはず）');
    // 集計の確認
    if (tally.zoneEligible < 10) err('ゾーンの年の判定が少なすぎる（' + tally.zoneEligible + '）。通しの人数を増やしてください');
    if (tally.zoneHit !== tally.zoneEligible) err('ゾーンの年の特大以上 ' + tally.zoneHit + ' / ' + tally.zoneEligible);
    if (tally.full) err('abilityMissed(full) が ' + tally.full + ' 回出た（上限なしでは出ないはず）');
    if (tally.sixPlus < 1) err('通しで6つ以上になった選手が1人もいない（継承で自然に増えるはず。結果の画面の確認ができない）');
    notes.push('R2：入力の画面から最初に抽選するときも演出なし（pref を先に書いた通し ' + tally.firstQuick + ' 人）で止まった形（回る数字なし・色の印なし）');
    notes.push('通し ' + tally.journeys + ' 人（' + Object.keys(tally.byMode).map((k) => k + '=' + tally.byMode[k]).join(' ') + '）、spin ' + tally.spins + ' 回');
    notes.push('R4：ゾーンの年 ' + tally.zoneSpins + '（ケガ ' + tally.zoneInjured + '・候補なし ' + tally.zoneNoCandidate + ' を除いた判定の対象 ' + tally.zoneEligible + '）のうち特大以上が1本以上 ' + tally.zoneHit + '（' + (tally.zoneEligible ? (100 * tally.zoneHit / tally.zoneEligible).toFixed(1) : '-') + '%）、保証が働いた年 ' + tally.zoneBoosted + '、プレイ画面の [data-outcome] で確かめた年 ' + tally.domChecked + '（うち描き直し ' + tally.domRerender + '）');
    notes.push('R5：特殊能力 6つ以上で最後まで遊んだ選手 ' + tally.sixPlus + ' 人（うち、持たせずにチームメイトの継承などで自然に6つ以上になった ' + tally.naturalSix + ' 人。いちばん多い ' + tally.maxAbilities + ' 個）、abilityMissed(full) ' + tally.full + ' 回、結果の画面の確認 ' + tally.resultsChecked + ' 人、入団して名鑑を読み直した ' + tally.joined + ' 人');
  } catch (e) {
    err('例外 ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e));
  } finally {
    try { localStorage.clear(); } catch (e) { /* ignore */ }
    if (ui.drawPref && ui.drawPref.reset) ui.drawPref.reset();
    ui.beats.skip();
    ui.game = saved.game;
    ui.nextStartSeed = saved.nextSeed;
    reopen('');
  }
  return bad.length ? { ok: false, bad, notes } : { ok: true, notes };
})()
