// มีโค้ดใหม่ใน main → build และทดสอบใน Docker บน Jenkins → ผ่านแล้วส่ง image เข้า Registry ให้ server ดึงไปเปิด
// ถ้าขั้นไหนไม่ผ่าน จะหยุดก่อนถึงขั้น Deploy และไม่แตะ server เลย
// ห้ามย้ายขั้น build ไปทำบน server: server มี RAM น้อยและรันเว็บอื่นอยู่ด้วย
// สิ่งที่ต้องตั้งใน Jenkins และบน server ครั้งแรก: README หัวข้อ "Deploy ด้วย Jenkins"
pipeline {
    agent any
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
        stage('Build และทดสอบ') {
            steps {
                // ใช้ Node รุ่นที่เขียนใน Dockerfile ไม่ใช่ของ Jenkins (build-image อยู่ใน image ของ Jenkins)
                sh 'build-image --check --target test .'
            }
        }
        stage('Deploy') {
            steps {
                withCredentials([
                    usernamePassword(credentialsId: 'registry-push', usernameVariable: 'REGISTRY_USER', passwordVariable: 'REGISTRY_PASSWORD'),
                    sshUserPrivateKey(credentialsId: 'c-air-scmc-ssh', keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER'),
                    string(credentialsId: 'c-air-scmc-host', variable: 'SSH_HOST')
                ]) {
                    // ส่ง image เข้า Registry แล้วบอก scripts/deploy.sh บน server ให้ดึงตัวนี้ไปเปิด (กุญแจนี้สั่งอย่างอื่นไม่ได้)
                    sh '''
                        image=$(build-image scmc-aqi --target runner .)
                        ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
                            -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=30 \
                            "$SSH_USER@$SSH_HOST" "image $GIT_COMMIT ${image##*@}" < /dev/null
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
