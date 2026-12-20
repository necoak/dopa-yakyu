// 自己テスト：バージョン・リールの成績・リーグ戦（M7、T-702。D-061〜D-065、docs/api.md 13節）。?selftest のときだけ動く。
// - 「リールに今年の成績が出る（野手・投手・捕手、球速の最速と最速更新、！と！！）」（プレイ画面）：
//   描いたリールの指標・成績・[data-grade] が Dopa.view.reelLine どおり、上の帯の目立つ当たりのタグが
//   「能力名 指標成績印」の形。さらに野手・捕手・投手の全能力×全役（球速は伸びたときと伸びなしのとき）を
//   同じ形のリールでこの画面の幅に描き、指標と成績が1行に収まってリールからはみ出さないこと、
//   捕手の肩力が捕手の指標、球速の指標が伸びで変わること、印が役の並びどおりであることを確かめる
// - 「リーグ戦の大会に全国・地方の文字がない（大学・社会人、いちばん上の段は最大の演出）」（大会画面）：
//   大学・社会人のリーグ戦の場面（ui.findScene）を描き、section[data-format="league"]、段の名前が段階ごと、
//   トーナメントの言葉がない、いちばん上の段は金色の帯と「段の名前！」、タップの早送りで ui.fx.celebrate('champion')
// - 「タイトルにバージョン」（タイトル）：[data-version] が Dopa.view.versionLabel() で、画面の中に見えている
// どれも終わったら ui.game・画面・ui.fx.celebrate を元に戻す。規則は持たない（答えは Dopa.view と config から引く）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var EPS = 1;

  function cfg() {
    return Dopa.config;
  }

  function outcomeIndex(id) {
    var list = cfg().slot.outcomes;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  // 球速の表示がいちばん大きくなる能力の値（段階ごとの式の中で、上限に届くのに必要な値の最大）。
  // M11（V5、T-1109）で段階ごとの式が config.player.velocity.byStage に移ったので、古いキー
  // （stats.velocityDisplay）は読まない。いちばん長い「○○km/h」の文字でリールの幅を測るために使う
  function velocityMaxAfter() {
    var rows = cfg().player.velocity.byStage;
    var max = 0;
    Object.keys(rows).forEach(function (k) {
      var r = rows[k];
      max = Math.max(max, (r.cap - r.base) / r.per);
    });
    return max;
  }

  function visible(n) {
    if (!n || !n.getClientRects().length) return false;
    var cs = getComputedStyle(n);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  // 1行に収まっているか（行の高さの1.5倍以下）と、横にはみ出していないか（box の中）
  function fitLine(n, box) {
    var cs = getComputedStyle(n);
    var fs = parseFloat(cs.fontSize) || 16;
    var lh = parseFloat(cs.lineHeight);
    if (!isFinite(lh)) lh = fs * 1.25;
    var r = n.getBoundingClientRect();
    if (r.height > lh * 1.5 + EPS) return '折れた（高さ ' + Math.round(r.height) + 'px）';
    if (r.left < box.left - EPS || r.right > box.right + EPS) return 'はみ出した（' + Math.round(r.width) + 'px、枠 ' + Math.round(box.width) + 'px）';
    if (n.scrollWidth > n.clientWidth + EPS && n.clientWidth > 0) return '中身の幅 ' + n.scrollWidth + ' > ' + n.clientWidth;
    return null;
  }

  // ---- リールの今年の成績 ----
  ui.registerSelfTest(
    'リールに今年の成績が出る（野手・投手・捕手、球速の最速と最速更新、！と！！）',
    function (ctx) {
      var root = ctx.root;
      var c = ui.currentContext();
      var state = c && c.state;
      if (!state || !state.player) return 'プレイの state がない';
      var bad = [];
      var C = cfg();
      var outcomes = C.slot.outcomes;
      var pos = state.player.position;

      // 1. 描いたリールが reelLine どおり
      // 画面が見せる出来事（play.js の shownEvents と同じ：スピンした直後でなければ、最後の yearStarted より後だけ。
      // 年の始めの発表から来たプレイ画面〔play:newyear〕は前の年のスピンを見せない）
      var spin = null;
      var evs = c.events || [];
      for (var k = evs.length - 1; !c.fresh && k >= 0; k--) {
        if (evs[k] && evs[k].type === 'yearStarted') {
          evs = evs.slice(k + 1);
          break;
        }
      }
      evs.forEach(function (e) { if (e && e.type === 'spin') spin = e; });
      var shown = 0;
      Array.prototype.forEach.call(root.querySelectorAll('.reels > .reel[data-reel]'), function (node) {
        var stat = node.getAttribute('data-stat');
        var metric = node.querySelector('.reel__metric');
        var value = node.querySelector('.reel__value');
        var id = node.getAttribute('data-outcome');
        if (!id) {
          if (metric || value || node.hasAttribute('data-grade')) bad.push(stat + '：止まる前なのに成績がある');
          return;
        }
        var r = null;
        if (spin) spin.reels.forEach(function (x) { if (x.stat === stat) r = x; });
        if (!r) return bad.push(stat + '：spin のリールがない');
        var line = Dopa.view.reelLine(r, pos, ui.reelRole(spin), spin.stage || null);
        shown++;
        if (node.getAttribute('data-grade') !== String(outcomeIndex(id))) bad.push(stat + '：data-grade ' + node.getAttribute('data-grade'));
        if (!metric || metric.textContent !== line.metric) bad.push(stat + '：指標 ' + (metric && metric.textContent) + '（' + line.metric + '）');
        if (!value || value.textContent !== line.value + line.mark) bad.push(stat + '：成績 ' + (value && value.textContent) + '（' + line.value + line.mark + '）');
      });

      // 2. 上の帯の目立つ当たりのタグ：いちばん上の役（同じなら左上）の「能力名 指標成績印」
      var tag = root.querySelector('.pcap__tag--big');
      var from = outcomeIndex(C.slot.homeRunOrBetterFrom);
      var top = null;
      if (spin) {
        C.player.stats[state.player.kind].forEach(function (key) {
          spin.reels.forEach(function (x) {
            if (x.stat === key && (!top || outcomeIndex(x.outcome) > outcomeIndex(top.outcome))) top = x;
          });
        });
      }
      var wantTag = null;
      if (top && outcomeIndex(top.outcome) >= from) {
        var tl = Dopa.view.reelLine(top, pos, ui.reelRole(spin), spin.stage || null);
        wantTag = ui.statLabel(top.stat) + ' ' + tl.metric + tl.value + tl.mark;
      }
      if (!wantTag !== !tag) bad.push('目立つ当たりのタグ ' + (tag ? 'がある' : 'がない'));
      else if (tag && tag.textContent !== wantTag) bad.push('タグ「' + tag.textContent + '」（「' + wantTag + '」のはず）');
      var injured = root.querySelector('.pcap__tag--injured');
      if (injured && injured.textContent.indexOf('伸びなし') < 0) bad.push('ケガのタグ「' + injured.textContent + '」');

      // 2b. いちばん長いタグ（全守備位置・全能力・超特大以上の成績のうち最長）とゾーンのタグを並べても、
      //     帯がはみ出さず、画面が縦に収まる（収まらなければタグの塊が次の行へ送られる）
      var longest = '';
      [['batter', 'short'], ['batter', 'catcher'], ['pitcher', 'pitcher']].forEach(function (pl) {
        C.player.stats[pl[0]].forEach(function (key) {
          outcomes.forEach(function (o, i) {
            if (i < from) return;
            var l = Dopa.view.reelLine({ stat: key, outcome: o.id, gain: 1, after: velocityMaxAfter() }, pl[1]);
            var t = ui.statLabel(key) + ' ' + l.metric + l.value + l.mark;
            if (Array.from(t).length > Array.from(longest).length) longest = t;
          });
        });
      });
      var tags = root.querySelector('.pcap__tags');
      if (tags && spin) {
        var extra = [];
        [['pcap__tag pcap__tag--zone', 'ゾーン'], ['pcap__tag pcap__tag--big pcap__tag--' + outcomes[outcomes.length - 1].id, longest]].forEach(function (x) {
          var n = document.createElement('span');
          n.className = x[0];
          n.textContent = x[1];
          tags.appendChild(n);
          extra.push(n);
        });
        // 目立つ当たりのタグは超特大以上の年だけに出るので、帯も超特大以上の年の形（.pcap--big）にして測る（T-919：
        // 背の低い画面では、そのときゾーンのタグと「〇〇の結果」を外して1行に収める。play.css）
        var pcap = root.querySelector('.pcap');
        var wasBig = pcap.classList.contains('pcap--big');
        pcap.classList.add('pcap--big');
        try {
          var pb = pcap.getBoundingClientRect();
          [pcap, tags].concat(extra).forEach(function (n) {
            var r = n.getBoundingClientRect();
            if (!(r.width > 0)) return;
            if (r.left < pb.left - EPS || r.right > pb.right + EPS || n.scrollWidth > n.clientWidth + EPS) bad.push('長いタグ「' + longest + '」で帯がはみ出す（' + n.className + '）');
          });
          if (!root.querySelector('[data-allow-scroll]')) {
            var fit = ui.fitProblems(root);
            if (fit.length) bad.push('長いタグ「' + longest + '」で縦にはみ出す ' + fit[0]);
          }
        } finally {
          extra.forEach(function (n) { n.parentNode.removeChild(n); });
          if (!wasBig) pcap.classList.remove('pcap--big');
        }
      }

      // 3. 全能力×全役を、この画面の幅のリールで描いて測る（野手・捕手・投手、球速は伸びたときと伸びなし）
      var grid = root.querySelector('.reels');
      if (!grid) return 'リールがない';
      var velocityKey = ui.velocityStat();
      var maxAfter = velocityMaxAfter();
      var cases = [];
      var players = [
        { kind: 'batter', position: 'short' },
        { kind: 'batter', position: 'catcher' },
        { kind: 'pitcher', position: 'pitcher' },
      ];
      players.forEach(function (pl) {
        C.player.stats[pl.kind].forEach(function (key) {
          outcomes.forEach(function (o, i) {
            var gains = key === velocityKey ? [0, o.max || 1] : [o.min];
            gains.forEach(function (g) {
              // 球速の伸びなしは前後の値を同じにする（M9 の追加、U10：km/h の表示が上がったときだけ「最速更新」）
              cases.push({ position: pl.position, r: { stat: key, outcome: o.id, gain: g, after: key === velocityKey && g > 0 ? maxAfter : 50, before: 50 }, grade: i });
            });
          });
        });
      });
      var holder = document.createElement('div');
      holder.style.display = 'contents';
      holder.setAttribute('aria-hidden', 'true');
      grid.insertBefore(holder, grid.firstChild);
      var marks = {};
      var catcherArm = null;
      var velo = {};
      try {
        cases.forEach(function (cs) {
          var node = ui.playReel(cs.r.stat, cs.r, 0, null, cs.position);
          node.style.visibility = 'hidden';
          holder.appendChild(node);
          var box = node.getBoundingClientRect();
          var line = Dopa.view.reelLine(cs.r, cs.position);
          var tag2 = cs.position + '・' + ui.statLabel(cs.r.stat) + '・' + line.grade;
          ['.reel__metric', '.reel__value'].forEach(function (sel) {
            var n = node.querySelector(sel);
            if (!n) return bad.push(tag2 + '：' + sel + ' がない');
            var p = fitLine(n, box);
            if (p) bad.push(tag2 + '「' + n.textContent + '」' + p);
          });
          if (node.getAttribute('data-grade') !== String(cs.grade)) bad.push(tag2 + '：data-grade');
          marks[cs.grade] = line.mark;
          if (cs.r.stat === 'arm' && cs.position === 'catcher') catcherArm = line.metric;
          if (cs.r.stat === velocityKey) velo[cs.r.gain > 0 ? 'up' : 'same'] = line.metric;
          holder.removeChild(node);
        });
      } finally {
        if (holder.parentNode) holder.parentNode.removeChild(holder);
      }
      // 印は役の並びで単調に増える（伸びなし〜中はなし、大・特大は1つ、超特大以上は2つ）
      var prev = -1;
      var bangs = [];
      outcomes.forEach(function (o, i) {
        var n = Array.from(marks[i] || '').length;
        bangs.push(n);
        if (n < prev) bad.push('印が役の並びで減る（' + o.label + '）');
        prev = n;
      });
      if (bangs[from] !== 2 || bangs[outcomeIndex(C.slot.doubleOrBetterFrom)] !== 1 || bangs[0] !== 0) bad.push('印の数 ' + bangs.join(','));
      var armBatter = C.slot.reelStats.byStat.arm.metric;
      if (!catcherArm || catcherArm === armBatter) bad.push('捕手の肩力の指標 ' + catcherArm);
      if (!velo.up || !velo.same || velo.up === velo.same) bad.push('球速の指標（伸びた ' + velo.up + '・伸びなし ' + velo.same + '）');
      return {
        ok: bad.length === 0,
        detail: (bad.length ? bad.slice(0, 6).join(' / ') + '。' : '') +
          '描いたリール ' + shown + '本が reelLine どおり' + (wantTag ? '、タグ「' + wantTag + '」' : '') + '、最長のタグ「' + longest + '」でも帯が収まる' +
          '、全能力×全役 ' + cases.length + '通りが幅 ' + Math.round(grid.getBoundingClientRect().width / 3) + 'px ほどのリールに1行で収まる（捕手の肩力「' + catcherArm + '」、球速「' + velo.up + '」「' + velo.same + '」、印 ' + bangs.join(',') + '）',
      };
    },
    { screen: 'play' },
  );

  // ---- リーグ戦の大会 ----
  var CUP_WORDS = ['全国', '地方', '地区'];

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function leagueScene(seed, test) {
    return ui.findScene({ seed: seed }, {
      match: function (prev, r, action) {
        if (action.type !== 'playTournament') return false;
        var ev = ui.findEvent(r.events, 'tournament');
        return !!ev && ev.format === 'league' && test(ev);
      },
    });
  }

  ui.registerSelfTest(
    'リーグ戦の大会に全国・地方の文字がない（大学・社会人、いちばん上の段は最大の演出）',
    function (ctx) {
      var top = cfg().tournament.tiers.length - 1;
      var seed = seedOf(ctx);
      var scenes = [
        { name: '大学', scene: leagueScene(seed, function (ev) { return ev.stage === 'university' && ev.tier < top; }) },
        { name: '社会人', scene: leagueScene(seed, function (ev) { return ev.stage !== 'university' && ev.tier < top; }) },
        { name: 'いちばん上の段', scene: leagueScene(seed, function (ev) { return ev.tier === top; }) },
      ];
      var saved = { game: ui.game, ctx: ui.currentContext(), celebrate: ui.fx.celebrate };
      var bad = [];
      var notes = [];
      var calls = [];
      try {
        ui.fx.celebrate = function (name) { calls.push(name); };
        scenes.forEach(function (x) {
          if (!x.scene) return bad.push(x.name + 'の場面が見つからない');
          var ev = ui.findEvent(x.scene.events, 'tournament');
          ui.game = { state: x.scene.state, events: x.scene.events };
          calls.length = 0;
          ui.show('tournament');
          var root = document.getElementById('app');
          var section = root.querySelector('section.tour');
          // タップの早送り（主ボタン）で、いちばん上の段なら光・振動・音（celebrate）が1回
          var btn = section && section.querySelector('[data-primary]');
          if (btn) btn.click();
          ui.beats.skip();
          var tag = x.name + '（' + ui.stageLabel(ev.stage) + '・' + ui.tierLabel(ev.tier, ev.stage) + '）';
          if (!section || section.getAttribute('data-format') !== 'league') bad.push(tag + '：data-format ' + (section && section.getAttribute('data-format')));
          var text = root.textContent;
          CUP_WORDS.forEach(function (w) { if (text.indexOf(w) >= 0) bad.push(tag + '：「' + w + '」が出ている'); });
          var labels = Array.prototype.map.call(root.querySelectorAll('.path__step'), function (n) {
            return n.getAttribute('data-tier') + ':' + n.querySelector('.path__label').textContent;
          });
          for (var i = 0; i <= top; i++) {
            if (labels.indexOf(i + ':' + ui.tierLabel(i, ev.stage)) < 0) bad.push(tag + '：段 ' + i + ' が「' + ui.tierLabel(i, ev.stage) + '」でない');
          }
          var big = root.querySelector('.announce__big');
          var champ = root.querySelector('.tres--champ');
          if (ev.tier === top) {
            var want = ui.tierLabel(top, ev.stage) + '！';
            if (!big || big.textContent !== want) bad.push(tag + '：見出し ' + (big && big.textContent) + '（' + want + '）');
            if (!champ || !visible(champ.querySelector('.champ__trophy'))) bad.push(tag + '：金色の帯とトロフィーがない');
            if (section.getAttribute('data-champion') !== '1') bad.push(tag + '：data-champion がない');
            if (calls.join(',') !== 'champion') bad.push(tag + '：タップの早送りの光・振動・音 ' + (calls.join(',') || 'なし'));
            notes.push(want);
          } else {
            if (champ) bad.push(tag + '：いちばん上でないのに金色の帯');
            if (!big || big.textContent !== ui.tierLabel(ev.tier, ev.stage)) bad.push(tag + '：見出し ' + (big && big.textContent));
            if (calls.indexOf('champion') >= 0) bad.push(tag + '：いちばん上でないのに最大の演出');
            notes.push(ui.tierLabel(ev.tier, ev.stage));
          }
          var reel = root.querySelector('.tour__reel');
          var items = reel ? Array.prototype.map.call(reel.querySelectorAll('.breel__item'), function (n) { return n.textContent; }) : [];
          if (items.slice(1).join('|') !== cfg().tournament.tiers.map(function (t, k) { return ui.tierLabel(k, ev.stage); }).join('|')) bad.push(tag + '：リールの順位 ' + items.join('/'));
        });
      } finally {
        ui.fx.celebrate = saved.celebrate;
        ui.game = saved.game;
        ui.show(ctx.screen || 'tournament', saved.ctx || undefined);
        ui.beats.skip();
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : 'リーグ戦 ' + notes.join('・') + ' に「全国」「地方」「地区」なし、段の名前は段階ごと、いちばん上は金色の帯と光・振動・音' };
    },
    { screen: 'tournament' },
  );

  // ---- タイトルのバージョン ----
  ui.registerSelfTest(
    'タイトルにバージョン',
    function (ctx) {
      var n = ctx.root.querySelector('[data-version]');
      var want = Dopa.view.versionLabel();
      if (!n) return '[data-version] がない';
      if (n.textContent !== want) return '「' + n.textContent + '」（「' + want + '」のはず）';
      if (!visible(n)) return 'バージョンが見えない';
      var r = n.getBoundingClientRect();
      if (r.bottom > window.innerHeight + EPS || r.top < 0) return 'バージョンが画面の外（' + Math.round(r.top) + '〜' + Math.round(r.bottom) + '）';
      return { ok: true, detail: '「' + want + '」を画面の下（' + Math.round(r.top) + 'px）に表示' };
    },
    { screen: 'title' },
  );
})();
