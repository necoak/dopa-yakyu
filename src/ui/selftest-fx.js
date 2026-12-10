// 光・振動・効果音の自己テスト（fx.js から移した。T-1312：本番の1枚に入れないため。D-108・D-132 の予算）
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
