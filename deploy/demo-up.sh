#!/usr/bin/env bash
# Quick demo setup on the EC2 instance, with no domain and no Caddy. Run it ON THE INSTANCE after the image is in ECR.
#   bash demo-up.sh <account>.dkr.ecr.<region>.amazonaws.com/wasteguide:latest
# Needs: Docker, the AWS CLI, /etc/wasteguide.env (from wasteguide.env.example), and the ECR read role on the instance.
# It starts the container on 127.0.0.1:8000 and a Cloudflare quick tunnel that gives an HTTPS address.
# The tunnel address changes if cloudflared restarts. Run this script again to get a new one.
set -euo pipefail

IMAGE="${1:?usage: demo-up.sh <account>.dkr.ecr.<region>.amazonaws.com/wasteguide:latest}"
REGISTRY="${IMAGE%%/*}"
REGION="$(echo "$REGISTRY" | cut -d. -f4)"
ENV_FILE=/etc/wasteguide.env
DATA_DIR=/srv/wasteguide-data
LOG="$HOME/wasteguide-tunnel.log"

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing $ENV_FILE. Copy deploy/wasteguide.env.example there and fill it in (sudo install -m 600 ...)."
  exit 1
fi

echo "1/4 Logging in to ECR and pulling the image"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
docker pull "$IMAGE"

echo "2/4 Starting the container on 127.0.0.1:8000"
docker rm -f wasteguide >/dev/null 2>&1 || true
sudo mkdir -p "$DATA_DIR"
docker run -d --name wasteguide --restart unless-stopped \
  -p 127.0.0.1:8000:8000 \
  -v "$DATA_DIR":/data \
  --env-file "$ENV_FILE" \
  -e COOKIE_SECURE=1 \
  "$IMAGE" >/dev/null

echo "    waiting for the site to answer"
for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8000/api/config >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS http://127.0.0.1:8000/api/config >/dev/null || { echo "The site did not answer. Logs:"; docker logs --tail 40 wasteguide; exit 1; }

echo "3/4 Installing cloudflared if needed"
if ! command -v cloudflared >/dev/null 2>&1; then
  curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64.deb -o /tmp/cloudflared.deb
  sudo dpkg -i /tmp/cloudflared.deb
fi

echo "4/4 Starting the HTTPS tunnel (keeps running after you log out)"
pkill -f "cloudflared tunnel --url http://127.0.0.1:8000" 2>/dev/null || true
nohup cloudflared tunnel --url http://127.0.0.1:8000 >"$LOG" 2>&1 &
for _ in $(seq 1 20); do
  URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1 || true)"
  [ -n "$URL" ] && break
  sleep 2
done

if [ -n "${URL:-}" ]; then
  echo
  echo "Site: $URL"
  echo "Create a staff account:  docker exec -it wasteguide python3 tools/staff.py add <name>"
else
  echo "No tunnel address yet. Check $LOG"
fi
