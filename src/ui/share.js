// 共有（M13、W4。T-1310。D-120・D-123。docs/api.md 13節 M13 の W4）。
// タイトルと結果カードの「共有」のボタン（[data-action="share"]）と、結果を縦長の1枚（1080×1920）に描き直した画像。
//
// - 文はエンジンの Dopa.view.shareText('title' | 'result', state)。UI は文を作らない
// - ページの URL は実行時の location から作る（location.protocol が 'http:'・'https:' のときだけ。問い合わせと # は落とす）。
//   成果物に外部の URL の文字は書かない（tools/check.mjs）
// - 押したら、その場（同期の処理の中）で navigator.share を呼ぶ（iOS の Safari は操作の中でないと断る）。
//   結果の画像は画面を開いたときに先に作っておき（ui.share.prepare。canvas → toBlob）、navigator.canShare({ files }) が
//   true のときだけ添える
// - 共有シートがないとき・共有が失敗したとき（ユーザーがやめた AbortError は除く）：文（と URL）をクリップボードへ写し、
//   タイトルは「コピーしました」の短い知らせ、結果は小さな窓（「画像を保存」〔<a download>〕と「閉じる」）
// - コピーも保存もできない環境ではボタンを出さない
// - 画像は Canvas 2D で自前で描く（システムフォント。色は CSS の変数から読む）。値は state・Dopa.view・ui の表示の補助
//   （ui.resultView・ui.resultMarks など）から取り、ルールは計算しない。入らない文字は縮めて、それでも入らなければ「…」で省く。
//   描いた文字の幅と枠を記録に残す（自己テストが枠からはみ出していないかを調べる。ui.share.drawProblems）
//
// 自己テストのための口：ui.share.setEnv({ nav, loc, exec })（作りものの navigator・location・execCommand のコピー）、
// ui.share.press(kind, state) の戻り値 { mode, data, done }、ui.share.holdToast（知らせを消さない。見本用）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  // 画像の大きさ（9:16。ストーリーにもそのまま使える。企画書 W4）
  var W = 1080;
  var H = 1920;
  var FILE_NAME = 'dopadama.png';
  var TOAST_MS = 2200;

  // 画像の枠（見た目の値）
  var CARD = { x: 40, y: 196, w: 1000, bottom: 1824, r: 40 };
  var PAD = 48;
  var CX = CARD.x + PAD; // 中身の左
  var CR = CARD.x + CARD.w - PAD; // 中身の右
  var CW = CR - CX;

  var SHARE_SVG =
    '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 3.5v11M7.5 8L12 3.5 16.5 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

  var share = (ui.share = ui.share || {});
  share.WIDTH = W;
  share.HEIGHT = H;
  share.FILE_NAME = FILE_NAME;
  share.holdToast = false;

  function cfg() {
    return Dopa.config;
  }

  // ---- 環境（自己テストは作りものに差し替える） ----
  var envOverride = null;
  share.setEnv = function (env) {
    envOverride = env || null;
  };
  share.getEnv = function () {
    return envOverride;
  };
  function env() {
    var e = envOverride || {};
    return {
      nav: 'nav' in e ? e.nav : globalThis.navigator,
      loc: 'loc' in e ? e.loc : globalThis.location,
      exec: typeof e.exec === 'function' ? e.exec : execCopy,
      execOk: 'exec' in e ? typeof e.exec === 'function' : execSupported(),
    };
  }

  function execSupported() {
    try {
      return typeof document.execCommand === 'function' && (typeof document.queryCommandSupported !== 'function' || document.queryCommandSupported('copy'));
    } catch (e) {
      return false;
    }
  }

  // 隠した textarea を選んで execCommand('copy')。書けたら true
  function execCopy(text) {
    var ta = null;
    try {
      ta = el('textarea', { readonly: true, 'aria-hidden': 'true', class: 'share-copy' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0, text.length);
      return document.execCommand('copy') === true;
    } catch (e) {
      return false;
    } finally {
      if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    }
  }

  function hasSheet(nav) {
    return !!nav && typeof nav.share === 'function';
  }

  function hasClipboard(nav) {
    return !!(nav && nav.clipboard && typeof nav.clipboard.writeText === 'function');
  }

  share.canCopy = function () {
    var e = env();
    return hasClipboard(e.nav) || e.execOk;
  };

  // 画像を保存できるか（<a download> と canvas の PNG）
  share.canSave = function () {
    try {
      var c = document.createElement('canvas');
      return 'download' in document.createElement('a') && (typeof c.toBlob === 'function' || typeof c.toDataURL === 'function');
    } catch (e) {
      return false;
    }
  };

  // ボタンを出すか：共有シートがあるか、コピーできるか（結果は画像の保存でもよい）
  share.available = function (kind) {
    var e = env();
    if (hasSheet(e.nav)) return true;
    if (share.canCopy()) return true;
    return kind === 'result' && share.canSave();
  };

  // ページの URL（http・https のときだけ。問い合わせと # を落とす）。なければ null
  share.pageUrl = function (loc) {
    loc = loc === undefined ? env().loc : loc;
    if (!loc) return null;
    var p = String(loc.protocol || '');
    if (p !== 'http:' && p !== 'https:') return null;
    return String(loc.origin || '') + String(loc.pathname || '');
  };

  // 共有する文（エンジンが作る）
  share.text = function (kind, state) {
    return Dopa.view.shareText(kind, kind === 'result' ? state : undefined);
  };

  share.isAbort = function (err) {
    return !!err && err.name === 'AbortError';
  };

  // 画像を添えてよいか（canShare({ files }) が true のときだけ）
  share.canAttach = function (nav, file) {
    if (!file || !nav || typeof nav.canShare !== 'function') return false;
    try {
      return nav.canShare({ files: [file] }) === true;
    } catch (e) {
      return false;
    }
  };

  // ---- 押したとき ----
  // 戻り値 { mode: 'share' | 'copy' | 'error', data, done }。done は後始末（失敗のときのコピーなど）が済むと解決する
  share.press = function (kind, state) {
    var e = env();
    var text;
    try {
      text = share.text(kind, state);
    } catch (err) {
      share.toast('共有できませんでした');
      return { mode: 'error', data: null, done: Promise.resolve(false) };
    }
    var url = share.pageUrl(e.loc);
    var slot = kind === 'result' ? share.prepared(state) : null;
    if (hasSheet(e.nav)) {
      var data = { text: text };
      if (url) data.url = url;
      if (slot && slot.file && share.canAttach(e.nav, slot.file)) data.files = [slot.file];
      var p;
      try {
        p = e.nav.share(data);
      } catch (err) {
        return { mode: 'share', data: data, done: share.failed(err, kind, text, url, slot) };
      }
      var done = p && typeof p.then === 'function'
        ? p.then(function () { return true; }, function (err) { return share.failed(err, kind, text, url, slot); })
        : Promise.resolve(true);
      return { mode: 'share', data: data, done: done };
    }
    return { mode: 'copy', data: null, done: share.fallback(kind, text, url, slot) };
  };

  // 共有が失敗した：やめた（AbortError）なら何もしない。ほかはコピーに切り替える
  share.failed = function (err, kind, text, url, slot) {
    if (share.isAbort(err)) return Promise.resolve(false);
    return share.fallback(kind, text, url, slot);
  };

  // 共有シートがないとき：文（と URL）を写し、タイトルは知らせ、結果は保存の窓
  share.fallback = function (kind, text, url, slot) {
    var full = url ? text + '\n' + url : text;
    return share.copy(full).then(function (ok) {
      if (kind === 'result' && share.canSave()) share.openPanel(ok, slot);
      else share.toast(ok ? 'コピーしました' : 'コピーできませんでした');
      return ok;
    });
  };

  // クリップボードへ写す（Promise<boolean>）。clipboard.writeText がだめなら隠した textarea と execCommand
  share.copy = function (text) {
    var e = env();
    var viaExec = function () {
      return e.execOk ? !!e.exec(text) : false;
    };
    if (hasClipboard(e.nav)) {
      try {
        return Promise.resolve(e.nav.clipboard.writeText(text)).then(function () { return true; }, viaExec);
      } catch (err) {
        return Promise.resolve(viaExec());
      }
    }
    return Promise.resolve(viaExec());
  };

  // ---- 短い知らせ（コピーしました） ----
  share.toast = function (text) {
    var root = document.getElementById('app');
    if (!root) return null;
    var old = root.querySelector('.share-toast');
    if (old) old.remove();
    var node = el('p', { class: 'share-toast', role: 'status', 'data-share-toast': true, text: text });
    root.appendChild(node);
    if (!share.holdToast) {
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, TOAST_MS);
    }
    return node;
  };

  // ---- 保存の窓（結果。共有シートがないとき） ----
  function saveHref(slot) {
    if (!slot || !slot.canvas) return null;
    if (slot.blob) {
      if (!slot.url) {
        try {
          slot.url = URL.createObjectURL(slot.blob);
        } catch (e) {
          slot.url = null;
        }
      }
      if (slot.url) return slot.url;
    }
    try {
      return slot.canvas.toDataURL('image/png');
    } catch (e) {
      return null;
    }
  }

  share.closePanel = function () {
    var root = document.getElementById('app');
    var old = root && root.querySelector('.share-panel');
    if (old) old.remove();
  };

  share.openPanel = function (copied, slot) {
    var root = document.getElementById('app');
    if (!root) return null;
    share.closePanel();
    var href = saveHref(slot || share.prepared());
    var panel = el('div', { class: 'share-panel', 'data-share-panel': true, onclick: function (ev) { if (ev.target === panel) share.closePanel(); } }, [
      el('div', { class: 'share-panel__box', role: 'dialog', 'aria-modal': 'true', 'aria-label': '共有' }, [
        el('p', { class: 'share-panel__msg', role: 'status', 'data-copied': copied ? '1' : '0', text: copied ? '共有の文をコピーしました' : '文をコピーできませんでした' }),
        href ? el('img', { class: 'share-panel__img', src: href, alt: '共有の画像' }) : null,
        href ? el('a', { class: 'btn btn--primary', href: href, download: FILE_NAME, 'data-action': 'share-save', text: '画像を保存' }) : null,
        ui.button('閉じる', share.closePanel, { action: 'share-close' }),
      ]),
    ]);
    root.appendChild(panel);
    return panel;
  };

  // ---- ボタン ----
  // getState：押したときの state を返す関数（結果）。出せない環境では null
  share.button = function (kind, getState) {
    if (!share.available(kind)) return null;
    var btn = el('button', { class: 'share-btn', type: 'button', 'data-action': 'share', 'data-share': kind, 'data-fx-pass': 'on', 'aria-label': '共有', title: '共有' });
    var icon = el('span', { class: 'icon', 'aria-hidden': 'true' });
    icon.innerHTML = SHARE_SVG;
    btn.appendChild(icon);
    btn.addEventListener('click', function () {
      share.lastPress = share.press(kind, typeof getState === 'function' ? getState() : null);
    });
    return btn;
  };

  // ---- 先に作っておく画像 ----
  var slot = null;

  share.release = function () {
    if (slot && slot.url) {
      try {
        URL.revokeObjectURL(slot.url);
      } catch (e) {
        /* 何もしない */
      }
    }
    slot = null;
  };

  // 結果の画面を開いたときに呼ぶ。描いて、PNG を作り始める（done は PNG ができたら解決する）
  share.prepare = function (state) {
    share.release();
    var s = { state: state, canvas: null, info: null, blob: null, file: null, url: null, error: null };
    slot = s;
    var canvas;
    try {
      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      s.info = share.drawCard(state, canvas);
      s.canvas = canvas;
    } catch (e) {
      s.error = e;
      s.done = Promise.resolve(s);
      return s;
    }
    s.done = new Promise(function (resolve) {
      if (typeof canvas.toBlob !== 'function') return resolve(s);
      try {
        canvas.toBlob(function (blob) {
          if (blob) {
            s.blob = blob;
            try {
              s.file = new File([blob], FILE_NAME, { type: 'image/png' });
            } catch (e) {
              s.file = null;
            }
          }
          resolve(s);
        }, 'image/png');
      } catch (e) {
        resolve(s);
      }
    });
    return s;
  };

  // いま用意してある画像（state を渡したら、その state のものだけ）
  share.prepared = function (state) {
    if (!slot) return null;
    if (state && slot.state !== state) return null;
    return slot;
  };

  // 見本：用意した画像を画面いっぱいに出す（?screen=result&preset=share-image。押せるものは置かない）
  share.preview = function (s) {
    var root = document.getElementById('app');
    if (!root || !s || !s.canvas) return null;
    var box = el('div', { class: 'share-preview', 'data-share-preview': true, 'aria-hidden': 'true', 'data-allow-overflow': true }, [s.canvas]);
    s.canvas.className = 'share-preview__img';
    root.appendChild(box);
    return box;
  };

  // ==== 画像を描く ====

  function cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function palette() {
    var p = {
      text: cssVar('--c-text', '#14233d'),
      dim: cssVar('--c-text-dim', '#44536b'),
      accent: cssVar('--c-accent', '#8a4600'),
      gold: cssVar('--c-gold', '#ffc229'),
      goldInk: cssVar('--c-gold-ink', '#3a2200'),
      red: cssVar('--c-accent-2', '#c8262f'),
      field: cssVar('--c-field', '#1d7a46'),
      zone: cssVar('--c-zone', '#8a35d6'),
      talent: cssVar('--c-talent', '#1f5fc8'),
      rare: cssVar('--c-rare', '#8a4600'),
      minus: cssVar('--c-minus', '#b81f2a'),
      font: cssVar('--font', 'sans-serif'),
      rank: {},
    };
    ['SS'].concat('SABCDEFG'.split('')).forEach(function (k) {
      p.rank[k] = cssVar('--rank-' + k, '#9aa5bd');
    });
    // SS（M14 の X5）だけ地が濃いので文字は白
    p.ssInk = cssVar('--rank-SS-ink', '#ffffff');
    p.mode = { normal: '#23508f', easy: p.field, veryEasy: p.zone };
    return p;
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r);
    g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h);
    g.arcTo(x, y + h, x, y + h - r, r);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }

  // 文字を描く道具。描いた文字ごとに { text, drawn, left, right, top, bottom, frameLeft, frameRight, size } を log.texts に残す
  function painter(g, log, P, opts) {
    var noFit = !!(opts && opts.noFit);

    function font(size, weight) {
      g.font = (weight || 700) + ' ' + size + 'px ' + P.font;
    }

    function measure(t) {
      return g.measureText(t).width;
    }

    // o: { size, min, weight, color, align: 'left'|'center'|'right' }。x は align の基準、max は枠の幅
    function text(t, x, y, max, o) {
      t = String(t);
      var size = o.size;
      var min = o.min || size;
      font(size, o.weight);
      var w = measure(t);
      var drawn = t;
      if (!noFit) {
        while (w > max && size > min) {
          size = Math.max(min, size - 2);
          font(size, o.weight);
          w = measure(t);
        }
        if (w > max) {
          var chars = Array.from(t);
          while (chars.length > 1 && measure(chars.join('') + '…') > max) chars.pop();
          drawn = chars.join('') + '…';
          w = measure(drawn);
        }
      }
      var align = o.align || 'left';
      var left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
      var frameLeft = align === 'left' ? x : align === 'right' ? x - max : x - max / 2;
      g.fillStyle = o.color || P.text;
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.fillText(drawn, left, y);
      var entry = { text: t, drawn: drawn, left: left, right: left + w, top: y - size * 0.92, bottom: y + size * 0.24, frameLeft: frameLeft, frameRight: frameLeft + max, size: size };
      log.texts.push(entry);
      return entry;
    }

    // 札（角の丸い地に文字）。幅を返す。maxW を超える文字は縮めて省く
    function pillWidth(t, size, weight, padX) {
      font(size, weight);
      return measure(String(t)) + padX * 2;
    }

    function pill(t, x, y, h, o) {
      var padX = o.padX || 22;
      var w = Math.min(pillWidth(t, o.size, o.weight, padX), o.maxW || Infinity);
      g.fillStyle = o.bg;
      roundRect(g, x, y, w, h, h / 2);
      g.fill();
      if (o.border) {
        g.strokeStyle = o.border;
        g.lineWidth = 3;
        g.stroke();
      }
      text(t, x + padX, y + h / 2 + o.size * 0.36, w - padX * 2, { size: o.size, min: o.min || o.size, weight: o.weight, color: o.color });
      return w;
    }

    return { text: text, pill: pill, pillWidth: pillWidth, font: font, measure: measure };
  }

  // 札を左から流し込み、maxRows 行に入らない分は「ほかN」にまとめる。items: [{ text, style }]。使った行数を返す
  function flowPills(d, items, y, h, gap, maxRows, style, styleOf, log, name) {
    var n = items.length;
    function layout(k) {
      var list = items.slice(0, k).map(function (it) { return { text: it.text, s: styleOf(it) }; });
      if (k < n) list.push({ text: 'ほか' + (n - k), s: style.more });
      var rows = [[]];
      var x = 0;
      for (var i = 0; i < list.length; i++) {
        var w = Math.min(d.pillWidth(list[i].text, list[i].s.size, list[i].s.weight, 22), CW);
        if (rows[rows.length - 1].length && x + w > CW) {
          rows.push([]);
          x = 0;
        }
        list[i].w = w;
        list[i].x = x;
        rows[rows.length - 1].push(list[i]);
        x += w + gap;
      }
      return rows;
    }
    var rows = null;
    for (var k = n; k >= 0; k--) {
      rows = layout(k);
      if (rows.length <= maxRows) {
        if (k < n) log.omitted.push(name + ' ' + (n - k) + '件');
        break;
      }
    }
    rows.forEach(function (row, ri) {
      row.forEach(function (it) {
        var s = it.s;
        d.pill(it.text, CX + it.x, y + ri * (h + gap), h, { size: s.size, min: s.min, weight: s.weight, bg: s.bg, color: s.color, border: s.border, maxW: CW });
      });
    });
    return rows[0].length ? rows.length : 0;
  }

  function stageParts(stage) {
    var label = ui.stageLabel(stage);
    var m = /^(.+?)[（(](.+)[）)]$/.exec(label);
    return m ? { main: m[1], sub: m[2] } : { main: label, sub: null };
  }

  function schoolTypeLabel(type) {
    var t = cfg().schools.types[type];
    return t ? t.label : String(type);
  }

  // 1段階の2行目：最高成績とレギュラー
  function careerLine(c) {
    var parts = [ui.tierLabel(c.bestTier, c.stage)];
    var roles = Dopa.save.careerRoles(c);
    if (!(c.stage === 'elementary' && !roles)) parts.push(c.regularYear ? 'レギュラー' + c.regularYear + '年〜' : 'レギュラーなし');
    return parts.join('・');
  }

  // 1段階のドラフト（1行目の右）：最後の会議の結果。2回以上なら何回目か（ui.careerDraftText と同じ言い方の後ろ半分）
  function careerDraft(c) {
    var drafts = Dopa.save.careerDrafts(c).filter(Boolean);
    if (!drafts.length) return null;
    var last = drafts[drafts.length - 1];
    var t = ui.careerDraftText(last, true);
    t = t.slice(t.indexOf('：') + 1);
    return { text: (drafts.length > 1 ? drafts.length + '回目 ' : '') + t, good: !!last.drafted };
  }

  // 結果の1枚を描く（canvas は 1080×1920 にする）。opts.noFit：縮めも省きもしない（自己テストが壊して確かめる）。
  // 中身が少ないときは、段の間を広げて札の中にならす（1回目で高さを測り、2回目で描く）。
  // 戻り値（記録）：{ width, height, texts, boxes, omitted }
  share.drawCard = function (state, canvas, opts) {
    var r = ui.resultView(state);
    if (!r) throw new Error('結果の局面ではありません');
    var marks = ui.resultMarks(state);
    canvas.width = W;
    canvas.height = H;
    var g = canvas.getContext('2d');
    if (!g) throw new Error('canvas の 2D が使えません');
    var P = palette();
    var first = paintCard(g, P, r, state, marks, opts, 0);
    var slack = CARD.bottom - 40 - first.end;
    if (slack <= 8) return first.log;
    return paintCard(g, P, r, state, marks, opts, Math.min(40, Math.floor(slack / 6))).log;
  };

  function paintCard(g, P, r, state, marks, opts, extra) {
    var log = { width: W, height: H, texts: [], boxes: [], omitted: [] };
    var d = painter(g, log, P, opts);
    var C = cfg();

    // 地：タイトルと同じ空と芝の色
    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#bfe1fb');
    bg.addColorStop(0.45, '#e3f2ff');
    bg.addColorStop(1, '#f1f9ef');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    var glow = g.createRadialGradient(W / 2, 0, 40, W / 2, 0, 760);
    glow.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
    glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, 760);

    // 上：ゲームの名前とモードの印
    var mode = r.mode || state.mode;
    var modeText = ui.modeLabel(mode) + 'モード';
    d.font(36, 800);
    var modeW = Math.min(d.measure(modeText) + 52, 360);
    var logo = d.text('ドパ球', CX - 16, 150, 360, { size: 112, min: 72, weight: 900, color: P.text });
    var tagLeft = logo.right + 24;
    d.text('育成スロット野球', tagLeft, 146, Math.max(40, CR - modeW - 24 - tagLeft), { size: 34, min: 22, weight: 800, color: P.dim });
    d.pill(modeText, CR - modeW, 80, 72, { size: 36, min: 24, weight: 800, bg: P.mode[mode] || P.mode.normal, color: '#ffffff', maxW: modeW, padX: 26 });
    log.boxes.push({ name: '上', top: 60, bottom: 160, limit: CARD.y });

    // 札
    g.save();
    g.shadowColor = 'rgba(20, 50, 90, 0.18)';
    g.shadowBlur = 36;
    g.shadowOffsetY = 10;
    g.fillStyle = '#ffffff';
    roundRect(g, CARD.x, CARD.y, CARD.w, CARD.bottom - CARD.y, CARD.r);
    g.fill();
    g.restore();

    // 選手：評価ランク（総合のランク）・名前・ポジション・総合
    var y = CARD.y + 40 + Math.round(extra / 2);
    var rk = Dopa.view.rank(r.overall);
    g.fillStyle = P.rank[rk] || P.rank.G;
    roundRect(g, CX, y + 14, 176, 176, 30);
    g.fill();
    g.strokeStyle = 'rgba(16, 19, 28, 0.16)';
    g.lineWidth = 3;
    g.stroke();
    d.text(rk, CX + 88, y + 148, 150, { size: 128, min: 80, weight: 900, color: rk === 'SS' ? P.ssInk : '#10131c', align: 'center' });
    var idX = CX + 176 + 32;
    var idW = CR - idX;
    d.text(r.name, idX, y + 78, idW, { size: 88, min: 44, weight: 900, color: P.text });
    var gt = C.growthTypes[r.growthType];
    var style = r.pitcherStyle && C.player.pitcherStyles[r.pitcherStyle] ? C.player.pitcherStyles[r.pitcherStyle].label : null;
    var tags = [ui.positionLabel(r.position) + (style ? '（' + style + '）' : ''), '成長型 ' + (gt ? gt.label : '')];
    if (r.genius) tags.push('天才型');
    d.text(tags.join('・'), idX, y + 134, idW, { size: 34, min: 24, weight: 700, color: P.dim });
    var ovLabel = d.text('総合', idX, y + 200, 120, { size: 34, min: 34, weight: 800, color: P.dim });
    d.text(String(Dopa.view.statValue(r.overall)), ovLabel.right + 16, y + 202, CR - ovLabel.right - 16, { size: 58, min: 40, weight: 900, color: P.text });
    log.boxes.push({ name: '選手', top: y, bottom: y + 206, limit: CARD.bottom });
    y += 226 + extra;

    // 結果：〇位指名・入団、引退の理由
    var ending = state.ending || r.ending || {};
    var joined = ending.type === 'joined' && !!state.result;
    var main;
    var sub;
    if (joined) {
      main = Dopa.view.draftRankLabel(r.draftRank) + '指名・入団';
      sub = Dopa.view.routeLabel(r.route, true) + '・' + r.draftAge + '歳';
    } else {
      main = Dopa.view.endingLabel(ending);
      sub = ending.reason === 'released' && ending.release
        ? Dopa.view.gradeLabel(ending.release.stage, ending.release.year) + 'の終わり・総合 ' + Dopa.view.statValue(ending.release.overall) + '（基準 ' + ending.release.threshold + '）'
        : ending.route
          ? Dopa.view.routeLabel(ending.route, true) + '・' + ending.draftAge + '歳で指名漏れ'
          : '';
    }
    var bandH = 152;
    g.fillStyle = joined ? '#fff4cc' : '#eef3f9';
    roundRect(g, CX, y, CW, bandH, 28);
    g.fill();
    g.strokeStyle = joined ? P.gold : 'rgba(20, 50, 90, 0.16)';
    g.lineWidth = 4;
    g.stroke();
    d.text(main, CX + 36, y + (sub ? 80 : 100), CW - 72, { size: 72, min: 40, weight: 900, color: joined ? P.red : P.text });
    if (sub) d.text(sub, CX + 36, y + 130, CW - 72, { size: 34, min: 24, weight: 700, color: P.dim });
    log.boxes.push({ name: '結果', top: y, bottom: y + bandH, limit: CARD.bottom });
    y += bandH + 24 + extra;

    // 記録の印（記録の更新と称号）
    var markItems = [];
    var labels = C.result.updateLabels;
    Object.keys(labels).forEach(function (k) {
      if (marks.updates && marks.updates[k]) markItems.push({ text: labels[k], kind: 'update' });
    });
    (marks.titles || []).forEach(function (t) {
      markItems.push({ text: t.label, kind: 'title' });
    });
    if (markItems.length) {
      var mStyle = {
        update: { size: 32, min: 22, weight: 800, bg: P.gold, color: P.goldInk },
        title: { size: 32, min: 22, weight: 800, bg: '#eef3f9', color: P.text, border: 'rgba(20, 50, 90, 0.16)' },
        more: { size: 30, min: 22, weight: 800, bg: '#ffffff', color: P.dim, border: 'rgba(20, 50, 90, 0.16)' },
      };
      var mRows = flowPills(d, markItems, y, 60, 12, 2, mStyle, function (it) { return mStyle[it.kind]; }, log, '記録の印');
      log.boxes.push({ name: '記録の印', top: y, bottom: y + mRows * 72 - 12, limit: CARD.bottom });
      y += mRows * 72 + 12 + extra;
    }

    function section(label) {
      d.text(label, CX, y + 30, CW, { size: 30, min: 30, weight: 800, color: P.dim });
      g.fillStyle = 'rgba(20, 50, 90, 0.16)';
      g.fillRect(CX, y + 42, CW, 3);
      y += 54;
    }

    // 経歴の要約（1段階1行：段・学校・種類・ドラフト／最高成績・レギュラー）
    section('経歴');
    var rowH = 86;
    var career = r.career || [];
    var maxRows = Math.max(1, Math.min(career.length, 6));
    var stageW = 176;
    career.slice(0, maxRows).forEach(function (c, i) {
      var top = y + i * rowH;
      if (i > 0) {
        g.fillStyle = 'rgba(20, 50, 90, 0.08)';
        g.fillRect(CX, top - 4, CW, 2);
      }
      var sp = stageParts(c.stage);
      d.text(sp.main, CX, top + (sp.sub ? 34 : 50), stageW, { size: 34, min: 22, weight: 900, color: P.text });
      if (sp.sub) d.text(sp.sub, CX, top + 70, stageW, { size: 26, min: 20, weight: 700, color: P.dim });
      var bx = CX + stageW + 16;
      var bw = CR - bx;
      var dr = careerDraft(c);
      var drW = 0;
      if (dr) {
        d.font(28, 800);
        drW = Math.min(d.measure(dr.text), 300);
        d.text(dr.text, CR, top + 35, 300, { size: 28, min: 20, weight: 800, color: dr.good ? P.red : P.dim, align: 'right' });
      }
      var typeText = schoolTypeLabel(c.school.type);
      d.font(28, 800);
      var typeW = Math.min(d.measure(typeText), 180);
      var nameMax = Math.max(80, bw - typeW - 16 - (dr ? drW + 24 : 0));
      var school = d.text(c.school.name, bx, top + 36, nameMax, { size: 36, min: 24, weight: 800, color: P.text });
      d.text(typeText, school.right + 16, top + 35, Math.max(20, Math.min(180, CR - (dr ? drW + 24 : 0) - school.right - 16)), { size: 28, min: 20, weight: 800, color: P.accent });
      d.text(careerLine(c), bx, top + 72, bw, { size: 26, min: 20, weight: 700, color: P.dim });
    });
    if (career.length > maxRows) log.omitted.push('経歴 ' + (career.length - maxRows) + '段');
    log.boxes.push({ name: '経歴', top: y, bottom: y + maxRows * rowH, limit: CARD.bottom });
    y += maxRows * rowH + 12 + extra;

    // 能力（値とランク）
    section('能力');
    var keys = C.player.stats[r.kind] || Object.keys(r.stats);
    var cols = 3;
    var gap = 16;
    var cellW = (CW - gap * (cols - 1)) / cols;
    var cellH = 88;
    var velocityKey = ui.velocityStat();
    keys.forEach(function (key, i) {
      var cx = CX + (i % cols) * (cellW + gap);
      var cy = y + Math.floor(i / cols) * (cellH + 12);
      var v = r.stats[key];
      g.fillStyle = '#eef3f9';
      roundRect(g, cx, cy, cellW, cellH, 20);
      g.fill();
      var value = String(Dopa.view.statValue(v));
      d.font(52, 900);
      var valueW = d.measure(value);
      var badge = 54;
      var labelW = cellW - 18 - 12 - badge - 10 - valueW - 16;
      var kmh = key === velocityKey ? Dopa.view.velocityKmh(v) + 'km/h' : null;
      d.text(ui.statLabel(key), cx + 18, cy + (kmh ? 40 : 56), labelW, { size: 32, min: 20, weight: 800, color: P.text });
      if (kmh) d.text(kmh, cx + 18, cy + 74, labelW, { size: 24, min: 18, weight: 700, color: P.dim });
      var rank = Dopa.view.rank(v);
      var bxl = cx + cellW - 16 - valueW - 10 - badge;
      g.fillStyle = P.rank[rank] || P.rank.G;
      roundRect(g, bxl, cy + (cellH - badge) / 2, badge, badge, 12);
      g.fill();
      d.text(rank, bxl + badge / 2, cy + cellH / 2 + 13, badge - 8, { size: 36, min: 24, weight: 900, color: rank === 'SS' ? P.ssInk : '#10131c', align: 'center' });
      d.text(value, cx + cellW - 16, cy + cellH / 2 + 19, valueW, { size: 52, min: 52, weight: 900, color: P.text, align: 'right' });
    });
    var statRows = Math.ceil(keys.length / cols);
    log.boxes.push({ name: '能力', top: y, bottom: y + statRows * (cellH + 12) - 12, limit: CARD.bottom });
    y += statRows * (cellH + 12) + 12 + extra;

    // 特殊能力（入らない分は「ほかN」）
    section('特殊能力');
    var abil = (r.abilities || []).map(function (a) {
      var id = typeof a === 'string' ? a : a.id;
      return { text: Dopa.view.abilityLabel(id), kind: Dopa.view.abilityKind(id) || 'talent' };
    });
    var aStyle = {
      talent: { size: 32, min: 22, weight: 800, bg: '#ffffff', color: P.talent, border: 'rgba(31, 95, 200, 0.45)' },
      rare: { size: 32, min: 22, weight: 800, bg: '#fff1c4', color: P.rare, border: 'rgba(138, 70, 0, 0.45)' },
      minus: { size: 32, min: 22, weight: 800, bg: '#ffffff', color: P.minus, border: 'rgba(184, 31, 42, 0.45)' },
      none: { size: 32, min: 22, weight: 700, bg: '#ffffff', color: P.dim, border: 'rgba(20, 50, 90, 0.16)' },
      more: { size: 30, min: 22, weight: 800, bg: '#ffffff', color: P.dim, border: 'rgba(20, 50, 90, 0.16)' },
    };
    if (!abil.length) abil.push({ text: '特殊能力なし', kind: 'none' });
    var aRowsMax = Math.max(1, Math.min(3, Math.floor((CARD.bottom - 28 - y + 12) / 76)));
    var aRows = flowPills(d, abil, y, 64, 12, aRowsMax, aStyle, function (it) { return aStyle[it.kind] || aStyle.talent; }, log, '特殊能力');
    var end = y + aRows * 76 - 12;
    log.boxes.push({ name: '特殊能力', top: y, bottom: end, limit: CARD.bottom - 16 });

    // 下：ハッシュタグとタイトルの文
    var tag = d.text(C.share.hashtag, CARD.x + 32, 1888, 360, { size: 46, min: 30, weight: 900, color: P.text });
    d.text(C.share.titleText, CR + 8, 1884, CR + 8 - tag.right - 32, { size: 30, min: 18, weight: 700, color: P.dim, align: 'right' });
    log.boxes.push({ name: '下', top: 1844, bottom: 1900, limit: H });
    return { log: log, end: end };
  }

  // 描いた記録の問題（文字が枠や画像の外へはみ出す、区切りが札の下にはみ出す）。文の配列
  share.drawProblems = function (log) {
    var bad = [];
    if (!log) return ['記録がない'];
    var E = 0.5;
    log.texts.forEach(function (t) {
      var name = '「' + (t.text.length > 12 ? t.text.slice(0, 12) + '…' : t.text) + '」';
      if (t.frameLeft < -E || t.frameRight > log.width + E) bad.push(name + 'の枠が画像の外（' + Math.round(t.frameLeft) + '〜' + Math.round(t.frameRight) + '）');
      if (t.left < t.frameLeft - E || t.right > t.frameRight + E) bad.push(name + 'が枠からはみ出す（幅 ' + Math.round(t.right - t.left) + ' > 枠 ' + Math.round(t.frameRight - t.frameLeft) + '）');
      if (t.top < -E || t.bottom > log.height + E) bad.push(name + 'が画像の上下の外（' + Math.round(t.top) + '〜' + Math.round(t.bottom) + '）');
    });
    log.boxes.forEach(function (b) {
      if (b.bottom > b.limit + E) bad.push(b.name + 'の下端 ' + Math.round(b.bottom) + ' > ' + b.limit);
    });
    return bad;
  };
})();
