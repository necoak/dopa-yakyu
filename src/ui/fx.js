// 画面の光・振動・効果音（T-402）。プレイ画面の超特大以上（play-fx.js）と、全国優勝（T-403）が同じ関数を使う。
//
// 見た目と音だけで、規則は持たない。どの役で光らせるかは呼ぶ側（play-fx.js）が、エンジンの結果と役の並びから決める。
// 時間・強さ・音の高さは見た目の値なので、ここの FX_BIG と SOUND にまとめる。
//
//   ui.fx.flash(name, opts)     画面全体を光らせる（name は 'homeRun' | 'grandSlam' | 'champion'）。opts.hold で光ったまま止める
//                               （見本の撮影）。戻り値は { node, remove() }、知らない name なら null。
//                               動きを減らす設定では弱く短く、点滅しない（[data-soft]）
//   ui.fx.vibrate(name)         対応端末だけ短く振動させる。navigator.vibrate がない・例外・動きを減らす設定・まだ一度も
//                               ユーザーが操作していない（navigator.userActivation）ときは何もしない。振動させたら true
//   ui.fx.celebrate(name, opts) 光・振動・音をまとめて（超特大以上、全国優勝）。opts.zone でドパゾーンの音にする
//   ui.fx.clear(all)            残っている光と見せ場（W5、play-show.js）を消す（all でなければ、止めた光 [data-held] は残す）
//   ui.fx.reduced()             動きを減らす設定か
//
//   ui.sound.unlock()           AudioContext を作る・再開する。ユーザーの操作（isTrusted の pointerdown・pointerup・touchend・click・
//                               keydown）の中でこのファイルが自動で呼ぶ。Web Audio がない・作れない・音を消しているときは false。
//                               W2（M13、D-126）：'running' 以外（'suspended'・iOS の 'interrupted'）なら resume()、'closed'・
//                               resume() の失敗・再開の頼みが止まったままなら土台を手放して作り直す。画面を離れたら suspend し、
//                               戻ったら（visibilitychange・pageshow）印を立てて次の操作で unlock する。音を消している間は何もしない
//   ui.sound.play(name, opts)   その場で合成して鳴らす（SOUND の名前）。opts.zone でドパゾーンの音、opts.level で溜めの段階。
//                               鳴らせない（音を消している・まだ unlock していない・Web Audio がない・例外）ときは false。
//                               T-1305（M13、PO の追加）：土台が 'running' でない（'suspended'・iOS の 'interrupted'・'closed'）
//                               ときも鳴らさず、音を積まずに false（戻る前に積まれた音が再開でまとめて鳴るのを防ぐ）。
//                               例外は1つだけ：unlock が止まった土台に再開を頼んでから RESUME_PLAY_MS の間（その操作の流れ）は、
//                               'closed' でなければ組んで true（再開で鳴る。戻った最初のタップから鳴らすため。PO の決定）。
//                               画面を離れたら・土台を手放したら、この例外は消える
//   ui.sound.muted() / setMuted(v, storage?)  音を消す設定。localStorage は storage.js の writePref を通し（dopadama.v1.sound に
//                               'off' / 'on'）、確認用の URL（?screen・?seed など）では読み書きしない
//   ui.sound.toggleButton()     音のオン・オフのボタン（[data-action="sound"]、aria-pressed が音のオン）。W2（M13）で全画面に1つ：
//                               ui.head・ui.statusBar（parts.js）が右に置き、タイトルとプレイ画面は自分で置く
//
// 例外は外に出さない（使えない環境では何もしない）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

  // 大きな出来事ごとの光と振動。ms は光の長さ（動きを減らす設定では softMs）、vib は振動のパターン（ミリ秒）
  var FX_BIG = {
    homeRun: { ms: 700, softMs: 360, vib: [45] },
    grandSlam: { ms: 1250, softMs: 460, vib: [70, 50, 120] },
    champion: { ms: 1600, softMs: 520, vib: [90, 60, 90, 60, 180] },
  };

  ui.fx = ui.fx || {};
  ui.fx.BIG = FX_BIG;

  ui.fx.reduced = function () {
    try {
      return !!(globalThis.matchMedia && globalThis.matchMedia(REDUCE_QUERY).matches);
    } catch (e) {
      return false;
    }
  };

  // ---- 光 ----
  var transient = null; // いま光っている（止めていない）光。重ねず、新しい光で置き換える

  ui.fx.flash = function (name, opts) {
    var def = FX_BIG[name];
    if (!def || typeof document === 'undefined' || !document.body) return null;
    opts = opts || {};
    var soft = ui.fx.reduced();
    var node = el('div', {
      class: 'fx-flash fx-flash--' + name,
      'aria-hidden': 'true',
      'data-fx-flash': name,
      'data-soft': soft ? '1' : null,
      'data-held': opts.hold ? '1' : null,
    });
    var timer = null;
    var handle = {
      node: node,
      remove: function () {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        if (node.parentNode) node.parentNode.removeChild(node);
        if (transient === handle) transient = null;
      },
    };
    if (!opts.hold) {
      if (transient) transient.remove();
      var ms = soft ? def.softMs : def.ms;
      node.style.animationDuration = ms + 'ms';
      transient = handle;
      timer = setTimeout(handle.remove, ms);
    }
    document.body.appendChild(node);
    return handle;
  };

  ui.fx.clear = function (all) {
    if (transient) transient.remove();
    // W5：当たりとゾーンの見せ場（play-show.js）も消す（all でなければ、止めた見本は残す）
    if (ui.playShow && ui.playShow.endAll) {
      if (all) ui.playShow.clearAll();
      else ui.playShow.endAll();
    }
    if (typeof document === 'undefined') return;
    Array.prototype.forEach.call(document.querySelectorAll('.fx-flash' + (all ? '' : ':not([data-held])')), function (n) {
      n.parentNode.removeChild(n);
    });
  };

  // ---- 振動 ----
  ui.fx.vibrate = function (name) {
    var def = FX_BIG[name];
    if (!def || ui.fx.reduced()) return false;
    try {
      var nav = globalThis.navigator;
      if (!nav || typeof nav.vibrate !== 'function') return false;
      // 一度も操作していないページで呼ぶと、ブラウザが止めて警告を出すので呼ばない
      var act = nav.userActivation;
      if (act && !act.hasBeenActive) return false;
      return !!nav.vibrate(def.vib);
    } catch (e) {
      return false;
    }
  };

  ui.fx.celebrate = function (name, opts) {
    opts = opts || {};
    var flash = ui.fx.flash(name);
    var vibrated = ui.fx.vibrate(name);
    var sounded = ui.sound.play(name, { zone: !!opts.zone });
    return { flash: flash, vibrated: vibrated, sounded: sounded };
  };
})();

// ---- 効果音（Web Audio でその場で合成する） ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 全体の音量（控えめ）と、音の高さ（Hz）
  var VOLUME = 0.2;
  var N = {
    G4: 392, C5: 523.25, D5: 587.33, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880, B5: 987.77,
    C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760,
  };
  // W5（T-1312）：期待度の色の上昇音の高さ（色の段ごと。青 → 緑 → 赤 → 金 → 虹）と、ゾーン中の回る音（明るい5音を順に）
  var COLOR_UP = [N.C5, N.E5, N.G5, N.C6, N.E6];
  var ZONE_TICK = [N.C6, N.D6, N.E6, N.G6, N.A6];
  var zoneTick = 0;

  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var muted = ui.readPref('sound') === 'off';
  // 再開を頼んだ土台と時刻（{ c, at }）。次の操作でもまだ止まっていて STUCK_MS たっていれば、作り直す
  var resuming = null;
  var STUCK_MS = 1500;
  // 画面に戻ってきた印（visibilitychange・pageshow）。次の操作で unlock して消す（ブラウザは操作なしでは鳴らさない）
  var wake = false;
  // T-1305（PO の決定）：操作の中で止まった土台に再開を頼んだ直後、この時間（ミリ秒）までの play は、土台が
  // まだ 'running' でなくても組む（再開で鳴る）。1回の操作の流れ（pointerdown〜click）が収まる目安。演出の値なので UI に置く
  var RESUME_PLAY_MS = 300;
  // 再開を頼んだ土台と時刻（{ c, at }）。上の例外に使う。離れたとき・手放したときに消す
  var asked = null;

  function AudioCtor() {
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  }

  function ensure() {
    if (ctx) return ctx;
    var C = AudioCtor();
    if (typeof C !== 'function') return null;
    try {
      var c = new C();
      var g = c.createGain();
      g.gain.value = VOLUME;
      g.connect(c.destination);
      ctx = c;
      master = g;
    } catch (e) {
      ctx = null;
      master = null;
    }
    return ctx;
  }

  function quiet(p) {
    if (p && typeof p.catch === 'function') p.catch(function () {});
  }

  // ---- 合成の部品 ----
  // 1音。o = { f: 高さ, f2: 終わりの高さ（滑らせる）, d: 長さ（秒）, type, v: 音量 }
  function tone(at, o) {
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, at);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, at + o.d);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(o.v, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.d);
    osc.connect(g);
    g.connect(master);
    osc.start(at);
    osc.stop(at + o.d + 0.03);
  }

  // 雑音（止まる「カッ」、振りの「シュッ」）。o = { d, v, f: 帯域の中心, f2: 終わりの中心 }
  function noise(at, o) {
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.5);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(o.f, at);
    if (o.f2) bp.frequency.exponentialRampToValueAtTime(o.f2, at + o.d);
    bp.Q.value = 1.2;
    var g = ctx.createGain();
    g.gain.setValueAtTime(o.v, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.d);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(at);
    src.stop(at + o.d + 0.02);
  }

  // 分散和音（notes を step 秒ずつずらす）
  function arp(at, notes, step, o) {
    notes.forEach(function (f, i) {
      tone(at + i * step, { f: f, d: o.d, type: o.type, v: o.v });
    });
  }

  function stop(t, z) {
    noise(t, { d: 0.05, v: 0.28, f: 2400 });
    tone(t, { f: 200, f2: 90, d: 0.09, v: 0.32 });
    // ドパゾーン中は止まる音に高い音を重ねる
    if (z) tone(t, { f: N.D6, d: 0.1, type: 'square', v: 0.035 });
  }

  // 音の一覧（t は鳴らし始める時刻、z はドパゾーン中か、lv は溜めの段階）
  var SOUND = {
    start: function (t, z) {
      noise(t, { d: 0.2, v: 0.16, f: 700, f2: z ? 3600 : 2400 });
    },
    tick: function (t, z) {
      if (z) {
        // ゾーン中は明るい音を順に（キラキラと回る）
        var f = ZONE_TICK[zoneTick++ % ZONE_TICK.length];
        tone(t, { f: f, d: 0.05, type: 'triangle', v: 0.09 });
        tone(t, { f: f * 2, d: 0.03, type: 'square', v: 0.02 });
      } else {
        tone(t, { f: N.E6, d: 0.03, type: 'triangle', v: 0.1 });
      }
    },
    // W5：期待度の色が上がる短い上昇音（lv は色の段。上がるほど高い。虹はきらめきを足す）
    colorUp: function (t, z, lv) {
      var f = COLOR_UP[Math.min(lv || 0, COLOR_UP.length - 1)];
      tone(t, { f: f, f2: f * 1.5, d: 0.12, type: 'triangle', v: 0.14 });
      if (lv >= 4) arp(t + 0.05, [N.E6, N.G6, N.A6], 0.04, { d: 0.12, type: 'triangle', v: 0.06 });
    },
    // W5：継続か終了かの煽りのランプ（lv はランプの番号）
    zoneTease: function (t, z, lv) {
      noise(t, { d: 0.04, v: 0.16, f: 3000 });
      tone(t, { f: N.A5 * (1 + 0.12 * (lv || 0)), d: 0.16, type: 'triangle', v: 0.12 });
    },
    holdTick: function (t, z, lv) {
      var f = N.C5 * (1 + 0.25 * (lv || 1));
      tone(t, { f: f, f2: f * 1.35, d: 0.07, type: z ? 'square' : 'sawtooth', v: 0.04 });
    },
    stop: stop,
    bigStop: function (t, z) {
      stop(t, z);
      tone(t + 0.02, { f: N.B5, d: 0.22, type: 'triangle', v: 0.18 });
    },
    homeRun: function (t, z) {
      stop(t, z);
      arp(t + 0.03, [N.C5, N.E5, N.G5, N.C6], 0.07, { d: 0.18, type: 'triangle', v: 0.2 });
      arp(t + 0.32, [N.C6, N.E6], 0, { d: 0.55, type: 'triangle', v: 0.12 });
      if (z) arp(t + 0.32, [N.G6], 0, { d: 0.4, type: 'square', v: 0.03 });
    },
    grandSlam: function (t, z) {
      stop(t, z);
      noise(t, { d: 0.6, v: 0.12, f: 500, f2: 5000 });
      arp(t + 0.03, [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.06, { d: 0.2, type: 'triangle', v: 0.2 });
      arp(t + 0.42, [N.C6, N.E6, N.G6], 0, { d: 0.9, type: 'triangle', v: 0.1 });
      arp(t + 0.42, [N.C5, N.G5], 0, { d: 0.9, type: 'square', v: z ? 0.04 : 0.025 });
    },
    champion: function (t) {
      arp(t, [N.G4, N.C5, N.E5, N.G5], 0.11, { d: 0.22, type: 'triangle', v: 0.2 });
      arp(t + 0.5, [N.C5, N.E5, N.G5, N.C6], 0, { d: 1.2, type: 'triangle', v: 0.09 });
      arp(t + 0.5, [N.C6], 0, { d: 1.2, type: 'square', v: 0.03 });
    },
    // W5：突入のファンファーレ（上がる音 → 分散和音 → 伸ばす和音）
    zoneEnter: function (t) {
      noise(t, { d: 0.35, v: 0.1, f: 600, f2: 6000 });
      arp(t, [N.D5, N.Fs5, N.A5, N.D6], 0.07, { d: 0.18, type: 'triangle', v: 0.18 });
      arp(t + 0.3, [N.D6, N.Fs5 * 2, N.A6], 0, { d: 0.9, type: 'triangle', v: 0.09 });
      arp(t + 0.3, [N.D5, N.A5], 0, { d: 0.9, type: 'square', v: 0.03 });
    },
    // W5：継続（lv は続いた年数。続くほど高く、長く）
    zoneContinue: function (t, z, lv) {
      var k = lv >= 3 ? 1.335 : 1;
      arp(t, [N.A5 * k, N.D6 * k, N.Fs5 * 2 * k], 0.07, { d: 0.2, type: 'triangle', v: 0.17 });
      arp(t + 0.22, [N.D6 * k, N.A6 * k], 0, { d: 0.5, type: 'triangle', v: 0.08 });
      tone(t + 0.22, { f: N.D5 * k, d: 0.5, type: 'square', v: 0.03 });
    },
    // 終了：下がる音のあと、成果を出す小さな音
    zoneEnd: function (t) {
      tone(t, { f: 660, f2: 196, d: 0.5, type: 'triangle', v: 0.13 });
      arp(t + 0.45, [N.G5, N.C6], 0.08, { d: 0.25, type: 'triangle', v: 0.1 });
    },
    // M15（Y4、T-1505）：部費ガチャの大ハズレ。下がる2音（がっかり）のあと、明るく跳ねる音で締める
    dud: function (t) {
      tone(t, { f: N.G5, f2: N.E5, d: 0.16, type: 'triangle', v: 0.14 });
      tone(t + 0.18, { f: N.E5, f2: N.C5 * 0.75, d: 0.36, type: 'triangle', v: 0.14 });
      tone(t + 0.6, { f: N.C5, f2: N.C6, d: 0.1, type: 'triangle', v: 0.08 });
    },
    // W6（T-1314）：超接待だけの上乗せ。きらきらと上がる短い音（当たりの見せ場・突入・継続の結果に重ねる。音量は控えめ）
    cheer: function (t) {
      noise(t + 0.05, { d: 0.3, v: 0.05, f: 5000, f2: 9000 });
      arp(t + 0.05, [N.E6, N.G6, N.A6, N.E6 * 2], 0.05, { d: 0.14, type: 'triangle', v: 0.07 });
    },
    toggle: function (t) {
      tone(t, { f: N.A5, d: 0.08, type: 'triangle', v: 0.15 });
    },
  };

  // いまユーザーの操作の中か（navigator.userActivation がない端末では、そうとみなす）
  function inGesture() {
    try {
      var act = globalThis.navigator && globalThis.navigator.userActivation;
      return !act || !!act.isActive;
    } catch (e) {
      return false;
    }
  }

  ui.sound = ui.sound || {};
  ui.sound.NAMES = Object.keys(SOUND);

  // 土台が止まっているか（'suspended'・iOS の 'interrupted' など、'running' 以外）。state のない古い土台は動いているとみなす
  function stopped(c) {
    return typeof c.state === 'string' && c.state !== 'running';
  }

  // 土台を手放す（閉じられるなら閉じる）。次の ensure() で作り直す
  function drop() {
    var c = ctx;
    ctx = null;
    master = null;
    noiseBuf = null;
    resuming = null;
    asked = null;
    if (!c || c.state === 'closed') return;
    try {
      if (typeof c.close === 'function') quiet(c.close());
    } catch (e) {
      // 閉じられなくても手放す
    }
  }

  // 操作の中で再開を頼む。断られたら（Promise が失敗）手放して、次の操作で作り直す
  function resume(c) {
    if (typeof c.resume !== 'function') {
      drop();
      return;
    }
    if (!resuming || resuming.c !== c) resuming = { c: c, at: Date.now() };
    var p = c.resume();
    if (!p || typeof p.then !== 'function') return;
    p.then(
      function () {
        if (resuming && resuming.c === c && !stopped(c)) resuming = null;
      },
      function () {
        if (ctx === c) drop();
      },
    );
  }

  // W2（M13、D-126）：'running' 以外なら操作の中で resume()。'closed'・前の操作で頼んだ再開に STUCK_MS たっても
  // 答えがない・resume() が例外、のときは手放して作り直し、作り直した土台もこの操作の中で再開を頼む（作り直しは1回まで）
  function wakeUp(retry) {
    try {
      if (ctx && (ctx.state === 'closed' || (resuming && resuming.c === ctx && stopped(ctx) && Date.now() - resuming.at >= STUCK_MS))) drop();
      var c = ensure();
      if (!c) return false;
      if (stopped(c)) {
        resume(c);
        asked = { c: c, at: Date.now() };
      }
    } catch (e) {
      drop();
      return retry ? wakeUp(false) : false;
    }
    return !!ctx;
  }

  ui.sound.unlock = function () {
    if (muted) return false;
    wake = false;
    return wakeUp(true);
  };

  ui.sound.play = function (name, opts) {
    var fn = SOUND[name];
    // 'running' でない土台に音を組むと、再開したときにまとめて鳴るので組まない（state のない古い土台は動いている扱い）。
    // ただし操作の中で再開を頼んだ直後（RESUME_PLAY_MS まで）は組む（その操作の音は再開で鳴る）
    if (!fn || muted || !ctx) return false;
    if (stopped(ctx) && !justAsked()) return false;
    opts = opts || {};
    try {
      fn(ctx.currentTime + 0.01, !!opts.zone, opts.level || 0);
      return true;
    } catch (e) {
      return false;
    }
  };

  // 操作の中で再開を頼んだばかりか（'closed' は除く）
  function justAsked() {
    if (!asked || asked.c !== ctx || ctx.state === 'closed') return false;
    var d = Date.now() - asked.at;
    return d >= 0 && d < RESUME_PLAY_MS;
  }

  // 自己テスト用：上の例外の長さ
  ui.sound.RESUME_PLAY_MS = RESUME_PLAY_MS;

  ui.sound.muted = function () {
    return muted;
  };

  // 音を消す・戻す。storage を省くと storage.js の決まり（ふつうに開いたときだけ localStorage）。書けたら true
  ui.sound.setMuted = function (value, storage) {
    muted = !!value;
    var written = ui.writePref('sound', muted ? 'off' : 'on', storage);
    if (ctx) {
      try {
        if (muted && typeof ctx.suspend === 'function') quiet(ctx.suspend());
      } catch (e) {
        // 止められなくても、play が鳴らさない
      }
    }
    // 音を戻したら、その操作の中で AudioContext を作って短く鳴らす（プログラムからの切り替えでは作らない）
    if (!muted && inGesture() && ui.sound.unlock()) ui.sound.play('toggle');
    return written;
  };

  // 鳴っている音・組んだ音をすぐ止める（出口の音量の節を付け替える。M16 の Q1：引き直しの連打で前の抽選の音を残さない）
  ui.sound.cut = function () {
    if (!ctx || !master) return false;
    try {
      var g = ctx.createGain();
      g.gain.value = VOLUME;
      g.connect(ctx.destination);
      master.disconnect();
      master = g;
      return true;
    } catch (e) {
      return false;
    }
  };

  // 自己テスト用：作った AudioContext を手放す（次の unlock で作り直す）
  ui.sound.reset = function () {
    drop();
    wake = false;
  };

  // 自己テスト用：いまの土台の状態（なければ null）と、戻ってきた印
  ui.sound.status = function () {
    return { state: ctx ? ctx.state || null : null, wake: wake };
  };

  ui.sound.ready = function () {
    return !!ctx;
  };

  // スピーカーの絵（音あり：音の波、音なし：×）
  var SPEAKER = '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>';
  var WAVES = '<path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  var CROSS = '<path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

  ui.sound.toggleButton = function () {
    var icon = el('span', { class: 'icon', 'aria-hidden': 'true' });
    // 演出の途中でも押せる（早送りにしない。[data-fx-pass="on"]）
    var btn = el('button', { class: 'sound-toggle', type: 'button', 'data-action': 'sound', 'data-fx-pass': 'on', 'aria-label': '効果音' }, [icon]);
    function update() {
      btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
      btn.setAttribute('title', muted ? '効果音：オフ' : '効果音：オン');
      icon.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24">' + SPEAKER + (muted ? CROSS : WAVES) + '</svg>';
    }
    btn.addEventListener('click', function () {
      ui.sound.setMuted(!muted);
      update();
    });
    update();
    return btn;
  };

  // ユーザーの操作の中で AudioContext を作る・再開する（ブラウザは操作なしでは鳴らさない）。
  // プログラムからの click（自己テスト）では作らない。スピンは押した瞬間（pointerdown）に鳴らすので、pointerdown でも再開を頼む
  function onGesture(e) {
    if (e && e.isTrusted === false) return;
    ui.sound.unlock();
  }
  // 画面を離れたら土台を止め（音を消したときと同じ suspend。iOS の 'interrupted' のまま残さない）、戻ってきたら印を立てる
  function onVisibility() {
    var hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (hidden) {
      // 離れているあいだの音は、再開を頼んだ直後でも組まない
      asked = null;
      if (ctx && ctx.state !== 'closed' && typeof ctx.suspend === 'function') {
        try {
          quiet(ctx.suspend());
        } catch (e) {
          // 止められなくても、戻ったあとの操作で再開か作り直しをする
        }
      }
      return;
    }
    if (!muted) wake = true;
  }
  // 自己テスト用の口（作りものの操作・画面の出入りを渡す）
  ui.sound.gesture = onGesture;
  ui.sound.visibility = onVisibility;
  if (typeof document !== 'undefined' && document.addEventListener) {
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (type) {
      document.addEventListener(type, onGesture, true);
    });
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    // 戻る・進むのキャッシュから戻ったとき（pageshow の persisted）も同じ印
    window.addEventListener('pageshow', function (e) {
      if (e && e.persisted) onVisibility();
    });
  }
})();
