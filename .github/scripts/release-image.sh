#!/usr/bin/env bash
set -euo pipefail

# Run in a clean checkout of the tested main commit.
image="ghcr.io/${GITHUB_REPOSITORY,,}"
tag="$image:sha-$GITHUB_SHA"
deploy_ref=refs/heads/deploy
source_ref=refs/heads/main

check_main() {
  local remote
  remote=$(git ls-remote --exit-code origin "$source_ref")
  if [[ ${remote%%[[:space:]]*} != "$GITHUB_SHA" ]]; then
    echo "Skipping superseded release for $GITHUB_SHA"
    exit 0
  fi
}

[[ "$GITHUB_REF" == "$source_ref" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
check_main

# Compare with the last release, even if intermediate CI runs were cancelled.
inputs=$(git ls-files --stage -z -- . ':!docs' ':!.github' ':!.planning' ':!.codex' \
  ':(exclude,top,glob)*.md' | git hash-object --stdin)
parent=()
previous=$(git ls-remote origin "$deploy_ref")
if [[ -n "$previous" ]]; then
  git fetch --no-tags --depth=1 origin "$deploy_ref"
  last=$(git rev-parse FETCH_HEAD)
  parent=(-p "$last")
  if [[ "$(git ls-tree --name-only "$last")" != Dockerfile ]]; then
    echo "::error::Unexpected files on deploy. Refusing to replace the branch."
    exit 1
  fi
  file=$(git show "$last:Dockerfile")
  if [[ ${file%%$'\n'*} != "# Managed by CI for $image" ]]; then
    echo "::error::Refusing to replace an unmanaged deploy branch."
    exit 1
  fi
  if [[ "$GITHUB_EVENT_NAME" == push ]] && grep -Fxq "# Inputs: $inputs" <<< "$file"; then
    echo "No application changes since the last release"
    exit 0
  fi
fi

docker load --input "$RUNNER_TEMP/production-image/image.tar"
actual=$(docker image inspect --format '{{.Id}}' couples-dashboard:ci)
if [[ "$actual" != "$EXPECTED_IMAGE_ID" ]]; then
  echo "::error::The downloaded image does not match the E2E image"
  exit 1
fi
docker tag couples-dashboard:ci "$tag"
export DOCKER_CONFIG="$RUNNER_TEMP/ghcr-config"
mkdir -p "$DOCKER_CONFIG"
trap 'docker logout ghcr.io >/dev/null' EXIT
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "$GITHUB_ACTOR" --password-stdin
docker push "$tag" | tee "$RUNNER_TEMP/ghcr-push.log"
digest=$(sed -nE 's/^.*digest: (sha256:[0-9a-f]{64}) size:.*$/\1/p' "$RUNNER_TEMP/ghcr-push.log")
if [[ ! "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "::error::Missing or ambiguous manifest digest from GHCR"
  exit 1
fi

# Create the root commit or append to deploy without checking out that branch.
blob=$(git hash-object -w --stdin <<DOCKERFILE
# Managed by CI for $image
# Inputs: $inputs
FROM $image@$digest
EXPOSE 3000
DOCKERFILE
)
tree=$(printf '100644 blob %s\tDockerfile\n' "$blob" | git mktree)
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "${parent[@]}" -m "Deploy $GITHUB_SHA")
check_main
git push origin "$commit:$deploy_ref"
printf 'Timeweb delivery: `%s@%s` (deploy commit `%s`)\n' "$image" "$digest" "$commit" >> "$GITHUB_STEP_SUMMARY"
