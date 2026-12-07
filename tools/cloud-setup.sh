#!/bin/bash
# ドパ球：claude.ai/code の環境の「セットアップスクリプト」欄に、このファイルの中身をそのまま貼る（D-105、docs/dev-plan.md 9節）。
# e2e（画面の回帰テスト）に要る npm のパッケージ（package-lock.json のとおり）とブラウザ（Chromium・WebKit）を入れる。
#
# - エージェントは npm install・npm ci・npx を使わない（CLAUDE.md）。入れるのはこのスクリプトだけ
# - どの場所・どのユーザーで動くか、リポジトリがもう置かれているかは確かめていないので、決め打ちしない。
#   分かったことを [dopa-setup] の行に出す。最後の「e2e の準備：」の行が結果
# - 失敗しても、セッションは始められるように必ず 0 で終わる
# - 通信先：registry.npmjs.org（npm）、cdn.playwright.dev と playwright.download.prss.microsoft.com（ブラウザ）、
#   Ubuntu のパッケージの置き場（ブラウザが使うライブラリ。root のときだけ）
set -u

E2E_WEB_VERSION=0.17.2 # package.json の @e2e-dev/web と同じ版にする
export E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 NO_UPDATE_NOTIFIER=1
# ブラウザの置き場は /opt/ms-playwright に固定する（PO の決定、2026-12-07）。環境にすでにある値は使わない。
# tools/e2e.mjs と docs/dev-plan.md 9節の環境変数も、この場所を見る
export PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright

log() { echo "[dopa-setup] $*"; }
problems=()

log "ユーザー：$(id -un 2>/dev/null || echo 不明)（uid $(id -u 2>/dev/null || echo ?)） HOME：${HOME:-なし} 今の場所：$(pwd)"
log "OS：$( (. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME") || uname -a)"
log "Node：$(node -v 2>/dev/null || echo なし) npm：$(npm -v 2>/dev/null || echo なし)"
log "日本語のフォント：$(fc-list :lang=ja 2>/dev/null | wc -l) 個"

# Node の版（e2e 0.26.1 は 22.22.3 以上、24 系なら 24.8 以上）
if ! node -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a>24||(a===24&&b>=8)||(a===22&&(b>22||(b===22&&c>=3)))?0:1)' 2>/dev/null; then
  problems+=("Node の版が足りない（$(node -v 2>/dev/null || echo なし)。22.22.3 以上が要る）")
fi

# リポジトリを探す（e2e.config.mjs と package-lock.json があるフォルダ）
repo=""
for d in "${CLAUDE_PROJECT_DIR:-}" "$(pwd)" "${HOME:-/nonexistent}"/* /home/*/* /workspace/* /workspaces/* /root/* /srv/* /tmp/*; do
  if [ -n "$d" ] && [ -f "$d/e2e.config.mjs" ] && [ -f "$d/package-lock.json" ]; then repo="$d"; break; fi
done
if [ -z "$repo" ]; then
  repo="$(find / -maxdepth 5 -name e2e.config.mjs -not -path '*/node_modules/*' -not -path '/proc/*' 2>/dev/null | head -1 | xargs -r dirname)"
fi
log "リポジトリ：${repo:-見つからない}"

# ブラウザが使うライブラリは root のときだけ入れる（apt を使う）
deps=""
if [ "$(id -u 2>/dev/null)" = "0" ]; then deps="--with-deps"; fi
if ! mkdir -p "$PLAYWRIGHT_BROWSERS_PATH" 2>/dev/null || [ ! -w "$PLAYWRIGHT_BROWSERS_PATH" ]; then
  # ほかの場所には逃がさない（tools/e2e.mjs が見つけられなくなるため）。書けないことを結果の行に出す
  problems+=("ブラウザの置き場（$PLAYWRIGHT_BROWSERS_PATH）に書けない")
fi
chmod a+rwx "$PLAYWRIGHT_BROWSERS_PATH" 2>/dev/null

if [ -n "$repo" ] && [ -f "$repo/package-lock.json" ]; then
  log "npm ci（$repo）"
  if (cd "$repo" && npm ci --no-audit --no-fund); then
    log "ブラウザを入れる：Chromium・WebKit $deps"
    if ! (cd "$repo" && ./node_modules/.bin/e2e-web install chromium webkit $deps); then
      problems+=("ブラウザを入れられなかった")
    fi
  else
    problems+=("npm ci が通らなかった")
  fi
else
  # リポジトリがまだ置かれていない場合：ブラウザだけ先に入れる（同じ版の e2e-web を使う）
  problems+=("リポジトリが見つからず、npm ci をしていない（node_modules がない）")
  tmp="$(mktemp -d)"
  log "ブラウザだけ入れる（@e2e-dev/web@$E2E_WEB_VERSION、$tmp）"
  if ! (cd "$tmp" && npm exec --yes --package="@e2e-dev/web@$E2E_WEB_VERSION" -- e2e-web install chromium webkit $deps); then
    problems+=("ブラウザを入れられなかった")
  fi
fi
chmod -R a+rwX "$PLAYWRIGHT_BROWSERS_PATH" 2>/dev/null

log "ブラウザの置き場（$PLAYWRIGHT_BROWSERS_PATH）：$(ls "$PLAYWRIGHT_BROWSERS_PATH" 2>/dev/null | tr '\n' ' ')"
ls -d "$PLAYWRIGHT_BROWSERS_PATH"/chromium* >/dev/null 2>&1 || problems+=("Chromium がない")
ls -d "$PLAYWRIGHT_BROWSERS_PATH"/webkit* >/dev/null 2>&1 || problems+=("WebKit がない")

if [ ${#problems[@]} -eq 0 ]; then
  log "e2e の準備：OK"
else
  log "e2e の準備：足りない → $(IFS='／'; echo "${problems[*]}")"
fi
exit 0
