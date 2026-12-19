#!/usr/bin/env bash
set -euo pipefail

script="$PWD/.github/scripts/release-image.sh"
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

export RUNNER_TEMP="$tmp" GITHUB_STEP_SUMMARY="$tmp/summary"
export GITHUB_REPOSITORY=Owner/Example GITHUB_REF=refs/heads/main GITHUB_EVENT_NAME=push
export EXPECTED_IMAGE_ID=local-image GHCR_TOKEN=fake GITHUB_ACTOR=test
export digest="sha256:$(printf '%064d' 1)"
cat > "$tmp/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
echo "$1" >> "$RUNNER_TEMP/commands"
case "$1" in
  load|tag|logout) ;;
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
  git --git-dir="$tmp/remote" rev-parse refs/heads/deploy
}

advance_main app.ts
bash "$script"
first=$(deploy_head)
[[ $(git ls-tree --name-only "$first") == Dockerfile ]]
git show "$first:Dockerfile" | grep -Fx "FROM ghcr.io/owner/example@$digest"
git show "$first:Dockerfile" | grep -Fx 'EXPOSE 3000'
[[ $(git rev-list --count "$first") == 1 ]]

advance_main README.md
bash "$script"
[[ $(deploy_head) == "$first" && $(grep -c '^push$' "$tmp/commands") == 1 ]]
old=$GITHUB_SHA
advance_main app.ts
if TEST_ID=other bash "$script" > "$tmp/result"; then exit 1; fi
grep -q 'does not match' "$tmp/result"
if PUSH_RESULT=1 bash "$script" > "$tmp/result"; then exit 1; fi
if digest=invalid bash "$script" > "$tmp/result"; then exit 1; fi
grep -q 'manifest digest' "$tmp/result"
[[ $(deploy_head) == "$first" ]]

digest="sha256:$(printf '%064d' 2)"
bash "$script"
second=$(deploy_head)
[[ $(git rev-parse "$second^") == "$first" ]]
git show "$second:Dockerfile" | grep -Fx "FROM ghcr.io/owner/example@$digest"
git switch -q --detach "$old"
GITHUB_SHA="$old" GITHUB_EVENT_NAME=workflow_dispatch bash "$script"
[[ $(deploy_head) == "$second" ]]
git switch -q main
GITHUB_EVENT_NAME=workflow_dispatch bash "$script"
[[ $(git rev-parse "$(deploy_head)^") == "$second" ]]
git switch -q --orphan unrelated
echo unrelated > Dockerfile
git add Dockerfile
git commit -qm "Unmanaged branch"
git switch -q main
# Test the ownership check in a separate remote with its own deploy history.
git init -q --bare -b main "$tmp/other"
git remote set-url origin "$tmp/other"
git push -q origin main unrelated:deploy
if bash "$script" > "$tmp/result"; then exit 1; fi
grep -q 'unmanaged' "$tmp/result"
echo "Release scenarios passed"
