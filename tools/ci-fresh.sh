#!/usr/bin/env bash
# 全新浅 clone 上的 CI 复现：npm ci && npm test，并断言进程能以 0 退出。
#
# 用法：  bash tools/ci-fresh.sh            # 用当前仓库作为远端
#         SRC=/path/to/repo bash tools/ci-fresh.sh
#
# 为什么要有这个脚本（审计 D2 / 验收要求）：
#   本地 `npm test` 曾经「五关断言全过但进程不退出」（jsdom 残留句柄 + float-icon 的 500ms 定时器），
#   外部只能看到 timeout 124。CI 判据必须是退出码，所以这里把「断言全过 + 退出码 0 + 有时限」一起验。
set -euo pipefail

SRC="${SRC:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-feat/modular-plugin}"
DEST="${DEST:-/tmp/cw-ci-fresh}"
TIME_LIMIT="${TIME_LIMIT:-420}"

rm -rf "$DEST"
echo "== clone $SRC ($BRANCH) → $DEST =="
git clone --depth 1 --branch "$BRANCH" "file://$SRC" "$DEST"

cd "$DEST"
echo "== npm ci =="
npm ci --no-audit --no-fund

echo "== npm test（时限 ${TIME_LIMIT}s，退出码必须为 0）=="
start=$(date +%s)
set +e
timeout "$TIME_LIMIT" npm test 2>&1 | tail -40
code=${PIPESTATUS[0]}
set -e
end=$(date +%s)
echo "== npm test 退出码: $code，耗时 $((end - start))s =="
if [ "$code" -ne 0 ]; then
  echo "FAIL: npm test 未以 0 退出（124 = 进程没退出被 timeout 杀掉）"
  exit 1
fi
echo "OK: 全新 clone 上 npm ci && npm test 全绿且进程正常退出"
