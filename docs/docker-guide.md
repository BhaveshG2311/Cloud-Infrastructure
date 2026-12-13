# Docker & Docker Compose Guide

## Images Included
1. `backend/Dockerfile` — Node.js 20 Alpine Express API (`PORT=5000`, `/api/health` healthcheck, persistent `/app/data` volume).
2. `frontend/Dockerfile` — Multi-stage Node 20 build + Nginx Alpine serving static bundle and proxying `/api/` to `http://hybrid-cloud-backend:5000/api/`.
3. `private-node/Dockerfile` — Node.js 20 Alpine Ubuntu private cloud agent (`PORT=5001`, `/health` healthcheck, non-root `node` user).

## Build and Run Control Plane
```powershell
Copy-Item .env.example .env
docker compose up -d --build
```
- Dashboard: `http://localhost:5173`
- Backend API: `http://localhost:5000/api/health`
- Persistent data volume: `backend_data` (mounted at `/app/data` inside `hybrid-cloud-backend`)

## Optional Local Private-Node Simulation
If your VirtualBox Ubuntu VM is powered off and you want to test container-to-container private connectivity locally:
```powershell
docker compose --profile local-private-sim up -d --build
```
Then set `PRIVATE_CLOUD_URL=http://private-node:5001` in `.env` (or Configuration tab).

## Stop Containers
```powershell
docker compose down
```
To also remove persistent volume data:
```powershell
docker compose down -v
```
