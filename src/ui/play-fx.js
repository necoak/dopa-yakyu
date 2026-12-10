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
// - ドパゾーン：.play[data-zone-status]（play.js。その step のゾーンの知らせ ui.playFx.zoneNotice の enter | continue | end | reenter）。
//   回っている間は .play[data-zone-fx="on" | "off"] で、背景と台をスピンした年のゾーンの見た目にする（突入の年は止まるまで
//   ゾーンにしない、終わる年は止まるまでゾーンのまま）。W5：結果を出す瞬間に外し、背景は新しい年の見た目へ移る（CSS の transition）
// M12（T-1202、D-112。docs/api.md 13節 M12）を W5 の演出に移したもの（T-1321。M12 の台の上の帯 .zone-banner はなくした）：
// - Z1：上の帯のゾーンと無名校の年の札・台の光（.play[data-zone-years]・[data-luck]）は、回っている間と煽りの間は spin イベントの
//   スピンした年の値（play.js が .play[data-zone-hud="spin"] を付けて描く）。ゾーンの演出が結果を出す瞬間（演出のない年は
//   止まりきったとき）に ui.playHud.showNext で state（次の年）の値へ切り替える。早送り・中断でも finish を通るので終わりは次の年。
//   見本で止めた絵は 'zone' だけ切り替える（'spin'・'landed'・'zone-tease' などはスピンした年のまま）
// - Z2：どのゾーンの知らせを出すかは ui.playFx.zoneNotice(events) の1か所で決める。スピンのあとはここ、大会・進学先・ドラフトの
//   あとに play に入ったときは ui.playShow.arrive（play.js）で、同じ中央の演出を出す。次の画面が年の始めの発表（regular）なら、
//   スピンのあとに出さない（発表の画面だけで見せる。2回出さない）。同じ events の知らせは1回だけ（ui.playShow.seen・markSeen）
// - Z3：同じ年の「終了」→「大当たりで突入」は「ドパゾーン再突入!!」1つ（status: 'reenter'。煽りは継続・終了と同じ形）
// - 効果はフレームの処理のあとに回し（setTimeout 0）、画面がもう外れていたら（離れたとき）何もしない。早送りでは出す
// - 見本：info.freeze が 'flash' なら一番上の超特大以上が止まった直後で止め、光を止めたまま出す。'zone' なら止まりきった
//   時刻でゾーンの演出（結果）を止めたまま出す。ほかの見本と自己テストでは、光・振動・音を出さない
//
// W5（T-1312。D-122・D-124。見せ場そのものは src/ui/play-show.js の ui.playShow）：
// - 期待度の色：溜めている間のリールを、青から1段ずつ、溜めの段階ごとの最後の色（特大 赤・超特大 金・ドパ級 虹）まで上げる
//   （ui.playFx.expectColors・colorAt。溜めの長さは変えず、その中の COLOR_RAMP までに割り振る）。.reel[data-fx-color]・
//   .play[data-fx-color]。上がるたびに短い上昇音（colorUp）
// - 止まった瞬間：超特大は文字の打ち込みと伸びの数え上げ（stamp）、ドパ級は暗転のあと虹の光と大きな文字（dopa）。
//   1回のスピンで超特大以上が2つ目からは「2連」「3連」。早送りのあとは今までの光と音だけ
// - ゾーン：回っている間と煽りの間は、上の帯の札・背景・台をスピンした年の年数（.play[data-zone-tone]）にし、止まりきったら
//   突入（暗転→中央に大きな文字と放射状の光）・煽り（ランプ）→継続（「ドパ継続!!」と「N連目」）か終了（成果）を出す。
//   煽りのある年は結果を出すまで演出を終えない（Promise の解決を待つ。早送りですぐ結果）。当たりの見せ場の最中なら終わってから
// - 見本の止める時刻：'color-k'（色 k の途中）、'stamp'・'dopa'・'chain'（止まった直後の見せ場）、'zone-tease'（煽りの途中）
//
// W6（T-1314。D-124 (2)(5)。超接待〔state.mode。ui.playShow.vx〕だけ。通常と接待は W5 のまま）：
// - 期待度の色を大から：大（溜めのない役）は青まで。溜めの時間は足さず、止まる直前（VX_GLOW_MS）だけ青く光り、止まった瞬間に
//   青い光の輪（.reel[data-vx-land="blue"]、1回だけ）。ほかの役の最後の色は W5 と同じ。時刻表（止まる時刻）はモードで変わらない
// - 特大が止まったら「特大！」の短い打ち込み（ui.playShow.stamp の big。スピンの終わりもゾーンの演出も待たせない）
// - 超特大・ドパ級・ゾーンの見せ場に o.vx を渡す（中身は play-show.js）。.play[data-vx]（play.js）でゾーン中の背景をいちばん派手に
// - 見本の止める時刻：'big'（特大が止まった直後）、'vx-blue'（大が止まる直前の青）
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

  // W6：超接待の大が止まる前に青く光る長さ（ミリ秒。溜めではないので時刻表は変えない。動きを減らす設定では短い）
  var VX_GLOW_MS = { normal: 140, reduce: 40 };
  ui.playFx.VX_GLOW_MS = VX_GLOW_MS;
  // W6：超接待で期待度の色を付ける役を、溜めを始める役（特大）からこの数だけ下へ広げる（大）。その役の最後の色
  var VX_COLOR_BELOW = 1;
  var VX_COLOR_FINAL = 'blue';
  // W6：「特大！」の打ち込みを出す溜めの段階（1 は特大）
  var VX_BIG_LEVEL = 1;

  // 回る音の間隔（ミリ秒。溜めている間は長い）、見本 'flash' で止める時刻（止まってから）、ゾーンの演出の長さ
  var TICK_MS = 85;
  var HOLD_TICK_MS = 150;
  var FLASH_SHOT_MS = 90;
  // W5（T-1312）：ゾーンの演出の長さ（暗転・煽りから消えるまで。中身は play-show.js の ui.playShow.MS から求める）。
  // reenter（M12 の Z3）は煽りのある年の長さ（煽り＋結果。終了と同じ）
  var ZONE_BANNER_MS = {};
  ['normal', 'reduce'].forEach(function (m) {
    var T = ui.playShow.MS[m];
    ZONE_BANNER_MS[m] = { enter: T.enter, continue: T.reveal + T.cont, end: T.reveal + T.end, reenter: Math.max(T.enter, T.reveal + T.end) };
  });
  ui.playFx.ZONE_BANNER_MS = ZONE_BANNER_MS;
  // 超特大以上の先頭から上へ、光の名前（ui.fx.BIG）。これより上の役は最後の名前
  var BIG_FLASH = ['homeRun', 'grandSlam'];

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

  // ---- W5（T-1312）：期待度の色・当たりの見せ場・ゾーンの煽り（見た目の区別。値は play-show.js の ui.playShow） ----
  // 期待度の色が最後の色に着く時刻（溜めの長さに対する割合。溜めの長さそのものは変えない。D-124 (2)）
  var COLOR_RAMP = 0.6;

  // W6：超接待で色を足す役か（溜めを始める役の VX_COLOR_BELOW 個下。大）
  function vxColored(id, mode) {
    if (!ui.playShow.vx(mode)) return false;
    var ids = outcomeIds();
    var from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom);
    return from >= 0 && ids.indexOf(id) === from - HOLD_FROM_BELOW - VX_COLOR_BELOW;
  }

  // 止まる役の期待度の色の並び（青から1段ずつ、溜めの段階ごとの最後の色まで）。溜めない役は空。
  // mode はモード（state.mode）。W6：超接待だけ大も青まで（D-124 (2)）。ほかの役はどのモードも同じ
  ui.playFx.expectColors = function (id, mode) {
    var P = ui.playShow;
    var fin = P.FINAL_BY_LEVEL[holdLevel(id, FX_TIMING.normal.hold.length - 1)] || (vxColored(id, mode) ? VX_COLOR_FINAL : null);
    return fin ? P.COLORS.slice(0, P.COLORS.indexOf(fin) + 1) : [];
  };

  // W6（T-1315 の差し戻し）：ほかの見せ場（超特大・ドパ級）が出ている間にも出してよい見せ場か。
  // 「特大！」（'big'）は出さない（先の見せ場を優先し、重ねない。同時に出る見せ場は1つ）
  ui.playFx.showsOver = function (kind) {
    return kind !== 'big';
  };

  // W6：止まった瞬間の超接待だけの見せ場（特大の「特大！」は 'big'。ほかは null）
  ui.playFx.vxShow = function (id, mode) {
    return ui.playShow.vx(mode) && holdLevel(id, FX_TIMING.normal.hold.length - 1) === VX_BIG_LEVEL && !ui.playFx.landingShow(id) ? 'big' : null;
  };

  // 溜めの中で色 k に上がる時刻（時刻表のリール x）
  function colorStart(x, k, n) {
    return n > 1 ? x.holdFrom + Math.floor(((x.stopAt - x.holdFrom) * COLOR_RAMP * k) / (n - 1)) : x.holdFrom;
  }

  // 時刻 t のリール x の期待度の色の番号（溜めていなければ -1）。W6：溜めのない役（超接待の大）は x.glowFrom から止まるまで
  ui.playFx.colorAt = function (x, t, mode) {
    var n = ui.playFx.expectColors(x.outcome, mode).length;
    var from = x.level > 0 ? x.holdFrom : x.glowFrom;
    if (!n || typeof from !== 'number' || t < from || t >= x.stopAt) return -1;
    if (x.level <= 0) return 0;
    var k = 0;
    while (k + 1 < n && t >= colorStart(x, k + 1, n)) k++;
    return k;
  };

  // 止まった瞬間の見せ場：ドパ級（いちばん上の役）は 'dopa'、超特大（以上）は 'stamp'、ほかは null
  ui.playFx.landingShow = function (id) {
    var ids = outcomeIds();
    var i = ids.indexOf(id);
    var from = ids.indexOf(Dopa.config.slot.homeRunOrBetterFrom);
    if (i < 0 || from < 0 || i < from) return null;
    return i === ids.length - 1 ? 'dopa' : 'stamp';
  };

  // スピンした年のゾーンの年数（スピンがゾーン中でなければ 0）。spin.zoneYears（M12。スピンの前の年数）があればその値。
  // ない古い events は、継続なら新しい年数の1つ前、終了・再突入なら成果の年数
  ui.playFx.spinYears = function (spin, ev, state) {
    if (!spin || !spin.zone) return 0;
    if (typeof spin.zoneYears === 'number' && spin.zoneYears >= 1) return spin.zoneYears;
    var y = state && state.career ? state.career.zoneYears : 0;
    if (ev && ev.status === 'continue') y = ev.years - 1;
    else if (ev && (ev.status === 'end' || ev.status === 'reenter')) y = ev.summary ? ev.summary.years : 1;
    return y >= 1 ? y : 1;
  };

  // ゾーンの演出に渡す値（ui.playShow.zone の o）。煽りの間の色（tone）は継続でも終了でもスピンした年の年数にする
  // （煽りの形と色で結果が先に分からないように。継続の結果の色は reveal で新しい年数 years に変わる）
  // ev は zone イベントか ui.playFx.zoneNotice の知らせ（再突入の years は 1。結果の色は1年目）
  ui.playFx.zoneOpts = function (ev, spinYears) {
    var end = ev.status === 'end';
    return { status: ev.status, years: end ? 0 : ev.years, tone: spinYears || ev.years || 1, summary: ev.summary || null, tease: ui.playFx.zoneTease(ev, spinYears) };
  };

  // 継続か終了かの煽りを入れるか：スピンした年がゾーン中で、その年で続くか終わるかが決まり、まだ最長の年でない
  // （最長の年は終わると分かっているので煽らない。期待させて外す見せ方はしない）。
  // M12 の Z3：再突入（終了のあとの大当たりの突入）も、終了と同じ形で煽る（結果を先に見せない）
  ui.playFx.zoneTease = function (ev, years) {
    return !!ev && (ev.status === 'continue' || ev.status === 'end' || ev.status === 'reenter') && years >= 1 && years < Dopa.config.zone.maxYears;
  };

  // events のうち最後の zone イベント（なければ null）
  ui.playFx.zoneEvent = function (events) {
    var found = null;
    (events || []).forEach(function (ev) {
      if (ev && ev.type === 'zone') found = ev;
    });
    return found;
  };

  // M12（Z2・Z3）：見せるゾーンの知らせ（中央の演出・年の始めの発表・出来事の行・.play[data-zone-status] が使う1か所）。
  // events の最後の yearStarted よりあとの zone イベント（yearStarted がなければ全部）を見る。なければ null。
  // 最後が大当たりの突入（enter・cause: 'jackpot'）で、その前に end があれば再突入 { status: 'reenter', years: 1 }。
  // それ以外は最後の zone イベントの { status, years, cause }。summary は end の成果（W5。再突入は終わったゾーンの成果）。
  // 規則は持たない（年数と成果はエンジンの値のまま）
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
    var ended = zones.slice(0, -1).filter(function (ev) { return ev.status === 'end'; })[0];
    if (last.status === 'enter' && last.cause === 'jackpot' && ended) return { status: 'reenter', years: 1, cause: 'jackpot', summary: ended.summary || null };
    return { status: last.status, years: last.years, cause: last.cause || null, summary: last.summary || null };
  };

  // 知らせの1行の文（出来事の行・年の始めの発表。ui.eventText の zone と同じ言い方に、再突入を足したもの）
  ui.playFx.zoneText = function (n) {
    if (!n) return null;
    if (n.status === 'reenter') return 'ドパゾーン再突入！';
    return ui.eventText({ type: 'zone', status: n.status, years: n.years, cause: n.cause });
  };

  // 時刻表。outcomes はリールの番号の順（左上から）の役。mode は動きの設定、gameMode はモード（state.mode）。
  // 戻り値 { motion, reels: [{ index, outcome, level, holdFrom, stopAt, glowFrom? }], end }。
  // 止まる時刻はモードで変わらない（W6 の超接待の大は glowFrom〔止まる前に青く光る時刻〕が付くだけ）
  ui.playFx.timeline = function (outcomes, mode, gameMode) {
    var m = mode === 'reduce' || mode === 'normal' ? mode : motion();
    var T = FX_TIMING[m];
    var t = 0;
    var reels = (outcomes || []).map(function (outcome, i) {
      var level = holdLevel(outcome, T.hold.length - 1);
      var hold = T.hold[level] || 0;
      var stopAt = (i === 0 ? T.firstStop : t + T.step) + hold;
      t = stopAt;
      var x = { index: i, outcome: outcome, level: level, holdFrom: stopAt - hold, stopAt: stopAt };
      if (level === 0 && vxColored(outcome, gameMode)) x.glowFrom = stopAt - VX_GLOW_MS[m];
      return x;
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
    if (name === 'landed' || name === 'zone' || name === 'zone-tease') return tl.end;
    // W5：期待度の色 k（'color-k'）の途中。いちばん上の溜めのリールで、色 k に上がってから次の色に上がるまでの真ん中
    var cm = /^color-(\d)$/.exec(name);
    if (cm) {
      var top = null;
      r.forEach(function (x) { if (x.level > 0 && (!top || x.level > top.level)) top = x; });
      var n = top ? ui.playFx.expectColors(top.outcome).length : 0;
      var k = Number(cm[1]);
      if (k >= n) return null;
      var a = colorStart(top, k, n);
      return Math.floor((a + (k + 1 < n ? colorStart(top, k + 1, n) : top.stopAt)) / 2);
    }
    // W6：特大（'big'）が止まった直後、超接待の大が止まる直前の青（'vx-blue'。glowFrom のある時刻表だけ）
    if (name === 'big') {
      var bg = r.filter(function (x) { return x.level === VX_BIG_LEVEL && !ui.playFx.landingShow(x.outcome); })[0];
      return bg ? Math.min(bg.stopAt + FLASH_SHOT_MS, tl.end) : null;
    }
    if (name === 'vx-blue') {
      var gl = r.filter(function (x) { return typeof x.glowFrom === 'number'; })[0];
      return gl ? Math.floor((gl.glowFrom + gl.stopAt) / 2) : null;
    }
    // W5：超特大の文字（'stamp'）・ドパ級（'dopa'）・2つ目の超特大以上（'chain'）が止まった直後
    if (name === 'stamp' || name === 'dopa' || name === 'chain') {
      var bigs = r.filter(function (x) { return ui.playFx.landingShow(x.outcome); });
      var at = name === 'chain' ? bigs[1] : bigs.filter(function (x) { return ui.playFx.landingShow(x.outcome) === name; })[0];
      return at ? Math.min(at.stopAt + FLASH_SHOT_MS, tl.end) : null;
    }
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
    // W6：モード（超接待だけ上乗せ）。止まる時刻はモードで変わらない
    var gameMode = info && info.state ? info.state.mode : null;
    var vx = ui.playShow.vx(gameMode);
    var tl = ui.playFx.timeline(
      nodes.map(function (n) { return n.getAttribute('data-outcome'); }),
      motion(),
      gameMode,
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
    // 時計の番号。requestAnimationFrame の番号と setTimeout の番号は別々に 1, 2, 3… と振られるので、
    // 取り違えて止めると関係のない時計（長押しの判定・自動で進むタイマーなど）が消える（T-1320）。
    // そこで番号を入れ物ごとに分け、それぞれ自分の止め方だけで止める
    var frame = null; // requestAnimationFrame の番号（止めるのは cancelAnimationFrame だけ）
    var timer = null; // requestAnimationFrame がない環境の setTimeout の番号（止めるのは clearTimeout だけ）
    var started = null;

    // T-402：光・振動・音とドパゾーンの見た目
    var live = frozenAt === null; // 時計で進めている（見本で止めていない）
    var spinZone = !!(info && info.spin && info.spin.zone);
    var zoneEv = ui.playFx.zoneNotice(info && info.events);
    // M12（Z2）：次の画面が年の始めの発表なら、知らせはその画面だけで見せる（ここでは出さない）
    var zoneHere = !!zoneEv && !(info && info.next === 'regular');
    // 同じ events の知らせをもう見せた（同じスピンの描き直し）。確認用に開いたときはいつも false（ui.playShow.seen）
    var zoneAgain = live && !!zoneEv && ui.playShow.seen(info && info.events);
    var nextTick = TICK_MS;
    var held = null; // 見本で止めた光
    // W5：止まった超特大以上の数（「2連」）、見せ場が終わる時刻（ゾーンの演出はそのあと）、止めた見本の見せ場
    var bigCount = 0;
    var showUntil = 0;
    var heldShows = [];
    var spinYears = ui.playFx.spinYears(info && info.spin, zoneEv, info && info.state);
    var outcomeLabel = {};
    Dopa.config.slot.outcomes.forEach(function (o) { outcomeLabel[o.id] = o.label; });
    var gains = nodes.map(function (n) {
      var stat = n.getAttribute('data-stat');
      var g = 0;
      if (info && info.spin && info.spin.reels) info.spin.reels.forEach(function (x) { if (x.stat === stat) g = x.gain; });
      return g;
    });

    // 効果はフレームの処理のあとに出す。画面がもう外れていたら（離れたとき）出さない
    function later(fn) {
      setTimeout(function () {
        if (section.isConnected) fn();
      }, 0);
    }

    // W5：止まった瞬間の見せ場（超特大の文字・ドパ級）。i は見せるリールの番号。
    // W6：超接待は o.vx（上乗せ）。kind 'big' は特大の「特大！」（待たせない：showUntil を延ばさず、次の見せ場で消す）
    var bigLive = null;
    function bigShow(i, kind, chain, held) {
      var o = { label: outcomeLabel[tl.reels[i].outcome] + (kind === 'dopa' ? '！！' : '！'), gain: gains[i], chain: chain, zone: spinZone, held: held, vx: vx, big: kind === 'big' };
      var machine = section.querySelector('.play__machine');
      // W6：超特大・ドパ級の見せ場が出ている間は「特大！」を出さない（重ねない）
      if (!held && now() < showUntil && !ui.playFx.showsOver(kind)) return null;
      if (bigLive) bigLive.end();
      bigLive = null;
      var h = kind === 'dopa' ? ui.playShow.dopa(root, o) : machine ? ui.playShow.stamp(machine, o) : null;
      if (h && held) heldShows.push(h);
      if (h && !held && kind === 'big') bigLive = h;
      else if (h && !held) showUntil = Math.max(showUntil, now() + (kind === 'dopa' ? ui.playShow.MS[tl.motion].dopa : ui.playShow.MS[tl.motion].stamp));
      return h;
    }

    // 同じフレームで止まったリール（番号の配列）の効果
    function landed(list) {
      var top = null;
      var topAt = list[0];
      list.forEach(function (i) {
        var o = tl.reels[i].outcome;
        if (top === null || outcomeRank(o) > outcomeRank(top)) {
          top = o;
          topAt = i;
        }
        if (ui.playFx.landingShow(o)) bigCount++;
      });
      var eff = ui.playFx.landingEffect(top);
      var kind = ui.playFx.landingShow(top) || ui.playFx.vxShow(top, gameMode);
      var chain = bigCount;
      var fz = info && info.freeze;
      // W6：止まった瞬間の青い光の輪（超接待の大。1回だけの光）
      list.forEach(function (i) {
        if (typeof tl.reels[i].glowFrom === 'number') reels[i].node.setAttribute('data-vx-land', VX_COLOR_FINAL);
      });
      if (!live && kind && (fz === 'stamp' || fz === 'dopa' || fz === 'chain' || fz === 'big')) {
        later(function () { if (!(signal && signal.aborted)) bigShow(topAt, kind, chain, true); });
        return;
      }
      if (!live && !(eff.flash && info.freeze === 'flash')) return;
      later(function () {
        // W5：早送りしていなければ、超特大の文字・ドパ級の見せ場（ドパ級は暗転のあとに光と音）
        if (live && kind && !(signal && signal.aborted)) {
          if (kind === 'stamp') ui.fx.celebrate(eff.flash, { zone: spinZone });
          // W6：特大の打ち込みは今の止まる音（bigStop）のまま
          if (kind === 'big') ui.sound.play(eff.sound, { zone: spinZone });
          bigShow(topAt, kind, chain, false);
          return;
        }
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

    // 背景・台・札を新しい年のゾーンの見た目にする（結果を出す瞬間）。M12 の Z1：上の帯の札と台の光（スピンした年の値で
    // 描いてある。.play[data-zone-hud="spin"]）も、ここで次の年（state）の値へ切り替える（ui.playHud.showNext）
    var revealedZone = false;
    function revealZone() {
      if (revealedZone) return;
      revealedZone = true;
      section.removeAttribute('data-zone-fx');
      section.removeAttribute('data-zone-wait');
      section.removeAttribute('data-zone-tone');
      if (ui.playHud && ui.playHud.showNext) ui.playHud.showNext(section, info && info.state);
    }

    function zoneOpts(extra) {
      var o = ui.playFx.zoneOpts(zoneEv, spinYears);
      o.vx = vx;
      Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      return o;
    }

    // ゾーンの演出が消えるまでの長さを play.js に知らせる（押しっぱなしの続きは、演出を最後まで見せてから回す。M12 の Z2）
    function zoneUntil(ms) {
      if (info && info.onZoneShow) info.onZoneShow(Date.now() + (ms || 0));
    }

    // 止まりきったあとのドパゾーン（W5：突入・煽りと継続・終了と成果。M12：再突入）。煽りのある年は、結果を出すまで演出を終えない
    // （Promise の解決を結果の瞬間まで待つ。早送りすれば、すぐ結果）。
    // M12（Z2）：次の画面が年の始めの発表なら出さない（zoneHere）。同じ events の知らせはもう見せていれば出さない（zoneAgain）。
    // 見本で止めた絵は、結果（'zone'）か煽りの途中（'zone-tease'）のときだけ出す。ほかの止める時刻（'landed' など）は
    // スピンした年の見た目のまま（Z1）
    function zoneAfter() {
      var aborted = !!(signal && signal.aborted);
      if (!live && info.freeze !== 'zone' && info.freeze !== 'zone-tease') {
        // 結果より前の時刻（'landed' など）で止めた絵：本物と同じく、結果を出すまで出来事の行を隠しておく
        if (zoneHere) section.setAttribute('data-zone-wait', '1');
        return resolveDone();
      }
      if (!zoneHere || zoneAgain) {
        revealZone();
        return resolveDone();
      }
      // 結果を出すまでは、出来事の行（「ドパゾーン終了」など）も隠す
      section.setAttribute('data-zone-wait', '1');
      if (!live) {
        // 見本：結果（'zone'）か煽りの途中（'zone-tease'）で止める
        var teaseHeld = info.freeze === 'zone-tease';
        if (!teaseHeld) revealZone();
        later(function () { if (!(signal && signal.aborted)) heldShows.push(ui.playShow.zone(root, zoneOpts({ held: teaseHeld ? 'tease' : true, via: 'spin' }))); });
        return resolveDone();
      }
      if (aborted) {
        // 早送り：煽りも暗転もなく、結果の文字だけを短く
        revealZone();
        zoneUntil(ui.playShow.zoneMs(zoneOpts({ quick: true })));
        later(function () { ui.playShow.zone(root, zoneOpts({ quick: true, via: 'spin' })); });
        return resolveDone();
      }
      var timer = null;
      var h = null;
      function start() {
        timer = null;
        // W6：特大の打ち込みが残っていれば消してから（重ねない）
        if (bigLive) bigLive.end();
        bigLive = null;
        var o = zoneOpts({
          via: 'spin',
          onReveal: function (early) {
            revealZone();
            // 煽りの途中で早送りした：結果の文字だけを短く（画面を離れたときは出ない）
            if (early) {
              zoneUntil(ui.playShow.zoneMs(zoneOpts({ quick: true })));
              later(function () { ui.playShow.zone(root, zoneOpts({ quick: true })); });
            }
            resolveDone();
          },
        });
        zoneUntil(ui.playShow.zoneMs(o));
        h = ui.playShow.zone(root, o);
        if (!revealedZone && signal) signal.addEventListener('abort', function () { h.end(); });
      }
      var wait = showUntil - now();
      if (wait > 0) {
        // 当たりの見せ場が終わってから。待っている間に早送りしたら、すぐ結果の文字だけ
        timer = ui.playShow.clock.set(start, wait);
        if (signal) {
          signal.addEventListener('abort', function () {
            if (timer === null) return;
            ui.playShow.clock.clear(timer);
            timer = null;
            revealZone();
            zoneUntil(ui.playShow.zoneMs(zoneOpts({ quick: true })));
            resolveDone();
            later(function () { ui.playShow.zone(root, zoneOpts({ quick: true, via: 'spin' })); });
          });
        }
      } else {
        start();
      }
    }

    function dropHeld() {
      if (held) held.remove();
      if (heldFlash === held) heldFlash = null;
      held = null;
      heldShows.forEach(function (h) { h.end(); });
      heldShows = [];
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
        r.node.removeAttribute('data-fx-color');
        r.color = -1;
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
      var color = null;
      reels.forEach(function (r, i) {
        var x = tl.reels[i];
        var phase = t >= x.stopAt ? 'land' : t >= x.holdFrom && x.level > 0 ? 'hold' : 'spin';
        if (phase === 'land' && r.phase !== 'land') justLanded.push(i);
        setPhase(r, i, phase);
        if (phase === 'hold') holding = Math.max(holding, x.level);
        if (phase !== 'land') {
          // W5：期待度の色（青から1段ずつ。上がったら短い上昇音）。W6：超接待の大は止まる直前だけ青（回っている間）
          var c = ui.playFx.colorAt(x, t, gameMode);
          if (c >= 0 && c !== r.color) {
            var names = ui.playFx.expectColors(x.outcome, gameMode);
            r.node.setAttribute('data-fx-color', names[c]);
            if (live && c > (r.color === undefined ? -1 : r.color)) ui.sound.play('colorUp', { zone: spinZone, level: c });
            r.color = c;
          }
          if (c >= 0) color = ui.playFx.expectColors(x.outcome, gameMode)[c];
        }
        if (phase !== 'land') spinning = true;
      });
      syncOverall(spinning);
      if (holding > 0) section.setAttribute('data-fx-hold', String(holding));
      else section.removeAttribute('data-fx-hold');
      if (color) section.setAttribute('data-fx-color', color);
      else section.removeAttribute('data-fx-color');
      if (justLanded.length) landed(justLanded);
      else if (live && spinning && t >= nextTick) {
        // 回る音（溜めている間は間をあけて高さを上げる）
        ui.sound.play(holding ? 'holdTick' : 'tick', { zone: spinZone, level: holding });
        nextTick = t + (holding ? HOLD_TICK_MS : TICK_MS);
      }
      if (t >= tl.end) finish();
    }

    function stopClock() {
      if (frame !== null) cancelAnimationFrame(frame);
      if (timer !== null) clearTimeout(timer);
      frame = null;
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
      section.removeAttribute('data-fx-color');
      section.setAttribute('data-fx', 'end');
      if (signal && signal.removeEventListener) signal.removeEventListener('abort', finish);
      zoneAfter();
    }

    function now() {
      return globalThis.performance && performance.now ? performance.now() : Date.now();
    }

    function tick() {
      frame = null;
      timer = null;
      if (finished) return;
      apply(now() - started);
      if (!finished) schedule();
    }

    function schedule() {
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(tick);
      else timer = setTimeout(tick, 16);
    }

    reels.forEach(function (r, i) {
      if (tl.reels[i].level > 0) r.node.setAttribute('data-fx-level', String(tl.reels[i].level));
    });
    section.setAttribute('data-fx', 'spin');
    section.setAttribute('data-zone-fx', spinZone ? 'on' : 'off');
    if (spinZone) section.setAttribute('data-zone-tone', String(spinYears));
    // この step のゾーンの知らせは見せたことにする（年の始めの画面から・描き直してプレイ画面へ来たときに出し直さない。M12 の Z2）。
    // 見本で止めた絵は印を付けない（本物の演出を見せていない）
    if (live && info && info.events) ui.playShow.markSeen(info.events);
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
