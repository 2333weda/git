# 后端工程（backend）

Node.js 20+ / Express 4 / mysql2。按 [概要设计](../docs/design/概要设计.md) 的模块划分搭建，接口契约见 [docs/api/接口契约.md](../docs/api/接口契约.md)。

## 快速开始

```bash
cd backend
cp .env.example .env          # 填 DB 连接信息
pnpm install                  # 或 npm install
pnpm dev                      # http://localhost:3000
pnpm test                     # 规则引擎 + 接口冒烟测试
```

验证：

```bash
curl http://localhost:3000/healthz   # {"data":{"status":"ok",...}}
curl http://localhost:3000/readyz    # 数据库可用时 200，否则 503
```

## 目录结构

```
backend/
├─ src/
│  ├─ server.js            启动入口、优雅退出
│  ├─ app.js               中间件装配与路由挂载
│  ├─ config/              环境变量、错误码表、规则参数默认值
│  ├─ middlewares/         request-id / auth / scope / validate / error
│  ├─ lib/                 logger、jwt、时间工具、AppError
│  ├─ rules/               C-01~C-10 校验器（纯函数，可单测）
│  ├─ db/pool.js           mysql2 连接池（懒加载，未配库也能启动）
│  ├─ modules/             auth、user、health（booking 等后续补）
│  └─ jobs/                定时任务骨架（超时释放）
└─ test/                   node:test 用例
```

## 已实现

| 能力 | 说明 |
| --- | --- |
| 健康检查 | `GET /healthz`、`GET /readyz`（含数据库连通性） |
| 统一错误结构 | `{ error: { code, message, details }, request_id }`，错误码与接口契约 1.3 节一致 |
| 请求追踪 | 每个响应带 `X-Request-Id` |
| 认证 | JWT 签发与校验中间件；`POST /api/v1/auth/dev/token` 仅开发环境可用 |
| 数据范围 | 按角色注入 `SELF` / `RESOURCE` / `COLLEGE` |
| 规则引擎 | C-01、C-02、C-03、C-04、C-05、C-06、C-09、C-10 已实现，C-07 由数据库唯一索引兜底，C-08 在定时任务中 |
| 预约模块 | 下单（校验链 + 事务写 `bookings` + `booking_slots`）、我的预约、详情、取消、提前结束 |
| 超时释放任务 | `src/jobs/release-no-show.js`：置 `NO_SHOW`、释放时隙、扣分、爽约计数达阈值写停权、记日志与通知，幂等 |
| 数据库接入 | `mysql2` 连接池 + 事务封装，已在 MySQL 8.0.28 上跑通建表、种子与集成用例 |
| 签到模块 | 扫码签到（窗口 + 场地 60 秒轮换二维码）、管理员补录（必须填原因）、范围校验 |
| 信用与申诉 | 信用分与扣分明细、申诉提交/审核；通过后回滚爽约、返还信用分、解除停权 |
| 空档查询 | 三态时隙（FREE / FULL / MAINTENANCE）、场地列表与详情 |
| 管理端接口 | 补录签到、签到码轮换、申诉列表与审核 |
| 特殊预约审批 | 发起申请（超时长/跨场地/补偿）、审批通过后生成 `ADMIN_APPROVAL` 预约、不得自审、范围校验 |
| 统计与导出 | 爽约名单（姓名/手机号脱敏）、利用率（分母剔除维护窗口）、CSV 导出（24 小时失效） |
| 操作日志 | 多条件筛选、只读、按角色注入数据范围 |
| AI 找位 | LLM 抽槽位（OpenAI 兼容接口）→ 缺信息追问 → SQL 查可用 → 3 个候选各带理由；无密钥/超时/解析失败自动降级规则解析 |

## 待实现

- 微信登录与学号绑定（`auth`）、管理端密码登录
- 小程序与管理后台前端
- AI 模型接入（当前为规则解析，接口已预留）

## 约定

1. 校验顺序固定：登录态与角色 → C-09 → C-01 → C-03 → C-02 → C-04 → C-10 → C-05 → C-06 → C-07。
2. 数据范围由中间件注入，路由层不得自行拼接 `user_id` / `resource_id` 条件。
3. 新增错误码先改 `src/config/errors.js` 与接口契约 1.3 节，再写代码。
4. 提交前跑 `pnpm test`。
