# Jenkins CI/CD Installation & Pipeline Guide

> GitHub Actions, Vercel, and Firebase are prohibited by project policy. All deployments must run through the Jenkins `Jenkinsfile` pipeline.

## 1. Run Jenkins Locally (Docker)

A lightweight Jenkins LTS compose file is provided in `jenkins/docker-compose.jenkins.yml`:

```powershell
docker compose -f jenkins/docker-compose.jenkins.yml up -d
```

1. Open `http://localhost:8080`.
2. Retrieve the initial admin password:
   ```powershell
   docker exec hybrid-cloud-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
   ```
3. Install suggested plugins, plus ensure **SSH Agent** / **Pipeline** plugins are installed.
4. Generate a Jenkins API Token: **User Icon (top right) → Security → API Token → Add new Token**.
5. Put these values in `.env` (or Configuration tab for URL/job):
   ```env
   JENKINS_URL=http://127.0.0.1:8080
   JENKINS_USER=your-jenkins-username
   JENKINS_API_TOKEN=your-jenkins-api-token
   JENKINS_JOB=hybrid-cloud-pipeline
   ```

## 2. Configure Jenkins Credentials

Go to **Manage Jenkins → Credentials → System → Global credentials**:

### For `PRIVATE` Deployment (Ubuntu VirtualBox VM)
1. `private-server-host` (**Secret text**): e.g. `host.docker.internal` (if Jenkins runs in Docker + VirtualBox NAT) or Ubuntu Bridged IP.
2. `private-server-ssh` (**SSH Username with private key**): Ubuntu username + SSH private key (`PRIVATE_SSH_PORT=2222` if using NAT port forwarding `2222 -> 22`).

### For `PUBLIC` Deployment (AWS — only after your approval)
1. `aws-access-key-id` (**Secret text**): Dedicated least-privilege IAM user access key.
2. `aws-secret-access-key` (**Secret text**): Dedicated least-privilege IAM user secret key.
3. `aws-ec2-host` (**Secret text**): EC2 Public IP or DNS.
4. `aws-ec2-ssh-key` (**SSH Username with private key**): `ubuntu` + EC2 `.pem` key.

## 3. Create the Pipeline Job

1. **New Item** → name it `hybrid-cloud-pipeline` → select **Pipeline** → **OK**.
2. Under **Pipeline**:
   - Definition: **Pipeline script from SCM** (or paste `Jenkinsfile` directly for local testing).
   - Script Path: `Jenkinsfile`.
3. Enable **This project is parameterized** (Jenkins auto-loads `DEPLOYMENT_TARGET`, `HYPERVISOR`, `APPROVE_AWS_DEPLOY`, `RUN_K8S_DEPLOY` from `Jenkinsfile` on first run).

## 4. Pipeline Behavior

- `DEPLOYMENT_TARGET=PRIVATE`:
  1. Checks out source.
  2. Installs & tests `backend`, `private-node`, and `aws-lambda` (also packages `aws-lambda/dist/hybrid-cloud-lambda.zip`).
  3. Builds the React frontend (`npm run build`).
  4. Builds Docker images for `backend`, `frontend`, and `private-node`.
  5. Copies `private-node/` AND the full application stack (`deploy/docker-compose.app.yml`, `backend/`, `frontend/`) over SSH to the Ubuntu VM, starts both on ports `5001` and `3000`, and verifies `http://<PRIVATE_HOST>:3000/api/health` + `/api/app-info`.
- `DEPLOYMENT_TARGET=PUBLIC`:
  1. Runs all tests, frontend build, Docker builds, and Lambda ZIP packaging.
  2. Validates AWS shell scripts (`bash -n`).
  3. If `APPROVE_AWS_DEPLOY=false`, stops cleanly at the AWS approval boundary without creating/modifying AWS resources.
  4. If `APPROVE_AWS_DEPLOY=true` and AWS credentials exist, deploys AWS Lambda (`aws/deploy-lambda.sh`) and deploys the full application stack (`deploy/docker-compose.app.yml`) to EC2 port `3000` (`aws/deploy-ec2.sh`), then verifies `http://<EC2_HOST>:3000/api/health`.
