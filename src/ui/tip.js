// 説明の札（M9 の追加、T-919。U4・U5）：押した所の意味を、画面の下に重ねて短く出す。
// - ui.tip.open({ kind, title, body, from })：#app の中に div.tip[data-tip=kind] を重ねる（1つだけ。前のは閉じる）。
//   body は要素・要素の配列・文字。from は開いた要素（閉じたらそこへフォーカスを戻す）
// - 閉じる：「閉じる」のボタン、札の外（覆い .tip__veil）を押す、Esc、画面の描き直し（#app を空にすると消える）
// - 特殊能力の札の一覧（.chips[data-abilities]。ui.abilityChips が作る）は、押すとその一覧の能力の説明
//   （Dopa.view.abilityDescription）を出す。押した札を先頭に、一覧のほかの能力も並べる（狭い札の押し違いでも読める）。
//   一覧の箱全体が押せる所（44px 以上。カードの中では、カードのボタンの代わりに説明を出す）
// 規則は持たない（エンジンの表示の関数の文を出すだけ）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  var current = null; // { node, from }

  function onKey(e) {
    if (e.key === 'Escape' && current) {
      e.preventDefault();
      close();
    }
  }

  function close() {
    if (!current) return false;
    var c = current;
    current = null;
    document.removeEventListener('keydown', onKey, true);
    if (c.node.parentNode) c.node.parentNode.removeChild(c.node);
    if (c.from && c.from.isConnected && typeof c.from.focus === 'function') {
      try {
        c.from.focus({ preventScroll: true });
      } catch (e) {
        /* フォーカスを戻せなくても遊べる */
      }
    }
    return true;
  }

  function open(opts) {
    close();
    var root = document.getElementById('app');
    if (!root) return null;
    var body = opts.body;
    if (typeof body === 'string') body = el('p', { class: 'tip__text', text: body });
    var closeBtn = el('button', { class: 'btn tip__close', type: 'button', 'data-action': 'close-tip', onclick: close, text: '閉じる' });
    var node = el('div', { class: 'tip', 'data-tip': opts.kind || 'info', role: 'dialog', 'aria-label': opts.title || '説明' }, [
      el('div', { class: 'tip__veil', 'aria-hidden': 'true', onclick: close }),
      el('div', { class: 'tip__card' }, [
        opts.title ? el('p', { class: 'tip__title', text: opts.title }) : null,
        el('div', { class: 'tip__body scroll' }, Array.isArray(body) ? body : [body]),
        closeBtn,
      ]),
    ]);
    root.appendChild(node);
    current = { node: node, from: opts.from || null };
    document.addEventListener('keydown', onKey, true);
    // 押したのがキーボードのときに読めるよう、閉じるボタンへフォーカスを移す（画面は動かさない）
    if (opts.focus !== false) {
      try {
        closeBtn.focus({ preventScroll: true });
      } catch (e) {
        /* 無視 */
      }
    }
    return node;
  }

  ui.tip = {
    open: open,
    close: close,
    // いま開いている札（画面が描き直されて外れたら null）
    current: function () {
      return current && current.node.isConnected ? current.node : null;
    },
  };

  // ---- 特殊能力の説明（U5） ----

  // 一覧の能力の説明の行。first の能力を先頭にする
  function abilityRows(ids, first) {
    var order = ids.slice();
    var at = order.indexOf(first);
    if (at > 0) {
      order.splice(at, 1);
      order.unshift(first);
    }
    return el(
      'ul',
      { class: 'tip-abilities' },
      order.map(function (id) {
        var kind = Dopa.view.abilityKind(id) || 'talent';
        return el('li', { class: 'tip-ability', 'data-ability': id, 'data-current': id === first ? '1' : null }, [
          el('span', { class: 'chip chip--' + kind, 'data-nowrap': true, text: Dopa.view.abilityLabel(id) }),
          el('span', { class: 'tip-ability__text', text: Dopa.view.abilityDescription(id) }),
        ]);
      }),
    );
  }

  ui.tip.ability = function (ids, first, from) {
    if (!ids || !ids.length) return null;
    return open({ kind: 'ability', title: '特殊能力の効果', body: abilityRows(ids, first || ids[0]), from: from });
  };

  function listIds(list) {
    var out = [];
    var nodes = list.querySelectorAll('[data-ability]');
    for (var i = 0; i < nodes.length; i++) out.push(nodes[i].getAttribute('data-ability'));
    return out;
  }

  function openFromList(list, target) {
    var ids = listIds(list);
    var chip = target && target.closest ? target.closest('[data-ability]') : null;
    return ui.tip.ability(ids, chip ? chip.getAttribute('data-ability') : ids[0], list.getAttribute('tabindex') !== null ? list : null);
  }

  // 一覧を押したら説明を出す（捕まえる段階で受け、カードのボタンなど外側の押下には渡さない）
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener(
      'click',
      function (e) {
        var t = e.target;
        var list = t && t.closest ? t.closest('[data-abilities]') : null;
        if (!list || !list.closest('#app') || list.closest('.tip')) return;
        e.preventDefault();
        e.stopPropagation();
        openFromList(list, t);
      },
      true,
    );
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target;
      if (!t || !t.hasAttribute || !t.hasAttribute('data-abilities')) return;
      e.preventDefault();
      openFromList(t, null);
    });
  }
})();
