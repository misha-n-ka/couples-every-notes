#!/usr/bin/env bash
set -euo pipefail

operation=${1:?Expected deploy or rollback}
image="ghcr.io/${GITHUB_REPOSITORY,,}"
deploy_ref=refs/heads/deploy
sha_pattern='^[0-9a-f]{40}$'

fail() {
  echo "::error::$1" >&2
  exit 1
}

check_main() {
  local remote
  remote=$(git ls-remote --exit-code origin refs/heads/main)
  [[ ${remote%%[[:space:]]*} == "$GITHUB_SHA" ]] || fail "main has moved"
}

# Legacy releases have a 'Deploy SHA' subject and no Previous trailer.
read_release() {
  local revision=$1 file subject
  [[ $(git ls-tree --name-only "$revision") == Dockerfile ]] || fail "Unexpected deploy tree"
  file=$(git show "$revision:Dockerfile")
  [[ ${file%%$'\n'*} == "# Managed by CI for $image" ]] || fail "Unmanaged deploy branch"
  digest=$(sed -n 's/^FROM [^@]*@//p' <<< "$file")
  grep -Fxq "FROM $image@$digest" <<< "$file" || fail "Unexpected image"
  subject=$(git show -s --format=%s "$revision")
  [[ $subject =~ ^(Deploy|Rollback)\ ([0-9a-f]{40})(\ v[0-9.]+)?$ ]] || fail "Unknown release"
  source_sha=${BASH_REMATCH[2]}
  label=${BASH_REMATCH[3]}
  previous=$(git show -s --format='%(trailers:key=Previous,valueonly)' "$revision")
}

[[ $GITHUB_EVENT_NAME == workflow_dispatch && $GITHUB_REF == refs/heads/main &&
   $(git rev-parse HEAD) == "$GITHUB_SHA" ]] || fail "Expected manual release from main"
check_main
parent=()
tags=()
last=$(git ls-remote origin "$deploy_ref")
last=${last%%[[:space:]]*}
if [[ -n $last ]]; then
  read_release "$last"
  parent=(-p "$last")
fi

case "$operation" in
  deploy)
    number='(0|[1-9][0-9]*)'
    [[ $VERSION =~ ^$number\.$number\.$number$ ]] || fail "Expected version X.Y.Z"
    tag_ref="refs/tags/v$VERSION"
    existing=$(git ls-remote origin "$tag_ref")
    [[ -z $existing ]] || fail "Version already exists"
    tags=("$GITHUB_SHA:$tag_ref")
    run=$(gh run list --repo "$GITHUB_REPOSITORY" --workflow ci.yml --event push \
      --branch main --commit "$GITHUB_SHA" --status success --limit 1 --json databaseId --jq '.[0].databaseId')
    [[ $run =~ ^[0-9]+$ ]] || fail "No successful main CI for this commit"
    dir=$(mktemp -d)
    gh run download "$run" --repo "$GITHUB_REPOSITORY" --name tested-digest --dir "$dir"
    digest=$(cat "$dir/digest.txt")
    source_sha=$GITHUB_SHA
    previous=$last
    label=" v$VERSION"
    ;;
  rollback)
    [[ -z $VERSION ]] || fail "Leave version empty for rollback"
    [[ -n $last && $previous =~ $sha_pattern && $previous != "$last" ]] || fail "No previous release"
    git merge-base --is-ancestor "$previous" "$last" || fail "Invalid release history"
    current_sha=$source_sha
    read_release "$previous"
    current_tree=$(git rev-parse "$current_sha:drizzle")
    target_tree=$(git rev-parse "$source_sha:drizzle")
    [[ $current_tree == "$target_tree" ]] || fail "Different migrations, release a compatible fix"
    ;;
  *) fail "Unknown operation" ;;
esac

[[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || fail "Invalid digest"
docker manifest inspect "$image@$digest" >/dev/null || fail "Image unavailable"
# Rebuild only the delivery file. Never execute instructions from a historical Dockerfile.
blob=$(git hash-object -w --stdin <<DOCKERFILE
# Managed by CI for $image
FROM $image@$digest
EXPOSE 3000
DOCKERFILE
)
tree=$(printf '100644 blob %s\tDockerfile\n' "$blob" | git mktree)
message="${operation^} $source_sha$label"
if [[ -n $previous ]]; then
  message+=$'\n\n'"Previous: $previous"
fi
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "${parent[@]}" -m "$message")
check_main
git push --atomic origin "$commit:$deploy_ref" "${tags[@]}"
printf '%s%s: `%s@%s` (deploy commit `%s`). Verify Timeweb health.\n' \
  "$operation" "$label" "$image" "$digest" "$commit" >> "$GITHUB_STEP_SUMMARY"
