# 管理端（frontend/admin）

Vue 3 + Vite + Element Plus，对应需求说明书 4.2 节 M-01 ~ M-06。

## 启动

```bash
cd frontend/admin
pnpm install        # 首次；若提示 ignored build scripts，执行 pnpm approve-builds 选 esbuild
pnpm dev            # http://localhost:5173
```

开发服务器已配置代理：`/api` → `http://127.0.0.1:3000`，需先启动后端。

## 测试账号

| 账号 | 密码 | 角色 | 能看到的范围 |
| --- | --- | --- | --- |
| `M0001` | `zhiyue123` | 场地管理员 | 仅绑定场地（种子数据绑定「研讨室 A」） |
| `C0001` | `zhiyue123` | 学院管理员 | 全院 |

## 页面与模块

| 路由 | 模块 | 主要能力 |
| --- | --- | --- |
| `/venues` | M-01 场地与时段 | 场地列表、新建场地、开关场地、维护窗口增删、签到码轮换 |
| `/approvals` | M-02 预约审批 | 待审列表、通过/驳回（不得自审） |
| `/users` | M-03 用户与角色 | 搜索、改角色、停用、查看手机号（写审计）、解除停权 |
| `/failures` | M-04 爽约名单 | 时间范围筛选、姓名/手机号脱敏、导出 CSV |
| `/utilization` | M-05 利用率统计 | 按日/场地统计、进度条展示、导出 CSV |
| `/logs` | M-06 操作日志 | 按动作筛选、分页、只读 |

## 实现说明

- 登录态存 `localStorage`（`zy_token` / `zy_user`），401 自动跳回登录页
- 所有请求经 `src/api.js` 统一封装，错误按后端 `error.code` 提示
- 数据范围由后端注入：场地管理员只能看到绑定场地，前端不做权限假设
- 构建产物 `dist/` 已在 `.gitignore` 中排除
