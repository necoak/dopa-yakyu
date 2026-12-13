// 自己テスト：表示とことば（M9 の追加、T-919。U4・U5・U6・U7・U9・U10・U11 と年の初めの発表の確率。
// docs/api.md 13節「テストプレイの反映」）。?selftest のときだけ動く。答えはエンジンの関数（Dopa.engine・Dopa.view）から求める。
// - 「文字の大きさ（U6）」：幅 360px 以上で、#app の中の見える文字（空白でないテキストノード）の font-size が 12px 以上。
//   ラベルと項目名（LABEL_SELECTOR：上の帯の項目、能力の名前、特殊能力の札、カードの項目名、ボタン）は 13px 以上。
//   ボタンは、ボタンの中でいちばん大きい文字（ボタンの名前）が 13px 以上で、添え書きは 12px 以上（全画面・全見本）。
//   外すもの：SVG の中、要素と祖先の opacity をかけた値が 0.05 未満（演出で消している最中のもの）。
//   幅 360px 未満（320 の確かめ）では測らない（企画書の基準は 360px）
// 規則は持たない（見た目の検査だけ）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var MIN_TEXT = 12;
  var MIN_LABEL = 13;
  var MEASURE_FROM_WIDTH = 360;
  var GONE_OPACITY = 0.05;
  var EPS = 0.05;
  var MAX_LISTED = 6;

  // ラベルと項目名（13px 以上）。上の帯（プレイの .phud、ほかの画面の .status）の項目、能力の名前、特殊能力の札、
  // カードの項目名（[data-label]）。ボタンは別に調べる（いちばん大きい文字が 13px 以上）
  var LABEL_SELECTOR = [
    '.phud__grade', '.phud__name', '.phud__type', '.phud__regular', '.phud__pos', '.phud .flag', '.phud__overall-label',
    '.phud__outlook', '.phud__univ',
    '.status__grade', '.status__name', '.status__label', '.status .badge',
    '.reel__stat', '.pstat__label', '.stat__label',
    '.chip',
    '[data-label]',
  ].join(', ');
  ui.textLabelSelector = LABEL_SELECTOR;

  function visible(node) {
    if (node.closest('[hidden]')) return false;
    var cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function opacityOf(node) {
    var o = 1;
    for (var n = node; n && n.nodeType === 1; n = n.parentElement) {
      var v = parseFloat(getComputedStyle(n).opacity);
      if (isFinite(v)) o *= v;
    }
    return o;
  }

  function name(node) {
    var s = node.tagName.toLowerCase();
    if (typeof node.className === 'string' && node.className.trim()) s += '.' + node.className.trim().split(/\s+/)[0];
    return s;
  }

  // 見える文字を持つ要素ごとに { node, size }
  function textNodes(root) {
    var out = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var seen = [];
    for (var t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!/\S/.test(t.nodeValue)) continue;
      var p = t.parentElement;
      if (!p || seen.indexOf(p) >= 0) continue;
      seen.push(p);
      if (p.closest('svg') || !visible(p) || opacityOf(p) < GONE_OPACITY) continue;
      out.push({ node: p, size: parseFloat(getComputedStyle(p).fontSize) || 16, text: t.nodeValue.trim() });
    }
    return out;
  }

  // 文字の大きさの問題の一覧（要素の種類ごとにまとめる）。ほかの自己テスト（全画面へ進める など）からも使う
  ui.textSizeProblems = function (root) {
    var bad = {};
    var order = [];
    function add(key, size, text, min) {
      if (!bad[key]) {
        bad[key] = { size: size, text: text, min: min, n: 0 };
        order.push(key);
      }
      bad[key].n++;
      if (size < bad[key].size) bad[key].size = size;
    }
    var items = textNodes(root);
    items.forEach(function (x) {
      var min = x.node.closest(LABEL_SELECTOR) ? MIN_LABEL : MIN_TEXT;
      if (x.size + EPS < min) add(name(x.node) + (min === MIN_LABEL ? '（ラベル）' : ''), x.size, x.text, min);
    });
    // ボタン：いちばん大きい文字が 13px 以上
    var buttons = root.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      if (!visible(b) || opacityOf(b) < GONE_OPACITY) continue;
      var biggest = 0;
      var sample = '';
      items.forEach(function (x) {
        if (b.contains(x.node) && x.size > biggest) {
          biggest = x.size;
          sample = x.text;
        }
      });
      if (sample && biggest + EPS < MIN_LABEL) add(name(b) + '（ボタンの名前）', biggest, sample, MIN_LABEL);
    }
    return order.map(function (k) {
      var b = bad[k];
      return k + ' ' + (Math.round(b.size * 10) / 10) + 'px「' + (b.text.length > 10 ? b.text.slice(0, 10) + '…' : b.text) + '」' + (b.n > 1 ? '×' + b.n : '') + '（' + b.min + 'px 以上）';
    });
  };

  ui.registerSelfTest('文字の大きさ（360px で 12px 以上、ラベル・項目名・ボタンは 13px 以上。U6）', function (ctx) {
    if (window.innerWidth < MEASURE_FROM_WIDTH) return { ok: true, detail: '幅 ' + window.innerWidth + 'px（360px 未満は測らない）' };
    var bad = ui.textSizeProblems(ctx.root);
    var count = textNodes(ctx.root).length;
    if (bad.length) {
      var shown = bad.slice(0, MAX_LISTED).join(' / ');
      if (bad.length > MAX_LISTED) shown += ' ほか' + (bad.length - MAX_LISTED) + '種';
      return { ok: false, detail: shown };
    }
    return { ok: true, detail: '見える文字 ' + count + '個がすべて 12px 以上（ラベル・項目名・ボタンの名前は 13px 以上）' };
  });

  // ---- 共通 ----

  function q(root, sel) {
    return root.querySelector(sel);
  }

  function shownSpin() {
    var c = ui.currentContext() || {};
    var events = c.events || [];
    var from = 0;
    if (!c.fresh) events.forEach(function (e, k) { if (e && e.type === 'yearStarted') from = k + 1; });
    var spin = null;
    events.slice(from).forEach(function (e) { if (e && e.type === 'spin') spin = e; });
    return spin;
  }

  function spinningNow(root) {
    return !!root.querySelector('.reel[data-reel][data-fx="spin"], .reel[data-reel][data-fx="hold"]');
  }

  // 見本が開いた札（tip）を、測ったあとに開き直すための口
  // 見本が開いていた札を開き直す（見本の札は出る動きなし＝data-instant も戻す。撮る絵が出る途中にならないように）
  function reopen(root, kind, instant) {
    if (!kind) return;
    var target = kind === 'breakdown' ? q(root, '[data-breakdown]') : kind === 'note' ? q(root, '.reel[data-note]') : kind === 'ability' ? q(root, '[data-abilities] [data-ability]') : null;
    if (target) target.click();
    var tip = ui.tip.current();
    if (tip && instant) tip.setAttribute('data-instant', '');
  }

  function withTip(root, fn) {
    var had = ui.tip.current();
    var kind = had ? had.getAttribute('data-tip') : null;
    var instant = !!(had && had.hasAttribute('data-instant'));
    try {
      return fn();
    } finally {
      ui.tip.close();
      reopen(root, kind, instant);
    }
  }

  function fmtMult(v) {
    return '×' + (Math.round(v * 100) / 100).toFixed(2);
  }

  // ---- U4：伸びの内訳 ----

  ui.registerSelfTest(
    'U4：「伸び×」の内訳の積が spin.mult と同じ（成長型が分かっていない年は「？」）',
    function (ctx) {
      var root = ctx.root;
      var spin = shownSpin();
      var btn = q(root, '[data-breakdown]');
      if (!spin) return btn ? '回していないのに「伸び×」がある' : { ok: true, detail: 'まだ回していない（「伸び×」なし）' };
      if (!btn) return '「伸び×」のボタンがない';
      if (spinningNow(root) || q(root, '.play[data-fx="spin"]')) {
        var vis = getComputedStyle(btn).visibility !== 'hidden' && btn.getBoundingClientRect().width > 0 && getComputedStyle(btn).opacity !== '0';
        return vis ? 'リールが回っている間に「伸び×」が見える' : { ok: true, detail: '回っている間は「伸び×」を出さない' };
      }
      return withTip(root, function () {
        var bad = [];
        if (btn.textContent.indexOf(fmtMult(spin.mult)) < 0) bad.push('ボタンの文字「' + btn.textContent + '」（' + fmtMult(spin.mult) + '）');
        ui.tip.close();
        btn.click();
        var tip = ui.tip.current();
        if (!tip || tip.getAttribute('data-tip') !== 'breakdown') return '押しても内訳が出ない';
        var want = Dopa.view.growthBreakdown(spin);
        var rows = tip.querySelectorAll('.breakdown [data-row]');
        if (rows.length !== want.rows.length) bad.push('行が ' + rows.length + '（' + want.rows.length + ' のはず）');
        var product = 1;
        var hidden = 0;
        want.rows.forEach(function (w, i) {
          var row = rows[i];
          if (!row || row.getAttribute('data-row') !== w.id) return bad.push(i + '行目の [data-row]');
          var mult = row.querySelector('.breakdown__mult');
          if (typeof w.mult === 'number') product *= w.mult;
          if (w.hidden) {
            hidden++;
            if (!mult || mult.textContent !== '？') bad.push(w.id + ' の倍率が「' + (mult && mult.textContent) + '」（？のはず）');
            if (/[0-9０-９]/.test(row.textContent)) bad.push(w.id + '（伏せた行）に数「' + row.textContent + '」');
          } else if (typeof w.mult === 'number') {
            if (!mult || mult.textContent !== w.text) bad.push(w.id + ' の倍率 ' + (mult && mult.textContent) + '（' + w.text + '）');
          } else if (row.textContent.indexOf(w.text) < 0) {
            bad.push(w.id + ' の文がない');
          }
        });
        if (Math.abs(product - spin.mult) > 1e-9) bad.push('行の積 ' + product + ' が spin.mult ' + spin.mult + ' と違う');
        var note = tip.querySelector('.tip__text');
        var hasNote = !!note && note.textContent.indexOf('判明するまで') >= 0;
        if (hidden && !hasNote) bad.push('成長型を伏せた年に「？」の注がない');
        if (!hidden && hasNote) bad.push('成長型が分かっている年に「？」の注が出ている');
        var total = tip.querySelector('[data-total] .breakdown__mult');
        if (!total || total.textContent !== fmtMult(spin.mult)) bad.push('合わせて ' + (total && total.textContent));
        return {
          ok: bad.length === 0,
          detail: bad.length ? bad.slice(0, 5).join(' / ') : want.rows.length + '行の積 = ' + spin.mult + (hidden ? '（成長型は「？」で伏せ、内部の値で積）' : '（成長型は判明後）'),
        };
      });
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'U4：「半減」「上限」の札のリールを押すと意味が出る',
    function (ctx) {
      var root = ctx.root;
      var spin = shownSpin();
      var state = ui.currentContext().state;
      var nodes = root.querySelectorAll('.reel[data-note]');
      var want = 0;
      if (spin) spin.reels.forEach(function (r) { if (r.halved || r.capped) want++; });
      if (nodes.length !== want) return '札のあるリールが ' + nodes.length + '本（' + want + '本のはず）';
      if (!nodes.length) return { ok: true, detail: '札のあるリールなし' };
      var node = null;
      for (var i = 0; i < nodes.length && !node; i++) {
        var f = nodes[i].getAttribute('data-fx');
        if (f !== 'spin' && f !== 'hold') node = nodes[i];
      }
      if (!node) return { ok: true, detail: '札のあるリールは回っている途中（押しても出さない）' };
      return withTip(root, function () {
        ui.tip.close();
        node.click();
        var tip = ui.tip.current();
        if (!tip || tip.getAttribute('data-tip') !== 'note') return '押しても意味が出ない';
        var kinds = node.getAttribute('data-note').split(' ');
        var bad = [];
        // M14（X4・X5）：上限の数は能力ごと（Dopa.engine.statCapOf。突破した能力は120）
        var cap = Dopa.engine.statCapOf(state.player, node.getAttribute('data-stat'), state.mode);
        kinds.forEach(function (k) {
          var text = Dopa.view.gainNote(k, state.mode, cap);
          if (tip.textContent.indexOf(text) < 0) bad.push(k + ' の文「' + text + '」がない');
        });
        if (node.getAttribute('role') !== 'button') bad.push('リールが role="button" でない');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : node.getAttribute('data-stat') + '：' + kinds.join('・') + ' の意味（gainNote）' };
      });
    },
    { screen: 'play' },
  );

  // ---- U5：特殊能力の説明（全画面） ----

  ui.registerSelfTest('U5：特殊能力の札を押すと効果の説明が出る', function (ctx) {
    var root = ctx.root;
    var lists = root.querySelectorAll('[data-abilities]');
    var chip = null;
    for (var i = 0; i < lists.length && !chip; i++) {
      var c = lists[i].querySelector('[data-ability]');
      if (c && visible(c)) chip = c;
    }
    if (!chip) return { ok: true, detail: '特殊能力の札なし' };
    var list = chip.closest('[data-abilities]');
    var card = list.closest('button');
    var pressed = card ? card.getAttribute('aria-pressed') : null;
    return withTip(root, function () {
      ui.tip.close();
      chip.click();
      var tip = ui.tip.current();
      var id = chip.getAttribute('data-ability');
      if (!tip || tip.getAttribute('data-tip') !== 'ability') return '押しても説明が出ない（' + id + '）';
      var bad = [];
      var cur = tip.querySelector('[data-current]');
      var text = Dopa.view.abilityDescription(id);
      if (!text) bad.push(id + ' の説明が空');
      if (!cur || cur.getAttribute('data-ability') !== id || cur.textContent.indexOf(text) < 0) bad.push('押した札の説明が先頭にない');
      var ids = list.getAttribute('data-abilities').split(' ');
      if (tip.querySelectorAll('[data-ability]').length !== ids.length) bad.push('一覧の能力の数が違う');
      if (card && card.getAttribute('aria-pressed') !== pressed) bad.push('札を押したらカードも押された');
      var hit = list.getBoundingClientRect();
      if (hit.height + 1 < 44) bad.push('押せる所（一覧の箱）の高さ ' + Math.round(hit.height) + 'px');
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : Dopa.view.abilityLabel(id) + '：「' + text + '」（一覧 ' + ids.length + 'つ' + (card ? '、カードは押されない' : '') + '）' };
    });
  });

  // ---- U7：ベンチ外の年のリール ----

  ui.registerSelfTest(
    'U7：ベンチ外の年のリールに試合の成績が出ない',
    function (ctx) {
      var spin = shownSpin();
      if (!spin || spin.role !== 'out') return { ok: true, detail: spin ? '立場 ' + spin.role + '（ベンチ外でない）' : 'まだ回していない' };
      var metric = Dopa.config.slot.reelStats.practiceMetric;
      var bad = [];
      var n = 0;
      spin.reels.forEach(function (r) {
        var node = q(ctx.root, '.reel[data-stat="' + r.stat + '"]');
        var m = node && node.querySelector('.reel__metric');
        var v = node && node.querySelector('.reel__value');
        if (!m) return;
        n++;
        if (m.textContent !== metric) bad.push(r.stat + ' の指標「' + m.textContent + '」');
        if (!v || v.textContent.indexOf(Dopa.view.outcomeLabel(r.outcome)) !== 0) bad.push(r.stat + ' の成績「' + (v && v.textContent) + '」');
      });
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : 'ベンチ外の年。' + n + '本とも「' + metric + ' ＜格＞」' };
    },
    { screen: 'play' },
  );

  // ---- U9：上の帯の注目度 ----

  ui.registerSelfTest(
    'U9：上の帯の注目度と大学進学の目安が scoutOutlook と同じ（回っている間は伸びる前）',
    function (ctx) {
      var root = ctx.root;
      var c = ui.currentContext();
      var spin = shownSpin();
      var spinning = !!(spin && spinningNow(root));
      var st = spinning ? ui.playHud.beforeState(c.state, spin) : c.state;
      var o = ui.playHud.outlookOf(st);
      var row = q(root, '.phud__scout');
      if (!row) return '注目度の行（.phud__scout）がない';
      if (!o) return row.hidden ? { ok: true, detail: '注目度なし（' + c.state.career.stage + '）。行は隠す' } : '注目度がない段階で行が見える';
      var bad = [];
      if (row.hidden) bad.push('行が隠れている');
      var out = q(row, '.phud__outlook');
      if (!out || out.getAttribute('data-level') !== o.level || out.textContent.indexOf(o.label) < 0) bad.push('注目度 ' + (out ? out.getAttribute('data-level') + '「' + out.textContent + '」' : 'なし') + '（' + o.level + '「' + o.label + '」）');
      if (row.textContent.indexOf('今の力で') < 0) bad.push('目安であること（今の力で）がない');
      var univ = q(row, '.phud__univ');
      if (!!univ !== !!o.university) bad.push('大学進学の目安 ' + (univ ? 'がある' : 'がない'));
      else if (univ && (univ.getAttribute('data-reached') !== (o.university.reached ? '1' : '0') || univ.textContent.indexOf(String(o.university.threshold)) < 0)) bad.push('大学進学の目安「' + univ.textContent + '」');
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : o.label + '（' + o.level + '、' + Math.round(o.chance * 100) + '%）' + (o.university ? '・大学 ' + o.university.threshold + (o.university.reached ? ' 届く' : ' まだ') : '') + (spinning ? '（伸びる前）' : '') };
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'U9：ドラフト画面に「ライン」の言葉と指名ラインの数がない',
    function (ctx) {
      var text = ctx.root.textContent;
      if (text.indexOf('ライン') >= 0) return '「ライン」が出ている';
      var ev = ui.findEvent((ui.currentContext() || {}).events, 'draft');
      return { ok: true, detail: ev ? '結果（' + (ev.drafted ? '指名' : '指名漏れ') + '）にラインの言葉なし（確率で言う）' : 'ラインの言葉なし' };
    },
    { screen: 'draft' },
  );

  // ---- U10：上の帯の年とゾーンの帯 ----

  ui.registerSelfTest(
    'U10：結果を見せている間、上の帯の学年と立場は spin の年',
    function (ctx) {
      var spin = shownSpin();
      var st = ui.currentContext().state;
      var g = q(ctx.root, '.phud__grade');
      var r = q(ctx.root, '.phud__regular');
      var stage = spin ? spin.stage : st.career.stage;
      var year = spin ? spin.year : st.career.year;
      var role = spin ? spin.role : st.career.role;
      var want = Dopa.view.gradeShortLabel(stage, year);
      var bad = [];
      if (!g || g.textContent !== want) bad.push('学年 ' + (g && g.textContent) + '（' + want + '）');
      if (g && g.getAttribute('aria-label') !== Dopa.view.gradeLabel(stage, year)) bad.push('学年の読み上げ ' + g.getAttribute('aria-label'));
      if (!r || r.getAttribute('data-role') !== role) bad.push('立場 ' + (r && r.getAttribute('data-role')) + '（' + role + '）');
      if (spin && spin.grade && Dopa.view.gradeLabel(stage, year) !== spin.grade) bad.push('spin.grade ' + spin.grade + ' と学年の長い形が違う');
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : (spin ? 'spin の年 ' : 'state の年 ') + want + '（' + Dopa.view.gradeLabel(stage, year) + '）・' + role };
    },
    { screen: 'play' },
  );

  function overlaps(a, b) {
    return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  }

  // U10 → W5（T-1312）：ゾーンの帯は、台の上端の細い帯から、画面の中央に大きく出す短い演出（play-show.js）に替わった。
  // 演出の文字（突入・煽り・継続〔3連目〕・終了と成果、超特大の文字、ドパ級と「3連」）が #app の幅に収まり、折れず、
  // 音のボタンに重ならないことを見る（演出はタップを通し、音のボタンは演出の上に見える）
  ui.registerSelfTest(
    'W5：ゾーンと当たりの演出の文字が画面に収まる',
    function (ctx) {
      var root = ctx.root;
      var machine = q(root, '.play__machine');
      if (!machine || !ui.playShow) return { ok: true, detail: 'プレイ画面の台なし' };
      var app = root.getBoundingClientRect();
      var sound = q(root, '[data-action="sound"]');
      var sr = sound ? sound.getBoundingClientRect() : null;
      var bad = [];
      var big = { years: 3, bigHits: 12, gain: 123.45 };
      var tries = [
        ['突入', function () { return ui.playShow.zone(root, { status: 'enter', years: 1, held: true, silent: true }); }],
        ['煽り', function () { return ui.playShow.zone(root, { status: 'end', tone: 2, held: 'tease', silent: true }); }],
        ['継続', function () { return ui.playShow.zone(root, { status: 'continue', years: 3, held: true, silent: true }); }],
        ['終了', function () { return ui.playShow.zone(root, { status: 'end', tone: 3, summary: big, held: true, silent: true }); }],
        ['超特大', function () { return ui.playShow.stamp(machine, { label: '超特大！', gain: 88.8, chain: 3, held: true }); }],
        ['ドパ級', function () { return ui.playShow.dopa(root, { label: 'ドパ級！！', gain: 188.8, chain: 3, held: true, silent: true }); }],
        // W6（T-1314）：超接待の上乗せ（ほめる文字・大きな文字）も収まる
        ['超接待の突入', function () { return ui.playShow.zone(root, { status: 'enter', years: 1, held: true, silent: true, vx: true }); }],
        ['超接待の継続', function () { return ui.playShow.zone(root, { status: 'continue', years: 3, held: true, silent: true, vx: true }); }],
        ['超接待の終了', function () { return ui.playShow.zone(root, { status: 'end', tone: 3, summary: big, held: true, silent: true, vx: true }); }],
        ['超接待の超特大', function () { return ui.playShow.stamp(machine, { label: '超特大！', gain: 88.8, chain: 3, held: true, vx: true }); }],
        ['超接待の特大', function () { return ui.playShow.stamp(machine, { label: '特大！', held: true, vx: true, big: true }); }],
        ['超接待のドパ級', function () { return ui.playShow.dopa(root, { label: 'ドパ級！！', gain: 188.8, chain: 3, held: true, silent: true, vx: true }); }],
      ];
      tries.forEach(function (t) {
        var h = t[1]();
        try {
          Array.prototype.forEach.call(h.node.querySelectorAll('.fxo__card span'), function (n) {
            var r = n.getBoundingClientRect();
            if (!(r.width > 0)) return;
            if (r.left < app.left - 1 || r.right > app.right + 1) bad.push(t[0] + 'の「' + n.textContent + '」が画面の外');
            if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0) bad.push(t[0] + 'の「' + n.textContent + '」が入らない');
            if (n.children.length === 0 && n.getClientRects().length === 1 && r.height > parseFloat(getComputedStyle(n).fontSize) * 2) bad.push(t[0] + 'の「' + n.textContent + '」が折れた');
            if (sr && overlaps(r, sr)) bad.push(t[0] + 'の「' + n.textContent + '」が音のボタンに重なる');
          });
        } finally {
          h.end();
        }
      });
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : tries.length + '種の演出の文字は幅 ' + Math.round(app.width) + 'px に収まり、音のボタンに重ならない' };
    },
    { screen: 'play' },
  );

  // ---- U11：ことば ----

  ui.registerSelfTest(
    'U11：進学先選びの見出しは stageWords（社会人は「所属先」）',
    function (ctx) {
      var st = ui.currentContext().state;
      var head = q(ctx.root, '.head__title');
      if (!st || st.phase !== 'school' || !st.pending || !head) return { ok: true, detail: '進学先選びの局面でない' };
      var step = q(ctx.root, '[data-step]');
      if (step && step.getAttribute('data-step') !== 'offers') return { ok: true, detail: 'まとめの画面（' + step.getAttribute('data-step') + '）' };
      var w = Dopa.view.stageWords(st.pending.stage);
      if (head.textContent.indexOf(w.choose) < 0) return '見出し「' + head.textContent + '」に「' + w.choose + '」がない';
      var work = st.pending.stage === 'workHigh' || st.pending.stage === 'workUniv';
      if (work && head.textContent.indexOf('所属先') < 0) return '社会人の見出しに「所属先」がない';
      return { ok: true, detail: '「' + head.textContent + '」' };
    },
    { screen: 'school' },
  );

  ui.registerSelfTest(
    'U11：上の帯の学年は短い形（社会人は「社1」など）',
    function (ctx) {
      var g = q(ctx.root, '.phud__grade');
      if (!g) return '学年がない';
      var hud = q(ctx.root, '.phud');
      var stage = hud.getAttribute('data-stage');
      var year = Number(hud.getAttribute('data-year'));
      var want = Dopa.view.gradeShortLabel(stage, year);
      if (g.textContent !== want) return '学年「' + g.textContent + '」（' + want + '）';
      if ((stage === 'workHigh' || stage === 'workUniv') && !/^社\d+$/.test(g.textContent)) return '社会人の学年「' + g.textContent + '」';
      return { ok: true, detail: '「' + g.textContent + '」（' + g.getAttribute('aria-label') + '）' };
    },
    { screen: 'play' },
  );

  ui.registerSelfTest(
    'U11：モード選択に、超接待は「必ず指名されるわけではない」（M14 の X4：能力の上限の数字は出さない）',
    function (ctx) {
      var bad = [];
      var modes = Dopa.config.modes;
      Object.keys(modes).forEach(function (id) {
        var b = q(ctx.root, '[data-mode="' + id + '"]');
        if (!b) return;
        if (b.querySelector('.mode-btn__cap, [data-cap]') || /上限/.test(b.textContent) || b.textContent.indexOf(String(modes[id].statCap)) >= 0) bad.push(id + ' に能力の上限が出ている');
      });
      var ve = q(ctx.root, '[data-mode="veryEasy"]');
      if (ve && ve.textContent.indexOf('必ず指名されるわけではない') < 0) bad.push('超接待に「必ず指名されるわけではない」がない');
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '上限の数字なし、超接待の注あり' };
    },
    { screen: 'mode' },
  );

  ui.registerSelfTest(
    'U11：名鑑に「評価＝総合＋伸びしろ」',
    function (ctx) {
      var step = q(ctx.root, '[data-step]');
      if (!step || step.getAttribute('data-step') !== 'list') return { ok: true, detail: '一覧でない' };
      var n = q(ctx.root, '[data-eval-note]');
      return n && n.textContent.indexOf('評価＝総合＋伸びしろ') >= 0 ? { ok: true, detail: '「' + n.textContent + '」' } : '「評価＝総合＋伸びしろ」がない';
    },
    { screen: 'roster' },
  );

  ui.registerSelfTest(
    'U11：確認用の URL のチームメイト選択に保存しない旨',
    function (ctx) {
      var seed = !!(ui.saveStatus && ui.saveStatus.reason === 'seed');
      var n = q(ctx.root, '[data-seed-note]');
      if (seed !== !!n) return seed ? '確認用なのに知らせがない' : '確認用でないのに知らせがある';
      return { ok: true, detail: seed ? '「' + n.textContent + '」' : '確認用でない（知らせなし）' };
    },
    { screen: 'teammates' },
  );

  ui.registerSelfTest(
    'U4・U5・U11：遊び方に倍率の説明、特殊能力の一覧、小学の大会',
    function (ctx) {
      var text = ctx.root.textContent;
      var bad = [];
      var years = Dopa.config.timeline.stages.elementary.tournamentYears;
      var el6 = '小学の大会は' + years.map(function (y) { return Dopa.view.gradeLabel('elementary', y); }).join('・') + 'だけ';
      if (text.indexOf(el6) < 0) bad.push('「' + el6 + '」がない');
      if (text.indexOf('伸び×') < 0 || text.indexOf('成長型') < 0 || text.indexOf('半減') < 0 || text.indexOf('上限') < 0) bad.push('倍率の説明がない');
      var A = Dopa.config.abilities;
      var want = 1 + Object.keys(A.rare).length + Object.keys(A.minus).length;
      var rows = ctx.root.querySelectorAll('.howto__ability');
      if (rows.length !== want) bad.push('特殊能力の一覧 ' + rows.length + '行（' + want + '行のはず）');
      Object.keys(A.rare).concat(Object.keys(A.minus)).forEach(function (id) {
        if (text.indexOf(Dopa.view.abilityDescription(id)) < 0) bad.push(id + ' の説明がない');
      });
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 5).join(' / ') : '倍率の説明、特殊能力 ' + want + '行、「' + el6 + '」' };
    },
    { screen: 'howto' },
  );

  // ---- 年の初めの発表の確率（D-084 (3)） ----

  ui.registerSelfTest(
    '発表：確率はレギュラーとベンチ入り以上の2つで roleChances と同じ',
    function (ctx) {
      var check = ui.findEvent((ui.currentContext() || {}).events, 'regularCheck');
      var rows = ctx.root.querySelectorAll('.yr__odds-row');
      if (!check) return rows.length ? '判定がないのに確率がある' : { ok: true, detail: '立場の判定なし' };
      if (check.guaranteed) return rows.length ? '確定の年に確率がある' : { ok: true, detail: '確定（確率なし）' };
      var rc = check.roleChances;
      var want = rc ? [['レギュラー', rc.regular], ['ベンチ入り以上', rc.regular + rc.bench]] : typeof check.benchChance === 'number' ? [['レギュラー', check.chance], ['ベンチ入り以上', check.chance + (1 - check.chance) * check.benchChance]] : [['レギュラー', check.chance]];
      var bad = [];
      if (rows.length !== want.length) bad.push('確率の行が ' + rows.length + '（' + want.length + ' のはず）');
      want.forEach(function (w, i) {
        var r = rows[i];
        var label = r && r.querySelector('.yr__odds-label');
        var value = r && r.querySelector('.yr__odds-value');
        if (!label || label.textContent !== w[0]) bad.push(i + '行目の名前「' + (label && label.textContent) + '」（' + w[0] + '）');
        if (!value || value.textContent !== ui.pct(w[1])) bad.push(w[0] + ' ' + (value && value.textContent) + '（' + ui.pct(w[1]) + '）');
      });
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : want.map(function (w) { return w[0] + ' ' + ui.pct(w[1]); }).join('・') + (rc ? '（roleChances）' : '（古いイベント）') };
    },
    { screen: 'regular' },
  );
})();
