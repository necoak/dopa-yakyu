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

  // 役の一覧（下ほど大きく伸びる）。絵柄はプレイ画面と同じもの
  function outcomeList() {
    var list = cfg().slot.outcomes;
    return el(
      'ul',
      { class: 'howto__roles' },
      list.map(function (o) {
        return el('li', { class: 'howto__role', 'data-outcome': o.id }, [
          ui.outcomeSvg ? ui.outcomeSvg(o.id, 'howto__role-icon') : null,
          el('span', { class: 'howto__role-label', 'data-nowrap': true, text: o.label }),
        ]);
      }),
    );
  }

  // 進学先の4種類（呼び名は config、ひとことは企画書「種類ごとの違い」）
  var SCHOOL_WORDS = {
    public: function () { return '安全な受け皿。レギュラーを取りやすい'; },
    elite: function () { return 'レギュラーは厳しいが、取れれば最高の環境。控えのままだとほとんど伸びない'; },
    rising: function (t) {
      return '1年目からレギュラーで、練習でよく伸びる。ただし公式戦は' + t.tournamentFromYear + '年目から（大会とスカウトの機会が少ない）';
    },
    poor: function () { return '1年目からレギュラー。練習の伸びは毎年の「当たり年」の抽選しだい。大会で勝てば下剋上でボーナス倍'; },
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

  function labels(obj) {
    return Object.keys(obj).map(function (k) { return obj[k].label; }).join('・');
  }

  function modeWords() {
    var m = cfg().modes;
    return m.normal.label + 'がいちばん手ごたえがあります。' + m.easy.label + '・' + m.veryEasy.label + 'は指名されやすい代わりに、育つ選手は小粒になります。';
  }

  ui.registerScreen('howto', {
    render: function (root) {
      var tiers = cfg().tournament.tiers;
      var items = [
        section('play', '1タップで1年', [
          p('小1から始まり、1年に1回スロットを回します。画面の下半分のどこをタップしても回ります。能力1つにつきリールが1本回り、止まった役の分だけその能力が伸びます。'),
          p('高校・大学・社会人のどこかのドラフトで指名されればクリアです。'),
          p('演出の途中で画面を長押しすると早送りできます。レギュラー発表や大会などの演出は、タップでも早送りできます。'),
        ]),
        section('sprout', '選手を作る', [
          p('決めるのは名前とポジションだけ。初期能力と成長型（' + labels(cfg().growthTypes) + '）は抽選で、成長型は中学を終えたときに分かります。まれに「天才型」が生まれます。'),
        ]),
        section('spark', '役とドパゾーン', [
          p('役は' + cfg().slot.outcomes.length + '種類。あとの役ほど大きく伸びます。本塁打以上が出ると、その能力の「〇〇の才」が手に入ることがあります。'),
          outcomeList(),
          p('ときどき「ドパゾーン」に入ります。ゾーン中は大きな役が出やすく、背景の色と音が変わります。最長' + cfg().zone.maxYears + '年続きます。'),
        ]),
        section('school', '進学先は4種類', [
          p('中学・高校・大学・社会人に進むとき、3つの候補から選びます。いまの能力で合う学校が変わります。カードの★と「レギュラー確率」が目安です。'),
          schoolList(),
        ]),
        section('uniform', 'レギュラー', [
          p('毎年の春にレギュラーの発表があります。総合が学校の基準より高いほど取りやすく、一度取れば卒業までレギュラーです。レギュラーでないと大会に出られません。'),
        ]),
        section('trophy', '大会', [
          p('レギュラーは毎年大会に出ます。成績は「' + tiers[0].label + '」から「' + tiers[tiers.length - 1].label + '」までの' + tiers.length + '段階です。勝ち上がるほど全能力が伸び、スカウトの目にも留まります。'),
        ]),
        section('eye', 'ドラフトとルート', [
          p('高校・大学・社会人の最後にドラフト会議があります。能力、大会の実績、学校、特殊能力でスカウトの評価が決まります。'),
          p('高校で指名されなければ、能力に応じて大学か社会人へ自動で進みます。社会人のドラフトが最後のチャンスで、指名されなければ引退です。'),
        ]),
        section('team', 'チームメイトと継承', [
          p('遊び終えた選手は選手名鑑に残り、次から' + cfg().teammates.maxCount + '人までチームメイトにできます。評価が高い選手ほど成長を後押しし、大会でも勝ち上がりやすくなります。'),
          p('小学・中学・高校・大学の終わりに、チームメイトから特殊能力を受け継ぐことがあります。'),
        ]),
        section('crown', '特殊能力', [
          p('特殊能力は' + cfg().abilities.maxCount + 'つまで。節目のひらめきや継承でも手に入ります。マイナスの特殊能力は、節目に克服できることがあります。'),
        ]),
        section('info', 'モード', [p(modeWords())]),
        section('book', '保存について', [
          p('選手はこの端末のブラウザに保存します。ブラウザのデータ（サイトのデータ・履歴）を消すと、保存した選手も消えます。別の端末やブラウザには引き継がれません。'),
        ]),
      ];
      root.appendChild(
        el('section', { class: 'screen howto' }, [
          ui.head('遊び方', null, { back: function () { ui.show('title'); } }),
          el('div', { class: 'body' }, [ui.scrollBox([el('div', { class: 'card-list' }, items)], { allowScroll: true })]),
        ]),
      );
    },
  });
})();
