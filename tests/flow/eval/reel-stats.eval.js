// リールの「今年の成績」（M7、D-062、T-703）の通し確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --no-extra --sizes 390x844 --eval tests/flow/eval/reel-stats.eval.js
//   node tools/shot.mjs title --no-presets --no-extra --sizes 360x640 --motion normal --eval tests/flow/eval/reel-stats.eval.js
// 本物のゲーム（エンジンの自動操作＋画面のボタン）を投手・野手（捕手を含む）で多数プレイし、スピンのたびに、止まったリールが
// 企画書「スロットの役 ＞ リールの見せ方」の表のとおり出ているかを、画面の文字（DOM）で確かめる。表は下の TABLE に書き写した（config を読まない）。
//   A. スピンの直後（回っている間）：成績・指標・！が見えない（「—」）。役の格の名前（伸びなし・小・中…）も文字として出ない
//   B. 止まったあと：どのリールも、指標 .reel__metric が表の指標、成績 .reel__value が表の成績＋印（！）、[data-grade] が役の並びの番号。
//      肩力は捕手だけ「盗塁阻止率」、それ以外は「本塁補殺」（M11 V7）。成績の段は M11 の V4（スピンの前の能力 before が70以上なら1段上、39以下なら1段下、
//      表の両端は超えない。球速と「練習」の年はずらさない）→ V6（ベンチ入りの年は数を数える指標の数を半分・切り捨て。率の指標と捕手の肩力は半分にしない）の順。
//      公式戦に出られない年（spin.playsGames が false）もベンチ外と同じ「練習 ＜格＞」（V6）。球速は段階ごとの式（V5。下の kmhOf に書き写した）。球速は伸びたあとの km/h で、指標は伸びたら「最速更新」・伸びなしなら「最速」。
//      大以上に「！」、超特大以上に「！！」。打球の名前（空振り・ゴロ・ヒット・二塁打・三塁打・本塁打・満塁弾）が画面に出ない
//   C. 上の帯の目立つ当たりのタグ：超特大以上のリールがあれば「能力名 指標成績印」（いちばん上の格、同じ格なら左上のリール）、なければ出ない。
//      ケガの年のタグに打球の名前が出ない。
//   D. 横にはみ出さない（指標と成績が1行に収まる）：.reel__face の幅が .reel の幅以内、指標・成績の文字が折れない
// M9（U7）：ベンチ外の年は指標を「練習」にする規則の確認は、画面の対応（T-919）ができてから true にする（T-914）。
// false の間は、ベンチ外の年の行の数だけを出す（試合の成績が出ていても不合格にしない）。
const CHECK_U7 = true;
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
  // 企画書の表を書き写したもの：[指標, 伸びなし, 小, 中, 大, 特大, 超特大, ドパ級]。数を数える指標（ホームラン・盗塁・本塁補殺・
  // ファインプレー・四球・完投・奪三振）は、M10（D-095、PO の決定 P4）から高校の物差しで、段階ごとの物差しは STAGE_VALUES（下）。
  // M7・M9 の値（ホームラン60本・四球100個・奪三振300個など）は M10 で高校の物差しに変わった（企画書「リールの見せ方」）
  const TABLE = {
    contact: ['打率', '1割8分', '2割4分', '2割7分', '3割', '3割4分', '3割8分', '4割'],
    power: ['ホームラン', '0本', '1本', '4本', '7本', '12本', '20本', '30本'],
    speed: ['盗塁', '0個', '2個', '5個', '9個', '13個', '20個', '27個'],
    arm: ['本塁補殺', '0回', '1回', '2回', '3回', '5回', '7回', '10回'],
    armCatcher: ['盗塁阻止率', '1割', '2割', '2割5分', '3割', '4割', '5割', '6割'],
    defense: ['ファインプレー', '0回', '1回', '3回', '5回', '8回', '12回', '18回'],
    eye: ['四球', '0個', '4個', '9個', '15個', '22個', '30個', '42個'],
    control: ['ストライク率', '48%', '52%', '56%', '60%', '63%', '66%', '70%'], // M11（V7）：上限70%
    stamina: ['完投', '0回', '1回', '2回', '3回', '5回', '7回', '10回'],
    breaking: ['奪三振', '5個', '15個', '30個', '50個', '70個', '100個', '140個'],
    stuff: ['被打率', '3割5分', '3割', '2割5分', '2割', '1割7分', '1割4分', '1割'],
  };
  // 企画書「段階ごとの物差し」の表を書き写したもの（M10。config を読まない）：段階 → 能力 → [伸びなし … ドパ級]。社会人は高卒・大卒で同じ
  const WORK = {
    power: ['0本', '1本', '4本', '8本', '13本', '20本', '30本'],
    speed: ['0個', '2個', '6個', '10個', '15個', '22個', '30個'],
    arm: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
    defense: ['0回', '1回', '3回', '5回', '8回', '13回', '20回'],
    eye: ['0個', '5個', '10個', '17個', '25個', '35個', '50個'],
    stamina: ['0回', '1回', '2回', '3回', '4回', '6回', '9回'],
    breaking: ['5個', '15個', '30個', '50個', '75個', '100個', '150個'],
  };
  const STAGE_VALUES = {
    elementary: {
      power: ['0本', '1本', '2本', '3本', '5本', '8本', '12本'],
      speed: ['0個', '2個', '4個', '6個', '9個', '13個', '18個'],
      arm: ['0回', '1回', '2回', '3回', '4回', '5回', '7回'],
      defense: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
      eye: ['0個', '2個', '4個', '7個', '10個', '14個', '20個'],
      stamina: ['0回', '1回', '2回', '3回', '4回', '5回', '7回'],
      breaking: ['3個', '8個', '15個', '25個', '35個', '50個', '70個'],
    },
    junior: {
      power: ['0本', '1本', '3本', '5本', '8本', '12本', '18本'],
      speed: ['0個', '2個', '4個', '7個', '10個', '15個', '20個'],
      arm: ['0回', '1回', '2回', '3回', '4回', '6回', '8回'],
      defense: ['0回', '1回', '2回', '4回', '6回', '9回', '13回'],
      eye: ['0個', '3個', '6個', '10個', '14個', '20個', '28個'],
      stamina: ['0回', '1回', '2回', '3回', '4回', '6回', '8回'],
      breaking: ['4個', '10個', '20個', '35個', '50個', '70個', '100個'],
    },
    // M11（V7）：大学の物差しを高校以上にした（企画書「段階ごとの物差し」の大学の行）
    university: {
      power: ['0本', '1本', '4本', '7本', '12本', '20本', '30本'],
      speed: ['0個', '2個', '5個', '9個', '13個', '20個', '27個'],
      arm: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
      defense: ['0回', '1回', '3回', '5回', '8回', '12回', '18回'],
      eye: ['0個', '4個', '9個', '15個', '22個', '30個', '42個'],
      stamina: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
      breaking: ['5個', '16個', '32個', '54個', '76個', '108個', '150個'],
    },
    workHigh: WORK,
    workUniv: WORK,
  };
  // 画面が段階ごとの物差し（reelLine の stage）を使うようになるのは T-1004（M10 の画面）。それまでは画面は高校の物差しのまま出す。
  // T-1004 のあと（T-1005 の検証）で true にして、全段階の画面の数が STAGE_VALUES のとおりかを確かめる
  const UI_USES_STAGE = true;
  // 表の行 [指標, 伸びなし … ドパ級]。段階（spin.stage）の物差しを使うのは、数を数える指標で画面が段階に対応しているときだけ
  const rowFor = (key, stage) => {
    const st = UI_USES_STAGE && STAGE_VALUES[stage] && STAGE_VALUES[stage][key];
    return st ? [TABLE[key][0]].concat(st) : TABLE[key];
  };
  // M11（V4・V6）：その年の成績（指標と成績の文字）。企画書の書き写した表から、ずらしと半分を自分で計算する（view.reelLine は使わない）
  const COUNTED = ['power', 'speed', 'arm', 'defense', 'eye', 'stamina', 'breaking'];
  // M11（V5）：球速の段階ごとの式（企画書「能力項目」。小学 70+v×0.8 上限115／中学 90+v×0.7 上限140／高校以降 110+v×0.5 上限160）
  const kmhOf = (v, stage) => (stage === 'elementary' ? Math.min(115, Math.floor(70 + v * 0.8)) : stage === 'junior' ? Math.min(140, Math.floor(90 + v * 0.7)) : Math.min(160, Math.floor(110 + v * 0.5)));
  const halfOf = (t) => t.replace(/^[0-9]+/, (x) => String(Math.floor(Number(x) / 2)));
  const expectLine = (r, i, spin, position) => {
    if (spin.role === 'out' || spin.playsGames === false) return ['練習', GRADES[i] + MARK[i], 'practice'];
    if (r.stat === 'velocity') {
      const up = kmhOf(r.after, spin.stage) > kmhOf(r.before, spin.stage);
      return [up ? '最速更新' : '最速', kmhOf(r.after, spin.stage) + 'km/h' + MARK[i], 'velocity'];
    }
    const key = r.stat === 'arm' && position === 'catcher' ? 'armCatcher' : r.stat;
    const row = rowFor(key, spin.stage);
    const j = Math.max(0, Math.min(6, i + (r.before >= 70 ? 1 : r.before <= 39 ? -1 : 0)));
    let value = row[1 + j];
    if (spin.role === 'bench' && COUNTED.indexOf(key) >= 0) value = halfOf(value);
    return [row[0], value + MARK[i], key];
  };
  const LABELS = Dopa.config.player.statLabels;
  const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const stat = { games: 0, spins: 0, reels: 0, byGrade: [0, 0, 0, 0, 0, 0, 0], catcherArm: 0, otherArm: 0, veloUp: 0, veloSame: 0, tags: 0, noTag: 0, injured: 0, overflow: 0, wraps: 0, byStage: {}, kidsEyeMax: 0, shiftUp: 0, shiftDown: 0, halved: 0, noGames: 0 };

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
      const [wantMetric, wantValue, kind] = expectLine(r, i, spin, position);
      if (kind === 'velocity') { if (wantMetric === '最速更新') stat.veloUp++; else stat.veloSame++; }
      else if (kind !== 'practice') {
        const key = kind;
        // M10（T-1005）：段階ごとの物差しを使う（数を数える指標）リールを、段階ごとに数える
        if (STAGE_VALUES.elementary[key]) { stat.byStage[spin.stage] = (stat.byStage[spin.stage] || 0) + 1; if (r.stat === 'eye' && i > 0 && spin.stage.indexOf('elementary') === 0) stat.kidsEyeMax = Math.max(stat.kidsEyeMax, parseInt(wantValue, 10)); }
        if (r.stat === 'arm') { if (position === 'catcher') stat.catcherArm++; else stat.otherArm++; }
        if (r.before >= 70) stat.shiftUp++; else if (r.before <= 39) stat.shiftDown++;
        if (spin.role === 'bench' && COUNTED.indexOf(key) >= 0) stat.halved++;
      }
      // M9（U7）・M11（V6）：ベンチ外・公式戦に出られない年は、どの能力も指標は「練習」、成績は格の名前（試合の成績は出さない）
      if (kind === 'practice') { stat.practice = (stat.practice || 0) + 1; if (spin.playsGames === false && spin.role !== 'out') stat.noGames++; }
      // M11（V4）：伸びの量（+4 など）はずらしの影響を受けない（役のまま＝エンジンの spin.reels の gain を小数1桁で）。印と格も役のまま
      const gainNode = $('.reel__num', node);
      if (gainNode && norm(gainNode.textContent) !== '+' + Math.round(r.gain * 10) / 10) err(tag + ' ' + r.stat + ' の伸び「' + gainNode.textContent + '」（期待 +' + Math.round(r.gain * 10) / 10 + '）');
      else stat.gainChecked = (stat.gainChecked || 0) + 1;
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
      const ti = IDS.indexOf(top.outcome);
      const el = expectLine(top, ti, spin, position);
      const want = norm(LABELS[top.stat] + ' ' + el[0] + el[1]);
      const line = { text: '（自前の期待値）' + el[0] + ' ' + el[1] };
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
    const board = $('.play__spin[data-action="spin"]', app());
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
          if (spinsHere < 30) {
            if (await oneSpin('g' + g + 's' + spinsHere + '(' + position + ')', position)) { spinsHere++; clicks++; continue; }
          }
          if (ui.playFx && ui.playFx.running()) ui.playFx.skip();
          if (!$('.play__spin[data-action="spin"]', app())) {
            const prim = $('[data-primary]', app());
            if (prim && !prim.disabled) { prim.click(); clicks++; }
          } else { $('.play__spin[data-action="spin"]', app()).click(); if (ui.playFx && ui.playFx.running()) ui.playFx.skip(); clicks++; }
          continue;
        }
        const prim = $('[data-primary]', app());
        if (!prim || prim.disabled) break;
        prim.click(); clicks++;
      }
    }
    out.push('プレイ ' + stat.games + '回・スピン ' + stat.spins + '回・リール ' + stat.reels + '本（格ごと ' + GRADES.map((g, i) => g + ':' + stat.byGrade[i]).join(' ') + '）');
    out.push('捕手の肩力 ' + stat.catcherArm + '本・捕手以外の肩力 ' + stat.otherArm + '本、球速 最速更新 ' + stat.veloUp + '本・最速 ' + stat.veloSame + '本、「練習」の行（U7・V6 の確認は ' + (CHECK_U7 ? 'あり' : 'T-919 のあとから') + '。うち公式戦に出られない年 ' + stat.noGames + '本） ' + (stat.practice || 0) + '本、V4 のずらし 上 ' + stat.shiftUp + '本・下 ' + stat.shiftDown + '本、V6 のベンチ入りの半分 ' + stat.halved + '本、目立つ当たりのタグ ' + stat.tags + '回（なし ' + stat.noTag + '回）、ケガの年 ' + stat.injured + '回、折れ ' + stat.wraps + '・はみ出し ' + stat.overflow);
    out.push('段階ごとの物差しで確かめたリール（数を数える指標。spin.stage 別）：' + Object.keys(stat.byStage).sort().map((k) => k + ':' + stat.byStage[k]).join(' ') + '、小学の四球の最大 ' + stat.kidsEyeMax + '個');
    if (stat.kidsEyeMax > 20) err('小学の四球が20個を超える ' + stat.kidsEyeMax);
    if (stat.catcherArm < 3) err('捕手の肩力の確認が少ない（' + stat.catcherArm + '）');
    if (stat.otherArm < 3) err('捕手以外の肩力の確認が少ない（' + stat.otherArm + '）');
    if (stat.veloUp < 3 || stat.veloSame < 1) err('球速の確認が少ない（最速更新 ' + stat.veloUp + '・最速 ' + stat.veloSame + '）');
    if (stat.shiftUp < 5 || stat.shiftDown < 5) err('V4 のずらしの確認が少ない（上 ' + stat.shiftUp + '・下 ' + stat.shiftDown + '）');
    if (stat.halved < 3) err('V6 のベンチ入りの半分の確認が少ない（' + stat.halved + '）');
    if (stat.tags < 3) err('目立つ当たりのタグの確認が少ない（' + stat.tags + '）');
    if (stat.byGrade.slice(0, 5).some((n) => n < 5)) err('格ごとの確認が少ない ' + stat.byGrade.join(','));
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join('|'));
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
