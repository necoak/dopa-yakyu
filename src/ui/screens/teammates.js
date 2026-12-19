// チームメイト選択。保存した選手のカード（評価ランク、特殊能力、自分とのポジションの相性と相性をかけた成長ボーナス、
// 作成モードの印）から最大 pending.max 人。同じ選手は1つの枠にだけ入る（D-067）。選ばずに始めてもよい。
// 評価・相性・ボーナスの合計はエンジンの補助関数（teammateEval、teammateMatch、teammateBonusTotalFor）で求め、UI は倍率を計算しない。
// 操作：カードを押すと空いている枠に入る。選んだカード（[data-picked]、aria-pressed）をもう一度押すか、上の枠を押すと
// その選手が枠から外れ、そのカードをまた選べる（D-077）。
// 左上の「‹」は抽選の結果へ戻る（エンジンは動かさない。create 画面を演出なしの止まった形で出す。D-070・D-071）。
// M13（T-1305、W1。D-121・D-127。docs/api.md 13節 M13 の W1）：
// - 並びは Dopa.view.sortTeammates（相性のあとのボーナス → 評価 → 新しい順。UI は並べ方を持たない）
// - 一覧の上に絞り込みのボタン（Dopa.view.teammateFilters、[data-filter="<id>"]、押されている区分は aria-pressed="true"）。
//   判定は Dopa.view.teammateFilterMatch。見せる札を選ぶだけで、選んだ枠と合計は変えない（見えなくなった選手も選んだまま）。
//   0人なら config.teammates.filterEmpty の文。区分は画面を開くたびに先頭（すべて）に戻す（保存しない）
// - 下の「おすすめで選ぶ」（[data-action="recommend"]、文字は config.teammates.recommendLabel）は
//   Dopa.engine.recommendTeammates の ids で枠を置き換える（そのあとも外したり選び直したりできる）。名鑑が0人なら出さない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var HINT = 'カードを押すと枠に入り、もう一度押すと外れます';

  // 名鑑に残るのは入団した選手だけ（D-053）。順位は「〇位」だけ（D-055・D-057）
  // 投手は型（速球派・技巧派）も添える（どちらも同じポジション。D-068）
  function playerMeta(p) {
    var style = p.pitcherStyle && Dopa.config.player.pitcherStyles[p.pitcherStyle];
    return ui.positionLabel(p.position) + (style ? '（' + style.label + '）' : '') + '・' + Dopa.view.routeLabel(p.route, true) + ' ' + Dopa.view.draftRankLabel(p.draftRank);
  }

  ui.registerScreen('teammates', {
    render: function (root, ctx) {
      if (!ctx.state || !ctx.state.pending || !ctx.state.player) return ui.show('title');
      var me = ctx.state.player;
      var max = ctx.state.pending.max;
      var T = Dopa.config.teammates;
      // メーターの満タン（M16 の Q2 で合計の上限はなくなった。理論上いちばん大きい合計。D-184 (4)）
      var full = Dopa.engine.teammateBonusMax();
      var players = Dopa.view.sortTeammates(me, ctx.players || []);
      var evals = {};
      var matches = {};
      var byId = {};
      players.forEach(function (p) {
        evals[p.id] = Dopa.engine.teammateEval(p);
        matches[p.id] = Dopa.engine.teammateMatch(me, p);
        byId[p.id] = p;
      });

      var picked = []; // 選んだ選手の id（同じ id は1つだけ）
      function pick(p) {
        if (p && byId[p.id] && picked.length < max && picked.indexOf(p.id) < 0) picked.push(p.id);
      }
      (ctx.initialPicks || []).forEach(function (i) { pick(players[i]); });
      // M10（T-1004、P1）：「前回と同じ設定で」なら、前回のチームメイトのうち名鑑にいる選手を選んだ形にする（選び直せる）。
      // 名鑑にいない人の数を知らせる
      var last = !ctx.initialPicks && ui.lastRun ? ui.lastRun.setup : null;
      var lastFound = last ? Dopa.save.lastTeammates({ players: players }, last) : [];
      lastFound.forEach(pick);
      var missing = last ? last.teammates.length - lastFound.length : 0;
      var busy = false;

      // ---- 上の枠 ----
      var slots = [];
      for (var i = 0; i < max; i++) {
        slots.push(
          el('button', {
            class: 'slot',
            type: 'button',
            'data-slot': String(i),
            onclick: (function (index) {
              return function () {
                if (index >= picked.length) return;
                picked.splice(index, 1);
                update();
              };
            })(i),
          }),
        );
      }

      // ---- 合計 ----
      var totalValue = el('span', { class: 'bonus__value' });
      var meterFill = el('span', { class: 'bonus__fill' });
      var bonus = el('div', { class: 'bonus' }, [
        el('div', { class: 'bonus__row' }, [
          el('span', { class: 'bonus__label', text: '成長ボーナス合計' }),
          totalValue,
        ]),
        el('span', { class: 'bonus__meter', 'aria-hidden': 'true' }, [meterFill]),
      ]);
      var hint = el('p', { class: 'tm__hint', 'aria-live': 'polite' });

      function warn(text) {
        hint.textContent = text;
        hint.classList.add('tm__hint--warn');
      }

      // ---- カード ----
      var cards = players.map(function (p) {
        var ev = evals[p.id];
        var m = matches[p.id];
        var card = el('button', {
          class: 'card pcard pcard--pick pcard--' + m.type,
          type: 'button',
          'data-player': p.id,
          'data-match': m.type,
          'aria-pressed': 'false',
          onclick: function () {
            // D-077：選んだカードをもう一度押すと、その選手を枠から外す（同じ選手が2つの枠に入ることはない）
            var at = picked.indexOf(p.id);
            if (at >= 0) {
              picked.splice(at, 1);
              return update();
            }
            if (picked.length >= max) return warn(max + '人までです。選んだカードか上の枠を押すと外せます');
            picked.push(p.id);
            update();
          },
        }, [
          el('span', { class: 'pcard__rank' }, [
            ui.rankBadge(ev.rank, 'rank--big'),
            el('span', { class: 'pcard__rank-label', text: '評価' }),
          ]),
          el('span', { class: 'pcard__main' }, [
            el('span', { class: 'pcard__top' }, [
              ui.nameEl('span', 'pcard__name', p.name),
              ui.modeMark(p.mode),
              p.genius ? el('span', { class: 'mini-tag mini-tag--gold', text: '天才型' }) : null,
            ]),
            el('span', { class: 'pcard__meta', text: playerMeta(p) }),
            el('span', { class: 'pcard__match', 'data-match': m.type, 'data-nowrap': true, text: Dopa.view.teammateMatchLabel(m.type) }),
            ui.abilityChips(p.abilities, { emptyText: '特殊能力なし', inButton: true }),
          ]),
          el('span', { class: 'pcard__side' }, [
            el('span', { class: 'pcard__bonus', 'data-nowrap': true, text: Dopa.view.bonusText(m.bonus) }),
            el('span', { class: 'pcard__base', 'data-nowrap': true, text: '基本' + Dopa.view.bonusText(m.baseBonus) }),
            el('span', { class: 'pcard__picked', 'data-nowrap': true, text: '選択中' }),
          ]),
        ]);
        return card;
      });

      // ---- 絞り込み（M13、W1） ----
      var filters = Dopa.view.teammateFilters();
      // 画面を開くたびに先頭の区分（すべて）。見本だけが ctx.filter で区分を決めて開く
      var filterId = filters.length ? filters[0].id : null;
      filters.forEach(function (f) { if (f.id === ctx.filter) filterId = f.id; });
      var filterButtons = filters.map(function (f) {
        return el('button', {
          class: 'seg__btn tm__filter',
          type: 'button',
          'data-filter': f.id,
          'aria-pressed': 'false',
          onclick: function () {
            if (filterId === f.id) return;
            filterId = f.id;
            applyFilter(true);
          },
          text: f.label,
        });
      });
      var filterEmpty = el('p', { class: 'tm__filter-empty', 'data-filter-empty': true, role: 'status', text: T.filterEmpty });
      var list = el('div', { class: 'card-list' }, cards);
      var listBox = ui.scrollBox([list, filterEmpty]);

      function applyFilter(scrollTop) {
        var shown = 0;
        cards.forEach(function (c) {
          var on = Dopa.view.teammateFilterMatch(me, byId[c.getAttribute('data-player')], filterId);
          c.hidden = !on;
          if (on) shown++;
        });
        filterButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === filterId)); });
        filterEmpty.hidden = shown > 0;
        list.hidden = shown === 0;
        if (scrollTop) listBox.scrollTop = 0;
      }

      // ---- おすすめで選ぶ（M13、W1）。組み合わせはエンジンが決め、UI は枠に入れるだけ ----
      var recommend = players.length
        ? el('button', {
          class: 'btn tm__recommend',
          type: 'button',
          'data-action': 'recommend',
          onclick: function () {
            if (busy) return;
            var r = Dopa.engine.recommendTeammates(me, players, max);
            picked = [];
            r.ids.forEach(function (id) { pick(byId[id]); });
            update();
            hint.textContent = picked.length ? 'おすすめの' + picked.length + '人を入れました。押すと外せます' : HINT;
          },
        }, [ui.icon('spark', 'tm__recommend-icon'), el('span', { text: T.recommendLabel })])
        : null;

      var submit = ui.button('', function () {
        if (busy) return;
        busy = true;
        var chosen = picked.map(function (id) { return byId[id]; });
        var r = ui.act({ type: 'chooseTeammates', teammates: chosen });
        if (!r) busy = false;
        else {
          // M10（T-1004、P5）：1年目が始まった直後に前回の設定を書く（書けなくても遊びは止めない。確認用の URL では書かない）
          ui.lastRun = null;
          ui.writeLastSetup(r.state);
        }
      }, { primary: true, action: 'start' });

      function update() {
        slots.forEach(function (slot, i) {
          slot.textContent = '';
          var p = picked[i] ? byId[picked[i]] : null;
          slot.classList.toggle('slot--filled', !!p);
          if (p) {
            slot.setAttribute('aria-label', (i + 1) + '人目 ' + p.name + '（押すと外す）');
            slot.appendChild(ui.rankBadge(evals[p.id].rank));
            slot.appendChild(ui.nameEl('span', 'slot__name', p.name));
            slot.appendChild(ui.icon('close', 'slot__x'));
          } else {
            slot.setAttribute('aria-label', (i + 1) + '人目 空き');
            slot.appendChild(el('span', { class: 'slot__empty', text: '空き' }));
          }
        });
        cards.forEach(function (c) {
          var on = picked.indexOf(c.getAttribute('data-player')) >= 0;
          // 選んだカードも押せるボタンのまま（押すと外す。D-077）。aria-pressed と [data-picked] で選んだことを示す
          c.setAttribute('aria-pressed', String(on));
          if (on) c.setAttribute('data-picked', '');
          else c.removeAttribute('data-picked');
          c.classList.toggle('pcard--full', picked.length >= max && !on);
        });
        var chosen = picked.map(function (id) { return byId[id]; });
        var total = Dopa.engine.teammateBonusTotalFor(me, chosen);
        totalValue.textContent = Dopa.view.bonusText(total);
        meterFill.style.width = Math.min(100, full > 0 ? (total / full) * 100 : 0) + '%';
        hint.classList.remove('tm__hint--warn');
        hint.textContent = picked.length >= max ? '枠がいっぱいです。選んだカードを押すと外せます' : HINT;
        submit.textContent = picked.length ? picked.length + '人と始める' : 'ひとりで始める';
      }
      update();
      applyFilter(false);
      // 見本（teammates:recommend）：「おすすめで選ぶ」を押した直後の形（押す処理は本物と同じ）
      if (ctx.recommend && recommend) recommend.click();
      // 見本（teammates:unpick）：選んだカードのうち ctx.unpickIndex 番目を、もう一度押して外した形にする（押す処理は本物と同じ）
      if (typeof ctx.unpickIndex === 'number' && picked[ctx.unpickIndex]) {
        var target = picked[ctx.unpickIndex];
        cards.forEach(function (c) { if (c.getAttribute('data-player') === target) c.click(); });
      }

      var body;
      if (cards.length) {
        body = el('div', { class: 'body tm__body' }, [
          el('div', { class: 'slots', role: 'group', 'aria-label': '選んだチームメイト' }, slots),
          bonus,
          hint,
          el('div', { class: 'seg tm__filters', role: 'group', 'aria-label': '守備位置で絞り込む' }, filterButtons),
          listBox,
        ]);
      } else {
        var art = el('div', { class: 'empty__art' });
        art.appendChild(ui.ballSvg('empty__ball'));
        body = el('div', { class: 'body body--center tm__body' }, [
          el('div', { class: 'empty empty--box' }, [
            art,
            // 保存データを読めないときは「まだいない」とは言い切らない（知らせは下の1行）
            el('p', { class: 'empty__title', text: ui.saveProblems().length ? '選べる選手がいません' : '保存した選手はまだいません' }),
          ].concat(
            // 保存データを読めないとき（版違い・壊れている・端末で保存できない）は、その理由に合った文にする（storage.js）
            ui.saveEmptyLines().map(function (t) { return el('p', { class: 'empty__text', text: t }); }),
          )),
          ui.saveNote({ compact: true }),
        ]);
      }

      // 下の列：おすすめ（左）と始める（右）。片手の親指が届く所に並べる
      var footer = ui.foot(recommend ? [recommend, submit] : [submit]);
      if (recommend) footer.classList.add('tm__foot');

      // 「‹」：抽選の結果へ（state は同じ。演出と音はくり返さない）
      function back() {
        if (busy) return;
        ui.show('create', ui.context({ still: true }));
      }

      // M9 の U11：確認用の URL（?seed= だけ。D-043）で開いたときは、この回の選手を名鑑に保存しないことを知らせる
      var seedNote = ui.saveStatus && ui.saveStatus.reason === 'seed'
        ? el('p', { class: 'tm__seed', role: 'note', 'data-seed-note': true }, [ui.icon('info', 'tm__seed-icon'), el('span', { text: '確認用の URL で開いています。この回の選手は名鑑に保存しません' })])
        : null;
      root.appendChild(
        el('section', { class: 'screen teammates' }, [
          ui.head('チームメイトを選ぶ', '自分は' + ui.positionLabel(me.position) + '。同じポジションほど効く', { back: back }),
          seedNote,
          missing > 0 ? el('p', { class: 'tm__seed tm__last-note', role: 'note', 'data-missing': String(missing) }, [ui.icon('info', 'tm__seed-icon'), el('span', null, [el('span', { text: '前回のチームメイトのうち' }), el('span', { text: missing + '人は名鑑にいません' })])]) : null,
          body,
          footer,
        ]),
      );
    },
  });

  // ---- 見本（?screen=teammates&preset=…） ----

  // 見本の名前（見た目の確認用。長い名前と短い名前を混ぜる）
  var SAMPLE_NAMES = ['ドパ太郎', '球野ひかる', 'スライダー健', '剛速球之介丸', '鉄壁まもる', 'ミート一郎', 'あおい', '走れ快足', '晩成の星', '超接待マン'];

  // 入団した選手だけを集める（引退した seed は飛ばす。M6：引退は保存しない）
  var SAMPLE_GUARD = 50;
  function samples(seed, count) {
    var modes = Object.keys(Dopa.config.modes);
    var out = [];
    for (var i = 0; out.length < count && i < count * SAMPLE_GUARD; i++) {
      var n = out.length;
      var r = Dopa.sim.playOne({ seed: (seed >>> 0) + i, now: i + 1, mode: modes[n % modes.length], policy: 'smart' });
      if (!r.saved) continue;
      var p = JSON.parse(JSON.stringify(r.saved));
      p.name = ui.sampleNameOf(SAMPLE_NAMES, n);
      out.push(p);
    }
    return out;
  }

  // 守備位置を決めた見本の選手（M8 の相性の見本）。specs の1つずつについて、seed を1つずつずらして
  // 入団で終わった選手を探す（seed が違うので id も違う）。
  // spec：{ position, mode, style（投手の型）, minBonus・maxBonus（相性の前の値の下限・上限〔未満〕） }
  function samplesFor(seed, specs) {
    var modes = Object.keys(Dopa.config.modes);
    var cursor = seed >>> 0;
    var out = [];
    specs.forEach(function (spec, n) {
      for (var g = 0; g < SAMPLE_GUARD; g++) {
        var i = cursor++;
        var r = Dopa.sim.playOne({ seed: i, now: i + 1, mode: spec.mode || modes[n % modes.length], policy: 'smart', position: spec.position });
        var s = r.saved;
        if (!s) continue;
        if (spec.style && s.pitcherStyle !== spec.style) continue;
        var base = Dopa.engine.teammateEval(s).bonus;
        if (spec.minBonus && base < spec.minBonus) continue;
        if (spec.maxBonus && base >= spec.maxBonus) continue;
        var p = JSON.parse(JSON.stringify(s));
        p.name = ui.sampleNameOf(SAMPLE_NAMES, n);
        out.push(p);
        return;
      }
    });
    return out;
  }

  // 自分の守備位置を決めて作り直した、チームメイト選択の局面（選手作成の仮の状態から createPlayer を送る）
  function meAs(seed, position) {
    var f = ui.fixtures.forScreen('create', seed);
    var r = Dopa.engine.step(f.state, { type: 'createPlayer', name: ui.autoName(), position: position });
    ui.game = { state: r.state, events: r.events };
  }

  // 並べたカードの番号（画面と同じ sortTeammates の並び。自分は ui.game の選手）で選ぶ（ids の選手を枠に入れる）
  function picksOf(players, ids) {
    var sorted = Dopa.view.sortTeammates(ui.game.state.player, players);
    return ids.map(function (id) {
      for (var i = 0; i < sorted.length; i++) if (sorted[i].id === id) return i;
      return -1;
    });
  }

  function seedOf(params) {
    return params.seed === null || params.seed === undefined ? 1 : params.seed;
  }

  function withPlayers(players, picks) {
    ui.setPlayers(players);
    return { players: players, initialPicks: picks || [] };
  }

  // 保存した選手が0人
  ui.registerPreset('teammates', 'empty', function () {
    ui.setPlayers([]);
    return { players: [] };
  });

  // 保存データが読めず（版違い）、選べる選手が0人。メモリの上の入れ物を読ませる（localStorage には触らない）
  ui.registerPreset('teammates', 'locked', function () {
    var key = Dopa.config.save.storageKey;
    var init = {};
    init[key] = JSON.stringify({ v: Dopa.config.save.storeVersion + 1, players: [] });
    ui.openStore(ui.memoryStorage(init), key);
    return { players: [] };
  });

  // M14 の X5（T-1413。D-157 (3)）：評価が SS の選手（ui.ssPlayer）を選んだ形（カードと上の枠に SS）
  ui.registerPreset('teammates', 'ss', function (params) {
    var ss = ui.ssPlayer(params);
    if (!ss) return ui.sceneMissing('SS の選手');
    var players = samples(seedOf(params), 4).concat([ss]);
    return withPlayers(players, picksOf(players, [ss.id]));
  });

  // 3人を選んだ形（3人とも別の選手。D-067）。選んだカードは「選択中」の札と aria-pressed
  ui.registerPreset('teammates', 'picked', function (params) {
    return withPlayers(samples(seedOf(params), 5), [0, 1, 3]);
  });

  // M10（T-1002）：3人を選んだ形で、名前がどれも8文字（幅 320px でも上の枠の名前が1行。入らない分は「…」）
  ui.registerPreset('teammates', 'long-name', function (params) {
    ui.useLongNames('teammates', params);
    return withPlayers(samples(seedOf(params), 5), [0, 1, 3]);
  });

  // M9（D-077）：3人を選んだあと、選んだカードの1枚（2人目）をもう一度押して外した直後（枠が1つ空き、そのカードがまた選べる）。
  // 画面を描いたあとに本物のカードを押す（ctx.afterRender）
  ui.registerPreset('teammates', 'unpick', function (params) {
    var extra = withPlayers(samples(seedOf(params), 5), [0, 1, 3]);
    extra.unpickIndex = 1;
    return extra;
  });

  // 自分が野手（遊撃手）。候補に同じ守備位置・別の守備位置・投手の選手がそろう（相性ごとの倍率とかけたあとのボーナス）
  var ME_BATTER = 'short';
  ui.registerPreset('teammates', 'match-batter', function (params) {
    var seed = seedOf(params);
    meAs(seed, ME_BATTER);
    var players = samplesFor(seed, [
      { position: ME_BATTER },
      { position: 'outfield' },
      { position: 'pitcher' },
      { position: ME_BATTER },
      { position: 'catcher' },
      { position: 'pitcher' },
    ]);
    return withPlayers(players, [0]);
  });

  // 自分が投手。候補に速球派と技巧派の投手（どちらも同じポジション）と野手
  ui.registerPreset('teammates', 'match-pitcher', function (params) {
    var seed = seedOf(params);
    meAs(seed, 'pitcher');
    var players = samplesFor(seed, [
      { position: 'pitcher', style: 'power' },
      { position: 'pitcher', style: 'finesse' },
      { position: 'first' },
      { position: 'outfield' },
      { position: 'pitcher' },
    ]);
    return withPlayers(players, [0]);
  });

  // M16（Q2。D-184 (6)）：同じポジションの SS で「頼れる先輩」を持つ3人を選んだ形（合計がいちばん大きい。メーターが満タン）。
  // SS の見本の選手（ui.ssPlayer）を写して3人にし、頼れる先輩を足す（描くだけの見本。保存しない）。
  // 名前は bonus-max（teammates:max は M14 の X1 の100人の名鑑の見本がすでに使っている）
  var SENIOR = 'reliableSenior';
  ui.registerPreset('teammates', 'bonus-max', function (params) {
    var seed = seedOf(params);
    var ss = ui.ssPlayer(params);
    if (!ss) return ui.sceneMissing('SS の選手');
    meAs(seed, ss.position);
    var three = [0, 1, 2].map(function (i) {
      var p = JSON.parse(JSON.stringify(ss));
      p.id += '-' + i;
      p.name = ui.sampleNameOf(SAMPLE_NAMES, i);
      if (p.abilities.indexOf(SENIOR) < 0) p.abilities.push(SENIOR);
      return p;
    });
    var players = three.concat(samplesFor(seed, [{ position: 'pitcher' }, { position: 'second' }]));
    return withPlayers(players, picksOf(players, three.map(function (p) { return p.id; })));
  });

  // M9 の U11：確認用の ?seed= で開いたチームメイト選択（保存しない旨の知らせ）。保存の状態だけを確認用の形にする
  // （localStorage には触らない。D-043 の ui.closeStore('seed') と同じ）
  ui.registerPreset('teammates', 'seed', function (params) {
    ui.closeStore('seed');
    return withPlayers(samples(seedOf(params), 3), [0]);
  });

  // M10（T-1004）：前回の設定を見本の中の memoryStorage に置き、読み直した LastSetup を返す（localStorage には触らない）。
  // 前回のチームメイトは見本の選手の先頭3人。2人目は名鑑から消しておく（いない人の知らせの見本）
  ui.lastPreset = function (params) {
    var players = samples(seedOf(params), 5);
    var C = Dopa.config;
    var setup = { v: C.save.lastSetup.version, mode: 'easy', name: ui.autoName(), position: 'short', teammates: players.slice(0, 3).map(function (p) { return p.id; }) };
    ui.setPlayers(players.filter(function (p, i) { return i !== 1; }));
    var init = {};
    init[ui.prefKeyOf('last')] = Dopa.save.serializeLastSetup(setup);
    // 書き込みは受け付けない（ほかの自己テストが遊んでも、見本の前回の設定を上書きしない）
    ui.lastStorage = ui.memoryStorage(init, { failSet: true });
    return ui.readLastSetup();
  };

  // M10（T-1004）：前回と同じ設定で進んだチームメイト選択（名鑑にいる2人が選ばれ、いない1人の知らせ）
  ui.registerPreset('teammates', 'last', function (params) {
    var setup = ui.lastPreset(params);
    ui.game = ui.lastGame(Dopa.engine.newGame({ seed: seedOf(params), now: 0 }).state, setup);
    ui.lastRun = { setup: setup };
    return null;
  });

  // ---- M13（T-1305、W1）：絞り込みとおすすめの見本 ----

  // 内野で絞り込んだ形（自分は遊撃手）。選んだ2人のうち外野手は絞り込みで見えなくなるが、枠と合計はそのまま
  var FILTER_ME = 'short';
  ui.registerPreset('teammates', 'filter-infield', function (params) {
    var seed = seedOf(params);
    meAs(seed, FILTER_ME);
    var players = samplesFor(seed, [
      { position: FILTER_ME },
      { position: 'outfield' },
      { position: 'pitcher' },
      { position: 'second' },
      { position: 'catcher' },
      { position: 'first' },
      { position: 'outfield' },
      { position: 'third' },
    ]);
    var extra = withPlayers(players, picksOf(players, [players[1].id, players[3].id]));
    extra.filter = 'infield';
    return extra;
  });

  // 絞り込んだ結果が0人（捕手のいない名鑑で「捕手」）。選んだ1人は見えないが枠と合計に残る
  ui.registerPreset('teammates', 'filter-empty', function (params) {
    var seed = seedOf(params);
    meAs(seed, 'pitcher');
    var players = samplesFor(seed, [
      { position: 'pitcher' },
      { position: 'short' },
      { position: 'outfield' },
      { position: 'first' },
    ]);
    var extra = withPlayers(players, [0]);
    extra.filter = 'catcher';
    return extra;
  });

  // 「おすすめで選ぶ」を押した直後（recommendTeammates の ids が枠に入る。押す処理は本物と同じ）
  var RECOMMEND_COUNT = 8;
  ui.registerPreset('teammates', 'recommend', function (params) {
    var extra = withPlayers(samples(seedOf(params), RECOMMEND_COUNT));
    extra.recommend = true;
    return extra;
  });

  // M16 の Q4（T-1608）：特殊能力をすべて持つ選手（並びの先頭の選手に見本のために足す）
  ui.registerPreset('teammates', 'abilities', function (params) {
    var players = samples(seedOf(params), 5);
    var top = Dopa.view.sortTeammates(ui.game.state.player, players)[0];
    top.abilities = ui.allAbilities(top.kind, top.abilities);
    return withPlayers(players, []);
  });

  // 保存した選手が多い（20人）
  var MANY = 20;
  ui.registerPreset('teammates', 'many', function (params) {
    return withPlayers(samples(seedOf(params), MANY), [1]);
  });

  // M14 の X1（D-153）：名鑑が上限ちょうど（config.save.maxPlayers＝100人）。1人を選んだ形。
  // 人数が多いので、見本の選手はエンジンの見本（Dopa.fixtures.samplePlayers。名前は config の見本の名前）で作る
  ui.registerPreset('teammates', 'max', function (params) {
    return withPlayers(ui.fixtures.samplePlayers(seedOf(params) + 1000, Dopa.config.save.maxPlayers), [1]);
  });
})();
