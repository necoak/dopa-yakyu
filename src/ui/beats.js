// 画面の短い演出の共通の仕組み（T-403）。選手作成の天才型、レギュラー発表、大会の勝ち上がり、ドラフト会議、
// 段階のまとめ（ひらめき・克服・継承）が使う。プレイ画面のリール（play-fx.js）とは別の、拍（beat）を順に進める小さな時計。
//
// 見た目だけで、規則は持たない。結果は演出の前にエンジンのイベントで決まっていて、画面はもう描き終えている。
// ここでは描いた要素を、拍の時刻に順に見せていく（演出なしで描いた見た目が、そのまま終わりの見た目）。
//
// 画面の作り方（印は描くときに付ける。ui.beats.mark）：
//   [data-fx-at="拍"]     演出の間、その拍まで隠す（visibility）。.fx-gone を付けると場所も取らない（display:none）。
//                          .fx-lit は隠さず「まだ点いていない」見た目にする（大会の道のりなど。見た目は各画面の CSS）。
//                          拍が来ると [data-fx-on] が付き、出てくる動き（.fx-slam ドン、.fx-fade 静かに、.fx-droop しょんぼり）
//   [data-fx-until="拍"]  演出の間だけ、その拍まで出す（描くときは hidden。引っ張っている間の表示）
//   ui.beats.reel(labels, final, cls)  大きなリール1本（ラベルの帯を1段ずつ送る）。拍の fn で ui.beats.reelTo(node, k)
// section の印：[data-beats]（この仕組みの演出。プレイ画面の .play[data-fx] と見分ける）、[data-fx="run" | "end"]、[data-fx-beat=最後に来た拍]、[data-fx-shown]（reveal の拍のあと。背景など、
//   結果で変わる見た目はそれまで出さない）、[data-fx-frozen=拍]（見本で止めた）
//
// ui.beats.start(section, beats, ctx, settle) → 後片付けの関数（画面の render の戻り値にする。画面を離れると止まる）
//   beats：[{ name, at（ミリ秒）, tag, sound, level, fx（ui.fx.celebrate の名前）, flash, vib, reveal, climax, fn }]
//   最後の拍から settle（既定 SETTLE）ミリ秒で終わる。動きを減らす設定では時刻を REDUCE 倍にする。
//   ただし拍に reduceAt（ミリ秒）があれば、動きを減らす設定ではその時刻をそのまま使う（短くしすぎると読めない見せ場。M14 の限界突破）
//   終わるまで ui.screenBusy に Promise を置く（自己テストとスクリーンショットは終わってから測る）。
//   演出中のタップ（section の中の click）は次へ進まず、早送りする（climax の拍の光と音は、まだなら出す）。
//   その間、主ボタン（[data-primary]）の文字は「早送り」にし、[data-fx-skip] を付ける（終わると元の文字に戻す）。
//   ただし [data-fx-pass="on"] の要素（とその中）の click は早送りにせず、そのまま通す（M9 の U2：指名漏れの選択のボタンは
//   結果が出た拍から押せる。画面が拍の fn で付ける。主ボタンの文字を戻すのも画面の役目）。
//   ctx.fxFreeze が拍の名前（か tag）なら、その拍まで進めた見た目で止める（見本。音・振動は出さず、その拍の光は止めて出す）。
//   終わると section に 'fxend' イベントを送る（時間で終わった・タップや長押しで早送りした・skip() のどれでも。
//   見本で止めたときと、途中で画面を離れたときは送らない）。ドラフトの選択の押し間違い対策（D-059）が使う。
// ui.beats.skip()   残りをすぐに見せて終わる（光と音は出さない。長押しの早送り T-404 と自己テストが使う）。動いていなければ false
// ui.beats.running()
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 動きを減らす設定の時刻の倍率、最後の拍から終わるまで（出てくる動きが落ち着く時間。ミリ秒）
  var REDUCE = 0.15;
  var SETTLE = 600;
  // 演出の間の主ボタンの文字（押すと早送り。次の画面の名前は結果を明かすので、終わるまで出さない）
  var SKIP_LABEL = '早送り';

  var current = null;
  ui.beats = { REDUCE: REDUCE, SETTLE: SETTLE };

  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  // 要素に拍の印を付ける（cls は 'fx-gone fx-slam' など）。node を返す
  ui.beats.mark = function (node, name, cls) {
    if (!node) return node;
    node.setAttribute('data-fx-at', name);
    if (cls) node.className += ' ' + cls;
    return node;
  };

  // 引っ張っている間だけ出す要素
  ui.beats.until = function (name, cls, children) {
    return el('div', { class: cls, hidden: true, 'aria-hidden': 'true', 'data-fx-until': name }, children);
  };

  // 大きなリール1本。labels を縦に並べた帯を、窓の中で k 段目まで送る（描いたときは final 段目）
  ui.beats.reel = function (labels, final, cls) {
    var strip = el('span', { class: 'breel__strip' }, labels.map(function (t) {
      return el('span', { class: 'breel__item', text: t });
    }));
    var node = el('div', { class: 'breel' + (cls ? ' ' + cls : ''), 'data-final': String(final), 'data-allow-overflow': true }, [strip]);
    ui.beats.reelTo(node, final);
    return node;
  };

  ui.beats.reelTo = function (node, k) {
    node.style.setProperty('--k', String(k));
    node.setAttribute('data-k', String(k));
  };

  function find(beats, name) {
    for (var i = 0; i < beats.length; i++) if (beats[i].name === name || (beats[i].tag && beats[i].tag === name)) return i;
    return -1;
  }

  ui.beats.start = function (section, beats, ctx, settle) {
    if (current) current.stop();
    ctx = ctx || {};
    if (!section || !beats || !beats.length) return null;
    var scale = ui.fx.reduced() ? REDUCE : 1;
    var fi = ctx.fxFreeze ? find(beats, ctx.fxFreeze) : -1;
    var until = section.querySelectorAll('[data-fx-until]');
    var btn = section.querySelector('[data-primary]');
    // 終わったら元の中身（文字だけでなく、2行の文字の要素も）に戻す
    var btnKids = btn ? Array.prototype.slice.call(btn.childNodes) : [];
    var timers = [];
    var next = 0; // 次に来る拍
    var ended = false;
    var held = null;
    var resolve;
    var promise = new Promise(function (r) { resolve = r; });

    function effects(b) {
      if (b.fx) {
        ui.fx.celebrate(b.fx);
      } else {
        if (b.flash) ui.fx.flash(b.flash);
        if (b.vib) ui.fx.vibrate(b.vib);
        if (b.sound) ui.sound.play(b.sound, { level: b.level || 0 });
      }
    }

    function apply(b, live) {
      each(section.querySelectorAll('[data-fx-at="' + b.name + '"]'), function (n) { n.setAttribute('data-fx-on', ''); });
      each(until, function (n) { if (n.getAttribute('data-fx-until') === b.name) n.hidden = true; });
      if (b.reveal) section.setAttribute('data-fx-shown', '');
      section.setAttribute('data-fx-beat', b.name);
      if (b.fn) b.fn();
      if (live) effects(b);
    }

    function upTo(n, live) {
      while (next < n && next < beats.length) apply(beats[next++], live);
    }

    // 早送りのタップ（演出中は次へ進まない）
    function tap(e) {
      var pass = e.target && e.target.closest ? e.target.closest('[data-fx-pass="on"]') : null;
      if (pass && section.contains(pass)) return;
      e.stopPropagation();
      e.preventDefault();
      ctl.finish(true);
    }

    var ctl = {
      frozen: fi >= 0,
      // 後片付け（時計を止める）。画面を離れるときもここ
      stop: function () {
        timers.forEach(clearTimeout);
        timers = [];
        if (held) held.remove();
        held = null;
        section.removeEventListener('click', tap, true);
        if (current === ctl) current = null;
        if (ui.screenBusy === promise) ui.screenBusy = null;
        ended = true;
        resolve();
      },
      // 残りの拍を全部当てて終わりの見た目にする。byTap なら climax の拍の効果をまだなら出す
      finish: function (byTap) {
        if (ended) return;
        if (byTap) beats.slice(next).forEach(function (b) { if (b.climax) effects(b); });
        upTo(beats.length, false);
        each(until, function (n) { n.hidden = true; });
        if (btn) {
          btn.textContent = '';
          btnKids.forEach(function (n) { btn.appendChild(n); });
          btn.removeAttribute('data-fx-skip');
        }
        section.setAttribute('data-fx', 'end');
        section.setAttribute('data-fx-shown', '');
        ctl.stop();
        if (typeof CustomEvent === 'function') section.dispatchEvent(new CustomEvent('fxend'));
      },
    };
    current = ctl;
    section.setAttribute('data-beats', '');
    section.setAttribute('data-fx', 'run');
    each(until, function (n) { n.hidden = false; });
    if (btn) {
      btn.textContent = SKIP_LABEL;
      btn.setAttribute('data-fx-skip', '');
    }

    if (ctl.frozen) {
      // 見本：その拍まで当てて止める（終わらない）。その拍に光があれば、止めたまま出す
      section.setAttribute('data-fx-frozen', beats[fi].name);
      upTo(fi + 1, false);
      var f = beats[fi].fx || beats[fi].flash;
      if (f) held = ui.fx.flash(f, { hold: true });
      return ctl.stop;
    }
    section.addEventListener('click', tap, true);
    ui.screenBusy = promise;
    // 時刻 0 の拍はこの場で当てる（最初の描画から引っ張っている見た目にする）
    while (next < beats.length && !(beats[next].at > 0)) apply(beats[next++], true);
    function timeOf(b) {
      return scale !== 1 && typeof b.reduceAt === 'number' ? b.reduceAt : b.at * scale;
    }
    beats.forEach(function (b, i) {
      if (i >= next) timers.push(setTimeout(function () { upTo(i + 1, true); }, timeOf(b)));
    });
    var last = timeOf(beats[beats.length - 1]);
    timers.push(setTimeout(function () { ctl.finish(false); }, last + (settle === undefined ? SETTLE : settle) * scale));
    return ctl.stop;
  };

  ui.beats.skip = function () {
    if (!current || current.frozen) return false;
    current.finish(false);
    return true;
  };

  ui.beats.running = function () {
    return !!current && !current.frozen;
  };

  // 印の付いた要素から拍を作る（段階のまとめ）。名前は DOM の順、音は最初の要素の data-fx-sound、tag は data-fx-tag
  ui.beats.fromMarks = function (section, first, gap) {
    var beats = [];
    each(section.querySelectorAll('[data-fx-at]'), function (n) {
      var name = n.getAttribute('data-fx-at');
      if (find(beats, name) >= 0) return;
      beats.push({ name: name, at: first + beats.length * gap, sound: n.getAttribute('data-fx-sound'), tag: n.getAttribute('data-fx-tag') });
    });
    return beats;
  };

  // 段階のまとめ（進学先選択とドラフト会議の最初）：成長型の判明と、ひらめき・克服・継承を1つずつ
  var SUMMARY_FIRST = 300;
  var SUMMARY_GAP = 650;
  ui.beats.summary = function (section, ctx) {
    return ui.beats.start(section, ui.beats.fromMarks(section, SUMMARY_FIRST, SUMMARY_GAP), ctx);
  };
})();
