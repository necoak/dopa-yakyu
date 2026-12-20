// 選手名鑑（T-205、T-303）。保存データ（ui.store、storage.js）を見せる。
// 保存した選手の一覧（評価ランク、名前、作成モードの印は通常も含めて付ける D-032、ポジション、ルートと指名順位、総合、特殊能力）、
// 並べ替え（Dopa.view.sortPlayers）、削除（押すと確かめてから消す）、カードを押すと結果カードで詳しく見る。
// V1（M11、T-1104）：詳しい表示のいちばん下は「名鑑へもどる」（主ボタン）で、2回押しの削除はその上に置く。
// 上限は config.save.maxPlayers（100人。M14 の X1、D-153）。いっぱいのとき入団すると「名鑑がいっぱいです」（rosterFull）で
// 入れ替えるか保存しないかを選ぶ（X2）。前の版の決まりで上限を超えて残っている名鑑だけ、古い順に削除を促す帯を出す。
// M6：名鑑に残るのは入団した選手だけ（D-053）。順位は「〇位」だけ（育成・球団は出さない。D-055・D-057）。
// 保存できない状態・読めなかった選手がいるときは、その知らせ（ui.saveNote）を出す。削除はその場で保存する（ui.removePlayer）。
// 長い一覧は .scroll の中だけが動く（画面は data-allow-scroll）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var SORTS = [
    { by: 'new', label: '新しい順' },
    { by: 'old', label: '古い順' },
    { by: 'eval', label: '評価順' },
    { by: 'overall', label: '総合順' },
  ];
  // 「名鑑がいっぱいです」（rosterFull）も同じ並べ替えを使う（M14 の X2、D-154 (1)）
  ui.rosterSorts = SORTS;

  function maxPlayers() {
    return Dopa.config.save.maxPlayers;
  }

  function outcomeText(p) {
    return Dopa.view.routeLabel(p.route, true) + ' ' + Dopa.view.draftRankLabel(p.draftRank);
  }

  // V9（M11、T-1110。D-109、docs/api.md 13節）：名鑑の先頭の記録。
  // 値は Dopa.save.rosterRecords（保存されている選手から数える。新しい保存のキーは作らない）、
  // 見出しは config.result.recordLabels から読む。見るだけで、操作は増やさない。
  // 「大会制覇」は全段階を通して大会のいちばん上の段だった年の通算（段ごとの名前は段階で違うので通算の呼び名は config）
  var RECORD_KEYS = ['count', 'bestOverall', 'bestRank', 'championships'];

  function recordText(key, rec) {
    var v = rec[key];
    if (key === 'bestOverall') return v === null || v === undefined ? '—' : String(Dopa.view.statValue(v));
    if (key === 'bestRank') return v === null || v === undefined ? '—' : Dopa.view.draftRankLabel(v);
    if (key === 'count') return v + '人';
    return v + '回';
  }

  // 中身を入れ直せるようにしておく（選手を消したら記録も数え直す）
  function fillRecords(box) {
    var rec = Dopa.save.rosterRecords(ui.players());
    var labels = Dopa.config.result.recordLabels;
    box.textContent = '';
    RECORD_KEYS.forEach(function (k) {
      box.appendChild(el('div', { class: 'records__item', 'data-record': k }, [
        el('dt', { class: 'records__label', text: labels[k] }),
        el('dd', { class: 'records__value', 'data-nowrap': true, text: recordText(k, rec) }),
      ]));
    });
  }

  function renderDetail(root, ctx, player) {
    var confirm = false;
    function back() {
      ui.show('roster', ui.context({ sortBy: ctx.sortBy }));
    }
    var del = ui.button('この選手を削除', function () {
      if (!confirm) {
        confirm = true;
        del.textContent = 'もう一度押すと削除します';
        del.classList.add('btn--danger');
        return;
      }
      ui.removePlayer(player.id);
      back();
    }, { action: 'delete' });
    // V1（M11、T-1104）：2回押しのボタンには data-confirm を付け、いちばん下には置かない。
    // 下にあるのは確かめの要らない「名鑑へもどる」（左上の「‹」と同じ道。操作は増やさない）
    del.setAttribute('data-confirm', '');
    root.appendChild(
      el('section', { class: 'screen roster', 'data-step': 'detail', 'data-one-screen': true }, [
        ui.head(ui.nameEl('span', null, player.name, 'fit'), '選手名鑑', { back: back }),
        el('div', { class: 'body' }, [ui.scrollBox([ui.resultCard(player)], { allowScroll: true })]),
        ui.foot([del, ui.button('名鑑へもどる', back, { primary: true, action: 'back-list' })]),
      ]),
    );
  }

  function renderList(root, ctx) {
    var sortBy = ctx.sortBy || 'new';
    var armed = null; // 削除を確かめている選手の id
    var listBox = el('div', { class: 'card-list roster__list' });
    var countText = el('span', { class: 'roster__count' });
    var warnBox = el('div', { class: 'roster__warn-box' });
    // V9（M11、T-1110）：名鑑の先頭の記録（draw のたびに数え直す）
    var recordsBox = el('dl', { class: 'records', 'data-records': true });

    var sortButtons = SORTS.map(function (s) {
      return el('button', {
        class: 'seg__btn',
        type: 'button',
        'data-sort': s.by,
        'aria-pressed': String(s.by === sortBy),
        onclick: function () {
          sortBy = s.by;
          armed = null;
          draw();
        },
        text: s.label,
      });
    });

    function card(p) {
      var ev = Dopa.engine.teammateEval(p);
      var isArmed = armed === p.id;
      var open = el('button', {
        class: 'pcard__open',
        type: 'button',
        'aria-label': p.name + 'の結果カードを見る',
        'data-action': 'open',
        onclick: function () {
          renderDetailFrom(p);
        },
      }, [
        el('span', { class: 'pcard__rank' }, [ui.rankBadge(ev.rank, 'rank--big'), el('span', { class: 'pcard__rank-label', 'data-nowrap': true, text: '評価' })]),
        el('span', { class: 'pcard__main' }, [
          el('span', { class: 'pcard__top' }, [
            ui.nameEl('span', 'pcard__name', p.name),
            ui.modeMark(p.mode, { always: true }),
            p.genius ? el('span', { class: 'mini-tag mini-tag--gold', 'data-nowrap': true, text: '天才型' }) : null,
          ]),
          el('span', { class: 'pcard__meta', text: ui.positionLabel(p.position) + '・総合 ' + Dopa.view.statValue(p.overall) + '・' + outcomeText(p) }),
          ui.abilityChips(p.abilities, { inButton: true }),
        ]),
      ]);
      var del = el('button', {
        class: 'icon-btn icon-btn--danger' + (isArmed ? ' icon-btn--armed' : ''),
        type: 'button',
        'aria-label': isArmed ? p.name + 'を削除する（確定）' : p.name + 'を削除',
        'data-action': 'delete',
        onclick: function () {
          if (!isArmed) {
            armed = p.id;
            draw();
            return;
          }
          ui.removePlayer(p.id);
          armed = null;
          draw();
        },
      }, [isArmed ? el('span', { class: 'icon-btn__text', text: '消す' }) : ui.icon('trash')]);
      return el('div', { class: 'card pcard pcard--roster' + (isArmed ? ' pcard--armed' : ''), 'data-player': p.id }, [open, del]);
    }

    function draw() {
      sortButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sort') === sortBy)); });
      fillRecords(recordsBox);
      var all = ui.players();
      var max = maxPlayers();
      countText.textContent = all.length + ' / ' + max + '人';
      countText.classList.toggle('roster__count--over', all.length > max);
      warnBox.textContent = '';
      // 前の版の決まり（上限を超えても足した）で残っている名鑑だけ。消さずに残し、上限以上のあいだは入団のたびに入れ替えを選ぶ（X2）
      if (all.length > max) {
        warnBox.appendChild(
          el('div', { class: 'warn roster__warn', role: 'status' }, [
            el('span', { text: '保存できるのは' + max + '人まで（' + (all.length - max) + '人多い）。減らすまで入団のたびに入れ替えを選びます' }),
            sortBy !== 'old'
              ? ui.button('古い順に並べる', function () {
                  sortBy = 'old';
                  draw();
                }, { small: true, action: 'sort-old' })
              : null,
          ]),
        );
      }
      listBox.textContent = '';
      var players = Dopa.view.sortPlayers(all, sortBy);
      if (players.length === 0) {
        var art = el('span', { class: 'empty__art' }, [ui.ballSvg('empty__ball')]);
        listBox.appendChild(
          el('div', { class: 'empty--box' }, [
            art,
            el('p', { class: 'empty__title', text: 'まだ選手がいません' }),
            el('p', { class: 'empty__text', text: 'ドラフトで指名されて入団した選手が、ここに' + maxPlayers() + '人まで残ります（いっぱいのときは入れ替えを選べます）。残した選手は次からチームメイトにできます' }),
          ]),
        );
        return;
      }
      players.forEach(function (p) {
        listBox.appendChild(card(p));
      });
    }

    function renderDetailFrom(p) {
      root.textContent = '';
      renderDetail(root, { sortBy: sortBy }, p);
    }

    draw();

    root.appendChild(
      el('section', { class: 'screen roster', 'data-step': 'list' }, [
        ui.head('選手名鑑', null, { back: function () { ui.show('title'); } }),
        // V9（M11、T-1110）：名鑑の先頭の記録（入団人数・最高総合・最高順位・大会制覇の通算）
        recordsBox,
        el('div', { class: 'roster__bar' }, [countText, el('span', { class: 'roster__hint', text: 'カードを押すと詳しく見られます' })]),
        // M9 の U11：評価のランクの決め方（数値は書かない）
        el('p', { class: 'roster__eval-note', 'data-eval-note': true, text: '評価＝総合＋伸びしろ（チームメイトにしたときの効き目）' }),
        ui.saveNote(),
        el('div', { class: 'seg', role: 'group', 'aria-label': '並べ替え' }, sortButtons),
        warnBox,
        el('div', { class: 'body' }, [ui.scrollBox([listBox], { allowScroll: true })]),
      ]),
    );
  }

  ui.registerScreen('roster', {
    render: function (root, ctx) {
      if (ctx.detailId) {
        var p = Dopa.save.findPlayer(ui.store || Dopa.save.emptyStore(), ctx.detailId);
        if (p) return renderDetail(root, ctx, p);
      }
      renderList(root, ctx);
    },
  });

  // ---- 見本（?screen=roster&preset=…） ----

  ui.registerPreset('roster', 'empty', function () {
    ui.setPlayers([]);
    return null;
  });

  // 前の版の決まりで上限（maxPlayers）を超えて残っている名鑑。見本の選手を上限+1人ぶん作る（古い順に削除を促す帯が出る）
  ui.registerPreset('roster', 'full', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    ui.setPlayers(ui.fixtures.samplePlayers(seed, maxPlayers() + 1));
    return null;
  });

  // M14 の X1（D-153）：上限ちょうど（maxPlayers＝100人）の名鑑。帯は出ない（次に入団すると rosterFull）
  ui.registerPreset('roster', 'max', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    ui.setPlayers(ui.fixtures.samplePlayers(seed, maxPlayers()));
    return null;
  });

  // V9（M11、T-1110）：先頭の記録の行を見る見本。大会制覇の通算が1以上になる名鑑をさがす
  // （4つの値がそろって、幅320pxでも1行に収まるかを画像で見る）
  ui.registerPreset('roster', 'records', function (params) {
    var seed = params.seed === null || params.seed === undefined ? 1 : params.seed;
    for (var i = 0; i < 6; i++) {
      var list = ui.fixtures.samplePlayers(seed + i * 100, 6);
      if (Dopa.save.rosterRecords(list).championships > 0) {
        ui.setPlayers(list);
        return null;
      }
      if (i === 0) ui.setPlayers(list);
    }
    return ui.sceneMissing('大会制覇のある名鑑');
  });

  // M10（T-1002）：名前が8文字の選手が並ぶ名鑑
  ui.registerPreset('roster', 'long-name', function (params) {
    ui.useLongNames('roster', params);
    return null;
  });

  // 1人を押して結果カードで詳しく見た形
  ui.registerPreset('roster', 'detail', function () {
    var list = Dopa.view.sortPlayers(ui.players(), 'eval');
    return list.length ? { detailId: list[0].id } : null;
  });

  // M16 の Q4（T-1608）：特殊能力をすべて持つ選手（評価のいちばん高い見本の選手に足す）のいる名鑑と、その選手の詳しい表示
  function withAll() {
    var list = ui.players().slice();
    var top = Dopa.view.sortPlayers(list, 'eval')[0];
    if (!top) return null;
    var p = JSON.parse(JSON.stringify(top));
    p.abilities = ui.allAbilities(p.kind, p.abilities);
    // いちばん新しい選手にする（名鑑の既定の並び「新しい順」で先頭に出る）
    p.createdAt = list.reduce(function (m, x) { return Math.max(m, x.createdAt || 0); }, 0) + 1;
    list[list.indexOf(top)] = p;
    ui.setPlayers(list);
    return p;
  }
  ui.registerPreset('roster', 'abilities', function () {
    withAll();
    return null;
  });
  ui.registerPreset('roster', 'detail-abilities', function () {
    var p = withAll();
    return p ? { detailId: p.id } : null;
  });
  // 経歴のいちばん長い見本の選手（大卒社会人など）に特殊能力をすべて足した詳しい表示（低い画面ではカードの中をスクロール。D-130）
  ui.registerPreset('roster', 'detail-long', function (params) {
    var list = ui.fixtures.samplePlayers(params.seed === null || params.seed === undefined ? 1 : params.seed, 40);
    var p = JSON.parse(JSON.stringify(list.reduce(function (a, b) { return b.career.length > a.career.length ? b : a; })));
    p.abilities = ui.allAbilities(p.kind, p.abilities);
    ui.setPlayers([p]);
    return { detailId: p.id };
  });

  // M14 の X5（T-1413）：評価・能力が SS の選手のいる名鑑（ui.ssPlayer）と、その選手の結果カード
  function withSS(params) {
    var ss = ui.ssPlayer(params);
    if (!ss) return null;
    // いちばん新しい選手にする（名鑑の既定の並び「新しい順」で先頭に出る）
    ss.createdAt = ui.players().reduce(function (m, p) { return Math.max(m, p.createdAt || 0); }, 0) + 1;
    ui.setPlayers(ui.players().concat([ss]));
    return ss;
  }
  ui.registerPreset('roster', 'ss', function (params) {
    return withSS(params) ? null : ui.sceneMissing('SS の選手');
  });
  // 詳しい表示はチームメイトの段を除いた選手で見る（チームメイトのいる選手の詳しい表示は、高さ 560px 級で
  // 1画面に収まらない。M14 の前からの課題として PM に報告した。roster:detail の見本もチームメイトなし）
  ui.registerPreset('roster', 'ss-detail', function (params) {
    var ss = withSS(params);
    if (!ss) return ui.sceneMissing('SS の選手');
    ss.teammates = [];
    return { detailId: ss.id };
  });

  // 削除を確かめている形（×を1回押したところ）は自己テストで確かめる

  // 保存データの見本は、メモリの上の入れ物（ui.memoryStorage）を読ませて作る。localStorage には触らない
  function openSample(text, opts) {
    var key = Dopa.config.save.storageKey;
    var init = {};
    if (text !== null && text !== undefined) init[key] = text;
    ui.openStore(ui.memoryStorage(init, opts), key);
  }

  // 読めなかった選手がいる（形の正しくない選手と、同じ id の2人目）。まだ保存していないので、控え（D-039）は次の保存で作る
  function droppedText() {
    var players = ui.players();
    var raw = players.concat([{ v: 1, id: 'broken', name: '' }, players[0]]);
    return Dopa.save.serialize({ v: 1, players: raw });
  }
  ui.registerPreset('roster', 'dropped', function () {
    openSample(droppedText());
    return null;
  });

  // 読めなかった選手がいて、1回保存したあと（元の文字列を .bak に控えた。D-039）
  ui.registerPreset('roster', 'dropped-kept', function () {
    openSample(droppedText());
    ui.persistStore();
    return null;
  });

  // 読めなかった選手がいて、控えを書けなかった（上書きを見送った。D-039）
  ui.registerPreset('roster', 'backupfail', function () {
    openSample(droppedText(), { failSetKey: ui.backupKeyOf(Dopa.config.save.storageKey) });
    ui.persistStore();
    return null;
  });

  // この端末で保存できない（読み出しで例外）。この回に遊んだ選手はメモリの上にいる
  ui.registerPreset('roster', 'nosave', function () {
    var players = ui.players();
    openSample(null, { failGet: true });
    ui.setPlayers(players);
    return null;
  });

  // 新しい版の保存データがあって読めない（上書きしない）。この回に遊んだ選手はメモリの上にいる
  ui.registerPreset('roster', 'locked', function () {
    var players = ui.players().slice(0, 2);
    openSample(JSON.stringify({ v: Dopa.config.save.storeVersion + 1, players: [] }));
    ui.setPlayers(players);
    return null;
  });
})();
