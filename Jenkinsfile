// มีโค้ดใหม่ใน main → ทดสอบบน Jenkins → ผ่านแล้วจึงสั่ง server ให้ดึงโค้ดและ deploy
// ถ้าทดสอบไม่ผ่าน จะหยุดก่อนถึงขั้น Deploy และไม่แตะ server เลย
// สิ่งที่ต้องตั้งใน Jenkins และบน server ครั้งแรก: README หัวข้อ "Deploy ด้วย Jenkins"
pipeline {
    agent any
    tools {
        // ใช้รันเทสต์เท่านั้น (Node 26 ต้องใช้ libatomic ซึ่งไม่มีใน image ของ Jenkins) ตัวเว็บยังใช้ Node ตาม Dockerfile
        nodejs 'node-24'
    }
    triggers {
        pollSCM('H/5 * * * *')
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
        stage('ทดสอบ') {
            steps {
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
                    // ส่งไปแค่เลข commit ที่ทดสอบผ่าน ฝั่ง server รันได้เฉพาะ scripts/deploy.sh
                    sh '''
                        ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
                            -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=30 \
                            "$SSH_USER@$SSH_HOST" "$GIT_COMMIT"
                    '''
                }
            }
        }
    }
}
