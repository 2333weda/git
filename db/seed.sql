-- =============================================================
-- 「智约」验收固定数据（db/seed.sql）
-- 对应需求说明书 5.2「数据固定」：场地 A、场地 B、场地 A 的维护窗口
-- 仅用于开发与验收，禁止在生产环境执行。
-- =============================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';
USE zhiyue;

-- 账号（ID 固定，便于测试用例引用；姓名用占位写法，不含真实个人信息）
-- 管理员初始密码统一为 zhiyue123（bcrypt 哈希），学生走微信登录无密码
INSERT INTO users (id, openid, student_no, name, nickname, phone, password_hash, role, credit_score) VALUES
  (1, 'openid-student-01', 'S0001', '学生甲', '甲同学', '13800001111', NULL, 'STUDENT', 100),
  (2, 'openid-student-02', 'S0002', '学生乙', '乙同学', '13800002222', NULL, 'STUDENT', 100),
  (3, NULL,                'M0001', '场地管理员甲', '管理员甲', '13900001111', '$2b$10$YBLeTjxSB0uO0ap0VG8Gx.bMaoKJrVfmnMZd7ORNI4TXP7NCFzSQ.', 'MANAGER', 100),
  (4, NULL,                'C0001', '学院管理员甲', '学院管理员', '13900002222', '$2b$10$YBLeTjxSB0uO0ap0VG8Gx.bMaoKJrVfmnMZd7ORNI4TXP7NCFzSQ.', 'COLLEGE_ADMIN', 100)
ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash);

-- 场地 A：08:00—22:00，边界用例主场
INSERT INTO resources (id, code, name, building, venue_type, capacity, equipment, open_hour, close_hour) VALUES
  (1, 'A-201', '研讨室 A', '教学楼 A', 'SEMINAR', 6, JSON_ARRAY('投影','白板','电源'), '08:00:00', '22:00:00'),
  (2, 'B-101', '球场 B', '体育馆', 'COURT', 20, JSON_ARRAY('照明'), '08:00:00', '22:00:00')
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- 周模板：周一至周日 08:00—22:00 全天开放
INSERT INTO resource_open_templates (resource_id, weekday, start_time, end_time) VALUES
  (1,1,'08:00:00','22:00:00'), (1,2,'08:00:00','22:00:00'), (1,3,'08:00:00','22:00:00'),
  (1,4,'08:00:00','22:00:00'), (1,5,'08:00:00','22:00:00'), (1,6,'08:00:00','22:00:00'),
  (1,7,'08:00:00','22:00:00'),
  (2,1,'08:00:00','22:00:00'), (2,2,'08:00:00','22:00:00'), (2,3,'08:00:00','22:00:00'),
  (2,4,'08:00:00','22:00:00'), (2,5,'08:00:00','22:00:00'), (2,6,'08:00:00','22:00:00'),
  (2,7,'08:00:00','22:00:00')
ON DUPLICATE KEY UPDATE end_time = VALUES(end_time);

-- 场地 A 的维护窗口：每天 12:00—13:00（C-10 / TC-05 / TC-13）
DELETE FROM maintenance_windows WHERE resource_id = 1 AND reason = '午间消杀';
INSERT INTO maintenance_windows (resource_id, start_at, end_at, reason, created_by)
SELECT 1, CONCAT(d, ' 12:00:00'), CONCAT(d, ' 13:00:00'), '午间消杀', 4
FROM (
  SELECT DATE_FORMAT(CURDATE() + INTERVAL n DAY, '%Y-%m-%d') AS d
  FROM (SELECT 0 n UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
        UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9
        UNION SELECT 10 UNION SELECT 11 UNION SELECT 12 UNION SELECT 13) t
) days;

-- 场地管理员甲只绑定场地 A（TC-19：请求场地 B 应 403）
INSERT INTO resource_managers (resource_id, user_id) VALUES (1, 3)
ON DUPLICATE KEY UPDATE user_id = VALUES(user_id);
