#!/usr/bin/env bash
# Пуш ветки в GitHub. Токен НЕ хранится в файле и не попадает в репозиторий.
#
#   GITHUB_TOKEN=github_pat_xxx ./deploy/github-push.sh design/ui-refresh main
#
# Токен: GitHub → Settings → Developer settings → Fine-grained tokens,
# доступ только к репозиторию nail-crm-updated, право Contents: Read and write.

set -euo pipefail

: "${GITHUB_TOKEN:?Задайте GITHUB_TOKEN (см. комментарий в начале файла)}"
BRANCH="${1:-$(git rev-parse --abbrev-ref HEAD)}"
TARGET="${2:-main}"
REPO="${GITHUB_REPO:-github.com/sidserg/nail-crm-updated.git}"

echo "Пуш $BRANCH → $TARGET ($REPO)"
# URL с токеном виден в истории шелла и в логах — после пуша очистите историю,
# если она сохраняется, и отзовите токен, когда он больше не нужен.
git push "https://x-access-token:${GITHUB_TOKEN}@${REPO}" "$BRANCH:$TARGET"
