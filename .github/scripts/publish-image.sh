#!/usr/bin/env bash
set -euo pipefail

# Run in a clean checkout of the tested main commit.
image="ghcr.io/${GITHUB_REPOSITORY,,}"
tag="$image:sha-$GITHUB_SHA"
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

printf '%s\n' "$digest" > "$RUNNER_TEMP/digest.txt"
