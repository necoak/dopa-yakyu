// 自己テスト：共有（M13、W4。T-1310。D-120・D-123）。?selftest のときだけ動く（検査用の1枚にだけ入る。D-108）。規則は持たない。
//
// 作りものの navigator（share・canShare・clipboard）・location・execCommand のコピーを ui.share.setEnv で渡し、本物のボタンを押して確かめる。
// (1) 押した同じ処理の中で share が呼ばれる（click の中で印を立て、share が呼ばれたときに印を読む）
// (2) 渡す text が Dopa.view.shareText と同じ。url は location が http・https のときだけで、origin + pathname（問い合わせと # なし）
// (3) 結果：canShare が true なら files に PNG（image/png・.png・1080×1920）が1つ、false・canShare なしなら files なし
// (4) share がない環境：文（と URL）をクリップボードへ（clipboard がだめなら execCommand）。タイトルは「コピーしました」、
//     結果は保存の窓（<a download> と閉じる）。コピーも保存もできないタイトルではボタンを出さない
// (5) AbortError（ユーザーがやめた）では何も出さない。ほかの失敗はコピーに切り替える
// (6) 画像：すべての終わり方・長い名前（全角の幅の広い字8文字）・いちばん長い経歴（5段階・各3回のドラフト）・特殊能力5つ・
//     称号と記録の更新の全部で、描いた文字の幅（measureText）が枠の内、区切りが札の内（ui.share.drawProblems）
// 「壊すと気づく」：押す処理を後回しにする・UI が文を作る・URL に問い合わせを残す・canShare を無視する・AbortError を失敗と
// 扱う・コピーしない・縮めずに描く、のそれぞれで上の検査が不合格になることを確かめ、元に戻す
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var share = ui.share;

  var FAKE_ORIGIN = 'ORIGIN';
  var FAKE_PATH = '/dopa/index.html';

  function cfg() {
    return Dopa.config;
  }

  // 作りものの navigator。opts.share：'ok' | 'abort' | 'fail' | 'throw' | null（なし）。opts.canShare：true | false | null（なし）。
  // opts.clipboard：'ok' | 'fail' | null（なし）
  function fakeNav(opts) {
    var rec = { shares: [], canShareArgs: [], clips: [], inClick: false };
    var nav = {};
    if (opts.share) {
      nav.share = function (data) {
        rec.shares.push({ data: data, inClick: rec.inClick });
        if (opts.share === 'throw') throw new Error('作りものの失敗');
        if (opts.share === 'abort') {
          var e = new Error('やめた');
          e.name = 'AbortError';
          return Promise.reject(e);
        }
        if (opts.share === 'fail') {
          var f = new Error('断られた');
          f.name = 'NotAllowedError';
          return Promise.reject(f);
        }
        return Promise.resolve();
      };
    }
    if (opts.canShare === true || opts.canShare === false) {
      nav.canShare = function (d) {
        rec.canShareArgs.push(d);
        return opts.canShare;
      };
    }
    if (opts.clipboard) {
      nav.clipboard = {
        writeText: function (t) {
          rec.clips.push(t);
          return opts.clipboard === 'ok' ? Promise.resolve() : Promise.reject(new Error('書けない'));
        },
      };
    }
    return { nav: nav, rec: rec };
  }

  function fakeLoc(protocol) {
    return { protocol: protocol, origin: FAKE_ORIGIN, pathname: FAKE_PATH, search: '?seed=3&screen=result', hash: '#top', href: FAKE_ORIGIN + FAKE_PATH + '?seed=3&screen=result#top' };
  }

  function shareButton(root) {
    return root.querySelector('[data-action="share"]');
  }

  // ボタンを押す（押している間だけ rec.inClick を立てる）。戻り値は ui.share.press の戻り値
  function pressWith(root, env, rec) {
    var btn = shareButton(root);
    if (!btn) throw new Error('共有のボタンがない');
    share.lastPress = null;
    share.setEnv(env);
    rec.inClick = true;
    try {
      btn.click();
    } finally {
      rec.inClick = false;
    }
    return share.lastPress || { done: Promise.resolve() };
  }

  function clearUi(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.share-toast, .share-panel'), function (n) { n.remove(); });
  }

  // 検査のあと、元の環境に戻す。見本 title:share・result:share-copy（ctx.sharePress）は、押した形（知らせ・保存の窓）に戻す
  function restore(root, saved) {
    share.setEnv(saved);
    clearUi(root);
    var cc = ui.currentContext();
    var btn = shareButton(root);
    var pressed = cc && (cc.sharePress || (root.getAttribute('data-screen') === 'title' && cc.params && cc.params.preset === 'share'));
    if (!pressed || !btn) return Promise.resolve();
    share.lastPress = null;
    btn.click();
    return share.lastPress ? share.lastPress.done : Promise.resolve();
  }

  function finish(root, saved, result) {
    return restore(root, saved).then(function () { return result; });
  }

  function finishError(root, saved) {
    return function (e) {
      return restore(root, saved).then(function () { throw e; });
    };
  }

  // (1)(2)(3) の検査：share に渡したものの問題（文の配列）。expect：{ text, url（null ならなし）, files（数。結果だけ） }
  ui.shareCallProblems = function (rec, expect) {
    var bad = [];
    if (rec.shares.length !== 1) return ['share が ' + rec.shares.length + ' 回呼ばれた（1回のはず）'];
    var call = rec.shares[0];
    if (!call.inClick) bad.push('share が押した処理の外で呼ばれた');
    var d = call.data || {};
    if (d.text !== expect.text) bad.push('text が shareText と違う（' + String(d.text).slice(0, 20) + '…）');
    // 仕様は title を付けない（共有先で文が二重に出るのを避ける。D-132 (4)。T-1311 の QA の申し送り3）
    if ('title' in d) bad.push('title を付けた（' + d.title + '）');
    if (expect.url === null && 'url' in d) bad.push('url を付けた（' + d.url + '）');
    if (expect.url !== null && d.url !== expect.url) bad.push('url が違う（' + d.url + '）');
    var n = d.files ? d.files.length : 0;
    if (n !== (expect.files || 0)) bad.push('files が ' + n + ' 個（' + (expect.files || 0) + ' 個のはず）');
    if (n === 1) {
      var f = d.files[0];
      if (f.type !== 'image/png') bad.push('画像の型が ' + f.type);
      if (!/\.png$/.test(f.name || '')) bad.push('画像の名前が ' + f.name);
      if (!(f.size > 0)) bad.push('画像が空');
    }
    return bad;
  };

  // PNG の大きさ（IHDR）を読む
  function pngSize(blob) {
    if (!blob || typeof blob.arrayBuffer !== 'function') return Promise.resolve(null);
    return blob.arrayBuffer().then(function (buf) {
      var v = new DataView(buf);
      return { width: v.getUint32(16), height: v.getUint32(20) };
    });
  }

  function listResult(bad, okDetail) {
    if (!bad.length) return { ok: true, detail: okDetail };
    return { ok: false, detail: bad.slice(0, 5).join(' / ') + (bad.length > 5 ? ' ほか' + (bad.length - 5) + '件' : '') };
  }

  // 1回押して、share に渡したものの問題を返す（kind・nav の作り・location の protocol）
  function shareRun(root, kind, state, navOpts, protocol) {
    var f = fakeNav(navOpts);
    var loc = fakeLoc(protocol);
    var p = pressWith(root, { nav: f.nav, loc: loc }, f.rec);
    var expect = { text: Dopa.view.shareText(kind, kind === 'result' ? state : undefined), url: protocol === 'http:' || protocol === 'https:' ? FAKE_ORIGIN + FAKE_PATH : null, files: navOpts.expectFiles || 0 };
    return Promise.resolve(p.done).then(function () {
      return { problems: ui.shareCallProblems(f.rec, expect), rec: f.rec };
    });
  }

  // 押す処理を一時的に差し替える（壊す実演）。fn の Promise が済むと戻す
  function patched(obj, key, replacement, fn) {
    var orig = obj[key];
    obj[key] = replacement(orig);
    var out;
    try {
      out = fn();
    } catch (e) {
      obj[key] = orig;
      throw e;
    }
    return Promise.resolve(out).then(function (v) { obj[key] = orig; return v; }, function (e) { obj[key] = orig; throw e; });
  }

  // ---- タイトル ----
  ui.registerSelfTest('共有：タイトル（M13、W4）', function (ctx) {
    var root = ctx.root;
    var saved = share.getEnv();
    var bad = [];
    var notes = [];
    var btn = shareButton(root);
    if (!btn) return '共有のボタンがない（この環境ではコピーできるはず）';
    var r = btn.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) bad.push('ボタンが ' + Math.round(r.width) + '×' + Math.round(r.height));
    function step(label, navOpts, protocol, check) {
      return function () {
        clearUi(root);
        return shareRun(root, 'title', null, navOpts, protocol).then(function (res) {
          res.problems.forEach(function (p) { bad.push(label + '：' + p); });
          if (check) check(res);
        });
      };
    }
    var chain = Promise.resolve()
      .then(step('https', { share: 'ok' }, 'https:'))
      .then(step('http', { share: 'ok', canShare: true }, 'http:'))
      .then(step('file', { share: 'ok' }, 'file:'))
      // (5) やめた：何も出さず、写さない
      .then(step('AbortError', { share: 'abort', clipboard: 'ok' }, 'https:', function (res) {
        if (root.querySelector('.share-toast, .share-panel')) bad.push('AbortError で知らせが出た');
        if (res.rec.clips.length) bad.push('AbortError で写した');
      }))
      // ほかの失敗：写して「コピーしました」
      .then(step('NotAllowedError', { share: 'fail', clipboard: 'ok' }, 'https:', function (res) {
        if (res.rec.clips.length !== 1) bad.push('失敗のあとに写していない');
        var t = root.querySelector('.share-toast');
        if (!t || t.textContent !== 'コピーしました') bad.push('失敗のあとに「コピーしました」が出ない');
      }))
      // (4) 共有シートがない：文と URL を写して「コピーしました」
      .then(function () {
        clearUi(root);
        var f = fakeNav({ clipboard: 'ok' });
        var p = pressWith(root, { nav: f.nav, loc: fakeLoc('https:') }, f.rec);
        return p.done.then(function () {
          var want = Dopa.view.shareText('title') + '\n' + FAKE_ORIGIN + FAKE_PATH;
          if (f.rec.clips[0] !== want) bad.push('写した文が違う（' + String(f.rec.clips[0]).slice(0, 20) + '…）');
          var t = root.querySelector('.share-toast');
          if (!t || t.textContent !== 'コピーしました') bad.push('「コピーしました」が出ない');
          else notes.push('コピーの知らせ');
        });
      })
      // clipboard がだめなら execCommand
      .then(function () {
        clearUi(root);
        var f = fakeNav({ clipboard: 'fail' });
        var execs = [];
        var p = pressWith(root, { nav: f.nav, loc: fakeLoc('file:'), exec: function (t) { execs.push(t); return true; } }, f.rec);
        return p.done.then(function () {
          if (execs[0] !== Dopa.view.shareText('title')) bad.push('clipboard がだめなときに execCommand で写していない');
        });
      })
      // コピーもできないならボタンを出さない
      .then(function () {
        clearUi(root);
        share.setEnv({ nav: {}, loc: null, exec: null });
        var shown = share.available('title');
        var holder = document.createElement('div');
        var b = share.button('title');
        if (b) holder.appendChild(b);
        if (shown || b) bad.push('共有もコピーもできない環境でボタンを出す');
      })
      .then(function () {
        return finish(root, saved, listResult(bad, '押した処理の中で share・文は shareText・URL は http(s) だけ・やめたら何も出さない・コピーに切り替え・' + notes.join('・')));
      }, finishError(root, saved));
    return chain;
  }, { screen: 'title' });

  // 壊すと気づく（タイトル）
  ui.registerSelfTest('共有：壊すと気づく（M13、W4）', function (ctx) {
    var root = ctx.root;
    var saved = share.getEnv();
    var bad = [];
    function mustFail(label, run) {
      return function () {
        clearUi(root);
        return Promise.resolve(run()).then(function (problems) {
          if (!problems.length) bad.push(label + 'に気づかない');
        });
      };
    }
    return Promise.resolve()
      // 押す処理を後回しにする（iOS の Safari が断る形）
      .then(mustFail('後回しの share', function () {
        var later = null;
        return patched(share, 'press', function (orig) {
          return function (kind, state) {
            later = Promise.resolve().then(function () { return orig(kind, state).done; });
            return { done: Promise.resolve().then(function () { return later; }) };
          };
        }, function () {
          return shareRun(root, 'title', null, { share: 'ok' }, 'https:').then(function (res) { return res.problems; });
        });
      }))
      // UI が自分で文を作る
      .then(mustFail('shareText と違う文', function () {
        return patched(share, 'text', function () { return function () { return '自分で作った文'; }; }, function () {
          return shareRun(root, 'title', null, { share: 'ok' }, 'https:').then(function (res) { return res.problems; });
        });
      }))
      // URL に問い合わせを残す
      .then(mustFail('問い合わせの残る URL', function () {
        return patched(share, 'pageUrl', function () { return function (loc) { return loc && loc.href; }; }, function () {
          return shareRun(root, 'title', null, { share: 'ok' }, 'https:').then(function (res) { return res.problems; });
        });
      }))
      // file: でも URL を付ける
      .then(mustFail('file: の URL', function () {
        return patched(share, 'pageUrl', function () { return function (loc) { return loc ? loc.origin + loc.pathname : null; }; }, function () {
          return shareRun(root, 'title', null, { share: 'ok' }, 'file:').then(function (res) { return res.problems; });
        });
      }))
      // AbortError を失敗と扱う（知らせが出る）
      .then(mustFail('AbortError の知らせ', function () {
        return patched(share, 'isAbort', function () { return function () { return false; }; }, function () {
          return shareRun(root, 'title', null, { share: 'abort', clipboard: 'ok' }, 'https:').then(function () {
            return root.querySelector('.share-toast, .share-panel') ? ['知らせが出た'] : [];
          });
        });
      }))
      // 共有シートがないのに写さない
      .then(mustFail('写さないコピー', function () {
        return patched(share, 'copy', function () { return function () { return Promise.resolve(true); }; }, function () {
          var f = fakeNav({ clipboard: 'ok' });
          var p = pressWith(root, { nav: f.nav, loc: null }, f.rec);
          return p.done.then(function () { return f.rec.clips.length === 1 ? [] : ['写していない']; });
        });
      }))
      // share に title を付ける（T-1312 で足した検査。共有先で文が二重に出る）
      .then(mustFail('title を付けた share', function () {
        var f = fakeNav({ share: 'ok' });
        var orig = f.nav.share;
        f.nav.share = function (data) {
          var d = { title: 'ドパ球' };
          Object.keys(data || {}).forEach(function (k) { d[k] = data[k]; });
          return orig(d);
        };
        var p = pressWith(root, { nav: f.nav, loc: fakeLoc('https:') }, f.rec);
        return Promise.resolve(p.done).then(function () {
          return ui.shareCallProblems(f.rec, { text: Dopa.view.shareText('title'), url: FAKE_ORIGIN + FAKE_PATH, files: 0 });
        });
      }))
      .then(function () {
        return finish(root, saved, listResult(bad, '7つの壊し方すべてで不合格になった（後回し・自前の文・問い合わせ・file: の URL・AbortError・写さない・title を付ける）'));
      }, finishError(root, saved));
  }, { screen: 'title' });

  // ---- 結果カード ----

  // 幅の広い長い見本（画像の検査用）。値は見た目の確かめのためだけ（規則ではない）
  function longest(list, labelOf) {
    return list.slice().sort(function (a, b) { return labelOf(b).length - labelOf(a).length; });
  }

  // 見本の特殊能力の数（M16 の Q4 で持てる数の上限はなくなった。画像の見本は前の上限の5つ。多いときの収まりは T-1608）
  var SAMPLE_ABILITIES = 5;
  function abilityIds() {
    var A = cfg().abilities;
    var ids = [];
    ['rare', 'minus'].forEach(function (k) {
      Object.keys(A[k] || {}).forEach(function (id) {
        if (A[k][id] && typeof A[k][id] === 'object' && A[k][id].label) ids.push(id);
      });
    });
    Object.keys((A.talent && A.talent.names) || {}).forEach(function (s) { ids.push('talent:' + s); });
    var known = ids.filter(function (id) { return Dopa.view.abilityKind(id) !== null && Dopa.view.abilityLabel(id) !== id; });
    return longest(known, function (id) { return Dopa.view.abilityLabel(id); }).slice(0, SAMPLE_ABILITIES);
  }

  var CAREER_STAGES = ['elementary', 'junior', 'high', 'university', 'workUniv'];

  function longView(name, kind) {
    var C = cfg();
    var types = Object.keys(C.schools.types);
    var longType = longest(types, function (t) { return C.schools.types[t].label; })[0];
    var stats = {};
    (C.player.stats[kind] || []).forEach(function (k) { stats[k] = 100; });
    var draft = function (age, drafted, decision) { return { drafted: drafted, rank: drafted ? 12 : null, decision: decision, age: age }; };
    return {
      id: 'pselftest',
      name: name,
      kind: kind,
      position: kind === 'pitcher' ? 'pitcher' : longest(Object.keys(C.player.positions), function (p) { return C.player.positions[p].label; })[0],
      pitcherStyle: kind === 'pitcher' ? Object.keys(C.player.pitcherStyles)[0] : null,
      stats: stats,
      overall: 100,
      abilities: abilityIds(),
      growthType: longest(Object.keys(C.growthTypes), function (g) { return C.growthTypes[g].label; })[0],
      genius: true,
      mode: 'veryEasy',
      draftRank: 12,
      route: 'workUniv',
      draftAge: 24,
      career: CAREER_STAGES.map(function (stage, i) {
        var many = i >= 2;
        return {
          stage: stage,
          school: { name: 'ＷＷＷＷＷＷＷＷＷＷ', type: longType },
          regularYear: 1,
          tiers: [3, 3, 3, 3],
          roles: ['regular', 'regular', 'regular', 'regular'],
          bestTier: 3,
          draft: null,
          drafts: many ? [draft(18 + i, false, null), draft(19 + i, true, 'refuse'), draft(20 + i, true, 'join')] : [],
        };
      }),
      teammates: [],
    };
  }

  function allMarks() {
    var C = cfg().result;
    var updates = {};
    Object.keys(C.updateLabels).forEach(function (k) { updates[k] = true; });
    return { titles: C.titles.map(function (t) { return { id: t.id, label: t.label, note: t.note }; }), updates: updates };
  }

  var ENDINGS = [
    { type: 'joined', reason: 'joined', route: 'workUniv', draftAge: 24, draftRank: 12 },
    { type: 'retired', reason: 'quit', route: 'university', draftAge: 22 },
    { type: 'retired', reason: 'lastDraft', route: 'workUniv', draftAge: 24 },
    { type: 'retired', reason: 'released', release: { stage: 'workHigh', year: 5, overall: 47.9, threshold: 48 } },
    { type: 'retired' },
  ];

  // (6) の見本の組：終わり方5つ × 名前2つ × 打者・投手。drawCard に渡す state と、ui.resultView の差し替えの値
  function drawCases() {
    var out = [];
    ENDINGS.forEach(function (ending) {
      ['ＷＷＷＷＷＷＷＷ', '剛速球ドパ之介丸'].forEach(function (name) {
        ['batter', 'pitcher'].forEach(function (kind) {
          var view = longView(name, kind);
          if (ending.type !== 'joined') view.ending = ending;
          out.push({ label: (ending.reason || '古い引退') + '・' + name.slice(0, 2) + '・' + kind, view: view, state: { phase: 'result', mode: 'veryEasy', ending: ending, result: ending.type === 'joined' ? view : null } });
        });
      });
    });
    return out;
  }

  // 見本を描いて問題を集める（ui.resultView・ui.resultMarks を一時的に差し替える）
  function drawCheck(cases, opts) {
    var origView = ui.resultView;
    var origMarks = ui.resultMarks;
    var bad = [];
    var omitted = {};
    var canvas = document.createElement('canvas');
    try {
      cases.forEach(function (c) {
        ui.resultView = function () { return c.view; };
        ui.resultMarks = function () { return allMarks(); };
        var log = share.drawCard(c.state, canvas, opts);
        if (canvas.width !== share.WIDTH || canvas.height !== share.HEIGHT) bad.push(c.label + '：画像が ' + canvas.width + '×' + canvas.height);
        share.drawProblems(log).forEach(function (p) { bad.push(c.label + '：' + p); });
        log.omitted.forEach(function (o) { omitted[o.replace(/ \d+.*$/, '')] = true; });
      });
    } finally {
      ui.resultView = origView;
      ui.resultMarks = origMarks;
    }
    return { bad: bad, omitted: Object.keys(omitted) };
  }

  ui.registerSelfTest('共有：結果カード（M13、W4）', function (ctx) {
    var root = ctx.root;
    var state = ctx.state || (ui.currentContext() && ui.currentContext().state);
    var saved = share.getEnv();
    var bad = [];
    var notes = [];
    var btn = shareButton(root);
    if (!btn) return '共有のボタンがない';
    var head = root.querySelector('.head');
    var sound = root.querySelector('[data-action="sound"]');
    if (!head || btn.parentElement !== head) bad.push('ボタンが見出しの中にない');
    if (sound && !(btn.compareDocumentPosition(sound) & Node.DOCUMENT_POSITION_FOLLOWING)) bad.push('ボタンが音のボタンの左にない');
    var slot = share.prepared(state);
    if (!slot) return '結果の画像を先に作っていない';
    if (slot.error) return '結果の画像を描けない：' + slot.error.message;
    share.drawProblems(slot.info).forEach(function (p) { bad.push('この画面の画像：' + p); });
    return slot.done.then(function () {
      if (!slot.file) bad.push('PNG のファイルができていない');
      return pngSize(slot.blob);
    }).then(function (size) {
      if (!size || size.width !== share.WIDTH || size.height !== share.HEIGHT) bad.push('PNG の大きさが ' + (size ? size.width + '×' + size.height : '読めない'));
      clearUi(root);
      return shareRun(root, 'result', state, { share: 'ok', canShare: true, expectFiles: 1 }, 'https:');
    }).then(function (res) {
      res.problems.forEach(function (p) { bad.push('canShare true：' + p); });
      if (res.rec.canShareArgs.length !== 1 || !res.rec.canShareArgs[0].files || res.rec.canShareArgs[0].files.length !== 1) bad.push('canShare に files を1つ渡していない');
      return shareRun(root, 'result', state, { share: 'ok', canShare: false }, 'file:');
    }).then(function (res) {
      res.problems.forEach(function (p) { bad.push('canShare false：' + p); });
      return shareRun(root, 'result', state, { share: 'ok' }, 'http:');
    }).then(function (res) {
      res.problems.forEach(function (p) { bad.push('canShare なし：' + p); });
      clearUi(root);
      return shareRun(root, 'result', state, { share: 'abort', canShare: true, clipboard: 'ok', expectFiles: 1 }, 'https:');
    }).then(function (res) {
      if (root.querySelector('.share-toast, .share-panel')) bad.push('AbortError で窓か知らせが出た');
      if (res.rec.clips.length) bad.push('AbortError で写した');
      clearUi(root);
      // (4) 共有シートがない：写して、保存の窓（<a download>）
      var f = fakeNav({ clipboard: 'ok' });
      var p = pressWith(root, { nav: f.nav, loc: fakeLoc('https:') }, f.rec);
      return p.done.then(function () {
        if (f.rec.clips[0] !== Dopa.view.shareText('result', state) + '\n' + FAKE_ORIGIN + FAKE_PATH) bad.push('写した文が違う');
        var panel = root.querySelector('.share-panel');
        var a = panel && panel.querySelector('a[download][data-action="share-save"]');
        if (!a) bad.push('保存の窓に「画像を保存」がない');
        else if (!/^(blob|data):/.test(a.getAttribute('href') || '') || !/\.png$/.test(a.getAttribute('download'))) bad.push('保存のリンクが PNG の blob でない');
        else notes.push('保存の窓');
        var msg = panel && panel.querySelector('[data-copied="1"]');
        if (!msg) bad.push('保存の窓に「コピーしました」がない');
        var close = panel && panel.querySelector('[data-action="share-close"]');
        var cr = close && close.getBoundingClientRect();
        var ar = a && a.getBoundingClientRect();
        if (!cr || cr.height < 44 || !ar || ar.height < 44) bad.push('保存の窓のボタンが 44px 未満');
        if (close) close.click();
        if (root.querySelector('.share-panel')) bad.push('閉じるで窓が消えない');
      });
    }).then(function () {
      // (6) すべての終わり方・長い名前・長い経歴・特殊能力5つ・称号の全部
      if (abilityIds().length !== SAMPLE_ABILITIES) bad.push('特殊能力の見本が ' + abilityIds().length + ' 個');
      var res = drawCheck(drawCases());
      res.bad.forEach(function (p) { bad.push(p); });
      if (res.omitted.indexOf('特殊能力') >= 0 || res.omitted.indexOf('経歴') >= 0) bad.push('省いたもの：' + res.omitted.join('・'));
      notes.push('画像の見本 ' + drawCases().length + '通り（省いたのは ' + (res.omitted.join('・') || 'なし') + '）');
      return finish(root, saved, listResult(bad, '画像を先に作る・PNG 1080×1920・canShare true で files 1つ／false・なしで files なし・URL は http(s) だけ・やめたら何も出さない・' + notes.join('・')));
    }, finishError(root, saved));
  }, { screen: 'result' });

  ui.registerSelfTest('共有：結果を壊すと気づく（M13、W4）', function (ctx) {
    var root = ctx.root;
    var state = ctx.state || (ui.currentContext() && ui.currentContext().state);
    var saved = share.getEnv();
    var bad = [];
    var slot = share.prepared(state);
    if (!slot) return '結果の画像を先に作っていない';
    return slot.done.then(function () {
      // canShare を無視して画像を添える
      return patched(share, 'canAttach', function () { return function () { return true; }; }, function () {
        return shareRun(root, 'result', state, { share: 'ok', canShare: false }, 'https:');
      });
    }).then(function (res) {
      if (!res.problems.length) bad.push('canShare が false なのに画像を添えても気づかない');
      // 縮めずに描く（長い名前がはみ出す）
      var broken = drawCheck(drawCases().slice(0, 2), { noFit: true });
      if (!broken.bad.length) bad.push('縮めずに描いても気づかない');
      return finish(root, saved, listResult(bad, 'canShare を無視する・縮めずに描く、のどちらも不合格になった（例：' + (broken.bad[0] || '') + '）'));
    }, finishError(root, saved));
  }, { screen: 'result' });

  // 共有のボタンがタイトルと結果カードだけにある（ほかの画面には置かない）
  ui.registerSelfTest('共有のボタンの置き場所（M13、W4）', function (ctx) {
    var screen = ctx.root.getAttribute('data-screen');
    var n = ctx.root.querySelectorAll('[data-action="share"]').length;
    var want = screen === 'title' || screen === 'result' ? 1 : 0;
    return { ok: n === want, detail: screen + ' に共有のボタン ' + n + ' 個（' + want + ' 個のはず）' };
  });
})();
