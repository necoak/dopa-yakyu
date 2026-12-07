// M10（T-1005）：「前回と同じ設定」と「おまかせ」を、本物の localStorage（クエリなしで開いたときの経路）で通して確かめる。
//   node tools/shot.mjs title --no-build --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/real-storage-m10.eval.js
// real-storage.eval.js と同じ作り（history.replaceState でクエリを消して ui.start() を呼び直す＝開き直し）。終わったら localStorage を空にする。
// 確かめること：
//  1. 初回はタイトルにボタンがない。1回目をふつうに始め、モード選択・入力・抽選・チームメイト選択のあいだは書かれず、1年目が始まった直後に書かれる
//     （選手の保存 dopadama.v1 と .bak は変わらない）
//  2. 開き直すと「前回と同じ設定で」と中身の1行。押すとモード・名前・守備位置が同じで、選手 id と seed が違う抽選の結果。
//     チームメイトは選んだ形（名鑑にいる人だけ）。戻る：結果→入力→モード選択→タイトル。1年目が始まったあとは戻れない
//  3. 名鑑から1人消す（画面の削除ボタン）→開き直し→知らせ（data-missing）と選んだ形
//  4. 壊れた・版違い・文字数超過・teammates が文字列などの前回の設定（エンジンの parseLastSetup と同じ判定でボタンが出る／出ない。どれもふつうに遊べる）
//  5. localStorage が使えない・前回の設定のキーだけ読み書きで例外でも遊べる
//  6. 確認用の ?seed=N は前回の設定のキーに触れない（読みも書きも0回）
//  7. 押す回数（タイトルから1年目まで）：ふつうの始め方と前回と同じ設定。seed 1〜30
//  8. おまかせ：押すたびに別の名前、validateName を通る、state は変わらない、書き直せる
//  9. 前回の設定で始める途中の例外はふつうのモード選択から
// 結果は { ok, text }。
(async () => {
  const ui = Dopa.ui, C = Dopa.config, K = C.save.storageKey, LK = ui.prefKeyOf('last'), BAK = ui.backupKeyOf(K);
  const out = [], bad = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const q = (s) => app().querySelector(s);
  const qa = (s) => Array.from(app().querySelectorAll(s));
  const reopen = (qs) => { history.replaceState(null, '', location.pathname + (qs || '')); ui.start(); };
  const json = (v) => JSON.stringify(v);
  let taps = 0;
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('button')) taps++; }, true);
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
  const setSeed = (fn) => { ui.nextStartSeed = fn; };
  const origSeed = ui.nextStartSeed;
  const startPhases = ui.selftestStartPhases;
  const picks = (root) => Array.from((root || app()).querySelectorAll('[data-player][aria-pressed="true"]')).map((c) => c.getAttribute('data-player'));
  const lastRaw = () => localStorage.getItem(LK);
  const lastOk = (raw) => Dopa.save.parseLastSetup(raw);
  const mkLast = (o) => json(Object.assign({ v: 1, mode: 'easy', name: 'ふつう', position: 'short', teammates: [] }, o));

  // ふつうの始め方：タイトルの「はじめる」→ モード → 名前・守備位置 → 決定 → 次へ → チームメイト（pickN 枚）→ 1年目。押した数を返す
  function normalStart(o) {
    const t0 = taps;
    let cardTaps = 0;
    if (!tap('[data-action="start"]')) return { error: 'はじめるが押せない' };
    if (!tap('[data-mode="' + o.mode + '"]')) return { error: 'モードが押せない' };
    if (o.omakase) { if (!tap('[data-action="omakase"]')) return { error: 'おまかせが押せない' }; } else typeName(o.name);
    if (!tap('[data-position="' + o.position + '"]')) return { error: '守備位置が押せない' };
    if (!tap('[data-action="create"]')) return { error: '決定が押せない' };
    if (!tap('[data-action="next"]')) return { error: '抽選のあとの次へが押せない' };
    const cards = qa('[data-player]');
    for (let i = 0; i < Math.min(o.pickN || 0, cards.length); i++) { cards[i].click(); cardTaps++; }
    const mid = lastRaw();
    if (!tap('[data-action="start"]')) return { error: 'チームメイトのはじめるが押せない' };
    const st = ui.game.state;
    return { total: taps - t0, cardTaps, base: taps - t0 - cardTaps, state: st, beforeStartRaw: mid, error: startPhases.indexOf(st.phase) >= 0 ? '1年目にならない ' + st.phase : null };
  }
  function lastStart(setup) {
    const t0 = taps;
    if (!tap('[data-action="last"]')) return { error: '前回と同じ設定でが押せない' };
    const first = ui.game.state;
    if (!tap('[data-action="next"]')) return { error: '抽選のあとの次へが押せない', state: first };
    const t1 = taps;
    const preset = picks();
    const note = q('.tm__last-note');
    if (!tap('[data-action="start"]')) return { error: 'チームメイトのはじめるが押せない' };
    const st = ui.game.state;
    return { total: taps - t0, state: st, reveal: first, preset, note, error: startPhases.indexOf(st.phase) >= 0 ? '1年目にならない ' + st.phase : null, t1 };
  }
  // 結果カードまで主ボタンで進める（selftestPlay のタイトル以降の部分。開始点が違うだけ）
  function finishFromYear1() {
    let n = 0;
    while (ui.currentScreen() !== 'result' && n < 400) {
      if (ui.playFx && ui.playFx.skip && ui.currentScreen() === 'play') ui.playFx.skip();
      ui.beats.skip();
      if (ui.choiceGuard) ui.choiceGuard.release();
      if (ui.currentScreen() === 'school') tap('[data-offer]');
      if (!tap('[data-primary]')) return 'primary 押せず ' + ui.currentScreen();
      n++;
    }
    return ui.currentScreen() === 'result' ? null : '結果に着かない';
  }

  const saved = { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus };
  const players3 = Dopa.fixtures.samplePlayers(5, 3);
  const ids3 = players3.map((p) => p.id);
  const rawStore = Dopa.save.serialize({ v: C.save.storeVersion, players: players3 });
  try {
    // ---- 1. 初回 → 1回目 ----
    localStorage.clear();
    localStorage.setItem(K, rawStore);
    reopen('');
    if (ui.saveStatus.mode !== 'local') err('1: 保存の状態 ' + ui.saveStatus.mode);
    if (q('[data-action="last"]') || q('[data-last-summary]')) err('1: 前回の設定がないのにボタンがある');
    if (lastRaw() !== null) err('1: 前回のキーが最初からある');
    setSeed(() => 101);
    const NAME = 'ゼンカイ球児', POS = 'short', MODE = 'easy';
    const r1 = normalStart({ mode: MODE, name: NAME, position: POS, pickN: 2 });
    if (r1.error) err('1: ' + r1.error);
    else {
      if (r1.beforeStartRaw !== null) err('1: 1年目の前に前回の設定が書かれた ' + r1.beforeStartRaw);
      const parsed = lastOk(lastRaw());
      const tmIds = r1.state.teammates.map((t) => t.id);
      if (!parsed.ok) err('1: 1年目が始まっても読める前回の設定がない ' + lastRaw());
      else {
        const s = parsed.setup;
        if (s.mode !== MODE || s.name !== NAME || s.position !== POS || json(s.teammates) !== json(tmIds) || tmIds.length !== 2) err('1: 書かれた設定が違う ' + lastRaw());
      }
      if (localStorage.getItem(K) !== rawStore) err('1: 選手の保存 dopadama.v1 が変わった');
      if (localStorage.getItem(BAK) !== null) err('1: .bak ができた');
      if (q('[data-action="back"]')) err('1: 1年目が始まったあとに「‹」がある');
      out.push('1. 初回はボタンなし → ふつうに始める → 1年目の前は書かれず、1年目の直後に書かれた（' + lastRaw() + '）。dopadama.v1 は不変・.bak なし・「‹」なし');
    }
    const firstState = r1.state;
    const firstRaw = lastRaw();

    // ---- 2. 開き直し → 前回と同じ設定で ----
    reopen('');
    const btn = q('[data-action="last"]'), sum = q('[data-last-summary]');
    if (!btn || !sum) err('2: 開き直してもボタンか中身の1行がない');
    else {
      const t = sum.textContent;
      out.push('2. 開き直し：ボタン「' + btn.textContent.replace(/\s+/g, ' ').trim() + '」、中身の1行 [data-last-summary]「' + t + '」');
      if (t.indexOf(NAME) < 0 || t.indexOf(ui.modeLabel(MODE)) < 0 || t.indexOf(ui.positionLabel(POS)) < 0 || t.indexOf('2人') < 0) err('2: 中身の1行にモード・名前・ポジション・人数がない「' + t + '」');
      if (btn.querySelector('[data-action]') || q('[data-action="start"]') === btn) err('2: 「はじめる」と取り違えやすい');
    }
    setSeed(() => 202);
    // 戻る（D-070）：結果 → 入力 → モード選択 → タイトル。先に押して抽選の結果を確かめる
    if (!tap('[data-action="last"]')) err('2: 前回と同じ設定でが押せない');
    else {
      const st = ui.game.state;
      if (ui.currentScreen() !== 'create' || !q('.reveal')) err('2: 抽選の結果にならない（' + ui.currentScreen() + '）');
      if (st.phase !== 'teammates' || st.mode !== MODE || st.player.name !== NAME || st.player.position !== POS) err('2: 設定が違う ' + st.phase + '/' + st.mode + '/' + st.player.name + '/' + st.player.position);
      if (st.player.id === firstState.player.id) err('2: 選手 id が前回と同じ');
      if (st.seed === firstState.seed) err('2: seed が前回と同じ');
      if (json(st.player.initialStats) === json(firstState.player.initialStats)) out.push('2: （注）初期能力が前回と同じ（seed が違うのに偶然）');
      out.push('2. 押す → 抽選の結果（モード ' + st.mode + '・名前 ' + st.player.name + '・守備位置 ' + st.player.position + '）。選手 id ' + firstState.player.id + ' → ' + st.player.id + '、seed ' + firstState.seed + ' → ' + st.seed + '、初期能力 ' + json(firstState.player.initialStats) + ' → ' + json(st.player.initialStats));
      tap('[data-action="back"]');
      const inp = document.getElementById('create-name'), pressed = q('.pos-btn[aria-pressed="true"]');
      if (ui.game.state.phase !== 'create' || !inp || inp.value !== NAME || !pressed || pressed.getAttribute('data-position') !== POS) err('2: 結果の「‹」で入力（前回の名前と守備位置）にならない');
      tap('[data-action="back"]');
      if (ui.game.state.phase !== 'mode' || ui.currentScreen() !== 'mode') err('2: 入力の「‹」でモード選択にならない ' + ui.currentScreen());
      tap('[data-action="back"]');
      if (ui.currentScreen() !== 'title') err('2: モード選択の「‹」でタイトルにならない ' + ui.currentScreen());
      if (!q('[data-action="last"]')) err('2: 戻ったタイトルにボタンがない');
      // 戻ったタイトルからふつうの「はじめる」：入力欄は空・チームメイトは前回の形にならない（lastRun が消える）
      tap('[data-action="start"]');
      tap('[data-mode="normal"]');
      const inp2 = document.getElementById('create-name');
      if (inp2.value !== '') err('2: ふつうの「はじめる」の入力欄が空でない「' + inp2.value + '」');
      tap('[data-position]');
      typeName('ふつう2');
      tap('[data-action="create"]');
      tap('[data-action="next"]');
      if (picks().length !== 0 || q('.tm__last-note')) err('2: ふつうの「はじめる」のチームメイトが選んだ形になっている ' + json(picks()));
      out.push('2. 戻る：結果 → 入力（名前「' + NAME + '」・' + POS + '）→ モード選択 → タイトルと戻れた。ふつうの「はじめる」は入力が空・チームメイトは何も選ばれない');
    }
    // 前回と同じ設定 → 結果 → 次へ → チームメイトが選んだ形 → 戻る → 次へ → 1年目
    reopen('');
    const rl = lastStart();
    if (rl.error) err('2: ' + rl.error);
    else {
      if (json(rl.preset) !== json(r1.state.teammates.map((t) => t.id))) err('2: チームメイトが前回の形でない ' + json(rl.preset));
      if (rl.note) err('2: 全員いるのに知らせが出る');
      if (json(rl.state.teammates.map((t) => t.id)) !== json(r1.state.teammates.map((t) => t.id))) err('2: 1年目のチームメイトが違う');
      if (q('[data-action="back"]')) err('2: 1年目に「‹」がある');
      const raw2 = lastRaw();
      const p2 = lastOk(raw2);
      if (!p2.ok || p2.setup.name !== NAME || json(p2.setup.teammates) !== json(rl.state.teammates.map((t) => t.id))) err('2: 前回と同じ設定で始めたあとの書き込みが違う ' + raw2);
      out.push('2. 前回と同じ設定で1年目まで：押した数 ' + rl.total + '回、チームメイト ' + json(rl.preset) + '（選んだ形）、知らせなし、書き込みは同じ設定');
    }

    // ---- 3. 名鑑から1人消す ----
    reopen('');
    tap('[data-action="roster"]');
    const delId = firstState.teammates[1].id;
    const dbtn = () => q('[data-player="' + delId + '"] [data-action="delete"]');
    if (!dbtn()) err('3: 名鑑に削除ボタンがない');
    else { dbtn().click(); dbtn().click(); }
    reopen('');
    if (ui.hasPlayer(delId)) err('3: 消した選手が戻っている');
    if (!q('[data-action="last"]')) err('3: ボタンが消えた');
    const rm = lastStart();
    if (rm.error) err('3: ' + rm.error);
    else {
      const note = rm.note;
      const want = [firstState.teammates[0].id];
      if (json(rm.preset) !== json(want)) err('3: 選んだ形が ' + json(rm.preset) + '（' + json(want) + '）');
      if (!note) err('3: いない人の知らせがない');
      else {
        if (note.getAttribute('data-missing') !== '1') err('3: data-missing ' + note.getAttribute('data-missing'));
        out.push('3. 名鑑から1人消す → 知らせ「' + note.textContent.replace(/\s+/g, '') + '」(data-missing=' + note.getAttribute('data-missing') + ')、選んだ形 ' + json(rm.preset));
      }
      if (json(rm.state.teammates.map((t) => t.id)) !== json(want)) err('3: 1年目のチームメイトが ' + json(rm.state.teammates.map((t) => t.id)));
      const p3 = lastOk(lastRaw());
      out.push('3. 1年目が始まったあとの前回の設定のチームメイト ' + (p3.ok ? json(p3.setup.teammates) : 'NG'));
    }
    // 名鑑が空になった場合（全員消す）
    localStorage.setItem(K, Dopa.save.serialize({ v: C.save.storeVersion, players: [] }));
    reopen('');
    const none = lastStart();
    if (none.error) err('3: 名鑑が空：' + none.error);
    else {
      out.push('3. 名鑑が空：知らせ ' + (none.note ? '「' + none.note.textContent.replace(/\s+/g, '') + '」(data-missing=' + none.note.getAttribute('data-missing') + ')' : 'なし') + '、選んだ数 ' + none.preset.length + '、1年目まで進めた');
    }

    // ---- 4. 壊れた・版違い ----
    localStorage.clear();
    localStorage.setItem(K, rawStore);
    const cases = [
      ['JSON でない', '{"v":1,"mode":', false],
      ['空文字', '', false],
      ['null', 'null', false],
      ['配列', '[]', false],
      ['数', '5', false],
      ['v: 2', mkLast({ v: 2 }), false],
      ['v が文字', mkLast({ v: '1' }), false],
      ['知らないモード', mkLast({ mode: 'hell' }), false],
      ['9文字の名前', mkLast({ name: 'あいうえおかきくけ' }), false],
      ['空の名前', mkLast({ name: '' }), false],
      ['知らない守備位置', mkLast({ position: 'goalkeeper' }), false],
      ['teammates が文字列', mkLast({ teammates: 'abc' }), 'engine'],
      ['teammates が数', mkLast({ teammates: 5 }), 'engine'],
      ['teammates がない', json({ v: 1, mode: 'easy', name: 'ふつう', position: 'short' }), 'engine'],
      ['teammates に変な id（悪い分だけ捨てる）', mkLast({ teammates: ['zzz', ids3[0], ids3[0], 5, null] }), true],
      ['知らないキーつき', mkLast({ evil: '<img src=x onerror=alert(1)>' }), true],
    ];
    const caseOut = [];
    for (const [label, raw, expect] of cases) {
      localStorage.setItem(LK, raw);
      reopen('');
      const want = lastOk(raw).ok;
      const has = !!q('[data-action="last"]');
      if (expect === true && !want) err('4: ' + label + '：エンジンは読めない');
      if (expect === false && want) err('4: ' + label + '：エンジンが読めてしまう');
      if (has !== want) err('4: ' + label + '：ボタン ' + has + '／エンジン ' + want);
      let note = has ? '「' + q('[data-last-summary]').textContent + '」' : 'ボタンなし';
      if (has) {
        if (q('#app img, #app [onerror]')) err('4: ' + label + '：画面に注入された要素');
        const rr = lastStart();
        if (rr.error) err('4: ' + label + '：' + rr.error);
        else {
          const e = finishFromYear1();
          if (e) err('4: ' + label + '：遊べない ' + e);
        }
      } else {
        const p = ui.selftestPlay({ name: 'こわれ' });
        if (!p.ok) err('4: ' + label + '：遊べない ' + p.error);
      }
      const rawAfter = lastRaw();
      if (!lastOk(rawAfter).ok) err('4: ' + label + '：遊んだあとも読めない前回の設定が残る ' + rawAfter);
      caseOut.push(label + ' → ' + note);
      if (localStorage.getItem(K) === null) err('4: ' + label + '：選手の保存が消えた');
    }
    out.push('4. 壊れた・版違いの前回の設定 ' + cases.length + ' 通り（どれもエンジンの parseLastSetup と同じ判定、遊べた、遊んだあとは読める設定に上書き）：\n   ' + caseOut.join('\n   '));
    // 壊れたデータを読んだだけでは書き換えない（タイトルを開くだけ）
    localStorage.setItem(LK, '{"v":1,');
    reopen('');
    if (lastRaw() !== '{"v":1,') err('4: 開くだけで壊れた前回の設定が書き換わった');
    // 選手の保存が壊れているとき（dopadama.v1）の前回の設定は、前回のチームメイトを探せないので空の名鑑として出す
    localStorage.setItem(K, '{"v":1,"players":[');
    localStorage.setItem(LK, mkLast({ teammates: [ids3[0]] }));
    reopen('');
    if (!q('[data-action="last"]')) err('4: 選手の保存が壊れているとき、前回のボタンが出ない（遊びは続けられるはず）');
    else {
      const rz = lastStart();
      if (rz.error) err('4: 選手の保存が壊れているとき ' + rz.error);
      else out.push('4. 選手の保存（dopadama.v1）が壊れているとき：ボタンは出て、1年目まで進める（チームメイト ' + rz.preset.length + '人、知らせ ' + (rz.note ? 'あり' : 'なし') + '）。dopadama.v1 は元のまま ' + (localStorage.getItem(K) === '{"v":1,"players":[' ? 'OK' : 'NG'));
      if (localStorage.getItem(K) !== '{"v":1,"players":[') err('4: 選手の保存が壊れているときに書き換わった');
    }
    localStorage.setItem(K, rawStore);

    // ---- 5. localStorage が使えない ----
    localStorage.clear();
    localStorage.setItem(K, rawStore);
    localStorage.setItem(LK, mkLast({ teammates: [ids3[0]] }));
    let unavailable = 'skip';
    const lsDesc = Object.getOwnPropertyDescriptor(window, 'localStorage');
    try {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError（確認用）'); } });
      reopen('');
      if (q('[data-action="last"]')) err('5: localStorage が使えないのにボタンがある');
      const pu = ui.selftestPlay({ name: 'つかえない' });
      unavailable = (pu.ok ? '遊べた（' + pu.clicks + '回）' : pu.error) + '、ボタン ' + (q('[data-action="last"]') ? 'あり' : 'なし');
      if (!pu.ok) err('5: localStorage が使えないとき ' + pu.error);
    } finally {
      try { delete window.localStorage; } catch (e) { /* 使えない */ }
      if (lsDesc && !Object.getOwnPropertyDescriptor(window, 'localStorage')) Object.defineProperty(window, 'localStorage', lsDesc);
    }
    out.push('5. localStorage 参照で例外：' + unavailable);
    // 前回の設定のキーだけ、読みで例外・書きで例外
    const proto = Storage.prototype, orig = { getItem: proto.getItem, setItem: proto.setItem };
    const patch = (kind) => {
      if (kind === 'get') proto.getItem = function (k) { if (k === LK) throw new Error('読めない（確認用）'); return orig.getItem.apply(this, arguments); };
      else proto.setItem = function (k, v) { if (k === LK) throw new Error('容量超え（確認用）'); return orig.setItem.apply(this, arguments); };
    };
    const unpatch = () => Object.assign(proto, orig);
    for (const kind of ['get', 'set']) {
      localStorage.clear();
      localStorage.setItem(K, rawStore);
      localStorage.setItem(LK, mkLast({}));
      patch(kind);
      try {
        reopen('');
        const hasBtn = !!q('[data-action="last"]');
        if (kind === 'get' && hasBtn) err('5: 前回の設定の読みで例外なのにボタンがある');
        if (kind === 'set' && !hasBtn) err('5: 書きだけ例外のときは読めるのでボタンが出るはず');
        const pp = ui.selftestPlay({ name: 'れいがい', join: false });
        if (!pp.ok) err('5: キー ' + LK + ' の ' + kind + ' が例外のとき遊べない ' + pp.error);
        out.push('5. ' + LK + ' の ' + (kind === 'get' ? '読み' : '書き') + 'だけ例外：ボタン ' + (hasBtn ? 'あり' : 'なし') + '、' + (pp.ok ? '遊べた' : pp.error));
      } finally { unpatch(); }
    }

    // ---- 6. 確認用の ?seed=N ----
    {
      const validRaw = mkLast({ name: 'はんてい', teammates: [ids3[0]] });
      for (const qs of ['?seed=5', '?seed=0', '?seed=abc', '?seed', '?screen=title&seed=3']) {
        localStorage.clear();
        localStorage.setItem(K, rawStore);
        localStorage.setItem(LK, validRaw);
        const calls = [];
        const origAll = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem };
        const watch = () => ['getItem', 'setItem', 'removeItem'].forEach((m) => { proto[m] = function (k) { if (k === LK) calls.push(m); return origAll[m].apply(this, arguments); }; });
        watch();
        try {
          reopen(qs);
          if (q('[data-action="last"]')) err('6: ' + qs + ' でボタンがある');
          const ps = ui.selftestPlay({ name: 'かくにん' });
          if (!ps.ok) err('6: ' + qs + ' で遊べない ' + ps.error);
        } finally { Object.assign(proto, origAll); }
        if (calls.length) err('6: ' + qs + ' で前回の設定のキーに触れた ' + calls.join(','));
        if (lastRaw() !== validRaw) err('6: ' + qs + ' で前回の設定が変わった');
      }
      out.push('6. ?seed=5・0・abc・値なし・?screen=title&seed=3：前回の設定のキーに getItem/setItem/removeItem が0回、ボタンなし、遊べ、キーは不変');
      // ?seed 付きで1年目まで進めても書かない（空の状態から）
      localStorage.clear();
      localStorage.setItem(K, rawStore);
      reopen('?seed=7');
      setSeed(() => 7);
      const rs = normalStart({ mode: 'normal', name: 'かくにん', position: 'short', pickN: 1 });
      if (rs.error) err('6: ?seed=7 の1年目 ' + rs.error);
      if (lastRaw() !== null) err('6: ?seed=7 で1年目が始まったら前回の設定が書かれた ' + lastRaw());
      out.push('6. ?seed=7 で1年目まで進めても前回の設定は書かれない');
      // そのあとクエリなしで開けば、今までどおり書かれる
      reopen('');
      setSeed(() => 8);
      const rn = normalStart({ mode: 'normal', name: 'ふつう', position: 'short', pickN: 1 });
      if (rn.error || !lastOk(lastRaw()).ok) err('6: ?seed のあとクエリなしで書かれない');
    }

    // ---- 7. 押す回数 seed 1〜30 ----
    {
      const rows = [];
      let diffId = 0, sameStats = 0, bad7 = 0;
      for (let seed = 1; seed <= 30; seed++) {
        localStorage.clear();
        localStorage.setItem(K, rawStore);
        reopen('');
        setSeed(() => seed);
        const a = normalStart({ mode: seed % 2 ? 'normal' : 'easy', name: 'かず' + seed, position: ['short', 'outfield', 'pitcher', 'catcher'][seed % 4], pickN: 2 });
        if (a.error) { err('7: seed ' + seed + ' ふつう ' + a.error); bad7++; continue; }
        reopen('');
        setSeed(() => seed + 1000);
        const b = lastStart();
        if (b.error) { err('7: seed ' + seed + ' 前回 ' + b.error); bad7++; continue; }
        if (a.state.player.id !== b.state.player.id) diffId++; else err('7: seed ' + seed + ' 選手 id が同じ');
        if (json(a.state.player.initialStats) === json(b.state.player.initialStats)) sameStats++;
        if (b.state.mode !== a.state.mode || b.state.player.name !== a.state.player.name || b.state.player.position !== a.state.player.position) err('7: seed ' + seed + ' 設定が違う');
        if (json(b.state.teammates.map((t) => t.id)) !== json(a.state.teammates.map((t) => t.id))) err('7: seed ' + seed + ' チームメイトが違う');
        rows.push({ seed, normalTotal: a.total, normalBase: a.base, cards: a.cardTaps, last: b.total });
      }
      const mean = (f) => rows.length ? Math.round(rows.reduce((s, r) => s + f(r), 0) / rows.length * 10) / 10 : 0;
      const uniq = (f) => Array.from(new Set(rows.map(f))).join('/');
      out.push('7. 押す回数（タイトルから1年目が始まるまで。ボタンの押下を全部数える。seed 1〜30、チームメイト2人）：');
      out.push('   ふつうの「はじめる」：合計 ' + mean((r) => r.normalTotal) + '回（' + uniq((r) => r.normalTotal) + '。うちチームメイトのカード ' + uniq((r) => r.cards) + '回、それ以外 ' + uniq((r) => r.normalBase) + '回）');
      out.push('   前回と同じ設定で：合計 ' + mean((r) => r.last) + '回（' + uniq((r) => r.last) + '）。別の選手になった seed ' + diffId + '/' + rows.length + '、初期能力まで同じ ' + sameStats + '回');
    }

    // ---- 8. おまかせ ----
    {
      localStorage.clear();
      localStorage.setItem(K, rawStore);
      reopen('');
      setSeed(() => 9);
      tap('[data-action="start"]');
      tap('[data-mode="normal"]');
      const before = json(ui.game.state);
      const input = document.getElementById('create-name');
      if (!input) err('8: 入力欄がない');
      const names = [];
      let prev = input.value;
      for (let i = 0; i < 40; i++) {
        if (!tap('[data-action="omakase"]')) { err('8: おまかせが押せない'); break; }
        const v = Dopa.engine.validateName(input.value);
        if (!v.ok || v.name !== input.value) err('8: 「' + input.value + '」が validateName を通らない');
        if (input.value === prev) err('8: 押しても同じ名前「' + prev + '」');
        if (Array.from(input.value).length > C.player.nameMaxLength) err('8: 長い名前');
        names.push(input.value);
        prev = input.value;
      }
      if (json(ui.game.state) !== before) err('8: 押すと state が変わった');
      const cnt = q('.field__count');
      if (!cnt || cnt.textContent.indexOf(Array.from(input.value).length + '/') !== 0) err('8: 文字数表示が更新されない「' + (cnt && cnt.textContent) + '」');
      tap('.pos-btn[data-position="short"]');
      const create = q('[data-action="create"]');
      if (!create || create.disabled) err('8: 名前が入っても決定が押せない');
      typeName(input.value + 'ー');
      if (document.getElementById('create-name').value !== names[names.length - 1] + 'ー') err('8: 書き直せない');
      // 空欄・書き直した名前に対しても動く
      typeName('');
      tap('[data-action="omakase"]');
      if (!Dopa.engine.validateName(document.getElementById('create-name').value).ok) err('8: 空欄からのおまかせが validateName を通らない');
      out.push('8. おまかせ（クエリなしの本物の経路）：40回押して、毎回別の名前（直前と同じ0回）・validateName 合格・state は JSON で同じ・書き直せる。例：' + names.slice(0, 8).join('／') + '（異なる名前 ' + new Set(names).size + '種）');
      // おまかせのあと「決定」→ 抽選 → 乱数の並びに影響しないこと：同じ seed・同じ名前のゲームと比べる
      const nm = 'ひかく';
      const g = (ctxSeed) => { let s = Dopa.engine.newGame({ seed: ctxSeed, now: 0 }).state; s = Dopa.engine.step(s, { type: 'chooseMode', mode: 'normal' }).state; return Dopa.engine.step(s, { type: 'createPlayer', name: nm, position: 'short' }).state; };
      const A = g(321);
      for (let i = 0; i < 20; i++) Dopa.engine.randomName(i, null);
      if (json(A) !== json(g(321))) err('8: randomName を呼ぶと同じ seed のゲームが変わる');
      out.push('8. randomName を何回呼んでも、同じ seed・同じ操作のゲームは JSON で同じ');
    }

    // ---- 9. 前回の設定で始める途中の例外 ----
    {
      localStorage.clear();
      localStorage.setItem(K, rawStore);
      localStorage.setItem(LK, mkLast({}));
      reopen('');
      const origLast = ui.lastGame;
      ui.lastGame = function () { throw new Error('確認用の例外'); };
      try {
        const ok = tap('[data-action="last"]');
        const scr = ui.currentScreen();
        if (!ok || scr !== 'mode' || q('.notice')) err('9: 途中の例外でふつうのモード選択にならない ' + scr);
        out.push('9. 前回の設定で始める途中に例外 → 画面「' + scr + '」（モード選択）、エラー表示なし');
      } finally { ui.lastGame = origLast; }
    }
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  } finally {
    ui.nextStartSeed = origSeed;
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
    ui.game = saved.game; ui.store = saved.store; ui.saveBackend = saved.backend; ui.saveStatus = saved.status;
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG: ' + bad.join(' / ') : '') };
})()
