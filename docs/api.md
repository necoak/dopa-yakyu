# エンジンとUIの約束（API）

更新日：2026-12-20（M16 の仕上げ〔T-1612〕：20節を実装に合わせた。補助関数の名前、見本の名前、調整の値、sim の口。19.1・19.7 の部費ガチャを D-192 の値に、超接待の部費の期待値を 1.164 に直した。D-195）。2026-12-19（M16 の回0 の反映〔T-1600 の追記〕：20節に null の読み方の決まり・Q3 の乱数と置き換えの細部・X5 の上限 4%・Q1 の画面の決まりを足した。D-188・D-189）。2026-12-16（M15 の仕上げ〔T-1512〕：19節を実装に合わせた。調整の値、見本の名前、`ui.gacha.benchNoTourFrom`・`ui.veryEasyLuckWords`・`ui.veryEasyLuckNodes`、`stage2` の `m15Goals` の形と PlayerRecord に足したもの、`judge.I6` の幅 `topTolerance` と返す値。D-177・D-178）。2026-12-10（main の M12 のマージの e2e〔T-1326〕で見つかった直しを写した：`ui.playShow.zoneLog` の `at`、期待度の色の台の縁取り `--fx-ring`。D-145 (7)）。2026-12-09（main の M12 のマージ〔T-1324、D-145〕：M12 と M13 の節〔13節・16節・17節〕を両方残し、ドパゾーンの見せ方は M13 の W5 の中央の演出に寄せた〔T-1321 の実装から PM が記入：13節 M12 の Z1〜Z3 をマージのあとの形に書き直し、口と目印を「残した・変えた・なくした」で整理。`.zone-banner`・`ui.playFx.zoneBanner`・`zoneSeen` などと M13 の `[data-flag="zone-spin"]` はなくし、Z1 は `ui.playHud.spinZoneOf`・`showNext`、Z2 は `ui.playFx.zoneNotice`〈`summary` を足した〉と `ui.playShow.arrive(root, ctx, notice)`・`seen`・`markSeen`、Z3 は「ドパゾーン再突入!!」。8節 `zone` の注、12節 M12 の見本の説明、13節の土台の `ZONE_BANNER_MS`・`.play[data-zone-status]`・`.zone-banner` の行、M13 の W5 の口と目印も合わせた〕。その前はこのブランチの M13：M13「改善 Issue の反映（#9〜#14）」の約束を足した〔T-1300、D-114〜D-126〕。T-1302・T-1303 の実装との照合〔D-127〕。T-1305・T-1306 の実装との照合〔D-128・D-129〕。main の M12 とそれより前：M12 の記録 T-1204〔PM。T-1203 の QA 合格のあと、D-113〕：9節 `randomName` の引き方と順送り・M12 の材料の例、12節 M12 の見本9つ、13節 M12 の口と DOM の目印・発表へ進む年の帯は1回だけ。その前は M12 の計画 T-1200〔D-112〕：8節 `spin` の `zoneYears`、9節 `randomName` の `avoid` の配列、13節「ゲームの仕組みの再点検（M12）」〔Z1〜Z3・N1・N3、`playFx.zoneNotice`〕、16節 `player.namePool` の姓80×名60。その前は M11 の計画 T-1100〔17節〕。その前は M10 の T-1001・T-1002 の実装との照合〔PM。PO が受け入れた細部 D-097：`randomName` の avoid、`parseLastSetup` の判定の順と文字列でない値、`lastSetupOf` の null、チームメイトの id の形、社会人の表、`[data-name]` の値〕。その前は M10 の計画 T-1000：おまかせの名前 `randomName`、前回の設定 LastSetup〔`dopadama.v1.last`〕と `Dopa.save` の4つ、`reelLine` の段階ごとの物差し〔`byStage`〕、名前の折れ〔`[data-name]`・`nameFitProblems`〕、M10 の見本と見本の名前。9・10・11・12・13・16節の「M10」と17節。その前は M9 の仕上げ T-915：12節に M9 の画面の口〔`Dopa.ui.tip`・`textSizeProblems`・`playAuto`・`schoolConfirm`・`draftLevelOf` など〕、13節に D-088〜D-092 の反映〔帯の位置と重なり、項目名は12px 以上で可、内訳の注、`tools/shot.mjs` の上限1800秒〕。M9 の PO の決定 D-084：成長型の伏せ方〔`multInfo.growthTypeRevealed`・内訳の行の `hidden`〕、`regularCheck` の `roleChances`、発表の確率とドラフト画面の「ライン」。M9 の追加：D-079 の T-910 の実装との違いの反映と、D-080・D-081 のテストプレイの反映〔伸びの内訳、注目度、ベンチ外のリール、ことばなど。「M9 の追加」の記述〕。M9：D-074〜D-078 の立場の3段階〔レギュラー・ベンチ入り・ベンチ外〕、高卒社会人の最長5年と毎年のドラフト、社会人の戦力外、チームメイトの選んだカードを押して外す。17節。その前は M8：D-067〜D-071 のチームメイトの重複の禁止とポジションの相性、明るい配色、始めるまでの「戻る」。その前は M7：D-061〜D-065 のバージョンの表示、役の格とリールの「今年の成績」、大学・社会人のリーグ戦など）。初版 2026-12-05（T-006）

この文書は、ゲームエンジン（dev-engine、`src/engine/`）と画面（dev-ui、`src/ui/`）のあいだの約束です。M1（本物のエンジン）と M2（仮のエンジン T-201 で作る画面）は、この文書だけを頼りに並行して進めます。

- **変更にはPMの承認が要る。** 変えたい人はPMに「相談」を送る。PMはシニアPMに相談して決め、この文書と末尾の「変更の記録」を更新する（`docs/dev-plan.md` 6節）
- 識別子（モード・段階・学校の種類・能力など）は `src/engine/config.js` の名前を正とする（D-025）。この文書と config.js が食い違ったら config.js が正で、この文書を直す
- ここに書いていない内部の関数や名前（`Dopa.core.*` など）は dev-engine が自由に決めてよい。UI は使わない
- ゲームの規則は企画書（`docs/game-design.md`）と `docs/decisions.md` に従う。この文書は形と順番を決める

## 目次

1. 全体の形
2. 共通の決まり（config、乱数、数値、エラー）
3. 識別子の一覧
4. 状態（state）の形
5. 操作：`newGame` と `step`
6. 局面（phase）と入力待ち（pending）
7. 1年の流れと、イベントが出る順番
8. イベントの一覧
9. 規則の補助関数（`Dopa.engine`）
10. 表示の補助関数（`Dopa.view`）
11. 保存データ（`Dopa.save`、`dopadama.v1`）
12. 画面ID（`?screen=`）と仮の状態（`Dopa.fixtures`、`?seed=`）
13. 画面の土台（`Dopa.ui`）と自己テスト（`?selftest`）の DOM の約束
14. バランス検証の入口（`Dopa.sim`、`?sim`、`tools/sim.mjs`）
15. 仮のエンジン（T-201）の決まり
16. config.js に足すもの
17. 変更の記録
18. M14 の約束（X1〜X5）

## 1. 全体の形

ソースはモジュールではなく、`globalThis.Dopa` という1つの名前空間に登録する普通のスクリプトです（`docs/dev-plan.md` 8節）。読み込み順は `src/engine/order.json` → `src/ui/order.json`。

| 名前 | 持ち主 | 中身 |
| --- | --- | --- |
| `Dopa.config`、`Dopa.createConfig`、`Dopa.configPatches` | dev-engine | ゲームの数値（T-007 で作成済み） |
| `Dopa.engine` | dev-engine | 状態と操作（`newGame`、`step`）と、規則の補助関数 |
| `Dopa.view` | dev-engine | 表示の補助関数（ランク、km/h、学年の呼び名など）。規則は持たない |
| `Dopa.save` | dev-engine | 保存データの形の作成・読み込み・追加・削除（純粋な関数）。localStorage には触らない |
| `Dopa.fixtures` | dev-engine | `?screen=` で画面を直接開くときの仮の状態 |
| `Dopa.sim` | dev-engine | 多数回の自動プレイ（`?sim` と `tools/sim.mjs` で共通） |
| `Dopa.ui` | dev-ui | 画面の登録と切り替え、自己テスト |

UI の基本の動き：

```js
let { state, events } = Dopa.engine.newGame({ seed, now: Date.now() });
// state.pending を見て入力を集め、行動（action）を作る
({ state, events } = Dopa.engine.step(state, { type: 'chooseMode', mode: 'normal' }));
// events を順に演出し、終わったら state.phase に対応する画面を描く
```

UI は `state` を読むだけで、書き換えない。localStorage の読み書き（try/catch で包む）は UI が受け持ち、形は `Dopa.save` に任せる。

## 2. 共通の決まり

### config の受け渡し

- エンジンの関数（`Dopa.engine`、`Dopa.view`、`Dopa.save`、`Dopa.fixtures`、`Dopa.sim`）はすべて、**最後の引数**で config を受け取る。省略したら `Dopa.config`
- 1回のプレイでは、`newGame` と、そのあとのすべての `step` に同じ config を渡す（state は config を持たない）
- 参照モードは `Dopa.createConfig(Dopa.configPatches.reference)` で作った config を渡す
- UI は通常、config を渡さない（`Dopa.config` を使う）。表示用の名前（`config.modes[id].label` など）は UI が `Dopa.config` から直接読んでよい

### 純粋さと乱数

- `newGame` と `step` は純粋な関数。引数の state を書き換えず、新しい state を返す。同じ state・同じ action・同じ config なら、必ず同じ結果（state と events）になる
- 乱数の状態は `state.rng` に入れる（JSON にできる値。中身はエンジンだけが読む）。`Math.random` と時刻は使わない
- state は `JSON.parse(JSON.stringify(state))` で写しても、そのまま続きを遊べる（関数、`undefined`、`NaN`、`Infinity`、循環参照を入れない）
- 例外：作成日時。エンジンは時刻を読まないので、UI が `newGame({ now })` で渡す

### 数値（D-022）

- 能力は内部では小数のまま持つ。初期能力は整数
- 規則（レギュラー判定、大学へ進む境目、スカウト評価、指名確率など）は小数のまま計算する
- 画面に出すときは切り捨て（`Math.floor`）。ランクも切り捨てた値で決める（79.9 は A）
- 確率と倍率は小数（12% は 0.12）

### エラー

- `step` に、いまの `state.pending.type` と違う種類の行動や、形の正しくない行動を渡すと、例外（`Error`）を投げる。state は変わらない
- 例外には `code` を付ける：`'BAD_PHASE'`（いまは受け付けない種類）、`'BAD_ACTION'`（中身が正しくない。名前が長すぎる、候補にない番号など）
- UI は `state.pending` に書かれた種類の行動だけを送る。名前の確かめには `Dopa.engine.validateName` を先に使う

## 3. 識別子の一覧

config.js の名前と同じ（D-025）。

| 種類 | 識別子 | config.js の場所 |
| --- | --- | --- |
| モード | `normal` 通常 / `easy` 接待 / `veryEasy` 超接待 | `modes` |
| 段階 | `elementary` 小学 / `junior` 中学 / `high` 高校 / `university` 大学 / `workHigh` 社会人（高卒） / `workUniv` 社会人（大卒）（M9：`workHigh` は最長5年。D-075） | `timeline.stages` |
| 学校の種類 | `public` 普通 / `elite` 強豪 / `rising` 急成長新設 / `poor` 貧乏 / `kids` 小学校の地元チーム（M9：確定でなくなり、レギュラーとベンチ入りの判定がある。D-074） | `schools.types` |
| 立場（M9、D-074） | `regular` レギュラー / `bench` ベンチ入り / `out` ベンチ外 | `schools.roles` |
| 投手か野手か | `pitcher` / `batter` | `player.positions[*].kind` |
| 守備位置 | `pitcher` 投手 / `catcher` 捕手 / `first` 一塁手 / `second` 二塁手 / `third` 三塁手 / `short` 遊撃手 / `outfield` 外野手 | `player.positions` |
| 投手の型 | `power` 速球派 / `finesse` 技巧派 | `player.pitcherStyles` |
| 能力（野手） | `contact` ミート / `power` パワー / `speed` 走力 / `arm` 肩力 / `defense` 守備 / `eye` 選球眼 | `player.stats.batter` |
| 能力（投手） | `velocity` 球速 / `control` 制球 / `stamina` スタミナ / `breaking` 変化球 / `stuff` 球威 | `player.stats.pitcher` |
| チームメイトの相性（M8、D-068） | `same` 同じポジション / `otherField` 野手どうしで守備位置が違う / `cross` 投手と野手 | `teammates.positionMatch` |
| 成長型 | `early` 早熟 / `normal` 普通 / `late` 晩成 | `growthTypes` |
| スロットの役 | `miss` 伸びなし / `grounder` 小 / `single` 中 / `double` 大 / `triple` 特大 / `homeRun` 超特大 / `grandSlam` ドパ級（M7、D-062：表示の名前だけ格に変えた。id は打球の名前のまま残す） | `slot.outcomes` |
| 大会の結果（段） | 0 `localOut` 地方で敗退 / 1 `localTop8` 地方ベスト8 / 2 `localWin` 地方優勝 / 3 `nationalTop8` 全国ベスト8 / 4 `nationalWin` 全国優勝（id は高校の名前のまま。表示の名前は段階ごとに `tournament.tierLabels[stage]`、大学・社会人はリーグ戦の順位。M7、D-063） | `tournament.tiers`（並びの番号が段） |
| 貧乏校のその年 | `jackpot` 大当たり年 / `normal` ふつうの年 / `bust` 外れ年 | `schools.poorLuck` |
| ドラフトの種類・ルート | `high` 高卒 / `university` 大卒 / `workHigh` 高卒社会人 / `workUniv` 大卒社会人（M9：`workHigh` は3・4・5年目の終わりに毎年。ドラフトのある学年は `timeline.stages.<段階>.draftYears`。D-075） | `draft.lines` |
| 終わり方の理由（M9、D-076・D-078） | `joined` 入団 / `quit` 指名漏れのあとに「やめる」を選んだ / `lastDraft` 最後のドラフト（社会人）で指名漏れ / `released` 戦力外 | `draft.endingLabels` |
| 特殊能力（通常） | `talent:<能力>`（例：`talent:power` 長打の才）。11種 | `abilities.talent.names` |
| 特殊能力（レア） | `practiceDemon` 練習の鬼 / `bigStage` 大舞台の申し子 / `scoutFavorite` スカウト注目株 / `zoneBody` ゾーン体質 / `limitless` 伸びしろ無限 / `reliableSenior` 頼れる先輩 | `abilities.rare` |
| 特殊能力（マイナス） | `injuryProne` ケガがち / `chokes` 本番に弱い / `streaky` 波が大きい / `plateau` 伸び悩み | `abilities.minus` |

能力の並び（リールの並び、表示の並び）は `config.player.stats[kind]` の順。

## 4. 状態（state）の形

```js
State = {
  v: 1,                      // 状態の形の版
  seed: 12345,               // newGame の seed（0〜4294967295 の整数に直したもの）
  rng: { /* 乱数の状態。エンジンだけが読む */ },
  createdAt: 1764900000000,  // newGame の now（ミリ秒）。省略時は 0
  phase: 'spin',             // 6節
  pending: { type: 'spin', reels: 6 },  // 6節。phase が 'result' のときは null
  mode: 'normal',            // モード。モード選択の前は null
  player: Player | null,     // 選手作成の前は null
  teammates: TeammateEntry[],// 連れていくチームメイト（0〜3人）
  teammateBonus: 0.09,       // 成長ボーナスの合計（上限15%を適用したあと、0〜0.15）
  career: Career | null,     // 小1が始まる前は null
  result: SavedPlayer | null,// 入団して終わったら入る（11節の形）。引退（D-053・D-054）は null（M6）
  ending: Ending | null,     // phase が 'result' になったら入る、1プレイの終わり方の要約（下記。M6）
  setup: { playerId: 'p3k9x0a2', teammateBonus: null, prev: null },  // エンジンだけが読む（下記）。UI は読まない（M8：prev を足した）
}

Player = {
  id: 'p3k9x0a2',            // 'p' で始まる英数字。newGame の opts.id、なければ乱数で決める
  name: 'ドパ太郎',
  kind: 'batter',            // 'batter' | 'pitcher'
  position: 'short',
  pitcherStyle: null,        // 投手なら 'power' | 'finesse'、野手は null
  growthType: 'late',        // 最初から決まっている。growthTypeRevealed が false の間、UI は見せない
  growthTypeRevealed: false, // 中学の終わりに true になる
  genius: false,             // 天才型か（超接待の天才型も true。中身の違いは mode で分かる）
  initialStats: { contact: 17, power: 9, ... },   // 作成時の能力（整数）
  stats: { contact: 23.4, power: 12.0, ... },     // いまの能力（小数あり、0〜モードの上限）
  abilities: AbilityEntry[], // 持っている特殊能力（最大5つ、得た順）
}

AbilityEntry = {
  id: 'talent:power',        // 3節の識別子
  kind: 'talent',            // 'talent' | 'rare' | 'minus'
  source: 'homeRun',         // 'start' 作成時 | 'homeRun' 超特大以上（id は M7 でも変えない） | 'inspiration' ひらめき | 'inherit' 継承
  from: null,                // 継承なら { id, name }（チームメイト）、ほかは null
  stage: 'junior', year: 2,  // 得た段階と学年（作成時は stage: null, year: 0）
}

TeammateEntry = {
  id, name, kind, position,  // 保存データ（SavedPlayer）から写す
  abilities: ['bigStage', 'talent:arm'],  // 保存データの特殊能力の識別子
  highSchoolDrafted: true,   // 高卒で指名されたか（継承率+5%）
  eval: TeammateEval,        // 9節 teammateEval の戻り値（相性の前）
  match: TeammateMatch,      // 9節 teammateMatch の戻り値（自分とのポジションの相性と、かけたあとのボーナス。M8、D-068）
  inherited: null,           // このプレイで受け継いだ特殊能力の識別子。1人1つまで
}

Career = {
  stage: 'high',             // いまの段階
  year: 2,                   // その段階の何年目か（1始まり）
  spin: 11,                  // 通算で何年目か（小1が1。いまの年を含む。最大18）
  school: School,            // いまの所属
  regular: true,             // レギュラーか（一度取れば段階の終わりまで外れない）。M9：role === 'regular' と同じ値（互換のために残す）
  role: 'regular',           // M9（D-074）：今年の立場 'regular' | 'bench' | 'out'。確定の学校は常に 'regular'
  zoneYears: 0,              // ドパゾーンの続いている年数（0 はゾーン外、最大3）
  zoneRun: null,             // M13（W5、D-122）：ゾーン中は { years, bigHits, gain }（そのゾーンのスピンの年数・超特大以上のリールの数・スロットの伸びの和）、ゾーン外は null。
                             //   enter で { years: 0, bigHits: 0, gain: 0 } にし、ゾーン中のスピンのたびに足す。end の summary に写して null に戻す。乱数は引かない。保存データには入れない
                             //   （T-1306：作る・足す・写すのはエンジン内部の core.zone.newRun・addSpin・summaryOf〔game.js から呼ぶ〕。UI は使わない）
  luck: null,                // 今年の貧乏校の当たり年（'jackpot' | 'normal' | 'bust'）。貧乏校以外は null
  stages: StageRecord[],     // 通った段階の記録。最後の要素がいまの段階
}

School = {
  type: 'elite',             // 学校の種類
  stage: 'high',
  name: '青嵐学園',           // 架空の名前（乱数で決める。実在の名前は使わない）
  label: '強豪私立高',        // config.schools.names の呼び名（kids は config.schools.types.kids.label）
}

StageRecord = {
  stage: 'high',
  school: School,
  regularYear: 1,            // レギュラーを取った学年。取れていなければ null
  years: YearRecord[],       // その段階で始まった年の記録
  bestTier: 3,               // その段階の大会の最高成績（段 0〜4。立場によらない）。一度も出ていなければ -1
  tournamentScout: null,     // 段階が終わったときに確定する「大会の実績」のスカウト点（下記）。終わるまで null
                             // M9（D-079 (4)・D-083）：高卒社会人の3・4年目のドラフトで指名されて入団したときは stageEnded を出さないので
                             // null のまま（保存データの経歴も null）。その段階の大会の実績は draft.scout.tournament（DraftResult の ScoutBreakdown）から読む
  draft: DraftResult | null, // その段階で受けた最後のドラフトの結果（なければ null）
  drafts: DraftResult[],     // M9（D-075）：その段階で受けたドラフトの全部（古い順）。高卒社会人は最大3つ、ほかは0か1つ。
                             // 最後の要素は draft と同じ中身
}

YearRecord = {
  year: 1,
  spin: 10,
  regular: true,             // その年のスピンの時点でレギュラーだったか（M9：role === 'regular' と同じ）
  role: 'regular',           // M9（D-074）：その年の立場 'regular' | 'bench' | 'out'
  luck: null,                // 貧乏校の当たり年
  zone: false,               // その年がドパゾーン中だったか
  injured: false,            // ケガがちで全リールが伸びなしになったか
  tier: 2,                   // その年の大会の結果（段）。出ていなければ null（ベンチ入りで出た大会も入る）
  release: ReleaseCheck | null,  // M9（D-076）：その年の終わりの戦力外の判定（下記）。判定しなかった年は null
}

ReleaseCheck = {             // M9（D-076）。releaseCheck イベントと同じ中身（type を除く）
  stage: 'workHigh',
  year: 2,                   // その段階の何年目の終わりか
  age: 20,                   // その年の年齢（draft.ages[段階のドラフト] + (year − draftYears[0])。高卒社会人の2年目は20歳）
  overall: 49.3,             // 判定に使った総合（その年の大会・スピンのあと。小数のまま）
  threshold: 48,             // その年の基準（draft.release.thresholds[stage][year − 1] + draft.release.modeShift[mode]。D-079）
  released: false,           // overall < threshold なら true（戦力外で引退）
}

DraftResult = {
  kind: 'high',              // ドラフトの種類
  year: 3,                   // M9：その段階の何年目の終わりのドラフトか（高卒社会人は 3・4・5）
  age: 18,                   // M9：高卒社会人は 21・22・23（年ごと）
  scout: ScoutBreakdown,     // 9節
  line: 71,                  // 指名ライン（モードの補正を足したあと）。M9：年齢ごとのライン（draft.linesByAge）があればそれを使う
  chance: 0.62,              // 指名される確率
  drafted: true,
  rank: 3,                   // 指名順位 1〜6、指名漏れは null（D-002、D-055：育成はない。差が −3 未満でも6位）
  decision: null,            // そのドラフトのあとの選択（M6、D-054）：'join' 入団 / 'refuse' 指名を拒否して進む /
                             // 'retire' やめる・引退 / 'continue' 次の進路へ進む（M9：高卒社会人の3・4年目は次の年へ続ける）。選ぶまでは null
                             // （draft イベントの写しは常に null。社会人のドラフトは、指名なら自動で 'join'、
                             //   最後のドラフトの指名漏れと戦力外なら自動で 'retire'、高卒社会人の3・4年目で残ったら選ぶ）
}
// D-057：球団（team）は廃止。config.draft.teams もない

Ending = {                   // M6。1プレイの終わり方の要約（入団・引退のどちらでも入る）
  type: 'joined',            // 'joined' 入団（保存する） / 'retired' 引退（保存しない。D-053・D-054）
  reason: 'joined',          // M9（D-078）：'joined' 入団 / 'quit' 指名漏れのあとに「やめる」 / 'lastDraft' 最後のドラフト（社会人）で指名漏れ /
                             // 'released' 戦力外（D-076）。type が 'joined' なら reason も 'joined'
  release: null,             // M9：戦力外で終わったとき、その ReleaseCheck（released: true）。ほかは null
  saved: true,               // 保存する選手か（type が 'joined' のときだけ true。state.result があるのと同じ）
  stage: 'high',             // 終わった段階
  route: 'high',             // 最後に受けたドラフトの種類（引退でも入る）。M9：社会人で最初のドラフトの前に戦力外になったら、
                             // その前に受けたドラフト（高卒社会人なら 'high'、大卒社会人なら 'university'）
  drafted: true,             // 最後に受けたドラフトで指名されたか（joined なら true、retired なら false）
  draftRank: 3,              // 1〜6。引退は null
  draftAge: 18,              // 最後に受けたドラフトの年齢（M9：高卒社会人は 21・22・23）
  joinBonus: 2 | null,       // 入団時の伸びの量（D-056。モードの補正・半減・上限の前）。引退は null
  joinGrowth: 1.6 | null,    // 入団時の伸びのモードの補正のあとの値（joinBonus × modes[mode].growthMult。半減・上限の前。D-056・D-059）。引退は null
  overall: 66.4,             // 終わったときの総合（入団時の伸びのあと。小数のまま）
  refused: [ { kind: 'high', rank: 5 } ],  // このプレイで拒否した指名（古い順）。なければ空
}
```

**大会の実績のスカウト点（`tournamentScout`）**：段階の中で一度でも大会に出たら（M9：レギュラーかベンチ入りで）、出た大会ごとの「その段のスカウト点 × 下剋上の倍率（貧乏校だけ2倍） × 立場の倍率（ベンチ入りは `tournament.bench.scoutMult`＝0.5、レギュラーは1）」の最大（M8 までは「最高成績の段のスカウト点 × 下剋上」。立場の倍率がないので同じ値）。一度も出なかったら −3（D-016）。学校のスカウト補正はどちらの場合も別に足す（9節 `scoutBreakdown`）。ただし参照モードでは、一度も出なかったときに学校のスカウト補正を足さない（参照シミュレーションに合わせる。D-016）。段階の途中のドラフト（高卒社会人の3・4年目。M9）と `scoutBreakdown` は、その時点までの大会で同じ計算をする。

**`setup`（エンジンだけが読む。D-033）**：`newGame` の opts から決めた値。UI は読まない（選手を作ったあとの `state.player.id` だけを使う）。

- `playerId`：選手を作る前の選手ID。`newGame` の `opts.id`、なければ乱数で決めた ID。`createPlayer` でこの ID を使う
- `teammateBonus`：sim 専用の成長ボーナスの固定値。`opts.teammateBonus` を 0〜0.15 に収めた値、指定がなければ `null`。相性の倍率をかけたあとの合計として扱う（M8 でも意味は同じ）
- `prev`（M8、D-070・D-071）：`back` で戻る先の state（1つ前の局面の State を丸ごと）。`chooseMode` のときに直前の state（`phase: 'mode'`）を、`createPlayer` のときに直前の state（`phase: 'create'`。その `setup.prev` も入ったまま）を入れる。入れ子は最大2段。`newGame` の直後と `chooseTeammates` のあと（1年目が始まったあと）は `null`。JSON にできる値なので、state を写しても戻れる

**`result` と `ending`（M6、D-053・D-054）**：`phase: 'result'` になったら `ending` は必ず入る。`result`（SavedPlayer）は入団したとき（`ending.type === 'joined'`）だけ入り、引退（社会人で指名されなかった、または高校・大学で指名されずに「やめる」を選んだ）は `null`。引退した選手は保存せず、チームメイトにもできない。結果カードは引退でも `state.player`・`state.career`・`state.ending` で描ける。

## 5. 操作：`newGame` と `step`

### `Dopa.engine.newGame(opts, config?)` → `{ state, events }`

| opts のキー | 必須 | 中身 |
| --- | --- | --- |
| `seed` | 必須 | 整数。`>>> 0` で 0〜4294967295 に直して使う。有限の number（`typeof` が `'number'`）でなければ `BAD_ACTION`（`''`・`true`・`'12'`・`NaN` なども拒む。D-042） |
| `now` | 任意 | 作成日時（ミリ秒）。省略時は 0。UI は `Date.now()` を渡す |
| `id` | 任意 | 選手のID。省略時は乱数で決める（同じ seed なら同じID）。`'p'` で始まる2文字以上の文字列でなければ `BAD_ACTION` |
| `teammateBonus` | 任意（sim 専用） | 成長ボーナスの合計を直接決める（0〜0.15 に収める。有限の数でなければ `BAD_ACTION`）。指定すると、チームメイト選択で誰も選ばなくてもこの値を使う。UI は使わない |

返す state は `phase: 'mode'`、`events` は空の配列。

### `Dopa.engine.step(state, action, config?)` → `{ state, events }`

行動（action）の種類は、`state.pending.type` と同じ名前です。

| action | 形 | 受け付ける phase |
| --- | --- | --- |
| モードを選ぶ | `{ type: 'chooseMode', mode: 'normal' }` | `mode` |
| 選手を作る | `{ type: 'createPlayer', name: 'ドパ太郎', position: 'short' }` | `create` |
| チームメイトを選ぶ | `{ type: 'chooseTeammates', teammates: SavedPlayer[] }`（0〜3人。M8：同じ選手〔同じ `id`〕を2つ以上の枠に入れると `BAD_ACTION`。D-067） | `teammates` |
| 進学先を選ぶ | `{ type: 'chooseSchool', index: 0 }`（`pending.offers` の番号） | `school` |
| スピンする | `{ type: 'spin' }` | `spin` |
| 大会を戦う | `{ type: 'playTournament' }` | `tournament` |
| ドラフト会議 | `{ type: 'draft' }` | `draft` |
| 1つ前に戻る（M8、D-070） | `{ type: 'back' }` | `create`・`teammates`（`pending.canBack` が true のときだけ） |
| ドラフトのあとの選択（M6、D-054） | `{ type: 'decideDraft', choice: 'join' }`（`choice` は `pending.options` のどれか：`'join'` 入団する / `'refuse'` 指名を拒否して次の進路へ進む / `'retire'` やめる / `'continue'` 次の進路へ進む〔M9：高卒社会人の3・4年目は同じ段階の次の年へ続ける〕。options にない choice は `BAD_ACTION`） | `draftChoice` |

- `createPlayer` の名前は `validateName` で整えたもの（前後の空白を除く）を使う。空、`config.player.nameMaxLength`（8）文字を超える、または制御文字を含むと `BAD_ACTION`。文字数は `Array.from(name).length` で数える
- `chooseTeammates` の各要素は 11節の SavedPlayer。エンジンは必要な項目を `state.teammates` に写す（元の配列は保持しない）。人数が `config.teammates.maxCount`（3）を超える、配列でない、形の正しくない選手が入っている、同じ `id` の選手が2人以上いる（M8、D-067）ときは `BAD_ACTION`（11節）。各人の相性は `state.player` と比べて決め（9節 `teammateMatch`）、`state.teammateBonus` は相性をかけたあとの合計に上限をかけた値（`teammateBonusTotalFor(state.player, teammates)` と同じ。sim の固定値があればそちら）
- `back`（M8、D-070・D-071）：`state.setup.prev` をそのまま（写して）新しい state として返す。戻った state は、その局面に最初に来たときの state と JSON で同じ（乱数の状態・選手ID・モード・`setup.prev` を含む）。だから戻ってから同じ行動を送れば同じ結果（同じ選手）になる。events は `[{ type: 'wentBack', from, to }]`。`pending.canBack` が true でない局面（`mode`、1年目が始まったあとのすべて）で送ると `BAD_PHASE`（state は変わらない）。`pending.canBack` が true でも `state.setup.prev` がない（null や object でない。壊れた state など）ときも `BAD_PHASE`（state は変わらない。T-801、PO が受け入れ。D-073）
- `step` は、次にプレイヤーの入力が要るところまで進め、その間に起きたことを `events` に順に入れて返す

- **M14（X3）**：行動 `reroll`（抽選の引き直し）、pending `chooseTeammates` の `rerollsLeft`・`rerollsMax`、`back` で `setup.draws` を持ち越す決まりは **18.2節**

## 6. 局面（phase）と入力待ち（pending）

| phase | pending | 対応する画面 | 次へ |
| --- | --- | --- | --- |
| `mode` | `{ type: 'chooseMode', modes: ['normal', 'easy', 'veryEasy'] }` | `mode` | `create` |
| `create` | `{ type: 'createPlayer', positions: ['pitcher', 'catcher', …], nameMaxLength: 8, canBack: true }` | `create` | `teammates` / `mode`（`back`） |
| `teammates` | `{ type: 'chooseTeammates', max: 3, canBack: true }` | `teammates`（`back` の前の「抽選の結果」は `create` 画面。下記） | `spin`（小1が始まる） / `create`（`back`） |
| `school` | `{ type: 'chooseSchool', stage: 'high', offers: SchoolOffer[] }`（3つ） | `school` | `spin` |
| `spin` | `{ type: 'spin', reels: 6 }`（野手6、投手5） | `play`（直前の events に `regularCheck`、または `luck` が `jackpot`・`bust` の `poorLuck` があれば先に `regular`。D-032） | `tournament` / `spin` / `school` / `draft` / `result`（M9：社会人の戦力外） |
| `tournament` | `{ type: 'playTournament', stage, year, format, title, localName, nationalName, role }`（M7：`format` は `'cup'` トーナメント / `'league'` リーグ戦、`title` は大会のまとめの名前〔「白陽旗」「星彩大学リーグ」〕、リーグ戦の `localName`・`nationalName` は前半と後半のリーグの名前。D-063・D-065。M9：`role` は `'regular'` か `'bench'`〔ベンチ入りは控えとして出る。D-074〕） | `tournament` | `spin` / `school` / `draft` / `result`（M9：社会人の戦力外） |
| `draft` | `{ type: 'draft', kind: 'high', age: 18, year: 3, final: true }`（M9：`year` はその段階の何年目の終わりか、`final` はその段階の最後のドラフトか〔高卒社会人の3・4年目だけ false〕。`age` は年齢ごとの値〔高卒社会人は 21・22・23〕） | `draft` | `draftChoice`（高校・大学、M9：高卒社会人の3・4年目の指名漏れで戦力外でないとき） / `result`（社会人で指名・最後のドラフトの指名漏れ・戦力外） |
| `draftChoice`（M6） | `{ type: 'decideDraft', kind: 'high', drafted: true, rank: 3, options: ['join', 'refuse'], nextRoute: 'university', nextYear: null, release: null, joinBonus: 2, joinGrowth: 2 }`（下記） | `draft`（同じ画面の中で選択のボタンを出す） | `result`（join・retire） / `school`（refuse・continue） / `spin`（M9：高卒社会人の continue。次の年の始め） |
| `result` | `null` | `result` | 終わり（もう一度遊ぶなら `newGame`） |

```mermaid
flowchart LR
  mode --> create --> teammates --> spin
  create -.->|back| mode
  teammates -.->|back| create
  spin -->|大会のある年でレギュラー| tournament
  spin -->|年の終わり| spin
  tournament --> spin
  spin -->|段階の終わり| school
  tournament -->|段階の終わり| school
  spin -->|ドラフトのある段階の終わり| draft
  tournament -->|ドラフトのある段階の終わり| draft
  school --> spin
  draft -->|高校・大学| draftChoice
  draft -->|社会人：指名なら入団、指名漏れなら引退| result
  draftChoice -->|join 入団 / retire やめる| result
  draftChoice -->|refuse 拒否 / continue 進む| school
  draft -->|高卒社会人3・4年目の指名漏れ：戦力外でなければ| draftChoice
  draftChoice -->|continue（高卒社会人）：次の年| spin
  spin -->|社会人の年の終わり：戦力外| result
  tournament -->|社会人の年の終わり：戦力外| result
  draft -->|高卒社会人3・4年目：戦力外| result
```

`canBack`（M8、D-070・D-071）：`back` を受け付ける局面の印。`create` と `teammates` の pending だけに `canBack: true` を付け、ほかの pending には付けない。画面の「戻る」との対応：

| 画面 | 「‹」で戻る先 | どうやって |
| --- | --- | --- |
| モード選択（`phase: 'mode'`） | タイトル | UI だけ（いまのまま。遊びかけの state を捨てる） |
| 選手作成の入力（`phase: 'create'`） | モード選択 | `step(state, { type: 'back' })` → `phase: 'mode'` |
| 選手作成の抽選の結果（`phase: 'teammates'` の state を `create` 画面で見せている間） | 選手作成の入力 | `step(state, { type: 'back' })` → `phase: 'create'`。入力欄の名前と守備位置は UI が残す |
| チームメイト選択（`phase: 'teammates'`） | 抽選の結果 | UI だけ（state は同じ。`create` 画面で、抽選の結果を演出なしの止まった形で出す） |

`draftChoice` の pending（M6、D-054）：

```js
{
  type: 'decideDraft',
  kind: 'high',                  // いま受けたドラフトの種類（'high' | 'university'。M9：高卒社会人の3・4年目の指名漏れで
                                 // 戦力外でなかったときは 'workHigh'。ほかの社会人のドラフトはこの局面にならない）
  drafted: true,                 // 指名されたか
  rank: 3,                       // 指名順位 1〜6。指名漏れは null
  options: ['join', 'refuse'],   // 指名されたら ['join', 'refuse']、指名漏れなら ['retire', 'continue']（この並びで画面に出す）。
                                 // M9：高卒社会人の3・4年目は指名漏れだけがこの局面になり ['retire', 'continue']
  nextRoute: 'university',       // refuse・continue のときに進む段階（'university' | 'workHigh' | 'workUniv'）。
                                 // 高校はドラフトのときの総合が draft.universityThreshold 以上なら university、未満なら workHigh（D-030）。
                                 // M9：高卒社会人の3・4年目は null（段階は変わらない）
  nextYear: null,                // M9：continue で同じ段階の次の年へ進むとき、その学年（高卒社会人の3年目なら 4）。段階が変わるときは null
  release: null,                 // M9：高卒社会人の3・4年目で、そのドラフトのあとの戦力外の判定（ReleaseCheck。released は false）。
                                 // 高校・大学は null
  overall: 51.3,                 // nextRoute を決めた総合（ドラフトのときの総合。小数のまま）
  threshold: 50,                 // 高校のときだけ draft.universityThreshold。大学は null
  joinBonus: 2,                  // 入団時の伸びの量（D-056。config.draft.joinBonusByRank の値。モードの補正・半減・上限の前）。指名漏れは null
  joinGrowth: 2,                 // 入団したときに全能力に足す量のモードの補正のあと（joinBonus × modes[mode].growthMult。
                                 // 半減・上限の前。draftBonus の growth と同じ値）。指名漏れは null。画面の「目安」はこれを出す（D-059）
}
```

- `join`：入団時の伸び（D-056）を当てて `result` へ。`state.result` に SavedPlayer が入る
- M9（T-910、PO が受け入れ。D-079）：高卒社会人の3・4年目のドラフトで指名されて入団したときは、段階の途中でも `stageEnded` を出さない（`draft` → `draftDecision`〔`auto: true`、`join`〕→ `draftBonus` → `gameEnded`。段階の記録は `drafts` に足した時点のもの）。`stageEnded` を段階の途中で出すのは、戦力外と「やめる」で終わるときだけ
- `refuse`・`continue`：`routeDecided` を出して、`nextRoute` の段階の進学先選び（`phase: 'school'`）へ。拒否しても伸びない
- `continue`（M9、高卒社会人の3・4年目）：`routeDecided` は出さず、同じ段階の次の年（`nextYear`）の年の始めへ進んで `phase: 'spin'` で止まる（進学先は選び直さない。所属・立場・ゾーンはそのまま）
- `retire`：保存せずに `result` へ（`state.result` は null）。M9：高卒社会人の3・4年目の `retire` は段階の途中なので、`gameEnded` の前に `stageEnded` を出す（`ending.reason: 'quit'`）
- 社会人のドラフト（`workHigh`・`workUniv`）で指名されたら選択はなく、`join` と同じ流れで `result` まで進む（拒否できない）。最後のドラフト（`final: true`。高卒社会人の5年目、大卒社会人の2年目）の指名漏れは、選択なしで `retire` と同じ流れ（`ending.reason: 'lastDraft'`）。M9：高卒社会人の3・4年目の指名漏れは、先に戦力外の判定（`releaseCheck`）をし、戦力外なら選択なしで引退（`ending.reason: 'released'`）、残ったら `draftChoice`（`['retire', 'continue']`）で止まる

```js
SchoolOffer = {
  index: 0,
  school: School,                // 入学したらこの School になる（名前も決まっている）
  regularBase: 50,               // レギュラーの基準の総合（段階の基準 + 学校の加減）。確定の学校は null
  regularChance: 0.27,           // いまの総合でのレギュラー確率の目安（確定の学校は 1）。9節 regularChance と同じ値（roleChances.regular と同じ）
  growthRegular: 1.4,            // 練習での伸び（レギュラー）。貧乏校は null（毎年抽選）
  growthBench: 0.9,              // 練習での伸び（M9：ベンチ入り。M8 までは「控え」）。貧乏校は null
  growthOut: 0.3,                // M9：練習での伸び（ベンチ外）。貧乏校は null
  benchBase: 42,                 // M9：ベンチ入りの基準の総合（regularBase + schools.benchOffset）。確定の学校とベンチ入りの判定がないとき（参照モード）は null
  roleChances: { regular: 0.27, bench: 0.61, out: 0.12 },  // M9：いまの総合でのその年の立場の確率の目安（9節 roleChances と同じ値。和は1。確定の学校は { regular: 1, bench: 0, out: 0 }）
  scout: 2,                      // スカウト補正
  tournamentFromYear: 1,         // 公式戦に出られる最初の学年（D-021 を当てはめたあと）
  tournamentDist: [0.30, 0.30, 0.25, 0.10, 0.05],  // 勝ち上がりやすさ（チームメイト補正の前）
  stars: { regular: 1, growth: 3, tournament: 3, scout: 3 },  // 表示用の★（16節。0 は「毎年抽選」）
}
```

候補の並び順は、`public` が必ず先頭（index 0）、残り2つは乱数で決めた順。

## 7. 1年の流れと、イベントが出る順番

### 年の始め（エンジンが自動で行う）

年が始まると、次の順でイベントを出してから `phase: 'spin'` で止まる。

1. `yearStarted`
2. `regularCheck`（下の条件のときだけ）
3. `zone`（ドパゾーンの出入りがあったときだけ）
4. `poorLuck`（貧乏校のときだけ）。大当たり年でゾーン外なら、続けて `zone`（`status: 'enter'`、`cause: 'jackpot'`）

`regularCheck` を出す条件：

- レギュラーの決まっていない学校（`regularOffset` が数値）で、まだレギュラーでない年は毎年（M9：ベンチ入りの年の翌年も、まずレギュラーを判定する）
- レギュラー確定の学校（`rising`、`poor`）は、1年目に1回だけ `guaranteed: true` で出す
- ~~小学（`kids`）では出さない~~ → M9（D-074）：小学の少年野球チームも判定する（`regularOffset: 0`、基準 `schools.regularBase.elementary`）。小1から毎年、レギュラーになるまで出る

立場の判定（M9、D-074・D-078）：レギュラーの判定（確率 = 1 / (1 + exp(−(総合 − 基準) / regularLogisticScale))）に外れたら、ベンチ入りを基準 + `schools.benchOffset`（−8）で同じ式で判定し、それも外れたらベンチ外。レギュラーは一度取れば段階の終わりまで外れない（その年から `regularCheck` を出さない）。`schools.benchOffset` が null（参照モード）ならベンチ入りの判定をせず、レギュラーに外れたらベンチ外。立場は `career.role` と、その年の `YearRecord.role` に入る

ドパゾーンの判定（参照シミュレーションと同じ）：ゾーン中なら 50% で続く（最長3年）、続かなければ終わる（その年は入り直しの判定をしない）。ゾーン外ならモードの確率（ゾーン体質なら2倍）で入る。

### スピン（`spin`）

1. `spin`（リールごとの役と伸び。ケガがちで全部伸びなしの年は `injured: true`）
2. 超特大以上のリールで「〇〇の才」を得たら `abilityGained`（`source: 'homeRun'`）。5つ持っていたら `abilityMissed`
3. この年に大会があり、レギュラーかベンチ入り（M9）で、出場できる学年なら `phase: 'tournament'` で止まる
4. 大会がある年なのに出られないとき（ベンチ外、新設でまだ出られない学年）は `tournamentSkipped` を出し、「年の終わり」へ
5. 大会がない年（小1〜小5）は、そのまま「年の終わり」へ

### 大会（`playTournament`）

1. `tournament`（結果の段、伸び、下剋上、本番に弱いで下がったか。M9：ベンチ入りは伸びに `tournament.bench.growthMult`〔0.5〕をかけ、その大会のスカウト点に `scoutMult`〔0.5〕をかける）
2. 「年の終わり」へ

### 年の終わり（エンジンが自動で行う）

段階の最終年でなければ、次の年の「年の始め」へ（M9：社会人は下の「社会人の年の終わり」）。最終年なら次の順：

1. 節目の段階（`elementary`、`junior`、`high`、`university`）なら `milestone`、続いて
    1. 克服：マイナス能力ごとに 20% で `abilityLost`（`reason: 'overcome'`）
    2. ひらめき：通常（15%）、レア（5%）の順に独立に抽選し（D-019、貧乏校は2倍）、得たら `abilityGained`（`source: 'inspiration'`）
    3. 継承：チームメイトの並び順に1人ずつ抽選し、得たら `abilityGained`（`source: 'inherit'`、`from` 付き）
2. 中学の終わりなら `growthTypeRevealed`
3. `stageEnded`（その段階の最高成績と大会の実績が確定）
4. その段階にドラフトがあれば `phase: 'draft'` で止まる（節目の抽選はドラフトより前に済ませる。高3・大学4年の節目で得た特殊能力はスカウト評価に入る。D-026 で決定）
5. ドラフトがなければ、次の段階の進学先を選ぶ `phase: 'school'` で止まる（小学の次は中学、中学の次は高校）

社会人の年の終わり（M9、D-075・D-076・D-078。`workHigh`・`workUniv` で、段階の最終年でない年）：

1. その学年が `timeline.stages[stage].draftYears` にある（高卒社会人の3・4年目）なら、段階を終えずに（`milestone`・`stageEnded` を出さずに）`phase: 'draft'` で止まる（pending の `final: false`）。戦力外の判定はドラフトのあと（下の「ドラフト」）
2. ドラフトのない年（高卒社会人の1・2年目、大卒社会人の1年目）は戦力外の判定をして `releaseCheck` を出す。基準は `draft.release.thresholds[stage][year − 1]` にモードの補正 `draft.release.modeShift[mode]`（接待 −6・超接待 −9。D-079）を足した値（配列にない学年は判定しない。`releaseCheck` も出さない）。総合が基準未満なら戦力外：`stageEnded` → `gameEnded`（`ending: 'retired'`、`reason: 'released'`）→ `phase: 'result'`。残ったら次の年の「年の始め」へ
3. 段階の最終年（高卒社会人の5年目、大卒社会人の2年目）は上の「最終年」の流れ（社会人は節目の段階でないので `milestone` はない → `stageEnded` → `phase: 'draft'`、pending の `final: true`）。戦力外の判定はしない

### ドラフト（`draft`）（M6 で変更。D-053〜D-057）

1. `draft`（指名されたか、順位、スカウト評価の内訳、M9：`year`。球団はない〔D-057〕）。段階の記録の `drafts` の末尾に足し、`draft` も同じものにする
2. 高校・大学のドラフト：`phase: 'draftChoice'` で止まる（6節の pending）
3. 社会人（`workHigh`、`workUniv`）のドラフト：指名なら選択なしで下の「入団」（`draftDecision` は `auto: true`）。最後のドラフト（`final: true`）の指名漏れは選択なしで下の「引退」（`auto: true`、`ending.reason: 'lastDraft'`）
4. M9：高卒社会人の3・4年目（`final: false`）の指名漏れは、続けて戦力外の判定（`releaseCheck`）をする。戦力外なら `draftDecision`（`auto: true`、`retire`）→ `stageEnded` → `gameEnded`（`reason: 'released'`）→ `phase: 'result'`。残ったら `phase: 'draftChoice'`（`options: ['retire', 'continue']`、`nextRoute: null`、`nextYear`、`release`）で止まる

### ドラフトのあとの選択（`decideDraft`）（M6、D-054）

- 入団（`join`）：`draftDecision`（`choice: 'join'`）→ `draftBonus`（入団時の伸び。D-056）→ `gameEnded`（`ending: 'joined'`）→ `phase: 'result'`
- 拒否して進む（`refuse`）・進む（`continue`）：`draftDecision` → `routeDecided`（`reason: 'refused' | 'undrafted'`。進む先は pending の `nextRoute`。高校は総合が `draft.universityThreshold` 以上なら `university`、未満なら `workHigh`。大学は `workUniv`）→ `phase: 'school'`
- 引退（`retire`）：`draftDecision` → `gameEnded`（`ending: 'retired'`、`reason: 'quit'`）→ `phase: 'result'`。M9：高卒社会人の3・4年目は段階の途中なので `draftDecision` → `stageEnded` → `gameEnded`
- 続ける（M9、高卒社会人の3・4年目の `continue`）：`draftDecision` → 次の年の「年の始め」（`yearStarted`、`regularCheck`…）→ `phase: 'spin'`。`routeDecided` は出さない

入団時の伸び（D-056）：`config.draft.joinBonusByRank[rank − 1]` にモードの成長の補正（`modes[mode].growthMult`）をかけた値を全能力に足す。能力ごとに、伸ばす前の値が80以上なら半分（`slot.applyGain` と同じ。D-018・D-027。伸びしろ無限は半分にしない）、モードの上限で切る。モードの成長の補正はかける（PO の決定）。チームメイトと成長型の倍率はかけない。拒否したときは伸びない。参照モードでは0（`configPatches.reference`）。

### 乱数を引く順番

同じ seed と同じ行動で同じ結果にするための決まり。乱数は `state.rng` の1本だけを使う（詳細は `src/engine/game.js` の先頭のコメント）。

| いつ | 順番 |
| --- | --- |
| `newGame` | 選手ID（`opts.id` がないときだけ） |
| `chooseMode`、`chooseSchool` | 引かない（`chooseSchool` のあとは1年目の年の始めへ） |
| `createPlayer` | 選手の抽選 |
| `back`（M8） | 引かない（乱数の状態は戻った先の state のもの） |
| `chooseTeammates` | 地元チームの名前 → 小1の年の始め |
| 年の始め | レギュラー →（M9：レギュラーに外れ、ベンチ入りの判定があるときだけ）ベンチ入り → ゾーン → 当たり年 |
| `spin` | スロット（大会のない年・出られない年は、続けて年の終わりへ） |
| `playTournament` | 大会 → 年の終わりへ |
| 年の終わり（段階の最終年） | 節目（克服 → ひらめき → 継承）→ 次の段階の候補（ドラフトのある段階はドラフトを待つ） |
| 年の終わり（M9：社会人の最終年でない年） | 戦力外の判定は引かない。残ったら次の年の始め |
| `draft` | 指名の判定だけ（M6：球団の抽選はなくなった。D-057。M9：戦力外の判定は引かない） |
| `decideDraft` | `refuse`・`continue` のとき次の段階の候補。`join`・`retire` は引かない（入団時の伸びは乱数を使わない）。M9：高卒社会人の `continue` は候補を引かず、次の年の始め |

### 各行動の events の例

| 行動 | events の並び（例） |
| --- | --- |
| `chooseMode` | `modeChosen` |
| `createPlayer` | `playerCreated`、（天才型なら）`geniusRevealed`、（最初から持つ特殊能力ごとに）`abilityGained` |
| `chooseTeammates` | `teammatesJoined`、`stageStarted`（小学、`kids`）、`yearStarted`、（あれば）`zone` |
| `back`（M8） | `wentBack` |
| `chooseSchool` | `stageStarted`、`yearStarted`、`regularCheck`、`zone`、`poorLuck` |
| `spin`（大会なしの年） | `spin`、`abilityGained`…、`yearStarted`、`zone`… |
| `spin`（大会のある年） | `spin`、`abilityGained`…（ここで止まり、phase は `tournament`） |
| `playTournament`（段階の最終年） | `tournament`、`milestone`、`abilityLost`…、`abilityGained`…、`growthTypeRevealed`、`stageEnded` |
| `draft`（高校・大学） | `draft`（ここで止まり、phase は `draftChoice`） |
| `draft`（社会人で指名） | `draft`、`draftDecision`（`auto: true`、`join`）、`draftBonus`、`gameEnded` |
| `draft`（社会人で指名漏れ。M9：最後のドラフト） | `draft`、`draftDecision`（`auto: true`、`retire`）、`gameEnded`（`reason: 'lastDraft'`） |
| `draft`（M9：高卒社会人の3・4年目で指名漏れ、残った） | `draft`、`releaseCheck`（`released: false`。ここで止まり、phase は `draftChoice`） |
| `draft`（M9：高卒社会人の3・4年目で指名漏れ、戦力外） | `draft`、`releaseCheck`（`released: true`）、`draftDecision`（`auto: true`、`retire`）、`stageEnded`、`gameEnded`（`reason: 'released'`） |
| `spin`・`playTournament`（M9：社会人のドラフトのない年の終わり） | …、`releaseCheck`、（残ったら）`yearStarted`…／（戦力外なら）`stageEnded`、`gameEnded`（`reason: 'released'`） |
| `decideDraft`（M9：高卒社会人の `continue`） | `draftDecision`、`yearStarted`、（あれば）`regularCheck`・`zone`・`poorLuck` |
| `decideDraft`（M9：高卒社会人の `retire`） | `draftDecision`、`stageEnded`、`gameEnded`（`reason: 'quit'`） |
| `decideDraft`（`join`） | `draftDecision`、`draftBonus`、`gameEnded` |
| `decideDraft`（`refuse`・`continue`） | `draftDecision`、`routeDecided` |
| `decideDraft`（`retire`） | `draftDecision`、`gameEnded` |

## 8. イベントの一覧

すべてのイベントは `type` を持つ。UI は知らない `type` を読み飛ばす（エンジンが種類を足しても壊れないようにする）。

| type | 中身 | いつ |
| --- | --- | --- |
| `modeChosen` | `mode` | モードを選んだ |
| `playerCreated` | `player`（Player の写し） | 選手を作った。抽選演出に使う |
| `geniusRevealed` | `mode`、`initialBonus`（初期能力の上乗せ） | 天才型が出た（金色の演出） |
| `abilityGained` | `ability`（AbilityEntry）、`source`、`from`（継承なら `{ id, name }`、ほかは null） | 特殊能力を得た。継承の演出は `from` の名前を出す |
| `abilityMissed` | `abilityId`、`source`、`reason: 'full'` | 得られるはずが、5つ持っていて得られなかった |
| `abilityLost` | `abilityId`、`reason: 'overcome'` | マイナス能力を克服した |
| `teammatesJoined` | `teammates: [{ id, name, evalRank, match, mult, baseBonus, bonus }]`、`bonusTotal`（M8：`match` は相性の種類〔`'same'`・`'otherField'`・`'cross'`〕、`mult` は倍率、`baseBonus` は相性の前、`bonus` は相性をかけたあと。`bonusTotal` はかけたあとの和に上限をかけた値。D-068） | チームメイトが決まった（0人でも出す） |
| `wentBack`（M8） | `from`（戻る前の phase）、`to`（戻ったあとの phase） | `back` で1つ前の局面に戻った（D-070） |
| `stageStarted` | `stage`、`school`（School） | 段階が始まった |
| `yearStarted` | `stage`、`year`、`spin`、`grade`（`'小1'` など。10節 `gradeLabel`） | 年が始まった |
| `regularCheck` | `chance`（0〜1）、`success`、`guaranteed`、M9：`role`（判定のあとの立場 `'regular' \| 'bench' \| 'out'`）、`benchChance`（ベンチ入りの判定の確率。レギュラーを取った・確定・ベンチ入りの判定がないときは null）、`benchSuccess`（ベンチ入りの判定の結果。判定しなかったら null）、M9 の追加（T-918、D-081）：`prevRole`（同じ段階の前の年の立場。段階の最初の年は null）、M9 の追加（T-921、D-084 (3)）：`roleChances`（判定の前のその年の立場の確率 `{ regular, bench, out }`。9節 `roleChances` にその年のスピンの前の総合を渡した値と同じ。`regular` は `chance` と同じ。確定の学校は `{ regular: 1, bench: 0, out: 0 }`。乱数は引かない。年の初めの発表の「レギュラー X%」「ベンチ入り以上 Y%」に使う） | 立場の判定（7節の条件。M9：小学でも出る）。年の初めの発表を出すかは 13節「テストプレイの反映」 |
| `zone` | `status: 'enter' \| 'continue' \| 'end'`、`years`（続いている年数。end は 0）、`cause: 'roll' \| 'jackpot'`（enter のときだけ。ほかは null）、M13（W5、D-122）：`summary`（end のときだけ `{ years, bigHits, gain }`。そのゾーンの成果：`years` 続いた年数〔ゾーン中のスピンの数。1〜`zone.maxYears`〕、`bigHits` ゾーン中のスピンで超特大以上〔`slot.homeRunOrBetterFrom` から上〕だったリールの数、`gain` ゾーン中のスピンのリールの `gain` の和〔小数のまま。大会の伸びは含めない〕。`career.zoneRun` のない古い state では null。enter・continue には付けない） | ドパゾーンに入った、続いた、終わった。end の `summary` は画面の「ドパゾーン終了」の成果（13節 M13 の W5）。画面の知らせ `ui.playFx.zoneNotice` の再突入（13節 M12 の Z3）は、終わったゾーンの end の `summary` を持つ（main のマージ。D-145） |
| `poorLuck` | `luck`（`'jackpot' \| 'normal' \| 'bust'`）、`growthMult`、`zone`（大当たりでゾーン突入なら true） | 貧乏校のその年 |
| `spin` | 下記 Reel の配列 `reels`、`injured`、`zone`、`mult`、`multParts`、M9 の追加（T-918、D-081）：`stage`・`year`・`grade`（スピンした年。`yearStarted` と同じ値）、`role`（その年の立場）、`multInfo`（倍率の内訳の元。下記） | スピンした。`stage`・`year`・`grade`・`role` は「スピンした年」の値（events の後ろに次の年の `yearStarted` が続いても、state はもう次の年なので、画面は結果を見せている間これを出す。U10）。**M12 の追加（T-1201、D-112）**：`zoneYears`（スピンした年のドパゾーンの年数。スピンの前の `state.career.zoneYears` と同じ値で、ゾーン外は0。`zone` は `zoneYears > 0` と同じ。乱数は引かない）。画面は結果を見せている間、ゾーンの札と台の光をこれで出す（13節 M12 の Z1） |
| `tournamentSkipped` | `reason: 'notRegular' \| 'notYet'`（notYet は新設で公式戦にまだ出られない。M9：notRegular は「ベンチ外で出られない」の意味。id は変えない） | 大会の年なのに出られなかった |
| `tournament` | 下記 | 大会を戦った |
| `milestone` | `stage` | 節目の抽選を始める（ひらめき・克服・継承の演出の区切り） |
| `growthTypeRevealed` | `growthType` | 成長型が分かった（中学の終わり） |
| `stageEnded` | `stage`、`bestTier`（-1〜4）、`tournamentScout` | 段階が終わった（M9：社会人で戦力外になった・3・4年目の指名漏れのあとにやめたときは、段階の途中でも `gameEnded` の前に出す） |
| `draft` | DraftResult の全項目（`team` はない〔D-057〕。`decision` は null。M9：`year`） | ドラフト判定をした |
| `releaseCheck`（M9） | ReleaseCheck の全項目（`stage`、`year`、`age`、`overall`、`threshold`、`released`） | 社会人の年の終わりの戦力外の判定（D-076。7節の条件）。`released: true` なら続けて引退の流れ |
| `draftDecision`（M6） | `kind`（ドラフトの種類）、`choice`（`'join' \| 'refuse' \| 'retire' \| 'continue'`）、`drafted`、`rank`（1〜6、指名漏れは null）、`auto`（社会人のドラフトで自動で決まったら true。M9：戦力外の引退も true）、M9：`year`（そのドラフトの学年） | ドラフトのあとの選択が決まった（D-054） |
| `draftBonus`（M6） | `rank`、`amount`（`joinBonusByRank` の値。モードの補正・半減・上限の前）、`mult`（モードの成長の補正 `modes[mode].growthMult`）、`growth`（`amount × mult`。全能力に足す前の伸び。半減・上限の前。pending と Ending の `joinGrowth` と同じ値）、`gains`（能力ごとに実際に足した量。半減と上限のあと）、`halved`（半減がかかった能力の識別子の配列）、`capped`（上限で切られた能力の識別子の配列）、`overallBefore`、`overallAfter` | 入団時の伸び（D-056）。`join` のときだけ（値が0でも出す） |
| `routeDecided` | `from`（`'high' \| 'university'`）、`next`（`'university' \| 'workHigh' \| 'workUniv'`）、`overall`（判定に使った総合）、`threshold`（高校のときだけ。大学は null）、`reason`（M6：`'refused'` 指名を拒否した / `'undrafted'` 指名されずに進んだ） | 次の進路が決まった（進む先は自動） |
| `gameEnded` | `ending`（`'joined' \| 'retired'`）、`saved`（joined なら true）、`route`（最後に受けたドラフトの種類）、`drafted`、`draftRank`（1〜6、null）、M9：`reason`（`'joined' \| 'quit' \| 'lastDraft' \| 'released'`）、`release`（戦力外なら ReleaseCheck、ほかは null） | 1プレイが終わった。このあと `state.ending` が入り、入団なら `state.result` も入る |

```js
// spin イベント
{
  type: 'spin',
  reels: [
    {
      stat: 'power',          // リールに対応する能力（config.player.stats[kind] の順）
      outcome: 'homeRun',     // 役（id。表示の名前は格〔超特大〕、リールの成績は 10節 reelLine）
      roll: 11,               // 役の伸び（整数、倍率の前）
      gain: 13.2,             // 実際に足した量（倍率、80以上の半減、上限を当てたあと。小数）
      before: 61.5,
      after: 74.7,
      halved: false,          // 80以上の半減がかかったか
      capped: false,          // モードの上限で切られたか
    },
    // …
  ],
  injured: false,             // ケガがちで全リール伸びなし
  zone: true,                 // ドパゾーン中のスピンか
  mult: 1.2,                  // 伸びにかかった倍率の積（80以上の半減は含まない）
  multParts: {                // mult の内訳（すべて掛け算）
    growthType: 1.0,          // 成長型（伸び悩みの −0.1 を引いたあと）
    school: 1.1,              // 練習での伸び（M9：レギュラー / ベンチ入り / ベンチ外。貧乏校は当たり年の倍率）
    teammates: 1.09,          // 1 + 成長ボーナス合計
    mode: 1.0,                // モードの成長の補正
  },
  // M9 の追加（T-918、D-081。乱数は引かない）
  stage: 'high', year: 2, grade: '高2',   // スピンした年
  role: 'regular',            // その年の立場（'regular' | 'bench' | 'out'）
  multInfo: {                 // 伸びの倍率の内訳の元（view.growthBreakdown が読む）
    schoolType: 'public',     // その年の学校の種類（小学は 'kids'）
    role: 'regular',          // その年の立場（上と同じ）
    poorLuck: null,           // 貧乏校の年の運 'jackpot' | 'normal' | 'bust'。貧乏校でなければ null
    growthType: 'normal',     // 成長型の識別子（まだ分かっていない年も入る。画面で名前を出すかは 13節）
    growthTypeBase: 1.0,      // 成長型の倍率（伸び悩みを引く前）
    growthTypeRevealed: true, // M9 の追加（T-921、D-084 (1)）：スピンした年の始めに成長型が分かっているか（player.growthTypeRevealed。
                              //   中学卒業で分かるので、小学・中学の年は false）。画面はこれを見て成長型の倍率を伏せる（growthBreakdown の hidden）
    plateau: 0,               // 伸び悩みで足した値（−0.1 か 0）。growthTypeBase + plateau = multParts.growthType
    teammateBonus: 0.09,      // 成長ボーナスの合計（上限のあと。multParts.teammates − 1）
    mode: 'normal',
    zone: true,               // ドパゾーン中か（倍率ではなく役の出やすさに効く）
  },
  // M11 の追加（T-1103。V6。乱数は引かない）
  playsGames: true,           // その年、公式戦に出られるか。立場がベンチ外（role === 'out'）か、
                              //   その学校で公式戦に出られる学年より前（急成長新設の1・2年目。school.tournamentFromYear）なら false。
                              //   画面はこれが false の年のリールを「練習 ＜格＞」で出す（10節 reelLine の role: 'none'）
  // M12 の追加（T-1201、D-112。乱数は引かない）
  zoneYears: 2,               // スピンした年のドパゾーンの年数（スピンの前の state.career.zoneYears。ゾーン外は0、最大3）。
                              //   zone === (zoneYears > 0)。events の後ろの zone イベントと state は次の年の値なので、
                              //   画面は結果を見せている間これを出す（13節 M12 の Z1。無名校の年の札は multInfo.poorLuck）
}

// tournament イベント
{
  type: 'tournament',
  stage: 'high', year: 3,
  format: 'cup',              // M7：'cup' トーナメント / 'league' リーグ戦（大学・社会人。D-063）
  title: '白陽旗',            // M7：大会のまとめの名前（リーグ戦は「星彩大学リーグ」「鋼星リーグ」）
  localName: '…地方大会', nationalName: '…全国大会',   // 架空の大会名（16節）。リーグ戦は前半・後半のリーグの名前
  tier: 3,                    // 結果の段（0〜4）。表示の名前は view.tierLabel(tier, stage)（M7）
  tierId: 'nationalTop8',
  naturalTier: 4,             // 本番に弱いで下がる前の段（下がっていなければ tier と同じ）
  choked: true,               // 本番に弱いで1段下がったか
  upset: false,               // 下剋上（貧乏校）で伸びとスカウト点が2倍になったか（地方で敗退なら false）
  role: 'regular',            // M9：'regular' | 'bench'（ベンチ入りは控えとして出た）
  roleMult: 1,                // M9：立場の倍率（ベンチ入りは tournament.bench.growthMult。伸びにかかる）
  scout: 3,                   // M9：この大会のスカウト点（段のスカウト点 × 下剋上 × ベンチ入りなら tournament.bench.scoutMult）
  growth: 4,                  // 全能力に足す前の伸び（段の伸び × 下剋上 × モードの補正 × M9：立場の倍率）
  gains: { contact: 4, power: 2, … },  // 能力ごとに実際に足した量（80以上の半減と上限のあと）
  bestTier: 4,                // この段階の最高成績（この大会を含む）
}
```

- **M14**：イベント `playerRerolled`（X3）・`breakthrough`（X5）は **18.3節**

## 9. 規則の補助関数（`Dopa.engine`）

| 関数 | 戻り値 | 用途 |
| --- | --- | --- |
| `newGame(opts, config?)` | `{ state, events }` | 5節 |
| `step(state, action, config?)` | `{ state, events }` | 5節 |
| `validateName(name, config?)` | `{ ok, name, error }`（`name` は整えた名前、`error` は `'empty' \| 'tooLong' \| 'badChar' \| null`。`'badChar'` は制御文字〔改行・タブなどの Unicode Cc と U+2028・U+2029〕を含むとき。判定の順は empty → tooLong → badChar。D-042） | 選手作成の入力欄 |
| `teammateEval(savedPlayer, config?)` | TeammateEval（下記） | チームメイト選択のカード、選手名鑑 |
| `teammateBonusTotal(savedPlayers, config?)` | 数（0〜0.15） | 相性をかけない合計（M7 までの値）。M8 から画面では使わない（互換のために残す） |
| `teammateMatch(player, savedPlayer, config?)`（M8、D-068） | TeammateMatch（下記）。`player` に `kind`・`position`（文字）がないとき、`savedPlayer` が null・undefined・object でないときは Error を投げる（T-801、PO が受け入れ。D-073） | チームメイト選択のカードの相性と、かけたあとのボーナス |
| `teammateBonusTotalFor(player, savedPlayers, config?)`（M8） | 数（0〜0.15） | チームメイト選択の「合計」表示。各人の `teammateMatch(...).bonus` の和に上限 `teammates.bonusCap` をかける。`chooseTeammates` のあとの `state.teammateBonus` と同じ値（sim の固定値がないとき）。重複の検査はしない（拒むのは `step`） |
| `regularChance(overall, schoolType, stage, config?)` | 0〜1（確定の学校は 1） | 進学先カードの目安 |
| `roleChances(overall, schoolType, stage, config?)`（M9、D-074） | `{ regular, bench, out }`（その年の立場の確率。和は1）。`regular` = `regularChance`、`bench` = (1 − regular) × ベンチ入りの判定の確率（基準 + `schools.benchOffset`）、`out` = 残り。確定の学校は `{ regular: 1, bench: 0, out: 0 }`。ベンチ入りの判定がないとき（参照モード）は `bench: 0` | 進学先カードの「レギュラー◯%・ベンチ入り◯%」の目安（SchoolOffer の `roleChances` と同じ値） |
| `releaseThreshold(stage, year, mode?, config?)`（M9、D-076・D-079） | 数か null。`draft.release.thresholds[stage][year − 1]` に、`mode` があれば `draft.release.modeShift[mode]`（通常 0、接待 −6、超接待 −9。PO の決定、仮）を足した値。`mode` を省く・null なら補正なし。判定しない段階・学年は null。3番目の引数が object なら config として読む（`draftChance` などと同じ。T-910、PO が受け入れ） | 社会人のプレイ画面などで「今年の終わりの基準」を出すとき（出すかは dev-ui の裁量） |
| `scoutBreakdown(state, config?)` | ScoutBreakdown | ドラフト会議・プレイ画面の内訳表示 |
| `scoutOutlook(state, config?)`（M9 の追加、T-918。U9・U2、D-081） | ScoutOutlook（下記）か null | プレイ画面の上の帯の「注目度」と大学進学の目安。ドラフト会議の演出を短くするかの判断（`level === 'none'`）。乱数は引かない |
| `draftChance(scoutTotal, draftKind, mode, age?, config?)` | 0〜1 | 内訳表示の「指名確率の目安」。M9：`age`（そのドラフトの年齢。`pending.age` を渡す）で年齢ごとのライン（`draft.linesByAge`）を使う。`age` を省く・null なら `draft.lines[draftKind]`（最初のドラフトのライン） |
| `toSavedPlayer(state, config?)` | SavedPlayer または null | `phase: 'result'` の state から保存データを作る（`state.result` と同じもの）。引退（`state.ending.type === 'retired'`）と、まだ終わっていない state では null（M6、D-053） |
| `randomName(seed, avoid?, config?)`（M10、T-1001） | 文字列 | 選手作成の「おまかせ」の架空の名前（下記）。乱数は自分専用で、state に触らない |
| `refuseOutlook(state, config?)`（M11、T-1106。V8・D-110 (1)） | RefuseOutlook（下記）か null | ドラフトのあとの選択で「指名を拒否して進む」を選んだ場合に、最後までに指名される見込み。`phase: 'draftChoice'` で `options` に `'refuse'` があるときだけ値を返し、ほかは null。乱数を引かず state に触らない |
| `continueOutlook(state, config?)`（M11、T-1106。V8・D-110 (2)(3)） | ContinueOutlook（下記）か null | 高卒社会人の「続ける（社会人N年目へ）」の来年の見込みと、「もう声はかからない」と言い切るか。`phase: 'draftChoice'` で `options` に `'continue'` があり `pending.nextYear` があるときだけ値を返し、ほかは null。乱数を引かず state に触らない |
| `recommendTeammates(player, savedPlayers, max?, config?)`（M13、W1。D-121） | RecommendResult（下記） | チームメイト選択の「おすすめで選ぶ」。成長ボーナスの合計（上限で切った値）がいちばん大きい組み合わせ（0〜`max` 人）。乱数を引かず state に触らない |
| `kind` | `'real'` | 本物のエンジンの印（15節） |

```js
TeammateEval = {
  overall: 64.3,         // 保存時の総合
  potentialAdjust: 8,    // 伸びしろ補正（保存データの値）
  score: 72.3,           // 総合 + 伸びしろ補正
  rank: 'A',             // 評価ランク（score を切り捨ててランクにする）
  bonus: 0.06,           // 1人あたりの成長ボーナス（ランクの値 + 頼れる先輩なら 0.02）。相性の前
}

TeammateMatch = {        // M8、D-068
  type: 'same',          // 'same' 同じポジション / 'otherField' 野手どうしで守備位置が違う / 'cross' 投手と野手
  mult: 1.5,             // config.teammates.positionMatch[type].mult
  baseBonus: 0.04,       // teammateEval(savedPlayer).bonus（相性の前）
  bonus: 0.06,           // baseBonus × mult（1人あたり。合計の上限の前。丸めない）
}

ScoutBreakdown = {
  average: 58.2,         // 全能力の平均
  top2: 71.5,            // 上位2能力の平均
  base: 64.85,           // average × 0.5 + top2 × 0.5
  tournament: 3,         // 大会の実績（M9：その段階で出た大会ごとのスカウト点〔段 × 下剋上 × ベンチ入りなら0.5〕の最大。未出場は −3。4節）
  school: 2,             // 学校のスカウト補正
  abilities: 1.5,        // 特殊能力の補正の合計（スカウト注目株の+2を含む）
  total: 71.35,          // 合計（ドラフト判定に使う値）
}
```

- `teammateBonusTotal` は、各人の `bonus`（頼れる先輩の+2%を含む）を足して上限 `teammates.bonusCap` をかける（D-020）
- `teammateMatch`（M8、D-068）：`player` は自分（`state.player`。`kind` と `position` を読む）。`position` が同じなら `'same'`（投手の守備位置は `'pitcher'` 1つなので、速球派・技巧派によらず同じ）、`kind` が同じで `position` が違えば `'otherField'`（野手どうしだけ）、`kind` が違えば `'cross'`。`player` が null などで読めないときは例外（`Error`）。倍率は1人あたりのボーナス（ランクの値＋頼れる先輩）全体にかける。継承率の「同じポジション +10%」（`inheritProb`）は M8 でも変えない
```js
ScoutOutlook = {             // M9 の追加（T-918、D-081）
  stage: 'high',             // いまの段階
  draftKind: 'high',         // 次に受けるドラフトの種類
  year: 3,                   // そのドラフトの学年（高卒社会人は いまの学年以上で最も近い draftYears の値）
  age: 18,                   // そのドラフトの年齢（draftChance に渡す年齢）
  chance: 0.07,              // いまの scoutBreakdown(state).total でそのドラフトを受けたときの指名の確率の目安（draftChance と同じ値）
  level: 'none',             // 'none' | 'watch' | 'strong' | 'sure'（config.scout.outlook の上から順に、chance が minChance 以上の最初の行）
  label: '圏外',             // その行の label（'圏外' | '注目' | '有力' | '当確'）
  university: {              // 高校の間だけ（ほかの段階は null）。大学進学の目安
    threshold: 50,           // config.draft.universityThreshold
    overall: 46.2,           // いまの総合（小数）
    reached: false,          // overall >= threshold
  },
}
```

- `scoutOutlook(state)`（M9 の追加）：`state.phase` が `'result'` のとき、いまの段階にドラフトがない（小学・中学）とき、その段階に残りのドラフトがないときは null。`phase: 'draft'` のときは pending のドラフト（`pending.year`・`pending.age`）について出す。`level` のしきい値は `config.scout.outlook`（PM の案を PO が受け入れた値。D-082 (2)：当確 0.95、有力 0.5、注目 0.1、それ未満は圏外）。段階の途中は `scoutBreakdown` と同じく大会の実績が「未出場 −3」で入るので、年の初めは低めに出る（目安であることを画面で言う）
- `scoutBreakdown(state)` は、いまの段階（`state.career.stages` の最後）について計算する。段階の途中なら「その時点で一度も出ていなければ −3」として計算する（M9：高卒社会人の3・4年目のドラフトもこの値で判定する）
- 伸びしろ補正は保存時に決まる（11節）。`teammateEval` は保存データの `potentialAdjust` をそのまま使う

- `randomName(seed, avoid?, config?)`（M10、T-1001。PM 承認、D-095）：選手作成の「おまかせ」の架空の名前を1つ返す（文字列）。材料は `config.player.namePool`（16節。造語の姓 `family` とよくある名 `given` の組み合わせ。数と作り方は PO の決定 P3）。`seed` から自分専用の乱数（`Dopa.core.rng.create(seed)`）を作って引き、**state も `state.rng` も読まず書かない**（ゲームの乱数の並びと sim の値は変わらない）。同じ `seed`・同じ `avoid` なら必ず同じ名前。乱数は姓 → 名の順に1回ずつ引く。`avoid`（文字列か null。UI はいまの入力欄の値を渡す。前後の空白を除いて比べる。文字列でない値は無視する〔object なら config として読む〕。D-097）と同じ名前は出さない（材料が1通りしかないときだけ同じでよい）。別の名前にする手順は、M12 で下の「M12 の追加」の「引き方」「順送り」に置き換えた（T-1201。文字列1つの avoid は要素1つの配列と同じ）。戻り値は必ず `validateName` を通り、整えたあとの形のまま（`config.player.nameMaxLength` 以内、制御文字なし、前後に空白なし）。`seed` が有限の number でなければ `Error`（`code: 'BAD_ACTION'`。`newGame` の seed と同じ扱い）。2番目の引数が object なら config として読む（`randomName(seed, config)` も動く）
- 例（M12 の T-1201 の材料〔姓80・名60〕。`config.player.namePool` を変えれば変わる）：`randomName(1)`〜`randomName(5)` は「捕川ひなた」「直球寺空」「捕野陸」「振川葵」「海球航平」。`randomName(1, '捕川ひなた')` は「捕沢ひなた」で、`randomName(1, ['捕川ひなた'])` と同じ（M10 の材料〔姓30・名30〕の例は「球森莉子」「円陣健太」「塁島蓮」「塁田湊」「熱球大和」、`randomName(1, '球森莉子')` は「球森花音」だった）
- **M12 の追加（T-1201、D-112。N1〜N3。PM 承認）**：`avoid` に**文字列の配列**も渡せる（UI は「いまの入力欄の値 ＋ 名鑑の全選手の名前」を渡す。13節 M12）。いまの呼び方（文字列1つ・null・省略・`randomName(seed, config)`）はそのまま動く。**配列は config ではなく avoid として読む**（2番目の引数が配列でない object のときだけ config）。配列は集合として扱う：要素の並びと重複で結果を変えない、文字列でない要素は無視する、各要素は前後の空白を除いて比べる（文字列1つは要素1つの配列と同じ）。決まり：
    1. avoid にある名前と同じ名前は出さない。材料の全組み合わせが avoid に入っているときだけ同じでよい
    2. avoid の名前のうち材料の姓で始まるものの、その姓を「使われた姓」とする（材料の姓のうち長いものから先に当てる。どの姓でも始まらない名前は姓を数えない）。まだ使われていない姓があれば、その中から姓を選ぶ。全部の姓が使われていたら姓は問わず、1 だけを守る。これで「続けて押したとき直前と同じ姓を出さない」（N3）も満たす（いまの入力欄の値が avoid に入るため）
    3. 同じ `seed`・同じ avoid（集合として）・同じ config なら必ず同じ名前
    4. state と `state.rng` を読まず書かない（ゲームの乱数の並びと sim の値は変わらない）。戻り値は M10 のとおり `validateName` を通った形。`seed` の扱いも M10 のまま
    - **引き方**（T-1201 の実装。T-1204 で PM が写した）：乱数はいつも2回引く（姓 → 名）。先に avoid の名前から「使われた姓」を求め（2 の当て方）、使われていない姓だけを候補にする（全部使われていたら全部の姓が候補）。姓は候補（材料の並びのまま）から `int(0, 候補の数−1)` 番目、名は全部の名から `int(0, 名の数−1)` 番目。avoid がない・使われた姓がないときは M10 と同じ番号になる（同じ seed なら M10 と同じ姓と名の番号）
    - **順送り**：引いた名前が avoid にあったら、名の番号を1つずつ進める（最後の次は先頭）。その姓の名を一周したら、候補の次の姓（候補の並びで次。最後の次は先頭）へ移り、同じ名の番号（引いた番号）から探す（候補の中で回る）。候補の姓をすべて回っても見つからなければ、全部の姓で同じように探す（引いた姓から材料の並びで）。それでもなければ（材料の全組み合わせが avoid にある）引いた名前のまま返す
    - 例は上の「例」（M12 の材料）。M10 の段落の「名の番号を1つ進める」はこの「順送り」に置き換えた

```js
RefuseOutlook = {            // M11（T-1106。V8、D-110 (1)）
  kind: 'high',              // いま受けたドラフトの種類（'high' | 'university'）
  nextRoute: 'university',   // 拒否して進む段階（pending.nextRoute と同じ）
  chance: 0.89,              // 拒否して進んだ選手が、最後までに指名される割合の目安。
                             //   config.draft.refuseOutlook[kind]（tools/sim.mjs で測った値。調整の対象ではない）
  measuredN: 2000,           // その値を測った人数（config に書いた値。画面で出すかは dev-ui の裁量）
}

ContinueOutlook = {          // M11（T-1106。V8、D-110 (2)(3)）
  year: 4,                   // 続けたときの学年（pending.nextYear と同じ）
  age: 22,                   // そのときのドラフトの年齢（draft.linesByAge の年齢）
  nowChance: 0.01,           // いま受けたドラフトの指名の確率の目安（draftChance に pending.age を渡した値）
  chance: 0.03,              // いまのスカウト評価のまま来年受けたときの確率の目安（draftChance に age を渡した値）
  silent: true,              // nowChance と chance がどちらも config.draft.outlookSilentBelow（0.05）未満。
                             //   画面はこのとき「もう声はかからない」と言い切る（V8）
}
```

- `recommendTeammates`（M13、W1。D-121・D-127）：`player` は自分（`state.player`。`kind`・`position`・`abilities` を読む。`kind`・`position` がなければ `teammateMatch` と同じく Error。`abilities` がなければ空として扱う）。`savedPlayers` は名鑑の選手（SavedPlayer の配列。object でない要素は無視、同じ `id` は最初の1人だけ。この同じ id の除外は `recommendTeammates` の中だけで、`sortTeammates` は除かない）。`max` は省くか数でない値なら `teammates.maxCount`（3）、小数は切り捨て、0〜`maxCount` に収める。`max` の位置（3番目の引数）に object を渡し、4番目の引数がないときは、それを config として読む（`recommendTeammates(player, savedPlayers, config)`）。すべての組み合わせ（0〜`max` 人）から、次の順で1つ選ぶ：(1) 合計 `total`（`teammateBonusTotalFor(player, 組み合わせ)` と同じ。上限 `teammates.bonusCap` で切った値）の大きいもの、(2) 受け継げる特殊能力の数の和 `inheritCount`（各人について、その選手の特殊能力のうち継承の候補になるもの〔エンジン内部の `inheritCandidates` と同じ決まり：マイナス以外・知っている識別子・〇〇の才は自分の区分の能力・自分がまだ持っていない〕の数を数え、1人から受け継げる上限 `teammates.inherit.maxPerTeammate`（1）で切った値〔min(候補の数, maxPerTeammate)〕を足す。候補を上限より多く持っていても、その人の分は上限まで。人をまたいだ重なりは除かない。D-127）の多いもの、(3) 評価の和 `evalSum`（`teammateEval(p).score` の和）の高いもの、(4) `sortTeammates(player, savedPlayers)` の並びで前にいる選手を含むもの（各組み合わせの並びの番号を小さい順に並べた列を辞書順で比べ、小さいほう。一方がもう一方の前の一部なら、短い列が前）。(1)(3) の「同じ」は差が 1e-9 未満（`src/engine/teammates.js` の定数 `TIE_EPS`。小数の誤差の幅でゲームの数値ではないので config に置かない。`sim.js` の `EPS` と同じ扱い）。合計が上限に届いたあとも、(2)(3) で差がつけば最大人数まで入れる（D-121）。名鑑が空か `max` が 0 なら `ids: []`。おすすめは UI が枠に入れるだけで、決めるのは今までどおり `chooseTeammates`
```js
RecommendResult = {          // M13、W1（D-121）
  ids: ['p1a2b3c4', 'p9z8y7x6'],  // 選んだ選手の id。並びは sortTeammates の並び（UI はこの順に枠へ入れる）
  total: 0.15,               // 成長ボーナスの合計（上限のあと。teammateBonusTotalFor と同じ値）
  inheritCount: 3,           // 受け継げる特殊能力の数の和（1人あたり teammates.inherit.maxPerTeammate まで。D-127）
  evalSum: 141.2,            // 評価（score）の和
}
```
- `refuseOutlook`・`continueOutlook`（M11、D-110）：どちらも**表示だけの目安**で、乱数を引かず、state も config の調整の対象の値も変えない（sim の出力は変わらない）。`chance` の意味は画面で言う（`continueOutlook.chance` は「いまの力のままなら」の目安）。`state` が null・object でないときは Error（ほかの補助関数と同じ）。`phase` が合わないときは例外ではなく null を返す
- おまかせの名前は入力欄に入れるだけで、送るのはいままでどおり `createPlayer`（エンジンの行動は増やさない）。おまかせで入れた名前と自分で打った名前は区別しない（保存データにも印を付けない）

## 10. 表示の補助関数（`Dopa.view`）

規則は持たない。数値の見せ方だけを決める。

| 関数 | 戻り値 | 例 |
| --- | --- | --- |
| `statValue(v)` | 整数（切り捨て） | 79.9 → 79 |
| `rank(v, config?)` | `'S'`〜`'G'`（切り捨てた値で決める） | 79.9 → `'A'` |
| `overall(stats)` | 全能力の平均（小数。規則で使う値と同じ） | |
| `overallRank(stats, config?)` | 総合のランク | |
| `velocityKmh(v, stage?, config?)`（M11 で `stage` を足した。V5） | 整数 km/h。段階ごとの式（`config.player.velocity.byStage`。企画書「能力項目」の表）：小学 `min(115, floor(70 + v × 0.8))`、中学 `min(140, floor(90 + v × 0.7))`、高校・大学・社会人 `min(160, floor(110 + v × 0.5))`。`stage` を省く・null・知らない段階なら高校以降の式（M10 までと同じ）。2番目の引数が object なら config として読む（`velocityKmh(v, config)` も動く） | `(40)` → 130、`(40, 'elementary')` → 102、`(40, 'junior')` → 118 |
| `gradeLabel(stage, year, config?)` | `'小1'`〜`'小6'`、`'中1'`〜`'中3'`、`'高1'`〜`'高3'`、`'大1'`〜`'大4'`、`'社会人1年目'`〜（M9：高卒社会人は `'社会人5年目'` まで） | |
| `roleLabel(role, config?)`（M9） | 立場の名前（`config.schools.roles[role].label`）。知らない値はそのまま文字にする（`null` を渡すと文字の `'null'`。M8 までの古い選手〔`careerRoles` が null〕や `role` のない古い state では呼ばない。D-083） | `'regular'` → `'レギュラー'`、`'bench'` → `'ベンチ入り'`、`'out'` → `'ベンチ外'` |
| `endingLabel(ending, config?)`（M9） | 終わり方の文（`config.draft.endingLabels[ending.reason]`）。`ending` は `state.ending`（`reason` がない古い形は `type` から：joined → 入団、retired → 引退の既定の文） | `{ reason: 'released' }` → `'戦力外で引退'`、`'quit'` → `'引退を選んだ'`、`'lastDraft'` → `'指名されず引退'`、`'joined'` → `'入団'`、`reason` のない古い形の引退 → `endingLabels.retired`（`'引退'`）（PO の決定。T-910、D-079）。`ending` が null（まだ終わっていない state など）だと文字の `'undefined'` になるので、`state.ending` があるときだけ呼ぶ（D-083） |
| `abilityLabel(id, config?)` | 特殊能力の名前（`talent:power` → `'長打の才'`） | |
| `abilityKind(id, config?)` | `'talent' \| 'rare' \| 'minus'` | |
| `versionLabel(config?)`（M7） | `'ver ' + config.meta.version`（`config.meta.versionPrefix` + `version`） | `'ver 0.1'`（タイトル、遊び方の末尾） |
| `outcomeLabel(id, config?)`（M7） | 役の格の名前（`config.slot.outcomes` の `label`）。知らない id はそのまま文字にする | `'homeRun'` → `'超特大'` |
| `reelLine(reel, position, role?, config?)`（M7、D-062。M9 の追加で `role`、T-918。M10 で `stage`〔表の下の「M10 の追加」〕） | リールの「今年の成績」`{ stat, outcome, grade, metric, value, mark, text }`。**M9 の追加（U7・U10、D-081）**：`role`（その年の立場。`spin` イベントの `role` を渡す）が `'out'`（ベンチ外）なら、どの能力（球速も）も `metric` は `config.slot.reelStats.practiceMetric`（「練習」）、`value` は格の名前（`grade` と同じ）、`text` は `'練習 特大！'` の形（試合の成績は出さない）。`role` を省く・null・`'regular'`・`'bench'` なら下のとおり。3番目の引数が object なら config として読む（M7 の呼び方 `reelLine(reel, position, config)` も動く）。球速の `metric` は、`velocityKmh(reel.after) > velocityKmh(reel.before)`（km/h の表示〔切り捨て〕が上がった）ときだけ「最速更新」、それ以外は「最速」（`reel.before` がないときは M7 のとおり `reel.gain > 0`）。M7 の説明：`reel` は `spin` イベントのリール（`stat`・`outcome`・`gain`・`after` を読む）、`position` は `state.player.position`。`grade` は格の名前、`metric` は指標の名前（小さく出す）、`value` は成績（大きく出す）、`mark` は `''`・`'！'`・`'！！'`（`config.slot.outcomes[i].mark`）、`text` は `metric + ' ' + value + mark`。成績は `config.slot.reelStats` の表を役の並びの番号で引く（能力の値やランクとは関係しない）。守備位置ごとの表 `reelStats.byPosition[position][stat]` があればそれを使い、なければ `reelStats.byStat[stat]`（いまあるのは捕手の肩力 `byPosition.catcher.arm` だけ。T-701 で一般化、PO が受け入れ）。球速（`velocity`）だけは `value` が `velocityKmh(reel.after) + 'km/h'`、`metric` は `reel.gain > 0` なら `reelStats.byStat.velocity.metric`（「最速更新」）、そうでなければ `metricNoGain`（「最速」。D-065） | ミートの大 → `{ metric: '打率', value: '3割', mark: '！', text: '打率 3割！' }`、球速の中で after 56 → `{ metric: '最速更新', value: '138km/h', mark: '', … }` |
| `tierLabel(tier, stage, config?)`（M7、D-063） | 大会の段の名前。`config.tournament.tierLabels[stage][tier]`。`stage` がないか知らなければ `tournament.tiers[tier].label`（高校の名前）。`tier` が null・undefined・負なら `config.tournament.noTierLabel`（「出場なし」）。段の範囲外（5 以上）は `undefined`（T-701、PO が受け入れ） | `(4, 'university')` → `'春秋連覇'`、`(4, 'workHigh')` → `'前後期完全優勝'`、`(1, 'junior')` → `'地区大会ベスト8'` |
| `teammateMatchLabel(type, config?)`（M8） | 相性と倍率の文字。`config.teammates.positionMatch[type].label + ' ×' + mult`（倍率は末尾の0を付けない）。知らない type はそのまま文字にして返す（`String(type)`。`outcomeLabel` と同じ扱い。T-801、PO が受け入れ。D-073） | `'same'` → `'同じポジション ×1.5'`、`'otherField'` → `'守備位置が違う ×0.75'`、`'cross'` → `'投手と野手 ×0.5'` |
| `bonusText(x)`（M8） | 成長ボーナスの百分率の文字。`'+'` ＋ 百分率を小数2桁で四捨五入し末尾の0と小数点を省いた数 ＋ `'%'` | 0.045 → `'+4.5%'`、0.0075 → `'+0.75%'`、0.09 → `'+9%'`、0.13499999999999998 → `'+13.5%'`、0 → `'+0%'` |
| `tournamentFormat(stage, config?)`（M7） | `'cup'` か `'league'`（`config.tournament.names[stage].format`。知らない段階は `'cup'`） | `'university'` → `'league'` |
| `routeLabel(route, drafted, config?)` | `'高卒'`、`'大卒'`、`'高卒社会人'`、`'大卒社会人'`。`drafted` が false なら `'引退'`（16節の `draft.routeLabels`。M6 では引退の結果カード用に残す） | |
| `draftRankLabel(rank)` | `'1位'`〜`'6位'`、null なら `'指名なし'`（M6：育成はない。D-055） | |
| `sortPlayers(players, by)` | 並べ替えた新しい配列。`by`：`'new'`（作成の新しい順）/ `'old'` / `'eval'`（評価の高い順）/ `'overall'`（総合の高い順） | 選手名鑑 |
| `growthBreakdown(spinEvent, config?)`（M9 の追加、T-918。U4） | `{ mult, rows }`。`mult` は `spinEvent.mult`。`rows` は内訳の行の配列 `{ id, label, mult, text, note }` で、並びは `'school'`（学校と立場。`label` は「強豪私立高・ベンチ入り」「貧乏私立高・大当たり年」の形）、`'growthType'`（成長型。伸び悩みがあれば `note` に「伸び悩み −0.1」）、`'mode'`（モード）、`'teammates'`（チームメイト。`label` に合計の `bonusText`）、ゾーン中なら `'zone'`（`mult: null`。`text` は「特大以上が出やすい」の形。倍率ではない）。`mult` が数の行の積は `spinEvent.mult` と一致する（誤差 1e-9 以内）。倍率が1の行も出す。`text` は `'×1.4'` の形（小数2桁まで、末尾の0は付けない）。文言は config（`slot.breakdownLabels`）。`multInfo` のない古いイベントでは `multParts` から作れる行だけ出す。**M9 の追加（T-921、D-084 (1)）**：各行に `hidden`（真偽）を足す。成長型の行は `multInfo.growthTypeRevealed === false`（成長型がまだ分かっていない年）のとき true、ほかの行と、`multInfo` や `growthTypeRevealed` のない古いイベントでは false。`hidden` の行も `mult`・`text`・`note` は内部の値のまま返す（数のある行の積と `spin.mult` の一致はこの値で成り立つ）。数を伏せて「？」にするのは画面（13節 U4） | `{ mult: 1.2, rows: [{ id: 'school', label: '公立高校・レギュラー', mult: 1.1, text: '×1.1', note: null, hidden: false }, …] }` |
| `gainNote(kind, mode, config?)`（M9 の追加、T-918。U4） | 文字。`kind` が `'halved'` なら80以上の半減の意味（「能力が80以上なので伸びが半分」の形、80 は `slot.highStatThreshold`）、`'capped'` ならモードの上限の意味（「このモードの能力の上限 N に届いた」の形、N は `modes[mode].statCap`）。文言は config（`slot.gainNotes`） | リールの「半減」「上限」の札を押したとき |
| `abilityDescription(id, config?)`（M9 の追加、T-918。U5） | 特殊能力の効果の説明の文（1行、短く）。〇〇の才は能力の名前を入れた共通の文、レア・マイナスはそれぞれの文。文言は config（`abilities.talent.description`・`abilities.rare.<id>.description`・`abilities.minus.<id>.description`）。数は config の値と矛盾しないこと（例「伸びなしが半分」は `missMult: 0.5`）。知らない id は空文字 | 特殊能力の札を押したとき、遊び方の一覧 |
| `gradeShortLabel(stage, year, config?)`（M9 の追加、T-918。U11） | 短い学年の呼び名。社会人は `'社1'`〜（`timeline.gradeLabels.<段階>.short`）、ほかは `gradeLabel` と同じ | 上の帯・経歴など狭い所 |
| `stageWords(stage, config?)`（M9 の追加、T-918。U11） | `{ join, choose, place }`。小学 `{ join: '入団', … }`、中学〜大学 `{ join: '入学', choose: '進学先を選ぶ', place: '進学先' }`、社会人 `{ join: '入社', choose: '所属先を選ぶ', place: '所属先' }`（`timeline.stageWords`） | 進学先選択の見出し、年の初めの発表、経歴 |
| `schoolTypeLabel(type, stage, config?)`（M9 の追加、T-918。U11） | 学校の種類の段階ごとの呼び名（`config.schools.names[type][時期]`、小学は少年野球チームの名前）。School の `label` と同じ値 | 画面で種類の呼び名を揃える（進学先カード・上の帯・経歴・結果カード） |
| `roleWarning(roleChances, config?)`（M9 の追加、T-918。U8） | 真偽。`roleChances.regular < schools.roleWarnBelow` かつ `roleChances.bench < schools.roleWarnBelow`（0.2）なら true | 進学先を選ぶときの確認を出すか |

**M10 の追加（T-1001。PM 承認、D-095）**：`reelLine` に段階の引数を足す。形は `reelLine(reel, position, role?, stage?, config?)`。

- `stage`（その年の段階。`spin` イベントの `stage` を渡す。`'elementary'`〜`'workUniv'`）を渡すと、数を数える指標（ホームラン・盗塁・バックホーム刺殺・ファインプレー・四球・完投・奪三振）の `value` を段階の表 `config.slot.reelStats.byStage[stage][reel.stat]`（役の並びの番号で引く）から出す。`metric`・`grade`・`mark` は段階で変わらない
- 表の引き方の順：守備位置の表（`byPosition[position][stat]`。いまは捕手の肩力〔盗塁阻止率〕だけ）→ 段階の表（`byStage[stage][stat]`）→ `byStat[stat]`。率の指標（打率・ストライク率・被打率・盗塁阻止率）と球速は段階で変えない（`byStage` に置かない。PO の決定 P4 の推奨）。ベンチ外（`role === 'out'`）の「練習 ＜格＞」は段階によらず M9 のまま
- `stage` を省く・null・知らない段階なら `byStat`。M10 から `byStat` の数を数える指標の値は高校の物差し（企画書「リールの見せ方」の表）。遊び方の役の表は `stage: 'high'` で出す
- 古い呼び方はそのまま動く：`reelLine(reel, position)`、`(reel, position, config)`、`(reel, position, role)`、`(reel, position, role, config)`。3番目か4番目の引数が object なら、それを config として読む
- 表示だけの関数で、乱数・規則・state には関係しない（sim の値は変わらない）
- 例（P4 の推奨の表）：`reelLine({ stat: 'eye', outcome: 'homeRun', gain: 11, after: 40 }, 'short', 'regular', 'elementary')` → `{ metric: '四球', value: '14個', mark: '！！', text: '四球 14個！！' }`。同じリールで `stage` が `'high'` か省略なら `'四球 30個！！'`

**M11 の追加（T-1103。V4・V5・V6。企画書「リールの見せ方」「能力項目」の節）**：`reelLine` の形は変えない（`reelLine(reel, position, role?, stage?, config?)`）。足すのは次の3つで、どれも**表示だけ**の変更（伸びの量・確率・スカウト評価・乱数の並びには関係しない。sim の出力は変わらない）。

- **(V4) 能力ランクで1段ずらす**：成績を引く段を、`reel.before`（スピンの前の能力）のランクで1段ずらす。`before >= config.slot.reelStats.rankShift.upFrom`（70。A 以上）なら1段上、`before <= rankShift.downTo`（39。E 以下）なら1段下、その間（40〜69。B〜D）はその段のまま。表の両端は超えない（ドパ級の1段上はドパ級、伸びなしの1段下は伸びなし）。**`grade`（格の名前）・`mark`（！・！！）はずらさない**（役のまま）。`reel.before` がない古いイベントではずらさない。球速（`velocity`）と「練習」の年にはかけない
- **(V6) 公式戦に出られない年**：3番目の引数 `role` に `'none'` を渡せるようにする。`'none'` は `'out'` と同じ「練習 ＜格＞」の出し方（`metric` は `reelStats.practiceMetric`、`value` は格の名前、ずらしなし）。画面は `spin` イベントの `playsGames === false`（8節）のときに `'none'` を渡す（ベンチ外は今までどおり `'out'`）。`roleLabel` など立場を出すほかの関数に `'none'` は渡さない
- **(V6) ベンチ入りの年は半分**：`role === 'bench'` のとき、**数を数える指標**（`config.slot.reelStats.countedStats`。ホームラン・盗塁・本塁補殺・ファインプレー・四球・完投・奪三振）の `value` の数を半分にして切り捨てる（単位はそのまま。`'7本'` → `'3本'`）。率の指標（打率・盗塁阻止率・ストライク率・被打率）と球速はそのまま。順は「表を引く（守備位置 → 段階 → `byStat`）→ (V4) のずらし → 半分」
- **(V5) 球速**：`value` は `velocityKmh(reel.after, stage)`、「最速更新」かどうかの比較も同じ段階の式で行う（`velocityKmh(reel.after, stage) > velocityKmh(reel.before, stage)`）。段階が上がった最初の年は、同じ数値でも表示が上がる（式がそうなっている）

| 関数 | 戻り値 | 例 |
| --- | --- | --- |
| `titles(state, config?)`（M11、T-1106。V9・D-109） | 称号の小札の配列 `[{ id, label, note }]`（条件を満たしたものだけ。並びは `config.result.titles` の順。満たすものがなければ空の配列）。`state.phase` が `'result'` でなければ空の配列。**入団した周回だけでなく、引退・指名漏れの周回でも条件を満たせば返す**（V9 の趣旨）。乱数を引かず state に触らない | `[{ id: 'draft1', label: 'ドラ1', note: '1位指名で入団' }]` |
| `recordUpdates(state, records, config?)`（M11、T-1106。V9・D-109） | `{ bestOverall, bestRank, championship }`（それぞれ真偽）。`records` は `Dopa.save.rosterRecords(...)`（11節）。その周回の値が名鑑の記録を超えたら true。名鑑が空（`records.count === 0`）のときは、総合があれば `bestOverall: true`。`state.phase` が `'result'` でなければすべて false。**指名漏れ・引退の周回でも出す**（保存はしない） | 指名漏れでも `{ bestOverall: true, … }` なら画面に「最高総合更新！」 |
| `sortTeammates(player, players, config?)`（M13、W1。D-121） | 並べ替えた新しい配列 | チームメイト選択の並び。相性のあとのボーナス（`teammateMatch(player, p).bonus`）の大きい順 → 評価（`teammateEval(p).score`）の高い順 → 新しい順（`createdAt` の大きい順）→ 元の並び。「同じ値」は差が 1e-9 未満。`player` が読めないときは `teammateMatch` と同じく Error。入力の配列を書き換えない。名鑑の `sortPlayers` は変えない。`createdAt` のない選手はいちばん古い扱い（どちらもなければ元の並び）。同じ `id` の選手も除かずに並べる（除くのは `recommendTeammates` だけ） |
| `teammateFilters(config?)`（M13、W1） | `[{ id, label }]`（`config.teammates.filters` の並び。既定は `all` すべて／`same` 同じ／`pitcher` 投手／`catcher` 捕手／`infield` 内野／`outfield` 外野） | 絞り込みのボタンの並び |
| `teammateFilterMatch(player, savedPlayer, filterId, config?)`（M13、W1。D-121） | 真偽 | その選手が絞り込みに入るか。`all` は常に true、`same` は `teammateMatch(player, savedPlayer).type === 'same'`（投手どうしは速球派・技巧派でも同じ）、ほかは `config.teammates.filters` のその区分の `positions` に `savedPlayer.position` があるか。知らない `filterId` は `all` として扱う。`positions` を持たない区分（`all`・`same` 以外）は true、`savedPlayer` が object でなければ false。0人のときの文は `config.teammates.filterEmpty` |
| `shareText(kind, state, config?)`（M13、W4。D-123・D-128） | 共有する文（文字列。URL は含まない） | `kind` が `'title'` なら `config.share.titleText` に半角の空白と `config.share.hashtag` を付けた文（「1タップで1年が進む育成スロット野球『ドパ球』 #ドパ球」）。`'title'` は `state` を読まない（省いてよい）。`'result'` なら `state.phase === 'result'` の結果の文：`config.share.resultTexts` の型を埋め、終わりに半角の空白と `hashtag` を付ける（`titleText`・`resultTexts` の型にはハッシュタグを入れず、`shareText` が付ける）。型を選ぶキーは `ending.reason`（`joined`・`quit`・`lastDraft`・`released`）。`reason` がない（か `resultTexts` にない）古い形の Ending は `type` から選ぶ（`'joined'` → `joined`、それ以外 → `retired`）。埋める値：`{name}` 選手名（そのまま。置換の記号も文字として入る）、`{position}` 守備位置の名前（`config.player.positions` の `label`。投手は速球派・技巧派を付けず「投手」だけ）、`{route}` 最後に受けたドラフトの区分（`ending.route` の `draft.routeLabels`。「高卒」など）、`{rank}` 指名順位（`draftRankLabel`。「2位」）、`{age}` 最後に受けたドラフトの年齢（`ending.draftAge`）、`{grade}` 退団した学年（`released` だけ。`ending.release` の `gradeLabel`。「社会人2年目」）、`{overall}`・`{overallRank}` 総合とそのランク（**結果カードと同じ値**：入団は `state.result.overall`、引退は `overall(state.player.stats)` を `statValue`〔切り捨て〕と `rank` に通す）。読めない値は空の文字列。Error：`'result'` で `state` がない（「状態がありません」）、`phase` が `'result'` でないか `ending`・`player` がない（「結果の局面ではありません（phase: …）」）、知らない `kind`（「知らない共有の種類です: …」）。乱数を引かず state に触らない | `'ドパ太郎（遊撃手）が高卒2位指名で入団！ 総合72（A） #ドパ球'`、`'ドパ太郎（遊撃手）は23歳の最後のドラフトでも指名されず、引退。 総合61（B） #ドパ球'` |

モード・段階・学校の種類・守備位置・成長型・役・大会の段の名前は、`Dopa.config` の各 `label` を UI が直接読む。

## 11. 保存データ（`Dopa.save`、`dopadama.v1`）

localStorage のキーは `config.save.storageKey`（`'dopadama.v1'`）の1つだけ。値は Store の JSON。

```js
Store = {
  v: 1,
  players: SavedPlayer[],   // 保存した順（古い順）
}

SavedPlayer = {
  v: 1,
  // 基本
  id: 'p3k9x0a2',
  name: 'ドパ太郎',
  kind: 'batter',
  position: 'short',
  pitcherStyle: null,
  createdAt: 1764900000000,   // newGame の now
  // 能力
  stats: { contact: 71.25, … },   // 小数第2位に丸めた値
  overall: 66.4,                  // 丸めた stats から計算した総合（小数第2位に丸める）
  abilities: ['talent:power', 'bigStage'],   // 特殊能力の識別子（得た順）
  // 素質
  growthType: 'late',
  genius: true,
  // 経歴
  career: [
    {
      stage: 'high',
      school: { type: 'elite', name: '青嵐学園' },
      regularYear: 1,                // レギュラーを取った学年。取れなければ null
      tiers: [2, 3, 4],              // 毎年の大会成績（段）。出ていない年は null。配列の長さはその段階の年数（ベンチ入りで出た大会も入る）
      roles: ['bench', 'regular', 'regular'],  // M9（D-074、任意）：毎年の立場（'regular' | 'bench' | 'out'）。tiers と同じ長さ。
                                     // M8 までに保存した選手にはない（parse は項目を足さない。読む側は Dopa.save.careerRoles で null と読む。D-079）
      bestTier: 4,                   // -1〜4
      draft: { kind: 'high', year: 3, age: 18, scout: 74.2, line: 71, drafted: true, rank: 2, decision: 'join' } | null,  // その段階で受けた最後のドラフト。
                                     // decision（M6）は 'join' | 'refuse' | 'continue'（保存されるのは入団した選手だけなので 'retire' はない）。
                                     // M9：year・age を足す（古いデータにはない）
      drafts: [ /* draft と同じ形 */ ], // M9（D-075、任意）：その段階で受けたドラフトの全部（古い順。高卒社会人は最大3つ。最後は draft と同じ）。
                                     // 古いデータにはない（parse は項目を足さない。読む側は Dopa.save.careerDrafts で
                                     //   draft から [draft]、draft が null なら [] と読む。D-079）
    },
    // elementary から最後の段階まで
  ],
  // 結果
  mode: 'normal',
  route: 'high',              // 最後に受けたドラフトの種類（＝入団したドラフト）
  drafted: true,              // M6：保存されるのは入団した選手だけなので常に true（D-053）
  draftRank: 2,               // 1〜6（M6：育成はない。D-055）
  // team は M6 で廃止（D-057）
  draftAge: 18,               // 最後に受けたドラフトの年齢（M9：高卒社会人は 21・22・23）
  potentialAdjust: 8,         // 伸びしろ補正（下記）
  // つながり
  teammates: [ { id: 'p…', name: '…', evalRank: 'B', inherited: 'bigStage' } ],  // inherited は受け継いだ特殊能力。なければ null
}
```

伸びしろ補正（`potentialAdjust`）：

- 通常モードで作った選手：入団したドラフトの種類で `config.teammates.potentialAdjust` の値（high +8、university +3、workHigh +3、workUniv 0）。「指名されなかった −5」は M6 でなくなった（D-053：指名されなかった選手は保存しない）。M9（D-075）：入団したときの年齢の値が `config.teammates.potentialAdjustByAge[種類][年齢]` にあればそれを使う（高卒社会人の22歳 +2、23歳 +1。21歳は +3 のまま）
- 接待・超接待で作った選手：常に 0（D-006、D-024）
- 能力・総合は入団時の伸び（D-056）を当てたあとの値。チームメイトの評価にもそのまま効く

関数（すべて純粋。引数を書き換えない）：

| 関数 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.save.emptyStore()` | Store | `{ v: 1, players: [] }` |
| `Dopa.save.parse(text, config?)` | `{ store, ok, error, dropped }` | JSON の文字列を読む。`null`・空・壊れた JSON・`v` が違うときは `store` に空の Store、`ok: false`、`error` に理由（`'empty'`：null・空文字 / `'json'`：壊れた JSON / `'shape'`：Store の形でない / `'version'`：知らない版）。読めたら `ok: true`、`error: null`。形の正しくない選手（下の「選手の形の検査」）と、同じ `id` の2人目以降は捨て、捨てた人数を `dropped` に入れる（読めなかったときは 0） |
| `Dopa.save.serialize(store)` | 文字列 | JSON にする |
| `Dopa.save.addPlayer(store, player, config?)` | `{ store, overLimit, excess }` | 末尾に足す。同じ `id` があれば、その場所で置き換える（並びは変えない）。形の正しくない選手なら足さずに例外（`code: 'BAD_PLAYER'`）。`overLimit` は `players.length > config.save.maxPlayers`、`excess` は超えた人数。超えても足す（削除を促すのは UI。D-008）。上限は `config.save.maxPlayers`＝20（M6、D-058） |
| `Dopa.save.removePlayer(store, id)` | Store | その `id` の選手を除く |
| `Dopa.save.findPlayer(store, id)` | SavedPlayer または null | |
| `Dopa.save.careerRoles(entry)`（M9、T-910。D-079） | 配列か null | 経歴の1段階（保存データの `career` の要素、または StageRecord）の年ごとの立場。`roles` があればその写し、ない（M8 までのデータ）・null なら null（UI は立場を出さない） |
| `Dopa.save.careerDrafts(entry)`（M9、T-910。D-079） | 配列 | 経歴の1段階のドラフトの全部（古い順）。`drafts` があればその写し、なければ `draft` から `[draft]`、`draft` が null なら `[]`。UI の結果カード・名鑑はこれで読む（`entry.drafts` を直接読まない） |
| `Dopa.save.rosterRecords(players, config?)`（M11、T-1106。V9・D-109） | `{ count, bestOverall, bestRank, championships }` | 名鑑の記録。`players` は SavedPlayer の配列（`store.players`。配列でない・null なら空として扱う）。`count` は人数、`bestOverall` は総合の最高（小数。0人なら null）、`bestRank` は指名順位のいちばん良い値（1がいちばん良い。0人なら null）、`championships` は全段階の経歴で大会の最高の段（`tier === 4`）だった年の通算。**新しい保存のキーは作らない**（D-109）。形の正しくない選手は `parse` が先に捨てている前提で、読めない項目は数えない。乱数を引かず、players を書き換えない |

選手の形の検査（`parse` と `addPlayer` の共通。T-308、D-042）：上の SavedPlayer の形に加え、次の範囲を1つでも外れた選手は丸ごと捨てる（`addPlayer` では `BAD_PLAYER`）。

- 能力（`stats` の各値）と `overall`：`config.stats.min`〜`max`（0〜100、両端を含む）の有限の数
- `name`：`validateName`（9節）を通り、整えたあとの形のまま（空でない、8文字以内、制御文字なし、前後に空白なし）
- `career`：段階の数（`config.timeline.stages` のキーの数）以内。各段階の `tiers` はその段階のスピン数以内（M9：高卒社会人は5以内）
- M9：`roles`（任意）は、あれば `tiers` と同じ長さの配列で、各値が `'regular'`・`'bench'`・`'out'` のどれか（`null` も可。古いデータの読み替えのため）。`drafts`（任意）は、あれば配列で、長さがその段階の `draftYears` の数以内
- `abilities`：`config.abilities.maxCount`（5）以内（重なりを除く前の配列の長さで数える）
- `teammates`：`config.teammates.maxCount`（3）以内
- M6（D-053）：`drafted` が true で、`draftRank` が1〜6の整数（`'development'` は下の読み替えのあと）。`drafted: false` の選手は捨てる（`addPlayer` では `BAD_PLAYER`、`chooseTeammates` では `BAD_ACTION`）

古い保存データの読み替え（M6。`parse` だけが行う。`addPlayer` は読み替えずに検査する）：M5 までに保存した選手は、版（`v: 1`、キー `dopadama.v1`）を変えずに次のように読む。

| 古いデータ | 読み方 |
| --- | --- |
| 指名されなかった選手（`drafted: false`。D-001 で保存していた） | 捨てる（`dropped` に数える）。D-039 のとおり、UI は最初に上書きする前に元の文字列を `dopadama.v1.bak` に控えるので、データは失われない |
| 育成で指名された選手（`draftRank: 'development'`、経歴の `draft.rank: 'development'`） | 6位として読む（`draftRank: 6`、`rank: 6`。D-055）。伸びしろ補正はそのまま |
| 球団（`team`） | 無視する（読んだ選手からキーを除く。D-057） |
| 経歴の `draft.decision` がない | 指名された段階は `'join'`、指名されなかった段階は `'continue'` と読む（M5 までは指名＝入団、指名漏れ＝次へ進む、だったため） |
| 能力・総合 | そのまま（入団時の伸び〔D-056〕は足さない） |
| M9：経歴の `roles` がない（M8 まで） | 項目を足さない（`parse` → `serialize` で元の文字列と同じ。PO の決定、D-079）。読む側は `careerRoles` で `null`（立場はわからない。UI は立場を出さない） |
| M9：経歴の `drafts` がない（M8 まで） | 項目を足さない（同上）。読む側は `careerDrafts` で、`draft` があれば `[draft]`、`null` なら `[]` |
| M9：経歴の `draft` の `year`・`age` がない（M8 まで） | そのまま（足さない。UI は使うときに、なければ出さない） |

UI の受け持ち（T-302）：起動時に `localStorage.getItem(key)` を try/catch で読み、`parse` に渡す。保存は `serialize` して `setItem`（try/catch）。localStorage が使えないときは、メモリ上の Store で遊べるようにし、保存できないことを画面に出す。

- `parse` が `ok: false` を返したとき（`error` が `'json'`・`'shape'`・`'version'`）は、UI は localStorage を上書き保存しない（元のデータを残す。D-031、T-302）。`'empty'` はまだ何も保存していないだけなので、ふつうに保存してよい
- `step` の `chooseTeammates` に渡す選手は、人数が `config.teammates.maxCount` を超える、配列でない、形の正しくない選手が入っている、同じ `id` の選手が2人以上いる（M8、D-067）ときは `BAD_ACTION`（5節）
- M9（D-078）：保存データの形と版（`v: 1`、キー `dopadama.v1`）は変えない。足すのは経歴の任意の項目 `roles`・`drafts` と、`draft` の `year`・`age` だけ。戦力外の判定の記録は保存しない（戦力外になった選手は保存されず、保存される選手の判定はすべて残留のため）
- M8（D-067）：保存データの `teammates`（つながり）に同じ `id` が2つ以上並んでいても（M7 までに同じ選手を何人分も選んで入団した選手）、そのまま読む（捨てない・まとめない・`dropped` に数えない）。結果カード・名鑑では並びのまま出す。相性はつながりに保存しない。保存データの形と版（`v: 1`）は M8 で変えない

### 前回の設定（LastSetup。M10、T-1001。PM 承認、D-095）

「前回と同じ設定」で始めるための、前回遊んだときの設定。選手の保存（Store）とは別のキー `config.save.storageKey + '.' + config.save.lastSetup.pref`（`'dopadama.v1.last'`）に、文字列（JSON）で置く。読み書きは UI（13節の `ui.readPref`・`ui.writePref` と同じ決まり：ふつうに開いたときだけ localStorage、try/catch）。形と検査は `Dopa.save`（純粋な関数。localStorage には触らない）。

```js
LastSetup = {
  v: 1,                       // 形の版（config.save.lastSetup.version）。違う版は読まない
  mode: 'easy',               // config.modes のキー
  name: 'ドパ太郎',            // validateName を通り、整えたあとの形のまま
  position: 'short',          // config.player.positions のキー
  teammates: ['p3k9x0a2'],    // 連れていったチームメイトの id（選んだ順。0〜config.teammates.maxCount 人、重なりなし）。
                              // PO の決定 P1 で「含めない」なら常に []（項目は残す）
}
```

| 関数 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.save.lastSetupOf(state, config?)` | LastSetup か null | 1年目が始まったあとの state（`state.mode` と `state.player` があり、`phase` が `mode`・`create`・`teammates` でない）から作る。`teammates` は `state.teammates` の `id` の並び（`parseLastSetup` と同じ決まりで、形の正しくない id・重なり・上限を超えた分は捨てる）。それ以外の state は null。`mode`・`name`・`position` が LastSetup の形にならない（`parseLastSetup` で往復できない）ときも null（D-097）。乱数は引かない |
| `Dopa.save.parseLastSetup(text, config?)` | `{ setup, ok, error }` | 文字列を読む。**例外を投げない**。`error`：`'empty'`（null・空文字）/ `'json'`（壊れた JSON）/ `'shape'`（文字列でない値〔number・object など〕、JSON の中身が object でない、`mode`・`name`・`position` のどれかが正しくない）/ `'version'`（`v` が `config.save.lastSetup.version` と違う）。判定の順は「文字列か → JSON → object か → `v` → 中身」（`v` が違えば中身が正しくなくても `'version'`。D-097）。読めたら `ok: true`・`error: null`・`setup` に LastSetup の写し。読めなければ `ok: false`・`setup: null`。`teammates` は、配列でなければ `[]`、id の形（`makeId` の形：`config.player.id.prefix` で始まり、英小文字と数字がちょうど `length` 文字。D-097）でない値・重なりの2つめ以降・上限を超えた分を捨てて読む（全体は捨てない）。知らないキーは写さない |
| `Dopa.save.serializeLastSetup(setup)` | 文字列 | JSON にする |
| `Dopa.save.lastTeammates(store, setup)` | SavedPlayer[] | `setup.teammates` の id のうち、`store` にいる選手を id の並びで返す（いない id は飛ばす）。UI がチームメイト選択で最初から選んでおく選手。`setup` が null なら `[]` |

- 互換：M9 まではこのキーがない（`'empty'` と同じ扱いで、ボタンを出さない）。版を上げるときは、古い版を読み替えるか捨てるかを決めて `parseLastSetup` に書く（M10 は `v: 1` だけ）。読めないデータは上書きしてよい（選手の保存と違い、控え〔`.bak`〕は作らない。失っても1回分の入力の手間だけのため）
- 抽選（初期能力・成長型・天才型）と seed は保存しない。「前回と同じ設定」で始めても `newGame` の seed は毎回新しく、抽選は引き直す（D-070 の「戻っても同じ選手」は同じプレイの中の話）
- 確認用の `?seed=` などの URL では読み書きしない（D-043。`ui.prefStorage` の決まり）

- **M14**：`save.maxPlayers` は100、`Dopa.save.isFull`・`replacePlayer`（X2）、SavedPlayer の `v: 2`（X5）は **18.6節**

## 12. 画面ID（`?screen=`）と仮の状態（`Dopa.fixtures`、`?seed=`）

### 画面IDの一覧

| 画面ID | 企画書の画面 | 描くもの | 直接開いたときの仮の状態 |
| --- | --- | --- | --- |
| `title` | タイトル | ロゴ、はじめる、選手名鑑、遊び方 | なし |
| `mode` | モード選択 | `pending.modes` | `newGame` 直後 |
| `create` | 選手作成 | 名前、投手か野手か、守備位置。`playerCreated`・`geniusRevealed` の演出 | `mode` で `normal` を選んだ直後 |
| `teammates` | チームメイト選択 | 保存した選手のカード、評価ランク、特殊能力、自分との相性とかけたあとのボーナス（M8）、ボーナスの合計 | `create` のあと。`players` に見本の選手 |
| `school` | 進学先選択 | `pending.offers` の3枚 | 最初の `phase: 'school'`（中学） |
| `regular` | レギュラー発表 | 直前の events の `regularCheck`（と `poorLuck`、`zone`） | 高校の `chooseSchool` で `elite`（なければ `public`）を選んだ直後（下記） |
| `play` | プレイ | 学年・所属・レギュラー、リール、能力一覧。直前の events の `spin` を止まった形で見せる | 2回目の `spin` を待つ状態（events は1回目の `spin` の結果） |
| `tournament` | 大会 | `pending` の大会名。行動のあとは `tournament` イベント | 最初の `phase: 'tournament'`（小6） |
| `draft` | ドラフト会議 | `pending.kind`、`scoutBreakdown`。行動のあとは `draft` イベント。M6：`phase: 'draftChoice'` のときは同じ画面の中で `pending.options` の選択のボタンを出す（新しい画面IDは作らない）。社会人のドラフトは選択なしで結果へ | 最初の `phase: 'draft'`（高校） |
| `result` | 結果カード | 入団：`state.result`（SavedPlayer）。引退（M6）：`state.player`・`state.career`・`state.ending` と「保存されません」の旨 | `phase: 'result'` まで進めた、入団で終わった状態（下記） |
| `roster` | 選手名鑑 | 保存した選手の一覧（20人まで。D-058）、並べ替え、削除 | `players` に見本の選手 |
| `howto` | 遊び方 | 本文（接待・超接待は小粒になること、データ消去で保存が消えること） | なし |
| `sim` | バランス検証（`?sim`） | `Dopa.sim.overview` の表 | なし（14節） |

### `Dopa.fixtures`

| 関数 | 戻り値 |
| --- | --- |
| `Dopa.fixtures.forScreen(screenId, seed, config?)` | `{ state, events, players }`。`state` は上の表の状態（なしなら null）、`events` はその状態を作った最後の `step` の events（なければ空）、`players` は見本の SavedPlayer の配列（`teammates`・`roster` では6人、ほかは空） |
| `Dopa.fixtures.samplePlayers(seed, count, config?)` | SavedPlayer の配列。`Dopa.sim.playOne` を seed から順にずらした値で回して作る |

- `?seed=` がなければ seed は 1
- 仮の状態は、`newGame({ seed, now: 0 })` から `Dopa.sim.autoAction`（14節、`policy: 'smart'`）で目的の局面まで進めて作る。選手は名前 `'ドパ太郎'`、守備位置は `config.player.positions` のキーの並びの `seed % 7` 番目、チームメイトなし
- `regular` は、高校の進学先選びで `elite` を選んで（候補になければ `public`）進めた直後。どちらもレギュラーが確定しない学校なので、`regularCheck` に本当の判定が出る
- 遊んでいる途中の `regular` の出し方（D-032）：`phase: 'spin'` で止まった `step` の events に、`regularCheck` があるとき、または貧乏校の大当たり年・外れ年（`poorLuck` の `luck` が `jackpot`・`bust`）があるときに、`play` の前に `regular` を出す。普通の年（`luck: 'normal'`）だけなら出さない。見せる順は「前の年のスピンの結果（`spin`、`abilityGained` など） → 年の始めの出来事（`yearStarted` 以降の `regularCheck`・`zone`・`poorLuck`）」
- `result`（M6）：autoAction（smart は「指名なら入団、指名漏れなら進む」）で最後まで進め、入団で終わった状態を返す。引退で終わったら seed を1つずつずらして探す（最大 `config.sim.fixtureSearchMax` 回。見つからなければ最後の状態）。`players` 以外の見本の選手（`samplePlayers`）も、入団で終わった選手だけを集める（引退した seed は飛ばす）
- 同じ seed なら毎回同じ状態になる（スクリーンショットが揺れない）
- 知らない画面IDなら `{ state: null, events: [], players: [] }`

UI は `?screen=X&seed=N` で開いたら、`Dopa.fixtures.forScreen(X, N)` の結果で画面 X を描く。そこから先の操作は、ふつうに `step` で続けてよい。

M6 で dev-ui が足す見本（名前はこのとおり。状態は `step` と `Dopa.fixtures` で作り、規則は持たない）：

| 見本 | 中身 |
| --- | --- |
| `draft:choice-pick` | 高校で指名され、`draftChoice`（入団する／指名を拒否して進む）で止まった状態 |
| `draft:choice-miss` | 高校で指名されず、`draftChoice`（やめる／次の進路へ進む）で止まった状態 |
| `draft:choice-univ` | 大学のドラフトのあとの `draftChoice`（指名・指名漏れのどちらでもよい） |
| `draft:work-retire` | 社会人のドラフトで指名されず、選択なしで引退が決まった直後 |
| `result:retired` | 引退で終わった結果カード（保存しない旨） |
| `result:bonus` | 入団時の伸び（`draftBonus`）を見せている結果カード（または入団の直後） |
| `roster:full` | 名鑑が20人を超えて削除を促している状態 |
| `draft:choice-confirm`（T-602） | `draft:choice-miss` と同じ場面で、「やめる（引退）」を1回押した形（2回押しの確かめ。`ctx.armChoice: 'retire'`、見本は時間切れにしない） |
| `draft:work-join`（T-602） | 社会人のドラフトで指名され、選択なしで入団が決まった直後 |
| `result:refused`（T-602） | 高校で指名を拒否して進み、あとで入団した結果カード（経歴に「拒否」） |
| `school:refused`（T-602） | 高校で指名を拒否したあとの進学先選び（`routeDecided` の `reason: 'refused'` の知らせ） |

M6 で消した見本：`draft:development`（育成。D-055）、`draft:undrafted`・`draft:retired`（`draft:choice-miss`・`draft:work-retire` に置き換え）。消した見本の画像（`docs/qa/shots/`）も消す。`draft:fx-miss` は高校の指名漏れ（`draftChoice` で止まる場面）で撮る。

M7 で dev-ui が足す見本（名前はこのとおり。場面は `ui.findScene` などで作り、規則は持たない）：

| 見本 | 中身 |
| --- | --- |
| `play:catcher` | 捕手のスピンの結果（肩力のリールが「盗塁阻止率」） |
| `play:velocity-miss` | 投手のスピンで、球速のリールが伸びなし（指標が「最速」）の結果。ほかのリールに大以上（「！」）があればなおよい |
| `tournament:league-univ` | 大学のリーグ戦の結果（順位が上がる見せ方。いちばん上の段でなくてよい） |
| `tournament:league-work` | 社会人のリーグ戦の結果（高卒・大卒のどちらでもよい） |
| `tournament:league-champion` | リーグ戦のいちばん上の段（春秋連覇か前後期完全優勝）の結果。最大の演出の止まった形 |
| `tournament:league-before` | 大学か社会人の大会の行動の前（リーグの名前と順位の道のり） |

既存の `play:batter`（野手）・`play:pitcher`（投手）・`title`（バージョンの表示）もそのまま撮る。`play` 画面の見本で、役の名前ではなく「今年の成績」を出す。

M8 で dev-ui が足す・変える見本（名前はこのとおり。状態は `newGame`・`step`（`chooseMode`・`createPlayer`・`back`）と `Dopa.fixtures` で作り、規則は持たない。自分の守備位置を決めたいときは、見本の中で `createPlayer` の `position` を選んで作ってよい）：

| 見本 | 中身 |
| --- | --- |
| `teammates:picked`（変更） | 3人を選んだ形。3人とも別の選手（M7 までの「同じ選手を2人分」はやめる）。選んだ選手のカードはもう選べない形 |
| `teammates:match-batter` | 自分が野手で、候補に同じ守備位置・別の守備位置・投手の選手がそろう。各カードに相性（`teammateMatchLabel`）と、かけたあとのボーナス |
| `teammates:match-pitcher` | 自分が投手で、候補に投手（速球派と技巧派の両方があればなおよい。どちらも「同じポジション」）と野手 |
| `teammates:cap` | 同じポジションの評価の高い選手を3人選び、合計が上限（+15%）に達した形（かける前の和が15%を超えても合計は+15%） |
| `mode:back` | 選手作成の入力から「‹」で戻ったモード選択 |
| `create:back-input` | 抽選の結果から「‹」で戻った選手作成の入力（名前と守備位置が残っている） |
| `create:back-result` | チームメイト選択から「‹」で戻った抽選の結果（同じ選手、演出なしの止まった形） |

既存の `create`（入力）・`create:reveal`（抽選の結果）・`teammates` も、左上に「‹」がある形で撮る。色を変えた（D-069）ので、全画面・全見本の画像が変わる。

M9 で dev-ui が足す・変える見本（名前はこのとおり。場面は `ui.findScene`〔`opts.override` で `decideDraft` の選択を差し替えてよい〕と `step` で作り、規則は持たない。見つからない場面は seed を広げて探し、それでもなければ報告する）：

| 見本 | 中身 |
| --- | --- |
| `regular:kids` | 小学（少年野球チーム）の年の初めの立場の発表（D-074。レギュラーに外れてベンチ入りの形があればなおよい） |
| `regular:bench` | 中学・高校・大学・社会人のどれかで、レギュラーに外れてベンチ入りになった発表（`regularCheck` の `role: 'bench'`） |
| `regular:out` | レギュラーにもベンチ入りにも外れてベンチ外になった発表（`role: 'out'`） |
| `play:bench` | ベンチ入りの年のプレイ画面（上の帯に「ベンチ入り」） |
| `play:out` | ベンチ外の年のプレイ画面（上の帯に「ベンチ外」） |
| `tournament:bench` | ベンチ入りで控えとして出た大会の結果（伸び・評価が半分であることがわかる形） |
| `draft:work-continue` | 高卒社会人3年目か4年目の指名漏れで、戦力外の判定に残り、「やめる（引退）」と「続ける」の選択で止まった形（`draftChoice`、`kind: 'workHigh'`） |
| `draft:work-late` | 高卒社会人の4年目か5年目のドラフト会議（22歳・23歳。指名・指名漏れのどちらでもよい） |
| `draft:work-released` | 高卒社会人3・4年目の指名漏れで、続けて戦力外になった場面 |
| `result:released` | 戦力外で引退した結果カード（「戦力外で引退」、保存しない旨。ドラフトのない年の戦力外がよい） |
| `result:work-late` | 高卒社会人の4・5年目に入団した結果カード（経歴の社会人の段階に、ドラフトが2回以上並ぶ形） |
| `teammates:unpick` | 3人を選んだあと、選んだカードの1枚をもう一度押して外した直後（枠が1つ空き、そのカードがまた選べる形） |

既存の `regular`・`play`・`school`・`tournament`・`draft`・`result` も、立場の表示（D-074）と社会人の変更が入った形で撮る。

M9 の追加（テストプレイの反映、D-080・D-081）で dev-ui が足す・変える見本（T-917・T-919。名前はこのとおり。場面の作り方は上と同じ）：

| 見本 | 中身 | タスク |
| --- | --- | --- |
| `tournament`（既定の変更） | U1 で大会の前の確認の画面がなくなるので、既定は最初の大会（小6）を結果まで進めた止まった形にする | T-917 |
| ~~`tournament:league-before`~~ | 削除（大会の前の画面がなくなる。U1）。リーグ戦の名前は `tournament:league-univ` などで見る | T-917 |
| `draft:low` | 確率の目安が10%未満（`scoutOutlook` の `level: 'none'`）のドラフトの短い演出のあと（指名漏れで、進むボタンが最初から出ている形）。U2 | T-917 |
| `school:warn` | レギュラーもベンチ入りも20%未満の進学先（`roleWarning` が true）を1回押して、確認が出た形。U8 | T-917 |
| `play:auto` | 押し続けて次の年も続けて回っている途中の形（連続スピンの印。U3。止めた時刻は dev-ui の裁量） | T-917 |
| `play:breakdown` | 年の「伸び×」を押して内訳が開いた形（伸び悩みか貧乏校の当たり年・外れ年があればなおよい）。U4 | T-919 |
| `play:breakdown-early` | 成長型がまだ分かっていない年（小学か中学）の内訳が開いた形。成長型の行の倍率が「？」。U4、D-084 (1) | T-919 |
| `play:note` | 「半減」か「上限」の札を押して意味が出た形。U4 | T-919 |
| `play:ability` | 特殊能力の札を押して効果の説明が出た形。U5 | T-919 |
| `play:outlook` | 高校の年の上の帯（注目度と大学進学の目安）。U9 | T-919 |
| `play:outlook-work` | 社会人の年の上の帯（「社1」などの短い学年と注目度）。U9・U11 | T-919 |
| `play:zone-reel` | ドパゾーン中で、リールの成績が長い（球速の km/h など）形。ゾーンの札と成績が重ならないことを見る。U10 | T-919 |
| `school:work` | 社会人の所属先選び（見出し「所属先を選ぶ」、貧乏の「〇〇クラブ」）。U11 | T-919 |
| `teammates:seed` | 確認用の `?seed=` 付きで開いたチームメイト選択（保存しない旨の知らせ）。U11 | T-919 |

`play:out`（T-912）は T-919 のあと、リールが「練習 ＜格＞」になった形で撮る（U7）。`mode`・`roster`・`howto` も U11 の文が入った形で撮る。

M9 の追加（T-917・T-919）で dev-ui が足した `Dopa.ui` の口（T-915 で PM が実装から記入。自己テストと `tests/flow/eval` が使う。本物の操作の流れは変えない。規則は持たず、エンジンの値を読むだけ）：

| 口 | 中身 | 使う見本・検査 |
| --- | --- | --- |
| `Dopa.ui.tip`（`src/ui/tip.js`） | 説明の札。`open({ kind, title, body, from })` で `#app` の中に `div.tip[data-tip=kind][role=dialog]` を1つ重ねる（前のは閉じる。`kind` は `'breakdown'`〔伸びの内訳 U4〕・`'note'`〔「半減」「上限」の意味 U4〕・`'ability'`〔特殊能力の説明 U5〕）。`close()`（開いていなければ false。開いた要素へフォーカスを戻す）、`current()`（いま開いている札の要素か null）。閉じるのは「閉じる」（`[data-action="close-tip"]`）・覆い `.tip__veil`・Esc・画面の描き直し | `play:breakdown`・`play:breakdown-early`・`play:note`・`play:ability`（文字の大きさの自己テストは札を開いた形も測る） |
| `Dopa.ui.textSizeProblems(root)`、`Dopa.ui.textLabelSelector`（`src/ui/selftest-text.js`） | 文字の大きさの検査（U6。自己テストは幅 360px 以上のときだけ測る）。見える文字が 12px 未満、`textLabelSelector`（上の帯・能力の名前・札など、ラベルとして決めた要素と `[data-label]`）の中の文字とボタンの名前が 13px 未満のものを、要素の種類ごとにまとめた文の配列で返す（なければ空）。項目名を 13px 以上にする決まりは足さない（D-090）ので、`textLabelSelector` に入っていない項目名は 12px 以上で合格 | 全画面・全見本（自己テスト「文字の大きさ」）、`tests/flow/eval/m9-u-screens.eval.js` |
| `Dopa.ui.playAuto`（`src/ui/screens/play.js`） | 押しっぱなしの連続スピン（U3）。`AUTO`（`{ dwellMs: 700, reduceDwellMs: 450, skipMs: 300, swallowMs: 400 }`。見た目の待ち時間。自己テストは縮めて使う）、`pressing()`（いまスピンのボタンを押しているか）、`reset()`（押している状態と離したあとの click を捨てる間をなくす。作りものの押下のあと片付け）、`canContinue(state, events, next)`（続けて回してよい年か。`milestone`・`growthTypeRevealed`・`stageEnded`・`gameEnded` のある年、次の画面がある年は false）。続けて回している間は `.play[data-auto="1"]` | `play:auto`、`tests/flow/eval/hold-spin.eval.js` |
| `Dopa.ui.schoolConfirm`（`src/ui/screens/school.js`） | 進学先の確認（U8）。`CONFIRM`（`{ gapMs: 300, armMs: 4000 }`。2回押しの間と、元の形に戻すまで）、`release()`（いまの画面の2回押しの間を待たない。自己テストと画面の通しの操作が使う。`ui.choiceGuard.release()` からも呼ぶ） | `school:warn`（確認 `[data-confirm]` が出た形） |
| `Dopa.ui.draftLevelOf(state)`（`src/ui/screens/draft.js`） | ドラフトの前の state の注目度（`Dopa.engine.scoutOutlook(state).level`。出せなければ null）。`'none'` なら演出を短く（`section.dr[data-short="1"]`、U2） | `draft:low`、自己テスト（`selftest-tempo.js`） |
| `Dopa.ui.regularChances(check)`（`src/ui/screens/regular.js`） | 年の初めの発表に出す確率 `{ regular, benchUp }`（`regularCheck.roleChances` から「レギュラー」と「ベンチ入り以上」。`roleChances` のない古いイベントは `chance`・`benchChance` から。D-084 (3)） | `regular`・`regular:kids`・`regular:bench`・`regular:out` |
| `Dopa.ui.hasYearAnnouncement(events)`、`Dopa.ui.announcedCheck(regularCheck)`（`src/ui/app.js`） | 年の初めの発表（`regular` 画面）を出すか（U1。13節「テストプレイの反映」の条件。`prevRole` を持たない古いイベントは出す） | `regular` 系の見本、`tests/flow/eval/m9-u-screens.eval.js` |
| `Dopa.ui.playHud`（`src/ui/screens/play.js`） | 上の帯の値（U9・U10）。`year(state, spinEvent)`（帯に出す年 `{ stage, year, role }`。`spin` があればスピンした年の値）、`scoutRow(state)`（注目度の行の要素）、`outlookOf(state)`（注目度と大学進学の目安）、`beforeState(state, spinEvent)`（リールが止まるまでの伸びる前の state） | `play:outlook`・`play:outlook-work`、演出（`play-fx.js`） |
| `Dopa.ui.waitAnimations(root)`（`src/ui/selftest-m8.js`） | 終わりのある CSS の動きが終わるのを待つ Promise。コントラストの自己テストは、これを待ってから測る（D-084 (5)、`span.reel__stat` の揺れの対策） | 全画面・全見本（コントラストの自己テスト）、`play:zone-reel` |

M10 で dev-ui が足す見本（T-1002・T-1004。名前はこのとおり。場面は `step` と `Dopa.fixtures` で作り、規則は持たない。前回の設定は見本の中の `ui.memoryStorage` に置き、localStorage には触らない）：

| 見本 | 中身 | タスク |
| --- | --- | --- |
| `teammates:long-name` | 上の枠に3人を選んだ形で、選手の名前がどれも8文字（下の「見本の名前」）。幅 320px でも名前が1行 | T-1002 |
| `result:long-name` | 自分の名前が8文字の結果カード（チームメイトの欄も8文字の名前があればなおよい） | T-1002 |
| `roster:long-name` | 名前が8文字の選手が並ぶ名鑑 | T-1002 |
| `create:omakase` | 「おまかせ」を押して名前が入った選手作成の入力（名前は `ui.nameSeed()` から。見本では `?seed` で決まる） | T-1004 |
| `title:last` | 前回の設定があるタイトル（「前回と同じ設定で」と中身の1行）。前回の設定は `ui.lastPreset`：接待・見本の名前・遊撃手、チームメイトは見本の選手の先頭3人で、2人目は名鑑から消してある | T-1004 |
| `create:last` | タイトルの「前回と同じ設定で」から進んだ抽選の結果（演出のあとの止まった形。前回の設定は `title:last` と同じ。`ui.lastGame` で進め、`ui.lastRun` を置く） | T-1004 |
| `teammates:last` | 前回のチームメイトのうち名鑑にいる選手が最初から選ばれ、いない選手の知らせが出た形（前回の設定は `title:last` と同じ。名鑑にいる2人が選ばれ、`.tm__last-note[data-missing="1"]`） | T-1004 |
| `play:kids-stats` | 小学の年のリール（数を数える指標が小学の物差し）。一塁手で遊び、物差しの表のある指標のリールに大以上が出た小学のスピンの直後 | T-1004 |
| `play:work-stats` | 社会人の年のリール（社会人の物差し。高卒・大卒で同じ表）。一塁手・通常モードで遊び、物差しの表のある指標のリールに大以上が出た社会人のスピンの直後 | T-1004 |

見本の名前（M10、T-1002）：

- 長い名前（8文字。`validateName` の上限）：自分の選手は `'剛速球ドパ之介丸'`。見本の選手（チームメイト・名鑑）は `'剛速球ドパ之介丸'`・`'快足ドパ走之助丸'`・`'ゾーン突入彦太郎'`・`'リール大回転之介'` をくり返す（どれも8文字。禁止語〔打球の名前を含む〕に当たらない）
- `?name=long` を付けて開くと、どの画面・見本でも上の長い名前にする。UI は `Dopa.fixtures.forScreen(id, seed, Dopa.createConfig({ sim: { autoPlayerName: 長い名前, sampleNames: 長い見本の名前 } }))` で作り、チームメイト画面の UI の見本の名前も差し替える（エンジンは変えない。名前のほかは `?name` なしと同じ状態）
- おまかせの名前の例は固定の文字列で書かない（材料の値の例は9節の `randomName` に書いた）

M12 で dev-ui が足した見本（T-1202。Z1〜Z3・N1・N3。名前はこのとおり。T-1204 で PM が実装から記入。**main のマージ〔T-1321、D-145〕で見せ方を M13 の W5 の中央の演出に合わせ、T-1324 で PM が説明を直した**。場面は `ui.findScene` と `step` で作り、規則は持たない。見つからなければ `presetMissing` の知らせを出してふつうの状態を描く）：

| 見本 | 中身 | 見るもの |
| --- | --- | --- |
| `play:zone-last-spin` | ゾーンの最後の年（`spin.zoneYears` が2以上で、次の年は `zone` の `end`）に回し、リールが回っている時刻で止めた形（`fxFreeze: 'spin'`。外野手、発表を通らない年） | Z1：上の帯に「ドパゾーン N年目」の札と台の光が残る（スピンした年の値。`.play[data-zone-hud="spin"]`） |
| `play:zone-last-landed` | 同じ場面で、全部のリールが止まった時刻（`fxFreeze: 'landed'`） | Z1：止まった時刻でもスピンした年の値のまま。結果を出すまで出来事の行を隠す（`.play[data-zone-wait]`）。結果の時刻の絵は既存の `play:fx-zone-end`（札が消えて中央に「ドパゾーン終了」と成果） |
| `play:zone-first-spin` | ゾーンの1年目（`spin.zoneYears === 1`、次の年は `continue`）に回し、回っている時刻で止めた形（`fxFreeze: 'spin'`） | Z1：札は「ドパゾーン 1年目」（回る前から「2年目」と出ない） |
| `play:zone-first` | 同じ場面で、ゾーンの演出が結果を出す時刻（`fxFreeze: 'zone'`。結果で止める） | Z1：札が次の年の「ドパゾーン 2年目」に変わり、中央に「ドパ継続!!」「2連目」 |
| `play:zone-aftertour` | 大会（`playTournament`）のあと、年の始めの発表を通らずにプレイ画面に入った年で、ゾーンの中央の演出を結果で止めたまま出した形（`ctx.zoneHold`。投手。`continue` の場面を先に探し、なければどの知らせでもよい） | Z2：入ったときの中央の演出 `.fxo--zone[data-zone-via="enter"]`（`ui.playShow.arrive`） |
| `play:zone-auto` | 同じ道筋（`enter` の場面を先に探す）を、押しっぱなしで大会を越えて次の年に入った形（`ctx.auto`。演出を出したまま、`.play[data-auto="1"]`） | Z2：押しっぱなしで大会を越えても演出を省かない |
| `play:zone-reenter` | 無名校（全段階 `poor`）で、同じ年の始めに `zone` の `end` と `enter`（`cause: 'jackpot'`）が並んだ年の発表のあとのプレイ画面（`phase: 'spin'`） | Z3：出来事の行は「ドパゾーン再突入！」1つ、上の帯の札は「ドパゾーン 1年目」（知らせは発表の画面で見せたので、play では中央の演出を出さない） |
| `regular:zone-reenter` | 同じ「再突入の年」の年の始めの発表 | Z3：発表の画面のゾーンの知らせが「ドパゾーン再突入！」1つ（`yr__zone--reenter`） |
| `create:omakase-roster` | 名鑑に20人いる（見本の中だけ。保存しない）選手作成の入力で「おまかせ」を押した形。名鑑の名前は `ui.omakaseRoster(seed, 20)`（`randomName` で作った材料の名前。姓が20通り使われている） | N1・N3：おまかせの名前が名鑑の名前と姓を避ける |

M12 で撮る画像が変わった既存の見本：上の帯の札と台の光（Z1）、出来事の行（Z2・Z3）、おまかせの名前（N2 の材料。`create:omakase` など）が出る見本。

- **M14**：画面 `rosterFull`（X2）と見本は **18.7節**

## 13. 画面の土台（`Dopa.ui`）と自己テスト（`?selftest`）の DOM の約束

`tools/shot.mjs`（T-005）と qa のテストが読む約束です。T-003 と T-005 で実装済みのものを正とします。

### 画面の土台

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.registerScreen(id, { render(root, ctx) })` | 画面を登録する。`render` は後片付けの関数を返してよい |
| `Dopa.ui.listScreens()` | 登録した画面IDの配列（名前順）。`tools/shot.mjs` はこれで全画面を撮る |
| `Dopa.ui.show(id, ctx)` | 画面を切り替える |
| `Dopa.ui.parseParams(search)` | `{ screen, seed, selftest, sim, preset }`（`screen` の既定は `'title'`、`?sim` があれば `'sim'`。`seed` は整数か null。`sim` は `?sim=人数` なら正の整数、値なしの `?sim` なら `true`、なければ null。`preset` は `?preset=名前` の名前か null） |
| `Dopa.ui.registerPreset(screen, name, fn)` | 見本を登録する。`?screen=画面名&preset=名前` で開くと、仮の状態（12節）を読み込んだあとに `fn(params)` を呼ぶ。`fn` はエンジンの `step` と `Dopa.fixtures` で状態を整え、画面に渡す ctx の追加分（なければ null）を返す。規則は持たない |
| `Dopa.ui.listPresets()` | 登録した見本の `[{ screen, preset }]`（`画面名:見本名` の順） |
| `Dopa.ui.currentContext()` | いまの画面に渡した ctx（自己テストが描き直すときに使う）。なければ null |
| `Dopa.ui.fitProblems(root)` | 縦に1画面に収まっているかを調べ、問題の一覧（文字列の配列。空なら問題なし）を返す。検査のしかたは下の「縦の検査」。M13（T-1319）：`[data-fit-body]` の箱の中身が箱の下へはみ出す（下のボタンに重なる）ことも返す |
| `Dopa.ui.nextStartSeed()` | タイトルの「はじめる」が `startNewGame` に渡す seed（T-309、D-043）。`?seed=N` で開いたページでは、呼ぶたびに N, N+1, N+2, … を返す（同じページの2回目以降は1つずつずらす。同じ seed だと同じ選手 id になり、2人目が1人目を置き換えるため）。`?seed` がなければ null（`startNewGame` がその場で乱数の seed を決める） |
| `Dopa.ui.start()` | 起動。`src/ui/order.json` の最後の `boot.js` から呼ぶ |
| `Dopa.ui.act(action, { stay, extra })` | 行動をエンジンの `step` に渡し、結果の局面の画面へ進む。`stay` に画面IDを渡すと、局面が変わってもその画面に残って結果を見せる（`extra` はそのときの ctx の追加分）。エンジンが例外を投げたら notice を出して `null` を返す（state は変えない）。`gameEnded` が出たら結果を名鑑に足して保存する（`ui.addPlayer`。下の「保存」）。M6：足すのは `gameEnded` の `saved` が true（`state.result` がある）ときだけ。引退は足さない（D-053・D-054） |
| `Dopa.ui.playFx.onResult(root, info)` | 演出（M4）の差し込み口。プレイ画面でスピンした直後の描画のあとに呼ぶ。`info` は `{ state, events, spin, best, next, signal, freeze }`。`signal` は AbortSignal の形（`aborted` と `'abort'` の知らせ。AbortController がなければ同じ形の代わり）で、`ui.playFx.skip()`（早送り）と画面を離れるときに中断される。中断されたら演出は残りをすぐに止めて終わりの見た目にし、Promise を解決する。`freeze` は見本が演出を途中の時刻で止めて撮るための名前（`ctx.fxFreeze`。なければ null）。Promise を返すと、終わる（解決・拒否のどちらでも）までタップを受け付けない。その間プレイ画面は `ui.screenBusy` にその Promise を置く（`freeze` があるときは置かない）。例外を投げても次のタップで回せる。T-401 から `src/ui/play-fx.js` がリールの演出を入れる |
| `Dopa.ui.playFx.skip()` | 動いている演出（同時に1つだけ）を早送りする。残りのリールをすぐ止め、演出の Promise の解決を待たずにその場でタップを受け付ける状態に戻す（`ui.screenBusy` も外す）。止めたら true、演出がなければ false。長押しの早送り（T-404）と自己テストが使う（`play.js`） |
| `Dopa.ui.playFx.running()` | 演出が動いているか（`play.js`） |
| `Dopa.ui.playFx.TIMING` | 見た目の時刻（ミリ秒）。`{ normal, reduce }` のそれぞれ `{ firstStop, step, hold: [段階0〜3], land }`。reduce は動きを減らす設定（`prefers-reduced-motion: reduce`） |
| `Dopa.ui.playFx.timeline(outcomes, mode?)` | 時刻表。`outcomes` はリールの番号の順（左上から）の役の id、`mode` は `'normal'`／`'reduce'`（省くと端末の設定）。戻り値 `{ motion, reels: [{ index, outcome, level, holdFrom, stopAt }], end }`。リール i は `stopAt[0] = firstStop + 溜め`、`stopAt[i] = stopAt[i-1] + step + 溜め` で止まる。溜めの段階 `level` は、本塁打以上の先頭（`config.slot.homeRunOrBetterFrom`）の1つ手前（三塁打）から上を 1, 2, 3…（`hold` の長さで頭打ち）。全部止まってから `land` で終わる（`end`） |
| `Dopa.ui.playFx.freezeTime(timeline, name)` | 見本で止める時刻。`name` は `'spin'`（全部回っている）・`'partial'`（左上から半分止まった直後）・`'hold'`（一番上の溜めの途中）・`'landed'`（全部止まった）・`'flash'`（一番上の本塁打以上が止まった直後）・`'zone'`（止まりきった時刻。ゾーンの帯を止めたまま出す）。合わない（溜めるリールがないのに `'hold'` など）なら null |
| `Dopa.ui.playFx.landingEffect(outcomeId)` | 止まった役の効果 `{ flash, sound }`。役の並び（`config.slot.outcomes`）と `homeRunOrBetterFrom` だけで決め、役の id を直書きしない。本塁打以上の先頭は `flash`・`sound` とも `'homeRun'`、それより上は `'grandSlam'`。それ以外は `flash: null`、溜めのある役（三塁打）は `sound: 'bigStop'`、ほかは `'stop'`。同じフレームで止まったリールのうち一番上の役の効果を出す |
| `Dopa.ui.playFx.zoneEvent(events)` | events のうち最後の `zone` イベント（なければ null） |
| `Dopa.ui.playFx.ZONE_BANNER_MS` | ドパゾーンの知らせを見せる長さ（ミリ秒）。`{ normal, reduce }` のそれぞれ `{ enter, continue, end, reenter }`（T-404。動きを減らす設定の自己テストが読む）。M11 までは帯の長さ、M13 の W5 から中央の演出の長さ（値は 13節 M13 の W5）。main のマージで `reenter` を足した（13節 M12 の Z3） |

### DOM の目印

| 目印 | 意味 |
| --- | --- |
| `html[data-boot-errors]` | 起動時のエラーの数（`'0'` なら問題なし） |
| `pre#boot-errors` | エラーの本文（hidden） |
| `html[data-ready="1"]` | 最初の画面を描き終えた |
| `html[data-preset]` | `?preset=` の見本を読み込んだとき、その見本の名前 |
| `html[data-preset-seed]` | 見本が状態を探すために使った seed（見本によっては付かない） |
| `#app[data-screen]` | いま描いている画面ID |
| `#app[data-screen-unknown]` | 知らない画面IDが指定された（そのときはタイトルを描く） |
| `html[data-selftest]` | `?selftest` のとき。実行中は `running`、終わると `pass`（全項目合格）か `fail` |
| `pre#selftest-result` | 自己テストの結果の JSON（hidden）：`{ screen, viewport: { width, height }, passed, failed, results: [{ name, ok, detail }] }` |
| `[data-allow-overflow]` | この要素と子孫を「はみ出しなし」の検査から外す |
| `[data-allow-scroll]` | `#app` の中にあれば「縦に1画面に収まる」の検査を外す（名鑑、遊び方など） |
| `[data-fit-body]` | M13（T-1319）。画面の本体の箱（大会の画面の `.tour__body`）。子がこの箱の下端を越えると「縦の検査」の問題になる（下のボタンに重なる） |
| CSS 変数 `--tap-min` | タップ領域の最小値（px）。自己テストが読む |

自己テストの項目は `Dopa.ui.registerSelfTest(name, fn, { screen })` で足す（`src/ui/selftest.js` の先頭の説明どおり）。M13（T-1320）：`Dopa.ui.selfTests` に直接足した項目に `last: true` があると、`Dopa.ui.runSelfTest` はそれをほかの項目がすべて走ったあとに回す（時計の見張り `src/ui/selftest-clock.js`）。

**縦の検査**（自己テスト「縦に1画面に収まる」と `Dopa.ui.fitProblems`）：`.app` は高さが表示領域ちょうどで `overflow: hidden` なので、`html` の `scrollHeight` だけでははみ出しが見えない。そこで `#app` の中の見えている要素の上端・下端を、`#app` の border の内側（と表示領域）を枠として比べる。`.scroll`（中だけが動く箱）の中の要素と、`[data-allow-overflow]` の中の要素は比べない（`.scroll` の箱そのものは比べる）。`#app` の中に `[data-allow-scroll]` があれば、この検査は外す。M13（T-1319）：あわせて、見えている `[data-fit-body]` の箱の子が箱の下端を越えたら問題にする（`#app` の枠の中でも、下のボタンとの重なりが分かる）。

**`tools/shot.mjs` の見本**：画面名のかわりに `画面名:見本名` を渡すと、その見本だけを撮る（例 `node tools/shot.mjs create:reveal`）。画面名だけを渡したときと引数なしのときは、その画面の見本（`Dopa.ui.listPresets()`）も撮る（`--no-presets` で撮らない）。ファイル名は `<画面>-<見本>-<幅>x<高さ>.png`。

**1行で見せる文字**：`[data-nowrap]` を付けた要素（能力名、作成モードの印、大会成績の塊など）と、プレイ画面の能力名 `.pstat__label` は折り返してはいけない。`Dopa.ui.nowrapProblems(root)` がこれらの折れ（行の箱が2つ以上か、中身の高さが1行分の1.5倍を超える）を調べ、問題の一覧（文字列の配列。空なら問題なし）を返す。自己テスト「1行の文字が折れていない」と「全画面へ進める」が使う。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.nowrapProblems(root)` | 上の「1行で見せる文字」の検査 |
| `Dopa.ui.tierText(tier, cls, stage)` | 大会成績の文字の要素。「地方大会優勝（全国出場）」のような長い名前を括弧の前とうしろの2つの `[data-nowrap]` の塊（`.tier-text__seg`）に分け、狭い幅でも括弧の前でだけ折れるようにする。`cls` は外側の span に足す class。M7：`stage` を渡し、名前は `ui.tierLabel(tier, stage)`（＝ `Dopa.view.tierLabel`）で引く。段を出す所はすべて段階を渡す（D-063） |
| `Dopa.ui.tierLabel(tier, stage)`（M7） | `Dopa.view.tierLabel(tier, stage)` と同じ（段階を省くと高校の名前になるので、画面では必ず渡す） |

**プレイ画面のリールの並び**：リールの要素は `.reel[data-reel]`。番号は DOM の順で 0, 1, 2…（左上から）で、その番号の能力は `config.player.stats` の野手／投手の並びと同じ（自己テストで確かめる。M4 の演出はこれに頼ってよい）。役は `[data-outcome]`、画面は `.play[data-best]`・`[data-zone-years]`・`[data-luck]`。

**`tools/shot.mjs` のオプション**（T-204、T-301 の一部で追加）：

| オプション | 中身 |
| --- | --- |
| 追加サイズ | 画面ごとに既定の2サイズ（390x844、360x640）に足して撮るサイズ。いまは `play` の 360x560（D-034 の下限の高さ）。`--no-extra` で撮らない |
| `--dist PATH` | 撮る HTML を指定する（既定 `dist/index.html`）。指定したときはビルドしない。一時コピーに不具合を入れて自己テストが気づくかを確かめるときに使う。Chrome の起動と通信止めの設定は既定と同じ。存在しない HTML や値なしは終了コード2 |
| `--out DIR` | 画像の保存先（既定 `docs/qa/shots`。`--dist` を指定したときの既定は、その HTML と同じ場所の `shots/`） |
| `--eval FILE` | 撮ったあと、各ページで FILE の JavaScript（式）を評価して結果を出す。結果が `{ ok: false, ... }` なら問題として数える |
| 全体の上限（M9、D-091） | 1回の実行の全体の上限は 1800秒（`TOTAL_TIMEOUT_MS`。超えたら Chrome を止めて終わる）。M9 で `--motion normal` の全撮影（307枚、約624秒）が以前の 600秒を超えたため。normal の全撮影も分けずに1回で通す。`--eval` を使うときは 900秒（`EVAL_TOTAL_TIMEOUT_MS`） |

### 演出（M4、T-401・T-402）

リールの演出は `src/ui/play-fx.js`、画面全体の光・振動・効果音は `src/ui/fx.js`（見た目は `src/styles/fx.css`）。どちらも見た目だけで規則を持たない。結果（役・伸び・ゾーン）はエンジンのイベントで決まっていて、プレイ画面は演出の前に結果を描き終えている。演出はその上に回る絵柄を重ね、左上から順に外す。

| 目印 | 意味 |
| --- | --- |
| `.play[data-fx]` | `'spin'`（演出中）→ `'end'`（終わった・早送りした） |
| `.play[data-fx-hold]` | 溜めている間、その段階（1〜3）。溜めていなければ付けない |
| `.play[data-fx-frozen]` | 見本で演出を止めているとき、その止める時刻の名前（`freezeTime` の name） |
| `.play[data-zone-status]` | その step のゾーンの知らせ（`ui.playFx.zoneNotice` の `status`：`enter`／`continue`／`end`／`reenter`）。なければ付けない（`play.js`）。M11 までは最後の `zone` イベントの `status`（M12 の Z3 で `reenter` を足した） |
| `.play[data-zone-fx]` | 回っている間だけ `'on'`／`'off'`。背景と台を、スピンした年のゾーンの見た目にする（突入の年は止まるまでゾーンにしない、終わる年は止まるまでゾーンのまま）。止まりきったら外し、背景は新しい年の見た目へ移る |
| `.reel[data-fx]` | `'spin'`（回っている）／`'hold'`（溜めている）／`'land'`（止まった） |
| `.reel[data-fx-level]` | そのリールの溜めの段階（1以上のときだけ） |
| `.reel > .reel__roll` | 回る絵柄の帯（`aria-hidden`、`[data-allow-overflow]`）。止まると外す。回っている間は役の絵柄・役名・伸び・印を CSS で隠す |
| `.pstat[data-fx]` | 画面下の能力の行。`'wait'`（そのリールが止まるまで伸びと UP を見せない）→ `'land'`。`'wait'` の間は、数値・km/h・ランクの文字を伸びる前の値（spin イベントの `r.before`）にし、止まったら描いたときの値（伸びたあと）に戻す（D-046、T-404） |
| `.phud__overall` | 上の帯の総合（ランク `.rank` と数値 `.phud__overall-value`）。回っている（`spin`／`hold` の）リールが1本でもある間は、伸びる前の総合（state の能力のうち、スピンした能力だけ `r.before` にして `Dopa.view.overall` で求める）にし、全リールが止まったら描いたときの総合（伸びたあと）に戻す。早送り・画面を離れたとき・動きを減らす設定でも、終わりは伸びたあと（D-049、T-404） |
| `.zone-banner[data-zone-banner]`（**M13 でなくした**。W5 の中央の演出 `.fxo[data-show]` に替えた。D-135。13節 M13 の W5。main の M12 の帯〔`data-zone-via`・`reenter`〕もマージでなくした。D-145） | （M11 まで）止まりきったあと台の上に短く出すドパゾーンの帯（`enter`：突入！／`continue`：継続 N年目／`end`：終了）。`.zone-banner-layer`（台と同じ大きさ、`aria-hidden`、タップを止めない）の中。見本で止めているときは `[data-held]` |
| `.fx-flash[data-fx-flash]` | 画面全体の光（`homeRun`／`grandSlam`／`champion`）。`position: fixed`・`pointer-events: none`・`aria-hidden`、同時に1枚まで（新しい光で置き換える）。`[data-held]` は見本で止めた光、`[data-soft]` は動きを減らす設定（弱く短く、点滅しない） |
| `button.sound-toggle[data-action="sound"]` | タイトルの右上の効果音のオン・オフ。`aria-pressed="true"` が音あり |

**見本**（`?screen=play&preset=…`。演出の時計を止めて撮る。光・振動・音は `fx-flash-*` の光と `fx-zone-*` の帯のほかは出さない）：`play:fx-spin`・`fx-partial`・`fx-hold`・`fx-landed`（本塁打以上が3本目以降のリールに出た野手のスピン）、`play:fx-flash-homerun`・`fx-flash-grandslam`（一番上の役が本塁打・満塁弾のリールが3本目以降で止まった直後）、`play:fx-zone-enter`・`fx-zone-end`（止まりきったあとの帯。M13 の W5 から中央の演出）。見本は画面に渡す ctx に `fxFreeze`（止める時刻の名前：`spin`・`partial`・`hold`・`landed`・`flash`・`zone`）を入れる。

**光・振動・効果音**（`src/ui/fx.js`。例外は外に出さない）：

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.fx.flash(name, opts?)` | 画面全体を光らせる（name は `'homeRun'`・`'grandSlam'`・`'champion'`）。`opts.hold` で光ったまま止める（見本）。戻り値 `{ node, remove() }`、知らない name なら null |
| `Dopa.ui.fx.vibrate(name)` | 対応端末だけ振動させる（パターンは `ui.fx.BIG[name].vib`）。`navigator.vibrate` がない・例外・動きを減らす設定・まだ一度も操作していない（`navigator.userActivation.hasBeenActive` が false）ときは何もしない。振動させたら true |
| `Dopa.ui.fx.celebrate(name, opts?)` | 光・振動・音をまとめて出す（本塁打以上、全国優勝）。`opts.zone` でドパゾーンの音。戻り値 `{ flash, vibrated, sounded }` |
| `Dopa.ui.fx.clear(all?)` | 残っている光を消す（`all` でなければ止めた光 `[data-held]` は残す） |
| `Dopa.ui.fx.reduced()` | 動きを減らす設定か |
| `Dopa.ui.fx.BIG` | 光の長さ（`ms`、動きを減らす設定は `softMs`）と振動のパターン（`vib`）。`homeRun`・`grandSlam`・`champion` |
| `Dopa.ui.sound.NAMES` | 音の名前の一覧：`start`・`tick`・`holdTick`・`stop`・`bigStop`・`homeRun`・`grandSlam`・`champion`・`zoneEnter`・`zoneContinue`・`zoneEnd`・`toggle`（12種。Web Audio でその場で合成） |
| `Dopa.ui.sound.unlock()` | AudioContext を作る・再開する。ユーザーの操作（`isTrusted` の `pointerup`・`touchend`・`click`・`keydown`）の中で `fx.js` が自動で呼ぶ。ページを開いただけ・プログラムからの click では作らない。Web Audio がない・作れない・音を消しているときは false |
| `Dopa.ui.sound.play(name, opts?)` | 鳴らす。`opts.zone` でドパゾーンの音、`opts.level` で溜めの段階。音を消している・まだ unlock していない・Web Audio がない・例外のときは false |
| `Dopa.ui.sound.muted()`／`setMuted(value, storage?)` | 音を消す設定。起動時に `readPref('sound')` が `'off'` なら消す。`setMuted` は `writePref('sound', 'off'／'on', storage)` で書き、書けたら true。音を戻す操作の中では AudioContext を作って `toggle` を鳴らす |
| `Dopa.ui.sound.toggleButton()` | 上の `button.sound-toggle` を作る |
| `Dopa.ui.sound.ready()`／`reset()` | AudioContext があるか／手放す（自己テスト用） |

### 画面の演出（M4、T-403・T-404）

天才型・レギュラー発表・貧乏校の当たり年と外れ年・大会の勝ち上がりと全国優勝・ドラフト会議・段階のまとめ（成長型の判明、ひらめき・克服・継承）の演出は `src/ui/beats.js`（`Dopa.ui.beats`、見た目は `src/styles/beats.css`）。プレイ画面のリール（`ui.playFx`）とは別の、拍（beat）を順に進める小さな時計で、規則は持たない。結果はエンジンのイベントで決まっていて、画面は演出なしの見た目を描き終えてから `ui.beats.start` を呼ぶ。描いた要素を拍の時刻に順に見せるので、演出なしで描いた見た目がそのまま終わりの見た目になる。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.beats.start(section, beats, ctx, settle?)` | 演出を始め、後片付けの関数（`stop`）を返す（画面の `render` の戻り値にする。画面を離れると時計が止まり `ui.screenBusy` も外れる）。`beats` は `[{ name, at, tag, sound, level, fx, flash, vib, reveal, climax, fn }]`：`at` は始まりからのミリ秒、`sound`・`level` は `ui.sound.play`、`fx` は `ui.fx.celebrate` の名前（`fx` があれば `flash`・`vib`・`sound` は使わない）、`reveal` はその拍で `[data-fx-shown]` を付ける、`climax` は山場の拍、`fn` はその拍で呼ぶ見た目の処理。時刻 0 の拍はその場で当てる。最後の拍から `settle`（既定 `SETTLE`）ミリ秒で終わる。動きを減らす設定では時刻を `REDUCE` 倍にする。終わるまで `ui.screenBusy` にその Promise を置く。同時に動くのは1つだけ（新しく始めると前のものを止める）。`section` か `beats` がなければ null。終わると `section` に `'fxend'` イベント（CustomEvent）を送る（時間で終わった・タップや長押しの早送り・`skip()` のどれでも。見本で止めたときと、途中で画面を離れたときは送らない。M6、D-059 の受け付け待ちが使う） |
| `Dopa.ui.beats.skip()` | 動いている演出を早送りする（残りの拍をすぐ当てて終わりの見た目にする）。光・振動・音は出さない（D-050）。長押しの早送りと自己テストが使う。動いていない・見本で止めているときは false |
| `Dopa.ui.beats.running()` | 演出が動いているか（見本で止めているときは false） |
| `Dopa.ui.beats.mark(node, name, cls?)` | 要素に拍の印 `[data-fx-at=name]` を付け、`cls`（`'fx-gone fx-slam'` など）を class に足す。`node` を返す |
| `Dopa.ui.beats.until(name, cls, children)` | 演出の間だけ、拍 `name` が来るまで出す要素（`[data-fx-until]`、描くときは `hidden`、`aria-hidden`） |
| `Dopa.ui.beats.reel(labels, final, cls?)` | 大きなリール1本（`.breel`、`[data-allow-overflow]`）。`labels` を縦に並べた帯（`.breel__strip` の `.breel__item`）を窓の中で送る。描いたときは `final` 段目（`[data-final]`） |
| `Dopa.ui.beats.reelTo(node, k)` | リールを k 段目に送る（CSS 変数 `--k` と `[data-k]`）。拍の `fn` から呼ぶ |
| `Dopa.ui.beats.fromMarks(section, first, gap)` | `section` の中の `[data-fx-at]` から拍を作る。拍の名前は DOM の順（同じ名前は1つ）、時刻は `first + 番号 × gap`、音は最初の要素の `[data-fx-sound]`、tag は `[data-fx-tag]` |
| `Dopa.ui.beats.summary(section, ctx)` | 段階のまとめ（進学先選択とドラフト会議の最初の画面）の演出。`fromMarks` で成長型の判明（`ui.stageEndSummary` の `.sum__reveal`、拍 `growth`）と出来事（`.sum__moment`、拍 `m0`, `m1`, …）を1つずつ出す。継承の行はチームメイトの顔と名前（`.sum__who`）を大きく出す |
| `Dopa.ui.beats.REDUCE`・`SETTLE` | 動きを減らす設定の時刻の倍率（0.15）、最後の拍から終わるまでのミリ秒（600） |

**DOM の目印**（`section` は画面の `.screen`）：

| 目印 | 意味 |
| --- | --- |
| `section[data-beats]` | この仕組みの演出がある画面（プレイ画面の `.play[data-fx]` と見分ける） |
| `section[data-fx]` | `'run'`（演出中）→ `'end'`（終わった・早送りした） |
| `section[data-fx-beat]` | 最後に来た拍の名前 |
| `section[data-fx-shown]` | `reveal` の拍が来たあと（と終わったあと）。背景など、結果で変わる見た目はそれまで出さない |
| `section[data-fx-frozen]` | 見本で止めているとき、止めた拍の名前 |
| `[data-fx-at="拍"]` | 演出中（`[data-fx="run"]`）は、その拍が来るまで隠す（visibility）。拍が来ると `[data-fx-on]` が付く |
| `.fx-gone` | `[data-fx-at]` と一緒に付けると、拍が来るまで場所も取らない（display: none） |
| `.fx-lit` | `[data-fx-at]` と一緒に付けると、隠さず「まだ点いていない」見た目にする（大会の道のり。見た目は各画面の CSS） |
| `.fx-slam`／`.fx-fade`／`.fx-droop` | 拍が来て出てくるときの動き（ドンと出る／静かに出る／しょんぼり出る） |
| `[data-fx-until="拍"]` | 演出の間だけ、その拍が来るまで出す（引っ張っている間の表示。終わると `hidden`） |
| `[data-primary][data-fx-skip]` | 演出中の主ボタン。文字は「早送り」にする（次の画面の名前は結果を明かすため）。終わると元の文字に戻し、印を外す |

**タップ**：演出中に画面（`section` の中）をタップすると、次へ進まず早送りする（その click は止める）。このとき、まだ来ていない `climax` の拍の光・振動・音は出す（D-050）。終わったあとのタップは今までどおり次へ進む。

**見本**（13個。止めた拍は `ctx.fxFreeze` に拍の名前か tag を入れる。音・振動は出さず、その拍の光は止めて出す）：`create:fx-genius-charge`・`fx-genius-burst`（天才型の溜めと光った瞬間）、`regular:fx-drum`・`fx-luck`（レギュラー発表と貧乏校の年の発表の前）、`tournament:fx-climb`・`fx-top`・`fx-champion`・`fx-choke`（全国優勝の場面の勝ち上がり中・最上段に届いた瞬間・光った瞬間、本番に弱いで1段落ちた瞬間）、`draft:fx-wait`・`fx-hold`・`fx-pick`・`fx-miss`（3位以下の指名の場面の順位のリールを送っている最中・溜め・指名が出た瞬間、指名漏れの場面の溜め）、`school:fx-inherit`（段階のまとめの継承）。

**長押しの早送り**（`src/ui/hold.js`、`Dopa.ui.hold`）：画面のどこかを長押しすると、動いている演出（`ui.playFx` と `ui.beats`）を `ui.playFx.skip()` と `ui.beats.skip()` で早送りする。見た目の操作だけで規則は持たない。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.hold.HOLD` | `{ ms: 350, slop: 10, swallowMs: 400 }`。`ms` 動かさずに押し続けると長押し、`slop` px を超えて動いたら長押しにしない、早送りしたあとに離したときの click を `swallowMs` の間捨てる（自己テストは `ms` を一時的に短くする） |
| `Dopa.ui.hold.active()` | 長押しで早送りして印を出している間か |
| `Dopa.ui.hold.releasedAt()` | 早送りした長押しを最後に離した時刻（`Date.now()`。なければ 0）。ドラフトの選択の受け付け待ち（D-059）は、演出の終わりとこの時刻の遅い方から数える（M6、T-606） |
| `.hold-ff` | 長押しで早送りしている間、離すまで出す印「≫ 早送り」（`body` の直下、`position: fixed`、`aria-hidden`、タップを止めない） |

- `window` に capture で `pointerdown`・`pointermove`・`pointerup`・`pointercancel`・`scroll`・`click`・`contextmenu` を聞く
- 主ボタン以外（右ボタン・2本目の指、`isPrimary === false`）は見ない。`slop` を超える動き・スクロール・`pointercancel` で取り消す
- `ms` たったときに演出が動いていなければ何もしない（印を出さず、続く click も捨てない）
- 早送りしなかった押し方（短押し）は、続く click を捨てない（タップのまま）
- 長押しで早送りした間と演出中は `contextmenu` を出さない。文字選択と端末の長押しメニューは、演出中に限らずアプリ全体（`body` 以下）で止める（CSS。D-164。入力欄 `input`・`textarea`・`[contenteditable]` だけは選択と長押しメニューを使える）
- **触ったときの文字選択とズーム**（D-164、T-1419）：`html`・`body`・`.app` は `touch-action: manipulation`（ダブルタップのズームなし。スピンのボタン `.play__spin` だけ `none`）。viewport の meta は `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content`。`Dopa.ui.blockZoom()`（`ui.start` が呼ぶ。2回目からは何もしない）が `document` の `gesturestart`・`gesturechange`・`gestureend` と、指が2本以上の `touchmove` を preventDefault する（`{ passive: false }`。指1本の touchmove・pointerdown・音の解錠には触らない）。自己テスト用の口 `Dopa.ui.zoomGuard`（`{ gesture(e), touchmove(e), installed() }`）。入力欄の文字は 16px 以上（フォーカスで自動ズームしない）。自己テスト「文字選択とズームを止める（D-164）」（`src/ui/selftest-touch.js`、全画面）

**動きを減らす設定**（`prefers-reduced-motion: reduce`）：リールは `TIMING.reduce`、光は `softMs`、ドパゾーンの知らせ（M13 から中央の演出）は `ZONE_BANNER_MS.reduce`、画面の演出は時刻を `REDUCE` 倍にする。CSS はすべての animation・transition を 1ms にし、遅れ（delay）を 0 にする（`base.css`）。自己テスト用の差し口（`src/ui/selftest-motion.js`）：

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.forceMotion(mode)` | `matchMedia` の動きを減らす設定の問い合わせだけを `mode`（`'normal'`／`'reduce'`）に差し替える。戻す関数を返す |
| `Dopa.ui.fxKind(root, screen, ctx)` | いまの画面の動く演出の種類。`'beats'`（`.screen[data-beats]` があり見本で止めていない）、`'play'`（プレイ画面で `ctx.fresh`、`fxFreeze` なし、リールがある）、なければ null |
| `Dopa.ui.fxRestore(root, screen, ctx, kind, before?)` | 本当の設定で描き直して早送りし（`before` があれば描き直した直後に呼ぶ）、止まる動きと早送りで出た光・帯が落ち着いてから消す。Promise を返す（スクリーンショットは自己テストのあと） |

自己テストの項目：「画面の演出（T-403：引っ張り・早送り・後片付け）」（`selftest-beats.js`）、「長押しの早送り（T-404）」（`hold.js`）、「動きを減らす設定で演出が短い（T-404）」（`selftest-motion.js`）。プレイ画面のリールの自己テスト（`play-fx.js`）は、回っている間の結果の隠し方を CSS が当たった見た目（`getComputedStyle`）で確かめ、D-046・D-049 の値も確かめる。

### ドラフトのあとの選択と結果カード（M6、T-602・T-606）

ドラフトのあとの選択（D-054）は `draft` 画面の中に出す（`src/ui/screens/draft.js`）。選択肢は `pending.options`、進む先は `pending.nextRoute`、入団時の伸びは `draftBonus` の値をそのまま見せる。規則は持たない。

**ボタン**：並びは `pending.options` のとおり。主ボタン（`[data-primary]`）は確かめの要らない方（指名なら「入団する」、指名漏れなら「〇〇へ進む」）。拒否（「指名を拒否して〇〇へ進む」）とやめる（「やめる（引退）」）は2回押しで、主ボタンにしない。説明の行（`.dr__opts`）に、入団の伸びの目安「全能力 +N（目安）」（N は `ui.gainText(pending.joinGrowth)`。なければ `joinBonus`。D-059）、進む先、引退は名鑑に残らない旨を出す。社会人のドラフト（選択なし）は「入団決定」か「現役引退」を出し、主ボタンは「結果カードへ」。

| 目印 | 意味 |
| --- | --- |
| `section.dr[data-step]` | `'summary'`（段階のまとめ）／`'before'`（指名の前）／`'after'`（指名のあと、選択なし：社会人）／`'choice'`（指名のあと、選択あり：高校・大学） |
| `section.dr[data-drafted][data-kind]` | 指名されたか（`'1'`／`'0'`）、ドラフトの種類 |
| `button[data-choice]` | 選択のボタン。値は `pending.options` の識別子（`join`・`refuse`・`retire`・`continue`）。押すと `ui.act({ type: 'decideDraft', choice })` |
| `[data-confirm]` | 2回押しのボタン（`refuse`・`retire`） |
| `[data-armed]` | 2回押しの1回目を押した形（`.btn--danger` で赤く、文字は「もう一度押すと指名を拒否します」「もう一度押すと引退します」）。`GUARD.armMs` で元の形に戻る |
| `[data-locked]` | 受け付け待ちの間（`aria-disabled="true"` も付けて薄くする）。主ボタン以外は、選択の拍で出たときから演出が終わるまでも付く |
| `section.result[data-ending]` | 結果カードの終わり方 `'joined'`／`'retired'`。`[data-drafted]`（`'1'`／`'0'`）、`[data-saved]`（入団して名鑑に入り、この端末に書けていれば `'1'`。引退は常に `'0'`） |
| `.rbonus` | 入団の結果カードの、入団時の伸び（`draftBonus`）の帯（`role="status"`、`[data-rank]`）。「N位指名で入団」「全能力 +`ui.gainText(growth)`」「総合 前 → 後」、半減・上限がかかったら注記 |

**演出の拍**：ドラフトの演出（`ui.beats`）は `open` → `s1`…（順位のリールを送る）→ `hold` →（指名）`pick`／（指名漏れ）`miss`・`next` →（選択のある場面だけ）`choice`。選択のボタンのうち主ボタン以外と説明の行は、`choice` の拍まで出さない（`fx-gone`。結果を先に見せない）。主ボタンは演出の間「早送り」。指名漏れのリールは最後の段（6位指名）まで送ってから溜める（D-059 で、そのままにして実機確認 D-30 に回した）。

**押し間違い対策**（D-059、`Dopa.ui.choiceGuard`）：

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.choiceGuard.GUARD` | `{ lockMs: 400, gapMs: 300, armMs: 4000, pollMs: 100 }`。`lockMs` 選択のボタンが押せるようになってから（演出の終わり〔`'fxend'`〕と、早送りの長押しを離した時刻〔`ui.hold.releasedAt()`〕の遅い方から）押下を受け付けない間。早送りの長押しを押している間も受け付けない（`pollMs` ごとに見直す）。`gapMs` 2回押しの1回目から2回目を受け付けるまでの最低の間。`armMs` 2回押しの1回目から元の形に戻すまで。自己テストと eval は一時的に変えて試す |
| `Dopa.ui.choiceGuard.release()` | いまの画面の受け付け待ちをすぐ解く（自己テストと画面の通しの操作が使う。本物の操作では呼ばない）。選択の画面でなければ false |
| `Dopa.ui.choiceGuard.locked()` | いまの画面の選択のボタンが押下を受け付けない状態か |

**画面の土台に足したもの**：

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.gainText(v)` | 伸びの量の表示。小数1桁に丸め、末尾の `.0` は付けない（`String(Math.round(v * 10) / 10)`）。選択の画面の目安と結果カードの伸びの帯が同じ丸めを使う |
| `Dopa.ui.screenSettle` | 短い間だけ見た目が変わっている途中（選択のボタンの受け付け待ちなど）なら、落ち着くと解決する Promise を置く。なければ null。自己テストは全部終わったあと、結果を書く前にこれを最大2秒待つ（スクリーンショットを落ち着いた見た目で撮る） |
| `Dopa.ui.findScene(params, opts)` | 見本の場面さがし（`src/ui/scene.js`）。seed から順に `Dopa.sim.autoAction` で1プレイを進め、`opts.match(prev, r, action)` が true の step を返す（`{ prev, state, events, action, seed }`、なければ null）。`opts.play`（autoAction の opts）、`opts.position`、`opts.teammatesFor(seed)`、`opts.seeds`（何人分さがすか）、`opts.override(state, action)`（M6：自動の行動を差し替える。返した行動を使い、null ならそのまま。ドラフトのあとに拒否する見本などに使う） |
| `Dopa.ui.selftestBannedWords(root)` | 画面（`root`、省くと `#app`）の文字に出てはいけない言葉（「育成」「球団」。D-055・D-057。M7 で打球の名前「空振り」「ゴロ」「ヒット」「二塁打」「三塁打」「本塁打」「満塁弾」を足す。D-062）のうち、出ているものの配列。自己テスト「全画面へ進める」とドラフトの選択の自己テストが使う |

**自己テストの項目**（`src/ui/selftest-draft.js`）：「ドラフトのあとの選択（4通り・2回押し・引退は保存しない）」「ドラフトの選択の押し間違い対策（D-059）」「名鑑の上限は20人」（この3つはタイトルで動く。場面は `ui.findScene` で作り、終わったら `ui.game`・名鑑・書き込み先・保存の状態を元に戻す）、「球団・育成の文字がない」（全画面）。

### バージョン・リールの成績・リーグ戦（M7、T-702）

- **タイトルのバージョン**：タイトル画面の下に小さく `Dopa.view.versionLabel()`（「ver 0.1」）を出す。要素は `[data-version]`（中身の文字が `versionLabel()` と同じ）。遊び方の末尾にも出してよい（出すなら同じ目印）
- **リールの成績**：止まったリールは `Dopa.view.reelLine(reel, state.player.position)` で、指標 `.reel__metric`（小さく）、成績 `.reel__value`（大きく。`mark` を含む）、伸び（いまの `.reel__gain`）を出す。役の名前（格）を出すかは dev-ui の裁量（出すなら格の名前だけ）。リールの要素に `[data-grade]`（役の並びの番号 0〜6）を付ける（`[data-outcome]` は id のまま残す）。止まる前（回っている間・`'idle'`）は成績を出さない。リールの絵柄は格がわかる絵（`ui.outcomeSvg` の中身を差し替える。打球の絵は使わない）。狭い幅（360px）でも指標の名前（最長「バックホーム刺殺」）と成績が1行に収まる（`[data-nowrap]`、`ui.nowrapProblems` で確かめる）
- **上の帯のタグ**：目立つ当たり（超特大以上、`homeRunOrBetterFrom` 以上）のタグは、いちばん上の役のリールの `ui.statLabel(stat) + ' ' + reelLine.text`（例「パワー ホームラン40本！！」）。同じ格が複数なら左上を優先。ケガの年のタグは打球の名前を使わない（例「ケガで今年は伸びなし」）
- **大会**：段の名前は `ui.tierLabel(tier, stage)`。リーグ戦（`pending.format` / `ev.format === 'league'`）は、道のりを「順位が1つずつ上がる」見せ方にする（文言・絵は dev-ui の裁量。トーナメントの言葉「全国」「地方」「地区」を出さない）。いちばん上の段（`tier === tiers.length - 1`）は段階によらず最大の演出（いまの全国優勝の扱い：`ui.fx.celebrate('champion')`、金色の帯とトロフィー）で、見出しは `tierLabel(top, stage) + '！'`。画面の `section` に `[data-format]`（`'cup'`・`'league'`）を付ける
- **段階を渡す所**：大会画面、結果カードの経歴（年ごとの点と最高成績）、節目の知らせ（`stageEnded`）、段階のまとめ（`ui.beats.summary`）、本番に弱いのタグ、遊び方の大会の説明（トーナメントとリーグ戦の両方の段の名前を出してよい）、そのほか段の名前を出す所すべて
- **自己テスト**（dev-ui が足す）：「リールに今年の成績が出る（野手・投手・捕手、球速の最速と最速更新、！と！！）」「リーグ戦の大会に全国・地方の文字がない（大学・社会人、いちばん上の段は最大の演出）」「タイトルにバージョン」。「全画面へ進める」の禁止語に打球の名前（上の `selftestBannedWords`）

### チームメイトの相性・始めるまでの戻る・明るい配色（M8、T-802・T-803）

- **チームメイト選択のカード**（D-067・D-068）：各カード（`button[data-player]`）に、相性 `.pcard__match[data-match]`（`data-match` は `'same'`・`'otherField'`・`'cross'`、文字は `Dopa.view.teammateMatchLabel(type)`）と、かけたあとのボーナス `.pcard__bonus`（`Dopa.view.bonusText(match.bonus)`）を出す。相性は `Dopa.engine.teammateMatch(state.player, p)` で求め、UI は倍率を計算しない。相性の前の値（`baseBonus`）を小さく添えるかは dev-ui の裁量。カードを相性で色分けしてよい（同じポジションが目立つように）
- **合計**：`.bonus__value` は `Dopa.view.bonusText(Dopa.engine.teammateBonusTotalFor(state.player, 選んだ選手))`。上限の表示（`bonus--cap`）はいまのまま
- **重複の禁止**（D-067。M9 で D-077 に変更：選んだカードをもう一度押すと外す。下の M9 の節）：選んだ選手のカードは、もう一度押しても枠に入らない（`aria-disabled="true"`、`[data-picked]` を付け、見た目でも選んだことがわかる形）。M7 までの `.pcard__count`（「×2」）はなくす。案内の文から「同じ選手を何人分でも」を消す。上の枠を押して外すと、またそのカードを選べる
- **戻る**（D-070）：「‹」はいまの `ui.head(…, { back })` の `button[data-action="back"]`（モード選択と同じ形）。置く画面：モード選択（いまのまま、タイトルへ）、選手作成の入力（`step(state, { type: 'back' })` でモード選択へ）、選手作成の抽選の結果（`step(state, { type: 'back' })` で入力へ。入力欄に前の名前と守備位置を入れておく）、チームメイト選択（エンジンを動かさず、抽選の結果を止まった形で出す）。エンジンを戻すのは `state.pending.canBack === true` のときだけ（UI は戻れるかどうかを自分で決めない）。抽選の演出中（`ui.screenBusy()` が true の間）は「‹」を押しても戻らない。1年目が始まったあとの画面には「‹」を置かない。戻ったときは演出・音をくり返さない
- **明るい配色**（D-069）：色の値は `src/styles/base.css` の CSS 変数（`--c-*`）にまとめ、`color-scheme: light` にする。画面ごとの CSS と JS の中の色（SVG の絵柄、`ui.outcomeSvg`、タイトルのロゴ、トロフィーなど）も明るい背景に合わせる。ランクの色（S〜G）、ドパゾーン、光・紙吹雪の演出、金色の天才型は明るい背景でも見分けられること。ゲームの規則・文言・DOM の目印は変えない
- **自己テスト**（dev-ui が足す）：「チームメイト選択で、選んだ選手はもう選べない（押しても枠が増えない、`chooseTeammates` に同じ id を送らない）」「カードの相性・ボーナスが `teammateMatch` と、合計が `teammateBonusTotalFor` と同じ」「「‹」で モード選択 ⇄ 選手作成の入力 ⇄ 抽選の結果 ⇄ チームメイト選択 を行き来でき、戻ってから同じ名前と守備位置で作り直すと同じ選手（`state.player` が JSON で同じ）」「1年目が始まったあとの画面に `[data-action="back"]` がない」「本文の文字と背景のコントラストが 4.5:1 以上（大きな文字〔24px 以上、または太字で 18.66px 以上〕は 3:1 以上）。調べる要素とその背景の求め方は dev-ui が決めて自己テストの detail に書く（背景が透明なら祖先の不透明な背景、グラデーションなら最も不利な色で比べる）」

### 立場・社会人の年数と戦力外・チームメイトの外し方（M9、T-912）

- **立場の表示**（D-074）：立場の名前は `Dopa.view.roleLabel(role)`。プレイ画面の上の帯は、いまの `.phud__regular[data-regular]` に `[data-role]`（`'regular'`・`'bench'`・`'out'`。`state.career.role`）を足し、文字は `roleLabel`（M8 までの「控え」はなくす）。`[data-regular]` は `role === 'regular'` のとき `'1'` のまま残す。ほかに立場を出す所（`parts.js` の帯の札など）も同じ。小学の年でも出す。（M9 の追加：スピンの結果を見せている間は `spin` イベントの `role`・`grade` を出す形に T-919 で改める。下の「テストプレイの反映」の U10）
- **年の初めの発表**（`regular` 画面）：`regularCheck` の `role` で3通り（レギュラー・ベンチ入り・ベンチ外）を出し分ける。`success` が false でも `role: 'bench'` ならベンチ入りの発表（外れの演出にしない）。`benchChance`・`benchSuccess` を見せるかは dev-ui の裁量。画面の `section` に `[data-role]` を付ける。小学でも出る（D-032 の出す条件 `regularCheck` があること、は変えない）
- **進学先カード**：`offer.roleChances` で「レギュラー◯%」と「ベンチ入り以上◯%」（`regular + bench`）などを出す（UI は確率を計算しない。足し算で「以上」を作るのはよい）。練習の伸びは `growthRegular`・`growthBench`（ベンチ入り）・`growthOut`（ベンチ外）の3つ。★はいまのまま
- **大会**：pending と `tournament` イベントの `role` が `'bench'` なら、控えとして出たことと、伸びと評価が半分であることを出す（文言は dev-ui の裁量）。伸びの数は `ev.growth`（半分にしたあと）・`ev.gains` をそのまま出す。`tournamentSkipped` の `reason: 'notRegular'` は「ベンチ外で大会に出られない」と出す
- **社会人のドラフト**（D-075）：`pending.year`・`pending.age`・`pending.final` を読む。確率の目安は `Dopa.engine.draftChance(scout.total, pending.kind, state.mode, pending.age)`（年齢ごとのライン。指名ラインの数は出さない）。高卒社会人の3・4年目の指名漏れで `draftChoice` になったら、`pending.options`（`retire`・`continue`）のボタンを出す。`continue` の主ボタンの文は「続ける（社会人N年目へ）」など `pending.nextYear` を使う。`retire` は2回押し（M6 の「やめる」と同じ）。`pending.release`（残った判定）を短く見せてよい。社会人で指名されたら選択なし（いまのまま）
- **戦力外**（D-076）：`releaseCheck` の `released: true` が出たら、短い演出で戦力外を知らせる（どの画面で出すか〔年の終わりのプレイ画面・大会画面・ドラフト画面のあと、または結果カードの始め〕は dev-ui の裁量。`ui.beats` を使い、早送りできる）。`released: false` を見せるか（「契約更新」など）は dev-ui の裁量。結果カードは `state.ending.reason === 'released'` なら `Dopa.view.endingLabel(state.ending)`（「戦力外で引退」）と、保存しない旨を出す。`section.result` に `[data-reason]`（`ending.reason`）を足す
- **結果カード・名鑑の経歴**：段階ごとの `drafts`（高卒社会人は最大3回）を並べて出す（なければ `draft`）。年ごとの立場（`roles`）を出すかは dev-ui の裁量（出すなら、`roles` が null の古い選手は出さない）。社会人の年数が5年になったので、経歴の点（年ごとの大会成績）が5つ並んでも幅に収まること。段階の大会の実績を出すときは、高卒社会人の3・4年目に入団した選手の社会人の段階は `tournamentScout` が null のまま（`stageEnded` を出さないため。D-079 (4)）なので、`draft.scout.tournament`（最後のドラフトの ScoutBreakdown）から出す（D-083）。立場の名前（`roleLabel`）と終わり方の文（`endingLabel`）は、`roles` が null の古い選手・`ending` のない state では呼ばない（10節）
- **チームメイト選択**（D-077）：選んだ選手のカード（`[data-picked]`）をもう一度押すと、その選手を枠から外す（`aria-disabled` はやめ、押せるボタンにする。`aria-pressed="true"` を付ける）。上の枠を押して外す操作も残す。M8 の知らせ「選んだ選手です。外すときは上の枠を押してください」はなくす。同じ選手が2つの枠に入らないことは変えない（`chooseTeammates` に同じ id を送らない）。M8 の宿題 T-901（幅 320px で `.pcard__match` がはみ出す）と T-902（コントラストの自己テストが `[data-picked]` の札を検査の外にしている）もここで直す
- **遊び方**：立場の3段階（小学から）、ベンチ入りは大会に控えで出て伸びと評価が半分、社会人の年数（高卒は最長5年で3年目から毎年ドラフト、大卒は2年）と戦力外（年齢に見合った力がないと引退）を足す（数値の細部は書かない。D-045 の方針）
- **自己テスト**（dev-ui が足す）：「上の帯と年の初めの発表の立場が `state.career.role` と同じ（3通り）」「進学先カードの確率が `roleChances` と同じ」「ベンチ入りの大会で控えの表示」「高卒社会人の3・4年目の指名漏れで『やめる／続ける』が出て、続けると同じ段階の次の年のプレイ画面になる」「戦力外の結果カードに『戦力外で引退』があり、名鑑に足されない」「チームメイト選択で、選んだカードをもう一度押すと枠から外れ、また選べる（`chooseTeammates` に同じ id を送らない）」。M8 の「選んだ選手はもう選べない」の検査はこの形に改める

### テストプレイの反映（M9 の追加、T-917・T-919。D-080・D-081）

企画書「画面構成・UI ＞ テストプレイの反映（M9）」の U1〜U11。規則は持たず、エンジンの値（`spin` の `role`・`multInfo`、`regularCheck` の `prevRole`、`scoutOutlook`、10節の M9 の追加の関数）を描く。T-917 はテンポ（U1・U2・U3・U8）、T-919 は表示とことば（U4・U5・U6・U7・U9・U10・U11）と遊び方。

- **U1 年の初めの発表**：`regular` 画面は、直前の events に `regularCheck` があり、かつ「`prevRole` が null で `guaranteed` が false（段階の最初の年で確定でない）」か「`role` が `prevRole` と違う」とき、または貧乏校の大当たり年・外れ年（`poorLuck` の `jackpot`・`bust`。D-032）のときだけ出す。確定の学校の1年目（`guaranteed: true`）、ベンチ入りやベンチ外が続く年は出さない（立場は上の帯で見える）
- **U1 大会**：大会の年のスピンのあと、プレイ画面の主ボタン1回（「大会へ」など）で大会画面に入り、そのまま演出が始まって結果まで進む（いまの「大会に挑む」の画面と押下はなくす）。演出は今までどおり早送りでき、結果のあとの主ボタンで次へ進む
- **年の初めの発表の確率**（PO の決定、D-084 (3)、T-919）：`regular` 画面の確率は、進学先カードと同じく「レギュラー X%」（`regularCheck.roleChances.regular`）と「ベンチ入り以上 Y%」（`roleChances.regular + roleChances.bench`）で出す。`benchChance`（レギュラーを外れたときのベンチ入りの確率）をそのまま「ベンチ入り◯%」と出さない。`roleChances` のない古いイベント（見本など）では、`benchChance` があれば Y = `chance + (1 − chance) × benchChance`、なければ「レギュラー X%」だけ
- **戦力外の知らせ**（T-912 の形を PO が受け入れた、D-084 (4)）：ドラフトのない年は結果カードの始め、指名漏れのあとはドラフト画面と結果カード、残ったときは出来事の文と「続ける」の説明で知らせる（T-917・T-919 で変えない）
- **U2 ドラフト**：`Dopa.engine.scoutOutlook(state)` の `level` が `'none'`（指名の確率の目安が10%未満）のドラフトは、指名を引っ張る演出を短くする（`section.dr[data-short="1"]`）。指名漏れの選択の画面は、`level` によらずすべてのドラフト（高校・大学・社会人の3・4年目）で、進むボタン（と「やめる」）を最初から出す（演出の終わりを待たせない。PO の決定、D-082 (1)）。拒否・やめるの2回押し（D-059 (2)）は残す
- **U3 押しっぱなし**：プレイ画面は押した瞬間（pointerdown）にスピンを始める。押している間は早送り（いまの `ui.hold` の早送り）。全リールが止まっても押し続けていれば、次の年のスピンを続けて始める（`.play[data-auto="1"]`）。止まる所（企画書のとおり）：進学先選び・大会・ドラフト・節目（`milestone`・`growthTypeRevealed`・`stageEnded` のある年）と、ゲームの終わり（戦力外を含む）。年の初めの発表が出る年は、発表を短く見せる（止めるかは dev-ui の裁量。止めないなら発表を読める時間を置く）。離したら、回っている年のリールを止めて（早送りのまま）そこで止まる。結果を先に見せない（D-046・D-049）ことは変えない。スクロールとの衝突（PO の決定、D-082 (4)）：スピンのボタンに `touch-action: none` を付け、スピン（と押しっぱなし）はスピンのボタンの上で押したときだけ始まる。ボタンの外を押したり指を滑らせたりしたときは、ふつうに画面をスクロールできる（プレイ画面全体に `touch-action: none` を付けない）
- **U4 伸びの内訳**：プレイ画面の年の「伸び×」（`spin.mult`）を押せるボタン（`[data-breakdown]`）にし、押すと `Dopa.view.growthBreakdown(spinEvent)` の行を出す（`.breakdown`、各行に `[data-row]`＝行の `id`）。成長型の行は、`hidden` が true（成長型がまだ分かっていない年）なら倍率を「？」で出し、`text`・`note` の数を出さない（判明後の年は数を出す。PO の決定、D-084 (1)）。「半減」「上限」の札（`.reel__mark--halved`・`--capped`）も押せるようにし、`Dopa.view.gainNote(kind, state.mode)` を出す。遊び方に倍率の説明（役の伸び × 学校と立場 × 成長型 × モード × チームメイト。80以上は半分、モードの上限）を足す（数値の細部は書かない）。**T-914 の差し戻しの直し（D-092）**：内訳の注「成長型の「？」は…」は、成長型を伏せている年（成長型の行の `hidden` が true）だけ出す
- **U5 特殊能力**：特殊能力の札（プレイ画面・結果カード・名鑑・チームメイト選択）を押すと `Dopa.view.abilityDescription(id)` を出す。遊び方に特殊能力の一覧（名前と説明。〇〇の才はまとめて1行でよい）を載せる
- **U6 文字の大きさ**：幅 360px で、画面に見える文字の `font-size` は 12px 以上。ラベルと項目名（上の帯の項目、能力の名前、カードの項目名、ボタン）は 13px 以上。プレイ画面の「1画面に収める」（高さ560px以上）は変えない（リールは縮めてよい）。**PO の決定（D-090、T-915 で記入）**：項目名（カードの項目名など）を 13px 以上とする決まりは足さない。12px 以上で可。13px 以上を求めるのは、自己テストの `Dopa.ui.textLabelSelector` に入れたラベル（上の帯の項目・能力の名前・札・`[data-label]`）とボタンの名前だけ（12節の M9 の口）
- **U7 ベンチ外の年のリール**：`Dopa.view.reelLine(reel, position, spinEvent.role)` で引く（ベンチ外は「練習 ＜格＞」）。`state.career.role` ではなく `spin` イベントの `role` を渡す（state はもう次の年のため）
- **U8 進学先の確認**：進学先カードを押したとき、`Dopa.view.roleWarning(offer.roleChances)` が true なら、すぐ決めずに確認を出す（もう一度押すか「この学校にする」で決める。M6 の2回押しの形でよい。`[data-confirm]`）。確認の文は、レギュラーとベンチ入りの確率の目安を出す
- **U9 上の帯の注目度**：高校・大学・社会人の年は、上の帯に `scoutOutlook(state).label`（圏外・注目・有力・当確）を出す（`.phud__outlook[data-level]`）。高校の年は大学進学の目安（`university.threshold`、届いたか）も出す（`.phud__univ[data-reached]`）。リールが止まるまでは伸びる前の値で出す（結果を先に見せない）。目安であること（「いまの力なら」）がわかる文にする。ドラフトの結果画面（指名・指名漏れ）では「ライン」という言葉を使わず、確率の目安で言う（`ui.selftestBannedWords` に、ドラフト画面だけ「ライン」を足す）。T-912 の結果の「スカウト評価 X（指名ライン Y）」の形もなくし、指名ラインの数を出さない（PO の決定、D-084 (2)）
- **U10 先見せと重なり**：上の帯の学年・立場は、スピンの結果を見せている間は `spin` イベントの `grade`・`role`（スピンした年）を出し、次の年の値には年の初めの発表のあと（発表を出さない年は次のスピンを始めたとき）に変える。球速の「最速更新」は `reelLine` のまま出す（エンジンで直す）。ドパゾーンの札（`.zone-banner` など）は、リールの成績（`.reel__metric`・`.reel__value`）と重ならない。**PO の決定（D-088・D-089、T-915 で記入）**：動きを減らす設定でもドパゾーンの帯は台の上端に収め、文字を切らない（T-914 の差し戻しを T-919 で直した）。帯が表示中の0.8〜1.7秒だけ「ケガで今年は…」の札に重なるのは M9 では受け入れ、実機確認の項目 D-63 で見る
- **U11 ことば**：入学・入社、進学先・所属先は `Dopa.view.stageWords(stage)`、学年の短い形は `gradeShortLabel`（上の帯など狭い所。結果カードは長い形のままでよい）、学校の種類の呼び名は `schoolTypeLabel`（画面ごとに違う呼び方をしない）。名鑑に「評価＝総合＋伸びしろ」の一行。遊び方に「小学の大会は小6だけ」。モード選択の各モードに能力の上限（`modes[mode].statCap`）と、超接待に「必ず指名されるわけではない」旨。確認用の URL（`ui.isSeedOnly()` など保存しないとき）のチームメイト選択に、保存しない旨の知らせ
- **自己テスト**（dev-ui が足す）：U1「確定の学校の1年目と、立場が同じ年に `regular` 画面が出ない」「大会の年は主ボタン1回で大会の結果まで進む」、U2「`level: 'none'` のドラフトで `data-short` が付く」「`level` によらず、指名漏れで進むボタンが最初から押せる」、U3「押しっぱなしで2年以上続けて回り、大会・進学先選び・ドラフト・節目で止まる」「スピンのボタンの `touch-action` が `none`」「回っている間に結果の値が出ない」、U4「内訳の行の積が表示の倍率と一致（`spin.mult`。判明後の年で。伏せた年は行の内部の `mult` で）」「成長型が分かっていない年の内訳に成長型の倍率の数が出ない（「？」）」、発表「`regular` 画面の確率がレギュラーとベンチ入り以上の2つで、`roleChances` と同じ」、ドラフト「結果に指名ラインの数が出ない」、U5「特殊能力の札を押すと説明が出る」、U6「全画面・全見本で、見える文字が12px以上、ラベルと項目名が13px以上（360px）」、コントラスト「リールの能力名（`span.reel__stat`）などの測定は演出が終わってから（または値が安定するまで待って）行う（演出の途中に測って落ちることがあった。D-084 (5)）」、U7「ベンチ外の年のリールに試合の成績が出ない」、U8「`roleWarning` の進学先で確認が出て、1回では決まらない」、U9「上の帯の注目度が `scoutOutlook` と同じ」「ドラフト画面に『ライン』がない」、U10「結果を見せている間、上の帯の学年が `spin.grade` と同じ」「ゾーンの札とリールの成績が重ならない」、U11「社会人の進学先選びに『所属先』、上の帯に『社1』などの短い形」
- **テンポの測り方**（D-081 (6)）：`Dopa.ui.selftestPlay` の戻り値 `clicks`（主ボタンの押下の数）で測る。U3 の押しっぱなしは `selftestPlay` では使わない（押下の数を比べるため。押しっぱなしの検査は上の自己テストで別に行う）。`selftestPlay` に `opts.mode`（既定 `'normal'`）と、戻り値に `byScreen`（画面ごとの主ボタンの押下の数）を足す（T-912 で足す。測るのは qa の T-920・T-914）

### 名前のおまかせ・前回と同じ設定・成績の物差し・名前の折れ（M10、T-1002・T-1004。PM 承認、D-095）

企画書「選手作成 ＞ プレイヤーが決めるもの」「リールの見せ方」と、付録：T-1000（`docs/decisions.md`）の K10。規則は持たず、エンジンの値（`randomName`、`Dopa.save` の LastSetup、`reelLine` の段階）を描く。PO の決定 P1〜P7 は D-096 ですべて推奨どおり。T-1004 の実装に合わせて T-1006 で直した（D-100）。

- **名前のおまかせ**（T-1004。**M12 で `avoid` を配列にする**：下の「ゲームの仕組みの再点検（M12）」の N1・N3）：選手作成の入力の名前の欄の横に `button[data-action="omakase"]`（文字は「おまかせ」）。押すと `Dopa.engine.randomName(ui.nameSeed(), いまの入力欄の値)` を入力欄に入れ、文字数の表示と決定ボタンの状態も更新する（入れたあとに書き直せる）。`step` は呼ばない（押してもエンジンの state は変わらない）。`ui.nameSeed()`：確認用の URL・見本・自己テスト（`?seed=N`、`?screen=`）では N から決まる値（N + その画面で押した回数）、ふつうは乱数の種（`ui.startNewGame` の seed と同じ選び方。規則ではない）。抽選の結果から「‹」で戻ったとき、入力欄にはおまかせで入れた名前が残る（M8 のまま）
- **前回の設定を書く**（T-1004。P5 の推奨）：`chooseTeammates` が通って1年目が始まった直後に、`Dopa.save.serializeLastSetup(Dopa.save.lastSetupOf(state))` を `ui.writePref('last', …)` で書く。書けなくても遊びは止めない。結果カードまで待たない
- **タイトル**（T-1004。P2 の推奨）：`ui.readLastSetup()`（`ui.readPref('last')` を `parseLastSetup` に渡した `setup`、読めなければ null）が null でなければ、「はじめる」（主ボタンのまま）の下に `button[data-action="last"]`（文字は「前回と同じ設定で」）と中身の1行 `[data-last-summary]`（モードの名前・名前・ポジションの名前。P1 で含めるならチームメイトの人数）を出す。null ならボタンも知らせも出さない。中身の1行はボタンの中に置き、「モードの名前・名前・ポジションの名前・チームメイトN人」の形（例「接待・ゼンカイ球児・遊撃手・チームメイト2人」。名前は `ui.nameEl(…, 'inline')`）。チームメイトが0人なら最後を「ひとり」にする。**壊れた `teammates`**（文字列・数・欠けなど）は `parseLastSetup` が `[]` として読む（D-097）ので、ボタンは「…・ひとり」で出て、そのまま遊べる（D-100。遊んだあとは読める設定に上書きされる。開いただけでは書き換えない）。`mode`・`name`・`position`・`v` が壊れているとき、JSON でないときはボタンを出さない
- **前回と同じ設定で始める**（T-1004）：`ui.startWithLast(setup)` は、`ui.startNewGame(ui.nextStartSeed())` のあと `step(chooseMode, setup.mode)`・`step(createPlayer, setup.name, setup.position)` を送り、選手作成の抽選の結果を演出ありで出す。途中の `step` が例外を投げたら、ふつうのモード選択から始める。チームメイト選択は、`Dopa.save.lastTeammates(ui.store, setup)` の選手を最初から選んだ形で出す（P1 の推奨。選び直せる。`[data-picked]`・`aria-pressed` は M9 のまま、`chooseTeammates` に同じ id を送らない）。前回のチームメイトのうち名鑑にいない人がいれば `.tm__last-note[data-missing="N"]` で「前回のチームメイトのうち N人は名鑑にいません」の形で知らせる。P1 で「含めない」なら最初から選んでおく形も知らせも出さない
- **戻る**（D-070 のまま）：前回と同じ設定で進んだ抽選の結果の「‹」は選手作成の入力へ（`step(state, { type: 'back' })`。入力欄に前回の名前と守備位置を入れておく）、入力の「‹」はモード選択へ、モード選択の「‹」はタイトルへ。チームメイト選択の「‹」は抽選の結果へ（同じ選手）。抽選の結果から再びチームメイト選択に来たときも、前回のチームメイトを選んだ形で出す。1年目が始まったあとの画面に「‹」がない（M8 のまま）
- **リールの成績の物差し**（T-1004）：リールの成績と、上の帯で目立つ当たりを知らせる文は `Dopa.view.reelLine(reel, position, spin.role, spin.stage)`（UI は数を決めない）。遊び方の役の表は `stage` を `'high'` にして出し、「段階によって数の大きさが変わる」ことを1行で添える（数値の細部は書かない。D-045 の方針）
- **名前の折れ**（T-1002。P7 の推奨）：選手の名前を出す要素（チームメイトの上の枠 `.slot__name`、カード `.pcard__name`、抽選の結果 `.reveal__name`、結果カード `.rcard__name`・`.mate__name`、名鑑、見出しの副題の名前など。T-1002 の調査で見つけた所すべて）に `[data-name]` を付け、1行で出す（`white-space: nowrap`）。要素は `Dopa.ui.nameEl(tag, cls, name, mode)`（`src/ui/parts.js`）で作り、`data-name` の値は `mode`：`'clip'`（既定。小さな枠。入らない分は「…」で省き、`title` に全文）、`'fit'`（大きな見出し。`--name-len`〔文字数。半角は半分に数える〕と CSS のコンテナクエリで字を小さくして全部を見せる。下限 12px）、`'inline'`（文の中の名前。名前の途中で折れない）。小さな枠は並びを変えて名前の幅を広げ、それでも入らない分は末尾を省く（`text-overflow: ellipsis`。全文は `title` と読み上げで分かる）。大きな見出しは字を少し小さくして全部を1行で見せる。幅 320px で8文字の名前（12節の見本の名前）でも枠からはみ出さない。字の大きさは U6 の決まり（幅 360px で 12px 以上。D-090）を下回らない
- **自己テストの口**（dev-ui が足す。本物の操作の流れは変えない）：
    - `Dopa.ui.nameFitProblems(root)`（T-1002）：`[data-name]` の要素（見えているもの）のうち、2行以上になっているもの・親の枠からはみ出しているもの・中身が要素の幅に収まっていないもの（省略記号で省いたものは除く）を文の配列で返す（`src/ui/selftest.js`。自己テスト「名前が1行で枠に収まる（M10）」）（なければ空）。全画面・全見本、すべての大きさ（320x568 を含む）の自己テストで回す
    - 前回の設定と名前のおまかせの口（T-1004。`src/ui/storage.js`・`src/ui/app.js`・`src/ui/screens/create.js`。規則は持たない）：

| 口 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.ui.readLastSetup(storage?)` | LastSetup か null | `ui.readPref('last', storage)` を `Dopa.save.parseLastSetup` に渡し、`ok` なら `setup`、読めない・壊れている・版違いなら null。例外を投げない |
| `Dopa.ui.writeLastSetup(state, storage?)` | 書けたら true | `Dopa.save.lastSetupOf(state)` を `serializeLastSetup` して `ui.writePref('last', …, storage)` で書く。`lastSetupOf` が null（1年目が始まる前など）・書けない・確認用の URL なら false（遊びは止めない） |
| `Dopa.ui.startWithLast(setup)` | `ui.show` の戻り値 | タイトルの「前回と同じ設定で」。`ui.startNewGame(ui.nextStartSeed())` のあと `ui.lastGame` で抽選の結果まで進め、`ui.lastRun = { setup }` を置いて `create`（抽選の結果、演出あり）を出す。途中で例外ならふつうのモード選択（`ui.proceed()`。エラー表示なし） |
| `Dopa.ui.lastGame(state, setup)` | `{ state, events }` | モード選択の state に `chooseMode`（`setup.mode`）・`createPlayer`（`setup.name`・`setup.position`）を送った結果。例外はそのまま投げる（`startWithLast` と見本が使う） |
| `Dopa.ui.lastRun` | `{ setup }` か null | チームメイト選択で前回のチームメイトを選んだ形にする印。`startWithLast` と見本が置き、`ui.startNewGame`（タイトルの「はじめる」）と1年目の開始（`chooseTeammates` が通った直後）で null に戻す。抽選の結果から「‹」で入力・モード選択に戻っても残る（D-102 (a)。M11 以降に直す候補） |
| `Dopa.ui.nameSeed()` | number | おまかせの名前の seed。ふつうに開いたときは乱数の種、確認用の URL・見本・自己テストでは N（`?seed`、なければ1）+ その画面で押した回数 |
| `Dopa.ui.lastStorage` | storage か undefined | `readLastSetup`・`writeLastSetup` で `storage` を省いたときに使う入れ物。ふつうは undefined（`ui.prefStorage` の決まり：ふつうに開いたときだけ localStorage）。見本と自己テストは `ui.memoryStorage(…)` を置く（localStorage に触らない）。見本の前回の設定は `ui.lastPreset(params)`（`src/ui/screens/teammates.js`）が書き込みを受け付けない memoryStorage に置く |

- **自己テストの項目**（T-1004、`src/ui/selftest-m10.js`）：「おまかせで入る名前が `validateName` を通り、2回押すと別の名前になり、押してもエンジンの state が JSON で同じ」「1年目が始まると前回の設定が書かれ、タイトルにボタンと中身の1行が出る。押すとモード・名前・守備位置が同じで seed が違う抽選の結果になる」「抽選の結果 → 入力（前回の名前と守備位置が入っている）→ モード選択 → タイトルと戻れ、1年目が始まったあとは戻れない」「チームメイトは名鑑にいる選手だけが選ばれ、いない人の知らせが出て、`chooseTeammates` に同じ id を送らない」「読めない・書けない storage、壊れた前回の設定（JSON でない、`v: 2`、知らないモード、9文字の名前）ではボタンが出ず、ふつうに遊べる。`teammates` が文字列ならボタンは「…・ひとり」で出て、ふつうに遊べる（D-100）」「確認用の `?seed=` では読み書きしない」「リールの成績が `reelLine(…, spin.role, spin.stage)` と同じで、小学の年は小学の物差し」「`nameFitProblems` が全画面で空」。既存の自己テスト（`selftestPlay`、M8 の戻る、テンポ）が新しいボタンで崩れないこと。実装（T-1004）は4項目：「おまかせで名前が入り、エンジンの state は変わらない（M10）」「前回と同じ設定で始められ、戻れて、チームメイトは名鑑にいる選手だけ（M10）」「読めない・壊れた前回の設定でもふつうに遊べ、確認用の URL では読み書きしない（M10）」「リールの数を数える指標がその年の段階の物差し（M10）」（`nameFitProblems` は T-1002 の「名前が1行で枠に収まる（M10）」）。前回の設定は `ui.lastStorage` の memoryStorage に置き、終わったら `ui.game`・名鑑・保存の状態・画面を元に戻す。見本では回さない。`src/ui/order.json` で `selftest-text.js` のあと、`boot.js` の前に読む
- **`tools/shot.mjs`**（T-1002）：`--name long` で全画面・全見本の URL に `&name=long` を付けて撮る（`--sizes 320x568` などと組み合わせる）

### テストプレイの反映（M11、T-1104・T-1107・T-1109・T-1110。V1〜V10。D-107〜D-110）

企画書「画面構成・UI ＞ テストプレイの反映（M11）」の V1〜V10。**エンジンの約束（局面・行動・イベント）は変えない**（V2 の大会も、画面が `playTournament` を自動で送る）。

- **成果物とビルド（D-108。T-1101）**：`node tools/build.mjs` が2枚を出す。本番の `dist/index.html` は `src/ui/selftest*.js` を含まない（`?selftest` は動かない）。自己テストとスクリーンショットと e2e が開くのは `dist/index.test.html`（git に入れない）。自己テストの登録口（`ui.registerSelfTest`）だけは本番の1枚にも入れ、`fx.js`・`hold.js`・`play-fx.js`・`screens/play.js`・`screens/sim.js` の登録が例外にならないようにする（登録はするが走らせない）。（M13 の D-137 で、本番の1枚で登録口を呼ぶのは `screens/sim.js` だけになった。e2e も M13 の T-1316 から `index.test.html` を開く）2枚の違いは自己テストの `<script>` だけで、それを取り除くと本番の1枚と一字一句一致する（`tests/build/` の回帰テスト）
- **(V1) いちばん下のボタンは主ボタン**：画面の縦の並びでいちばん下に出すボタンは、必ず「2回押しの確かめが要らない、その画面でふつうに進むボタン」にする。ドラフトで指名されたときは最下段を「入団する」（「指名を拒否して〇〇へ進む」は上段）、結果カードは最下段を「もう一度遊ぶ」（「選手名鑑」「タイトルへ」は上段）。並びを変えても `pending.options` の並び（`['join', 'refuse']`）と送る行動は変えない。結果カードに「同じ設定でもう一度」を置き、1タップで次の周回の抽選の結果まで進む（道は `ui.startWithLast(setup)` と同じ。前回の設定が読めないときはボタンを出さない）
    - 自己テストの口 `Dopa.ui.bottomActionProblems(root)`（`src/ui/selftest.js`）：いまの画面の見えているボタンのうち、いちばん下にあるものが「2回押しのボタン」（`[data-confirm]`）だったら、その内容を文の配列で返す（なければ空）。全画面・全見本で回す（自己テスト「いちばん下のボタンが主ボタン（M11）」）。2回押しのボタンには必ず `data-confirm` を付ける
- **(V2) 大会の1タップ化**（T-1107）：大会のある年は、スピンの演出が終わったら画面が自分で `playTournament` を送り、続けて大会の画面の演出に入る（「大会へ」のボタンを出さない）。大会の結果は**必ず1タップ**見せてから次へ進む（タップ0にしない。D-107 (4)）。押し続け（`ui.hold`）の連続は大会を越える。止まるのは進学先・ドラフト・節目・ゲームの終わりのまま。大会に出られない年（`tournamentSkipped`）はいままでどおり
- **(V3) 空のまとめを飛ばす**（T-1104）：`school` 画面の段階のまとめ（`data-step="summary"`）は、見せる中身（成長型の判明・ひらめき・克服・継承・その段階の大会の最高成績）が1つもないときは出さず、学校カードへ進む（`summarySeen` を立てる）。中身が1つでもあれば今までどおり出す。ドラフト会議の最初のまとめも同じ
- **(V4)(V5)(V6) リールの見せ方**（T-1109）：画面は `Dopa.view.reelLine(reel, position, role, stage)` を呼ぶだけで数を決めない（10節 M11 の追加）。`role` は `spin` イベントの `playsGames === false` なら `'none'`、そうでなければ `spin.role`。球速を出すほかの所（能力一覧・上の帯・結果カード・名鑑）は `Dopa.view.velocityKmh(v, stage)` に段階を渡す（保存した選手は段階を渡さない＝高校以降の式）
- **(V7) ことば**（T-1109）：画面に出す言い方を config から読む。「〇〇ドラフト会議」は「ドラフト会議」にする（`routeLabel` を足さない）。社会人の年の終わりの判定の言い方は `config.draft.release.labels`（`released`・`kept`）から読み、「戦力外通告」「契約更新」を画面に書かない
- **(V8) ドラフトの納得感**（T-1110）：「指名を拒否して〇〇へ進む」の説明に `Dopa.engine.refuseOutlook(state).chance` の見込みを添える。高卒社会人の「続ける」には `Dopa.engine.continueOutlook(state)` の `chance` を「いまの力のままなら」の目安として出し、`silent` が true なら言い切る文（`config.draft.outlookSilentLabel`）を出す。高校の間、`Dopa.engine.scoutOutlook(state)` の `level === 'none'` のときは、プレイ画面か進学先選びで「大学で伸ばす道」を前向きに1行で出す（新しい計算はしない）
- **(V9) 記録と称号**（T-1110）：名鑑の先頭に `Dopa.save.rosterRecords(ui.store.players)` の4つ（入団人数・最高総合・最高順位・全国優勝の通算）を出す。結果カードに `Dopa.view.titles(state)` の小札を、条件を満たしたものだけ出す（0個なら何も出さない）。`Dopa.view.recordUpdates(state, records)` が true の項目は「最高総合更新！」などの印を出す（指名漏れ・引退の周回でも出す。保存はしない）
- **(V10) 幅320pxの3件**（T-1104）：進学先の3枚目のカードが「ここに決める」の下に隠れないようにする、「半減」「上限」の札が伸びの数字に重ならないようにする、結果カードは経歴を能力より上に出す。確かめるのは `node tools/shot.mjs --sizes 320x568,360x560,360x640,390x844`（4サイズ）
- **操作を増やさない**（D-107 (5)）：V1〜V10 で新しい設定・新しいモード・覚えることを増やさない

### ゲームの仕組みの再点検（M12、T-1202。Z1〜Z3・N1・N3。D-112）

企画書「画面構成・UI ＞ ゲームの仕組みの再点検（M12）」。**規則は変えない**（ゾーンの年数・突入の条件・おまかせの名前の決まりはエンジンのまま）。画面はエンジンの値（`spin.zoneYears`・`spin.multInfo.poorLuck`・`zone` イベント・`randomName`）を描くだけ。

- **マージでの寄せ方（D-145、T-1321。T-1324 で PM が実装から記入）**：このブランチの M13 で、ドパゾーンの出入りは台の上端の帯ではなく画面中央の演出（`ui.playShow.zone`。下の「改善の反映（M13…）」の W5）で見せる。マージでは **W5 の見せ方を正とし、この節の Z1〜Z3 の決まりを W5 の演出の上で守る**形にした（企画書「M12 との合わせ方」）。M12 の台の上端の帯 `.zone-banner`・`ui.playFx.zoneBanner` などはなくした（下の「なくした口」）。Z1 の口は main の形（`ui.playHud.spinZoneOf`・`showNext`・`.play[data-zone-hud="spin"]`）に1つにまとめ、M13 の仮の札 `[data-flag="zone-spin"]` はなくした。知らせは `ui.playFx.zoneNotice` の1か所、「1回だけ」の印は `ui.playShow` の1つの印（`seen`・`markSeen`）。N1・N3 はそのまま。下の Z1〜Z3 の記述はマージのあとの形（M12 の時点の帯の記述は git の main の履歴にある）

- **(Z1) 上の帯の札は、結果を見せている間はスピンした年の値**：プレイ画面でスピンした直後（`ctx.fresh`）は、ドパゾーンの札（`[data-flag="zone"]`。年数も）・台の光（`.play[data-zone-years]`）・無名校の年の札（`[data-flag="luck"]`・`.play[data-luck]`）を、`spin.zoneYears`・`spin.multInfo.poorLuck`（スピンした年）で出し、`.play[data-zone-hud="spin"]` を付ける（`ui.playHud.spinZoneOf`）。W5 のゾーンの演出が**結果を出す瞬間**（`play-fx.js` の `revealZone`。煽りのある年は煽りのあと、煽りのない年とゾーンの演出のない年は全部のリールが止まりきったとき）に、`ui.playHud.showNext` で state の値（次の年）へ切り替える。早送り・中断・画面を離れたとき・動きを減らす設定でも、終わりは state の値。`spin` のない描き直し（`regular` から戻ったときなど）は今までどおり state の値。大会のある年は step が大会の前で止まるので、もともとスピンした年の値と同じ
    - 学年・立場（U10）の切り替えの時刻は変えない（年の初めの発表のあと、発表を出さない年は次のスピンを始めたとき）。Z1 で切り替えるのはゾーンと無名校の年の札と台の光だけ
    - ゾーンの札はゾーン中はいつも「ドパゾーン N年目」（1年目も「ドパゾーン 1年目」。`ui.playHud.zoneFlag(years)`。M12 の年数なしの「ドパゾーン」はなくした）
    - 見本で止めた絵（`fxFreeze`）は、結果の時刻 `'zone'` だけ次の年の値へ切り替える（`'spin'`・`'landed'`・`'zone-tease'` などはスピンした年の値のまま）。`'landed'` で止めた絵も、本物と同じく結果を出すまで出来事の行を隠す（`.play[data-zone-wait]`）
- **(Z2) ゾーンの知らせは、どの道筋でも同じ中央の演出で1回だけ**：ある年の始めのゾーンの出入り（突入・継続・終了・再突入）は、ちょうど1回、W5 の中央の演出（`ui.playShow.zone`。`.fxo--zone`）と音で見せる。1回だけの印は `ui.playShow` の1つの WeakSet（`markSeen(events)`・`seen(events)`。events は `ui.game.events` の参照）
    - 大会のない年のスピン：止まりきったあとに中央の演出（`.fxo--zone[data-zone-via="spin"]`）。次の画面が年の始めの発表（`info.next === 'regular'`）なら出さない（`zoneHere`）。同じ events で描き直しても出さない（`zoneAgain`。`ui.playShow.seen`）。スピンの演出を始めたら `markSeen`
    - 大会のあと（`playTournament`）・進学先を選んだあと（`chooseSchool`）・ドラフトのあと（`decideDraft` の `continue`）など、スピンでない step のあとにプレイ画面に入るとき：`play.js` が `ui.playShow.arrive(root, ctx, notice)`（`notice` は `zoneNotice`）で同じ中央の演出を出す（`.fxo--zone[data-zone-via="enter"]`。リールは回さない）。`ui.screenFor(state, events) === 'regular'` のときは呼ばない
    - 年の始めの発表（`regular`。D-032 の条件）を通るとき：その画面（`regular.js` の `zoneBlock`）だけで見せ、`markSeen` を付ける。スピンのあとに発表へ進む年も、スピンの演出の終わりには出さず、発表のあとプレイ画面に入っても出さない（2回出さない。D-113 (1)）
    - 押しっぱなしの連続で大会を越えるとき（`ui.playAuto.afterTournament` → `autoResume`）：`arrive` の演出を出し、演出が消えるまで待ってから次のスピンに入る（上限は `AUTO.zoneWaitMax`。省かない）。スピンのあとの演出も、消えるまで待つ（`play-fx.js` が `info.onZoneShow(消える時刻)` で `play.js` に知らせる）
    - 確認用の URL（`?screen=`・`?preset=`・`?selftest`・`?sim`）では、印と `arrive` を動かさない（`seen` はいつも false。見本と自己テストの絵を変えない。D-134 (1)(a)）。見本の `ctx.zoneHold` は `arrive` が結果で止めて出す（印は付けない）
    - 出来事の行（`news`）：ゾーンの行は「ほか N件」に入れない（表示する行に必ず残す。並べる行が足りなければほかの行を押し出す）。結果を出すまでは隠す（`.play[data-zone-wait]`。W5）
- **(Z3) 再突入**：同じ年の始めに `zone`（`end`）と `zone`（`enter`、`cause: 'jackpot'`）が並んだら（`school.rollPoorLuck`。events は [zone end, poorLuck, zone enter]）、1つにまとめて見せる（年数は1年目から）。中央の演出は「ドパゾーン再突入!!」（`ui.playShow.WORDS.reenter`、`.fxo[data-show="reenter"]`）：煽りのある年（スピンした年がゾーン中で最長の年でない。`ui.playFx.zoneTease`）は継続・終了と同じ規則と形で煽り、煽りのあとに結果と放射状の光、煽りのない年は突入と同じく暗転から。音と振動は突入と同じ、超接待（W6）の上乗せも突入と同じ。長さは煽りあり 2,880ms（煽り＋結果。終了と同じ）・煽りなし 2,400ms（突入と同じ。`ui.playShow.zoneMs`）。`ZONE_BANNER_MS.reenter` はその長いほう（ふつう 2,880・動きを減らす設定 1,200）。年の始めの発表の画面と出来事の行の文は「ドパゾーン再突入！」（`zoneText`。`yr__zone--reenter`）。`.play[data-zone-status]` も `'reenter'`
- **どの知らせを出すか**：`Dopa.ui.playFx.zoneNotice(events)` の1か所で決める（`src/ui/play-fx.js`）。`events` の最後の `yearStarted` よりあとの `zone` イベント（`yearStarted` がなければ全部）を見て、なければ null、最後が `enter`（`cause: 'jackpot'`）でその前に `end` があれば `{ status: 'reenter', years: 1, cause: 'jackpot', summary }`（`summary` は終わったゾーンの `end` の成果）、それ以外は最後の `zone` イベントの `{ status, years, cause, summary }`（`summary` は `end` のときだけ。ほかは null）。中央の演出（スピンのあとも `arrive` も）・`regular` の `zoneBlock`・出来事の行・`.play[data-zone-status]` はこれを使う。`zoneEvent(events)`（最後の `zone` イベント）は残した
- **(N1・N3) おまかせに名鑑の名前を渡す**：選手作成の「おまかせ」は `Dopa.engine.randomName(ui.nameSeed(), avoid)` を呼び、`avoid` は「いまの入力欄の値」と「名鑑（`ui.store.players`）の全選手の名前」の配列（9節 M12）。名鑑が読めない・空なら入力欄の値だけ。`ui.nameSeed()` の決まりと、入れたあとに書き直せることは M10 のまま
- **自己テストと見本（T-1202。マージで T-1321 が W5 に合わせた）**：Z1（ゾーン最後の年・ゾーン1年目・無名校の年に回した見本で、`spin`・`landed` の時刻はスピンした年の値、`zone` の時刻と早送りのあとは次の年の値）、Z2（大会のない年のスピンのあと・大会のあと・進学先のあと・ドラフトのあと・押しっぱなしで大会を越えたとき、演出がちょうど1回〔`ui.playShow.zoneLog` と `.fxo--zone[data-zone-via]` で数える〕。同じ events で描き直しても増えない。`regular` を通るときは play で出さない。ゾーンの行が「ほか N件」に入らない）、Z3（再突入が1つで、演出は「ドパゾーン再突入!!」、煽りは継続・終了と同じ形）、N1・N3（名鑑に20人いる見本で続けて押す）。見本の名前（`?preset=`）は 12節の「M12 で dev-ui が足した見本」の表。自己テストは `src/ui/selftest-m12.js` の4項目「Z1：札と台の光はスピンした年、結果の時刻に次の年（M12）」「Z2：ゾーンの知らせはどの道筋でも1回（M12）」「Z3：再突入は1つにまとまる（M12）」「N1・N3：おまかせは名鑑の名前と直前の姓を避ける（M12）」（タイトルの画面で回す。Z2 は確認用の URL では印と `arrive` が動かないので、ふつうに開いたときの params に差し替えて回す）。main の `play-fx.js`・`screens/play.js` の末尾にあった M12 の自己テスト（上の帯の札と台の光など）は `src/ui/selftest-playfx.js`・`selftest-play.js` に移した（M13 の D-137 の形）。上の帯の自己テストは Z1 に合わせ、スピンの直後で結果より前の時刻で止めた見本はスピンした年の値、それ以外は state の値と比べる（`.play[data-zone-hud="spin"]` が付くのは前者のときだけ）
- **`fx.css` の「突入の年は止まるまで札を隠す」**（`.play[data-zone-fx="off"] .flag--zone`）は外した（Z1 で回っている間の札がスピンした年の値になったので要らない）
- **期待度の色の台の縁取り（e2e〔T-1326〕のあと。T-1321 の続き、D-145 (7)）**：溜めの間の台の縁取り（W5 の期待度の色）は `src/styles/show.css` で色ごとに変数 `--fx-ring` にまとめた（`.play[data-fx-color="blue|green|red|gold|rainbow"]` が `--fx-ring` を決め、`.play[data-fx][data-fx-color] .play__machine` がそれを `box-shadow` に使う）。Z1 で回っている間はスピンした年の値になったため、ゾーンでない年は `fx.css` の「役の色の台は止まるまで出さない」に当たって縁取りが消えていた。**ゾーンでない年（`.play[data-fx="spin"]` で `data-zone-years` なし、または `data-zone-fx="off"`）も、溜めの間は台を期待度の色で縁取る**。ゾーン中の台（`data-zone-fx="on"`）の見た目は変えない。見本 `play:fx-hold` の台に金色の縁取りが出るのはこのため（PO が受け入れた）

M12 で dev-ui が足した口と DOM の目印（T-1202。T-1204 で PM が実装から記入。**マージ〔T-1321、D-145〕のあとの形**に T-1324 で PM が直した。自己テストと `tests/flow/eval` が使う。本物の操作の流れは変えない。規則は持たず、エンジンの値を読むだけ）：

**残した口**（中身はマージのあとの形）：

| 口・目印 | 中身 |
| --- | --- |
| `Dopa.ui.playFx.zoneNotice(events)`（`src/ui/play-fx.js`） | 見せるゾーンの知らせ `{ status: 'enter' \| 'continue' \| 'end' \| 'reenter', years, cause, summary }` か null（上の「どの知らせを出すか」）。**マージで `summary` を足した**（`end` の成果。再突入は終わったゾーンの成果）。中央の演出・`regular` の `zoneBlock`・出来事の行・`.play[data-zone-status]` が使う。`zoneEvent(events)`（最後の `zone` イベント）は残した |
| `Dopa.ui.playFx.zoneText(notice)` | 知らせの1行の文（出来事の行・年の始めの発表）。`reenter` は「ドパゾーン再突入！」、ほかは `ui.eventText` の `zone` と同じ言い方。null なら null |
| `Dopa.ui.playFx.ZONE_BANNER_MS` | ゾーンの演出の長さ（13節の土台の表）。**マージで `reenter` を足した**（ふつう 2,880・動きを減らす設定 1,200） |
| `Dopa.ui.playHud.spinZoneOf(spinEvent, fresh)`（`src/ui/screens/play.js`） | Z1：スピンの結果を見せている間の札と台の光の元 `{ zoneYears: spin.zoneYears, luck: spin.multInfo.poorLuck }`。`fresh` でない・`spin` がない・`zoneYears` のない古い `spin` は null（state の値で描く） |
| `Dopa.ui.playHud.showNext(section, state)` | Z1：札（`.phud__flags` の箱は空にせず、ゾーンと無名校の年の札〔`[data-flag="zone"]`・`[data-flag="luck"]`〕だけ入れ替える。立場の札は残す）・`.play[data-zone-years]`・`.play[data-luck]` を state（次の年）の値へ切り替え、`data-zone-hud` を外す。`data-zone-hud="spin"` がなければ何もしない。切り替えたら true。`play-fx.js` の `revealZone`（W5 の演出が結果を出す瞬間。演出のない年は止まりきったとき）が呼ぶ |
| `Dopa.ui.playHud.zoneFlag(years)` | ゾーンの札（`span.flag.flag--zone[data-flag="zone"][data-years]`、「ドパゾーン N年目」）を作る（M13 で足した口。Z1 の札もこれで作る） |
| `Dopa.ui.playHud.news(events, extra?, tail?, maxRows?)` | 出来事の行（`ul.pnews`）を作る。ゾーンの行は `zoneNotice` の知らせ1つ（`li.pnews__item--zone[data-zone-status]`。`enter`・`reenter` は `--hot`）で、「ほか N件」に入れない（入りきらない位置なら入る最後の位置へ移し、ほかの行を押し出す）。`maxRows` は自己テストが行の数を変えて試す口（省けば画面の高さで1か2） |
| `Dopa.ui.playAuto.AUTO.zoneWaitMax` | 押しっぱなしの連続で、ゾーンの演出を待つ長さの上限（ミリ秒。既定 null＝演出が消えるまで待つ）。大会を越えて play に入ったときの演出（`afterTournament` → `autoResume`。`arrive` の戻り値）と、スピンのあとの演出（`onZoneShow` で知らされた消える時刻）の両方。自己テストが短くして試す |
| `Dopa.ui.omakaseAvoid(current)`（`src/ui/screens/create.js`） | おまかせに渡す avoid：`[いまの入力欄の値, …名鑑（ui.players()）の全選手の名前]`。名鑑が読めない・空なら入力欄の値だけ（例外も包む） |
| `Dopa.ui.omakaseRoster(seed, count)` | 見本 `create:omakase-roster` の名鑑（`samplePlayers(seed, 2)` を写して名前を `randomName(seed×1000+i, それまでの名前)` にした `count` 人。保存しない） |
| `Dopa.ui.playShow.markSeen(events)`（`src/ui/play-show.js`） | その step（events の参照）のゾーンの知らせを見せたことにする（1つの WeakSet。年の始めの発表の画面・スピンの演出を始めたとき・`arrive`） |
| `.play[data-zone-hud="spin"]` | 上の帯の札と台の光を、スピンした年の値（`spinZoneOf`）で描いている間だけ付く。`showNext` で外れる |

**変えた口・足した口**（マージで足したか、形を変えたもの）：

| 口・目印 | 中身 |
| --- | --- |
| `Dopa.ui.playShow.arrive(root, ctx, notice)` | スピンでない step のあとにプレイ画面へ来たときのゾーンの演出（Z2。`.fxo--zone[data-zone-via="enter"]`）。**3つ目の引数は `zoneNotice` の知らせ**（M13 では zone イベント）。戻り値は演出の長さ（ミリ秒。見せなければ 0）。1つの events で1回（`seen`・`markSeen` の印）。確認用の URL・`ctx.fxFreeze` では出さない。`ctx.zoneHold`（見本）なら結果で止めて出す（印は付けない、戻り値 0）。`play.js` は `ui.screenFor(state, events) === 'regular'` のときは呼ばない |
| `Dopa.ui.playShow.seen(events)` | その step の知らせをもう見せたか。確認用の URL（`isPreview`）ではいつも false（D-134 (1)(a)） |
| `Dopa.ui.playShow.zoneLog` | ゾーンの知らせの演出を出した記録の配列 `{ status, via: 'spin' \| 'enter', held, at }`（自己テストが「ちょうど1回」を数える。M12 の `zoneBanners` に当たる）。`at` は演出を出した時刻（`Date.now()`。e2e〔T-1326〕のあとに足した。自己テスト Z2 が、押しっぱなしで大会を越えたときに演出の長さを待ったかを実際の時刻で測る。WebKit ではタイマーが遅れるため） |
| `Dopa.ui.playShow.zoneMs(o)` | `ui.playShow.zone(root, o)` と同じ `o` で、出す前に演出の長さ（ミリ秒）を求める（押しっぱなしの続きを待つ長さ） |
| `Dopa.ui.playShow.zone(root, o)` の `o.status: 'reenter'`・`o.via` | Z3 の再突入の演出（上の Z3）と、知らせの道筋（`'spin'` \| `'enter'`。`.fxo--zone[data-zone-via]`・`zoneLog`。煽りのあとに早送りで出し直す結果の文字には付けない） |
| `Dopa.ui.playShow.WORDS.reenter` | 「ドパゾーン再突入!!」 |
| `Dopa.ui.playFx.zoneTease(ev, years)` | 煽るか。**`reenter` も煽る**（継続・終了と同じ規則。3年目は煽らない） |
| `Dopa.ui.playFx.spinYears(spin, ev, state)` | スピンした年のゾーンの年数。**`spin.zoneYears` があればその値**（ない古い events は今までの求め方） |
| `.fxo--zone[data-zone-via="spin\|enter"]` | ゾーンの知らせの中央の演出の道筋。`'spin'`（大会のない年のスピンのあと）か `'enter'`（大会・進学先・ドラフトなどのあとに play に入ったとき。`arrive`） |
| `.fxo[data-show="reenter"]` | 再突入の演出（結果の見せ方は突入と同じ。煽りの間は `"tease"`） |
| `.play[data-zone-wait]` | W5 の印（煽りの間、結果の前に出来事の行などを見せない）。**マージで、`'landed'` で止めた見本の絵にも付く**（結果を出すまで出来事の行を隠す） |
| `play-fx.js` の info の `onZoneShow(消える時刻)`（内部） | M13 の `onZoneBanner(ms)`・`source` に替えた。ゾーンの演出が消える時刻を `play.js` に知らせる（押しっぱなしの待ち） |

**なくした口**（マージで、W5 の中央の演出と1つの印にまとめたため）：`ui.playFx.zoneBanner`・`zoneBanners`・`zoneBannerMs`・`zoneSeen`・`markZoneSeen`・`ZONE_SOUND`（M12）、`.zone-banner`・`.zone-banner[data-zone-banner]`・`.zone-banner[data-zone-via]`・`.zone-banner-layer`（M12 の台の上端の帯。M13 の W5 でもなくしていた。D-135）、`[data-flag="zone-spin"]` と `spinFlag`（M13 の仮のスピンした年の札。Z1 の `spinZoneOf`・`showNext` にまとめた）、札の年数なしの「ドパゾーン」（M12 のゾーン1年目の札。1年目も「ドパゾーン 1年目」）

### 改善の反映（M13、T-1303・T-1305・T-1308・T-1310・T-1312・T-1314・T-1319・T-1320・T-1316。W1〜W6。D-114〜D-126・D-139〜D-143）

企画書「画面構成・UI ＞ 改善の反映（M13。GitHub の Issue #9〜#14）」の W1〜W6。**エンジンの局面・行動・乱数は変えない**（足すのは表示の補助関数と、`zone` の end の `summary`・`career.zoneRun` だけ。D-115）。見た目の値（演出の時刻・色・言葉の一部）は UI に置く（D-124）。

- **(W1) チームメイト選択**（T-1305）：並びは `Dopa.view.sortTeammates(state.player, players)`（`sortPlayers(…, 'eval')` から替える）。一覧の上に `Dopa.view.teammateFilters()` の絞り込みのボタン（押されている区分は `aria-pressed="true"`。印 `[data-filter="<id>"]`）。絞り込みは見せる札を選ぶだけで、選んだ枠（`ui` の選択）と合計は変えない（見えなくなった選手も選んだまま）。0人なら `config.teammates.filterEmpty` の文を出す。「おすすめで選ぶ」（印 `[data-action="recommend"]`）は `Dopa.engine.recommendTeammates(state.player, players)` の `ids` を枠に入れる（いまの選択を置き換える。押したあとも外したり選び直したりできる）。名鑑が空のときはボタンを出さないか押せなくする。絞り込みの区分は画面を開くたびに「すべて」に戻す（保存しない）。名鑑が0人・1〜2人・20人（`teammates:empty`・`teammates:many` など）で崩れない
    - T-1305 の実装で決まった細部（T-1307 の QA 合格のあと PM が記入）：
        - 「おすすめで選ぶ」は `Dopa.engine.recommendTeammates(state.player, players, state.pending.max)`（枠の数 `pending.max` を渡す）。押すと今の選択を捨て、`ids` の順に枠に入れる。ヒントの文は「おすすめのN人を入れました。押すと外せます」。名鑑が0人ならボタンを出さない。下の列は左に「おすすめで選ぶ」（`button.tm__recommend`、文字は `config.teammates.recommendLabel`）、右に「N人と始める」
        - 絞り込みのボタンは `.seg.tm__filters`（`role="group"`、`aria-label="守備位置で絞り込む"`）の中の `button[data-filter="<id>"]`。判定は `Dopa.view.teammateFilterMatch(state.player, 選手, id)`。合わない札は `hidden`。0人のときは一覧を隠し、`p[data-filter-empty]`（`role="status"`、文字は `config.teammates.filterEmpty`）を出す。区分を変えたら一覧の箱を先頭へ戻す
        - 見本（12節の形。名前はこのとおり）：`teammates:filter-infield`（自分は遊撃手、8人の名鑑、外野手と二塁手を選んで「内野」で絞り込んだ形。外野手は見えないが枠と合計はそのまま）、`teammates:filter-empty`（自分は投手、捕手のいない4人の名鑑、1人を選んで「捕手」で絞り込んだ形。0人の文が出て、選んだ1人と合計は残る）、`teammates:recommend`（8人の名鑑で「おすすめで選ぶ」を押した直後。押す処理は本物と同じ）。見本だけが画面に渡す ctx の追加分：`ctx.filter`（開いたときの区分の id。本物の画面では渡さず、いつも先頭の「すべて」）、`ctx.recommend`（true なら開いた直後に「おすすめで選ぶ」を押す）
        - 自己テスト「チームメイトの並び・絞り込み・おすすめ（M13、W1）」（`src/ui/selftest-m13.js`。teammates の全見本で回る）：札の並びが `sortTeammates` と同じ、絞り込んでも枠と合計が変わらない、おすすめの `ids` が枠に入り外せる、0人の文が出る
- **(W2) 音**（T-1303。D-126）：`ui.sound.unlock()` は状態が `'running'` 以外なら操作の中で `resume()`、失敗か `'closed'` なら土台を作り直す。`visibilitychange` で戻ったら次の操作で `unlock()`。オフの設定（`dopadama.v1.sound`）は守る。音のボタン（`[data-action="sound"]`、`aria-pressed` が音のオン）は全画面に1つ：`ui.head(title, sub, opts)` が見出しの右に置き（`opts.sound === false` で外す）、見出しのない画面は個別に置く。プレイ画面ではリールとスピンのボタンに重ならない所
    - 自己テストの口 `Dopa.ui.soundButtonProblems(root)`：見えている音のボタンが1つでない、44px 未満、画面の外、ほかのボタンか見出しの文字と重なる、のどれかなら文の配列で返す。全画面・全見本で回す。音の土台の復帰は作りものの AudioContext（`'interrupted'`・`'suspended'`・`'closed'`）で確かめる
    - T-1303 の実装で決まった細部（T-1304 の QA 合格のあと PM が記入）：
        - `ui.head(title, sub, opts)` の `opts.sound`（`false` で音のボタンを外す。既定は置く）。`ui.statusBar(state, opts)` に `opts` を足し、帯の右に音のボタンを置く（`opts.sound === false` で外す。`career` のない帯でもボタンだけ置く）。タイトルとプレイ画面は画面が自分で `ui.sound.toggleButton()` を置く
        - プレイ画面：音のボタンは上の帯の1行目の右端。所属の幅を残すため、**立場の札（`roleTag`）は帯の2行目の左**（ゾーン・貧乏校の札の前、`.phud__flags` の先頭）へ移した
        - 音のボタンに `data-fx-pass="on"` を付ける（演出の途中に押しても早送りにならない。`beats.js` の `[data-fx-pass]` を通る）
        - 再開を頼む操作は `pointerdown`・`pointerup`・`touchend`・`click`・`keydown`（`isTrusted` のものだけ。スピンは押した瞬間に鳴らすので `pointerdown` を足した）。画面を離れたら（`visibilitychange` で hidden）土台を `suspend()` し、戻ったら（`visibilitychange`、または `pageshow` の `persisted`）印を立てて次の操作で `unlock()`。前の操作で頼んだ再開に 1.5秒（`fx.js` の `STUCK_MS`。演出の値なので UI に置く）答えがない、`resume()` が失敗・例外のときは土台を手放して作り直す（作り直しは1回の操作で1回まで）
        - 自己テストの口：`ui.sound.status()`（`{ state, wake }`。いまの土台の状態〔なければ null〕と戻ってきた印）、`ui.sound.gesture(e)`（作りものの操作を渡す）、`ui.sound.visibility()`（画面の出入りを渡す。`document.visibilityState` を読む）。自己テスト「音のボタンが全画面に1つ（M13）」「音のボタンを外すか重ねると気づく（M13）」「音の土台の復帰（M13）」（`src/ui/selftest-m13.js`）。復帰と「音の設定が画面をまたいで同じ」はタイトルでだけ回る
        - ~~既知の課題~~ **解決済み（T-1305。T-1307 で合格）**：`ui.sound.play` は土台が `'suspended'` のあいだも鳴らしたことにしていた（`true` を返し音を積む）ため、戻る前に積まれた音が再開でまとめて鳴る恐れがあった。下の形に直した
        - `ui.sound.play(name, opts)`（T-1305。D-129）：音を消している・土台がない・知らない名前のほか、土台が `'running'` でない（`'suspended'`・iOS の `'interrupted'`・`'closed'`）ときも鳴らさず、音を積まずに `false` を返す（`state` のない古い土台は動いている扱い）。**例外は1つだけ**：操作の中で `unlock()` が止まった土台に `resume()` を頼んでから `RESUME_PLAY_MS`（300ms。`fx.js` の定数。演出の値なので UI に置く）未満で、同じ土台で、`'closed'` でなければ、音を組んで `true` を返す（再開で鳴る。戻った最初のタップの音を鳴らすため）。画面を離れたとき（`visibilitychange` で hidden）と土台を手放したとき（`drop`）はこの例外を消す（離れているあいだと作り直しのあとは組まない）。自己テスト用に `ui.sound.RESUME_PLAY_MS` で長さを読める。自己テスト「音の土台の復帰（M13）」に、`'suspended'` のあいだは `false` で何も積まない・再開のあとは鳴る・例外の時間の内と外・`'closed'` には組まない・離れているあいだは組まない、を足した
- **(W3) 1画面に収める**（T-1308。D-125）：対象の画面の根（`section.screen`）に `data-one-screen` を付ける（結果カード・進学先・選手作成の抽選の結果・名鑑の詳しい表示）。見える高さが 553px 以上なら、スクロールの箱（`.scroll`）と画面の根の `scrollHeight` が `clientHeight` + 1 以下。553px 未満ではスクロールの箱で見せ、重なったり切れたりしない。先に並べ方で高さを減らす（結果カードは上の帯とカードの中の「〇位指名で入団」を1か所に、経歴は1段階1行）。それでも足りない低い画面だけ `@media (max-height: …)` で余白と字を詰める
    - 自己テストの口 `Dopa.ui.oneScreenProblems(root)`：`data-one-screen` の画面で上の決まりと下限（押すものの高さ 44px 以上、見えている文字すべて 11px 以上、`data-note` の付いていない本文 14px 以上）を調べ、問題を文の配列で返す。対象でない画面では空。全画面・全見本で回す（自己テスト「1画面に収める（M13）」）
    - `tools/shot.mjs`：対象の画面（`result`・`school`・`create`・`roster`）の追加サイズ（`EXTRA_SIZES`）に 375x553・390x664 を足す。ゲートは `node tools/shot.mjs result school create roster --sizes 375x553,390x664`（D-119）
    - **結果カードの例外（D-130。PO の決定、案 (a)。D-125 (2) を結果カードについて上書き）**：結果カードは全部が1画面に収まることを高さ 844px 以上で確かめる。844px 未満ではカードの中（スクロールの箱）のスクロールを認めるが、見出し（`.head`）・結果の段（`.rcard__outcome`）・下のボタンの列（`.foot`）はどの高さでもスクロールなしで見える。情報を畳まず、字を下限より小さくしない。ほかの対象は 553px のまま
    - T-1308 の実装で決まった細部（T-1309 の QA 合格のあと PM が記入）：
        - `data-one-screen` の付く画面の根：`result`（入団・引退の両方）、`school` の進学先（`data-step="offers"`）とまとめ（`data-step="summary"`）、`create` の抽選の結果、`roster:detail`（`data-step="detail"`）
        - 自己テストの値 `ui.ONE_SCREEN = { minHeight: 553, minHeightBy: { result: 844 }, mustSee: { result: ['.head', '.rcard__outcome', '.foot'] }, bodyMin: 14, noteMin: 11 }`（見た目の決まりなので UI の `src/ui/selftest-m13.js` に置く）。`ui.oneScreenMinHeight()` は `#app[data-screen]` の画面の下限（`minHeightBy` になければ `minHeight`）を返す。`Dopa.ui.oneScreenProblems(root)` は、見える高さがその下限以上なら画面の根と中のスクロールの箱（`overflow-y` が auto・scroll の要素）のあふれを、どの高さでも `mustSee` の要素がスクロールなしで見えること・箱の外の要素が `#app` から切れないこと（`ui.fitProblems`）・押すもの 44px 以上・文字 11px 以上・`[data-note]` の外の文字 14px 以上を調べる
        - 自己テスト「1画面に収める（M13）」（全画面・全見本。対象でない画面は空）と「1画面に収める：壊すと気づく（M13）」（`result` で回る。壊す検査5つ：カードを高くする〔高さが下限以上のときだけ〕・結果の段を押し下げる・本文 `.career__school` を 12px・注 `.career__reg`／`.career__type` を 10px・下の列のボタンを 30px。どれも不合格になり、戻したら問題が残らないことを確かめる）
        - 詰める段：`@media (max-height: 900px)` から、対象の画面の余白・`--gap`・ボタンの上下の余白・カードの内側を詰める（ボタンの高さは `--tap-min` の 44px のまま）。同じ段で、2か所で同じことを言っていた注2つ（退団の結果の段の `.rcard__route` と `.result__note`）を隠す。注を 11px にするのは幅 360px 未満（`@media (max-width: 359px)`）だけで、ほかは 12px 以上（U6・D-090 と合わせる）
        - 結果カード：上の帯 `.rbonus` を外し、カードの中の結果の段にまとめた（`.rcard__outcome.rbonus`。`role="status"`・`data-rank` もここに移した）。経歴は1段階1行。同じ段階で2回目からのドラフトは会議の名前を省く。チームメイトの顔の絵を外した
        - 見出し：`ui.head` が見出しと副題の文字数を CSS 変数 `--head-len`・`--sub-len` で渡し、入れ物の幅（`100cqi`）÷ 文字数まで字を縮めて1行に入れる（見出し 14px・副題 11px が下限。それでも入らなければ折れる。D-102 (b)）
        - `tools/shot.mjs` の `EXTRA_SIZES`：`result`・`school`・`create`・`roster` に 375x553・390x664（`play` の 360x560 は前から）
        - `data-note`（小さな注）にした要素：見出しの副題 `.head__sub`、能力の km/h `.stat__kmh` と伸び `.stat__gain`、まとめの `.sum__reveal-label`・`.sum__badge`・`.sum__none`・`.sum__stats-label`、保存の知らせ `.save-note`、進学先の `.scard__growth`・`.scard__chance-label`・`.scard__chance-sub`・`.scard__note`・`.scard__name`・`.scard__stars`・`.school__lead`、結果カードの `.career__stage`・`.career__type`・`.career__res`・`.career__drafts`・`.rcard__section`・`.mate__inh`・`.rcard__route`・`.rcard__marks`・`.rcard__tags`・`.rbonus__sub`・`.rrelease__sub`・`.result__note`・`p.warn`、抽選の結果の `.reveal__genius-sub`・`.reveal__meta`。T-1309 の QA の判定：`.scard__stars` は注でよい（主の情報の確率は本文側）。**`p.warn` は消す操作を促す文なので本文（14px）に戻す（T-1310。D-131）**。新しく小さくしたのは幅 360px 未満の 11px と副題の 12px だけで、ほかは M11 と同じか大きくなった
        - 境のあふれ（D-131）：320x844 の結果カードの長い見本の 32px は受け入れる。360x553 の `roster:detail` の 5px と 320x553 の `school:warn` の 10px は T-1310 で直す
- **(W4) 共有**（T-1310。D-120・D-123）：新しい部品 `src/ui/share.js`（`ui.share`）。タイトルと結果カードに「共有」のボタン（印 `[data-action="share"]`）。文は `Dopa.view.shareText('title' | 'result', state)`、URL は `location.protocol` が `'http:'`・`'https:'` のときだけ `location.origin + location.pathname`。結果は1080×1920の画像（`ui.share.drawCard(state, canvas)` のような描く関数。名前・ポジション・評価ランク・総合・結果・能力・特殊能力・経歴の要約・称号と記録の印・モードの印）を結果の画面を開いたときに作っておき、押したらその場で `navigator.share`（`canShare({ files })` が true のときだけ画像を添える）。共有シートがないときは「文をコピー」（`navigator.clipboard.writeText`）と「画像を保存」（`<a download>`）。`AbortError` は何も出さない。コピーもできない環境ではタイトルの共有ボタンを出さない。成果物に `http://`・`https://` の文字を入れない
    - 見本：`title:share`（共有のボタン）、`result:share-image` など画像の見本（画像を画面に出して撮れる形。名前は下の「T-1310 の実装で決まった細部」）
    - 自己テスト：作りものの `navigator.share`・`canShare`・`clipboard`・Canvas で、渡した文・URL・画像の大きさ（1080×1920）を調べる。すべての終わり方・長い名前・いちばん長い経歴・特殊能力5つで、画像の文字が枠からはみ出さない（描いた文字の幅を `measureText` で測って枠と比べる）
    - T-1310 の実装で決まった細部（T-1311 の QA 合格のあと PM が記入。D-132・D-133）：
        - 部品の口（`ui.share`。`src/ui/share.js`、`src/styles/share.css`）：`button(kind, getState)`（`kind` は `'title'`・`'result'`。`button.share-btn[data-action="share"][data-share="<kind>"][data-fx-pass="on"]`、`aria-label="共有"`。`available(kind)` が false なら null を返しボタンを出さない）、`press(kind, state)`（押した同じ処理の中で `navigator.share` を呼ぶ。戻り値 `{ mode: 'share' | 'copy' | 'error', data, done }`。`data` は share に渡したもの、`done` は後始末〔失敗のときのコピーなど〕が済むと解決する Promise）、`prepare(state)`（結果の画面を開いたときに 1080×1920 の canvas に描き、`toBlob` で PNG と `File`〔`dopadama.png`〕を作り始める。戻り値の `done` は PNG ができたら解決する）、`prepared(state?)`（いま用意してある画像。state を渡したらその state のものだけ）、`drawCard(state, canvas, opts?)`（描く。戻り値は記録 `{ width, height, texts, boxes, omitted }`。`opts.noFit` で縮めも省きもしない〔自己テスト用〕）、`drawProblems(log)`（記録から、文字が枠・画像の外へはみ出す・区切りが札の下にはみ出すものの文の配列）、`pageUrl(loc?)`（`http:`・`https:` のときだけ `origin + pathname`。ほかは null）、`text(kind, state)`（`Dopa.view.shareText`。タイトルは state を渡さない）、`copy(text)`（`navigator.clipboard.writeText`、だめなら隠した textarea と `execCommand('copy')`。Promise<boolean>）、`canAttach(nav, file)`（`canShare({ files })` が true のときだけ true）、`isAbort(err)`、`available(kind)`（共有シートがある・コピーできる・結果は画像を保存できる、のどれか）、`canCopy()`、`canSave()`、`toast(text)`（`p.share-toast[data-share-toast][role="status"]`、2.2秒で消える）、`openPanel(copied, slot)`・`closePanel()`（保存の窓 `.share-panel[data-share-panel]`）、`preview(slot)`（見本用に画像を画面いっぱいに出す `.share-preview[data-share-preview]`）、`setEnv({ nav, loc, exec })`・`getEnv()`（作りものの navigator・location・execCommand に差し替える。自己テストと見本だけ）、`holdToast`（true なら知らせを消さない。見本用）、`release()`（blob の URL を返す）、定数 `WIDTH`（1080）・`HEIGHT`（1920）・`FILE_NAME`（`'dopadama.png'`）
        - 共有に渡すもの：`{ text, url?, files? }`。`text` は `shareText` そのまま、`url` は `pageUrl()` が null でないときだけ、`files` は `canAttach` が true のときだけ PNG を1つ。**`title` は入れない**（共有先で文が二重に出るのを避ける）。`AbortError` は何もしない（知らせもコピーも出さない）。ほかの失敗（例外・拒否）はコピーに切り替える
        - 共有シートがないとき：**写す文は「文＋改行＋URL」**（URL がなければ文だけ）。タイトルは「コピーしました」（失敗なら「コピーできませんでした」）の知らせ。結果は保存の窓（「共有の文をコピーしました」〔`data-copied`〕、画像の見本、**画像の保存〔`a[download="dopadama.png"][data-action="share-save"]`〕はこの窓の中だけ**、「閉じる」`[data-action="share-close"]`）。画面にふだんから「画像を保存」のボタンは置かない
        - 画像に入れたもの：上にゲームの名前「ドパ球」・「育成スロット野球」・モードの印、札の中に評価ランク・名前・ポジション・総合、結果（〇位指名で入団・引退の理由）、記録の更新と称号の印、経歴の要約（1段階1行：段・学校・種類・ドラフト〔同じ段の2回目からは「N回目」〕か最高成績・レギュラー）、能力（値とランク）、特殊能力（入らない分は「ほかN」）、下にハッシュタグとタイトルの文。**入れなかったもの**：チームメイト、入団時の伸び（D-132 (3)）、日時・端末の情報・URL・`?seed=`。色は CSS の変数から読み、字はシステムフォント。入らない文字は縮めて、それでも入らなければ「…」で省く
        - 共有ボタンの置き場所（D-123 (5)）：タイトルは右上の音のボタンの左（同じ並び）。結果カードは見出しの右（音のボタンの左）。結果は `ui.head(title, sub, { extra: ボタン })` で置く
        - UI の部品の追加：`ui.head(title, sub, opts)` の `opts.extra`（見出しの文字のあと、音のボタンの左に置く要素）。結果カードの描く形を外へ出した `ui.resultView(state)`（入団は `state.result`、引退は引退の形。結果の局面でなければ null）と、経歴のドラフトの言い方 `ui.careerDraftText(d, repeat)`（共有の画像も結果カードと同じ言い方で書く）
        - 見本（12節の形。名前はこのとおり）：`title:share`（作りもののクリップボードで共有シートのない環境、押して「コピーしました」が残る形）、`result:share-image`（称号の出た入団の画像を画面いっぱいに出す。見つからなければ入団）、`result:share-image-long`（8文字の名前・大卒社会人の5段階の経歴の画像）、`result:share-image-retired`（称号の出た引退の画像。見つからなければ引退）、`result:share-copy`（共有シートのない環境で押した形。保存の窓が出る）。見本だけが画面に渡す ctx の追加分：`ctx.sharePreview`・`ctx.sharePress`
        - 自己テスト（`src/ui/selftest-share.js`。検査用の1枚だけ）：「共有：タイトル（M13、W4）」「共有：壊すと気づく（M13、W4）」「共有：結果カード（M13、W4）」「共有：結果を壊すと気づく（M13、W4）」「共有のボタンの置き場所（M13、W4）」。口 `ui.shareCallProblems(rec, expect)`（share の呼ばれ方・text・url・files の問題）。**既知の抜け**：`title` を付けても不合格にならない（T-1311 の QA の申し送り3。T-1312 のついでに dev-ui が足す）
        - D-131 の直し：`roster:detail` の 360x553（高さ 620px 以下でカードの段の間を詰める）、`school:warn` の 320x553（高さ 620px 以下かつ幅 360px 未満で一覧と知らせを詰める）、結果カードの `p.warn` は `data-note` を外し本文 14px。範囲外の2つも直した：5段階の経歴の結果カード 390x844 の 2px（段の上下の余白 3px → 2px）、モード選択 320x553 の 1px と見出しの副題への重なり（高さ 600px 以下で札と注を詰める）
        - 本番の1枚は 611,990 バイト（回7のあとから +30,434。M13 の予算 650,000 バイトまで残り 38,010 バイト。D-132 (1)）
- **(W5) 当たりとドパゾーンの演出**（T-1312。D-122・D-124）：期待度の色（溜めの間のリールの光。特大→赤、超特大→金、ドパ級→虹まで。青から1段ずつ上げる。溜めの長さは変えない）、超特大の文字の打ち込みと伸びの数え上げ、ドパ級の暗転と虹、1回のスピンで超特大以上が2つ以上なら「2連」「3連」、ゾーンの突入（暗転→中央に「ドパゾーン突入!!」→放射状の光）・ゾーン中の濃い色と台の枠の光の帯・継続（短い煽り→「ドパ継続!!」と「2連目」「3連目」。1年目紫・2年目赤・3年目金）・終了（「ドパゾーン終了」と `zone` の end の `summary` の3つの値。`summary` が null なら値なしで出す）。長さは突入2.5秒・継続1.5秒・ドパ級2秒まで。ふつうの年の時刻表は M11 と同じ。長押しの早送りで飛ばせる。点滅は1秒に3回まで。動きを減らす設定では光・揺れ・暗転を弱める。印（目印の属性）は dev-ui が決めて報告し、PM がここに書く
    - 自己テスト：役ごとの最後の色の対応（全モード同じ）、演出の長さの上限、ふつうの年の時刻表が M11 と同じ、くり返す光の周期が 333ms 以上、動きを減らす設定、`summary` の3つの値がイベントと同じに出る
    - T-1312 の実装で決まった細部（T-1313 の QA 合格のあと PM が記入。D-134〜D-137）：
        - 新しい部品 `ui.playShow`（`src/ui/play-show.js`、`src/styles/show.css`）：`COLORS`（期待度の色の並び `['blue','green','red','gold','rainbow']`）、`FINAL_BY_LEVEL`（溜めの段階ごとの最後の色 `[null,'red','gold','rainbow']`。特大 1・超特大 2・ドパ級 3）、`MS`（演出の時刻。`normal`・`reduce`〔動きを減らす設定〕・`quick`〔早送りのあと〕）、`WORDS`（画面の言葉。「ドパゾーン突入!!」「ドパ継続…？」「ドパ継続!!」「N連目」「ドパゾーン終了」「N連」など）、`stamp(machine, o)`（超特大の文字の打ち込みと伸びの数え上げ）、`dopa(root, o)`（ドパ級の暗転と虹と大きな文字）、`zone(root, o)`（突入・煽り・継続・終了。`o.onReveal` は結果を出す瞬間に必ず1回呼ぶ）、`endAll()`（止めていない演出をすぐ終わらせ、終わらせたものがあれば true）、`showing()`、`clearAll()`、`arrive(root, ctx, ev)`（スピンでない step のあとに来たときのゾーンの演出。1つの step で1回。**マージで3つ目の引数を `ui.playFx.zoneNotice` の知らせに変えた**。上の M12 の節の「変えた口」）、`markSeen(events)`（マージで `seen(events)`・`zoneLog`・`zoneMs(o)`・`WORDS.reenter` を足した。上の M12 の節）、`clock`（時計の口。自己テストが差し替える）、`isPreview(params)`（確認用の URL か。`?screen=`・`?preset=`・`?selftest`・`?sim` なら true、URL なし・`?seed=` だけ・`?name=` なら false。D-134 (1)(a)）
        - `ui.playFx` に足したもの：`expectColors(id, mode)`（役 id の期待度の色の列。**`mode` を受け取る形**〔W6 の超接待の大の青のため〕）、`colorAt(x, t, mode)`、`landingShow(id)`（止まったときの見せ場の種類）、`spinYears(spin, ev, state)`（スピンした年のゾーンの年数。マージで `spin.zoneYears` があればその値）、`zoneTease(ev, years)`（煽るか。3年目は煽らない。マージで `reenter` も煽る）、`zoneOpts(ev, spinYears)`（`ui.playShow.zone` に渡す形）
        - 見本の止める時刻（`info.freeze`）の名前：`'color-k'`（色 k の途中）、`'stamp'`・`'dopa'`・`'chain'`（止まった直後の見せ場）、`'zone-tease'`（煽りの途中）。今までの `'flash'`・`'zone'` などはそのまま
        - 値の変化：`ui.playFx.ZONE_BANNER_MS` は帯の長さから**演出の長さ**に変わった（normal `{ enter: 2400, continue: 1480, end: 2880 }`、reduce `{ enter: 1100, continue: 900, end: 1200 }`。継続・終了は煽り込み。マージで `reenter`〔normal 2880・reduce 1200〕を足した）。上限は突入 2.5 秒・継続 1.5 秒・ドパ級 2 秒・**終了 3.0 秒**（D-134 (2)）。`ui.playFx.skip()` は見せ場も消して true を返す。`ui.fx.clear` も見せ場を消す。`ui.playHud.zoneFlag(years)` を足した（上の帯のゾーンの札「ドパゾーン N年目」を作る。マージのあとは Z1 の札〔スピンした年も次の年も〕をこれで作る）
        - 目印：`.reel[data-fx-color]`・`.play[data-fx-color]`（期待度の色。`.play[data-fx-color]` は台の縁取りの変数 `--fx-ring` も決める。ゾーンでない年も溜めの間は台を縁取る〔マージのあとの e2e の直し。13節 M12 の「期待度の色の台の縁取り」〕）、`.play[data-zone-tone]`（回っている間と煽りの間の、スピンした年の年数の見た目）、`.play[data-zone-wait]`（煽りの間。結果の前に出来事の行などを見せない）、`.flag--zone[data-years]`、`[data-flag="zone-spin"]`（スピンした年の札。**マージでなくした**：Z1 の `.play[data-zone-hud="spin"]` と `[data-flag="zone"]` にまとめた）、`.fxo[data-show="stamp|dopa|enter|reenter|tease|continue|end"][data-step][data-tone][data-soft][data-quick][data-held]`（見せ場の層。`data-soft` は動きを減らす設定、`data-quick` は早送りのあと、`data-held` は見本で止めた形）、`.fxo__chain`（「N連」）、`.fxo__lamp[data-on]`（煽りのランプ）、`[data-sum]`（終了の成果の値）
        - なくしたもの：`.zone-banner`・`.zone-banner-layer`（台の上端の帯。W5 の中央の演出に替えた。D-135）
        - **マージでの寄せ方（D-145、T-1321）**：main の M12（上の「ゲームの仕組みの再点検（M12）」）は帯 `.zone-banner` を残したまま Z1〜Z3 を入れていた。マージでは W5 の中央の演出を正とし、Z1〜Z3 をこの演出の上で守る形にした（帯は戻さない）。Z1 は main の `spinZoneOf`・`showNext`・`.play[data-zone-hud="spin"]` で、W5 の結果を出す瞬間（`revealZone`）に次の年へ切り替える。Z2 は `zoneNotice` の知らせを `playShow.zone`（スピンのあと）と `playShow.arrive`（スピンでない step のあと）で1回だけ出す（`seen`・`markSeen`）。Z3 は `status: 'reenter'` の「ドパゾーン再突入!!」。残した口・変えた口・なくした口の一覧は上の M12 の節
        - 見本（12節の形。名前はこのとおり）：`play:fx-color-blue`・`fx-color-green`・`fx-color-red`・`fx-color-gold`・`fx-color-rainbow`（ドパ級のリールを溜めている途中で、その色の時刻）、`play:fx-stamp`（超特大の打ち込み）、`play:fx-dopa`（ドパ級）、`play:fx-chain`（「2連」）、`play:fx-zone-continue`（「ドパ継続!!」2連目）、`play:fx-zone-continue-3`（3連目）、`play:fx-zone-tease`（煽りの途中。ランプが2つ灯った形）。見た目が変わったもの：`play:fx-zone-enter`・`play:fx-zone-end`・`play:zone-reel`
        - 自己テストのファイル：`fx.js`・`hold.js`・`play-fx.js`・`screens/play.js` の末尾の自己テストを `src/ui/selftest-fx.js`・`selftest-hold.js`・`selftest-playfx.js`・`selftest-play.js` へ移した。W5 の自己テストは `src/ui/selftest-w5.js`（「W5：長さの上限・点滅の周期…」「W5：煽り」など）。本番の1枚で登録口を呼ぶのは `testapi.js` の定義と `screens/sim.js` だけ（D-137）
- **(W6) 超接待だけの上乗せ**（T-1314。D-124）：`state.mode === 'veryEasy'` のときだけ、超特大でもドパ級に近い豪華さ、特大に「特大！」の文字、大にも期待度の色（青まで。時間を足さない）、突入は画面いっぱいの演出と紙吹雪、継続の祝い方をいちばん大きく、ほめる文字（「ナイスドパ！」「接待中！」など）。通常と接待は W5 のまま（同じ見た目）。長さは W5 の上限を超えない
    - 自己テスト：同じ役・同じゾーンの見本で、超接待だけ上乗せの印が出て、通常と接待は同じ印になる。長さの上限
    - T-1314 の実装で決まった細部（T-1315 の QA 合格〔1点差し戻し → 直して再検証で合格〕のあと PM が記入。D-138）：
        - 上乗せするかは**エンジンの `state.mode`** で決める。`ui.playShow.vx(mode)`（`ui.playShow.VX_MODE` = `'veryEasy'` だけ true）。部品には `o.vx` で渡し、`o.vx` がないときは W5 と一字一句同じ形を作る（通常と接待は W5 のまま）
        - `ui.playShow` に足したもの：`VX_MODE`、`PRAISE`（ほめる文字。特大「接待中！」、超特大「ナイスドパ！」、ドパ級「ドパドパ！」、突入「接待中！」、継続「ナイスドパ！」、終了「ナイスゾーン！」）、`CONFETTI`（見せ場ごとの紙吹雪の数。0 は出さない。超特大は台の中、突入・継続・ドパ級は画面いっぱい）、`MS.*.big`（「特大！」の打ち込みの長さ。normal 650ms・reduce 500ms・quick 0。超特大の打ち込みより短い）、`stamp(machine, { big: true, ... })`（「特大！」の打ち込み）。煽り（tease）は超接待でも継続と終了で同じ形で、ほめる文字も紙吹雪も付けない（結果を先に見せない）
        - `ui.playFx` に足したもの：`expectColors(id, mode)` は**超接待だけ大→青**（ほかの役の色は全モード同じ）。`VX_GLOW_MS`（normal 140ms・reduce 40ms。大の青が灯る止まる前の時間）。時刻表 `timeline(outcomes, motion, gameMode)` の**3つ目の引数にゲームのモード**（`state.mode`。2つ目は動きの設定）を取り、超接待の大のリールにだけ `glowFrom`（止まる時刻 − `VX_GLOW_MS`）を付ける（止まる時刻・溜めはモードで変えない）。`vxShow(id, mode)`（止まった瞬間の超接待だけの見せ場。特大の `'big'`、ほかは null）。`showsOver(kind)`（ほかの見せ場が出ている間にも出してよいか。`'big'` は false：**超特大・ドパ級の見せ場の間は「特大！」を出さない。同時に出る見せ場は1つ**。消えかけの短い間を除く）
        - 音：`cheer`（超接待の見せ場の祝いの音。音量 0.07 以下）。大の青には W5 の色の上昇音 `colorUp` を使う。振動の回数は W5 と同じ
        - 目印：`.play[data-vx]`、`.fxo[data-vx]`、`.fxo[data-show="big"]`（「特大！」）、`.fxo__praise[data-praise]`（ほめる文字）、`.fxo__confetti`（紙吹雪。動きを減らす設定・早送りのあとは作らない）、`.fxo__burst`（放射状の光・光の輪）、`.reel[data-vx-land="blue"]`（超接待の大が止まる直前の青）。動きを減らす設定では紙吹雪・光の輪・虹の縁・放射状の光を出さない。W6 の CSS にくり返す光はない（keyframes はどれも1回）
        - 見本（12節の形。名前はこのとおり）：`play:fx-vx-stamp`（超接待の超特大）、`play:fx-vx-dopa`（ドパ級）、`play:fx-vx-large`（特大の「特大！」）、`play:fx-vx-blue`（大が止まる直前の青）、`play:fx-vx-zone-enter`・`fx-vx-zone-continue`・`fx-vx-zone-end`（ゾーンの突入・継続・終了）、`play:fx-vx-zone`（ゾーン中の背景。2年目以上が続いている）
        - 自己テスト（`src/ui/selftest-w6.js`。検査用の1枚だけ。口は `ui.w6`）：「W6：超接待だけ上乗せ（通常と接待は W5 のまま）」「W6：長さ・点滅・動きを減らす設定・振動」「W6：同時に出る見せ場は1つ」「W6：壊すと気づく」の**4件**。壊すと気づくのは**9つ**（接待にも上乗せ・接待の画面に上乗せの印・超接待の突入 3000ms・長い「特大！」・超接待の大が緑・動きを減らす設定の紙吹雪・速い点滅・超接待の振動・重なる「特大！」）。`selftest-playfx.js` の「回っているリールの色が役で違う」は超接待の大の青だけを比べから外す
        - QA の独立の確認：`tests/flow/eval/w6-modes.eval.js`・`w6-live.eval.js`・`w6-spoiler.eval.js`・`w6-timeline.eval.js`・`w6-overlap.eval.js`、`tests/static/w6-vx.test.js`
        - 本番の1枚は 617,590 バイト（回11のあとから +12,896。M13 の予算 650,000 バイトまで残り 32,410 バイト）
- **(T-1319) 大会の画面の最後の形の収まり**（D-139。W3 の趣旨。前からあった不具合の直し）：大会の結果の最後の形（`fx=end beat=result`）で、道のり・結果（トロフィー・ベンチ入りや本番に弱いの札・一言）・能力の一覧が全部そろうと、低い画面で中身が下のボタンに重なり、高さ 560px 級では枠からはみ出していた。**エンジンと画面の局面は変えない**（`src/ui/screens/tournament.js` の印と見本、`src/styles/stages.css` だけ）
    - 本体の印：大会の画面の本体 `div.body.tour__body` に **`data-fit-body`** を付ける。`Dopa.ui.fitProblems(root)` は、見えている `[data-fit-body]` の箱の子が箱の下端（＋許す誤差）を越えたら「（要素）が本体の下へ Npx はみ出す（下のボタンに重なる）」を返す（`#app` の枠の中に収まっていても、下のボタンとの重なりはこれで分かる）。`data-fit-body` はほかの画面でも同じ意味で付けてよい
    - 詰め方（字は本文 14px・注 12px のまま。何も畳まない）：全国優勝の画面（`.tour[data-champion="1"]`）は高さ 760px 以下で道のり・段の間・能力の一覧の行の間・札と一言の上の余白・結果の箱の余白を詰める（幅 320px の一言は `text-wrap: balance`）。大会の結果の画面（`.tour[data-done]`）は高さ 620px 以下で同じく詰める。高さ 620px 以下（幅 360px 未満は 700px 以下）では、いちばん上の段のトロフィー（48px）を大会名と段の名前の左に並べ、見出し「全国優勝！」を `clamp(30px, 9.4vw, 38px)`（長い名前〔`.tres--long`。「前後期完全優勝！」など〕は `clamp(22px, 7vw, 30px)`）にする
    - 見本（12節の形。名前はこのとおり）：**`tournament:champion-bench`**（トーナメントで、ベンチ入りで出ていちばん上の段〔全国優勝〕。伸びのある年）、**`tournament:league-champion-bench`**（リーグ戦で、ベンチ入りでいちばん上の段）。どちらも大会の画面でいちばん背の高い最後の形を必ず作る
    - 自己テスト「大会の画面：中身がボタンに重なると気づく（T-1319）」（`src/ui/selftest-m13.js`。大会の結果の画面の見本で回る）：本体の高さを中身より 20px 低くすると `fitProblems` が「下のボタンに重なる」を返し、戻すと空になる
    - QA の独立の確認：`tests/flow/eval/tournament-fit.eval.js`（エンジンで seed 5001〜5120 × 4通りを進めて大会の結果を全部描き、窓・本体・`fitProblems` の3つで測る。5サイズで計 16,040 画面、不合格0）
- **(T-1320) e2e で見つかったゲーム側の不具合3つ**（D-140。T-1316 の e2e で見つかった）：
    - **時計の番号**：`src/ui/play-fx.js` の演出の時計は、`requestAnimationFrame` の番号を `frame`（止めるのは `cancelAnimationFrame` だけ）、rAF のない環境の `setTimeout` の番号を `timer`（止めるのは `clearTimeout` だけ）に分けて持つ。**rAF の番号を `clearTimeout`・`clearInterval` に渡さない、rAF でない番号を `cancelAnimationFrame` に渡さない**（2つの番号は別々に 1, 2, 3… と振られるので、取り違えると長押しの判定・自動で進むタイマーなど関係のない時計が消える）。これは UI の全部の決まりとする
    - **見張り** `src/ui/selftest-clock.js`（検査用の1枚だけ。`order.json` で `selftest.js` の次）：`?selftest` のときだけ、rAF の返す番号を 1,000,000,000 ずらして渡し、`clearTimeout`・`clearInterval` に rAF の番号が来た／`cancelAnimationFrame` に rAF でない番号が来た、を呼び出し元つきで記録する（取り違えのない呼び方の動きは変わらない）。口 **`Dopa.ui.clockWatch`** `{ watching(), misuses() }`（見張っているか、記録の写し）。項目「時計の番号を取り違えない（rAF の番号を clearTimeout に渡さない）」は `last` 付きで、ほかの項目がすべて走ったあとに調べる。本番の1枚には入らない（`clockWatch` は 0件）。静的な確かめは `tests/build/clock-ids.test.js`（2本：timer に rAF と setTimeout の番号の両方を入れない、rAF の番号を clearTimeout に渡さない）
    - **リールの文字の色**：成績（`.reel__face` とその中）と伸びの数字（`.reel__gain > .reel__num`）の色はリール本体から受け継がず **`var(--oc-ink)` で直接決め**、その要素の `transition-property` だけ `none` にする（`src/styles/fx.css`）。動きを減らす設定の transition（1ms）で文字の色だけが1コマ遅れ、紺の字が超特大の紫の台に載るのを防ぐ。リール本体（`.reel`）と、枠や角の丸みのある部品（能力名の札・半減と上限の札・才の印）の transition は変えない（`.reel, .reel *` に広げると角の丸みが揺れる）。自己テスト「リールの成績・伸びの文字の色は台の色と同じコマで替わる（T-1320）」（`src/ui/selftest-playfx.js`。動きを減らす設定のときだけ比べる）
    - **低いプレイ画面**：高さ 560px 未満（`src/styles/play.css` の既存の低い画面の範囲）で、プレイ画面の上下の余白を 6px、`.play`・`.play__board` の間を 4px、リールの左右の余白を 2px、絵柄を 18px、スピンのボタンを `--tap-min`（44px）まで詰め、浮いた分をリールの高さに回す。字の大きさは変えない。高さ 560px 以上は「1画面に収める」、それ未満は切れを減らす（320x553 の `play:velocity-miss` の約 6px は受け入れ。D-143）
- **自己テストの順番**（T-1320）：`Dopa.ui.selfTests` の項目に `last: true` があれば、`Dopa.ui.runSelfTest` はほかの項目がすべて走ったあとに回す（`registerSelfTest` には `last` を渡す口がないので、`selftest-clock.js` は `ui.selfTests` に直接足す）。結果の JSON の形は変えない
- **(T-1316) e2e**（D-105・D-106・D-141・D-142。持ち場は e2e）：
    - 対象は **4環境**：`chromium-390x844`・`chromium-360x640`・**`chromium-375x553`**（iPhone SE の Safari のバーあり。M13 で足した）・`webkit-390x844`（`e2e.config.mjs`）。画面と見本の一覧 `tests/e2e/targets.json` は 192件、基準画像（`tests/e2e/screens.e2e.mjs-snapshots/` の `-linux.png`）は 833枚でリポジトリに入れる。1環境 195件（自己テストつきの撮影と、下ごしらえの確かめ）
    - 開く1枚は自己テスト入りの `index.test.html`（`tests/e2e/support.mjs` の `path`。D-108 のあと本番の1枚を開いていたのを直した）。`npm run e2e`（`tools/e2e.mjs`）は、ビルドした2枚を `.e2e/app/` に写し、写しの `index.test.html` を環境変数 **`DOPA_E2E_APP`** で開かせ、開いた1枚の sha256 を出す（回している途中でほかのエージェントがビルドし直しても撮る1枚が変わらない）。`DOPA_E2E_APP` を先に付けると、その1枚（プロジェクトのフォルダの中）をそのまま開く。`e2e.config.mjs` は `DOPA_E2E_APP` がなければ `dist/index.test.html` を開く
    - ブラウザの置き場は、使うブラウザが全部そろっている最初の場所：環境の `PLAYWRIGHT_BROWSERS_PATH` → `/opt/ms-playwright` → `/opt/pw-browsers` → Playwright の既定。なければ取得せずに止まる（D-142）
    - WebKit は file:// のページの例外の中身を「Script error.」に隠す。`guard` は記録して合否を変えず、中身は trace.md の App log で見る
- **M13 の終わりの値**（T-1317 の QA の実測。D-140〜D-143）：本番の `dist/index.html` 619,972 バイト（sha256 62319533…。M13 の予算 650,000 バイト〔D-132〕の内、上限 700KB）、検査用の `dist/index.test.html` 958,569 バイト（sha256 68fa626f…）。`node --test tests/` 814本、`tools/check.mjs` 全19項目、`tools/sim.mjs` の出力は M13 の起点（D-115）と同じ、`shot.mjs` の4サイズ 768枚と低い高さ 568枚、e2e 4環境 × 2回 各 195件、すべて合格

### 保存（`localStorage`、T-302・T-303）

`localStorage` の読み書きは `src/ui/storage.js` だけが行い、すべて try/catch で包む。中身の形は `Dopa.save`（11節）に任せ、UI は「どこに書くか」と「書けたか」だけを持つ。

**localStorage を使う条件**：URL のクエリに `screen`・`preset`・`selftest`・`sim`・`seed` が1つもない（ふつうに開いた）ときだけ（`seed` は値なし・数字でない値も含む。確認用の URL なので保存しない。D-043、T-406）。`Dopa.ui.start()` がこれを `Dopa.ui.usesBrowserStorage(location.search)` で判定し、使うときは `openBrowserStore()`（`config.save.storageKey` を読む。仮の状態は読み込まない）、使わないときは `closeStore()`（見本・自己テスト・検証。localStorage を読みも書きもしない）を呼ぶ。`?seed` だけで開いた（`isSeedOnly`）ときは `closeStore('seed')`。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.usesBrowserStorage(search)` | 上の条件を満たせば true |
| `Dopa.ui.isSeedOnly(search)` | クエリに `seed` があり、ほかの保存しない印（`screen`・`preset`・`selftest`・`sim`）がない（確認用の `?seed=N` だけで開いた）なら true（T-406） |
| `Dopa.ui.browserStorage()` | ブラウザの `localStorage`（プロパティを読むだけで例外を投げる環境もあるので包む）。使えなければ null |
| `Dopa.ui.openStore(storage, key)` | `storage`（`getItem`・`setItem` を持つもの。null なら使えない）の `key` を読み、`Dopa.save.parse` の結果を `ui.store` にして `ui.saveStatus` を返す。読めない（null・例外）なら `mode: 'memory'`・`reason: 'unavailable'` で空の Store。`parse` が `ok` か `error: 'empty'` なら `mode: 'local'` で書き込み先 `ui.saveBackend = { storage, key }` を持つ。`error` が `'json'`・`'shape'`・`'version'` なら元のデータを上書きしないため書き込み先を持たない（`mode: 'memory'`、`reason` にその error。D-031）。`dropped`（読めなかった選手の数）はそのまま写す。`mode: 'local'` で `dropped` が1以上なら、読んだ元の文字列を `saveBackend.backup` に覚え、`saveStatus.backup` を `'pending'` にする（`backupKeyOf(key)` がすでにあれば `'done'`。有無を読む例外は無視して `'pending'` のまま）。この時点では控えも本体も書かない（下の「控えの手順」） |
| `Dopa.ui.openBrowserStore(key?)` | `openStore(browserStorage(), key || config.save.storageKey)`。自己テストはテスト用のキーを渡す |
| `Dopa.ui.closeStore(reason?)` | 書き込み先をなくし、`saveStatus` を `mode: 'off'` にする。メモリの Store はそのまま。`reason` に `'seed'` を渡すと `saveStatus.reason` を `'seed'` にする（確認用の `?seed` で開いた印。`isPersisted` が false になり、結果カードは「名鑑に入れました（確認用の URL なので保存しません）」と書く。T-406） |
| `Dopa.ui.persistStore()` | いまの Store を `Dopa.save.serialize` して書き込み先に書く。書き込み先がなければ何もせず false。書けたら true。本体を書く前に、下の「控えの手順」（D-039）を行い、控えを書けなければ本体を書かずに false。書き込みの例外（容量超えなど）は受け止めて `saveStatus.writeFailed = true` にし、false を返す（遊びは止めない） |
| `Dopa.ui.saveBackend` | 書き込み先 `{ storage, key, backup }`。null なら書かない。`backup` は上書きの前に控える元の文字列（控えが要らない・控え終えたら null） |
| `Dopa.ui.saveStatus` | `{ mode, reason, dropped, writeFailed, backup, backupFailed, backupOld }`。`mode` は `'local'`（書き込み先あり）／`'memory'`（メモリの上だけ）／`'off'`（見本・自己テスト・確認用の `?seed`。知らせない）。`reason` は null／`'unavailable'`／`'json'`／`'shape'`／`'version'`（`mode: 'memory'` の理由）／`'seed'`（`mode: 'off'` で、確認用の `?seed` だけで開いた。T-406）。`backupOld` は、`backup: 'done'` のうち控えが前からあって今回の元の文字列と違う（今回読めなかった分は控えにない）とき true（`openStore` と控えの手順の 2 で決める。T-406）。`backup` は null（控えは要らない）／`'pending'`（次の保存の前に控える）／`'done'`（控えがある）。`backupFailed` は、控えを書けず本体の上書きを見送ったとき true（そのとき `writeFailed` も true） |
| `Dopa.ui.backupKeyOf(key)` | 控えのキー `key + '.bak'`（`dopadama.v1` なら `dopadama.v1.bak`。D-039） |
| `Dopa.ui.isPersisted()` | いまの選手がこの端末に残っているか。`mode: 'off'`（見本）は残っている扱い（ただし `reason: 'seed'` なら false）。`'local'` で `writeFailed` でなければ true |
| `Dopa.ui.saveProblems()` | 知らせる文の一覧 `[{ kind, text }]`（なければ空。`mode: 'off'` なら常に空）。`kind` は `'memory'`（保存できていない。`reason`・`backupFailed`・`writeFailed` の順に、最初に当たったものの文。`backupFailed` は「読めなかった選手の控えを残せないため、保存しません。ページを閉じると消えます」）か `'dropped'`（「読めなかった選手がN人います」に、`backup` が `'done'` なら「（データは控えに残しています）」〔`backupOld` なら「（以前のデータは控えに残しています。今回読めなかった分は控えにありません）」。T-406〕、まだなら「（データは次の保存で控えに残します）」を付ける。`backupFailed` なら付けない） |
| `Dopa.ui.saveEmptyLines()` | 選べる選手が0人のときの説明の2行（文字列の配列。チームメイト選択の空の表示）。`mode: 'memory'` なら理由の文（版違い「保存データが新しい版のため読めません。」／壊れている「保存データが壊れていて読めません。」／それ以外「この端末では保存できません。」）と「この回に遊んだ選手だけ呼べます。」。`dropped` が1以上なら「読めなかった選手は呼べません。」と「遊び終えた選手は、次からここで呼べます。」。ほかは「遊び終えた選手は、次からここで呼べます。」と「今回はひとりで始めましょう。」 |
| `Dopa.ui.saveNote(opts?)` | 上の知らせの箱（`.save-note`、`role="status"`、`[data-save-note]` に kind）。なければ null。`opts.compact` なら1行目だけを短く（タイトルとチームメイト選択） |
| `Dopa.ui.memoryStorage(initial?, opts?)` | 見本・自己テスト用の、メモリの上だけの入れ物（`getItem`・`setItem`・`removeItem`・`writes()`・`raw(key)`・`keys()`）。`writes()` は `setItem` を呼んだ回数、`raw(key)` は中身（なければ null）、`keys()` は入っているキーの配列（名前順）。`opts.failGet`・`opts.failSet` でその操作が例外を投げる。`opts.failSetKey` を渡すと、そのキーへの `setItem` だけが例外を投げる（控えを書けない場合の見本と自己テスト）。見本はこれを `openStore` に渡し、localStorage には触らない |
| `Dopa.ui.addPlayer(player)` | 名鑑に足して `persistStore()` する。戻り値は `{ overLimit, excess, persisted }`（同じ id がいて足さなかったら null） |
| `Dopa.ui.removePlayer(id)` | 名鑑から消して `persistStore()` する |
| `Dopa.ui.setPlayers(players)` | 見本と自己テストが選手を並べる（書き込みはしない） |

**設定**（効果音のオン・オフなど。T-402）：選手の保存とは別のキーに文字列で置く。選手の保存と同じく、ふつうに開いたときだけ localStorage を使う（見本・自己テスト・確認用の `?seed` では読み書きしない）。例外は受け止める。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.prefKeyOf(name)` | 設定のキー `config.save.storageKey + '.' + name`。効果音は `dopadama.v1.sound`（値は `'off'`／`'on'`） |
| `Dopa.ui.prefStorage()` | `usesBrowserStorage(location.search)` なら `browserStorage()`、でなければ null |
| `Dopa.ui.readPref(name, storage?)` | 読む。`storage` を省くと `prefStorage()`（自己テストは `memoryStorage` を渡す）。入れ物がない・例外なら null |
| `Dopa.ui.writePref(name, value, storage?)` | `String(value)` を書く。書けたら true、入れ物がない・例外なら false |

**控えの手順**（D-039、T-309）：保存データに読めなかった選手がいる（`parse` の `dropped` が1以上）と、上書きした時点でその選手は消える。そこで `persistStore()` は、本体を書く前に次を行う。

1. `saveBackend.backup` が null なら何もしない（控えは要らない・もう控えた）
2. `backupKeyOf(key)` を読み、まだなければ元の文字列（開いたときに読んだもの）を書く。すでにあれば書かない（最初の控えを残す。上書きしない）。そのとき控えが元の文字列と違えば `saveStatus.backupOld` を true にする（T-406）
3. 1回うまくいったら `saveBackend.backup` を null、`saveStatus.backup` を `'done'` にし、`backupFailed` を false に戻す。以後の保存では控えに触らない
4. 控えの読み書きで例外なら、本体を上書きしない。`writeFailed`・`backupFailed` を true にして false を返す（メモリの名鑑で遊びは続く。次の保存でまた 2 から試す）

開いただけでは控えも本体も書かない。読めなかった選手がいなければ控えを作らない。壊れたデータ・版違い（`mode: 'memory'`）は書き込み先がないので、控えも本体も触らない。

**保存の見本**（`?screen=画面&preset=見本`、どれも `memoryStorage` を使い localStorage には触らない）：`roster:dropped`（読めなかった選手がいて、まだ保存していない。「次の保存で控えに残します」）、`roster:dropped-kept`（1回保存して控えた。「控えに残しています」）、`roster:backupfail`（控えを書けず上書きを見送った。2行の知らせ）、`result:over`（上限ちょうどの名鑑に1人足して上限を超えた帯）、`create:badchar`（名前にタブ。`validateName` の `'badChar'` の文言「使えない文字（改行・タブなど）が入っています」）。

**自己テストの決まり**：自己テスト（`?selftest`）は本物の `dopadama.v1`（と控えの `dopadama.v1.bak`）を読み書きしない。「保存と読み込みの往復」と「読めなかった選手を控える」はテスト用のキー（`storageKey + '.selftest'` と、その `.bak`）に書いて読み直し、終わったら消す。往復は、本物のキーと控えに空でないデータが入った `memoryStorage` でも回し、それらが変わらないことを確かめる。ほかの保存の項目は `memoryStorage` を使う。どの項目も、終わったら `ui.game`・`ui.store`・`saveBackend`・`saveStatus` を元に戻して画面を描き直す。本物の localStorage の通し確認は `tests/flow/eval/real-storage.eval.js`（`node tools/shot.mjs title --no-presets --sizes 390x844 --eval tests/flow/eval/real-storage.eval.js`）。

| 名前 | 中身 |
| --- | --- |
| `Dopa.ui.selftestPlay(opts)` | 自己テスト用。タイトルから画面のボタンだけを押して、1プレイを結果カードまで進める。`opts.name`（選手作成で入れる名前）、`opts.pickTeammates(root)`（チームメイト選択で押す。なければ先頭の1枚）、`opts.onStep()`（画面が変わるたびに呼ぶ）、`opts.join`（M6：入団で終わるまで新しい1プレイで遊び直す。引退は保存されないため。最大40回）。ドラフトのあとの選択も主ボタン（指名なら「入団する」、指名漏れなら「〇〇へ進む」）を押し、押す前に `ui.choiceGuard.release()` で受け付け待ちを解く。戻り値 `{ ok, clicks, error, tries }`（`tries` は遊んだ回数）。M9 の追加（T-912、D-081 (6)）：`opts.mode`（モード選択で押すモード。既定 `'normal'`）、戻り値に `byScreen`（画面IDごとの主ボタンの押下の数。和は `clicks`）。`clicks` は主ボタンの押下だけを数える（早送りと、選手作成・チームメイト・進学先のカードを押した数は入れない。U8 の確認の押下は主ボタンなら入る）。タイトルの「はじめる」は `ui.nextStartSeed()` を使う（`?seed=N` なら呼ぶたびに N, N+1, …。T-309、D-043） |
| `Dopa.ui.selftestClick(selector)` | 自己テスト用。`#app` の中で selector に最初に当たる要素を押す。押せたら true（ない・無効なら false） |
| `Dopa.ui.screenBusy` | 画面が分けて計算している途中、または演出の途中なら、終わると解決する Promise を置く（`?sim`／`sim` 画面の計算と、プレイ画面の演出〔T-401。見本で演出を止めているときは置かない〕）。自己テストは描いたあと、これが解決するのを最大8秒待ってから測る。画面は終わったとき・早送りしたとき・離れたときに null に戻す |

**`tools/shot.mjs` と保存**：どのページも、ページのスクリプトより先に `localStorage.clear()` を実行してから開く（前の撮影の保存が次に響かない）。撮ったあとに `localStorage` にキーが1つでも残っていたら、そのページを問題（NG）として数える（見本と自己テストは本物の保存を書かない約束を確かめる）。

## 14. バランス検証の入口（`Dopa.sim`、`?sim`、`tools/sim.mjs`）

ブラウザの `?sim` と `node tools/sim.mjs` は、同じ `Dopa.sim` を使う。`tools/sim.mjs` は `src/engine/order.json` の順にエンジンを `vm` で読み込んで呼ぶ。

| 関数 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.sim.autoAction(state, opts, config?)` | action | いまの `pending` に対する自動の行動。`opts.policy`：`'smart'`（進学先を `config.sim.schoolChoice` で選ぶ）/ `'random'`。`opts.forcedSchools`（例 `{ high: 'elite' }`、候補になければ smart で選ぶ）。モードは `opts.mode`、チームメイトは `opts.teammates`（SavedPlayer[]、既定は空）。`decideDraft`（M6、D-054）：smart は「指名なら `join`、指名漏れなら `continue`」（指名率などの不変条件の測り方を M5 までと同じにする。M9：高卒社会人の3・4年目の指名漏れも `continue`＝続ける）。random は `pending.options` から1つを選ぶ（通しプレイで4つの選択をすべて通すため。乱数の取り方は random の進学先選びと同じ） |
| `Dopa.sim.playOne(opts, config?)` | `{ state, saved }` | `newGame({ seed: opts.seed, now: 0, teammateBonus: opts.teammateBonus })` から `autoAction` で最後まで進める。`saved` は SavedPlayer、引退なら null（M6。集計は `state.ending` と `state.player` から行う） |
| `Dopa.sim.run(opts, config?)` | SimReport | `opts`：`n`（人数）、`seed`（先頭の seed。i 人目は seed + i）、`mode`、`teammateBonus`、`policy`、`forcedSchools` |
| `Dopa.sim.overview(opts, config?)` | `{ rows: SimReport[] }` | 3モード × チームメイトボーナス 0・0.09・0.15 の9行。`opts`：`n`、`seed` |
| `Dopa.sim.runJob(opts, config?)` | Job | `run` を分けて進める形（T-109）。`opts` は `run` と同じ。`job.result()` は SimReport |
| `Dopa.sim.overviewJob(opts, config?)` | Job | `overview` を分けて進める形（T-109）。`opts` は `overview` と同じ（ほかに `policy`、`modes`・`bonuses` で行を絞れる）。`job.result()` は `{ rows: SimReport[] }` |
| `Dopa.sim.schools(opts, config?)` | `{ stage: 'high', rows: { public, elite, rising, poor } }` | 高校の進学先を4種類それぞれに固定して回した SimReport（T-109。企画書：バランス設計 ＞ 進学先の選び分け）。`opts`：`n`、`seed`、`mode`、`teammateBonus`、`policy`。中では `forcedSchools: { high: 種類 }` と `forcedSchoolsStrict: true` で回す |
| `Dopa.sim.stage2Plan(opts, config?)` | `{ overview: RunSpec[], schools: RunSpec[] }` | 段階2で回す条件（T-109）。`opts`：`seed`、`n`、`nBig`、`nSchool`、`nI9`、`scale`（省くと `config.sim.cli.stage2`）。overview は9行で、I4（通常・接待のチームメイトなし）と I8（通常 +9%）に使う行は `nBig` 人、I9 に使う行（I8 と同じ通常 +9% の行。I3・上位の内訳もこの行）は `max(nBig, nI9)` 人（D-045）。schools は通常・チームメイトなしで4種類を各 `nSchool` 人 |
| `Dopa.sim.stage2(results, config?)` | `{ items: [{ id, label, n, result: { value, pass } }], pass }` | 段階2：不変条件 I1〜I10 の判定（T-109）。`results`：`{ overview: SimReport[], schools: { 種類: SimReport } }`。`pass` は全項目合格か。解釈は D-037 |
| `Dopa.sim.stage1(engineRows, refRows, config?)` | `{ draftRate: [...], routeOverall: [...], p99: [...], pass: { draftRate, routeOverall, p99, all } }` | 段階1：参照シミュレーションとの比較（T-109）。各行は `{ mode, teammateBonus, engine, ref, diff, pass }`（routeOverall は `route`・`engineCount`・`refCount` も持ち、両方の指名人数が `config.sim.stage1.minRouteCount` 未満の組は `diff`・`pass` が null で判定しない。片方だけ未満の組は不合格〔`pass: false`、`diff: null`〕。D-040） |
| `Dopa.sim.judge.I1`〜`I10` | `{ value, pass }` | 不変条件ごとの判定関数（T-109）。数を受け取って合否を返す（`stage2` が使う。単体テスト用） |

`opts.forcedSchools` と `opts.forcedSchoolsStrict`（`playOne`・`run`・`runJob`・`overview`・`overviewJob`）：`forcedSchools` の種類が候補になければ、ふつうは smart で選ぶ。`forcedSchoolsStrict: true` のときは、候補の最後の1枚をその種類に差し替えてから選ぶ（4種類を固定して比べるため。sim 専用で、ゲームの流れでは使わない）。

Job（`runJob`・`overviewJob`。ブラウザの `?sim` が固まらないように分けて進める）：

```js
job = {
  step(count),    // 最大 count 人進める（省くと最後まで）。終わったら true を返す
  done,           // 進めた人数（全行の合計）
  total,          // 全行の人数の合計
  finished,       // 終わったか
  result(),       // 終わってから呼ぶ（終わる前は例外）。runJob は SimReport、overviewJob は { rows }
}
```

M9（D-074〜D-078）：不変条件 I1〜I10 のしきい値と測る行は変えない。I10 のルートは高卒・大卒・大卒社会人のまま（`sim.invariants.I10.routes`）で、高卒社会人の評価の平均（全体と年齢別）は参考として `tools/sim.mjs` の表に出す。I8・I9 の「高校で全国優勝」はベンチ入りで出た大会も数える。`tools/sim.mjs` の段階2の出力に、ルート別の表（指名率・指名時の総合・補正後の評価。高卒社会人は21・22・23歳の行も）、終わり方の理由別の人数、戦力外の段階と学年別の人数、段階ごとの立場の割合を足す（企画書「ルートごとの結果」の表を測り直すため）。参照モードは M8 と同じ前提（ベンチ入りなし、少年野球チームは確定、高卒社会人は3年で3年目だけドラフト、戦力外なし）で回す（16節の `configPatches.reference`）ので、段階1の値は M8 と同じになるはず

チームメイトの補正（M8、D-068・D-071）：`teammateBonus`（固定値）は、相性の倍率をかけたあとの合計として扱う（意味は M7 までと同じ。概要の行 0・+9%・+15% と不変条件 I1〜I10 の値は M8 で変わらない）。`opts.teammates`（SavedPlayer[]）で選手を渡したときは `chooseTeammates` を通るので、相性がかかり、同じ `id` が2人以上なら `BAD_ACTION`。`tools/sim.mjs` は M8 で、I3・I8・I9 と上位の内訳・全国優勝の回数に使う行のボーナスを変えて測る `--big-bonus X` を足す（既定は `config.sim.invariants` の値のまま。参考の測定用で、不変条件のしきい値は変えない）。`--big-bonus` のときも、出力の不変条件の条件の文は「+9%」のまま固定で、「条件の文の『+9%』は X と読む」という注を1行出す（T-801、PO が受け入れ。D-073）。M8 の参考の値：`--big-bonus 0.135` は10件合格（I3 90.6、I8 37.0倍、I9 4.6人）、`--big-bonus 0.15` は I9 だけ不合格（5.2人）で PO が許容（D-073）

1人ずつの記録を人の順にためてから集計するので、`step` の刻み方（と `tools/sim.mjs` の並列の数）によらず、同じ seed なら `run`・`overview` と同じ結果になる。

```js
SimReport = {
  n: 15000, mode: 'normal', teammateBonus: 0.09, seed: 1,
  draftRate: 0.60,                    // 指名率（0〜1）
  routes: {                           // ルート別（指名されたもの）と指名漏れ
    high:       { count, rate, meanOverall, meanEval },   // meanOverall は指名時の総合の平均、meanEval は補正後の評価の平均
    university: { count, rate, meanOverall, meanEval },
    workHigh:   { count, rate, meanOverall, meanEval },
    workUniv:   { count, rate, meanOverall, meanEval },
    undrafted:  { count, rate, meanOverall, meanEval },   // M6：引退した人（保存しないので meanEval は null）
  },
  finalOverall: { mean, p50, p99, max },   // 最終総合（M6：入団した人は入団時の伸び〔D-056〕のあと）
  extra: { ... },                          // 不変条件の判定に使う集計（下の表。T-109）
}
```

`SimReport.extra` の中身（T-109。dev-engine が足してよい。UI は読まない）：

| キー | 中身 |
| --- | --- |
| `policy`、`forcedSchools`、`forcedSchoolsStrict` | 回した条件 |
| `quantiles` | 最終総合の分位点 `{ p50, p95, p99, p999 }`（`config.sim.quantiles` のキーごと） |
| `population` | 全体での割合 `{ genius, eliteYear1, both, hsNationalWin }`（天才型、高校の強豪で1年からレギュラー、その両方、高校で全国優勝1回以上） |
| `top` | `config.sim.topShares` の割合ごとの上位の内訳の配列 `[{ share, count, threshold, genius, eliteYear1, both, hsNationalWin, routes: { ルート: 人数 } }]`（最終総合の高い順。I8） |
| `hsNationalWins` | `{ byWins, byStreak }`：高校での全国優勝の回数別・最長連続別の人数の配列（添字が回数。I9） |
| `boundary` | `{ threshold, below, above }`：高校で指名されなかった人の、高3のドラフトのときの総合が `[threshold − boundaryWidth, threshold)` と `[threshold, threshold + boundaryWidth)` の帯。各帯は `{ lo, hi, n, drafted, rate }`（最終的に指名されたか。I4） |
| `entryBase` | 高校のレギュラーの基準（`config.schools.regularBase.high`） |
| `entryBands` | 高校入学時の総合 − `entryBase` の帯（`config.sim.entryBandEdges`）ごとの `[{ lo, hi, n, drafted, rate, p50, p95 }]`（`rate` は指名率、`p50`・`p95` は最終総合。I5〜I7） |
| `routesByAge`（M9） | ルートごと・入団の年齢ごとの `{ ルート: { 年齢: { count, rate, meanOverall, meanEval } } }`（いまは高卒社会人の21・22・23歳を必ず出す。ほかのルートは年齢が1つなので省いてよい）。`rate` は全体に対する割合 |
| `endings`（M9） | 終わり方の理由ごとの人数 `{ joined, quit, lastDraft, released }`（smart では `quit` は 0） |
| `released`（M9） | 戦力外の人数 `{ 段階: [1年目の終わり, 2年目, …] }`（`draft.release.thresholds` と同じ並び）と、その段階に入った人数 `entered: { 段階: 人数 }` |
| `roles`（M9） | 段階ごとの年の立場の割合 `{ 段階: { regular, bench, out } }`（その段階の全部の年で数える。小学の立場の分かれ方を見るため） |
| `hsNationalWins` の内訳（M9） | `byWins`・`byStreak` はベンチ入りで出た大会も数える（D-078）。参考として、レギュラーで出た大会だけで数えた `regularOnly: { byWins, byStreak }` を足す |

- `tools/sim.mjs` の出力の形（不変条件ごとの合否など）は dev-engine が決める（T-109）。既定は段階2（I1〜I10 の表。全部合格で終了コード0、1つでも不合格で1）、`--stage1` で段階1（参照モードで回し、python3 で `tools/reference/balance_sim.py` の `career()` を呼んで比べる）、`--overview` で概要の表だけ（`--reference` で参照モード）。ほかの引数は `--seed`・`--scale`・`--n`・`--n-big`・`--n-school`・`--n-i9`・`--mode`・`--bonus`・`--workers`・`--json`（`node tools/sim.mjs --help`）。人数の多い計算は worker_threads で分けるが、結果は並列の数によらない
- 参照モード：`Dopa.sim.run(opts, Dopa.createConfig(Dopa.configPatches.reference))`。参照モードで切るもの・変えるものは16節の `configPatches.reference`

### ブラウザの `?sim`

- `?sim` は `?screen=sim` と同じ画面を開く
- 人数：`?sim=5000` のように値があればその人数、`?sim` だけなら `config.sim.browser.defaultN`、`?screen=sim` で開いたら `config.sim.browser.screenN`（スクリーンショット用に小さく）
- `?seed=` があれば `opts.seed` に使う。なければ 1
- 画面は `Dopa.sim.overview` の9行を表にする（指名率、ルート別、最終総合 p50・p99・max）
- 計算は `Dopa.sim.overviewJob` で分けて進める（T-109、T-306）：`job.step(config.sim.browser.stepN)` を `setTimeout(tick, 0)` でくり返し、true が返ったら `job.result().rows` を描く。進み具合は `job.done` / `job.total`。画面を離れるときは `clearTimeout` で止める。`overviewJob` がなければ `overview` を使う

## 15. 仮のエンジン（T-201）の決まり

- 仮のエンジン（`src/ui/fake-engine.js`）は M2 中に削除した（T-301 の前倒し。D-036）。いまは本物のエンジンだけで、`Dopa.engine.kind === 'real'`
- `src/ui/order.json` に仮のエンジンは入れない。UI は `Dopa.engine.kind` で分岐しない

## 16. config.js に足すもの

M1 の各タスクで dev-engine が足す。名前はこのとおりにする（UI が読む）。値は架空の名前で、実在の大会名・球団名・既存の野球ゲームの能力名を使わない（D-011、D-003）。

| キー | 中身 | タスク |
| --- | --- | --- |
| `schools.types.<type>.stars` | `{ regular, growth, tournament, scout }`。値は下の表 | T-103 |
| `schools.namePool` | 学校の架空の名前を作る材料（形は dev-engine が決める）。小学のチームの名前も含む | T-103 |
| `tournament.names` | 段階ごとの `{ local, national }` の架空の大会名。M7：`format`（`'cup'`・`'league'`）と `title`（まとめの名前）を足す。大学 `{ format: 'league', title: '星彩大学リーグ', local: '星彩大学リーグ 春', national: '星彩大学リーグ 秋' }`、社会人（高卒・大卒とも）`{ format: 'league', title: '鋼星リーグ', local: '鋼星リーグ 前期', national: '鋼星リーグ 後期' }`、小学・中学・高校は `format: 'cup'`、`title` は「ドパっ子杯」「翔球旗」「白陽旗」（D-063） | T-104、T-701 |
| `tournament.tierLabels`（M7） | 段階ごとの段の名前の配列（`tiers` と同じ長さ・順）。小学・中学 `['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝']`、高校 `['地方大会で敗退', '地方大会ベスト8', '地方大会優勝（全国出場）', '全国ベスト8', '全国優勝']`、大学 `['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇']`、社会人（`workHigh`・`workUniv`）`['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝']`（D-063・D-065） | T-701 |
| `tournament.noTierLabel`（M7） | `'出場なし'`（`view.tierLabel` の段がないとき） | T-701 |
| `teammates.positionMatch`（M8） | 相性ごとの倍率と表示の名前。`{ same: { mult: 1.5, label: '同じポジション' }, otherField: { mult: 0.75, label: '守備位置が違う' }, cross: { mult: 0.5, label: '投手と野手' } }`（D-068。倍率は PO の仮の値）。参照モードでは変えない（sim と参照シミュレーションはボーナスの合計を直接渡すので効かない） | T-801 |
| `meta`（M7） | `{ version: '0.1', versionPrefix: 'ver ' }`（D-061。上げるかどうかは PO が決める） | T-701 |
| `timeline.stages.<段階>.draftYears`（M9） | ドラフトのある学年の配列（昇順）。`high: [3]`、`university: [4]`、`workHigh: [3, 4, 5]`、`workUniv: [2]`、ドラフトのない段階は `[]`。最後の要素は `spins` と同じ。`draft`（種類）はいまのまま（D-075） | T-910 |
| `timeline.stages.workHigh`（M9） | `spins: 5`、`tournamentYears: [1, 2, 3, 4, 5]`（D-075）。`timeline.maxSpins` は18のまま（高卒社会人は最長17） | T-910 |
| `schools.roles`（M9） | 立場の識別子と表示の名前 `{ regular: { label: 'レギュラー' }, bench: { label: 'ベンチ入り' }, out: { label: 'ベンチ外' } }`（D-074） | T-910 |
| `schools.benchOffset`（M9） | ベンチ入りの基準の加減 −8（学校のレギュラーの基準に足す。全学校共通。null ならベンチ入りの判定をしない）（D-074、仮） | T-910 |
| `schools.types.<種類>.growthBench`・`growthOut`（M9） | `growthBench` はベンチ入りの倍率（M8 までは「控え」）、`growthOut` はベンチ外の倍率（新しく足す）。`public` 1.1／1.0／0.8、`elite` 1.4／0.9／0.3、`kids` 1.0／1.0／0.6（`growthRegular`／`growthBench`／`growthOut`）。`rising`・`poor` は確定なので `growthOut` は `growthBench` と同じ値でよい（使わない）（D-074、ベンチ入り・ベンチ外は仮） | T-910 |
| `schools.types.kids.regularOffset`・`schools.regularBase.elementary`（M9） | `kids.regularOffset: 0`（確定でなくなる）、`regularBase.elementary: 15`（D-074、仮） | T-910 |
| `tournament.bench`（M9） | ベンチ入りで出た大会の倍率 `{ growthMult: 0.5, scoutMult: 0.5 }`（D-074） | T-910 |
| `draft.linesByAge`（M9） | 年齢ごとの指名ライン `{ workHigh: { 22: 82, 23: 88 } }`（ない年齢は `draft.lines[種類]`。21歳は `lines.workHigh`）（D-075、仮）。T-910 で 76・79 から 82・88 に、`draft.lines.workHigh` を 73 から 75 に動かした（不変条件 I4。D-079。企画書への反映は T-913 の更新案） | T-910 |
| `teammates.potentialAdjustByAge`（M9） | 入団の年齢ごとの伸びしろ補正 `{ workHigh: { 22: 2, 23: 1 } }`（ない年齢は `teammates.potentialAdjust[種類]`。21歳は +3）（D-075、仮） | T-910 |
| `draft.release`（M9） | 戦力外の基準 `{ thresholds: { workHigh: [44, 48, 52, 56], workUniv: [60] }, modeShift: { normal: 0, easy: -6, veryEasy: -9 } }`（添字は学年 − 1。配列にない学年・段階は判定しない。`modeShift` はモードの補正で、判定の基準と `releaseThreshold(…, mode)` に足す。PO の決定、D-079）（D-076、仮） | T-910 |
| `scout.outlook`（M9 の追加、T-918） | 注目度の段の表（上から順に見る）`[{ id: 'sure', label: '当確', minChance: 0.95 }, { id: 'strong', label: '有力', minChance: 0.5 }, { id: 'watch', label: '注目', minChance: 0.1 }, { id: 'none', label: '圏外', minChance: 0 }]`（PM の案を PO が受け入れた値。D-081・D-082 (2)）。`watch` の 0.1 は U2 の「演出を短くする」しきい値も兼ねる | T-918 |
| `schools.roleWarnBelow`（M9 の追加、T-918） | 0.2（U8。レギュラーもベンチ入りもこの値未満なら確認を出す。PM の案を PO が受け入れた値。D-081・D-082 (3)） | T-918 |
| `schools.namePool.suffixesByType`（M9 の追加、T-918） | 種類と時期ごとの名前の末尾の差し替え `{ poor: { work: ['クラブ'] } }`（U11：貧乏の社会人は「〇〇クラブ」）。ない組み合わせは `suffixes[時期]`。`pick` を引く回数は変えない（乱数の並びと sim の値を変えない） | T-918 |
| `slot.reelStats.practiceMetric`（M9 の追加、T-918） | `'練習'`（U7：ベンチ外の年のリールの指標） | T-918 |
| `slot.breakdownLabels`・`slot.gainNotes`（M9 の追加、T-918） | `growthBreakdown` の行の名前と文（学校と立場の区切り、成長型、モード、チームメイト、ゾーンの文「特大以上が出やすい」、伸び悩みの注）と、`gainNote` の文（半減・上限。数は config の値を差し込む）。形は dev-engine が決める | T-918 |
| `abilities.talent.description`・`abilities.rare.<id>.description`・`abilities.minus.<id>.description`（M9 の追加、T-918） | 特殊能力の効果の説明の文（U5。`abilityDescription`）。〇〇の才は能力の名前を差し込む形。config の数と矛盾しない文にする | T-918 |
| `timeline.gradeLabels.<段階>.short`（M9 の追加、T-918） | 短い学年の形。社会人 `{ prefix: '社', suffix: '' }`（`'社1'`）。ない段階は長い形と同じ | T-918 |
| `timeline.stageWords`（M9 の追加、T-918） | 段階ごとの `{ join, choose, place }`（小学 入団、中学〜大学 入学・進学先を選ぶ・進学先、社会人 入社・所属先を選ぶ・所属先） | T-918 |
| `draft.endingLabels`（M9） | 終わり方の文 `{ joined: '入団', quit: '引退を選んだ', lastDraft: '指名されず引退', released: '戦力外で引退', retired: '引退' }`（`view.endingLabel`。`retired` は `reason` のない古い形の引退。PO の決定、D-079）（D-076・D-078） | T-910 |
| `player.namePool`（M10） | おまかせの名前の材料 `{ family: [...], given: [...] }`（PO の決定 P3。推奨は造語の姓30・よくある名30、姓と名で合わせて6文字以内）。どの組み合わせも `validateName` を通る。実在の人物・既存の野球ゲームや漫画の登場人物と同じ名前、実在の大会名・球団名・既存の能力名、`tools/check.mjs` の禁止語を含まない（qa が T-1003 で全組み合わせを確かめる） | T-1001 |
| `slot.reelStats.byStage`（M10） | 段階ごとの数を数える指標の成績 `{ elementary: { power: [7つ], speed, arm, defense, eye, stamina, breaking }, junior, university, workHigh, workUniv }`（高校は `byStat`。値は PO の決定 P4、推奨の表は付録：T-1000）。配列の長さは役の数（7）で、数は役の並びで減らず、ドパ級は大より大きい。`workHigh` と `workUniv` は同じ表（T-1001 の実装も同じ値。`createConfig` が写すので別々のオブジェクト。D-097） | T-1001 |
| `slot.reelStats.byStat`（M10 で値を変える） | 数を数える指標（ホームラン・盗塁・バックホーム刺殺・ファインプレー・四球・完投・奪三振）の値を高校の物差しにする（P4）。率の指標・球速・捕手の肩力は変えない | T-1001 |
| `save.lastSetup`（M10） | `{ pref: 'last', version: 1 }`（前回の設定のキーの名前〔`config.save.storageKey + '.' + pref` で `'dopadama.v1.last'`〕と形の版。11節） | T-1001 |
| `slot.outcomes[i].label`・`mark`（M7） | `label` を格の名前に（伸びなし・小・中・大・特大・超特大・ドパ級）。`mark` を足す：伸びなし〜中は `''`、大・特大は `'！'`、超特大・ドパ級は `'！！'`（D-062）。id・min・max・prob は変えない | T-701 |
| `slot.reelStats`（M7） | リールの「今年の成績」の表（企画書「スロットの役 ＞ リールの見せ方」）。`{ byStat: { <能力>: { metric, values } }, byPosition: { <守備位置>: { <能力>: { metric, values } } } }`（いまは `byPosition.catcher.arm` だけ）。`values` は役の並び（`slot.outcomes`）と同じ長さ・順の文字列（例：ミート `{ metric: '打率', values: ['1割8分', '2割4分', '2割7分', '3割', '3割4分', '3割8分', '4割'] }`）。球速は `{ metric: '最速更新', metricNoGain: '最速', values: null }`（成績は km/h）。肩力の既定は「バックホーム刺殺」、捕手は「盗塁阻止率」 | T-701 |
| ~~`draft.teams`~~ | M6 で削除（D-057：球団名は出さない）。`draft.developmentLabel` も削除（D-055：育成はない） | T-105、T-601 |
| `draft.joinBonusByRank` | 入団時の伸び（D-056、暫定）。順位1〜6の順に `[3, 2, 2, 1, 1, 1]`（添字は rank − 1）。参照モードは全部0 | T-601 |
| `draft.rankTiers` | M6：差が最後の行（−3）未満でも6位（D-055）。形は dev-engine が決める | T-601 |
| `teammates.potentialAdjust.undrafted` | M6 で削除（D-053） | T-601 |
| `save.maxPlayers` | 20（D-058。M5 までは200） | T-601 |
| `sim.fixtureSearchMax` | `Dopa.fixtures` が入団で終わる seed を探す最大の回数（12節。値は dev-engine が決める） | T-601 |
| `draft.routeLabels` | `{ high: '高卒', university: '大卒', workHigh: '高卒社会人', workUniv: '大卒社会人', undrafted: '引退' }` | T-105 |
| `sim.browser` | `{ defaultN: 1000, screenN: 200, stepN: 200 }`。`defaultN` は `?sim`、`screenN` は `?screen=sim` の1行あたりの人数、`stepN` は `overviewJob` の `step(n)` に1回で渡す人数の目安（T-108 で先に追加し、T-109 で既定を2000から1000に下げて `stepN` を足した） | T-108、T-109 |
| `timeline.gradeLabels` | 段階ごとの `{ prefix, suffix }`。10節 `gradeLabel` が `prefix + 学年 + suffix`（'小1'、'社会人1年目'）を作る | T-108 |
| `draft.rankSuffix`、`draft.noRankLabel` | 10節 `draftRankLabel` の表示：順位は `rank + '位'`、指名漏れは `'指名なし'` | T-108 |
| `sim.autoPlayerName` | 自動プレイで作る選手の名前（`'ドパ太郎'`） | T-108 |
| `sim.fixtureSampleCount` | `Dopa.fixtures.forScreen` の `teammates`・`roster` で返す見本の選手の数（6） | T-108 |
| `sim.overviewTeammateBonuses` | `Dopa.sim.overview` の行のチームメイトボーナス `[0, 0.09, 0.15]` | T-108 |
| `sim.quantiles` | 分位点 `{ p50: 0.5, p95: 0.95, p99: 0.99, p999: 0.999 }`。`SimReport.finalOverall` は p50・p99、`extra.quantiles` は全部（T-109 で p95・p999 を足した） | T-108、T-109 |
| `sim.sampleNames` | 見本の選手（`Dopa.fixtures.samplePlayers`）の架空の名前の配列（12個）。i 人目は `sampleNames[(seed + i) % 個数]`（D-032） | T-109 |
| `sim.autoPosition` | 自動プレイの守備位置。`null` なら `config.player.positions` のキーの `seed % 個数` 番目（12節）。参照モードは `'first'`（野手に固定） | T-109 |
| `sim.entryBandEdges` | 高校入学時の総合 − 高校のレギュラーの基準の帯の境目 `[-12.5, -7.5, -2.5, 2.5, 7.5, 12.5, 17.5, 100]`。帯は `[edges[i], edges[i+1])`（`SimReport.extra.entryBands`） | T-109 |
| `sim.boundaryWidth` | 大学に進む境目（`draft.universityThreshold`）の前後の幅 2（`SimReport.extra.boundary`、I4） | T-109 |
| `sim.topShares` | 上位の内訳を出す割合 `[0.001, 0.01]`（`SimReport.extra.top`、I8） | T-109 |
| `sim.cli` | `tools/sim.mjs` の既定の人数 `{ stage1: { n: 15000 }, stage2: { n: 20000, nBig: 120000, nSchool: 50000, nI9: 500000 } }`（`--scale` で全体を何倍かにできる）。`stage2.nI9` は I9 の行の人数（3連覇は10万人に数人のまれな出来事なので50万人で数えて10万人あたりに直す。D-045、D-047） | T-109、T-501 |
| `sim.stage1` | 段階1の合格基準 `{ draftRateDiff: 0.02, routeOverallDiff: 1.5, p99Diff: 2, minRouteCount: 300 }`（ルート別の比較は両方の指名人数が `minRouteCount` 以上の組だけ。片方だけ未満の組は不合格。D-037、D-040） | T-109 |
| `sim.invariants` | 段階2の不変条件 I1〜I10 のしきい値と条件（モード、チームメイトボーナス、帯の境目など）と、帯ごとの比較に要る各種類の人数 `minBandCount: 500`（D-037） | T-109 |
| `player.initialStatInteger` | 初期能力を整数で引くか（`true`。D-022）。参照モードは `false`（参照シミュレーションと同じ小数） | T-109 |
| `schools.clampTournamentFromYear` | 新設の公式戦に出られる最初の学年を段階の年数で切り詰めるか（`true`。D-021）。参照モードは `false`（大卒社会人の新設は大会に出ない） | T-109 |
| 参照モードの切り替え（`configPatches.reference`） | 参照シミュレーション（`tools/reference/balance_sim.py`）に合わせる差分。T-109 までの中身：`player.positionBonus: 0`、`player.initialStatInteger: false`、`genius.<mode>.startingRareCount: 0`（3モード）、`startingAbilities.talentProb`・`minusProb: 0`、`acquisition.homeRunTalentProb`・`inspirationTalentProb`・`inspirationRareProb`・`overcomeProb: 0`、`schools.types.elite.growthBench: 0.5`（D-009）、`schools.clampTournamentFromYear: false`、`teammates.tournament.normalize: 'renormalize'`（D-015）、`teammates.inherit.baseProb`・`samePositionAdd`・`highSchoolDraftedAdd: 0`、`scout.noTournamentAddsSchoolScout: false`（D-016）、`sim.autoPosition: 'first'`。特殊能力を1つも持たないので、その効果も出ない。T-501（D-045）で足したもの：調整した値を調整前の値（企画書の試算の前提＝参照シミュレーションの値）に戻す。`draft.lines` を `{ high: 71, workHigh: 68, university: 75, workUniv: 79 }`、`modes.easy.draftLineShift: -10`・`modes.veryEasy.draftLineShift: -16`、`schools.types.rising.growthRegular`・`growthBench: 1.2`、`tournament.dist.rising: [0.50, 0.32, 0.14, 0.03, 0.01]`、`schools.poorLuck` の外れ年の `growthMult: 0.6`（配列は丸ごと置き換わるので3行とも書く）。段階1は「企画書の試算の前提で移植を確かめる検査」なので、参照モードは調整前の値で回す。M9（D-078）で足すもの：参照シミュレーションの前提（立場はレギュラーと控えの2つ、小学は全員レギュラー、高卒社会人は3年で3年目の終わりだけドラフト、戦力外なし）に戻す。`schools.benchOffset: null`、`schools.types.kids.regularOffset: null`、`schools.types.public.growthOut: 1.0`、`schools.types.elite.growthOut: 0.5`（D-009 の参照モードの値。M8 までの `elite.growthBench: 0.5` は `growthOut` に移す）、`timeline.stages.workHigh` の `spins: 3`・`tournamentYears: [1, 2, 3]`・`draftYears: [3]`、`draft.release.thresholds: { workHigh: [], workUniv: [] }`。これで段階1の値は M8 と同じになるはず（違えば原因を調べて PM に報告） | T-109、T-501、T-910 |

進学先の★（1〜3。0 は「毎年抽選」）。値は `schools.types.<種類>.stars`。決め方（T-501、D-045。値を変えたらこの規則で付け直す。`tests/engine/school.test.js` で確かめる）：

- regular（レギュラー）：`regularOffset` が null（1年から確定）なら3、0以下なら2、0より上なら1
- growth（練習の伸び）：レギュラーのときの倍率 `growthRegular` が1.3以上なら3、1.1以上なら2、それ未満なら1。`yearlyLuck`（毎年抽選）は0
- tournament（大会）：出場した1年あたりの勝ち上がりの強さ Σ `tournament.dist[種類][i]` × `tournament.tiers[i].growth`（チームメイト・特殊能力・下剋上の倍率は入れない）が1.2以上なら3、0.6以上なら2、それ未満なら1。出られない年（新設の「公式戦は3年目から」）は★に入れず、画面の注記で示す。いまの値は強豪1.55、新設0.98、普通0.675、貧乏0.505
- scout（スカウト）：1 + `scout`（±0なら1、+1なら2、+2なら3）

| 種類 | regular | growth | tournament | scout |
| --- | --- | --- | --- | --- |
| `public` | 2 | 2 | 2 | 1 |
| `elite` | 1 | 3 | 3 | 3 |
| `rising` | 3 | 3 | 2 | 2 |
| `poor` | 3 | 0 | 1 | 1 |

### M11（T-1103・T-1106。V4〜V9。D-107〜D-111）

**調整の対象の値（指名ライン・学校の倍率と基準・貧乏校の当たり年・大会の確率とボーナス・モードの補正）は変えない。** 下はすべて表示と目安の値で、乱数の並びと sim の出力を変えない。

| 置き場所 | 中身 |
| --- | --- |
| `player.velocity.byStage`（V5） | 球速の表示の式。段階ごとに `{ base, per, cap }`：小学 `{ 70, 0.8, 115 }`、中学 `{ 90, 0.7, 140 }`、高校・大学・社会人（`high`・`university`・`workHigh`・`workUniv`）`{ 110, 0.5, 160 }`。企画書「能力項目」の表と1対1 |
| `slot.reelStats.rankShift`（V4） | `{ upFrom: 70, downTo: 39 }`。スピンの前の能力がこれ以上／以下のとき、成績の段を1つ上／下にずらす |
| `slot.reelStats.countedStats`（V6） | 数を数える指標の一覧（`power`・`speed`・`arm`・`defense`・`eye`・`stamina`・`breaking`）。ベンチ入りの年に半分にする対象。捕手の肩力（盗塁阻止率）は `byPosition` が先に当たるので対象にならない |
| `slot.reelStats.benchHalf`（V6） | 真偽（既定 true）。ベンチ入りの年に数を半分（切り捨て）にするか |
| `slot.reelStats.byStat.arm.metric`（V7） | `'バックホーム刺殺'` → `'本塁補殺'` |
| `slot.reelStats.byStat.control`（V7） | ストライク率の上限を 70%（`'70%'`）に |
| `slot.reelStats.byStage.university`（V7） | 大学の物差しを企画書の表の値に（高校以上。試合数の目安65） |
| `schools.namePool.suffixesByType`（V7） | `public` の `junior`・`high`・`university` に「学園」「学院」「中等部」を使わない末尾を置く。`work` の末尾から「倶楽部」をなくす（クラブは `poor` だけ）。**引く回数は変えない**（既存の決まり） |
| `schools.names.poor`・`schools.types.poor.label`（V7、D-111） | 進学先の表示を和らげる（「貧乏私立中」など → 「無名〜」。PM の暫定。PO が言い方を決めたら直す） |
| `draft.release.labels`（V7） | 社会人の年の終わりの判定の言い方 `{ released, kept }`（「戦力外通告」「契約更新」をやめる。PM の暫定、D-111） |
| `draft.refuseOutlook`（V8） | 拒否して進んだ選手が最後までに指名される割合の目安 `{ high: { chance, n }, university: { chance, n } }`。`tools/sim.mjs` で測った値（測り方をコメントに書く） |
| `draft.outlookSilentBelow`・`draft.outlookSilentLabel`（V8） | 「もう声はかからない」と言い切るしきい値（0.05）とその文 |
| `result.titles`（V9） | 称号の表 `[{ id, label, note, … 条件 }]`。並びが画面の並び。最大10個（PM の暫定の案：ドラ1／高卒入団／全国3連覇／全国制覇／怪物〔能力90以上〕／オールラウンド〔全能力60以上〕／遅咲き〔社会人で入団〕／無名校から／才能の塊〔特殊能力5つ〕／弱点克服〔マイナス能力を克服〕。記録から読めない条件は dev-engine が報告して外す） |

### M12（T-1201。N2。D-112）

**調整の対象の値は変えない。** 乱数の並びと sim の出力は M11 と同じ。

| 置き場所 | 中身 |
| --- | --- |
| `player.namePool`（N2） | おまかせの名前の材料を**造語の姓80・よくある名60**（4800通り）に。いまの姓30・名30は残して足す（名鑑にある名前の姓を「使われた姓」として当てられるように。9節 M12 の 2）。作り方は M10 のまま：姓と名で合わせて6文字以内（`validateName` を通る）、姓は野球の言葉からの造語、カタカナを使わない、実在の人物・既存の作品（野球ゲーム・漫画など）の登場人物と同じ名前にしない、実在の大会名・球団名・既存の能力名、`tools/check.mjs` の禁止語を含まない。姓どうし・名どうしに重複を置かない（qa が T-1203 で全組み合わせを確かめる） |

### M13（T-1302・T-1306。W1・W4。D-121・D-123・D-128）

**調整の対象の値は変えない。** 下は表示の文と区分だけで、乱数の並びと sim の出力を変えない（D-115）。演出の見た目の値（色・時刻・ほめる文字）は UI に置く（D-124）。

| 置き場所 | 中身 |
| --- | --- |
| `teammates.filters`（W1） | 絞り込みの区分の並び `[{ id, label, positions? }]`：`all` すべて／`same` 同じ／`pitcher` 投手 `['pitcher']`／`catcher` 捕手 `['catcher']`／`infield` 内野 `['first', 'second', 'third', 'short']`／`outfield` 外野 `['outfield']`。`all`・`same` は `positions` を持たない |
| `teammates.filterEmpty`（W1） | 絞り込んだ結果が0人のときの文（「この守備位置の選手はいません」） |
| `teammates.recommendLabel`（W1） | 「おすすめで選ぶ」 |
| `share.titleText`（W4） | タイトルの共有の文（「1タップで1年が進む育成スロット野球『ドパ球』」。ハッシュタグは入れない。`shareText` が「 #ドパ球」を付ける。D-128） |
| `share.resultTexts`（W4） | 結果の共有の文の型 `{ joined, quit, lastDraft, released, retired }`（キーは `Ending.reason`。`retired` は `reason` のない古い形の引退。ハッシュタグは入れない）。埋める名前は `{name}`・`{position}`・`{route}`・`{rank}`・`{age}`・`{grade}`・`{overall}`・`{overallRank}`（中身は10節 `shareText`）。文（D-128。入団しなかった4つは dev-engine の案を PO が採った）：joined「{name}（{position}）が{route}{rank}指名で入団！ 総合{overall}（{overallRank}）」、quit「{name}（{position}）は{age}歳で指名されず、引退を選んだ。 総合{overall}（{overallRank}）」、lastDraft「{name}（{position}）は{age}歳の最後のドラフトでも指名されず、引退。 総合{overall}（{overallRank}）」、released「{name}（{position}）は{grade}で退団して引退。 総合{overall}（{overallRank}）」、retired「{name}（{position}）は引退。 総合{overall}（{overallRank}）」。モードは文に入れない（画像にモードの印を入れる） |
| `share.hashtag`（W4） | `'#ドパ球'`（文の終わりに半角の空白をはさんで付ける） |

## 17. 変更の記録

| 日付 | 変更 | 承認 |
| --- | --- | --- |
| 2026-12-05 | 初版（T-006） | PM |
| 2026-12-05 | 7節：節目の抽選をドラフトより前に行う件を「POの確認待ち」から「D-026 で決定」に直す（PO受け入れ） | PM |
| 2026-12-05 | 4節：選手を作る前の選手IDの置き場所は T-108 で dev-engine が決めて追記する、と書く。5節・11節：`chooseTeammates` の人数超過・形の誤りは `BAD_ACTION`。11節：`Dopa.save.parse` の戻り値に `dropped`（捨てた選手の数）と `error` の値（`'empty'`・`'json'`・`'shape'`・`'version'`）、`addPlayer` は同じ id をその場所で置き換え、形が正しくなければ `BAD_PLAYER`、壊れたデータのとき UI は上書き保存しない（D-031） | PM |
| 2026-12-05 | 6節・12節：`regular` の画面を `poorLuck` の大当たり年・外れ年でも出すことと、見せる順（D-032）。13節：`parseParams` の戻り値に `sim` と `preset`、`registerPreset`・`listPresets`・`currentContext`・`fitProblems`、`html[data-preset]`・`html[data-preset-seed]`、縦の検査のしかた、`tools/shot.mjs` の `画面名:見本名` | PM |
| 2026-12-05 | 4節：State に `setup: { playerId, teammateBonus }`（エンジンだけが読む。選手を作る前の選手IDの置き場所、D-033）。5節：`newGame` の seed が有限の数でない、`opts.id` が `'p'` で始まる2文字以上の文字列でない、`teammateBonus` が有限の数でないときは `BAD_ACTION`。7節：乱数を引く順番。13節：`Dopa.ui.act` と `Dopa.ui.playFx.onResult`。16節：`timeline.gradeLabels`、`draft.rankSuffix`・`draft.noRankLabel`、`sim.autoPlayerName`・`sim.fixtureSampleCount`・`sim.overviewTeammateBonuses`・`sim.browser`・`sim.quantiles`（T-108） | PM |
| 2026-12-05 | 13節：1行で見せる文字（`[data-nowrap]`、`Dopa.ui.nowrapProblems`）、`Dopa.ui.tierText`、プレイ画面の `data-reel` の並び（`config.player.stats` の順）、`tools/shot.mjs` の追加サイズ（play の 360x560）・`--dist`・`--out`・`--eval`。15節：仮のエンジンは M2 中に削除した（T-301 の前倒し、D-036） | PM |
| 2026-12-05 | 14節：`Dopa.sim` に `runJob`・`overviewJob`（Job の `step`・`done`・`total`・`finished`・`result`）、`schools`、`stage2Plan`、`stage2`、`stage1`、`judge` を足す。`opts.forcedSchoolsStrict`、`SimReport.extra` の中身、`tools/sim.mjs` の使い方、ブラウザの `?sim` を `overviewJob` で分けて進めること。16節：`sim.browser`（既定 1000人、`stepN`）、`sim.quantiles`（p95・p999）、`sim.sampleNames`・`autoPosition`・`entryBandEdges`・`boundaryWidth`・`topShares`・`cli`・`stage1`・`invariants`、`player.initialStatInteger`、`schools.clampTournamentFromYear`、`configPatches.reference` の中身（T-109） | PM |
| 2026-12-05 | 13節：保存（T-302・T-303）。localStorage を使う条件（URL に `screen`・`preset`・`selftest`・`sim` が1つもないときだけ）、`Dopa.ui.usesBrowserStorage`・`browserStorage`・`openStore`・`openBrowserStore`・`closeStore`・`persistStore`・`saveBackend`・`saveStatus`・`isPersisted`・`saveProblems`・`saveNote`・`memoryStorage`、`addPlayer` の戻り値に `persisted`、`removePlayer` は保存する、`ui.act` は結果を名鑑に足して保存する。自己テストの決まり（テスト用のキー `.selftest`）と `selftestPlay`・`selftestClick`。`screenBusy`（T-306）。`tools/shot.mjs` が撮影前に localStorage を消し、撮影後に残りがあれば NG にすること。D-039（読めなかった選手がいるときの控え `dopadama.v1.bak`）は T-309 で実装したら追記する | PM |
| 2026-12-05 | 5節：`newGame` の seed は有限の number だけ（D-042）。5節・9節：`validateName` の `error` に `'badChar'`（制御文字。`createPlayer` も `BAD_ACTION`）。11節：選手の形の検査に範囲（能力と総合0〜100、名前、経歴・tiers・特殊能力・チームメイトの長さ）を足す（D-042）。14節・16節：段階1の基準2で、片方だけ `minRouteCount` 未満の組は不合格（D-040）（T-308） | PM |
| 2026-12-05 | 13節：`Dopa.ui.nextStartSeed`（タイトルの「はじめる」の seed。`?seed=N` なら N, N+1, …、なければ null。D-043）、`selftestPlay` の「はじめる」は `nextStartSeed()` を使う。保存：`backupKeyOf`、`saveEmptyLines`、`saveStatus` の `backup`・`backupFailed`、`saveBackend.backup`、`memoryStorage` の `failSetKey`・`keys()`、`openStore` と `persistStore` の控えの手順（D-039：dropped>0 なら最初の上書きの前に元の文字列を `<key>.bak` に1回だけ書く。すでにあれば書かない。控えに失敗したら本体を上書きしない）、`saveProblems` の文、保存の見本（`roster:dropped-kept`・`roster:backupfail`・`result:over`・`create:badchar`）、自己テストの決まりに控えのキー。D-043 の「`?seed` 付きでは localStorage に保存しない」は T-406 で実装したら `usesBrowserStorage` の条件に追記する（T-309） | PM |
| 2026-12-05 | 13節：T-406・T-401・T-402。保存：localStorage を使わない条件に `seed`（D-043）、`isSeedOnly`、`closeStore(reason)`、`saveStatus.reason` の `'seed'`、`saveStatus.backupOld` と知らせの文、`isPersisted` は `reason: 'seed'` で false、控えの手順の 2 で `backupOld`、設定 `prefKeyOf`・`prefStorage`・`readPref`・`writePref`（キー `dopadama.v1.sound`）。画面の土台：`playFx.onResult` の info に `signal`・`freeze`、`playFx.skip`・`running`・`TIMING`・`timeline`・`freezeTime`・`landingEffect`・`zoneEvent`、演出中の `ui.screenBusy`。新設「演出（M4）」：目印 `.play[data-fx][data-fx-hold][data-fx-frozen][data-zone-status][data-zone-fx]`、`.reel[data-fx][data-fx-level]`、`.reel__roll`、`.pstat[data-fx]`、`.zone-banner[data-zone-banner]`、`.fx-flash[data-fx-flash][data-held][data-soft]`、`button.sound-toggle`、見本 `play:fx-*` と `ctx.fxFreeze`、`ui.fx`（flash・vibrate・celebrate・clear・reduced・BIG）、`ui.sound`（NAMES・unlock・play・muted・setMuted・toggleButton・ready・reset） | PM |
| 2026-12-05 | 14節：`stage2Plan` の `opts.nI9`（I9 の行は `max(nBig, nI9)` 人）、`tools/sim.mjs` の `--n-i9`。16節：`sim.cli.stage2.nI9: 500000`、★の決め方の規則と急成長新設の★を 3/2/1/2 から 3/3/2/2 に、`configPatches.reference` に D-045 の戻し（指名ライン 71/68/75/79、接待・超接待の補正 −10/−16、新設の練習1.2倍、新設の大会の確率、外れ年0.6倍）（T-501、D-045、D-047） | PM |
| 2026-12-06 | 13節：T-403・T-404。画面の土台に `playFx.ZONE_BANNER_MS`。演出（M4）：`.pstat[data-fx="wait"]` の間は伸びる前の値（D-046）、`.phud__overall` は全リールが止まるまで伸びる前の総合（D-049）。新設「画面の演出（M4、T-403・T-404）」：`ui.beats`（start・skip・running・mark・until・reel・reelTo・fromMarks・summary・REDUCE・SETTLE）、目印 `section[data-beats][data-fx][data-fx-beat][data-fx-shown][data-fx-frozen]`・`[data-fx-at]`・`[data-fx-on]`・`.fx-gone`・`.fx-lit`・`.fx-slam`／`.fx-fade`／`.fx-droop`・`[data-fx-until]`・`[data-primary][data-fx-skip]`、演出中の主ボタンは「早送り」でタップは早送り、`climax` の光・振動・音はタップでは出し `skip()` では出さない（D-050）、見本13個、長押しの早送り `ui.hold`（HOLD 350ms・10px・400ms、`.hold-ff`）、動きを減らす設定と `ui.forceMotion`・`ui.fxKind`・`ui.fxRestore`、自己テストの項目 | PM |
| 2026-12-06 | M6（D-053〜D-058、ユーザーの返事の反映）。4節：State に `ending`（Ending：`type` 'joined'・'retired'、`saved`、`stage`、`route`、`drafted`、`draftRank`、`draftAge`、`joinBonus`、`overall`、`refused`）。`result` は入団したときだけ SavedPlayer、引退は null。DraftResult から `team` を削除し `decision` を追加、`rank` は1〜6か null（育成なし）。5節：行動 `decideDraft`（`choice`：'join'・'refuse'・'retire'・'continue'）。6節：局面 `draftChoice`（pending `decideDraft`：`kind`・`drafted`・`rank`・`options`・`nextRoute`・`overall`・`threshold`・`joinBonus`）、流れの図。7節：ドラフトのあとの選択の流れ、入団時の伸び、社会人は自動、乱数の順番（球団の抽選をなくし、次の段階の候補は `decideDraft` で引く）、events の例。8節：`draftDecision`・`draftBonus` を追加、`draft` から `team` を削除、`routeDecided` に `reason`、`gameEnded` に `ending`・`saved`（`draftRank` から育成を削除）。9節：`toSavedPlayer` は引退で null。10節：`draftRankLabel` から育成を削除、`routeLabel` の「引退」は結果カード用に残す。11節：SavedPlayer は入団した選手だけ（`drafted` は常に true、`team` 削除、経歴の `draft.decision`）、伸びしろ補正の −5 を削除、形の検査に `drafted`・`draftRank`、古い保存データの読み替え、上限20。12節：`draft` 画面で選択を出す（新しい画面IDは作らない）、`result` の仮の状態は入団で終わったもの、見本の選手は入団した選手だけ、M6 の見本7個。13節：`ui.act` は `saved` のときだけ名鑑に足す。14節：`autoAction` の `decideDraft`（smart は指名なら入団・指名漏れなら進む、random は options から）、`playOne` の `saved` は引退で null、`undrafted.meanEval` は null。16節：`draft.teams`・`developmentLabel`・`potentialAdjust.undrafted` を削除、`draft.joinBonusByRank`・`sim.fixtureSearchMax` を追加、`save.maxPlayers` 20。名前と形は PM が決めた（dev-engine・dev-ui は T-601・T-602 で実装し、合わない点があれば PM に相談） | PM |
| 2026-12-06 | M6 の仕上げ（T-604。T-605・T-606 と D-056 の訂正・D-059 の反映）。4節：Ending に `joinGrowth`（モードの補正のあと、半減・上限の前。引退は null）、`joinBonus` は「モードの補正・半減・上限の前」。6節：draftChoice の pending に `joinGrowth`（画面の目安はこれ）。7節：入団時の伸びは「モードの成長の補正はかける。チームメイトと成長型はかけない」に直す（PO の決定。D-056 の文も直した）。8節：`draftBonus` に `mult`（モードの成長の補正）・`growth`（`amount × mult`）。12節：見本の追加（`draft:choice-confirm`・`draft:work-join`・`result:refused`・`school:refused`）と削除（`draft:development`・`draft:undrafted`・`draft:retired`）。13節：`ui.beats.start` は終わると `section` に `'fxend'` を送る、`ui.hold.releasedAt()`、`selftestPlay` の `opts.join` と戻り値の `tries`、新設「ドラフトのあとの選択と結果カード（M6、T-602・T-606）」：目印 `section.dr[data-step]`・`button[data-choice]`・`[data-confirm]`・`[data-armed]`・`[data-locked]`・`section.result[data-ending][data-drafted][data-saved]`・`.rbonus`、主ボタンは確かめの要らない方、演出の拍（`choice` など）、`ui.choiceGuard`（`GUARD`・`release`・`locked`。D-059）、`ui.gainText`・`ui.screenSettle`・`ui.findScene`（`opts.override`）・`ui.selftestBannedWords`、自己テストの項目 | PM |
| 2026-12-06 | M7（D-061〜D-065、ユーザーの3つの要望の反映）。3節：役の表示の名前を格に（id は残す）、段の名前は段階ごと。4節：`source: 'homeRun'` の説明。6節：`tournament` の pending に `format`・`title`（リーグ戦の `localName`・`nationalName` は前半・後半）。7節・8節：打球の名前を格に、`tournament` イベントに `format`・`title`。10節：`versionLabel`・`outcomeLabel`・`reelLine`・`tierLabel`・`tournamentFormat`。12節：M7 の見本6個（`play:catcher`・`play:velocity-miss`・`tournament:league-univ`・`league-work`・`league-champion`・`league-before`）。13節：`ui.tierText(tier, cls, stage)`・`ui.tierLabel(tier, stage)`、`selftestBannedWords` に打球の名前、新設「バージョン・リールの成績・リーグ戦（M7、T-702）」（`[data-version]`、`.reel__metric`・`.reel__value`・`[data-grade]`、上の帯のタグ、`section[data-format]`、段階を渡す所、自己テスト）。16節：`meta`、`slot.outcomes` の `label`・`mark`、`slot.reelStats`、`tournament.names` の `format`・`title`、`tournament.tierLabels`・`noTierLabel`。乱数・確率・伸び・保存データの形は変えない。名前と形は PM が決めた（dev-engine・dev-ui は T-701・T-702 で実装し、合わない点があれば PM に相談） | PM |
| 2026-12-06 | M7 の仕上げ（T-704。PO が受け入れた T-701 の実装との違いを反映、D-066）。10節：`reelLine` は `reelStats.byPosition[position][stat]` を一般に引く（なければ `byStat`）、`tierLabel` は範囲外の段で `undefined`。16節：`slot.reelStats.byPosition` の形を一般化。ほかに、エンジン内部の `tournament.names(stage)` の戻り値に `format`・`title` が増えた、見本の選手名は「ドパ美」（打球の名前を含む名前を避けた）。どちらも画面との約束は変えない | PM |
| 2026-12-06 | M8（D-067〜D-071、ユーザーの4つの要望の反映）。3節：チームメイトの相性の識別子。4節：TeammateEntry に `match`、`setup.prev`（`back` で戻る先の state）、`setup.teammateBonus` は相性のあとの合計。5節：`chooseTeammates` は同じ `id` が2人以上で `BAD_ACTION`、`state.teammateBonus` は相性のあとの合計、行動 `back`。6節：`create`・`teammates` の pending に `canBack: true`、画面の「‹」との対応、流れの図。7節：`back` は乱数を引かない、events は `wentBack`。8節：`teammatesJoined` の各人に `match`・`mult`・`baseBonus`（`bonus` は相性のあと）、`wentBack`。9節：`teammateMatch`・`teammateBonusTotalFor`・TeammateMatch、`teammateBonusTotal` は相性なしの合計として残す。10節：`teammateMatchLabel`・`bonusText`。11節：つながりの重複はそのまま読む、保存データの形と版は変えない。12節：M8 の見本（`teammates:picked` の変更、`teammates:match-batter`・`match-pitcher`・`cap`、`mode:back`、`create:back-input`・`back-result`）。13節：新設「チームメイトの相性・始めるまでの戻る・明るい配色（M8、T-802・T-803）」。14節：`teammateBonus` の意味、`tools/sim.mjs --big-bonus`。16節：`teammates.positionMatch`。名前と形は PM が決めた（dev-engine・dev-ui は T-801〜T-803 で実装し、合わない点があれば PM に相談） | PM |
| 2026-12-06 | M8 の仕上げ（T-805。PO が受け入れた T-801 の実装との違いを反映、D-072・D-073）。5節：`canBack` が true でも `setup.prev` がないときの `back` は `BAD_PHASE`。9節：`teammateMatch` は自分の `kind`・`position` か相手の保存データがないと Error。10節：`teammateMatchLabel` は知らない type をそのまま返す。14節：`--big-bonus` の出力の条件の文は「+9%」のまま固定で読み替えの注を出す、M8 の参考の値。ほかに、エンジン内部の `core.teammates.join(savedPlayers, player, config)`・`toEntry(saved, player, config)` の引数の形（内部なので約束は変えない）。`dist/index.html` の大きさの上限は 700KB（D-072 の案 (3)。`tools/check.mjs`）。画面との約束は変えない | PM |
| 2026-12-06 | M9（D-074〜D-078、ユーザーの4つの要望の反映。T-900）。3節：段階の高卒社会人は最長5年、`kids` に判定がある、立場の識別子（`regular`・`bench`・`out`）、ドラフトの種類の `draftYears`、終わり方の理由（`joined`・`quit`・`lastDraft`・`released`）。4節：Career と YearRecord に `role`（`regular` は `role === 'regular'` と同じ値で残す）、YearRecord に `release`、ReleaseCheck、StageRecord に `drafts`（`draft` は最後のもの）、DraftResult に `year`、Ending に `reason`・`release`（最初のドラフトの前の戦力外の `route`）、大会の実績は大会ごとのスカウト点（ベンチ入りは半分）の最大。5節：`decideDraft` の `continue` は高卒社会人では次の年へ。6節：`draft` の pending に `year`・`final`、`tournament` の pending に `role`、`draftChoice` は高卒社会人の3・4年目の指名漏れでも出る（`nextRoute: null`、`nextYear`、`release`）、流れの図、SchoolOffer に `growthOut`・`benchBase`・`roleChances`（`growthBench` はベンチ入り）。7節：立場の判定（小学でも出る、ベンチ入りは基準−8）、ベンチ入りも大会に出る、社会人の年の終わり（途中のドラフト、戦力外の判定、途中で終わるときの `stageEnded`）、乱数の順番（レギュラー → ベンチ入り → ゾーン → 当たり年。戦力外は引かない）、events の例。8節：`regularCheck` に `role`・`benchChance`・`benchSuccess`、`tournamentSkipped` の notRegular はベンチ外、`tournament` に `role`・`roleMult`・`scout`、`releaseCheck` を足す、`draft` に `year`、`draftDecision` に `year`、`gameEnded` に `reason`・`release`、`stageEnded` は途中で終わるときも出す。9節：`roleChances`・`releaseThreshold`、`draftChance` に `age`。10節：`roleLabel`・`endingLabel`、`gradeLabel` は社会人5年目まで。11節：経歴の任意の項目 `roles`・`drafts`、`draft` の `year`・`age`、伸びしろ補正は年齢ごと、古いデータの読み替え（`drafts` は `[draft]`、`roles` は null）、形と版は変えない、戦力外の記録は保存しない。12節：M9 の見本12個。13節：新設「立場・社会人の年数と戦力外・チームメイトの外し方（M9、T-912）」、M8 の重複の禁止の画面の形は D-077 で変更。14節：smart は高卒社会人の指名漏れでも続ける、`SimReport.extra` に `routesByAge`・`endings`・`released`・`roles`・`hsNationalWins.regularOnly`、I1〜I10 のしきい値は変えない、I10 は3ルートのまま（高卒社会人は参考）、I8・I9 はベンチ入りの大会も数える、`tools/sim.mjs` の表を足す、参照モードは M8 と同じ前提。16節：`timeline.stages.*.draftYears`、高卒社会人の `spins: 5`、`schools.roles`・`benchOffset`、`growthBench`（ベンチ入り）・`growthOut`、`kids.regularOffset: 0`・`regularBase.elementary: 15`、`tournament.bench`、`draft.linesByAge`、`teammates.potentialAdjustByAge`、`draft.release`、`draft.endingLabels`、`configPatches.reference` の M9 の戻し。名前と形は PM が決めた（dev-engine・dev-ui は T-910・T-912 で実装し、合わない点があれば PM に相談） | PM |
| 2026-12-06 | M9 の T-910 の実装との違い（PO が受け入れ、D-079。T-918 の準備で PM が記入）。7節：高卒社会人の3・4年目の入団では `stageEnded` を出さない、戦力外の基準にモードの補正。4節：ReleaseCheck の `threshold` はモードの補正のあと。9節：`releaseThreshold(stage, year, mode?, config?)`（`draft.release.modeShift`：接待 −6・超接待 −9、PO の決定）。10節：`endingLabel` の `quit` は「引退を選んだ」、`retired` を足した。11節：古い保存データ（M8 まで）には `parse` で `roles`・`drafts` を足さない（`parse` → `serialize` で元の文字列と同じ）、読む側は `Dopa.save.careerRoles`・`careerDrafts`。16節：`draft.lines.workHigh` 75、`draft.linesByAge.workHigh` 82・88、`draft.release.modeShift`、`draft.endingLabels`。ほかに、エンジン内部の `draft.decide` は year を省くとその段階の最初のドラフト（内部なので約束は変えない） | PM |
| 2026-12-06 | M9 の追加（テストプレイの反映 U1〜U11。D-080・D-081）。8節：`regularCheck` に `prevRole`、`spin` に `stage`・`year`・`grade`・`role`・`multInfo`。9節：`scoutOutlook`・ScoutOutlook。10節：`reelLine` に `role`（ベンチ外は「練習 ＜格＞」）と球速の「最速更新」の条件（km/h の表示が上がったときだけ）、`growthBreakdown`・`gainNote`・`abilityDescription`・`gradeShortLabel`・`stageWords`・`schoolTypeLabel`・`roleWarning`。12節：M9 の追加の見本（`tournament` の既定の変更、`tournament:league-before` の削除、`draft:low`・`school:warn`・`play:auto`・`play:breakdown`・`play:note`・`play:ability`・`play:outlook`・`play:outlook-work`・`play:zone-reel`・`school:work`・`teammates:seed`）。13節：新設「テストプレイの反映（M9 の追加、T-917・T-919）」、`selftestPlay` の `opts.mode` と戻り値 `byScreen`。16節：`scout.outlook`・`schools.roleWarnBelow`・`schools.namePool.suffixesByType`・`slot.reelStats.practiceMetric`・`slot.breakdownLabels`・`slot.gainNotes`・特殊能力の `description`・`timeline.gradeLabels.*.short`・`timeline.stageWords`。乱数・確率・伸び・保存データの形は変えない。名前と形は PM が決めた（dev-engine・dev-ui は T-918・T-917・T-919 で実装し、合わない点があれば PM に相談） | PM |
| 2026-12-06 | M9 の T-911（QA）の申し送りと PO の決定の反映（D-082・D-083。PM）。4節：高卒社会人の3・4年目に入団したときの `tournamentScout` は null のまま（大会の実績は `draft.scout.tournament`）。10節：`roleLabel(null)`・`endingLabel(null)` を呼ばない注記。13節：U2 の指名漏れの進むボタンは `level` によらず全ドラフトで最初から、U3 のスピンのボタンに `touch-action: none`（ボタンの上で押したときだけスピン、外ではスクロール）、結果カードの大会の実績の出どころ。9節・16節：`scout.outlook`・`schools.roleWarnBelow` を PO が受け入れた値に。確認だけ（すでに反映済み）：`releaseThreshold` のモードの補正（9節・16節）、`endingLabels.quit`・`retired`（16節）、`Dopa.save.careerRoles`・`careerDrafts`（11節） |
| 2026-12-06 | M9 の PO の決定の反映（D-084。PM）。8節：`regularCheck` に `roleChances`（判定の前の立場の確率。T-921）、`spin` の `multInfo` に `growthTypeRevealed`（T-921）。10節：`growthBreakdown` の行に `hidden`（成長型がまだ分かっていない年の成長型の行。`mult` は内部の値のまま。T-921）。12節：見本 `play:breakdown-early`（T-919）。13節「テストプレイの反映」：U4 の成長型の「？」、年の初めの発表の確率（「レギュラー X%」「ベンチ入り以上 Y%」）、戦力外の知らせは T-912 の形、U9 のドラフトの結果から指名ラインの数をなくす、自己テストの追加とコントラストの測る時刻。乱数・確率・伸び・保存データの形は変えない | PM |
| 2026-12-06 | M9 の仕上げ（T-915。T-914 の QA 合格と PO の決定 D-088〜D-093 の反映。PM）。8節・9節・10節：T-918・T-921 のエンジンの追加（`spin` の `stage`・`year`・`grade`・`role`・`multInfo`〔`growthTypeRevealed` を含む〕、`regularCheck` の `prevRole`・`roleChances`、`scoutOutlook`、`growthBreakdown` の `hidden`・`gainNote`・`abilityDescription`・`gradeShortLabel`・`stageWords`・`schoolTypeLabel`・`roleWarning`・`reelLine` の `role`）が実装と一致することを確かめた（足すものなし。T-914 の QA も一致を確認）。12節：M9 の追加で dev-ui が足した `Dopa.ui` の口（`tip`・`textSizeProblems`・`textLabelSelector`・`playAuto`・`schoolConfirm`・`draftLevelOf`・`regularChances`・`hasYearAnnouncement`・`announcedCheck`・`playHud`・`waitAnimations`）と使う見本。13節：U4 の内訳の注は成長型を伏せた年だけ（D-092）、U6 の項目名は 12px 以上で可（D-090）、U10 の動きを減らす設定の帯の位置とケガの札との重なりの受け入れ（D-088・D-089）、`tools/shot.mjs` の全体の上限 1800秒（D-091） | PM |
| 2026-12-06 | M10「入力の手間を減らす」（T-1000、D-095。PM 承認）。9節：`randomName(seed, avoid?, config?)`（おまかせの名前。自分専用の乱数で、state と `state.rng` に触らない）。10節：`reelLine(reel, position, role?, stage?, config?)`（段階ごとの物差し。数を数える指標だけ `byStage` から引く。段階のないときの `byStat` は高校の物差し）。11節：前回の設定 LastSetup（キー `dopadama.v1.last`、`v: 1`）と `lastSetupOf`・`parseLastSetup`・`serializeLastSetup`・`lastTeammates`。12節：M10 の見本9個と見本の名前（8文字、`?name=long`）。13節：おまかせ・前回と同じ設定・物差し・名前の折れ（`[data-name]`、`nameFitProblems`・`nameSeed`・`readLastSetup`・`writeLastSetup`・`startWithLast`、`tools/shot.mjs --name long`）と自己テストの項目。16節：`player.namePool`・`slot.reelStats.byStage`・`byStat` の値の変更・`save.lastSetup`。PO の決定（付録：T-1000 の P1〜P7）が推奨と違えば、PM が決定のあとで直す | PM |
| 2026-12-06 | M10 の T-1001・T-1002 の実装との照合（T-1003 の QA 合格のあと。PM）。9節：`randomName` の乱数を引く順（姓 → 名）、avoid は前後の空白を除いて比べ、文字列でない値は無視する、`randomName(1)`〜`(5)` の例。11節：`parseLastSetup` は文字列でない値を `'shape'`、判定の順は「文字列か → JSON → object か → `v` → 中身」、チームメイトの id は `makeId` の形だけ、`lastSetupOf` は往復できないとき null。12節：おまかせの名前の例を9節へ。13節：`Dopa.ui.nameEl` と `data-name` の値（`clip`・`fit`・`inline`）、`nameFitProblems` の調べる中身。16節：社会人の表は `workHigh` と `workUniv` で同じ値。どれも PO が受け入れた細部（D-097） | PM |
| 2026-12-07 | M10 の仕上げ（T-1006。T-1004 の実装と T-1005 の QA 合格、PO の決定 D-100〜D-104 の反映。PM）。12節：M10 の見本6つ（`create:omakase`・`title:last`・`create:last`・`teammates:last`・`play:kids-stats`・`play:work-stats`）の中身を実装に合わせた。13節：タイトルの中身の1行の形（チームメイト0人は「ひとり」）、壊れた `teammates` は `[]` として読んでボタンを「…・ひとり」で出す（「ボタンが出ない」を直した。D-100）、UI の口 `ui.readLastSetup`・`writeLastSetup`・`startWithLast`・`lastGame`・`lastRun`・`nameSeed`・`lastStorage` の表、自己テスト `selftest-m10.js` の4項目 | PM |
| 2026-12-07 | M11「ストレスを減らす」（T-1100、D-107〜D-111。PM 承認）。**エンジンの局面・行動・イベントの流れは変えない**（V2 の大会も画面が `playTournament` を自動で送る）。8節：`spin` に `playsGames`（V6）。9節：`refuseOutlook`・`continueOutlook`（V8、D-110）。10節：`velocityKmh(v, stage?, config?)`（V5）、`reelLine` のランクずらし・`role: 'none'`・ベンチ入り半分（V4・V6）、`titles`・`recordUpdates`（V9、D-109）。11節：`Dopa.save.rosterRecords`（V9。新しい保存のキーは作らない）。13節：M11 の節（成果物の2枚〔D-108〕、V1 の最下段の主ボタンと `bottomActionProblems`、V2 の大会の1タップ化、V3 の空のまとめを飛ばす、V4〜V7 の画面、V8 の見込み、V9 の記録と称号、V10 の幅320px）。16節：M11 の config（`player.velocity.byStage`、`slot.reelStats.rankShift`・`countedStats`・`benchHalf`・ことばの直し、`schools.namePool.suffixesByType`、`draft.refuseOutlook`・`outlookSilentBelow`、`result.titles`）。調整の対象の値は変えず、`node tools/sim.mjs` の出力は M10 と同じに保つ | PM |
| 2026-12-08 | M12「ゲームの仕組みの再点検」（T-1200、D-112。PM 承認）。**エンジンの局面・行動・イベントの流れと規則は変えない**。8節：`spin` に `zoneYears`（スピンした年のゾーンの年数。乱数を引かない）。9節：`randomName` の `avoid` に文字列の配列（集合として扱う。同じ名前を出さない・使われていない姓を先に選ぶ・同じ seed と avoid なら同じ名前・state に触らない。配列は config として読まない。引き方の細部は T-1201 のあと T-1204 で書く）。13節：M12 の節（Z1 札と台の光はスピンした年の値で、帯の時刻に次の年へ、Z2 ゾーンの知らせはどの道筋でも同じ帯で1回、Z3 再突入、`playFx.zoneNotice`、N1・N3 おまかせの avoid に名鑑の名前）。16節：`player.namePool` を姓80・名60。`node tools/sim.mjs` の出力は M11 と同じに保つ | PM |
| 2026-12-09 | M12 の T-1201・T-1202 の実装との照合（T-1204。T-1203 の QA 合格のあと。PM）。9節：`randomName` の引き方（乱数はいつも2回、姓は「使われていない姓」の候補から、名は全部から）と順送り（名の番号を進め、一周したら候補の次の姓、なければ全部の姓、それでもなければ引いた名前のまま）。M10 の段落の「名の番号を1つ進める」をこれに置き換えた（文字列1つの avoid は要素1つの配列と同じ）。例を M12 の材料に（`randomName(1)`〜`(5)` は「捕川ひなた」「直球寺空」「捕野陸」「振川葵」「海球航平」、`randomName(1, '捕川ひなた')` は「捕沢ひなた」）。12節：M12 の見本9つ（`play:zone-last-spin`・`zone-last-landed`・`zone-first-spin`・`zone-first`・`zone-aftertour`・`zone-auto`・`zone-reenter`、`regular:zone-reenter`、`create:omakase-roster`）。13節：M12 の口（`ui.playFx.zoneText`・`zoneBanner`・`zoneBanners`・`zoneBannerMs`・`zoneSeen`・`markZoneSeen`、`ui.playHud.spinZoneOf`・`showNext`・`news`、`ui.playAuto.AUTO.zoneWaitMax`、`ui.omakaseAvoid`・`ui.omakaseRoster`）と DOM の目印（`.play[data-zone-hud]`・`.zone-banner[data-zone-via]`）、自己テスト `selftest-m12.js` の4項目、発表の画面へ進む年はスピンのあとに帯を出さない（M11 までは2回出ていた。PO の判断 D-113 (1)） | PM |
| 2026-12-09 | M13「改善 Issue の反映（#9〜#14）」（T-1300、D-114〜D-126。PM 承認）。**エンジンの局面・行動・乱数は変えない**（sim の出力は M13 の前の HEAD と同じ）。4節：Career に `zoneRun`（W5）。8節：`zone` の end に `summary`（W5）。9節：`recommendTeammates`・RecommendResult（W1）。10節：`sortTeammates`・`teammateFilters`・`teammateFilterMatch`（W1）、`shareText`（W4）。13節：M13 の節（W1 の絞り込みとおすすめ、W2 の音の復帰と全画面の音のボタン・`soundButtonProblems`、W3 の `data-one-screen`・`oneScreenProblems`・低い高さの撮影、W4 の `ui.share`・共有の文と画像、W5・W6 の演出の決まり）。16節：M13 の config（`teammates.filters`・`filterEmpty`・`recommendLabel`、`share.titleText`・`resultTexts`・`hashtag`） | PM |
| 2026-12-09 | M13 の T-1302・T-1303 の実装との照合（T-1304 の QA 合格のあと。PM）。9節：`recommendTeammates` の `inheritCount` を各人の min(候補の数, `teammates.inherit.maxPerTeammate`) の和に直す（D-127。D-121 の上書き）、引数の読み方（`max` の小数・数でない値、config は `max` の位置の object）、`abilities` のない自分、辞書順の短い列、同じ id の除外は `recommendTeammates` だけ、`TIE_EPS` の置き場所。10節：`sortTeammates` の `createdAt` のない選手と同じ id、`teammateFilterMatch` の `positions` のない区分と object でない選手。13節 M13 の W2：`ui.head`・`ui.statusBar(state, opts)` の `opts.sound`、プレイの立場の札が帯の2行目の左へ、音のボタンの `data-fx-pass="on"`、`pointerdown`・`pageshow`・離れたときの `suspend`、自己テストの口 `ui.sound.status()`・`gesture(e)`・`visibility()`、既知の課題（`ui.sound.play` が `'suspended'` でも鳴らしたことにする。T-1305 で直す） | PM |
| 2026-12-09 | M13 の T-1305・T-1306 の実装との照合（T-1307 の QA 合格のあと。PM。D-128・D-129）。4節：`zoneRun` を作る・足す・写すのはエンジン内部の `core.zone.newRun`・`addSpin`・`summaryOf`（UI は使わない）。10節：`shareText` を実装に合わせた（`titleText`・`resultTexts` にハッシュタグを入れず `shareText` が「 」＋`hashtag` を付ける、`reason` のない古い形の `retired`、`{age}`・`{grade}`、総合とランクは結果カードと同じ値〔入団は `result.overall`、引退は `overall(stats)`、`statValue` と `rank`〕、守備位置は投手なら「投手」だけ、`'title'` は state を読まない、Error の文）。13節 M13 の W1：`recommendTeammates` に `pending.max` を渡す、`.tm__filters`・`[data-filter-empty]`・`.tm__recommend`、見本 `teammates:filter-infield`・`filter-empty`・`recommend` と見本だけの `ctx.filter`・`ctx.recommend`、自己テストの項目。13節 M13 の W2：`ui.sound.play` は `'running'` でない土台では鳴らさず積まない、例外（再開を頼んでから `RESUME_PLAY_MS` 300ms 未満・同じ土台・`'closed'` でない。離れたときと `drop` で消す。`ui.sound.RESUME_PLAY_MS`）、既知の課題を解決済みに。16節：`share.titleText`・`resultTexts`（`retired` を足し、5つの文） | PM |
| 2026-12-09 | M13 の T-1308 の実装との照合（T-1309 の QA 合格のあと。PM。D-130・D-131）。13節 M13 の W3：結果カードの例外（全部が収まるのは高さ 844px 以上、それ未満は見出し・結果の段・下のボタンの列がいつも見える。D-130）、`data-one-screen` の付く画面、`ui.ONE_SCREEN`・`ui.oneScreenMinHeight()`、壊す検査5つ、詰める段（高さ 900px 以下）と注 11px は幅 360px 未満だけ、結果カードの `.rbonus` を `.rcard__outcome.rbonus` に移した、`ui.head` の `--head-len`・`--sub-len`、`EXTRA_SIZES`、`data-note` にした要素の一覧と QA の判定（`p.warn` は T-1310 で本文に戻す）、境のあふれの扱い（D-131） | PM |
| 2026-12-09 | M13 の T-1310 の実装との照合（T-1311 の QA 合格のあと。PM。D-132・D-133）。13節 M13 の W4：`ui.share` の口（`button`・`press`〔戻り値 `{ mode, data, done }`〕・`prepare`・`prepared`・`drawCard`・`drawProblems`・`pageUrl`・`text`・`copy`・`canAttach`・`isAbort`・`available`・`canCopy`・`canSave`・`toast`・`openPanel`・`closePanel`・`preview`・`setEnv`・`getEnv`・`holdToast`・`release`・`WIDTH`・`HEIGHT`・`FILE_NAME`）、写す文は「文＋改行＋URL」、share に `title` を入れない、画像の保存は保存の窓の中だけ、画像に入れたもの・入れなかったもの、共有ボタンの置き場所、`ui.head` の `opts.extra`、`ui.resultView(state)`・`ui.careerDraftText(d, repeat)`、見本 `title:share`・`result:share-image`・`share-image-long`・`share-image-retired`・`share-copy`、自己テストの名前と既知の抜け、D-131 の直しと範囲外の2つ | PM |
| 2026-12-09 | M13 の T-1312 の実装との照合（T-1313 の QA 合格のあと。PM。D-134〜D-137）。13節 M13 の W5：新しい部品 `ui.playShow`（`src/ui/play-show.js`・`src/styles/show.css`）の口、`ui.playFx` に足したもの（`expectColors(id, mode)`・`colorAt`・`landingShow`・`spinYears`・`zoneTease`・`zoneOpts`）、見本の止める時刻の名前、`ZONE_BANNER_MS` が演出の長さに変わったこと、`skip()`・`ui.fx.clear` が見せ場も消すこと、`ui.playHud.zoneFlag`、目印、見本の一覧、自己テストのファイルの移動。13節の目印の表：`.zone-banner` をなくした（D-135） |
| 2026-12-09 | M13 の T-1314 の実装との照合（T-1315 の QA 合格のあと。PM。D-138・D-139）。13節 M13 の W6：上乗せの判断は `state.mode`（`ui.playShow.vx`・`VX_MODE`）、`ui.playShow` の `PRAISE`・`CONFETTI`・`MS.*.big`、`ui.playFx` の `expectColors` の超接待の大の青・`VX_GLOW_MS`・`timeline` の3つ目の引数と `glowFrom`・`vxShow`・`showsOver`（同時に出る見せ場は1つ）、音 `cheer`、目印、見本8つ、自己テスト `selftest-w6.js`（4件、壊すと気づく9つ）。大会の画面の前からあるはみ出し（T-1319）は約束を変えない | PM |
| 2026-12-09 | M13 の仕上げ（T-1318。T-1317 の QA 合格のあと。PM。D-140〜D-143）。13節の土台の表・目印の表・「縦の検査」：`fitProblems` が `[data-fit-body]` の本体の下へのはみ出しを返す（T-1319）。自己テストの `last`（`runSelfTest` が最後に回す）。13節 M13：見出しに T-1319・T-1320・T-1316、(T-1319) 大会の画面の最後の形の収まり（`data-fit-body`、詰め方、見本 `tournament:champion-bench`・`league-champion-bench`、自己テスト）、(T-1320) 時計の番号の決まり・`selftest-clock.js` と `ui.clockWatch`・リールの文字の色（`var(--oc-ink)`）・高さ 560px 未満のプレイ画面、(T-1316) e2e の4環境（`chromium-375x553` を足した）・`index.test.html`・`DOPA_E2E_APP`・ブラウザの置き場、M13 の終わりの値。13節 M11 の成果物とビルドに D-137 の注 | PM |
| 2026-12-09 | main の M12「ゲームの仕組みの再点検」のマージ（T-1324、D-145。PM 承認。T-1321 の実装から PM が記入）。M12 の約束（8節 `spin` の `zoneYears`、9節 `randomName` の `avoid` の配列と引き方、12節 M12 の見本、13節「ゲームの仕組みの再点検（M12）」、16節 `player.namePool` の姓80・名60）と M13 の約束を両方残した。**ドパゾーンの見せ方は M13 の W5 の中央の演出を正とし、M12 の Z1〜Z3 をその上で守る形に寄せた**（企画書「M12 との合わせ方」）。13節 M12：Z1 の口は main の形（`ui.playHud.spinZoneOf`・`showNext`・`.play[data-zone-hud="spin"]`）に1つにまとめ、切り替えの時刻は W5 の結果を出す瞬間（`revealZone`。演出のない年は止まりきったとき）、見本は `'zone'` の時刻だけ次の年、`'landed'` の絵も出来事の行を隠す（`data-zone-wait`）、札は1年目も「ドパゾーン 1年目」。Z2 は `ui.playFx.zoneNotice`（`summary` を足した）の1か所と `ui.playShow` の1つの印（`seen`・`markSeen`）で、スピンのあとは中央の演出（次が `regular` なら出さない・同じ events で出さない）、スピンでない step のあとは `ui.playShow.arrive(root, ctx, notice)`（3つ目は知らせ、戻り値は演出の長さ、`ctx.zoneHold`、`regular` のときは呼ばない）、押しっぱなしは演出が消えるまで待つ（`AUTO.zoneWaitMax`）、確認用の URL では印と arrive を動かさない（D-134 (1)(a)）。Z3 は `status: 'reenter'` の「ドパゾーン再突入!!」（煽りは継続・終了と同じ、音と振動と超接待の上乗せは突入と同じ。長さは煽りあり 2,880ms・なし 2,400ms。`ZONE_BANNER_MS.reenter` normal 2880・reduce 1200）。発表の画面と出来事の行の文は「ドパゾーン再突入！」のまま。口の一覧を「残した・変えた・なくした」で整理：足した・変えた口 `ui.playShow.arrive`・`seen`・`zoneLog`・`zoneMs`・`WORDS.reenter`、`.fxo--zone[data-zone-via]`・`.fxo[data-show="reenter"]`、`ui.playFx.zoneTease`（reenter も煽る）・`spinYears`（`spin.zoneYears` を使う）、play-fx の info の `onZoneShow`（内部）。なくした口 `ui.playFx.zoneBanner`・`zoneBanners`・`zoneBannerMs`・`zoneSeen`・`markZoneSeen`・`ZONE_SOUND`、`.zone-banner`・`[data-zone-via]` の帯、`[data-flag="zone-spin"]`、年数なしの「ドパゾーン」の札。自己テストは `selftest-m12.js` の4項目（Z1・Z2 の題名を W5 に合わせた）、main の末尾の自己テストは `selftest-play.js`・`selftest-playfx.js` へ。8節 `zone` の注（再突入の知らせの summary）、12節 M12 の見本の説明、13節の土台の表（`ZONE_BANNER_MS`・`.play[data-zone-status]`・`.zone-banner`）、動きを減らす設定の文、M13 の W5 の口と目印（`arrive` の引数、`zone-spin` をなくした）も合わせた | PM |
| 2026-12-10 | main のマージの e2e（T-1326）で見つかったゲーム側の直し（T-1321 の続き、D-145 (7)。PM 承認）を写した。13節 M12：`Dopa.ui.playShow.zoneLog` の記録に `at`（演出を出した時刻）を足した。期待度の色の台の縁取りを `--fx-ring` にまとめ、ゾーンでない年も溜めの間は台を縁取る（ゾーン中の台は変えない）。13節 M13 の W5 の目印に注 | PM |
| 2026-12-13 | M14「改善 Issue の反映（#17〜#21）」（T-1400、D-146〜D-155。PM 承認）。**バランスは動く**（X4・X5）。新しい18節：状態（`setup.draws`・`setup.rerolls`・`player.breakthroughs`・YearRecord の `breakthrough`）、行動 `reroll` と pending の `rerollsLeft`・`rerollsMax`、`back` は `setup.draws` を持ち越す、イベント `playerRerolled`・`breakthrough`、`statCapOf`、ランク SS、`gainNote` の cap、球速の上限170、`Dopa.save.isFull`・`replacePlayer`、SavedPlayer の `v: 2`、画面 `rosterFull`、画面と自己テストの約束、sim の「M14 の目標」、config の M14 | PM |
| 2026-12-13 | M14 の T-1401 の実装との照合（T-1402 の QA 合格のあと。PM。D-156）。18.1・18.2：PO の決定 D-156 で戻るの決まりを直した（`setup.draws` は `reroll` のときだけ進み、`back` は `draws`・`rerolls` を持ち越す、`createPlayer` は番号を進めない、`rerollsLeft = max − rerolls`、戻って同じ入力なら同じ選手）。18.3：`playerRerolled.draw` は引き直したあとの番号。18.9・18.10：参考の「4回引いていちばんよいもの」の名前（`sim.rerollBest`、`sim.cli.stage2.nRerollBest`、`playOne` の `opts.rerollBest`、`stage2Plan().rerollBest`、`SimReport.extra.rerollBest`、`--n-reroll-best`） | PM |
| 2026-12-13 | M14 の T-1403 の実装との照合（T-1404 の QA 合格のあと。PM。D-157）。18.1：突破しないときは `breakthroughs` のキーを足さない。18.3：`core.tournament.breakthroughOf` と `play` の戻り値の `breakthrough`。18.4：rng の要約で YearRecord の `breakthrough` も除く。18.5：`gainNote(kind, mode, cap?, config?)`。18.9：`sim.m14Goals`、行の番号 X4a・X4b・X5、`stage2().goals`、`SimReport.extra.breakthrough`、PlayerRecord の `breaks`。18.10：`minTier` は3のまま | PM |
| 2026-12-13 | M14 の T-1405 の実装との照合（T-1406 の QA 合格のあと。PM。D-158）。18.9：`SimReport.extra.breakthrough.byStage`（段階ごとの `{ events, stats }`）。18.10：調整の値（`statCap` 100・100、`growthMult` 0.87・0.70、接待の `draftLineShift` −8） | PM |
| 2026-12-13 | M14 の T-1407 の実装との照合（T-1409 の QA 合格のあと。PM。D-159・D-160）。18.8：保存の分かれの口（`ui.needsFullChoice`・`ui.pendingSave`・`ui.awaitingFullChoice`・`ui.saveChoice`・`ui.replacePlayer`）、2回押しの時間（`ui.choiceGuard.GUARD`）、`data-confirm-foot`、見本7つの名前 | PM |
| 2026-12-13 | M14 の T-1410 の実装との照合（T-1412 の QA 合格のあと。PM。D-161）。18.8 の X3：「あと3回」の文と `data-left`、`.foot--row`、素質のリール `.greel`、拍の名前、印（`data-draw-level`・`data-fx-color`・`.stat--reel`・`.sroll`・`.tag--growth`）、口 `ui.drawFx`、見本6つの名前 | PM |
| 2026-12-13 | M14 の仕上げ（T-1417。T-1415・T-1416 の QA 合格のあと。PM。D-162・D-163）。18節の見出しを T-1400〜T-1417・D-146〜D-163 に。18.3：`minTier` 3 の意味（トーナメントは全国ベスト8以上、リーグ戦はリーグ優勝以上。D-162）。18.8：T-1413 の細部（SS の色の変数と `.rank--SS`、結果カードの文の `text-wrap: pretty`・`.nobr`、「限界突破！」の置き場所と動きを減らす設定の450ms、`ui.breakthroughScene`・`ui.ssResultScene`・`ui.ssPlayer`、見本の名前、e2e の見本223件） | PM |
| 2026-12-15 | スマホで触ったときの文字選択とズームを止める（T-1419。D-164。PM）。13節の長押しの節：文字選択と長押しメニューを演出中だけでなくアプリ全体で止める形に直し、`touch-action`・viewport・`Dopa.ui.blockZoom`・`Dopa.ui.zoomGuard`・自己テストの行を足した |
| 2026-12-16 | M15 の計画（T-1500。D-165〜D-172。PM）。19節「M15 の約束」を足す：Y2 の小学の学年ごとの基準・小学だけの幅（暫定）・ベンチ入りの基準、判定の関数の5番目の引数 `opts`（`year`・`mode`）、小学の大会を小1から毎年（小1〜小5はレギュラーだけ。`benchTournamentFromYear`）、Y3 の候補4つ（`offerOrder`）、Y4 の部費ガチャ5段階（`jackpot`・`good`・`normal`・`bust`・`bigBust`）と `poorLuck.probs`、Y5 の `modes.veryEasy.luck`（基準・大会のいちばん下の段・部費の確率）、Y1 の発表を出す決まり、`regular` 画面のガチャ、4枚のカード、自己テスト、M15 の目標の表、参照モードの固定 | PM |
| 2026-12-16 | M15 の仕上げ（T-1512。T-1510・T-1511 の QA 合格のあと。PM。D-177・D-178）。19節の見出しを T-1500〜T-1516・D-165〜D-178 に。19.1：小学の基準・幅・ベンチ入りの基準の値、部費ガチャの倍率（大当たり 2.0・ハズレ 0.45）、`playsGames` の扱い、調整で動いた値（`growthMult`・`draftLineShift`・`draft.lines`・`tournament.dist.elite`）。19.4：見本の名前（`regular:kids-bench`・`tournament:kids` ほか）。19.5：`ui.gacha`（`benchNoTourFrom`）、小1〜小5のベンチ入りの年の文、`ui.veryEasyLuckWords`・`ui.veryEasyLuckNodes`、`.nobr` の折れ方（自己テストは見ていない）。19.6：`stage2` の戻り値と `m15Goals` の形、PlayerRecord の `genius`・`kidsRoles`・`kidsYears`・`kidsTours`・`tierCode`・`luckCode`、`SimReport.extra.m15`、**`judge.I6` の上位5%の幅 `topTolerance` と返す値**（T-1516、D-177）。19.7：実装の値の表と `sim.invariants.I6.topTolerance` | PM |
| 2026-12-19 | M16 の計画（T-1600。D-181〜D-187。PM。シニアPMの確認は割り当て表の回0）。20節「M16 の約束」を足す：Q1 の引き直しの上限なし（`reroll.max: null`、pending の `rerolls`・`canReroll`、`playerRerolled.left` が null）と「演出なし」の pref `drawFx`・タップで飛ばす・連打、Q2 の成長ボーナスの上限なし（`bonusCap: null`、`clampBonus`、SS +6%、`teammateBonusMax`、+25%・+36% の参考の行）、Q3 のゾーンの年の保証（`zone.guaranteeTripleOrBetter`、乱数の順、spin の `zoneBoost`）、Q4 の特殊能力の上限なし（`abilities.maxCount: null`、保存データの長さの検査）、M16 の目標（Q3 のゾーンの年の当たり）、参照モードの固定 | PM |
| 2026-12-19 | M16 の回0（シニアPMの確認）の反映（T-1600 の追記。D-188・D-189。PO が推奨の選択肢 A を採った。企画書 c7d1ec5。PM）。20節：冒頭に「上限なし（null）の読み方の決まり」（`bonusCap`・`abilities.maxCount`・`reroll.max` を直接読むのは補助関数だけ、直す所の一覧。`tournament.js` の自前の `clampBonus` を含む）。20.1：(Q1) `rerollInfo` の案と `player.reroll.guardAfterGeniusMs`、(Q2) 大会の `clampBonus` と `distFor`・`upperMult` の +36% の単体テスト、`--big-bonus` の範囲、(Q3) 候補に「特大以上の重みの和が0より大きい」を足す・候補が1本でも乱数を3つ引く・`stats[stat]` も置き換える、(Q4) `isFull`・`lengthLimit` の案。20.3：前の版との互換の検証と控えの限界。20.4：M16 の目標の「上限に届いていない」はスピンの前の値と上限で数える、参考の表に保証のリールの伸びの平均と +3 未満の割合（PlayerRecord の `zoneBoostGainSum`・`zoneBoostSmall`）、Q4 は sim で動かない限界、X5 の上限 4%（`sim.m14Goals.breakthrough.max: 0.04`）。20.5：「演出なし（`drawFx` が `'off'`）」の言葉と `ui.drawFx` の取り違えの注意、見本は引数で作る、天才型の直後の守り、回っている間のタップの決まり、null で壊れる画面の手当ての一覧（T-1605）。20.6：2行足す | PM（PO の判断。D-189 は暫定） |
| 2026-12-20 | M16 の仕上げ（T-1612。T-1611 の QA 合格のあと。PM。D-195）。20節の見出しを T-1600〜T-1614・D-181〜D-195 に。冒頭：補助関数の名前（`core.game.rerollInfo`・`core.teammates.bonusLimit`・`core.abilities.isFull`・`lengthLimit`）と直した所の表は記録として残す。20.1：`rerollInfo(s, C, rerolls?)`、`bonusLimit`・`bonusRangeMax`・`teammateBonusMax`（0.36、参照モード 0.315）、大会の `clampBonus` は `core.teammates.clampBonus` を呼ぶ、`core.slot.zoneCandidates`、`isFull`・`lengthLimit` の形。20.4：Q3 の対象の年が0なら不合格、`stage2` の `m16Goals` の形、`config.sim.m16Reference`、`stage2Plan().reference`、`SimReport.extra.m16` の形、PlayerRecord の `zoneGainSum`、T-1611 の測った値、`--stage1` の結果と X5 の値。20.5：見本の名前（`create:reroll-many`・`nofx`・`nofx-genius`、`teammates:bonus-max`、`play:crowded`、各画面の `abilities`、`roster:detail-abilities`・`detail-long`）、口と目印（`ui.drawPref`、`.fx-switch`、`[data-draw-quick]`、`.create__reroll[data-rerolls]`、`[data-guard]`、`[data-fx-pass]`、`ui.abilityChips` の畳み〔4つ＋「ほか◯つ」〕、名鑑の詳しい表示のスクロール）。20.6：実装の値（T-1603 の指名ライン・成長の補正・部費ガチャ、`sim.m16Reference`、変えない値）。19.1・19.7：`schools.poorLuck` を D-192 の値（通常の期待値 0.9375）に、`modes.veryEasy.luck` の部費の期待値を 1.164 に直した（前の「1.14」はもとから古い値）。19.7 の成長の補正・指名ラインの行に M16 で変えたことを足した | PM |
| 2026-12-20 | M17 の計画（T-1700。D-198。PM）。21節「M17 の約束」を足す：版の正は `config.meta.version`（形 `^\d+\.\d+(\.\d+)?$`、0.1 → 0.2）、build が本番の `<head>` に `<meta name="dopa-version">` をちょうど1つ（版は config から読む・直書きしない）、タイトルのシリーズの案内（`ui.series.HOSTS`・`TEXT`・`HREF`・`kind(hostname)`・`node(kind)`、`ctx.seriesHost` で見本が上書き、見本 `title:series-link`・`title:moved`、自己テスト）、e2e の基準画像の範囲 | PM |
| 2026-12-20 | M17 の仕上げ（T-1706。T-1705 の QA 合格のあと。PM。D-199）。21節を実装に合わせた：目印 `<!-- @@DOPA_VERSION_META@@ -->` と検査用の1枚にも meta、`node:vm` で config を読む、ビルドを止める条件、`tests/static/version-sync.test.js`、`src/ui/series.js` の置き場所と要素の形（`title__series--link`・`--moved`・`span.nobr`）、`seriesHost(ctx)` の `ctx.params.preset` から引く補助（`SERIES_PRESETS`）、自己テストの3項目、e2e の結果（242件・基準画像24枚）、本番の残り 385 バイト | PM |

## 18. M14 の約束（X1〜X5。T-1400〜T-1417、D-146〜D-163。PM 承認）

企画書「画面構成・UI ＞ 改善の反映（M14。GitHub の Issue #17〜#21）」の X1〜X5。M13 と違い**バランスは動く**（X4・X5。D-146 (2)）。ただし X1〜X3 の変更は、引き直さない選手について同じシードで同じ結果（乱数の並び・events・state の値は M14 の前と同じ。足したキーを除く）。下の値の初期値は config（16節の表の書き方）に置き、T-1405 の調整で変えた値は T-1417 で PM がここに写す。

### 18.1 状態（4節への追加）

| 置き場所 | 中身 |
| --- | --- |
| `state.setup.draws`（X3） | 抽選の番号（乱数の列の番号）。`newGame` で0。**`reroll` のときだけ +1**（`createPlayer` では進めない）。`back` で戻っても戻る前の値を持ち越す（D-156。D-150 (4) を上書き）。キーのない古い state は0と読む |
| `state.setup.rerolls`（X3） | この1プレイで使った引き直しの回数（0〜`config.player.reroll.max`）。`newGame` で0、`reroll` で +1。`createPlayer` でも `back` でも**戻らない**（戻る前の値を持ち越す。D-156）。いまは `setup.draws` といつも同じ値だが、意味が違うのでキーは2つ（D-156 (4)）。キーのない古い state は0と読む |
| `state.player.breakthroughs`（X5） | 突破した能力の識別子の配列（起きた順）。`createPlayer` で `[]`。キーのない古い state は `[]` と読む（`core.slot.breakthroughsOf`）。突破の起きない大会・スロットは、キーのない player にキーを足さない（T-1403） |
| YearRecord の `breakthrough`（X5） | その年の大会で突破した能力の配列。突破がなければ `null`（年の始めに `null` で入れる） |

### 18.2 行動と pending（5節・6節への追加）

| action | 形 | 受け付ける phase |
| --- | --- | --- |
| 抽選を引き直す（X3） | `{ type: 'reroll' }` | `teammates`（`pending.rerollsLeft > 0` のときだけ。0なら `BAD_PHASE`） |

- pending `chooseTeammates` に `rerollsLeft`（あと何回引き直せるか）と `rerollsMax`（`config.player.reroll.max`、3）を足す。例：`{ type: 'chooseTeammates', max: 3, canBack: true, rerollsLeft: 3, rerollsMax: 3 }`
- pending の `rerollsLeft` は `config.player.reroll.max − setup.rerolls`。戻って入力の画面から作り直しても回数は戻らない（D-156）
- `reroll` は `state.setup.prev`（選手を作る前の局面、`phase: 'create'`）の `rng` を基に、番号 `setup.draws + 1` の列（`core.rng.fork(基, 番号)`）で、いまの選手と同じ名前・守備位置・モード・選手IDで `core.player.create` をやり直す。`setup.prev` は変えない（戻る先は入力の画面のまま）。チームメイトはまだ選んでいない（UI の選択はそのまま持ってよい）
- `createPlayer` は `core.rng.fork(state.rng, setup.draws)` の列で抽選する（番号は進めない）。`setup.draws === 0` なら `fork` は元の列そのものなので、**今までと同じ選手**。引き直してから戻って作り直すと、最後に引き直した番号の列で作る（戻って同じ入力なら同じ選手。D-071 はいつでも成り立つ）
- `core.rng.fork(rngState, n)`（エンジン内部。公開しない）：純粋。`n === 0` なら `rngState` の写し、`n >= 1` なら `rngState` と `n` から作った別の列（`n` が違えば別の列）。混ぜ方は dev-engine が決めて `rng.js` に書く
- `back`（5節）の追加：戻った先の state に、戻る前の `setup.draws`・`setup.rerolls` を入れる（ほかは今までどおり `setup.prev` の写し）。state の JSON は、引き直していなければ最初に来たときと同じ、引き直したあとは `setup.draws`・`setup.rerolls`（と `setup.prev` の中のそれ）を除いて同じ（D-156 (2)）

### 18.3 イベント（8節への追加）

| type | 中身 | いつ |
| --- | --- | --- |
| `playerRerolled`（X3） | `reroll`（何回目の引き直しか、1〜3）、`left`（あと何回）、`draw`（この抽選で使った番号 = 引き直したあとの `setup.draws`。D-156 (3)） | `reroll` の最初。続けて `createPlayer` と同じ `playerCreated` →（天才型なら）`geniusRevealed` → `abilityGained`… |
| `breakthrough`（X5） | `stage`、`year`、`tier`（大会の段）、`stats`（今回突破した能力の識別子、能力の並び順）、`cap`（`breakthrough.cap`、120）、`wall`（`modes[mode].statCap`、100） | `playTournament` の `tournament` のすぐあと（年の終わりのイベントより前）。突破が起きた年だけ |

**突破の決まり（X5、D-151 (4)）**（`minTier` の値3は0から数えた段の番号で、トーナメントは全国ベスト8以上、リーグ戦はリーグ優勝以上。企画書は D-162 で合わせた。T-1403 の実装：`core.tournament.breakthroughOf({ player〔伸びを足したあと〕, mode, stage, role, tier }, config)` が今回突破する能力の配列を返し、`core.tournament.play` の戻り値に `breakthrough`〔上のイベント、なければ null〕と、突破したときは `breakthroughs` を足した `player` を入れる。`game.js` がイベントを `tournament` のあとに出し、YearRecord に写す。`minTier` にない段階では突破しない）：大会の伸びを全能力に足したあと、`config.breakthrough.modes` にモードがあり（通常だけ）、その大会の立場が `breakthrough.role`（`'regular'`。ベンチ入りは突破しない）で、段 `tier` が `breakthrough.minTier[stage]` 以上なら、`stats[stat] >= modes[mode].statCap` でまだ `breakthroughs` にない能力を、能力の並び順にすべて `breakthroughs` に足す。乱数は引かない。突破した能力の上限は `breakthrough.cap`。

### 18.4 規則の補助関数（9節への追加）

| 関数 | 戻り値 | 使う場面 |
| --- | --- | --- |
| `Dopa.engine.statCapOf(player, stat, mode, config?)`（X5） | 数。`player.breakthroughs` に `stat` があれば `config.breakthrough.cap`、なければ `config.modes[mode].statCap` | 伸びの「上限」の札の数、能力の棒の目盛り |

- 決まった通しプレイの rng の要約（`tests/engine/helpers/rng-digest.js`）は `withM13Values` で M13 の値に戻した config で回し、`player.breakthroughs`（`playerCreated` の player の中も）と YearRecord の `breakthrough` を除いて比べる（D-149 (3)。T-1403）
- 能力の伸び（スロット・大会・入団時の伸び）は、能力ごとに `statCapOf` の上限で切る（`core.slot.applyGain` の opts に上限を渡す形にする。80以上の半分・伸びしろ無限は今までどおり）
- 総合（`draft.overall`）とスカウト評価の式は変えない（100を超えた能力もそのまま入る）

### 18.5 表示の補助関数（10節への追加）

- ランクの表 `config.stats.ranks` の先頭に `{ rank: 'SS', min: 101 }`。`Dopa.view.rank(v)` は切り捨てた値が101以上で `'SS'`（能力・総合・チームメイトの評価。D-151 (5)）
- `Dopa.view.gainNote(kind, mode, cap?, config?)`：`'capped'` の文は `config.slot.gainNotes.capped`（`'能力の上限 {cap} に届いた'`）。`cap` が有限の数ならその数、省く・null なら `modes[mode].statCap`。3番目の引数が object なら config として読む（M13 までの `gainNote(kind, mode, config)` も動く。T-1403）
- 球速の表示（`velocityKmh`）：高校以上の上限は170（`player.velocity.byStage` の高校以上の `cap`）。100以下の表示は変わらない

### 18.6 保存データ（11節への追加）

| 口 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.save.isFull(store, config?)`（X2） | 真偽 | 選手の数が `config.save.maxPlayers`（100）以上 |
| `Dopa.save.replacePlayer(store, removeId, player, config?)`（X2） | `{ store, removed }` | `removeId` の選手を消し、`player` を末尾に足した新しい Store（元は変えない）。`removed` は消した SavedPlayer。`player` の形が正しくなければ `BAD_PLAYER`、`removeId` の選手がいなければ `NOT_FOUND`、`player.id` がすでに名鑑にいれば（`removeId` と違う id で）`BAD_PLAYER` |

- `addPlayer` は今までどおり（上限を超えても足す。`overLimit`・`excess` も返す）。**上限で止めるのは UI**（18.8）
- SavedPlayer の版（X5、D-151 (7)）：100を超える能力か総合がある選手は `v: 2`（`config.save.breakthroughPlayerVersion`）、ほかは `v: 1`（`config.save.playerVersion`）。形（キー）は同じ。`parse`・`addPlayer`・`replacePlayer` は `v: 1` を能力・総合 `config.stats.min`〜`config.stats.max`（0〜100）で、`v: 2` を 0〜`config.breakthrough.cap`（120）で検査する。Store の `v` は1のまま
- `teammates[].evalRank`（保存したチームメイトのランク）に `'SS'` が入りうる

### 18.7 画面ID と見本（12節への追加）

| 画面ID | 企画書の画面 | 描くもの | 直接開いたときの仮の状態 |
| --- | --- | --- | --- |
| `rosterFull`（X2） | 名鑑がいっぱいです | 今回の選手（`state.result`）のカードと、名鑑の一覧（1人を選ぶ）、「この選手と入れ替えて保存」「今回の選手は保存しない」 | `result` と同じ入団で終わった状態。`players` は見本の選手 `config.save.maxPlayers` 人（上限ちょうど） |

- `Dopa.fixtures.forScreen('rosterFull', seed)`：`{ state（入団で終わった state）, events, players（samplePlayers の maxPlayers 人）}`
- `Dopa.fixtures.forScreen('create', seed)` は今までどおり。引き直したあとの抽選の結果は、UI が `step(state, { type: 'reroll' })` を送って作る（見本の名前は T-1410 で dev-ui が決め、T-1417 で PM が写す）
- `roster` の行の「20人まで。D-058」は「100人まで（`maxPlayers`）。D-153」と読む

### 18.8 画面（13節への追加。dev-ui）

- **(X1・X2) 保存の分かれ**（T-1407）：`ui.act` で `gameEnded.saved === true` のとき、`ui.saveStatus.mode === 'local'` で `Dopa.save.isFull(ui.store)` なら、`addPlayer` を呼ばずに今回の選手を `ui.pendingSave`（名前は dev-ui が決めてよい）に置いて画面 `rosterFull` を出す。上限未満・`mode` が `'local'` でない（確認用の URL〔`reason: 'seed'`〕、localStorage が使えない〔メモリだけ〕、見本）は今までどおり `addPlayer`
- **`rosterFull` の画面**（D-154 (1)）：上に今回の選手のカード（総合・評価ランク・特殊能力・作成モードの印）。下に名鑑の一覧（名鑑と同じ並べ替えのボタン、1人を選ぶ。選んだ札は `aria-pressed="true"`）。下の列に「この選手と入れ替えて保存」（選ぶまで `disabled`）と「今回の選手は保存しない」。どちらも2回押し（1回目で文が「もう一度押すと〇〇を消して保存します」／「もう一度押すと保存せずに進みます」に変わり、ほかを押すと戻る）。入れ替え：`Dopa.save.replacePlayer` → `persistStore`。そのあと結果カード（`result`）へ。結果カードの見出しの下は「〇〇と入れ替えて保存しました」か「保存しませんでした」。今回連れていったチームメイトも選べる。一覧の中だけスクロールし、上のカードと下の列はいつも見える（375x553・390x664 を含む）
- T-1407 の実装で決まった細部（T-1409 の QA 合格のあと PM が記入）：分かれは `ui.act` が `ui.needsFullChoice` で決め、今回の選手を `ui.pendingSave`（`{ id, player }`）に置く。`ui.proceed` が結果カードへ進むとき、`ui.awaitingFullChoice()` なら画面を `rosterFull` に替える。`rosterFull` は選んだことを `ui.saveChoice` に置き、入れ替えは `ui.replacePlayer`（`Dopa.save.replacePlayer` → `ui.persistStore`）。2回押しの時間は `ui.choiceGuard.GUARD`（D-059 と同じ値。`armMs` で元に戻る、`lockMs`・`gapMs` の間は受け付けない）。画面の根に `data-confirm-foot`（V1 の例外の印）。並べ替えは `ui.rosterSorts`。選んだ札は `aria-pressed="true"`・`[data-picked]`、もう一度押すと選ぶのをやめる。今回のチームメイトには「今回のチームメイト」の札。見本：`rosterFull`（既定）・`rosterFull:picked`・`rosterFull:armed`・`roster:max`・`teammates:max`・`result:replaced`・`result:skipped`
- **前の版で上限を超えて残っている名鑑**：読んだときに消さない。上限以上なら入団するたびに `rosterFull`。名鑑の「古い順に削除を促す帯」は上限を超えているときだけ出してよい
- 名鑑・遊び方・空の名鑑の文の「20人」「超えたら古い順に削除」は、`maxPlayers` と X2 の決まりの言い方にする
- **(X3) 抽選のリール**（T-1410。D-154 (2)）：抽選の結果（`create` の後半）で、能力ごとのリールが回って順に止まり数値とランクが出る。天才型・最初の特殊能力は W5 の期待度の色の決まり（`ui.playFx.expectColors` の考え方。色と結果の対応はいつも同じ、ガセなし）と当たりの演出、天才型は今の金色の演出につなぐ。成長型は「？」。1回の抽選の演出は3秒まで、長押しで早送り、`prefers-reduced-motion` で短く。「引き直す（あと N 回）」（`[data-action="reroll"]`）は `state.pending.rerollsLeft` が0なら `disabled` で文は「引き直しは終わり」。押すと `step(state, { type: 'reroll' })` の events でリールをもう一度回す。チームメイト選択から戻ったとき（`ctx.still`）は止まった形。高さ553px以上で1画面（W3）
- T-1410 の実装で決まった細部（T-1412 の QA 合格のあと PM が記入）：「引き直す（あと3回）」は空白なしの「あと3回」、0回は「引き直しは」「終わり」の2行。ボタンに `data-left`（残りの回数）。下の列は `.foot--row` で、右は2行の「つぎへ／（チームメイト選び）」。天才型の溜めは金の玉 `.gorb` をやめ、素質のリール `.greel` に置きかえた。拍の名前は `spin`・`s0`〜`sN`（能力ごと）・`ov`（総合）・`c0`〜`c3`・`burst`。印：`section.create[data-draw-level]`（期待度の段）・`[data-fx-color]`・`.stat--reel`・`.sroll`・`.tag--growth`（成長型の「？」。成長型の名前は DOM に出さない）。口 `ui.drawFx`（`MS`・`level`・`colors`・`beats`・`total`）。見本：`create:reel-spin`・`create:talent`・`create:fx-talent-hold`・`create:rerolled`・`create:reroll-out`・`create:reroll-back`。止まったあとの札の色は W5 の決まりどおり溜めの色と別（D-161 (1)）
- **(X4) モード選択・遊び方**（T-1413。D-155 (1)）：能力の上限の表示（`.mode-btn__cap`）をやめ、「接待・超接待は当たりやすく指名されやすい代わりに、1回の伸びが少ない」。伸びの「上限」の札の数は `Dopa.engine.statCapOf`
- **(X5) SS と限界突破**（T-1413。D-155 (2)(3)）：ランク `SS` は S と違う色（新しい色の変数。明るい配色でも読める）。結果カード・名鑑・チームメイトのカード・プレイ画面の能力と総合。大会の結果のあと、events に `breakthrough` があれば「限界突破！」と能力の名前（同じ年の複数の能力は1回にまとめる。2秒まで、長押しで早送り、動きを減らす設定で短く）。球速は170km/h まで出る
- T-1413 の実装で決まった細部（T-1415 の QA 合格のあと PM が記入）：SS の色は `src/styles/parts.css` の変数 `--rank-SS`（#c2187a）・`--rank-SS-2`（#6a2bd9）・`--rank-SS-ink`（白）と `.rank--SS`（S の金と違う紅紫〜紫の地、白い字）。結果カードの見出しの下の文は `text-wrap: pretty` と、終わりの数文字を折らない `.nobr`（D-160 (D)）。「限界突破！」は大会の画面（`src/ui/screens/tournament.js`）で出し、動きを減らす設定では450ms（実機で確かめる）。見本の場面を作る口は `src/ui/scene.js` の `ui.breakthroughScene`・`ui.ssResultScene`・`ui.ssPlayer`。見本：`tournament:brk`・`tournament:brk-show`・`tournament:brk-multi`・`tournament:brk-multi-show`・`result:ss`・`roster:ss`・`roster:ss-detail`・`teammates:ss`・`teammates:cap`、`play:capped`（`play-capped`・`play-note`。D-160 (A) で上限の札が出る場面に作り直した）。e2e の見本は223件
- **自己テスト**（dev-ui が足す。ファイルは `src/ui/selftest-m14.js`）：名鑑がいっぱいのときの分かれ（上限ちょうど・前の版で超えた名鑑・上限未満・確認用の URL・メモリだけ）／2回押しの守りと入れ替え・保存しないの結果／引き直すと能力が変わり回数が減り0回で押せない／抽選の演出が3秒以内に止まり長押しで短くなる／抽選の期待度の色と結果の対応／SS が S と違う色／突破のイベントの年だけ演出が出る／モード選択に上限の数字がない。見本の名前は dev-ui が決め、T-1417 で PM がここに写す

### 18.9 バランス検証（14節への追加）

- 段階2の出力に「**M14 の目標**」の表（D-152 (3)。T-1403 の実装：しきい値は `config.sim.m14Goals`〔`bonus: 0.09`、`easyGap: { min: 3, max: 5 }`、`veryEasyGap: { min: 6, max: 8 }`、`breakthrough: { mode: 'normal', bonus: 0.09, min: 0.005, max: 0.03 }`〕、行の番号は **X4a**〔通常−接待〕・**X4b**〔通常−超接待〕・**X5**〔突破の割合〕、`Dopa.sim.stage2(...)` の戻り値に `goals`〔各項目の `{ value, pass, detail? }`。X5 の detail は内訳〕、SimReport の `extra.breakthrough`〔`{ enabled, count, rate, genius, eliteYear1, both, stats, byCount, byStage }`。genius・eliteYear1・both は突破した選手の中の割合、stats は突破した能力の数の平均、`byCount[k]` は k 個突破した人数、`byStage[段階]` は `{ events〔突破のイベントの数〕, stats〔突破した能力の数〕}`（全員の合計。T-1405、D-157 (4)）〕、PlayerRecord に `breaks`〔最後の state で突破していた能力の数〕）：最終総合の上位1%（+9%）の 通常−接待（3〜5）・通常−超接待（6〜8）、通常 +9% で突破した選手の割合（0.5〜3%）とその内訳（天才型・強豪の1年レギュラー・両方）。合否つき。結果の行は「I1〜I10：10件中N件合格／M14 の目標：3件中M件合格」。終了コードは両方とも全部合格で0
- 概要の表に、突破した選手の割合の列（通常の行だけ。接待・超接待は「-」）
- 参考（不変条件ではない。D-150 (6)。T-1401 で実装）：「4回引いていちばんよいもの」（`config.sim.rerollBest` のモードとボーナス、既定は通常 +9%。人数は `config.sim.cli.stage2.nRerollBest`、既定 120000）の天才型の割合と最終総合の分位。`Dopa.sim.playOne` の `opts.rerollBest: true` で、選手を作った直後に引き直しを使い切り、最初の抽選と引き直しの中から「天才型 → 初期の総合 → 〔才の数 − マイナスの数〕」の順でいちばんよい抽選（同じなら先の抽選）の state から続ける。`Dopa.sim.stage2Plan(opts)` は `opts.nRerollBest` を読み、戻り値に `rerollBest`（RunSpec の配列、1行）を足す。その行の SimReport は `extra.rerollBest: true`。`tools/sim.mjs` の引数 `--n-reroll-best N`、`--json` の出力に `rerollBest`。T-1401 の値：天才型 7.70%（引き直さないとき 1.99%）、上位1% 91.3（同 89.4）
- `SimReport.extra` に M14 の目標の値を足す（名前は dev-engine が決め、T-1417 で PM がここに写す）
- 段階1（`--stage1`）は参照モード（M13 までの値を固定。D-149）で、出力が M14 の前と同じ

### 18.10 config（16節への追加）

| 置き場所 | 中身 | タスク |
| --- | --- | --- |
| `save.maxPlayers` | 100（D-153） | T-1401 |
| `player.reroll.max` | 3（1プレイで引き直せる回数。戻っても戻らない。D-156） | T-1401 |
| `sim.rerollBest`・`sim.cli.stage2.nRerollBest` | 参考の「4回引いていちばんよいもの」の行：`{ mode: 'normal', bonus: 0.09 }`・120000人（18.9） | T-1401 |
| `breakthrough` | `{ modes: ['normal'], cap: 120, role: 'regular', minTier: { elementary: 3, junior: 3, high: 3, university: 3, workHigh: 3, workUniv: 3 }, label: '限界突破' }`（`minTier` は3のまま。突破の割合が目安から外れるときだけ T-1405 で段4。D-157 (2)） | T-1403 |
| `sim.m14Goals` | M14 の目標のしきい値（18.9） | T-1403 |
| `stats.ranks` | 先頭に `{ rank: 'SS', min: 101 }` | T-1403 |
| `teammates.bonusByRank.SS` | 0.05（S と同じ） | T-1403 |
| `player.velocity.byStage` の高校以上の `cap` | 170 | T-1403 |
| `save.breakthroughPlayerVersion` | 2 | T-1403 |
| 伸びの「上限」の札の文 | `'能力の上限 {cap} に届いた'` | T-1403 |
| `modes.easy.statCap`・`modes.veryEasy.statCap` | 100（T-1403 までは85・75。参照モードは85・75のまま） | T-1405 |
| `modes.*.growthMult`・`draftLineShift`、`genius.veryEasy` | T-1405 の値：`modes.easy.growthMult` 0.87（M13 は0.8）、`modes.veryEasy.growthMult` 0.70（同 0.65）、`modes.easy.draftLineShift` −8（同 −12）。超接待の補正 −18 と `genius.veryEasy` は変えない（D-158） | T-1405 |
| `configPatches.reference` | M13 までの値を固定（D-149 (1)） | T-1403・T-1405 |

## 19. M15 の約束（Y1〜Y5。T-1500〜T-1516、D-165〜D-178。PM 承認）

企画書「画面構成・UI ＞ 改善の反映（M15。ユーザーの指示 2026-12-16）」の Y1〜Y5。**バランスは動く**（D-165 (2)）。Y3 で候補の乱数がなくなるので、同じシードでも結果は M15 の前と変わる。ただし M15 で変える値を M14 の値に戻した config では、M15 の前と同じ乱数の並び・events・state（足したキーを除く。D-172 (2)）。下の値は **M15 の仕上げ（T-1512）で実装に合わせた値**（T-1503 の調整の値〔D-175 (1)〕と T-1516 の I6 の幅〔D-177〕を含む。HEAD `1b6e3e8` の `src/engine/config.js`）。

### 19.1 規則（7節・9節への追加。dev-engine）

**(Y2) 小学のレギュラーの基準**（D-168）：

- 段階 `stage`・学年 `year` のレギュラーの基準の総合 = `schools.regularBaseByYear[stage][year − 1]`（あれば）か `schools.regularBase[stage]`、＋ 学校の `regularOffset`、＋ モードの `modes[mode].luck.regularBaseShift`（あれば。D-171）
- 確率 = `1 / (1 + exp(−(総合 − 基準) / 幅))`。幅 = `schools.regularLogisticScaleByStage[stage]`（あれば）か `schools.regularLogisticScale`（3）。ベンチ入りも同じ幅
- ベンチ入りの基準 = レギュラーの基準 + (`schools.benchOffsetByStage[stage]` があればそれ、なければ `schools.benchOffset`)。`benchOffset` が null（参照モード）なら判定しない（今のまま）
- 値（T-1503、D-175 (1)）：`schools.regularBaseByYear.elementary: [23, 23, 23, 23.5, 24, 24.5]`、`schools.regularLogisticScaleByStage.elementary: 1.5`（小学だけ。ほかの段階は `regularLogisticScale` 3 のまま）、`schools.benchOffsetByStage.elementary: −12`（ほかの段階は `benchOffset` −8 のまま）。sim の測定（6シード）で小1のレギュラー率は天才型 83.7〜85.6%・それ以外 4.4〜4.5%、小6 89.8〜90.0%（Y2a〜Y2c）
- 9節の `regularChance(overall, schoolType, stage, config?, opts?)`・`roleChances(...同じ)`・`regularBase`・`benchBase`・`benchChance` は5番目の引数 `opts = { year, mode }` を受ける。`year` を省くと1、`mode` を省くと寄せない。4つまでの呼び方は今と同じ値（小学以外。小学は1年目の基準）
- 進学先カードの `SchoolOffer.regularChance`・`roleChances` は1年目・そのプレイのモードの値（`rollOffers` の input に `mode` を足す）。`regularCheck.roleChances`・`chance`・`benchChance` はその年・そのモードの値

**(Y2) 小学の大会**（D-168 (1)）：

- `timeline.stages.elementary.tournamentYears: [1, 2, 3, 4, 5, 6]`、`schools.types.kids.tournamentFromYear: 1`、`schools.types.kids.benchTournamentFromYear: 6`
- `tournamentEntry({ schoolType, stage, year, role })`：大会のある学年で、立場がベンチ入りかベンチ外で、`year < benchTournamentFromYear`（その学校にキーがあるときだけ）なら `{ held: false, ok: false, reason: null }`（その学年の大会はない扱い。`tournamentSkipped` は出さない）。ほかは今のまま（小6のベンチ外は `notRegular`）。`playsGames` もこの年を「公式戦に出られない年」とは言わない（小学の物差しは練習試合を含む表のまま）
- 出た大会の確率・伸び・スカウト点・節目・突破（X5）は今の小学の大会と同じ（`tournament.dist.kids`、ドパっ子杯）。その段階で一度も大会に出なかったときの −3 も今のまま

**(Y3) 進学先の候補**（D-169）：

- `schools.offerCount: 4`、`schools.offerOrder: ['public', 'rising', 'poor', 'elite']`。`offerOrder` があれば候補はその並び（index 0〜3）で、種類を選ぶ乱数を引かない。名前は index の順に prefix → suffix（4校の prefix は重ならない）
- `offerOrder` がない（null。参照モード）なら今の「`alwaysOffered` ＋ `randomOfferTypes` から `offerCount − 1` 個」

**(Y4) 無名校の部費ガチャ**（D-167 (2)・D-170）：

- `schools.poorLuck` は5行（この順）：`{ id: 'jackpot', label: '大当たり年', prob: 0.10, growthMult: 1.6, zone: true }`、`{ id: 'good', label: '当たり年', prob: 0.15, growthMult: 1.45, zone: false }`、`{ id: 'normal', label: 'ふつうの年', prob: 0.40, growthMult: 1.0, zone: false }`、`{ id: 'bust', label: 'ハズレ年', prob: 0.30, growthMult: 0.5, zone: false }`、`{ id: 'bigBust', label: '大ハズレ年', prob: 0.05, growthMult: 0.2, zone: false }`（**M16 の再調整の値**。D-192。通常の期待値 0.9375。M15 の T-1503 の値は 大当たり 10%・2.0倍、当たり 20%・1.25倍、ふつう 35%、ハズレ 30%・0.45倍、大ハズレ 5%・0.2倍〔通常の期待値 0.945。D-175 (1)〕で、テストの道具の「M15 の値に戻した config」はこちらを使う）
- 抽選の確率は `modes[mode].luck.poorLuckProbs`（あれば。`schools.poorLuck` と同じ並び・同じ長さ）か各行の `prob`。乱数は今と同じく1つ（`weightedIndex`）
- 前の版の id（`jackpot`・`normal`・`bust`）はこの表でそのまま引ける。表にない id を見せるとき（UI）は「ふつうの年」と同じ扱いでよい（例外を投げない）

**(Y5) 超接待の寄せ方**（D-171）：

- `modes.veryEasy.luck = { regularBaseShift: -5, tournamentLowCut: 0.3, poorLuckProbs: [0.20, 0.30, 0.33, 0.15, 0.02] }`。通常・接待にはキーを置かない（寄せない）。部費の期待値は `poorLuckProbs` と `schools.poorLuck` の倍率で決まり、M16 の再調整の倍率で **1.164**（M15 の T-1503 の倍率では 1.1765。D-192 (2)）
- 大会：`distFor({ schoolType, teammateBonus, abilities, mode })` は、`tournament.dist[type]` のいちばん下の段を `(1 − tournamentLowCut)` 倍にし、減らした分を上の段（index 1 以上）へ元の比で足した表に、今の上位の倍率（チームメイト・大舞台の申し子）をかける。`mode` を省くと寄せない。`core.tournament.play` は input の `mode` を渡す
- スロット・ゾーン・天才型・指名ラインは今のまま（調整で `growthMult` などは動く）
- `luck` の3つは T-1503 でも弱めていない（企画書の値のまま）。X4（超接待で育つ選手は通常より少し弱い）は成長の補正で守る：`modes.veryEasy.growthMult` 0.70 → 0.65、`modes.easy.growthMult` 0.87 → 0.85、接待の `draftLineShift` −8 → −10（超接待は −18 のまま）。D-175 (1)。M16 の T-1603 で `growthMult` を 接待 0.86・超接待 0.66 にした（20.6）

**調整で動いたほかの値**（T-1503、D-173・D-175 (1)。全モード共通）：

- 指名ライン `draft.lines`：高卒 77（変えない）・高卒社会人 78・大学 84・大卒社会人 90、`draft.linesByAge.workHigh`：22歳 85・23歳 89。`draft.refuseOutlook` も測り直した
- 強豪の大会 `tournament.dist.elite`：`[0.28, 0.32, 0.29, 0.08, 0.03]`
- 小学の大会の表 `tournament.dist.kids`、段の伸び、`offerCount` は動かしていない（D-173）

### 19.2 イベント（8節への追加）

| type | 足すもの | いつ |
| --- | --- | --- |
| `poorLuck`（Y4） | `probs`（その年の抽選に使った確率の配列。`schools.poorLuck` の並び。モードの寄せ方を入れたあと）。`luck` は5段階の id のどれか | 無名校の毎年の初め（今のまま毎年出る） |
| `regularCheck`（Y1・Y2・Y5） | 形は変えない。`chance`・`benchChance`・`roleChances` が学年とモードを入れた値になる | 今のまま（確定でない学校で、まだレギュラーでない年は毎年） |

- `tournament`・`tournamentSkipped` の形は変えない。小1〜小5のレギュラーの年に `tournament` の pending（6節）と `tournament` イベントが出る

### 19.3 保存データ（11節）

- 変えない。SavedPlayer は当たり年も小学の大会の回数も持たない（経歴の `bestTier` などは今の形のまま）。前の版のデータはそのまま読める

### 19.4 画面ID と見本（12節への追加）

- 新しい画面IDはない。`regular` の画面を Y1・Y4 のガチャにする（19.5）
- 見本（実装に合わせた。`?screen=<画面>&preset=<名前>`、`tools/shot.mjs` の画像は `docs/qa/shots/<画面>-<名前>-<幅>x<高さ>.png`）：
  - `regular`（T-1505・T-1509）：レギュラー入りガチャの止まった形 `win`（レギュラー獲得）・`lose`（レギュラーに外れた年）・`bench`（ベンチ入り。小学以外）・`out`（ベンチ外。小学以外）、確定の学校 `sure`、回っている途中 `fx-drum`・`fx-dud`・`fx-luck`、小学の年の初め `kids`（残した）、**小1〜小5のベンチ入りの年 `kids-bench`**（大会に出られない年の文。T-1509）、部費ガチャの5段階 `jackpot`・`good`・`normal`・`bust`・`bigBust`（`jackpot`・`bust` は残した）、ゾーンの知らせと重なる形 `zone`・`zone-reenter`
  - `school`（T-1507）：4枚の `offers`（既定）・`elite`・`rising-poor`・`kids-win`・`growth`・`route`・`work`・`warn`（`roleWarning` の確認を出した形）・`refused`・`skip-summary`・`fx-inherit`
  - `tournament`（T-1509）：**小1〜小5のレギュラーの年の大会 `kids`**（勝ち上がった年を先に探す。演出は今の小学の大会と同じ）
  - `play`（T-1505）：上の帯の当たり年の札と「伸び×」の内訳の5段階 `jackpot`・`good`・`normal`・`bust`・`bigBust`（`jackpot`・`bust` は残した）

### 19.5 画面（13節への追加。dev-ui）

- **(Y1) 発表を出すか**（D-167 (1)）：`ui.hasYearAnnouncement(events)` は、`regularCheck` が `guaranteed: false` なら true（`prevRole` を見ない）、`poorLuck` があれば段階によらず true、ほかは今のまま（確定の学校の1年目の `regularCheck` だけなら false）。`ui.announcedCheck` も同じ考え方にする
- **(Y1) レギュラー入りガチャ**（`regular` の画面。今の「立場の発表」を置き換える）：回す前に「レギュラー X%・ベンチ入り以上 Y%」（`regularCheck.roleChances`。13節 D-084 (3) と同じ数え方）を見せ、リールかくじが回って レギュラー・ベンチ入り・ベンチ外 のどれか（`regularCheck.role`）で止まる。レギュラーを取った年は「レギュラー獲得！」の演出。期待度の色は M13 の W5 の決まり（色と結果の対応はいつも同じ、ガセなし）。1回2秒まで、長押しで早送り、`prefers-reduced-motion` で短く。ボタンは今と同じ1つ（「今年のスロットへ」。回す操作を足さない）。結果は回す前から events で決まっている（UI は乱数を引かない）
- **(Y4) 部費ガチャ**（`regular` の画面。無名校の毎年）：5段階を色で分ける（W5 の決まり。ガセなし。大当たり＞当たり＞ふつう＞ハズレ＞大ハズレ の順に分かる色）。大ハズレには短い専用の演出（がっかりするが明るく）。1回2秒まで、長押しで早送り、動きを減らす設定で短い。確率を見せるなら `poorLuck.probs` を使う（UI で計算しない）。1つの年にレギュラー入りガチャと部費ガチャが重なることはない（無名校は確定）が、ゾーンの知らせとは重なる（今の順：発表 → 部費 → ゾーン）
- プレイ画面の上の帯の当たり年の札と「伸び×」の内訳は、5段階の `label`（config）を出す。色の印 `flag--<id>` は5つ
- **(Y3) 進学先の4枚**（D-169 (5)）：学校カード4枚を1画面（横スクロールなし、360x640・375x553・390x664 を含む）。並びは `pending.offers` の順（普通・急成長新設・無名・強豪）。★、「レギュラー◯%・ベンチ入り以上◯%」、U8 の確認は保つ。遊び方の「3つの候補」は「4つの候補（いつも同じ4種類）」に
- **(Y2) 小学の毎年の大会**：小1〜小5のレギュラーの年も今の大会の画面と演出（「ドパっ子杯」）。プレイ画面・遊び方で「小学の大会は小6だけ」と読める文があれば直す
- **(Y2) 小1〜小5のベンチ入りの年のガチャの文**（T-1509、D-176 (4)）：`ui.gacha.benchNoTourFrom(state, y)` は、その学校の `schools.types.<type>.benchTournamentFromYear` より前の学年なら `{ stage, year: benchTournamentFromYear }`（ベンチ入りで大会に出られる最初の学年）、出られる学年とキーのない学校は null を返す（段階と学年は `yearStarted` のイベントの値、なければ state）。null でないとき、ベンチ入りの文は「レギュラーにはとどかず。今年は大会に出られない（ベンチ入りで出られるのは小6から）」（学年の名前は `Dopa.view.gradeLabel`、立場の名前は `Dopa.view.roleLabel`）。null のとき（小6とほかの段階）は今の「レギュラーにはとどかず。大会にはベンチから出る（伸びと評価は半分）」。決まりは UI に持たない
- **(Y5) 文**：遊び方とモード選択の超接待の説明に「レギュラー・部費・大会の運もよくなる」の一言。文は `ui.veryEasyLuckWords()`（モードの名前は config）、画面に置くときは同じ文を句ごとの `span.nobr` に分けた `ui.veryEasyLuckNodes()`（textContent は同じ）
- **折れ方**（T-1509 の追加2・3、D-178 (1)）：超接待の一言・小1〜小5のベンチ入りの文・モード選択の注は、語の途中で折らず句の切れ目でだけ折る（`.nobr` の句で包む）。幅320〜359px の部費ガチャの札は折れない大きさ（`stages.css`）。**自己テストは textContent だけを見ていて、`.nobr` の折れ方は見ていない**（画像の目視と、e2e の基準画像で守る。T-1514）
- `ui.gacha = { ROLE_COLORS, LUCK_COLORS, MS, benchNoTourFrom }`：ガチャの立場と部費の段の色（期待度の色。W5）、演出の時間、上の関数。自己テスト（`selftest-m15.js`）と見本が読む
- **自己テスト**（dev-ui が足す。ファイルは `src/ui/selftest-m15.js`）：まだレギュラーでない年は毎年ガチャが出る（確定の学校の1年目だけの年は出ない）／ガチャの止まる立場が `regularCheck.role` と同じ、確率の文が `roleChances` と同じ／部費ガチャが毎年出て、止まる段が `poorLuck.luck` と同じ、5段階の色の対応がいつも同じ／ガチャの演出が2秒以内に止まり長押しで短くなる／押す回数が1回／進学先のカードが4枚でその並び、1画面に収まる／小1〜小5のレギュラーの年に大会の画面が出る／超接待の説明の文。古い3段階の id（`bust` など）の見本でも札が出る

### 19.6 バランス検証（14節への追加）

- 段階2の出力に「**M15 の目標**」の表（D-172 (1)。しきい値は `config.sim.m15Goals`。行の番号は Y2a・Y2b・Y2c・Y2d・Y4a・Y4b・Y5・N1）。`Dopa.sim.stage2(...)` の戻り値は `{ items, pass, goals, m15Goals }`。`m15Goals` は `{ items: [{ id, label, n, result: { value, pass, detail? } }], pass }`（`goals` は M14 の目標で同じ形）。Y2a〜Y2d・N1 は `m15Goals.mode`・`bonus`（通常・なし）の行、Y5 は `veryEasyGap.bonus`（+9%）の行で測る。Y4a・Y4b は config から計算（人数 `n` は null）。`Dopa.sim.m15Goals(rows, config)` も単体で呼べる。結果の行は「I1〜I10：10件中N件合格／M14 の目標：3件中M件合格／M15 の目標：8件中K件合格」。終了コードは3つとも全部合格で0
- 参考の表（合否なし）：小学の学年ごとの立場の割合（天才型とそれ以外。通常・なし）、小学で出た大会の回数の分布、部費ガチャの段階ごとの出た割合（通常・超接待）、超接待の立場の割合と大会の段の分布
- PlayerRecord に足したもの（T-1501）：`genius`（天才型なら1）、`kidsRoles`（小学の学年ごとの立場を3進数で詰めた数。小 y の立場の `ROLES` の番号が 3^(y−1) の桁）、`kidsYears`（小学の年数。記録のない学年は数えない）、`kidsTours`（小学で出た大会の数）、`tierCode`（全段階で出た大会の段ごとの回数を詰めた数）、`luckCode`（部費ガチャの段ごとの年数を詰めた数。段は `schools.poorLuck` の並び）。`SimReport.extra.m15` に `kidsRoles: { genius, nonGenius, all }`（それぞれ小1〜小6の `{ n, regular, bench, out }`）と、大会の回数・段の分布、部費ガチャの段ごとの年数
- **I6 の判定の変更**（T-1516、D-177）：`Dopa.sim.judge.I6(poor, pub, bands, config)` は、上位5%だけ測定のゆれの幅 `config.sim.invariants.I6.topTolerance`（0.15）を入れ、`poor.p95 − pub.p95 ≧ −topTolerance` で合格（差 −0.15 ちょうどは合格）。中央値（`poor.p50 ≦ pub.p50`）と帯（`fromBand` 以上の各帯で貧乏が単独の最高にならない）は幅なし。戻り値の `value` は `{ poor, public, topDiff, topTolerance, medianOk, topOk, bands }`（`bands` は `[{ lo, hi, ok }]`）。`tools/sim.mjs` の I6 の行は「中央 貧乏◯・普通◯、上位5% 貧乏◯・普通◯（差 ±◯、−0.15 まで）、+3以上で最高の帯 ◯」（小数2桁）
- 段階1（`--stage1`）は参照モード（M15 で変える値を固定。19.7）で、出力が M15 の前と同じ

### 19.7 config（16節への追加）

| 置き場所 | 中身（実装の値。T-1512 で写した） | タスク |
| --- | --- | --- |
| `schools.regularBaseByYear.elementary` | `[23, 23, 23, 23.5, 24, 24.5]`（小1〜小6の基準の総合） | T-1501・T-1503 |
| `schools.regularLogisticScaleByStage.elementary` | 1.5（小学だけの幅。暫定。D-168 (2)） | T-1501・T-1503 |
| `schools.benchOffsetByStage.elementary` | −12（小学だけのベンチ入りの基準の加減。ほかの段階は `benchOffset` −8） | T-1501・T-1503 |
| `timeline.stages.elementary.tournamentYears` | `[1, 2, 3, 4, 5, 6]` | T-1501 |
| `schools.types.kids.tournamentFromYear`・`benchTournamentFromYear` | 1・6 | T-1501 |
| `schools.offerCount`・`schools.offerOrder` | 4・`['public', 'rising', 'poor', 'elite']` | T-1501 |
| `schools.poorLuck` | 5行（19.1）。**M16 の再調整の値**（D-192。T-1603）：大当たり 10%・1.6倍（ゾーン突入）、当たり 15%・1.45倍、ふつう 40%・1.0倍、ハズレ 30%・0.5倍、大ハズレ 5%・0.2倍。通常の期待値 **0.9375**（`sim.m15Goals.poorLuckMean` 0.88〜0.96 の中）。M15（T-1503）の値は 大当たり 2.0倍・当たり 20%・1.25倍・ふつう 35%・ハズレ 0.45倍、通常の期待値 0.945 | T-1501・T-1503・T-1603 |
| `modes.veryEasy.luck` | `{ regularBaseShift: -5, tournamentLowCut: 0.3, poorLuckProbs: [0.20, 0.30, 0.33, 0.15, 0.02] }`（確率は T-1503・T-1603 でも変えていない）。部費の期待値は **1.164**（M16 の再調整の倍率で計算。M15 の倍率では 1.1765。前にここにあった「1.14」はもとから古い値だった。D-192 (2)） | T-1501 |
| `modes.*.growthMult`・`draftLineShift` | M15（T-1503）：通常 1.0・0、接待 0.85・−10、超接待 0.65・−18（D-175 (1)）。**M16（T-1603）で成長の補正を 接待 0.86・超接待 0.66 にした**（20.6） | T-1503・T-1603 |
| `draft.lines`・`draft.linesByAge` | M15（T-1503）：高卒 77・高卒社会人 78・大学 84・大卒社会人 90、高卒社会人の22歳 85・23歳 89（全モード共通。D-175 (1)）。**M16（T-1603）で 高卒社会人 80・大学 86・大卒社会人 92、22歳 87・23歳 91 にした**（20.6） | T-1503・T-1603 |
| `tournament.dist.elite` | `[0.28, 0.32, 0.29, 0.08, 0.03]`（D-175 (1)） | T-1503 |
| `sim.m15Goals` | `{ mode: 'normal', bonus: 0, kidsYear1: { genius: { min: 0.8 }, nonGenius: { max: 0.05 } }, kidsYear6: { min: 0.85, max: 0.95 }, kidsOut: { max: 0.1 }, poorLuckMean: { min: 0.88, max: 0.96 }, poorLuckShape: { bigBustMax: 0.05, mode: 'veryEasy' }, veryEasyGap: { bonus: 0.09, min: 6, max: 8 }, draftRate: { min: 0.35, max: 0.39 } }`（D-172 (1)） | T-1501 |
| `sim.invariants.I6.topTolerance` | 0.15（I6 の上位5%の測定のゆれの幅。各5万人の1回の測定で、差の標準偏差は約0.09。測る人数を変えたら見直す。D-177） | T-1516 |
| `configPatches.reference` | M15 の前の値を固定：`schools.offerOrder: null`・`offerCount: 3`、小学の大会は `[6]`、`regularBaseByYear`・`regularLogisticScaleByStage`・`benchOffsetByStage` なし、`kids.tournamentFromYear: 6`、`poorLuck` は M14 までの3行（外れ年 0.6）、`modes.veryEasy.luck` なし | T-1501 |

## 20. M16 の約束（Q1〜Q4。T-1600〜T-1614、D-181〜D-195。PM 承認。回0 のシニアPMの確認と PO の判断〔企画書 c7d1ec5〕を反映済み：D-188・D-189。実装との照合は T-1612：D-195）

企画書「画面構成・UI ＞ 改善の反映（M16。ユーザーの指示 2026-12-19）」の Q1〜Q4。**バランスは動く**（Q3・Q4。D-181 (2)）。Q3 の保証が起きる年と、上限で得られなかった特殊能力を得る年は乱数の並びが変わるので、同じシードでも結果は M16 の前と変わる。ただし **M16 で変える値を M15 の値に戻した config**（`player.reroll.max: 3`、`teammates.bonusCap: 0.15`、`bonusByRank.SS: 0.05`、`zone.guaranteeTripleOrBetter: false`、`abilities.maxCount: 5`）では、M16 の前と同じ乱数の並び・events・state（足したキーを除く）。下の値は config に置く。T-1603 の調整（D-192 の再調整を含む）で変えた値は M16 の仕上げ（T-1612）で 20.6 に写した。

**上限なし（null）の読み方の決まり**（D-188 (1)）：`teammates.bonusCap`・`abilities.maxCount`・`player.reroll.max` は null になりうる。null のまま `Math.min(null, x)`（＝0）や `length >= null`・`max − used` に入ると、黙って効果が0になったり比べ方が壊れたりする。**この3つを直接読むのは補助関数の中だけ**にする（エンジンも `tools/sim.mjs` も。UI は 20.5 の口を使う）。補助関数の名前は dev-engine が決めた（T-1601。D-191）：`reroll.max` は `core.game.rerollInfo`、`bonusCap` は `core.teammates.bonusLimit`（`clampBonus`・`bonusRangeMax` はこれを通す）、`maxCount` は `core.abilities.isFull`・`lengthLimit`。T-1601 の完了の時点で `grep -n "bonusCap\|maxCount\|reroll\.max" src/engine tools/sim.mjs` の当たりが補助関数・config の定義・コメントだけであることを確かめた（T-1601・T-1602 で合格）。T-1600 の時点の直接読み（直した所。記録として残す）：

| キー | 直接読んでいる所（HEAD `c7d1ec5`） |
| --- | --- |
| `teammates.bonusCap` | `teammates.js:113`（`capTotal`）・`:403`・`:421`（おすすめの探索）、`game.js:131`、`slot.js:109`、**`tournament.js:70-72`（自前の `clampBonus`。null のままだと大会への効果が黙って0になる）**、`tools/sim.mjs:126-127`（`--big-bonus` の範囲の検査） |
| `abilities.maxCount` | `abilities.js:71`（`add`）、`save.js:231`（長さの検査） |
| `player.reroll.max` | `game.js:394-418`（pending と `reroll` の受け付け）、`sim.js:195`（`while (cur.pending.rerollsLeft > 0)`。上限なしでは null なので回らない→ counts の回数で必ず止める）、`tools/sim.mjs:557`・`:567`（参考の行の回数と見出し） |

### 20.1 規則（dev-engine）

**(Q1) 引き直しの回数**（D-183）：

- `config.player.reroll.max`：null は上限なし（M16 の既定）。数なら今までどおり（1プレイでその回数まで）
- pending `chooseTeammates` は `{ type, max, canBack, rerollsLeft, rerollsMax, rerolls, canReroll }`。`rerollsMax` は config の値（null か数）、`rerollsLeft` は上限なしなら null・あれば `max − setup.rerolls`（0未満にしない）、`rerolls` は `setup.rerolls`（このプレイで使った回数。戻っても戻らない。D-156）、`canReroll` は `rerollsMax === null || rerollsLeft > 0`
- `{ type: 'reroll' }` は `canReroll` のときだけ受け付ける（ほかは `BAD_PHASE`）。乱数（`core.rng.fork(setup.prev.rng, draws + 1)`）・引き直す中身・戻ったときの決まりは 18.2 のまま
- イベント `playerRerolled` の `left` は上限なしなら null（`reroll`・`draw` は今のまま）
- `reroll.max` を読むのは **`core.game.rerollInfo(s, C, rerolls?)`** → `{ rerollsMax, rerollsLeft, rerolls, canReroll }`（`rerolls` を省くと `setup.rerolls`）だけ。pending（`teammatesPending`）も `reroll` の受け付けもこの戻り値で決める（実装 T-1601。D-191 (1)）
- `config.player.reroll.guardAfterGeniusMs: 600`（企画書 Q1 の PO の判断。天才型が出た直後に「引き直す」を受け付けない間。**UI が読む値**で、エンジンの規則には使わない。`reroll` の受け付けはこの値で変えない）

**(Q2) チームメイトの成長ボーナス**（D-184）：

- `config.teammates.bonusCap`：null は上限なし（M16 の既定）。数なら今までどおり
- `core.teammates.bonusLimit(config?)`：`bonusCap` が数ならその値、null なら `Infinity`。`bonusCap` を読むのはこれだけ（実装 T-1601）
- `core.teammates.clampBonus(b, config?)`：`bonusCap` が数なら `min(bonusCap, max(0, b))`、null なら `max(0, b)`（`b` が数でなければ0。`bonusLimit` を使う）。`capTotal`（合計）・おすすめの探索（`recommendTeammates`。上限で切らない合計で比べる。比べ方の4段は D-121 のまま。探索の中の `cap` の比べ〔`teammates.js:403`・`:421`〕も null を扱う）・`game.newGame` の `teammateBonus`・`slot.growthMult`・**大会（`tournament.js` の自前の `clampBonus`〔:70-72〕。これを `core.teammates.clampBonus` に置き換えるか同じ式にする）**はこれを使う（実装：`tournament.js` の `clampBonus` は `core.teammates.clampBonus` を呼ぶだけにした）
- 大会の単体テスト：`tournament` の `distFor` か `upperMult` に `teammateBonus: 0.36` を渡し、0.15 を渡したときより上の段が大きい（黙って0や0.15に切られていない）ことと、`absorbLoss` の割り戻しで分布の和が1・いちばん下が0以上であることを確かめる
- `tools/sim.mjs` の `--big-bonus` の範囲：`bonusCap` が数なら今のまま、null なら 0〜`teammateBonusMax()`。範囲の上限は **`core.teammates.bonusRangeMax(config?)`**（`bonusLimit` が数ならその値、`Infinity` なら `teammateBonusMax`）から得る
- `config.teammates.bonusByRank.SS: 0.06`（ほかのランクは今のまま）
- 大会（`core.tournament`）の `absorbLoss`：上の段の合計が1以上なら、いちばん下の段を0にして上の段を `raw / 上の段の和` で割り戻す（今の実装のまま。企画書の新しい文と同じ）
- `Dopa.engine.teammateBonusMax(config?)`：`(max(bonusByRank) + abilities.rare.reliableSenior.teammateBonusAdd) × max(positionMatch.*.mult) × teammates.maxCount`（いまの値で 0.36。小数のゆれは `Math.round(x × 1e6) / 1e6` で丸めてよい）。UI のメーターの満タンの目安。実装は `core.teammates.teammateBonusMax`（`bonusCap` は読まない）。値は既定 **0.36**、参照モード 0.315（SS が +5% のため）

**(Q3) ドパゾーンの年の保証**（D-185）：

- `config.zone.guaranteeTripleOrBetter: true`（参照モードは false）
- `core.slot.spin` で、`input.zone` が真、ケガの年でない、`guaranteeTripleOrBetter` が真、ふつうに回した全リールに `slot.tripleOrBetterFrom` 以上の役が1本もない、のすべてを満たすとき：
  0. 候補を数える関数は **`core.slot.zoneCandidates(player, mode, config?)`**（乱数を引かない。`player` はスピンの前の選手。戻り値は能力の識別子の配列。sim の M16 の目標の「判定の対象の年」も同じ関数で数える。実装 T-1601）
  1. 候補 ＝ リールの `before` が `statCapOf(player, stat, mode)` 未満で、かつそのリールの `outcomeTable(ctx, stat)` の特大以上の行の `prob` の和が0より大きい能力（能力の並び順）。**候補がなければ乱数を引かずに何もしない**（特大以上の重みの和が0の能力は選ばない。D-188 (2)）
  2. `r.int(0, 候補の数 − 1)` で1本を選ぶ（**候補が1本でも引く**。`r.int(0, 0)` も乱数を1つ使う）
  3. そのリールの `outcomeTable(ctx, stat)` の特大以上の行の `prob` を重みにして `r.weightedIndex` で役を引く
  4. `r.int(min, max)` で伸びを引き、`applyGain(before, roll × mult, …)` で計算し直して、そのリールの `outcome`・`roll`・`gain`・`after`・`halved`・`capped` を置き換え、**選手の能力 `stats[stat]` も新しい `after` にする**（`before` は同じ。ふつうに回したときに書いた `stats[stat]` を上書きする）
- 乱数は、保証が起きる年は**必ず3つ**（2〜4 の順に1つずつ）引く。ふつうのリールを全部回したあと・超特大以上の才の抽選の前。置き換えたリールが超特大以上なら才の抽選に入る（才の抽選は能力の並び順）
- 保証が起きない年（候補なしを含む）の乱数の並びは今と同じ

**(Q4) 特殊能力の持てる数**（D-186）：

- `config.abilities.maxCount`：null は上限なし（M16 の既定。参照モードは 5）。数なら今までどおり
- `maxCount` を読むのは補助関数だけ：**`core.abilities.isFull(list, config?)`**（`list` は識別子か AbilityEntry の配列。数なら `length >= maxCount`、null なら false）と、保存の長さの検査の上限 **`core.abilities.lengthLimit(config?)`**（数なら `maxCount`、null なら config にある特殊能力の識別子の数〔才・レア・マイナスの合計〕。20.3）。実装 T-1601。`Dopa.save.isFull(store, config?)`（名鑑がいっぱいか。M14）とは別もの
- `core.abilities.add` は null なら `'full'` を返さない（`'owned'` は今のまま）。ひらめき・継承・超特大以上の才は、まだ持っていない候補が残るかぎり起きる。`abilityMissed`（`reason: 'full'`）は上限が数のときだけ出る
- スカウト評価の特殊能力の分（`abilities.scoutBonus`）は持っているものをすべて足す（今の式のまま）
- 称号「才能の塊」（`minAbilities: 5`）は変えない

### 20.2 イベント（8節への追加）

| type | 足すもの | いつ |
| --- | --- | --- |
| `spin`（Q3） | `zoneBoost`：保証で置き換えたリールの能力の識別子（`'power'` など）。起きなければ null | 毎年のスピン（キーはいつも入る） |
| `playerRerolled`（Q1） | `left` が上限なしなら null | 引き直し |

- `abilityMissed`（`reason: 'full'`）は上限なし（M16 の既定）では出ない

### 20.3 保存データ（11節）

- 形は変えない。`SavedPlayer.abilities` の長さの検査は、`abilities.maxCount` が null なら「config にある特殊能力の識別子の数（才・レア・マイナスの合計）以下」にする。同じ識別子が2つ・知らない識別子は今のまま読まない
- 前の版のデータはそのまま読める。前の版のアプリは6つ以上持つ選手を読まない（飛ばす。版は上げない。D-186 (2)）
- **前の版との互換の検証**（D-188 (8)。T-1602）：HEAD `3fb3ff0` のエンジンを `git worktree add` の別の作業ツリーで読み込み、M16 で保存したデータ（6つ以上持つ選手と5つ以下の選手をまぜた名鑑）を parse して、捨てられた選手の数が6つ以上持つ選手の数と同じで、ほかの選手が無傷（中身が同じ）であること。既知の限界：保存の控えは「まだ控えがないとき」だけ書くので、前の版に戻って捨てられた選手は控えから戻らないことがある（M16 の最終報告に1行で書く）
- 前回の設定（`LastSetup`）は変えない。Q1 の「演出なし」は UI の pref（20.5）で、保存データには入れない

### 20.4 バランス検証（14節への追加）

- `config.sim.rerollBest`：`{ mode: 'normal', bonus: 0.09, counts: [10, 50] }`。参考の「引き直しでいちばんよいもの」は counts の回数ごとに1行（最初の抽選と counts 回の引き直しの中から、今の順〔天才型 → 初期の総合 → 才の数 − マイナスの数〕でいちばんよいもの）。人数は `cli.stage2.nRerollBest`
- `config.sim.referenceTeammateBonuses: [0.25, 0.36]`：3モードの参考の行（指名率・最終総合の p50・p99。合否なし）。不変条件の行（`overviewTeammateBonuses` の 0・0.09・0.15）は変えない
- 段階2の出力に「**M16 の目標**」の表（しきい値は `config.sim.m16Goals`）：
  - **Q3**：`m16Goals.mode`・`bonus`（通常・なし）の行で、ゾーンの年のうち「ケガの年でなく、少なくとも1つの能力が上限に届いていない年」の数を n、そのうち特大以上のリールが1本以上ある年の数を k として、k / n が `zoneHit.min`（1.0）以上。**「上限に届いていない」はスピンの前の値（リールの `before`）とスピンの前の `statCapOf` で数える**（スピンのあとの値や、その年に突破して変わった上限では数えない。D-188 (2)）。特大以上の重みの和が0の能力しか残っていない年は保証が起きないので、n に入れない（20.1 の候補と同じ決まりで数える）
  - 判定の対象の年が0のとき（`hitRate` が null）は判定できないので**不合格**（D-191 (1)）。行の番号は `Q3`。`items[0].result.detail` は `SimReport.extra.m16.zone`
  - `Dopa.sim.stage2(...)` の戻り値に `m16Goals`（`{ items: [{ id, label, n, result: { value, pass, detail } }], pass }`。M15 と同じ形）を足す。`Dopa.sim.m16Goals(rows, config?)` も単体で呼べる。結果の行は「…／M16 の目標：1件中N件合格」。終了コードは I1〜I10・M14・M15・M16 の目標がすべて合格で0
- 参考の表の設定は **`config.sim.m16Reference`**：`{ rows: [{ mode: 'normal', bonus: 0 }, { mode: 'normal', bonus: 0.09 }], smallGain: 3, abilityCountTop: 6 }`（表を出す行、「伸びが小さい」の境目、分布でまとめる数。T-1601 で dev-engine が決めた。D-191 (1)）
- 参考の行の組み立て：`Dopa.sim.stage2Plan(opts, config?)` の戻り値に **`reference`**（3モード × `referenceTeammateBonuses` の RunSpec、`cli.stage2.n` 人）を足した。`rerollBest` は counts の回数ごとに1行（各行の `SimReport.extra.rerollBest` がその回数）。`tools/sim.mjs --json` の段階2の出力にも `rerollBest`・`reference` が入る
- 参考の表（合否なし）：特殊能力の数の分布（通常・なしと +9%。0〜5・6以上の割合、いちばん多い数）、ゾーンの年の数・保証が起きた年の割合・ゾーンの年の伸びの平均、**保証で置き換えたリールの伸び（`gain`）の平均と、+3 未満だった割合**（上限・半減で「大伸び」に見えない年がどれだけあるか。D-188 (2)）
- 参考の表の既知の限界：Q4（特殊能力の上限なし）は sim ではほとんど動かない（sim の選手はチームメイトの継承がないため。D-188 (3)）。分布の表で「6つ以上」がほぼ0でも不具合ではない
- `SimReport.extra.m16`：`{ abilityCounts（長さ abilityCountTop + 1。最後の欄はそれ以上の全部）, abilityMax, abilityMean, zone: { years, eligible, hit, hitRate, boosts, boostRate〔boosts / years〕, gainMean, boostGainMean, boostSmall, boostSmallRate } }`（古い記録で列がなければ null）
- PlayerRecord に足したもの（T-1601）：`zoneYears`（ゾーンの年の数）、`zoneHitYears`（そのうち判定の対象〔ケガでなく上限に届いていない能力がある〕で特大以上が出た年の数）、`zoneEligibleYears`（判定の対象の年の数）、`zoneBoosts`（保証が起きた年の数）、`zoneBoostGainSum`（保証で置き換えたリールの `gain` の和）、`zoneBoostSmall`（そのうち `gain` が 3 未満だった年の数）、`abilityCount`（最後に持っている特殊能力の数。マイナスを含む）、`zoneGainSum`（ゾーンの年の全リールの `gain` の和。参考の「ゾーンの年の伸びの平均」に使う）
- **測った値（T-1611、4シード 1・31415926・424242・8675309）**：Q3 は4シードとも 100.00%（対象の年 約33.7万〜33.8万）、保証が働いた年はゾーンの年の約35%、保証のリールの伸びの平均 +9.7・+3 未満 0.9%（seed 424242）、特殊能力6つ以上は 0.14%（sim。継承がないので低い。下の限界）
- **X5 の目安の上限を 3% → 4%**（`config.sim.m14Goals.breakthrough.max: 0.04`。下限 0.005 は今のまま。企画書の M16 の共通の決まり。PO の判断・暫定。D-189）。突破の条件の段（`breakthrough.minTier`）は上げない。段階1（参照モード）の出力には M14 の目標の表がないので `--stage1` の出力は変わらない（変わるなら T-1601 の報告に書く）。**結果**：`--stage1` の出力は起点と同じ（sha256 の頭16桁 `eddba0d83ed0afb5`）。X5 は T-1611 の4シードで 3.40〜3.49%（上限 4% まで 0.5 ほど。3% のままなら不合格だった。暫定の判断は M16 の受け入れで PO が確かめる）
- 段階1（`--stage1`）は参照モード（M16 で変える値を固定。20.6）で、出力が M16 の前と同じ

### 20.5 画面（13節への追加。dev-ui）

- **(Q1) 引き直し**（D-183 (5)）：ボタンは「引き直す」。押せるかは `pending.canReroll`。残りの回数は出さない。何回目かは小さく（`pending.rerolls`。0なら出さない）。押しやすい位置と大きさ（いまの下の帯の左。幅320でも折れない）
- **(Q1) 演出なし**：抽選の結果の画面に切り替え（`role="switch"` か `aria-pressed` のボタン。文字「演出なし」）。pref 名 `drawFx`（`ui.readPref('drawFx')`・`ui.writePref('drawFx', 'off' | 'on')`。読めなければ `'on'`、書けなければその画面のあいだだけ）。**「演出なし（pref `drawFx` が `'off'`）のとき」**は、入力の画面からの最初の抽選も引き直しもリールを回さずに止まった形を出し、天才型・才・レアの当たりは短い札（色と文字）だけ（音は1つまで）。言葉の注意：pref の `drawFx` と、`create.js:305` の演出の部品 `ui.drawFx`（`MS`・`level`・`colors`・`beats`）は別もの。コード・コメント・報告で取り違えない（D-188 (5)）
- **(Q1) 見本と自己テストの「演出なし」**：見本・自己テストは pref を読まない（端末の設定で見た目が変わらないように）。「演出なし」の見本は**見本の引数**（例：`create` の見本の `drawFx: 'off'`）で作る。pref の読み書きの確かめは自己テストの中で `ui.readPref`・`ui.writePref` を差し替えて行う
- **(Q1) 天才型の直後の守り**（企画書 Q1 の PO の判断。D-188 (5)）：天才型が出た抽選の結果を出してから `config.player.reroll.guardAfterGeniusMs`（600）ミリ秒のあいだは「引き直す」を受け付けない（押しても `reroll` を送らない。ボタンは押せない見た目にしてよい）。時間は「結果が止まった形になった時刻」（演出ありなら演出の終わり、演出なし・タップで飛ばしたときはその時刻）から数える。天才型でない結果では守らない
- **(Q1) 回っている間のタップ**（D-188 (5)）：演出ありで回っている間に
  - 「引き直す」を押した：今の演出を止めて（止まった形にして音を止めて）次を引く（`reroll` を1回送る）
  - 音の切り替え・「演出なし」の切り替え：ふだんどおり働く（演出は飛ばさない。「演出なし」をオンにしたら、今の演出はその場で止まった形にしてよい）
  - 「次へ」「戻る」と画面の地（ボタンでない所）：**最後まで飛ばすだけ**（その押下で次へ進んだり戻ったりしない）
  - 長押し（早送り）した押下は引き直しにも進む・戻るにもしない（`hold.js` の決まり：早送りを離したあとの click は捨てる）
- **(Q1) 連打**：受け付けた1回の押下で `reroll` を1回だけ送る（2回送らない・取りこぼして数がずれない）。回っている演出があれば止まった形にし、音を止めてから次の結果を出す。画面の値・ランク・特殊能力・成長型の伏せはいつも `state.player` と同じ
- **(Q1・Q2・Q4) 上限なし（null）で壊れる画面の手当て**（D-188 (6)。T-1605 で最小の手当て。T-1608 は特殊能力が多いときの収まりだけ）：`create.js:342`・`:600`（`rerollsLeft` が数でないとボタンが消える→ `canReroll` で決める）、`selftest-m14.js:416-463`（「あと N 回」の自己テスト→ M16 の決まりに直すか、M15 の値の config で回す）、`teammates.js:35`・`:234-236`・`:453`（`bonusCap` を数として使う所）、`howto.js:317`（「特殊能力は〇つまで」の文。Q4 の遊び方の文はここで直す）、`play.js:1620`、`selftest-share.js:347`・`:503`（`maxCount` を数として使う所）。行番号は HEAD `c7d1ec5` のもの。UI は config の上限のキーをじかに読まず、`pending.canReroll`・`Dopa.engine.teammateBonusMax()` などエンジンの口を使う
- **(Q2) チームメイト選択**：合計の表示から「上限」の言葉と `bonus--cap` の印をなくす。メーターを残すなら満タンは `Dopa.engine.teammateBonusMax()`。おすすめは `Dopa.engine` の結果を入れるだけ（今のまま）。遊び方の文（「最大+15%」「上限」）を直し、SS +6% を出すなら config から読む
- **(Q3) 文**：遊び方のゾーンの文に「必ず1つ以上の能力が特大以上で伸びる」。「伸び×」の内訳のゾーンの行の文は `config.slot.breakdownLabels.zoneText`（dev-engine が直す）。演出（溜めの期待度の色・特大以上の演出）は変えない（D-185 (5)）
- **(Q4) 特殊能力が多いとき**（D-186 (4)）：プレイ画面・結果カード・名鑑・チームメイトのカード・名鑑がいっぱいの画面で、候補のすべて（野手12・投手11とマイナス）を持っても幅320・360×640（プレイは 360×560 も）で横スクロールなし、文字12px 以上。省くときは「ほか◯つ」を出し、全部が見られる口（押す・詳細）を残す
- **見本**（実装の名前。T-1605・T-1608。e2e の見本は 232→240件）：
  - `create:reroll-many`（何回も引き直した形。M14 の `reroll-out` はなくした）、`create:nofx`（「演出なし」がオンの止まった形）、`create:nofx-genius`（演出なしで天才型の札）。「演出なし」は見本の引数 `ctx.drawFx` で作る（pref を読まない）
  - `teammates:bonus-max`（同じポジションの SS 3人で合計がいちばん大きい形。M14 の `cap` を置き換えた。D-184 (6) の案の名前 `max` ではなく `bonus-max` になった）
  - 特殊能力をすべて持つ形：`play:crowded`（候補のすべてに広げた）、`result:abilities`、`roster:abilities`、`roster:detail-abilities`（名鑑の詳しい表示）、`roster:detail-long`（経歴がいちばん長い選手にすべての特殊能力。低い画面でカードの中がスクロールする形。D-194 (1)）、`teammates:abilities`、`rosterFull:abilities`
  - D-190 (2) の4見本（`play:crowded`・`play:work-stats`・`play:kids-stats`・`play:outlook-work`）は T-1608 で名前どおりの場面を出すように直した
- **実装の口と目印**（T-1605・T-1608）：
  - 「演出なし」：`ui.drawPref`（`off()`・`set(off, storage?)`・`reset()`。pref `drawFx` を最初の1回だけ読む）、切り替えは `button.fx-switch[data-action="draw-fx"][aria-pressed]`、止まった形の画面は `[data-draw-quick]`
  - 「引き直す」：`button.create__reroll[data-action="reroll"][data-rerolls="N"]`（「N回目」は `.create__count`。`canReroll` が偽なら「引き直しは終わり」で押せない）。天才型の直後の守りの間は `[data-guard]`（`ui.rerollGuard.release()` で解く）。回っている間も押せるボタンは `[data-fx-pass="on"]`
  - 特殊能力の札：`ui.abilityChips(list, opts)` は札が `ui.ABILITY_FOLD`（5）より多いとき、**4つ（新しく得た札を先に、残りは持った順）＋「ほか◯つ」**（10以上は「ほか◯個」。`li.chip--more[data-more]`）にまとめ、見せない札も `.chip--fold` で残して押したときの説明の札（`tip.js`）に全部並べる。`opts.fold: 0` は全部。結果カード（結果の画面と名鑑の詳しい表示）は全部を折り返す。マイナス能力を優先して見せる扱いはしない（D-194 (2)）
  - 名鑑の詳しい表示：高さが足りないときはカードの中だけスクロールし、見出し・結果の段・下のボタンは常に見える（D-130 の扱い。D-194 (1)）
- **自己テスト**（dev-ui が足す。ファイルは `src/ui/selftest-m16.js`）：引き直しが10回以上続けて押せて、`rerolls` と画面の「何回目」が合う／連打（演出中に押す）で表示が `state.player` と同じ／「演出なし」オンで回らずに止まった形が出る・pref が書かれる・pref が使えなくても例外なし／タップで飛ばすと最後の形／チームメイト選択に「上限」の字がない・SS 3人で +36% と出る／特殊能力をすべて持つ形で横スクロールなし

### 20.6 config（16節への追加）

| 置き場所 | 中身（実装の値。T-1612 で config.js から写した） | タスク |
| --- | --- | --- |
| `player.reroll.max` | null（上限なし） | T-1601 |
| `player.reroll.guardAfterGeniusMs` | 600（天才型が出た直後に「引き直す」を受け付けない間。UI が読む。D-188 (5)） | T-1601（値）・T-1605（使う） |
| `sim.m14Goals.breakthrough.max` | 0.04（X5 の目安の上限。前は 0.03。D-189、暫定） | T-1601 |
| `teammates.bonusCap` | null（上限なし） | T-1601 |
| `teammates.bonusByRank.SS` | 0.06 | T-1601 |
| `zone.guaranteeTripleOrBetter` | true | T-1601 |
| `abilities.maxCount` | null（上限なし） | T-1601 |
| `slot.breakdownLabels.zoneText` | `'特大以上が出やすい（{mult}倍）。必ず1つ以上'`（`{mult}` は `zone.tripleOrBetterMult`。D-191 (1)） | T-1601 |
| `zone.tripleOrBetterMult` | 2.5（**変えない**。D-188 (3)） | — |
| `sim.rerollBest` | `{ mode: 'normal', bonus: 0.09, counts: [10, 50] }` | T-1601 |
| `sim.referenceTeammateBonuses` | `[0.25, 0.36]` | T-1601 |
| `sim.m16Goals` | `{ mode: 'normal', bonus: 0, zoneHit: { min: 1 } }` | T-1601 |
| `sim.m16Reference` | `{ rows: [{ mode: 'normal', bonus: 0 }, { mode: 'normal', bonus: 0.09 }], smallGain: 3, abilityCountTop: 6 }`（20.4。D-191 (1)） | T-1601 |
| `draft.lines` | **T-1603**：`{ high: 77, workHigh: 80, university: 86, workUniv: 92 }`（M15 は 77・78・84・90。高校は動かさない。全モード共通） | T-1603 |
| `draft.linesByAge` | **T-1603**：`{ workHigh: { 22: 87, 23: 91 } }`（M15 は 85・89。23歳は大卒社会人24歳の 92 より低い） | T-1603 |
| `modes.easy.growthMult`・`modes.veryEasy.growthMult` | **T-1603**：0.86・0.66（M15 は 0.85・0.65）。`draftLineShift`（−10・−18）・`zoneEnterProb`・`tripleOrBetterMult` は変えない | T-1603 |
| `schools.poorLuck` | **T-1603 の再調整（D-192）**：大当たり 10%・1.6倍（ゾーン突入）、当たり 15%・1.45倍、ふつう 40%・1.0倍、ハズレ 30%・0.5倍、大ハズレ 5%・0.2倍。通常の期待値 0.9375（19.1・19.7） | T-1603 |
| `modes.veryEasy.luck.poorLuckProbs` | `[0.20, 0.30, 0.33, 0.15, 0.02]`（変えない）。部費の期待値は再調整の倍率で 1.164（19.7） | — |
| `breakthrough.minTier` | 3 のまま（**上げない**。D-188 (3)・D-189 (2)） | — |
| `configPatches.reference` | M16 で変える値を固定：`player.reroll.max: 3`（使わないが固定）、`teammates.bonusCap: 0.15`、`bonusByRank.SS: 0.05`、`zone.guaranteeTripleOrBetter: false`、`abilities.maxCount: 5` | T-1601 |

## 21. M17 の約束（S1 版の上げ方・S2 ランディングページへのリンク。ハブの G-09・G-10。T-1700〜T-1707、D-198・D-199。PM 承認。実装との照合は T-1706：D-199）

企画書「シリーズ共通の決まり（M17。ハブの G-09・G-10…）」の S1・S2（企画書が正。コミット 321c94b）。**遊びとバランスは変えない**：エンジンで変わるのは `meta.version` の文字だけ。`node tools/sim.mjs --workers 4 --seed 1` と `--stage1` の出力（「実行時間」の行を除く）は M17 の起点と同じ（`a9af6b2321e01370`・`eddba0d83ed0afb5`。D-198 (11)。T-1705 で一致を確かめた）。下は実装（T-1701〜T-1703）に合わせた形（T-1706）。

### 21.1 版（S1。dev-engine。T-1701）

- 版の正は `config.meta.version`（文字列）。形は `^\d+\.\d+(\.\d+)?$`（`0.2`・`0.2.1`。G-09）。M17 で `'0.1'` → **`'0.2'`**（D-198 (2)）。`meta.versionPrefix`（`'ver '`）と `Dopa.view.versionLabel()`（`'ver 0.2'`）の形は変えない
- 上げるのは main に入れるとき（公開するとき）だけ・1回の取り込みで1回（企画書 S1）。上げるときは config・企画書の2か所（冒頭の「バージョン：」と「概要・コンセプト」の表）・`docs/changelog.md` の一番上を同じ版にそろえる（config と tests/engine は dev-engine、企画書と changelog は PO）
- テスト：`tests/engine/design-values.test.js`（企画書の版との照合と版の形）・`tests/engine/view-m7.test.js`（`'0.2'`・`'ver 0.2'`）。**4か所がそろうことは `tests/static/version-sync.test.js`（qa。T-1705）が見る**：config の版の形、企画書の冒頭の「バージョン：」、「概要・コンセプト」の表の行とタイトルの表示、`docs/changelog.md` の一番上（新しい順・日付つき・1〜3行）。版を上げるときにどれかを忘れるとこのテストが落ちる

### 21.2 dist の版の印（S1。dev-ui。T-1702）

- `src/index.html` の `<head>` の中に目印 `<!-- @@DOPA_VERSION_META@@ -->` を1つ置き、`node tools/build.mjs` がそれを `<meta name="dopa-version" content="（config.meta.version）">` に置き換える。**本番 `dist/index.html` と検査用 `dist/index.test.html` の両方に入る**（「2枚の違いは自己テストの塊だけ」〔`tests/build/two-files.test.js`〕を保つため）。目印は styles・scripts より先に置き換える（埋め込む中身に目印の文字が紛れても数を誤らない）。ハブの公開の仕組みは本番の1枚の meta を読む
- 版は `src/engine/config.js` を `node:vm` の `runInNewContext` で評価して `Dopa.config.meta.version` を読む。**build.mjs と src/index.html に版の数字を書かない**。config.js がない・評価で例外・文字列でない・21.1 の形に合わないときはビルドを止める（`ビルド失敗: …`、終了コード1。T-1705 で `'0.2.1.1'`・`'v0.2'`・数の `0.2`・`''`・`'0.2 '` を確かめた。`'1.0'` は形としては通る。「1.0 はユーザーが決める」は手順の決まりで、機械では止めない）。ビルドの出力に `版の印: <meta …>` の1行
- 出力の決定性は今のまま（同じ src なら同じバイト列）
- テスト `tests/build/version-meta.test.js`：本番の `</head>` より前に `name="dopa-version"` の meta がちょうど1つ、`content` が config の版と同じ（テストも config を `node:vm` で読む）、`<script>` の中や `<head>` の外にない
- 本番の予算は **714,000 バイト**のまま（D-191 (3)）。M17 のあと **713,615 バイト（残り 385）**。次に本番に何かを足す前に予算の見直しが要る（D-199 (4)）

### 21.3 タイトルのシリーズの案内（S2。dev-ui。T-1703。UI だけ。エンジンは持たない）

- **1か所にまとめる**：文言・見分けの文字・リンク先は **`src/ui/series.js`** だけに置く（`src/ui/order.json` で `share.js` のあと・`screens/title.js` の前。本番にも入る）
  - `ui.series.HOSTS`：`{ link: '.pages.dev', moved: '.github.io' }`（hostname の終わりの文字）
  - `ui.series.TEXT`：`{ link: 'ドパシリーズのほかのゲーム', moved: '新しい場所で遊べます：dopa-games.pages.dev（ここで遊んだ名鑑は引き継がれません）' }`（企画書の文のまま。moved は内部で「新しい場所で遊べます：」「dopa-games.pages.dev」「（ここで遊んだ名鑑は引き継がれません）」の3つの切れ目を持つ）
  - `ui.series.HREF`：`'../'`（相対。成果物に `http://`・`https://` を書かない。`tools/check.mjs` の検査をそのまま通る）
- **見分け**：`ui.series.kind(hostname)` → `'link'` | `'moved'` | `null`
  - `hostname` が `undefined` なら `location.hostname` を読む（`try/catch`。読めなければ `null`）。文字列でなければ `null`。小文字にしてから比べる
  - 終わりが `'.pages.dev'` で、それより長ければ `'link'`、`'.github.io'` で同じく `'moved'`。それ以外は `null`（`''`〔ファイルを直接開いたとき〕・`localhost`・`127.0.0.1`・e2e と shot.mjs のページ・`pages.dev`・`github.io`・`xpages.dev`・`example.github.io.test` など）
- **描く**：`ui.series.node(kind)` → 要素か `null`
  - `'link'`：`<a class="title__series title__series--link" data-series="link" href="../">ドパシリーズのほかのゲーム</a>`（同じタブ。`target` なし）。字 12px・薄い色（`--c-text-dim`）・下線。押せる高さと幅は `--tap-min` を保つ（見た目はボタンの形にしない）
  - `'moved'`：`<p class="title__series title__series--moved" data-series="moved">`（`<a>`・`href` なし）。ホスト名と（…）は `span.nobr` で途中で折らない。狭い画面では2行に折れてよい（D-198 (7)、PO 承認。320〜390 の幅で2行）
  - `null`：何も置かない
- **タイトル画面**（`title.js`）：`saveNote` と「ver」（`title__version`）のあいだに置く。「はじめる」より字が小さく、背景・枠・影を持たない
- **見本の上書き**：`title.js` の `seriesHost(ctx)` が hostname を決める。`ctx.seriesHost` が文字列ならそれ、なければ **`ctx.params.preset` が `SERIES_PRESETS` の名前ならその hostname**（自己テストが ctx なしで描き直しても見本の形に戻すため。`title:share` の `sharePress` と同じ考え方）、どちらもなければ `undefined`（＝`location.hostname`）。`SERIES_PRESETS = { 'series-link': 'dopa-games.pages.dev', moved: 'example.github.io' }`（github.io の名前は架空）。見本の関数は `{ seriesHost: … }` を返す
  - ほかの title の見本（なし・`last`・`nosave`・`share`）は上書きしない（e2e・shot.mjs のページでは何も出ない）
- **自己テスト**（`src/ui/selftest-m17.js`。検査用の1枚だけ。答えは `ui.series` から引き、文言を書かない）
  - 「ドパシリーズの案内（M17、S2）」：`title:series-link` で `a[data-series="link"]` が1つ・`href` がちょうど `'../'`・文が `TEXT.link`・画面の中に見える・字が12px 以上で「はじめる」より小さい・ボタンの形でない。`title:moved` で `[data-series="moved"]` が1つ・`<a>` でなく中に `<a>` も `href` もない・文が `TEXT.moved`・同じく見える・字・ホスト名が途中で折れない。ほかのタイトルでは `[data-series]` が0
  - 「ドパシリーズの案内はタイトルだけ（M17、S2）」：ほかの画面に `[data-series]` がない
  - 「ドパシリーズの案内の見分け（M17、S2）」：`ui.series.kind` の表（上の例と文字列でない値）
- **qa の独立の確認**：`tests/flow/eval/series-m17.eval.js`（19通りの hostname を `ui.show('title', { seriesHost })` で描いて DOM を見る）。T-1705 では本物の入口（ローカルの HTTPS サーバーと Chrome のホスト名の割り当て。外へは通信しない）でも `*.pages.dev`・`*.github.io`・それ以外を確かめた
- 遊び方（`howto`）・ほかの画面には出さない

### 21.4 e2e の見本（12節・13節への追加。T-1704）

- 見本が2つ増えた（`title:series-link`・`title:moved`。`tests/e2e/targets.json` 240 → 242。4環境 980/980 合格）
- 基準画像は title の範囲の24枚だけ（なし・`last`・`nosave`・`share` の「ver 0.2」で更新16枚、新しい2見本で新規8枚）。`howto` の「ver 0.2」はスクロールした先にあり画像に出ないので変わらない（D-198 (6) の howto の扱いは PO が認めず、差も出なかった）
