# エンジンとUIの約束（API）

更新日：2026-12-06（M8：D-067〜D-071 のチームメイトの重複の禁止とポジションの相性、明るい配色、始めるまでの「戻る」。17節。その前は M7：D-061〜D-065 のバージョンの表示、役の格とリールの「今年の成績」、大学・社会人のリーグ戦など）。初版 2026-12-05（T-006）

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
| 段階 | `elementary` 小学 / `junior` 中学 / `high` 高校 / `university` 大学 / `workHigh` 社会人（高卒） / `workUniv` 社会人（大卒） | `timeline.stages` |
| 学校の種類 | `public` 普通 / `elite` 強豪 / `rising` 急成長新設 / `poor` 貧乏 / `kids` 小学校の地元チーム | `schools.types` |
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
| ドラフトの種類・ルート | `high` 高卒 / `university` 大卒 / `workHigh` 高卒社会人 / `workUniv` 大卒社会人 | `draft.lines` |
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
  regular: true,             // レギュラーか（一度取れば段階の終わりまで外れない）
  zoneYears: 0,              // ドパゾーンの続いている年数（0 はゾーン外、最大3）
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
  bestTier: 3,               // その段階の大会の最高成績（段 0〜4）。一度も出ていなければ -1
  tournamentScout: null,     // 段階が終わったときに確定する「大会の実績」のスカウト点（下記）。終わるまで null
  draft: DraftResult | null, // その段階の最後にドラフトがあれば、その結果
}

YearRecord = {
  year: 1,
  spin: 10,
  regular: true,             // その年のスピンの時点でレギュラーだったか
  luck: null,                // 貧乏校の当たり年
  zone: false,               // その年がドパゾーン中だったか
  injured: false,            // ケガがちで全リールが伸びなしになったか
  tier: 2,                   // その年の大会の結果（段）。出ていなければ null
}

DraftResult = {
  kind: 'high',              // ドラフトの種類
  age: 18,
  scout: ScoutBreakdown,     // 9節
  line: 71,                  // 指名ライン（モードの補正を足したあと）
  chance: 0.62,              // 指名される確率
  drafted: true,
  rank: 3,                   // 指名順位 1〜6、指名漏れは null（D-002、D-055：育成はない。差が −3 未満でも6位）
  decision: null,            // そのドラフトのあとの選択（M6、D-054）：'join' 入団 / 'refuse' 指名を拒否して進む /
                             // 'retire' やめる・引退 / 'continue' 次の進路へ進む。選ぶまでは null
                             // （draft イベントの写しは常に null。社会人のドラフトは自動で 'join' か 'retire'）
}
// D-057：球団（team）は廃止。config.draft.teams もない

Ending = {                   // M6。1プレイの終わり方の要約（入団・引退のどちらでも入る）
  type: 'joined',            // 'joined' 入団（保存する） / 'retired' 引退（保存しない。D-053・D-054）
  saved: true,               // 保存する選手か（type が 'joined' のときだけ true。state.result があるのと同じ）
  stage: 'high',             // 終わった段階
  route: 'high',             // 最後に受けたドラフトの種類（引退でも入る）
  drafted: true,             // 最後に受けたドラフトで指名されたか（joined なら true、retired なら false）
  draftRank: 3,              // 1〜6。引退は null
  draftAge: 18,              // 最後に受けたドラフトの年齢
  joinBonus: 2 | null,       // 入団時の伸びの量（D-056。モードの補正・半減・上限の前）。引退は null
  joinGrowth: 1.6 | null,    // 入団時の伸びのモードの補正のあとの値（joinBonus × modes[mode].growthMult。半減・上限の前。D-056・D-059）。引退は null
  overall: 66.4,             // 終わったときの総合（入団時の伸びのあと。小数のまま）
  refused: [ { kind: 'high', rank: 5 } ],  // このプレイで拒否した指名（古い順）。なければ空
}
```

**大会の実績のスカウト点（`tournamentScout`）**：段階の中で一度でも大会に出たら「最高成績の段のスカウト点 × 下剋上の倍率（貧乏校だけ2倍）」。一度も出なかったら −3（D-016）。学校のスカウト補正はどちらの場合も別に足す（9節 `scoutBreakdown`）。ただし参照モードでは、一度も出なかったときに学校のスカウト補正を足さない（参照シミュレーションに合わせる。D-016）。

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
| ドラフトのあとの選択（M6、D-054） | `{ type: 'decideDraft', choice: 'join' }`（`choice` は `pending.options` のどれか：`'join'` 入団する / `'refuse'` 指名を拒否して次の進路へ進む / `'retire'` やめる / `'continue'` 次の進路へ進む。options にない choice は `BAD_ACTION`） | `draftChoice` |

- `createPlayer` の名前は `validateName` で整えたもの（前後の空白を除く）を使う。空、`config.player.nameMaxLength`（8）文字を超える、または制御文字を含むと `BAD_ACTION`。文字数は `Array.from(name).length` で数える
- `chooseTeammates` の各要素は 11節の SavedPlayer。エンジンは必要な項目を `state.teammates` に写す（元の配列は保持しない）。人数が `config.teammates.maxCount`（3）を超える、配列でない、形の正しくない選手が入っている、同じ `id` の選手が2人以上いる（M8、D-067）ときは `BAD_ACTION`（11節）。各人の相性は `state.player` と比べて決め（9節 `teammateMatch`）、`state.teammateBonus` は相性をかけたあとの合計に上限をかけた値（`teammateBonusTotalFor(state.player, teammates)` と同じ。sim の固定値があればそちら）
- `back`（M8、D-070・D-071）：`state.setup.prev` をそのまま（写して）新しい state として返す。戻った state は、その局面に最初に来たときの state と JSON で同じ（乱数の状態・選手ID・モード・`setup.prev` を含む）。だから戻ってから同じ行動を送れば同じ結果（同じ選手）になる。events は `[{ type: 'wentBack', from, to }]`。`pending.canBack` が true でない局面（`mode`、1年目が始まったあとのすべて）で送ると `BAD_PHASE`（state は変わらない）。`pending.canBack` が true でも `state.setup.prev` がない（null や object でない。壊れた state など）ときも `BAD_PHASE`（state は変わらない。T-801、PO が受け入れ。D-073）
- `step` は、次にプレイヤーの入力が要るところまで進め、その間に起きたことを `events` に順に入れて返す

## 6. 局面（phase）と入力待ち（pending）

| phase | pending | 対応する画面 | 次へ |
| --- | --- | --- | --- |
| `mode` | `{ type: 'chooseMode', modes: ['normal', 'easy', 'veryEasy'] }` | `mode` | `create` |
| `create` | `{ type: 'createPlayer', positions: ['pitcher', 'catcher', …], nameMaxLength: 8, canBack: true }` | `create` | `teammates` / `mode`（`back`） |
| `teammates` | `{ type: 'chooseTeammates', max: 3, canBack: true }` | `teammates`（`back` の前の「抽選の結果」は `create` 画面。下記） | `spin`（小1が始まる） / `create`（`back`） |
| `school` | `{ type: 'chooseSchool', stage: 'high', offers: SchoolOffer[] }`（3つ） | `school` | `spin` |
| `spin` | `{ type: 'spin', reels: 6 }`（野手6、投手5） | `play`（直前の events に `regularCheck`、または `luck` が `jackpot`・`bust` の `poorLuck` があれば先に `regular`。D-032） | `tournament` / `spin` / `school` / `draft` |
| `tournament` | `{ type: 'playTournament', stage, year, format, title, localName, nationalName }`（M7：`format` は `'cup'` トーナメント / `'league'` リーグ戦、`title` は大会のまとめの名前〔「白陽旗」「星彩大学リーグ」〕、リーグ戦の `localName`・`nationalName` は前半と後半のリーグの名前。D-063・D-065） | `tournament` | `spin` / `school` / `draft` |
| `draft` | `{ type: 'draft', kind: 'high', age: 18 }` | `draft` | `draftChoice`（高校・大学） / `result`（社会人） |
| `draftChoice`（M6） | `{ type: 'decideDraft', kind: 'high', drafted: true, rank: 3, options: ['join', 'refuse'], nextRoute: 'university', joinBonus: 2, joinGrowth: 2 }`（下記） | `draft`（同じ画面の中で選択のボタンを出す） | `result`（join・retire） / `school`（refuse・continue） |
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
  kind: 'high',                  // いま受けたドラフトの種類（'high' | 'university'。社会人はこの局面にならない）
  drafted: true,                 // 指名されたか
  rank: 3,                       // 指名順位 1〜6。指名漏れは null
  options: ['join', 'refuse'],   // 指名されたら ['join', 'refuse']、指名漏れなら ['retire', 'continue']（この並びで画面に出す）
  nextRoute: 'university',       // refuse・continue のときに進む段階（'university' | 'workHigh' | 'workUniv'）。
                                 // 高校はドラフトのときの総合が draft.universityThreshold 以上なら university、未満なら workHigh（D-030）
  overall: 51.3,                 // nextRoute を決めた総合（ドラフトのときの総合。小数のまま）
  threshold: 50,                 // 高校のときだけ draft.universityThreshold。大学は null
  joinBonus: 2,                  // 入団時の伸びの量（D-056。config.draft.joinBonusByRank の値。モードの補正・半減・上限の前）。指名漏れは null
  joinGrowth: 2,                 // 入団したときに全能力に足す量のモードの補正のあと（joinBonus × modes[mode].growthMult。
                                 // 半減・上限の前。draftBonus の growth と同じ値）。指名漏れは null。画面の「目安」はこれを出す（D-059）
}
```

- `join`：入団時の伸び（D-056）を当てて `result` へ。`state.result` に SavedPlayer が入る
- `refuse`・`continue`：`routeDecided` を出して、`nextRoute` の段階の進学先選び（`phase: 'school'`）へ。拒否しても伸びない
- `retire`：保存せずに `result` へ（`state.result` は null）
- 社会人のドラフト（`workHigh`・`workUniv`）は最後なので選択はない。`draft` の行動のあと、指名なら `join`、指名漏れなら `retire` と同じ流れで `result` まで進む

```js
SchoolOffer = {
  index: 0,
  school: School,                // 入学したらこの School になる（名前も決まっている）
  regularBase: 50,               // レギュラーの基準の総合（段階の基準 + 学校の加減）。確定の学校は null
  regularChance: 0.27,           // いまの総合でのレギュラー確率の目安（確定の学校は 1）。9節 regularChance と同じ値
  growthRegular: 1.4,            // 練習での伸び（レギュラー）。貧乏校は null（毎年抽選）
  growthBench: 0.3,              // 練習での伸び（控え）。貧乏校は null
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

- レギュラーの決まっていない学校（`regularOffset` が数値）で、まだレギュラーでない年は毎年
- レギュラー確定の学校（`rising`、`poor`）は、1年目に1回だけ `guaranteed: true` で出す
- 小学（`kids`）では出さない

ドパゾーンの判定（参照シミュレーションと同じ）：ゾーン中なら 50% で続く（最長3年）、続かなければ終わる（その年は入り直しの判定をしない）。ゾーン外ならモードの確率（ゾーン体質なら2倍）で入る。

### スピン（`spin`）

1. `spin`（リールごとの役と伸び。ケガがちで全部伸びなしの年は `injured: true`）
2. 超特大以上のリールで「〇〇の才」を得たら `abilityGained`（`source: 'homeRun'`）。5つ持っていたら `abilityMissed`
3. この年に大会があり、レギュラーで、出場できる学年なら `phase: 'tournament'` で止まる
4. 大会がある年なのに出られないときは `tournamentSkipped` を出し、「年の終わり」へ
5. 大会がない年（小1〜小5）は、そのまま「年の終わり」へ

### 大会（`playTournament`）

1. `tournament`（結果の段、伸び、下剋上、本番に弱いで下がったか）
2. 「年の終わり」へ

### 年の終わり（エンジンが自動で行う）

段階の最終年でなければ、次の年の「年の始め」へ。最終年なら次の順：

1. 節目の段階（`elementary`、`junior`、`high`、`university`）なら `milestone`、続いて
    1. 克服：マイナス能力ごとに 20% で `abilityLost`（`reason: 'overcome'`）
    2. ひらめき：通常（15%）、レア（5%）の順に独立に抽選し（D-019、貧乏校は2倍）、得たら `abilityGained`（`source: 'inspiration'`）
    3. 継承：チームメイトの並び順に1人ずつ抽選し、得たら `abilityGained`（`source: 'inherit'`、`from` 付き）
2. 中学の終わりなら `growthTypeRevealed`
3. `stageEnded`（その段階の最高成績と大会の実績が確定）
4. その段階にドラフトがあれば `phase: 'draft'` で止まる（節目の抽選はドラフトより前に済ませる。高3・大学4年の節目で得た特殊能力はスカウト評価に入る。D-026 で決定）
5. ドラフトがなければ、次の段階の進学先を選ぶ `phase: 'school'` で止まる（小学の次は中学、中学の次は高校）

### ドラフト（`draft`）（M6 で変更。D-053〜D-057）

1. `draft`（指名されたか、順位、スカウト評価の内訳。球団はない〔D-057〕）
2. 高校・大学のドラフト：`phase: 'draftChoice'` で止まる（6節の pending）
3. 社会人（`workHigh`、`workUniv`）のドラフト：選択なしで、指名なら下の「入団」、指名漏れなら下の「引退」へ（`draftDecision` は `auto: true`）

### ドラフトのあとの選択（`decideDraft`）（M6、D-054）

- 入団（`join`）：`draftDecision`（`choice: 'join'`）→ `draftBonus`（入団時の伸び。D-056）→ `gameEnded`（`ending: 'joined'`）→ `phase: 'result'`
- 拒否して進む（`refuse`）・進む（`continue`）：`draftDecision` → `routeDecided`（`reason: 'refused' | 'undrafted'`。進む先は pending の `nextRoute`。高校は総合が `draft.universityThreshold` 以上なら `university`、未満なら `workHigh`。大学は `workUniv`）→ `phase: 'school'`
- 引退（`retire`）：`draftDecision` → `gameEnded`（`ending: 'retired'`）→ `phase: 'result'`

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
| 年の始め | レギュラー → ゾーン → 当たり年 |
| `spin` | スロット（大会のない年・出られない年は、続けて年の終わりへ） |
| `playTournament` | 大会 → 年の終わりへ |
| 年の終わり（段階の最終年） | 節目（克服 → ひらめき → 継承）→ 次の段階の候補（ドラフトのある段階はドラフトを待つ） |
| `draft` | 指名の判定だけ（M6：球団の抽選はなくなった。D-057） |
| `decideDraft` | `refuse`・`continue` のとき次の段階の候補。`join`・`retire` は引かない（入団時の伸びは乱数を使わない） |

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
| `draft`（社会人で指名漏れ） | `draft`、`draftDecision`（`auto: true`、`retire`）、`gameEnded` |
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
| `regularCheck` | `chance`（0〜1）、`success`、`guaranteed` | レギュラー判定（7節の条件） |
| `zone` | `status: 'enter' \| 'continue' \| 'end'`、`years`（続いている年数。end は 0）、`cause: 'roll' \| 'jackpot'`（enter のときだけ。ほかは null） | ドパゾーンに入った、続いた、終わった |
| `poorLuck` | `luck`（`'jackpot' \| 'normal' \| 'bust'`）、`growthMult`、`zone`（大当たりでゾーン突入なら true） | 貧乏校のその年 |
| `spin` | 下記 Reel の配列 `reels`、`injured`、`zone`、`mult`、`multParts` | スピンした |
| `tournamentSkipped` | `reason: 'notRegular' \| 'notYet'`（notYet は新設で公式戦にまだ出られない） | 大会の年なのに出られなかった |
| `tournament` | 下記 | 大会を戦った |
| `milestone` | `stage` | 節目の抽選を始める（ひらめき・克服・継承の演出の区切り） |
| `growthTypeRevealed` | `growthType` | 成長型が分かった（中学の終わり） |
| `stageEnded` | `stage`、`bestTier`（-1〜4）、`tournamentScout` | 段階が終わった |
| `draft` | DraftResult の全項目（`team` はない〔D-057〕。`decision` は null） | ドラフト判定をした |
| `draftDecision`（M6） | `kind`（ドラフトの種類）、`choice`（`'join' \| 'refuse' \| 'retire' \| 'continue'`）、`drafted`、`rank`（1〜6、指名漏れは null）、`auto`（社会人のドラフトで自動で決まったら true） | ドラフトのあとの選択が決まった（D-054） |
| `draftBonus`（M6） | `rank`、`amount`（`joinBonusByRank` の値。モードの補正・半減・上限の前）、`mult`（モードの成長の補正 `modes[mode].growthMult`）、`growth`（`amount × mult`。全能力に足す前の伸び。半減・上限の前。pending と Ending の `joinGrowth` と同じ値）、`gains`（能力ごとに実際に足した量。半減と上限のあと）、`halved`（半減がかかった能力の識別子の配列）、`capped`（上限で切られた能力の識別子の配列）、`overallBefore`、`overallAfter` | 入団時の伸び（D-056）。`join` のときだけ（値が0でも出す） |
| `routeDecided` | `from`（`'high' \| 'university'`）、`next`（`'university' \| 'workHigh' \| 'workUniv'`）、`overall`（判定に使った総合）、`threshold`（高校のときだけ。大学は null）、`reason`（M6：`'refused'` 指名を拒否した / `'undrafted'` 指名されずに進んだ） | 次の進路が決まった（進む先は自動） |
| `gameEnded` | `ending`（`'joined' \| 'retired'`）、`saved`（joined なら true）、`route`（最後に受けたドラフトの種類）、`drafted`、`draftRank`（1〜6、null） | 1プレイが終わった。このあと `state.ending` が入り、入団なら `state.result` も入る |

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
    school: 1.1,              // 練習での伸び（レギュラー / 控え。貧乏校は当たり年の倍率）
    teammates: 1.09,          // 1 + 成長ボーナス合計
    mode: 1.0,                // モードの成長の補正
  },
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
  growth: 4,                  // 全能力に足す前の伸び（段の伸び × 下剋上 × モードの補正）
  gains: { contact: 4, power: 2, … },  // 能力ごとに実際に足した量（80以上の半減と上限のあと）
  bestTier: 4,                // この段階の最高成績（この大会を含む）
}
```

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
| `scoutBreakdown(state, config?)` | ScoutBreakdown | ドラフト会議・プレイ画面の内訳表示 |
| `draftChance(scoutTotal, draftKind, mode, config?)` | 0〜1 | 内訳表示の「指名確率の目安」 |
| `toSavedPlayer(state, config?)` | SavedPlayer または null | `phase: 'result'` の state から保存データを作る（`state.result` と同じもの）。引退（`state.ending.type === 'retired'`）と、まだ終わっていない state では null（M6、D-053） |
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
  tournament: 3,         // 大会の実績（その段階の最高成績のスカウト点 × 下剋上。未出場は −3）
  school: 2,             // 学校のスカウト補正
  abilities: 1.5,        // 特殊能力の補正の合計（スカウト注目株の+2を含む）
  total: 71.35,          // 合計（ドラフト判定に使う値）
}
```

- `teammateBonusTotal` は、各人の `bonus`（頼れる先輩の+2%を含む）を足して上限 `teammates.bonusCap` をかける（D-020）
- `teammateMatch`（M8、D-068）：`player` は自分（`state.player`。`kind` と `position` を読む）。`position` が同じなら `'same'`（投手の守備位置は `'pitcher'` 1つなので、速球派・技巧派によらず同じ）、`kind` が同じで `position` が違えば `'otherField'`（野手どうしだけ）、`kind` が違えば `'cross'`。`player` が null などで読めないときは例外（`Error`）。倍率は1人あたりのボーナス（ランクの値＋頼れる先輩）全体にかける。継承率の「同じポジション +10%」（`inheritProb`）は M8 でも変えない
- `scoutBreakdown(state)` は、いまの段階（`state.career.stages` の最後）について計算する。段階の途中なら「その時点で一度も出ていなければ −3」として計算する
- 伸びしろ補正は保存時に決まる（11節）。`teammateEval` は保存データの `potentialAdjust` をそのまま使う

## 10. 表示の補助関数（`Dopa.view`）

規則は持たない。数値の見せ方だけを決める。

| 関数 | 戻り値 | 例 |
| --- | --- | --- |
| `statValue(v)` | 整数（切り捨て） | 79.9 → 79 |
| `rank(v, config?)` | `'S'`〜`'G'`（切り捨てた値で決める） | 79.9 → `'A'` |
| `overall(stats)` | 全能力の平均（小数。規則で使う値と同じ） | |
| `overallRank(stats, config?)` | 総合のランク | |
| `velocityKmh(v, config?)` | 整数 km/h。`Math.min(160, Math.floor(110 + v × 0.5))` | 40 → 130 |
| `gradeLabel(stage, year, config?)` | `'小1'`〜`'小6'`、`'中1'`〜`'中3'`、`'高1'`〜`'高3'`、`'大1'`〜`'大4'`、`'社会人1年目'`〜 | |
| `abilityLabel(id, config?)` | 特殊能力の名前（`talent:power` → `'長打の才'`） | |
| `abilityKind(id, config?)` | `'talent' \| 'rare' \| 'minus'` | |
| `versionLabel(config?)`（M7） | `'ver ' + config.meta.version`（`config.meta.versionPrefix` + `version`） | `'ver 0.1'`（タイトル、遊び方の末尾） |
| `outcomeLabel(id, config?)`（M7） | 役の格の名前（`config.slot.outcomes` の `label`）。知らない id はそのまま文字にする | `'homeRun'` → `'超特大'` |
| `reelLine(reel, position, config?)`（M7、D-062） | リールの「今年の成績」`{ stat, outcome, grade, metric, value, mark, text }`。`reel` は `spin` イベントのリール（`stat`・`outcome`・`gain`・`after` を読む）、`position` は `state.player.position`。`grade` は格の名前、`metric` は指標の名前（小さく出す）、`value` は成績（大きく出す）、`mark` は `''`・`'！'`・`'！！'`（`config.slot.outcomes[i].mark`）、`text` は `metric + ' ' + value + mark`。成績は `config.slot.reelStats` の表を役の並びの番号で引く（能力の値やランクとは関係しない）。守備位置ごとの表 `reelStats.byPosition[position][stat]` があればそれを使い、なければ `reelStats.byStat[stat]`（いまあるのは捕手の肩力 `byPosition.catcher.arm` だけ。T-701 で一般化、PO が受け入れ）。球速（`velocity`）だけは `value` が `velocityKmh(reel.after) + 'km/h'`、`metric` は `reel.gain > 0` なら `reelStats.byStat.velocity.metric`（「最速更新」）、そうでなければ `metricNoGain`（「最速」。D-065） | ミートの大 → `{ metric: '打率', value: '3割', mark: '！', text: '打率 3割！' }`、球速の中で after 56 → `{ metric: '最速更新', value: '138km/h', mark: '', … }` |
| `tierLabel(tier, stage, config?)`（M7、D-063） | 大会の段の名前。`config.tournament.tierLabels[stage][tier]`。`stage` がないか知らなければ `tournament.tiers[tier].label`（高校の名前）。`tier` が null・undefined・負なら `config.tournament.noTierLabel`（「出場なし」）。段の範囲外（5 以上）は `undefined`（T-701、PO が受け入れ） | `(4, 'university')` → `'春秋連覇'`、`(4, 'workHigh')` → `'前後期完全優勝'`、`(1, 'junior')` → `'地区大会ベスト8'` |
| `teammateMatchLabel(type, config?)`（M8） | 相性と倍率の文字。`config.teammates.positionMatch[type].label + ' ×' + mult`（倍率は末尾の0を付けない）。知らない type はそのまま文字にして返す（`String(type)`。`outcomeLabel` と同じ扱い。T-801、PO が受け入れ。D-073） | `'same'` → `'同じポジション ×1.5'`、`'otherField'` → `'守備位置が違う ×0.75'`、`'cross'` → `'投手と野手 ×0.5'` |
| `bonusText(x)`（M8） | 成長ボーナスの百分率の文字。`'+'` ＋ 百分率を小数2桁で四捨五入し末尾の0と小数点を省いた数 ＋ `'%'` | 0.045 → `'+4.5%'`、0.0075 → `'+0.75%'`、0.09 → `'+9%'`、0.13499999999999998 → `'+13.5%'`、0 → `'+0%'` |
| `tournamentFormat(stage, config?)`（M7） | `'cup'` か `'league'`（`config.tournament.names[stage].format`。知らない段階は `'cup'`） | `'university'` → `'league'` |
| `routeLabel(route, drafted, config?)` | `'高卒'`、`'大卒'`、`'高卒社会人'`、`'大卒社会人'`。`drafted` が false なら `'引退'`（16節の `draft.routeLabels`。M6 では引退の結果カード用に残す） | |
| `draftRankLabel(rank)` | `'1位'`〜`'6位'`、null なら `'指名なし'`（M6：育成はない。D-055） | |
| `sortPlayers(players, by)` | 並べ替えた新しい配列。`by`：`'new'`（作成の新しい順）/ `'old'` / `'eval'`（評価の高い順）/ `'overall'`（総合の高い順） | 選手名鑑 |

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
      tiers: [2, 3, 4],              // 毎年の大会成績（段）。出ていない年は null。配列の長さはその段階の年数
      bestTier: 4,                   // -1〜4
      draft: { kind: 'high', scout: 74.2, line: 71, drafted: true, rank: 2, decision: 'join' } | null,  // ドラフトがあった段階だけ。
                                     // decision（M6）は 'join' | 'refuse' | 'continue'（保存されるのは入団した選手だけなので 'retire' はない）
    },
    // elementary から最後の段階まで
  ],
  // 結果
  mode: 'normal',
  route: 'high',              // 最後に受けたドラフトの種類（＝入団したドラフト）
  drafted: true,              // M6：保存されるのは入団した選手だけなので常に true（D-053）
  draftRank: 2,               // 1〜6（M6：育成はない。D-055）
  // team は M6 で廃止（D-057）
  draftAge: 18,               // 最後に受けたドラフトの年齢
  potentialAdjust: 8,         // 伸びしろ補正（下記）
  // つながり
  teammates: [ { id: 'p…', name: '…', evalRank: 'B', inherited: 'bigStage' } ],  // inherited は受け継いだ特殊能力。なければ null
}
```

伸びしろ補正（`potentialAdjust`）：

- 通常モードで作った選手：入団したドラフトの種類で `config.teammates.potentialAdjust` の値（high +8、university +3、workHigh +3、workUniv 0）。「指名されなかった −5」は M6 でなくなった（D-053：指名されなかった選手は保存しない）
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

選手の形の検査（`parse` と `addPlayer` の共通。T-308、D-042）：上の SavedPlayer の形に加え、次の範囲を1つでも外れた選手は丸ごと捨てる（`addPlayer` では `BAD_PLAYER`）。

- 能力（`stats` の各値）と `overall`：`config.stats.min`〜`max`（0〜100、両端を含む）の有限の数
- `name`：`validateName`（9節）を通り、整えたあとの形のまま（空でない、8文字以内、制御文字なし、前後に空白なし）
- `career`：段階の数（`config.timeline.stages` のキーの数）以内。各段階の `tiers` はその段階のスピン数以内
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

UI の受け持ち（T-302）：起動時に `localStorage.getItem(key)` を try/catch で読み、`parse` に渡す。保存は `serialize` して `setItem`（try/catch）。localStorage が使えないときは、メモリ上の Store で遊べるようにし、保存できないことを画面に出す。

- `parse` が `ok: false` を返したとき（`error` が `'json'`・`'shape'`・`'version'`）は、UI は localStorage を上書き保存しない（元のデータを残す。D-031、T-302）。`'empty'` はまだ何も保存していないだけなので、ふつうに保存してよい
- `step` の `chooseTeammates` に渡す選手は、人数が `config.teammates.maxCount` を超える、配列でない、形の正しくない選手が入っている、同じ `id` の選手が2人以上いる（M8、D-067）ときは `BAD_ACTION`（5節）
- M8（D-067）：保存データの `teammates`（つながり）に同じ `id` が2つ以上並んでいても（M7 までに同じ選手を何人分も選んで入団した選手）、そのまま読む（捨てない・まとめない・`dropped` に数えない）。結果カード・名鑑では並びのまま出す。相性はつながりに保存しない。保存データの形と版（`v: 1`）は M8 で変えない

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
| `Dopa.ui.fitProblems(root)` | 縦に1画面に収まっているかを調べ、問題の一覧（文字列の配列。空なら問題なし）を返す。検査のしかたは下の「縦の検査」 |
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
| `Dopa.ui.playFx.ZONE_BANNER_MS` | ドパゾーンの帯を出す長さ（ミリ秒）。`{ normal, reduce }` のそれぞれ `{ enter, continue, end }`（T-404。動きを減らす設定の自己テストが読む） |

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
| CSS 変数 `--tap-min` | タップ領域の最小値（px）。自己テストが読む |

自己テストの項目は `Dopa.ui.registerSelfTest(name, fn, { screen })` で足す（`src/ui/selftest.js` の先頭の説明どおり）。

**縦の検査**（自己テスト「縦に1画面に収まる」と `Dopa.ui.fitProblems`）：`.app` は高さが表示領域ちょうどで `overflow: hidden` なので、`html` の `scrollHeight` だけでははみ出しが見えない。そこで `#app` の中の見えている要素の上端・下端を、`#app` の border の内側（と表示領域）を枠として比べる。`.scroll`（中だけが動く箱）の中の要素と、`[data-allow-overflow]` の中の要素は比べない（`.scroll` の箱そのものは比べる）。`#app` の中に `[data-allow-scroll]` があれば、この検査は外す。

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

### 演出（M4、T-401・T-402）

リールの演出は `src/ui/play-fx.js`、画面全体の光・振動・効果音は `src/ui/fx.js`（見た目は `src/styles/fx.css`）。どちらも見た目だけで規則を持たない。結果（役・伸び・ゾーン）はエンジンのイベントで決まっていて、プレイ画面は演出の前に結果を描き終えている。演出はその上に回る絵柄を重ね、左上から順に外す。

| 目印 | 意味 |
| --- | --- |
| `.play[data-fx]` | `'spin'`（演出中）→ `'end'`（終わった・早送りした） |
| `.play[data-fx-hold]` | 溜めている間、その段階（1〜3）。溜めていなければ付けない |
| `.play[data-fx-frozen]` | 見本で演出を止めているとき、その止める時刻の名前（`freezeTime` の name） |
| `.play[data-zone-status]` | その step の最後の `zone` イベントの `status`（`enter`／`continue`／`end`）。なければ付けない（`play.js`） |
| `.play[data-zone-fx]` | 回っている間だけ `'on'`／`'off'`。背景と台を、スピンした年のゾーンの見た目にする（突入の年は止まるまでゾーンにしない、終わる年は止まるまでゾーンのまま）。止まりきったら外し、背景は新しい年の見た目へ移る |
| `.reel[data-fx]` | `'spin'`（回っている）／`'hold'`（溜めている）／`'land'`（止まった） |
| `.reel[data-fx-level]` | そのリールの溜めの段階（1以上のときだけ） |
| `.reel > .reel__roll` | 回る絵柄の帯（`aria-hidden`、`[data-allow-overflow]`）。止まると外す。回っている間は役の絵柄・役名・伸び・印を CSS で隠す |
| `.pstat[data-fx]` | 画面下の能力の行。`'wait'`（そのリールが止まるまで伸びと UP を見せない）→ `'land'`。`'wait'` の間は、数値・km/h・ランクの文字を伸びる前の値（spin イベントの `r.before`）にし、止まったら描いたときの値（伸びたあと）に戻す（D-046、T-404） |
| `.phud__overall` | 上の帯の総合（ランク `.rank` と数値 `.phud__overall-value`）。回っている（`spin`／`hold` の）リールが1本でもある間は、伸びる前の総合（state の能力のうち、スピンした能力だけ `r.before` にして `Dopa.view.overall` で求める）にし、全リールが止まったら描いたときの総合（伸びたあと）に戻す。早送り・画面を離れたとき・動きを減らす設定でも、終わりは伸びたあと（D-049、T-404） |
| `.zone-banner[data-zone-banner]` | 止まりきったあと台の上に短く出すドパゾーンの帯（`enter`：突入！／`continue`：継続 N年目／`end`：終了）。`.zone-banner-layer`（台と同じ大きさ、`aria-hidden`、タップを止めない）の中。見本で止めているときは `[data-held]` |
| `.fx-flash[data-fx-flash]` | 画面全体の光（`homeRun`／`grandSlam`／`champion`）。`position: fixed`・`pointer-events: none`・`aria-hidden`、同時に1枚まで（新しい光で置き換える）。`[data-held]` は見本で止めた光、`[data-soft]` は動きを減らす設定（弱く短く、点滅しない） |
| `button.sound-toggle[data-action="sound"]` | タイトルの右上の効果音のオン・オフ。`aria-pressed="true"` が音あり |

**見本**（`?screen=play&preset=…`。演出の時計を止めて撮る。光・振動・音は `fx-flash-*` の光と `fx-zone-*` の帯のほかは出さない）：`play:fx-spin`・`fx-partial`・`fx-hold`・`fx-landed`（本塁打以上が3本目以降のリールに出た野手のスピン）、`play:fx-flash-homerun`・`fx-flash-grandslam`（一番上の役が本塁打・満塁弾のリールが3本目以降で止まった直後）、`play:fx-zone-enter`・`fx-zone-end`（止まりきったあとの帯）。見本は画面に渡す ctx に `fxFreeze`（止める時刻の名前：`spin`・`partial`・`hold`・`landed`・`flash`・`zone`）を入れる。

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
- 長押しで早送りした間と演出中は `contextmenu` を出さない。演出中の画面（`.screen[data-beats][data-fx="run"]`、`.play[data-fx="spin"]`）は文字選択と端末の長押しメニューを止める（CSS）

**動きを減らす設定**（`prefers-reduced-motion: reduce`）：リールは `TIMING.reduce`、光は `softMs`、ドパゾーンの帯は `ZONE_BANNER_MS.reduce`、画面の演出は時刻を `REDUCE` 倍にする。CSS はすべての animation・transition を 1ms にし、遅れ（delay）を 0 にする（`base.css`）。自己テスト用の差し口（`src/ui/selftest-motion.js`）：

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
- **重複の禁止**（D-067）：選んだ選手のカードは、もう一度押しても枠に入らない（`aria-disabled="true"`、`[data-picked]` を付け、見た目でも選んだことがわかる形）。M7 までの `.pcard__count`（「×2」）はなくす。案内の文から「同じ選手を何人分でも」を消す。上の枠を押して外すと、またそのカードを選べる
- **戻る**（D-070）：「‹」はいまの `ui.head(…, { back })` の `button[data-action="back"]`（モード選択と同じ形）。置く画面：モード選択（いまのまま、タイトルへ）、選手作成の入力（`step(state, { type: 'back' })` でモード選択へ）、選手作成の抽選の結果（`step(state, { type: 'back' })` で入力へ。入力欄に前の名前と守備位置を入れておく）、チームメイト選択（エンジンを動かさず、抽選の結果を止まった形で出す）。エンジンを戻すのは `state.pending.canBack === true` のときだけ（UI は戻れるかどうかを自分で決めない）。抽選の演出中（`ui.screenBusy()` が true の間）は「‹」を押しても戻らない。1年目が始まったあとの画面には「‹」を置かない。戻ったときは演出・音をくり返さない
- **明るい配色**（D-069）：色の値は `src/styles/base.css` の CSS 変数（`--c-*`）にまとめ、`color-scheme: light` にする。画面ごとの CSS と JS の中の色（SVG の絵柄、`ui.outcomeSvg`、タイトルのロゴ、トロフィーなど）も明るい背景に合わせる。ランクの色（S〜G）、ドパゾーン、光・紙吹雪の演出、金色の天才型は明るい背景でも見分けられること。ゲームの規則・文言・DOM の目印は変えない
- **自己テスト**（dev-ui が足す）：「チームメイト選択で、選んだ選手はもう選べない（押しても枠が増えない、`chooseTeammates` に同じ id を送らない）」「カードの相性・ボーナスが `teammateMatch` と、合計が `teammateBonusTotalFor` と同じ」「「‹」で モード選択 ⇄ 選手作成の入力 ⇄ 抽選の結果 ⇄ チームメイト選択 を行き来でき、戻ってから同じ名前と守備位置で作り直すと同じ選手（`state.player` が JSON で同じ）」「1年目が始まったあとの画面に `[data-action="back"]` がない」「本文の文字と背景のコントラストが 4.5:1 以上（大きな文字〔24px 以上、または太字で 18.66px 以上〕は 3:1 以上）。調べる要素とその背景の求め方は dev-ui が決めて自己テストの detail に書く（背景が透明なら祖先の不透明な背景、グラデーションなら最も不利な色で比べる）」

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
| `Dopa.ui.selftestPlay(opts)` | 自己テスト用。タイトルから画面のボタンだけを押して、1プレイを結果カードまで進める。`opts.name`（選手作成で入れる名前）、`opts.pickTeammates(root)`（チームメイト選択で押す。なければ先頭の1枚）、`opts.onStep()`（画面が変わるたびに呼ぶ）、`opts.join`（M6：入団で終わるまで新しい1プレイで遊び直す。引退は保存されないため。最大40回）。ドラフトのあとの選択も主ボタン（指名なら「入団する」、指名漏れなら「〇〇へ進む」）を押し、押す前に `ui.choiceGuard.release()` で受け付け待ちを解く。戻り値 `{ ok, clicks, error, tries }`（`tries` は遊んだ回数）。タイトルの「はじめる」は `ui.nextStartSeed()` を使う（`?seed=N` なら呼ぶたびに N, N+1, …。T-309、D-043） |
| `Dopa.ui.selftestClick(selector)` | 自己テスト用。`#app` の中で selector に最初に当たる要素を押す。押せたら true（ない・無効なら false） |
| `Dopa.ui.screenBusy` | 画面が分けて計算している途中、または演出の途中なら、終わると解決する Promise を置く（`?sim`／`sim` 画面の計算と、プレイ画面の演出〔T-401。見本で演出を止めているときは置かない〕）。自己テストは描いたあと、これが解決するのを最大8秒待ってから測る。画面は終わったとき・早送りしたとき・離れたときに null に戻す |

**`tools/shot.mjs` と保存**：どのページも、ページのスクリプトより先に `localStorage.clear()` を実行してから開く（前の撮影の保存が次に響かない）。撮ったあとに `localStorage` にキーが1つでも残っていたら、そのページを問題（NG）として数える（見本と自己テストは本物の保存を書かない約束を確かめる）。

## 14. バランス検証の入口（`Dopa.sim`、`?sim`、`tools/sim.mjs`）

ブラウザの `?sim` と `node tools/sim.mjs` は、同じ `Dopa.sim` を使う。`tools/sim.mjs` は `src/engine/order.json` の順にエンジンを `vm` で読み込んで呼ぶ。

| 関数 | 戻り値 | 中身 |
| --- | --- | --- |
| `Dopa.sim.autoAction(state, opts, config?)` | action | いまの `pending` に対する自動の行動。`opts.policy`：`'smart'`（進学先を `config.sim.schoolChoice` で選ぶ）/ `'random'`。`opts.forcedSchools`（例 `{ high: 'elite' }`、候補になければ smart で選ぶ）。モードは `opts.mode`、チームメイトは `opts.teammates`（SavedPlayer[]、既定は空）。`decideDraft`（M6、D-054）：smart は「指名なら `join`、指名漏れなら `continue`」（指名率などの不変条件の測り方を M5 までと同じにする）。random は `pending.options` から1つを選ぶ（通しプレイで4つの選択をすべて通すため。乱数の取り方は random の進学先選びと同じ） |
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
| 参照モードの切り替え（`configPatches.reference`） | 参照シミュレーション（`tools/reference/balance_sim.py`）に合わせる差分。T-109 までの中身：`player.positionBonus: 0`、`player.initialStatInteger: false`、`genius.<mode>.startingRareCount: 0`（3モード）、`startingAbilities.talentProb`・`minusProb: 0`、`acquisition.homeRunTalentProb`・`inspirationTalentProb`・`inspirationRareProb`・`overcomeProb: 0`、`schools.types.elite.growthBench: 0.5`（D-009）、`schools.clampTournamentFromYear: false`、`teammates.tournament.normalize: 'renormalize'`（D-015）、`teammates.inherit.baseProb`・`samePositionAdd`・`highSchoolDraftedAdd: 0`、`scout.noTournamentAddsSchoolScout: false`（D-016）、`sim.autoPosition: 'first'`。特殊能力を1つも持たないので、その効果も出ない。T-501（D-045）で足したもの：調整した値を調整前の値（企画書の試算の前提＝参照シミュレーションの値）に戻す。`draft.lines` を `{ high: 71, workHigh: 68, university: 75, workUniv: 79 }`、`modes.easy.draftLineShift: -10`・`modes.veryEasy.draftLineShift: -16`、`schools.types.rising.growthRegular`・`growthBench: 1.2`、`tournament.dist.rising: [0.50, 0.32, 0.14, 0.03, 0.01]`、`schools.poorLuck` の外れ年の `growthMult: 0.6`（配列は丸ごと置き換わるので3行とも書く）。段階1は「企画書の試算の前提で移植を確かめる検査」なので、参照モードは調整前の値で回す | T-109、T-501 |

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
