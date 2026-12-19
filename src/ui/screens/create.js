// 選手作成。名前と、投手か野手か（野手は守備位置）を決めて createPlayer を送る。
// 送ったあとは抽選の結果（playerCreated、geniusRevealed、最初の特殊能力）をこの画面で見せ、
// 「つぎへ」でチームメイト選択へ。天才型は金色の見た目で、出る瞬間は素質のリールを金まで溜めてから光る演出（T-403・T-1410、beats.js）。
// 名前の決まり（文字数など）は持たない。Dopa.engine.validateName の結果を見せるだけ。
// スマホのキーボードが出ても決定ボタンが隠れにくいよう、入力欄は上、決定は下の帯に置き、
// キーボードが出ている間は .app の高さを見えている高さに合わせる（app.js の watchKeyboard）。
// 左上の「‹」（M8、D-070・D-071）：入力 → モード選択、抽選の結果 → 入力は step(state, { type: 'back' })（pending.canBack のときだけ）。
// 結果から戻ったときは入力欄に前の名前と守備位置を入れておく。演出中（ui.screenBusy）は戻らない。
// チームメイト選択から戻ったとき（ctx.still）は、抽選の結果を演出なしの止まった形で出す（演出と音をくり返さない）。
// M10（T-1004）：名前の欄の横の「おまかせ」は Dopa.engine.randomName の名前を入力欄に入れるだけ（step は呼ばない）。
// M12（T-1202。N1・N3）：avoid に「いまの入力欄の値 ＋ 名鑑の全選手の名前」の配列を渡す（ui.omakaseAvoid）。
// M14（T-1410。X3、D-154 (2)・D-156）：抽選の結果は能力ごとのリールが回って順に止まる（ui.drawFx。beats.js の拍）。
// 「引き直す」は step(state, { type: 'reroll' }) を送り、返ってきた events でリールをもう一度回す。
// M16（Q1。D-183 (5)・D-188 (5)、docs/api.md 20.5）：回数の上限なし。押せるかは pending.canReroll、何回目かは pending.rerolls
// （画面で数えない）。回っている間に押すと今の演出を止めて次を引く（天才型の演出の途中だけは止めて見せるだけ）。
// 天才型の結果が止まった形になってから config.player.reroll.guardAfterGeniusMs は受け付けない。
// 「演出なし」の切り替え（pref 名 drawFx、'off' で演出なし。ui.drawPref）：オンならリールを回さず止まった形と短い札だけ。
// 言葉の注意：pref の drawFx と、下の演出の部品 ui.drawFx（MS・level・colors・beats）は別もの（D-188 (5)）。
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

  // ---- 抽選のリール（M14 の X3。T-1410、D-154 (2)、docs/api.md 18.8） ----
  // 抽選の結果（createPlayer・reroll の events）はもう決まっていて、画面は描き終えている。ここでは描いた能力の上に
  // 回るリールを重ね、能力ごとに順に止めて数値とランクを出す（beats.js の拍。長押し・タップの早送り、動きを減らす設定、
  // ui.screenBusy はそちらの決まり）。成長型のリールは「？」で止まる（中学の終わりまで伏せる）。
  // 素質のリール（特殊能力の欄）は W5 と同じ期待度の色で溜め、天才型は金まで上げてから今の金色の演出（帯がドンと出る）につなぐ。
  // 色と結果の対応（見せ方の区別。ui.drawFx.level）：天才型 2（青→緑→赤→金）、天才型でなく最初から才・レアを持つ 1（青→緑→赤）、
  // ほか（なし・マイナスだけ）0（溜めない）。色の並びは ui.playShow.COLORS・FINAL_BY_LEVEL（W5 と同じ。ガセはない）
  var DRAW_MS = { first: 380, step: 120, overall: 140, gap: 100, hold: [0, 600, 880], settle: 600 };
  // 回るリールに流す見た目だけの数字の数
  var ROLL_ITEMS = 6;
  // 成長型のリールに流す文字（伏せたまま。早熟・普通・晩成の名前は流さない）
  var GROWTH_ROLL = ['？？？', '・・・'];

  function drawLevel(events, p) {
    var created = ui.findEvent(events, 'playerCreated');
    var genius = created ? !!ui.findEvent(events, 'geniusRevealed') : !!p.genius;
    if (genius) return 2;
    var list = created
      ? (events || []).filter(function (e) { return e && e.type === 'abilityGained'; }).map(function (e) { return e.ability; })
      : p.abilities || [];
    return list.some(function (a) {
      var k = Dopa.view.abilityKind(typeof a === 'string' ? a : a.id);
      return k === 'talent' || k === 'rare';
    }) ? 1 : 0;
  }

  function drawColors(level) {
    var P = ui.playShow;
    var fin = P.FINAL_BY_LEVEL[level];
    return fin ? P.COLORS.slice(0, P.COLORS.indexOf(fin) + 1) : [];
  }

  // 拍の表（normal の時刻。動きを減らす設定では beats.js が縮める）。n は能力の数、section は色の印を付ける先
  function drawBeats(n, level, section) {
    var T = DRAW_MS;
    var beats = [{ name: 'spin', at: 0, sound: 'start' }];
    for (var i = 0; i < n; i++) beats.push({ name: 's' + i, at: T.first + i * T.step, sound: 'stop' });
    var at = T.first + (n - 1) * T.step + T.overall;
    beats.push({ name: 'ov', at: at, sound: 'bigStop' });
    at += T.gap;
    var colors = drawColors(level);
    colors.forEach(function (c, k) {
      beats.push({
        name: 'c' + k,
        at: at + Math.floor((T.hold[level] * k) / colors.length),
        sound: 'colorUp',
        level: k + 1,
        fn: section ? function () {
          section.setAttribute('data-fx-color', c);
          var g = section.querySelector('.greel');
          if (g) g.setAttribute('data-fx-color', c);
        } : null,
      });
    });
    var burst = { name: 'burst', at: at + (T.hold[level] || 0), sound: level ? 'bigStop' : 'stop', reveal: true };
    if (level === 2) {
      burst.flash = 'homeRun';
      burst.vib = 'grandSlam';
      burst.sound = 'grandSlam';
      burst.climax = true;
    }
    beats.push(burst);
    return beats;
  }

  ui.drawFx = {
    MS: DRAW_MS,
    level: drawLevel,
    colors: drawColors,
    beats: drawBeats,
    // 1回の抽選の演出の長さ（normal。最後の拍 + 落ち着くまで）
    total: function (n, level) {
      var b = drawBeats(n, level, null);
      return b[b.length - 1].at + DRAW_MS.settle;
    },
  };

  // 回るリール（拍 name まで出す。描いたときは hidden、演出の間だけ出る）。labels は流す文字
  function roll(name, cls, labels) {
    return ui.beats.until(name, 'sroll ' + cls, [el('span', { class: 'sroll__strip' }, labels.concat(labels).map(function (t) {
      return el('span', { text: t });
    }))]);
  }

  function rollNums(i) {
    var out = [];
    for (var k = 0; k < ROLL_ITEMS; k++) out.push(String(10 + ((i * 37 + k * 23) % 90)));
    return out;
  }

  function reelStats(list) {
    Array.prototype.forEach.call(list.children, function (li, i) {
      li.className += ' stat--reel';
      Array.prototype.forEach.call(li.querySelectorAll('.rank, .stat__value, .stat__kmh'), function (n) { ui.beats.mark(n, 's' + i, 'fx-slam'); });
      li.appendChild(roll('s' + i, 'sroll--stat', rollNums(i)));
    });
    return list;
  }

  // 「演出なし」（pref drawFx。'off' で演出なし。読めなければ演出あり、書けなければこのページのあいだだけ覚える）。
  // 見本・自己テストは pref を読まない（storage.js の決まりで ?screen・?selftest では読めない。見本は ctx.drawFx で決める）
  var fxPref = null;
  ui.drawPref = {
    off: function () {
      if (fxPref === null) fxPref = ui.readPref('drawFx') === 'off' ? 'off' : 'on';
      return fxPref === 'off';
    },
    set: function (off, storage) {
      fxPref = off ? 'off' : 'on';
      return ui.writePref('drawFx', fxPref, storage);
    },
    reset: function () {
      fxPref = null;
    },
  };

  ui.rerollGuard = { release: function () {} };

  // 止まった形のときの短い札（天才型・最初から才かレア）と、鳴らす音（1つ）
  var HIT_TAG = [null, '特殊能力！', '天才型！'];
  var HIT_SOUND = ['stop', 'bigStop', 'homeRun'];

  // 「引き直す」。押せるかは pending.canReroll、何回目かは pending.rerolls（0 なら出さない）。押せないなら「引き直しは終わり」
  function rerollButton(ctx, onPress) {
    var pending = ctx.state.pending || {};
    if (typeof pending.canReroll !== 'boolean') return null;
    var can = pending.canReroll;
    var n = pending.rerolls || 0;
    return el('button', {
      class: 'btn create__reroll',
      type: 'button',
      'data-action': 'reroll',
      'data-rerolls': String(n),
      'data-fx-pass': can ? 'on' : null,
      disabled: can ? null : true,
      onclick: onPress,
    }, [can ? ui.icon('dice') : null, el('span', { class: 'btn__two' }, can
      ? [el('span', { text: '引き直す' }), n ? el('span', { class: 'btn__sub create__count', text: n + '回目' }) : null]
      : [el('span', { text: '引き直しは' }), el('span', { class: 'btn__sub', text: '終わり' })])]);
  }

  // 「演出なし」の切り替え（回っている間も押せる。オンにしたら今の演出はその場で止まった形にする）
  function fxSwitch() {
    var b = el('button', {
      class: 'fx-switch',
      type: 'button',
      'data-action': 'draw-fx',
      'data-fx-pass': 'on',
      'aria-pressed': String(ui.drawPref.off()),
      onclick: function () {
        var off = !ui.drawPref.off();
        ui.drawPref.set(off);
        b.setAttribute('aria-pressed', String(off));
        if (off) ui.beats.skip();
      },
    }, [el('span', { class: 'fx-switch__knob', 'aria-hidden': 'true' }), el('span', { class: 'fx-switch__label', 'data-nowrap': true, text: '演出なし' })]);
    return b;
  }

  function renderReveal(root, ctx) {
    var p = ctx.state.player;
    var level = drawLevel(ctx.events, p);
    var genius = level === 2;
    var style = p.pitcherStyle ? Dopa.config.player.pitcherStyles[p.pitcherStyle].label : null;
    var overall = Dopa.view.overall(p.stats);
    var mark = ui.beats.mark;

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
      mark(banner, 'burst', 'fx-gone fx-slam');
    }

    var list = reelStats(ui.statList(p.stats, p.kind, { stage: firstStage() }));
    var abilityLabel = el('p', { class: 'field__label' }, ['最初から持つ特殊能力']);
    var card = el('div', { class: 'card reveal' + (genius ? ' reveal--genius' : '') }, [
      banner,
      el('div', { class: 'reveal__id' }, [
        ui.nameEl('p', 'reveal__name', p.name, 'fit'),
        el('p', { class: 'reveal__meta', 'data-note': true }, [
          el('span', { class: 'tag tag--pos', text: ui.positionLabel(p.position) }),
          style ? el('span', { class: 'tag', text: style }) : null,
          el('span', { class: 'tag tag--growth', 'data-growth': '?' }, [
            '成長型 ',
            mark(el('span', { text: '？？？' }), 'ov'),
            roll('ov', 'sroll--tag', GROWTH_ROLL),
          ]),
        ]),
      ]),
      el('div', { class: 'reveal__overall' }, [
        el('span', { class: 'reveal__overall-label', text: '総合' }),
        el('span', { class: 'reveal__ov' }, [
          mark(ui.rankBadge(Dopa.view.rank(overall), 'rank--big'), 'ov', 'fx-slam'),
          mark(el('span', { class: 'reveal__overall-value', text: String(Dopa.view.statValue(overall)) }), 'ov', 'fx-slam'),
          roll('ov', 'sroll--big', rollNums(ROLL_ITEMS)),
        ]),
      ]),
      list,
      el('div', { class: 'reveal__abilities' }, [
        abilityLabel,
        ui.beats.until('burst', 'greel', [el('span', { class: 'sroll__strip' }, ['？', '★', '？', '★'].map(function (t) { return el('span', { text: t }); }))]),
        mark(ui.abilityChips(p.abilities, { emptyText: 'なし' }), 'burst', 'fx-gone fx-slam'),
      ]),
    ]);
    var head = headWithBack(genius ? '天才型の選手が生まれた！' : '選手が生まれた', '成長型は中学の終わりに分かります', ctx, function () {
      // 演出中は戻らない（演出中のタップは beats.js が早送りにする）
      if (ui.screenBusy || ui.beats.running() || !canBack(ctx)) return;
      ui.act({ type: 'back' }, { stay: 'create', extra: { formName: p.name, formPosition: p.position } });
    });
    if (genius) {
      // 光るまでは見出しで天才型と言わない（ほかの選手と同じ見出し）
      var h = head.querySelector('.head__title');
      h.textContent = '';
      h.appendChild(mark(el('span', { text: '天才型の選手が生まれた！' }), 'burst', 'fx-gone'));
      h.appendChild(el('span', { hidden: true, 'data-fx-until': 'burst', text: '選手が生まれた' }));
    }
    var next = el('button', { class: 'btn btn--primary', type: 'button', 'data-primary': true, 'data-action': 'next', onclick: function () { ui.proceed(); } }, [
      el('span', { class: 'btn__two' }, [el('span', { text: 'つぎへ' }), el('span', { class: 'btn__sub', text: '（チームメイト選び）' })]),
    ]);
    // 天才型の直後の守り：止まった形になった時刻から guardAfterGeniusMs は「引き直す」を受け付けない（見た目は変えない）
    var guardMs = Dopa.config.player.reroll.guardAfterGeniusMs || 0;
    var guardUntil = 0;
    var timer = null;
    var stop = null;
    // 守りを解く（自己テストが天才型の直後を待たずに続けて押すため。draft.js の ui.choiceGuard.release と同じ考え）
    ui.rerollGuard.release = function () {
      guardUntil = 0;
      if (reroll) reroll.removeAttribute('data-guard');
    };
    function settled() {
      if (genius && guardMs) guardUntil = Date.now() + guardMs;
      if (reroll && guardUntil) {
        reroll.setAttribute('data-guard', '');
        timer = setTimeout(function () { reroll.removeAttribute('data-guard'); }, guardMs);
      }
    }
    var reroll = rerollButton(ctx, function () {
      var pending = ui.game.state.pending;
      if (!pending || !pending.canReroll || Date.now() < guardUntil) return;
      // 回っている間でも押せる：今の演出と音を止めて次を引く（演出の後片付けは描き直しの cleanup）
      ui.sound.cut();
      reroll.disabled = true;
      if (!ui.act({ type: 'reroll' }, { stay: 'create' })) reroll.disabled = false;
    });
    // 天才型の演出の途中の「引き直す」は流さず、ほかの所のタップと同じく最後まで飛ばすだけ（そこから守りの間を数える）
    if (reroll && genius) reroll.removeAttribute('data-fx-pass');
    if (ctx.drawFx) ui.drawPref.set(ctx.drawFx === 'off', null);
    var section = root.appendChild(
      el('section', { class: 'screen create', 'data-genius': genius ? '1' : null, 'data-draw-level': String(level), 'data-one-screen': true }, [
        head,
        el('div', { class: 'scroll reveal-box' }, [card]),
        el('footer', { class: 'foot' + (reroll ? ' foot--row' : '') }, reroll ? [reroll, fxSwitch(), next] : [next]),
      ]),
    );
    function cleanup() {
      clearTimeout(timer);
      if (stop) stop();
    }
    if (ctx.still) return cleanup;
    if (ui.drawPref.off()) {
      // 演出なし：回さずに止まった形。当たりは短い札（色と文字）、音は1つ
      section.setAttribute('data-draw-quick', '');
      if (HIT_TAG[level]) abilityLabel.appendChild(el('span', { class: 'draw-hit draw-hit--' + level, 'data-nowrap': true, text: HIT_TAG[level] }));
      ui.sound.play(HIT_SOUND[level]);
      settled();
      return cleanup;
    }
    var beats = drawBeats(list.children.length, level, section);
    stop = ui.beats.start(section, beats, ctx, DRAW_MS.settle);
    section.addEventListener('fxend', settled);
    return cleanup;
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

  // 抽選の結果が pred に合う seed を、seed から順に探す（見本を作るためだけ）。見つからなければ seed のまま
  var SCENE_SEARCH = 3000;
  function findScene(params, pred) {
    var start = params.seed === null || params.seed === undefined ? 1 : params.seed;
    for (var i = 0; i < SCENE_SEARCH; i++) {
      var f = ui.fixtures.forScreen('create', start + i);
      if (!f.state || f.state.phase !== 'create') break;
      var r = createWith(f.state, ui.autoName(), positionFor(f.state, start + i));
      if (pred(r)) {
        document.documentElement.setAttribute('data-preset-seed', String(start + i));
        return null;
      }
    }
    ui.loadFixture('create', start);
    createWith(ui.game.state, ui.autoName(), positionFor(ui.game.state, start));
    return null;
  }
  function geniusScene(params) {
    return findScene(params, function (r) { return r.state.player.genius; });
  }
  function talentScene(params) {
    return findScene(params, function (r) { return drawLevel(r.events, r.state.player) === 1; });
  }
  ui.registerPreset('create', 'genius', geniusScene);

  // 天才型の演出の途中：素質のリールを金まで溜めている最中（fx-genius-charge）と、光って帯が出た瞬間（fx-genius-burst）
  ui.registerPreset('create', 'fx-genius-charge', function (params) {
    geniusScene(params);
    return { fxFreeze: 'c3' };
  });
  ui.registerPreset('create', 'fx-genius-burst', function (params) {
    geniusScene(params);
    return { fxFreeze: 'burst' };
  });

  // ---- M14 の X3（T-1410）：抽選のリールと引き直し ----
  // リールの途中（左上から3本止まり、残りは回っている）
  ui.registerPreset('create', 'reel-spin', function (params) {
    createWith(ui.game.state, ui.autoName(), positionFor(ui.game.state, params.seed));
    return { fxFreeze: 's2' };
  });
  // 天才型でなく最初から才を持つ抽選（素質のリールが赤まで溜まって止まる）。止まった形と、赤で溜めている途中
  ui.registerPreset('create', 'talent', talentScene);
  ui.registerPreset('create', 'fx-talent-hold', function (params) {
    talentScene(params);
    return { fxFreeze: 'c2' };
  });
  // 引き直しを n 回使った抽選の結果（step(state, { type: 'reroll' }) の events。M16 は何回でも引けるので「何回目」が出る）
  function rerolled(params, n) {
    createWith(ui.game.state, ui.autoName(), positionFor(ui.game.state, params.seed));
    for (var i = 0; i < n && ui.game.state.pending.canReroll; i++) ui.game = Dopa.engine.step(ui.game.state, { type: 'reroll' });
  }
  ui.registerPreset('create', 'rerolled', function (params) {
    rerolled(params, 1);
  });
  // M16（Q1）：何回も引き直した形（2桁の「何回目」が「引き直す」の下に出る）
  var MANY_REROLLS = 12;
  ui.registerPreset('create', 'reroll-many', function (params) {
    rerolled(params, MANY_REROLLS);
  });
  // M16（Q1）：「演出なし」がオンの抽選の結果（見本の引数で作る。pref は読まない）。ふつうの選手と、天才型（短い札「天才型！」）
  ui.registerPreset('create', 'nofx', function (params) {
    createWith(ui.game.state, ui.autoName(), positionFor(ui.game.state, params.seed));
    return { drawFx: 'off' };
  });
  ui.registerPreset('create', 'nofx-genius', function (params) {
    geniusScene(params);
    return { drawFx: 'off' };
  });
  // 1回引き直してから入力に戻り、同じ名前と守備位置で作り直した抽選の結果（同じ選手、「何回目」は戻る前のまま。D-156）
  ui.registerPreset('create', 'reroll-back', function (params) {
    rerolled(params, 1);
    var p = ui.game.state.player;
    var b = Dopa.engine.step(ui.game.state, { type: 'back' });
    createWith(b.state, p.name, p.position);
  });
})();
