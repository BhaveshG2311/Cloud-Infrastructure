#!/usr/bin/env bash
set -euo pipefail

# EC2 cloud-init / user-data bootstrap script for Ubuntu 24.04 LTS
# Installs Docker Engine + Docker Compose plugin and configures least-privilege UFW defaults.

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y docker.io docker-compose-v2 curl ufw
systemctl enable --now docker
usermod -aG docker ubuntu || true

# Least-privilege UFW defaults on the instance itself (in addition to AWS Security Group)
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment "SSH - restricted by AWS Security Group to trusted IP/32"
ufw allow 3000/tcp comment "Hybrid Cloud Deployed Application (frontend + /api proxy)"
ufw --force enable

echo "EC2 host prepared for Docker Compose deployments on port 3000."
