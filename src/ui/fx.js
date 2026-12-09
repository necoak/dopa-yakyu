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
//   ui.fx.clear(all)            残っている光を消す（all でなければ、止めた光 [data-held] は残す）
//   ui.fx.reduced()             動きを減らす設定か
//
//   ui.sound.unlock()           AudioContext を作る・再開する。ユーザーの操作（isTrusted の pointerdown・pointerup・touchend・click・
//                               keydown）の中でこのファイルが自動で呼ぶ。Web Audio がない・作れない・音を消しているときは false。
//                               W2（M12、D-124）：'running' 以外（'suspended'・iOS の 'interrupted'）なら resume()、'closed'・
//                               resume() の失敗・再開の頼みが止まったままなら土台を手放して作り直す。画面を離れたら suspend し、
//                               戻ったら（visibilitychange・pageshow）印を立てて次の操作で unlock する。音を消している間は何もしない
//   ui.sound.play(name, opts)   その場で合成して鳴らす（SOUND の名前）。opts.zone でドパゾーンの音、opts.level で溜めの段階。
//                               鳴らせない（音を消している・まだ unlock していない・Web Audio がない・例外）ときは false。
//                               T-1205（M12、PO の追加）：土台が 'running' でない（'suspended'・iOS の 'interrupted'・'closed'）
//                               ときも鳴らさず、音を積まずに false（戻る前に積まれた音が再開でまとめて鳴るのを防ぐ）。
//                               例外は1つだけ：unlock が止まった土台に再開を頼んでから RESUME_PLAY_MS の間（その操作の流れ）は、
//                               'closed' でなければ組んで true（再開で鳴る。戻った最初のタップから鳴らすため。PO の決定）。
//                               画面を離れたら・土台を手放したら、この例外は消える
//   ui.sound.muted() / setMuted(v, storage?)  音を消す設定。localStorage は storage.js の writePref を通し（dopadama.v1.sound に
//                               'off' / 'on'）、確認用の URL（?screen・?seed など）では読み書きしない
//   ui.sound.toggleButton()     音のオン・オフのボタン（[data-action="sound"]、aria-pressed が音のオン）。W2（M12）で全画面に1つ：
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
    C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98,
  };

  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var muted = ui.readPref('sound') === 'off';
  // 再開を頼んだ土台と時刻（{ c, at }）。次の操作でもまだ止まっていて STUCK_MS たっていれば、作り直す
  var resuming = null;
  var STUCK_MS = 1500;
  // 画面に戻ってきた印（visibilitychange・pageshow）。次の操作で unlock して消す（ブラウザは操作なしでは鳴らさない）
  var wake = false;
  // T-1205（PO の決定）：操作の中で止まった土台に再開を頼んだ直後、この時間（ミリ秒）までの play は、土台が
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
      tone(t, z ? { f: N.A5 * 2, d: 0.035, type: 'square', v: 0.035 } : { f: N.E6, d: 0.03, type: 'triangle', v: 0.1 });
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
    zoneEnter: function (t) {
      tone(t, { f: 220, f2: 880, d: 0.45, type: 'sawtooth', v: 0.06 });
      arp(t + 0.38, [N.D5, N.Fs5, N.A5, N.D6], 0.06, { d: 0.25, type: 'square', v: 0.05 });
    },
    zoneContinue: function (t) {
      arp(t, [N.A5, N.D6], 0.09, { d: 0.2, type: 'square', v: 0.045 });
    },
    zoneEnd: function (t) {
      tone(t, { f: 660, f2: 196, d: 0.5, type: 'triangle', v: 0.13 });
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

  // W2（M12、D-124）：'running' 以外なら操作の中で resume()。'closed'・前の操作で頼んだ再開に STUCK_MS たっても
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

// ---- 自己テスト（?screen=title&selftest）：使えない環境で例外を出さない・音を消す設定が効く ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 鳴らした部品を数える、作りものの AudioContext（fail で createOscillator が例外を投げる）
  function fakeAudio(count, fail) {
    function node(x) {
      x = x || {};
      x.connect = x.start = x.stop = function () {};
      return x;
    }
    function param() {
      return { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} };
    }
    function make(x) {
      count.n++;
      return node(x);
    }
    return function () {
      var p = function () { return Promise.resolve(); };
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 800;
      this.destination = node();
      this.resume = this.suspend = this.close = p;
      this.createGain = function () { return make({ gain: param() }); };
      this.createOscillator = function () {
        if (fail) throw new Error('fail');
        return make({ frequency: param() });
      };
      this.createBiquadFilter = function () { return make({ frequency: param(), Q: {} }); };
      this.createBuffer = function (c, len) { return { getChannelData: function () { return new Float32Array(len); } }; };
      this.createBufferSource = function () { return make(); };
    };
  }

  // obj[key] を一時的に差し替える。戻す関数を返す
  function swap(list, obj, key, value) {
    var desc = Object.getOwnPropertyDescriptor(obj, key);
    Object.defineProperty(obj, key, { value: value, configurable: true, writable: true });
    list.push(function () {
      if (desc) Object.defineProperty(obj, key, desc);
      else delete obj[key];
    });
  }

  // fn() が例外を出さずに want を返すか（違えば label を bad に）
  function expect(bad, label, fn, want) {
    var got;
    try {
      got = fn();
    } catch (e) {
      got = '例外';
    }
    if (got !== want) bad.push(label + '：' + got);
  }

  // 振動（T-404）：headless では一度も操作していない（userActivation.hasBeenActive が false）ので、先に「操作したあと」に
  // 差し替えてから、ない・例外・振動する・操作の前を試す。動きを減らす設定の分かれ道は ui.fx.reduced を差し替えて別に試す
  function checkVibrate(bad) {
    var nav = globalThis.navigator;
    var undo = [];
    var calls = 0;
    var vib = function () { return ui.fx.vibrate('homeRun'); };
    var works = function () { calls++; return true; };
    try {
      swap(undo, nav, 'userActivation', { hasBeenActive: true, isActive: false });
      swap(undo, ui.fx, 'reduced', function () { return false; });
      swap(undo, nav, 'vibrate', undefined);
      expect(bad, '振動なし', vib, false);
      swap(undo, nav, 'vibrate', function () { calls++; throw new Error('fail'); });
      expect(bad, '振動が例外', vib, false);
      if (calls !== 1) bad.push('例外の経路を通らない');
      swap(undo, nav, 'vibrate', works);
      expect(bad, '振動', vib, true);
      expect(bad, '知らない名前の振動', function () { return ui.fx.vibrate('nope'); }, false);
      swap(undo, ui.fx, 'reduced', function () { return true; });
      expect(bad, '動きを減らす設定の振動', vib, false);
      swap(undo, ui.fx, 'reduced', function () { return false; });
      swap(undo, nav, 'userActivation', { hasBeenActive: false, isActive: false });
      expect(bad, '操作の前の振動', vib, false);
      if (calls !== 2) bad.push('振動の回数 ' + calls);
    } finally {
      undo.reverse().forEach(function (f) { f(); });
    }
  }

  function checkSound(bad) {
    var g = globalThis;
    var undo = [];
    var wasMuted = ui.sound.muted();
    var mem = ui.memoryStorage();
    var count = { n: 0 };
    var key = ui.prefKeyOf('sound');
    var play = function () { return ui.sound.play('homeRun'); };
    try {
      ui.sound.reset();
      ui.sound.setMuted(false, null);
      // Web Audio がない・作ると例外・部品を作ると例外
      swap(undo, g, 'AudioContext', undefined);
      swap(undo, g, 'webkitAudioContext', undefined);
      expect(bad, 'Web Audio なし', ui.sound.unlock, false);
      expect(bad, 'Web Audio なしで鳴らす', play, false);
      ui.fx.celebrate('grandSlam');
      ui.fx.clear(true);
      swap(undo, g, 'AudioContext', function () { throw new Error('fail'); });
      expect(bad, '作れない', ui.sound.unlock, false);
      swap(undo, g, 'AudioContext', fakeAudio(count, true));
      ui.sound.unlock();
      expect(bad, '部品が作れない', play, false);
      // 鳴る（unlock のあとだけ）
      swap(undo, g, 'AudioContext', fakeAudio(count));
      ui.sound.reset();
      expect(bad, 'unlock の前', play, false);
      ui.sound.unlock();
      ui.sound.NAMES.forEach(function (name) {
        var n = count.n;
        if (!ui.sound.play(name, { zone: true, level: 2 }) || count.n === n) bad.push(name + ' が鳴らない');
      });
      // 音を消す設定（保存は writePref を通る）
      var n = count.n;
      ui.sound.setMuted(true, mem);
      expect(bad, '消した設定', function () { return mem.raw(key); }, 'off');
      expect(bad, '消して鳴らす', play, false);
      ui.sound.reset();
      expect(bad, '消して unlock', ui.sound.unlock, false);
      if (count.n !== n) bad.push('消しても部品を作った');
      ui.sound.setMuted(false, mem);
      expect(bad, '戻した設定', function () { return ui.readPref('sound', mem); }, 'on');
      expect(bad, '書けない入れ物', function () { return ui.sound.setMuted(true, ui.memoryStorage(null, { failSet: true })); }, false);
      expect(bad, '読めない入れ物', function () { return ui.readPref('sound', ui.memoryStorage(null, { failGet: true })); }, null);
      // 確認用の URL では localStorage を使わない
      expect(bad, '設定の入れ物', ui.prefStorage, null);
    } finally {
      undo.reverse().forEach(function (f) { f(); });
      ui.sound.reset();
      ui.sound.setMuted(wasMuted, null);
    }
  }

  function checkFlash(bad) {
    ui.fx.clear(true);
    var count = function () { return document.querySelectorAll('.fx-flash').length; };
    expect(bad, '知らない光', function () { return ui.fx.flash('nope'); }, null);
    ui.fx.flash('homeRun');
    var f = ui.fx.flash('grandSlam');
    expect(bad, '光が重ならない', count, 1);
    expect(bad, '弱い光の印', function () { return f.node.hasAttribute('data-soft'); }, ui.fx.reduced());
    var held = ui.fx.flash('champion', { hold: true });
    ui.fx.clear();
    expect(bad, 'clear() は止めた光だけ残す', count, 1);
    // 画面全体に重なり、タップを止めない
    var r = held.node.getBoundingClientRect();
    if (r.width < innerWidth - 1 || r.height < innerHeight - 1 || getComputedStyle(held.node).pointerEvents !== 'none') bad.push('光の大きさ・タップ');
    ui.fx.clear(true);
    expect(bad, 'clear(true)', count, 0);
  }

  ui.registerSelfTest(
    '光・振動・効果音（使えない環境で例外なし、音を消す設定）',
    function (ctx) {
      var bad = [];
      // ページを開いただけ（操作の前）では AudioContext を作らない
      if (ui.sound.ready()) bad.push('開いただけで AudioContext を作った');
      checkVibrate(bad);
      checkSound(bad);
      checkFlash(bad);
      // タイトルの音のボタン：押すと切り替わり、もう一度で戻る（確認用の URL なので保存しない）
      var btn = ctx.root.querySelector('[data-action="sound"]');
      var was = ui.sound.muted();
      if (!btn) bad.push('音のボタンがない');
      else {
        btn.click();
        expect(bad, '音のボタン', function () { return ui.sound.muted() !== was && btn.getAttribute('aria-pressed') === String(was); }, true);
        btn.click();
        expect(bad, '音のボタンで戻す', function () { return ui.sound.muted(); }, was);
      }
      return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || (ui.fx.reduced() ? '動きを減らす設定：振動なし・弱い光' : '振動・光') + '、音 ' + ui.sound.NAMES.length + '種' };
    },
    { screen: 'title' },
  );
})();
