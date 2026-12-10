// プレイ画面の自己テスト（screens/play.js から移した。T-1312：本番の1枚に入れないため）
// ---- 自己テスト（?screen=play&selftest） ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  function fmtGain(v) {
    return '+' + Math.round(v * 10) / 10;
  }

  // 超特大以上で得た（逃した）才を能力ごとに。{ stat: true(得た) / false(逃した) }
  function talentByStat(events) {
    var out = {};
    (events || []).forEach(function (ev) {
      if (!ev || ev.source !== 'homeRun') return;
      var id = ev.type === 'abilityGained' ? ev.ability && ev.ability.id : ev.type === 'abilityMissed' ? ev.abilityId : null;
      if (id && id.indexOf('talent:') === 0) out[id.slice('talent:'.length)] = ev.type === 'abilityGained';
    });
    return out;
  }

  // リールの並び（M4 の演出が頼る）：[data-reel] の番号が DOM の順で 0,1,2…、その番号の能力が config の能力の並びどおり
  ui.registerSelfTest(
    'プレイのリールの並びが config の能力の順',
    function (ctx) {
      var state = ui.currentContext().state;
      var keys = Dopa.config.player.stats[state.player.kind];
      var nodes = ctx.root.querySelectorAll('.reels > .reel');
      var bad = [];
      if (nodes.length !== keys.length) bad.push('リールが ' + nodes.length + ' 本');
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (n.getAttribute('data-reel') !== String(i)) bad.push(i + '本目の data-reel=' + n.getAttribute('data-reel'));
        if (n.getAttribute('data-stat') !== keys[i]) bad.push(i + '本目が ' + n.getAttribute('data-stat') + '（' + keys[i] + ' のはず）');
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : keys.join(',') + ' の順' };
    },
    { screen: 'play' },
  );

  // 描いたものがエンジンの state と spin イベントの値どおりか
  ui.registerSelfTest(
    'プレイの表示がイベントどおり',
    function (ctx) {
      var root = ctx.root;
      var c = ui.currentContext();
      var state = c.state;
      var bad = [];
      var keys = Dopa.config.player.stats[state.player.kind];
      var reels = root.querySelectorAll('.reel[data-reel]');
      if (reels.length !== keys.length) bad.push('リールが ' + reels.length + ' 本（' + keys.length + ' 本のはず）');
      if (state.phase === 'spin' && state.pending && state.pending.reels !== keys.length) bad.push('pending.reels と能力の数が違う');
      // 答えは画面の関数（shownEvents）を使わず、events から直接決める。
      // 年の始めの画面から来たとき（ctx.fresh なし）は、最後の yearStarted より前のスピンを出さない
      var events = c.events || [];
      var lastYear = -1;
      events.forEach(function (e, k) { if (e && e.type === 'yearStarted') lastYear = k; });
      var from = !c.fresh && lastYear >= 0 ? lastYear + 1 : 0;
      var shown = events.slice(from);
      var spin = null;
      for (var k = 0; k < shown.length && !spin; k++) if (shown[k] && shown[k].type === 'spin') spin = shown[k];
      // 帯の学年と立場（M9 の U10・U11）：スピンの結果を見せている間は spin イベントの年（stage・year・role）、
      // そうでなければ state。学年は短い形（gradeShortLabel）
      var useSpin = !!(spin && typeof spin.stage === 'string' && typeof spin.year === 'number');
      var ys = useSpin ? spin.stage : state.career.stage;
      var yy = useSpin ? spin.year : state.career.year;
      var grade = Dopa.view.gradeShortLabel(ys, yy);
      var g = root.querySelector('.phud__grade');
      if (!g || g.textContent !== grade) bad.push('学年 ' + (g && g.textContent) + '（' + grade + ' のはず）');
      // 立場（M9、D-074）：[data-role] は立場、文字は roleLabel、[data-regular] は role === 'regular' のとき '1'
      var reg = root.querySelector('.phud__regular');
      var role = useSpin && typeof spin.role === 'string' ? spin.role : state.career.role;
      if (!reg || reg.getAttribute('data-role') !== role || reg.textContent !== Dopa.view.roleLabel(role) || reg.getAttribute('data-regular') !== (role === 'regular' ? '1' : '0')) {
        bad.push('立場の表示 ' + (reg ? reg.getAttribute('data-role') + '「' + reg.textContent + '」' : 'なし') + '（' + (useSpin ? 'spin' : 'state') + ' は ' + role + '）');
      }
      // M12（Z1）：ゾーンと無名校の年の札・台の光（[data-zone-years]・[data-luck]）。スピンの直後で演出の途中
      // （回っている・煽りの間・結果より前の時刻で止めた見本）だけスピンした年の値（spin.zoneYears・multInfo.poorLuck）、
      // それ以外（結果を出した・止まりきった・スピンのない描画）は state（次の年）の値。札の文字は W5 の「ドパゾーン N年目」
      var sec = root.querySelector('.play');
      var frozenName = sec && sec.getAttribute('data-fx-frozen');
      var hudSpin = !!(sec && sec.getAttribute('data-zone-hud') === 'spin');
      var midFx = !!(c.fresh && spin && typeof spin.zoneYears === 'number' && sec && (sec.getAttribute('data-fx') === 'spin' || sec.hasAttribute('data-zone-wait') || (frozenName && frozenName !== 'zone')));
      if (hudSpin !== midFx) bad.push(midFx ? '演出の途中なのに札が次の年の値' : '止まりきったあとも札がスピンした年の値');
      var zy = midFx ? spin.zoneYears : state.career.zoneYears;
      var lk = (midFx ? spin.multInfo && spin.multInfo.poorLuck : state.career.luck) || null;
      var zf = root.querySelector('[data-flag="zone"]');
      var zWant = zy > 0 ? 'ドパゾーン ' + zy + '年目' : null;
      var hudFrom = midFx ? 'スピンした年' : 'state';
      if ((zf ? zf.textContent : null) !== zWant) bad.push('ドパゾーンの札「' + (zf && zf.textContent) + '」（' + hudFrom + ' は「' + zWant + '」）');
      if (sec && sec.getAttribute('data-zone-years') !== (zy > 0 ? String(zy) : null)) bad.push('台の光 data-zone-years=' + sec.getAttribute('data-zone-years') + '（' + hudFrom + ' は ' + zy + '）');
      var lf = root.querySelector('[data-flag="luck"]');
      if (!!lf !== !!lk || (lf && !lf.classList.contains('flag--' + lk))) bad.push('貧乏校のその年の札（' + hudFrom + ' は ' + lk + '）');
      if (sec && sec.getAttribute('data-luck') !== lk) bad.push('data-luck=' + sec.getAttribute('data-luck') + '（' + hudFrom + ' は ' + lk + '）');
      var staleSpin = false;
      for (var s2 = 0; s2 < from; s2++) if (events[s2] && events[s2].type === 'spin') staleSpin = true;
      if (!spin && root.querySelector('.reel[data-outcome]')) {
        bad.push(staleSpin ? '前の年のスピンを出している（まだ回していないはず）' : 'スピンの出来事がないのに役を出している');
      }
      if (!spin && root.querySelector('.pstat__up, .reel__talent')) bad.push('回していないのに UP・才の印がある');
      var talents = talentByStat(shown);
      var marks = { up: 0, talent: 0, capped: 0, halved: 0, zero: 0 };
      if (spin) {
        spin.reels.forEach(function (r) {
          var node = root.querySelector('.reel[data-stat="' + r.stat + '"]');
          if (!node) return bad.push(r.stat + ' のリールがない');
          if (node.getAttribute('data-outcome') !== r.outcome) bad.push(r.stat + ' の役が ' + node.getAttribute('data-outcome'));
          var num = node.querySelector('.reel__num');
          if (!num || num.textContent !== fmtGain(r.gain)) bad.push(r.stat + ' の伸び ' + (num && num.textContent));
          if (!!node.querySelector('.reel__mark--halved') !== !!r.halved) bad.push(r.stat + ' の半減の印');
          if (!!node.querySelector('.reel__mark--capped') !== !!r.capped) bad.push(r.stat + ' の上限の印');
          if (!node.querySelector('.reel__icon svg')) bad.push(r.stat + ' の絵柄がない');
          // 見せた伸びが 0（0.05 未満を含む）ならゼロの色
          var zero = Math.round(r.gain * 10) / 10 === 0;
          if (!!node.querySelector('.reel__gain--zero') !== zero) bad.push(r.stat + ' のゼロの色（伸び ' + r.gain + '）');
          // 才の印：超特大以上でその能力の才を得た（逃した）ときだけ
          var t = node.querySelector('.reel__talent');
          if (!!t !== (r.stat in talents)) bad.push(r.stat + ' の才の印');
          else if (t && t.classList.contains('reel__talent--missed') === talents[r.stat]) bad.push(r.stat + ' の才の印（得た／逃した）');
          // UP の印：スピンの前と後でランクが変わった能力だけ
          var row = root.querySelector('.pstat[data-stat="' + r.stat + '"]');
          var up = Dopa.view.rank(r.before) !== Dopa.view.rank(r.after);
          if (row && !!row.querySelector('.pstat__up') !== up) bad.push(r.stat + ' の UP の印');
          if (up) marks.up++;
          if (t) marks.talent++;
          if (r.capped) marks.capped++;
          if (r.halved) marks.halved++;
          if (zero) marks.zero++;
        });
        if (root.querySelectorAll('.pstat__up').length !== marks.up) bad.push('UP の印の数が ' + root.querySelectorAll('.pstat__up').length);
        if (root.querySelectorAll('.reel__talent').length !== marks.talent) bad.push('才の印の数が ' + root.querySelectorAll('.reel__talent').length);
      }
      var stats = root.querySelectorAll('.pstat');
      if (stats.length !== keys.length) bad.push('能力一覧が ' + stats.length + ' 行');
      var kmhStage = ui.velocityStage(state, spin);
      keys.forEach(function (key) {
        var row = root.querySelector('.pstat[data-stat="' + key + '"]');
        if (!row) return;
        var v = state.player.stats[key];
        // 回っている間（見本で止めた絵）は、そのリールが止まるまで伸びる前の値（D-046、play-fx.js）
        if (spin && row.getAttribute('data-fx') === 'wait') {
          spin.reels.forEach(function (r) { if (r.stat === key) v = r.before; });
        }
        if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(v))) bad.push(key + ' の数値');
        if (row.querySelector('.rank').textContent !== Dopa.view.rank(v)) bad.push(key + ' のランク');
        // M11（V5）：球速の km/h は段階ごとの式（spin を見せている間はその年の段階。ui.velocityStage）
        if (key === ui.velocityStat() && row.querySelector('.pstat__kmh').textContent !== Dopa.view.velocityKmh(v, kmhStage) + 'km/h') {
          bad.push('球速の km/h（' + row.querySelector('.pstat__kmh').textContent + '／' + Dopa.view.velocityKmh(v, kmhStage) + 'km/h・' + kmhStage + '）');
        }
      });
      // 帯の総合（D-049）：回っている（溜めている）リールがあれば伸びる前の総合（spin の r.before）、全部止まったら state の総合
      var spinningNow = !!(spin && root.querySelector('.reel[data-reel][data-fx="spin"], .reel[data-reel][data-fx="hold"]'));
      var ovStats = {};
      Object.keys(state.player.stats).forEach(function (key) { ovStats[key] = state.player.stats[key]; });
      if (spinningNow) spin.reels.forEach(function (r) { ovStats[r.stat] = r.before; });
      var ov = Dopa.view.overall(ovStats);
      var ovBox = root.querySelector('.phud__overall');
      var ovGot = ovBox ? ovBox.querySelector('.rank').textContent + ' ' + ovBox.querySelector('.phud__overall-value').textContent : 'なし';
      var ovWant = Dopa.view.rank(ov) + ' ' + Dopa.view.statValue(ov);
      if (ovGot !== ovWant) bad.push('帯の総合 ' + ovGot + '（' + ovWant + ' のはず' + (spinningNow ? '、回っている間は伸びる前' : '') + '）');
      return {
        ok: bad.length === 0,
        detail: bad.length
          ? bad.slice(0, 5).join(' / ')
          : keys.length + '本のリール' +
            (spin
              ? '（役・伸び・半減・上限・ゼロ・才・UP が spin と一致。UP ' + marks.up + '・才 ' + marks.talent + '・上限 ' + marks.capped + '・半減 ' + marks.halved + '・ゼロ ' + marks.zero + '）'
              : staleSpin ? '（前の年のスピンは出さず、まだ回していない）' : '（まだ回していない）') +
            '、能力' + keys.length + '行、帯は ' + (useSpin ? 'spin の年' : 'state') + ' と一致（' + grade + '・立場 ' + role + '、総合 ' + ovWant + (spinningNow ? '、回っている間は伸びる前' : '') + '、ゾーンと運の札は ' + hudFrom + '）',
      };
    },
    { screen: 'play' },
  );

  // T-919（U6 で文字を大きくしたため）：リールの中身（能力名・絵柄・成績・伸び）がリールの枠で切れていない、
  // 帯・台・出来事・能力一覧・スピンのボタンが縦に重ならない（「縦に1画面に収まる」は #app の枠しか見ないので別に調べる）
  ui.registerSelfTest(
    'プレイの部品が切れず重ならない',
    function (ctx) {
      var root = ctx.root;
      var bad = [];
      var EPS = 1;
      Array.prototype.forEach.call(root.querySelectorAll('.reels > .reel[data-reel]'), function (reel) {
        var box = reel.getBoundingClientRect();
        var cs = getComputedStyle(reel);
        var top = box.top + (parseFloat(cs.borderTopWidth) || 0) - EPS;
        var bottom = box.bottom - (parseFloat(cs.borderBottomWidth) || 0) + EPS;
        var left = box.left - EPS;
        var right = box.right + EPS;
        Array.prototype.forEach.call(reel.children, function (n) {
          var ns = getComputedStyle(n);
          if (ns.position === 'absolute' || ns.display === 'none' || ns.visibility === 'hidden') return;
          var r = n.getBoundingClientRect();
          if (!(r.width > 0 && r.height > 0)) return;
          if (r.top < top || r.bottom > bottom || r.left < left || r.right > right) {
            bad.push(reel.getAttribute('data-stat') + ' の ' + String(n.className.baseVal !== undefined ? n.className.baseVal : n.className).split(' ')[0] + ' が切れる（' + Math.round(r.top - box.top) + '〜' + Math.round(r.bottom - box.top) + ' / 高さ ' + Math.round(box.height) + '）');
          }
        });
      });
      var order = ['.phud', '.play__machine', '.pnews', '.play__lower', '.play__spin'];
      var prev = null;
      order.forEach(function (sel) {
        var n = root.querySelector(sel);
        if (!n) return;
        var r = n.getBoundingClientRect();
        if (!(r.height > 0)) return;
        if (prev && r.top < prev.r.bottom - EPS) bad.push(sel + ' が ' + prev.sel + ' に重なる（' + Math.round(prev.r.bottom - r.top) + 'px）');
        prev = { sel: sel, r: r };
      });
      // 押しっぱなしの見本など、リールが回っている間の絵も同じ（回っている絵は .reel__roll など。止まる前の成績は出ない）
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : 'リールの中身は枠の中、帯・台・出来事・能力一覧・ボタンは縦に重ならない' };
    },
    { screen: 'play' },
  );

  // U3（D-082 (4)）：スピンはスピンのボタンの上で押したときだけ始まる。ボタンは touch-action: none で、44px 以上。
  // ボタンの外（帯・リール・能力一覧・画面の枠）は touch-action が none でなく、押してもスピンしない（ふつうにスクロールできる）
  ui.registerSelfTest(
    'スピンのボタン（touch-action: none はボタンだけ）',
    function (ctx) {
      var root = ctx.root;
      var bad = [];
      var btn = root.querySelector('[data-primary]');
      if (!btn || btn.tagName !== 'BUTTON' || !btn.classList.contains('play__spin')) return { ok: false, detail: '主ボタンが button.play__spin でない' };
      var ta = getComputedStyle(btn).touchAction;
      if (ta !== 'none') bad.push('スピンのボタンの touch-action が ' + ta);
      var r = btn.getBoundingClientRect();
      if (r.height < 44 || r.width < 44) bad.push('ボタンが ' + Math.round(r.width) + '×' + Math.round(r.height));
      if (r.bottom > window.innerHeight + 0.5 && !root.querySelector('[data-allow-scroll]')) bad.push('ボタンが画面の外（下端 ' + Math.round(r.bottom) + '）');
      ['.play__board', '.play__machine', '.play__lower', '.phud', '.play'].forEach(function (sel) {
        var n = root.querySelector(sel);
        if (n && getComputedStyle(n).touchAction === 'none') bad.push(sel + ' の touch-action が none');
      });
      if (getComputedStyle(root).touchAction === 'none') bad.push('#app の touch-action が none');
      // ボタンの外の点を押しても（click）スピンしない・次へ進まない
      var game = ui.game;
      var board = root.querySelector('.play__board');
      if (board && !ui.playFx.running()) {
        board.click();
        var reel = root.querySelector('.reel');
        if (reel) reel.click();
        if (ui.game !== game || ui.currentScreen() !== 'play') bad.push('ボタンの外を押して進んだ');
      }
      return {
        ok: bad.length === 0,
        detail: bad.length ? bad.slice(0, 5).join(' / ') : 'ボタン ' + Math.round(r.width) + '×' + Math.round(r.height) + '（touch-action: none、' + btn.getAttribute('data-action') + '）、ボタンの外は none でなく押しても進まない',
      };
    },
    { screen: 'play' },
  );
})();
