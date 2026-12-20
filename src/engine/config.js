// ドパ球のゲームの数値（T-007）。
// docs/game-design.md（企画書）の数値をすべてここに置く。各セクションの先頭に、対応する企画書の
// 節と表の名前を「企画書：」で書く。企画書に数値がない箇所は「仮」と書き、根拠を添える。
//
// 単位の決まり
// - 確率と倍率は小数（12% → 0.12、1.5倍 → 1.5）
// - 能力値とスカウト評価は企画書と同じ数（0〜100、+5 など）
// - 段階（stage）の名前：elementary 小学 / junior 中学 / high 高校 / university 大学 /
//   workHigh 社会人（高卒） / workUniv 社会人（大卒）
//
// 使い方
// - Dopa.config は凍結した既定の数値（企画書の本番値）。エンジンの関数は config を引数で受け取り、
//   既定値として Dopa.config を使う形にする（参照モードや sim で差し替えられるように）
// - Dopa.createConfig(patch, ...) は、既定値に patch を順に深く重ねた新しい凍結済みの config を返す。
//   配列は要素ごとではなく丸ごと置き換える。既定値にないキーを patch に書くとエラーにする
// - Dopa.configPatches.reference は、tools/reference/balance_sim.py に合わせる「参照モード」の差分。
//   T-109 で必要な差分（特殊能力を切る等）を足す
(function (Dopa) {
  'use strict';

  // 企画書：リールの見せ方 ＞ 段階ごとの物差し の社会人の行（高卒・大卒で同じ表。slot.reelStats.byStage の workHigh・workUniv。
  // createConfig が写すので、2つの段階は別々のオブジェクトになる）
  const WORK_REEL_STATS = {
    power: ['0本', '1本', '4本', '8本', '13本', '20本', '30本'],
    speed: ['0個', '2個', '6個', '10個', '15個', '22個', '30個'],
    arm: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
    defense: ['0回', '1回', '3回', '5回', '8回', '13回', '20回'],
    eye: ['0個', '5個', '10個', '17個', '25個', '35個', '50個'],
    stamina: ['0回', '1回', '2回', '3回', '4回', '6回', '9回'],
    breaking: ['5個', '15個', '30個', '50個', '75個', '100個', '150個'],
  };

  // 企画書：能力値システム ＞ 能力項目 の球速の表示の式（M11、V5。player.velocity.byStage の
  // high・university・workHigh・workUniv。createConfig が写すので、4つの段階は別々のオブジェクトになる）。
  // 段階が分からないときの既定は player.velocity.defaultStage（= high）の行（tests/engine/m11.test.js で照合）。
  // M14（X5、D-151 (6)。企画書：改善の反映（M14）X5「球速は高校以上の表示の上限を 160km/h から 170km/h に上げる
  // （120 で 170km/h）」）：cap 160 → 170。数値100以下の表示（110 + v × 0.5 ≦ 160）は変わらない
  const VELOCITY_LATE = { base: 110, per: 0.5, cap: 170 };

  const DEFAULTS = {
    // =====================================================================
    // 企画書：概要・コンセプト（表の「バージョン」の行）
    // D-061：タイトル画面の下に小さく「ver 0.2」（view.versionLabel）
    // 版の正はここ（形は 0.2 か 0.2.1）。上げ方は企画書「シリーズ共通の決まり（M17）」の S1。D-198
    // =====================================================================
    meta: {
      version: '0.2',
      versionPrefix: 'ver ',
    },

    // =====================================================================
    // 企画書：基本ゲームループ ＞ 年表
    // =====================================================================
    timeline: {
      // 段階の並び。spins はスピン数（=年数）、chooseSchool は進学先選びの有無、
      // tournamentYears は大会がある学年（学校の種類による制限は schools 側）、
      // draft はその段階のドラフトの種類（draft.lines のキー）。
      // draftYears はドラフトのある学年（昇順。最後の要素は spins と同じ。ドラフトのない段階は []）（M9、D-075・D-078）。
      // 企画書：年表「社会人（高卒は最長5年、大卒は2年）」、進路とドラフト（高卒社会人は3年目・4年目・5年目の終わりに毎年）。
      // ドラフトの年齢は draft.ages[種類] + (学年 − draftYears[0])（高卒社会人は 21・22・23 歳、1年目は19歳）
      stages: {
        // M15（Y2、D-168 (1)。企画書：改善の反映（M15）Y2「レギュラーなら小1〜小6の毎年出る」）：[6] → 小1〜小6。
        // 小1〜小5に出られるのはレギュラーだけ（schools.types.kids.benchTournamentFromYear）。参照モードは [6] のまま
        elementary: { label: '小学', spins: 6, chooseSchool: false, tournamentYears: [1, 2, 3, 4, 5, 6], draft: null, draftYears: [] },
        junior: { label: '中学', spins: 3, chooseSchool: true, tournamentYears: [1, 2, 3], draft: null, draftYears: [] },
        high: { label: '高校', spins: 3, chooseSchool: true, tournamentYears: [1, 2, 3], draft: 'high', draftYears: [3] },
        university: { label: '大学', spins: 4, chooseSchool: true, tournamentYears: [1, 2, 3, 4], draft: 'university', draftYears: [4] },
        // M9（D-075）：高卒社会人は最長5年（3 → 5）。1プレイの最長は大卒社会人の18スピンのまま（高卒社会人は最長17）
        workHigh: { label: '社会人（高卒）', spins: 5, chooseSchool: true, tournamentYears: [1, 2, 3, 4, 5], draft: 'workHigh', draftYears: [3, 4, 5] },
        workUniv: { label: '社会人（大卒）', spins: 2, chooseSchool: true, tournamentYears: [1, 2], draft: 'workUniv', draftYears: [2] },
      },
      // 学年の呼び名（docs/api.md 10節 gradeLabel）：prefix + 学年 + suffix（'小1'、'社会人1年目' など）（T-108）
      gradeLabels: {
        elementary: { prefix: '小', suffix: '' },
        junior: { prefix: '中', suffix: '' },
        high: { prefix: '高', suffix: '' },
        university: { prefix: '大', suffix: '' },
        // short（M9 の追加、T-918。企画書 テストプレイの反映 U11「社会人の学年は短く（社1 など）」）：
        // 上の帯・経歴など狭い所の形（view.gradeShortLabel）。short のない段階は長い形と同じ
        workHigh: { prefix: '社会人', suffix: '年目', short: { prefix: '社', suffix: '' } },
        workUniv: { prefix: '社会人', suffix: '年目', short: { prefix: '社', suffix: '' } },
      },
      // 企画書：画面構成・UI ＞ テストプレイの反映（M9）U11「社会人は『入社』『所属先を選ぶ』」（M9 の追加、T-918）。
      // 段階ごとのことば（view.stageWords）：join は入る、choose は進学先選びの見出し、place は進む先の呼び名。
      // 小学は進学先選びがない（地元のチームに入る）ので choose・place はチームの言い方（仮）
      stageWords: {
        elementary: { join: '入団', choose: 'チームを選ぶ', place: 'チーム' },
        junior: { join: '入学', choose: '進学先を選ぶ', place: '進学先' },
        high: { join: '入学', choose: '進学先を選ぶ', place: '進学先' },
        university: { join: '入学', choose: '進学先を選ぶ', place: '進学先' },
        workHigh: { join: '入社', choose: '所属先を選ぶ', place: '所属先' },
        workUniv: { join: '入社', choose: '所属先を選ぶ', place: '所属先' },
      },
      // 小1〜高3は全員が通る（12スピン）。そのあとは draft.universityThreshold で分かれる
      commonStages: ['elementary', 'junior', 'high'],
      // 企画書：概要の表「1プレイの長さ 12〜18スピン」
      minSpins: 12,
      maxSpins: 18,
      // 成長型の表の列（小学・中学・高校・大学・社会人）と段階の対応
      growthPeriodOfStage: {
        elementary: 'elementary',
        junior: 'junior',
        high: 'high',
        university: 'university',
        workHigh: 'work',
        workUniv: 'work',
      },
    },

    // =====================================================================
    // 企画書：基本ゲームループ ＞ スロットの役
    // =====================================================================
    slot: {
      // 野手はリール6本、投手は5本（能力1つにつきリール1本）
      reels: { batter: 6, pitcher: 5 },
      // 役の表。min〜max は能力の伸び（整数、両端を含む）、prob は通常モードの確率。
      // label は役の格の名前（M7、D-062：打球の名前から格に変えた。id は打球の名前のまま残す）。
      // mark は「今年の成績」に付ける印（企画書 リールの見せ方：大以上は「！」、超特大以上は「！！」）
      outcomes: [
        { id: 'miss', label: '伸びなし', mark: '', min: 0, max: 0, prob: 0.12 },
        { id: 'grounder', label: '小', mark: '', min: 1, max: 1, prob: 0.38 },
        { id: 'single', label: '中', mark: '', min: 2, max: 3, prob: 0.30 },
        { id: 'double', label: '大', mark: '！', min: 4, max: 5, prob: 0.13 },
        { id: 'triple', label: '特大', mark: '！', min: 6, max: 8, prob: 0.05 },
        { id: 'homeRun', label: '超特大', mark: '！！', min: 10, max: 12, prob: 0.018 },
        { id: 'grandSlam', label: 'ドパ級', mark: '！！', min: 15, max: 20, prob: 0.002 },
      ],
      // 企画書：基本ゲームループ ＞ スロットの役 ＞ リールの見せ方（能力ごとの「今年の成績」の表）。
      // M7、D-062。view.reelLine が使う。values は役の並び（outcomes）と同じ長さ・順。
      // metric は指標の名前（小さく出す）、values は成績（大きく出す）。成績は役だけで決まる（能力の値とは関係しない）。
      // 球速だけは成績が伸びたあとの km/h（view.velocityKmh）なので values は null。
      // 指標は伸びたら metric（最速更新）、伸びなし・ケガ・上限で伸びが0なら metricNoGain（最速）（D-065）
      // M10（T-1001、D-095、PO の決定 P4）：byStat の数を数える指標（ホームラン・盗塁・バックホーム刺殺・ファインプレー・四球・
      // 完投・奪三振）は高校の物差し（企画書「リールの見せ方」の表）。ほかの段階は byStage（企画書「段階ごとの物差し」の表）
      reelStats: {
        byStat: {
          contact: { metric: '打率', values: ['1割8分', '2割4分', '2割7分', '3割', '3割4分', '3割8分', '4割'] },
          power: { metric: 'ホームラン', values: ['0本', '1本', '4本', '7本', '12本', '20本', '30本'] },
          speed: { metric: '盗塁', values: ['0個', '2個', '5個', '9個', '13個', '20個', '27個'] },
          // 肩力（捕手以外）。捕手は byPosition.catcher.arm
          // M11（T-1103、V7）：「バックホーム刺殺」→「本塁補殺」（刺殺は捕手側の記録で誤り）
          arm: { metric: '本塁補殺', values: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'] },
          defense: { metric: 'ファインプレー', values: ['0回', '1回', '3回', '5回', '8回', '12回', '18回'] },
          eye: { metric: '四球', values: ['0個', '4個', '9個', '15個', '22個', '30個', '42個'] },
          velocity: { metric: '最速更新', metricNoGain: '最速', values: null },
          // M11（T-1103、V7）：ストライク率の上限を 70%（48/52/56/60/63/66/70）
          control: { metric: 'ストライク率', values: ['48%', '52%', '56%', '60%', '63%', '66%', '70%'] },
          stamina: { metric: '完投', values: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'] },
          breaking: { metric: '奪三振', values: ['5個', '15個', '30個', '50個', '70個', '100個', '140個'] },
          stuff: { metric: '被打率', values: ['3割5分', '3割', '2割5分', '2割', '1割7分', '1割4分', '1割'] },
        },
        // 守備位置ごとの差し替え（肩力（捕手））
        byPosition: {
          catcher: {
            arm: { metric: '盗塁阻止率', values: ['1割', '2割', '2割5分', '3割', '4割', '5割', '6割'] },
          },
        },
        // 企画書：基本ゲームループ ＞ スロットの役 ＞ リールの見せ方 ＞ 段階ごとの物差し（M10、T-1001、D-095、PO の決定 P4）。
        // 数を数える指標だけを段階ごとに引く（view.reelLine の stage）。値は役の並び（outcomes）と同じ長さ・順。
        // 高校は byStat。率の指標（打率・盗塁阻止率・ストライク率・被打率）と球速は段階で変えないので置かない。
        // 1年の試合（練習試合を含む）の目安は小学30・中学40・高校60・大学65・社会人70試合（大学は M11 の V7 で 50 → 65）。
        // 社会人は高卒・大卒で同じ表
        byStage: {
          elementary: {
            power: ['0本', '1本', '2本', '3本', '5本', '8本', '12本'],
            speed: ['0個', '2個', '4個', '6個', '9個', '13個', '18個'],
            arm: ['0回', '1回', '2回', '3回', '4回', '5回', '7回'],
            defense: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
            eye: ['0個', '2個', '4個', '7個', '10個', '14個', '20個'],
            stamina: ['0回', '1回', '2回', '3回', '4回', '5回', '7回'],
            breaking: ['3個', '8個', '15個', '25個', '35個', '50個', '70個'],
          },
          junior: {
            power: ['0本', '1本', '3本', '5本', '8本', '12本', '18本'],
            speed: ['0個', '2個', '4個', '7個', '10個', '15個', '20個'],
            arm: ['0回', '1回', '2回', '3回', '4回', '6回', '8回'],
            defense: ['0回', '1回', '2回', '4回', '6回', '9回', '13回'],
            eye: ['0個', '3個', '6個', '10個', '14個', '20個', '28個'],
            stamina: ['0回', '1回', '2回', '3回', '4回', '6回', '8回'],
            breaking: ['4個', '10個', '20個', '35個', '50個', '70個', '100個'],
          },
          // M11（T-1103、V7）：大学の物差しを高校以上にした（企画書の表。試合数の目安 50 → 65 試合）
          university: {
            power: ['0本', '1本', '4本', '7本', '12本', '20本', '30本'],
            speed: ['0個', '2個', '5個', '9個', '13個', '20個', '27個'],
            arm: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
            defense: ['0回', '1回', '3回', '5回', '8回', '12回', '18回'],
            eye: ['0個', '4個', '9個', '15個', '22個', '30個', '42個'],
            stamina: ['0回', '1回', '2回', '3回', '5回', '7回', '10回'],
            breaking: ['5個', '16個', '32個', '54個', '76個', '108個', '150個'],
          },
          workHigh: WORK_REEL_STATS,
          workUniv: WORK_REEL_STATS,
        },
        // 企画書：テストプレイの反映（M9）U7「ベンチ外の年は、リールの指標を『練習』にして格の名前で出す」（M9 の追加、T-918）。
        // view.reelLine の role が 'out' のとき、どの能力も metric はこれ、value は役の格の名前（試合の成績は出さない）。
        // M11（T-1103、V6）：公式戦に出られない年（role 'none'。spin イベントの playsGames が false）も同じ出し方
        practiceMetric: '練習',
        // 企画書：リールの見せ方「成績は、その年の役と段階に、その能力のランクを合わせて決める（M11）」（T-1103、V4）。
        // スピンの前の能力（reel.before）が upFrom 以上（A 以上）なら成績の段を1つ上、downTo 以下（E 以下）なら1つ下に
        // ずらす。その間（B〜D）はその段のまま。表の両端は超えない。伸びの量と印（！・！！）はずらさない。
        // 値は企画書「能力値システム」のランクの表の A の下限（70）と E の上限（39）
        rankShift: { upFrom: 70, downTo: 39 },
        // 企画書：リールの見せ方「ベンチ入りの年は、数を数える指標の数を半分（切り捨て）にする」（M11、T-1103、V6）。
        // countedStats は数を数える指標（ホームラン・盗塁・本塁補殺・ファインプレー・四球・完投・奪三振）。
        // 率の指標（打率・盗塁阻止率・ストライク率・被打率）と球速は半分にしない。捕手の肩力（盗塁阻止率）は
        // byPosition が先に当たるので対象にならない
        countedStats: ['power', 'speed', 'arm', 'defense', 'eye', 'stamina', 'breaking'],
        benchHalf: true,
      },
      // 企画書：テストプレイの反映（M9）U4「伸び×の内訳（学校と立場、成長型、モード、チームメイト、ゾーン）」（M9 の追加、T-918）。
      // view.growthBreakdown の行の名前と文。{…} は view が値を差し込む所
      breakdownLabels: {
        // 学校と立場の行：学校の種類の呼び名 + separator + 立場の名前（貧乏校はその年の運の名前）
        separator: '・',
        school: '学校と立場', // multInfo のない古いイベント
        growthType: '成長型',
        plateauNote: '伸び悩み {delta}', // delta は abilities.minus.plateau.growthMultDelta（−0.1）
        mode: 'モード（{mode}）', // mode は modes[mode].label
        modeUnknown: 'モード', // multInfo のない古いイベント
        teammates: 'チームメイト {bonus}', // bonus は view.bonusText（+9% など）
        teammatesUnknown: 'チームメイト',
        zone: 'ドパゾーン',
        // mult は zone.tripleOrBetterMult。倍率の積には入らない。
        // M16（Q3、D-185 (5)。docs/api.md 20.6）：ゾーンの年は必ず1つ以上の能力が特大以上（zone.guaranteeTripleOrBetter）
        zoneText: '特大以上が出やすい（{mult}倍）。必ず1つ以上',
        multPrefix: '×', // 倍率の文字（×1.4）。小数2桁まで、末尾の0は付けない
      },
      // 企画書：テストプレイの反映（M9）U4「『半減』『上限』も押すと意味が出る」（M9 の追加、T-918。view.gainNote）。
      // threshold は highStatThreshold、cap はその能力の上限（view.gainNote の第3引数。省くと modes[mode].statCap）。
      // 半分は highStatGainMult（0.5）に合わせた言い方。
      // M14（X5、D-155 (1)。docs/api.md 18.5）：上限は能力ごと（突破した能力は breakthrough.cap）になったので、
      // 「このモードの」を外した
      gainNotes: {
        halved: '能力が{threshold}以上なので伸びが半分',
        capped: '能力の上限 {cap} に届いた',
      },
      // 「〇〇以上」の倍率がかかる役の先頭（outcomes の id）
      doubleOrBetterFrom: 'double', // 〇〇の才
      tripleOrBetterFrom: 'triple', // モード、天才型、ドパゾーン
      homeRunOrBetterFrom: 'homeRun', // 〇〇の才の獲得、波が大きい
      // 「能力が80（Sランク）を超えると、伸びは半分」。80ちょうども半分にする。
      // M14（X5）：突破して100を超えた能力（上限120）も、80以上なので半分のまま（伸びしろ無限は半分にならない）
      // （伸びしろ無限の「能力80以上でも」と、参照シミュレーションの st >= 80 に合わせる）
      highStatThreshold: 80,
      highStatGainMult: 0.5,
    },

    // =====================================================================
    // 企画書：基本ゲームループ ＞ ドパゾーン
    // （入る確率はモードで変わるので modes の zoneEnterProb にある）
    // =====================================================================
    zone: {
      tripleOrBetterMult: 2.5, // ゾーン中は特大以上の確率が2.5倍
      continueProb: 0.5, // 翌年も50%で続く
      maxYears: 3, // 最長3年
      // 企画書：改善の反映（M16）Q3「ドパゾーンの年は、必ず1つ以上の能力が大きく伸びる」（D-185・D-188 (2)。docs/api.md 20.1）。
      // true なら、ゾーンの年（ケガの年を除く）にふつうに回した全リールに特大以上（slot.tripleOrBetterFrom 以上）が
      // 1本もなければ、伸ばせる能力から1本を特大以上にする（core.slot.spin）。参照モードは false
      guaranteeTripleOrBetter: true,
    },

    // =====================================================================
    // 企画書：選手作成 ＞ プレイヤーが決めるもの、初期能力（ポジションの表）
    // 企画書：能力値システム ＞ 能力項目
    // =====================================================================
    player: {
      nameMaxLength: 8, // 名前は全角8文字まで
      // 企画書：選手作成 ＞ プレイヤーが決めるもの（「おまかせ」。M10、T-1001、D-095、PO の決定 P3）。
      // engine.randomName が family（造語の姓）と given（よくある名）を1つずつ選んでつなぐ。
      // M12（T-1201、D-112。企画書「ゲームの仕組みの再点検（M12）」の N2）：姓80 × 名60 = 4800通り。
      // M10 の姓30・名30 は並びもそのまま前に残し、後ろに姓50・名30 を足した（名鑑にある M10・M11 の名前の姓を
      // 「使われた姓」として当てるため。docs/api.md 9節 M12）。どの姓もほかの姓の頭と同じにならない（姓の当て方がぶれない）。
      // 姓と名で合わせて6文字以内（姓は3文字以内、名は3文字以内）。名の3分の1（M10 の10個と M12 の10個）は男女どちらとも読める名前。
      // 実在の人物・既存の野球ゲームや漫画の登場人物と同じ名前、実在の大会名・球団名・既存の能力名、
      // tools/check.mjs の禁止語（打球の名前を含む）に当たらないよう、姓は野球の言葉からの造語にし、カタカナは使わない
      namePool: {
        family: [
          '球野', '快音寺', '白線', '塁川', '投野', '走沢', '豪原', '白球院', '芝塁', '塁島',
          '球丘', '九回堂', '汗沢', '内角', '外角', '球森', '振原', '塁田', '快投院', '剛腕寺',
          '金柵', '柵越', '好球', '夢塁', '熱球', '延長寺', '捕野', '虹球', '円陣', '鋭球',
          // M12（T-1201）で足した50
          '塁沢', '塁原', '塁森', '塁丘', '塁谷', '塁崎', '柵野', '柵原', '柵沢', '柵川',
          '柵丘', '捕川', '捕沢', '捕島', '捕原', '捕森', '振沢', '振川', '振島', '振丘',
          '走島', '走森', '走丘', '投沢', '投森', '投島', '球沢', '球島', '夏塁', '青塁',
          '若塁', '風塁', '光塁', '春球', '晴球', '雲球', '海球', '豪球', '鋭塁', '快球',
          '球音', '盗塁寺', '犠打院', '継投院', '剛球院', '速球堂', '直球寺', '球審堂', '熱投院', '球宴寺',
        ],
        given: [
          'ひかる', '歩', '薫', '渚', '遥', '真琴', '翼', '晴', '千尋', '優',
          '蓮', '大和', '颯太', '悠真', '陽翔', '湊', '樹', '健太', '大輝', '拓海',
          '陸', '隼人', '航平', '美咲', '結衣', '陽菜', 'さくら', '芽衣', '莉子', '花音',
          // M12（T-1201）で足した30（はじめの10個は男女どちらとも読める名前）
          '葵', '光', '楓', '凛', '碧', '空', '純', '雅', '司', '和',
          '蒼', '悠斗', '大翔', '結翔', '奏太', '陽太', '大地', '海斗', '一輝', '翔太',
          '美月', '紬', '杏', '心春', '彩花', '七海', '愛', 'ひなた', '澪', '詩織',
        ],
      },
      // 企画書：能力値システム ＞ 能力項目（球速の表示の式の表。M11、T-1103、V5）。
      // 段階ごとに min(cap, floor(base + 数値 × per))（view.velocityKmh の stage）。
      // 小学 70 + v × 0.8（上限115）／中学 90 + v × 0.7（上限140）／高校・大学・社会人 110 + v × 0.5（上限160）。
      // 式と上限は「どの数値でも、次の段階の表示が前の段階より下がらない」ことを満たすように決めた（企画書の注）。
      // 段階を渡さない・知らない段階のときの既定は defaultStage の行（高校＝高校以降と同じ式。M10 までの見え方と同じ）。
      // T-1110（PO の決定）で旧キー stats.velocityDisplay は消し、球速のことはすべてここに置いた。
      // stat は「km/h を添えて見せる能力」の識別子（player.stats.pitcher の1つ。画面は ui.velocityStat() で読む）
      velocity: {
        stat: 'velocity',
        defaultStage: 'high',
        byStage: {
          elementary: { base: 70, per: 0.8, cap: 115 },
          junior: { base: 90, per: 0.7, cap: 140 },
          high: VELOCITY_LATE,
          university: VELOCITY_LATE,
          workHigh: VELOCITY_LATE,
          workUniv: VELOCITY_LATE,
        },
      },
      // 選手の ID（docs/api.md 4節「'p' で始まる英数字」）。prefix のあとに英小文字と数字を length 文字（T-101）
      id: { prefix: 'p', length: 8 },
      // 能力項目の表
      stats: {
        batter: ['contact', 'power', 'speed', 'arm', 'defense', 'eye'],
        pitcher: ['velocity', 'control', 'stamina', 'breaking', 'stuff'],
      },
      statLabels: {
        contact: 'ミート',
        power: 'パワー',
        speed: '走力',
        arm: '肩力',
        defense: '守備',
        eye: '選球眼',
        velocity: '球速',
        control: '制球',
        stamina: 'スタミナ',
        breaking: '変化球',
        stuff: '球威',
      },
      // 初期能力は各能力5〜25（GかF）の範囲でランダム
      initialStatMin: 5,
      initialStatMax: 25,
      // 初期能力を整数で引くか（D-022：初期能力は整数）。
      // false は参照シミュレーション（random.uniform(5, 25) の小数）に合わせる参照モード用（T-109）
      initialStatInteger: true,
      // ポジションの表：2つの能力に+5
      positionBonus: 5,
      positions: {
        pitcher: { label: '投手', kind: 'pitcher', bonusStats: null }, // 速球派か技巧派かを抽選
        catcher: { label: '捕手', kind: 'batter', bonusStats: ['arm', 'eye'] },
        first: { label: '一塁手', kind: 'batter', bonusStats: ['contact', 'power'] },
        second: { label: '二塁手', kind: 'batter', bonusStats: ['defense', 'speed'] },
        third: { label: '三塁手', kind: 'batter', bonusStats: ['power', 'arm'] },
        short: { label: '遊撃手', kind: 'batter', bonusStats: ['defense', 'arm'] },
        outfield: { label: '外野手', kind: 'batter', bonusStats: ['speed', 'arm'] },
      },
      pitcherStyles: {
        power: { label: '速球派', bonusStats: ['velocity', 'stuff'] },
        finesse: { label: '技巧派', bonusStats: ['control', 'breaking'] },
      },
      // 仮：企画書は「どちらになるかは抽選」とだけ書く。等確率にした
      pitcherPowerStyleProb: 0.5,
      // 企画書：改善の反映（M14）X3（D-150。docs/api.md 18節）、改善の反映（M16）Q1「初期値を何回でも引き直せる」
      // （D-183。docs/api.md 20.1）。
      // max は1プレイで引き直せる回数（最初の抽選と合わせて最大 max + 1 回引ける）。null は上限なし（M16 の既定。
      // 参照モードは M15 の値の3）。戻っても回数は戻らない（PO の変更）。max を読むのは core.game.rerollInfo だけ。
      // guardAfterGeniusMs：天才型が出た直後に「引き直す」を受け付けない間（ミリ秒。企画書 Q1「0.6秒ほど」、D-188 (5)）。
      // UI が読む値で、エンジンの規則（reroll の受け付け）には使わない
      reroll: { max: null, guardAfterGeniusMs: 600 },
    },

    // =====================================================================
    // 企画書：選手作成 ＞ 成長型（表：出現率と時期ごとの倍率）
    // =====================================================================
    growthTypes: {
      early: {
        label: '早熟',
        prob: 0.30,
        mult: { elementary: 1.25, junior: 1.25, high: 1.0, university: 0.6, work: 0.4 },
      },
      normal: {
        label: '普通',
        prob: 0.45,
        mult: { elementary: 1.0, junior: 1.1, high: 1.2, university: 0.85, work: 0.7 },
      },
      late: {
        label: '晩成',
        prob: 0.25,
        mult: { elementary: 0.8, junior: 0.85, high: 1.0, university: 1.25, work: 1.3 },
      },
    },
    // 「最初は伏せられていて、中学卒業時に判明」。この段階の終わりに明かす
    growthTypeRevealAfterStage: 'junior',

    // =====================================================================
    // 企画書：選手作成 ＞ 天才型（モード別の表）
    // =====================================================================
    genius: {
      normal: { prob: 0.02, initialBonus: 10, tripleOrBetterMult: 1.5, startingRareCount: 1 },
      easy: { prob: 0.02, initialBonus: 10, tripleOrBetterMult: 1.5, startingRareCount: 1 },
      veryEasy: { prob: 0.20, initialBonus: 5, tripleOrBetterMult: 1.2, startingRareCount: 1 },
    },

    // =====================================================================
    // 企画書：選手作成 ＞ 最初から持つ特殊能力
    // 天才型以外は、30%で通常の特殊能力を1つ、10%でマイナス能力を1つ
    // 2つの抽選は独立（D-019。両方持って始まることがある）。通常の特殊能力は自分の区分の「〇〇の才」から等確率
    // =====================================================================
    startingAbilities: {
      talentProb: 0.30,
      minusProb: 0.10,
    },

    // =====================================================================
    // 企画書：能力値システム ＞ ランクの表
    // 球速の表示（式・上限・km/h を添える能力）は player.velocity（T-1110 で旧キー velocityDisplay を消した）
    // =====================================================================
    stats: {
      // 能力の数値の範囲（突破していない能力の範囲。保存データ v1 の検査の範囲）。
      // 突破した能力の上限は breakthrough.cap（M14、X5）
      min: 0,
      max: 100,
      // ランクの表。上から順に見て、min 以上なら そのランク（値は切り捨ててから比べる）。
      // M14（X5、D-151 (5)。企画書：能力値システム「100を超えた数値は SS」、改善の反映（M14）X5「表示は切り捨てなので、
      // 101以上が SS」）：先頭に SS（101以上）。能力・総合・チームメイトの評価で同じ表を使う
      ranks: [
        { rank: 'SS', min: 101 },
        { rank: 'S', min: 80 },
        { rank: 'A', min: 70 },
        { rank: 'B', min: 60 },
        { rank: 'C', min: 50 },
        { rank: 'D', min: 40 },
        { rank: 'E', min: 30 },
        { rank: 'F', min: 20 },
        { rank: 'G', min: 0 },
      ],
    },

    // =====================================================================
    // 企画書：能力値システム ＞ 総合とスカウト評価
    // スカウト評価 = 全能力の平均 × 0.5 + 上位2能力の平均 × 0.5 + 大会の実績
    //               + 学校のスカウト補正 + 特殊能力の補正
    // =====================================================================
    scout: {
      averageWeight: 0.5,
      topWeight: 0.5,
      topCount: 2,
      // 企画書：進学先とレギュラー ＞ レギュラー
      // その段階で一度も大会に出られなかったときのスカウト評価（新設で公式戦に出られないまま終わる場合も同じ）
      noTournamentPenalty: -3,
      // D-016：一度も出なかった段階でも、学校のスカウト補正を足すか。
      // 企画書の式どおり足す（true）。参照モードだけ参照シミュレーション（-3 だけを返す）に合わせて false
      noTournamentAddsSchoolScout: true,
      // 企画書：テストプレイの反映（M9）U9「スカウトの注目度を4段階（圏外・注目・有力・当確）」（M9 の追加、T-918。
      // PM の案を PO が受け入れた値。D-081・D-082 (2)）。engine.scoutOutlook が上から順に見て、指名の確率の目安が
      // minChance 以上の最初の行。watch の 0.1 は U2「指名の確率の目安が10%未満なら演出を短く」のしきい値も兼ねる
      outlook: [
        { id: 'sure', label: '当確', minChance: 0.95 },
        { id: 'strong', label: '有力', minChance: 0.5 },
        { id: 'watch', label: '注目', minChance: 0.1 },
        { id: 'none', label: '圏外', minChance: 0 },
      ],
    },

    // =====================================================================
    // 企画書：特殊能力 ＞ 一覧
    // scout はスカウト評価の補正。持てる数の上限は maxCount
    // =====================================================================
    abilities: {
      // 企画書：特殊能力「持てる数に上限はありません（M16 の Q4。前は1人5つまで）」（D-186。docs/api.md 20.1）。
      // null は上限なし（M16 の既定。参照モードは M15 の値の5）。数なら今までどおりその数まで。
      // 読むのは core.abilities.isFull・lengthLimit だけ
      maxCount: null,
      // 通常：〇〇の才（能力ごとに1種、計11種）。その能力の大以上（+4以上）の確率が1.3倍
      talent: {
        scout: 0.5,
        doubleOrBetterMult: 1.3,
        // 効果の説明（M9 の追加、T-918。企画書 テストプレイの反映 U5、特殊能力 ＞ 一覧の「効果」。view.abilityDescription）。
        // {stat} は能力の名前（player.statLabels）、{mult} は doubleOrBetterMult。ほかの能力の {…} も同じく
        // その能力の行の値を view が差し込む（数は config の値と食い違わない）
        description: '{stat}の大以上が出やすい（{mult}倍）',
        // 名前は企画書にある3つ（長打・快足・剛腕）以外は仮。既存の野球ゲームの能力名を避けた一般語
        names: {
          contact: '巧打の才', // 仮の名前
          power: '長打の才',
          speed: '快足の才',
          arm: '強肩の才', // 仮の名前
          defense: '好守の才', // 仮の名前
          eye: '見極めの才', // 仮の名前
          velocity: '剛腕の才',
          control: '制球の才', // 仮の名前
          stamina: '持久の才', // 仮の名前
          breaking: '変化の才', // 仮の名前
          stuff: '豪球の才', // 仮の名前
        },
      },
      rare: {
        // 伸びなしの確率が半分
        practiceDemon: { label: '練習の鬼', scout: 1, missMult: 0.5, description: '伸びなしの確率が半分' },
        // 大会で上位に残りやすい。
        // 仮：地方ベスト8以上の各結果の確率に1.3倍（チームメイトの大会補正と同じかけ方）。
        // 根拠：B評価2人（+6%）の補正 1 + 4 × 0.06 ≒ 1.24 と同程度にし、レア1つで
        // チームメイト2人分くらいの効き目にとどめた
        bigStage: { label: '大舞台の申し子', scout: 1, tournamentUpperMult: 1.3, description: '大会でいちばん下より上の結果が出やすい（{tournamentUpperMult}倍）' },
        // スカウト評価がさらに+2（一覧の +1 と合わせて +3）
        scoutFavorite: { label: 'スカウト注目株', scout: 1, extraScout: 2, description: 'スカウト評価がさらに+{extraScout}' },
        // ドパゾーンに入る確率が2倍
        zoneBody: { label: 'ゾーン体質', scout: 1, zoneEnterMult: 2, description: 'ドパゾーンに入る確率が{zoneEnterMult}倍' },
        // 能力80以上でも伸びが半分にならない（slot.highStatGainMult を使わない）
        limitless: { label: '伸びしろ無限', scout: 1, highStatGainMult: 1, description: '能力{threshold}以上でも伸びが半分にならない' },
        // チームメイトになったとき、成長ボーナスが+2%
        reliableSenior: { label: '頼れる先輩', scout: 1, teammateBonusAdd: 0.02, description: 'チームメイトになると成長ボーナスが+{teammateBonusAdd%}' },
      },
      minus: {
        // 毎年5%で、その年の全リールが伸びなし
        injuryProne: { label: 'ケガがち', scout: -1, yearlyProb: 0.05, description: '毎年{yearlyProb%}で、その年の全リールが伸びなし' },
        // 大会の結果が1段下がることがある。
        // 仮：地方大会で敗退以外の結果が出たとき、25%で1段下げる。
        // 根拠：「ことがある」なので毎回ではなく4回に1回程度。大舞台の申し子（上位の確率1.3倍）と
        // おおむね逆向きで同じくらいの強さ
        chokes: { label: '本番に弱い', scout: -1, dropProb: 0.25, dropTiers: 1, description: '大会でいちばん下より上の結果のとき、{dropProb%}で{dropTiers}段下がる' },
        // 伸びなしが増えるが、超特大以上も少し増える。
        // 企画書：伸びなしの確率1.5倍、超特大以上の確率1.3倍（そのあと合計が1になるよう割り戻す）。
        // 根拠：「増える」と「少し増える」の差をつけ、1リールの伸びの期待値が約3%下がる
        // （マイナス能力として損になる）ようにした
        streaky: { label: '波が大きい', scout: -1, missMult: 1.5, homeRunOrBetterMult: 1.3, description: '伸びなしが{missMult}倍、超特大以上が{homeRunOrBetterMult}倍出やすい' },
        // 大学以降の成長倍率が−0.1（成長型の倍率から引く）
        plateau: {
          label: '伸び悩み',
          scout: -1,
          growthMultDelta: -0.1,
          fromStages: ['university', 'workHigh', 'workUniv'],
          description: '大学と社会人の成長倍率が{growthMultDelta}',
        },
      },
    },

    // =====================================================================
    // 企画書：特殊能力 ＞ 手に入れ方
    // =====================================================================
    acquisition: {
      // 超特大以上が出たリールは、20%でその能力の「〇〇の才」を得る
      homeRunTalentProb: 0.20,
      // 「節目」：小6・中3・高3・大学4年の終わり（ひらめき、克服、継承の抽選をする段階の終わり）
      milestoneStages: ['elementary', 'junior', 'high', 'university'],
      // ひらめき：通常15%、レア5%で得る（貧乏校ではどちらも2倍 → schools.types.poor.inspirationMult）
      inspirationTalentProb: 0.15,
      inspirationRareProb: 0.05,
      // マイナス能力は、同じ節目の抽選で20%の確率で克服して消える（持っているマイナス能力ごとに抽選）
      overcomeProb: 0.20,
      // 節目の抽選の順番（D-026：克服 → ひらめき → 継承。ドラフトの前に行う）。
      // ひらめきで得る能力は、自分の区分の「〇〇の才」（通常）とレア能力のうち、まだ持っていないものから等確率（仮）
    },

    // =====================================================================
    // 企画書：チームメイト ＞ 成長ボーナス（評価ランクの表）、特殊能力の継承（継承率の表）
    // 企画書：バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正の表）
    // =====================================================================
    teammates: {
      maxCount: 3,
      // 評価ランク → 1人あたりの成長ボーナス。D以下は D の値（E・F・G も +1%）。
      // M14（X5、D-151 (5)）：SS（評価 101以上）は S と同じ +5%（バランスは変えない）。
      // M16（Q2、D-184 (2)）：SS は +6%（企画書の成長ボーナスの表。参照モードは +5%）
      bonusByRank: { SS: 0.06, S: 0.05, A: 0.04, B: 0.03, C: 0.02, D: 0.01, E: 0.01, F: 0.01, G: 0.01 },
      // 3人合計の上限（頼れる先輩の+2%を足したあとにも上限をかける。M8：相性の倍率をかけたあとの和にかける）。
      // M16（Q2、D-184 (1)。docs/api.md 20.1）：null は上限なし（M16 の既定。参照モードは M15 の値の0.15）。
      // 読むのは core.teammates.clampBonus・bonusLimit・bonusRangeMax だけ
      bonusCap: null,
      // 企画書：チームメイト ＞ 成長ボーナス（相性の表。M8、D-068。倍率は PO の仮の値）。
      // 1人あたりのボーナス（ランクの値 + 頼れる先輩）にかける。判定は src/engine/teammates.js の matchType：
      //   same       … 守備位置が同じ（投手は 'pitcher' 1つなので速球派・技巧派によらず同じ）
      //   otherField … 野手どうしで守備位置が違う
      //   cross      … 投手と野手
      // label は画面の表示（view.teammateMatchLabel が「label ×倍率」にする）。参照モードでは変えない
      // （sim と参照シミュレーションはボーナスの合計を直接渡すので効かない）
      positionMatch: {
        same: { mult: 1.5, label: '同じポジション' },
        otherField: { mult: 0.75, label: '守備位置が違う' },
        cross: { mult: 0.5, label: '投手と野手' },
      },
      // 大会への効果：地方ベスト8以上の各結果の確率に (1 + perBonus × ボーナス合計) を掛ける。
      // 仮：企画書は「B評価3人（+9%）で約1.4倍、+15%で約1.6倍」とだけ書く（M16 の Q2 で上限はなくなった。上の段の合計が
      // 1を超えるときは下の normalize の 'absorbLoss' で割り戻す）。
      // 式は tools/reference/balance_sim.py の roll_tier（1 + 4 × b）に合わせた（+9%で1.36倍、+15%で1.6倍）
      tournament: {
        perBonus: 4,
        // 確率を上げた分の扱い。
        // 'absorbLoss'：企画書の「その分、地方で敗退が減る」どおり、敗退の確率から引く
        //   （上位の合計が1を超えるときは、上位だけで割り戻して敗退を0にする）
        // 'renormalize'：参照シミュレーションどおり、全体を合計で割り戻す（敗退も上位も縮む）
        // 仮：企画書の文に合わせて 'absorbLoss' を既定にした。参照モードは 'renormalize'
        normalize: 'absorbLoss',
      },
      // 継承率の表
      inherit: {
        baseProb: 0.15,
        samePositionAdd: 0.10, // 自分と同じポジション
        highSchoolDraftedAdd: 0.05, // そのチームメイトが高卒で入団している（拒否してあとで入団した選手は高卒扱いにしない）
        maxPerTeammate: 1, // 1人から受け継ぐのは1プレイに1つまで
      },
      // 企画書：バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正の表）。キーは入団したドラフト。
      // 評価ランク = 総合 + 伸びしろ補正。D-053：指名されなかった選手は保存しないので「指名されなかった −5」はない
      potentialAdjust: {
        high: 8, // 高卒（18歳）
        university: 3, // 大卒（22歳）
        workHigh: 3, // 高卒社会人（21歳）
        workUniv: 0, // 大卒社会人（24歳）
      },
      // 企画書：同じ表の「高卒社会人の22歳は+2、23歳は+1（仮）」（M9、D-075）。入団したときの年齢ごとの値。
      // ここにない年齢は potentialAdjust[種類]（高卒社会人の21歳は +3）
      potentialAdjustByAge: {
        workHigh: { 22: 2, 23: 1 },
      },
      // 企画書：チームメイト ＞ 接待・超接待で作った選手（D-006）
      // 伸びしろ補正が付くのはこのモードで作った選手だけ（それ以外は補正0）
      potentialAdjustModes: ['normal'],
      // 企画書：画面構成・UI ＞ 改善の反映（M13）W1「守備位置の絞り込み」（T-1302、D-121。docs/api.md 16節 M13）。
      // 絞り込みのボタンの並び。判定は view.teammateFilterMatch：
      //   all … すべて（常に入る）／ same … 自分と同じポジション（teammateMatch の type が 'same'。投手どうしは
      //   速球派・技巧派でも同じ）／ positions を持つ区分 … 選手の守備位置（position）が positions にあれば入る。
      // 知らない区分は all として扱う。表示の区分だけで、ゲームの数値・乱数には関わらない（D-115）
      filters: [
        { id: 'all', label: 'すべて' },
        { id: 'same', label: '同じ' },
        { id: 'pitcher', label: '投手', positions: ['pitcher'] },
        { id: 'catcher', label: '捕手', positions: ['catcher'] },
        { id: 'infield', label: '内野', positions: ['first', 'second', 'third', 'short'] },
        { id: 'outfield', label: '外野', positions: ['outfield'] },
      ],
      // 絞り込んだ結果が0人のときの文（W1）
      filterEmpty: 'この守備位置の選手はいません',
      // 「おすすめで選ぶ」のボタンの文字（W1。計算は engine.recommendTeammates）
      recommendLabel: 'おすすめで選ぶ',
    },

    // =====================================================================
    // 企画書：進学先とレギュラー ＞ 進学先の種類、種類ごとの違い、貧乏校の表、レギュラー
    // =====================================================================
    schools: {
      // M15（Y3、D-169。企画書：進学先とレギュラー「候補はいつも4種類すべて（普通・急成長新設・無名・強豪）」、
      // 改善の反映（M15）Y3「並び順はいつも同じ：普通（公立）・急成長新設・無名・強豪」）：候補は4つ。
      // offerOrder があれば候補はその並び（index 0〜3）で、種類を選ぶ乱数を引かない（core.school.rollOffers）。
      // alwaysOffered・randomOfferTypes は offerOrder が null のとき（参照モード：M14 までの「普通が必ず1つと、
      // 残り3種類からランダムに offerCount − 1 個」）に使う
      offerCount: 4,
      offerOrder: ['public', 'rising', 'poor', 'elite'],
      alwaysOffered: 'public',
      randomOfferTypes: ['elite', 'rising', 'poor'],
      // 企画書：進学先とレギュラー ＞ レギュラーとベンチ入り（立場の表。M9、D-074）。
      // 識別子は regular レギュラー / bench ベンチ入り / out ベンチ外（view.roleLabel）
      roles: {
        regular: { label: 'レギュラー' },
        bench: { label: 'ベンチ入り' },
        out: { label: 'ベンチ外' },
      },
      // ベンチ入りの基準の総合 = レギュラーの基準 + benchOffset（全学校共通。企画書「基準−8」、仮）。
      // レギュラーに外れた年に、同じロジスティックの形で判定する。null ならベンチ入りの判定をしない（参照モード）
      benchOffset: -8,
      // M15（Y2、D-168 (2)。docs/api.md 19.1）：段階ごとのベンチ入りの基準の加減（あれば benchOffset より先に使う。
      // benchOffset が null〔参照モード〕なら使わない）。小学だけ。仮の値（T-1501。小学の全部の年でベンチ外を
      // 10% 以下〔企画書 Y2 の目安〕にする向き。T-1503 で測って Y2d を満たすのでそのまま）。参照モードは null（なし）
      benchOffsetByStage: { elementary: -12 },
      types: {
        // regularOffset：レギュラーの基準の総合への加減（null はレギュラー確定）
        // growthRegular / growthBench / growthOut：練習での伸び（レギュラー / ベンチ入り / ベンチ外）（M9、D-074。
        //   企画書 レギュラーとベンチ入り ＞ 学校の表。ベンチ入り・ベンチ外は仮。M8 までの growthBench は「控え・ベンチ外」）
        // scout：スカウト評価の補正
        // tournamentFromYear：公式戦に出られる最初の学年
        public: {
          label: '普通',
          regularOffset: -5,
          growthRegular: 1.1,
          growthBench: 1.0,
          growthOut: 0.8,
          scout: 0,
          tournamentFromYear: 1,
          stars: { regular: 2, growth: 2, tournament: 2, scout: 1 },
        },
        elite: {
          label: '強豪',
          regularOffset: 10,
          growthRegular: 1.4,
          growthBench: 0.9,
          growthOut: 0.3, // D-009：本番値は0.3倍。参照モードは0.5倍（configPatches.reference）
          scout: 2,
          tournamentFromYear: 1,
          stars: { regular: 1, growth: 3, tournament: 3, scout: 3 },
        },
        rising: {
          label: '急成長新設',
          regularOffset: null, // 1年から確定（部員が弱い）
          // T-501：1.2 → 1.3（企画書 バランス設計 ＞ 進学先の選び分け「新設の練習を1.3倍に戻す」。不変条件 I6・I7）
          growthRegular: 1.3,
          growthBench: 1.3,
          growthOut: 1.3, // 確定なので使わない（growthBench と同じ値）
          scout: 1,
          tournamentFromYear: 3, // 1・2年目は公式戦に出られない。3年目から
          // D-021：3年に満たない段階（大卒社会人の2年）では、その段階の最終年から出られる
          // （tournamentFromYear と段階の年数の小さいほうを使う。core.school.tournamentFromYear。
          //   schools.clampTournamentFromYear が false の参照モードでは切り詰めない）
          // T-501（D-045）：growth 2 → 3（練習1.3倍）、tournament 1 → 2（3年目の大会を強くした。出られる年の強さで付ける）
          stars: { regular: 3, growth: 3, tournament: 2, scout: 2 },
        },
        poor: {
          // M11（T-1103、V7・D-111）：画面に出す呼び名は「貧乏」→「無名」（識別子 poor はそのまま）
          label: '無名',
          regularOffset: null, // 1年から確定
          growthRegular: 1.0, // 練習の伸びは毎年 poorLuck の抽選の倍率を使う（yearlyLuck）
          growthBench: 1.0,
          growthOut: 1.0, // 確定なので使わない
          yearlyLuck: true, // 毎年「当たり年」の抽選をする（schools.poorLuck）
          scout: 0,
          tournamentFromYear: 1,
          inspirationMult: 2, // ひらめき2倍
          stars: { regular: 3, growth: 0, tournament: 1, scout: 1 }, // growth 0 は「毎年抽選」
        },
        // 小学：地元の少年野球チーム。勝ち上がりは「普通」と同じ。
        // M9（D-074）：確定でなくなる。レギュラーの基準は regularBase.elementary（加減0）。参照モードは確定（null）
        // M15（Y2、D-168 (1)）：大会は小1から毎年（tournamentFromYear 6 → 1。参照モードは6のまま）。
        // benchTournamentFromYear：ベンチ入り（とベンチ外）が大会の年として扱われる最初の学年。それより前の学年で
        // レギュラーでない年は「その学年の大会はない」と同じ扱い（core.school.tournamentEntry。tournamentSkipped を出さない）。
        // キーのない学校は tournamentFromYear と同じ（ベンチ入りもレギュラーと同じ学年から出る）
        kids: {
          label: '少年野球チーム',
          regularOffset: 0,
          growthRegular: 1.0,
          growthBench: 1.0,
          growthOut: 0.6,
          scout: 0,
          tournamentFromYear: 1,
          benchTournamentFromYear: 6,
        },
      },
      // D-021：公式戦に出られる最初の学年を段階の年数で切り詰めるか（大卒社会人の新設は2年目から出られる）。
      // false は参照シミュレーション（debut 3 のまま。大卒社会人の新設は一度も出られない）に合わせる参照モード用（T-109）
      clampTournamentFromYear: true,
      // 進学先選択の★（docs/api.md 16節の表）は types.<type>.stars にある（1〜3。0 は「毎年抽選」）。
      // ★の決め方（T-501、D-045。値を変えたらこの規則で付け直す。tests/engine/school.test.js で確かめる）：
      // - regular（レギュラー）：regularOffset が null（1年から確定）→ 3、0 以下（基準以下で取れる）→ 2、0 より上 → 1
      // - growth（練習の伸び）：レギュラーのときの倍率 growthRegular で付ける（控え・ベンチ外の損は regular の★で示す）。
      //   1.3 以上 → 3、1.1 以上 → 2、それ未満 → 1。yearlyLuck（毎年抽選）は 0
      // - tournament（大会）：出場した1年あたりの勝ち上がりの強さ ＝ Σ tournament.dist[種類][i] × tiers[i].growth
      //   （チームメイト・特殊能力・下剋上の倍率は入れない）。1.2 以上 → 3、0.6 以上 → 2、それ未満 → 1。
      //   出られない年（新設の「公式戦は3年目から」）は★に入れず、画面の注記で示す（段階ごとに年数が違うため）
      //   いまの値：強豪 1.43（T-1503。前は 1.55）、新設 0.98、普通 0.675、貧乏 0.505（下剋上の2倍は入れない。企画書「弱いが、勝てば下剋上」）
      // - scout（スカウト）：1 + scout（±0 → 1、+1 → 2、+2 → 3）
      //
      // 学校の架空の名前の材料（docs/api.md 16節 schools.namePool、D-011）。
      // 名前 = prefixes から1つ + suffixes[時期] から1つ。時期は timeline.growthPeriodOfStage と同じ
      // （junior / high / university / work）。小学の地元チームは kids の材料を使う。
      // 地名・実在の校名・企業名・球団名を避け、自然や情景の言葉を組み合わせた造語にした（仮）。
      // 同じ候補の3校は prefixes が重ならないように選ぶ
      namePool: {
        prefixes: [
          '翠嶺', '朝凪', '蒼穹', '琥珀', '星屑', '雪割', '風見', '月影',
          '虹橋', '鳴神', '天翔', '光芒', '潮騒', '若獅子', '夕映', '霧笛',
        ],
        // M11（T-1103、V7）：企業チームの末尾から「倶楽部」をなくした（「〇〇クラブ」はクラブチーム＝無名の社会人だけ）
        suffixes: {
          junior: ['中学校', '学園中等部', '学院中学'],
          high: ['高校', '学園', '学院', '学園高校'],
          university: ['大学', '学院大学', '学園大学'],
          work: ['製作所', '工業', '電機'],
        },
        // 種類と時期ごとの末尾の差し替え（M9 の追加、T-918。企画書 テストプレイの反映 U11「貧乏クラブの名前は『〇〇クラブ』」）。
        // ここにない組み合わせ（と null）は suffixes[時期]。差し替えても pick は同じ回数だけ引く（乱数の並びと sim の値を変えない）。
        // M11（T-1103、V7）：公立中学・公立高校・国立大学の名前に私立の付け方（学園・学院・中等部）を使わない
        // （企画書「進学先の種類」：公立中学は「〇〇中学校」、公立高校は「〇〇高校」、国立大学は「〇〇大学」）
        suffixesByType: {
          public: { junior: ['中学校'], high: ['高校'], university: ['大学'] },
          poor: { work: ['クラブ'] },
        },
        kids: {
          prefixes: ['たんぽぽ', 'ひまわり', 'どんぐり', 'つくし', 'かもめ', 'ほたる', 'すずめ', 'こぐま'],
          suffixes: ['少年団', 'ジュニア', 'キッズ', 'ベースボールクラブ'],
        },
      },
      // 進学先の種類の表（段階ごとの呼び名）
      names: {
        public: { junior: '公立中学', high: '公立高校', university: '国立大学', work: '一般企業チーム' },
        elite: { junior: '強豪私立中', high: '強豪私立高', university: '強豪私大', work: '強豪企業チーム' },
        rising: { junior: '新設私立中', high: '新設私立高', university: '新興私大', work: '新興企業チーム' },
        // M11（T-1103、V7・D-111）：表示を和らげた（「貧乏〜」→「無名〜」）。内部の識別子 poor と企画書の本文の
        // 「貧乏校」という呼び方はそのまま
        poor: { junior: '無名私立中', high: '無名私立高', university: '無名私大', work: '無名クラブチーム' },
      },
      // レギュラーの表：基準の総合（普通 = 基準 − 5、強豪 = 基準 + 10）
      regularBase: {
        elementary: 15, // M9（D-074）：小学（少年野球チーム）。企画書の基準の総合の表「小学 15（仮）」
        junior: 30,
        high: 40,
        university: 52,
        workHigh: 42,
        workUniv: 60,
      },
      // レギュラー判定の確率 = 1 / (1 + exp(−(総合 − 学校の基準) / regularLogisticScale))
      // 企画書：基準ちょうどで50%、5上回ると約85%、5下回ると約15%。
      // 3 で +5 → 84.1%、−5 → 15.9%（参照シミュレーションと同じ）
      regularLogisticScale: 3,
      // M15（Y2、D-168 (2)。docs/api.md 19.1。PO の承認 2026-12-16：幅は値として扱う）：段階ごとの基準の総合と幅。
      // regularBaseByYear[stage][学年 − 1] があれば regularBase[stage] より先に使う。
      // regularLogisticScaleByStage[stage] があれば regularLogisticScale より先に使う（ベンチ入りも同じ幅）。
      // 小学だけ。企画書 Y2 の目安（通常・チームメイトなし）：小1の年のレギュラーは天才型8割以上・天才型でない選手5%以下、
      // 小6の年は85〜95%。小1の初期の総合は天才型の中央 26.8・天才型でない選手の中央 16.7（D-166）で、幅3では
      // 両方を同時に満たせないので小学だけ幅を狭くした（D-168 (2)）。仮の値（T-1501）。T-1503 で測って Y2a〜Y2c を満たすのでそのまま（D-173 (1)）。
      // 参照モードは null（なし。regularBase.elementary と regularLogisticScale を使う）
      regularBaseByYear: { elementary: [23, 23, 23, 23.5, 24, 24.5] },
      regularLogisticScaleByStage: { elementary: 1.5 },
      // 企画書：テストプレイの反映（M9）U8「レギュラーもベンチ入りも20%未満の進学先を選ぶときは確認を出す」（M9 の追加、T-918。
      // PM の案を PO が受け入れた値。D-081・D-082 (3)）。view.roleWarning(roleChances)
      roleWarnBelow: 0.2,
      // 貧乏校の表：毎年の練習の伸び。zone は「さらにドパゾーン突入」
      // M15（Y4、D-167 (2)・D-170。企画書：進学先とレギュラー ＞ 貧乏校の表〔5段階〕、改善の反映（M15）Y4）：5段階。
      // 並びは 大当たり年・当たり年・ふつうの年・ハズレ年・大ハズレ年（この順。識別子 jackpot・good・normal・bust・bigBust）。
      // 前の版の3段階の id（jackpot・normal・bust〔外れ年 0.5倍〕）はこの表でそのまま引ける（bust は同じ0.5倍の「ハズレ年」）。
      // 確率と倍率は企画書の仮の値（通常の期待値 0.94。M14 までは 0.92）。
      // T-1503（M15 の調整、D-173 (4)）：大当たり年 1.8 → 2.0倍、ハズレ年 0.5 → 0.45倍（期待値 0.945。不変条件 I6 の
      // 「貧乏の上位5%が普通以上」を戻すため、期待値をほぼ変えずに振れ幅を広げた。確率は企画書の仮の値のまま）。
      // T-1603（M16 の調整、差し戻しの再調整）：大当たり年 2.0 → 1.6倍、当たり年 20% → 15%・1.25 → 1.45倍、ふつうの年 35% → 40%、
      // ハズレ年 0.45 → 0.5倍（期待値 0.945 → 0.9375）。Q3（ドパゾーンの年の保証）で大当たり年（ゾーン突入）が強くなり、
      // 不変条件 I6 の「基準+3以上の帯で無名の指名率が最高にならない」の余裕が消えたため、大当たり年の伸びを当たり年へ回した。
      // 超接待の確率は modes.veryEasy.luck.poorLuckProbs。参照モードは M14 までの3段階（外れ年 0.6）
      poorLuck: [
        { id: 'jackpot', label: '大当たり年', prob: 0.10, growthMult: 1.6, zone: true },
        { id: 'good', label: '当たり年', prob: 0.15, growthMult: 1.45, zone: false },
        { id: 'normal', label: 'ふつうの年', prob: 0.40, growthMult: 1.0, zone: false },
        { id: 'bust', label: 'ハズレ年', prob: 0.30, growthMult: 0.5, zone: false },
        { id: 'bigBust', label: '大ハズレ年', prob: 0.05, growthMult: 0.2, zone: false },
      ],
    },

    // =====================================================================
    // 企画書：大会 ＞ 結果とボーナス、学校ごとの勝ち上がりやすさ
    // =====================================================================
    tournament: {
      // 結果とボーナスの表（5段階、下から順）。growth は全能力の伸び、scout はスカウト評価
      tiers: [
        { id: 'localOut', label: '地方大会で敗退', growth: 0, scout: 0 },
        { id: 'localTop8', label: '地方大会ベスト8', growth: 1, scout: 1 },
        { id: 'localWin', label: '地方大会優勝（全国出場）', growth: 2, scout: 2 },
        { id: 'nationalTop8', label: '全国ベスト8', growth: 4, scout: 3 },
        { id: 'nationalWin', label: '全国優勝', growth: 7, scout: 5 },
      ],
      // 学校ごとの勝ち上がりやすさの表（tiers と同じ順）。kids は「普通」と同じ
      dist: {
        // T-1503（M15 の調整、D-173 (4)）：[0.30, 0.30, 0.25, 0.10, 0.05] → 下の値。全国優勝 5% → 3%（不変条件 I9：
        // 小学の変更で高校の全国3連覇が10万人あたり 13.4人に増えた）、全国ベスト8 10% → 8%（M14 の X5：指名ラインを
        // 上げて大学・社会人へ進む選手が増え、突破が 3% を超えた）。減らした分は地方で敗退・地方ベスト8・地方優勝へ
        // （I6：強豪が基準+3以上の帯で無名を下回らないように）。地方で敗退は 0.28 を残す（上位の合計 0.72 × チームメイト
        // +9% の 1.36 = 0.979 で、D-015 の「+9% では敗退が残る」を保つ。+15% の 1.6 倍では割り戻して敗退0のまま）
        elite: [0.28, 0.32, 0.29, 0.08, 0.03],
        public: [0.55, 0.30, 0.12, 0.025, 0.005],
        // 3年目から。T-501：[0.50, 0.32, 0.14, 0.03, 0.01] → 下の値（企画書 バランス設計 ＞ 進学先の選び分け
        // 「新設3年目の大会を強くする」。地方で敗退を5pt減らし、全国出場・ベスト8・優勝に回した。不変条件 I6・I7）
        rising: [0.45, 0.32, 0.16, 0.05, 0.02],
        poor: [0.65, 0.25, 0.08, 0.015, 0.005],
        kids: [0.55, 0.30, 0.12, 0.025, 0.005],
      },
      // 「地方ベスト8以上」の先頭の段（チームメイトと大舞台の申し子の倍率がかかる段）
      upperFromTier: 1,
      // 企画書：進学先とレギュラー ＞ レギュラーとベンチ入り（M9、D-074）。ベンチ入りは控えとして大会に出て、
      // その大会の伸び（growthMult）とスカウト点（scoutMult。大会の実績）が半分
      bench: { growthMult: 0.5, scoutMult: 0.5 },
      // 下剋上：貧乏校は勝ったときのボーナスが2倍（全国優勝なら全能力+14）。
      // growth は企画書どおり。scout の2倍は企画書に明記がなく、参照シミュレーション（tbm を両方に掛ける）に合わせた仮の値
      upset: { schoolType: 'poor', growthMult: 2, scoutMult: 2 },
      // 企画書：大会 ＞ 結果とボーナス（段階・形式・大会名の表）。
      // 大会名（docs/api.md 16節。D-011：すべて架空。実在の大会名は使わない）。
      // 段階ごとの { format, title, local, national }。format は 'cup' トーナメント / 'league' リーグ戦（M7、D-063）、
      // title は大会のまとめの名前。トーナメントの local・national は地方（地区）大会と全国大会、
      // リーグ戦は前半と後半のリーグの名前（D-065）。社会人は高卒・大卒で同じ大会
      names: {
        // D-029：小学・中学は一般的な語（わかば・あおば）をやめ、実在しにくい造語にした（T-108）
        elementary: { format: 'cup', title: 'ドパっ子杯', local: 'ドパっ子杯 地区大会', national: 'ドパっ子杯 全国大会' },
        junior: { format: 'cup', title: '翔球旗', local: '翔球旗 地区大会', national: '翔球旗 全国大会' },
        high: { format: 'cup', title: '白陽旗', local: '白陽旗 地方大会', national: '白陽旗 全国大会' },
        university: { format: 'league', title: '星彩大学リーグ', local: '星彩大学リーグ 春', national: '星彩大学リーグ 秋' },
        workHigh: { format: 'league', title: '鋼星リーグ', local: '鋼星リーグ 前期', national: '鋼星リーグ 後期' },
        workUniv: { format: 'league', title: '鋼星リーグ', local: '鋼星リーグ 前期', national: '鋼星リーグ 後期' },
      },
      // 企画書：大会 ＞ 結果とボーナス（段の名前の表。段階ごと）。M7、D-063・D-065。
      // tiers と同じ長さ・順。view.tierLabel(tier, stage) が引く。tiers[i].label は段階がわからないときの既定（高校の名前）。
      // 小学・中学は企画書の「『地方大会』を『地区大会』と読み替えます」に合わせる（D-065 (1)、PO 採用）
      tierLabels: {
        elementary: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
        junior: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
        high: ['地方大会で敗退', '地方大会ベスト8', '地方大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
        university: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇'],
        workHigh: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
        workUniv: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
      },
      // view.tierLabel の段がないとき（大会に出ていない）
      noTierLabel: '出場なし',
    },

    // =====================================================================
    // 企画書：進路とドラフト ＞ 指名ライン（通常モード、仮の値）の表、フローチャート
    // =====================================================================
    draft: {
      // 高校ドラフトのあとに進む（指名漏れ・指名を拒否）：ドラフトのときの総合がこれ以上なら大学、未満なら社会人（高卒）（D-030、D-054）
      universityThreshold: 50,
      // 指名ライン（スカウト評価）。モードの draftLineShift を足す
      // T-501：企画書の仮の値 71・68・75・79 から引き上げた（全機能で通常・チームメイトなしの指名率を
      // 試算値の約36%に戻す。不変条件 I1・I2。I4〔大学の境目〕と I10〔ルート間の評価〕の釣り合いを見て年齢ごとに決めた）
      // T-910（M9、D-078 (6)）：高卒社会人 73 → 75（ドラフトが3回になり、大学に進む境目のすぐ下〔高卒社会人へ進む〕の
      // 指名率がすぐ上より大きく高くなった〔不変条件 I4〕。22歳・23歳のラインだけでは接待の I4 に届かなかった）
      // T-1503（M15 の調整、D-173 (2)）：高卒社会人 75 → 78、大学 81 → 84、大卒社会人 86 → 90（高校 77 はそのまま）。
      // M15 の小学の毎年の大会と候補4つで強くなった分を「指名されにくくする」で吸収した（通常・チームメイトなしの指名率を
      // 49.5% → 約37%。I1・N1）。高校を上げると I10〔ルート間の評価〕の幅が広がり、M14 の X5〔突破〕も増えるので、大学・社会人を上げた
      // T-1603（M16 の調整、D-188 (3) ①）：高卒社会人 78 → 80、大学 84 → 86、大卒社会人 90 → 92（高校 77 はそのまま）。
      // M16 の Q3（ドパゾーンの年は特大以上を1本保証）で強くなった分（通常・チームメイトなしの指名率 37.6% → 44.0%）を、
      // T-1503 と同じく大学・社会人側の「指名されにくくする」で吸収した（44.0% → 約37.7%。I1・N1）
      lines: { high: 77, workHigh: 80, university: 86, workUniv: 92 },
      // 企画書：指名ラインの表「社会人（高卒） 21歳・22歳・23歳（3〜5年目の終わり） 75・82・86」（M9、D-075・D-085）。
      // 年齢ごとのライン。ここにない年齢は lines[種類]（高卒社会人の21歳は lines.workHigh）。
      // T-910（D-078 (6)）：76・79 → 82・88（不変条件 I4。1年ごとの伸びより速く上げ、残るほど指名されにくくする）
      // T-916（D-085 の P1 案B）：23歳 88 → 86（年上の大卒社会人24歳の 86 より高くしない。I4 の余裕は2ポイント以上残る）
      // T-1503（M15 の調整）：22歳 82 → 85、23歳 86 → 89（21歳の lines.workHigh と同じく +3。23歳は大卒社会人24歳の 90 より低い）
      // T-1603（M16 の調整）：22歳 85 → 87、23歳 89 → 91（21歳の lines.workHigh と同じく +2。23歳は大卒社会人24歳の 92 より低い）
      linesByAge: {
        workHigh: { 22: 87, 23: 91 },
      },
      // 指名時の年齢（その段階の最初のドラフト。高卒社会人は 3年目 21歳 → 4年目 22歳 → 5年目 23歳。
      // 年齢 = ages[種類] + (学年 − timeline.stages[段階].draftYears[0])）
      ages: { high: 18, workHigh: 21, university: 22, workUniv: 24 },
      // 企画書：進路とドラフト ＞ 戦力外（社会人）（基準の総合の表。M9、D-076。すべて仮）。
      // thresholds[段階][学年 − 1] がその年の終わりの基準。総合（小数のまま）が基準未満なら戦力外で引退。
      // 配列にない学年・段階は判定しない（最後の年はドラフトだけ）。乱数は使わない。
      // modeShift はモードの補正（PO の決定 2026-12-06：指名ラインの補正 −12・−18 の半分。仮）
      // labels は画面に出す言い方（M11、T-1103、V7・D-111）。企画書「戦力外（社会人）」：社会人野球（企業チーム・
      // クラブチーム）はアマチュアで契約はないので、「戦力外通告」「契約更新」とは言わず、チームを離れることは
      // 「退団」、残ることは「残留」と出す。本書と内部の識別子では引き続き「戦力外」（released）と呼ぶ
      release: {
        thresholds: { workHigh: [44, 48, 52, 56], workUniv: [60] },
        modeShift: { normal: 0, easy: -6, veryEasy: -9 },
        labels: { released: '退団', kept: '残留' },
      },
      // 高校ドラフトのあとに進む：総合が universityThreshold 以上なら atOrAbove、未満なら below の段階へ（T-105）
      routeByOverall: { high: { atOrAbove: 'university', below: 'workHigh' } },
      // 総合で分かれないドラフトのあとの行き先（指名漏れで進む・指名を拒否して進む。D-054）。大学ドラフトのあとは社会人（大卒）。
      // 社会人ドラフトは最後（null：選択なし、指名漏れなら引退。D-053）。high は routeByOverall で決まるので null
      nextStageIfUndrafted: { high: null, university: 'workUniv', workHigh: null, workUniv: null },
      // 指名確率 = 1 / (1 + exp(−(スカウト評価 − ライン) / logisticScale))
      // 企画書：ちょうどで50%、+5で約90%、−5で約10%。
      // 2.5 で +5 → 88.1%、−5 → 11.9%（参照シミュレーションと同じ）
      logisticScale: 2.5,
      // 企画書：進路とドラフト ＞ 指名ライン（指名順位の表）。D-002・D-055：指名順位は「スカウト評価 − 指名ライン」で決める。
      // 上から順に見て minMargin 以上ならその順位。minMargin が null の行は「それ未満すべて」（D-055：育成はなく、
      // −3 未満でも6位）
      rankTiers: [
        { minMargin: 8, rank: 1 },
        { minMargin: 5, rank: 2 },
        { minMargin: 3, rank: 3 },
        { minMargin: 1, rank: 4 },
        { minMargin: -1, rank: 5 },
        { minMargin: null, rank: 6 },
      ],
      // 指名順位の表示（docs/api.md 10節 draftRankLabel）：数の順位は rank + rankSuffix、指名漏れは noRankLabel（T-108）
      rankSuffix: '位',
      noRankLabel: '指名なし',
      // D-057：球団名は出さない（D-003 の架空の12球団 teams は M6 で削除）
      // 企画書：進路とドラフト ＞ 指名されたときの伸び（表。D-056、仮の値）。入団したときに全能力に足す量。
      // 添字は rank − 1（1位 +3、2位・3位 +2、4〜6位 +1）。80以上の半減（伸ばす前の値で判定。伸びしろ無限は半減しない）、
      // モードの成長の補正（modes.*.growthMult。大会の伸びと同じ扱い。PO の決定）、モードの上限をかける。
      // チームメイト・成長型の倍率はかけない。拒否したら伸びない。参照モードは全部0
      joinBonusByRank: [3, 2, 2, 1, 1, 1],
      // 企画書：進路とドラフト ＞ ドラフトのあとの選択（表。D-054）。高校・大学のドラフトのあとの選択肢（この並びで画面に出す）。
      // drafted は指名されたとき（入団する / 指名を拒否して進む）、undrafted は指名されなかったとき（やめる / 進む）。
      // 次の段階がないドラフト（社会人）は選択なしで、指名なら join、指名漏れなら retire と同じ流れ
      choices: { drafted: ['join', 'refuse'], undrafted: ['retire', 'continue'] },
      // ルート（入団したドラフトの種類）の表示名。undrafted は引退（結果カード用。docs/api.md 10節 routeLabel、16節）
      routeLabels: { high: '高卒', university: '大卒', workHigh: '高卒社会人', workUniv: '大卒社会人', undrafted: '引退' },
      // 終わり方の文（view.endingLabel。M9、D-076・D-078）。キーは Ending.reason。
      // PO の決定（2026-12-06）：戦力外は「戦力外で引退」、やめたときは「引退を選んだ」、最後のドラフトで指名漏れは
      // 「指名されず引退」。retired は reason のない古い形の引退の既定の文。
      // M11（T-1103、V7・D-111）：released の文を「戦力外で引退」→「退団して引退」に（release.labels と同じ考え）
      endingLabels: { joined: '入団', quit: '引退を選んだ', lastDraft: '指名されず引退', released: '退団して引退', retired: '引退' },
      // ドラフト会議の見出しの言い方（M11、T-1103、V7）。企画書「ドラフト会議」。
      // M10 までは画面が routeLabel（'高卒'）+ 'ドラフト会議' を組み立てて「高卒ドラフト会議」と出していたが、
      // 高卒・大卒はそのドラフトを受ける選手の区分で、会議の名前ではないので、種類を付けずにこの文字を出す
      meetingLabel: 'ドラフト会議',
      // 企画書：テストプレイの反映（M11）V8「『指名を拒否して進む』の説明に、拒否した場合に最後まで指名される
      // 見込みを出す」（T-1106、D-110 (1)。Dopa.engine.refuseOutlook）。
      // 測り方：node tools/sim.mjs --refuse --n 200000 --mode normal,easy,veryEasy（seed 1・チームメイトなし）。
      //   ふだんの自動プレイ（smart。進学先は総合で選び、指名されたら入団、指名漏れなら進む・続ける）と同じ道を
      //   進み、その種類のドラフトで初めて指名された場面だけ「拒否して進む」を選ぶ。そのあとの選択は smart のまま。
      //   chance = その道で最後までにどこかのドラフトで指名されて入団した人数 ÷ その種類のドラフトで指名された人数。
      //   n は測った人数（拒否の場面に来た人数）。回したプレイは1通りにつき20万人。
      // モード別にする理由（PO の決定 2026-12-08）：V8 の趣旨は「見込みを正直に出す」こと。モードで大きく違い
      //   （超接待の高卒は実際98%）、通常の値を全モードに出すと嘘になる。
      // 測った値（2026-12-08、T-1106）。小数第2位（1%きざみ）に丸めた。測定の標準誤差はどれも 0.3pt 以下
      //   高卒   通常 15466/16991 = 91.02% → 0.91 ／ 接待 45037/47626 = 94.56% → 0.95
      //          超接待 86895/89067 = 97.56% → 0.98
      //   大卒   通常 19409/36229 = 53.57% → 0.54 ／ 接待 29759/43149 = 68.97% → 0.69
      //          超接待 15919/20190 = 78.85% → 0.79
      // PO の実測（高卒・通常の拒否400プレイで「最後まで指名されない」が11%＝指名されるのは89%）とおおむね合う。
      // 表示だけの目安で、指名ラインや確率には使わない（調整の対象の値ではない。sim の出力は変わらない）
      // M15（T-1501）：M15 の仕組み（候補4つ、小学の毎年の大会、超接待の寄せ方）を入れた仮の値（調整の前）で測り直した
      //   （2026-12-16、同じ測り方）。
      //   高卒   通常 30795/32067 = 96.03% → 0.96 ／ 接待 62550/64153 = 97.50% → 0.98
      //          超接待 146923/147207 = 99.81% → 0.99（1.00 に丸めると「必ず指名される」と読めるので 0.99 で止めた）
      //   大卒   通常 27732/44021 = 63.00% → 0.63 ／ 接待 45566/60063 = 75.86% → 0.76
      //          超接待 18310/19428 = 94.25% → 0.94
      // T-1503（M15 の調整のあと、2026-12-16、同じ測り方）で測り直した値（下の値）。指名ラインを上げたので下がった
      //   高卒   通常 28774/31575 = 91.13% → 0.91 ／ 接待 64300/69175 = 92.95% → 0.93
      //          超接待 123099/126035 = 97.67% → 0.98
      //   大卒   通常 14773/28539 = 51.76% → 0.52 ／ 接待 27564/43671 = 63.12% → 0.63
      //          超接待 15399/19334 = 79.65% → 0.80
      // T-1603（M16 の Q3 と M16 の調整のあと、2026-12-19、同じ測り方）で測り直した値（下の値）。指名ラインを上げたので下がった
      //   高卒   通常 33450/37702 = 88.72% → 0.89 ／ 接待 73096/80444 = 90.87% → 0.91
      //          超接待 129218/134097 = 96.36% → 0.96
      //   大卒   通常 12197/24000 = 50.82% → 0.51 ／ 接待 23401/38001 = 61.58% → 0.62
      //          超接待 13196/17421 = 75.75% → 0.76
      refuseOutlook: {
        high: {
          normal: { chance: 0.89, n: 37702 },
          easy: { chance: 0.91, n: 80444 },
          veryEasy: { chance: 0.96, n: 134097 },
        },
        university: {
          normal: { chance: 0.51, n: 24000 },
          easy: { chance: 0.62, n: 38001 },
          veryEasy: { chance: 0.76, n: 17421 },
        },
      },
      // 企画書：テストプレイの反映（M11）V8「2年続けて見込みが5%未満なら『もう声はかからない』と言い切る」
      // （T-1106、D-110 (3)。Dopa.engine.continueOutlook の silent）。
      // 今年のドラフトの見込みと来年の見込みがどちらもこの値未満なら silent: true。文は画面が出す
      outlookSilentBelow: 0.05,
      outlookSilentLabel: 'もう声はかからない',
    },

    // =====================================================================
    // 企画書：テストプレイの反映（M11）V9「結果カードに、条件を満たしたときだけ称号の小札」
    // （T-1106、D-107 (2)・D-109。docs/api.md 10節 view.titles、16節 result.titles）
    //
    // バランスには一切触らない。称号は state（phase: 'result'）から読めることだけを条件にし、入団した周回だけでなく
    // 引退・指名漏れの周回でも条件を満たせば出す（V9 の趣旨：63%の周回が何も残さない問題への答え）。
    // 並びがそのまま画面の並び。条件のキー（すべて任意。書いたものだけを見る）：
    //   joined           true なら入団して終わった周回だけ（state.ending.type === 'joined'）
    //   routes           最後に受けたドラフトの種類（state.ending.route）がこの中のどれか（入団に限るなら joined も書く）
    //   draftRankAtMost  指名順位がこの数以下（1がいちばん上）
    //   topTierCount     経歴の中で大会のいちばん上の段（tournament.tiers の最後）だった年が、この数以上
    //   topTierStreak    同じ段階の中で、いちばん上の段が連続してこの年数以上
    //   tierAtLeast      { tier, stages? }：stages のどれかの段階で、大会の段が tier 以上に届いた
    //                    （段の意味は段階で違う〔高校の段2は「地方優勝＝全国出場」、大学の段2は「リーグ2位」〕ので
    //                     段階をしぼれる。stages を省くと全段階）
    //   endingReasons    終わり方（state.ending.reason）がこの中のどれか
    //   minDrafts        その周回で受けたドラフトの数がこの数以上
    //   anyStatAtLeast   いまの能力のどれかがこの値以上
    //   allStatsAtLeast  いまの能力がすべてこの値以上
    //   schoolTypes      { stage, types }：その段階の学校の種類が types の中のどれか
    //   minAbilities     持っている特殊能力の数がこの数以上（M16 の Q4 で持てる数の上限はなくなったが、5のまま。D-186 (3)・D-188 (9)）
    //   genius           true なら天才型だけ
    //   hiddenBy         この称号の条件を満たしているときは出さない（上位の称号に譲る）
    //
    // T-1106 で外した条件（state から読めない。PO が了承）：
    //   「ドパ級を出した」（役は spin イベントにしかなく、state にも保存データにも残らない）、
    //   「弱点克服（マイナス能力を克服）」（克服すると特殊能力の一覧から消え、持っていたことが残らない）。
    //   どちらも state か保存データに記録を足せば入れられるが、M11 は保存の形を変えない（D-109）ので入れない
    //
    // 呼び方（PO の決定 2026-12-08）：全段階を通した「いちばん上の段」の通算は「大会制覇」と呼ぶ
    //   （段2は大学・社会人では「リーグ2位」、段4は「春秋連覇」「前後期完全優勝」なので「全国優勝」は不正確）。
    //   段階ごとの個別の成績の表示は、いままでどおり tournament.tierLabels の段階ごとの名前のまま。
    // 「全国出場」と「不屈」は PO の決定（2026-12-08）で足した。引退した周回でも拾いどころを作るため
    //   （V9 の目標：引退した周回で称号が1つ以上出るのが6〜7割、全体で8割前後。何も出ない周回も2〜3割残す）
    // =====================================================================
    result: {
      // 名鑑の先頭に出す記録の見出し（Dopa.save.rosterRecords の各項目。V9）
      recordLabels: { count: '入団人数', bestOverall: '最高総合', bestRank: '最高順位', championships: '大会制覇' },
      // 結果カードの「更新！」の文（Dopa.view.recordUpdates の各項目。V9。指名漏れの周回でも出す）
      updateLabels: { bestOverall: '最高総合更新！', bestRank: '最高順位更新！', championship: '大会制覇更新！' },
      titles: [
        { id: 'draft1', label: 'ドラ1', note: '1位指名で入団', joined: true, draftRankAtMost: 1 },
        { id: 'highJoin', label: '高卒入団', note: '高校からそのまま入団', joined: true, routes: ['high'] },
        { id: 'threePeat', label: '3連覇', note: '同じ段階で大会のいちばん上を3年続けた', topTierStreak: 3 },
        { id: 'champion', label: '大会制覇', note: '大会でいちばん上の成績を残した', topTierCount: 1, hiddenBy: ['threePeat'] },
        // 中学・高校の段2は「地区／地方大会優勝（全国出場）」。大学・社会人の段2は「リーグ2位」で全国出場では
        // ないので段階をしぼる。小学も段2は全国出場だが、入れると「何も出ない周回」が 17.8% まで下がり
        // （PO の下限は2割）、全国出場が6割の周回に出て軽くなるので外した（T-1106 で測って決めた）
        { id: 'nationalStage', label: '全国出場', note: '全国大会の舞台に立った', tierAtLeast: { tier: 2, stages: ['junior', 'high'] }, hiddenBy: ['threePeat', 'champion'] },
        { id: 'monster', label: '怪物', note: '能力が90以上', anyStatAtLeast: 90 },
        { id: 'allRound', label: 'オールラウンド', note: '全能力が60以上', allStatsAtLeast: 60 },
        { id: 'lateBloom', label: '遅咲き', note: '社会人から入団', joined: true, routes: ['workHigh', 'workUniv'] },
        { id: 'fromNoName', label: '無名校から', note: '無名の高校から入団', joined: true, schoolTypes: { stage: 'high', types: ['poor'] } },
        { id: 'talented', label: '才能の塊', note: '特殊能力を5つ持った', minAbilities: 5 },
        { id: 'genius', label: '天才型', note: '天才型として生まれた', genius: true },
        // 最後のドラフト（高卒社会人の5年目・大卒社会人の2年目）まで受けきって指名されなかった周回。
        // 入団した周回にはほかの称号が出るので、ここは指名漏れで終わった周回だけに出す。
        // minDrafts 4 は「高校で指名漏れ → 高卒社会人で3回受けて5年目まで」の道（自動プレイで引退の 24.3%）。
        // これを付けないと引退した周回の 85.9% に出てしまい（やめずに進むのがふだんの道なので称号にならない）、
        // 「何も出ない周回を2〜3割残す」という PO の条件を満たせないので上げた（T-1106 で測って決めた）
        // 文は条件（minDrafts 4）に合わせる（PO の決定。大卒社会人の道は全部で3回なので、最後まで行っても出ない）
        { id: 'unbroken', label: '不屈', note: '4回のドラフトに挑み、最後まで諦めなかった', endingReasons: ['lastDraft'], minDrafts: 4 },
      ],
    },

    // =====================================================================
    // 企画書：画面構成・UI ＞ 改善の反映（M13）W4「SNS への共有」（D-123。docs/api.md 10節 shareText、16節 M13）
    // 共有する文の言い回し。Dopa.view.shareText が埋めて、終わりに半角の空白と hashtag を付ける。
    // URL は入れない（実行時の location から UI が足す。成果物に外部の URL の文字を入れない決まり）。
    // resultTexts のキーは Ending.reason（joined・quit・lastDraft・released）。retired は reason のない古い形の引退。
    // 埋める名前：{name} 選手名 / {position} 守備位置（player.positions の label）/ {route} 最後に受けたドラフトの区分
    //   （draft.routeLabels。'高卒' など）/ {rank} 指名順位（'2位'）/ {age} 最後に受けたドラフトの年齢 /
    //   {grade} 退団した学年（'社会人2年目'。released だけ）/ {overall} 総合（結果カードと同じ切り捨て）/
    //   {overallRank} 総合のランク（結果カードと同じ）
    // 入団しなかった3つの文は dev-engine の案（T-1306。PO の確認待ち）
    // =====================================================================
    share: {
      titleText: '1タップで1年が進む育成スロット野球『ドパ球』',
      resultTexts: {
        joined: '{name}（{position}）が{route}{rank}指名で入団！ 総合{overall}（{overallRank}）',
        quit: '{name}（{position}）は{age}歳で指名されず、引退を選んだ。 総合{overall}（{overallRank}）',
        lastDraft: '{name}（{position}）は{age}歳の最後のドラフトでも指名されず、引退。 総合{overall}（{overallRank}）',
        released: '{name}（{position}）は{grade}で退団して引退。 総合{overall}（{overallRank}）',
        retired: '{name}（{position}）は引退。 総合{overall}（{overallRank}）',
      },
      hashtag: '#ドパ球',
    },

    // =====================================================================
    // 企画書：難易度モード（モードの表）
    // tripleOrBetterMult：特大以上の確率の倍率 / zoneEnterProb：ドパゾーンに入る確率 /
    // growthMult：成長の補正（スロット・大会とも） / statCap：能力の上限 / draftLineShift：指名ラインの補正
    // 天才型の行は genius にある
    // =====================================================================
    // T-501：指名ラインの補正を接待 −10 → −12、超接待 −16 → −18（不変条件 I2。指名ラインの引き上げに合わせた）
    // T-1405（M14 の X4、D-152）：接待・超接待の能力の上限 85・75 をやめて全モード100（キーは残す。D-149 (2)）。
    //   上限がなくなって上位が伸びた分と目標の差（上位1%〔+9%〕で 通常−接待 3〜5、通常−超接待 6〜8）に合わせて、
    //   成長の補正を接待 0.8 → 0.87、超接待 0.65 → 0.70。接待の指名ラインの補正を −12 → −8（伸びの補正を上げて
    //   指名率が I2 の 80% を超えるのを戻した）。参照モードは M13 までの値のまま（REFERENCE_PATCH。D-149 (1)）
    // M15（Y5、D-171。企画書：改善の反映（M15）Y5「超接待は乱数を良いほうに寄せて、全体をゲタ上げする」。docs/api.md 19.1）：
    //   luck は超接待だけに置く（通常・接待はキーなし＝寄せない）。仮の値（企画書）。T-1503 でも弱めずそのまま。参照モードは null（寄せない）
    //   - regularBaseShift：レギュラーの基準の総合に足す（ベンチ入りの基準も同じだけ動く。小学を含む。確定の学校には関係しない）
    //   - tournamentLowCut：学校の大会の表のいちばん下の段の確率を (1 − cut) 倍にし、減らした分を上の段へ元の比で配る
    //     （そのあとチームメイトと大舞台の申し子の倍率をかける。core.tournament.distFor）
    //   - poorLuckProbs：部費ガチャ（schools.poorLuck）の確率を置き換える（並びは schools.poorLuck と同じ。期待値 1.164。T-1603 の再調整の倍率で計算）
    //   スロット（特大以上2.5倍、ゾーン30%）は今のまま
    // T-1503（M15 の調整、D-173 (3)）：成長の補正を接待 0.87 → 0.85、超接待 0.70 → 0.65（M15 の仕組みで上位が伸び、
    //   上位1%〔+9%〕の差が 通常−接待 2.5・通常−超接待 3.5 に縮んだのを、X4a 3〜5・X4b〔Y5〕6〜8・I3 に戻した。
    //   luck の3つは企画書の仮の値のまま〔弱めていない〕）。接待の指名ラインの補正 −8 → −10（全モード共通の指名ラインを
    //   上げたのと、成長の補正を下げた分で I2 の接待 60〜80% を保つ）
    // T-1603（M16 の調整、D-188 (3) ①②）：成長の補正を超接待 0.65 → 0.66、接待 0.85 → 0.86。指名ラインを上げると通常の選手が
    //   長く育って上位1%〔+9%〕が上がり、X4b〔Y5〕が 8 に近づく（超接待 0.65 のままだと 7.4〜7.9）ので超接待を上げて戻し、
    //   そのぶん縮む 接待 − 超接待（I3 の3以上）を接待を少し上げて保った（X4a 3〜5 の中）。指名ラインの補正は変えていない
    modes: {
      normal: { label: '通常', tripleOrBetterMult: 1.0, zoneEnterProb: 0.12, growthMult: 1.0, statCap: 100, draftLineShift: 0 },
      easy: { label: '接待', tripleOrBetterMult: 1.6, zoneEnterProb: 0.20, growthMult: 0.86, statCap: 100, draftLineShift: -10 },
      veryEasy: {
        label: '超接待',
        tripleOrBetterMult: 2.5,
        zoneEnterProb: 0.30,
        growthMult: 0.66,
        statCap: 100,
        draftLineShift: -18,
        luck: { regularBaseShift: -5, tournamentLowCut: 0.3, poorLuckProbs: [0.20, 0.30, 0.33, 0.15, 0.02] },
      },
    },

    // =====================================================================
    // 企画書：画面構成・UI ＞ 改善の反映（M14）X5「能力突破と SS（通常モードだけ）」（D-151。docs/api.md 18.3・18.4・18.10）
    // - modes：突破するモード（通常だけ）。接待・超接待は100が天井
    // - cap：突破した能力の上限（突破していない能力の上限＝壁は modes[mode].statCap）
    // - role：突破できる大会の立場（レギュラーだけ。ベンチ入りは突破しない）
    // - minTier：段階ごとの境目の段（tournament.tiers の番号。この段以上で突破）。企画書は「トーナメントは全国ベスト4以上、
    //   リーグ戦はリーグ優勝」だが、全国ベスト4の段はゲームにないので、それを含む段3（全国ベスト8／リーグ優勝）を初期値にした。
    //   目安（通常・+9% で突破した選手が全体の 0.5〜3%。D-152）に合わなければ段4に上げる。T-1405 の調整のあとも 1.56% で
    //   目安の中なので、全段階3のまま（D-157 (2)）
    // - label：演出の文字（画面は「限界突破！」と出す）
    // 起きるとき：大会の伸びを足したあと、モード・立場・段がそろえば、壁に届いた（stats[stat] >= statCap）まだ突破して
    // いない能力を能力の並び順にすべて突破させる（core.tournament.breakthroughOf。乱数は引かない）
    // =====================================================================
    breakthrough: {
      modes: ['normal'],
      cap: 120,
      role: 'regular',
      minTier: { elementary: 3, junior: 3, high: 3, university: 3, workHigh: 3, workUniv: 3 },
      label: '限界突破',
    },

    // =====================================================================
    // 企画書：実装方針とMVPスコープ ＞ 技術方針、保存する選手データ、未決事項（保存できる選手の上限、D-008）
    // docs/api.md 11節（T-107）
    // =====================================================================
    save: {
      storageKey: 'dopadama.v1',
      // 企画書：改善の反映（M14）X1・X2、技術方針「保存できる選手は100人まで」（D-153。D-058 の20人から変更）。
      // 上限で止めるのは UI（入団で終わったとき isFull なら「名鑑がいっぱいです」。Dopa.save.isFull・replacePlayer）。
      // addPlayer は今までどおり上限を超えても足す（前の版で超えて残っている名鑑・見本のため）
      maxPlayers: 100,
      storeVersion: 1, // Store.v（保存データ全体の形の版）。違う版は読まない
      playerVersion: 1, // SavedPlayer.v（選手1人の形の版）。能力・総合は stats.min〜stats.max（0〜100）。知らない版の選手は捨てる
      // M14（X5、D-151 (7)。docs/api.md 18.6）：100を超える能力か総合がある選手の SavedPlayer.v。形（キー）は v1 と同じで、
      // 能力・総合を stats.min〜breakthrough.cap（0〜120）で検査する。100以下の選手は今までどおり playerVersion で書く
      breakthroughPlayerVersion: 2,
      statDecimals: 2, // 保存する能力・総合・スカウト評価は小数第2位に丸める
      // 企画書：技術方針（前回の設定。M10、T-1001、D-095、PO の決定 P1・P5）。キーは storageKey + '.' + pref
      // （'dopadama.v1.last'）。version は LastSetup.v（形の版）。違う版は読まない（Dopa.save.parseLastSetup）
      lastSetup: { pref: 'last', version: 1 },
    },

    // =====================================================================
    // 企画書：バランス設計 ＞ 試算の前提（sim の進学先の選び方）
    // 総合 − 基準 が strong 以上なら強豪、rising 以上なら新設、public 以上なら普通、それ未満なら貧乏を
    // 優先し、候補にない場合は preference の順で次に合うものを選ぶ（参照シミュレーションの POL と choose）
    // =====================================================================
    sim: {
      // 自動プレイ（Dopa.sim.autoAction）で作る選手の名前（docs/api.md 12節「選手は名前 'ドパ太郎'」）（T-108）
      autoPlayerName: 'ドパ太郎',
      // 自動プレイの守備位置。null は config.player.positions のキーの seed % 個数 番目（docs/api.md 12節）。
      // 参照モードは野手に固定する（参照シミュレーションは能力6つ。T-109）
      autoPosition: null,
      // Dopa.fixtures.forScreen の teammates・roster で返す見本の選手の数（docs/api.md 12節）（T-108）
      fixtureSampleCount: 6,
      // Dopa.fixtures が「入団で終わる」seed を探す最大の回数（docs/api.md 12節。M6：引退で終わったら seed を1つずつずらす。
      // 通常モード・チームメイトなしの指名率は約36%なので、50回で見つからない確率は 0.64^50 ≒ 2e-10）
      fixtureSearchMax: 50,
      // 見本の選手（Dopa.fixtures.samplePlayers）の名前。i 人目は sampleNames[i % 個数]（D-032：架空の名前でばらけさせる。T-109）。
      // 実在の人物や既存作品の登場人物と重ならない、ゲームの言葉からの造語（8文字以内）
      sampleNames: [
        'ドパ太郎', 'スロ吉', '満塁丸', '快音次郎', 'リール美', 'ゾーン彦',
        '剛球太', '俊足之介', '当たり姫', '大振り蔵', 'ドパ美', '回転寿',
      ],
      // Dopa.sim.overview の行：チームメイトの成長ボーナス 0・0.09・0.15（企画書：難易度モード ＞ 試算の結果）
      overviewTeammateBonuses: [0, 0.09, 0.15],
      // ブラウザの ?sim（docs/api.md 14節・16節）。defaultN は ?sim、screenN は ?screen=sim の1行あたりの人数。
      // stepN は Dopa.sim.overviewJob の step(n) に渡す目安（1回で進める人数。端末で約0.1〜0.3秒）。
      // T-109：2000人×9行は端末で数十秒かかるので1000人に下げ、stepN ずつ分けて進める
      browser: { defaultN: 1000, screenN: 200, stepN: 200 },
      // 分位点（docs/api.md 14節 SimReport.finalOverall の p50・p99。extra.quantiles に p95・p999 も出す）
      quantiles: { p50: 0.5, p95: 0.95, p99: 0.99, p999: 0.999 },
      // 高校入学時の総合（− 高校のレギュラーの基準）の帯（企画書：バランス設計 ＞ 進学先の選び分けの表の行）。
      // 帯は [edges[i], edges[i+1])。表の「−12〜−8」は −12.5 以上 −7.5 未満（小数を取りこぼさないよう 0.5 ずらした）
      entryBandEdges: [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5, 17.5, 100],
      // 大学に進む境目（draft.universityThreshold）の前後の幅（不変条件 I4：総合48〜50と50〜52）
      boundaryWidth: 2,
      // 上位の内訳を出す割合（不変条件 I8 は上位0.1%）
      topShares: [0.001, 0.01],
      schoolChoice: {
        thresholds: { elite: 12, rising: -2, public: -7 },
        preference: {
          elite: ['elite', 'rising', 'public', 'poor'],
          rising: ['rising', 'public', 'elite', 'poor'],
          public: ['public', 'rising', 'poor', 'elite'],
          poor: ['poor', 'public', 'rising', 'elite'],
        },
      },
      // tools/sim.mjs の既定の人数（T-109）。scale で全体を何倍かにできる（--scale）。
      // stage2.n は概要の各行、nBig は I4（通常・接待のチームメイトなし）と I8・I9（通常 +9%）の行、
      // nSchool は I5〜I7 の高校の種類を固定した各種類。
      // nI9 は I9（通常 +9%）の行の人数（D-045：3連覇は10万人に数人のまれな出来事で、12万人では偶然の
      // 不合格が出うるため、I9 だけ50万人で数えて10万人あたりに直す。I3・I8・上位の内訳も同じ行を使うので、
      // それらもこの人数になる。nBig より小さいときは nBig）
      // nRerollBest は参考の「引き直しでいちばんよいもの」の各行の人数（M14 の X3、D-150 (6)。M16 は rerollBest.counts の
      // 回数ごとに1行。不変条件ではない）
      cli: {
        stage1: { n: 15000 },
        stage2: { n: 20000, nBig: 120000, nSchool: 50000, nI9: 500000, nRerollBest: 120000 },
      },
      // 参考の「引き直しでいちばんよいもの」（企画書：改善の反映（M14）X3、D-150 (6)。不変条件ではない）。
      // mode・bonus の行で、最初の抽選と counts の回数の引き直しの中から、天才型 → 初期の総合 →
      // （才の数 − マイナスの数）の順でいちばんよい抽選を選んで続ける（同じなら先の抽選）。ゲームでは前の結果に
      // 戻れないので、引き直しで届く上限の参考。
      // M16（Q1、D-183 (4)。docs/api.md 20.4）：引き直しの回数の上限がなくなったので、counts の回数ごとに1行
      rerollBest: { mode: 'normal', bonus: 0.09, counts: [10, 50] },
      // M16（Q2、D-184 (5)。docs/api.md 20.4）：参考の行（3モード × これらのチームメイトボーナス。指名率・最終総合の
      // p50・p99。合否なし。不変条件の行 overviewTeammateBonuses は変えない）
      referenceTeammateBonuses: [0.25, 0.36],
      // バランス検証の合格基準（docs/dev-plan.md 5節）。T-109
      stage1: {
        draftRateDiff: 0.02, // 指名率の差（各モード × チームメイト +0%・+9%・+15%）が2ポイント以内
        routeOverallDiff: 1.5, // ルート別の指名時の平均総合の差が1.5以内
        p99Diff: 2, // 最終総合の上位1%の差が2以内
        // ルート別の比較は、両方の指名人数がこれ以上の組だけ（少ない組は平均がぶれるので「対象外」）
        minRouteCount: 300,
      },
      invariants: {
        I1: { mode: 'normal', bonus: 0, min: 0.30, max: 0.42 },
        I2: { bonus: 0, easy: { min: 0.60, max: 0.80 }, veryEasy: { min: 0.80 } },
        I3: { bonus: 0.09, order: ['normal', 'easy', 'veryEasy'], minGap: 3 },
        // すぐ上の指名率が、すぐ下より maxDrop（1ポイント）以上低くない
        I4: { modes: ['normal', 'easy'], bonus: 0, maxDrop: 0.01 },
        // 高校入学時の帯（総合 − 基準）：highFrom 以上の帯をまとめて強豪が最高、lowUpTo 以下の帯をまとめて強豪が最低
        I5: { highFrom: 12.5, lowUpTo: -2.5 },
        // 貧乏：最終総合の中央値が普通以下、上位5%が普通以上。fromBand 以上の各帯で指名率が最高（単独）にならない
        // topTolerance：上位5%だけ、貧乏 − 普通 が −topTolerance 以上なら「普通以上」とみなす（M15、D-177。
        // 各5万人の1回の測定のゆれ。差の標準偏差は約0.09。中央値と帯の判定には幅を入れない。測る人数を変えたら見直す）
        I6: { fromBand: 2.5, topTolerance: 0.15 },
        // 普通と急成長新設：どこかの帯で指名率の差が minDiff 以上
        I7: { minDiff: 0.03 },
        // 帯ごとの比較（I5〜I7）は、各種類の人数がこれ以上の帯だけ
        minBandCount: 500,
        I8: { mode: 'normal', bonus: 0.09, topShare: 0.001, minRatio: 10 },
        // 高校での全国大会3連覇の人数（10万人あたり）が max 以下
        I9: { mode: 'normal', bonus: 0.09, wins: 3, per: 100000, max: 5 },
        // 補正後の評価の平均が、高卒・大卒・大卒社会人で maxSpread 以内（通常、チームメイトなし）
        I10: { mode: 'normal', bonus: 0, routes: ['high', 'university', 'workUniv'], maxSpread: 3 },
      },
      // M14 の目標（D-152 (2)(3)。docs/api.md 18.9）。I1〜I10 とは別に数え、tools/sim.mjs の終了コードは両方の合格で0。
      // X4a・X4b：最終総合の上位1%（チームメイト bonus）の 通常 − 接待 が easyGap、通常 − 超接待 が veryEasyGap の範囲
      // X5：mode・bonus の行で、1つ以上の能力が突破した選手の割合が min〜max
      m14Goals: {
        bonus: 0.09,
        easyGap: { min: 3, max: 5 },
        veryEasyGap: { min: 6, max: 8 },
        // M16（D-189、PO の判断・暫定）：X5 の上限を 3% → 4%（企画書の M16 の共通の決まり）
        breakthrough: { mode: 'normal', bonus: 0.09, min: 0.005, max: 0.04 },
      },
      // M15 の目標（D-172 (1)。docs/api.md 19.6）。I1〜I10・M14 の目標とは別に数え、tools/sim.mjs の終了コードは3つとも
      // 全部合格で0。mode・bonus は Y2・Y4・N1 を数える行（通常・チームメイトなし）
      // - Y2a・Y2b：小1の年のレギュラー率（天才型で genius.min 以上、天才型でない選手で nonGenius.max 以下）
      // - Y2c：小6の年のレギュラー率が min〜max
      // - Y2d：小学のどの学年でもベンチ外の割合が max 以下（学年ごとに数え、いちばん大きい学年で判定）
      // - Y4a：部費ガチャの通常の期待値（config の schools.poorLuck から計算）が min〜max
      // - Y4b：部費ガチャの形（D-170）：大ハズレの確率が0より大きく bigBustMax 以下、大当たりの確率が
      //   大当たり・当たり・ふつう・ハズレの中でいちばん小さい、超接待の期待値が通常より大きい
      // - Y5：上位1%（チームメイト bonus）の 通常 − 超接待 が min〜max（M14 の X4b と同じ値）
      // - N1：通常・チームメイトなしの指名率が min〜max（D-087）
      m15Goals: {
        mode: 'normal',
        bonus: 0,
        kidsYear1: { genius: { min: 0.8 }, nonGenius: { max: 0.05 } },
        kidsYear6: { min: 0.85, max: 0.95 },
        kidsOut: { max: 0.1 },
        poorLuckMean: { min: 0.88, max: 0.96 },
        poorLuckShape: { bigBustMax: 0.05, mode: 'veryEasy' },
        veryEasyGap: { bonus: 0.09, min: 6, max: 8 },
        draftRate: { min: 0.35, max: 0.39 },
      },
      // M16 の目標（D-187 (1)・D-188 (2)。docs/api.md 20.4）。I1〜I10・M14・M15 の目標とは別に数え、tools/sim.mjs の終了コードは
      // 4つとも全部合格で0。
      // - Q3：mode・bonus の行で、ゾーンの年のうち判定の対象の年（ケガの年でなく、スピンの前に保証の候補〔上限に届いていない
      //   能力で、特大以上の重みの和が0より大きいもの〕が1つ以上ある年）に、特大以上のリールが1本以上ある割合が zoneHit.min 以上
      m16Goals: { mode: 'normal', bonus: 0, zoneHit: { min: 1 } },
      // M16 の参考の表（合否なし。docs/api.md 20.4。T-1601 で dev-engine が決めた形）：
      // - rows：特殊能力の数の分布とゾーンの年の表を出す行（モード・チームメイトボーナス）
      // - smallGain：保証で置き換えたリールの伸び（gain）がこれ未満なら「小さい」と数える（上限・半減で大伸びに見えない年。
      //   D-188 (2)：+3 未満）
      // - abilityCountTop：特殊能力の数の分布で、この数以上をまとめる（6つ以上。M15 までの上限5の次）
      m16Reference: {
        rows: [{ mode: 'normal', bonus: 0 }, { mode: 'normal', bonus: 0.09 }],
        smallGain: 3,
        abilityCountTop: 6,
      },
    },
  };

  // 参照モード（tools/reference/balance_sim.py に合わせる）の数値の差分（docs/dev-plan.md 5節 段階1、T-109）。
  // - D-009：強豪のベンチ外の伸びは参照モードだけ0.5倍
  // - M9（D-078）：立場はレギュラーとベンチ外の2つ（ベンチ入りの判定なし）、小学は確定、普通のベンチ外は1.0倍、
  //   高卒社会人は3年でドラフトは3年目だけ、戦力外の判定なし（段階1の結果を M8 と同じに保つ）
  // - D-015：チームメイトの大会補正は参照シミュレーションどおり全体を割り戻す
  // - D-016：大会に一度も出なかった段階では学校のスカウト補正を足さない（参照シミュレーションは -3 だけ）
  // - 特殊能力を切る：最初から持つ（天才型のレア、通常、マイナス）・超特大以上での才の獲得・ひらめき・克服・継承の
  //   確率をすべて0にする。特殊能力を1つも持たないので、効果（スロット・ゾーン・大会・スカウト・成長ボーナス）も出ない
  //   （D-028：節目の抽選も切る）
  // - ポジションの初期ボーナスを切る（+5 → 0）
  // - 能力の数：参照シミュレーションは能力6つなので、自動プレイの守備位置を野手（一塁手）に固定する
  // - 初期能力：参照シミュレーションと同じく 5〜25 の小数で引く
  // - D-021：新設の公式戦を段階の年数で切り詰めない（参照シミュレーションでは大卒社会人の新設は大会に出ない）
  // - D-045：T-501 で調整した値は、調整前の値（企画書の試算の前提＝参照シミュレーションの値）に戻す。
  //   段階1は「企画書の試算の前提で移植を確かめる検査」なので、参照モードは調整前の値で回す。
  //   対象：指名ライン（71・68・75・79）、接待・超接待の指名ラインの補正（−10・−16）、新設の練習（1.2倍）、
  //   新設の大会の確率（[.50, .32, .14, .03, .01]）、貧乏校の外れ年（0.6倍）
  // - D-149 (1)（M14）：参照シミュレーションは上限85・75・突破なしの前提のまま。M14 で動く値を M13 までの値に固定する：
  //   接待の statCap 85・growthMult 0.8、超接待の statCap 75・growthMult 0.65、超接待の天才型（prob 0.2・initialBonus 5・
  //   tripleOrBetterMult 1.2。T-1405 で既定値を変えたときだけ効く）、突破なし（breakthrough.modes を空に）
  // - D-169 (4)・D-170・D-171 (6)・D-172 (2)（M15）：M15 で変える値を M14 の値に固定する：候補は3つ（offerOrder: null、
  //   offerCount 3）、小学の大会は小6だけ（tournamentYears [6]、kids.tournamentFromYear 6）、小学の基準・幅・ベンチ入りの
  //   加減は段階ごとの値なし（null）、部費ガチャは3段階（下の poorLuck）、超接待の寄せ方なし（modes.veryEasy.luck: null）。
  //   null は「キーがない」と同じに読む（createConfig の patch はキーを消せないため）
  // - T-1503（M15 の調整）：指名ライン・モードの補正・貧乏校の表はもとから参照の値で上書きしている。新しく動かした
  //   強豪の大会の表（tournament.dist.elite）を企画書の試算の前提の値に固定する（段階1を M15 の前と同じに保つ）
  // - D-181 (3)・D-188（M16。docs/api.md 20.6）：M16 で変える値を M15 の値に固定する：引き直しの上限3（使わないが固定）、
  //   チームメイトの成長ボーナスの合計の上限 0.15、SS +5%、ゾーンの年の保証なし、特殊能力は5つまで
  const REFERENCE_PATCH = {
    player: { positionBonus: 0, initialStatInteger: false, reroll: { max: 3 } },
    zone: { guaranteeTripleOrBetter: false },
    abilities: { maxCount: 5 },
    genius: {
      normal: { startingRareCount: 0 },
      easy: { startingRareCount: 0 },
      veryEasy: { prob: 0.2, initialBonus: 5, tripleOrBetterMult: 1.2, startingRareCount: 0 },
    },
    startingAbilities: { talentProb: 0, minusProb: 0 },
    acquisition: { homeRunTalentProb: 0, inspirationTalentProb: 0, inspirationRareProb: 0, overcomeProb: 0 },
    schools: {
      // M9（D-078）：参照シミュレーションの立場はレギュラーと控えの2つ。ベンチ入りの判定をせず、レギュラーに外れたら
      // ベンチ外（growthOut）にして、M8 までの控えの倍率（普通1.0、強豪0.5〔D-009〕）を growthOut に置く。小学は確定
      benchOffset: null,
      // M15（D-168・D-169・D-171、docs/api.md 19.7）：M15 で変えた値を M14 の値に固定する。候補は3つ（普通＋ランダム2）、
      // 小学の基準・幅・ベンチ入りの加減は段階ごとの値なし、小学の大会は小6だけ
      offerCount: 3,
      offerOrder: null,
      benchOffsetByStage: null,
      regularBaseByYear: null,
      regularLogisticScaleByStage: null,
      types: {
        public: { growthOut: 1.0 },
        elite: { growthOut: 0.5 },
        rising: { growthRegular: 1.2, growthBench: 1.2, growthOut: 1.2 },
        kids: { regularOffset: null, tournamentFromYear: 6 },
      },
      // 配列は丸ごと置き換わるので、外れ年だけでなく3行とも書く（外れ年 0.6 以外は既定値と同じ）
      poorLuck: [
        { id: 'jackpot', label: '大当たり年', prob: 0.15, growthMult: 1.8, zone: true },
        { id: 'normal', label: 'ふつうの年', prob: 0.45, growthMult: 1.0, zone: false },
        { id: 'bust', label: '外れ年', prob: 0.40, growthMult: 0.6, zone: false },
      ],
      clampTournamentFromYear: false,
    },
    // T-1503（M15 の調整、D-172 (2)）：強豪の大会の表は調整の前の値（企画書の試算の前提）に固定する
    tournament: { dist: { rising: [0.50, 0.32, 0.14, 0.03, 0.01], elite: [0.30, 0.30, 0.25, 0.10, 0.05] } },
    // M9（D-078）：高卒社会人は3年で、ドラフトは3年目の終わりだけ（参照シミュレーションと同じ）
    // M15（D-168 (1)）：小学の大会は小6だけ（M14 までの値）
    timeline: { stages: { elementary: { tournamentYears: [6] }, workHigh: { spins: 3, tournamentYears: [1, 2, 3], draftYears: [3] } } },
    // D-056：入団時の伸びは参照シミュレーションにないので0（段階1は伸びなしで比べる）。
    // M9（D-078）：戦力外の判定はしない
    draft: {
      lines: { high: 71, workHigh: 68, university: 75, workUniv: 79 },
      joinBonusByRank: [0, 0, 0, 0, 0, 0],
      release: { thresholds: { workHigh: [], workUniv: [] } },
    },
    modes: {
      easy: { draftLineShift: -10, statCap: 85, growthMult: 0.8 },
      // M15（Y5、D-171 (6)）：超接待の寄せ方なし
      veryEasy: { draftLineShift: -16, statCap: 75, growthMult: 0.65, luck: null },
    },
    breakthrough: { modes: [] },
    teammates: {
      bonusByRank: { SS: 0.05 },
      bonusCap: 0.15,
      tournament: { normalize: 'renormalize' },
      inherit: { baseProb: 0, samePositionAdd: 0, highSchoolDraftedAdd: 0 },
    },
    scout: { noTournamentAddsSchoolScout: false },
    sim: { autoPosition: 'first' },
  };

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function deepFreeze(obj) {
    if (obj !== null && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      for (const key of Object.keys(obj)) deepFreeze(obj[key]);
    }
    return obj;
  }

  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (isPlainObject(v)) {
      const out = {};
      for (const key of Object.keys(v)) out[key] = clone(v[key]);
      return out;
    }
    return v;
  }

  // base に patch を深く重ねた新しいオブジェクトを返す（base と patch は変えない）。
  // 配列は丸ごと置き換える。base にないキーは書き間違いとみなしてエラーにする
  function merge(base, patch, where) {
    const out = clone(base);
    for (const key of Object.keys(patch)) {
      const at = where ? where + '.' + key : key;
      if (!Object.prototype.hasOwnProperty.call(base, key)) {
        throw new Error('config にないキーです: ' + at);
      }
      const b = base[key];
      const p = patch[key];
      out[key] = isPlainObject(b) && isPlainObject(p) ? merge(b, p, at) : clone(p);
    }
    return out;
  }

  // 既定値に patch を順に重ねる（createConfig(Dopa.configPatches.reference, { ... }) のように複数可）
  function createConfig(...patches) {
    let out = clone(DEFAULTS);
    for (const patch of patches) {
      if (patch) out = merge(out, patch, '');
    }
    return deepFreeze(out);
  }

  Dopa.config = createConfig();
  Dopa.createConfig = createConfig;
  Dopa.configPatches = deepFreeze({ reference: clone(REFERENCE_PATCH) });
})(globalThis.Dopa);
