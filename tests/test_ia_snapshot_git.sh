#!/usr/bin/env bash
# Regressão local em repositórios descartáveis, sem rede, chaves ou dados reais.
set -euo pipefail
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
git init -q --bare --initial-branch=main "$D/r.git"
git clone -q "file://$D/r.git" "$D/w" 2>/dev/null
cd "$D/w"
git config user.name Teste; git config user.email teste@example.invalid
echo inicial > dados; echo inicial > modelo
git add .; git commit -qm inicial; git push -q origin main
PIN=$(git rev-parse HEAD)
echo nova > modelo; git commit -qam modelo; git push -q origin main
MET=$(git rev-parse HEAD)
echo mudou > dados; git commit -qam dados; git push -q origin main
git clone -q --depth=1 "file://$D/r.git" "$D/inf"
cd "$D/inf"; git config user.name Teste; git config user.email teste@example.invalid
git fetch -q --depth=1 origin "$PIN"; git checkout -q --detach FETCH_HEAD
git fetch -q --depth=1 origin "$MET"; git show "$MET:modelo" > modelo
test "$(cat dados)" = inicial; test "$(cat modelo)" = nova
echo inferida > resultado
git restore modelo; git add resultado; git commit -qm inferencia
resultado=$(git rev-parse HEAD)
mapfile -t arquivos < <(git diff-tree --no-commit-id --name-only -r "$resultado")
for attempt in 1 2; do
  git fetch -q --depth=1 origin main
  git switch -q -C ia-publicacao FETCH_HEAD
  if ! git diff --quiet "$resultado" -- "${arquivos[@]}"; then git cherry-pick "$resultado"; fi
  git push -q origin HEAD:main
done
test "$(cat dados)" = mudou
test "$(cat modelo)" = nova
test "$(cat resultado)" = inferida
echo "OK: snapshot fixo, alterações concorrentes preservadas e publicação repetida idempotente."
