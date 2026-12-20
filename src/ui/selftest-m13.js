// 自己テスト：改善の反映（M13）。?selftest のときだけ動く（検査用の1枚 dist/index.test.html にだけ入る。D-108）。
// 規則は持たない。
//
// W2（T-1303、D-126。docs/api.md 13節 M13）
// - Dopa.ui.soundButtonProblems(root)：見えている音のボタン（[data-action="sound"]）が1つでない、44px（--tap-min）未満、
//   画面の外、ほかの押せるもの（ボタンなど）か文字と重なる、のどれかなら文の配列で返す
// - 「音のボタンが全画面に1つ（M13）」（全画面・全見本）：上の口が空で、aria-pressed が音の設定と合う
// - 「音のボタンを外すか重ねると気づく（M13）」（タイトル・プレイ）：いまの画面のボタンを外す・2つにする・ほかのボタンに
//   重ねると、上の口が問題を返す（全画面の項目が本当に効いていることの確かめ）。終わったら元に戻す
// - 「音の設定が画面をまたいで同じ（M13）」（タイトル）：ある画面で切り替えると、別の画面のボタンも同じ設定になる
// - 「音の土台の復帰（M13）」（タイトル）：作りものの AudioContext で、'interrupted'・'suspended'・'closed'・resume() の失敗・
//   止まったままの再開のどれからでも、次の操作（ui.sound.gesture）で 'running' に戻って鳴る。画面を離れたら suspend し、
//   戻ったら印を立て、次の操作で消す。音を消しているときは戻っても鳴らさず、土台に触れない。プログラムの操作では再開しない。
//   T-1305（PO の追加）：土台が 'running' でない（'suspended'・'interrupted'・'closed'・再開の答え待ち・離れている）あいだの
//   ui.sound.play は false で、音を積まない（部品を作らない）。'running' に戻れば鳴る。ただし操作の中で再開を頼んだ直後
//   （ui.sound.RESUME_PLAY_MS まで）は 'closed' でなければ組む：resume が非同期の土台で、戻ったあとの最初の操作の中の音が
//   組まれて再開のあとに鳴り、操作のないあいだ・その時間のあとの音は積まない（PO の決定）
//
// W1（T-1305、D-121・D-127。docs/api.md 13節 M13 の W1）
// - 「チームメイトの並び・絞り込み・おすすめ（M13、W1）」（チームメイト選択の全見本）：(a) 札の並びが Dopa.view.sortTeammates と
//   同じ、(b) 絞り込みのボタンが teammateFilters の並びで、押すと押した1つだけ aria-pressed="true"、見える札が
//   teammateFilterMatch と同じ、選んだ枠と合計が変わらない、0人なら config.teammates.filterEmpty の文、
//   (c)「おすすめで選ぶ」で枠が recommendTeammates の ids（並びも）になり合計が total と同じ、そのあと外せて選び直せる。
//   名鑑が0人ならおすすめのボタンがない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var EPSILON_PX = 1;
  var MAX_LISTED = 5;
  var SOUND_SELECTOR = '[data-action="sound"]';
  var PRESS_SELECTOR = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [data-tap]';

  function isVisible(node) {
    if (node.closest('[hidden]')) return false;
    var style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    var r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function describe(node) {
    var s = node.tagName ? node.tagName.toLowerCase() : '#text';
    if (typeof node.className === 'string' && node.className.trim()) s += '.' + node.className.trim().split(/\s+/).join('.');
    var text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) s += ' "' + (text.length > 16 ? text.slice(0, 16) + '…' : text) + '"';
    return s;
  }

  function tapMin() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tap-min'));
    return isFinite(v) && v > 0 ? v : 44;
  }

  // 2つの箱が EPSILON_PX より深く重なっているか
  function overlaps(a, b) {
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > EPSILON_PX && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > EPSILON_PX;
  }

  function listResult(bad, okDetail) {
    if (!bad.length) return { ok: true, detail: okDetail };
    var shown = bad.slice(0, MAX_LISTED).join(' / ');
    if (bad.length > MAX_LISTED) shown += ' ほか' + (bad.length - MAX_LISTED) + '件';
    return { ok: false, detail: shown };
  }

  // 音のボタンの問題の一覧（docs/api.md 13節 M13）
  ui.soundButtonProblems = function (root) {
    var bad = [];
    if (!root) return ['画面がない'];
    var all = root.querySelectorAll(SOUND_SELECTOR);
    var shown = [];
    for (var i = 0; i < all.length; i++) if (isVisible(all[i])) shown.push(all[i]);
    if (shown.length !== 1) {
      bad.push('見えている音のボタンが ' + shown.length + '個');
      if (!shown.length) return bad;
    }
    var btn = shown[0];
    var r = btn.getBoundingClientRect();
    var min = tapMin();
    if (r.width + EPSILON_PX < min || r.height + EPSILON_PX < min) bad.push('音のボタンが ' + Math.round(r.width) + '×' + Math.round(r.height) + '（' + min + 'px 未満）');
    if (r.left < -EPSILON_PX || r.top < -EPSILON_PX || r.right > innerWidth + EPSILON_PX || r.bottom > innerHeight + EPSILON_PX) {
      bad.push('音のボタンが画面の外 ' + Math.round(r.left) + ',' + Math.round(r.top) + '〜' + Math.round(r.right) + ',' + Math.round(r.bottom));
    }
    // ほかの押せるもの
    var press = root.querySelectorAll(PRESS_SELECTOR);
    for (var j = 0; j < press.length; j++) {
      var p = press[j];
      if (p === btn || btn.contains(p) || p.contains(btn) || !isVisible(p)) continue;
      if (overlaps(r, p.getBoundingClientRect())) bad.push('音のボタンが ' + describe(p) + ' と重なる');
    }
    // 文字（見出し・帯・ロゴなど、画面のすべての見えている文字）
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var range = document.createRange();
    var text;
    while ((text = walker.nextNode())) {
      if (!text.nodeValue || !text.nodeValue.trim()) continue;
      var parent = text.parentElement;
      if (!parent || btn.contains(parent) || !isVisible(parent)) continue;
      if (parseFloat(getComputedStyle(parent).opacity) === 0) continue;
      range.selectNodeContents(text);
      var rects = range.getClientRects();
      for (var k = 0; k < rects.length; k++) {
        if (overlaps(r, rects[k])) {
          bad.push('音のボタンが文字「' + text.nodeValue.trim().slice(0, 12) + '」（' + describe(parent) + '）と重なる');
          break;
        }
      }
    }
    return bad;
  };

  ui.registerSelfTest('音のボタンが全画面に1つ（M13）', function (ctx) {
    var bad = ui.soundButtonProblems(ctx.root);
    var btn = ctx.root && ctx.root.querySelector(SOUND_SELECTOR);
    if (btn && btn.getAttribute('aria-pressed') !== String(!ui.sound.muted())) bad.push('aria-pressed が音の設定と違う');
    if (bad.length || !btn) return listResult(bad, '');
    var r = btn.getBoundingClientRect();
    var where = btn.parentElement ? describe(btn.parentElement).split(' ')[0] : '';
    return { ok: true, detail: where + ' の中 ' + Math.round(r.left) + ',' + Math.round(r.top) + '（' + Math.round(r.width) + '×' + Math.round(r.height) + '）' };
  });

  // いまの画面の音のボタンを外す・2つにする・ほかのボタンに重ねると、soundButtonProblems が気づく
  function breakCheck(ctx) {
    var bad = [];
    var root = ctx.root;
    var btn = root.querySelector(SOUND_SELECTOR);
    if (!btn) return '音のボタンがない';
    if (ui.soundButtonProblems(root).length) return '壊す前から問題がある: ' + ui.soundButtonProblems(root)[0];
    var parent = btn.parentNode;
    var next = btn.nextSibling;
    var notes = [];
    // 外す
    parent.removeChild(btn);
    if (!ui.soundButtonProblems(root).length) bad.push('外しても気づかない');
    else notes.push('外す');
    parent.insertBefore(btn, next);
    // 2つにする
    var twin = btn.cloneNode(true);
    parent.insertBefore(twin, btn);
    if (!ui.soundButtonProblems(root).length) bad.push('2つにしても気づかない');
    else notes.push('2つ');
    twin.remove();
    // ほかのボタン（いちばん下の主ボタンなど）に重ねる
    var other = null;
    var list = root.querySelectorAll('button');
    for (var i = list.length - 1; i >= 0; i--) if (list[i] !== btn && isVisible(list[i])) { other = list[i]; break; }
    if (other) {
      var o = other.getBoundingClientRect();
      var b = btn.getBoundingClientRect();
      var was = btn.getAttribute('style');
      // 祖先に transform があっても同じに動くよう、translate でずらす（transition があるとすぐには動かないので止める）
      btn.style.transition = 'none';
      btn.style.transform = 'translate(' + Math.round(o.left - b.left) + 'px, ' + Math.round(o.top - b.top) + 'px)';
      if (!ui.soundButtonProblems(root).length) bad.push('重ねても気づかない');
      else notes.push('重ねる');
      // 戻すときも transition を止めたまま transform を外し、いったん測ってから元の style にする
      btn.style.transform = '';
      btn.getBoundingClientRect();
      if (was === null) btn.removeAttribute('style');
      else btn.setAttribute('style', was);
    }
    var after = ui.soundButtonProblems(root);
    if (after.length) bad.push('元に戻らない: ' + after[0]);
    return listResult(bad, notes.join('・') + ' に気づく');
  }

  ui.registerSelfTest('音のボタンを外すか重ねると気づく（M13）', breakCheck, { screen: 'title' });
  ui.registerSelfTest('音のボタンを外すか重ねると気づく（M13、プレイ）', function (ctx) {
    if (ui.params.preset) return { ok: true, detail: '見本では回さない' };
    return breakCheck(ctx);
  }, { screen: 'play' });

  // ある画面で切り替えると、別の画面のボタンも同じ設定になる（確認用の URL なので保存はしない）
  ui.registerSelfTest(
    '音の設定が画面をまたいで同じ（M13）',
    function (ctx) {
      if (ui.params.preset) return { ok: true, detail: '見本では回さない' };
      var bad = [];
      var was = ui.sound.muted();
      var saved = ui.currentContext();
      var pressed = function () {
        var b = document.getElementById('app').querySelector(SOUND_SELECTOR);
        return b ? b.getAttribute('aria-pressed') : null;
      };
      try {
        ui.show('howto');
        var b1 = document.getElementById('app').querySelector(SOUND_SELECTOR);
        if (!b1) bad.push('遊び方に音のボタンがない');
        else b1.click();
        if (ui.sound.muted() === was) bad.push('遊び方で切り替わらない');
        ui.show('mode');
        if (pressed() !== String(was)) bad.push('モード選びのボタンが ' + pressed());
        ui.show('title');
        if (pressed() !== String(was)) bad.push('タイトルのボタンが ' + pressed());
        var b2 = document.getElementById('app').querySelector(SOUND_SELECTOR);
        if (b2) b2.click();
        if (ui.sound.muted() !== was) bad.push('タイトルで戻らない');
        ui.show('howto');
        if (pressed() !== String(!was)) bad.push('戻したあとの遊び方のボタンが ' + pressed());
      } catch (e) {
        bad.push('例外: ' + ((e && e.message) || e));
      } finally {
        ui.sound.setMuted(was, null);
        ui.show(ctx.screen || 'title', saved || undefined);
      }
      return listResult(bad, '遊び方で切り替え→モード選び・タイトルも同じ、タイトルで戻す→遊び方も同じ');
    },
    { screen: 'title' },
  );

  // ---- 音の土台の復帰 ----

  // 作りものの AudioContext。made に作った土台を溜める。behave(c) で resume の振る舞いを変える：
  //   'ok'（既定）：'closed' 以外なら 'running' にして解決、'closed' なら失敗（本物と同じ）
  //   'refuse'：失敗する（'interrupted' のまま）、'hang'：答えない、'throw'：その場で例外、
//   'async'：少しあと（setTimeout 0）で 'running' にして解決（T-1305）
  function fakeAudio(made, count) {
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
    return function FakeAudioContext() {
      var self = this;
      self.state = 'running';
      self.behave = 'ok';
      self.resumes = 0;
      self.suspends = 0;
      self.currentTime = 0;
      self.sampleRate = 800;
      self.destination = node();
      self.resume = function () {
        self.resumes++;
        if (self.behave === 'throw') throw new Error('resume');
        if (self.behave === 'hang') return new Promise(function () {});
        if (self.behave === 'async') {
          // 本物の iOS のように、少しあとで 'running' になる
          return new Promise(function (resolve) {
            setTimeout(function () {
              if (self.state !== 'closed') self.state = 'running';
              resolve();
            }, 0);
          });
        }
        if (self.behave === 'refuse' || self.state === 'closed') return Promise.reject(new Error('InvalidStateError'));
        self.state = 'running';
        return Promise.resolve();
      };
      self.suspend = function () {
        self.suspends++;
        if (self.state !== 'closed') self.state = 'suspended';
        return Promise.resolve();
      };
      self.close = function () {
        self.state = 'closed';
        return Promise.resolve();
      };
      self.createGain = function () { return make({ gain: param() }); };
      self.createOscillator = function () { return make({ frequency: param() }); };
      self.createBiquadFilter = function () { return make({ frequency: param(), Q: {} }); };
      self.createBuffer = function (c, len) { return { getChannelData: function () { return new Float32Array(len); } }; };
      self.createBufferSource = function () { return make(); };
      made.push(self);
    };
  }

  function swap(list, obj, key, value) {
    var desc = Object.getOwnPropertyDescriptor(obj, key);
    Object.defineProperty(obj, key, { value: value, configurable: true, writable: true });
    list.push(function () {
      if (desc) Object.defineProperty(obj, key, desc);
      else delete obj[key];
    });
  }

  function later() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  // 本物の操作の形（isTrusted）。ui.sound.gesture は isTrusted が false のものを捨てる
  var TAP = { isTrusted: true, type: 'pointerdown' };

  ui.registerSelfTest(
    '音の土台の復帰（M13）',
    function () {
      var g = globalThis;
      var undo = [];
      var bad = [];
      var notes = [];
      var made = [];
      var count = { n: 0 };
      var wasMuted = ui.sound.muted();
      var mem = ui.memoryStorage();
      var current = function () { return made[made.length - 1]; };
      var state = function () { return ui.sound.status().state; };
      // 鳴る：土台が 'running' で、play が true を返して部品を作る
      var sounds = function () {
        var n = count.n;
        return state() === 'running' && ui.sound.play('homeRun') === true && count.n > n;
      };
      var setVisibility = function (v) {
        swap(undo, document, 'visibilityState', v);
        ui.sound.visibility();
      };
      // from の状態にしてから次の操作で鳴るか。made の数（作り直したか）も返す
      function recover(label, from, behave) {
        var c = current();
        c.state = from;
        c.behave = behave || 'ok';
        var before = made.length;
        if (sounds()) bad.push(label + '：操作の前から鳴る扱い');
        ui.sound.gesture(TAP);
        return later().then(function () {
          // 失敗の答えで手放したら、もう1回の操作で作り直す（resume の失敗はあとから分かる）
          if (state() !== 'running') ui.sound.gesture(TAP);
          return later();
        }).then(function () {
          if (!sounds()) bad.push(label + '：次の操作で鳴らない（' + state() + '）');
          else notes.push(label + (made.length > before ? '→作り直し' : '→再開'));
        });
      }

      ui.sound.reset();
      ui.sound.setMuted(false, null);
      swap(undo, g, 'AudioContext', fakeAudio(made, count));
      swap(undo, g, 'webkitAudioContext', undefined);

      var chain = Promise.resolve().then(function () {
        // 操作の前は作らない。プログラムの操作では作らない
        ui.sound.gesture({ isTrusted: false, type: 'click' });
        if (made.length) bad.push('プログラムの操作で土台を作った');
        ui.sound.gesture(TAP);
        if (made.length !== 1 || !sounds()) bad.push('最初の操作で鳴らない');
        // T-1305（PO の追加）：'running' でないあいだは鳴らさず、音を積まない（部品を作らない）で false。戻れば鳴る
        ['suspended', 'interrupted', 'closed'].forEach(function (st) {
          var c0 = current();
          var n0 = count.n;
          c0.state = st;
          if (ui.sound.play('homeRun') !== false || count.n !== n0) bad.push("'" + st + "' のあいだに鳴らした（音を積んだ）");
          c0.state = 'running';
        });
        if (!sounds()) bad.push("'running' に戻っても鳴らない");
        else notes.push("'running' でないあいだは積まない");
        // プログラムの操作では再開しない
        current().state = 'interrupted';
        ui.sound.gesture({ isTrusted: false, type: 'click' });
        if (current().resumes) bad.push('プログラムの操作で再開した');
      })
        .then(function () { return recover("'interrupted'", 'interrupted'); })
        .then(function () { return recover("'suspended'", 'suspended'); })
        .then(function () { return recover("'closed'", 'closed'); })
        .then(function () { return recover('resume の失敗', 'interrupted', 'refuse'); })
        .then(function () { return recover('resume の例外', 'interrupted', 'throw'); })
        .then(function () {
          // 再開を頼んだのに答えがないまま（iOS の中断が続く）：すぐの操作では作り直さず、時間がたってからの操作で作り直す
          var c = current();
          c.state = 'interrupted';
          c.behave = 'hang';
          var before = made.length;
          ui.sound.gesture(TAP);
          ui.sound.gesture({ isTrusted: true, type: 'touchend' });
          if (made.length !== before) bad.push('同じタップの続きで作り直した');
          // 再開を頼んだ操作から RESUME_PLAY_MS たったら（操作のないあいだ）、答え待ちの土台に音を積まない
          var t = Date.now();
          var n1 = count.n;
          swap(undo, Date, 'now', function () { return t + ui.sound.RESUME_PLAY_MS; });
          if (ui.sound.play('homeRun') !== false || count.n !== n1) bad.push('再開の答えを待つあいだ（操作のあと）に音を積んだ');
          undo.pop()();
          swap(undo, Date, 'now', function () { return t + 60000; });
          ui.sound.gesture(TAP);
          undo.pop()();
          if (made.length === before || !sounds()) bad.push('止まったままの再開から戻らない（' + state() + '）');
          else notes.push('止まったまま→作り直し');
        })
        .then(function () {
          // 画面を離れると suspend、戻ると印。次の操作で印を消して鳴る
          var c = current();
          var s0 = c.suspends;
          setVisibility('hidden');
          if (c.suspends !== s0 + 1 || state() !== 'suspended') bad.push('離れても止めない（' + state() + '）');
          // 離れているあいだの音（演出の続きなど）は積まない（戻ったときにまとめて鳴らさない）
          var n2 = count.n;
          if (ui.sound.play('homeRun') !== false || ui.sound.play('toggle') !== false || count.n !== n2) bad.push('離れているあいだに音を積んだ');
          if (ui.sound.status().wake) bad.push('離れたときに印を立てた');
          c.state = 'interrupted';
          setVisibility('visible');
          if (!ui.sound.status().wake) bad.push('戻っても印が立たない');
          ui.sound.gesture(TAP);
          return later().then(function () {
            if (ui.sound.status().wake) bad.push('操作のあとも印が残る');
            if (!sounds()) bad.push('離れて戻ったあとの操作で鳴らない（' + state() + '）');
            else notes.push('離れて戻る→再開');
          });
        })
        .then(function () {
          // T-1305（PO の決定）：resume が非同期で終わる土台。戻ったあとの最初の操作の中の音は、まだ 'running' でなくても
          // 組まれて（true・部品を作る）再開のあとに鳴る。操作のないあいだ（離れている・戻って操作の前・操作から
          // RESUME_PLAY_MS あと）と 'closed' の音は積まない
          var c = current();
          c.behave = 'async';
          setVisibility('hidden');
          var n0 = count.n;
          if (ui.sound.play('homeRun') !== false || count.n !== n0) bad.push('非同期：離れているあいだに音を積んだ');
          setVisibility('visible');
          if (ui.sound.play('homeRun') !== false || count.n !== n0) bad.push('非同期：戻って操作の前に音を積んだ');
          ui.sound.gesture(TAP);
          if (state() === 'running') bad.push('非同期：作りものの resume がその場で終わった');
          var n1 = count.n;
          if (ui.sound.play('homeRun') !== true || count.n === n1) bad.push('非同期：戻った最初の操作の中の音を組まない（' + state() + '）');
          // 同じ操作の流れでも 'closed' には組まない
          var keep = c.state;
          c.state = 'closed';
          var n2 = count.n;
          if (ui.sound.play('homeRun') !== false || count.n !== n2) bad.push("非同期：'closed' に音を組んだ");
          c.state = keep;
          var t = Date.now();
          swap(undo, Date, 'now', function () { return t + ui.sound.RESUME_PLAY_MS; });
          var n3 = count.n;
          if (ui.sound.play('homeRun') !== false || count.n !== n3) bad.push('非同期：操作から ' + ui.sound.RESUME_PLAY_MS + 'ms あとに答え待ちの土台へ音を積んだ');
          undo.pop()();
          return later().then(function () {
            if (state() !== 'running' || !sounds()) bad.push('非同期：再開のあと鳴らない（' + state() + '）');
            else notes.push('非同期の再開→最初の操作の音を組む');
            c.behave = 'ok';
          });
        })
        .then(function () {
          // 音を消しているとき：戻っても印を立てず、操作でも土台に触れず、鳴らない
          ui.sound.setMuted(true, mem);
          var c = current();
          var r0 = c.resumes;
          var before = made.length;
          setVisibility('hidden');
          c.state = 'interrupted';
          setVisibility('visible');
          if (ui.sound.status().wake) bad.push('音を消しているのに印が立つ');
          ui.sound.gesture(TAP);
          c.state = 'closed';
          ui.sound.gesture(TAP);
          if (c.resumes !== r0 || made.length !== before) bad.push('音を消しているのに再開・作り直しをした');
          if (ui.sound.play('homeRun')) bad.push('音を消しているのに鳴る');
          else notes.push('消している間は鳴らない');
          // 戻すと（操作の中なら）作り直して鳴る
          ui.sound.setMuted(false, mem);
          ui.sound.gesture(TAP);
          return later().then(function () {
            if (!sounds()) bad.push('音を戻したあとの操作で鳴らない（' + state() + '）');
          });
        })
        .catch(function (e) {
          bad.push('例外: ' + ((e && e.message) || e));
        })
        .then(function () {
          undo.reverse().forEach(function (f) { f(); });
          ui.sound.reset();
          ui.sound.setMuted(wasMuted, null);
          return listResult(bad, notes.join('、') + '（作った土台 ' + made.length + '）');
        });
      return chain;
    },
    { screen: 'title' },
  );

  // ---- W1：チームメイト選択の並び・絞り込み・おすすめ ----

  function cardShown(c) {
    return !c.hidden && getComputedStyle(c).display !== 'none';
  }

  ui.registerSelfTest(
    'チームメイトの並び・絞り込み・おすすめ（M13、W1）',
    function (ctx) {
      var root = ctx.root;
      var state = ui.game.state;
      if (!state || state.phase !== 'teammates') return '局面が teammates ではありません';
      var q = function (sel) { return root.querySelector(sel); };
      var me = state.player;
      var max = state.pending.max;
      var T = Dopa.config.teammates;
      var saved = ui.currentContext();
      var players = (saved && saved.players) || [];
      var rec = q('[data-action="recommend"]');
      var bad = [];
      var notes = [];
      if (!players.length) {
        if (rec) bad.push('名鑑が0人なのに「おすすめで選ぶ」がある');
        if (q('[data-filter]')) bad.push('名鑑が0人なのに絞り込みのボタンがある');
        return listResult(bad, '名鑑が0人（おすすめ・絞り込みのボタンなし）');
      }
      var byId = {};
      players.forEach(function (p) { byId[p.id] = p; });
      var cards = Array.prototype.slice.call(root.querySelectorAll('[data-player]'));
      var idOf = function (c) { return c.getAttribute('data-player'); };
      var json = JSON.stringify;
      // (a) 並び
      var want = Dopa.view.sortTeammates(me, players).map(function (p) { return p.id; });
      if (json(cards.map(idOf)) !== json(want)) bad.push('札の並びが sortTeammates と違う');
      else notes.push('並び ' + cards.length + '枚');
      var filters = Dopa.view.teammateFilters();
      var buttons = filters.map(function (f) { return q('[data-filter="' + f.id + '"]'); });
      var shownButtons = Array.prototype.slice.call(root.querySelectorAll('[data-filter]'));
      if (json(shownButtons.map(function (b) { return b.getAttribute('data-filter'); })) !== json(filters.map(function (f) { return f.id; }))) {
        bad.push('絞り込みのボタンが teammateFilters の並びでない');
      }
      // 開いたときの区分（見本は ctx.filter、ふつうは先頭のすべて）
      var first = filters.length ? filters[0].id : null;
      filters.forEach(function (f) { if (saved && f.id === saved.filter) first = f.id; });
      var pressed = shownButtons.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; });
      if (pressed.length !== 1 || pressed[0].getAttribute('data-filter') !== first) bad.push('開いたときに押されている区分が ' + pressed.length + '個（' + first + ' のはず）');
      var min = tapMin();
      shownButtons.concat(rec ? [rec] : []).forEach(function (b) {
        var r = b.getBoundingClientRect();
        if (r.height + EPSILON_PX < min || r.width + EPSILON_PX < min) bad.push(describe(b) + ' が ' + Math.round(r.width) + '×' + Math.round(r.height));
        if (b.scrollWidth > b.clientWidth + EPSILON_PX) bad.push(describe(b) + ' の文字がはみ出す');
      });
      if (!rec) bad.push('「おすすめで選ぶ」がない');
      else if (rec.textContent.indexOf(T.recommendLabel) < 0) bad.push('おすすめのボタンの文字 ' + rec.textContent);
      var slotNames = function () {
        return Array.prototype.map.call(root.querySelectorAll('[data-slot]'), function (s) {
          var n = s.querySelector('.slot__name');
          return n ? n.textContent : '';
        });
      };
      var snap = function () { return json([slotNames(), q('.bonus__value').textContent]); };
      var pickedIds = function () { return cards.filter(function (c) { return c.hasAttribute('data-picked'); }).map(idOf); };
      var totalOf = function (ids) { return Dopa.view.bonusText(Dopa.engine.teammateBonusTotalFor(me, ids.map(function (id) { return byId[id]; }))); };
      try {
        if (rec && buttons.every(Boolean)) {
          // (c) おすすめ：いまの選択を置き換える（先に別の札を1枚選んでおく）
          var r = Dopa.engine.recommendTeammates(me, players, max);
          var other = cards.filter(function (c) { return r.ids.indexOf(idOf(c)) < 0 && !c.hasAttribute('data-picked'); })[0];
          if (other && pickedIds().length < max) other.click();
          rec.click();
          var got = pickedIds();
          if (json(got) !== json(r.ids)) bad.push('おすすめの枠 ' + json(got) + '（エンジンは ' + json(r.ids) + '）');
          if (json(slotNames()) !== json(r.ids.map(function (id) { return byId[id].name; }).concat(new Array(max - r.ids.length).fill('')))) bad.push('おすすめの枠の並びが ids と違う');
          var total = q('.bonus__value').textContent;
          if (total !== Dopa.view.bonusText(r.total) || total !== totalOf(r.ids)) bad.push('おすすめの合計 ' + total + '（エンジンは ' + Dopa.view.bonusText(r.total) + '）');
          else notes.push('おすすめ ' + r.ids.length + '人 ' + total);
          // (b) 絞り込み：見える札だけが変わり、枠と合計は変わらない
          var before = snap();
          var zero = [];
          filters.forEach(function (f, i) {
            buttons[i].click();
            var on = shownButtons.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; });
            if (on.length !== 1 || on[0] !== buttons[i]) bad.push(f.id + ' を押したあと押されている区分が ' + on.length + '個');
            var expect = cards.filter(function (c) { return Dopa.view.teammateFilterMatch(me, byId[idOf(c)], f.id); }).map(idOf);
            var seen = cards.filter(cardShown).map(idOf);
            if (json(seen) !== json(expect)) bad.push(f.id + ' で見える札 ' + seen.length + '枚（' + expect.length + '枚のはず）');
            cards.forEach(function (c) { if (c.hidden && getComputedStyle(c).display !== 'none') bad.push(f.id + ' で隠した札が見えている'); });
            if (snap() !== before) bad.push(f.id + ' で枠か合計が変わった');
            var empty = q('[data-filter-empty]');
            var emptyShown = !!empty && isVisible(empty);
            if (!expect.length) {
              zero.push(f.label);
              if (!emptyShown || empty.textContent !== T.filterEmpty) bad.push(f.id + ' が0人なのに「' + T.filterEmpty + '」が出ない');
            } else if (emptyShown) bad.push(f.id + ' に札があるのに0人の文が出る');
          });
          notes.push('絞り込み ' + filters.length + '区分で枠と合計そのまま' + (zero.length ? '（0人の文：' + zero.join('・') + '）' : ''));
          buttons[0].click();
          // そのあと外せて、選び直せる
          if (r.ids.length) {
            var firstPicked = cards.filter(function (c) { return c.hasAttribute('data-picked'); })[0];
            firstPicked.click();
            var left = pickedIds();
            if (left.length !== r.ids.length - 1 || left.indexOf(idOf(firstPicked)) >= 0) bad.push('おすすめのあと札を押しても外れない');
            if (q('.bonus__value').textContent !== totalOf(left)) bad.push('外したあとの合計がエンジンと違う');
            firstPicked.click();
            if (pickedIds().indexOf(idOf(firstPicked)) < 0) bad.push('外した札を選び直せない');
            q('[data-slot="0"]').click();
            if (pickedIds().length !== r.ids.length - 1) bad.push('おすすめのあと上の枠を押しても外れない');
            notes.push('外して選び直せる');
          }
        }
      } catch (e) {
        bad.push('例外: ' + ((e && e.message) || e));
      } finally {
        ui.show('teammates', saved || undefined);
      }
      return listResult(bad, notes.join('、'));
    },
    { screen: 'teammates' },
  );

  // ---- W3 1画面に収める（T-1308。D-125、docs/api.md 13節 M13） ----
  // 画面の根（section.screen）に data-one-screen の付いた画面（結果カード・進学先・選手作成の抽選の結果・名鑑の詳しい表示）で、
  // PO の決定（T-1308 の結果カードの残り。案 (a)）：結果カードは中身が多いので、全部が1画面に収まることは高さ 844px 以上で
  // 確かめ、それより低い画面ではカードの中（スクロールの箱）のスクロールを認める。ただしどの高さでも、見出し・結果の段・
  // 下のボタンの列（ONE_SCREEN.mustSee）はスクロールなしで見えていること（画面と箱の中に切れずにある）。画面ごとの高さは
  // ONE_SCREEN.minHeightBy（なければ minHeight）。字と押すものの下限はどの高さでも調べる
  // (1) 見える高さがその画面の下限（既定 553px。iPhone SE の Safari でバーが出ている高さ）以上なら、画面の根と
  //     中のスクロールの箱（overflow-y が auto・scroll の要素。.scroll など）の scrollHeight が clientHeight + 1 以下。
  //     どの高さでも、スクロールの箱の外の要素が #app の枠から切れていない（ui.fitProblems。低い画面では箱の中で見せる）
  // (2) 見えている押すもの（ボタン・押せる札など）の高さが --tap-min（44px）以上
  // (3) 見えている文字はすべて noteMin（11px）以上。[data-note]（小さな注）の中にない文字は bodyMin（14px）以上
  // 対象でない画面では空の配列。値は見た目の決まりなので UI に置く（ゲームの数値ではない）
  // M16（T-1608。PO の判断 2026-12-19）：名鑑の詳しい表示（roster。一覧は data-one-screen がないので対象外）も結果カードと同じ
  // D-130 の扱い。全部が収まるのは高さ 844px 以上で確かめ、それより低い画面ではカードの中のスクロールを認める。見出し・結果の段・
  // 下のボタンの列はどの高さでもスクロールなしで見える（経歴の長い選手で見本しだいで落ちないように。D-191 の〔E〕）
  // M14 の X2（D-154 (1)）：「名鑑がいっぱいです」（rosterFull）は名鑑の一覧（listBy の箱）の中だけスクロールしてよい
  // （チームメイト選択と同じ扱い）。ほかの箱と画面の根はあふれず、見出し・今回の選手のカード・下の列はどの高さでも見える
  var ONE_SCREEN = (ui.ONE_SCREEN = {
    minHeight: 553,
    minHeightBy: { result: 844, roster: 844 },
    mustSee: { result: ['.head', '.rcard__outcome', '.foot'], roster: ['.head', '.rcard__outcome', '.foot'], rosterFull: ['.head', '.rfull__me', '.rfull__sorts', '.foot'] },
    listBy: { rosterFull: '.scroll:has(> .rfull__list)' },
    bodyMin: 14,
    noteMin: 11,
  });

  // いまの画面の名前（#app[data-screen]）
  function screenName() {
    var app = document.getElementById('app');
    return app ? app.getAttribute('data-screen') : null;
  }

  ui.oneScreenMinHeight = function () {
    var by = ONE_SCREEN.minHeightBy[screenName()];
    return typeof by === 'number' ? by : ONE_SCREEN.minHeight;
  };

  // node が画面の中と、それを囲むスクロールの箱の見えている所に切れずにあるか
  function seenWhole(node) {
    var r = node.getBoundingClientRect();
    var app = document.getElementById('app');
    var frames = [{ top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }];
    if (app) frames.push(app.getBoundingClientRect());
    for (var p = node.parentElement; p && p !== app; p = p.parentElement) {
      if (SCROLLY.test(getComputedStyle(p).overflowY)) frames.push(p.getBoundingClientRect());
    }
    return frames.every(function (f) {
      return r.top >= f.top - EPSILON_PX && r.bottom <= f.bottom + EPSILON_PX && r.left >= f.left - EPSILON_PX && r.right <= f.right + EPSILON_PX;
    });
  }
  var SCROLLY = /^(auto|scroll)$/;

  function oneScreenRoot(root) {
    if (!root) return null;
    if (root.matches && root.matches('section.screen[data-one-screen]')) return root;
    return root.querySelector('section.screen[data-one-screen]');
  }

  ui.oneScreenProblems = function (root) {
    var bad = [];
    var screen = oneScreenRoot(root);
    if (!screen) return bad;
    var vh = window.innerHeight;
    var minH = ui.oneScreenMinHeight();
    // (1) スクロールの箱
    if (vh >= minH) {
      var boxes = [screen];
      Array.prototype.forEach.call(screen.querySelectorAll('*'), function (n) {
        if (SCROLLY.test(getComputedStyle(n).overflowY)) boxes.push(n);
      });
      var listSel = ONE_SCREEN.listBy[screenName()];
      boxes.forEach(function (b) {
        if (!isVisible(b) || (listSel && b.matches(listSel))) return;
        var over = b.scrollHeight - b.clientHeight;
        if (over > EPSILON_PX) bad.push(describe(b).split(' ')[0] + ' の中身が ' + over + 'px あふれる（見える高さ ' + vh + 'px）');
      });
    }
    // どの高さでもスクロールなしで見えているべきもの（結果カードの見出し・結果の段・下のボタンの列）
    (ONE_SCREEN.mustSee[screenName()] || []).forEach(function (sel) {
      var n = screen.querySelector(sel);
      if (!n || !isVisible(n)) bad.push(sel + ' がない');
      else if (!seenWhole(n)) bad.push(sel + ' がスクロールなしでは見えない（' + Math.round(n.getBoundingClientRect().top) + '〜' + Math.round(n.getBoundingClientRect().bottom) + '、見える高さ ' + vh + 'px）');
    });
    if (typeof ui.fitProblems === 'function') {
      ui.fitProblems(root && root.id === 'app' ? root : document.getElementById('app')).forEach(function (t) { bad.push('切れている: ' + t); });
    }
    // (2) 押すもの
    var min = tapMin();
    Array.prototype.forEach.call(screen.querySelectorAll(PRESS_SELECTOR), function (n) {
      if (!isVisible(n)) return;
      var h = n.getBoundingClientRect().height;
      if (h + 0.5 < min) bad.push('押すもの ' + describe(n) + ' の高さ ' + Math.round(h * 10) / 10 + 'px（' + min + 'px 未満）');
    });
    // (3) 文字の大きさ
    var walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    var text;
    var seen = [];
    while ((text = walker.nextNode())) {
      if (!text.nodeValue || !text.nodeValue.trim()) continue;
      var parent = text.parentElement;
      if (!parent || seen.indexOf(parent) >= 0 || parent.closest('svg') || !isVisible(parent)) continue;
      seen.push(parent);
      var fs = parseFloat(getComputedStyle(parent).fontSize);
      var note = !!parent.closest('[data-note]');
      var low = note ? ONE_SCREEN.noteMin : ONE_SCREEN.bodyMin;
      if (fs + 0.01 < low) bad.push((note ? '注' : '本文') + 'の文字 ' + describe(parent) + ' が ' + Math.round(fs * 10) / 10 + 'px（' + low + 'px 未満）');
    }
    return bad;
  };

  function oneScreenSummary(screen) {
    var notes = screen.querySelectorAll('[data-note]').length;
    var press = 0;
    Array.prototype.forEach.call(screen.querySelectorAll(PRESS_SELECTOR), function (n) { if (isVisible(n)) press++; });
    var minH = ui.oneScreenMinHeight();
    var must = ONE_SCREEN.mustSee[screenName()];
    return '見える高さ ' + window.innerHeight + 'px' + (window.innerHeight >= minH ? '（箱からあふれない）' : '（' + minH + 'px 未満なので箱の中で見せる' + (must ? '。' + must.join('・') + ' はスクロールなしで見える' : '') + '）') +
      '、押すもの ' + press + '個、注の要素 ' + notes + '個';
  }

  ui.registerSelfTest('1画面に収める（M13）', function (ctx) {
    var screen = oneScreenRoot(ctx.root);
    if (!screen) return { ok: true, detail: '対象でない画面' };
    return listResult(ui.oneScreenProblems(ctx.root), oneScreenSummary(screen));
  });

  // わざと壊すと気づく（結果カード）：カードを高くする・本文の字を小さくする・注の字を下限より小さくする・ボタンを低くする。
  // 終わったら元に戻す（壊したあとに問題が残らないことも確かめる）
  ui.registerSelfTest('1画面に収める：壊すと気づく（M13）', function (ctx) {
    var root = ctx.root;
    var screen = oneScreenRoot(root);
    if (!screen) return { ok: true, detail: '対象でない画面' };
    var before = ui.oneScreenProblems(root);
    if (before.length) return { ok: true, detail: '壊す前から問題があるので回さない（「1画面に収める（M13）」が不合格）' };
    var bad = [];
    var notes = [];
    // 動きを減らす設定でも transition（1ms）がかかり、変えた直後に測ると元の値が読めるので、壊す間と戻す間は transition を止める
    function tryBreak(name, node, apply, want) {
      if (!node) return;
      var was = node.getAttribute('style');
      node.style.transition = 'none';
      apply(node);
      var got = ui.oneScreenProblems(root);
      if (!got.some(function (t) { return t.indexOf(want) >= 0; })) bad.push(name + 'に気づかない');
      else notes.push(name);
      node.setAttribute('style', (was || '') + ';transition:none');
      node.getBoundingClientRect();
      if (was === null) node.removeAttribute('style');
      else node.setAttribute('style', was);
    }
    var card = screen.querySelector('.rcard');
    if (window.innerHeight >= ui.oneScreenMinHeight()) {
      tryBreak('カードを高くする', card, function (n) { n.style.paddingBottom = window.innerHeight + 'px'; }, 'あふれる');
    }
    // 結果の段をカードの下へ押し下げる（低い画面でも、結果の段は見えていなければならない）
    tryBreak('結果の段を押し下げる', screen.querySelector('.rcard__outcome'), function (n) { n.style.marginTop = window.innerHeight + 'px'; }, '.rcard__outcome がスクロールなしでは見えない');
    tryBreak('本文を12pxにする', screen.querySelector('.career__school'), function (n) { n.style.fontSize = '12px'; }, '本文の文字');
    tryBreak('注を10pxにする', screen.querySelector('.career__reg, .career__type'), function (n) { n.style.fontSize = '10px'; }, '注の文字');
    tryBreak('ボタンを30pxにする', screen.querySelector('.foot .btn'), function (n) {
      n.style.minHeight = '0';
      n.style.height = '30px';
      n.style.padding = '0';
    }, '押すもの');
    var after = ui.oneScreenProblems(root);
    if (after.length) bad.push('元に戻らない: ' + after[0]);
    return listResult(bad, notes.join('・') + ' に気づく');
  }, { screen: 'result' });

  // T-1319（D-139）：大会の画面の本体（[data-fit-body]）の中身が下のボタンに重なったら、ui.fitProblems が気づく。
  // 本体の高さを中身より 20px 低くして（#app の枠の中のまま）、重なりを数えるかを見る。終わったら元に戻す
  ui.registerSelfTest('大会の画面：中身がボタンに重なると気づく（T-1319）', function (ctx) {
    var root = ctx.root;
    var body = root && root.querySelector('.tour[data-done] [data-fit-body]');
    if (!body) return { ok: true, detail: '大会の結果の画面でない' };
    if (ui.fitProblems(root).length) return { ok: true, detail: '壊す前から問題があるので回さない（「縦に1画面に収まる」が不合格）' };
    var was = body.getAttribute('style');
    var need = 0;
    Array.prototype.forEach.call(body.children, function (c) { need = Math.max(need, c.getBoundingClientRect().bottom); });
    body.style.transition = 'none';
    body.style.flex = '0 0 auto';
    body.style.height = Math.max(0, need - body.getBoundingClientRect().top - 20) + 'px';
    var got = ui.fitProblems(root);
    if (was === null) body.removeAttribute('style');
    else body.setAttribute('style', was);
    var after = ui.fitProblems(root);
    var bad = [];
    if (!got.some(function (t) { return t.indexOf('下のボタンに重なる') >= 0; })) bad.push('本体の下へのはみ出しに気づかない');
    if (after.length) bad.push('元に戻らない: ' + after[0]);
    return listResult(bad, '本体を 20px 低くすると「' + (got[0] || '') + '」');
  }, { screen: 'tournament' });
})();
