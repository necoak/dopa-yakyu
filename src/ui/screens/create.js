// 選手作成。名前と、投手か野手か（野手は守備位置）を決めて createPlayer を送る。
// 送ったあとは抽選の結果（playerCreated、geniusRevealed、最初の特殊能力）をこの画面で見せ、
// 「つぎへ」でチームメイト選択へ。天才型は金色の見た目で、出る瞬間は溜めてから光る演出（T-403、beats.js）。
// 名前の決まり（文字数など）は持たない。Dopa.engine.validateName の結果を見せるだけ。
// スマホのキーボードが出ても決定ボタンが隠れにくいよう、入力欄は上、決定は下の帯に置き、
// キーボードが出ている間は .app の高さを見えている高さに合わせる（app.js の watchKeyboard）。
// 左上の「‹」（M8、D-070・D-071）：入力 → モード選択、抽選の結果 → 入力は step(state, { type: 'back' })（pending.canBack のときだけ）。
// 結果から戻ったときは入力欄に前の名前と守備位置を入れておく。演出中（ui.screenBusy）は戻らない。
// チームメイト選択から戻ったとき（ctx.still）は、抽選の結果を演出なしの止まった形で出す（演出と音をくり返さない）。
// M10（T-1004）：名前の欄の横の「おまかせ」は Dopa.engine.randomName の名前を入力欄に入れるだけ（step は呼ばない）。
// M12（T-1202。N1・N3）：avoid に「いまの入力欄の値 ＋ 名鑑の全選手の名前」の配列を渡す（ui.omakaseAvoid）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 「投手か野手か」の呼び名（config の kind の識別子に付ける表示名）
  var KIND_LABEL = { pitcher: '投手', batter: '野手' };
  var KIND_ICON = { pitcher: 'glove', batter: 'bat' };
  // 見本（?preset=filled）で入れる名前
  var SAMPLE_NAME = 'ドパ球のエース君';
  // ?name=long なら見本の名前を8文字の見本にする（M10、T-1002）
  function longOr(name) {
    return ui.longNames() ? ui.autoName() : name;
  }

  function kindOf(pos) {
    var p = Dopa.config.player.positions[pos];
    return p ? p.kind : null;
  }

  // 年表の最初の段階（小学）。抽選の結果の局面は state.career がまだないので、config の年表から引く
  function firstStage() {
    return Object.keys(Dopa.config.timeline.stages)[0];
  }

  function canBack(ctx) {
    return !!(ctx.state && ctx.state.pending && ctx.state.pending.canBack === true);
  }

  // 「‹」の付いた見出し（戻れる局面のときだけ「‹」を置く）
  function headWithBack(title, sub, ctx, onBack) {
    return ui.head(title, sub, canBack(ctx) ? { back: onBack } : null);
  }

  // M10（T-1004）：おまかせの名前の seed。確認用の URL・見本・自己テストでは N（?seed、なければ1）+ この画面で押した回数、
  // ふつうは乱数の種（規則ではない）。ゲームの state の乱数には触れない
  var omakaseCount = 0;
  ui.nameSeed = function () {
    if (ui.usesBrowserStorage(location.search)) return Math.floor(Math.random() * 4294967296);
    var n = ui.params && ui.params.seed !== null && ui.params.seed !== undefined ? ui.params.seed : 1;
    return n + omakaseCount++;
  };

  // M12（T-1202。N1・N3、docs/api.md 13節 M12）：おまかせに渡す avoid。いまの入力欄の値と、名鑑（ui.players()）の全選手の名前。
  // 名鑑が読めない・空なら入力欄の値だけ（ui.players() は localStorage が使えなくてもメモリの名鑑を返す。念のため例外も包む）。
  // 同じ名前を出さない・使われていない姓を先に選ぶのはエンジン（randomName）の決まりで、画面は名前を集めて渡すだけ
  ui.omakaseAvoid = function (current) {
    var list = [typeof current === 'string' ? current : ''];
    var players = [];
    try {
      players = ui.players() || [];
    } catch (e) {
      players = [];
    }
    players.forEach(function (p) {
      if (p && typeof p.name === 'string') list.push(p.name);
    });
    return list;
  };

  function renderForm(root, ctx) {
    var pending = ctx.state.pending;
    omakaseCount = 0;
    var max = pending.nameMaxLength;
    var chosen = null; // 守備位置
    var kind = null; // 投手か野手か

    // 種類ごとの守備位置（pending.positions の順を保つ）
    var kinds = [];
    var byKind = {};
    pending.positions.forEach(function (pos) {
      var k = kindOf(pos);
      if (!byKind[k]) {
        byKind[k] = [];
        kinds.push(k);
      }
      byKind[k].push(pos);
    });

    var nameInput = el('input', {
      class: 'input',
      type: 'text',
      id: 'create-name',
      name: 'name',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      placeholder: '例：ドパ太郎',
      'aria-describedby': 'create-name-help',
      onkeydown: function (e) {
        // 「完了」でキーボードを閉じる（決定ボタンが見えるように）
        if (e.key === 'Enter') {
          e.preventDefault();
          nameInput.blur();
        }
      },
    });
    // おまかせ：randomName の名前を入力欄に入れるだけ（step は呼ばない。入れたあとに書き直せる）
    var omakase = el('button', {
      class: 'btn btn--small create__omakase',
      type: 'button',
      'data-action': 'omakase',
      onclick: function () {
        nameInput.value = Dopa.engine.randomName(ui.nameSeed(), ui.omakaseAvoid(nameInput.value));
        update();
      },
    }, [ui.icon('dice'), el('span', { text: 'おまかせ' })]);
    var count = el('span', { class: 'field__count', 'aria-hidden': 'true' });
    var help = el('p', { class: 'field__help', id: 'create-name-help', 'aria-live': 'polite' });

    var submit = ui.button('この選手で決定', function () {
      var v = Dopa.engine.validateName(nameInput.value);
      if (!v.ok || !chosen) return;
      submit.disabled = true;
      if (!ui.act({ type: 'createPlayer', name: v.name, position: chosen }, { stay: 'create' })) update();
    }, { primary: true, disabled: true, action: 'create' });

    // 投手か野手か。その種類の守備位置が1つだけ（投手）なら、押すとその守備位置に決まる
    var kindButtons = kinds.map(function (k) {
      var single = byKind[k].length === 1 ? byKind[k][0] : null;
      var b = el('button', {
        class: 'kind-btn',
        type: 'button',
        'data-kind': k,
        'data-position': single,
        'aria-pressed': 'false',
        onclick: function () {
          kind = k;
          if (single) chosen = single;
          else if (chosen && kindOf(chosen) !== k) chosen = null;
          update();
        },
      }, [ui.icon(KIND_ICON[k] || 'plus'), el('span', { text: KIND_LABEL[k] || k })]);
      return b;
    });

    // 守備位置が2つ以上ある種類（野手）の選択肢。押すとその種類にも切り替わる
    var multiKinds = kinds.filter(function (k) { return byKind[k].length > 1; });
    var posButtons = [];
    var posGroups = multiKinds.map(function (k) {
      var buttons = byKind[k].map(function (pos) {
        var b = el('button', {
          class: 'pos-btn',
          type: 'button',
          'data-position': pos,
          'aria-pressed': 'false',
          onclick: function () {
            kind = k;
            chosen = pos;
            update();
          },
          text: Dopa.ui.positionLabel(pos),
        });
        posButtons.push(b);
        return b;
      });
      return el('div', { class: 'field pos-group', 'data-group': k }, [
        el('p', { class: 'field__label', text: '守備位置（' + (KIND_LABEL[k] || k) + '）' }),
        el('div', { class: 'pos-grid' }, buttons),
      ]);
    });

    var pick = el('p', { class: 'create__pick', 'aria-live': 'polite' });

    function update() {
      var v = Dopa.engine.validateName(nameInput.value);
      var len = Array.from(v.name).length;
      count.textContent = len + '/' + max;
      // 直してほしい誤り（空は「入れてください」で足りるので誤りの色にしない）。'badChar' は改行・タブなどの制御文字（T-308）
      var wrong = v.error === 'tooLong' || v.error === 'badChar';
      count.classList.toggle('field__count--over', v.error === 'tooLong');
      help.textContent = v.error === 'tooLong' ? max + '文字をこえています' : v.error === 'badChar' ? '使えない文字（改行・タブなど）が入っています' : max + '文字まで';
      help.classList.toggle('field__help--error', wrong);
      nameInput.setAttribute('aria-invalid', wrong ? 'true' : 'false');
      kindButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === kind)); });
      posButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-position') === chosen)); });
      posGroups.forEach(function (g) { g.classList.toggle('pos-group--dim', kind !== null && g.getAttribute('data-group') !== kind); });
      if (!chosen) pick.textContent = kind ? '守備位置を選んでください' : '投手か野手かを選んでください';
      else if (!v.ok) pick.textContent = ui.positionLabel(chosen) + '。' + (wrong ? '名前を直してください' : '名前を入れてください');
      else {
        pick.textContent = '';
        pick.appendChild(ui.nameEl('span', null, v.name, 'inline'));
        pick.appendChild(document.createTextNode('（' + ui.positionLabel(chosen) + '）'));
      }
      pick.classList.toggle('create__pick--ready', !!(v.ok && chosen));
      submit.disabled = !(v.ok && chosen);
    }
    nameInput.addEventListener('input', update);

    // 見本（?preset=filled）：名前と守備位置を入れた形
    if (ctx.formName) nameInput.value = ctx.formName;
    if (ctx.formPosition && pending.positions.indexOf(ctx.formPosition) >= 0) {
      chosen = ctx.formPosition;
      kind = kindOf(chosen);
    }
    update();
    // 見本（create:omakase）：描いたあと本物の「おまかせ」を押した形
    if (ctx.omakase) omakase.click();

    root.appendChild(
      el('section', { class: 'screen create' }, [
        headWithBack('選手をつくる', ui.modeLabel(ctx.state.mode) + 'モード', ctx, function () {
          if (ui.screenBusy || !canBack(ctx)) return;
          ui.act({ type: 'back' });
        }),
        el('div', { class: 'body create__body scroll' }, [
          el('div', { class: 'field' }, [
            el('div', { class: 'field__row' }, [el('label', { class: 'field__label', for: 'create-name', text: '名前' }), count]),
            el('div', { class: 'create__name-row' }, [nameInput, omakase]),
            help,
          ]),
          el('div', { class: 'field' }, [
            el('p', { class: 'field__label', text: '投手か野手か' }),
            el('div', { class: 'kind-row' }, kindButtons),
          ]),
        ].concat(posGroups, [
          el('p', { class: 'note create__note', text: '初期能力・成長型・天才型かどうかは、決定したあとの抽選で決まります' }),
        ])),
        el('footer', { class: 'foot create__foot' }, [pick, submit]),
      ]),
    );
  }

  // 天才型の演出（T-403）：金の玉を溜めて（音が上がる）、光って帯がドンと出る。そのあと能力が出る
  var GENIUS_BEATS = [
    { name: 'charge', at: 0, sound: 'start' },
    { name: 'c1', at: 320, sound: 'holdTick', level: 1 },
    { name: 'c2', at: 600, sound: 'holdTick', level: 2 },
    { name: 'c3', at: 840, sound: 'holdTick', level: 3 },
    { name: 'burst', at: 1080, flash: 'homeRun', vib: 'grandSlam', sound: 'grandSlam', reveal: true, climax: true },
    { name: 'stats', at: 1650, sound: 'bigStop' },
  ];

  function renderReveal(root, ctx) {
    var p = ctx.state.player;
    var genius = ui.findEvent(ctx.events, 'geniusRevealed') || (p.genius ? {} : null);
    var style = p.pitcherStyle ? Dopa.config.player.pitcherStyles[p.pitcherStyle].label : null;
    var overall = Dopa.view.overall(p.stats);

    var banner = null;
    if (genius) {
      banner = el('div', { class: 'reveal__banner' });
      banner.innerHTML =
        '<svg class="reveal__burst" viewBox="0 0 100 100" aria-hidden="true">' +
        '<path d="M50 2 L57 36 L90 20 L66 46 L98 56 L63 62 L76 94 L50 70 L24 94 L37 62 L2 56 L34 46 L10 20 L43 36 Z"/>' +
        '</svg>';
      banner.appendChild(el('p', { class: 'reveal__genius', 'data-nowrap': true, text: '天才型' }));
      // 上がり幅の数値（geniusRevealed.initialBonus）は出さない。通常・超接待とも同じ見た目（D-005、D-032）
      banner.appendChild(el('p', { class: 'reveal__genius-sub', 'data-note': true, text: '特別な素質を持って生まれた' }));
      ui.beats.mark(banner, 'burst', 'fx-gone fx-slam');
    }
    var mark = genius ? ui.beats.mark : function (n) { return n; };

    var card = el('div', { class: 'card reveal' + (genius ? ' reveal--genius' : '') }, [
      genius ? ui.beats.until('burst', 'gorb', [el('span', { class: 'gorb__ball', text: '？' })]) : null,
      banner,
      el('div', { class: 'reveal__id' }, [
        ui.nameEl('p', 'reveal__name', p.name, 'fit'),
        el('p', { class: 'reveal__meta', 'data-note': true }, [
          el('span', { class: 'tag tag--pos', text: ui.positionLabel(p.position) }),
          style ? el('span', { class: 'tag', text: style }) : null,
          el('span', { class: 'tag', text: '成長型 ？？？' }),
        ]),
      ]),
      mark(el('div', { class: 'reveal__overall' }, [
        el('span', { class: 'reveal__overall-label', text: '総合' }),
        ui.rankBadge(Dopa.view.rank(overall), 'rank--big'),
        el('span', { class: 'reveal__overall-value', text: String(Dopa.view.statValue(overall)) }),
      ]), 'stats'),
      // M11（V5）：まだ1年目が始まっていないので、球速の km/h は年表の最初の段階（小学）の式で出す
      mark(ui.statList(p.stats, p.kind, { stage: firstStage() }), 'stats'),
      mark(el('div', { class: 'reveal__abilities' }, [
        el('p', { class: 'field__label', text: '最初から持つ特殊能力' }),
        ui.abilityChips(p.abilities, { emptyText: 'なし' }),
      ]), 'stats'),
    ]);
    var head = headWithBack(genius ? '天才型の選手が生まれた！' : '選手が生まれた', '成長型は中学の終わりに分かります', ctx, function () {
      // 演出中は戻らない（演出中のタップは beats.js が早送りにする）
      if (ui.screenBusy || ui.beats.running() || !canBack(ctx)) return;
      ui.act({ type: 'back' }, { stay: 'create', extra: { formName: p.name, formPosition: p.position } });
    });
    if (genius) {
      // 光るまでは見出しで天才型と言わない
      var h = head.querySelector('.head__title');
      h.textContent = '';
      h.appendChild(ui.beats.mark(el('span', { text: '天才型の選手が生まれた！' }), 'burst', 'fx-gone'));
      h.appendChild(el('span', { hidden: true, 'data-fx-until': 'burst', text: '選手が生まれた…？' }));
    }
    var section = root.appendChild(
      el('section', { class: 'screen create', 'data-genius': genius ? '1' : null, 'data-one-screen': true }, [
        head,
        el('div', { class: 'scroll reveal-box' }, [card]),
        ui.foot([ui.button('つぎへ（チームメイト選び）', function () { ui.proceed(); }, { primary: true, action: 'next' })]),
      ]),
    );
    return genius && !ctx.still ? ui.beats.start(section, GENIUS_BEATS, ctx) : null;
  }

  ui.registerScreen('create', {
    render: function (root, ctx) {
      if (!ctx.state) return ui.show('title');
      if (ctx.state.phase === 'create') renderForm(root, ctx);
      else return renderReveal(root, ctx);
    },
  });

  // ---- 見本（?screen=create&preset=…） ----

  function positionFor(state, seed) {
    var list = state.pending.positions;
    return list[Math.abs(seed || 0) % list.length];
  }

  function createWith(state, name, position) {
    var r = Dopa.engine.step(state, { type: 'createPlayer', name: name, position: position });
    ui.game = { state: r.state, events: r.events };
    return r;
  }

  // 名前と守備位置を入れた入力の形（決定ボタンが押せる状態）
  ui.registerPreset('create', 'filled', function () {
    var state = ui.game.state;
    var batter = state.pending.positions.filter(function (pos) { return kindOf(pos) === 'batter'; });
    return { formName: longOr(SAMPLE_NAME), formPosition: batter[batter.length - 1] || state.pending.positions[0] };
  });

  // 名前に使えない文字（タブ）が入った形。誤りの文言と、決定ボタンが押せないことを見る（T-308 の badChar）
  ui.registerPreset('create', 'badchar', function () {
    var state = ui.game.state;
    var batter = state.pending.positions.filter(function (pos) { return kindOf(pos) === 'batter'; });
    return { formName: 'ドパ\t太郎', formPosition: batter[0] || state.pending.positions[0] };
  });

  // 決定したあとの抽選結果
  ui.registerPreset('create', 'reveal', function (params) {
    var state = ui.game.state;
    createWith(state, ui.autoName(), positionFor(state, params.seed));
  });

  // 抽選の結果から「‹」で戻った入力（名前と守備位置が残っている。M8）
  ui.registerPreset('create', 'back-input', function (params) {
    var state = ui.game.state;
    var r = createWith(state, longOr(SAMPLE_NAME), positionFor(state, params.seed));
    var p = r.state.player;
    var b = Dopa.engine.step(r.state, { type: 'back' });
    ui.game = { state: b.state, events: b.events };
    return { formName: p.name, formPosition: p.position };
  });

  // チームメイト選択から「‹」で戻った抽選の結果（同じ選手、演出なしの止まった形。M8）
  ui.registerPreset('create', 'back-result', function (params) {
    var state = ui.game.state;
    createWith(state, ui.autoName(), positionFor(state, params.seed));
    return { still: true };
  });

  // M10（T-1004）：「おまかせ」を押して名前が入った入力
  ui.registerPreset('create', 'omakase', function () {
    return { omakase: true };
  });

  // M12（T-1202。N1・N3）：名鑑に20人いる状態で「おまかせ」を押した形。名鑑の名前は材料の名前（randomName）にして、
  // 姓が20通り使われている形にする（おまかせはその名前と姓を避ける）。名鑑は見本の中だけ（保存しない）
  ui.omakaseRoster = function (seed, count) {
    var base = Dopa.fixtures.samplePlayers(seed, 2);
    var names = [];
    var list = [];
    for (var i = 0; i < count; i++) {
      var name = Dopa.engine.randomName(seed * 1000 + i, names);
      names.push(name);
      var p = JSON.parse(JSON.stringify(base[i % base.length]));
      p.id = p.id + '-m12-' + i;
      p.name = name;
      list.push(p);
    }
    return list;
  };
  var ROSTER_COUNT = 20;
  ui.registerPreset('create', 'omakase-roster', function (params) {
    ui.setPlayers(ui.omakaseRoster(params.seed === null || params.seed === undefined ? 1 : params.seed, ROSTER_COUNT));
    return { omakase: true };
  });

  // M10（T-1004）：タイトルの「前回と同じ設定で」から進んだ抽選の結果（演出のあとの止まった形）
  ui.registerPreset('create', 'last', function (params) {
    var setup = ui.lastPreset(params);
    ui.game = ui.lastGame(Dopa.engine.newGame({ seed: params.seed || 1, now: 0 }).state, setup);
    ui.lastRun = { setup: setup };
    return { still: true };
  });

  // 投手の抽選結果（球速の km/h が付く形。能力名が1行に収まるかを見る）
  ui.registerPreset('create', 'reveal-pitcher', function () {
    var state = ui.game.state;
    var pitcher = state.pending.positions.filter(function (pos) { return kindOf(pos) === 'pitcher'; })[0];
    createWith(state, longOr('速水ハヤテ'), pitcher || state.pending.positions[0]);
  });

  // 天才型が出た抽選結果。seed から順に、天才型が出る seed を探す（見本を作るためだけ）
  var GENIUS_SEARCH = 3000;
  function geniusScene(params) {
    var start = params.seed === null || params.seed === undefined ? 1 : params.seed;
    for (var i = 0; i < GENIUS_SEARCH; i++) {
      var f = ui.fixtures.forScreen('create', start + i);
      if (!f.state || f.state.phase !== 'create') break;
      var r = createWith(f.state, ui.autoName(), positionFor(f.state, start + i));
      if (r.state.player.genius) {
        document.documentElement.setAttribute('data-preset-seed', String(start + i));
        return null;
      }
    }
    ui.loadFixture('create', start);
    createWith(ui.game.state, ui.autoName(), positionFor(ui.game.state, start));
    return null;
  }
  ui.registerPreset('create', 'genius', geniusScene);

  // 天才型の演出（T-403）の途中：金の玉を溜めている最中（fx-genius-charge）と、光って帯が出た瞬間（fx-genius-burst）
  ui.registerPreset('create', 'fx-genius-charge', function (params) {
    geniusScene(params);
    return { fxFreeze: 'c2' };
  });
  ui.registerPreset('create', 'fx-genius-burst', function (params) {
    geniusScene(params);
    return { fxFreeze: 'burst' };
  });
})();
