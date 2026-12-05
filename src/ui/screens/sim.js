// バランス検証（?sim、?screen=sim）。Dopa.sim.overview の9行を表にする（docs/api.md 14節）。
// 人数：?sim=N ならその人数、?sim だけなら config.sim.browser.defaultN、?screen=sim なら config.sim.browser.screenN。
// config に sim.browser がまだなければ人数を渡さず、エンジンの既定に任せる
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function simCount(params) {
    var browser = Dopa.config.sim && Dopa.config.sim.browser;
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

  ui.registerScreen('sim', {
    render: function (root, ctx) {
      var params = ctx.params || {};
      var n = simCount(params);
      var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
      var list = el('div', { class: 'card-list' });
      var status = el('p', { class: 'note', 'data-sim-status': 'running', text: '計算中…' });

      function draw() {
        var report = Dopa.sim.overview({ n: n, seed: seed });
        list.textContent = '';
        report.rows.forEach(function (row) { list.appendChild(rowCard(row)); });
        var first = report.rows[0];
        status.textContent = (first ? first.n : 0) + '人ずつ・seed ' + seed + '・エンジン ' + (Dopa.engine.kind || '?');
        status.setAttribute('data-sim-status', 'done');
      }

      root.appendChild(
        el('section', { class: 'screen' }, [
          ui.head('バランス検証', null, { back: function () { ui.show('title'); } }),
          status,
          el('div', { class: 'body' }, [ui.scrollBox([list], { allowScroll: true })]),
        ]),
      );
      // ?sim（人数が多い）は画面を出してから計算する。?screen=sim（スクリーンショット用）はその場で計算する
      if (params.sim !== null && params.sim !== undefined) {
        var timer = setTimeout(draw, 0);
        return function () { clearTimeout(timer); };
      }
      draw();
    },
  });
})();
