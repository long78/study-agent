#!/bin/sh
# Chạy tren VPS: export GEMINI_API_KEY=... ròi sudo ./start.sh
# Tao system user "study" neu chua co, cai pm2 (neu chua), chuyen app len phia user,
# chay suu sai, ròi ket server len pm2 (chay trong nen, tu dong khoi lai neu crash)
set -e
if [ "$(id -u study 2>/dev/null || echo 1)" != "0" ]; then
  useradd -m -s /bin/sh study
fi
su study <<'EOF'
cd /home/study/study-agent
if ! command -v pm2 >/dev/null; then
  npm i -g pm2
fi
pm2 describe study-agent >/dev/null 2>&1 || \
  pm2 start server.js --name study-agent
pm2 save
pm2 startup systemd >/dev/null 2>&1 || pm2 startup
EOF
pm2 status study-agent
