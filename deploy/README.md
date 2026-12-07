# 部署说明

目标拓扑：一台云服务器（2C2G 起），Nginx 终止 HTTPS 并托管管理后台静态包，Node 进程常驻，MySQL 本机。

```
用户 ──HTTPS──▶ Nginx ──/api──▶ Node (3000) ──▶ MySQL 8
                    └──静态──▶ Vue 管理后台 dist
```

## 0. 前置

- 服务器：Linux（Ubuntu 22.04 为例），已解析域名到服务器 IP
- 域名必须 **已备案**，并申请 HTTPS 证书（小程序只认 https + 备案域名）
- 小程序后台把域名加入「request 合法域名」

## 1. 安装依赖

```bash
sudo apt update && sudo apt install -y nginx mysql-server certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm i -g pm2
```

## 1.5 一键部署（推荐）

```bash
# 服务器上（Ubuntu 22.04+）：
sudo apt-get install -y nodejs npm        # 若源里 Node >= 20
git clone <仓库地址> /opt/zhiyue
cd /opt/zhiyue
sudo bash deploy/install-ubuntu.sh
```

脚本会完成：装 Nginx/MySQL → 建库建账号 → 导入 schema/seed/seed-demo → 后端 PM2 常驻 → 管理后台打包 → Nginx 反代（无域名方案，IP 直接访问）。

## 2. 部署后端

```bash
sudo mkdir -p /opt/zhiyue && cd /opt/zhiyue
# 上传或 clone 仓库后：
cd backend
cp ../deploy/.env.production.example .env
# 编辑 .env：数据库密码、JWT_SECRET、WX_APPID/WX_SECRET、LLM_API_KEY
pnpm install --prod
pm2 start ../deploy/ecosystem.config.js
pm2 save && pm2 startup
```

## 3. 初始化数据库

```bash
sudo mysql -e "CREATE DATABASE zhiyue DEFAULT CHARACTER SET utf8mb4;"
sudo mysql -e "CREATE USER 'zhiyue'@'127.0.0.1' IDENTIFIED BY '你的密码';"
sudo mysql -e "GRANT ALL ON zhiyue.* TO 'zhiyue'@'127.0.0.1';"
mysql -u zhiyue -p zhiyue < db/schema.sql
# 仅首次演示需要种子数据：
mysql -u zhiyue -p zhiyue < db/seed.sql
```

> 生产环境务必修改种子账号密码，或删除种子账号后新建管理员。

## 4. 构建并托管管理后台

```bash
cd frontend/admin
pnpm install
pnpm build                     # 产物在 dist/
sudo mkdir -p /var/www/zhiyue-admin
sudo cp -r dist/* /var/www/zhiyue-admin/
```

## 5. 配置 Nginx 与 HTTPS

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/zhiyue
# 把 example.com 改成你的域名
sudo ln -s /etc/nginx/sites-available/zhiyue /etc/nginx/sites-enabled/
sudo certbot --nginx -d 你的域名        # 自动签发并写入证书路径
sudo nginx -t && sudo systemctl reload nginx
```

验证：浏览器打开 `https://你的域名`，能进管理后台登录页；`curl https://你的域名/healthz` 返回 ok。

## 6. 小程序

1. `frontend/miniprogram/utils/api.js` 的 `BASE` 改为 `https://你的域名/api/v1`
2. 微信开发者工具 → 上传体验版 → 后台提交审核
3. 小程序后台配置 request 合法域名

## 7. 对象存储（可选）

当前图片走服务器本地目录 `backend/var/uploads`（`POST /api/v1/files/upload`）。数据量大时替换 `src/modules/files/routes.js` 为 OSS/COS SDK，接口保持不变。

## 8. 验收前检查

```bash
pm2 status
curl -s https://你的域名/healthz
curl -s https://你的域名/readyz
mysqladmin -u zhiyue -p status
```

- [ ] 网页后台可登录
- [ ] 手机 4G/5G 扫码可进小程序
- [ ] 预约 → 签到 → 统计链路通
- [ ] `ENABLE_JOBS=true`，超时释放任务在跑（`pm2 logs zhiyue-api` 可见）
- [ ] 数据库每日备份（crontab: `mysqldump`）
