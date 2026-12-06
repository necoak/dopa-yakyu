# バックログ

PMが更新します。状態は「未着手」「作業中」「検証中」「差し戻し」「完了」「保留」のどれかです。タスクはPMが必要に応じて分けたり足したりします。

## M0 準備（PO 受け入れ：2026-12-05、D-051）

D-013により、実行部隊はPOが直接起動する。割り当て順は下の「M0の割り当て表」を参照。

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-000 | 体制の試運転：PMが実行部隊を1体起動できるか、定義の model と effort が効くか、許可の確認で止まらないかを確かめる（T-001をその1体にやらせる） | pm | — | 完了 | 結果が `docs/decisions.md` に記録され、だめなら「POが直接起動する」形に切り替え済み（D-013：PMに Agent ツールがなく起動不可。POが直接起動する形に切り替え） |
| T-001 | 環境確認（Node、Python、`$CHROME_PATH`、`git push --dry-run`）を `docs/status.md` に記録 | pmo | — | 完了 | 4項目の結果が書かれている（`docs/status.md` に記録済み） |
| T-002 | ファイル構成、`globalThis.Dopa` 名前空間、テスト用の読み込み関数、`node --test tests/` が動く | dev-engine | — | 完了 | 空のテストが1本通る（QA合格。`docs/qa/log.md`） |
| T-003 | `tools/build.mjs` と `src/index.html` の雛形。`dist/index.html` が1枚でできる | dev-ui | — | 完了 | ファイルを直接開いて空の画面が出る（QA合格。`docs/qa/log.md`） |
| T-004 | `tools/check.mjs`（1枚、外部URLなし、500KB以下、viewport、禁止語） | qa | T-003 | 完了 | わざと外部URLを入れると失敗する（qa が作成。外部URL・禁止語を入れると失敗することを実演して合格。`docs/qa/log.md`） |
| T-005 | `tools/shot.mjs`（ヘッドレスChromeで `?screen=` ごとに2サイズ撮影、`?selftest` の結果を読む） | dev-ui | T-003 | 完了 | 雛形の画面のスクリーンショットが撮れる（QA合格。title の2サイズとも OK。`docs/qa/log.md`） |
| T-006 | `docs/api.md`：状態の形、操作、イベント、画面の一覧 | pm（dev-engine、dev-ui と相談） | — | 完了 | 企画書の1プレイの流れをすべて表せる（PO受け入れ：PO が読んで、1プレイの流れを表せていることを確認） |
| T-007 | `src/engine/config.js`：企画書の全数値を1ファイルに | dev-engine | T-002 | 完了 | 企画書の表ごとに対応がコメントで分かる（QA合格。`docs/qa/log.md`） |

### M0の割り当て表（POが起動する順）

| 回 | 同時に起動するもの（書くのは2体まで） | 備考 |
| --- | --- | --- |
| 1 | dev-engine：T-002 ／ dev-ui：T-003 | 持ち場が重ならない。並行でよい |
| 2 | qa：T-002とT-003の検証 ／ pmo：T-001 | qa は読むだけで書かない（`docs/qa/log.md` を除く）。pmo は `docs/status.md` だけ |
| 3 | PM：T-002・T-003・T-001のコミットと T-006（`docs/api.md`） ／ dev-ui：T-005 | T-006 は PM の持ち場。T-005 は T-003 のあと |
| 4 | dev-engine：T-007 ／ qa：T-004 | T-007 は T-002 のあと。T-004 は T-003 のあと |
| 5 | qa：T-004・T-005・T-006・T-007 の検証 | T-004 は自分で作ったものなので、検証は完了条件（外部URLを入れると失敗）の実演で代える |
| 6 | PM：残りのコミット、M0完了報告 | |

## M1 エンジン（PO 受け入れ：2026-12-05）

`docs/api.md` の16節「config.js に足すもの」（★、学校名・大会名・球団名、ルートの呼び名、`sim.browser`、参照モードの切り替え）は、表の「タスク」の列のタスクで足す。`Dopa.engine.kind = 'real'` は T-108 で付ける（api.md 15節）。

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-101 | シード付き乱数、選手作成（ポジション、初期能力、成長型、モード別の天才型、最初の特殊能力） | dev-engine | T-007 | 完了 | 分布のテストが通る（QA合格。解釈は D-027） |
| T-102 | スロットと成長（役、成長型、80以上の半減、モードの補正と上限）、ドパゾーン | dev-engine | T-101 | 完了 | 役の確率と伸びのテストが通る（QA合格。解釈は D-027） |
| T-103 | 進学先（普通+ランダム2）、レギュラー判定、練習の倍率、新設の出場開始、貧乏の当たり年 | dev-engine | T-102 | 完了 | 学校ごとのテストが通る（QA合格。テストの穴2件を T-108 で塞ぐ条件つき。解釈は D-028） |
| T-104 | 大会（5段階、学校別の確率、チームメイトの効果、能力ボーナス、下剋上、スカウトの最高成績） | dev-engine | T-103 | 完了 | 大会のテストが通る（QA合格。大会名の造語化を T-108 で。解釈は D-029） |
| T-105 | 進路とドラフト（大学に進む境目、年齢別の指名ライン、モードの補正、指名順位） | dev-engine | T-104 | 完了 | ルートのテストが通る（QA合格。テストの穴1件を T-108 で塞ぐ条件つき。解釈は D-030） |
| T-106 | 特殊能力（獲得、効果、上限5つ、克服、ひらめき） | dev-engine | T-102 | 完了 | 能力ごとのテストが通る（QA合格。解釈は D-028） |
| T-107 | チームメイト（評価ランク、伸びしろ補正、成長ボーナスの上限、継承、モードの扱い）と保存形式 | dev-engine | T-105 | 完了 | 継承と保存の往復のテストが通る（QA合格。テストの穴3件と軽微な指摘を T-108 で。解釈は D-031） |
| T-108 | 状態と操作の関数（`docs/api.md` どおり） | dev-engine | T-105、T-106、T-107 | 完了 | （QA合格。持ち越し条件(1)〜(6)はすべて満たした。選手IDの置き場所は `state.setup.playerId`、D-033。要修正1件は T-109 の条件へ）1プレイを操作だけで最後まで進められる。あわせて QA から持ち越した条件をすべて満たす：(1) `tests/engine/school.test.js` に、同じ年のゾーン突入と大当たりで zone の enter が1回だけ出ること・ゾーンが終わった年の大当たりで enter（`cause: 'jackpot'`）が出ることのテスト、yearStart 経由でモード別のゾーン入り率とゾーン体質の2倍を確かめるテスト（T-103）、(2) `tests/engine/draft.test.js` に、スカウト評価50以上・総合50未満（とその逆）の選手の高校指名漏れの行き先のテスト（T-105）、(3) `tests/engine/save.test.js` に、career の bestTier・regularYear の範囲検査、`toSavedPlayer` の overall を丸めた stats から計算すること、継承の候補（inheritCandidates）の重複除外のテスト（T-107）、(4) 大会名「わかば杯」「あおば杯」を造語に替える（T-104、D-029）、(5) `join` は `normalizePlayer` の結果を写す（T-107）、(6) 公開名（`Dopa.engine`・`Dopa.view`・`Dopa.save`・`Dopa.fixtures`・`Dopa.sim`）をつなぎ、`Dopa.engine.kind = 'real'` を付ける（api.md 15節）。また、選手を作る前の選手IDの置き場所を決めて `docs/api.md` 4節に追記する案を PM に出す |
| T-109 | `tools/sim.mjs` と参照モード、`?sim` 用の入口 | dev-engine | T-108 | 完了 | 不変条件ごとの合否が表示される。あわせて T-108 の QA の指摘を直す：(a) `Dopa.fixtures.samplePlayers` の見本の選手の名前を架空の名前でばらけさせる（config.sim に名前の一覧を置き、playOne に name を渡す。D-032）、(b) `?sim` の既定2000人がブラウザで固まらないようにする（分割して実行するか、既定を小さくする）、(c) 参照モードで、通常モードの指名率の差（全機能を切っても参照シミュレーションより約+5pt）を確認する（QA合格。(a) `config.sim.sampleNames`、(b) 既定1000人と `overviewJob` で分けて進める入口〔画面側は T-306〕、(c) 参照モードに初期能力の小数と D-021 の切り詰めなしを足して段階1に合格。全機能での差の内訳は D-038。不変条件の解釈は D-037） |
| T-110 | 検証：単体テストの見直しと、バランス段階1の判定 | qa | T-109 | 完了 | 段階1の基準に合格（QA合格。seed 1・2・1000003 で3基準とも合格。段階2は I1・I2・I6 が不合格で M5 で調整〔D-038〕。テストの抜けと軽微な指摘は T-308 へ） |

## M2 画面の骨格（M1と並行。PO 受け入れ：2026-12-05、D-051）

T-201 の仮のエンジン（`src/ui/fake-engine.js`）は、本物のエンジン（T-108）が入ったので M2 中に削除した（T-301 の前倒し、D-036。一度もコミットされていない）。画面IDと仮の状態は api.md 12節。

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-201 | 仮のエンジン（`docs/api.md` どおりの形だけ返す） | dev-ui | T-006 | 完了 | 全画面へ進める（QA合格。仮のエンジンは T-301 の前倒しで削除済みで履歴にない。コミット e61c854） |
| T-202 | レイアウトと配色、画面の切り替え、`?screen=` と `?seed=` | dev-ui | T-201 | 完了 | 2サイズで横スクロールがない（QA条件つき合格。条件の「縦の自己テストを直す」は T-203 で直して合格。コミット e61c854） |
| T-203 | タイトル、モード選択、選手作成、チームメイト選択 | dev-ui | T-202 | 完了 | スクリーンショットで崩れがない（再検証で QA合格。球速の折れを直し、投手の見本 create:reveal-pitcher を追加。実機で確認：文字の大きさ設定を変えた端末での折れ。コミット 24dc8a9） |
| T-204 | プレイ画面（リール3本×2段／3本+2本、能力一覧、レギュラー表示、タップでスピン） | dev-ui | T-202 | 完了 | 1画面に収まる（高さ560以上。D-034）（再検証で QA合格。軽微な指摘は T-306 へ。コミット a87d8f0） |
| T-205 | 進学先選択、レギュラー発表、大会、ドラフト会議、結果カード、選手名鑑、遊び方 | dev-ui | T-202 | 完了 | スクリーンショットで崩れがない（再検証で QA合格。実機で確認：文字の大きさ設定を変えた端末での折れ、社会人の行の段のずれの見え方。軽微な指摘は T-306 へ。コミット 0be6890） |
| T-206 | 検証：全画面のスクリーンショットと自己テスト | qa | T-203、T-204、T-205 | 完了 | ゲートに合格（T-205 の再検証で `node tools/shot.mjs` 全体 144枚・全画面の自己テストが合格、`--no-minify` との画像の一致も確認。PO が完了とした。コミット c7bcdc5） |

## M3 統合と保存（PO 受け入れ：2026-12-05）

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-306 | M2 の後始末（画面側）：(1) `tools/build.mjs` の縮小器の不具合の修正。`scanTemplate` が開きのバッククォート自身から読み始め、テンプレート文字列の本文をコードとして扱う（`` `a // b` `` が壊れる等）。開きの走査を i+1 から（`}` のあとの続きは i のまま）。変換関数を分けて公開し、テンプレート文字列の本文に `//`・`/*`・字下げ・`'` を入れた回帰テストを足す（置き場所は tests/static〔qa の持ち場〕か、tests/build/ を新設して dev-ui の持ち場にするかを PO に案を出す）。(2) 古いコメント：`src/ui/screens/tournament.js` の「仮のエンジンでは起きない」と、`missing` のときの代わりの見本の分岐。(3) 結果カードの経歴で「社会人（高卒）」の行だけ本文の開始位置がずれる（`.career__row` の左の列が auto）。(4) T-204 の QA の軽微な指摘：自己テストが `ui.playShownEvents` で自分自身と答え合わせしている件、満塁弾のリールの能力名のコントラスト。(5) `?sim` の画面を `Dopa.sim.overviewJob` で分けて計算する形に直す（T-109 の報告：`job.step(Dopa.config.sim.browser.stepN)` を `setTimeout(tick, 0)` でくり返し、true で `job.result()` の rows を描く。進み具合は `job.done`/`job.total`、離れるときは `clearTimeout`、`overviewJob` がなければ `overview`） | dev-ui | T-206、(5) は T-109 のコミット後 | 完了 | 回帰テストが通る、`node tools/shot.mjs` 全合格、`--no-minify` と既定のビルドで画像が一致（QA合格。コミット 8fe2625〔result.js と stages.css は T-306 の部分だけ。残りは T-302 のコミット〕。回帰テストの置き場所は PO の決定で `tests/build/`〔dev-ui の持ち場。縮小器は `tools/minify.mjs` に分けた。CLAUDE.md の表に追記済み〕。軽微：キーワードと同じ名前のプロパティのあとの `/` を正規表現と読む〔src に該当なし、止まればビルドが失敗して気づける〕） |
| T-307 | `src/engine/public.js` の古いコメント（fake-engine への言及）を直す | dev-engine | T-110 | 完了 | T-308 にまとめた（T-308 の(3)で直す） |
| T-308 | T-110 の QA の指摘（エンジン側のテストの抜けと軽微な直し）。(1) 配線のテスト（重大度 中）：`game.js` が段階（6段階）とモードごとに正しい引数を slot・tournament・draft に渡すことを、`step` の結果と関数単体の結果の一致で確かめる。抜けていた例：大卒社会人のスピンにチームメイトの成長が効くこと、中学・高卒社会人の大会にチームメイト補正が効くこと、大卒社会人のドラフトにモード補正が効くこと、大学の大会が学校の種類どおりであること。(2) 調整の対象でない企画書の数値を固定するテスト：ゾーン継続50%、〇〇の才の1.3倍、練習の鬼の空振り半分、ケガがち5%、最初から持つ才30%・マイナス10%、速球派50%（M5 で動かす数値は固定しない）。(3) 軽微：`newGame` の seed に `''` や `true` を受け入れない、選手名の改行を `validateName` で拒む、`normalizePlayer` の範囲検査（能力0〜100、総合、名前の長さ、配列の長さ）、段階1の基準2で片方だけ300人未満なら不合格にする、`node tools/sim.mjs --help` の末尾の余分な1行、`src/engine/public.js` の古いコメント（T-307 をここにまとめた） | dev-engine | T-110 | 完了 | (1)〜(3) のテストが通る。(1) は game.js の配線を変える突然変異（T-110 で生き残った4件）を検出する。(2) の数値を変えるとテストが落ちる。`node --test tests/` と `node tools/check.mjs` が合格（QA合格。`tests/engine/game-wiring.test.js`〔T-110 の4件をすべて検出、追加の突然変異10件中8件を検出〕、`tests/engine/design-values.test.js`〔企画書の7つの数値〕、`validateName` の `'badChar'`、`normalizePlayer` の範囲検査、段階1の基準2の片方だけ300人未満は不合格〔D-040〕、速球派50%は D-041、seed と名前と保存データの範囲は D-042。生き残った突然変異〔段階の終わりの milestone.run への配線〕は T-310 へ） |
| T-301 | 仮のエンジンを本物に置き換える | dev-ui | T-110、T-206 | 完了 | 1プレイを画面で最後まで遊べる（自己テストで確認）（済み：仮のエンジンの削除は M2 中に前倒し〔D-036〕、本物のエンジンへの置き換えは T-108 で済み、ビルドの縮小と shot.mjs の `--dist`・`--out`、コミット fbd190a。残りの自己テスト「全画面へ進める」と保存の4項目も QA合格、コミット 4e347c7〔T-302・T-303 と同じファイルのためまとめた〕。不具合1件：`--seed N` 付きの撮影で自己テスト「遊んだ選手を次のチームメイトに」が必ず不合格〔自己テスト側の問題。T-309 で直す〕） |
| T-302 | localStorage への保存（`dopadama.v1`、200人まで、削除、使えないときの動き） | dev-ui | T-301 | 完了 | 保存と読み込みが往復できる（QA合格。`src/ui/storage.js`、localStorage はふつうに開いたときだけ使う。shot.mjs が撮影前に消し、残りを NG にする。api.md 13節。コミット 4e347c7。軽微な指摘は T-309 へ） |
| T-303 | 選手名鑑とチームメイト選択を本物のデータで動かす | dev-ui | T-302 | 完了 | 保存した選手を連れていける（QA合格。名鑑・チームメイト選択の保存の知らせと見本〔roster-dropped・nosave・locked、teammates-locked、title-nosave、result-unsaved〕。コミット 4e347c7） |
| T-304 | 通しプレイの自動テスト1万回 | qa | T-108 | 完了 | 例外なし、不変の性質がすべて保たれる（QA合格。`tests/flow/mass.test.js`：既定600回、`DOPA_FLOW_N=10000` で1万回。実測 1万回で例外0・違反0、約55秒。本物の localStorage の往復は `tests/flow/eval/real-storage.eval.js`。コミット cd83a70） |
| T-309 | T-302・T-303・T-301 の QA の指摘と D-039。(1) T-301 の自己テストの seed 指定の不具合：タイトルの「はじめる」が `ui.params.seed` を毎回 `startNewGame` に渡すため、1回目と2回目が同じ id になって上書きされ、「遊んだ選手を次のチームメイトに」が必ず不合格になる。2回目の前に `ui.params.seed` を変えるか null にする。(2) PO の暫定の決定 D-039：読めなかった選手がいる（dropped>0）とき、最初に上書きする前に元の文字列を `dopadama.v1.bak` に1回だけ控える（すでに .bak があれば上書きしない）。知らせの文言もそれに合わせる。自己テストを足す。(3) 軽微：結果画面の「名鑑が200人を超えました」の帯の見本と画像、往復の自己テストが空でない本物のキーでも汚さないことを確かめられる形、teammates-locked の本文を版違いの場合に合わせる、`selftest-save.js` の getItem/removeItem も try/catch で包む | dev-ui | T-302、T-303 | 完了 | `node tools/shot.mjs title --seed 5 --details` で合格。(2) の自己テストが通る。`node tools/shot.mjs` 全合格、`node --test tests/` と `node tools/check.mjs` が合格（QA合格。(1) タイトルの「はじめる」は `ui.nextStartSeed()`〔D-043〕で、seed 5・0・7・42・31337・-5・4294967295 と seed なしで title 14/14 合格。(2) `storage.js` の控え〔`<key>.bak`〕と自己テスト「読めなかった選手を控える」、`tests/flow/eval/real-storage.eval.js` で本物の localStorage でも確認、不具合入りのコピー5種を検出。(3) 見本 `result:over`・`roster:dropped-kept`・`roster:backupfail`・`create:badchar`、チームメイト選択の空の説明 `ui.saveEmptyLines`。`node --test tests/` 423本・`node tools/check.mjs` 11項目・`node tools/shot.mjs` 166枚すべて合格。コミット 4b8fe63。気づき2件〔seed 付きの URL の保存、既にある .bak の文言〕は T-406 へ） |
| T-310 | 段階の終わりの `milestone.run` への配線のテスト（T-308 の QA の指摘）：`game.js` の `endStage` で `schoolType` を常に `'public'` にしても、`inheritHook` の `stage` や `year` をずらしても、どのテストも落ちない。`tests/engine/game-wiring.test.js` に `checkEndStage` を足し、`step` の結果と `milestone.run` 単体の結果の一致で確かめる | dev-engine | T-308 | 完了 | 上の突然変異（`schoolType` を常に `'public'`、`inheritHook` の `stage`・`year` のずれ）を検出する。`node --test tests/` と `node tools/check.mjs` が合格（QA合格。`checkEndStage` を追加し、指定の突然変異3件をすべて検出、追加を含め18件中17件を検出〔残る1件は同値の変更〕） |
| T-305 | 検証：統合後の全ゲート（M3 の完了条件：通しプレイ1万回で例外なし、保存と読み込みが往復できる、localStorage が使えなくても遊べる） | qa | T-303、T-304、T-308、T-309、T-310 | 完了 | 全ゲートに合格（QA合格。HEAD 6eef750 に T-310 を重ねて別の場所で検証。`node --test tests/` 423本、通しプレイ1万回 51.8秒・例外0・違反0、`node tools/check.mjs` 11項目、`node tools/shot.mjs` 166枚と real-storage.eval.js 合格。D-044） |

## M4 演出（PO 受け入れ：2026-12-06、D-051）

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-406 | T-309 の QA の気づきと D-043。(1) D-043：`?seed` 付きの URL は確認用なので localStorage に保存しない（`ui.usesBrowserStorage` の条件に `seed` を加える）。自己テストと `tools/shot.mjs` の `--seed` の経路、「遊んだ選手を次のチームメイトに」の自己テストが、seed 付きで localStorage に保存することを前提にしていないか再確認する。(2) すでに `.bak` があるときに新しく読めなかった選手が出た場合、知らせ「データは控えに残しています」は不正確（新しく読めなかった分は控えにない）なので、「以前の控えが残っています」など正確な文言にする | dev-ui | T-309 | 完了 | `?seed=N` で開くと localStorage を読みも書きもしない（自己テストか `tests/flow/eval/real-storage.eval.js` で確認）。すでに .bak がある場合の文言が正確。api.md 13節と合う。`node tools/shot.mjs` 全合格、`node --test tests/` と `node tools/check.mjs` が合格（QA合格。`?seed=N`〔値なし・数字でない値も〕で開くと本物のキー〔dopadama.v1 と .bak〕への getItem/setItem/removeItem が0回、`saveStatus` は mode=off・reason=seed、結果カードは「名鑑に入れました（確認用の URL なので保存しません）」で data-saved=0。前からある別の .bak では `backupOld` と「以前のデータは控えに残しています。今回読めなかった分は控えにありません」。`tests/flow/eval/real-storage.eval.js` に節8・6c2 を足し、HEAD の dist では不合格になる〔検出力あり〕。自己テスト「確認用の URL では保存しない」と突然変異4種の検出を確認。`node --test tests/` 423本・`node tools/check.mjs` 11項目・`node tools/shot.mjs` 全合格。コミット 2a97dd9） |
| T-401 | リールの回転と順に止まる動き、上位の役ほど溜める | dev-ui | T-305 | 完了 | 状態ごとのスクリーンショット（QA合格、実機で確認が要る項目あり。`src/ui/play-fx.js`：左上から順に止まり、三塁打以上は溜める〔段階1〜3〕。回転中は役・伸び・タグ・UP を隠し、`ui.screenBusy` を立てタップを通さない。早送り `ui.playFx.skip()` で演出なしの描画と一致。見本 play:fx-spin・fx-partial・fx-hold・fx-landed を3サイズ×reduce/normal で撮って確認。新設 `tests/flow/eval/fx.eval.js` で24プレイ・378スピンの結果の隠し方を実測し合格。自己テストの突然変異10件を検出、生き残り4件〔CSS で隠す部分〕は fx.eval.js が検出〔自己テストへの追加は T-404〕。コミット 2a97dd9） |
| T-402 | ドパゾーン、本塁打以上の光、振動、効果音（Web Audio） | dev-ui | T-401 | 完了 | 演出の状態のスクリーンショット（QA合格、実機で確認が要る項目あり〔音色・音量・iOS の解錠、振動の強さ、光のピークのまぶしさ、帯の動き、音の設定の開き直し〕。`src/ui/fx.js`〔`ui.fx` の光・振動、`ui.sound` の効果音12種、タイトル右上の音のオン・オフ、設定キー `dopadama.v1.sound`〕、ドパゾーンの台・背景〔`data-zone-fx`〕と帯〔`.zone-banner`〕。新設 `tests/flow/eval/fx-effects.eval.js`〔作りものの AudioContext・vibrate・userActivation を差し込む〕で、操作前に AudioContext を作らない、光は本塁打以上だけで同時1枚・タップを止めない、ゾーンの見た目が zone イベントと一致、確認用 URL で設定を読み書きしない、振動の例外で壊れない、を確認。`node --test tests/` 423本・check 11項目・shot 190枚 全合格。軽微な指摘は T-404 へ。コミット 2a97dd9） |
| T-403 | 天才型、レギュラー発表、大会の勝ち上がり、全国優勝、貧乏校の当たり年、継承、ドラフト会議の演出 | dev-ui | T-401 | 完了 | 演出の状態のスクリーンショット（QA合格、実機で確認が要る項目あり。差し戻しなし。新設 `src/ui/beats.js`〔`ui.beats`：拍を順に進める時計。描き終えた画面の要素を拍の時刻に順に見せ、演出中の主ボタンは「早送り」・タップで早送り〕、`src/styles/beats.css`、`src/ui/selftest-beats.js`。見本13個〔create:fx-genius-charge・fx-genius-burst、regular:fx-drum・fx-luck、tournament:fx-climb・fx-top・fx-champion・fx-choke、draft:fx-wait・fx-hold・fx-pick・fx-miss、school:fx-inherit〕を2サイズで撮って目で確認。新設 `tests/flow/eval/beats.eval.js` で、どの演出の始まりにも結果が見えない・タップと skip の終わりの見た目が演出なしと一致・全国優勝の光と振動と音が1回・離れたあとに残らないことを実測。`node --test tests/` 425本・check 11項目・shot 216枚 全合格。軽微な指摘(a)は D-050 で決定、(b)は pstat.eval.js が検出、(c)は QA が fx-effects.eval.js を直した。コミット c3655f2） |
| T-404 | 長押しの早送り、`prefers-reduced-motion`、遊び方の本文。QA（T-401・T-402）からの持ち越し：(1) D-046：回転中の画面下の能力一覧は伸びたあとの値を薄く見せているので、リールが止まるまで伸びる前の値（spin イベントの `r.before`）を出し、そのリールが止まったら伸びたあとの値に更新する。(2) T-401 の自己テストは data 属性しか見ず、CSS で隠す部分（回転中の `.reel__gain`・UP・タグ／倍率／出来事・台の色）を外しても合格する。`getComputedStyle` の visibility や見た目を見る検査を足す。(3) T-402 の自己テストの振動の節は、headless では `navigator.userActivation.hasBeenActive` が false のまま呼ぶため、例外・ない場合の経路を通っていない。userActivation を差し替えてから試す。あわせて、ページを開いただけでは AudioContext を作らないことを自己テストでも確かめる | dev-ui | T-402、T-403 | 完了 | 自己テストで確認（QA合格、実機で確認が要る項目あり〔指で長押しした手ざわり、端末のメニュー・文字選択が出ないか、スクロールとの区別、iOS Safari で離したあとの click〕。差し戻しなし。新設 `src/ui/hold.js`〔長押し 350ms・動き 10px・離したあと 400ms の click を捨てる。`ui.playFx` と `ui.beats` を早送りし印「≫ 早送り」を出す〕、`src/ui/selftest-motion.js`〔動きを減らす設定でどの演出も短い。`ui.forceMotion`・`ui.fxKind`・`ui.fxRestore`〕、遊び方の本文〔企画書と1文ずつ突き合わせて矛盾なし〕。持ち越し4件：(1) D-046 と D-049〔上の帯の総合も止まるまで伸びる前〕、(2) CSS で隠す部分の自己テスト、(3) 振動の節と AudioContext、(4) 公式戦の学年の注記の自己テスト。新設 `tests/flow/eval/hold.eval.js`・`pstat.eval.js`。`node --test tests/` 425本・check 11項目・shot 216枚 全合格。コミット 5241045） |
| T-405 | 検証：演出の後も全ゲートに合格、実機確認の項目一覧を作る | qa | T-404 | 完了 | ゲートに合格、一覧が `docs/qa/device-check.md` にある（QA合格。対象は HEAD 934b7a2。全ゲートは T-503 と同じ値で合格。各演出の状態のスクリーンショット〔reduce と normal、390x844・360x640、play は 360x560 も〕があり、`prefers-reduced-motion` で演出が 0.15 倍に短くなることを自己テストと eval 4種で確認。実機確認の一覧 `docs/qa/device-check.md` を新設〔24項目：高9・中10・低5。開き方、iOS Safari・Android Chrome の注意、見本を直接開く URL 付き〕。差し戻しなし。M4 の受け入れは D-051。コミットは T-504 でまとめた） |

## M5 調整・QA・リリース（PO 受け入れ：2026-12-06、D-051）

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-501 | バランス段階2：不変条件I1〜I10を満たすよう `config.js` を調整（3回まで） | dev-engine | T-405 | 完了 | `node tools/sim.mjs` で全項目合格（QA合格。値は D-045：指名ライン 77/73/81/86、接待・超接待の補正 −12/−18、新設の練習1.3倍、新設の大会 [.45,.32,.16,.05,.02]、外れ年0.5倍、I9 は50万人で測る〔`sim.cli.stage2.nI9`〕、新設の★ 3/3/2/2。`node tools/sim.mjs` を seed 1・2000003・4000037・7000001 の4つで回し I1〜I10 全合格、`--stage1` も seed 1・1000003 で合格。参照モードは調整前の値に戻す〔`configPatches.reference`〕。`node --test tests/` 425本・check 11項目合格。**余裕の小さい不変条件**：I9 は真の割合が10万人あたり約3.5人〔400万人で141人〕で上限5に近く、50万人の測定で1回あたり約4%の確率で偶然落ちうる〔D-047〕。I6 の上位5%〔貧乏−普通〕の余裕は +0.14〜+0.41〔偶然落ちる見込みは1%未満〕。M4 の T-405 より先に前倒しで行った） |
| T-502 | 企画書の数値を調整後の値に合わせる案を作る（反映はPO） | pm | T-501 | 完了 | 差分の一覧がPOに渡っている（置き場所：`docs/decisions.md` の末尾「付録：T-502 企画書の更新案」。差分33件〔K-01〜K-33〕。未決事項は本文に入れたうえで「暫定で決めたこと（最終報告でユーザーに確認）」に改める案Bを推奨。測定は `node tools/sim.mjs --workers 2 --seed 1`、`--overview --bonus 0.09 --n 15000 --seed 1`、回数別の最終総合と指名順位は `Dopa.sim.playOne` で同じ seed 1〜500000 を数えた。PO が企画書に反映して受け入れた〔D-048、案B。K-25 の「−3以下」は PO が「+2以下」に訂正〕。企画書と記録をまとめてコミットした） |
| T-311 | `tests/engine/design-values.test.js` の文言合わせ：企画書の更新（T-502、D-048）で探す文言が変わったので、探す文言を値を含む最小限の部分にする（言い回しの小さな変更では落ちず、値が変われば落ちる） | dev-engine | T-502 | 完了 | `node --test tests/` に合格（QA合格。探す文言8件はどれも値を含み、作業用コピーの企画書で値を変えた7通りはすべて該当の1本が落ち、言い回しだけの変更では落ちない。コミット c6eb973） |
| T-503 | 総合テストと最終の静的チェック、全画面のスクリーンショット | qa | T-501 | 完了 | 全ゲートに合格（QA合格。対象は HEAD 934b7a2。`node --test tests/` 425本合格、通しプレイ1万回で例外0、ビルドの再現〔2回で sha256 が同じ〕、`node tools/check.mjs` 全11項目〔439,798 バイト〕、`node tools/shot.mjs` 216枚＋normal 192枚 すべて合格、eval 6種すべて合格、`node tools/sim.mjs --stage1` 合格、`node tools/sim.mjs` I1〜I10 全合格〔I9 は 50万人で17人、D-047〕。差し戻しなし。M5 の受け入れは D-051。コミットは T-504 でまとめた） |
| T-504 | リリース：`dist/index.html` のコミット、最終の `docs/status.md`、最終報告の下書き | pm、pmo | T-503 | 完了 | POに受け入れ依頼が出ている（PO が M4・M5 を受け入れ、MVP の全マイルストーン M0〜M5 を受け入れた〔D-051〕。`dist/index.html` は 934b7a2 でコミット済みで、いまのビルドと同一。最終の `docs/status.md`〔pmo〕、`docs/qa/log.md` の T-503・T-405 の行、`docs/qa/device-check.md`、決定 D-051・D-052 をコミットした。最終報告は PO がチャットで書くので、下書きは作らない〔PO の指示〕。push は PO） |

## M6 ユーザーの返事の反映（D-053〜D-059。PO 受け入れ：2026-12-06、D-060）

ユーザーが暫定の決定（D-001〜D-008）に返事をし、PO が D-053〜D-058 を決めた（2026-12-06）。約束は `docs/api.md`（17節の 2026-12-06 M6 の行）。企画書（`docs/game-design.md`）は PO が書き換えた。T-603 の QA の指摘のうち、入団時の伸びの目安（モード補正）は T-605、選択の押し間違い対策は T-606 で直した（D-059）。D-056 の「入団時の伸びにもモードの成長の補正をかける」は PO の決定（文書は T-604 で直した）。

| ID | タスク | 担当 | 依存 | 状態 | 完了条件 |
| --- | --- | --- | --- | --- | --- |
| T-600 | 準備：D-053〜D-058 の記録、旧決定（D-001・D-002・D-003・D-008・D-024・D-030）への注記、`docs/api.md` の約束の変更（4〜14節・16節・17節）、M6 のタスク分け | pm | — | 完了 | `docs/decisions.md`・`docs/api.md`・`docs/backlog.md` が更新され、PO に報告済み（コミットは T-604 でまとめて） |
| T-601 | エンジンの変更（D-053〜D-058、`docs/api.md` M6 の行のとおり）。(1) ドラフトのあとの選択：局面 `draftChoice`、pending `decideDraft`（`kind`・`drafted`・`rank`・`options`・`nextRoute`・`overall`・`threshold`・`joinBonus`）、行動 `decideDraft`（join・refuse・retire・continue。options にないものは `BAD_ACTION`）。社会人のドラフトは選択なし（指名なら入団、指名漏れなら引退。`draftDecision` は `auto: true`）。(2) イベント `draftDecision`・`draftBonus`、`routeDecided` の `reason`、`gameEnded` の `ending`・`saved`。`state.ending`（Ending）を足し、`state.result` は入団のときだけ SavedPlayer、引退は null。`toSavedPlayer` は引退で null。(3) 入団時の伸び（D-056）：`config.draft.joinBonusByRank` `[3,2,2,1,1,1]`、80以上の半減（伸ばす前の値で判定）とモードの上限、倍率はかけない、拒否したら伸びない、参照モードは0。(4) 育成の廃止（差が −3 未満でも6位。`developmentLabel` 削除、`view.draftRankLabel` から育成を削除）。(5) 球団の廃止（`draft.teams`、DraftResult・`draft` イベント・SavedPlayer の `team`。球団の乱数を引かない）。DraftResult と経歴の `draft.decision`。(6) 保存：`save.maxPlayers` 20、形の検査に `drafted: true`・`draftRank` 1〜6、`parse` の古いデータの読み替え（`drafted: false` は捨てて `dropped` に数える、`'development'` は6位、`team` は除く、`decision` がなければ指名＝join・指名漏れ＝continue）。`potentialAdjust.undrafted` の削除。(7) sim：`autoAction` の decideDraft（smart は指名なら join・指名漏れなら continue、random は options から）、`playOne` の `saved` は引退で null、集計は `state.ending` から、`undrafted.meanEval` は null。`Dopa.fixtures`：`result` は入団で終わった状態を探す（`sim.fixtureSearchMax`）、`samplePlayers` は入団した選手だけ。(8) テスト（`tests/engine/`）を新しい流れに合わせ、上の各項目のテストを足す。`tests/engine/design-values.test.js` は PO の企画書の書き換えが済んでから文言を合わせる（済んでいなければ報告に書く）。(9) バランス：`node tools/sim.mjs` の段階2を測り直す（D-056 と乱数の順番の変化で I3・I8・I10 などが動く）。不合格なら `docs/dev-plan.md` 5節の調整の範囲（config の値だけ）で3回まで直し、直した値を報告する。段階1（`--stage1`）は参照モードで伸びを0にして合格のまま | dev-engine | T-600 | 完了 | `node --test tests/` に合格（tests/flow と tests/build の失敗は、新しい流れによるものなら一覧にして報告し T-602・T-603 で直す）、`node tools/sim.mjs` の段階2が全項目合格、`--stage1` が合格、api.md の M6 の形と実装が一致（違えば PM に相談）（QA 合格。`docs/qa/log.md` の T-601 の行。入団時の伸びのモードの補正は PO の決定でかける〔D-056 を訂正〕） |
| T-602 | 画面の変更（D-053〜D-058）。(1) ドラフト画面（`draft`）：`phase: 'draftChoice'` で `pending.options` の選択のボタンを出す（指名：「入団する」「指名を拒否して〇〇へ進む」、指名漏れ：「やめる（引退）」「〇〇へ進む」。〇〇は `nextRoute` の段階名。`joinBonus` を小さく添えてよい）。社会人は選択なしで結果へ。拒否・やめるは押し間違いを防ぐ（確かめの一手間を入れるかは dev-ui が決めて報告）。(2) 球団名の表示をすべて消す（「〇位指名」だけ）、育成の表示を消す。(3) 入団時の伸びの演出（小さく。`draftBonus` の `gains`）。(4) 結果カード：引退は `state.ending` で描き、「この選手は保存されません」の旨を出す。入団は従来どおり。(5) 保存：`gameEnded` の `saved` が true のときだけ名鑑に足す（`ui.act`）。名鑑とチームメイト選択の上限20（D-058。超えたら古い順に削除を促す）、保存の知らせの文言（古いデータの指名漏れの選手を読めなかったとき、`.bak` に控えた旨）。(6) 遊び方の本文（ドラフトのあとの選択、引退は保存されない、育成・球団なし、20人まで）。(7) T-403 のドラフトの演出（`ui.beats`）を新しい流れに合わせる（演出のあとに選択を出す。球団の拍を消す）。(8) 見本（api.md 12節の M6 の7個：`draft:choice-pick`・`choice-miss`・`choice-univ`・`work-retire`、`result:retired`・`bonus`、`roster:full`）と自己テスト（選択の4通り、引退は保存しない、20人の上限）、`tests/build/`、`tools/shot.mjs` の撮影。`docs/api.md` 13節に足すもの（演出の拍の名前など）は PM に相談 | dev-ui | T-601 | 完了 | `node tools/shot.mjs` の全画面・全見本で自己テスト合格、`node tools/check.mjs` 合格、`node --test tests/` の tests/build 合格、画面に球団名と育成が出ない（QA 合格。T-603 で検証。押し間違い対策は T-606） |
| T-603 | 検証：(1) T-601・T-602 の受け入れ（api.md M6 の形どおりか、D-053〜D-058 の規則どおりか）。(2) `tests/flow/`（qa の持ち場）を新しい流れに合わせる：random の通しプレイで4つの選択をすべて通る、引退は `state.result` が null で名鑑に入らない、入団は SavedPlayer の `drafted` が true・`draftRank` 1〜6・`team` なし、入団時の伸びの範囲（半減・上限）。(3) 通しプレイ1万回（`DOPA_FLOW_N=10000`）で例外0・違反0。(4) 古い保存データの読み込み（指名漏れの選手・育成の選手・`team` 付きの選手・`decision` なしの経歴を含む M5 の形の Store）：捨てる数、6位への読み替え、`.bak` の控え、チームメイトに使える。(5) 全ゲート：`node --test tests/`、`node tools/sim.mjs`（段階2）と `--stage1`、`node tools/check.mjs`、`node tools/shot.mjs`、ビルドの再現。結果を `docs/qa/log.md` に。実機で確かめる項目を `docs/qa/device-check.md` に足す | qa | T-601、T-602 | 完了 | 全ゲートに合格。差し戻しがあれば T-601・T-602 に戻す（合格。指摘3件は T-605・T-606 で直した〔D-059〕） |
| T-605 | エンジン：入団時の伸びのモード補正後の値を pending と Ending に出す（D-056・D-059）。`core.draft.joinGrowth(rank, mode)`＝`joinBonusAmount × modes[mode].growthMult`、draftChoice の pending と `state.ending` に `joinGrowth`（モード補正後、半減・上限の前。指名漏れ・引退は null）、`draftBonus` の `growth` も同じ関数で出す。テスト（`tests/engine/`） | dev-engine | T-603 | 完了 | `node --test tests/` 合格、`pending.joinGrowth` ＝ `draftBonus.growth` ＝ `ending.joinGrowth`（QA 合格。`docs/qa/log.md` の T-605・T-606 の行） |
| T-606 | 画面：ドラフトの選択の押し間違い対策（D-059。T-603 の QA の指摘3件）。(1) 選択のボタンが押せるようになってから400ms は押下を受け付けない（演出の終わり `'fxend'`・タップの早送り・長押しの早送りのどれでも。長押しは離した時刻 `ui.hold.releasedAt()` から数える。その間は `[data-locked]`・`aria-disabled` で薄く）。(2) 拒否・やめるの2回押しは、1回目から300ms 未満の2回目を受け付けず、4秒で元に戻る。(3) 選択の画面の目安は `pending.joinGrowth`（`ui.gainText`、結果カードの帯と同じ丸め）。`ui.choiceGuard`・`ui.screenSettle`、自己テスト「ドラフトの選択の押し間違い対策（D-059）」 | dev-ui | T-605 | 完了 | `node tools/shot.mjs` 全画面・全見本で自己テスト合格、`node tools/check.mjs` 合格、eval の G・H（受け付け待ち・2回押し・時間切れ・目安）合格（QA 合格。`docs/qa/log.md` の T-605・T-606 の行） |
| T-604 | コミットと最終の状況：T-600〜T-603 の変更を QA 合格後にタスク単位でコミット（`dist/index.html` を含む）、`docs/backlog.md` の更新、`docs/status.md` の最終の状況（pmo）、PO への完了報告（D-056 の暫定の値と「拒否したら伸びない」をユーザー確認の項目として挙げる） | pm、pmo | T-603 | 完了 | コミットが済み、`docs/status.md` が最新、PO に完了報告が出ている（PO の許可で PM が `docs/status.md` も更新。QA 合格のタスクをタスク単位でコミット済み。push は PO） |

### M6 の割り当て表

| 回 | 起動するもの | 備考 |
| --- | --- | --- |
| 1 | dev-engine：T-601 | エンジンの形が決まらないと画面が作れないので先に。企画書の書き換え（PO）が済んでいれば design-values の文言も合わせる |
| 2 | qa：T-601 の検証（エンジン側の単体テストと sim）／ dev-ui：T-602 | 持ち場は重ならない。qa は `tests/flow/` の更新を始めてよい |
| 3 | qa：T-603（全体の検証） | |
| 4 | dev-engine：T-605 → dev-ui：T-606 → qa：T-605・T-606 の検証 | T-603 の QA の指摘の直し（D-059） |
| 5 | PM：T-604（コミットと記録。`docs/status.md` は PO の許可で PM が更新） | |
