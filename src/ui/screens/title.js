// タイトル画面。ロゴとメニュー（はじめる、選手名鑑、遊び方）と、画面の下に小さくバージョン（M7）。
// M10（T-1004）：前回の設定（ui.readLastSetup）が読めたときだけ「はじめる」の下に「前回と同じ設定で」（ui.startWithLast）。
// M17（T-1703）：バージョンの上に、開いている場所で出し分けるドパシリーズの案内（ui.series。出さない場所では何も置かない）。
(function () {
  'use strict';
  var ui = globalThis.Dopa.ui;
  var el = ui.el;

  // ロゴの後ろの絵：内野のダイヤモンドと、光の筋（飾り。読み上げない）
  var FIELD_SVG =
    '<svg class="title__field" viewBox="0 0 200 200" aria-hidden="true">' +
    '<g class="title__rays">' +
    '<path d="M100 100 L92 0 L108 0 Z"/><path d="M100 100 L200 92 L200 108 Z"/>' +
    '<path d="M100 100 L108 200 L92 200 Z"/><path d="M100 100 L0 108 L0 92 Z"/>' +
    '<path d="M100 100 L170 18 L182 30 Z"/><path d="M100 100 L182 170 L170 182 Z"/>' +
    '<path d="M100 100 L30 182 L18 170 Z"/><path d="M100 100 L18 30 L30 18 Z"/>' +
    '</g>' +
    '<path d="M100 38 L162 100 L100 162 L38 100 Z" fill="#c98a4b" opacity="0.55"/>' +
    '<path d="M100 56 L144 100 L100 144 L56 100 Z" fill="#2f9e5a"/>' +
    '<rect x="94" y="32" width="12" height="12" transform="rotate(45 100 38)" fill="#fbfbf7"/>' +
    '<rect x="156" y="94" width="12" height="12" transform="rotate(45 162 100)" fill="#fbfbf7"/>' +
    '<rect x="32" y="94" width="12" height="12" transform="rotate(45 38 100)" fill="#fbfbf7"/>' +
    '<path d="M93 156 h14 v6 l-7 6 l-7 -6 z" fill="#fbfbf7"/>' +
    '</svg>';

  function menuButton(text, iconName, onclick, opts) {
    var b = ui.button('', onclick, opts);
    b.appendChild(ui.icon(iconName));
    b.appendChild(el('span', { text: text }));
    return b;
  }

  // M10（T-1004）：前回の設定が読めたときだけ「前回と同じ設定で」と中身の1行（モード・名前・ポジション・チームメイトの人数）
  function lastButton(setup) {
    if (!setup) return null;
    var n = setup.teammates.length;
    var b = ui.button('', function () { ui.startWithLast(setup); }, { action: 'last', className: 'title__last' });
    b.appendChild(el('span', { class: 'title__last-label', text: '前回と同じ設定で' }));
    b.appendChild(el('span', { class: 'title__last-sum', 'data-last-summary': true }, [
      ui.modeLabel(setup.mode) + '・',
      ui.nameEl('span', null, setup.name, 'inline'),
      '・' + ui.positionLabel(setup.position) + '・' + (n ? 'チームメイト' + n + '人' : 'ひとり'),
    ]));
    return b;
  }

  // M17（T-1703）：見本の名前 → 上書きする hostname（pages.dev のとき・github.io のとき。github.io の名前は架空）
  var SERIES_PRESETS = { 'series-link': 'dopa-games.pages.dev', moved: 'example.github.io' };

  // 見本の hostname：ctx.seriesHost（見本が返す）。自己テストが ctx なしで描き直しても見本の形に戻す。なければ undefined（location.hostname）
  function seriesHost(ctx) {
    if (ctx && typeof ctx.seriesHost === 'string') return ctx.seriesHost;
    var preset = ctx && ctx.params && ctx.params.preset;
    return preset && Object.prototype.hasOwnProperty.call(SERIES_PRESETS, preset) ? SERIES_PRESETS[preset] : undefined;
  }

  ui.registerScreen('title', {
    render: function (root, ctx) {
      // 回るボールの絵は、回転の角度によって箱からはみ出して測られるので、はみ出しの検査から外す（飾り）
      var art = el('div', { class: 'title__art', 'data-allow-overflow': true });
      art.innerHTML = FIELD_SVG;
      art.appendChild(ui.ballSvg('title__ball', 'ボール'));

      var hero = el('div', { class: 'title__hero' }, [
        art,
        el('h1', { class: 'title__logo' }, [
          el('span', { class: 'title__logo-main', text: 'ドパ球' }),
          el('span', { class: 'title__ruby', text: 'ドパだま' }),
        ]),
        el('p', { class: 'title__tagline' }, [
          el('span', { text: '1タップで1年。' }),
          el('span', { class: 'title__tagline-em', text: 'めざせドラフト指名' }),
        ]),
      ]);

      var menu = el('nav', { class: 'title__menu', 'aria-label': 'メニュー' }, [
        menuButton('はじめる', 'play', function () { ui.startNewGame(ui.nextStartSeed()); }, { primary: true, action: 'start', className: 'btn--big' }),
        lastButton(ui.readLastSetup()),
        el('div', { class: 'title__sub-menu' }, [
          menuButton('選手名鑑', 'book', function () { ui.show('roster'); }, { action: 'roster' }),
          menuButton('遊び方', 'help', function () { ui.show('howto'); }, { action: 'howto' }),
        ]),
      ]);

      // 保存できない状態などは、控えめに1行だけ知らせる（詳しくは名鑑。storage.js）
      // 右上の隅に効果音のオン・オフ（fx.js。T-402）
      // 画面の下に小さくバージョン（D-061、Dopa.view.versionLabel）
      var version = el('p', { class: 'title__version', 'data-version': true, text: globalThis.Dopa.view.versionLabel() });
      // ドパシリーズの案内（M17 の S2）：見本は ctx.seriesHost で hostname を上書きする。なければ location.hostname
      var seriesNode = ui.series.node(ui.series.kind(seriesHost(ctx)));
      // 共有（W4、M13。T-1310）：音のボタンと同じ並び（その左）。共有シートもコピーもできない環境では出さない
      var shareBtn = ui.share.button('title');
      root.appendChild(el('section', { class: 'screen title' }, [ui.sound.toggleButton(), shareBtn, hero, menu, ui.saveNote({ compact: true }), seriesNode, version]));
      // 見本 title:share：共有シートのない環境で押した形（「コピーしました」）。自己テストが画面を描き直しても押した形に戻す
      if (shareBtn && ctx && (ctx.sharePress || (ctx.params && ctx.params.preset === 'share'))) shareBtn.click();
    },
  });

  // ---- 見本（?screen=title&preset=…） ----

  // M10（T-1004）：前回の設定がある（見本の中の memoryStorage に置く。localStorage には触らない）
  ui.registerPreset('title', 'last', function (params) {
    ui.lastPreset(params);
    return null;
  });

  // W4（M13、T-1310）：共有シートのない環境（作りもののクリップボード）で「共有」を押した形。知らせは消さずに残す
  ui.registerPreset('title', 'share', function () {
    ui.share.setEnv({ nav: { clipboard: { writeText: function () { return Promise.resolve(); } } }, loc: null });
    ui.share.holdToast = true;
    return { sharePress: true };
  });

  // M17（T-1703）：ドパシリーズの案内。hostname だけを上書きする（SERIES_PRESETS）
  Object.keys(SERIES_PRESETS).forEach(function (name) {
    ui.registerPreset('title', name, function () {
      return { seriesHost: SERIES_PRESETS[name] };
    });
  });

  // この端末で保存できない（読み出しで例外を投げる見本の入れ物。localStorage には触らない）
  ui.registerPreset('title', 'nosave', function () {
    ui.openStore(ui.memoryStorage(null, { failGet: true }), globalThis.Dopa.config.save.storageKey);
    return null;
  });
})();
