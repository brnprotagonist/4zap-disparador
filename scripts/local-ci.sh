#!/usr/bin/env bash
# Prova local de uma PR (AGENTS.md, "Prova"): o job `engineering` de
# .github/workflows/preflight.yml mais build do painel, conferência das migrations
# e a lista dos cenários Playwright.
# Uso (Git Bash): scripts/local-ci.sh [commit]   (padrão: HEAD)
# Variável opcional:
#   LOCAL_CI_DIR  worktree descartável, num caminho só com ASCII (padrão ~/.local/4zap-local-ci)
set -u
REPO="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
COMMIT="$(git -C "$REPO" rev-parse --short "${1:-HEAD}")" || exit 1
WT="${LOCAL_CI_DIR:-$HOME/.local/4zap-local-ci}"
LOGS="$WT-logs"
FAILED=0

step() { # step <nome> <comando...>
  local name="$1" start code
  shift
  start=$(date +%s)
  ("$@") >"$LOGS/$name.log" 2>&1
  code=$?
  [ "$code" -ne 0 ] && FAILED=1
  echo "$name exit=$code ($(($(date +%s) - start))s)"
}

git -C "$REPO" worktree remove --force "$WT" 2>/dev/null
# No Windows, arquivos travados podem sobrar depois do remove.
rm -rf "$WT" && git -C "$REPO" worktree prune
rm -rf "$LOGS" && mkdir -p "$LOGS"
git -C "$REPO" worktree add --detach "$WT" "$COMMIT" >/dev/null 2>&1 || { echo "worktree add falhou"; exit 1; }
cd "$WT" || exit 1
echo "head=$COMMIT node=$(node -v) pnpm=$(pnpm -v)"

step install pnpm install --frozen-lockfile
step audit pnpm audit --prod --audit-level high
step typecheck pnpm typecheck
step lint pnpm lint
step format pnpm format:check
step test pnpm test
grep -E "^\s*(Test Files|Tests) " "$LOGS/test.log" | tail -2
step build pnpm --filter @4zap/painel build
if grep -q '"db:check"' package.json; then
  step db pnpm db:check
else
  echo "db skip (package.json sem o script db:check; migrations não conferidas)"
fi
step e2e-list pnpm exec playwright test --list
grep -E "^Total: " "$LOGS/e2e-list.log" | tail -1

cd "$REPO" && git worktree remove --force "$WT" 2>/dev/null
echo "logs=$LOGS"
exit "$FAILED"
