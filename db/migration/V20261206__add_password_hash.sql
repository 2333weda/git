-- 2026-12-06 管理端登录：为 users 增加密码字段
-- 仅存储 bcrypt 哈希（成本因子 10），禁止存明文
ALTER TABLE users
  ADD COLUMN password_hash VARCHAR(100) NULL COMMENT 'bcrypt 哈希；学生账号为空，走微信登录' AFTER phone;
