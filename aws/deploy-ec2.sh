#!/usr/bin/env bash
set -euo pipefail

# Deploy the full Hybrid Cloud Application (frontend + backend) onto an existing AWS EC2 instance over SSH.
# Requires: EC2_HOST, EC2_SSH_KEY_PATH. Optional: EC2_SSH_USER (default ubuntu), EC2_APP_PORT (default 3000), PUBLIC_CLOUD_HEALTH_URL (Lambda URL).

: "${EC2_HOST:?Set EC2_HOST to the EC2 public IP or DNS name}"
EC2_SSH_USER="${EC2_SSH_USER:-ubuntu}"
EC2_SSH_KEY_PATH="${EC2_SSH_KEY_PATH:?Set EC2_SSH_KEY_PATH to the SSH private key path}"
APP_PORT="${EC2_APP_PORT:-3000}"

echo "[1/5] Checking SSH and Docker connectivity on ${EC2_SSH_USER}@${EC2_HOST}..."
ssh -o StrictHostKeyChecking=accept-new -i "${EC2_SSH_KEY_PATH}" "${EC2_SSH_USER}@${EC2_HOST}" "docker --version && docker compose version"

echo "[2/5] Preparing remote workspace ~/hybrid-cloud-app..."
ssh -i "${EC2_SSH_KEY_PATH}" "${EC2_SSH_USER}@${EC2_HOST}" "mkdir -p ~/hybrid-cloud-app/backend ~/hybrid-cloud-app/frontend"

echo "[3/5] Syncing full application (backend, frontend, deploy compose) to EC2..."
scp -i "${EC2_SSH_KEY_PATH}" deploy/docker-compose.app.yml "${EC2_SSH_USER}@${EC2_HOST}:~/hybrid-cloud-app/docker-compose.app.yml"
scp -i "${EC2_SSH_KEY_PATH}" -r backend/package*.json backend/Dockerfile backend/.dockerignore backend/src "${EC2_SSH_USER}@${EC2_HOST}:~/hybrid-cloud-app/backend/"
scp -i "${EC2_SSH_KEY_PATH}" -r frontend/package*.json frontend/Dockerfile frontend/.dockerignore frontend/nginx.conf frontend/index.html frontend/vite.config.js frontend/src "${EC2_SSH_USER}@${EC2_HOST}:~/hybrid-cloud-app/frontend/"

echo "[4/5] Building and starting Hybrid Cloud Application containers on EC2 (port ${APP_PORT})..."
ssh -i "${EC2_SSH_KEY_PATH}" "${EC2_SSH_USER}@${EC2_HOST}" "cd ~/hybrid-cloud-app && DEPLOYMENT_ENV=PUBLIC APP_PORT=${APP_PORT} PUBLIC_CLOUD_HEALTH_URL='${PUBLIC_CLOUD_HEALTH_URL:-}' docker compose -f docker-compose.app.yml up -d --build"

echo "[5/5] Verifying live deployed application URLs..."
sleep 4
curl -fsS "http://${EC2_HOST}:${APP_PORT}/" >/dev/null
curl -fsS "http://${EC2_HOST}:${APP_PORT}/api/health"
echo ""
echo "EC2 full-stack deployment verified at: http://${EC2_HOST}:${APP_PORT}"
