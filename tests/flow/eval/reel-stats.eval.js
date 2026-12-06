// リールの「今年の成績」（M7、D-062、T-703）の通し確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/reel-stats.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --sizes 360x640 --motion normal --eval tests/flow/eval/reel-stats.eval.js
// 本物のゲーム（エンジンの自動操作＋画面のボタン）を投手・野手（捕手を含む）で多数プレイし、スピンのたびに、止まったリールが
// 企画書「スロットの役 ＞ リールの見せ方」の表のとおり出ているかを、画面の文字（DOM）で確かめる。表は下の TABLE に書き写した（config を読まない）。
//   A. スピンの直後（回っている間）：成績・指標・！が見えない（「—」）。役の格の名前（伸びなし・小・中…）も文字として出ない
//   B. 止まったあと：どのリールも、指標 .reel__metric が表の指標、成績 .reel__value が表の成績＋印（！）、[data-grade] が役の並びの番号。
//      肩力は捕手だけ「盗塁阻止率」、それ以外は「バックホーム刺殺」。球速は伸びたあとの km/h で、指標は伸びたら「最速更新」・伸びなしなら「最速」。
//      大以上に「！」、超特大以上に「！！」。打球の名前（空振り・ゴロ・ヒット・二塁打・三塁打・本塁打・満塁弾）が画面に出ない
//   C. 上の帯の目立つ当たりのタグ：超特大以上のリールがあれば「能力名 指標成績印」（いちばん上の格、同じ格なら左上のリール）、なければ出ない。
//      ケガの年のタグに打球の名前が出ない。
//   D. 横にはみ出さない（指標と成績が1行に収まる）：.reel__face の幅が .reel の幅以内、指標・成績の文字が折れない
// M9（U7）：ベンチ外の年は指標を「練習」にする規則の確認は、画面の対応（T-919）ができてから true にする（T-914）。
// false の間は、ベンチ外の年の行の数だけを出す（試合の成績が出ていても不合格にしない）。
const CHECK_U7 = false;
(async () => {
  const ui = Dopa.ui;
  const bad = [];
  const out = [];
  const err = (m) => { if (bad.length < 40) bad.push(m); };
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const V = Dopa.view;
  const HITS = ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾'];
  const GRADES = ['伸びなし', '小', '中', '大', '特大', '超特大', 'ドパ級'];
  const IDS = ['miss', 'grounder', 'single', 'double', 'triple', 'homeRun', 'grandSlam'];
  const MARK = ['', '', '', '！', '！', '！！', '！！'];
  // 企画書の表を書き写したもの：[指標, 伸びなし, 小, 中, 大, 特大, 超特大, ドパ級]
  const TABLE = {
    contact: ['打率', '1割8分', '2割4分', '2割7分', '3割', '3割4分', '3割8分', '4割'],
    power: ['ホームラン', '0本', '3本', '8本', '15本', '25本', '40本', '60本'],
    speed: ['盗塁', '0個', '5個', '12個', '20個', '30個', '45個', '60個'],
    arm: ['バックホーム刺殺', '0回', '1回', '3回', '5回', '8回', '12回', '20回'],
    armCatcher: ['盗塁阻止率', '1割', '2割', '2割5分', '3割', '4割', '5割', '6割'],
    defense: ['ファインプレー', '0回', '2回', '5回', '10回', '15回', '25回', '40回'],
    eye: ['四球', '0個', '10個', '20個', '35個', '50個', '70個', '100個'],
    control: ['ストライク率', '50%', '55%', '60%', '65%', '70%', '75%', '80%'],
    stamina: ['完投', '0回', '1回', '2回', '4回', '6回', '10回', '15回'],
    breaking: ['奪三振', '10個', '30個', '60個', '100個', '150個', '200個', '300個'],
    stuff: ['被打率', '3割5分', '3割', '2割5分', '2割', '1割7分', '1割4分', '1割'],
  };
  const LABELS = Dopa.config.player.statLabels;
  const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const stat = { games: 0, spins: 0, reels: 0, byGrade: [0, 0, 0, 0, 0, 0, 0], catcherArm: 0, otherArm: 0, veloUp: 0, veloSame: 0, tags: 0, noTag: 0, injured: 0, overflow: 0, wraps: 0 };

  function checkSpinning(tag, section) {
    $$('.reel', section).forEach((n) => {
      const st = n.getAttribute('data-fx');
      if (st === 'land') return;
      const value = $('.reel__value', n);
      if (value && visible(value) && /[0-9]/.test(value.textContent)) err(tag + ' ' + n.getAttribute('data-stat') + ' が回っているのに成績が見える「' + value.textContent + '」');
    });
    const t = section.textContent;
    HITS.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 回っている間に打球の名前「' + w + '」'); });
  }

  function checkLanded(tag, section, spin, position) {
    const t = section.textContent;
    HITS.forEach((w) => { if (t.indexOf(w) >= 0) err(tag + ' 打球の名前「' + w + '」が出ている'); });
    const reelsByStat = {};
    spin.reels.forEach((r) => { reelsByStat[r.stat] = r; });
    spin.reels.forEach((r) => {
      stat.reels++;
      const i = IDS.indexOf(r.outcome);
      if (i < 0) return err(tag + ' 知らない役 ' + r.outcome);
      stat.byGrade[i]++;
      const node = $('.reel[data-stat="' + r.stat + '"]', section);
      if (!node) return err(tag + ' リール ' + r.stat + ' がない');
      if (node.getAttribute('data-grade') !== String(i)) err(tag + ' ' + r.stat + ' の [data-grade] ' + node.getAttribute('data-grade') + '（期待 ' + i + '）');
      if (node.getAttribute('data-outcome') !== r.outcome) err(tag + ' ' + r.stat + ' の [data-outcome] ' + node.getAttribute('data-outcome'));
      const metric = norm($('.reel__metric', node) && $('.reel__metric', node).textContent);
      const value = norm($('.reel__value', node) && $('.reel__value', node).textContent);
      let wantMetric;
      let wantValue;
      if (r.stat === 'velocity') {
        const kmh = V.velocityKmh(r.after);
        // M9（U10）：「最速更新」は km/h の表示が上がったときだけ（伸びても km/h が同じなら「最速」）
        const up = V.velocityKmh(r.after) > V.velocityKmh(r.before);
        wantMetric = up ? '最速更新' : '最速';
        wantValue = kmh + 'km/h' + MARK[i];
        if (up) stat.veloUp++; else stat.veloSame++;
      } else {
        const key = r.stat === 'arm' && position === 'catcher' ? 'armCatcher' : r.stat;
        const row = TABLE[key];
        if (!row) return err(tag + ' 表にない能力 ' + r.stat);
        wantMetric = row[0];
        wantValue = row[1 + i] + MARK[i];
        if (r.stat === 'arm') { if (position === 'catcher') stat.catcherArm++; else stat.otherArm++; }
      }
      // M9（U7）：ベンチ外の年は、どの能力も指標は「練習」、成績は格の名前（試合の成績は出さない）
      if (spin.role === 'out' && !CHECK_U7) stat.practice = (stat.practice || 0) + 1;
      if (CHECK_U7 && spin.role === 'out') { wantMetric = '練習'; wantValue = GRADES[i] + MARK[i]; stat.practice = (stat.practice || 0) + 1; }
      if (metric !== wantMetric) err(tag + ' ' + r.stat + '（' + GRADES[i] + '）の指標「' + metric + '」（期待「' + wantMetric + '」）');
      if (value !== wantValue) err(tag + ' ' + r.stat + '（' + GRADES[i] + '）の成績「' + value + '」（期待「' + wantValue + '」）');
      // 1行に収まる：指標と成績の文字が折れない、リールの幅からはみ出さない
      const face = $('.reel__face', node);
      const nr = node.getBoundingClientRect();
      [$('.reel__metric', node), $('.reel__value', node)].forEach((n) => {
        if (!n) return;
        const rects = n.getClientRects();
        if (rects.length > 1) { stat.wraps++; err(tag + ' ' + r.stat + ' の「' + n.textContent + '」が折れている'); }
        const b = n.getBoundingClientRect();
        if (b.left < nr.left - 0.5 || b.right > nr.right + 0.5) { stat.overflow++; err(tag + ' ' + r.stat + ' の「' + n.textContent + '」がリールからはみ出す'); }
      });
      if (face && face.scrollWidth > face.clientWidth + 1) err(tag + ' ' + r.stat + ' の成績の箱が横にあふれる');
    });
    // 上の帯の目立つ当たりのタグ
    let top = null;
    spin.reels.forEach((r) => { const i = IDS.indexOf(r.outcome); if (i >= 5 && (!top || i > IDS.indexOf(top.outcome))) top = r; });
    const big = $('.pcap__tag--big', section);
    if (top) {
      const line = V.reelLine(top, position);
      const key = top.stat === 'arm' && position === 'catcher' ? 'armCatcher' : top.stat;
      const i = IDS.indexOf(top.outcome);
      const want = norm(LABELS[top.stat] + ' ' + (CHECK_U7 && spin.role === 'out' ? '練習' + GRADES[i] : top.stat === 'velocity' ? (V.velocityKmh(top.after) > V.velocityKmh(top.before) ? '最速更新' : '最速') + V.velocityKmh(top.after) + 'km/h' : TABLE[key][0] + TABLE[key][1 + i]) + MARK[i]);
      if (!big) err(tag + ' 超特大以上があるのにタグがない（' + top.stat + ' ' + top.outcome + '）');
      else if (norm(big.textContent) !== want) err(tag + ' タグ「' + big.textContent + '」（期待「' + want + '」。line.text=' + line.text + '）');
      else stat.tags++;
    } else {
      if (big) err(tag + ' 超特大以上がないのにタグ「' + big.textContent + '」');
      else stat.noTag++;
    }
    const inj = $('.pcap__tag--injured', section);
    if (inj) { stat.injured++; HITS.forEach((w) => { if (inj.textContent.indexOf(w) >= 0) err(tag + ' ケガのタグに打球の名前'); }); }
  }

  async function oneSpin(tag, position) {
    const board = $('.play__board[data-action="spin"]', app());
    if (!board) return false;
    board.click();
    const section = $('.play', app());
    const spin = ui.findEvent(ui.currentContext().events, 'spin');
    if (!section || !spin) return true;
    stat.spins++;
    if (ui.playFx && ui.playFx.running()) checkSpinning(tag, section);
    if (ui.playFx && ui.playFx.running()) ui.playFx.skip();
    await ui.screenBusy;
    const sec2 = $('.play', app());
    if (sec2) checkLanded(tag, sec2, spin, position);
    return true;
  }

  try {
    const N = 28;
    for (let g = 0; g < N; g++) {
      ui.params = Object.assign({}, ui.params, { seed: 7300 + g * 11 });
      ui.startNewGame(7300 + g * 11);
      stat.games++;
      let clicks = 0;
      let spinsHere = 0;
      let position = null;
      while (ui.currentScreen() !== 'result' && clicks < 500) {
        const screen = ui.currentScreen();
        const st = ui.game.state;
        if (ui.beats && ui.beats.running()) ui.beats.skip();
        if (screen === 'mode') { ui.act({ type: 'chooseMode', mode: 'normal' }); clicks++; continue; }
        if (screen === 'create' && st.phase === 'create') {
          const input = $('#create-name'); input.value = 'r' + g; input.dispatchEvent(new Event('input'));
          // 投手・捕手・ほかの野手を順に
          const wants = ['pitcher', 'catcher', 'center', 'shortstop'];
          const pos = $$('[data-position]', app());
          const want = pos.find((b) => b.getAttribute('data-position') === wants[g % wants.length]) || pos[g % pos.length];
          if (want) want.click();
        } else if (screen === 'teammates') { const t = $('[data-player]', app()); if (t) t.click(); }
        else if (screen === 'school') { const o = $$('[data-offer]', app()); if (o.length) o[g % o.length].click(); }
        if (screen === 'play') {
          position = st.player.position;
          if (spinsHere < 12) {
            if (await oneSpin('g' + g + 's' + spinsHere + '(' + position + ')', position)) { spinsHere++; clicks++; continue; }
          }
          if (ui.playFx && ui.playFx.running()) ui.playFx.skip();
          if (!$('.play__board[data-action="spin"]', app())) {
            const prim = $('[data-primary]', app());
            if (prim && !prim.disabled) { prim.click(); clicks++; }
          } else { $('.play__board[data-action="spin"]', app()).click(); if (ui.playFx && ui.playFx.running()) ui.playFx.skip(); clicks++; }
          continue;
        }
        const prim = $('[data-primary]', app());
        if (!prim || prim.disabled) break;
        prim.click(); clicks++;
      }
    }
    out.push('プレイ ' + stat.games + '回・スピン ' + stat.spins + '回・リール ' + stat.reels + '本（格ごと ' + GRADES.map((g, i) => g + ':' + stat.byGrade[i]).join(' ') + '）');
    out.push('捕手の肩力 ' + stat.catcherArm + '本・捕手以外の肩力 ' + stat.otherArm + '本、球速 最速更新 ' + stat.veloUp + '本・最速 ' + stat.veloSame + '本、ベンチ外の年の行（U7 の確認は ' + (CHECK_U7 ? 'あり' : 'T-919 のあとから') + '） ' + (stat.practice || 0) + '本、目立つ当たりのタグ ' + stat.tags + '回（なし ' + stat.noTag + '回）、ケガの年 ' + stat.injured + '回、折れ ' + stat.wraps + '・はみ出し ' + stat.overflow);
    if (stat.catcherArm < 3) err('捕手の肩力の確認が少ない（' + stat.catcherArm + '）');
    if (stat.otherArm < 3) err('捕手以外の肩力の確認が少ない（' + stat.otherArm + '）');
    if (stat.veloUp < 3 || stat.veloSame < 1) err('球速の確認が少ない（最速更新 ' + stat.veloUp + '・最速 ' + stat.veloSame + '）');
    if (stat.tags < 3) err('目立つ当たりのタグの確認が少ない（' + stat.tags + '）');
    if (stat.byGrade.slice(0, 5).some((n) => n < 5)) err('格ごとの確認が少ない ' + stat.byGrade.join(','));
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
