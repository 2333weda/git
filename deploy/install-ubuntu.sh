#!/usr/bin/env bash
# 智约 · 单机部署脚本（Ubuntu 22.04/24.04/26.04）
# 用法：sudo bash deploy/install-ubuntu.sh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="${DB_NAME:-zhiyue}"
DB_USER="${DB_USER:-zhiyue}"
DB_PASS="${DB_PASS:-$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)}"
DB_PASS_FILE="/root/.zhiyue-db-pass"
NODE_VERSION="${NODE_VERSION:-22.14.0}"

echo "==> 1/7 安装系统依赖"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl xz-utils nginx mysql-server ca-certificates

echo "==> 2/7 安装 Node ${NODE_VERSION}"
if ! command -v node >/dev/null || [[ "$(node -v | cut -c2- | cut -d. -f1)" -lt 20 ]]; then
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz
  tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1
fi
node -v
npm -v
npm config set registry https://registry.npmmirror.com
npm install -g pm2 pnpm@10

echo "==> 3/7 初始化 MySQL"
systemctl enable --now mysql
install -m 600 /dev/null "${DB_PASS_FILE}" && echo "${DB_PASS}" > "${DB_PASS_FILE}"
mysql <<SQL
CREATE DATABASE IF NOT EXISTS ${DB_NAME} DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON ${DB_NAME}.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL

echo "==> 4/7 导入结构与演示数据（仅首次）"
TABLE_EXISTS=$(mysql -u "${DB_USER}" -p"${DB_PASS}" "${DB_NAME}" -N -e "SHOW TABLES LIKE 'users'" | wc -l)
if [ "${TABLE_EXISTS}" -eq 0 ]; then
  mysql -u "${DB_USER}" -p"${DB_PASS}" "${DB_NAME}" < "${REPO_DIR}/db/schema.sql"
  mysql -u "${DB_USER}" -p"${DB_PASS}" "${DB_NAME}" < "${REPO_DIR}/db/seed.sql"
  if [ -f "${REPO_DIR}/db/seed-demo.sql" ]; then
    mysql -u "${DB_USER}" -p"${DB_PASS}" "${DB_NAME}" < "${REPO_DIR}/db/seed-demo.sql"
  fi
else
  echo "数据库已初始化，跳过导入"
fi

echo "==> 5/7 安装后端依赖并启动"
cd "${REPO_DIR}/backend"
if [ ! -f .env ]; then
  cat > .env <<ENV
PORT=3000
NODE_ENV=production
JWT_SECRET=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40)
JWT_EXPIRES_IN=2h
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASS}
DB_NAME=${DB_NAME}
ENABLE_JOBS=true
ENV
fi
corepack enable || true
pnpm install --prod || npm install --omit=dev
pm2 delete zhiyue-api 2>/dev/null || true
pm2 start src/server.js --name zhiyue-api --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "==> 6/7 部署管理后台"
cd "${REPO_DIR}/frontend/admin"
if [ ! -d node_modules ]; then
  corepack enable || true
  pnpm install || npm install
fi
pnpm build || npm run build
mkdir -p /var/www/zhiyue-admin
rm -rf /var/www/zhiyue-admin/*
cp -r dist/* /var/www/zhiyue-admin/

echo "==> 7/7 配置 Nginx（无域名：IP 直接访问）"
cp "${REPO_DIR}/deploy/nginx-nodefault.conf" /etc/nginx/sites-available/zhiyue
ln -sf /etc/nginx/sites-available/zhiyue /etc/nginx/sites-enabled/zhiyue
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo ""
echo "部署完成："
echo "  管理后台  http://<公网IP>/"
echo "  健康检查  http://<公网IP>/healthz"
echo "  账号      M0001 / zhiyue123（场地管理员）、C0001 / zhiyue123（学院管理员）"
echo "  数据库密码 见 ${DB_PASS_FILE}（已随机生成，请勿提交仓库）"
