// 選手の保存（T-302）。localStorage の読み書きはすべてここを通し、必ず try/catch で包む。
// 中身の形は Dopa.save（docs/api.md 11節）に任せ、UI は「どこに書くか」と「書けたか」だけを持つ。
//
// - 起動時（ui.start）：ふつうに開いたときだけ localStorage の config.save.storageKey を読む。
//   ?screen=・?preset=・?selftest・?sim のどれかがあれば、見本の状態で開き、localStorage を読み書きしない（ui.closeStore）
// - 読めないとき（例外、プライベートモードなど）はメモリの上だけで遊べる（reason: 'unavailable'）
// - parse の error が json・shape・version のときは、元のデータを上書きしない（D-031）。保存はメモリの上だけ
// - 'empty'（まだ何もない）はふつうに保存する
// - 書き込みの失敗（容量超えなど）も受け止め、遊びは止めない（writeFailed）
// - 読めなかった選手がいる（parse の dropped が1以上）ときは、最初に上書きする前に元の文字列を
//   key + BACKUP_SUFFIX（dopadama.v1.bak）に1回だけ控える（D-039）。控えがすでにあれば書かない。
//   控えを書けない（例外）ときは、元のデータを失わないよう上書きしない（writeFailed・backupFailed。次の保存でまた試す）
//
// ui.saveBackend：書き込み先 { storage, key, backup }。null なら書かない。
//   backup は、上書きの前に控える元の文字列（控える必要がない・もう控えたら null）
// ui.saveStatus ：{ mode, reason, dropped, writeFailed, backup, backupFailed }
//   backup       null（控えは要らない）/ 'pending'（次の保存の前に控える）/ 'done'（控えがある）
//   backupFailed 控えを書けず、上書きを見送った
//   mode   'local'（書き込み先あり）/ 'memory'（メモリの上だけ）/ 'off'（見本・自己テスト。知らせない）
//   reason null / 'unavailable' / 'json' / 'shape' / 'version'（mode が 'memory' のときの理由）
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 控えのキーは保存のキーにこれを足したもの（D-039：dopadama.v1.bak）
  var BACKUP_SUFFIX = '.bak';
  ui.backupKeyOf = function (key) {
    return key + BACKUP_SUFFIX;
  };

  function offStatus() {
    return { mode: 'off', reason: null, dropped: 0, writeFailed: false, backup: null, backupFailed: false };
  }

  ui.saveBackend = null;
  ui.saveStatus = offStatus();

  // ブラウザの localStorage。プロパティを読むだけで例外を投げる環境があるので包む
  ui.browserStorage = function () {
    try {
      var s = globalThis.localStorage;
      return s && typeof s.getItem === 'function' ? s : null;
    } catch (e) {
      return null;
    }
  };

  // ふつうに開いたとき（見本・自己テスト・検証のどれでもない）だけ localStorage を使う
  ui.usesBrowserStorage = function (search) {
    var p = new URLSearchParams(search || '');
    return !p.has('screen') && !p.has('preset') && !p.has('selftest') && !p.has('sim');
  };

  // storage（getItem/setItem を持つもの。null なら使えない）の key を読み、ui.store にする
  ui.openStore = function (storage, key) {
    var status = { mode: 'memory', reason: null, dropped: 0, writeFailed: false, backup: null, backupFailed: false };
    var text = null;
    var readable = !!storage;
    if (readable) {
      try {
        text = storage.getItem(key);
      } catch (e) {
        readable = false;
      }
    }
    if (!readable) {
      status.reason = 'unavailable';
      ui.saveBackend = null;
      ui.store = Dopa.save.emptyStore();
      ui.saveStatus = status;
      return status;
    }
    var r = Dopa.save.parse(text);
    ui.store = r.store;
    status.dropped = r.dropped || 0;
    if (r.ok || r.error === 'empty') {
      status.mode = 'local';
      ui.saveBackend = { storage: storage, key: key, backup: null };
      if (status.dropped > 0) {
        // 上書きすると読めなかった選手が消えるので、最初の保存の前に元の文字列を控える（D-039）
        ui.saveBackend.backup = text;
        status.backup = 'pending';
        try {
          if (storage.getItem(ui.backupKeyOf(key)) !== null) status.backup = 'done';
        } catch (e) {
          // 控えの有無が分からなければ、保存のときにもう一度確かめる
        }
      }
    } else {
      // 壊れたデータ・版違い：元のデータを残すため、書き込み先を持たない（D-031）
      status.reason = r.error;
      ui.saveBackend = null;
    }
    ui.saveStatus = status;
    return status;
  };

  // ブラウザの localStorage を開く（起動時。key を省くと config.save.storageKey。自己テストはテスト用のキーを渡す）
  ui.openBrowserStore = function (key) {
    return ui.openStore(ui.browserStorage(), key || Dopa.config.save.storageKey);
  };

  // 保存を使わない（見本・自己テスト）。メモリの Store はそのまま
  ui.closeStore = function () {
    ui.saveBackend = null;
    ui.saveStatus = offStatus();
  };

  // 上書きの前の控え（D-039）。控えが要らない・控えがすでにある・いま書けたら true。
  // すでに控えがあれば書かない（最初の控えを残す）。読み書きで例外なら false
  function ensureBackup(b) {
    if (b.backup === null || b.backup === undefined) return true;
    var bakKey = ui.backupKeyOf(b.key);
    try {
      if (b.storage.getItem(bakKey) === null) b.storage.setItem(bakKey, b.backup);
    } catch (e) {
      return false;
    }
    b.backup = null;
    return true;
  }

  // いまの Store を書く。書き込み先がなければ何もしない。書けたら true。
  // 読めなかった選手がいるときは先に控えを書き、控えを書けなければ上書きしない（D-039）
  ui.persistStore = function () {
    var b = ui.saveBackend;
    if (!b) return false;
    if (!ensureBackup(b)) {
      ui.saveStatus.writeFailed = true;
      ui.saveStatus.backupFailed = true;
      return false;
    }
    if (ui.saveStatus.backup === 'pending') ui.saveStatus.backup = 'done';
    ui.saveStatus.backupFailed = false;
    try {
      b.storage.setItem(b.key, Dopa.save.serialize(ui.store || Dopa.save.emptyStore()));
      ui.saveStatus.writeFailed = false;
      return true;
    } catch (e) {
      ui.saveStatus.writeFailed = true;
      return false;
    }
  };

  // いまの選手がこの端末に残っているか（結果カードの見出しに使う）。'off' は見本なので残っている扱い
  ui.isPersisted = function () {
    var s = ui.saveStatus;
    return s.mode === 'off' || (s.mode === 'local' && !s.writeFailed);
  };

  // 選べる選手が0人のときに、保存の状態に合わせて出す説明（チームメイト選択など）。
  // 保存データを読めない・保存できないときは「次から呼べます」とは言わない
  ui.saveEmptyLines = function () {
    var s = ui.saveStatus;
    if (s.mode === 'memory') {
      var why =
        s.reason === 'version'
          ? '保存データが新しい版のため読めません。'
          : s.reason === 'json' || s.reason === 'shape'
            ? '保存データが壊れていて読めません。'
            : 'この端末では保存できません。';
      return [why, 'この回に遊んだ選手だけ呼べます。'];
    }
    if (s.dropped > 0) return ['読めなかった選手は呼べません。', '遊び終えた選手は、次からここで呼べます。'];
    return ['遊び終えた選手は、次からここで呼べます。', '今回はひとりで始めましょう。'];
  };

  // 知らせる文の一覧（なければ空）。[{ kind, text }]、kind は 'memory'（保存できていない）か 'dropped'
  ui.saveProblems = function () {
    var s = ui.saveStatus;
    var out = [];
    if (s.mode === 'off') return out;
    if (s.reason === 'unavailable') {
      out.push({ kind: 'memory', text: 'この端末では保存できません。遊んだ選手はページを閉じると消えます' });
    } else if (s.reason === 'version') {
      out.push({ kind: 'memory', text: '新しい版の保存データがあり読めません。元のデータを残すため、今回は保存しません' });
    } else if (s.reason) {
      out.push({ kind: 'memory', text: '保存データが壊れていて読めません。元のデータを残すため、今回は保存しません' });
    } else if (s.backupFailed) {
      out.push({ kind: 'memory', text: '読めなかった選手の控えを残せないため、保存しません。ページを閉じると消えます' });
    } else if (s.writeFailed) {
      out.push({ kind: 'memory', text: '保存に失敗しました（容量不足など）。いまの選手はページを閉じると消えます' });
    }
    if (s.dropped > 0) {
      // 控え（D-039）：控えがあれば「残しています」、まだなら「次の保存で残します」。控えを書けなかったときは上の文で知らせる
      var kept = s.backupFailed ? '' : s.backup === 'done' ? '（データは控えに残しています）' : '（データは次の保存で控えに残します）';
      out.push({ kind: 'dropped', text: '読めなかった選手が' + s.dropped + '人います' + kept });
    }
    return out;
  };

  // 知らせの箱（なければ null）。opts.compact なら1行目だけを短く出す（タイトル用）
  ui.saveNote = function (opts) {
    var list = ui.saveProblems();
    if (list.length === 0) return null;
    var el = ui.el;
    if (opts && opts.compact) {
      var text = list[0].kind === 'memory' ? '保存できない状態です（名鑑で詳しく）' : '読めなかった選手がいます（名鑑で詳しく）';
      return el('p', { class: 'save-note save-note--compact', role: 'status', 'data-save-note': list[0].kind }, [ui.icon('info'), el('span', { text: text })]);
    }
    return el(
      'div',
      { class: 'save-note', role: 'status', 'data-save-note': list.map(function (x) { return x.kind; }).join(' ') },
      list.map(function (x) {
        return el('p', { class: 'save-note__line' }, [ui.icon('info'), el('span', { text: x.text })]);
      }),
    );
  };

  // ---- 見本・自己テスト用の入れ物 ----
  // getItem/setItem/removeItem を持つ、メモリの上だけの入れ物。opts.failGet / opts.failSet で例外を投げる。
  // opts.failSetKey を渡すと、そのキーへの setItem だけ例外を投げる（控えを書けない場合の確認用）
  ui.memoryStorage = function (initial, opts) {
    var data = {};
    var writes = 0;
    if (initial) Object.keys(initial).forEach(function (k) { data[k] = String(initial[k]); });
    opts = opts || {};
    return {
      getItem: function (k) {
        if (opts.failGet) throw new Error('getItem は使えません（見本）');
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function (k, v) {
        writes++;
        if (opts.failSet || (opts.failSetKey !== undefined && k === opts.failSetKey)) throw new Error('容量がいっぱいです（見本）');
        data[k] = String(v);
      },
      removeItem: function (k) {
        delete data[k];
      },
      writes: function () {
        return writes;
      },
      keys: function () {
        return Object.keys(data).sort();
      },
      raw: function (k) {
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
    };
  };
})();
