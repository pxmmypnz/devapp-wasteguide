#!/usr/bin/env bash
# Runs ON THE EC2 INSTANCE. The GitHub Actions workflow sends this file through AWS SSM and runs it with the
# image to roll out:   bash remote-deploy.sh <account>.dkr.ecr.<region>.amazonaws.com/wasteguide:<tag>
#
# It pulls the image, replaces the running container, and checks the site answers. If the new container
# does not become healthy, it puts the previous image back and exits with an error.
#
# Requires on the instance: Docker, the AWS CLI, /srv/wasteguide-data (the database and photos), and an IAM role
# with ECR read access (AmazonEC2ContainerRegistryReadOnly).
set -euo pipefail

IMAGE="${1:?usage: remote-deploy.sh <image>}"
NAME=wasteguide
DATA_DIR=/srv/wasteguide-data
REGISTRY="${IMAGE%%/*}"                 # <account>.dkr.ecr.<region>.amazonaws.com
REGION="$(echo "$REGISTRY" | cut -d. -f4)"

# Secrets and settings (S3 keys, DEMO_SKIP_LOGIN, ...) live in this root-only file on the instance, never in git.
ENV_FILE=/etc/wasteguide.env
ENV_ARGS=()
if [ -f "$ENV_FILE" ]; then ENV_ARGS=(--env-file "$ENV_FILE"); fi

run_container() {
  docker run -d --name "$NAME" --restart unless-stopped \
    -p 127.0.0.1:8000:8000 \
    -v "$DATA_DIR":/data \
    "${ENV_ARGS[@]}" \
    -e COOKIE_SECURE=1 \
    "$1" >/dev/null
}

remove_container() {
  docker stop "$NAME" >/dev/null 2>&1 || true
  docker rm "$NAME" >/dev/null 2>&1 || true
}

healthy() {
  for _ in $(seq 1 30); do
    if curl -fsS http://127.0.0.1:8000/api/config >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# The image the running container was started from, so we can roll back to it.
PREVIOUS="$(docker inspect -f '{{.Config.Image}}' "$NAME" 2>/dev/null || true)"

echo "Logging in to ECR ($REGION)"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"

echo "Pulling $IMAGE"
docker pull "$IMAGE"

echo "Starting the new container"
remove_container
mkdir -p "$DATA_DIR"
# The container runs as a fixed system user. Give it the data folder (a bind mount keeps the host owner).
APP_UID="$(docker run --rm --entrypoint id "$IMAGE" -u)"
chown -R "$APP_UID:$APP_UID" "$DATA_DIR"
run_container "$IMAGE"

if healthy; then
  echo "Healthy: $IMAGE"
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

echo "The new container did not answer on /api/config. Logs:"
docker logs --tail 50 "$NAME" 2>&1 || true

if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$IMAGE" ]; then
  echo "Rolling back to $PREVIOUS"
  remove_container
  run_container "$PREVIOUS"
  healthy && echo "Rolled back and healthy." || echo "Rollback is not healthy either. Check the logs."
else
  echo "No previous image to roll back to."
fi
exit 1
