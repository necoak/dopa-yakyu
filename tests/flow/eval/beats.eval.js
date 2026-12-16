// 画面の短い演出（T-403、beats.js）の通し確認。shot.mjs の --eval で動かす。
//   node tools/shot.mjs title --no-presets --sizes 390x844 --motion normal --eval tests/flow/eval/beats.eval.js
// M7：段の名前は config.tournament.tierLabels[段階]（リーグ戦は「リーグ4位以下」〜「春秋連覇」「前後期完全優勝」、0段目の絵柄は「開幕」）、
// 最上段の発表は「<最上段の名前>！」。見本のページ（tournament:league-champion・league-univ・league-work・champion・choked など）でも動かす
// （T-917：大会の前の画面と見本 tournament:league-before はなくなった。大会は主ボタン1回で演出から結果まで進む）。
// 動きを減らす設定（既定）と --motion normal の両方で動かす。作りものの AudioContext・振動を差し込んだ HTML（--dist。
// tests/flow/eval/fx-effects.spy.txt を dist/index.html の <head> の直後に入れる）で動かすと、光・振動・音も確かめる（なくても動く）。
//
// 本物のゲーム（エンジンの自動操作＋画面のボタン）を多数回、最後まで遊ばせる。演出のある画面
// （天才型・レギュラー発表・貧乏校の当たり年と外れ年・大会・ドラフト会議・段階のまとめ）が出るたびに：
//   A. 始まりの瞬間（t=0）に結果が見えていない（fx.eval.js の考え方）：
//      結果の要素（大会の最終段・指名と指名漏れ・レギュラーの可否・当たり年と外れ年・ドパゾーン・天才型の帯と見出し・継承・ひらめき）が
//      visibility／display で隠れている。結果の文字が見える文字のどこにもない。主ボタンは「早送り」。
//      背景・上の帯・光る枠・リールの位置・道のりの見た目が結果によらず同じ（結果ごとの署名の数を数える）。
//   B. 演出中のタップ（主ボタン・本文）は次へ進まず早送りになり、終わりの見た目（演出なしで描いた見た目）になる。2回目のタップで次へ進む。
//      終わりの見た目が結果のイベントどおり（大会のリールが結果の段・本番に弱いは本来の段から1段落ちる、ドラフトのリールが結果の順位、
//      全国優勝・下剋上・指名・指名漏れ・レギュラーの可否の表示）。
//   C. 実時間：拍が順に来て終わる。ui.screenBusy が終わるまで立つ。大会のリールの段が順に上がる（本番に弱いは本来の段まで上がってから落ちる）。
//   D. 画面を離れると時計が止まり、光・振動・音がそのあと出ない。ui.screenBusy が残らない。
//   E. 光・振動・音：全国優勝は ui.fx.celebrate('champion') を1回（光 champion・振動 champion の型）。早送り（タップ）でも1回、
//      programmatic な ui.beats.skip() では出さない。演出のない画面で光・振動を出さない。
(async () => {
  const ui = Dopa.ui;
  const cfg = Dopa.config;
  const bad = [];
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const app = () => document.getElementById('app');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cs = (n, p) => getComputedStyle(n, p);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scale = reduced ? ui.beats.REDUCE : 1;
  const spy = window.__spy || null;
  const err = (m) => { if (bad.length < 60) bad.push(m); };
  const tiers = cfg.tournament.tiers;
  const TOP = tiers.length - 1;
  // 全段階の最上段の名前（全国優勝・春秋連覇・前後期完全優勝）
  const topLabels = Array.from(new Set(Object.keys(cfg.tournament.tierLabels).map((k) => cfg.tournament.tierLabels[k][TOP])));

  // ---- 見えているか ----
  function isVisible(n) {
    if (!n.getClientRects().length) return false;
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = cs(x);
      // 動きを減らす設定では visibility の transition（1ms）が1フレーム隠れた値を返す。opacity 0 は、出てくる動きの最初のコマ（animation 中）なら隠れていると見なさない
      if (c.visibility === 'hidden' || c.display === 'none' || (Number(c.opacity) === 0 && !x.getAnimations().length)) return false;
      if (x.hasAttribute && x.hasAttribute('hidden')) return false;
    }
    return true;
  }
  // 要素に当たっている visibility:hidden の規則（原因の調査用）
  function matchRules(n) {
    const found = [];
    const walk = (rules) => Array.from(rules).forEach((r) => {
      if (r.cssRules && !r.selectorText) walk(r.cssRules);
      else if (r.selectorText && r.style && r.style.visibility === 'hidden') { try { if (n.matches(r.selectorText)) found.push(r.selectorText); } catch (e) { /* 疑似要素など */ } }
    });
    Array.from(document.styleSheets).forEach((s) => { try { walk(s.cssRules); } catch (e) { /* 読めない */ } });
    return found.join(' ; ');
  }
  // 見えない理由（失敗の文に添える）
  function why(n) {
    if (!n.getClientRects().length) return 'norects';
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
      const c = cs(x);
      if (c.visibility === 'hidden') { const a = []; for (let y = n; y && y.nodeType === 1 && y.id !== 'app'; y = y.parentElement) a.push(y.tagName + '.' + y.className.replace(/ /g, '.') + '[' + cs(y).visibility.slice(0, 1) + (y.getAttribute('data-fx') ? ',fx=' + y.getAttribute('data-fx') : '') + (y.hasAttribute('data-fx-on') ? ',on' : '') + ']'); return 'anims=' + n.getAnimations().map((x) => (x.animationName || x.transitionProperty) + ':' + x.playState).join(',') + ' chain ' + a.slice(0, 5).join(' < '); }
      if (c.display === 'none') return 'display:' + x.className;
      if (Number(c.opacity) === 0) return 'opacity0:' + x.className + ' anim=' + c.animationName;
      if (x.hasAttribute && x.hasAttribute('hidden')) return 'hidden:' + x.className;
    }
    return 'visible';
  }
  // 見えている文字（見えている要素の中の文字だけ）
  function visText(root) {
    const parts = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const s = t.nodeValue.replace(/\s+/g, '');
      if (s && t.parentElement && isVisible(t.parentElement)) parts.push(s);
    }
    return parts.join('|');
  }
  const has = (text, s) => text.indexOf(String(s).replace(/\s+/g, '')) >= 0;
  // 見た目の署名（結果によらず同じであるべき部分）
  const sigOf = (n, pseudo) => {
    if (!n) return '-';
    const c = cs(n, pseudo);
    return [c.backgroundImage, c.backgroundColor, c.borderTopColor, c.boxShadow, c.color, c.fontWeight, c.opacity, c.textDecorationLine, c.transform].join('~');
  };

  // ---- 統計 ----
  const stat = {
    games: 0, shown: {}, variants: {}, timed: {}, sigs: {}, effects: {}, tierResult: {}, tierByStage: {}, draftResult: {}, regularResult: {}, luck: {}, zone: {}, choices: {}, genius: 0, nonGenius: 0, summaryMoments: {},
  };
  const count = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const sigNote = (key, sig, tag) => { const m = stat.sigs[key] || (stat.sigs[key] = new Map()); if (!m.has(sig)) m.set(sig, tag); };

  // ---- 光・振動・音の記録（呼ばれたときの記録。差し込みがあれば本物の振動・部品の数も） ----
  const log = [];
  const wrap = (obj, name, label) => {
    const orig = obj[name];
    obj[name] = function () { log.push({ k: label, a: Array.from(arguments).map((x) => (x && typeof x === 'object' ? '' : String(x))).join(','), t: performance.now() }); return orig.apply(this, arguments); };
    return () => { obj[name] = orig; };
  };
  const unwraps = [wrap(ui.fx, 'celebrate', 'celebrate'), wrap(ui.fx, 'flash', 'flash'), wrap(ui.fx, 'vibrate', 'vibrate'), wrap(ui.sound, 'play', 'sound')];
  const effLog = () => log.filter((e) => e.k !== 'sound' || true);
  const resetLog = () => { log.length = 0; if (spy) { spy.vib.length = 0; spy.osc0 = spy.osc; } };
  const names = (k) => log.filter((e) => e.k === k).map((e) => e.a);
  if (spy) { spy.act.hasBeenActive = true; spy.act.isActive = true; ui.sound.setMuted(true, null); ui.sound.setMuted(false, null); spy.act.isActive = false; }

  // ---- 1つの演出画面の検査 ----
  // 始まりの瞬間（描いた直後）の検査。戻り値は検査した画面の情報
  function checkStart(tag, screen) {
    const section = $('.screen[data-beats]', app());
    const ctx = ui.currentContext();
    const ev = (t) => ui.findEvent(ctx.events, t);
    const text = visText(section);
    if (section.getAttribute('data-fx') !== 'run') err(tag + ' 始まりの data-fx=' + section.getAttribute('data-fx'));
    if (!ui.beats.running()) err(tag + ' 始まりに running でない');
    if (!ui.screenBusy) err(tag + ' 始まりに ui.screenBusy がない');
    if (section.hasAttribute('data-fx-shown')) err(tag + ' 始まりから data-fx-shown（結果を出す前の見た目に切り替わる）');
    const btn = $('[data-primary]', section);
    if (!btn || btn.textContent.replace(/\s+/g, '') !== '早送り' || !btn.hasAttribute('data-fx-skip')) err(tag + ' 主ボタンが「早送り」でない: ' + (btn && btn.textContent));
    // 拍が来る前の印のある要素は見えない（点いていない見た目の .fx-lit は除く）
    $$('[data-fx-at]:not(.fx-lit):not([data-fx-on])', section).forEach((n) => { if (isVisible(n)) err(tag + ' ' + n.className + '[' + n.getAttribute('data-fx-at') + '] が拍の前に見える'); });
    $$('[data-fx-until]', section).forEach((n) => { if (!isVisible(n)) err(tag + ' 引っ張る表示 ' + n.className + ' が見えない ← ' + why(n)); });
    // 前の画面からの背景の transition（0.8秒。動きを減らす設定では1ms）が途中の値を返さないよう、行き先の値にして測る
    document.getAnimations().forEach((a) => { if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) a.finish(); });
    const bg = sigOf(app()) + '/' + sigOf(app(), '::before') + '/' + sigOf(section);
    const zoneNow = ctx.state.career && ctx.state.career.zoneYears > 0 ? 'zone' : 'nozone'; // いまゾーン中か（前の年から続く状態。この画面の結果ではない）
    let key = screen;
    const info = { section, ctx, text };

    if (screen === 'create') {
      const banner = $('.reveal__banner', section);
      if (banner && isVisible(banner)) err(tag + ' 天才型の帯が見える');
      if (has(text, '天才')) err(tag + ' 「天才」の文字が見える: ' + text.slice(0, 80));
      // M14（X3、T-1410）：抽選はいつも能力ごとのリールが回って順に止まる。能力の名前の行と回る数字は見えてよいが、
      // 結果（値・ランク・球速・総合の値・特殊能力・天才型の帯）は始まりでは見えない。成長型は「？？？」のまま
      if ($$('.stat__value, .rank, .stat__kmh, .reveal__overall-value, .chips, .reveal__banner', section).some(isVisible)) err(tag + ' 能力・総合・特殊能力が先に見える');
      const growth = $('.tag--growth', section);
      Object.keys(cfg.growthTypes).forEach((k) => { if (growth && growth.textContent.indexOf(cfg.growthTypes[k].label) >= 0) err(tag + ' 成長型の名前が出ている: ' + growth.textContent); });
      sigNote('create|' + ctx.state.mode + '|app', bg, tag);
      sigNote('create|' + ctx.state.mode + '|card', sigOf($('.reveal', section)) + sigOf($('.reveal__name', section)), tag);
      return info;
    }
    if (screen === 'regular') {
      const check = ev('regularCheck');
      const luck = ev('poorLuck');
      const zone = ev('zone');
      const leak = [];
      if (check) ['レギュラー獲得', '大会にはベンチから出る', '今年は大会に出られない', 'レギュラーにはとどかず', 'レギュラー確定', 'をつかんだ', 'にとどかず', '入ってすぐ'].forEach((s) => leak.push(s));
      if (luck) {
        cfg.schools.poorLuck.forEach((l) => leak.push(l.label));
        ['伝説のOB', 'いつもどおりの練習', '部費が尽きた', '練習の伸び'].forEach((s) => leak.push(s));
      }
      if (zone) { const z = ui.eventText(zone); if (z) leak.push(z); }
      leak.forEach((s) => { if (has(text, s)) err(tag + ' 結果の文字「' + s + '」が見える'); });
      const badges = visText($('.status__badges', section) || section);
      if (check && (has(badges, 'レギュラー') || has(badges, '控え'))) err(tag + ' 上の帯にレギュラー・控えの印が先に見える: ' + badges);
      if (zone && zone.status === 'enter' && has(badges, 'ドパゾーン')) err(tag + ' 上の帯にドパゾーンの印が先に見える（突入）');
      const meter = $('.yr__meter .meter__fill', section);
      const kind = check ? (check.guaranteed ? 'sure' : 'check') : luck ? 'luck' : 'none';
      key = 'regular|' + kind + (check && luck ? '+luck' : '') + '|zone:' + (zone ? zone.status : '-');
      sigNote(key + '|bg', bg, tag + ' mood=' + section.getAttribute('data-mood'));
      sigNote(key + '|block', sigOf($('.yr__regular', section)) + sigOf(meter) + sigOf($('.yr__regular-icon', section)), tag);
      sigNote(key + '|luckroll', sigOf($('.yr__luck-roll', section)) + sigOf($('.yr__luck-roll .yr__luck-label', section)), tag);
      return info;
    }
    if (screen === 'tournament') {
      const t = ev('tournament');
      const reel = $('.tour__reel', section);
      if (!reel || reel.getAttribute('data-k') !== '0') err(tag + ' リールが 0 段目でない: ' + (reel && reel.getAttribute('data-k')));
      if ($('.announce, .tres', section) && isVisible($('.announce', section))) err(tag + ' 結果の発表が見える');
      if ($$('.path__mark, .champ__trophy, .tres__tags, .tag', section).some(isVisible)) err(tag + ' 印・トロフィー・タグが見える');
      const gains = $('.statlist, .stats', section);
      if (gains && $$('.stat-up, .pstat__up, .gain', section).some(isVisible)) err(tag + ' 伸びが見える');
      // 結果の文字（最上段の発表「全国優勝！」「春秋連覇！」「前後期完全優勝！」を含む。段の名前は段階ごと〔M7〕）
      ['下剋上', '本番に弱い', '全能力', '能力の伸びなし', 'ここまで'].concat(topLabels.map((s) => s + '！')).forEach((s) => { if (has(text, s)) err(tag + ' 結果の文字「' + s + '」が見える'); });
      // 道のり：1段目（地方大会で敗退）だけが点いていて、ほかの段は点いていない。結果によらず同じ見た目
      const rungs = $$('.path__step', section);
      rungs.forEach((n) => {
        const i = n.getAttribute('data-tier');
        const lab = $('.path__label', n);
        const dot = $('.path__dot', n);
        sigNote('tour|rung' + i, sigOf(n) + sigOf(lab) + sigOf(dot) + sigOf(n, '::before') + sigOf(n, '::after'), tag + ' tier=' + t.tier + (t.choked ? ' choked' : ''));
      });
      sigNote('tour|bg|' + zoneNow, bg, tag + ' tier=' + t.tier);
      sigNote('tour|box', sigOf($('.fx-box', section)) + sigOf(reel), tag);
      return info;
    }
    if (screen === 'draft') {
      const d = ev('draft');
      if (d) {
        const reel = $('.dr__reel', section);
        if (!reel || reel.getAttribute('data-k') !== '0') err(tag + ' 順位のリールが 0 段目でない');
        if ($$('.dr__pick, .dr__miss, .dr__next, .dr__opts', section).some(isVisible)) err(tag + ' 指名・指名漏れ・次の進路・選択の説明が見える');
        // 結果を先に見せない：結果の文字に加え、選択の文言（入団する・拒否・やめる・引退・〇〇へ進む・伸びの目安）も、演出が終わるまで見えない（M6）
        const leak = ['指名！', '指名漏れ', '次の進路', 'スカウト評価', '現役引退', '入団決定', '入団する', '指名を拒否', '拒否', 'やめる', '引退', 'へ進む', '全能力', '目安', '最後のドラフト'];
        leak.forEach((s) => { if (has(text, s)) err(tag + ' 結果の文字「' + s + '」が見える'); });
        // ボタンは主ボタン（「早送り」）だけが見える。ほかの選択のボタンは最後の拍まで隠れる
        $$('[data-choice]', section).forEach((b) => {
          if (!b.hasAttribute('data-primary') && isVisible(b)) err(tag + ' 選択のボタン ' + b.getAttribute('data-choice') + ' が始まりから見える');
        });
        $$('.foot .btn, .foot button', section).filter(isVisible).forEach((b) => { if (!b.hasAttribute('data-primary')) err(tag + ' 始まりに主ボタン以外のボタンが見える: ' + b.textContent); });
        // 始まりのボタンの数は結果によらず同じ（種類ごと）
        sigNote('draft|foot|' + d.kind, String($$('.foot .btn, .foot button', section).filter(isVisible).length), tag + ' ' + (d.drafted ? 'rank ' + d.rank : 'miss'));
        sigNote('draft|bg|' + zoneNow, bg, tag + ' ' + (d.drafted ? 'rank ' + d.rank : 'miss'));
        sigNote('draft|box', sigOf($('.fx-box', section)) + sigOf(reel), tag);
        return info;
      }
      key = 'summary';
    }
    // 段階のまとめ（school・draft の最初）
    const all = $$('[data-fx-at]', section);
    if (all.some(isVisible)) err(tag + ' まとめの出来事が始めから見える');
    const stageEnded = ev('stageEnded');
    const ab = (id) => Dopa.view.abilityLabel(id);
    ctx.events.forEach((e) => {
      if (e.type === 'abilityGained' && has(text, '「' + ab(e.ability.id) + '」')) err(tag + ' 出来事の能力名が先に見える');
      if (e.type === 'growthRevealed' && has(text, '成長型が判明')) err(tag + ' 成長型の判明が先に見える');
    });
    sigNote('summary|bg|' + zoneNow, bg, tag);
    return info;
  }

  // 終わりの見た目の検査（早送りしたあと／最後まで待ったあと）
  function checkEnd(tag, screen, info, how) {
    // 動きを減らす設定の visibility の transition（1ms）は、フレームが進まないと隠れた値のまま残る。終わらせてから測る
    document.getAnimations().forEach((a) => { if (a.transitionProperty === 'visibility') a.finish(); });
    const section = $('.screen[data-beats]', app());
    const ctx = ui.currentContext();
    const ev = (t) => ui.findEvent(ctx.events, t);
    const text = visText(section);
    if (!section) return err(tag + ' 終わりの画面がない');
    if (section.getAttribute('data-fx') !== 'end') err(tag + '（' + how + '）終わりの data-fx=' + section.getAttribute('data-fx'));
    if (ui.beats.running() || ui.screenBusy) err(tag + '（' + how + '）終わったのに running / ui.screenBusy が残る');
    if ($$('[data-fx-at]:not(.fx-lit):not([data-fx-on])', section).length) err(tag + '（' + how + '）来ていない拍がある');
    $$('[data-fx-at]', section).forEach((n) => { if (!isVisible(n)) err(tag + '（' + how + '）終わりでも隠れている ' + n.className + ' ← ' + why(n)); });
    if ($$('[data-fx-until]', section).some((n) => !n.hidden)) err(tag + '（' + how + '）引っ張る表示が残る');
    const btn = $('[data-primary]', section);
    if (!btn || btn.hasAttribute('data-fx-skip') || btn.textContent.replace(/\s+/g, '') === '早送り') err(tag + '（' + how + '）主ボタンが元に戻らない: ' + (btn && btn.textContent));
    if (screen === 'tournament') {
      const t = ev('tournament');
      const reel = $('.tour__reel', section);
      const want = t.tier === 0 && !t.choked ? 0 : t.tier + 1;
      const items = $$('.breel__item', reel).map((n) => n.textContent);
      if (reel.getAttribute('data-k') !== String(want)) err(tag + '（' + how + '）リールの段 ' + reel.getAttribute('data-k') + '（結果は ' + want + '）');
      // 段の名前は config.tournament.tierLabels[段階]（M7、D-063・D-065）。0 段目の絵柄は大会の形で決まる（カップ「試合開始」、リーグ戦「開幕」）
      const labs = cfg.tournament.tierLabels[t.stage];
      if (!labs || labs.length !== tiers.length) err(tag + ' config の段階の名前の表がない: ' + t.stage);
      const fmt = Dopa.view.tournamentFormat(t.stage);
      if (t.format !== fmt) err(tag + ' イベントの format ' + t.format + '（view は ' + fmt + '）');
      if (fmt !== (cfg.tournament.names[t.stage] || {}).format) err(tag + ' format が config.tournament.names と違う');
      if (want > 0 && items[want] !== labs[t.tier]) err(tag + '（' + how + '）リールの止まった絵柄 ' + items[want] + '（結果は ' + labs[t.tier] + '）');
      const startLabel = fmt === 'league' ? '開幕' : '試合開始';
      if (want === 0 && items[0] !== startLabel) err(tag + ' 0 段目の絵柄 ' + items[0] + '（期待 ' + startLabel + '）');
      for (let i = 0; i < tiers.length; i++) if (items[i + 1] !== labs[i]) err(tag + ' リールの絵柄 ' + (i + 1) + ' = ' + items[i + 1] + '（config は ' + labs[i] + '）');
      const big = $('.announce__big', section);
      const wantBig = t.tier === TOP ? labs[TOP] + '！' : labs[t.tier];
      if (!big || big.textContent !== wantBig || !isVisible(big)) err(tag + '（' + how + '）発表の文字 ' + (big && big.textContent) + '（結果は ' + wantBig + '）');
      const lit = $$('.path__step[data-fx-on]', section).length;
      const wantLit = (t.choked ? t.naturalTier : t.tier) + 1;
      if (lit !== wantLit) err(tag + '（' + how + '）点いた段 ' + lit + '（期待 ' + wantLit + '）');
      if (!!$('.tres--champ', section) !== (t.tier === TOP)) err(tag + ' 最上段（優勝・連覇）の表示と結果が合わない');
      if (section.getAttribute('data-format') !== fmt) err(tag + ' 画面の data-format が ' + fmt + ' でない');
      if (t.upset && !has(text, '下剋上')) err(tag + ' 下剋上が出ていない');
      if (t.choked && !has(text, '本番に弱い')) err(tag + ' 本番に弱いが出ていない');
      if (t.growth > 0 && !has(text, '全能力')) err(tag + ' 全能力の伸びが出ていない');
      count(stat.tierResult, t.tier + (t.choked ? 'c' : '') + (t.upset ? 'u' : ''));
      count(stat.tierByStage, t.stage + ':' + t.format + ':' + (t.tier === TOP ? 'top' : 'other'));
    } else if (screen === 'draft' && ev('draft')) {
      const d = ev('draft');
      const reel = $('.dr__reel', section);
      const items = $$('.breel__item', reel).map((n) => n.textContent);
      const wantLabel = d.drafted ? Dopa.view.draftRankLabel(d.rank) + '指名' : items[items.length - 1]; // 指名漏れは最後の段まで送る（M6：育成はない）
      const k = Number(reel.getAttribute('data-k'));
      if (items[k] !== wantLabel) err(tag + '（' + how + '）順位のリールの絵柄 ' + items[k] + '（結果は ' + wantLabel + '）');
      if (items.length !== 6 || items.some((x, i) => x !== (i + 1) + '位指名')) err(tag + ' 順位のリールの並び ' + items.join(','));
      if (k !== Number(reel.getAttribute('data-final'))) err(tag + ' リールが final でない');
      if (!!$('.dr__pick', section) !== d.drafted) err(tag + ' 指名の表示と結果が合わない');
      if (d.drafted) {
        if (!has(text, Dopa.view.draftRankLabel(d.rank) + '指名！')) err(tag + ' 順位が出ていない');
      } else if (!has(text, '指名漏れ')) err(tag + ' 指名漏れが出ていない');
      if (has(text, '球団') || has(text, '育成')) err(tag + ' 「球団」「育成」が出ている');
      // ドラフトのあとの選択（高校・大学）：ボタンは pending.options のとおり。進む先は pending.nextRoute。社会人は選択なし（結果が決まった形）
      const pend = ctx.state.phase === 'draftChoice' && ctx.state.pending && ctx.state.pending.type === 'decideDraft' ? ctx.state.pending : null;
      const btns = $$('[data-choice]', section);
      if (pend) {
        // V1（M11、T-1104）：画面の並びは「確かめの要るもの（拒否・やめる）が上、主ボタンが下」。pending.options の並びとは別なので、
        // 同じ顔ぶれであることと、いちばん下が主ボタンであることを見る（T-1412 で直した。M11 から古い期待で落ちていた）
        const chosen = btns.map((b) => b.getAttribute('data-choice'));
        if (chosen.slice().sort().join() !== pend.options.slice().sort().join() || !btns[btns.length - 1].hasAttribute('data-primary')) err(tag + ' 選択のボタン ' + btns.map((b) => b.getAttribute('data-choice')) + '（pending.options ' + pend.options + '）');
        if (btns.some((b) => !isVisible(b))) err(tag + '（' + how + '）選択のボタンが見えない');
        if (!isVisible($('.dr__opts', section))) err(tag + '（' + how + '）選択の説明が見えない');
        const nextName = pend.nextRoute ? ui.stageLabel(pend.nextRoute) : null;
        pend.options.forEach((c) => {
          const b = btns.find((x) => x.getAttribute('data-choice') === c);
          const t = b ? b.textContent : '';
          if (c === 'refuse' && !(has(t, '指名を拒否') && has(t, nextName))) err(tag + ' 拒否のボタンの文言 ' + t + '（進む先 ' + nextName + '）');
          // 高校・大学の指名漏れは「<進む先>へ進む」。高卒社会人の3・4年目（M9）は同じ段階の次の年へ「続ける（社会人N年目へ）」（nextRoute は null、nextYear がある）
          if (c === 'continue') {
            const wantText = pend.nextRoute ? nextName + 'へ進む' : '社会人' + pend.nextYear + '年目へ';
            if (!has(t, wantText)) err(tag + ' 進むのボタンの文言 ' + t + '（期待 ' + wantText + '）');
          }
          if (c === 'join' && !has(t, '入団する')) err(tag + ' 入団のボタンの文言 ' + t);
          if (c === 'retire' && !has(t, 'やめる')) err(tag + ' やめるのボタンの文言 ' + t);
        });
        if (btns.filter((b) => b.hasAttribute('data-primary')).length !== 1) err(tag + ' 主ボタンが1つでない');
        const primaryChoice = (btns.find((b) => b.hasAttribute('data-primary')) || btns[0]).getAttribute('data-choice');
        if (primaryChoice !== 'join' && primaryChoice !== 'continue') err(tag + ' 主ボタンが確かめの要る選択（' + primaryChoice + '）');
        if (btns.some((b) => b.hasAttribute('data-armed'))) err(tag + ' 描いた直後に2回押しが押された形');
        count(stat.choices, 'show:' + pend.options.join('/'));
      } else {
        if (btns.length) err(tag + ' 選択のない社会人のドラフトに選択のボタン');
        // M9：社会人の指名漏れは、戦力外（ending.reason === 'released'。画面の文は「退団して引退」。「戦力外」は退団の呼び名に変わった。T-1412 で直した）か、指名されずに引退（「現役引退」）
        const released = !d.drafted && !!ctx.state.ending && ctx.state.ending.reason === 'released';
        const wantEnd = d.drafted ? '入団決定' : released ? '退団して引退' : '現役引退';
        if (!has(text, wantEnd)) err(tag + ' 社会人の結果（' + wantEnd + '）が出ていない');
        count(stat.choices, 'show:auto-' + (d.drafted ? 'join' : 'retire'));
      }
      count(stat.draftResult, d.drafted ? String(d.rank) : 'miss');
    } else if (screen === 'regular') {
      const check = ev('regularCheck');
      const luck = ev('poorLuck');
      const zone = ev('zone');
      if (check) {
        // M9（D-074）：立場は3通り（レギュラー・ベンチ入り・ベンチ外）。外れても role が bench ならベンチ入りの発表
        const want = check.guaranteed ? 'レギュラー確定' : check.success ? 'レギュラー獲得！' : check.role === 'bench' ? 'ベンチ入り' : 'ベンチ外';
        if (!has(text, want)) err(tag + '（' + how + '）レギュラーの結果「' + want + '」が出ていない');
        const badges = visText($('.status__badges', section));
        if (has(badges, 'レギュラー') !== !!ctx.state.career.regular) err(tag + ' 上の帯のレギュラーの印が state と合わない');
        count(stat.regularResult, check.guaranteed ? 'sure' : check.success ? 'win' : check.role === 'bench' ? 'bench' : 'out');
      }
      if (luck) {
        const def = cfg.schools.poorLuck.find((l) => l.id === luck.luck);
        if (!has(text, def.label)) err(tag + ' 貧乏校の年の結果「' + def.label + '」が出ていない');
        count(stat.luck, luck.luck);
      }
      if (zone) {
        if (!has(text, ui.eventText(zone))) err(tag + ' ドパゾーンの文が出ていない');
        count(stat.zone, zone.status);
      }
    } else if (screen === 'create') {
      // 天才型の帯は天才型のときだけ（M14：天才型でない選手にも抽選の演出がある）
      const genius = !!ctx.state.player.genius;
      if (has(text, '天才型の選手が生まれた') !== genius || has(text, '特別な素質を持って生まれた') !== genius) err(tag + ' 天才型の帯が結果と合わない（天才型 ' + genius + '）');
      if (!$$('.stat', section).length || !$('.reveal__overall', section) || !$$('.stat__value', section).every(isVisible)) err(tag + ' 能力が出ていない');
      if (ctx.state.player.abilities.length && !$$('.chips .chip', section).some(isVisible)) err(tag + ' 特殊能力が出ていない');
    } else if (info && info.moments) {
      /* まとめ */
    }
    // 演出なしで描いた見た目と同じ
    const endHtml = section.outerHTML;
    const keepFx = ui.game;
    return endHtml;
  }

  // 期待する光・振動・音（イベントから決める。画面のコードを見ない）
  function expectedFx(screen, ctx) {
    const ev = (t) => ui.findEvent(ctx.events, t);
    if (screen === 'create') return ctx.state.player && ctx.state.player.genius ? 'genius' : null;
    if (screen === 'tournament') { const t = ev('tournament'); return t.tier === TOP ? 'champion' : t.upset ? 'homeRun' : null; }
    // M15（T-1505）：部費ガチャの大当たり年と、レギュラー入りガチャでレギュラーを取った年（確定の学校の1年目の札は除く）が山場
    if (screen === 'regular') { const l = ev('poorLuck'); const c = ev('regularCheck'); return (l && l.luck === 'jackpot') || (c && !c.guaranteed && c.success) ? 'homeRun' : null; }
    if (screen === 'draft') { const d = ev('draft'); if (!d || !d.drafted) return null; return d.rank === 1 ? 'grandSlam' : 'homeRun'; }
    return null;
  }
  function checkEffects(tag, screen, ctx, how, wantCount) {
    const want = expectedFx(screen, ctx);
    const flashes = names('flash');
    const vibs = names('vibrate');
    if (want === 'genius') {
      if (flashes.join() !== 'homeRun' || vibs.join() !== 'grandSlam') err(tag + '（' + how + '）天才型の光・振動 ' + flashes + ' / ' + vibs);
    } else if (want) {
      if (flashes.filter((x) => x === want).length !== wantCount) err(tag + '（' + how + '）光 ' + want + ' が ' + flashes.filter((x) => x === want).length + '回（期待 ' + wantCount + '）: ' + flashes);
      if (vibs.filter((x) => x === want).length !== wantCount) err(tag + '（' + how + '）振動 ' + want + ' が ' + vibs.filter((x) => x === want).length + '回: ' + vibs);
      if (spy && !reduced && wantCount) {
        const pat = JSON.stringify(ui.fx.BIG[want].vib);
        if (spy.vib.filter((p) => JSON.stringify(p) === pat).length !== wantCount) err(tag + '（' + how + '）本物の振動の型 ' + JSON.stringify(spy.vib) + '（期待 ' + pat + '）');
      }
      if (spy && reduced && spy.vib.length) err(tag + ' 動きを減らす設定なのに振動した');
    } else if (flashes.length || vibs.length) {
      err(tag + '（' + how + '）光・振動が出ない場面で出た: ' + flashes + ' / ' + vibs);
    }
    // 音：光のある場面の効果音が実際に鳴る（作りものの AudioContext が部品を作る）。動きを減らす設定でも音は鳴る
    if (want && wantCount) {
      const snd = names('sound').map((a) => a.split(',')[0]);
      const wantSound = want === 'genius' ? 'grandSlam' : want;
      if (!snd.includes(wantSound)) err(tag + '（' + how + '）効果音 ' + wantSound + ' が鳴らない: ' + snd);
      if (spy && spy.ac && !(spy.osc > (spy.osc0 || 0))) err(tag + '（' + how + '）効果音を鳴らしたのに AudioContext の部品が作られない');
    }
    if (want && want !== 'genius' && wantCount) count(stat.effects, screen + ':' + want + ':' + how);
  }

  // ---- 1つの演出画面に、いくつかの操作を試す ----
  // variant: 'tap'（主ボタンのタップ）・'body'（本文のタップ）・'timed'（実時間）・'leave'（離れる）・'api'（ui.beats.skip）
  async function exercise(tag, screen, variant) {
    resetLog();
    const info = checkStart(tag, screen);
    const section = info.section;
    const ctx = ui.currentContext();
    const game = ui.game;
    const t0 = performance.now();
    count(stat.shown, screen + (screen === 'draft' && !ui.findEvent(ctx.events, 'draft') ? ':summary' : screen === 'school' ? ':summary' : ''));
    count(stat.variants, variant);
    if (variant === 'tap' || variant === 'body') {
      const target = variant === 'tap' ? $('[data-primary]', section) : $('.body, .scroll', section) || section;
      target.click();
      if (ui.game !== game || ui.currentScreen() !== screen) err(tag + ' 演出中のタップで次へ進んだ（' + variant + '）');
      await sleep(40); // 動きを減らす設定の transition（1ms）が終わるのを待つ
      const html = checkEnd(tag, screen, info, 'タップ');
      checkEffects(tag, screen, ctx, 'タップ', 1);
      // 演出なしで描いた見た目と同じ（描き直して、すぐ早送り）
      const keepLog = log.length;
      ui.show(screen, ctx);
      ui.beats.skip();
      const html2 = $('.screen[data-beats]', app()).outerHTML;
      if (html2 !== html) err(tag + ' タップの早送りの見た目が、描き直して早送りした見た目と違う');
      // 描き直し・早送りで、光・振動を出さない（skip は出さない）
      if (log.length !== keepLog) {
        const extra = log.slice(keepLog).filter((e) => e.k !== 'sound');
        if (extra.length) err(tag + ' ui.beats.skip() で光・振動が出た: ' + extra.map((e) => e.k + ':' + e.a));
      }
    } else if (variant === 'api') {
      if (!ui.beats.skip()) err(tag + ' ui.beats.skip() が演出を見つけない');
      await sleep(40);
      checkEnd(tag, screen, info, 'skip');
      if (log.filter((e) => e.k !== 'sound').length) err(tag + ' ui.beats.skip() で光・振動が出た: ' + log.map((e) => e.k + ':' + e.a));
    } else if (variant === 'leave') {
      await sleep(40);
      ui.show('title');
      if (ui.beats.running() || ui.screenBusy || ui.beats.skip()) err(tag + ' 画面を離れても演出・ui.screenBusy が残る');
      resetLog();
      const wait = Math.min(7000, 6000 * scale + 300);
      await sleep(wait);
      if (log.length) err(tag + ' 画面を離れたあとに光・振動・音が出た: ' + log.map((e) => e.k + ':' + e.a).join(' '));
      if (spy && spy.vib.length) err(tag + ' 画面を離れたあとに振動した');
      count(stat.variants, 'leave-waited');
      // 戻して早送りで続ける
      ui.game = game;
      ui.show(screen, ctx);
      ui.beats.skip();
    } else if (variant === 'timed') {
      const beats = [];
      const ks = [];
      const rungs = [];
      const mo = new MutationObserver((recs) => {
        const now = performance.now() - t0;
        recs.forEach((r) => {
          if (r.attributeName === 'data-fx-beat' && r.target === section) beats.push([section.getAttribute('data-fx-beat'), now]);
          if (r.attributeName === 'data-k') ks.push([r.target.getAttribute('data-k'), now]);
        });
      });
      mo.observe(section, { attributes: true, attributeFilter: ['data-fx-beat', 'data-k'], subtree: true });
      // 途中でタップが通らない・早送りにならないことは tap で確かめた。ここは最後まで待つ
      const busy = ui.screenBusy;
      let doneAt = null;
      busy.then(() => { doneAt = performance.now() - t0; });
      await busy;
      await sleep(50);
      mo.disconnect();
      if (doneAt === null) return err(tag + ' ui.screenBusy が解けない');
      if (ui.beats.running() || ui.screenBusy) err(tag + ' 終わったのに running / ui.screenBusy が残る');
      // 拍の順序と時刻が増える
      for (let i = 1; i < beats.length; i++) if (beats[i][1] < beats[i - 1][1]) err(tag + ' 拍の時刻が戻る');
      const dur = Math.round(doneAt);
      const bucket = screen + (screen === 'draft' ? (ui.findEvent(ctx.events, 'draft') ? ':' + (ui.findEvent(ctx.events, 'draft').drafted ? 'pick' + ui.findEvent(ctx.events, 'draft').rank : 'miss') : ':summary') : '');
      const tb = stat.timed[bucket] || (stat.timed[bucket] = []);
      tb.push(dur);
      if (screen === 'tournament') {
        const t = ui.findEvent(ctx.events, 'tournament');
        const seq = ks.map((x) => Number(x[0]));
        const climb = t.choked ? t.naturalTier : t.tier;
        // リールの段は 0（始まり）、2、3、…（段 i は i + 1）と上がり、本番に弱いなら本来の段のあと結果の段へ落ちる
        const want = [];
        for (let i = 1; i <= climb; i++) want.push(i + 1);
        if (t.choked) want.push(t.tier + 1);
        const got = seq.filter((v, i) => i === 0 || v !== seq[i - 1]);
        const wantFull = [0].concat(want);
        const gotFull = got[0] === 0 ? got : [0].concat(got);
        if (JSON.stringify(gotFull.filter((v, i, a) => i === 0 || v !== a[i - 1])) !== JSON.stringify(wantFull.filter((v, i, a) => i === 0 || v !== a[i - 1]))) err(tag + ' リールの段の順 ' + JSON.stringify(gotFull) + '（期待 ' + JSON.stringify(wantFull) + '、tier ' + t.tier + (t.choked ? ' 本番に弱い 本来 ' + t.naturalTier : '') + '）');
        if (t.choked) {
          const lastUp = ks.map((x) => Number(x[0])).lastIndexOf(t.naturalTier + 1);
          if (lastUp < 0 || ks[lastUp][1] >= ks[ks.length - 1][1]) err(tag + ' 本来の段まで上がってから落ちていない');
        }
        count(stat.variants, 'timed-tour-' + (t.choked ? 'choke' : t.tier === TOP ? 'champ' : 'plain'));
      }
      if (screen === 'draft' && ui.findEvent(ctx.events, 'draft')) {
        const d = ui.findEvent(ctx.events, 'draft');
        const k = ks.map((x) => Number(x[0]));
        const labels = $$('.breel__item', $('.dr__reel', section)).map((n) => n.textContent);
        const wantK = d.drafted ? labels.indexOf(Dopa.view.draftRankLabel(d.rank) + '指名') : labels.length - 1;
        const upTo = k.filter((v, i) => i === 0 || v !== k[i - 1]);
        if (upTo.some((v, i) => i && v < upTo[i - 1])) err(tag + ' 順位のリールが戻る ' + upTo);
        if ((upTo[upTo.length - 1] || 0) !== wantK && !(wantK === 0 && !upTo.length)) err(tag + ' 順位のリールの最後の段 ' + upTo[upTo.length - 1] + '（結果は ' + wantK + '）');
        if (upTo.length && upTo[0] !== 0 && upTo[0] !== 1) err(tag + ' 順位のリールが途中から始まる ' + upTo);
      }
      checkEffects(tag, screen, ctx, '実時間', 1);
      checkEnd(tag, screen, info, '実時間');
    }
    // 次へ（本物のボタン）。2回目のタップで進む
    const before = ui.game;
    const section2 = $('.screen[data-beats]', app());
    if (section2) {
      ui.beats.skip();
      const btn2 = $('[data-primary]', section2);
      if (!btn2 || btn2.textContent.replace(/\s+/g, '') === '早送り') err(tag + ' 2回目のタップの前に主ボタンが「早送り」のまま');
    }
  }

  // ---- 1プレイを最後まで ----
  const SCHOOL_PLANS = [null, 'elite', 'poor', 'rising', 'normal'];
  const MODES = ['normal', 'easy', 'veryEasy'];
  let variantCursor = 0;
  const VARIANTS = ['tap', 'body', 'timed', 'tap', 'api', 'leave', 'tap', 'body'];
  const nextVariant = (screen, spec) => {
    // 実時間・離れるは重いので、種類ごとに上限を決める
    for (let i = 0; i < VARIANTS.length; i++) {
      const v = VARIANTS[variantCursor++ % VARIANTS.length];
      if (v === 'timed' && (stat.variants.timed || 0) >= spec.timed) continue;
      if (v === 'leave' && (stat.variants.leave || 0) >= spec.leave) continue;
      return v;
    }
    return 'tap';
  };

  async function playGame(g, spec) {
    const plan = SCHOOL_PLANS[g % SCHOOL_PLANS.length];
    const mode = MODES[g % MODES.length];
    ui.params = Object.assign({}, ui.params, { seed: 31000 + g * 17 });
    ui.startNewGame(31000 + g * 17);
    stat.games++;
    let clicks = 0;
    let beatScreens = 0;
    while (ui.currentScreen() !== 'result' && clicks < 600) {
      const screen = ui.currentScreen();
      const st = ui.game.state;
      const section = $('.screen[data-beats]', app());
      const tag = 'g' + g + ' ' + screen + '#' + clicks;
      if (section) {
        beatScreens++;
        // 重い variant は種類ごとに上限、timed は大会・ドラフトを優先
        let v = nextVariant(screen, spec);
        if (v === 'timed' && screen === 'tournament' && (stat.variants['timed-tour-champ'] || 0) < 2 && ui.findEvent(ui.currentContext().events, 'tournament').tier !== TOP && (stat.variants.timed || 0) > 4) v = 'tap';
        await exercise(tag, screen, v);
        // 続ける
        const notStop = $('[data-primary]', $('.screen', app()));
        if (!notStop) return err(tag + ' 主ボタンがない');
        ui.beats.skip();
        const cur = ui.currentScreen();
        const sameScreen = $('.screen[data-beats]', app());
        if (sameScreen) ui.beats.skip();
        if (ui.choiceGuard) ui.choiceGuard.release(); // ドラフトの選択（D-059）の受け付け待ち（400ms）を待たない
        $('[data-primary]', app()).click();
        clicks++;
        continue;
      }
      if (ui.screenBusy && screen !== 'play') err(tag + ' 演出のない画面に ui.screenBusy が残る');
      if (screen === 'mode') { if (!ui.act({ type: 'chooseMode', mode })) return err(tag + ' モードを選べない'); clicks++; continue; }
      if (screen === 'create' && st.phase === 'create') {
        const input = $('#create-name');
        input.value = 'ev' + g;
        input.dispatchEvent(new Event('input'));
        const pos = $$('[data-position]', app());
        if (pos.length) pos[g % pos.length].click();
      } else if (screen === 'teammates') {
        $('[data-player]', app()) && $('[data-player]', app()).click();
      } else if (screen === 'school') {
        const offers = $$('[data-offer]', app());
        const pick = (plan && offers.find((n) => n.getAttribute('data-type') === plan)) || offers[g % offers.length];
        if (pick) pick.click();
        // U8：立場の確率が低い進学先は決めるボタンが2回押し。2回押しの間（0.3秒）を待たずに進める
        if (pick && ui.schoolConfirm) ui.schoolConfirm.release();
      }
      if (screen === 'play') {
        if (ui.playFx && ui.playFx.skip) ui.playFx.skip();
        const spin = $('.play__spin[data-action="spin"]', app());
        if (spin) { spin.click(); clicks++; if (ui.playFx && ui.playFx.skip) ui.playFx.skip(); continue; }
      }
      const prim = $('[data-primary]', app());
      if (!prim || prim.disabled) return err(tag + ' 主ボタンが押せない');
      prim.click();
      clicks++;
      const notice = $('.notice', app());
      if (notice) return err(tag + ' エラー表示 ' + notice.textContent);
    }
    if (ui.currentScreen() !== 'result') err('g' + g + ' 結果カードまで進めない');
    return beatScreens;
  }

  // ---- 天才型：モードを超接待にして多数の選手を作り、天才型の出るものを検査する ----
  async function geniusSweep(want, maxSeeds) {
    for (let s = 1; s <= maxSeeds && stat.genius < want; s++) {
      ui.params = Object.assign({}, ui.params, { seed: 5000 + s });
      ui.startNewGame(5000 + s);
      if (!ui.act({ type: 'chooseMode', mode: 'veryEasy' })) return err('モードを選べない');
      const input = $('#create-name');
      if (!input) return err('選手作成の画面が出ない s=' + s);
      input.value = 'gn';
      input.dispatchEvent(new Event('input'));
      const pos = $$('[data-position]', app());
      pos[s % pos.length].click();
      const prim = $('[data-primary]', app());
      prim.click();
      if (ui.currentScreen() !== 'create') return err('選手作成のあと create でない: ' + ui.currentScreen());
      const section = $('.screen[data-beats]', app());
      const p = ui.game.state.player;
      if (!p || !p.genius) {
        stat.nonGenius++;
        // M14（X3）：天才型でなくても抽選の演出（リール）がある。天才型の帯だけが出ない
        if (!section) err('s' + s + ' 天才型でなくても抽選の演出があるはず');
        if (!ui.screenBusy) err('s' + s + ' 抽選の演出中に ui.screenBusy がない');
        if ($('.reveal__banner', section) && isVisible($('.reveal__banner', section))) err('s' + s + ' 天才型でないのに帯が見える');
        // 天才型でない見た目の署名（天才型の始まりと同じであるべき）
        const sec = $('.screen', app());
        if (stat.nonGenius <= 3) {
          sigNote('create|veryEasy|app|plain', sigOf(app()) + '/' + sigOf(app(), '::before') + '/' + sigOf(sec), 's' + s);
          sigNote('create|veryEasy|card|plain', sigOf($('.reveal', sec)) + sigOf($('.reveal__name', sec)), 's' + s);
        }
        if (section && stat.nonGenius <= 4) await exercise('plain#' + s, 'create', ['tap', 'timed', 'api', 'body'][stat.nonGenius % 4]);
        continue;
      }
      stat.genius++;
      const variant = ['tap', 'timed', 'body', 'leave', 'timed', 'api'][stat.genius % 6];
      const tag = 'genius#' + s;
      if (!section) { err(tag + ' 天才型なのに演出がない'); continue; }
      await exercise(tag, 'create', variant);
      ui.beats.skip();
    }
  }

  // ---- 見本のページ（?screen=X&preset=名前）：ゲームの流れに出にくい場面（全国優勝・本番に弱い・指名など）を、その見本で全部の操作で試す ----
  async function presetRun(screen, preset) {
    const variants = ['timed', 'tap', 'body', 'api', 'leave', 'timed', 'tap'];
    for (let i = 0; i < variants.length; i++) {
      ui.show(screen, ui.context());
      if (!$('.screen[data-beats]', app())) { err('見本 ' + screen + ':' + preset + ' に演出がない'); return; }
      await exercise('見本 ' + screen + ':' + preset + ' ' + variants[i], screen, variants[i]);
      ui.beats.skip();
    }
    out.push('見本 ' + screen + ':' + preset + ' 操作 ' + JSON.stringify(stat.variants) + ' 大会 ' + JSON.stringify(stat.tierResult) + ' ドラフト ' + JSON.stringify(stat.draftResult) + ' 選択の画面 ' + JSON.stringify(stat.choices) + ' レギュラー ' + JSON.stringify(stat.regularResult) + ' 貧乏校 ' + JSON.stringify(stat.luck) + ' 光・振動 ' + JSON.stringify(stat.effects) + ' 実時間 ' + JSON.stringify(stat.timed));
  }

  try {
    const q = new URLSearchParams(location.search);
    if (q.get('preset')) {
      await presetRun(q.get('screen'), q.get('preset'));
      return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
    }
    const spec = { timed: reduced ? 12 : 8, leave: 3 };
    const N = reduced ? 30 : 18;
    // 天才型
    await geniusSweep(reduced ? 8 : 6, 300);
    // 通しプレイ
    let totalBeats = 0;
    for (let g = 0; g < N; g++) totalBeats += (await playGame(g, spec)) || 0;
    out.push('天才型 ' + stat.genius + '人（天才型でない ' + stat.nonGenius + '人も抽選の演出あり）、通しプレイ ' + stat.games + '回・演出のあった画面 ' + totalBeats + '回');
    out.push('画面 ' + JSON.stringify(stat.shown));
    out.push('操作 ' + JSON.stringify(stat.variants));
    out.push('大会の段階別（段階:形:最上段か） ' + JSON.stringify(stat.tierByStage));
    out.push('大会の結果（段 c=本番に弱い u=下剋上） ' + JSON.stringify(stat.tierResult) + '、ドラフト ' + JSON.stringify(stat.draftResult) + '、ドラフトの選択の画面 ' + JSON.stringify(stat.choices) + '、レギュラー ' + JSON.stringify(stat.regularResult) + '、貧乏校の年 ' + JSON.stringify(stat.luck) + '、ドパゾーン ' + JSON.stringify(stat.zone));
    out.push('光・振動の確認 ' + JSON.stringify(stat.effects));
    const tt = Object.keys(stat.timed).sort().map((k) => k + ' ' + Math.min.apply(null, stat.timed[k]) + '〜' + Math.max.apply(null, stat.timed[k]) + 'ms（' + stat.timed[k].length + '回）');
    out.push('実時間（ミリ秒。' + (reduced ? '動きを減らす設定' : '通常') + '） ' + tt.join(' / '));
    // 署名：結果によらず同じ見た目か
    Object.keys(stat.sigs).sort().forEach((k) => {
      const m = stat.sigs[k];
      if (m.size > 1) { const ks = Array.from(m.keys()); const A = ks[0].split(/[~]/); const B = ks[1].split(/[~]/); const d = []; A.forEach((x, i) => { if (x !== B[i]) d.push(i + ': ' + x.slice(0, 60) + ' => ' + String(B[i]).slice(0, 60)); }); err('始まりの見た目が結果で違う: ' + k + ' が ' + m.size + ' 通り（' + Array.from(m.values()).slice(0, 4).join(' / ') + '）差 ' + d.slice(0, 4).join(' ; ')); }
    });
    // 天才型の始まりの見た目は、天才型でない選手の見た目と同じ（背景・枠・名前の色）
    const gA = stat.sigs['create|veryEasy|app'];
    const nA = stat.sigs['create|veryEasy|app|plain'];
    if (gA && nA && gA.size && nA.size && Array.from(gA.keys())[0] !== Array.from(nA.keys())[0]) err('天才型の始まりの背景が、天才型でない選手の背景と違う（結果を先に見せる）');
    const gC = stat.sigs['create|veryEasy|card'];
    const nC = stat.sigs['create|veryEasy|card|plain'];
    if (gC && nC && gC.size && nC.size && Array.from(gC.keys())[0] !== Array.from(nC.keys())[0]) err('天才型の始まりの枠・名前の色が、天才型でない選手と違う（結果を先に見せる）');
    out.push('署名の種類 ' + Object.keys(stat.sigs).sort().map((k) => k + '=' + stat.sigs[k].size).join(' '));
  } catch (e) {
    err('例外 ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join('|'));
  } finally {
    unwraps.forEach((f) => f());
  }
  return { ok: bad.length === 0, text: out.join('\n') + (bad.length ? '\nNG(' + bad.length + '): ' + bad.join(' / ') : '') };
})()
