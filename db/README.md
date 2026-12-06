# 数据库（db）

MySQL 8，建表脚本与验收数据。结构变更走功能分支，并在 MR 里注明「是否动表结构」。

## 文件

| 文件 | 说明 |
| --- | --- |
| [schema.sql](schema.sql) | 全部建表语句 + 规则参数种子（17 张表） |
| [seed.sql](seed.sql) | 验收固定数据：场地 A / 场地 B / 维护窗口 / 测试账号 |
| `migration/` | 增量变更（结构定稿后启用），按日期编号 `V20261206__xxx.sql` |

设计说明见 [../docs/design/数据库设计.md](../docs/design/数据库设计.md)。

## 关键设计

- **时隙占位防并发**：预约占用的 30 分钟时隙独立存 `booking_slots`，`UNIQUE (resource_id, slot_start)` 让并发第二笔直接冲突，保证 50 并发只有 1 条成功（C-07）。
- **状态机**：`PENDING → CHECKED_IN → COMPLETED`，异常分支 `NO_SHOW` / `CANCELLED`；状态流转只追加不改写。
- **操作日志**：只追加、无删除接口，保留 180 天；记录操作人、时间、对象、改前改后、来源 IP。
- **时间语义**：所有 `DATETIME` 存 Asia/Shanghai 本地时间，连接固定 `SET time_zone = '+08:00'`；业务判定用左闭右开区间 `[start_at, end_at)`。

## 验收固定数据

| 数据 | 用途 |
| --- | --- |
| 场地 A（08:00—22:00） | 边界用例主场地 |
| 场地 A 每日 12:00—13:00 维护窗口 | C-10、TC-05、TC-13 |
| 场地 B（仅管理员甲绑定） | 越权用例 TC-19 |
| 学生甲 / 学生乙 | 横向越权 TC-16 |

## 初始化

```bash
mysql -u root -p < db/schema.sql   # 建库建表 + 规则参数
mysql -u root -p < db/seed.sql     # 仅开发/验收环境
```

## 状态

✅ v0.1 已完成，与接口契约 v0.1 对齐；编码阶段若有调整，走 `db/migration/` 增量脚本。
