// 当たりとドパゾーンの演出（W5、T-1312。D-122・D-124）。play-fx.js（リールの演出）から呼ぶ、画面に重ねる短い見せ場。
//
// 見た目だけで、規則は持たない。役・伸び・ゾーンの出入り・成果（zone の end の summary）はエンジンのイベントの値を見せるだけ。
// 時間・色・言葉は見た目の値なので、ここの SHOW_MS・COLORS・FINAL_BY_LEVEL・WORDS にまとめる（D-124 (1)）。
//
//   ui.playShow.COLORS            期待度の色の並び（青 → 緑 → 赤 → 金 → 虹）
//   ui.playShow.FINAL_BY_LEVEL    溜めの段階（play-fx.js の holdLevel。特大 1・超特大 2・ドパ級 3）ごとの最後の色
//   ui.playShow.MS                演出の時刻（normal・reduce〔動きを減らす設定〕・quick〔早送りのあと〕）
//   ui.playShow.stamp(machine, o) 超特大（以上）の文字をリールの上に打ち込み、伸びを数え上げる（o: { label, gain, chain, held }）
//   ui.playShow.dopa(root, o)     ドパ級：一瞬暗くしてから虹の光（ui.fx.celebrate）と大きな文字（o: { label, gain, chain, held, zone }）
//   ui.playShow.zone(root, o)     ドパゾーンの突入・継続・終了・再突入（o: { status, years, summary, tease, quick, held, onReveal, via }）
//                                 tease（継続か終了かの煽り）があれば、煽りのあとに結果を出す。onReveal は結果を出す瞬間に呼ぶ
//                                 （背景と札を新しい年にする。早く終わらせたときも必ず1回呼ぶ）
//   ui.playShow.endAll()          止めていない演出をすぐに終わらせる（早送り・自己テスト）。終わらせたものがあれば true
//   ui.playShow.showing()         止めていない演出が出ているか
//   ui.playShow.arrive(root, ctx, notice)  大会のあとなどに、スピンしないでプレイ画面へ来たときのゾーンの演出（1つの step で1回）。
//                                 notice は ui.playFx.zoneNotice の知らせ。見せたら演出の長さ（ミリ秒）、見せなければ 0
//   ui.playShow.markSeen(events)  その step のゾーンの知らせを見せたことにする（年の始めの画面・スピンの直後）
//   ui.playShow.seen(events)      その step の知らせをもう見せたか（確認用に開いたときはいつも false）
//   ui.playShow.zoneLog           ゾーンの知らせの演出を出した記録 { status, via: 'spin' | 'enter', held, at: 出した時刻 Date.now() }（自己テストが数える）
//
// M12（Z2・Z3。D-112）との合わせ方（T-1321）：知らせはどの道筋（スピンのあと・大会や進学先やドラフトのあと・押しっぱなしで
//   大会を越えたとき）でも、この中央の演出で1回だけ見せる（seen・markSeen の1つの印）。同じ年の「終了」→「大当たりで突入」は
//   status 'reenter'（「ドパゾーン再突入!!」）。煽りのある年は継続・終了と同じ煽りのあとに結果を出し、結果は突入と同じ見せ方
//   ui.playShow.clock             時計（setTimeout の口）。自己テストが作りものの時計に差し替えて長さを測る
//
// W6（T-1314。D-124 (5)）：超接待（state.mode が VX_MODE）だけの上乗せ。o.vx が真のときだけ足し、通常と接待は W5 のまま。
//   ui.playShow.vx(mode)          上乗せするモードか（超接待だけ true）
//   ui.playShow.PRAISE            ほめる文字（見せ場の種類ごと。実在の遊技機の言葉は使わない）
//   ui.playShow.CONFETTI          紙吹雪の数（見せ場の種類ごと。0 は出さない）
//   ui.playShow.stamp(machine, { big: true, ... })  特大の短い打ち込み（「特大！」。超接待だけ。長さは MS.big）
//   上乗せの中身：[data-vx] の印、ほめる文字（.fxo__praise）、紙吹雪（.fxo__confetti。動きを減らす設定・早送りでは出さない）、
//   超特大の放射状の光と金の文字、突入の虹の縁と輪、継続の大きな札。長さ（MS）と煽りの形は W5 と同じ
//
// 目印：#app の中の .fxo[data-show="stamp|big|dopa|enter|reenter|tease|continue|end"][data-step][data-soft][data-quick][data-held][data-vx]。
// ゾーンの知らせは .fxo--zone[data-zone-via="spin|enter"]（どの道筋で出したか。煽りのあとに早送りで出し直す結果の文字には付けない）。
// 光・揺れ・暗転は [data-soft]（動きを減らす設定）で弱める。止めた見本は [data-held]（動かない）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 期待度の色（D-124 (2)）。いつも先頭から1段ずつ上げ、溜めの段階ごとの最後の色で止める
  var COLORS = ['blue', 'green', 'red', 'gold', 'rainbow'];
  var FINAL_BY_LEVEL = [null, 'red', 'gold', 'rainbow'];

  // 時刻（ミリ秒）。total は暗転から消えるまで。上限：突入 2500・継続 1500（煽りを含む）・ドパ級 2000（D-124 (3)）
  // big は W6 の特大の短い打ち込み（超接待だけ。スピンの終わりを待たせない。超特大の stamp より短い）
  var SHOW_MS = {
    normal: { stamp: 1100, big: 650, count: 600, dopaDark: 180, dopa: 1900, enterDark: 260, enter: 2400, lamps: [0, 340], reveal: 680, cont: 800, end: 2200 },
    reduce: { stamp: 700, big: 500, count: 0, dopaDark: 0, dopa: 1000, enterDark: 0, enter: 1100, lamps: [0], reveal: 0, cont: 900, end: 1200 },
    quick: { stamp: 0, big: 0, count: 0, dopaDark: 0, dopa: 0, enterDark: 0, enter: 900, lamps: [0], reveal: 0, cont: 700, end: 1200 },
  };

  // 画面の言葉（実在の遊技機の言葉は使わない。D-124 (6)）
  var WORDS = { enter: 'ドパゾーン突入!!', reenter: 'ドパゾーン再突入!!', tease: 'ドパ継続…？', cont: 'ドパ継続!!', chainOf: '連目', end: 'ドパゾーン終了', chain: '連', years: '続いた年数', gain: '伸びの合計', more: '以上' };

  // ---- W6（T-1314）：超接待だけの上乗せの値（見た目の値。D-124 (1)(5)） ----
  // 上乗せするモード（state.mode。D-124 (5)）
  var VX_MODE = 'veryEasy';
  // ほめる文字（見せ場の種類ごと）。実在の遊技機の言葉・決めぜりふは使わない（D-124 (6)・D-136）
  var PRAISE = { big: '接待中！', stamp: 'ナイスドパ！', dopa: 'ドパドパ！', enter: '接待中！', continue: 'ナイスドパ！', end: 'ナイスゾーン！' };
  // 紙吹雪の数（0 は出さない）。超特大は台の中だけ、突入・継続・ドパ級は画面いっぱい
  var CONFETTI = { big: 0, stamp: 14, dopa: 30, enter: 40, continue: 36, end: 0 };
  // 紙吹雪の色（明るい色。1枚ずつ順に使う）
  var CONFETTI_COLORS = ['#ff3b5c', '#ffb300', '#ffe14d', '#2fd16f', '#2f9bff', '#b04dff', '#ff7ad9', '#ffffff'];

  ui.playShow = ui.playShow || {};
  var S = ui.playShow;
  S.COLORS = COLORS;
  S.FINAL_BY_LEVEL = FINAL_BY_LEVEL;
  S.MS = SHOW_MS;
  S.WORDS = WORDS;
  S.VX_MODE = VX_MODE;
  S.PRAISE = PRAISE;
  S.CONFETTI = CONFETTI;

  // 上乗せするモードか（超接待だけ）
  S.vx = function (mode) {
    return mode === VX_MODE;
  };

  // 消える前に薄くする長さ（ミリ秒）
  var FADE_MS = 250;

  var REDUCE_QUERY = '(prefers-reduced-motion: reduce)';
  function motion() {
    return globalThis.matchMedia && globalThis.matchMedia(REDUCE_QUERY).matches ? 'reduce' : 'normal';
  }
  S.motion = motion;

  // 時計（自己テストが差し替える）
  S.clock = {
    set: function (fn, ms) { return setTimeout(fn, ms); },
    clear: function (id) { clearTimeout(id); },
  };

  var active = [];

  function cfg() {
    return Dopa.config;
  }

  function gainStr(v) {
    return '+' + ui.gainText(v);
  }

  // 演出を1つ作る。steps：[[時刻, 関数]]、total で消える。held なら動かさず、最後の見た目の関数だけ呼ぶ
  function show(node, host, o, steps, total, onEnd) {
    var h = { node: node, timers: [], done: false, held: !!o.held, onEnd: onEnd || null };
    h.end = function () {
      if (h.done) return;
      h.done = true;
      h.timers.forEach(function (id) { S.clock.clear(id); });
      h.timers = [];
      if (node.parentNode) node.parentNode.removeChild(node);
      var i = active.indexOf(h);
      if (i >= 0) active.splice(i, 1);
      if (h.onEnd) h.onEnd();
    };
    if (o.soft) node.setAttribute('data-soft', '1');
    if (o.quick) node.setAttribute('data-quick', '1');
    if (o.held) node.setAttribute('data-held', '1');
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('data-allow-overflow', '');
    host.appendChild(node);
    active.push(h);
    if (o.held) return h;
    steps.forEach(function (s) {
      var run = function () {
        if (h.done) return;
        if (!node.isConnected) return h.end();
        s[1](h);
      };
      if (s[0] <= 0) run();
      else h.timers.push(S.clock.set(run, s[0]));
    });
    // 消える前に薄くする
    if (total > FADE_MS * 2) h.timers.push(S.clock.set(function () { if (!h.done) setStep(node, 'out'); }, total - FADE_MS));
    h.timers.push(S.clock.set(h.end, total));
    return h;
  }

  S.endAll = function () {
    var list = active.filter(function (h) { return !h.held; });
    list.forEach(function (h) { h.end(); });
    return list.length > 0;
  };

  S.showing = function () {
    return active.some(function (h) { return !h.held && !h.done; });
  };

  // 止めた見本の演出も含めて全部消す（画面を離れる・描き直す）
  S.clearAll = function () {
    active.slice().forEach(function (h) { h.end(); });
  };

  function setStep(node, step) {
    node.setAttribute('data-step', step);
  }

  // 伸びの数え上げ（0 から gain まで。表示は今の伸びと同じ小数1桁）
  function counter(h, span, gain, ms) {
    if (!(ms > 0)) {
      span.textContent = gainStr(gain);
      return;
    }
    var n = Math.max(1, Math.round(ms / 50));
    for (var k = 1; k <= n; k++) {
      (function (k) {
        h.timers.push(S.clock.set(function () { if (!h.done) span.textContent = gainStr((gain * k) / n); }, (ms * k) / n));
      })(k);
    }
    span.textContent = gainStr(0);
  }

  function chainNode(chain) {
    return chain >= 2 ? el('span', { class: 'fxo__chain', 'data-chain': String(chain), text: chain + WORDS.chain }) : null;
  }

  function opts(o) {
    o = o || {};
    var m = o.motion || motion();
    o.soft = m === 'reduce';
    o.T = SHOW_MS[o.quick ? 'quick' : m];
    return o;
  }

  // ---- W6：上乗せの部品 ----
  function praiseNode(kind) {
    return PRAISE[kind] ? el('span', { class: 'fxo__praise', 'data-praise': kind, text: PRAISE[kind] }) : null;
  }

  // 紙吹雪（n 枚）。位置・遅れ・回転は番号から決める（乱数を使わない。見本の絵が毎回同じ）。止めた見本は散った途中の形。
  // pop は真ん中から弾ける形（短い見せ場。超特大・継続）、ほかは上から降る形
  var CONFETTI_POP = { stamp: true, continue: true };
  function confettiNode(n, pop) {
    var kids = [];
    for (var i = 0; i < n; i++) {
      // 2つの無理数で x と y を散らす（偏らず、線に並ばない）
      var x = (0.5 + i * 0.7548777) % 1;
      var y = (0.5 + i * 0.5698403) % 1;
      kids.push(
        el('i', {
          style:
            '--x:' + (2 + x * 94).toFixed(1) + '%;--y:' + (4 + y * 80).toFixed(1) + '%;--r:' + ((i * 137) % 360) + 'deg;--dx:' + (((i % 5) - 2) * 9) + 'px;' +
            '--d:' + ((i % 7) * 0.06).toFixed(2) + 's;background:' + CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        }),
      );
    }
    return el('div', { class: 'fxo__confetti' + (pop ? ' fxo__confetti--pop' : '') }, kids);
  }

  // 超接待の印・ほめる文字・紙吹雪を付ける（kind は PRAISE・CONFETTI の名前）。紙吹雪は早送りのあとは作らない
  function vxDecor(node, card, kind, o) {
    if (!o.vx) return;
    node.setAttribute('data-vx', '1');
    var p = card.querySelector('.fxo__praise') ? null : praiseNode(kind);
    if (p) card.insertBefore(p, card.firstChild);
    if (CONFETTI[kind] > 0 && !o.quick && !node.querySelector('.fxo__confetti')) node.insertBefore(confettiNode(CONFETTI[kind], !!CONFETTI_POP[kind]), card);
  }

  function cheer(o) {
    if (o.vx && !o.silent && !o.quick && !o.held) ui.sound.play('cheer');
  }

  // 超特大（以上）：リールの上（台の中）に役の名前を打ち込み、伸びを数え上げる。
  // W6：超接待では放射状の光・金の文字・紙吹雪・ほめる文字を足す（長さは同じ）。o.big は特大の短い打ち込み（数え上げなし）
  S.stamp = function (machine, o) {
    o = opts(o);
    var big = !!o.big;
    var gain = big ? null : el('span', { class: 'fxo__gain' });
    var card = el('div', { class: 'fxo__card' }, [chainNode(o.chain), el('span', { class: 'fxo__title', text: o.label }), gain]);
    var node = el('div', { class: 'fxo fxo--stamp' + (big ? ' fxo--big' : ''), 'data-show': big ? 'big' : 'stamp' }, [o.vx && !big ? el('div', { class: 'fxo__rays' }) : null, card]);
    vxDecor(node, card, big ? 'big' : 'stamp', o);
    setStep(node, 'on');
    var h = show(node, machine, o, [], (big ? o.T.big : o.T.stamp) || 1);
    if (!big) cheer(o);
    if (big) return h;
    if (o.held) gain.textContent = gainStr(o.gain);
    else counter(h, gain, o.gain, o.T.count);
    return h;
  };

  // ドパ級：一瞬暗くしてから、虹の光と大きな文字
  S.dopa = function (root, o) {
    o = opts(o);
    var gain = el('span', { class: 'fxo__gain' });
    var card = el('div', { class: 'fxo__card' }, [chainNode(o.chain), el('span', { class: 'fxo__title fxo__title--rainbow', text: o.label }), gain]);
    var node = el('div', { class: 'fxo fxo--dopa', 'data-show': 'dopa' }, [el('div', { class: 'fxo__dark' }), el('div', { class: 'fxo__rays' }), card]);
    vxDecor(node, card, 'dopa', o);
    var T = o.T;
    var lit = function (h) {
      setStep(node, 'on');
      if (!o.silent) ui.fx.celebrate('grandSlam', { zone: !!o.zone });
      cheer(o);
      counter(h, gain, o.gain, T.count);
    };
    setStep(node, T.dopaDark > 0 && !o.held ? 'dark' : 'on');
    var h = show(node, root, o, [[T.dopaDark, lit]], T.dopa || 1);
    if (o.held) gain.textContent = gainStr(o.gain);
    return h;
  };

  // 煽りのランプ（3つ。煽りの間に1つずつ灯し、結果で最後の1つ）
  function lamps() {
    return el('span', { class: 'fxo__lamps' }, [0, 1, 2].map(function () { return el('span', { class: 'fxo__lamp' }); }));
  }

  function lightLamp(node, k) {
    var l = node.querySelectorAll('.fxo__lamp')[k];
    if (l) l.setAttribute('data-on', '1');
  }

  // ゾーンの成果（zone の end の summary。数えない。summary が null なら値なし）
  function summaryRows(sum) {
    if (!sum) return null;
    var big = (cfg().slot.outcomes.filter(function (x) { return x.id === cfg().slot.homeRunOrBetterFrom; })[0] || {}).label + WORDS.more;
    var row = function (k, label, value) {
      return el('span', { class: 'fxo__row', 'data-sum': k }, [el('span', { class: 'fxo__row-label', text: label }), el('span', { class: 'fxo__row-value', text: value })]);
    };
    return el('span', { class: 'fxo__sum' }, [row('years', WORDS.years, sum.years + '年'), row('bigHits', big, sum.bigHits + '本'), row('gain', WORDS.gain, gainStr(sum.gain))]);
  }

  // 結果の文字（継続：「ドパ継続!!」と「N連目」、終了：「ドパゾーン終了」と成果、突入：「ドパゾーン突入!!」）
  function revealCard(card, o) {
    card.textContent = '';
    if (o.status === 'enter' || o.status === 'reenter') {
      card.appendChild(el('span', { class: 'fxo__title', text: WORDS[o.status] }));
    } else if (o.status === 'continue') {
      card.appendChild(el('span', { class: 'fxo__title', text: WORDS.cont }));
      card.appendChild(el('span', { class: 'fxo__sub', text: o.years + WORDS.chainOf }));
    } else {
      card.appendChild(el('span', { class: 'fxo__title', text: WORDS.end }));
      var rows = summaryRows(o.summary);
      if (rows) card.appendChild(rows);
    }
    // W6：超接待はほめる文字（結果を出すときだけ。煽りの間は継続と終了で同じ形のまま）
    var p = o.vx ? praiseNode(o.status === 'enter' || o.status === 'reenter' ? 'enter' : o.status === 'continue' ? 'continue' : 'end') : null;
    if (p) card.insertBefore(p, card.firstChild);
  }

  // ゾーンの演出の長さ（ミリ秒。暗転・煽りから消えるまで）。突入（煽りのない再突入も）は enter、煽りのある年は煽り＋結果
  // （再突入の結果は終了と同じ長さ。煽りを含めて終了の上限 3.0 秒まで）、ほかは結果だけ
  function zoneTotal(o, teasing) {
    var T = o.T;
    if ((o.status === 'enter' || o.status === 'reenter') && !teasing) return T.enter;
    return (teasing ? T.reveal : 0) + (o.status === 'continue' ? T.cont : T.end);
  }

  // S.zone(root, o) と同じ o で、出す前に長さを求める（押しっぱなしの続きを待つ長さ。play-fx.js）
  S.zoneMs = function (o) {
    var c = opts(Object.assign({}, o));
    return zoneTotal(c, c.held === 'tease' || (!c.held && !!c.tease && !c.quick && c.T.reveal > 0));
  };

  // ドパゾーンの演出。o.status：'enter' | 'continue' | 'end' | 'reenter'（M12 の Z3）。o.years：続いている年数（継続の「N連目」と色）。
  // o.tone：煽りの間と終了の色（スピンした年の年数）。o.tease：煽りを入れるか（継続か終了かがまだ分からない年。再突入も同じ煽り）。
  // o.held：'tease'（煽りの途中）か、それ以外の真（結果）で止める。o.via：知らせの道筋（.fxo--zone[data-zone-via]・zoneLog）
  S.zone = function (root, o) {
    o = opts(o);
    var T = o.T;
    var teasing = o.held === 'tease' || (!o.held && !!o.tease && !o.quick && T.reveal > 0);
    var card = el('div', { class: 'fxo__card' });
    // 突入の見せ方（暗転・放射状の光）。再突入は煽りのない年だけ暗転から（煽りのある年は、煽りのあとに光を足す）
    var entering = o.status === 'enter' || o.status === 'reenter';
    var enter = entering && !teasing;
    var node = el('div', { class: 'fxo fxo--zone', 'data-show': enter ? o.status : teasing ? 'tease' : o.status, 'data-tone': String(o.tone || o.years || 1), 'data-vx': o.vx ? '1' : null, 'data-zone-via': o.via || null }, [
      enter ? el('div', { class: 'fxo__dark' }) : null,
      enter ? el('div', { class: 'fxo__rays' }) : null,
      enter && o.vx ? el('div', { class: 'fxo__burst' }) : null,
      card,
    ]);
    if (o.via) S.zoneLog.push({ status: o.status, via: o.via, held: !!o.held, at: Date.now() });
    var revealed = false;
    // 結果の瞬間（early：結果を見せずに早く終わった）。1回だけ onReveal を呼ぶ
    function done(early) {
      if (revealed) return false;
      revealed = true;
      if (o.onReveal) o.onReveal(early === true);
      return true;
    }
    function reveal() {
      if (!done(false)) return;
      node.setAttribute('data-show', o.status);
      node.setAttribute('data-tone', String(o.status === 'continue' || o.status === 'reenter' ? o.years || 1 : o.tone || o.years || 1));
      revealCard(card, o);
      // 再突入（煽りのあと）：突入と同じ放射状の光を、結果の瞬間に足す
      if (entering && !enter) {
        node.insertBefore(el('div', { class: 'fxo__rays' }), card);
        if (o.vx) node.insertBefore(el('div', { class: 'fxo__burst' }), card);
      }
      // W6：突入と継続の結果で紙吹雪（煽りの間は出さない）
      if (o.vx && (entering || o.status === 'continue')) vxDecor(node, card, entering ? 'enter' : 'continue', { vx: true, quick: o.quick });
      setStep(node, 'on');
      if (o.held || o.silent) return;
      if (entering || o.status === 'continue') cheer(o);
      if (entering) {
        ui.sound.play('zoneEnter');
        if (!o.quick) ui.fx.vibrate('homeRun');
      } else {
        ui.sound.play(o.status === 'continue' ? 'zoneContinue' : 'zoneEnd', { level: o.years || 0 });
      }
    }
    var steps = [];
    var total = zoneTotal(o, teasing);
    if (enter) {
      revealCard(card, o);
      setStep(node, T.enterDark > 0 && !o.held ? 'dark' : 'on');
      steps.push([T.enterDark, reveal]);
    } else if (teasing) {
      card.appendChild(el('span', { class: 'fxo__title fxo__title--tease', text: WORDS.tease }));
      card.appendChild(lamps());
      setStep(node, 'tease');
      T.lamps.forEach(function (at, k) {
        steps.push([at, function () { lightLamp(node, k); if (!o.silent) ui.sound.play('zoneTease', { level: k }); }]);
      });
      steps.push([T.reveal, function () { lightLamp(node, 2); reveal(); }]);
    } else {
      steps.push([0, reveal]);
    }
    var h = show(node, root, o, steps, total || 1, function () { done(true); });
    if (o.held === 'tease') {
      lightLamp(node, 0);
      lightLamp(node, 1);
    } else if (o.held) {
      reveal();
    }
    h.total = total;
    return h;
  };

  // ---- 1回だけの印と、スピンしないでプレイ画面に来たとき（大会のあと）のゾーンの演出 ----
  var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  S.zoneLog = [];

  S.markSeen = function (events) {
    if (seen && events && typeof events === 'object') seen.add(events);
  };

  // その step（events の参照）の知らせをもう見せたか。確認用に開いたとき（見本・自己テスト）は印を使わず、いつも false
  S.seen = function (events) {
    return !!seen && !!events && typeof events === 'object' && seen.has(events) && !S.isPreview(ui.params);
  };

  // 確認用に開いたか（?preset・?selftest・?sim、またはタイトル以外の ?screen）。ふつうに開いたときの ui.params は
  // parseParams('') の値で screen はタイトルなので、screen の有無では見分けない（T-1313 の差し戻し）
  S.isPreview = function (p) {
    if (!p) return false;
    var home = ui.parseParams ? ui.parseParams('').screen : 'title';
    return !!p.preset || !!p.selftest || (p.sim !== null && p.sim !== undefined) || (!!p.screen && p.screen !== home);
  };

  // スピンしないで来た年の知らせ（notice は ui.playFx.zoneNotice）を見せ、演出の長さ（ミリ秒）を返す。見せなければ 0。
  // 確認用に開いたときは動かさない（見本と自己テストの絵を変えない）。ctx.zoneHold（見本）は結果で止めたまま出す（印は付けない）
  S.arrive = function (root, ctx, notice) {
    var events = ctx && ctx.events;
    if (!seen || !notice || !events) return 0;
    var st = ctx.state;
    var years = st && st.career ? st.career.zoneYears : 0;
    var o = {
      status: notice.status,
      years: notice.status === 'end' ? 0 : notice.years || years,
      tone: notice.status === 'end' && notice.summary ? notice.summary.years : notice.years || years,
      summary: notice.summary || null,
      vx: S.vx(st && st.mode),
      via: 'enter',
    };
    if (ctx.zoneHold) {
      o.held = true;
      S.zone(root, o);
      return 0;
    }
    if (seen.has(events) || S.isPreview(ui.params) || ctx.fxFreeze) return 0;
    seen.add(events);
    return S.zone(root, o).total || 0;
  };
})();
