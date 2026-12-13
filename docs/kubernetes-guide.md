# Kubernetes Guide (Lightweight 8 GB RAM Setup)

## Manifests Included (`k8s/`)
- `namespace.yaml` — `hybrid-cloud` namespace
- `configmap.yaml` — Non-secret runtime configuration (`PORT`, `PRIVATE_CLOUD_URL`, `AWS_REGION`, etc.)
- `secret.yaml` — Secret template (`JENKINS_API_TOKEN`, `JENKINS_WEBHOOK_TOKEN`, `PRIVATE_NODE_TOKEN` — populate before production)
- `backend-deployment.yaml` — Deployment (`128Mi` request / `256Mi` limit, liveness & readiness probes on `/api/health`) + `ClusterIP` Service
- `frontend-deployment.yaml` — Deployment (`64Mi` request / `128Mi` limit, liveness & readiness probes on `/`) + `NodePort` Service (`30080`)
- `kustomization.yaml` — Kustomize entrypoint

Total baseline memory requests: **192 MiB** (limits **384 MiB**), designed specifically to fit comfortably on an **8 GB RAM** laptop.

## Recommended Lightweight Local Clusters
1. **Docker Desktop Kubernetes** (Settings → Kubernetes → Enable Kubernetes), OR
2. **k3s** inside a lightweight Linux VM (`curl -sfL https://get.k3s.io | sh -`), OR
3. **kind** (`kind create cluster --name hybrid-cloud`).

## Build Local Images & Deploy
If using Docker Desktop Kubernetes:
```powershell
docker build -t hybrid-cloud-backend:latest ./backend
docker build -t hybrid-cloud-frontend:latest ./frontend
kubectl apply -k k8s/
kubectl get all -n hybrid-cloud
```
Access the dashboard at: `http://localhost:30080`

## Client-Side Validation (No Cluster Required)
```powershell
kubectl kustomize k8s/
```
