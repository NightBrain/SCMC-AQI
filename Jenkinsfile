// มีโค้ดใหม่ใน main → build และทดสอบบน Jenkins → ผ่านแล้วจึงส่งเว็บที่ build เสร็จไปเปิดบน server
// ถ้าขั้นไหนไม่ผ่าน จะหยุดก่อนถึงขั้น Deploy และไม่แตะ server เลย
// ห้ามย้ายขั้น build ไปทำบน server: server มี RAM น้อยและรันเว็บอื่นอยู่ด้วย
// สิ่งที่ต้องตั้งใน Jenkins และบน server ครั้งแรก: README หัวข้อ "Deploy ด้วย Jenkins"
pipeline {
    agent any
    tools {
        // ใช้ build และรันเทสต์ (Node 26 ต้องใช้ libatomic ซึ่งไม่มีใน image ของ Jenkins) ตอนเปิดเว็บยังใช้ Node ตาม Dockerfile
        nodejs 'node-24'
    }
    triggers {
        // เช็กโค้ดใหม่ทุกนาที (GitHub แจ้งมาที่ Jenkins เองไม่ได้ เพราะ Jenkins อยู่ในเครือข่ายภายใน)
        pollSCM('* * * * *')
    }
    options {
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }
    stages {
        stage('ติดตั้ง') {
            steps {
                sh 'npm ci --no-audit --no-fund'
            }
        }
        stage('Build') {
            environment {
                SKIP_BUILD_TYPECHECK = '1'
                NEXT_TELEMETRY_DISABLED = '1'
            }
            steps {
                sh 'npm run build'
            }
        }
        stage('ทดสอบ') {
            steps {
                // ตรวจหลัง build เพราะ Next สร้างชนิดข้อมูลของแต่ละหน้าไว้ใน .next
                sh 'npx tsc --noEmit'
                sh 'npm test'
            }
        }
        stage('Deploy') {
            steps {
                withCredentials([
                    sshUserPrivateKey(credentialsId: 'c-air-scmc-ssh', keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER'),
                    string(credentialsId: 'c-air-scmc-host', variable: 'SSH_HOST')
                ]) {
                    // ส่งไฟล์ที่ build แล้วกับเลข commit ไปให้ scripts/deploy.sh บน server (กุญแจนี้สั่งอย่างอื่นไม่ได้)
                    sh '''
                        tar -czf release.tar.gz .next/standalone .next/static public
                        ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
                            -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=30 \
                            "$SSH_USER@$SSH_HOST" "release $GIT_COMMIT" < release.tar.gz
                    '''
                }
            }
        }
    }
    post {
        always {
            // ส่งผลเข้า Discord ด้วยสคริปต์ที่อยู่ใน Jenkins ใช้ร่วมกันทุกเว็บ ถ้าส่งไม่ได้ ผลของ build ไม่เปลี่ยน
            catchError(buildResult: 'SUCCESS', stageResult: 'SUCCESS') {
                withCredentials([string(credentialsId: 'discord-webhook', variable: 'DISCORD_WEBHOOK')]) {
                    sh "php \"\$JENKINS_HOME/discord/notify.php\" aqi ${currentBuild.currentResult} ${currentBuild.duration}"
                }
            }
        }
    }
}
