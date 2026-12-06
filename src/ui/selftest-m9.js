// 自己テスト：立場の3段階・社会人の年数と戦力外・チームメイトの外し方（M9、T-912。D-074〜D-078、docs/api.md 13節）。
// ?selftest のときだけ動く。場面はエンジンの1プレイを自動で進めて探し（ui.findScene）、その state と events を描いた画面を調べる。
// 規則は持たない（画面の表示がエンジンの値と同じかを見るだけ）。終わったら元の状態に戻す。
// チームメイトの「選んだカードをもう一度押すと外す」は selftest-screens.js の「チームメイトの選び方」で調べる（teammates の画面で動く）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  var ROLES = ['regular', 'bench', 'out'];
  // ベンチ外は強豪校で起きやすい（見本の regular:out と同じ探し方）
  var ELITE = { policy: 'smart', mode: 'normal', forcedSchools: { junior: 'elite', high: 'elite', university: 'elite', workHigh: 'elite', workUniv: 'elite' } };

  function app() {
    return document.getElementById('app');
  }

  function q(sel) {
    return app().querySelector(sel);
  }

  function seedOf(ctx) {
    var s = ctx.params && ctx.params.seed;
    return s === null || s === undefined ? 1 : s;
  }

  function snapshot() {
    return { game: ui.game, store: ui.store, backend: ui.saveBackend, status: ui.saveStatus, ctx: ui.currentContext() };
  }

  function restore(saved, ctx) {
    ui.game = saved.game;
    ui.store = saved.store;
    ui.saveBackend = saved.backend;
    ui.saveStatus = saved.status;
    ui.show(ctx.screen || 'title', saved.ctx || undefined);
    ui.beats.skip();
  }

  // 場面を遊んでいる1プレイにして画面を描き、演出を早送りする
  function open(scene, screen) {
    ui.game = { state: scene.state, events: scene.events };
    ui.show(screen || ui.screenFor(scene.state, scene.events));
    ui.beats.skip();
    if (ui.choiceGuard) ui.choiceGuard.release();
  }

  function primary() {
    ui.beats.skip();
    if (ui.choiceGuard) ui.choiceGuard.release();
    var b = q('[data-primary]');
    if (!b || b.disabled) return false;
    b.click();
    ui.beats.skip();
    return true;
  }

  function label(role) {
    return Dopa.view.roleLabel(role);
  }

  // 上の帯の立場の札（プレイ画面）が state.career.role と同じか
  function checkHud(bad, tag) {
    var role = ui.game.state.career.role;
    var reg = q('.phud__regular');
    if (!reg) {
      bad.push(tag + '：上の帯に立場の札がない');
      return;
    }
    if (reg.getAttribute('data-role') !== role) bad.push(tag + '：上の帯の [data-role] ' + reg.getAttribute('data-role') + '（state は ' + role + '）');
    if (reg.textContent !== label(role)) bad.push(tag + '：上の帯の文字「' + reg.textContent + '」（' + label(role) + ' のはず）');
    if (reg.getAttribute('data-regular') !== (role === 'regular' ? '1' : '0')) bad.push(tag + '：上の帯の [data-regular] ' + reg.getAttribute('data-regular'));
  }

  // 帯の札（parts.js の statusBar。出ている画面だけ）
  function checkBadge(bad, tag) {
    var badge = q('.badge[data-role]');
    if (!badge) return;
    var role = ui.game.state.career.role;
    if (badge.getAttribute('data-role') !== role || badge.textContent !== label(role)) bad.push(tag + '：帯の札 ' + badge.getAttribute('data-role') + '「' + badge.textContent + '」（state は ' + role + '）');
  }

  function noHikae(bad, tag) {
    if (app().textContent.indexOf('控え') >= 0) bad.push(tag + 'に「控え」');
  }

  // 年の初めの発表（regular 画面）の場面：立場の判定の結果が want（regular・bench・out）。stageTest(stage) で段階をしぼる
  function roleScene(seed, want, stageTest, play) {
    return ui.findScene({ seed: seed }, {
      play: play,
      match: function (prev, r) {
        if (r.state.phase !== 'spin' || ui.screenFor(r.state, r.events) !== 'regular') return false;
        if (stageTest && !stageTest(r.state.career.stage)) return false;
        var ev = ui.findEvent(r.events, 'regularCheck');
        return !!ev && ev.role === want;
      },
    });
  }

  ui.registerSelfTest(
    '上の帯と年の初めの発表の立場が state と同じ（3通りと小学）',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seen = [];
      var seed = seedOf(ctx);
      try {
        var cases = ROLES.map(function (role) {
          var notKids = function (stage) { return stage !== 'elementary'; };
          return { tag: label(role), role: role, scene: roleScene(seed, role, notKids, role === 'out' ? ELITE : null) };
        });
        cases.push({ tag: '小学', role: null, scene: roleScene(seed, 'bench', function (s) { return s === 'elementary'; }) || roleScene(seed, 'regular', function (s) { return s === 'elementary'; }) });
        cases.forEach(function (c) {
          if (!c.scene) {
            bad.push(c.tag + 'の場面が見つからない');
            return;
          }
          open(c.scene, 'regular');
          var st = ui.game.state;
          var role = st.career.role;
          var ev = ui.findEvent(c.scene.events, 'regularCheck');
          if (c.role && role !== c.role) bad.push(c.tag + '：state の立場 ' + role);
          if (ev.role !== role) bad.push(c.tag + '：発表の立場 ' + ev.role + ' と state の ' + role + ' が違う');
          var sec = q('section.yr');
          if (!sec || sec.getAttribute('data-role') !== role) bad.push(c.tag + '：発表の section の [data-role] ' + (sec ? sec.getAttribute('data-role') : 'なし'));
          var block = q('.yr__regular[data-role]');
          if (!block || block.getAttribute('data-role') !== role) bad.push(c.tag + '：発表の札の [data-role] ' + (block ? block.getAttribute('data-role') : 'なし'));
          else if (block.textContent.indexOf(label(role)) < 0) bad.push(c.tag + '：発表に「' + label(role) + '」がない');
          // ベンチ入りは外れの演出にしない
          if (role === 'bench' && sec && sec.getAttribute('data-mood') === 'lose') bad.push(c.tag + '：ベンチ入りが外れの演出');
          checkBadge(bad, c.tag + 'の発表');
          noHikae(bad, c.tag + 'の発表');
          if (!primary() || ui.currentScreen() !== 'play') {
            bad.push(c.tag + '：発表からプレイ画面へ進めない（' + ui.currentScreen() + '）');
            return;
          }
          checkHud(bad, c.tag + 'のプレイ');
          checkBadge(bad, c.tag + 'のプレイ');
          noHikae(bad, c.tag + 'のプレイ');
          seen.push(c.tag + (c.role ? '' : '（' + label(role) + '）') + ' ' + st.career.stage + st.career.year + '年');
        });
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : seen.join('・') };
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '進学先カードの確率が roleChances と同じ',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var checked = 0;
      var seed = seedOf(ctx);
      try {
        var scene = ui.findScene({ seed: seed }, {
          match: function (prev, r) {
            var p = r.state.pending;
            if (r.state.phase !== 'school' || !p || !p.offers) return false;
            // 確定の学校とそうでない学校がどちらもある場面を先に探す
            return p.offers.some(function (o) { return o.regularBase === null; }) && p.offers.some(function (o) { return o.regularBase !== null; });
          },
        }) || ui.findScene({ seed: seed }, { match: function (prev, r) { return r.state.phase === 'school' && !!r.state.pending; } });
        if (!scene) return '進学先を選ぶ場面が見つからない';
        open(scene, 'school');
        // 段階のまとめから入るときは、主ボタンでカードの画面へ
        if (!q('[data-offer]')) primary();
        var offers = ui.game.state.pending.offers;
        offers.forEach(function (offer) {
          var card = q('[data-offer="' + offer.index + '"]');
          if (!card) {
            bad.push(offer.school.label + 'のカードがない');
            return;
          }
          var rc = offer.roleChances;
          var sum = rc.regular + rc.bench + rc.out;
          if (Math.abs(sum - 1) > 1e-9) bad.push(offer.school.label + '：roleChances の和 ' + sum);
          var reg = card.querySelector('[data-chance="regular"]');
          var up = card.querySelector('[data-chance="benchUp"]');
          if (offer.regularBase === null) {
            if (reg || up) bad.push(offer.school.label + '（確定）に確率が出ている');
            if (card.textContent.indexOf('確定') < 0) bad.push(offer.school.label + '（確定）に「確定」がない');
          } else {
            if (!reg || reg.textContent !== ui.pct(rc.regular)) bad.push(offer.school.label + '：レギュラー ' + (reg ? reg.textContent : 'なし') + '（' + ui.pct(rc.regular) + ' のはず）');
            if (!up || up.textContent !== ui.pct(rc.regular + rc.bench)) bad.push(offer.school.label + '：ベンチ入り以上 ' + (up ? up.textContent : 'なし') + '（' + ui.pct(rc.regular + rc.bench) + ' のはず）');
          }
          // 練習の伸びは offer の値（3つ。確定の学校はレギュラーだけ、貧乏校は出さない）
          var items = card.querySelectorAll('.scard__growth-item');
          var want = typeof offer.growthRegular !== 'number' ? 0 : offer.regularBase === null ? 1 : 3;
          if (items.length !== want) bad.push(offer.school.label + '：練習の伸びが ' + items.length + 'つ（' + want + 'つのはず）');
          checked++;
        });
        noHikae(bad, '進学先');
      } finally {
        restore(saved, ctx);
      }
      return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : checked + '枚のカードの確率が offer.roleChances と同じ' };
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    'ベンチ入りの大会で控えとして出た表示',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seed = seedOf(ctx);
      try {
        var before = ui.findScene({ seed: seed }, {
          play: ELITE,
          match: function (prev, r) {
            var p = r.state.pending;
            return r.state.phase === 'tournament' && !!p && p.type === 'playTournament' && p.role === 'bench';
          },
        });
        var after = ui.findScene({ seed: seed }, {
          play: ELITE,
          match: function (prev, r, action) {
            if (action.type !== 'playTournament') return false;
            var ev = ui.findEvent(r.events, 'tournament');
            return !!ev && ev.role === 'bench';
          },
        });
        if (!before || !after) return '場面が見つからない（大会の前 ' + !!before + '・結果 ' + !!after + '）';
        // U1（T-917）：大会の前の画面はなくした。pending のまま開くと、その場で大会を行って結果を出す
        open(before, 'tournament');
        if (!q('section.tour[data-done="1"]') || !ui.findEvent(ui.game.events, 'tournament')) bad.push('大会の前のまま開いて結果まで進まない');
        else if (!q('.tag--bench[data-role="bench"]')) bad.push('大会の前から進めた結果に「ベンチ入りで出場」の札がない');
        noHikae(bad, '大会の前から進めた結果');
        open(after, 'tournament');
        var ev = ui.findEvent(after.events, 'tournament');
        if (!q('.tag--bench[data-role="bench"]')) bad.push('大会の結果に「ベンチ入りで出場」の札がない');
        if (!q('.tres__bench')) bad.push('大会の結果に伸びと評価が半分の知らせがない');
        if (q('section.tour') && q('section.tour').getAttribute('data-role') !== 'bench') bad.push('大会の結果の section の [data-role]');
        noHikae(bad, '大会の結果');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '大会の前のまま開いても結果まで進み、結果（' + ev.stage + '、伸び ' + ev.growth + '）にベンチ入りの表示' };
      } finally {
        restore(saved, ctx);
      }
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '高卒社会人の指名漏れで「やめる／続ける」が出て、続けると次の年のプレイ画面',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seed = seedOf(ctx);
      try {
        var scene = ui.findScene({ seed: seed }, {
          match: function (prev, r, action) {
            if (action.type !== 'draft') return false;
            var ev = ui.findEvent(r.events, 'draft');
            return !!ev && ev.kind === 'workHigh' && !ev.drafted && r.state.phase === 'draftChoice';
          },
        });
        if (!scene) return '高卒社会人の指名漏れで選ぶ場面が見つからない';
        var p = scene.state.pending;
        var stage = scene.state.career.stage;
        var year = scene.state.career.year;
        open(scene, 'draft');
        var retire = q('[data-choice="retire"]');
        var cont = q('[data-choice="continue"]');
        if (!retire || !cont) {
          bad.push('ボタンがない（やめる ' + !!retire + '・続ける ' + !!cont + '）');
        } else {
          if (cont.textContent.indexOf('続ける') < 0 || cont.textContent.indexOf(String(p.nextYear)) < 0) bad.push('続けるのボタンの文「' + cont.textContent + '」（' + p.nextYear + '年目が入るはず）');
          if (!cont.hasAttribute('data-primary')) bad.push('続けるが主ボタンでない');
          // やめるは2回押し：1回押しても進まない
          var game = ui.game;
          retire.click();
          if (ui.game !== game || ui.currentScreen() !== 'draft') bad.push('やめるを1回押しただけで進んだ');
          retire = q('[data-choice="retire"]');
          if (!retire || !retire.hasAttribute('data-armed')) bad.push('やめるが確かめの形にならない');
          // 確かめを解いて続ける
          open(scene, 'draft');
          if (!primary()) bad.push('続けるが押せない');
          if (ui.currentScreen() === 'regular') primary();
          var st = ui.game.state;
          if (ui.currentScreen() !== 'play') bad.push('続けたあとの画面 ' + ui.currentScreen() + '（play のはず）');
          else checkHud(bad, '続けたあと');
          if (st.phase !== 'spin' || st.career.stage !== stage || st.career.year !== p.nextYear || p.nextYear !== year + 1) {
            bad.push('続けたあと ' + st.phase + '・' + st.career.stage + st.career.year + '年（' + stage + p.nextYear + '年のはず）');
          }
        }
        noHikae(bad, 'ドラフトのあと');
        return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 6).join(' / ') : '社会人' + year + '年目の指名漏れ → やめる（2回押し）・続ける → 社会人' + p.nextYear + '年目のプレイ画面' };
      } finally {
        restore(saved, ctx);
      }
    },
    { screen: 'title' },
  );

  ui.registerSelfTest(
    '戦力外の結果カードに「戦力外で引退」があり名鑑に足されない',
    function (ctx) {
      var saved = snapshot();
      var bad = [];
      var seed = seedOf(ctx);
      try {
        ui.setPlayers([]);
        ui.closeStore(null);
        var scene = ui.findScene({ seed: seed }, {
          seeds: 200,
          match: function (prev, r) {
            return r.state.phase === 'result' && !!r.state.ending && r.state.ending.reason === 'released';
          },
        });
        if (!scene) return '戦力外の場面が見つからない';
        var ending = scene.state.ending;
        var text = Dopa.view.endingLabel(ending);
        open(scene, 'result');
        var sec = q('section.result');
        if (!sec || sec.getAttribute('data-reason') !== 'released') bad.push('section.result の [data-reason] ' + (sec ? sec.getAttribute('data-reason') : 'なし'));
        if (app().textContent.indexOf(text) < 0) bad.push('「' + text + '」がない');
        if (!q('.rrelease')) bad.push('戦力外の知らせがない');
        if (!q('.rcard .career__row')) bad.push('経歴が描かれない');
        if (scene.state.result) bad.push('state.result がある（保存しないはず）');
        if (ui.players().length !== 0) bad.push('名鑑に ' + ui.players().length + '人足された');
        if (scene.state.player && ui.hasPlayer(scene.state.player.id)) bad.push('戦力外の選手が名鑑にいる');
        noHikae(bad, '結果カード');
        var banned = ui.selftestBannedWords(app());
        if (banned.length) bad.push('結果カードに「' + banned.join('・') + '」');
        return { ok: bad.length === 0, detail: bad.length ? bad.join(' / ') : '「' + text + '」（' + ending.release.stage + ending.release.year + '年目・総合 ' + ending.release.overall + '）、名鑑は0人のまま' };
      } finally {
        restore(saved, ctx);
      }
    },
    { screen: 'title' },
  );
})();
