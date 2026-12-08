// ドラフト会議（T-205。指名を引っ張る動きは T-403。ドラフトのあとの選択は T-602）。
// 1) 段階が終わった直後は「〇〇を終えて」のまとめ（進学先選択と同じ部品。ひらめき・克服・継承もここで見せる）
// 2) 指名の前：スカウト評価の内訳（Dopa.engine.scoutBreakdown）と、指名される確率の目安（Dopa.engine.draftChance）
// 3) 指名のあと（draft イベント）：指名なら「〇位指名」（球団名は出さない。D-057）、指名漏れなら「指名漏れ」
// 4) 高校・大学（phase: 'draftChoice'、pending.type 'decideDraft'。D-054）：演出のあとに pending.options の選択のボタンを出す。
//    指名：「入団する」（主ボタン）と「指名を拒否して〇〇へ進む」、指名漏れ：「〇〇へ進む」（主ボタン）と「やめる（引退）」。
//    V1（M11、T-1104）：画面の並びは「確かめの要るものが上、主ボタンがいちばん下」。下を連打しても拒否・引退にならない。
//    〇〇は pending.nextRoute の段階名。入団したときの伸びの目安（pending.joinGrowth：モード補正後。なければ joinBonus）を小さく添える。
//    押し間違いを防ぐため、拒否とやめるは2回押し（1回目でボタンが赤くなり「もう一度押すと…」に変わる。2回目で送る）。
//    押し間違い対策（D-059。時間は GUARD）：選択のボタンが押せるようになってから（演出が終わったとき・早送りしたとき・
//    早送りの長押しを離したとき）しばらくは押下を受け付けず、ボタンを薄くする（早送りの連打が選択にならない）。
//    2回押しは、1回目から間を置かない2回目を受け付けず、1回目から時間がたつと元の形に戻る
// 5) 社会人（選択なし）：指名なら入団、指名漏れなら引退が決まった形で見せ、「結果カードへ」
// M9（D-075・D-076）：高卒社会人は3・4・5年目に毎年ドラフト（pending.year・age・final）。確率の目安は年齢ごとのライン（pending.age）。
//    3・4年目の指名漏れで戦力外でなければ draftChoice（やめる〔2回押し〕／続ける〔社会人N年目へ〕）。戦力外なら引退の知らせ
// 規則は持たない。数値はイベントと pending と補助関数の値を見せるだけ。
// 演出（T-403、beats.js）：指名の前に、順位のリール（1位指名〜6位指名）を1段ずつ送って引っ張り、止まった段で溜める。
// 指名なら順位がドンと出て光る（1位は強く）。指名漏れは最後の段まで送ったあと、静かに出す。選択のボタンは最後の拍で出す。
// M11 の V8（T-1110、D-110、docs/api.md 13節）：選択の説明に「この先どうなりそうか」の見込みを添える。
// - 「指名を拒否して〇〇へ進む」：Dopa.engine.refuseOutlook(state).chance（拒否して進んだ選手が最後までに
//   指名される割合の目安）。拒否が損に読めるのを直すためで、ボタンも送る行動も増やさない
// - 高卒社会人の「続ける（社会人N年目へ）」：Dopa.engine.continueOutlook(state) の chance（いまの力のままなら、の目安）。
//   silent（今年も来年も見込みが低い）なら、確率ではなく言い切る文（config.draft.outlookSilentLabel）を出す
// どちらも値はエンジンが出す。画面は数を決めず、「ライン」の言葉とその数も出さない。
// M9 の U2（D-081 (3)・D-082 (1)、docs/api.md 13節「テストプレイの反映」）：
// - 注目度が圏外（ドラフトの前の Dopa.engine.scoutOutlook(state).level が 'none'。指名の確率の目安が10%未満）のドラフトは、
//   指名を引っ張る演出を短くする（section.dr[data-short="1"]）。注目度は「運命の指名を待つ」を押す前の state で求め、ctx.draftLevel で渡す
// - 指名漏れの選択（高校・大学・高卒社会人の3・4年目）は、注目度によらず、指名漏れが出た拍で進むボタンと「やめる」を出し、
//   その場で押せる（受け付け待ちなし、演出の残りを待たせない。[data-fx-pass="on"]）。結果より先には出さない（D-046）。
//   拒否・やめるの2回押し（D-059 (2)）は残す。指名されたときの選択は今までどおり（最後の拍で出し、受け付け待ちあり）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function num(v) {
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  function signed(v) {
    return (v >= 0 ? '+' : '') + num(v);
  }

  function breakdown(scout) {
    var rows = [
      ['能力', '平均 ' + num(scout.average) + '・上位2つ ' + num(scout.top2), num(scout.base)],
      ['大会の実績', null, signed(scout.tournament)],
      ['学校', null, signed(scout.school)],
      ['特殊能力', null, signed(scout.abilities)],
    ];
    var items = rows.map(function (r) {
      return el('div', { class: 'kv' }, [
        el('dt', null, [el('span', { 'data-nowrap': true, text: r[0] }), r[1] ? el('small', { class: 'kv__note', text: r[1] }) : null]),
        el('dd', { text: r[2] }),
      ]);
    });
    items.push(el('div', { class: 'kv kv--total' }, [el('dt', { text: 'スカウト評価' }), el('dd', { text: num(scout.total) })]));
    return el('dl', { class: 'card kvs dr__kvs' }, items);
  }

  // 演出の拍（ミリ秒。見た目の値）
  var STEP_FROM = 600; // 1段目を送る時刻
  var STEP_GAP = 380; // 段を送る間隔
  var HOLD_GAP = 380; // 止まった段で溜め始めるまで
  var PICK_GAP = 950; // 溜めてから指名が出るまで
  var MISS_GAP = 1100; // 溜めてから指名漏れが出るまで（静かに）
  var NEXT_GAP = 700; // 指名漏れから次の進路まで
  var CHOICE_GAP = 600; // 結果が出てから選択のボタンが出るまで
  // 注目度が圏外のドラフトの短い演出（U2）
  var SHORT = { stepFrom: 200, stepGap: 90, holdGap: 120, pickGap: 500, missGap: 350, nextGap: 300, choiceGap: 300, settle: 250 };
  var NORMAL = { stepFrom: STEP_FROM, stepGap: STEP_GAP, holdGap: HOLD_GAP, pickGap: PICK_GAP, missGap: MISS_GAP, nextGap: NEXT_GAP, choiceGap: CHOICE_GAP, settle: undefined };

  // 選択の押し間違い対策（D-059。見た目の値。ミリ秒）。自己テストは一時的に変えて試す（ui.choiceGuard.GUARD）
  //   lockMs：選択のボタンが押せるようになってから（演出の終わり・早送りの長押しを離したときの遅い方）、押下を受け付けない間
  //   gapMs ：2回押し（拒否・やめる）の1回目から、2回目を受け付けるまでの最低の間
  //   armMs ：2回押しの1回目から、元の形（赤くない）に戻すまで
  //   pollMs：早送りの長押しを押したままの間、離したかを見直す間隔
  var GUARD = { lockMs: 400, gapMs: 300, armMs: 4000, pollMs: 100 };

  // 順位のリールのラベル（指名順位の数の並び。表示だけ。D-055：育成はない）
  function rankLabels() {
    var ranks = [];
    Dopa.config.draft.rankTiers.forEach(function (t) { if (ranks.indexOf(t.rank) < 0) ranks.push(t.rank); });
    ranks.sort(function (a, b) { return a - b; });
    return ranks.map(function (r) { return Dopa.view.draftRankLabel(r) + '指名'; });
  }

  // リールが止まる段（指名の順位。指名漏れは最後の段まで送る）
  function stopIndex(ev, labels) {
    if (ev.drafted) {
      var i = labels.indexOf(Dopa.view.draftRankLabel(ev.rank) + '指名');
      if (i >= 0) return i;
    }
    return labels.length - 1;
  }

  // choice：選択のボタンを出す拍で呼ぶ関数（選択のない社会人は null）。T：拍の間（NORMAL か SHORT）。
  // missChoice：指名漏れの選択（U2）。選択のボタンは指名漏れが出た拍で出す（'next'・'choice' の拍を待たない）
  function draftBeats(ev, reel, wait, stop, choice, T, missChoice) {
    var beats = [{ name: 'open', at: 0, sound: 'start', fn: function () { ui.beats.reelTo(reel, 0); } }];
    var t = 0;
    for (var i = 1; i <= stop; i++) {
      t = T.stepFrom + (i - 1) * T.stepGap;
      beats.push({ name: 's' + i, at: t, sound: 'tick', fn: ui.beats.reelTo.bind(null, reel, i) });
    }
    t = (stop ? t : T.stepFrom) + T.holdGap;
    beats.push({ name: 'hold', at: t, sound: 'holdTick', level: 3, fn: function () { wait.classList.add('fx-hold'); } });
    if (ev.drafted) {
      t += T.pickGap;
      beats.push({ name: 'pick', at: t, reveal: true, fx: stop === 0 ? 'grandSlam' : 'homeRun', climax: true });
    } else if (missChoice) {
      t += T.missGap;
      beats.push({ name: 'miss', at: t, reveal: true, fn: choice });
      return beats;
    } else {
      t += T.missGap;
      beats.push({ name: 'miss', at: t, reveal: true });
      t += T.nextGap;
      beats.push({ name: 'next', at: t });
    }
    if (choice) beats.push({ name: 'choice', at: t + T.choiceGap, fn: choice });
    return beats;
  }

  function renderSummary(root, ctx, title) {
    var state = ctx.state;
    var ended = ui.findEvent(ctx.events, 'stageEnded');
    var section = root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'summary' }, [
        ui.head(ui.stageLabel(ended.stage) + 'を終えて', ui.nameSub(state.player)),
        el('div', { class: 'body body--center' }, [ui.stageEndSummary(ctx.events), ui.stageEndStats(state.player, ended.stage)]),
        ui.foot([
          ui.button(title + 'へ', function () {
            ui.show('draft', ui.context({ summarySeen: true }));
          }, { primary: true, action: 'next' }),
        ]),
      ]),
    );
    // 演出（T-403）：成長型の判明と、ひらめき・克服・継承を1つずつ出す
    return ui.beats.summary(section, ctx);
  }

  // 見出しの副題：名前と、そのドラフトの学年・年齢（M9：高卒社会人は3・4・5年目に毎年ある。year がない古い形は年齢だけ）
  function headSub(state, kind, year, age) {
    var grade = typeof year === 'number' ? Dopa.view.gradeLabel(kind, year) + '・' : '';
    return [ui.nameEl('span', null, state.player.name, 'inline'), '（' + grade + age + '歳）'];
  }

  // 社会人のドラフトの一言（M9、D-075）：最後のドラフトか、まだ次の年があるか（pending.final を見せるだけ）
  function workNote(pending) {
    if (pending.kind !== 'workHigh' && pending.kind !== 'workUniv') return null;
    // M11（V7、D-111）：チームを離れることの言い方は config（退団）から読む
    var text = pending.final === false
      ? '指名されなくても、' + ui.releaseLabel('released') + 'にならなければ来年もドラフトがある'
      : '最後のドラフト。指名されなければ引退';
    return el('p', { class: 'dr__work-note', 'data-final': pending.final === false ? '0' : '1', text: text });
  }

  function renderBefore(root, ctx, title) {
    var state = ctx.state;
    var pending = state.pending;
    var scout = Dopa.engine.scoutBreakdown(state);
    // M9：年齢ごとのライン（pending.age）で確率の目安を出す。指名ラインの数は出さない
    var chance = Dopa.engine.draftChance(scout.total, pending.kind, state.mode, pending.age);
    root.appendChild(
      el('section', { class: 'screen dr', 'data-step': 'before', 'data-kind': pending.kind, 'data-year': typeof pending.year === 'number' ? String(pending.year) : null }, [
        ui.head(title, headSub(state, pending.kind, pending.year, pending.age)),
        el('div', { class: 'body body--center dr__body' }, [
          el('p', { class: 'dr__lead', text: 'スカウトの評価' }),
          breakdown(scout),
          el('div', { class: 'dr__chance' }, [
            el('span', { class: 'dr__chance-label', text: '指名される確率の目安' }),
            el('span', { class: 'dr__chance-value', 'data-nowrap': true, text: ui.pct(chance) }),
            ui.meter(chance, 'meter--gold'),
          ]),
          workNote(pending),
        ]),
        ui.foot([
          ui.button('運命の指名を待つ', function () {
            // 注目度はドラフトの前の state で求める（U2。指名のあとの state では次のドラフトの値になる）
            ui.act({ type: 'draft' }, { stay: 'draft', extra: { draftLevel: draftLevel(state) } });
          }, { primary: true, action: 'draft' }),
        ]),
      ]),
    );
  }

  // ドラフトの前の state の注目度（ScoutOutlook の level。出せなければ null）
  function draftLevel(state) {
    var o = Dopa.engine.scoutOutlook ? Dopa.engine.scoutOutlook(state) : null;
    return o ? o.level : null;
  }
  ui.draftLevelOf = draftLevel;

  // 進む先の説明（routeDecided・draftChoice の pending の overall と threshold）
  function routeWhy(overall, threshold) {
    return 'ドラフト時の総合 ' + Dopa.view.statValue(overall) + (threshold !== null && threshold !== undefined ? '（大学へ進む目安 ' + threshold + '）' : '');
  }

  function infoRow(label, value, note, cls, outlook) {
    return el('div', { class: 'dr__opt' + (cls ? ' ' + cls : '') }, [
      el('span', { class: 'dr__opt-label', 'data-nowrap': true, text: label }),
      el('span', { class: 'dr__opt-value' }, [
        el('span', { 'data-nowrap': true, text: value }),
        note ? el('small', { class: 'dr__opt-note', text: note }) : null,
        // V8（M11、T-1110）：見込みの1行。前向き（up）と、言い切り（down）で色を変える
        outlook ? el('small', { class: 'dr__opt-outlook', 'data-outlook': outlook.tone, text: outlook.text }) : null,
      ]),
    ]);
  }

  // V8（M11、T-1110。D-110）の見込み。エンジンの値を文にするだけで、画面は数を決めない。
  // 局面が合わなければエンジンが null を返す（古い state でも例外にしない）
  function engineOutlook(name, state) {
    try {
      var fn = Dopa.engine[name];
      return typeof fn === 'function' && state ? fn(state) : null;
    } catch (e) {
      return null;
    }
  }

  // 見込みの確率の見せ方。1%に満たない値を「0%」と言い切らない（0%と出すのがいちばん応えた、という
  // テストプレイの声への答え。言い切るのは silent のときだけ）。ほかの所の確率の表示は今までどおり ui.pct
  function chanceText(x) {
    if (x > 0 && x < 0.01) return '1%未満';
    return ui.pct(x);
  }

  // 「指名を拒否して〇〇へ進む」の見込み（D-110 (1)）：拒否して進んだ選手が最後までに指名される割合の目安。
  // 値は config.draft.refuseOutlook（tools/sim.mjs で測った値。モードごと）をエンジンが読んだもの
  function refuseOutlookText(state) {
    var o = engineOutlook('refuseOutlook', state);
    if (!o || typeof o.chance !== 'number') return null;
    return { tone: 'up', text: '拒否して進んだ選手の' + chanceText(o.chance) + 'は、最後までに指名されている（目安）' };
  }

  // 高卒社会人の「続ける」の見込み（D-110 (2)(3)）：いまの力のままで来年受けたときの目安。
  // silent（今年も来年も見込みが低い）のときは、確率ではなく config の言い切る文を出す。
  // 言い切らないときは数で出すが、低い見込みを前向きな色では出さない（flat）
  function continueOutlookText(state) {
    var o = engineOutlook('continueOutlook', state);
    if (!o) return null;
    if (o.silent) return { tone: 'down', text: ui.cfg().draft.outlookSilentLabel + '。いまの力のままでは、来年も指名は見込めない' };
    var low = o.chance < ui.cfg().draft.outlookSilentBelow;
    return { tone: low ? 'flat' : 'up', text: 'いまの力のままなら、来年の指名の見込みは' + chanceText(o.chance) + '（目安）' };
  }

  // 入団したときの伸びの目安（D-059）：モード補正後の pending.joinGrowth（丸めは結果カードの伸びの帯と同じ）。なければ joinBonus
  function joinEstimate(pending) {
    if (typeof pending.joinGrowth === 'number') return ui.gainText(pending.joinGrowth);
    return String(pending.joinBonus);
  }

  // 選択の文言（pending.options の識別子ごと。ボタン、説明の行、2回押しの確かめ）
  // 戦力外の判定の短い文（M9、D-076。ReleaseCheck の値を見せるだけ）
  function releaseText(rc) {
    return '総合 ' + Dopa.view.statValue(rc.overall) + '・基準 ' + rc.threshold;
  }

  function choiceTexts(pending, state) {
    // M9（D-075）：高卒社会人の3・4年目の指名漏れは、同じ段階の次の年へ「続ける」（nextRoute は null、nextYear に学年）
    var stay = pending.nextRoute === null && typeof pending.nextYear === 'number';
    var next = stay ? Dopa.view.gradeLabel(pending.kind, pending.nextYear) : ui.stageLabel(pending.nextRoute);
    // M11（V7、D-111）：チームの判定の言い方は config（残留・退団）から読む
    var kept = stay && pending.release ? 'チームの判定は' + ui.releaseLabel('kept') + '（' + releaseText(pending.release) + '）' : null;
    return {
      join: { button: '入団する', label: '入団する', value: '全能力 +' + joinEstimate(pending) + '（目安）', note: '入団で伸びて、名鑑に残る' },
      // V8（M11、T-1110）：拒否は「伸びはなし」だけだと損に読めるので、最後までに指名される見込みを添える
      refuse: {
        button: '指名を拒否して' + next + 'へ進む',
        label: '拒否する',
        value: next + 'へ',
        note: '伸びはなし。' + routeWhy(pending.overall, pending.threshold),
        outlook: refuseOutlookText(state),
        confirm: 'もう一度押すと指名を拒否します',
      },
      continue: stay
        ? { button: '続ける（' + next + 'へ）', label: '続ける', value: next + 'へ', note: kept || '来年もドラフトがある', outlook: continueOutlookText(state) }
        : { button: next + 'へ進む', label: '進む', value: next + 'へ', note: routeWhy(pending.overall, pending.threshold) },
      retire: { button: 'やめる（引退）', label: 'やめる', value: '引退', note: 'ここで終わり。名鑑には残らない', confirm: 'もう一度押すと引退します' },
    };
  }

  function now() {
    return Date.now();
  }

  // いまの画面の選択のボタンの見張り（ui.choiceGuard から使う）
  var activeGuard = null;

  // 選択のボタン。作る順は pending.options のとおり（api.md 6節）で、画面に置く並びは guard.order
  // （確かめの要るものが上、主ボタンがいちばん下。V1、M11）。確かめの要るもの（拒否・やめる。choiceTexts の confirm）は
  // 2回押しで、主ボタンにはしない（主ボタンは確かめの要らない方：入団する・進む）。
  // ctx.armChoice（見本）を渡すと、その選択を1回押した形で描く（撮る絵が変わらないよう、見本は時間切れにしない）。
  // 押し間違い対策（D-059、GUARD）：
  //   - 受け付け待ち：演出が終わると（'fxend'。時間・タップ・長押しの早送りのどれでも）GUARD.lockMs の間は押下を受け付けない。
  //     早送りの長押しを押している間と、離してから GUARD.lockMs の間も同じ（hold.js の、離したあとの1回の click を捨てる仕組みの上に重ねる）。
  //     その間はボタンに [data-locked] と aria-disabled を付けて薄くする。演出の途中のタップは beats.js が早送りに変える（ここまで届かない）
  //   - 2回押し：1回目から GUARD.gapMs 未満の2回目は受け付けない（押した形のまま）。GUARD.armMs たつと元の形に戻る
  // 戻り値 { buttons, onChoiceBeat（選択のボタンが出る拍で呼ぶ）, onEnd（演出の終わりで呼ぶ）, dispose（画面を離れるとき） }
  // missChoice（U2）：指名漏れの選択。受け付け待ちはせず、指名漏れが出た拍（onChoiceBeat）で全部のボタンを出して押せるようにする
  function choiceButtons(pending, ctx, missChoice) {
    var texts = choiceTexts(pending, ctx.state);
    var buttons = [];
    var g = { readyAt: null, released: !!missChoice, armedAt: 0, armTimer: null, lockTimer: null, settle: null, done: null };

    function lockUntil() {
      var from = g.readyAt;
      var rel = ui.hold && ui.hold.releasedAt ? ui.hold.releasedAt() : 0;
      if (rel > from) from = rel;
      return from + GUARD.lockMs;
    }
    // いま押下を受け付けないか（演出が終わる前は beats.js がタップを早送りに変えるので、ここでは見ない）
    function locked() {
      if (g.readyAt === null || g.released) return false;
      if (ui.hold && ui.hold.active()) return true;
      return now() < lockUntil();
    }
    function look(b, on) {
      if (on) {
        b.setAttribute('data-locked', '');
        b.setAttribute('aria-disabled', 'true');
      } else {
        b.removeAttribute('data-locked');
        b.removeAttribute('aria-disabled');
      }
    }
    function settled() {
      if (g.done) g.done();
      g.done = null;
      if (ui.screenSettle === g.settle) ui.screenSettle = null;
      g.settle = null;
    }
    // 見た目を受け付け待ちに合わせ、解けるころにもう一度見る（長押しを押したままなら離すまで見張る）
    function refresh() {
      if (g.lockTimer) clearTimeout(g.lockTimer);
      g.lockTimer = null;
      var on = locked();
      buttons.forEach(function (b) { look(b, on); });
      if (!on) return settled();
      if (!g.settle) {
        // 自己テストとスクリーンショットは解けてから測る（selftest.js の ui.screenSettle）
        g.settle = new Promise(function (r) { g.done = r; });
        ui.screenSettle = g.settle;
      }
      var wait = ui.hold && ui.hold.active() ? GUARD.pollMs : Math.max(0, lockUntil() - now()) + 1;
      g.lockTimer = setTimeout(refresh, wait);
    }

    function disarm() {
      if (g.armTimer) clearTimeout(g.armTimer);
      g.armTimer = null;
      buttons.forEach(function (b) {
        if (!b.hasAttribute('data-armed')) return;
        b.removeAttribute('data-armed');
        b.classList.remove('btn--danger');
        b.textContent = texts[b.getAttribute('data-choice')].button;
      });
    }
    function arm(b, forever) {
      disarm();
      b.setAttribute('data-armed', '');
      b.classList.add('btn--danger');
      b.textContent = texts[b.getAttribute('data-choice')].confirm;
      g.armedAt = now();
      if (!forever) g.armTimer = setTimeout(disarm, GUARD.armMs);
    }
    var primary = null;
    pending.options.forEach(function (choice) {
      if (primary === null && texts[choice] && !texts[choice].confirm) primary = choice;
    });
    pending.options.forEach(function (choice) {
      var t = texts[choice] || { button: choice };
      var main = choice === primary;
      var b = ui.button(t.button, function () {
        if (locked()) return; // 押せるようになった直後（早送りの連打など）
        if (t.confirm) {
          var armed = b.hasAttribute('data-armed');
          if (armed && g.armTimer && now() - g.armedAt >= GUARD.armMs) {
            disarm(); // 時間切れ（時計が遅れても、押した時刻で決める）
            armed = false;
          }
          if (!armed) return arm(b);
          if (now() - g.armedAt < GUARD.gapMs) return; // 速すぎる2回目
        }
        disarm();
        ui.act({ type: 'decideDraft', choice: choice });
      }, { primary: main, action: 'choice', className: main ? null : 'dr__choice-sub' });
      b.setAttribute('data-choice', choice);
      if (t.confirm) b.setAttribute('data-confirm', '');
      buttons.push(b);
    });
    buttons.forEach(function (b) {
      if (ctx.armChoice && b.getAttribute('data-choice') === ctx.armChoice && b.hasAttribute('data-confirm')) arm(b, true);
    });

    // V1（M11、T-1104。docs/api.md 13節）：画面の縦の並びは「確かめの要るもの（拒否・やめる）が上、主ボタンが下」。
    // 片手でスマホの下を連打しても、いちばん下は必ず「入団する」「〇〇へ進む」になる（拒否が確定しない）。
    // pending.options の並び（['join','refuse']）と送る行動は変えない。buttons は options の並びのままで、
    // 画面に置く並びだけを order で入れ替える
    var order = buttons.filter(function (b) { return !b.hasAttribute('data-primary'); })
      .concat(buttons.filter(function (b) { return b.hasAttribute('data-primary'); }));

    var guard = {
      buttons: buttons,
      order: order,
      // 選択のボタンが出る拍：主ボタン以外は薄い形で出す（主ボタンはまだ「早送り」）。
      // 指名漏れの選択（U2）は、全部のボタンをその場で押せる形にし、主ボタンの文字を戻す（演出の残りの間も早送りにしない）
      onChoiceBeat: function () {
        if (missChoice) {
          buttons.forEach(function (b) {
            b.setAttribute('data-fx-pass', 'on');
            if (b.hasAttribute('data-fx-skip')) {
              b.removeAttribute('data-fx-skip');
              b.textContent = texts[b.getAttribute('data-choice')].button;
            }
          });
          return;
        }
        buttons.forEach(function (b) { if (!b.hasAttribute('data-primary')) look(b, true); });
      },
      onEnd: function () {
        g.readyAt = now();
        refresh();
      },
      // 受け付け待ちをすぐ解く（自己テストと画面の通しの操作が使う。本物の操作では呼ばない）
      release: function () {
        g.released = true;
        refresh();
      },
      locked: locked,
      dispose: function () {
        if (g.lockTimer) clearTimeout(g.lockTimer);
        if (g.armTimer) clearTimeout(g.armTimer);
        g.lockTimer = g.armTimer = null;
        settled();
        if (activeGuard === guard) activeGuard = null;
      },
    };
    activeGuard = guard;
    return guard;
  }

  // 選択の押し間違い対策の口（自己テスト・画面の通しの操作用）
  ui.choiceGuard = {
    GUARD: GUARD,
    // いまの画面の受け付け待ちを解く。選択の画面でなければ false
    // 進学先の確認（U8、school.js の ui.schoolConfirm）の2回押しの間も、同じく待たない
    release: function () {
      if (ui.schoolConfirm) ui.schoolConfirm.release();
      if (!activeGuard) return false;
      activeGuard.release();
      return true;
    },
    // いまの画面の選択のボタンが押下を受け付けない状態か
    locked: function () {
      return !!activeGuard && activeGuard.locked();
    },
  };

  function renderAfter(root, ctx, title, ev) {
    var state = ctx.state;
    var pending = state.phase === 'draftChoice' && state.pending && state.pending.type === 'decideDraft' ? state.pending : null;
    // U2：注目度が圏外のドラフトは短い演出。指名漏れの選択は、指名漏れが出た拍で選べる
    var short = ctx.draftLevel === 'none';
    var missChoice = !ev.drafted && !!pending;
    var ended = ui.findEvent(ctx.events, 'gameEnded');
    // M9（D-076）：ドラフトのあとの戦力外の判定（高卒社会人の3・4年目の指名漏れ）。戦力外なら引退の知らせに使う
    var check = ui.findEvent(ctx.events, 'releaseCheck');
    var released = check && check.released ? check : null;
    // M9 の U9（D-084 (2)）：指名ラインの数と「ライン」の言葉は出さず、そのドラフトの指名の確率（ev.chance）で言う
    var scoutLine = 'スカウト評価 ' + num(ev.scout.total) + '・指名の確率 ' + ui.pct(ev.chance);
    var labels = rankLabels();
    var stop = stopIndex(ev, labels);
    var reel = ui.beats.reel(labels, stop, 'dr__reel');
    var wait = ui.beats.until(ev.drafted ? 'pick' : 'miss', 'fx-box dr__wait', [el('p', { class: 'fx-box__label', text: '指名の行方は…' }), reel]);
    var body = [wait];
    var info = null;
    if (ev.drafted) {
      body.push(ui.beats.mark(el('div', { class: 'dr__pick', 'data-rank': String(ev.rank) }, [
        el('p', { class: 'dr__rank', 'data-nowrap': true, text: Dopa.view.draftRankLabel(ev.rank) + '指名！' }),
        el('p', { class: 'announce__sub', text: scoutLine }),
      ]), 'pick', 'fx-gone fx-slam'));
      if (pending) {
        var tp = choiceTexts(pending, state);
        info = el('div', { class: 'card dr__opts' }, pending.options.map(function (c) {
          return infoRow(tp[c].label, tp[c].value, tp[c].note, 'dr__opt--' + c, tp[c].outlook);
        }));
      } else if (ended) {
        // 社会人のドラフト：選択なしで入団（D-054。M9：高卒社会人は3・4・5年目のどのドラフトでも）
        info = el('div', { class: 'card dr__next dr__next--join' }, [
          el('p', { class: 'dr__next-label', text: workDraftLabel(ev) }),
          el('p', { class: 'dr__next-value', 'data-nowrap': true, text: '入団決定' }),
          el('p', { class: 'dr__next-why', text: '入団で全能力が伸びる。結果カードで確かめよう' }),
        ]);
      }
      if (info) body.push(ui.beats.mark(info, pending ? 'choice' : 'pick', 'fx-gone fx-fade'));
    } else {
      body.push(ui.beats.mark(el('div', { class: 'announce announce--lose dr__miss' }, [
        el('p', { class: 'announce__big', 'data-nowrap': true, text: '指名漏れ' }),
        el('p', { class: 'announce__sub', text: scoutLine }),
      ]), 'miss', 'fx-gone fx-fade'));
      if (pending) {
        var tm = choiceTexts(pending, state);
        info = el('div', { class: 'card dr__opts' }, pending.options.map(function (c) {
          return infoRow(tm[c].label, tm[c].value, tm[c].note, 'dr__opt--' + c, tm[c].outlook);
        }));
        info = ui.beats.mark(info, 'miss', 'fx-gone fx-fade');
      } else if (ended && ended.reason === 'released' && released) {
        // M9（D-076）：高卒社会人の3・4年目の指名漏れのあと、戦力外の判定に届かず引退
        info = el('div', { class: 'card dr__next dr__next--end dr__next--released', 'data-reason': 'released' }, [
          el('p', { class: 'dr__next-label', text: ui.releaseLabel('released') }),
          el('p', { class: 'dr__next-value', 'data-nowrap': true, text: Dopa.view.endingLabel({ reason: 'released' }) }),
          el('p', { class: 'dr__next-why', text: releaseText(released) + 'に届かず。この選手は名鑑に残らない' }),
        ]);
      } else if (ended) {
        // 社会人のドラフト（最後）で指名漏れ：引退（D-053）
        info = el('div', { class: 'card dr__next dr__next--end', 'data-reason': ended.reason || null }, [
          el('p', { class: 'dr__next-label', text: '最後のドラフト' }),
          el('p', { class: 'dr__next-value', 'data-nowrap': true, text: '現役引退' }),
          el('p', { class: 'dr__next-why', text: 'ここで夢はついえた。この選手は名鑑に残らない' }),
        ]);
      }
      if (info && !pending) info = ui.beats.mark(info, 'next', 'fx-gone fx-fade');
      if (info) body.push(info);
    }
    var foot;
    var guard = null;
    if (pending) {
      guard = choiceButtons(pending, ctx, missChoice);
      // 主ボタンは演出の間「早送り」として見せ、ほかの選択は最後の拍（指名漏れは指名漏れが出た拍）で出す（結果を先に見せない）
      var at = missChoice ? 'miss' : 'choice';
      // 並びは guard.order（主ボタンがいちばん下。V1）。送る行動と pending.options の並びは変わらない
      foot = ui.foot(guard.order.map(function (b) { return b.hasAttribute('data-primary') ? b : ui.beats.mark(b, at, 'fx-gone fx-fade'); }));
    } else {
      var to = ui.screenFor(state, ctx.events);
      var label = to === 'result' ? '結果カードへ' : to === 'school' ? '進学先選びへ' : 'つぎへ';
      foot = ui.foot([ui.button(label, function () { ui.proceed(); }, { primary: true, action: 'next' })]);
    }
    var section = root.appendChild(
      el('section', {
        class: 'screen dr',
        'data-step': pending ? 'choice' : 'after',
        'data-drafted': ev.drafted ? '1' : '0',
        'data-kind': ev.kind,
        'data-year': typeof ev.year === 'number' ? String(ev.year) : null,
        'data-reason': ended && ended.reason ? ended.reason : null,
        'data-short': short ? '1' : null,
        'data-level': ctx.draftLevel || null,
      }, [
        ui.head(title, headSub(state, ev.kind, ev.year, ev.age)),
        el('div', { class: 'body body--center dr__body' }, body),
        foot,
      ]),
    );
    var T = short ? SHORT : NORMAL;
    if (!guard) return ui.beats.start(section, draftBeats(ev, reel, wait, stop, null, T, false), ctx, T.settle);
    section.addEventListener('fxend', guard.onEnd);
    var stopBeats = ui.beats.start(section, draftBeats(ev, reel, wait, stop, guard.onChoiceBeat, T, missChoice), ctx, T.settle);
    return function () {
      if (stopBeats) stopBeats();
      guard.dispose();
    };
  }

  // 社会人のドラフトで入団したときの札（M9：高卒社会人は「社会人3年目のドラフト」の形。year がなければ「社会人のドラフト」）
  function workDraftLabel(ev) {
    return typeof ev.year === 'number' ? Dopa.view.gradeLabel(ev.kind, ev.year) + 'のドラフト' : '社会人のドラフト';
  }

  // 最後に受けたドラフトの結果（DraftResult。draft イベントと同じ形）。選択を待つ局面を events なしで描くとき
  function lastDraft(state) {
    var stages = (state.career && state.career.stages) || [];
    for (var i = stages.length - 1; i >= 0; i--) if (stages[i].draft) return stages[i].draft;
    return null;
  }

  ui.registerScreen('draft', {
    render: function (root, ctx) {
      var state = ctx.state;
      if (!state || !state.player) return ui.show('title');
      var ev = ui.findEvent(ctx.events, 'draft');
      // 選択を待つ局面（draftChoice）を draft イベントなしで描くとき（描き直し・見本）は、経歴の最後のドラフトの結果を使う
      if (!ev && state.phase === 'draftChoice') ev = lastDraft(state);
      var kind = ev ? ev.kind : state.pending && state.pending.type === 'draft' ? state.pending.kind : null;
      if (!kind) return ui.show('title');
      // M11（V7、T-1109）：見出しは種類を付けずに config の言い方（「高卒ドラフト会議」とは言わない）
      var title = ui.draftMeetingLabel();
      if (ev) return renderAfter(root, ctx, title, ev);
      // V3（M11、T-1104）：見せる中身のないまとめ（ui.stageEndHasContent）は出さず、そのまま指名の前の画面へ送る
      if (!ctx.summarySeen && ui.findEvent(ctx.events, 'stageEnded') && ui.stageEndHasContent(ctx.events)) return renderSummary(root, ctx, title);
      renderBefore(root, ctx, title);
    },
  });

  // ---- 見本（?screen=draft&preset=…） ----

  // 見つけたら ctx の追加分 { draftLevel }（ドラフトの前の state の注目度。U2 の短い演出）を返す。なければ見つからない印
  function draftScene(params, label, test, play) {
    var scene = ui.findScene(params, {
      play: play,
      match: function (prev, r, action) {
        if (action.type !== 'draft') return false;
        var ev = ui.findEvent(r.events, 'draft');
        return !!ev && test(ev, r, prev);
      },
    });
    return ui.useScene(scene) ? { draftLevel: draftLevel(scene.prev) } : ui.sceneMissing(label);
  }

  // 見本が見つかったか（draftScene の戻り値）
  function found(x) {
    return !!x && !x.presetMissing;
  }

  // 指名の前（まとめを見たあと）
  ui.registerPreset('draft', 'before', function () {
    return { summarySeen: true };
  });

  // 上位指名
  ui.registerPreset('draft', 'drafted', function (params) {
    return draftScene(params, '上位指名', function (ev) {
      return ev.drafted && ev.rank === 1;
    }, { policy: 'smart', mode: 'normal', forcedSchools: { high: 'elite' } });
  });

  // 高校のドラフトのあとの選択（D-054）。指名された（入団する／指名を拒否して進む）
  function choiceScene(params, label, kind, drafted) {
    return draftScene(params, label, function (ev, r) {
      return ev.kind === kind && ev.drafted === drafted && r.state.phase === 'draftChoice';
    });
  }
  ui.registerPreset('draft', 'choice-pick', function (params) {
    return choiceScene(params, '高校で指名されて選ぶ', 'high', true);
  });

  // 高校で指名漏れ（やめる／次の進路へ進む）
  ui.registerPreset('draft', 'choice-miss', function (params) {
    return choiceScene(params, '高校で指名漏れして選ぶ', 'high', false);
  });

  // 大学のドラフトのあとの選択（指名・指名漏れのどちらでも）
  ui.registerPreset('draft', 'choice-univ', function (params) {
    return draftScene(params, '大学のドラフトのあとの選択', function (ev, r) {
      return ev.kind === 'university' && r.state.phase === 'draftChoice';
    });
  });

  // 押し間違いの確かめ：高校で指名漏れして「やめる（引退）」を1回押した形（もう一度押すと引退する）
  ui.registerPreset('draft', 'choice-confirm', function (params) {
    var x = choiceScene(params, '高校で指名漏れして選ぶ', 'high', false);
    if (found(x)) x.armChoice = 'retire';
    return x;
  });

  // 社会人のドラフト（最後。選択なし）で指名漏れ → 引退（D-053。M9：最後のドラフトの指名漏れ、reason 'lastDraft'）
  ui.registerPreset('draft', 'work-retire', function (params) {
    return draftScene(params, '社会人での指名漏れ', function (ev, r) {
      return !ev.drafted && r.state.phase === 'result' && !!r.state.ending && r.state.ending.reason === 'lastDraft';
    });
  });

  // 社会人のドラフトで指名 → 選択なしで入団
  ui.registerPreset('draft', 'work-join', function (params) {
    return draftScene(params, '社会人での指名', function (ev, r) {
      return ev.drafted && r.state.phase === 'result';
    });
  });

  // M9（D-075）：高卒社会人3・4年目の指名漏れで、戦力外の判定に残り「やめる（引退）／続ける」で止まった形
  ui.registerPreset('draft', 'work-continue', function (params) {
    return draftScene(params, '高卒社会人の続ける・やめる', function (ev, r) {
      return ev.kind === 'workHigh' && !ev.drafted && r.state.phase === 'draftChoice';
    });
  });

  // M9：高卒社会人の4・5年目のドラフト会議（22歳・23歳）。指名・指名漏れのどちらでも
  // T-920 の指摘（D-086）：work-released と同じ絵にならないよう、5年目の最後のドラフトか、4・5年目の指名の場面に絞る
  ui.registerPreset('draft', 'work-late', function (params) {
    return draftScene(params, '高卒社会人の5年目の最後のドラフトか4・5年目の指名', function (ev) {
      return ev.kind === 'workHigh' && (ev.year === 5 || (ev.year >= 4 && ev.drafted));
    });
  });

  // M9（D-076）：高卒社会人3・4年目の指名漏れのあと、続けて戦力外になった場面
  ui.registerPreset('draft', 'work-released', function (params) {
    return draftScene(params, '指名漏れのあとの戦力外', function (ev, r) {
      var rc = ui.findEvent(r.events, 'releaseCheck');
      return ev.kind === 'workHigh' && !ev.drafted && !!rc && rc.released;
    });
  });

  // 演出（T-403）の途中。3位以下の指名の場面で、順位のリールを送っている最中（fx-wait）、止まった段で溜めている最中
  // （fx-hold）、指名がドンと出て光った瞬間（fx-pick）。指名漏れの場面で、最後の段まで送って溜めている最中（fx-miss）
  var FX_WAIT_RANK = 3;
  // 演出を見せる見本なので、短い演出（注目度が圏外）でない場面を選ぶ
  function laterPick(params) {
    return draftScene(params, FX_WAIT_RANK + '位以下の指名', function (ev, r, prev) {
      return ev.drafted && ev.rank >= FX_WAIT_RANK && draftLevel(prev) !== 'none';
    });
  }
  [['fx-wait', 's2'], ['fx-hold', 'hold'], ['fx-pick', 'pick']].forEach(function (p) {
    ui.registerPreset('draft', p[0], function (params) {
      var x = laterPick(params);
      if (found(x)) x.fxFreeze = p[1];
      return x;
    });
  });
  ui.registerPreset('draft', 'fx-miss', function (params) {
    var x = draftScene(params, '高校で指名漏れして選ぶ', function (ev, r, prev) {
      return ev.kind === 'high' && !ev.drafted && r.state.phase === 'draftChoice' && draftLevel(prev) !== 'none';
    });
    if (found(x)) x.fxFreeze = 'hold';
    return x;
  });

  // V8（M11、T-1110）の見本。見込みの1行（.dr__opt-outlook）が出た形を画像で見る

  // 高校で指名されて「拒否する」の見込みが出た形（拒否して進んだ選手の何%が最後までに指名されるか）
  ui.registerPreset('draft', 'outlook-refuse', function (params) {
    return draftScene(params, '高校で指名されて拒否の見込みが出る', function (ev, r) {
      if (ev.kind !== 'high' || !ev.drafted || r.state.phase !== 'draftChoice') return false;
      var o = Dopa.engine.refuseOutlook(r.state);
      return !!o && typeof o.chance === 'number';
    });
  });

  // 高卒社会人の「続ける」に来年の見込みが出た形（まだ声がかかりうる＝言い切らない）
  ui.registerPreset('draft', 'outlook-continue', function (params) {
    return draftScene(params, '高卒社会人の続けるの見込み', function (ev, r) {
      if (ev.kind !== 'workHigh' || ev.drafted || r.state.phase !== 'draftChoice') return false;
      var o = Dopa.engine.continueOutlook(r.state);
      return !!o && !o.silent;
    });
  });

  // 高卒社会人の「続ける」で、2年続けて見込みが低く「もう声はかからない」と言い切る形（V8 の要）
  ui.registerPreset('draft', 'outlook-silent', function (params) {
    return draftScene(params, '高卒社会人のもう声はかからない', function (ev, r) {
      if (ev.kind !== 'workHigh' || ev.drafted || r.state.phase !== 'draftChoice') return false;
      var o = Dopa.engine.continueOutlook(r.state);
      return !!o && o.silent;
    });
  });

  // U2：注目度が圏外（確率の目安が10%未満）のドラフトの短い演出のあと。指名漏れで、進むボタンが最初から出ている形
  ui.registerPreset('draft', 'low', function (params) {
    return draftScene(params, '注目度が圏外のドラフトの指名漏れ', function (ev, r, prev) {
      return !ev.drafted && r.state.phase === 'draftChoice' && draftLevel(prev) === 'none';
    });
  });
})();
