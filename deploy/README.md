# 部署文档（从空服务器到可访问）

> 目标：一台 Ubuntu 云服务器，部署 Nginx + Node(PM2) + MySQL + SeaweedFS 对象存储，管理后台与 API 通过公网 IP 访问。
> 本项目的实际环境：腾讯云轻量应用服务器，Ubuntu 26.04，2 核 2G，公网 IP `193.112.210.172`。

## 0. 前置条件

- 云服务器（Ubuntu 22.04/24.04/26.04），安全组/防火墙放行 **22、80**
- 域名与 HTTPS 为可选项：没有域名时用 `http://公网IP` 访问；小程序体验版会受微信「合法域名」限制（本项目按课程要求豁免）
- 本地可用 Git 拉取仓库

## 1. 基础环境

```bash
sudo apt-get update
sudo apt-get install -y nginx mysql-server curl xz-utils
sudo apt-get install -y nodejs npm        # Ubuntu 源里的 Node ≥ 20 即可
sudo npm install -g pm2 pnpm
node -v && npm -v && pm2 -v
```

## 2. 数据库

```bash
sudo systemctl enable --now mysql
sudo mysql <<'SQL'
CREATE DATABASE IF NOT EXISTS zhiyue DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'zhiyue'@'localhost' IDENTIFIED BY '替换为强密码';
GRANT ALL PRIVILEGES ON zhiyue.* TO 'zhiyue'@'localhost';
FLUSH PRIVILEGES;
SQL

mysql -u zhiyue -p zhiyue < db/schema.sql
mysql -u zhiyue -p zhiyue < db/seed.sql
mysql -u zhiyue -p zhiyue < db/seed-demo.sql   # 3 场地 / 5 时段规则 / 10 条预约
```

## 3. 后端

```bash
cd /opt/zhiyue/backend
cp ../deploy/.env.production.example .env
# 编辑 .env：DB_PASSWORD、JWT_SECRET、ALLOW_DEV_LOGIN、MINIO_* 等
pnpm install --prod
pm2 start src/server.js --name zhiyue-api
pm2 save && pm2 startup
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/readyz
```

## 4. 对象存储（SeaweedFS，S3 兼容）

```bash
# 下载并安装（以官方 release 为例）
curl -L -o /tmp/weed.tar.gz https://github.com/seaweedfs/seaweedfs/releases/download/4.57/linux_amd64_full.tar.gz
sudo tar -xzf /tmp/weed.tar.gz -C /tmp
sudo install -m755 /tmp/weed /usr/local/bin/weed

# S3 身份配置（密钥替换为随机值）
sudo mkdir -p /etc/seaweedfs /var/lib/seaweedfs
sudo tee /etc/seaweedfs/s3.json >/dev/null <<'JSON'
{"identities":[{"name":"zhiyue","credentials":[{"accessKey":"替换为AccessKey","secretKey":"替换为SecretKey"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
JSON

sudo tee /etc/systemd/system/seaweedfs.service >/dev/null <<'UNIT'
[Unit]
Description=SeaweedFS object storage
After=network.target
[Service]
ExecStart=/usr/local/bin/weed server -dir=/var/lib/seaweedfs -ip=127.0.0.1 -master.port=9333 -volume.port=8080 -filer.port=8888 -s3 -s3.port=9000 -s3.config=/etc/seaweedfs/s3.json
Restart=always
[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload && sudo systemctl enable --now seaweedfs
sudo systemctl status seaweedfs --no-pager
```

后端 `.env` 增加：

```env
MINIO_ENDPOINT=127.0.0.1
MINIO_PORT=9000
MINIO_ACCESS_KEY=替换为AccessKey
MINIO_SECRET_KEY=替换为SecretKey
MINIO_BUCKET=zhiyue
MINIO_PUBLIC_BASE=http://公网IP/oss/buckets
```

创建桶（在 backend 目录执行，使用上面的密钥）：

```bash
node -e "const{Client}=require('minio');const c=new Client({endPoint:'127.0.0.1',port:9000,useSSL:false,accessKey:'AccessKey',secretKey:'SecretKey'});c.bucketExists('zhiyue').then(e=>e?console.log('exists'):c.makeBucket('zhiyue').then(()=>console.log('created')))"
```

## 5. 管理后台

```bash
cd /opt/zhiyue/frontend/admin
pnpm install
pnpm build
sudo mkdir -p /var/www/zhiyue-admin
sudo rm -rf /var/www/zhiyue-admin/*
sudo cp -r dist/* /var/www/zhiyue-admin/
```

## 6. Nginx（无域名方案）

```bash
sudo cp deploy/nginx-nodefault.conf /etc/nginx/sites-available/zhiyue
sudo ln -sf /etc/nginx/sites-available/zhiyue /etc/nginx/sites-enabled/zhiyue
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

配置要点：

- `/` → Vue 静态包，`try_files ... /index.html`（刷新子路由不 404）
- `/api/` → `127.0.0.1:3000`（同域，无跨域）
- `/oss/` → `127.0.0.1:8888`（SeaweedFS 文件读取）
- `/healthz`、`/readyz` → 后端

## 7. 数据库备份

```bash
sudo tee /usr/local/bin/zhiyue-backup.sh >/dev/null <<'SH'
#!/bin/bash
set -e
mkdir -p /var/backups/zhiyue
mysqldump -u zhiyue -p'替换为强密码' --no-tablespaces --single-transaction zhiyue \
  | gzip > "/var/backups/zhiyue/zhiyue-$(date +%F).sql.gz"
find /var/backups/zhiyue -name '*.sql.gz' -mtime +7 -delete
SH
sudo chmod +x /usr/local/bin/zhiyue-backup.sh
echo '0 3 * * * root /usr/local/bin/zhiyue-backup.sh' | sudo tee /etc/cron.d/zhiyue-backup
```

## 8. 环境变量清单（模板，密钥均为占位符）

| 变量 | 说明 |
| --- | --- |
| `PORT` | 后端端口，默认 3000 |
| `NODE_ENV` | `production` |
| `JWT_SECRET` | JWT 签名密钥（随机 32 位以上） |
| `JWT_EXPIRES_IN` | 如 `2h` |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | 数据库账号 |
| `ENABLE_JOBS` | `true`（启用超时释放任务） |
| `ALLOW_DEV_LOGIN` | `true` 仅演示环境允许 `dev:` 登录 |
| `WX_APPID` / `WX_SECRET` | 小程序登录，可留空 |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | AI 找位，可留空则规则降级 |
| `MINIO_ENDPOINT` / `MINIO_PORT` | 对象存储地址 |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | 对象存储密钥 |
| `MINIO_BUCKET` | 桶名，默认 `zhiyue` |
| `MINIO_PUBLIC_BASE` | 公网访问前缀，如 `http://公网IP/oss/buckets` |

## 9. 上线检查

```bash
curl -s http://公网IP/healthz
curl -s http://公网IP/readyz
sudo pm2 status
sudo ls -lh /var/backups/zhiyue
```

- [ ] 管理后台能打开并登录
- [ ] `/api` 请求同域、无跨域报错
- [ ] 上传图片返回 URL，且公网可打开
- [ ] 数据库 3 场地 / 5 时段规则 / 10 条预约
- [ ] 每日备份文件存在

> 截图证据见 `deploy/screenshots/`，汇总记录见 [上线记录单.md](上线记录单.md)。
