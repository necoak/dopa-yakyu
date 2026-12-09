// プレイ画面のリールの演出（T-401）。ui.playFx.onResult に入れ、スピンした直後の描画に重ねる。
//
// 見た目だけの演出で、規則は持たない。結果（役・伸び）はエンジンのイベントで決まっていて、画面はすでに描き終えている。
// ここでは描いたリールの上に回る絵柄を重ね、左上から順に外していく。止める時刻は描いたリールの役（[data-outcome]）と
// 役の並び（config.slot.outcomes の順と、超特大以上の先頭 homeRunOrBetterFrom）から決める。上位の役ほど止まる前に溜める。
//
// 時刻の数値は見た目の値なので、ここの FX_TIMING にまとめる（normal と、動きを減らす設定の reduce）。
// - リール i が止まる時刻：stop[0] = firstStop + 溜め(0)、stop[i] = stop[i-1] + step + 溜め(i)
// - 溜め(i)：役が超特大以上の先頭より HOLD_FROM_BELOW 個手前（特大）から上を段階 1, 2, 3…にして hold[段階] ミリ秒
// - 溜めている間（stop[i] - 溜め(i) から stop[i] まで）はそのリールが光って回りが遅くなり、台の残りが少し暗くなる
// - 全部止まってから land ミリ秒（止まる瞬間の動き）で終わる
//
// 目印（CSS は src/styles/fx.css）：
//   .play[data-fx="spin"]（演出中）→ [data-fx="end"]（終わった）、.play[data-fx-hold="段階"]（溜めている間）
//   .reel[data-fx="spin" | "hold" | "land"]、.reel[data-fx-level="段階"]、.reel > .reel__roll（回る絵柄）
//   .pstat[data-fx="wait" | "land"]（そのリールが止まるまで伸びた値と UP を見せない）
// T-404（D-046）：回っている間の画面下の能力一覧は、伸びる前の値とランク（spin イベントの r.before）にし、
//   そのリールが止まったら描いたときの値（伸びたあと）に戻す
// D-049：上の帯の「総合」（ランクと数値）も、回っている間は伸びる前の総合（state の能力をスピンした能力だけ r.before に
//   置きかえて Dopa.view.overall で求める）にし、全リールが止まったら描いたときの総合（伸びたあと）に戻す。
//   早送り・画面を離れるとき・動きを減らす設定でも、終わりは全部止まった見た目なので伸びたあとの総合になる
//
// 早送りと後片付け：play.js が info.signal（AbortSignal の形）を渡す。中断されたら残りをすぐに止めて終わりの見た目にし、
// Promise を解決する（ui.playFx.skip()、画面を離れるとき）。
// 見本の撮影：info.freeze（'spin' | 'partial' | 'hold' | 'landed'）を渡すと、その時刻の見た目で止めて進めない
// （Promise は中断されるまで解決しない）。ui.playFx.freezeTime(timeline, name) がその時刻を決める。
//
// T-402 で足したもの（光・振動・音は src/ui/fx.js の ui.fx と ui.sound）：
// - 止まった瞬間の効果：同じフレームで止まったリールのうち一番上の役で決める（ui.playFx.landingEffect）。
//   超特大以上なら画面全体の光・振動・音（ui.fx.celebrate。ドパ級はより強い）、特大は高い音、ほかは止まる音
// - 回っている間は回る音（溜めている間は高さが上がる音）。スピンがドパゾーン中（spin.zone）なら音を変える
// - ドパゾーン：.play[data-zone-status]（play.js。その step の zone イベントの enter | continue | end）。
//   回っている間は .play[data-zone-fx="on" | "off"] で、背景と台をスピンした年のゾーンの見た目にする（突入の年は止まるまで
//   ゾーンにしない、終わる年は止まるまでゾーンのまま）。止まりきったら外し、背景は新しい年の見た目へ移る（CSS の transition）。
//   続けて台の上に .zone-banner[data-zone-banner=状態]（突入・継続 N年目・終了・再突入）を短く出し、ゾーンの音を鳴らす
// M12（T-1202、D-112。docs/api.md 13節 M12）：
// - Z1：上の帯のゾーンと無名校の年の札・台の光（.play[data-zone-years]・[data-luck]）は、回っている間は spin イベントの
//   スピンした年の値（play.js が .play[data-zone-hud="spin"] を付けて描く）。帯を出す時刻（止まりきったとき。帯がない年も
//   同じ時刻）に ui.playHud.showNext で state（次の年）の値へ切り替える。早送り・中断でも finish を通るので終わりは次の年。
//   見本で止めた絵は 'zone' だけ切り替える（'spin'・'landed' などはスピンした年のまま）
// - Z2：どのゾーンの知らせを出すかは ui.playFx.zoneNotice(events) の1か所で決める。帯は ui.playFx.zoneBanner で出す
//   （スピンのあとと、大会・進学先・ドラフトのあとに play に入ったとき〔play.js〕で同じ帯と音）。次の画面が年の始めの
//   発表（regular）なら、スピンのあとに帯を出さない（発表の画面だけで見せる。2回出さない）。同じ events の知らせは1回だけ
// - Z3：同じ年の「終了」→「大当たりで突入」は「ドパゾーン再突入！」1つ（status: 'reenter'）
// - 効果はフレームの処理のあとに回し（setTimeout 0）、画面がもう外れていたら（離れたとき）何もしない。早送りでは出す
// - 見本：info.freeze が 'flash' なら一番上の超特大以上が止まった直後で止め、光を止めたまま出す。'zone' なら止まりきった
//   時刻でゾーンの帯を止めたまま出す。ほかの見本と自己テストでは、光・振動・音を出さない
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  ui.playFx = ui.playFx || {};

  // 見た目の時刻（ミリ秒）。hold は溜めの段階 0, 1, 2, 3 ごと
  var FX_TIMING = {
    normal: { firstStop: 480, step: 150, hold: [0, 380, 760, 1150], land: 360 },
    reduce: { firstStop: 60, step: 40, hold: [0, 50, 100, 150], land: 0 },
  };
  ui.playFx.TIMING = FX_TIMING;
  // 溜めを始める役：超特大以上の先頭（config.slot.homeRunOrBetterFrom）からこの数だけ手前の役（特大）
  var HOLD_FROM_BELOW = 1;
  // 回る絵柄の帯をずらす間隔（秒。リールごとに帯の位置をずらし、そろって見えないようにする）
  var ROLL_OFFSET_S = 0.07;
  // 見本の「途中まで止まった」：この本数が止まったあと
  var PARTIAL_RATIO = 0.5;

  // 回る音の間隔（ミリ秒。溜めている間は長い）、見本 'flash' で止める時刻（止まってから）、ゾーンの帯を出す長さ
  var TICK_MS = 85;
  var HOLD_TICK_MS = 150;
  var FLASH_SHOT_MS = 90;
  var ZONE_BANNER_MS = {
    normal: { enter: 1700, reenter: 1700, continue: 1200, end: 1200 },
    reduce: { enter: 1000, reenter: 1000, continue: 800, end: 800 },
  };
  ui.playFx.ZONE_BANNER_MS = ZONE_BANNER_MS;
  // 超特大以上の先頭から上へ、光の名前（ui.fx.BIG）。これより上の役は最後の名前
  var BIG_FLASH = ['homeRun', 'grandSlam'];
  var ZONE_SOUND = { enter: 'zoneEnter', reenter: 'zoneEnter', continue: 'zoneContinue', end: 'zoneEnd' };
  ui.playFx.ZONE_SOUND = ZONE_SOUND;

  var REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

  function motion() {
    return globalThis.matchMedia && globalThis.matchMedia(REDUCE_QUERY).matches ? 'reduce' : 'normal';
  }

  function outcomeIds() {
    return Dopa.config.slot.outcomes.map(function (o) { return o.id; });
  }

  // 役の溜めの段階（0 は溜めない）。役の並び順だけで決める（見せ方の区別）
  function holdLevel(id, maxLevel) {
    var ids = outcomeIds();
    var i = ids.indexOf(id);
    var from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom);
    if (i < 0 || from < 0) return 0;
    var level = i - (from - HOLD_FROM_BELOW) + 1;
    if (level < 0) level = 0;
    return Math.min(level, maxLevel);
  }

  function outcomeRank(id) {
    return outcomeIds().indexOf(id);
  }

  // 止まった役の効果（見せ方の区別。役の並び順と超特大以上の先頭だけで決める）。
  // { flash: 光の名前（超特大以上だけ）| null, sound: 音の名前 }
  ui.playFx.landingEffect = function (id) {
    var i = outcomeRank(id);
    var from = outcomeRank(Dopa.config.slot.homeRunOrBetterFrom);
    if (i >= 0 && from >= 0 && i >= from) {
      var name = BIG_FLASH[Math.min(i - from, BIG_FLASH.length - 1)];
      return { flash: name, sound: name };
    }
    return { flash: null, sound: holdLevel(id, FX_TIMING.normal.hold.length - 1) > 0 ? 'bigStop' : 'stop' };
  };

  // events のうち最後の zone イベント（なければ null）
  ui.playFx.zoneEvent = function (events) {
    var found = null;
    (events || []).forEach(function (ev) {
      if (ev && ev.type === 'zone') found = ev;
    });
    return found;
  };

  // M12（Z2・Z3）：見せるゾーンの知らせ（帯・年の始めの発表・出来事の行・.play[data-zone-status] が使う1か所）。
  // events の最後の yearStarted よりあとの zone イベント（yearStarted がなければ全部）を見る。なければ null。
  // 最後が大当たりの突入（enter・cause: 'jackpot'）で、その前に end があれば再突入 { status: 'reenter', years: 1 }。
  // それ以外は最後の zone イベントの { status, years, cause }。規則は持たない（年数はエンジンの値のまま）
  ui.playFx.zoneNotice = function (events) {
    var list = events || [];
    var from = 0;
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].type === 'yearStarted') {
        from = i + 1;
        break;
      }
    }
    var zones = list.slice(from).filter(function (ev) { return ev && ev.type === 'zone'; });
    if (!zones.length) return null;
    var last = zones[zones.length - 1];
    var ended = zones.slice(0, -1).some(function (ev) { return ev.status === 'end'; });
    if (last.status === 'enter' && last.cause === 'jackpot' && ended) return { status: 'reenter', years: 1, cause: 'jackpot' };
    return { status: last.status, years: last.years, cause: last.cause || null };
  };

  // 知らせの1行の文（出来事の行・年の始めの発表。ui.eventText の zone と同じ言い方に、再突入を足したもの）
  ui.playFx.zoneText = function (n) {
    if (!n) return null;
    if (n.status === 'reenter') return 'ドパゾーン再突入！';
    return ui.eventText({ type: 'zone', status: n.status, years: n.years, cause: n.cause });
  };

  // ゾーンの帯の文字（状態と、続いている年数）
  function zoneBannerText(ev) {
    if (ev.status === 'enter') return ['ドパゾーン', '突入！'];
    if (ev.status === 'reenter') return ['ドパゾーン', '再突入！'];
    if (ev.status === 'continue') return ['ドパゾーン継続', ev.years + '年目'];
    return ['ドパゾーン', '終了'];
  }

  // 帯を出した記録（自己テストが「ちょうど1回」を数える。{ status, via: 'spin' | 'enter' }）。
  // seen：知らせを見せ終えた events（ui.game.events の参照）。同じ events で描き直しても2回出さない
  ui.playFx.zoneBanners = [];
  var zoneSeen = null;
  ui.playFx.zoneSeen = function (events) {
    return !!events && zoneSeen === events;
  };
  ui.playFx.markZoneSeen = function (events) {
    if (events) zoneSeen = events;
  };

  // 帯の長さ（ミリ秒。動きを減らす設定は短い）
  ui.playFx.zoneBannerMs = function (status, mode) {
    var m = mode === 'reduce' || mode === 'normal' ? mode : motion();
    return ZONE_BANNER_MS[m][status] || 0;
  };

  // 台の上に帯を出し、音を鳴らす（M12：スピンのあとも、play に入ったときも同じ帯）。
  // opts.held：見本で止めたまま出す（音なし・消さない）。opts.via：記録の種類。opts.mode：'normal' | 'reduce'。
  // 帯の長さ（ミリ秒。止めたままなら0）を返す。帯はフレームの処理のあとに出し、画面がもう外れていたら出さない
  ui.playFx.zoneBanner = function (section, notice, opts) {
    var o = opts || {};
    if (!section || !notice) return 0;
    var held = !!o.held;
    var ms = held ? 0 : ui.playFx.zoneBannerMs(notice.status, o.mode);
    setTimeout(function () {
      if (!section.isConnected) return;
      var machine = section.querySelector('.play__machine');
      if (!machine) return;
      ui.playFx.zoneBanners.push({ status: notice.status, via: o.via || 'spin', held: held });
      var text = zoneBannerText(notice);
      var banner = el(
        'div',
        { class: 'zone-banner', 'data-zone-banner': notice.status, 'data-zone-via': o.via || 'spin', 'data-held': held ? '1' : null },
        [el('span', { class: 'zone-banner__main', text: text[0] }), el('span', { class: 'zone-banner__sub', text: text[1] })],
      );
      if (!held) banner.style.animationDuration = ms + 'ms';
      // 台と同じ大きさの層で切り、大きく出る動きが台の外へはみ出さないようにする
      var layer = el('div', { class: 'zone-banner-layer', 'aria-hidden': 'true', 'data-allow-overflow': true }, [banner]);
      machine.appendChild(layer);
      if (held) return;
      ui.sound.play(ZONE_SOUND[notice.status]);
      setTimeout(function () { layer.remove(); }, ms);
    }, 0);
    return ms;
  };

  // 時刻表。outcomes はリールの番号の順（左上から）の役。
  // 戻り値 { motion, reels: [{ index, outcome, level, holdFrom, stopAt }], end }
  ui.playFx.timeline = function (outcomes, mode) {
    var m = mode === 'reduce' || mode === 'normal' ? mode : motion();
    var T = FX_TIMING[m];
    var t = 0;
    var reels = (outcomes || []).map(function (outcome, i) {
      var level = holdLevel(outcome, T.hold.length - 1);
      var hold = T.hold[level] || 0;
      var stopAt = (i === 0 ? T.firstStop : t + T.step) + hold;
      t = stopAt;
      return { index: i, outcome: outcome, level: level, holdFrom: stopAt - hold, stopAt: stopAt };
    });
    return { motion: m, reels: reels, end: t + T.land };
  };

  // 見本で止める時刻。合わない（溜めるリールがないのに 'hold' など）なら null
  ui.playFx.freezeTime = function (tl, name) {
    var r = tl.reels;
    if (!r.length) return null;
    var T = FX_TIMING[tl.motion];
    if (name === 'spin') return Math.floor(r[0].holdFrom / 2);
    if (name === 'partial') {
      var k = Math.max(1, Math.floor(r.length * PARTIAL_RATIO)) - 1;
      // k 本目が止まった直後。次のリールが溜めに入る前
      return r[k].stopAt + Math.floor(Math.min(T.step, (r[k + 1] ? r[k + 1].holdFrom : tl.end) - r[k].stopAt) / 2);
    }
    if (name === 'hold') {
      var best = null;
      r.forEach(function (x) {
        if (x.level > 0 && (!best || x.level > best.level)) best = x;
      });
      return best ? best.holdFrom + Math.floor((best.stopAt - best.holdFrom) * 0.6) : null;
    }
    if (name === 'landed' || name === 'zone') return tl.end;
    if (name === 'flash') {
      // 一番上の超特大以上（同じ役なら左上）が止まった直後
      var top = null;
      r.forEach(function (x) {
        if (ui.playFx.landingEffect(x.outcome).flash && (!top || outcomeRank(x.outcome) > outcomeRank(top.outcome))) top = x;
      });
      return top ? Math.min(top.stopAt + FLASH_SHOT_MS, tl.end) : null;
    }
    return null;
  };

  // 回る絵柄の帯（役の絵柄を2周分。半分ずらすと切れ目なくつながる）
  function roll(index) {
    var ids = outcomeIds();
    var items = ids.concat(ids).map(function (id) {
      return el('span', { class: 'reel__roll-item' }, [ui.outcomeSvg(id)]);
    });
    var strip = el('span', { class: 'reel__strip' }, items);
    strip.style.animationDelay = -(index * ROLL_OFFSET_S) + 's';
    // 帯はリールの枠で切れるので、はみ出しの検査から外す（data-allow-overflow）
    return el('span', { class: 'reel__roll', 'aria-hidden': 'true', 'data-allow-overflow': true }, [strip]);
  }

  // 上の帯の総合の節と、伸びる前の総合（D-049）。state の能力のうち、スピンした能力だけ伸びる前（r.before）にする。
  // 総合の求め方は Dopa.view.overall（規則は持たない）。帯・スピンがなければ null
  function overallHud(root, info) {
    var box = root.querySelector('.phud__overall');
    var value = box && box.querySelector('.phud__overall-value');
    var rank = box && box.querySelector('.rank');
    var stats = info && info.state && info.state.player && info.state.player.stats;
    if (!value || !rank || !stats || !info.spin || !info.spin.reels) return null;
    var before = {};
    Object.keys(stats).forEach(function (k) { before[k] = stats[k]; });
    info.spin.reels.forEach(function (x) { if (typeof x.before === 'number') before[x.stat] = x.before; });
    // M9 の U9：スカウトの注目度と大学進学の目安の行も、回っている間は伸びる前の能力で描いた行にする
    var scout = root.querySelector('.phud__scout');
    var scoutBefore = scout && ui.playHud ? ui.playHud.scoutRow(ui.playHud.beforeState(info.state, info.spin)) : null;
    return { value: value, rank: rank, before: Dopa.view.overall(before), saved: null, scout: scout, scoutBefore: scoutBefore };
  }

  // 見本で止めた光（画面全体で1つだけ。前の描画の光が後片付けされずに残っても、新しい光を出すときに消す）
  var heldFlash = null;

  // 描いたプレイ画面に演出を重ねる。終わったら（中断されたら）解決する Promise を返す
  function run(root, info) {
    var section = root.querySelector('.play');
    var nodes = Array.prototype.slice.call(root.querySelectorAll('.reel[data-reel]'));
    nodes.sort(function (a, b) { return Number(a.getAttribute('data-reel')) - Number(b.getAttribute('data-reel')); });
    if (!section || !nodes.length) return null;
    var tl = ui.playFx.timeline(
      nodes.map(function (n) { return n.getAttribute('data-outcome'); }),
      motion(),
    );
    var before = {};
    if (info && info.spin && info.spin.reels) info.spin.reels.forEach(function (x) { before[x.stat] = x.before; });
    var reels = nodes.map(function (node) {
      var stat = node.getAttribute('data-stat');
      return { node: node, row: stat ? root.querySelector('.pstat[data-stat="' + stat + '"]') : null, roll: null, phase: null, before: before[stat], saved: null };
    });
    var overall = overallHud(root, info);
    // M11（V5）：球速の km/h は段階ごとの式。回っている間の値も、描いたときと同じ段階で出す
    var kmhStage = ui.velocityStage(info && info.state, info && info.spin);
    var signal = info && info.signal;
    var frozenAt = info && info.freeze ? ui.playFx.freezeTime(tl, info.freeze) : null;

    var finished = false;
    var resolveDone;
    var done = new Promise(function (resolve) { resolveDone = resolve; });
    var timer = null;
    var started = null;

    // T-402：光・振動・音とドパゾーンの見た目
    var live = frozenAt === null; // 時計で進めている（見本で止めていない）
    var spinZone = !!(info && info.spin && info.spin.zone);
    var zoneEv = ui.playFx.zoneNotice(info && info.events);
    // M12（Z2）：次の画面が年の始めの発表なら、知らせはその画面だけで見せる（ここでは帯を出さない）
    var zoneHere = !!zoneEv && !(info && info.next === 'regular');
    var nextTick = TICK_MS;
    var held = null; // 見本で止めた光

    // 効果はフレームの処理のあとに出す。画面がもう外れていたら（離れたとき）出さない
    function later(fn) {
      setTimeout(function () {
        if (section.isConnected) fn();
      }, 0);
    }

    // 同じフレームで止まったリール（番号の配列）の効果
    function landed(list) {
      var top = null;
      list.forEach(function (i) {
        var o = tl.reels[i].outcome;
        if (top === null || outcomeRank(o) > outcomeRank(top)) top = o;
      });
      var eff = ui.playFx.landingEffect(top);
      if (!live && !(eff.flash && info.freeze === 'flash')) return;
      later(function () {
        if (!live) {
          // 中断（画面を離れる・描き直す・早送り）のあとに止まったリールの光は出さない（止めた光が残って2つにならないように）
          if (signal && signal.aborted) return;
          if (held) held.remove();
          if (heldFlash) heldFlash.remove();
          held = ui.fx.flash(eff.flash, { hold: true });
          heldFlash = held;
        } else if (eff.flash) {
          ui.fx.celebrate(eff.flash, { zone: spinZone });
        } else {
          ui.sound.play(eff.sound, { zone: spinZone });
        }
      });
    }

    // 止まりきったあとのドパゾーン（背景を新しい年へ、上の帯の札と台の光を次の年へ〔Z1〕、帯と音）
    // 見本で止めた絵は 'zone' の時刻だけ次の年へ移す（'landed'・'flash' などは、止まった瞬間のスピンした年の見た目のまま）
    function zoneAfter() {
      if (!(live || info.freeze === 'zone')) return;
      section.removeAttribute('data-zone-fx');
      if (ui.playHud && ui.playHud.showNext) ui.playHud.showNext(section, info.state);
      // 同じ events の知らせは1回だけ（描き直しても2回出さない）。見本で止めた帯は毎回描く
      var seen = live && ui.playFx.zoneSeen(info.source);
      if (live && info.source) ui.playFx.markZoneSeen(info.source);
      if (!zoneHere || seen) return;
      var ms = ui.playFx.zoneBanner(section, zoneEv, { held: !live, via: 'spin', mode: tl.motion });
      if (info.onZoneBanner) info.onZoneBanner(ms);
    }

    function dropHeld() {
      if (held) held.remove();
      if (heldFlash === held) heldFlash = null;
      held = null;
    }

    // 能力の行を伸びる前の値にする（D-046）。描いたときの値・ランク・km/h は取っておき、止まったら戻す
    function showBefore(r) {
      if (!r.row || r.saved || typeof r.before !== 'number') return;
      var q = function (sel) { return r.row.querySelector(sel); };
      var parts = [[q('.pstat__value'), String(Dopa.view.statValue(r.before))], [q('.pstat__kmh'), Dopa.view.velocityKmh(r.before, kmhStage) + 'km/h']];
      var rank = q('.rank');
      r.saved = { texts: [], rank: rank, rankNow: rank && ui.rankBadge(Dopa.view.rank(r.before)) };
      parts.forEach(function (p) {
        if (!p[0]) return;
        r.saved.texts.push([p[0], p[0].textContent]);
        p[0].textContent = p[1];
      });
      if (rank) rank.replaceWith(r.saved.rankNow);
    }

    function showAfter(r) {
      var s = r.saved;
      if (!s) return;
      r.saved = null;
      s.texts.forEach(function (t) { t[0].textContent = t[1]; });
      if (s.rank && s.rankNow.parentNode) s.rankNow.replaceWith(s.rank);
    }

    // 上の帯の総合（D-049）。回っているリールがあれば伸びる前、全部止まったら描いたとき（伸びたあと）
    function syncOverall(spinning) {
      if (!overall) return;
      if (spinning && !overall.saved) {
        overall.saved = { text: overall.value.textContent, rank: overall.rank, rankNow: ui.rankBadge(Dopa.view.rank(overall.before)) };
        overall.value.textContent = String(Dopa.view.statValue(overall.before));
        overall.rank.replaceWith(overall.saved.rankNow);
        if (overall.scout && overall.scoutBefore && overall.scout.parentNode) overall.scout.replaceWith(overall.scoutBefore);
      } else if (!spinning && overall.saved) {
        var s = overall.saved;
        overall.saved = null;
        overall.value.textContent = s.text;
        if (s.rankNow.parentNode) s.rankNow.replaceWith(s.rank);
        if (overall.scout && overall.scoutBefore && overall.scoutBefore.parentNode) overall.scoutBefore.replaceWith(overall.scout);
      }
    }

    function setPhase(r, i, phase) {
      if (r.phase === phase) return;
      r.phase = phase;
      r.node.setAttribute('data-fx', phase);
      if (phase === 'land') {
        if (r.roll) r.roll.remove();
        r.roll = null;
        if (r.row) r.row.setAttribute('data-fx', 'land');
        showAfter(r);
      } else if (!r.roll) {
        r.roll = roll(i);
        r.node.appendChild(r.roll);
        if (r.row) r.row.setAttribute('data-fx', 'wait');
        showBefore(r);
      }
    }

    // 時刻 t の見た目にする
    function apply(t) {
      var holding = 0;
      var spinning = false;
      var justLanded = [];
      reels.forEach(function (r, i) {
        var x = tl.reels[i];
        var phase = t >= x.stopAt ? 'land' : t >= x.holdFrom && x.level > 0 ? 'hold' : 'spin';
        if (phase === 'land' && r.phase !== 'land') justLanded.push(i);
        setPhase(r, i, phase);
        if (phase === 'hold') holding = Math.max(holding, x.level);
        if (phase !== 'land') spinning = true;
      });
      syncOverall(spinning);
      if (holding > 0) section.setAttribute('data-fx-hold', String(holding));
      else section.removeAttribute('data-fx-hold');
      if (justLanded.length) landed(justLanded);
      else if (live && spinning && t >= nextTick) {
        // 回る音（溜めている間は間をあけて高さを上げる）
        ui.sound.play(holding ? 'holdTick' : 'tick', { zone: spinZone, level: holding });
        nextTick = t + (holding ? HOLD_TICK_MS : TICK_MS);
      }
      if (t >= tl.end) finish();
    }

    function stopClock() {
      if (timer === null) return;
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(timer);
      clearTimeout(timer);
      timer = null;
    }

    function finish() {
      if (finished) return;
      finished = true;
      stopClock();
      var rest = [];
      reels.forEach(function (r, i) {
        if (r.phase !== 'land') rest.push(i);
        setPhase(r, i, 'land');
      });
      if (rest.length) landed(rest);
      syncOverall(false);
      section.removeAttribute('data-fx-hold');
      section.setAttribute('data-fx', 'end');
      zoneAfter();
      if (signal && signal.removeEventListener) signal.removeEventListener('abort', finish);
      resolveDone();
    }

    function now() {
      return globalThis.performance && performance.now ? performance.now() : Date.now();
    }

    function tick() {
      timer = null;
      if (finished) return;
      apply(now() - started);
      if (!finished) schedule();
    }

    function schedule() {
      timer = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(tick) : setTimeout(tick, 16);
    }

    reels.forEach(function (r, i) {
      if (tl.reels[i].level > 0) r.node.setAttribute('data-fx-level', String(tl.reels[i].level));
    });
    section.setAttribute('data-fx', 'spin');
    section.setAttribute('data-zone-fx', spinZone ? 'on' : 'off');
    if (signal) {
      if (signal.aborted) {
        finish();
        return done;
      }
      signal.addEventListener('abort', finish);
      // 見本で止めた光は、画面を離れる・描き直すときに消す
      if (!live) signal.addEventListener('abort', dropHeld);
    }
    if (frozenAt !== null) {
      // 見本：その時刻の見た目で止める（中断されるまで終わらない）
      section.setAttribute('data-fx-frozen', info.freeze);
      apply(frozenAt);
      return done;
    }
    ui.sound.play('start', { zone: spinZone });
    apply(0);
    started = now();
    schedule();
    return done;
  }

  ui.playFx.onResult = function (root, info) {
    return run(root, info);
  };
})();

// ---- 自己テスト（?screen=play&selftest） ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  // 止まる瞬間の動きが終わるのを待つ余り（ミリ秒）
  var SETTLE_EXTRA_MS = 120;

  function attrs(root, sel, name) {
    return Array.prototype.map.call(root.querySelectorAll(sel), function (n) { return n.getAttribute(name); });
  }

  function each(root, sel, fn) {
    Array.prototype.forEach.call(root.querySelectorAll(sel), fn);
  }

  function shown(n) {
    if (!n.getClientRects().length) return false;
    var cs = getComputedStyle(n);
    return cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
  }

  function look(n, pseudo) {
    var cs = getComputedStyle(n, pseudo || null);
    return [cs.backgroundImage, cs.backgroundColor, cs.borderColor, cs.color, cs.boxShadow].join('|');
  }

  // 回っている間に結果を先に見せていないか（T-404。data 属性ではなく、CSS が当たった見た目で確かめる）：
  // 回っているリールの役の絵柄・役名・伸び・才の印・役の光、リールと台の色（役で変わらない）、
  // 出来事・タグ・倍率・ヒント・新しい特殊能力、止まっていない能力の UP と値（伸びる前の値、D-046）
  function hiddenProblems(root, spin) {
    var bad = [];
    var section = root.querySelector('.play');
    if (!section || section.getAttribute('data-fx') !== 'spin') return bad;
    var looks = {};
    each(root, '.reel[data-reel]', function (n) {
      var f = n.getAttribute('data-fx');
      var stat = n.getAttribute('data-stat');
      if (f !== 'spin' && f !== 'hold') return;
      each(n, '.reel__icon, .reel__face, .reel__gain, .reel__talent', function (x) {
        if (x.parentNode === n && shown(x)) bad.push(stat + ' の ' + x.className.split(' ')[0] + ' が見える');
      });
      if (getComputedStyle(n, '::before').display !== 'none') bad.push(stat + ' の役の光が見える');
      if (f === 'spin') looks[look(n)] = n.getAttribute('data-outcome');
    });
    if (Object.keys(looks).length > 1) bad.push('回っているリールの色が役で違う');
    ['.pcap__tags', '.pcap__mult', '.pnews', '.pabil .chip--new', '.play__hint'].forEach(function (sel) {
      each(root, sel, function (x) { if (shown(x)) bad.push(sel + ' が見える'); });
    });
    each(root, '.pstat[data-fx="wait"]', function (row) {
      var stat = row.getAttribute('data-stat');
      var up = row.querySelector('.pstat__up');
      if (up && shown(up)) bad.push(stat + ' の UP が見える');
      (spin ? spin.reels : []).forEach(function (r) {
        if (r.stat !== stat) return;
        if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(r.before)) || row.querySelector('.rank').textContent !== Dopa.view.rank(r.before)) bad.push(stat + ' が伸びる前の値でない');
      });
    });
    // 台の色：役の印（data-best・data-big）を外した見た目と同じ（超特大以上の色を止まるまで出さない）
    var m = section.querySelector('.play__machine');
    var got = look(m);
    var keep = ['data-best', 'data-big'].map(function (a) { return [a, section.getAttribute(a)]; });
    keep.forEach(function (a) { section.removeAttribute(a[0]); });
    var plain = look(m);
    keep.forEach(function (a) { if (a[1] !== null) section.setAttribute(a[0], a[1]); });
    if (got !== plain) bad.push('台が役の色（' + section.getAttribute('data-best') + '）');
    return bad;
  }

  // 上の帯の総合（D-049）：回っている（溜めている）リールがあれば伸びる前の総合、全部止まったら伸びたあとの総合。
  // 答えは state の能力と spin の r.before から求める（画面の値は使わない）
  function overallProblems(root, state, spin) {
    var box = root.querySelector('.phud__overall');
    if (!box) return ['帯の総合がない'];
    var spinning = !!root.querySelector('.reel[data-reel][data-fx="spin"], .reel[data-reel][data-fx="hold"]');
    var stats = {};
    Object.keys(state.player.stats).forEach(function (k) { stats[k] = state.player.stats[k]; });
    if (spinning && spin) spin.reels.forEach(function (r) { stats[r.stat] = r.before; });
    var v = Dopa.view.overall(stats);
    var value = box.querySelector('.phud__overall-value');
    var rank = box.querySelector('.rank');
    var got = (rank && rank.textContent) + ' ' + (value && value.textContent);
    var want = Dopa.view.rank(v) + ' ' + Dopa.view.statValue(v);
    return got === want ? [] : ['帯の総合が ' + got + '（' + (spinning ? '回っている間は伸びる前の ' : '止まったら伸びたあとの ') + want + ' のはず）'];
  }

  // 止まったあとの能力の行は、描いたときの値（伸びたあと）。帯の総合も伸びたあと（D-049）
  function afterProblems(root, state) {
    var bad = overallProblems(root, state, null);
    each(root, '.pstat[data-stat]', function (row) {
      var v = state.player.stats[row.getAttribute('data-stat')];
      if (row.querySelector('.pstat__value').textContent !== String(Dopa.view.statValue(v)) || row.querySelector('.rank').textContent !== Dopa.view.rank(v)) bad.push(row.getAttribute('data-stat') + ' が伸びたあとの値に戻らない');
    });
    return bad;
  }

  // 時刻表：左上から順に止まり、止まる間隔は「間隔＋溜め」。溜めは上位の役ほど長い。動きを減らす設定では短い
  function checkTimeline(bad) {
    var ids = Dopa.config.slot.outcomes.map(function (o) { return o.id; });
    var levels = {};
    ['normal', 'reduce'].forEach(function (mode) {
      var T = ui.playFx.TIMING[mode];
      var tl = ui.playFx.timeline(ids.slice().reverse(), mode);
      tl.reels.forEach(function (x, i) {
        var gap = i === 0 ? x.stopAt - T.firstStop : x.stopAt - tl.reels[i - 1].stopAt - T.step;
        if (gap !== T.hold[x.level]) bad.push(mode + ' ' + i + '本目の溜め ' + gap);
        if (i > 0 && !(x.stopAt > tl.reels[i - 1].stopAt)) bad.push(mode + ' ' + i + '本目が前より先に止まる');
        levels[x.outcome] = x.level;
      });
    });
    // 役の並びの上ほど溜めの段階が下がらない。最上位は溜める、最下位は溜めない
    for (var i = 1; i < ids.length; i++) if (levels[ids[i]] < levels[ids[i - 1]]) bad.push(ids[i] + ' の溜めが ' + ids[i - 1] + ' より短い');
    if (!(levels[ids[ids.length - 1]] > 0) || levels[ids[0]] !== 0) bad.push('溜めの段階 ' + JSON.stringify(levels));
    var big = ids.slice(-1).concat(ids.slice(0, 5));
    var n = ui.playFx.timeline(big, 'normal');
    var r = ui.playFx.timeline(big, 'reduce');
    if (!(r.end * 3 <= n.end)) bad.push('動きを減らす設定で短くならない（' + r.end + 'ms / ' + n.end + 'ms）');
    return levels;
  }

  ui.registerSelfTest(
    'リールの演出（順に止まる・溜め・早送り）',
    function (ctx) {
      var bad = [];
      var levels = checkTimeline(bad);
      var root = ctx.root;
      var c = ui.currentContext();
      var section = root.querySelector('.play');
      var frozen = section && section.getAttribute('data-fx-frozen');
      var note = '、早送りと後片付けも効く';
      var settleMs = 0;
      var reelSel = '.reel[data-reel]';
      if (!c || !c.fresh || !root.querySelector('.reel[data-outcome]')) {
        // スピンの直後ではない：演出は動かない
        if (root.querySelector('[data-fx]')) bad.push('スピンの直後ではないのに演出の印がある');
        note = '（スピンの直後ではないので演出なし）';
      } else {
        var outcomes = attrs(root, reelSel, 'data-outcome');
        var tl = ui.playFx.timeline(outcomes);
        if (frozen) {
          // 見本で止めた時刻の見た目が時刻表どおり
          var at = ui.playFx.freezeTime(tl, frozen);
          var want = tl.reels.map(function (x) { return at >= x.stopAt ? 'land' : at >= x.holdFrom && x.level > 0 ? 'hold' : 'spin'; });
          var got = attrs(root, reelSel, 'data-fx');
          if (want.join() !== got.join()) bad.push(frozen + ' の見た目 ' + got.join() + '（' + want.join() + ' のはず）');
          var spinEv = ui.findEvent(c.events, 'spin');
          bad.push.apply(bad, hiddenProblems(root, spinEv));
          bad.push.apply(bad, overallProblems(root, c.state, spinEv));
          var rolls = root.querySelectorAll(reelSel + ' > .reel__roll').length;
          if (rolls !== want.filter(function (x) { return x !== 'land'; }).length) bad.push('回る絵柄が ' + rolls + '本');
          note += '（' + frozen + '：' + got.join(',') + '）';
        } else {
          // 演出は終わっている（自己テストは ui.screenBusy を待ってから測る）
          if (section.getAttribute('data-fx') !== 'end') bad.push('演出が終わっていない（data-fx=' + section.getAttribute('data-fx') + '）');
          if (root.querySelector('.reel__roll, [data-fx-hold]')) bad.push('終わったあとに回る絵柄・溜めの印が残る');
          if (attrs(root, reelSel, 'data-fx').some(function (x) { return x !== 'land'; })) bad.push('止まっていないリールがある');
          bad.push.apply(bad, overallProblems(root, c.state, null));
        }
        // 早送り：描き直して演出を始め、タップは止まり、skip() で全部止まってすぐタップできる
        var game = ui.game;
        var state = game.state;
        try {
          var plain = {};
          Object.keys(c).forEach(function (k) { if (k !== 'fxFreeze') plain[k] = c[k]; });
          ui.show('play', plain);
          var board = root.querySelector('[data-primary]');
          if (!ui.playFx.running() || !root.querySelector('.reel__roll')) bad.push('描き直しても演出が始まらない');
          bad.push.apply(bad, hiddenProblems(root, ui.findEvent(c.events, 'spin')).map(function (x) { return '始まり：' + x; }));
          bad.push.apply(bad, overallProblems(root, c.state, ui.findEvent(c.events, 'spin')).map(function (x) { return '始まり：' + x; }));
          board.click();
          if (ui.game.state !== state || ui.currentScreen() !== 'play') bad.push('演出の間にタップが通った');
          if (!ui.playFx.skip()) bad.push('skip() が演出を見つけない');
          if (ui.playFx.running() || root.querySelector('.reel__roll')) bad.push('skip() のあとも回っている');
          if (root.querySelector('.play').getAttribute('data-fx') !== 'end') bad.push('skip() のあと終わりの見た目でない');
          if (ui.screenBusy) bad.push('skip() のあと ui.screenBusy が残る');
          bad.push.apply(bad, afterProblems(root, c.state));
          // 画面を離れると後片付け（演出の印と ui.screenBusy が残らない）
          ui.show('play', plain);
          ui.show('title');
          if (ui.playFx.running() || ui.screenBusy) bad.push('画面を離れても演出が残る');
        } finally {
          ui.game = game;
          ui.show('play', c);
          if (!frozen) ui.playFx.skip();
        }
        // 描き直して止めた直後は止まる瞬間の動きの途中なので、終わるまで待つ（スクリーンショットは自己テストのあと）
        settleMs = ui.playFx.TIMING[tl.motion].land + SETTLE_EXTRA_MS;
      }
      var res = {
        ok: bad.length === 0,
        detail: bad.length
          ? bad.slice(0, 5).join(' / ')
          : '時刻表は左上から順に止まり、溜めの段階 ' + Dopa.config.slot.outcomes.map(function (o) { return levels[o.id]; }).join('') + note,
      };
      if (!settleMs) return res;
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(res); }, settleMs);
      });
    },
    { screen: 'play' },
  );
})();

// ---- 自己テスト（?screen=play&selftest）：光は超特大以上だけ、ドパゾーンの目印（T-402）。上の項目のあとに走る ----
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;

  ui.registerSelfTest(
    '光は超特大以上だけ・ドパゾーンの目印（T-402）',
    function (ctx) {
      var bad = [];
      var slot = Dopa.config.slot;
      var ids = slot.outcomes.map(function (o) { return o.id; });
      var from = ids.indexOf(slot.homeRunOrBetterFrom);
      // 役ごとの効果：光は超特大以上だけで、上の役ほど強い（光の名前の並び）。光らない役は止まる音
      var big = Object.keys(ui.fx.BIG);
      ids.forEach(function (id, i) {
        var e = ui.playFx.landingEffect(id);
        if (!!e.flash !== i >= from) bad.push(id + ' の光 ' + e.flash);
        if (e.flash && big.indexOf(e.flash) !== Math.min(i - from, 1)) bad.push(id + ' の光の強さ ' + e.flash);
        if (!e.flash && ui.sound.NAMES.indexOf(e.sound) < 0) bad.push(id + ' の音 ' + e.sound);
      });
      var root = ctx.root;
      var section = root.querySelector('.play');
      var c = ui.currentContext() || {};
      var frozen = section && section.getAttribute('data-fx-frozen');
      var flashes = document.querySelectorAll('.fx-flash');
      var banner = root.querySelector('.zone-banner');
      var status = section && section.getAttribute('data-zone-status');
      var years = c.state ? c.state.career.zoneYears : 0;
      // ドパゾーンの目印：状態は出来事の zone と合い、突入・継続ならゾーン中、終了ならゾーン外
      var ev = ui.playFx.zoneNotice(c.events);
      if (status && (!ev || ev.status !== status || ['enter', 'reenter', 'continue', 'end'].indexOf(status) < 0)) bad.push('ゾーンの状態 ' + status);
      if (status && (status === 'end') === years > 0) bad.push('ゾーンの状態 ' + status + ' と年数 ' + years);
      // 止まりきったら次の年の見た目（見本で帯の前の時刻〔landed・flash〕に止めた絵はスピンした年のまま。M12 の Z1）
      if (section && section.getAttribute('data-fx') === 'end' && section.hasAttribute('data-zone-fx') && !(frozen && frozen !== 'zone')) bad.push('止まったあともスピンした年のゾーンの見た目');
      if (frozen === 'flash') {
        // 見本：一番上の役の光が止めたまま1つ
        var sp = ui.findEvent(c.events, 'spin');
        var top = null;
        sp.reels.forEach(function (r) { if (top === null || ids.indexOf(r.outcome) > ids.indexOf(top)) top = r.outcome; });
        var want = ui.playFx.landingEffect(top).flash;
        if (flashes.length !== 1 || flashes[0].getAttribute('data-fx-flash') !== want || !flashes[0].hasAttribute('data-held')) bad.push('見本の光が ' + flashes.length + '個（' + want + ' のはず）');
      } else if (frozen === 'zone') {
        if (!banner || banner.getAttribute('data-zone-banner') !== status) bad.push('見本のゾーンの帯 ' + (banner && banner.getAttribute('data-zone-banner')) + '（' + status + ' のはず）');
      } else if (frozen && (flashes.length || banner)) {
        bad.push('止めた見本 ' + frozen + ' に光・帯が出た');
      }
      // スクリーンショットのため、早送りで出た光と帯（止めていないもの）は消す
      ui.fx.clear();
      Array.prototype.forEach.call(root.querySelectorAll('.zone-banner:not([data-held])'), function (n) { n.parentNode.remove(); });
      return { ok: !bad.length, detail: bad.slice(0, 5).join(' / ') || '光は ' + ids.slice(from).join('・') + '、ゾーン ' + (status || 'なし') + (frozen ? '（' + frozen + '）' : '') };
    },
    { screen: 'play' },
  );
})();
