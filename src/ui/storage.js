// 選手の保存（T-302）。localStorage の読み書きはすべてここを通し、必ず try/catch で包む。
// 中身の形は Dopa.save（docs/api.md 11節）に任せ、UI は「どこに書くか」と「書けたか」だけを持つ。
//
// - 起動時（ui.start）：ふつうに開いたときだけ localStorage の config.save.storageKey を読む。
//   ?screen=・?preset=・?selftest・?sim・?seed= のどれかがあれば、localStorage を読み書きしない（ui.closeStore。?seed は D-043）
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
// ui.saveStatus ：{ mode, reason, dropped, writeFailed, backup, backupFailed, backupOld }
//   backup       null（控えは要らない）/ 'pending'（次の保存の前に控える）/ 'done'（控えがある）
//   backupFailed 控えを書けず、上書きを見送った
//   backupOld    'done' のうち、控えが前からあって今回の元の文字列と違う（今回読めなかった分は控えにない。T-406）
//   mode   'local'（書き込み先あり）/ 'memory'（メモリの上だけ）/ 'off'（見本・自己テスト・確認用の ?seed。知らせない）
//   reason null / 'unavailable' / 'json' / 'shape' / 'version'（mode が 'memory' のときの理由）
//          / 'seed'（mode が 'off' で、確認用の ?seed=N だけで開いた。保存しない。isPersisted は false。D-043）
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
    return { mode: 'off', reason: null, dropped: 0, writeFailed: false, backup: null, backupFailed: false, backupOld: false };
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

  // ふつうに開いたとき（見本・自己テスト・検証・確認用の ?seed のどれでもない）だけ localStorage を使う。
  // ?seed=N は確認用の URL なので、本物の保存を読みも書きもしない（D-043）
  var NO_STORAGE_PARAMS = ['screen', 'preset', 'selftest', 'sim', 'seed'];
  ui.usesBrowserStorage = function (search) {
    var p = new URLSearchParams(search || '');
    return !NO_STORAGE_PARAMS.some(function (name) { return p.has(name); });
  };

  // storage（getItem/setItem を持つもの。null なら使えない）の key を読み、ui.store にする
  ui.openStore = function (storage, key) {
    var status = { mode: 'memory', reason: null, dropped: 0, writeFailed: false, backup: null, backupFailed: false, backupOld: false };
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
          var bak = storage.getItem(ui.backupKeyOf(key));
          if (bak !== null) {
            status.backup = 'done';
            // 控えが今回の元の文字列と違えば、前からある控え（今回読めなかった分は入っていない。T-406）
            status.backupOld = bak !== text;
          }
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
  // reason に 'seed' を渡すと、確認用の ?seed=N で開いた（D-043）印にする。結果カードが「保存しました」と言わない
  ui.closeStore = function (reason) {
    ui.saveBackend = null;
    ui.saveStatus = offStatus();
    if (reason === 'seed') ui.saveStatus.reason = 'seed';
  };

  // 確認用の ?seed=N だけで開いた（見本・自己テスト・検証ではない）か。D-043
  ui.isSeedOnly = function (search) {
    var p = new URLSearchParams(search || '');
    return p.has('seed') && NO_STORAGE_PARAMS.every(function (name) { return name === 'seed' || !p.has(name); });
  };

  // 上書きの前の控え（D-039）。控えが要らない・控えがすでにある・いま書けたら true。
  // すでに控えがあれば書かない（最初の控えを残す）。読み書きで例外なら false
  // 前からある控えが今回の元の文字列と違えば ui.saveStatus.backupOld を true にする（今回の分は控えにない。T-406）
  function ensureBackup(b) {
    if (b.backup === null || b.backup === undefined) return true;
    var bakKey = ui.backupKeyOf(b.key);
    try {
      var old = b.storage.getItem(bakKey);
      if (old === null) b.storage.setItem(bakKey, b.backup);
      else ui.saveStatus.backupOld = old !== b.backup;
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

  // ---- 設定（効果音のオン・オフなど。T-402） ----
  // 選手の保存とは別のキー（config.save.storageKey + '.' + 名前。効果音は dopadama.v1.sound）に文字列で置く。
  // 選手の保存と同じく、ふつうに開いたときだけ localStorage を使う（見本・自己テスト・確認用の ?seed では読み書きしない）。
  // storage を渡すとそれを使う（自己テストは memoryStorage を渡す）。例外は受け止め、読めなければ null、書けなければ false
  ui.prefStorage = function () {
    return typeof location !== 'undefined' && ui.usesBrowserStorage(location.search) ? ui.browserStorage() : null;
  };

  ui.prefKeyOf = function (name) {
    return Dopa.config.save.storageKey + '.' + name;
  };

  ui.readPref = function (name, storage) {
    var s = storage === undefined ? ui.prefStorage() : storage;
    if (!s) return null;
    try {
      return s.getItem(ui.prefKeyOf(name));
    } catch (e) {
      return null;
    }
  };

  ui.writePref = function (name, value, storage) {
    var s = storage === undefined ? ui.prefStorage() : storage;
    if (!s) return false;
    try {
      s.setItem(ui.prefKeyOf(name), String(value));
      return true;
    } catch (e) {
      return false;
    }
  };

  // ---- 前回の設定（M10、T-1004。キー dopadama.v1.last。形と検査は Dopa.save の LastSetup） ----
  // 読み書きは readPref・writePref と同じ決まり（ふつうに開いたときだけ localStorage。確認用の ?seed= などでは読み書きしない）。
  // storage を省くと ui.lastStorage（見本・自己テストが memoryStorage を置く。ふつうは undefined で prefStorage）
  function lastStorageOf(storage) {
    return storage === undefined ? ui.lastStorage : storage;
  }
  // 読めた LastSetup か null（読めない・壊れている・版違いはボタンを出さない）
  ui.readLastSetup = function (storage) {
    var r = Dopa.save.parseLastSetup(ui.readPref('last', lastStorageOf(storage)));
    return r.ok ? r.setup : null;
  };
  // 1年目が始まった state から書く。書けたら true（書けなくても遊びは止めない）
  ui.writeLastSetup = function (state, storage) {
    var setup = Dopa.save.lastSetupOf(state);
    return !!setup && ui.writePref('last', Dopa.save.serializeLastSetup(setup), lastStorageOf(storage));
  };

  // いまの選手がこの端末に残っているか（結果カードの見出しに使う）。'off' は見本なので残っている扱い
  ui.isPersisted = function () {
    var s = ui.saveStatus;
    if (s.mode === 'off') return s.reason !== 'seed';
    return s.mode === 'local' && !s.writeFailed;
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
    if (s.dropped > 0) return ['名鑑に残せなかった選手は呼べません。', '入団した選手は、次からここで呼べます。'];
    return ['ドラフトで指名されて入団した選手は、次からここで呼べます。', '今回はひとりで始めましょう。'];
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
      // 控え（D-039）：控えがあれば「残しています」、まだなら「次の保存で残します」。控えを書けなかったときは上の文で知らせる。
      // 前からある控え（backupOld）には今回読めなかった分が入っていないので、そう書く（T-406）
      var kept = s.backupFailed
        ? ''
        : s.backup === 'done'
          ? s.backupOld
            ? '（以前のデータは控えに残しています。今回読めなかった分は控えにありません）'
            : '（データは控えに残しています）'
          : '（データは次の保存で控えに残します）';
      // dropped には、壊れた選手のほか、いまの決まりでは残せない選手（M5 までに残した指名されなかった選手。D-053）も入る
      out.push({ kind: 'dropped', text: '名鑑に残せない選手が' + s.dropped + '人いました。指名されなかった選手など、いまの決まりでは残せない選手や壊れたデータです' + kept });
    }
    return out;
  };

  // 知らせの箱（なければ null）。opts.compact なら1行目だけを短く出す（タイトル用）
  ui.saveNote = function (opts) {
    var list = ui.saveProblems();
    if (list.length === 0) return null;
    var el = ui.el;
    if (opts && opts.compact) {
      var text = list[0].kind === 'memory' ? '保存できない状態です（名鑑で詳しく）' : '名鑑に残せない選手がいました（名鑑で詳しく）';
      return el('p', { class: 'save-note save-note--compact', role: 'status', 'data-save-note': list[0].kind, 'data-note': true }, [ui.icon('info'), el('span', { text: text })]);
    }
    return el(
      'div',
      { class: 'save-note', role: 'status', 'data-save-note': list.map(function (x) { return x.kind; }).join(' '), 'data-note': true },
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
