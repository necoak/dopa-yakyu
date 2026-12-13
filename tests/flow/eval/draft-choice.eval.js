// ドラフトのあとの選択（M6、T-602、D-054）の画面操作の通し確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/draft-choice.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --motion normal --eval tests/flow/eval/draft-choice.eval.js
// 本物のゲーム（画面のボタンを押して進める）を高校・大学のドラフトの選択まで進め、4つの選択（入団する・指名を拒否して進む・やめる・次の進路へ進む）を
// 画面のボタンで押し、エンジンに正しく届くか（ui.act の行動と、そのあとの state・画面）を確かめる。
//   A. 選択のボタンは pending.options のとおり。主ボタンは確かめの要らない方（join / continue）。文言に進む先（pending.nextRoute）が入る
//   B. 拒否・やめるは2回押し：1回目は何も送らず（state は同じ）、そのボタンが赤くなって「もう一度押すと…」に変わる。2回目で送る
//      2回押しの1回目のあとに別のボタン（主ボタン）を押すと、その選択だけが送られる（拒否・やめるは送られない）
//      描き直すと押した状態が消える（もう一度2回押しが要る）
//   C. 演出の途中は押せない：隠れているボタンをプログラムから押しても、何も送らず、早送りになるだけ（2回押しの1回目にもならない）
//   D. 結果：join → 結果カード（入団・名鑑に入る）。retire → 結果カード（現役引退・名鑑に入らない）。refuse・continue → 次の進路の選択（school）で、
//      イベントの routeDecided.reason が refused / undrafted、進む先が pending.nextRoute、能力は変わらない
//   E. 社会人のドラフト：選択のボタンがなく、入団か引退が決まった形（入団決定／現役引退）。結果カードへ進める
//   F. 本物の localStorage（クエリなしで開く経路）：入団は保存に足され、引退は保存に触れない（本体も .bak も同じ）。上限（100人）の内は足し、上限ちょうどでは rosterFull（入れ替え・保存しない）、前の版で上限を超えた名鑑には帯。「球団」「育成」が画面に出ない
//   G6（M9 の U2）：指名漏れの選択は受け付け待ちなし。指名漏れが出た拍から押せる（G1〜G3 の受け付け待ちは指名された場面だけ）
//   G. 押し間違い対策（D-059、ui.choiceGuard）：早送りの直後（演出が終わって選択のボタンが出た直後）は押下を受け付けない。時間・早送り・長押しのどれで
//      出ても同じ。受け付けない間は薄い（data-locked・aria-disabled）。lockMs 過ぎたら受け付ける。2回押しは1回目から gapMs 未満の2回目を受け付けず、
//      armMs たつと元の形に戻る。長押しの早送りは離した時刻から lockMs 数える
// A〜F の通しは、受け付け待ち（lockMs）と2回押しの間（gapMs）を待たない：冒頭で GUARD.gapMs を 0 にし、演出を早送りしたあとに ui.choiceGuard.release()
// で受け付け待ちを解く。G だけは本物の値で確かめる（待ち時間の合計は約 12 秒）。
// 数値・ルールは持たない。期待値はイベントと pending から取る。
(async () => {
  const ui = Dopa.ui;
  const K = Dopa.config.save.storageKey;
  const BAK = ui.backupKeyOf ? ui.backupKeyOf(K) : K + '.bak';
  const MAXP = Dopa.config.save.maxPlayers;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const G = ui.choiceGuard.GUARD;
  const REAL = Object.assign({}, G);
  G.gapMs = 0; // A〜F は2回押しの間を待たない（G で本物の値に戻して確かめる）
  const settleChoice = () => { ui.beats.skip(); ui.choiceGuard.release(); }; // 早送りして、受け付け待ちを解く
  const err = (m) => { if (bad.length < 60) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n) => getComputedStyle(n);
  const reopen = (q) => { history.replaceState(null, '', location.pathname + (q || '')); ui.start(); };
  const text = (n) => (n ? n.textContent.replace(/\s+/g, '') : '');
  const ev = (t) => ui.findEvent(ui.game.events, t);
  const BAN = ['球団', '育成'];
  const banCheck = (tag) => { const t = text(app()); BAN.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 「' + w + '」が画面に出ている'); }); };

  // ui.act の記録（画面のボタンが送った行動）
  const acts = [];
  const origAct = ui.act;
  ui.act = function (a) { acts.push(JSON.parse(JSON.stringify(a))); return origAct.apply(this, arguments); };

  const MAX_CLICKS = 600;
  // 選択以外の画面を1つ進める（selftestPlay と同じ操作）
  function stepOnce() {
    const screen = ui.currentScreen();
    const st = ui.game.state;
    if (screen === 'mode') { ui.act({ type: 'chooseMode', mode: stepOnce.mode || 'normal' }); return true; }
    if (screen === 'create' && st.phase === 'create') {
      const input = $('#create-name');
      input.value = 'ち' + (stepOnce.n = (stepOnce.n || 0) + 1);
      input.dispatchEvent(new Event('input'));
      const pos = $$('[data-position]', app());
      if (pos.length) pos[stepOnce.n % pos.length].click();
    } else if (screen === 'teammates') {
      const c = $('[data-player]', app()); if (c) c.click();
    } else if (screen === 'school') {
      const o = $('[data-offer]', app()); if (o) o.click();
    }
    if (screen === 'play' && ui.playFx && ui.playFx.skip) ui.playFx.skip();
    ui.beats.skip();
    const prim = $('[data-primary]', app());
    if (!prim || prim.disabled) { err('主ボタンが押せない ' + screen); return false; }
    prim.click();
    if (ui.game.state.phase !== 'draftChoice') ui.beats.skip(); // 選択の演出は、演出の途中の確認（via: beats）のため残す（受け付け待ちも press で解く）
    const notice = $('.notice', app());
    if (notice) { err(ui.currentScreen() + ' でエラー表示 ' + notice.textContent); return false; }
    return true;
  }
  // 選択を待つ局面か、結果カードまで進める
  // stopAtWork：社会人のドラフトの結果の画面（phase は result のまま、画面は draft）で止める
  function advance(stopAtWork) {
    let n = 0;
    while (ui.currentScreen() !== 'result' && ui.game.state.phase !== 'draftChoice' && !(stopAtWork && ui.game.state.phase === 'result' && ui.currentScreen() === 'draft') && n++ < MAX_CLICKS) if (!stepOnce()) return false;
    return n < MAX_CLICKS;
  }
  const st = () => ui.game.state;

  // 能力の写し（変わっていないことの確認）
  const statsOf = (s) => JSON.stringify(s.player.stats);

  // ---- 1つの選択を押す ----
  // via: 'direct'（必要なら2回押し）| 'armOther'（確かめの要る方を1回押してから、別のボタンを押す）| 'rerender'（1回押したあと描き直す）| 'beats'（演出の途中に押してみる）
  const tally = {};
  const count = (k) => { tally[k] = (tally[k] || 0) + 1; };

  function press(choice, via, tag) {
    const pend = st().pending;
    const before = ui.game;
    const beforeStats = statsOf(st());
    const playersBefore = ui.players().length;
    const kind = pend.kind;
    // 演出の途中（描いた直後）：隠れているボタンを押しても何も送らない
    const section0 = $('.screen[data-step="choice"]', app());
    if (!section0) return err(tag + ' 選択の画面（data-step=choice）が出ていない: ' + ui.currentScreen());
    if (!ui.beats.running() && via === 'beats') err(tag + ' 演出が動いていない');
    if (via === 'beats') {
      acts.length = 0;
      // 隠れているボタン（確かめの要る方。なければ先頭）を1つ押す。早送りになるだけで、行動は送られない
      const hidden = $$('[data-choice]', section0).find((b) => b.hasAttribute('data-confirm')) || $$('[data-choice]', section0)[0];
      if (hidden.hasAttribute('data-primary')) err(tag + ' 主ボタンが「早送り」のはずが選択のボタンのまま');
      hidden.click();
      if (acts.length) err(tag + ' 演出の途中のタップで行動が送られた ' + JSON.stringify(acts));
      if (ui.game !== before || st().phase !== 'draftChoice') err(tag + ' 演出の途中のタップで state が進んだ');
      if (ui.beats.running()) err(tag + ' 演出の途中のタップが早送りにならない');
      if ($$('[data-armed]', section0).length) err(tag + ' 演出の途中のタップで2回押しの1回目になった');
      count('beats-tap');
    }
    settleChoice();
    const section = $('.screen[data-step="choice"]', app());
    const btns = $$('[data-choice]', section);
    const btn = btns.find((b) => b.getAttribute('data-choice') === choice);
    if (!btn) return err(tag + ' ' + choice + ' のボタンがない（' + btns.map((b) => b.getAttribute('data-choice')) + '）');
    // A. ボタンは pending.options のとおり
    // 並びは V1（M11、T-1104）で options の逆になった（最下段が確かめの要らない主ボタン）ので、集合で比べ、主ボタンがいちばん下であることを別に確かめる
    if (btns.map((b) => b.getAttribute('data-choice')).sort().join() !== pend.options.slice().sort().join()) err(tag + ' ボタン ' + btns.map((b) => b.getAttribute('data-choice')) + ' ≠ options ' + pend.options);
    if (btns.length && !btns[btns.length - 1].hasAttribute('data-primary')) err(tag + ' 主ボタンがいちばん下にない（V1）: ' + btns.map((b) => b.getAttribute('data-choice')));
    if (!btns.every((b) => b.getClientRects().length && cs(b).visibility !== 'hidden' && cs(b).display !== 'none')) err(tag + ' 演出が終わったのに選択のボタンが見えない');
    const prims = btns.filter((b) => b.hasAttribute('data-primary')).map((b) => b.getAttribute('data-choice'));
    if (prims.length !== 1 || !['join', 'continue'].includes(prims[0])) err(tag + ' 主ボタンが確かめの要らない方でない: ' + prims);
    // M9（D-075）：高卒社会人の3・4年目の指名漏れの「続ける」は同じ段階の次の年へ（nextRoute は null、nextYear に学年）
    const stay = pend.nextRoute === null && typeof pend.nextYear === 'number';
    const nextName = stay ? Dopa.view.gradeLabel(pend.kind, pend.nextYear) : ui.stageLabel(pend.nextRoute);
    const label = text(btn);
    if (choice === 'refuse' && !(label.indexOf('指名を拒否') >= 0 && label.indexOf(nextName) >= 0)) err(tag + ' 拒否の文言 ' + label + '（進む先 ' + nextName + '）');
    if (choice === 'continue' && !stay && label.indexOf(nextName + 'へ進む') < 0) err(tag + ' 進むの文言 ' + label + '（進む先 ' + nextName + '）');
    if (choice === 'continue' && stay && !(label.indexOf('続ける') >= 0 && label.indexOf(nextName) >= 0)) err(tag + ' 続けるの文言 ' + label + '（次の年 ' + nextName + '）');
    if (choice === 'join' && label.indexOf('入団する') < 0) err(tag + ' 入団の文言 ' + label);
    if (choice === 'retire' && label.indexOf('やめる') < 0) err(tag + ' やめるの文言 ' + label);
    // 進む先は pending.nextRoute と、説明の行にも出ている
    if ((choice === 'refuse' || choice === 'continue') && text($('.dr__opts', section)).indexOf(nextName) < 0) err(tag + ' 説明に進む先 ' + nextName + ' が出ていない');
    banCheck(tag);
    const confirm = btn.hasAttribute('data-confirm');
    if ((choice === 'refuse' || choice === 'retire') !== confirm) err(tag + ' 確かめの要否が違う choice=' + choice + ' confirm=' + confirm);

    acts.length = 0;
    const armCheck = () => {
      // B. 1回目：何も送らず、赤くなり、文言が変わる
      btn.click();
      if (acts.length) err(tag + ' 1回目で行動が送られた ' + JSON.stringify(acts));
      if (ui.game !== before) err(tag + ' 1回目で state が変わった');
      if (!btn.hasAttribute('data-armed') || !btn.classList.contains('btn--danger')) err(tag + ' 1回目で赤くならない');
      if (text(btn).indexOf('もう一度押すと') < 0) err(tag + ' 1回目で「もう一度押すと」に変わらない: ' + text(btn));
      if (text(btn).indexOf(choice === 'retire' ? '引退' : '拒否') < 0) err(tag + ' 確かめの文が何をするか分からない: ' + text(btn));
      btns.filter((b) => b !== btn).forEach((b) => { if (b.hasAttribute('data-armed') || b.classList.contains('btn--danger')) err(tag + ' ほかのボタンまで赤くなった'); });
      if (ui.currentScreen() !== 'draft') err(tag + ' 1回目で画面が変わった');
      count('arm-' + choice);
    };

    if (via === 'armOther' && confirm) {
      armCheck();
      const other = btns.find((b) => b.hasAttribute('data-primary'));
      const otherChoice = other.getAttribute('data-choice');
      other.click();
      if (acts.length !== 1 || acts[0].type !== 'decideDraft' || acts[0].choice !== otherChoice) err(tag + ' 1回目のあとに ' + otherChoice + ' を押したが ' + JSON.stringify(acts));
      count('armOther-' + choice + '→' + otherChoice);
      return after(otherChoice, kind, pend, beforeStats, playersBefore, tag + ' [armOther]');
    }
    if (via === 'rerender' && confirm) {
      armCheck();
      ui.show('draft', ui.context());
      settleChoice();
      const again = $$('[data-choice]', $('.screen[data-step="choice"]', app())).find((b) => b.getAttribute('data-choice') === choice);
      if (!again || again.hasAttribute('data-armed') || text(again).indexOf('もう一度') >= 0) err(tag + ' 描き直しても押した状態が残る');
      acts.length = 0;
      again.click();
      if (acts.length) err(tag + ' 描き直したあとの1回目で行動が送られた');
      again.click();
      count('rerender-' + choice);
      return after(choice, kind, pend, beforeStats, playersBefore, tag + ' [rerender]');
    }
    if (confirm) armCheck();
    btn.click();
    if (acts.length !== 1 || acts[0].type !== 'decideDraft' || acts[0].choice !== choice) err(tag + ' 送られた行動 ' + JSON.stringify(acts) + '（期待 decideDraft ' + choice + '）');
    return after(choice, kind, pend, beforeStats, playersBefore, tag);
  }

  // 選択を送ったあとの state・画面
  function after(choice, kind, pend, beforeStats, playersBefore, tag) {
    const s = st();
    const dd = ev('draftDecision');
    if (!dd || dd.choice !== choice || dd.kind !== kind || dd.auto) err(tag + ' draftDecision ' + JSON.stringify(dd));
    count('sent-' + kind + '-' + choice);
    if (choice === 'join') {
      if (!s.ending || s.ending.type !== 'joined' || s.ending.saved !== true || !s.result) err(tag + ' 入団なのに ending が joined でない ' + JSON.stringify(s.ending));
      if (ui.currentScreen() !== 'result') err(tag + ' 入団のあと結果カードでない: ' + ui.currentScreen());
      if (!ev('draftBonus')) err(tag + ' draftBonus がない');
      if (s.result && !ui.hasPlayer(s.result.id) && ui.saveStatus.mode !== 'off') err(tag + ' 入団した選手が名鑑にいない');
      const t = text(app());
      if (t.indexOf('入団') < 0) err(tag + ' 結果カードに入団が出ていない');
      const band = $('.rbonus', app());
      if (!band) err(tag + ' 入団時の伸びの帯がない');
      else if (ev('draftBonus') && text(band).indexOf('全能力+' + (Math.round(ev('draftBonus').growth * 10) / 10)) < 0 && text(band).indexOf('全能力+') < 0) err(tag + ' 伸びの帯 ' + text(band));
      if (ui.saveStatus.mode === 'local' && ui.players().length !== playersBefore + 1) err(tag + ' 名鑑が1人増えない ' + playersBefore + '→' + ui.players().length);
    } else if (choice === 'retire') {
      if (!s.ending || s.ending.type !== 'retired' || s.result) err(tag + ' やめるなのに ending が retired でない ' + JSON.stringify(s.ending));
      if (ui.currentScreen() !== 'result') err(tag + ' やめるのあと結果カードでない: ' + ui.currentScreen());
      const t = text(app());
      if (t.indexOf('現役引退') < 0 || t.indexOf('名鑑に残りません') < 0) err(tag + ' 引退の結果カードに「現役引退」「名鑑に残りません」がない');
      if (ev('draftBonus')) err(tag + ' 引退なのに draftBonus');
      if ($('.rbonus', app())) err(tag + ' 引退なのに伸びの帯');
      if (ui.players().length !== playersBefore) err(tag + ' 引退で名鑑が変わった ' + playersBefore + '→' + ui.players().length);
      if (ev('gameEnded') && ev('gameEnded').saved === true) err(tag + ' 引退なのに saved=true');
      if (statsOf(s) !== beforeStats) err(tag + ' 引退で能力が変わった');
    } else if (choice === 'continue' && pend.nextRoute === null && typeof pend.nextYear === 'number') {
      // M9：同じ段階の次の年へ。進学先の画面も routeDecided もなく、次の年の始め（プレイ画面）になる。能力・名鑑は変わらない
      if (s.ending || s.phase !== 'spin') err(tag + ' 続けるのに phase=' + s.phase + ' ending=' + JSON.stringify(s.ending));
      if (!['play', 'regular'].includes(ui.currentScreen())) err(tag + ' 続けるのあとプレイ画面でない: ' + ui.currentScreen());
      if (ev('routeDecided')) err(tag + ' 続けるのに routeDecided が出た');
      if (s.career.year !== pend.nextYear) err(tag + ' 続けるのあと学年 ' + s.career.year + '（nextYear ' + pend.nextYear + '）');
      if (statsOf(s) !== beforeStats) err(tag + ' 続けるのに能力が変わった');
      if (ev('draftBonus') || ev('gameEnded')) err(tag + ' 続けるのに draftBonus / gameEnded');
      if (ui.players().length !== playersBefore) err(tag + ' 続けるのに名鑑が変わった');
    } else {
      if (s.ending || s.phase !== 'school') err(tag + ' 進むのに phase=' + s.phase + ' ending=' + JSON.stringify(s.ending));
      if (ui.currentScreen() !== 'school') err(tag + ' 進むのあと進学先の画面でない: ' + ui.currentScreen());
      const rd = ev('routeDecided');
      if (!rd) err(tag + ' routeDecided がない');
      else {
        if (rd.reason !== (choice === 'refuse' ? 'refused' : 'undrafted')) err(tag + ' routeDecided.reason=' + rd.reason);
        if (rd.next !== pend.nextRoute) err(tag + ' 進む先 ' + rd.next + '（pending.nextRoute ' + pend.nextRoute + '）');
      }
      if (statsOf(s) !== beforeStats) err(tag + ' 進むのに能力が変わった（伸びは入団だけ）');
      if (ev('draftBonus') || ev('gameEnded')) err(tag + ' 進むのに draftBonus / gameEnded');
      if (ui.players().length !== playersBefore) err(tag + ' 進むのに名鑑が変わった');
      // 進学先の画面に「拒否」の理由の帯がある（refused）
      const why = text($('.screen', app()));
      if (choice === 'refuse' && why.indexOf('拒否') < 0) err(tag + ' 進学先の画面に拒否の理由が出ていない');
    }
    banCheck(tag + ' 後');
    return choice;
  }

  // ---- 通し：種類ごとに満遍なく押す ----
  // 計画：(kind, choice, via) の組を、足りないものから順に押す
  const PLAN = [];
  ['high', 'university'].forEach((k) => {
    ['join', 'continue'].forEach((c) => PLAN.push({ k, c, via: 'direct', need: 3 }));
    PLAN.push({ k, c: 'refuse', via: 'direct', need: 3 });
    PLAN.push({ k, c: 'retire', via: 'direct', need: 3 });
  });
  PLAN.push({ k: 'high', c: 'refuse', via: 'armOther', need: 2 });
  PLAN.push({ k: 'high', c: 'retire', via: 'armOther', need: 2 });
  PLAN.push({ k: 'university', c: 'retire', via: 'rerender', need: 1 });
  PLAN.push({ k: 'high', c: 'refuse', via: 'rerender', need: 1 });
  PLAN.push({ k: 'high', c: 'join', via: 'beats', need: 1 });
  PLAN.push({ k: 'high', c: 'retire', via: 'beats', need: 1 });
  PLAN.push({ k: 'university', c: 'refuse', via: 'beats', need: 1 });
  PLAN.forEach((p) => { p.done = 0; });
  // 入団する選択から「やめる」を押すなど、必要のない組を飛ばす：いまの options に入っていて、まだ足りない組を選ぶ。views は同じ選択でも via が違うので別の枠
  const autoEnds = { join: 0, retire: 0 };

  try {
    // ---- A〜D, E：seed 付きの確認用（保存しない）で通す ----
    let games = 0;
    for (let seed = 1; seed <= 900 && PLAN.some((p) => p.done < p.need); seed++) {
      ui.params = Object.assign({}, ui.params, { seed: 41000 + seed * 13 });
      ui.startNewGame(41000 + seed * 13);
      stepOnce.mode = ['normal', 'easy', 'veryEasy'][seed % 3];
      games++;
      let guard = 0;
      while (guard++ < 8) {
        if (!advance()) break;
        if (ui.currentScreen() === 'result') {
          // E. 社会人（最後）：選択なしで入団か引退
          const e = st().ending;
          const dr = ev('draftDecision');
          if (dr && dr.auto) {
            autoEnds[dr.choice] = (autoEnds[dr.choice] || 0) + 1;
            const tagE = 'seed' + seed + ' 社会人';
            if (!(dr.choice === 'join' ? e.type === 'joined' : e.type === 'retired')) err(tagE + ' 自動の選択と ending が合わない');
          }
          break;
        }
        const pend = st().pending;
        if (!pend || pend.type !== 'decideDraft') { err('seed' + seed + ' draftChoice なのに pending が decideDraft でない'); break; }
        // 選ぶ組
        let plan = PLAN.find((p) => p.done < p.need && p.k === pend.kind && pend.options.includes(p.c));
        if (!plan) plan = PLAN.find((p) => p.k === pend.kind && pend.options.includes(p.c) && (p.c === 'join' || p.c === 'continue') && p.via === 'direct') || { c: pend.options[0], via: 'direct', done: 0, need: 0 };
        const tag = 'seed' + seed + ' ' + pend.kind + ' ' + plan.c + '/' + plan.via;
        // 演出の途中（描いた直後）から押す。via が beats 以外は早送りしてから
        const res = press(plan.c, plan.via, tag);
        plan.done++;
        if (!res) break;
        if (res === 'join' || res === 'retire') break; // 結果カード
      }
    }
    out.push('seed 付きで ' + games + '回遊んだ。押した選択 ' + JSON.stringify(tally));
    out.push('社会人の自動の終わり ' + JSON.stringify(autoEnds));
    PLAN.forEach((p) => { if (p.done < p.need) err('計画の組が足りない: ' + p.k + ' ' + p.c + ' ' + p.via + ' ' + p.done + '/' + p.need); });
    if (!autoEnds.join) err('社会人での自動の入団を見ていない');
    if (!autoEnds.retire) err('社会人での自動の引退を見ていない');

    // E. 社会人のドラフトの画面：選択のボタンがない（高校・大学では指名されても漏れても、拒否・進むで社会人まで進む）
    for (let seed = 1; seed <= 120 && !(tally['work-join'] >= 2 && tally['work-retire'] >= 2); seed++) {
      ui.params = Object.assign({}, ui.params, { seed: 52000 + seed * 7 });
      ui.startNewGame(52000 + seed * 7);
      stepOnce.mode = 'normal';
      let guard = 0;
      while (guard++ < 8) {
        if (!advance(true)) break;
        if (ui.currentScreen() === 'result') break;
        if (st().phase === 'result' && ui.currentScreen() === 'draft') {
          const d = ev('draft');
          const tagW = 'work' + seed;
          if (!d || !/^work/.test(d.kind)) { err(tagW + ' 社会人のドラフトでないのに phase=result で draft 画面 ' + (d && d.kind)); break; }
          ui.beats.skip();
          const section = $('.screen', app());
          if ($$('[data-choice]', section).length) err(tagW + ' 社会人のドラフトに選択のボタンがある');
          const t = text(section);
          if (t.indexOf(d.drafted ? '入団決定' : '現役引退') < 0) err(tagW + ' 社会人の結果の文字がない（' + (d.drafted ? '入団決定' : '現役引退') + '）');
          if (t.indexOf(d.drafted ? '現役引退' : '入団決定') >= 0) err(tagW + ' 逆の結果の文字が出ている');
          if (text($('[data-primary]', section)).indexOf('結果カードへ') < 0) err(tagW + ' 社会人のドラフトの主ボタン ' + text($('[data-primary]', section)));
          banCheck(tagW);
          count(d.drafted ? 'work-join' : 'work-retire');
          $('[data-primary]', section).click();
          if (ui.currentScreen() !== 'result') err(tagW + ' 結果カードへ進めない');
          const e = st().ending;
          if (d.drafted && !(e.type === 'joined' && st().result)) err(tagW + ' 社会人の入団で結果が入らない');
          if (!d.drafted && !(e.type === 'retired' && !st().result)) err(tagW + ' 社会人の引退で結果が入る');
          break;
        }
        const pend = st().pending;
        const c = pend.options.includes('continue') ? 'continue' : 'refuse';
        if (!press(c, 'direct', 'work' + seed + ' ' + pend.kind + ' ' + c)) break;
      }
    }
    out.push('社会人の画面（選択なし）' + JSON.stringify({ join: tally['work-join'] || 0, retire: tally['work-retire'] || 0 }));
    if (!(tally['work-join'] >= 1)) err('社会人の入団の画面を見ていない');
    if (!(tally['work-retire'] >= 1)) err('社会人の引退の画面を見ていない');

    // ---- G. 押し間違い対策（D-059）：本物の待ち時間（GUARD の lockMs・gapMs・armMs）で確かめる ----
    Object.assign(G, REAL);
    const pointer = (target, type, o) => {
      const r = target.getBoundingClientRect();
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 9, isPrimary: true, button: 0, pointerType: 'touch',
        clientX: r.left + r.width / 2 + ((o && o.dx) || 0), clientY: r.top + r.height / 2,
      }));
    };
    const choiceBtn = (c) => $$('[data-choice]', app()).find((b) => b.getAttribute('data-choice') === c);
    const primBtn = () => $('.screen[data-step="choice"] [data-primary]', app());
    const primChoiceOf = (pend) => pend.options.find((c) => c === 'join' || c === 'continue');
    // M9（U2、D-082 (1)）：指名漏れの選択は受け付け待ちなし（指名漏れが出た拍から押せる）。受け付け待ち（D-059）は指名された場面だけに残る
    const pickedJoin = (p) => p.drafted === true && p.options.includes('join');
    // 選択を待つ局面（演出が始まったところ）まで進める。pred に合う pending だけ
    function reach(pred, base, mode) {
      for (let i = 1; i <= 400; i++) {
        const seed = base + i * 11;
        ui.params = Object.assign({}, ui.params, { seed });
        ui.startNewGame(seed);
        stepOnce.mode = mode || 'normal';
        if (!advance()) return null;
        if (ui.currentScreen() === 'result') continue;
        const pend = st().pending;
        if (pend && pend.type === 'decideDraft' && pred(pend)) return pend;
      }
      return null;
    }
    const anyAct = (tag, what) => { if (acts.length) err(tag + ' ' + what + ' ' + JSON.stringify(acts)); acts.length = 0; };
    const stateSame = (tag, before) => { if (ui.game !== before || st().phase !== 'draftChoice') err(tag + ' 受け付け待ちのはずが state が進んだ phase=' + st().phase); };
    const allLockedLook = (tag, want) => {
      const bs = $$('[data-choice]', app());
      if (!bs.length) return err(tag + ' 選択のボタンがない');
      bs.forEach((b) => {
        const has = b.hasAttribute('data-locked') && b.getAttribute('aria-disabled') === 'true';
        if (want && !has) err(tag + ' ' + b.getAttribute('data-choice') + ' が受け付け待ちの見た目（data-locked・aria-disabled）でない');
        if (!want && (b.hasAttribute('data-locked') || b.hasAttribute('aria-disabled'))) err(tag + ' ' + b.getAttribute('data-choice') + ' が受け付け待ちの見た目のまま');
      });
    };
    // 受け付け待ちの間に、すべての選択のボタンを押しても何も起きない（2回押しの1回目にもならない）
    const pressAllLocked = (tag, before) => {
      $$('[data-choice]', app()).forEach((b) => b.click());
      anyAct(tag, '受け付け待ちの間に行動が送られた');
      stateSame(tag, before);
      if ($$('[data-armed]', app()).length) err(tag + ' 受け付け待ちの間のタップが2回押しの1回目になった');
    };
    // 「解ける・戻る少し前」の確かめは、その時刻の手前にいるときだけ行う（headless Chrome がソフトウェア描画で遅いと、前の確かめの計算だけで
    // lockMs・gapMs・armMs を過ぎてしまい、「手前のはず」の押下が正当に通る。M14 の T-1409 で、HEAD でも落ちるのを確かめて直した）。飛ばした数は出力に書く
    let slowSkips = 0;
    const stillEarly = (t, limitMs) => { if (Date.now() - t < limitMs - 40) return true; slowSkips++; return false; };
    const gtally = {};
    const gcount = (k) => { gtally[k] = (gtally[k] || 0) + 1; };
    // 受け付けが解けるのを待ち、解けた形（薄くない・押せる）を確かめる
    async function waitUnlocked(tag, t0) {
      await sleep(Math.max(0, REAL.lockMs - (Date.now() - t0)) + 120);
      if (ui.choiceGuard.locked()) err(tag + ' ' + REAL.lockMs + 'ms たっても受け付け待ちが解けない');
      allLockedLook(tag + ' 解けたあと', false);
      await sleep(250);
      $$('[data-choice]', app()).forEach((b) => { if (Number(cs(b).opacity) < 0.99) err(tag + ' 解けたのに薄いまま opacity=' + cs(b).opacity); });
    }

    // G1〜G3 は指名された場面（join がある選択）で確かめる。指名漏れの選択は受け付け待ちなし（G6）
    // G1. 早送りのタップの直後：T-603 の再現（早送りを素早く2回押すと、2回目が選択として決まる）
    for (const via of ['tap', 'skip']) {
      const tag = 'G1-' + via;
      const pend = reach(pickedJoin, 61000 + (via === 'skip' ? 5 : 0));
      if (!pend) { err(tag + ' 場面が作れない'); continue; }
      const pc = primChoiceOf(pend);
      const before = ui.game;
      if (!ui.beats.running()) { err(tag + ' 演出が動いていない'); continue; }
      const p0 = primBtn();
      if (text(p0).indexOf('早送り') < 0) err(tag + ' 演出中の主ボタンが「早送り」でない: ' + text(p0));
      if (p0.hasAttribute('data-locked')) err(tag + ' 演出中の主ボタン（早送り）が受け付け待ちの見た目');
      acts.length = 0;
      if (via === 'tap') p0.click(); else ui.beats.skip();
      const t0 = Date.now();
      if (ui.beats.running()) err(tag + ' 早送りが効かない');
      anyAct(tag, '早送りで行動が送られた');
      // 直後の2回目（素早いタップ）：選択として決まらない。主ボタンも、ほかのボタンも
      primBtn().click();
      anyAct(tag, '早送りの直後の2回目が選択として決まった');
      stateSame(tag, before);
      if (!ui.choiceGuard.locked()) err(tag + ' 早送りの直後に ui.choiceGuard.locked() が false');
      if (text(primBtn()).indexOf(pc === 'join' ? '入団する' : 'へ進む') < 0) err(tag + ' 早送りのあと主ボタンが選択の文言でない: ' + text(primBtn()));
      allLockedLook(tag, true);
      pressAllLocked(tag, before);
      await sleep(220);
      $$('[data-choice]', app()).forEach((b) => { if (Number(cs(b).opacity) > 0.75) err(tag + ' 受け付け待ちの間に薄くならない opacity=' + cs(b).opacity); });
      // 解ける少し前（lockMs の 120ms 手前）もまだ押せない
      await sleep(Math.max(0, REAL.lockMs - 120 - (Date.now() - t0)));
      if (stillEarly(t0, REAL.lockMs)) {
        primBtn().click();
        anyAct(tag, '受け付け待ちの終わりの少し前に選択が決まった');
        stateSame(tag, before);
      }
      await waitUnlocked(tag, t0);
      primBtn().click();
      if (acts.length !== 1 || acts[0].choice !== pc) err(tag + ' 受け付け待ちが解けたのに選択が送られない ' + JSON.stringify(acts));
      gcount(tag);
    }

    // G2. 時間で演出が終わった直後（早送りしない）も同じ
    {
      const tag = 'G2-time';
      const pend = reach(pickedJoin, 62000);
      if (!pend) err(tag + ' 場面が作れない');
      else {
        const pc = primChoiceOf(pend);
        const before = ui.game;
        acts.length = 0;
        const w0 = Date.now();
        while (ui.beats.running() && Date.now() - w0 < 40000) await sleep(5);
        const t0 = Date.now();
        if (ui.beats.running()) err(tag + ' 演出が時間で終わらない');
        else {
          out.push('G2 時間で終わるまで ' + (t0 - w0) + 'ms');
          primBtn().click();
          anyAct(tag, '演出が時間で終わった直後に選択が決まった');
          stateSame(tag, before);
          if (!ui.choiceGuard.locked()) err(tag + ' 演出が終わった直後に locked() が false');
          allLockedLook(tag, true);
          pressAllLocked(tag, before);
          await waitUnlocked(tag, t0);
          primBtn().click();
          if (acts.length !== 1 || acts[0].choice !== pc) err(tag + ' 受け付け待ちが解けたのに選択が送られない ' + JSON.stringify(acts));
          gcount(tag);
        }
      }
    }

    // G3. 長押しの早送り：押している間は受け付けない。離した時刻から lockMs 数える（演出が終わってから十分たっていても）
    {
      const tag = 'G3-hold';
      const HOLD = ui.hold.HOLD;
      const pend = reach(pickedJoin, 63000);
      if (!pend) err(tag + ' 場面が作れない');
      else {
        const pc = primChoiceOf(pend);
        const before = ui.game;
        const section = $('.screen[data-step="choice"]', app());
        acts.length = 0;
        pointer(section, 'pointerdown');
        await sleep(HOLD.ms + 150);
        if (ui.beats.running()) err(tag + ' 長押しで早送りにならない');
        if (!ui.hold.active()) err(tag + ' 長押しの印が出ていない');
        if (!ui.choiceGuard.locked()) err(tag + ' 長押しの間に locked() が false');
        allLockedLook(tag + ' 押している間', true);
        primBtn().click();
        anyAct(tag, '長押しの間に選択が決まった');
        // lockMs より長く押し続けても、押している間は受け付けない
        await sleep(REAL.lockMs + 250);
        if (!ui.hold.active() || !ui.choiceGuard.locked()) err(tag + ' 押し続けている間に受け付け待ちが解けた');
        primBtn().click();
        anyAct(tag, '押し続けている間に選択が決まった');
        // 離す：続く click（ブラウザは pointerup のあとに click を出す）は捨てられ、そのあとも離した時刻から lockMs は受け付けない
        pointer(section, 'pointerup');
        const tr = Date.now();
        if (Math.abs(ui.hold.releasedAt() - tr) > 100) err(tag + ' ui.hold.releasedAt() が離した時刻でない');
        primBtn().click();
        anyAct(tag, '離した直後の click が選択として決まった');
        await sleep(100);
        primBtn().click();
        anyAct(tag, '離して100msの2回目のタップが選択として決まった（演出が終わってからは lockMs 以上たっている）');
        if (!ui.choiceGuard.locked()) err(tag + ' 離した直後に locked() が false（離した時刻から数えていない）');
        allLockedLook(tag + ' 離した直後', true);
        stateSame(tag, before);
        await sleep(Math.max(0, REAL.lockMs - 120 - (Date.now() - tr)));
        if (stillEarly(tr, REAL.lockMs)) {
          primBtn().click();
          anyAct(tag, '離してから lockMs の少し前に選択が決まった');
        }
        await waitUnlocked(tag, tr);
        primBtn().click();
        if (acts.length !== 1 || acts[0].choice !== pc) err(tag + ' 離して lockMs たったのに選択が送られない ' + JSON.stringify(acts));
        gcount(tag);
        await sleep(HOLD.swallowMs + 50);
      }
    }

    // G4. 2回押し：1回目から gapMs 未満の2回目は受け付けず（押した形のまま）、gapMs 過ぎたら決まる。早すぎる2回目は1回目の時刻を更新しない
    for (const c of ['refuse', 'retire']) {
      const tag = 'G4-' + c;
      const pend = reach((p) => p.options.includes(c), 64000 + (c === 'retire' ? 9 : 0));
      if (!pend) { err(tag + ' 場面が作れない'); continue; }
      const before = ui.game;
      settleChoice();
      const b = choiceBtn(c);
      const label0 = text(b);
      acts.length = 0;
      b.click();
      const t1 = Date.now();
      anyAct(tag, '1回目で行動が送られた');
      if (!b.hasAttribute('data-armed')) { err(tag + ' 1回目で押した形にならない'); continue; }
      b.click(); // 速すぎる2回目
      anyAct(tag, 'gapMs 未満の2回目が決まった');
      if (!choiceBtn(c).hasAttribute('data-armed') || !choiceBtn(c).classList.contains('btn--danger')) err(tag + ' 速すぎる2回目で押した形が崩れた');
      stateSame(tag, before);
      await sleep(Math.max(0, REAL.gapMs - 120 - (Date.now() - t1)));
      if (stillEarly(t1, REAL.gapMs)) {
        choiceBtn(c).click(); // gapMs の少し前
        anyAct(tag, 'gapMs の少し前の2回目が決まった');
        stateSame(tag, before);
      }
      await sleep(Math.max(0, REAL.gapMs + 100 - (Date.now() - t1)));
      if (!choiceBtn(c).hasAttribute('data-armed')) err(tag + ' 待っている間に押した形が戻った');
      choiceBtn(c).click();
      if (acts.length !== 1 || acts[0].choice !== c) err(tag + ' gapMs 過ぎた2回目で ' + c + ' が送られない（速すぎる2回目が1回目の時刻をずらした疑い） ' + JSON.stringify(acts));
      if (label0.indexOf('もう一度') >= 0) err(tag + ' 最初の文言が確かめの文');
      gcount(tag);
    }

    // G5. 時間切れ：armMs たつと元の形（文言・色）に戻り、そのあとの1回目は決まらない。armMs の少し前は押した形のまま2回目が決まる
    for (const c of ['refuse', 'retire']) {
      const tag = 'G5-' + c;
      const pend = reach((p) => p.options.includes(c), 65000 + (c === 'retire' ? 9 : 0));
      if (!pend) { err(tag + ' 場面が作れない'); continue; }
      const before = ui.game;
      settleChoice();
      const label0 = text(choiceBtn(c));
      acts.length = 0;
      choiceBtn(c).click();
      const t1 = Date.now();
      if (!choiceBtn(c).hasAttribute('data-armed')) { err(tag + ' 1回目で押した形にならない'); continue; }
      if (c === 'refuse') {
        // armMs の少し前：まだ押した形のまま。2回目が決まる
        await sleep(Math.max(0, REAL.armMs - 600 - (Date.now() - t1)));
        if (!choiceBtn(c).hasAttribute('data-armed')) err(tag + ' armMs の600ms 前に押した形が戻った');
        choiceBtn(c).click();
        if (acts.length !== 1 || acts[0].choice !== c) err(tag + ' armMs の少し前の2回目が決まらない ' + JSON.stringify(acts));
        gcount(tag + '-before');
        continue;
      }
      await sleep(Math.max(0, REAL.armMs + 300 - (Date.now() - t1)));
      const b = choiceBtn(c);
      if (b.hasAttribute('data-armed') || b.classList.contains('btn--danger')) err(tag + ' armMs たっても押した形が戻らない');
      if (text(b) !== label0) err(tag + ' 時間切れのあと文言が元に戻らない: ' + text(b) + '（元 ' + label0 + '）');
      b.click(); // 戻ったあとの1回目は決まらない
      anyAct(tag, '時間切れのあとの1回目が決まった');
      stateSame(tag, before);
      if (!b.hasAttribute('data-armed')) err(tag + ' 時間切れのあと、もう一度押しても1回目にならない');
      await sleep(REAL.gapMs + 80);
      b.click();
      if (acts.length !== 1 || acts[0].choice !== c) err(tag + ' 時間切れのあと、押し直した2回目が決まらない ' + JSON.stringify(acts));
      gcount(tag);
    }
    // G6. 指名漏れの選択は受け付け待ちなし（M9 の U2、D-082 (1)）：指名漏れが出た拍から全部のボタンが押せる（薄くない・data-locked なし）。
    //     早送り・時間のどちらでも。それまで（指名の行方は…）は主ボタンが「早送り」で、結果を先に見せない（D-046）。
    //     拒否・やめるの2回押し（D-059 (2)）は残る（1回目は決まらない）
    for (const via of ['skip', 'time']) {
      const tag = 'G6-' + via;
      const pend = reach((p) => p.drafted === false && p.options.includes('continue') && p.options.includes('retire'), 66000 + (via === 'time' ? 7 : 0));
      if (!pend) { err(tag + ' 場面が作れない'); continue; }
      const before = ui.game;
      if (!ui.beats.running()) { err(tag + ' 演出が動いていない'); continue; }
      const p0 = primBtn();
      if (text(p0).indexOf('早送り') < 0) err(tag + ' 演出の初めの主ボタンが「早送り」でない（指名漏れの結果が先に出ている疑い）: ' + text(p0));
      acts.length = 0;
      if (via === 'skip') {
        ui.beats.skip();
      } else {
        const w0 = Date.now();
        while (text(primBtn()).indexOf('早送り') >= 0 && Date.now() - w0 < 40000) await sleep(5);
        if (text(primBtn()).indexOf('早送り') >= 0) { err(tag + ' 指名漏れが出た拍が来ない'); continue; }
        out.push('G6 指名漏れが出た拍まで ' + (Date.now() - w0) + 'ms（そのとき演出は' + (ui.beats.running() ? 'まだ動いている' : '終わっている') + '）');
      }
      if (ui.choiceGuard.locked()) err(tag + ' 指名漏れの選択が受け付け待ち（locked() が true）');
      allLockedLook(tag, false);
      await sleep(350); // 指名漏れの拍で出るボタンが現れる（フェード）のを待つ。受け付け待ちの薄さではない
      $$('[data-choice]', app()).forEach((b) => {
        if (Number(cs(b).opacity) < 0.99) err(tag + ' ' + b.getAttribute('data-choice') + ' が薄い opacity=' + cs(b).opacity);
        if (cs(b).visibility === 'hidden' || !b.getClientRects().length) err(tag + ' ' + b.getAttribute('data-choice') + ' が見えない');
      });
      // やめる（2回押し）：1回目は決まらない。速すぎる2回目（gapMs 未満）も決まらない
      const sub = $$('[data-choice][data-confirm]', app());
      if (!sub.length) err(tag + ' やめる（2回押し）のボタンがない');
      sub.forEach((b) => b.click());
      anyAct(tag, '2回押しの1回目で行動が送られた');
      stateSame(tag, before);
      sub.forEach((b) => b.click());
      anyAct(tag, 'gapMs 未満の2回目が決まった');
      // 主ボタン（進む）は、指名漏れが出た拍・早送りの直後からすぐ押せて、1回で決まる（ほかが押した形でも、こちらが決まる）
      primBtn().click();
      if (acts.length !== 1 || acts[0].choice !== 'continue') err(tag + ' 指名漏れの拍から主ボタンを押しても進む選択が送られない ' + JSON.stringify(acts));
      gcount(tag);
    }
    G.gapMs = 0; // F は2回押しの間を待たない
    out.push('G 押し間違い対策（本物の待ち時間 lockMs ' + REAL.lockMs + '・gapMs ' + REAL.gapMs + '・armMs ' + REAL.armMs + '）：' + JSON.stringify(gtally) + (slowSkips ? '（この環境が遅く、手前の確かめを ' + slowSkips + ' 回飛ばした）' : ''));
    ['G1-tap', 'G1-skip', 'G2-time', 'G3-hold', 'G6-skip', 'G6-time', 'G4-refuse', 'G4-retire', 'G5-refuse-before', 'G5-retire'].forEach((k) => { if (!gtally[k]) err('G の確認を通っていない: ' + k); });

    // H. 選択の画面の目安（全能力 +N（目安））＝ pending.joinGrowth（モード補正後）＝ 結果カードの伸びの帯の値（通常・接待・超接待）
    {
      const seen = {};
      for (const mode of ['normal', 'easy', 'veryEasy']) {
        const mult = Dopa.config.modes[mode].growthMult;
        let n = 0;
        for (let k = 0; k < 8 && n < 5; k++) {
          const pend = reach((p) => p.options.includes('join') && !(seen[mode + p.rank]), 66000 + k * 3000 + (mode === 'easy' ? 1 : mode === 'veryEasy' ? 2 : 0), mode);
          if (!pend) break;
          const tag = 'H-' + mode + '-' + pend.rank + '位';
          seen[mode + pend.rank] = true;
          const row = $('.dr__opt--join .dr__opt-value', app());
          const shown = row ? (text(row).match(/全能力\+([\d.]+)（目安）/) || [])[1] : null;
          const want = ui.gainText(pend.joinBonus * mult);
          if (shown === undefined || shown === null) { err(tag + ' 目安の行がない: ' + (row ? text(row) : 'なし')); continue; }
          if (typeof pend.joinGrowth !== 'number') err(tag + ' pending.joinGrowth がない');
          if (shown !== ui.gainText(pend.joinGrowth)) err(tag + ' 目安 ' + shown + ' ≠ pending.joinGrowth ' + pend.joinGrowth);
          if (shown !== want) err(tag + ' 目安 ' + shown + ' ≠ joinBonus ' + pend.joinBonus + ' × ' + mult + '（' + want + '）');
          settleChoice();
          const jb = choiceBtn('join');
          jb.click();
          const band = $('.rbonus__value', app());
          const bandVal = band ? (text(band).match(/全能力\+([\d.]+)/) || [])[1] : null;
          const dbEv = ev('draftBonus');
          if (!band || !dbEv) { err(tag + ' 入団のあと帯・draftBonus がない'); continue; }
          if (bandVal !== shown) err(tag + ' 結果カードの帯 ' + bandVal + ' ≠ 選択の画面の目安 ' + shown);
          if (ui.gainText(dbEv.growth) !== shown) err(tag + ' draftBonus.growth ' + dbEv.growth + ' ≠ 目安 ' + shown);
          if (st().ending.joinGrowth !== pend.joinGrowth) err(tag + ' ending.joinGrowth ' + st().ending.joinGrowth + ' ≠ pending.joinGrowth ' + pend.joinGrowth);
          if (mult < 1 && shown === String(pend.joinBonus)) err(tag + ' 補正のあるモードで目安が joinBonus のまま ' + shown);
          gcount('H-' + mode);
          n++;
        }
        if (!n) err('H ' + mode + ' で入団の場面が作れない');
      }
      out.push('H 目安＝帯：' + JSON.stringify(Object.keys(seen).sort()) + ' ' + JSON.stringify({ n: gtally['H-normal'], e: gtally['H-easy'], v: gtally['H-veryEasy'] }));
    }

    // ---- F. 本物の localStorage ----
    localStorage.clear();
    reopen('');
    if (ui.saveStatus.mode !== 'local') err('本物の保存に入れない mode=' + ui.saveStatus.mode);
    const store = () => Dopa.save.parse(localStorage.getItem(K));
    // 1) やめる（引退）：保存に触れない（キーがないまま）
    let retiredDone = false;
    for (let i = 0; i < 80 && !retiredDone; i++) {
      reopen('');
      ui.show('title');
      $('[data-action="start"]').click();
      stepOnce.mode = 'normal';
      if (!advance()) break;
      if (ui.currentScreen() === 'result') continue;
      if (!st().pending.options.includes('retire')) continue;
      const lsBefore = localStorage.getItem(K);
      const bakBefore = localStorage.getItem(BAK);
      press('retire', 'direct', 'real-retire#' + i);
      if (localStorage.getItem(K) !== lsBefore || localStorage.getItem(BAK) !== bakBefore) err('やめるで本物の localStorage が変わった');
      if (ui.lastSave && ui.lastSave.added) err('やめるで ui.lastSave に追加の記録');
      retiredDone = true;
    }
    if (!retiredDone) err('本物の保存で「やめる」を押す場面が作れなかった');
    // 2) 入団：1人保存に足される
    let joinedDone = false;
    for (let i = 0; i < 80 && !joinedDone; i++) {
      reopen('');
      ui.show('title');
      $('[data-action="start"]').click();
      stepOnce.mode = 'normal';
      if (!advance()) break;
      if (ui.currentScreen() === 'result') { if (st().ending.type === 'joined') joinedDone = true; continue; }
      if (!st().pending.options.includes('join')) continue;
      const n0 = (store().store || { players: [] }).players.length;
      press('join', 'direct', 'real-join#' + i);
      const p = store();
      if (!p.ok || p.store.players.length !== n0 + 1 || !p.store.players.some((x) => x.id === st().result.id)) err('入団が本物の localStorage に1人足されていない');
      if (p.store.players.some((x) => 'team' in x || x.draftRank === 'development' || x.drafted === false)) err('本物の保存に古い形（team・育成・指名漏れ）の選手が書かれた');
      const saved = p.store.players.find((x) => x.id === st().result.id);
      if (saved && !saved.career.some((c) => c.draft && c.draft.decision === 'join')) err('保存した選手の経歴に入団（decision: join）がない');
      joinedDone = true;
    }
    if (!joinedDone) err('本物の保存で「入団する」を押す場面が作れなかった');
    // 3) 拒否してから入団した選手の経歴に「拒否」が残る（保存と名鑑の詳しい表示）
    let refusedJoin = false;
    for (let i = 0; i < 200 && !refusedJoin; i++) {
      reopen('');
      ui.show('title');
      $('[data-action="start"]').click();
      stepOnce.mode = 'normal';
      if (!advance() || ui.currentScreen() === 'result') continue;
      if (!st().pending.options.includes('refuse')) continue;
      press('refuse', 'direct', 'real-refuse#' + i);
      // 進んだ先で入団するまで（選択は join / continue を優先）
      let g = 0;
      while (ui.currentScreen() !== 'result' && g++ < 6) {
        if (!advance()) break;
        if (ui.currentScreen() === 'result') break;
        const o = st().pending.options;
        press(o.includes('join') ? 'join' : 'continue', 'direct', 'real-refuse#' + i + '-' + g);
        if (ui.currentScreen() === 'result') break;
      }
      if (ui.currentScreen() === 'result' && st().ending.type === 'joined') {
        refusedJoin = true;
        const r = st().result;
        if (!r.career.some((c) => c.draft && c.draft.decision === 'refuse')) err('拒否してから入団した選手の経歴に拒否がない');
        if (text(app()).indexOf('拒否') < 0) err('結果カードの経歴に「拒否」が出ていない');
        if (text(app()).indexOf('入団') < 0) err('結果カードに入団が出ていない');
        banCheck('拒否のあと入団');
        // 名鑑の詳しい表示にも出る
        $('[data-action="roster"]').click();
        const card = $('[data-player="' + r.id + '"] [data-action="open"]', app());
        if (!card) err('名鑑に入団した選手がいない');
        else {
          card.click();
          if (text(app()).indexOf('拒否') < 0 || text(app()).indexOf('入団') < 0) err('名鑑の詳しい表示に「拒否」「入団」が出ていない');
          banCheck('名鑑の詳しい表示');
        }
      }
    }
    if (!refusedJoin) err('拒否のあと入団した選手が作れなかった');
    out.push('本物の localStorage：やめる（引退）は保存を変えず、入団は1人足される。拒否のあと入団した経歴に「拒否」・「入団」');

    // 4) 上限（config.save.maxPlayers＝100人。M14 の X1・X2。D-153・D-154 (1)）。M13 までは「20人は帯なし、21人で帯、入団は上限を超えても足す」だった。
    //    今は：上限未満は今までどおり足す／上限ちょうどの名鑑に入団すると「名鑑がいっぱいです」（rosterFull。何も書かない）で入れ替えか保存しないを選ぶ／
    //    前の版で上限を超えて残っている名鑑は消さず、帯を出し、入団のたびに rosterFull／減らして上限未満に戻れば帯が消える
    G.lockMs = 0; // この節は受け付け待ちを待たない（本物の時間の確かめは G と src/ui/selftest-m14.js）。終わりの finally で REAL に戻す
    localStorage.clear();
    const pl = Dopa.fixtures.samplePlayers(7, MAXP + 3);
    if (pl.length < MAXP + 3) err('見本の選手が足りない ' + pl.length);
    const mk = (n) => Dopa.save.serialize({ v: Dopa.config.save.storeVersion, players: pl.slice(0, n) });
    const idsOf = (raw) => Dopa.save.parse(raw).store.players.map((p) => p.id);
    const warnShown = () => { const w = $('.roster__warn', app()); return !!w && w.getClientRects().length > 0; };
    const countText = () => text($('.roster__count', app()));
    const openRoster = () => { ui.show('title'); $('[data-action="roster"]').click(); };
    const sub = () => text($('.head__sub', app()));
    // n 人の名鑑（本物の localStorage）で、チームメイトを1人連れて入団するまで進め、入団のボタンを押す。押したあとの画面名を返す
    const joinWith = (n) => {
      localStorage.clear();
      localStorage.setItem(K, mk(n));
      for (let i = 0; i < 80; i++) {
        reopen('');
        ui.show('title');
        $('[data-action="start"]').click();
        stepOnce.mode = 'normal';
        if (!advance()) return null;
        if (ui.currentScreen() === 'result') continue; // 選択のない終わり（引退など）は別の進み方で
        if (!st().pending.options.includes('join')) continue;
        settleChoice();
        const b = $('[data-choice="join"]', app());
        if (!b) return null;
        b.click();
        return ui.currentScreen();
      }
      return null;
    };
    // rosterFull の下のボタンを2回押す（2回押しの間 gapMs は冒頭で0にしてある）
    const press2 = (action, tag) => {
      const b = $('[data-action="' + action + '"]', app());
      if (!b || b.disabled) return err(tag + ' ' + action + ' が押せない');
      b.click();
      if (ui.currentScreen() !== 'rosterFull') return err(tag + ' 1回目で画面が変わった');
      if (!b.hasAttribute('data-armed') || text(b).indexOf('もう一度押すと') < 0) err(tag + ' 1回目の文 ' + text(b));
      b.click();
    };

    // a. 上限未満（99人）：今までどおり末尾に足して100人。rosterFull は出ない
    let scr = joinWith(MAXP - 1);
    if (scr !== 'result') err('a. ' + (MAXP - 1) + '人で入団したら結果カードのはず（' + scr + '）');
    else {
      const ids = idsOf(localStorage.getItem(K));
      if (ids.length !== MAXP || ids[ids.length - 1] !== st().result.id) err('a. 末尾に足されて ' + MAXP + '人にならない（' + ids.length + '人）');
      if (sub().indexOf(MAXP + '人目') < 0) err('a. 結果カードの「' + MAXP + '人目」がない: ' + sub());
    }
    // b. 上限ちょうど：rosterFull。何も書かない。「保存しない」は2回押しで、名鑑も書き込み先も変わらない
    scr = joinWith(MAXP);
    const rawB = localStorage.getItem(K);
    if (scr !== 'rosterFull') err('b. ' + MAXP + '人で入団したら rosterFull のはず（' + scr + '）');
    else {
      if (rawB !== mk(MAXP)) err('b. rosterFull を出しただけで書き込み先が変わった');
      if (text(app()).indexOf('名鑑がいっぱいです') < 0) err('b. 見出し「名鑑がいっぱいです」がない');
      if ($$('.rfull__card', app()).length !== MAXP) err('b. 一覧の札の数 ' + $$('.rfull__card', app()).length);
      if ($('.rfull__me', app()).getAttribute('data-player') !== st().result.id) err('b. 上のカードが今回の選手でない');
      if (!$('[data-action="replace-save"]', app()).disabled) err('b. 選ぶ前に「入れ替えて保存」が押せる');
      banCheck('rosterFull');
      press2('skip-save', 'b.');
      if (ui.currentScreen() !== 'result') err('b. 「保存しない」のあと結果カードでない ' + ui.currentScreen());
      if (localStorage.getItem(K) !== rawB) err('b. 「保存しない」で書き込み先が変わった');
      if (sub() !== '保存しませんでした') err('b. 結果カードの文「' + sub() + '」');
      if (ui.hasPlayer(st().result.id)) err('b. 保存しないのに名鑑にいる');
      if ($('.warn', app())) err('b. 結果カードに警告の帯が出ている');
    }
    // c. 上限ちょうど：1人を選んで入れ替え。選んだ選手が消え、今回の選手が末尾に入り、100人のまま（書き込み先も）
    scr = joinWith(MAXP);
    if (scr !== 'rosterFull') err('c. rosterFull にならない（' + scr + '）');
    else {
      const raw0 = localStorage.getItem(K);
      const me = st().result;
      const victim = $$('.rfull__card', app())[2];
      victim.click();
      const vid = victim.getAttribute('data-player');
      const vname = ui.players().find((p) => p.id === vid).name;
      press2('replace-save', 'c.');
      if (ui.currentScreen() !== 'result') err('c. 入れ替えたあと結果カードでない ' + ui.currentScreen());
      const ids = idsOf(localStorage.getItem(K));
      const want = idsOf(raw0).filter((id) => id !== vid).concat([me.id]);
      if (JSON.stringify(ids) !== JSON.stringify(want)) err('c. 書き込み先の並びが違う（消した選手が残る・今回の選手が末尾でない・ほかが変わった）');
      if (ids.length !== MAXP) err('c. 入れ替えたあと ' + ids.length + '人');
      if (sub() !== vname + 'と入れ替えて保存しました') err('c. 結果カードの文「' + sub() + '」（期待「' + vname + 'と入れ替えて保存しました」）');
      if (!ui.hasPlayer(me.id) || ui.hasPlayer(vid)) err('c. 画面の名鑑が入れ替わっていない');
      // 開き直しても同じ（書き込み先から読み直す）
      reopen('');
      if (idsOf(localStorage.getItem(K)).join() !== ids.join() || ui.players().length !== MAXP) err('c. 開き直したら名鑑が変わった');
    }
    // d. 前の版で上限を超えて残っている名鑑（103人）：読んでも消さず、帯が出る。入団のたびに rosterFull。減らして上限に戻ると帯が消える
    localStorage.clear();
    localStorage.setItem(K, mk(MAXP + 3));
    reopen('');
    openRoster();
    if (ui.players().length !== MAXP + 3) err('d. 読んだときに消えた ' + ui.players().length);
    if (!warnShown()) err('d. ' + (MAXP + 3) + '人なのに削除を促す帯が出ていない');
    else if (text($('.roster__warn', app())).indexOf(String(MAXP)) < 0) err('d. 帯に上限の人数が出ていない: ' + text($('.roster__warn', app())));
    if (countText().indexOf((MAXP + 3) + '/' + MAXP) < 0) err('d. 件数の表示 ' + countText());
    banCheck('名鑑' + (MAXP + 3) + '人');
    scr = joinWith(MAXP + 3);
    if (scr !== 'rosterFull') err('d. ' + (MAXP + 3) + '人で入団したら rosterFull のはず（' + scr + '）');
    else {
      if (text($('.head', app())).indexOf('いま' + (MAXP + 3) + '人') < 0) err('d. 見出しの人数「' + text($('.head', app())) + '」');
      $$('.rfull__card', app())[0].click();
      press2('replace-save', 'd.');
      if (idsOf(localStorage.getItem(K)).length !== MAXP + 3) err('d. 入れ替えで人数が変わった ' + idsOf(localStorage.getItem(K)).length);
    }
    // 減らす：3人消すと100人（上限ちょうど。帯が消える）
    reopen('');
    openRoster();
    const delOne = () => {
      const target = ui.players()[ui.players().length - 1].id;
      $('[data-player="' + target + '"] [data-action="delete"]', app()).click();
      $('[data-player="' + target + '"] [data-action="delete"]', app()).click();
    };
    delOne(); delOne(); delOne();
    if (idsOf(localStorage.getItem(K)).length !== MAXP) err('d. 3人消して ' + MAXP + '人にならない');
    if (warnShown()) err('d. ' + MAXP + '人に戻っても帯が残る');
    // e. 社会人のドラフト（選択のボタンがなく、入団が自動で決まる）でも、上限ちょうどなら「結果カードへ」のあと rosterFull。引退は結果カードのまま。書き込みは変わらない
    localStorage.clear();
    localStorage.setItem(K, mk(MAXP));
    reopen('');
    const rawE = localStorage.getItem(K);
    let eJoin = 0, eRetire = 0;
    for (let seed = 1; seed <= 120 && !(eJoin >= 1 && eRetire >= 1); seed++) {
      ui.startNewGame(52000 + seed * 7);
      stepOnce.mode = 'normal';
      let guard = 0;
      while (guard++ < 8) {
        if (!advance(true)) break;
        if (ui.currentScreen() === 'result') break;
        if (st().phase === 'result' && ui.currentScreen() === 'draft') {
          const d = ev('draft');
          ui.beats.skip();
          $('[data-primary]', app()).click();
          const want = d.drafted ? 'rosterFull' : 'result';
          if (ui.currentScreen() !== want) err('e. work' + seed + ' 「結果カードへ」のあと ' + ui.currentScreen() + '（' + want + ' のはず）');
          if (localStorage.getItem(K) !== rawE) err('e. work' + seed + ' 書き込み先が変わった');
          if (d.drafted) eJoin++; else eRetire++;
          break;
        }
        const pend = st().pending;
        if (!press(pend.options.includes('continue') ? 'continue' : 'refuse', 'direct', 'e.work' + seed)) break;
      }
    }
    if (!eJoin) err('e. 社会人の自動入団の例が見つからない');
    if (!eRetire) err('e. 社会人の自動引退の例が見つからない');
    out.push('社会人の自動入団（上限ちょうど）：入団 ' + eJoin + ' 回は rosterFull、引退 ' + eRetire + ' 回は結果カード、書き込みなし');
    out.push('上限' + MAXP + '人：99人は足して' + MAXP + '人（「' + MAXP + '人目」）／' + MAXP + '人は rosterFull（書き込み0・保存しないで名鑑も書き込み先も不変・入れ替えで末尾に今回の選手、' + MAXP + '人のまま、開き直しても同じ）／前の版の' + (MAXP + 3) + '人は消さず帯が出て入団のたびに rosterFull、減らして' + MAXP + '人で帯が消える');
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    Object.assign(G, REAL);
    ui.act = origAct;
    try { localStorage.clear(); } catch (e) { /* 使えない */ }
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
