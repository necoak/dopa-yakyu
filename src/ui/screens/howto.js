// 遊び方（T-205。本文の仕上げは T-404）。企画書に沿って、遊びの流れを短く説明する。
// 数値の細部は書かない（確率や倍率は調整で変わるため。D-045）。書く数（役の数、チームメイトの人数、ゾーンの最長年数、
// 新設の公式戦の学年など）は Dopa.config から読む。役・モード・進学先の種類・段・成長型の名前も Dopa.config の名前を使う。
// 実在の名称は使わない。長いので .scroll の中だけが動く（data-allow-scroll）。
(function () {
  'use strict';
  var Dopa = globalThis.Dopa;
  var ui = Dopa.ui;
  var el = ui.el;

  function cfg() {
    return Dopa.config;
  }

  function p(text) {
    return el('p', { class: 'howto__text', text: text });
  }

  function section(icon, title, children) {
    return el('section', { class: 'card howto__item' }, [
      el('h3', { class: 'howto__title' }, [ui.icon(icon), el('span', { text: title })]),
    ].concat(children));
  }

  // 役の一覧（下ほど大きく伸びる）。絵柄はプレイ画面と同じもの。格の名前と伸び（config の min〜max）
  function gainRange(o) {
    return o.min === o.max ? '+' + o.min : '+' + o.min + '〜' + o.max;
  }

  function outcomeList() {
    var list = cfg().slot.outcomes;
    return el(
      'ul',
      { class: 'howto__roles' },
      list.map(function (o) {
        return el('li', { class: 'howto__role', 'data-outcome': o.id }, [
          ui.outcomeSvg ? ui.outcomeSvg(o.id, 'howto__role-icon') : null,
          el('span', { class: 'howto__role-label', 'data-nowrap': true, text: o.label }),
          el('span', { class: 'howto__role-gain', 'data-nowrap': true, text: gainRange(o) }),
        ]);
      }),
    );
  }

  // 役の格の名前と、その伸びの下限（「大以上（+4以上）」の形。D-062・D-064）
  function gradeFrom(id) {
    var o = cfg().slot.outcomes.filter(function (x) { return x.id === id; })[0];
    return o ? o.label + '以上（+' + o.min + '以上）' : String(id);
  }

  // 「今年の成績」の例：能力名と、ある役の高校の年の成績（「パワーの超特大なら「ホームラン20本！！」」の形）。
  // M10（T-1004）：数は段階ごとの物差しなので、例は高校（'high'）の物差しで出し、段階で変わることを1行添える。
  // M11（V4、T-1109）：能力ランクのずらしがかからない（reel.before を渡さない）素の段の成績を例にする
  function reelExample(stat, id) {
    var line = Dopa.view.reelLine({ stat: stat, outcome: id, gain: 0, after: 0 }, null, null, 'high');
    return ui.statLabel(stat) + 'の' + Dopa.view.outcomeLabel(id) + 'なら「' + line.metric + line.value + line.mark + '」';
  }

  // V4（M11）：ランクでずらす向きの説明。しきい値（config.slot.reelStats.rankShift）のランクを Dopa.view.rank から引く
  function rankShiftWords() {
    var S = cfg().slot.reelStats.rankShift;
    return '同じ役でも、成績はその年の能力で変わります。スピンの前の能力が' + Dopa.view.rank(S.upFrom) + 'ランク以上なら1段上、' +
      Dopa.view.rank(S.downTo) + 'ランク以下なら1段下の成績になります（伸びの量と「！」は役のままです）。';
  }

  // V5・V6（M11）：球速の段階ごとの式と、試合に出ない年・ベンチ入りの年の成績の出し方
  function velocityWords() {
    var stages = ['elementary', 'junior', 'high'].map(ui.stageLabel).join('・');
    return '球速だけは、伸びたあとの球速（km/h）をそのまま出します。同じ数値でも' + stages + 'で表示の式が違うので、段階が上がると球速も上がります。';
  }

  function practiceWords() {
    var P = cfg().slot.reelStats.practiceMetric;
    return '公式戦に出られない年と' + roleName('out') + 'の年は、試合の成績の代わりに「' + P + ' ＜役の名前＞」が出ます。' +
      roleName('bench') + 'の年は、数を数える成績が半分になります（打率などの率と球速はそのままです）。';
  }

  // 大会の段の名前を、同じ名前の並びを持つ段階ごとにまとめる（トーナメントとリーグ戦。M7、D-063）。
  // 戻り値 [{ format, stages: [段階の名前], low: いちばん下の段, top: いちばん上の段 }]
  function tierGroups() {
    var T = cfg().tournament;
    var top = T.tiers.length - 1;
    var groups = [];
    Object.keys(T.names).forEach(function (stage) {
      var labels = T.tiers.map(function (x, i) { return ui.tierLabel(i, stage); }).join('|');
      var format = Dopa.view.tournamentFormat(stage);
      var g = groups.filter(function (x) { return x.key === labels; })[0];
      if (!g) {
        g = { key: labels, format: format, stages: [], low: ui.tierLabel(0, stage), top: ui.tierLabel(top, stage) };
        groups.push(g);
      }
      g.stages.push(ui.stageLabel(stage));
    });
    return groups;
  }

  var FORMAT_WORDS = { cup: 'トーナメント', league: 'リーグ戦' };

  function tierList() {
    return el(
      'ul',
      { class: 'howto__tiers' },
      tierGroups().map(function (g) {
        return el('li', { class: 'howto__tier howto__tier--' + g.format, 'data-format': g.format }, [
          el('span', { class: 'howto__tier-head', text: g.stages.join('・') + '（' + FORMAT_WORDS[g.format] + '）' }),
          el('span', { class: 'howto__tier-range', text: '「' + g.low + '」〜「' + g.top + '」' }),
        ]);
      }),
    );
  }

  // リーグ戦の大会の名前の例（前半と後半のリーグ）
  function leagueExample() {
    var N = cfg().tournament.names;
    var keys = Object.keys(N).filter(function (k) { return N[k].format === 'league'; });
    return keys.length ? N[keys[0]].local + '・' + N[keys[0]].national : '';
  }

  // 部費ガチャの段の名前（config の並び。M15 の Y4）
  function luckWords() {
    return cfg().schools.poorLuck.map(function (l) { return l.label.replace(/の?年$/, ''); }).join('・');
  }

  // 進学先の4種類（呼び名は config、ひとことは企画書「種類ごとの違い」）
  var SCHOOL_WORDS = {
    public: function () { return '安全な受け皿。レギュラーを取りやすい'; },
    elite: function () { return 'レギュラーは厳しいが、取れれば最高の環境。ベンチ外のままだとほとんど伸びない'; },
    rising: function (t) {
      return '1年目からレギュラーで、練習でよく伸びる。ただし公式戦は' + t.tournamentFromYear + '年目から（大会とスカウトの機会が少ない）';
    },
    poor: function () { return '1年目からレギュラー。練習の伸びは毎年の春の「部費ガチャ」（' + luckWords() + 'の' + cfg().schools.poorLuck.length + '段階）しだい。大会で勝てば下剋上でボーナス倍'; },
  };
  var SCHOOL_ICON = { public: 'school', elite: 'crown', rising: 'sprout', poor: 'dice' };

  function schoolList() {
    var types = cfg().schools.types;
    return el(
      'ul',
      { class: 'howto__schools' },
      Object.keys(SCHOOL_WORDS).filter(function (k) { return types[k]; }).map(function (k) {
        return el('li', { class: 'howto__school howto__school--' + k }, [
          ui.icon(SCHOOL_ICON[k]),
          el('span', { class: 'howto__school-body' }, [
            el('span', { class: 'howto__school-name', 'data-nowrap': true, text: types[k].label }),
            el('span', { class: 'howto__school-text', text: SCHOOL_WORDS[k](types[k]) }),
          ]),
        ]);
      }),
    );
  }

  // 指名順位の最後（config.draft.rankTiers の一番下の順位。D-055）
  function lastRank() {
    var max = 0;
    cfg().draft.rankTiers.forEach(function (t) { if (t.rank > max) max = t.rank; });
    return max;
  }

  function labels(obj) {
    return Object.keys(obj).map(function (k) { return obj[k].label; }).join('・');
  }

  // 立場の名前（Dopa.view.roleLabel。M9、D-074）
  function roleName(id) {
    return Dopa.view.roleLabel(id);
  }

  function roleWords() {
    return Object.keys(cfg().schools.roles).map(roleName).join('・');
  }

  // 段階の年数と、最初のドラフトの学年（config.timeline.stages の spins と draftYears。M9、D-075）
  function stageYears(stage) {
    var s = cfg().timeline.stages[stage];
    return s ? s.spins : '';
  }

  function firstDraftYear(stage) {
    var s = cfg().timeline.stages[stage];
    return s && s.draftYears && s.draftYears.length ? s.draftYears[0] : '';
  }

  // モード（M14 の X4：当たりやすく指名されやすい代わりに1回の伸びが少ない。超接待でも必ず指名されるわけではない〔M9 の U11〕）
  function modeWords() {
    var m = cfg().modes;
    return m.normal.label + 'がいちばん手ごたえがあり、いちばん強い選手が育ちます。' + m.easy.label + '・' + m.veryEasy.label + 'は当たりやすく指名されやすい代わりに、1回の伸びが少なくなります（' +
      m.veryEasy.label + 'でも必ず指名されるわけではありません）。また、';
  }


  // 伸びの倍率（M9 の U4）。かける順の名前は config の内訳の名前（slot.breakdownLabels）。数値の細部は書かない
  function multWords() {
    var L = cfg().slot.breakdownLabels;
    var parts = [L.school, L.growthType, L.mode.replace(/（\{mode\}）/, ''), L.teammates.replace(/ ?\{bonus\}/, '')];
    return '止まった役の伸びに、その年の「伸び×」の倍率がかかります。倍率は「' + parts.join('」×「') + '」をかけ合わせたものです。' +
      'プレイ画面の「伸び×」を押すと、その年の内訳が見られます（成長型は判明するまで「？」）。';
  }

  // 半減・上限の札と、限界突破（M14 の X5）。モード・上限・ランクの名前と数は config から読む
  function capWords() {
    var C = cfg();
    var B = C.breakthrough;
    var modes = B.modes.map(function (k) { return C.modes[k].label; }).join('・');
    return '能力が' + C.slot.highStatThreshold + '以上になると伸びが半分になり（「半減」の札）、' + C.modes.normal.statCap + 'で止まります（「上限」の札）。札の付いたリールを押すと意味が出ます。' +
      modes + 'モードだけ、' + C.modes.normal.statCap + 'に届いた能力がレギュラーとして大会の上位を取ると「' + B.label + '」して' + B.cap + 'まで伸び、' +
      C.modes.normal.statCap + 'を超えると' + C.stats.ranks[0].rank + 'になります。';
  }

  // 特殊能力の一覧（M9 の U5）：名前と効果（Dopa.view.abilityDescription）。〇〇の才はまとめて1行
  function abilityList() {
    var A = cfg().abilities;
    var talentKeys = Object.keys(A.talent.names);
    var rows = [];
    if (talentKeys.length) {
      var first = 'talent:' + talentKeys[0];
      var text = Dopa.view.abilityDescription(first).split(ui.statLabel(talentKeys[0])).join('その能力');
      rows.push({ kind: 'talent', name: '〇〇の才（' + talentKeys.length + '種）', text: text, id: 'talent' });
    }
    ['rare', 'minus'].forEach(function (kind) {
      Object.keys(A[kind]).forEach(function (id) {
        rows.push({ kind: kind, name: Dopa.view.abilityLabel(id), text: Dopa.view.abilityDescription(id), id: id });
      });
    });
    return el(
      'ul',
      { class: 'howto__abilities' },
      rows.map(function (r) {
        return el('li', { class: 'howto__ability', 'data-ability-row': r.id }, [
          el('span', { class: 'chip chip--' + r.kind, 'data-nowrap': true, text: r.name }),
          el('span', { class: 'howto__ability-text', text: r.text }),
        ]);
      }),
    );
  }

  // 小学の大会の学年（config.timeline.stages.elementary.tournamentYears。M9 の U11）。
  // M15 の Y2：大会が毎年あるなら「レギュラーなら小1から毎年」。ベンチ入りが出られる学年は
  // schools.types.kids.benchTournamentFromYear（学年の決まりは config から読む）
  function grade(y) {
    return Dopa.view.gradeLabel('elementary', y);
  }
  function kidsBenchFrom() {
    var v = (cfg().schools.types.kids || {}).benchTournamentFromYear;
    return typeof v === 'number' ? v : null;
  }
  function elementaryTournamentWords() {
    var years = cfg().timeline.stages.elementary.tournamentYears || [];
    if (years.length < 2) return '小学の大会は' + years.map(grade).join('・') + 'だけです。';
    var from = kidsBenchFrom();
    var last = years[years.length - 1];
    return '小学の大会は、レギュラーなら' + grade(years[0]) + 'から毎年出ます' +
      (from !== null && from > years[0] ? '（' + roleName('bench') + 'で出られるのは' + grade(from) + (from >= last ? 'だけ' : 'から') + '）' : '') + '。';
  }
  ui.elementaryTournamentWords = elementaryTournamentWords;

  ui.registerScreen('howto', {
    render: function (root) {
      var tiers = cfg().tournament.tiers;
      var items = [
        section('play', '1タップで1年', [
          p('小1から始まり、1年に1回スロットを回します。画面のいちばん下の「スピン」のボタンを押した瞬間に回ります。能力1つにつきリールが1本回り、止まった役の分だけその能力が伸びます。'),
          p('高校・大学・社会人のどこかのドラフトで指名されて入団すればクリアです。'),
          p('「スピン」を押し続けると早送りになり、そのまま次の年も続けて回ります。年の初めのガチャ・大会・進学先選び・ドラフトなどの節目で止まり、指を離しても止まります。'),
          p('演出の途中で画面を長押しすると早送りできます。年の初めのガチャや大会などの演出は、タップでも早送りできます。'),
        ]),
        section('sprout', '選手を作る', [
          p('決めるのは名前とポジションだけ。初期能力と成長型（' + labels(cfg().growthTypes) + '）は抽選で、成長型は中学を終えたときに分かります。まれに「天才型」が生まれます。'),
          p('抽選の結果は「引き直す」で何回でも引き直せます。「演出なし」をオンにすると、リールを回さずに結果をすぐ出します。リールが回っている間は、タップで最後まで飛ばせます。'),
          p('名前に迷ったら「おまかせ」で架空の名前が入ります（あとで書き直せます）。'),
          p('2回目からはタイトルの「前回と同じ設定で」で、前回のモード・名前・ポジション・チームメイトのまま始められます（抽選は毎回やり直し）。'),
        ]),
        section('spark', '役とドパゾーン', [
          p('役は伸びの大きさで' + cfg().slot.outcomes.length + '種類の格があり、後ろの格ほど大きく伸びます。' + gradeFrom(cfg().slot.homeRunOrBetterFrom) + 'が出ると、その能力の「〇〇の才」が手に入ることがあります。'),
          outcomeList(),
          p('止まったリールには、その能力の「今年の成績」が出ます（' + ui.stageLabel('high') + 'の年に' + reelExample('power', cfg().slot.homeRunOrBetterFrom) + '）。数の大きさは' + ['elementary', 'junior', 'high'].map(ui.stageLabel).join('・') + 'などの段階によって変わります。格が上がるほど成績が良くなり、' + gradeFrom(cfg().slot.doubleOrBetterFrom) + 'には「！」、' + Dopa.view.outcomeLabel(cfg().slot.homeRunOrBetterFrom) + '以上には「！！」が付きます。'),
          p(rankShiftWords()),
          p(velocityWords()),
          p(practiceWords()),
          p('ときどき「ドパゾーン」に入ります。ゾーン中は大きな役が出やすく、必ず1つ以上の能力が' + gradeFrom(cfg().slot.tripleOrBetterFrom) + 'で伸びます。背景の色と音が変わります。最長' + cfg().zone.maxYears + '年続きます。'),
        ]),
        section('up', '伸びの倍率', [p(multWords()), p(capWords())]),
        section('school', '進学先は4種類', [
          p('中学・高校・大学・社会人に進むとき、4つの候補（いつも同じ4種類）から選びます。いまの能力で合う学校が変わります。カードの★と「レギュラー確率」が目安です。'),
          schoolList(),
        ]),
        section('uniform', '立場（' + roleWords() + '）', [
          p('小学の少年野球チームから社会人まで、まだレギュラーでない年は毎年の春に「レギュラー入りガチャ」を回します。総合が学校の基準より高いほどレギュラーを取りやすく、一度取れば卒業までレギュラーです（次の年からガチャはありません）。小学のレギュラーは珍しく、' + grade(1) + 'で取れるのは天才型か初期能力の高い選手くらいです。'),
          p('レギュラーに届かなくても、' + roleName('bench') + 'なら大会にベンチから出られます' + (kidsBenchFrom() !== null ? '（小学は' + grade(kidsBenchFrom()) + 'から）' : '') + '。そのときの大会の伸びとスカウトの評価は半分です。' + roleName('out') + 'は大会に出られず、練習の伸びも小さくなります。' + roleName('bench') + 'と' + roleName('out') + 'は毎年決め直すので、次の年にレギュラーを狙えます。'),
          // 学校の種類の呼び名は config（M11 の V7 で「貧乏」→「無名」）
          p(cfg().schools.types.rising.label + 'と' + cfg().schools.types.poor.label + 'の学校は、1年目からレギュラーが決まっています。'),
        ]),
        section('trophy', '大会', [
          p('レギュラーと' + roleName('bench') + 'の選手は大会に出ます。成績は' + tiers.length + '段階で、上の段ほど全能力が伸び、スカウトの目にも留まります。'),
          p(elementaryTournamentWords() + '小学・中学・高校はトーナメントで、地区や地方の大会から全国大会へ勝ち上がります。大学と社会人はリーグ戦で、1年に2つのリーグ（' + leagueExample() + 'など）の順位がその年の成績です。'),
          tierList(),
        ]),
        section('eye', 'ドラフトとルート', [
          // M11（V7）：会議の名前は config（種類を付けない）
          p('高校・大学・社会人で' + ui.draftMeetingLabel() + 'があります。能力、大会の実績、学校、特殊能力でスカウトの評価が決まります。指名は1位から' + lastRank() + '位までです。'),
          p('高校と大学のドラフトのあとは自分で選びます。指名されたら「入団する」か「指名を拒否して次の進路へ進む」。指名されなかったら「次の進路へ進む」か「やめる（引退）」。拒否とやめるは、押し間違えないよう2回押しで決まります。'),
          p('次の進路は能力で自動に決まります。高校のあとは総合' + cfg().draft.universityThreshold + '以上なら大学、未満なら社会人。大学のあとは社会人です。'),
          p('社会人は、高卒なら最長' + stageYears('workHigh') + '年で、' + firstDraftYear('workHigh') + '年目から毎年ドラフトがあります。大卒は' + stageYears('workUniv') + '年で、最後の年の終わりに1回です。社会人で指名されたら入団します。最後のドラフトで指名されなければ引退です。高卒の途中の年で指名されなかったときは、「続ける（次の年へ）」か「やめる（引退）」を選べます。'),
        ]),
        // M11（V7、D-111）：社会人野球に契約はないので「戦力外通告」とは言わず、config の言い方（退団）を使う
        section('info', ui.releaseLabel('released') + '（社会人）', [
          p('社会人のチームは、年齢に見合った力がない選手を残しません。年の終わり（ドラフトがある年はそのあと）に総合が足りないと' +
            ui.releaseLabel('released') + 'になり、引退します（足りていれば' + ui.releaseLabel('kept') + 'です）。' +
            ui.releaseLabel('released') + 'で引退した選手は名鑑に残りません。'),
        ]),
        section('up', '入団すると伸びる', [
          p('入団すると、指名順位に応じて全能力が少し伸びます（上位ほど大きい）。指名を拒否したときは伸びません。'),
        ]),
        section('team', 'チームメイトと継承', [
          p('入団した選手は選手名鑑に残り、次から' + cfg().teammates.maxCount + '人までチームメイトにできます。評価が高い選手ほど成長を後押しし、大会でも勝ち上がりやすくなります。自分と同じポジションの選手ほどよく効き、投手と野手の組み合わせは効きが小さくなります。同じ選手は1つの枠にだけ入れられます。指名されずに引退した選手、途中でやめた選手、' + ui.releaseLabel('released') + 'になった選手は名鑑に残りません。'),
          p('成長ボーナスの合計に上限はありません。強い選手を何人か育てて連れていくほど、次の選手も強く育てやすくなります。'),
          p('小学・中学・高校・大学の終わりに、チームメイトから特殊能力を受け継ぐことがあります。'),
        ]),
        section('crown', '特殊能力', [
          p('特殊能力はいくつでも持てます。節目のひらめきや継承でも手に入ります。マイナスの特殊能力は、節目に克服できることがあります。札を押すと効果が出ます。'),
          abilityList(),
        ]),
        // 超接待の一言は語の途中で折れない形（T-1509 追加2）
        section('info', 'モード', [el('p', { class: 'howto__text' }, [modeWords()].concat(ui.veryEasyLuckNodes(), ['設定です。']))]),
        section('book', '保存について', [
          p('入団した選手はこの端末のブラウザに保存します。名鑑に残せるのは' + cfg().save.maxPlayers + '人までです。いっぱいのときに入団すると、名鑑の選手と入れ替えて保存するか、保存しないかを選べます。'),
          p('ブラウザのデータ（サイトのデータ・履歴）を消すと、保存した選手も消えます。別の端末やブラウザには引き継がれません。'),
        ]),
      ];
      root.appendChild(
        el('section', { class: 'screen howto' }, [
          ui.head('遊び方', null, { back: function () { ui.show('title'); } }),
          el('div', { class: 'body' }, [
            ui.scrollBox([
              el('div', { class: 'card-list' }, items),
              el('p', { class: 'howto__version', 'data-version': true, text: Dopa.view.versionLabel() }),
            ], { allowScroll: true }),
          ]),
        ]),
      );
    },
  });
})();
