#!/usr/bin/env bash
set -euo pipefail

script="$PWD/.github/scripts/release-image.sh"
publish="$PWD/.github/scripts/publish-image.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# All commits and pushes in this test belong to a disposable local repository.
export GIT_ALLOW_PROTOCOL=file
git init -q --bare -b main "$tmp/remote"
git init -q -b main "$tmp/source"
cd "$tmp/source"
git config user.name 'Test'
git config user.email 'test@example.invalid'
git remote add origin "$tmp/remote"

export TMPDIR="$tmp" RUNNER_TEMP="$tmp" GITHUB_STEP_SUMMARY="$tmp/summary"
export GITHUB_REPOSITORY=Owner/Example GITHUB_REF=refs/heads/main GITHUB_EVENT_NAME=push
export EXPECTED_IMAGE_ID=local-image GHCR_TOKEN=fake GITHUB_ACTOR=test
export digest="sha256:$(printf '%064d' 1)"
cat > "$tmp/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
echo "$1" >> "$RUNNER_TEMP/commands"
case "$1" in
  load|tag|logout) ;;
  manifest) [[ "$2" == inspect && "$3" == ghcr.io/owner/example@sha256:* && -z ${MISSING:-} ]] ;;
  image) echo "${TEST_ID:-local-image}" ;;
  login) grep -qx fake ;;
  push)
    [[ "$2" == "ghcr.io/owner/example:sha-$GITHUB_SHA" ]]
    echo "sha-$GITHUB_SHA: digest: $digest size: 123"
    exit "${PUSH_RESULT:-0}" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/docker"
export PATH="$tmp:$PATH"

advance_main() {
  echo change >> "$1"
  git add -- "$1"
  git commit -qm "Change $1"
  git push -q origin main
  GITHUB_SHA=$(git rev-parse HEAD)
  export GITHUB_SHA
}

deploy_head() {
  git ls-remote --exit-code origin refs/heads/deploy | cut -f1
}

cat > "$tmp/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$2" in
  list)
    [[ "$*" == *"--workflow ci.yml --event push --branch main --commit $GITHUB_SHA --status success"* ]]
    echo "${RUN_ID-42}" ;;
  download)
    [[ "$3" == 42 && "$*" == *"--name tested-digest --dir "* ]]
    cp "$RUNNER_TEMP/digest.txt" "${!#}/digest.txt" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/gh"
mkdir drizzle
echo migration > drizzle/schema.sql
git add drizzle
advance_main app.ts
if TEST_ID=other bash "$publish"; then exit 1; fi
if PUSH_RESULT=1 bash "$publish"; then exit 1; fi
if digest=invalid bash "$publish"; then exit 1; fi
bash "$publish"
[[ $(cat "$tmp/digest.txt") == "$digest" ]]
[[ -z $(git ls-remote origin refs/heads/deploy) ]]

export GITHUB_EVENT_NAME=workflow_dispatch VERSION=1.0.0
reject() {
  local before
  before=$(git ls-remote origin)
  if bash "$script" "$1"; then echo "Unexpected success: $1"; exit 1; fi
  [[ $(git ls-remote origin) == "$before" ]]
}

VERSION='' reject rollback
VERSION=01.2.3 reject deploy
GITHUB_REF=refs/heads/topic reject deploy
RUN_ID='' reject deploy
MISSING=yes reject deploy
echo invalid > "$tmp/digest.txt"
reject deploy
echo "$digest" > "$tmp/digest.txt"
bash "$script" deploy
first=$(deploy_head)
[[ $(git ls-tree --name-only "$first") == Dockerfile ]]
git show "$first:Dockerfile" | grep -Fx "FROM ghcr.io/owner/example@$digest"
git show "$first:Dockerfile" | grep -Fx 'EXPOSE 3000'
[[ $(git --git-dir="$tmp/remote" rev-parse refs/tags/v1.0.0) == "$GITHUB_SHA" ]]
reject deploy
VERSION='' reject rollback
old=$GITHUB_SHA
advance_main app.ts
git switch -q --detach "$old"
GITHUB_SHA="$old" VERSION=1.1.0 reject deploy
git switch -q main

digest="sha256:$(printf '%064d' 2)"
bash "$publish"
# A rejected tag must also prevent the branch update.
cat > "$tmp/remote/hooks/update" <<'HOOK'
#!/bin/sh
test "$1" != refs/tags/v1.9.0
HOOK
chmod +x "$tmp/remote/hooks/update"
VERSION=1.9.0 reject deploy
VERSION=2.0.0 bash "$script" deploy
second=$(deploy_head)
[[ $(git rev-parse "$second^") == "$first" ]]
git show "$second:Dockerfile" | grep -Fx "FROM ghcr.io/owner/example@$digest"
reject rollback
VERSION='' MISSING=yes reject rollback
advance_main app.ts
digest="sha256:$(printf '%064d' 3)"
bash "$publish"
VERSION=2.1.0 bash "$script" deploy
third=$(deploy_head)
VERSION='' bash "$script" rollback
[[ $(git rev-parse "$(deploy_head)^") == "$third" ]]
git diff --exit-code "$second" "$(deploy_head)"
VERSION='' bash "$script" rollback
git diff --exit-code "$first" "$(deploy_head)"
VERSION='' reject rollback

advance_main drizzle/schema.sql
bash "$publish"
VERSION=3.0.0 bash "$script" deploy
VERSION='' reject rollback

# Existing production history predates version tags and Previous trailers.
git init -q --bare -b main "$tmp/legacy"
git remote set-url origin "$tmp/legacy"
legacy=$(git commit-tree "$first^{tree}" -m "Deploy $GITHUB_SHA")
git push -q origin main "$legacy:refs/heads/deploy"
VERSION=4.0.0 bash "$script" deploy
VERSION='' bash "$script" rollback
git diff --exit-code "$legacy" "$(deploy_head)"
VERSION='' reject rollback

git init -q --bare -b main "$tmp/other"
git remote set-url origin "$tmp/other"
git push -q origin main main:deploy
reject deploy
echo "Release scenarios passed"
