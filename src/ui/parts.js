// 画面で共通に使う部品（見出し、ボタンの列、能力の一覧、特殊能力の札、★、出来事の文など）。
// 規則は持たない。エンジンの state・events と Dopa.config の名前を、見える形にするだけ。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function cfg() {
    return Dopa.config;
  }

  ui.cfg = cfg;

  // 0〜1 の確率を「27%」の形にする（表示のための丸め）
  ui.pct = function (x) {
    return Math.round(x * 100) + '%';
  };

  // 0.09 → 「+9%」
  ui.plusPct = function (x) {
    return '+' + Math.round(x * 100) + '%';
  };

  ui.findEvent = function (events, type) {
    var list = events || [];
    for (var i = list.length - 1; i >= 0; i--) if (list[i] && list[i].type === type) return list[i];
    return null;
  };

  // km/h を添える能力（球速）の識別子。M11（V5、T-1109）で段階ごとの式が config.player.velocity.byStage に
  // 移ったので、画面は古いキー（stats.velocityDisplay）を読まない。エンジンが「球速」と見なすのは、
  // 成績の表（slot.reelStats.byStat）で values が null の能力（view.reelLine はその能力だけ km/h を出す）。
  // config が player.velocity.stat を持つようになれば、それを使う
  ui.velocityStat = function () {
    var V = cfg().player.velocity;
    if (V && typeof V.stat === 'string') return V.stat;
    var byStat = cfg().slot.reelStats.byStat;
    var keys = Object.keys(byStat);
    for (var i = 0; i < keys.length; i++) if (byStat[keys[i]].values === null) return keys[i];
    return null;
  };

  // 球速の km/h を出すときに渡す段階（M11、V5）。スピンの結果を見せている間はその年（spin イベントの stage）、
  // そうでなければいまの段階（上の帯の学年と同じ決め方。play.js の自己テストの useSpin と合わせる）
  ui.velocityStage = function (state, spinEvent) {
    if (spinEvent && typeof spinEvent.stage === 'string') return spinEvent.stage;
    return state && state.career ? state.career.stage : null;
  };

  // リールに渡す立場（M11、V6）。公式戦に出られない年（spin イベントの playsGames が false）は 'none' で、
  // ベンチ外（'out'）と同じ「練習 ＜格＞」の出し方になる（docs/api.md 10節 M11）。ベンチ外は今までどおり 'out'
  ui.reelRole = function (spinEvent) {
    if (!spinEvent) return null;
    var role = typeof spinEvent.role === 'string' ? spinEvent.role : null;
    if (role === 'out') return 'out';
    return spinEvent.playsGames === false ? 'none' : role;
  };

  // 社会人の年の終わりの判定の言い方（M11、V7、D-111）。'released'（退団）・'kept'（残留）は config から読む
  // （「戦力外通告」「契約更新」を画面に書かない。内部の識別子と本書の呼び方は「戦力外」のまま）
  ui.releaseLabel = function (key) {
    return cfg().draft.release.labels[key];
  };

  // ドラフト会議の見出しの言い方（M11、V7）。「高卒」「大卒」は選手の区分で会議の名前ではないので付けない
  ui.draftMeetingLabel = function () {
    return cfg().draft.meetingLabel;
  };

  ui.statLabel = function (key) {
    return cfg().player.statLabels[key] || key;
  };

  ui.stageLabel = function (stage) {
    var s = cfg().timeline.stages[stage];
    return s ? s.label : String(stage);
  };

  ui.positionLabel = function (pos) {
    var p = cfg().player.positions[pos];
    return p ? p.label : String(pos);
  };

  // 大会の段の名前（M7、D-063）。段の名前は段階ごとに変わる（小学・中学は地区大会、大学・社会人はリーグ戦の順位）ので、
  // 画面では必ず段階を渡す（省くと高校の名前）。段がない（null・負）なら「出場なし」
  ui.tierLabel = function (tier, stage) {
    return Dopa.view.tierLabel(tier, stage);
  };

  // 大会成績の文字。「地方大会優勝（全国出場）」のような長い名前は、狭い幅でも括弧の前でだけ折れるよう、
  // 括弧の前とうしろを1行の塊（data-nowrap）に分けて入れる。cls は外側の span の class、stage は段階（M7）
  ui.tierText = function (tier, cls, stage) {
    var label = ui.tierLabel(tier, stage);
    var cut = label.indexOf('（');
    var parts = cut > 0 ? [label.slice(0, cut), label.slice(cut)] : [label];
    return el(
      'span',
      { class: 'tier-text' + (cls ? ' ' + cls : '') },
      parts.map(function (t) {
        return el('span', { class: 'tier-text__seg', 'data-nowrap': true, text: t });
      }),
    );
  };

  ui.modeLabel = function (mode) {
    var m = cfg().modes[mode];
    return m ? m.label : String(mode);
  };

  // 選手の名前の要素（M10、T-1002。docs/api.md 13節「名前の折れ」）。[data-name] を付けて1行で出す（折り返さない）。
  // mode：'clip'（既定。小さな枠。入らない分は「…」で省き、全文は title と読み上げで分かる）、
  // 'fit'（大きな見出し。入れ物の幅に合わせて字を小さくし、全部を見せる。--name-len は文字数で、半角は半分に数える）、
  // 'inline'（文の中の名前。名前の途中で折れない）
  ui.nameEl = function (tag, cls, name, mode) {
    mode = mode || 'clip';
    var node = el(tag, { class: cls, 'data-name': mode, title: mode === 'clip' ? name : null, text: name });
    if (mode === 'fit') {
      var n = 0;
      Array.from(name).forEach(function (ch) { n += ch.charCodeAt(0) < 0x2000 || (ch >= '\uff61' && ch <= '\uff9f') ? 0.5 : 1; });
      node.style.setProperty('--name-len', String(Math.max(n, 1)));
    }
    return node;
  };

  // 段階を終えたときの見出しの副題：名前と総合
  ui.nameSub = function (player) {
    return [ui.nameEl('span', null, player.name, 'inline'), '　総合 ' + Dopa.view.statValue(Dopa.view.overall(player.stats))];
  };

  // 文字数（全角を1、半角を0.5と数える。名前の要素などは中の文字を数える）。見出しの字の大きさを決めるのに使う
  function textUnits(parts) {
    var n = 0;
    [].concat(parts).forEach(function (p) {
      var t = typeof p === 'string' ? p : p && p.textContent ? p.textContent : '';
      Array.from(t).forEach(function (ch) { n += ch.charCodeAt(0) < 0x2000 || (ch >= '\uff61' && ch <= '\uff9f') ? 0.5 : 1; });
    });
    return Math.max(n, 1);
  }

  // 見出し。back を渡すと左に戻るボタンを置く。title・sub は文字列か、要素と文字列の配列（名前の要素を入れるとき）。
  // 右に音のオン・オフのボタンを置く（W2、M13。opts.sound === false で外す）。
  // M13（W3、T-1308。D-102 (b)）：幅の狭い画面で見出しと副題が2行に折れて音のボタンと詰まらないよう、文字数（--head-len・
  // --sub-len）を渡し、入らない分だけ字を小さくする（CSS。見出しは 14px、副題は 11px が下限。それでも入らなければ折れる）
  ui.head = function (title, sub, opts) {
    var children = [];
    if (opts && opts.back) {
      children.push(el('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', 'data-action': 'back', onclick: opts.back, text: '‹' }));
    }
    var text = el('div', { class: 'head__text' }, [
      el('h2', { class: 'head__title' }, [].concat(title)),
      sub ? el('p', { class: 'head__sub', 'data-note': true }, [].concat(sub)) : null,
    ]);
    text.style.setProperty('--head-len', String(textUnits(title)));
    if (sub) text.style.setProperty('--sub-len', String(textUnits(sub)));
    children.push(text);
    // opts.extra：音のボタンの左に置くもの（結果カードの共有のボタン。W4、M13）
    if (opts && opts.extra) children.push(opts.extra);
    if (!(opts && opts.sound === false) && ui.sound) children.push(ui.sound.toggleButton());
    return el('header', { class: 'head' }, children);
  };

  // 画面の下に置くボタンの列
  ui.foot = function (buttons) {
    return el('footer', { class: 'foot' }, buttons);
  };

  ui.button = function (text, onclick, opts) {
    opts = opts || {};
    return el('button', {
      class: 'btn' + (opts.primary ? ' btn--primary' : '') + (opts.small ? ' btn--small' : '') + (opts.className ? ' ' + opts.className : ''),
      type: 'button',
      'data-primary': opts.primary ? true : null,
      'data-action': opts.action || null,
      disabled: opts.disabled || null,
      onclick: onclick,
      text: text,
    });
  };

  // 伸びの量の表示（小数1桁に丸め、末尾の .0 は付けない。結果カードの伸びの帯とドラフトの選択の目安が同じ丸めを使う）
  ui.gainText = function (v) {
    return String(Math.round(v * 10) / 10);
  };

  // ランクの札（S〜G で色が変わる）
  ui.rankBadge = function (rank, extraClass) {
    return el('span', { class: 'rank rank--' + rank + (extraClass ? ' ' + extraClass : ''), text: rank });
  };

  // 能力の一覧。stats は { contact: 23.4, ... }、kind で並び順を決める。
  // km/h を添える能力（球速）は横いっぱいの1行にして、能力名が km/h に押されて折れないようにする。
  // 能力名は1行で見せる（data-nowrap。自己テストが折れていないかを確かめる）。
  // opts.stage：球速の km/h を出す段階（M11、V5）。渡さなければ高校以降の式（保存した選手・結果カード）
  ui.statList = function (stats, kind, opts) {
    opts = opts || {};
    var keys = cfg().player.stats[kind] || Object.keys(stats);
    var velocityKey = ui.velocityStat();
    var stage = opts.stage || null;
    var items = keys.map(function (key) {
      var v = stats[key];
      var value = Dopa.view.statValue(v);
      var wide = key === velocityKey;
      var extra = wide ? el('span', { class: 'stat__kmh', 'data-nowrap': true, 'data-note': true, text: Dopa.view.velocityKmh(v, stage) + 'km/h' }) : null;
      var gain = opts.gains && opts.gains[key] ? el('span', { class: 'stat__gain', 'data-note': true, text: '+' + Math.round(opts.gains[key] * 10) / 10 }) : null;
      return el('li', { class: 'stat' + (wide ? ' stat--wide' : ''), 'data-stat': key }, [
        el('span', { class: 'stat__label', 'data-nowrap': true, text: ui.statLabel(key) }),
        extra,
        ui.rankBadge(Dopa.view.rank(v)),
        el('span', { class: 'stat__value', text: String(value) }),
        gain,
      ]);
    });
    return el('ul', { class: 'stats' + (opts.compact ? ' stats--compact' : '') }, items);
  };

  // 特殊能力の札。ids は識別子か AbilityEntry の配列。
  // M9 の U5（T-919）：札があれば、一覧の箱全体が押せる所（[data-abilities]）になり、押すと効果の説明を出す（tip.js）。
  // opts.inButton：カード（ボタン）の中に置く。ボタンの中にボタンを入れないよう role と tabindex を付けない
  // （押すとカードの代わりに説明を出すのは同じ）。opts.className・opts.fresh（{ id: true } 新しく得た札に chip--new）
  // M16 の Q4（T-1608）：札が opts.fold（既定 ABILITY_FOLD。0 は全部）より多いときは、fold − 1 個（新しく得た札を先に）だけ見せて
  // 「ほか◯つ」を足す（前の上限の5つと同じ広さに収まる）。見せない札も .chip--fold（ふだんは出さない）として残すので、
  // 押したときの説明（tip.js）には全部が並ぶ。結果カード（結果の画面と名鑑の詳しい表示）は全部を折り返す（CSS）
  var ABILITY_FOLD = (ui.ABILITY_FOLD = 5);
  ui.abilityChips = function (list, opts) {
    opts = opts || {};
    var fresh = opts.fresh || {};
    var fold = opts.fold === undefined ? ABILITY_FOLD : opts.fold;
    var ids = (list || []).map(function (a) { return typeof a === 'string' ? a : a.id; });
    var hide = fold && ids.length > fold ? ids.length - fold + 1 : 0;
    var keep = ids.filter(function (id) { return fresh[id]; }).concat(ids.filter(function (id) { return !fresh[id]; })).slice(0, ids.length - hide);
    var items = ids.map(function (id) {
      var kind = Dopa.view.abilityKind(id) || 'talent';
      return el('li', { class: 'chip chip--' + kind + (fresh[id] ? ' chip--new' : '') + (keep.indexOf(id) < 0 ? ' chip--fold' : ''), 'data-ability': id, text: Dopa.view.abilityLabel(id) });
    });
    if (hide) items.push(el('li', { class: 'chip chip--more', 'data-more': hide, text: 'ほか' + hide + (hide < 10 ? 'つ' : '個') }));
    if (items.length === 0 && opts.emptyText) items.push(el('li', { class: 'chip chip--none', text: opts.emptyText }));
    var tappable = ids.length > 0;
    return el('ul', {
      class: 'chips' + (opts.className ? ' ' + opts.className : '') + (tappable ? ' chips--tap' : ''),
      'data-abilities': tappable ? ids.join(' ') : null,
      role: tappable && !opts.inButton ? 'button' : null,
      tabindex: tappable && !opts.inButton ? '0' : null,
      'aria-label': tappable ? '特殊能力の効果を見る（' + ids.map(function (id) { return Dopa.view.abilityLabel(id); }).join('、') + '）' : null,
    }, items);
  };

  // ★の表示。0 は「毎年抽選」
  var STAR_MAX = 3;
  ui.stars = function (n) {
    if (n === 0) return el('span', { class: 'stars stars--luck', text: '毎年抽選' });
    var s = '';
    for (var i = 0; i < STAR_MAX; i++) s += i < n ? '★' : '☆';
    return el('span', { class: 'stars', 'aria-label': '星' + n + 'つ', text: s });
  };

  // 立場（M9、D-074）：'regular' | 'bench' | 'out'。古い state で role がなければ regular から決める（見せ方だけ）
  ui.roleOf = function (career) {
    if (!career) return null;
    if (typeof career.role === 'string') return career.role;
    return career.regular ? 'regular' : 'out';
  };

  // 立場の札（上の帯・年の初めの発表など）。文字は Dopa.view.roleLabel、[data-role] に識別子。
  // cls は札の class の頭（'badge' など）。レギュラーは cls--on、ベンチ入りは cls--bench
  ui.roleBadge = function (role, cls) {
    cls = cls || 'badge';
    var mod = role === 'regular' ? ' ' + cls + '--on' : role === 'bench' ? ' ' + cls + '--bench' : ' ' + cls + '--out';
    return el('span', { class: cls + mod, 'data-role': role, 'data-nowrap': true, text: Dopa.view.roleLabel(role) });
  };

  // 上の帯：学年・所属・立場（M9：レギュラー・ベンチ入り・ベンチ外）
  // 上の帯（レギュラー発表の画面）。右に音のオン・オフのボタン（W2、M13。opts.sound === false で外す）
  ui.statusBar = function (state, opts) {
    var career = state.career;
    var sound = !(opts && opts.sound === false) && ui.sound ? ui.sound.toggleButton() : null;
    if (!career) return el('div', { class: 'status' }, [sound]);
    // M9 の U11：上の帯の学年は短い形（社会人は「社1」）。長い形は読み上げに
    var grade = Dopa.view.gradeShortLabel(career.stage, career.year);
    var badges = [];
    badges.push(ui.roleBadge(ui.roleOf(career), 'badge'));
    if (career.zoneYears > 0) badges.push(el('span', { class: 'badge badge--zone', text: 'ドパゾーン' }));
    return el('div', { class: 'status' }, [
      el('div', { class: 'status__grade', 'aria-label': Dopa.view.gradeLabel(career.stage, career.year), text: grade }),
      el('div', { class: 'status__school' }, [
        el('span', { class: 'status__name', text: career.school.name }),
        el('span', { class: 'status__label', text: career.school.label }),
      ]),
      el('div', { class: 'status__badges' }, badges),
      sound,
    ]);
  };

  function poorLuckLabel(id) {
    var list = cfg().schools.poorLuck;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label;
    return String(id);
  }

  // 出来事を1行の文にする。文にしない出来事は null（知らない type も null。docs/api.md 8節）
  ui.eventText = function (ev) {
    if (!ev) return null;
    switch (ev.type) {
      case 'abilityGained': {
        var name = Dopa.view.abilityLabel(ev.ability.id);
        if (ev.source === 'homeRun') return '「' + name + '」を手に入れた';
        if (ev.source === 'inspiration') return 'ひらめき！「' + name + '」';
        if (ev.source === 'inherit') return (ev.from ? ev.from.name : 'チームメイト') + 'から「' + name + '」を受け継いだ';
        return '最初から「' + name + '」を持っている';
      }
      case 'abilityMissed':
        return '「' + Dopa.view.abilityLabel(ev.abilityId) + '」は特殊能力がいっぱいで得られなかった';
      case 'abilityLost':
        return '「' + Dopa.view.abilityLabel(ev.abilityId) + '」を克服した';
      case 'zone':
        if (ev.status === 'enter') return ev.cause === 'jackpot' ? '大当たり年でドパゾーン突入！' : 'ドパゾーン突入！';
        if (ev.status === 'continue') return 'ドパゾーン継続（' + ev.years + '年目）';
        return 'ドパゾーン終了';
      case 'poorLuck':
        return '今年は' + poorLuckLabel(ev.luck);
      case 'regularCheck':
        if (ev.guaranteed) return 'レギュラー確定';
        if (ev.success || ev.role === 'regular') return 'レギュラー獲得！';
        return ev.role === 'bench' ? 'ベンチ入り' : 'ベンチ外';
      case 'tournamentSkipped':
        // M9：notRegular は「ベンチ外で出られない」の意味（id は変えない。D-078）
        return ev.reason === 'notYet' ? '新設のため、公式戦にはまだ出られない' : 'ベンチ外なので大会には出られない';
      case 'releaseCheck':
        // M9（D-076）：社会人の年の終わりの判定。M11（V7、D-111）：言い方は config（退団・残留）から読む
        return ui.releaseLabel(ev.released ? 'released' : 'kept') +
          '（総合 ' + Dopa.view.statValue(ev.overall) + '・基準 ' + ev.threshold + '）';
      case 'growthTypeRevealed':
        return '成長型が判明：' + (cfg().growthTypes[ev.growthType] || {}).label;
      case 'stageEnded':
        return ui.stageLabel(ev.stage) + 'の最高成績：' + ui.tierLabel(ev.bestTier, ev.stage);
      case 'routeDecided':
        return '進路：' + ui.stageLabel(ev.next) + 'へ';
      case 'stageStarted':
        return ev.school.name + '（' + ev.school.label + '）に入った';
      default:
        return null;
    }
  };

  // 出来事の文の一覧。types を渡すとその種類だけ
  ui.eventLines = function (events, types) {
    var items = [];
    (events || []).forEach(function (ev) {
      if (types && types.indexOf(ev.type) < 0) return;
      var text = ui.eventText(ev);
      if (text) items.push(el('li', { class: 'log__item log__item--' + ev.type, text: text }));
    });
    return items.length ? el('ul', { class: 'log' }, items) : null;
  };

  // 小さな絵（インライン SVG。色は currentColor）。飾りなので読み上げない
  var ICONS = {
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
    book: '<path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5C4.7 19 4 18.3 4 17.5zM20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5-.7 1.5-1.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    help: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.2" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.2" fill="currentColor"/>',
    close: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    plus: '<path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    glove: '<path d="M7 20c-2-2-3-5-3-8V8a1.5 1.5 0 0 1 3 0v3V5a1.5 1.5 0 0 1 3 0v5V4a1.5 1.5 0 0 1 3 0v6V5.5a1.5 1.5 0 0 1 3 0V13l1.6-2.2a1.5 1.5 0 0 1 2.4 1.8L16 19c-.8 1-2 1.5-3.2 1.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    bat: '<path d="M6.2 16.4L15.6 5.6c1.3-1.5 3.3-2 4.1-1.3s.2 2.8-1.3 4.1L7.6 17.8z" fill="currentColor"/><path d="M6.6 17.4l-2.4 2.4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="3.9" cy="20.1" r="1.6" fill="currentColor"/>',
    // 進学先の種類：普通（校舎）/ 強豪（王冠）/ 急成長新設（芽）/ 貧乏（さいころ：毎年の抽選）
    school: '<path d="M3 10l9-6 9 6M5 9.5V20h14V9.5M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="12" cy="10.5" r="1.6" fill="currentColor"/>',
    crown: '<path d="M3 8l4.5 4.2L12 5l4.5 7.2L21 8l-1.8 10.5H4.8z" fill="currentColor"/>',
    sprout: '<path d="M12 21v-9M12 12C12 8 9 5 4 5c0 4 3 7 8 7zM12 12c0-3 2.5-6 7.5-6 0 3.5-2.5 6-7.5 6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="1.6" fill="currentColor"/><circle cx="15" cy="15" r="1.6" fill="currentColor"/><circle cx="15" cy="9" r="1.6" fill="currentColor"/><circle cx="9" cy="15" r="1.6" fill="currentColor"/>',
    // 進学先の★の行：レギュラー（ユニフォーム）/ 練習の伸び（上向きの矢）/ 大会（トロフィー）/ スカウト（目）
    uniform: '<path d="M8.5 3.5L3 6.5l2 4 2-1V20h10V9.5l2 1 2-4-5.5-3c-.6 1.5-2 2.4-3.5 2.4s-2.9-.9-3.5-2.4z" fill="currentColor"/>',
    up: '<path d="M12 20V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    trophy: '<path d="M7 4h10v4.5a5 5 0 0 1-10 0zM7 6H4v1a3.5 3.5 0 0 0 3.5 3.5M17 6h3v1a3.5 3.5 0 0 1-3.5 3.5M12 13.5V17M8 20.5h8M9.5 17h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    eye: '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    team: '<circle cx="9" cy="8" r="3.2" fill="currentColor"/><path d="M2.5 19.5c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5z" fill="currentColor"/><circle cx="16.5" cy="9" r="2.6" fill="currentColor" opacity=".6"/><path d="M15.5 14.2c3 .1 5.3 1.9 6 5.3h-4.4" fill="currentColor" opacity=".6"/>',
    spark: '<path d="M12 2.5l2.3 6.7 6.7 2.3-6.7 2.3L12 20.5l-2.3-6.7-6.7-2.3 6.7-2.3z" fill="currentColor"/>',
  };

  ui.icon = function (name, extraClass) {
    var span = el('span', { class: 'icon' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24">' + (ICONS[name] || '') + '</svg>';
    return span;
  };

  // 野球ボールの絵（大きさは CSS で決める）
  ui.ballSvg = function (extraClass, label) {
    var span = el('span', { class: 'ball' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': label ? null : 'true' });
    span.innerHTML =
      '<svg viewBox="0 0 100 100"' + (label ? ' role="img" aria-label="' + label + '"' : '') + '>' +
      '<circle cx="50" cy="50" r="46" fill="#fbfbf7" stroke="#c2bdae" stroke-width="3"/>' +
      '<path d="M22 16 C38 34 38 66 22 84" fill="none" stroke="#e0464b" stroke-width="4" stroke-dasharray="6 5"/>' +
      '<path d="M78 16 C62 34 62 66 78 84" fill="none" stroke="#e0464b" stroke-width="4" stroke-dasharray="6 5"/>' +
      '</svg>';
    return span;
  };

  // 作成モードの印（D-005、D-032）。チームメイト選択では接待・超接待だけに付ける（通常は null）。
  // 結果カードと名鑑では opts.always を付けて、通常も含めて付ける
  ui.modeMark = function (mode, opts) {
    if (!mode) return null;
    if (mode === 'normal' && !(opts && opts.always)) return null;
    return el('span', { class: 'mode-mark mode-mark--' + mode, title: ui.modeLabel(mode) + 'モードで作成', 'data-nowrap': true, text: ui.modeLabel(mode) });
  };

  // 0〜1 の割合を横棒で見せる（確率の目安など）
  ui.meter = function (ratio, extraClass) {
    var r = Math.max(0, Math.min(1, Number(ratio) || 0));
    var fill = el('span', { class: 'meter__fill' });
    fill.style.width = Math.round(r * 100) + '%';
    return el('span', { class: 'meter' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true' }, [fill]);
  };

  // チームメイトの顔（名前の1文字目を丸の中に出す。継承の演出で名前と一緒に使う）
  ui.face = function (name, extraClass) {
    var first = Array.from(String(name || '？'))[0] || '？';
    return el('span', { class: 'face' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true', text: first });
  };

  // まとめに出す「出来事」（克服・ひらめき・継承・満杯）。stageEndSummary と stageEndHasContent が同じ並びを使う
  function stageMoments(events) {
    var moments = [];
    (events || []).forEach(function (ev) {
      if (!ev) return;
      if (ev.type === 'abilityLost' && ev.reason === 'overcome') {
        moments.push({ cls: 'overcome', tag: '克服', id: ev.abilityId, text: '「' + Dopa.view.abilityLabel(ev.abilityId) + '」を克服した' });
      } else if (ev.type === 'abilityGained' && ev.source === 'inspiration') {
        moments.push({ cls: 'inspiration', tag: 'ひらめき', id: ev.ability.id, text: '「' + Dopa.view.abilityLabel(ev.ability.id) + '」をひらめいた' });
      } else if (ev.type === 'abilityGained' && ev.source === 'inherit') {
        var who = ev.from ? ev.from.name : 'チームメイト';
        moments.push({ cls: 'inherit', tag: '継承', id: ev.ability.id, who: who, text: 'から「' + Dopa.view.abilityLabel(ev.ability.id) + '」を受け継いだ' });
      } else if (ev.type === 'abilityMissed' && ev.source !== 'homeRun') {
        moments.push({ cls: 'missed', tag: '満杯', id: ev.abilityId, text: '特殊能力がいっぱいで「' + Dopa.view.abilityLabel(ev.abilityId) + '」を得られなかった' });
      }
    });
    return moments;
  }

  // V3（M11、T-1104。docs/api.md 13節）：段階のまとめに見せる中身があるか。
  // 中身＝成長型の判明・ひらめき・克服・継承（満杯の知らせも中身）・その段階の大会の最高成績（段が 0 より上。
  // 「地方大会で敗退」（段 0）と「出場なし」（段 -1）は知らせることがない）。
  // 1つもなければ「〇〇を終えて」の全画面は出さず、次へ送る（規則は持たない。イベントの値を見るだけ）
  ui.stageEndHasContent = function (events) {
    var ended = ui.findEvent(events, 'stageEnded');
    if (!ended) return false;
    if (typeof ended.bestTier === 'number' && ended.bestTier > 0) return true;
    if (ui.findEvent(events, 'growthTypeRevealed')) return true;
    return stageMoments(events).length > 0;
  };

  // 段階の終わりのまとめ（stageEnded と、節目の出来事：成長型の判明・克服・ひらめき・継承）。
  // 進学先選択とドラフト会議の最初に出す。stageEnded がなければ null
  ui.stageEndSummary = function (events) {
    var ended = ui.findEvent(events, 'stageEnded');
    if (!ended) return null;
    var rows = [];
    rows.push(
      el('div', { class: 'sum__row' }, [
        el('span', { class: 'sum__key' }, [ui.icon('trophy'), el('span', { text: '大会の最高成績' })]),
        ui.tierText(ended.bestTier, 'sum__val' + (ended.bestTier > 0 ? ' sum__val--gold' : ''), ended.stage),
      ]),
    );
    var reveal = ui.findEvent(events, 'growthTypeRevealed');
    if (reveal) {
      var gt = cfg().growthTypes[reveal.growthType] || {};
      rows.push(
        el('div', { class: 'sum__reveal', 'data-growth': reveal.growthType, 'data-fx-at': 'growth', 'data-fx-sound': 'bigStop' }, [
          el('span', { class: 'sum__reveal-label', 'data-note': true, text: '成長型が判明' }),
          el('span', { class: 'sum__reveal-value', 'data-nowrap': true, text: gt.label || reveal.growthType }),
        ]),
      );
    }
    var moments = stageMoments(events);
    // 演出（T-403、beats.js）：成長型の判明と出来事を1つずつ出す。継承はチームメイトの顔と名前を大きく出す
    var list = moments.map(function (m, i) {
      var kind = Dopa.view.abilityKind(m.id) || 'talent';
      return el('li', {
        class: 'sum__moment sum__moment--' + m.cls + ' sum__moment--' + kind,
        'data-fx-at': 'm' + i,
        'data-fx-tag': m.cls,
        'data-fx-sound': m.who ? 'homeRun' : m.cls === 'missed' ? 'stop' : 'bigStop',
      }, [
        m.who ? ui.face(m.who) : el('span', { class: 'sum__badge', 'data-nowrap': true, 'data-note': true, text: m.tag }),
        m.who
          ? el('span', { class: 'sum__text' }, [ui.nameEl('b', 'sum__who', m.who, 'inline'), m.text])
          : el('span', { class: 'sum__text', text: m.text }),
      ]);
    });
    return el('div', { class: 'card sum', 'data-stage': ended.stage }, [
      el('div', { class: 'sum__rows' }, rows),
      list.length
        ? el('ul', { class: 'sum__moments' }, list)
        : ui.findEvent(events, 'milestone')
          ? el('p', { class: 'sum__none', 'data-note': true, text: 'ひらめき・克服・継承はなかった' })
          : null,
    ]);
  };

  // 段階の終わりの能力（まとめの下に置く）。stage は終わった段階（球速の km/h の式。M11、V5）
  ui.stageEndStats = function (player, stage) {
    if (!player) return null;
    return el('div', { class: 'card sum__stats' }, [
      el('p', { class: 'sum__stats-label', 'data-note': true, text: 'いまの能力' }),
      ui.statList(player.stats, player.kind, { compact: true, stage: stage || null }),
    ]);
  };

  // 縦に長い中身を入れる箱。中だけがスクロールし、画面全体はスクロールしない。
  // allowScroll を付けると data-allow-scroll（docs/api.md 13節）も付ける
  ui.scrollBox = function (children, opts) {
    return el('div', { class: 'scroll', 'data-allow-scroll': opts && opts.allowScroll ? true : null }, children);
  };
})();
