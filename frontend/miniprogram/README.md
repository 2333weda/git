# 学生端小程序（frontend/miniprogram）

微信小程序（原生），唯一学生入口，对应需求说明书 4.1 节 S-01 ~ S-06。

## 启动

1. 先启动后端：`cd backend && pnpm dev`（默认 `http://localhost:3000`）
2. 微信开发者工具 → 导入项目 → 目录选 `frontend/miniprogram`
3. AppID 填自己的或选「测试号」；`project.config.json` 中 `urlCheck` 已关闭，本地调试可直接连 `127.0.0.1`
4. 编译即可运行

## 登录

`utils/api.js` 的登录流程：

1. `wx.login()` 取 code → `POST /auth/login`
2. 后端未配置 `WX_APPID / WX_SECRET` 时返回 501，自动回退 `code = "dev:1"`（对应种子账号「学生甲」）
3. 拿到 token 存 `wx.setStorageSync('zy_token')`，之后请求自动带 `Authorization`

配好 AppID 后把后端 `.env` 里 `WX_APPID / WX_SECRET` 填上，就会走真实的 `jscode2session`。

**真机调试注意**：手机不能访问电脑的 `127.0.0.1`，需要把 `utils/api.js` 里的 `BASE` 改成电脑局域网 IP（如 `http://192.168.1.10:3000/api/v1`），并在开发者工具里勾选「不校验合法域名」。

## 页面

| 文件 | 页面 | 接口 |
| --- | --- | --- |
| `pages/availability` | S-01 空档查询 + AI 找位 | `GET /availability`、`POST /ai/find-slot` |
| `pages/booking` | S-02 预约下单 | `POST /bookings` |
| `pages/checkin` | S-03 扫码签到 | `POST /bookings/:id/checkin` |
| `pages/bookings` | S-04 我的预约 | `GET /bookings`、`POST /bookings/:id/cancel`、`POST /bookings/:id/finish` |
| `pages/appeal` | S-05 取消与申诉 | `POST /bookings/:id/appeals` |
| `pages/credit` | S-06 信用分 | `GET /me/credit`、`GET /me/credit/records` |

## 交互约定

- 空档三态：`FREE` 可约、`FULL` 已满、`MAINTENANCE` 维护，点击非可约时段会提示原因
- AI 找位：一句话描述 → 解析出日期/时段/人数/场地类型 → 直接给出可约时段，点击即可下单
- 签到：扫场地二维码或手输签到码；窗口为开始前 15 分钟至开始后 15 分钟
- 错误提示直接展示后端 `error.message`（如「与前后预约需间隔 20 分钟」），不做二次翻译
- 时间统一用 `utils/format.js` 格式化为「MM-DD HH:mm ~ HH:mm」，不直接展示 ISO 字符串
- 全局 `box-sizing: border-box`：输入框、卡片宽度不再因 padding 溢出

## 自动化验证

`backend/scripts/wx-e2e.js` 通过 `miniprogram-automator` 驱动真实开发者工具，依次打开 6 个页面、执行 AI 找位、截图到 `backend/var/screenshots/`。

前置条件：

1. 后端在 `127.0.0.1:3000` 运行
2. 开发者工具已打开本项目（`project.config.json` 中的 AppID 需为有权限的账号）
3. 已执行 `cli auto --project <项目路径> --auto-port 9420`

运行：

```bash
cd backend && node scripts/wx-e2e.js
```

## 已知限制（课程范围内）

- 申诉截图上传未接入（对象存储未配置），接口支持 `images` 字段，接入后补上传逻辑
- 首页未做下拉刷新与骨架屏
