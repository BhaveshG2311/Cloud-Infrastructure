#!/usr/bin/env bash
set -euo pipefail

# Ubuntu Private Cloud Node setup script
# Usage: ALLOWED_CIDR="10.0.2.0/24" ./setup-ubuntu.sh

PORT="${PORT:-5001}"
ALLOWED_CIDR="${ALLOWED_CIDR:-10.0.2.0/24}"

echo "[1/4] Checking Docker installation..."
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker not found. Install Docker Engine first: https://docs.docker.com/engine/install/ubuntu/"
  exit 1
fi

echo "[2/4] Building and starting private-node container..."
docker compose up -d --build

echo "[3/4] Configuring UFW firewall (least-privilege for port ${PORT})..."
if command -v ufw >/dev/null 2>&1; then
  sudo ufw allow from "${ALLOWED_CIDR}" to any port "${PORT}" proto tcp
  sudo ufw status verbose
else
  echo "ufw not installed; verify host firewall manually."
fi

echo "[4/4] Verifying local health endpoint..."
sleep 2
curl -fsS "http://127.0.0.1:${PORT}/health"
echo ""
echo "Private node is running on port ${PORT}."
