
pipeline {
  agent any

  parameters {
    choice(
      name: 'DEPLOYMENT_TARGET',
      choices: ['PRIVATE', 'PUBLIC'],
      description: 'Choose PRIVATE (Ubuntu VirtualBox VM) or PUBLIC (AWS EC2 + Lambda)'
    )

    choice(
      name: 'HYPERVISOR',
      choices: ['virtualbox', 'multi-hypervisor', 'vmware', 'hyperv'],
      description: 'Hypervisor profile for private/hybrid infrastructure'
    )

    booleanParam(
      name: 'APPROVE_AWS_DEPLOY',
      defaultValue: false,
      description: 'Must be true AND AWS credentials configured in Jenkins to execute PUBLIC AWS deployment'
    )

    booleanParam(
      name: 'RUN_K8S_DEPLOY',
      defaultValue: false,
      description: 'Apply Kubernetes manifests in k8s/ to the configured cluster'
    )
  }

  environment {
    BACKEND_IMAGE = 'hybrid-cloud-backend'
    FRONTEND_IMAGE = 'hybrid-cloud-frontend'
    PRIVATE_IMAGE = 'hybrid-cloud-private-node'
    PRIVATE_NODE_PORT = '5001'
    APP_PORT = '3000'
    PRIVATE_SSH_PORT = '2222'
    AWS_REGION = 'us-east-1'
  }

  stages {

    stage('Checkout') {
      steps {
        deleteDir()

        sh '''
          cp -r /projects/backend .
          cp -r /projects/frontend .
          cp -r /projects/private-node .
          cp -r /projects/aws .
          cp -r /projects/aws-lambda .
          cp -r /projects/deploy .
          cp -r /projects/k8s .

          echo "Project files copied successfully"
        '''
      }
    }

    stage('Backend Install & Test') {
      steps {
        dir('backend') {
          sh 'npm install'
          sh 'npm test'
        }
      }
    }

    stage('Private Node Install & Test') {
      steps {
        dir('private-node') {
          sh 'npm install'
          sh 'npm test'
        }
      }
    }

    stage('AWS Lambda Test & Package') {
      steps {
        dir('aws-lambda') {
          sh 'npm test'
          sh 'npm run package'
        }

        archiveArtifacts(
          artifacts: 'aws-lambda/dist/hybrid-cloud-lambda.zip',
          fingerprint: true
        )
      }
    }

    stage('Frontend Build') {
      steps {
        dir('frontend') {
          sh 'npm install'
          sh 'npm run build'
        }
      }
    }

    stage('Build Docker Images') {
      steps {
        sh "docker build -t ${BACKEND_IMAGE}:${BUILD_NUMBER} -t ${BACKEND_IMAGE}:latest ./backend"

        sh "docker build -t ${FRONTEND_IMAGE}:${BUILD_NUMBER} -t ${FRONTEND_IMAGE}:latest ./frontend"

        sh "docker build -t ${PRIVATE_IMAGE}:${BUILD_NUMBER} -t ${PRIVATE_IMAGE}:latest ./private-node"
      }
    }

    stage('Deploy PRIVATE (Ubuntu VM)') {
      when {
        expression {
          params.DEPLOYMENT_TARGET == 'PRIVATE'
        }
      }

      steps {
        script {
          echo "Deploying Hybrid Cloud Application to PRIVATE Ubuntu VM (${params.HYPERVISOR})..."

          withCredentials([
            string(
              credentialsId: 'private-server-host',
              variable: 'PRIVATE_HOST'
            ),

            sshUserPrivateKey(
              credentialsId: 'private-server-ssh',
              keyFileVariable: 'SSH_KEY',
              usernameVariable: 'SSH_USER'
            )
          ]) {

            sh '''
              set -eu

              SSH_PORT="${PRIVATE_SSH_PORT:-2222}"

              ssh -o StrictHostKeyChecking=accept-new -p "${SSH_PORT}" -i "${SSH_KEY}" "${SSH_USER}@${PRIVATE_HOST}" "mkdir -p ~/hybrid-cloud/private-node ~/hybrid-cloud-app/backend ~/hybrid-cloud-app/frontend"

              # Deploy private-node telemetry agent

              scp -P "${SSH_PORT}" -i "${SSH_KEY}" private-node/package*.json private-node/Dockerfile private-node/docker-compose.yml private-node/server.js "${SSH_USER}@${PRIVATE_HOST}:~/hybrid-cloud/private-node/"

              ssh -p "${SSH_PORT}" -i "${SSH_KEY}" "${SSH_USER}@${PRIVATE_HOST}" "cd ~/hybrid-cloud/private-node && docker compose up -d --build"

              # Deploy complete application

              scp -P "${SSH_PORT}" -i "${SSH_KEY}" deploy/docker-compose.app.yml "${SSH_USER}@${PRIVATE_HOST}:~/hybrid-cloud-app/docker-compose.app.yml"

              scp -P "${SSH_PORT}" -i "${SSH_KEY}" -r backend/package*.json backend/Dockerfile backend/.dockerignore backend/src "${SSH_USER}@${PRIVATE_HOST}:~/hybrid-cloud-app/backend/"

              scp -P "${SSH_PORT}" -i "${SSH_KEY}" -r frontend/package*.json frontend/Dockerfile frontend/.dockerignore frontend/nginx.conf frontend/index.html frontend/vite.config.js frontend/src "${SSH_USER}@${PRIVATE_HOST}:~/hybrid-cloud-app/frontend/"

              ssh -p "${SSH_PORT}" -i "${SSH_KEY}" "${SSH_USER}@${PRIVATE_HOST}" "cd ~/hybrid-cloud-app && DEPLOYMENT_ENV=PRIVATE APP_PORT=${APP_PORT} docker compose -f docker-compose.app.yml up -d --build"
            '''

            sh '''
              set -eu

              echo "Waiting for private cloud services..."

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${PRIVATE_HOST}:${PRIVATE_NODE_PORT}/health"

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${PRIVATE_HOST}:${APP_PORT}/" >/dev/null

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${PRIVATE_HOST}:${APP_PORT}/api/health"

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${PRIVATE_HOST}:${APP_PORT}/api/app-info"

              echo "Private cloud deployment verified successfully"
            '''

            env.DEPLOYED_URL = "http://${PRIVATE_HOST}:${env.APP_PORT}"
            env.HEALTH_VERIFIED = 'true'
          }
        }
      }
    }

    stage('Prepare & Gate PUBLIC (AWS EC2 + Lambda)') {
      when {
        expression {
          params.DEPLOYMENT_TARGET == 'PUBLIC'
        }
      }

      steps {
        script {
          echo 'Verifying AWS Lambda package and deployment scripts...'

          sh 'test -f aws-lambda/dist/hybrid-cloud-lambda.zip'

          sh '''
            bash -n aws/deploy-ec2.sh
            bash -n aws/deploy-lambda.sh
            bash -n aws/configure-security-group.sh
          '''

          if (!params.APPROVE_AWS_DEPLOY) {
            echo 'AWS APPROVAL BOUNDARY: Deployment approval has not been granted.'

            env.STOPPED_AWS_BOUNDARY = 'true'

            currentBuild.description = 'Stopped at AWS approval boundary (artifacts ready)'

            return
          }

          withCredentials([
            string(
              credentialsId: 'aws-access-key-id',
              variable: 'AWS_ACCESS_KEY_ID'
            ),

            string(
              credentialsId: 'aws-secret-access-key',
              variable: 'AWS_SECRET_ACCESS_KEY'
            ),

            string(
              credentialsId: 'aws-ec2-host',
              variable: 'EC2_HOST'
            ),

            sshUserPrivateKey(
              credentialsId: 'aws-ec2-ssh-key',
              keyFileVariable: 'EC2_SSH_KEY_PATH',
              usernameVariable: 'EC2_SSH_USER'
            )
          ]) {

            sh 'bash aws/deploy-lambda.sh'

            sh 'EC2_APP_PORT=${APP_PORT} bash aws/deploy-ec2.sh'

            sh '''
              set -eu

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${EC2_HOST}:${APP_PORT}/" >/dev/null

              curl --retry 12 --retry-delay 5 --retry-connrefused -fsS "http://${EC2_HOST}:${APP_PORT}/api/health"
            '''

            env.DEPLOYED_URL = "http://${EC2_HOST}:${env.APP_PORT}"
            env.HEALTH_VERIFIED = 'true'
          }
        }
      }
    }

    stage('Kubernetes Deployment (Optional)') {
      when {
        expression {
          params.RUN_K8S_DEPLOY == true
        }
      }

      steps {
        sh 'kubectl apply -k k8s/'

        sh 'kubectl rollout status deployment/hybrid-cloud-backend -n hybrid-cloud --timeout=90s'

        sh 'kubectl rollout status deployment/hybrid-cloud-frontend -n hybrid-cloud --timeout=90s'
      }
    }
  }

  post {
    always {
      script {

        if (env.BACKEND_WEBHOOK_URL) {

          def finalStatus = env.STOPPED_AWS_BOUNDARY == 'true'
            ? 'STOPPED_AWS_BOUNDARY'
            : (currentBuild.currentResult ?: 'UNKNOWN')

          def verified = (
            env.HEALTH_VERIFIED == 'true' &&
            finalStatus == 'SUCCESS'
          )

          def deployedUrl = verified
            ? (env.DEPLOYED_URL ?: '')
            : ''

          sh """
            curl -sS -X POST "\${BACKEND_WEBHOOK_URL}" \
              -H "Content-Type: application/json" \
              -H "x-webhook-token: \${JENKINS_WEBHOOK_TOKEN:-}" \
              -d '{"buildNumber": ${BUILD_NUMBER}, "target": "${params.DEPLOYMENT_TARGET}", "hypervisor": "${params.HYPERVISOR}", "status": "${finalStatus}", "healthVerified": ${verified}, "deployedUrl": "${deployedUrl}", "buildUrl": "${BUILD_URL}", "message": "Jenkins build #${BUILD_NUMBER} finished with ${finalStatus}"}' || true
          """
        }
      }

      echo "Hybrid Cloud CI/CD pipeline finished (${currentBuild.currentResult})."
    }
  }
}
