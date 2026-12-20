# ドパ球 開発ルール

このリポジトリは、スマホ縦画面で遊ぶ育成スロット野球ゲーム「ドパ球」を作る。全エージェントがこのルールに従う。

## 正となる文書

- 仕様：`docs/game-design.md`（変更できるのはPOだけ）
- 開発計画と体制：`docs/dev-plan.md`
- エンジンとUIの約束：`docs/api.md`（変更はPMの承認が必要）
- タスク：`docs/backlog.md`（PMが更新）
- 進捗：`docs/status.md`（PMOが更新）
- 決定記録：`docs/decisions.md`（決定はPO、記入はPM）
- 更新履歴：`docs/changelog.md`（公開した版ごと。PO が書く。版の上げ方は企画書の「シリーズ共通の決まり（M17）」）

長時間の作業では会話が要約されるので、決まったことと進み具合は必ず上のファイルに書く。会話の記憶を当てにしない。

## 言語

報告、ドキュメント、コミットメッセージは日本語で書く。コードの識別子とファイル名は英語。

## 外部通信の禁止

GitHubへの `git push` と `git pull` 以外の外部通信はしない。

- `npm install`、`npx`、`pip install` を使わない。Node.js の標準機能だけで作る
- CDN、Webフォント、外部画像を使わない。フォントは端末のシステムフォント
- WebFetch、WebSearch、MCPサーバー、ブラウザのダウンロードを使わない
- 成果物の中に `http://` や `https://` の参照を入れない（`tools/check.mjs` で検査する）

例外は、画面の回帰テストの e2e だけ（D-105。ユーザーの承認：2026-12-07）。

- テスト専用に `e2e` 0.26.1 と `@e2e-dev/web` 0.17.2 を devDependencies に入れる（`package.json`・`package-lock.json` で版を固定）。dist には入れない。ゲーム本体は引き続き Node.js の標準機能と外部参照なしで作る
- パッケージ（`npm ci`）とブラウザ（Chromium・WebKit）を入れるのは、クラウド環境のセットアップスクリプト（`tools/cloud-setup.sh`）だけ。エージェントは `npm install`・`npm ci`・`npx`・ブラウザの取得を使わない。足りなければ報告する
- e2e の利用統計と新しい版の確認は止める（`npm run e2e` の入口 `tools/e2e.mjs` が環境変数を付ける）。e2e の AI の機能（agent ステップ、`e2e mcp`）は使わない
- e2e で開くページの外部への通信は、テストの下ごしらえ（`tests/e2e/support.mjs` の `guard`）がすべて止める

## 成果物とコマンド

成果物は `dist/index.html` の1枚。サーバーなしで、ファイルを直接開いても動く。

| 目的 | コマンド |
| --- | --- |
| ビルド | `node tools/build.mjs` |
| テスト | `node --test tests/` |
| バランス検証 | `node tools/sim.mjs` |
| 静的チェック | `node tools/check.mjs` |
| 画面のスクリーンショットと自己テスト | `node tools/shot.mjs`（ヘッドレスChrome、`$CHROME_PATH`） |
| 画面の回帰テスト（基準画像との比較と自己テスト。回すのはテストエージェント `e2e`） | `npm run e2e`（絞るときは `npm run e2e -- --grep play`、`-- --target chromium-390x844`） |
| 意図した見た目の変化を基準画像にする | `npm run e2e:update -- --grep <画面>` |
| 画面と見本の一覧を作り直す | `npm run e2e:targets` |
| 参照シミュレーション（答え合わせ用） | `python3 -X utf8 tools/reference/balance_sim.py overview 15000` |

## ディレクトリの持ち主

自分の持ち場以外のファイルは書き換えない。必要ならPMに頼む。ツールが生成するもの（`dist/` と `docs/qa/shots/`）は持ち場の対象外で、誰がツールを動かして更新してもよい。

| パス | 持ち主 |
| --- | --- |
| `src/engine/`、`tests/engine/`、`tests/index.js`、`tools/sim.mjs` | dev-engine |
| `src/ui/`、`src/styles/`、`src/index.html`、`tools/build.mjs`、`tools/minify.mjs`、`tools/shot.mjs`、`tests/build/` | dev-ui |
| `tests/flow/`、`tests/static/`、`tools/check.mjs`、`docs/qa/` | qa |
| `docs/backlog.md`、`docs/decisions.md`、`docs/api.md` | pm |
| `docs/status.md` | pmo |
| `tests/e2e/`（基準画像を含む）、`e2e.config.mjs`、`tools/e2e.mjs` | e2e（テストエージェント） |
| `docs/game-design.md`、`docs/changelog.md`、`docs/dev-plan.md`、`CLAUDE.md`、`package.json`、`package-lock.json`、`tools/cloud-setup.sh` | PO（メインセッション） |

## コードの決まり

- ゲームの数値はすべて `src/engine/config.js` に置く。コードに数値を直書きしない
- エンジンは画面に依存しない純粋な関数にする。乱数はシード付きにして、同じシードなら同じ結果にする
- UIはゲームのルールを持たない。エンジンの状態とイベントを描くだけ
- localStorage の読み書きは必ず try/catch で包み、使えなくても遊べるようにする
- 実在の大会名（甲子園など）、実在の球団名、既存の野球ゲームの能力名を使わない

## Git

- 作業ブランチは計画書で決めたものを使う
- コミットするのはPMだけ。QAの合格後に、タスク単位でコミットする（例：`T-102: スロットと成長を実装`）
- push するのはPOだけ。マイルストーンを受け入れたときに行う
- `gh` は認証されていない。PRは作らず、push後に `https://github.com/<owner>/<repo>/compare/<branch>` を報告する
