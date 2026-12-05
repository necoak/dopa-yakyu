// バランス検証（?sim、?screen=sim）。Dopa.sim の概要の9行を表にする（docs/api.md 14節）。
// 人数：?sim=N ならその人数、?sim だけなら config.sim.browser.defaultN、?screen=sim なら config.sim.browser.screenN。
// config に sim.browser がまだなければ人数を渡さず、エンジンの既定に任せる。
// 計算は分けて行う（T-306）：Dopa.sim.overviewJob の job.step(config.sim.browser.stepN) を setTimeout(…, 0) でくり返し、
// 進み具合（job.done / job.total）を見せ、終わったら job.result() の rows を表にする。画面を離れたら止める。
// overviewJob がないエンジンでは、従来どおり Dopa.sim.overview を1回で呼ぶ。
// 見本 ?screen=sim&preset=running は、最初の1回分だけ計算して止めた「計算中」の見た目（スクリーンショット用）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function browserCfg() {
    return (Dopa.config.sim && Dopa.config.sim.browser) || null;
  }

  function simCount(params) {
    var browser = browserCfg();
    if (typeof params.sim === 'number') return params.sim;
    if (params.sim === true) return browser ? browser.defaultN : undefined;
    return browser ? browser.screenN : undefined;
  }

  function fmt(v) {
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  var ROUTES = ['high', 'university', 'workHigh', 'workUniv'];

  function rowCard(row) {
    var kv = [
      ['指名率', ui.pct(row.draftRate)],
      ['総合 p50', fmt(row.finalOverall.p50)],
      ['総合 p99', fmt(row.finalOverall.p99)],
      ['総合 最大', fmt(row.finalOverall.max)],
    ];
    ROUTES.forEach(function (k) {
      if (row.routes[k]) kv.push([Dopa.view.routeLabel(k, true), ui.pct(row.routes[k].rate)]);
    });
    return el('section', { class: 'card simrow' }, [
      el('h3', { class: 'simrow__title', text: ui.modeLabel(row.mode) + '・チームメイト ' + ui.plusPct(row.teammateBonus) }),
      el('dl', { class: 'simrow__grid' }, kv.map(function (p) {
        return el('div', { class: 'kv' }, [el('dt', { text: p[0] }), el('dd', { text: p[1] })]);
      })),
    ]);
  }

  // 進み具合の表示（帯と「done / total 人」）
  function progressBox() {
    var fill = el('span', { class: 'simprog__fill' });
    var text = el('span', { class: 'simprog__text', 'data-nowrap': true });
    var bar = el('div', { class: 'simprog__bar', role: 'progressbar', 'aria-label': '計算の進み具合', 'aria-valuemin': '0' }, [fill]);
    var box = el('div', { class: 'simprog', 'data-done': '0', 'data-total': '0' }, [bar, text]);
    return {
      node: box,
      set: function (done, total) {
        var ratio = total > 0 ? done / total : 0;
        fill.style.width = (ratio * 100).toFixed(1) + '%';
        bar.setAttribute('aria-valuemax', String(total));
        bar.setAttribute('aria-valuenow', String(done));
        box.setAttribute('data-done', String(done));
        box.setAttribute('data-total', String(total));
        text.textContent = done + ' / ' + total + '人（' + Math.floor(ratio * 100) + '%）';
      },
    };
  }

  ui.registerScreen('sim', {
    render: function (root, ctx) {
      var params = ctx.params || {};
      var n = simCount(params);
      var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
      var list = el('div', { class: 'card-list' });
      var status = el('p', { class: 'note', 'data-sim-status': 'running', text: (n ? n + '人ずつ・' : '') + 'seed ' + seed + ' を計算中…' });
      var progress = progressBox();

      function draw(rows) {
        list.textContent = '';
        rows.forEach(function (row) { list.appendChild(rowCard(row)); });
        var first = rows[0];
        status.textContent = (first ? first.n : 0) + '人ずつ・seed ' + seed + '・エンジン ' + (Dopa.engine.kind || '?');
        status.setAttribute('data-sim-status', 'done');
        progress.node.hidden = true;
      }

      root.appendChild(
        el('section', { class: 'screen' }, [
          ui.head('バランス検証', null, { back: function () { ui.show('title'); } }),
          status,
          progress.node,
          el('div', { class: 'body' }, [ui.scrollBox([list], { allowScroll: true })]),
        ]),
      );

      var timer = null;

      // エンジンに overviewJob がなければ、従来どおり1回で計算する
      if (typeof Dopa.sim.overviewJob !== 'function') {
        progress.node.hidden = true;
        var drawAll = function () {
          timer = null;
          draw(Dopa.sim.overview({ n: n, seed: seed }).rows);
        };
        // ?sim（人数が多い）は画面を出してから計算する。?screen=sim（スクリーンショット用）はその場で計算する
        if (params.sim === null || params.sim === undefined) return drawAll();
        timer = setTimeout(drawAll, 0);
        return function () { clearTimeout(timer); };
      }

      var job = Dopa.sim.overviewJob({ n: n, seed: seed });
      var browser = browserCfg();
      var stepN = browser && browser.stepN > 0 ? browser.stepN : Infinity;
      var finishBusy = null;
      var busy = null;
      progress.set(job.done, job.total);

      function settle() {
        if (finishBusy) finishBusy();
        finishBusy = null;
        if (ui.screenBusy === busy) ui.screenBusy = null;
      }

      function tick() {
        timer = null;
        var finished;
        try {
          finished = job.step(stepN);
        } catch (e) {
          status.textContent = '計算に失敗しました：' + (e && e.message ? e.message : String(e));
          status.setAttribute('data-sim-status', 'error');
          settle();
          throw e;
        }
        progress.set(job.done, job.total);
        if (finished) {
          draw(job.result().rows);
          settle();
        } else if (!ctx.simHold) {
          timer = setTimeout(tick, 0);
        }
      }

      if (ctx.simHold) {
        // 見本「計算中」：1回分だけ進めて止める
        tick();
        return;
      }
      // 自己テストは計算が終わるのを待ってから測る（src/ui/selftest.js の ui.screenBusy）
      busy = new Promise(function (resolve) { finishBusy = resolve; });
      ui.screenBusy = busy;
      timer = setTimeout(tick, 0);
      return function () {
        clearTimeout(timer);
        timer = null;
        settle();
      };
    },
  });

  // 計算の途中で止めた見た目（進み具合の表示）
  ui.registerPreset('sim', 'running', function () {
    return { simHold: true };
  });

  // 進み具合と表：計算中なら帯と「done / total 人」が job の値どおりで表はまだない。終わったら全部の行の表がある
  ui.registerSelfTest(
    'バランス検証の進み具合と表',
    function (ctx) {
      var root = ctx.root;
      var bad = [];
      var status = root.querySelector('[data-sim-status]');
      var box = root.querySelector('.simprog');
      var cards = root.querySelectorAll('.simrow').length;
      var state = status && status.getAttribute('data-sim-status');
      var cfg = Dopa.config;
      var rowsWanted = Object.keys(cfg.modes).length * cfg.sim.overviewTeammateBonuses.length;
      if (typeof Dopa.sim.overviewJob !== 'function') {
        if (state !== 'done') bad.push('overview の計算が終わっていない（' + state + '）');
        if (cards !== rowsWanted) bad.push('表が ' + cards + ' 行（' + rowsWanted + ' 行のはず）');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : 'overviewJob なし。overview の ' + cards + ' 行' };
      }
      if (!box) return '進み具合の表示がない';
      var done = Number(box.getAttribute('data-done'));
      var total = Number(box.getAttribute('data-total'));
      var bar = box.querySelector('[role="progressbar"]');
      var text = box.querySelector('.simprog__text');
      if (!(total > 0)) bad.push('全体の人数が ' + total);
      if (!bar || bar.getAttribute('aria-valuenow') !== String(done) || bar.getAttribute('aria-valuemax') !== String(total)) bad.push('帯の値が data-done/total と違う');
      if (!text || text.textContent.indexOf(done + ' / ' + total + '人') < 0) bad.push('進み具合の文字が「' + (text && text.textContent) + '」');
      if (state === 'running') {
        if (box.hidden) bad.push('計算中なのに進み具合を隠している');
        if (!(done > 0 && done < total)) bad.push('計算中の進み具合が ' + done + ' / ' + total);
        if (cards !== 0) bad.push('計算中なのに表が ' + cards + ' 行');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '計算中 ' + done + ' / ' + total + '人、表はまだない' };
      }
      if (state !== 'done') bad.push('計算が終わっていない（' + state + '）');
      if (done !== total) bad.push('終わったのに ' + done + ' / ' + total);
      if (!box.hidden) bad.push('終わったのに進み具合を出したまま');
      if (cards !== rowsWanted) bad.push('表が ' + cards + ' 行（' + rowsWanted + ' 行のはず）');
      return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : total + '人の計算が終わり、表が ' + cards + ' 行' };
    },
    { screen: 'sim' },
  );

  // 画面を離れたら計算を止める（clearTimeout）。開いてすぐ離れ、次の番が来ても進まないことを見る
  ui.registerSelfTest(
    'バランス検証は離れたら計算を止める',
    function (ctx) {
      if (typeof Dopa.sim.overviewJob !== 'function') return { ok: true, detail: 'overviewJob なし（分けて計算しない）' };
      if (ui.currentContext() && ui.currentContext().simHold) {
        return { ok: true, detail: '見本「計算中」では調べない' };
      }
      var saved = ui.currentContext();
      ui.show('sim', ui.context());
      var box = ctx.root.querySelector('.simprog');
      var before = box ? box.getAttribute('data-done') : null;
      ui.show('title');
      var busyLeft = ui.screenBusy;
      return new Promise(function (resolve) { setTimeout(resolve, 30); })
        .then(function () {
          var after = box ? box.getAttribute('data-done') : null;
          var bad = [];
          if (!box) bad.push('進み具合の表示がない');
          else if (after !== before) bad.push('離れたあとも計算が進んだ（' + before + ' → ' + after + '）');
          if (busyLeft) bad.push('離れたあとも計算中の印（ui.screenBusy）が残る');
          return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '離れたあと進まない（' + before + '人のまま）' };
        })
        .then(function (r) {
          // 元の画面に戻し、計算が終わるのを待つ（スクリーンショットは終わった表を撮る）
          ui.show('sim', saved);
          return Promise.resolve(ui.screenBusy).then(function () { return r; });
        });
    },
    { screen: 'sim' },
  );
})();
