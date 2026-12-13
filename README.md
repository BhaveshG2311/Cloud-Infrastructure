# Hybrid Cloud Management Platform

A full-stack Hybrid Cloud Control Plane and CI/CD solution built with:
- **React + Vite** dashboard (`frontend/`)
- **Node.js + Express** control plane API (`backend/`)
- **Ubuntu VirtualBox Private Node** service & container (`private-node/`)
- **Docker & Docker Compose** multi-container orchestration (`docker-compose.yml`)
- **Jenkins CI/CD** parameterized `PRIVATE` / `PUBLIC` pipeline (`Jenkinsfile`)
- **Kubernetes** lightweight manifests (`k8s/`, tailored for 8 GB RAM laptops)
- **Editable Least-Privilege Firewall** management & preview (`backend/src/services/firewallService.js`)
- **Extensible Hypervisor Layer** (`virtualbox` real integration + `hyperv` & `vmware` probes)
- **AWS EC2 & AWS Lambda** readiness, packaging, and deployment scripts (`aws/`, `aws-lambda/`)

> **Policy & Security Guarantees**:
> - GitHub Actions, Vercel, and Firebase are **not** used.
> - Direct manual deployment is disabled; deployments route through the Jenkins CI/CD pipeline.
> - No AWS credentials or secrets are hardcoded. Public cloud deployment stops cleanly at the AWS credentials/approval boundary until you configure and approve AWS resources.

## Quick Start (Local Development on Windows)

1. Copy environment template:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start the Backend API (`http://localhost:5000`):
   ```powershell
   cd backend
   npm install
   npm test
   npm run dev
   ```
3. Start the React Frontend (`http://localhost:5173`):
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
4. Start the Private Cloud Node (on your Ubuntu VirtualBox VM `Cloud-Server`, or locally to test):
   ```powershell
   cd private-node
   npm install
   npm test
   npm start
   ```

## Quick Start (Docker Compose)

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```
- Dashboard: `http://localhost:5173`
- Backend Health: `http://localhost:5000/api/health`
- Optional local private-node simulation (if Ubuntu VM is offline):
  ```powershell
  docker compose --profile local-private-sim up -d --build
  ```

## Documentation Index

- [Ubuntu Private Server Setup (VirtualBox)](docs/ubuntu-private-server.md)
- [Jenkins CI/CD Installation & Pipeline Guide](docs/jenkins-setup.md)
- [Docker & Docker Compose Guide](docs/docker-guide.md)
- [Kubernetes Guide (8 GB RAM Lightweight)](docs/kubernetes-guide.md)
- [Networking & Least-Privilege Firewall Guide](docs/networking-and-firewall.md)
- [Hypervisor & Multi-Hypervisor Guide](docs/hypervisor-guide.md)
- [AWS Setup Guide (Remaining User Steps & Security Boundary)](docs/aws-setup-guide.md)
- [Testing Report](docs/testing-report.md)
