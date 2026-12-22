# 서버(5198)를 다시 띄우고 여러 장을 나란히 찍는다: go.sh "주소뒤=파일=너비x높이" …
A=test-results/3d-ink/app
powershell.exe -NoProfile -Command "Get-NetTCPConnection -LocalPort 5198 -State Listen -EA SilentlyContinue | % { Stop-Process -Id \$_.OwningProcess -Force }"
node node_modules/vite/bin/vite.js --config $A/vite.config.mjs > test-results/3d-ink/wip/vite.log 2>&1 &
sleep 1.5
node $A/shot.mjs "$@"
