#!/bin/sh
# Chạy 1 lần trên VPS (user root): cai Node 24 + mở cổng 3000 (ufw + iptables)
set -e
# Node 24 (can >=22.5 vi dung module node:sqlite)
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y nodejs
node -v
# Mo cong 3000
ufw allow 3000/tcp || true
ufw --force enable || true
iptables -I INPUT -p tcp --dport 3000 -j ACCEPT
iptables-save > /etc/iptables/rules.v4 || true
echo "Xong: node $(node -v), cong 3000 da mo."
