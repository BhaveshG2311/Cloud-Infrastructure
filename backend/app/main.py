from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from typing import List
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
import json, re

app = FastAPI(title="Hybrid Cloud Platform API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"])

PROVIDERS = {"AWS", "Azure", "GCP", "Oracle"}
DEPLOYMENTS = {"Public", "Private", "Hybrid"}
HYPERVISORS = {"VMware ESXi", "KVM", "Microsoft Hyper-V", "Xen", "VirtualBox", "Custom"}

class FirewallRule(BaseModel):
    name: str = "Allow HTTPS"
    protocol: str = "TCP"
    port: int = Field(default=443, ge=1, le=65535)
    source: str = "203.0.113.10/32"

class Config(BaseModel):
    app_name: str = "my-hybrid-app"
    provider: str = "AWS"
    deployment: str = "Hybrid"
    compute: str = "EC2"
    hypervisor: str = "KVM"
    region: str = "ap-south-1"
    app_port: int = Field(default=8080, ge=1, le=65535)
    replicas: int = Field(default=2, ge=1, le=20)
    container_image: str = "my-hybrid-app:latest"
    firewall_rules: List[FirewallRule] = []

def slug(s):
    return (re.sub(r"-+", "-", re.sub(r"[^a-z0-9-]", "-", s.lower())).strip("-")[:40] or "hybrid-app")

def make_files(c):
    name = slug(c.app_name)
    provider_blocks = {
        "AWS": 'terraform { required_providers { aws = { source = "hashicorp/aws", version = "~> 5.0" } } }\\nprovider "aws" { region = var.region }\\n# AWS compute choice: ' + c.compute + '. Lambda is serverless, not a VM.\\n',
        "Azure": 'terraform { required_providers { azurerm = { source = "hashicorp/azurerm", version = "~> 3.0" } } }\\nprovider "azurerm" { features {} }\\n',
        "GCP": 'terraform { required_providers { google = { source = "hashicorp/google", version = "~> 5.0" } } }\\nprovider "google" { project = var.project_id, region = var.region }\\n',
        "Oracle": 'terraform { required_providers { oci = { source = "oracle/oci", version = "~> 5.0" } } }\\nprovider "oci" {}\\n'
    }
    firewall = {"default_inbound_policy":"DENY","default_outbound_policy":"ALLOW",
                "rules":[r.model_dump() for r in c.firewall_rules],
                "note":"Apply equivalent rules in the cloud security group/firewall or private hypervisor firewall."}
    jenkins = f'''pipeline {{
  agent any
  options {{ timestamps(); disableConcurrentBuilds() }}
  parameters {{ booleanParam(name: 'CONFIRM_APPLY', defaultValue: false, description: 'Approve after reviewing Terraform plan') }}
  environment {{
    APP_NAME = '{name}'
    CLOUD_PROVIDER = '{c.provider}'
    DEPLOYMENT_MODEL = '{c.deployment}'
    CONTAINER_IMAGE = '{c.container_image}'
  }}
  stages {{
    stage('Checkout') {{ steps {{ checkout scm }} }}
    stage('Validate') {{ steps {{ sh 'terraform init -input=false && terraform validate' }} }}
    stage('Tests') {{ steps {{ sh 'echo "Run application unit and integration tests here"' }} }}
    stage('Security scan') {{ steps {{ sh 'trivy fs --exit-code 1 --severity HIGH,CRITICAL .' }} }}
    stage('Docker build') {{ steps {{ sh 'docker build -t "$CONTAINER_IMAGE" .' }} }}
    stage('Docker push') {{ steps {{ sh 'echo "Configure registry login/push using Jenkins Credentials"' }} }}
    stage('Terraform plan') {{ steps {{ sh 'terraform plan -out=tfplan' }} }}
    stage('Manual approval') {{ steps {{ input message: 'Review plan and approve?', ok: 'Approve' }} }}
    stage('Provision through Jenkins only') {{
      when {{ expression {{ return params.CONFIRM_APPLY }} }}
      steps {{ sh 'terraform apply -auto-approve tfplan' }}
    }}
    stage('Kubernetes deployment') {{
      when {{ expression {{ return params.CONFIRM_APPLY }} }}
      steps {{ sh 'kubectl apply -f k8s/ && kubectl rollout status deployment/{name}' }}
    }}
  }}
}}
'''
    return {
      "main.tf": provider_blocks[c.provider] + f'\\n# Deployment: {c.deployment}; selected hypervisor: {c.hypervisor}\\n# Starter scaffold: add network, subnet, compute, IAM and image resources.\\nvariable "region" {{ type = string, default = "{c.region}" }}\\nvariable "project_id" {{ type = string, default = "SET_GCP_PROJECT_ID" }}\\noutput "provider" {{ value = "{c.provider}" }}\\noutput "deployment_model" {{ value = "{c.deployment}" }}\\noutput "hypervisor" {{ value = "{c.hypervisor}" }}\\n',
      "variables.tf": f'variable "region" {{ type = string, default = "{c.region}" }}\\nvariable "project_id" {{ type = string, default = "SET_GCP_PROJECT_ID" }}\\n',
      "Jenkinsfile": jenkins,
      "Dockerfile": f'FROM python:3.12-slim\\nWORKDIR /app\\nCOPY . .\\nRUN useradd --create-home appuser\\nUSER appuser\\nEXPOSE {c.app_port}\\nCMD ["python", "-m", "http.server", "{c.app_port}"]\\n',
      "k8s/deployment.yaml": f'apiVersion: apps/v1\\nkind: Deployment\\nmetadata:\\n  name: {name}\\nspec:\\n  replicas: {c.replicas}\\n  selector:\\n    matchLabels:\\n      app: {name}\\n  template:\\n    metadata:\\n      labels:\\n        app: {name}\\n    spec:\\n      containers:\\n      - name: {name}\\n        image: {c.container_image}\\n        ports:\\n        - containerPort: {c.app_port}\\n        securityContext:\\n          allowPrivilegeEscalation: false\\n          runAsNonRoot: true\\n',
      "k8s/service.yaml": f'apiVersion: v1\\nkind: Service\\nmetadata:\\n  name: {name}\\nspec:\\n  type: ClusterIP\\n  selector:\\n    app: {name}\\n  ports:\\n  - port: {c.app_port}\\n    targetPort: {c.app_port}\\n',
      "security/firewall-rules.json": json.dumps(firewall, indent=2),
      "deployment-config.json": json.dumps({"app_name":name,"provider":c.provider,"deployment":c.deployment,"compute":c.compute if c.provider=="AWS" else None,"hypervisor":c.hypervisor,"region":c.region,"app_port":c.app_port,"replicas":c.replicas,"container_image":c.container_image,"deployment_policy":"CI/CD pipeline only; no direct deployment","firewall":firewall}, indent=2)
    }

def validate(c):
    errors = []
    if c.provider not in PROVIDERS: errors.append("Choose AWS, Azure, GCP or Oracle.")
    if c.deployment not in DEPLOYMENTS: errors.append("Choose Public, Private or Hybrid.")
    if c.hypervisor not in HYPERVISORS: errors.append("Choose a supported hypervisor.")
    if c.provider == "AWS" and c.compute not in {"EC2","Lambda"}: errors.append("Choose AWS EC2 or Lambda.")
    return errors

@app.get("/api/health")
def health():
    return {"status":"ok"}

@app.post("/api/generate")
def generate(c: Config):
    errors = validate(c)
    if errors: raise HTTPException(status_code=422, detail=errors)
    return {"files":make_files(c),"warnings":["Review provider-specific network, IAM, image and region settings.","Keep secrets in Jenkins Credentials or a secret manager.","Deployment must run through Jenkins, not directly from this app."]}

@app.post("/api/export")
def export(c: Config):
    errors = validate(c)
    if errors: raise HTTPException(status_code=422, detail=errors)
    mem = BytesIO()
    with ZipFile(mem, "w", ZIP_DEFLATED) as z:
        for path, data in make_files(c).items(): z.writestr(path, data)
        z.writestr("README-GENERATED.txt","Review files. Configure Jenkins credentials. Deploy only through Jenkins pipeline.")
    mem.seek(0)
    return StreamingResponse(mem, media_type="application/zip", headers={"Content-Disposition":'attachment; filename="hybrid-cloud-generated-config.zip"'})
