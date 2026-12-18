#!/usr/bin/env bash
# Пуш проекта в git-репозиторий Amvera (после этого Amvera сама соберёт приложение).
#
# Логин и пароль берутся во вкладке «Репозиторий» проекта Amvera —
# они не совпадают с паролем от личного кабинета.
#
# Использование:
#   ./deploy/amvera-push.sh                 # запушить текущую ветку
#   ./deploy/amvera-push.sh design/ui-refresh
#   AMVERA_REMOTE=https://... ./deploy/amvera-push.sh

set -euo pipefail

BRANCH="${1:-$(git rev-parse --abbrev-ref HEAD)}"
REMOTE="${AMVERA_REMOTE:-https://git.amvera.ru/sidserg2006/nail-crm-updated.git}"

echo "Ветка:   $BRANCH"
echo "Ремоут:  $REMOTE"
echo

git remote remove amvera 2>/dev/null || true
git remote add amvera "$REMOTE"

# Amvera собирает основную ветку репозитория: обычно master, в новых проектах — main.
if git push amvera "$BRANCH:master"; then
  echo "Готово: пуш в master. Сборка стартует в панели Amvera."
elif git push amvera "$BRANCH:main"; then
  echo "Готово: пуш в main. Сборка стартует в панели Amvera."
else
  echo "Пуш не удался: проверьте логин/пароль из вкладки «Репозиторий» и имя проекта." >&2
  exit 1
fi
