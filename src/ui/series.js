// ドパシリーズの案内（M17 の S2、T-1703。D-198 (5)、docs/api.md 21.3。ハブの G-10）。
// タイトル画面の下のほうに、開いている場所（location.hostname）で出し分ける1行。
// 文言・見分けの文字・リンク先はこのファイルだけに置く（企画書 S2「UI の1か所にまとめる」）。エンジンは持たない。
// - '.pages.dev' で終わる：リンク「ドパシリーズのほかのゲーム」（href は相対の '../'。外の URL の文字は書かない）
// - '.github.io' で終わる：リンクでない案内の文
// - それ以外（ファイルを直接開いたとき・手元のサーバー・e2e・shot.mjs）：何も出さない
// 見本（title:series-link・title:moved）は ctx.seriesHost で hostname を上書きして、同じ kind の道を通す。
(function () {
  'use strict';
  var ui = globalThis.Dopa.ui;

  // 案内の文の3つの切れ目。ホスト名と（…）はそれぞれ途中で折らない（狭い画面では2行に折れてよい。D-198 (7)）
  var MOVED_PARTS = ['新しい場所で遊べます：', 'dopa-games.pages.dev', '（ここで遊んだ名鑑は引き継がれません）'];

  var series = {
    // hostname の終わりの文字
    HOSTS: { link: '.pages.dev', moved: '.github.io' },
    // 企画書の文のまま
    TEXT: { link: 'ドパシリーズのほかのゲーム', moved: MOVED_PARTS.join('') },
    // リンク先（相対。同じタブで開く）
    HREF: '../',
  };

  function endsWith(s, tail) {
    return s.length > tail.length && s.slice(s.length - tail.length) === tail;
  }

  // 'link' | 'moved' | null。hostname を省くと location.hostname を読む（読めなければ null）
  series.kind = function (hostname) {
    var h = hostname;
    if (h === undefined) {
      try {
        h = globalThis.location.hostname;
      } catch (e) {
        return null;
      }
    }
    if (typeof h !== 'string') return null;
    h = h.toLowerCase();
    if (endsWith(h, series.HOSTS.link)) return 'link';
    if (endsWith(h, series.HOSTS.moved)) return 'moved';
    return null;
  };

  // kind に合う要素（null のときは何も置かない）
  series.node = function (kind) {
    var el = ui.el;
    if (kind === 'link') {
      return el('a', { class: 'title__series title__series--link', 'data-series': 'link', href: series.HREF, text: series.TEXT.link });
    }
    if (kind === 'moved') {
      return el('p', { class: 'title__series title__series--moved', 'data-series': 'moved' }, [
        MOVED_PARTS[0],
        el('span', { class: 'nobr', text: MOVED_PARTS[1] }),
        el('span', { class: 'nobr', text: MOVED_PARTS[2] }),
      ]);
    }
    return null;
  };

  ui.series = series;
})();
