# Hybrid Cloud Platform
React/Vite frontend + FastAPI backend for configuring public, private and hybrid cloud environments.

Included: AWS, Azure, GCP, Oracle; AWS EC2/Lambda selection; VMware ESXi, KVM, Hyper-V, Xen, VirtualBox and Custom hypervisors; editable firewall rules; Terraform output; Dockerfile; Kubernetes manifests; Jenkins CI/CD pipeline; editable generated-file viewer; ZIP export.

## Run locally
Backend:
```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Frontend in another terminal:
```bash
cd frontend
npm install
npm run dev
```
Open the Vite URL (normally http://localhost:5173). API docs: http://localhost:8000/docs.

## Deployment rule
The app has no direct cloud deployment action. It generates a Jenkins pipeline and deployment must run through Jenkins, with plan review and approval. Store cloud and registry credentials in Jenkins Credentials or a secret manager, never in source code.

## Important implementation limits
Terraform provider blocks and configuration are generated, but real infrastructure resources need provider-specific network, subnet, image, IAM, region and account values. Hypervisor selection is captured in the project configuration; real private hypervisor provisioning needs a compatible reachable host/API and provider-specific adapter. AWS Lambda is serverless/event-driven and is not a VM or Kubernetes worker. Review and test generated files before production use.
