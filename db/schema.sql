-- =============================================================
-- 「智约」校园共享空间预约平台 · 数据库结构 v0.1
-- MySQL 8.0+ / InnoDB / utf8mb4
--
-- 时间语义：表中所有 DATETIME 均为 Asia/Shanghai 本地时间，
--           连接建立后统一执行 SET time_zone = '+08:00'。
-- 区间语义：一律左闭右开 [start_at, end_at)，最小粒度 30 分钟；
--           相邻两段不在端点处重叠，但需间隔 20 分钟（C-06）。
-- 并发语义：30 分钟时隙占位独立成表 booking_slots，
--           靠 (resource_id, slot_start) 唯一索引保证 C-07。
-- =============================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

CREATE DATABASE IF NOT EXISTS zhiyue
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE zhiyue;

-- -------------------------------------------------------------
-- 1. users 用户（学生 / 场地管理员 / 学院管理员）
-- -------------------------------------------------------------
CREATE TABLE users (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  openid          VARCHAR(64)     NULL COMMENT '微信 openid，仅服务端使用，接口一律不返回',
  student_no      VARCHAR(32)     NULL COMMENT '学号，一人一号',
  name            VARCHAR(64)     NOT NULL COMMENT '姓名',
  nickname        VARCHAR(64)     NULL,
  avatar_url      VARCHAR(255)    NULL,
  phone           VARCHAR(20)     NULL COMMENT '手机号，接口按角色脱敏',
  password_hash   VARCHAR(100)    NULL COMMENT 'bcrypt 哈希；学生账号为空，走微信登录',
  role            ENUM('STUDENT','MANAGER','COLLEGE_ADMIN') NOT NULL DEFAULT 'STUDENT',
  status          ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  credit_score    INT             NOT NULL DEFAULT 100 COMMENT '信用分，初始 100，爽约 -10',
  last_login_at   DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_openid (openid),
  UNIQUE KEY uk_users_student_no (student_no),
  KEY idx_users_role_status (role, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户';

-- -------------------------------------------------------------
-- 2. resources 场地
-- -------------------------------------------------------------
CREATE TABLE resources (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code            VARCHAR(32)     NOT NULL COMMENT '场地编号，如 A-201',
  name            VARCHAR(64)     NOT NULL,
  building        VARCHAR(32)     NOT NULL,
  venue_type      ENUM('SEMINAR','STUDY','COURT','PIANO','OTHER') NOT NULL DEFAULT 'OTHER',
  capacity        SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  equipment       JSON            NULL COMMENT '设备列表，如 ["投影","白板","电源"]',
  images          JSON            NULL COMMENT '对象存储 key 列表，读取时换签名 URL',
  description     VARCHAR(255)    NULL,
  open_hour       TIME            NOT NULL DEFAULT '07:00:00',
  close_hour      TIME            NOT NULL DEFAULT '22:00:00',
  status          ENUM('ACTIVE','MAINTENANCE','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_resources_code (code),
  KEY idx_resources_building_type (building, venue_type, status),
  CONSTRAINT chk_resources_hours CHECK (close_hour > open_hour)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='场地';

-- -------------------------------------------------------------
-- 3. resource_managers 场地管理员与场地绑定（M-01 范围来源）
-- -------------------------------------------------------------
CREATE TABLE resource_managers (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id     BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rm_resource_user (resource_id, user_id),
  KEY idx_rm_user (user_id),
  CONSTRAINT fk_rm_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE CASCADE,
  CONSTRAINT fk_rm_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='场地管理员—场地绑定';

-- -------------------------------------------------------------
-- 4. resource_open_templates 周模板开放时段
-- -------------------------------------------------------------
CREATE TABLE resource_open_templates (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id     BIGINT UNSIGNED NOT NULL,
  weekday         TINYINT UNSIGNED NOT NULL COMMENT '1=周一 … 7=周日',
  start_time      TIME            NOT NULL,
  end_time        TIME            NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rot_resource_weekday_start (resource_id, weekday, start_time),
  CONSTRAINT fk_rot_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE CASCADE,
  CONSTRAINT chk_rot_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_rot_times CHECK (end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='周模板开放时段';

-- -------------------------------------------------------------
-- 5. maintenance_windows 维护窗口（C-10）
-- -------------------------------------------------------------
CREATE TABLE maintenance_windows (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id     BIGINT UNSIGNED NOT NULL,
  start_at        DATETIME        NOT NULL,
  end_at          DATETIME        NOT NULL,
  reason          VARCHAR(255)    NOT NULL DEFAULT '场地维护',
  created_by      BIGINT UNSIGNED NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mw_resource_range (resource_id, start_at, end_at),
  CONSTRAINT fk_mw_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE CASCADE,
  CONSTRAINT fk_mw_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_mw_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='维护窗口';

-- -------------------------------------------------------------
-- 6. bookings 预约单
-- -------------------------------------------------------------
CREATE TABLE bookings (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_no      VARCHAR(20)     NOT NULL COMMENT '对外预约号，如 ZY2026120614300001',
  user_id         BIGINT UNSIGNED NOT NULL,
  resource_id     BIGINT UNSIGNED NOT NULL,
  start_at        DATETIME        NOT NULL,
  end_at          DATETIME        NOT NULL,
  headcount       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  remark          VARCHAR(100)    NULL,
  status          ENUM('PENDING','CHECKED_IN','COMPLETED','CANCELLED','NO_SHOW')
                    NOT NULL DEFAULT 'PENDING',
  source          ENUM('SELF','ADMIN_APPROVAL','COMPENSATION') NOT NULL DEFAULT 'SELF',
  approval_id     BIGINT UNSIGNED NULL COMMENT '来自审批的特殊预约',
  cancel_reason   ENUM('TEMPORARY','LOCATION_CHANGED','OTHER') NULL,
  cancelled_at    DATETIME        NULL,
  checked_in_at   DATETIME        NULL,
  finished_at     DATETIME        NULL,
  no_show_at      DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_bookings_no (booking_no),
  KEY idx_bookings_user (user_id, created_at),
  KEY idx_bookings_resource_start (resource_id, start_at, status),
  KEY idx_bookings_status_start (status, start_at),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE RESTRICT,
  CONSTRAINT chk_bookings_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='预约单';

-- -------------------------------------------------------------
-- 7. booking_slots 时隙占位（并发唯一性的唯一来源，C-07）
--    一笔预约占用 (end_at - start_at) / 30 分钟 行
-- -------------------------------------------------------------
CREATE TABLE booking_slots (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id     BIGINT UNSIGNED NOT NULL,
  slot_start      DATETIME        NOT NULL COMMENT '时隙起点，30 分钟对齐',
  booking_id      BIGINT UNSIGNED NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_slots_resource_start (resource_id, slot_start),
  KEY idx_slots_booking (booking_id),
  CONSTRAINT fk_slots_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE CASCADE,
  CONSTRAINT fk_slots_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='时隙占位';

-- -------------------------------------------------------------
-- 8. checkins 签到记录
-- -------------------------------------------------------------
CREATE TABLE checkins (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id      BIGINT UNSIGNED NOT NULL,
  method          ENUM('QR','ADMIN') NOT NULL,
  operator_id     BIGINT UNSIGNED NULL COMMENT '补录时记录管理员，扫码签到时为学生本人',
  remark          VARCHAR(100)    NULL COMMENT '管理员补录必须填写原因',
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_checkins_booking (booking_id),
  KEY idx_checkins_operator (operator_id),
  CONSTRAINT fk_checkins_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE CASCADE,
  CONSTRAINT fk_checkins_operator FOREIGN KEY (operator_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='签到记录';

-- -------------------------------------------------------------
-- 9. appeals 申诉（一条预约限一次，S-05）
-- -------------------------------------------------------------
CREATE TABLE appeals (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id      BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NOT NULL,
  content         VARCHAR(200)    NOT NULL,
  images          JSON            NULL COMMENT '最多 3 张，对象存储 key 列表',
  status          ENUM('PENDING_REVIEW','ACCEPTED','REJECTED') NOT NULL DEFAULT 'PENDING_REVIEW',
  reviewer_id     BIGINT UNSIGNED NULL,
  review_note     VARCHAR(200)    NULL,
  reviewed_at     DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_appeals_booking (booking_id),
  KEY idx_appeals_status (status, created_at),
  KEY idx_appeals_user (user_id),
  CONSTRAINT fk_appeals_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE CASCADE,
  CONSTRAINT fk_appeals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_appeals_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='申诉';

-- -------------------------------------------------------------
-- 10. credit_records 信用分明细（只追加）
-- -------------------------------------------------------------
CREATE TABLE credit_records (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  booking_id      BIGINT UNSIGNED NULL,
  delta           INT             NOT NULL COMMENT '正数为加分/回滚，负数为扣分',
  balance_after   INT             NOT NULL,
  reason          ENUM('NO_SHOW','APPEAL_ROLLBACK','ADMIN_ADJUST') NOT NULL,
  remark          VARCHAR(200)    NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_credit_user_time (user_id, created_at),
  CONSTRAINT fk_credit_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_credit_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='信用分明细';

-- -------------------------------------------------------------
-- 11. suspensions 停权记录（C-09）
-- -------------------------------------------------------------
CREATE TABLE suspensions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  booking_id      BIGINT UNSIGNED NULL COMMENT '触发停权的那次爽约',
  start_at        DATETIME        NOT NULL,
  end_at          DATETIME        NOT NULL,
  status          ENUM('ACTIVE','LIFTED','EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  lifted_at       DATETIME        NULL,
  remark          VARCHAR(200)    NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_susp_user_end (user_id, end_at, status),
  CONSTRAINT fk_susp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_susp_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE SET NULL,
  CONSTRAINT chk_susp_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='停权记录';

-- -------------------------------------------------------------
-- 12. approval_requests 特殊预约审批（M-02）
-- -------------------------------------------------------------
CREATE TABLE approval_requests (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  applicant_id    BIGINT UNSIGNED NOT NULL,
  resource_id     BIGINT UNSIGNED NULL COMMENT '跨场地借用时为空',
  start_at        DATETIME        NOT NULL,
  end_at          DATETIME        NOT NULL,
  request_type    ENUM('OVER_LONG','CROSS_VENUE','COMPENSATION') NOT NULL,
  reason          VARCHAR(200)    NOT NULL,
  status          ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  reviewer_id     BIGINT UNSIGNED NULL,
  review_note     VARCHAR(200)    NULL,
  reviewed_at     DATETIME        NULL,
  booking_id      BIGINT UNSIGNED NULL COMMENT '通过后生成的预约单',
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_approval_status (status, created_at),
  KEY idx_approval_applicant (applicant_id),
  CONSTRAINT fk_approval_applicant FOREIGN KEY (applicant_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_approval_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_approval_resource FOREIGN KEY (resource_id) REFERENCES resources (id) ON DELETE SET NULL,
  CONSTRAINT fk_approval_booking FOREIGN KEY (booking_id) REFERENCES bookings (id) ON DELETE SET NULL,
  -- 注：MySQL 8 不允许在同时被外键引用的列上建 CHECK，
  -- 因此"不得自审"（reviewer_id <> applicant_id）由服务层校验，见接口契约 M-02。
  CONSTRAINT chk_approval_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='特殊预约审批';

-- -------------------------------------------------------------
-- 13. operation_logs 操作日志（只追加，保留 180 天）
-- -------------------------------------------------------------
CREATE TABLE operation_logs (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id        BIGINT UNSIGNED NULL COMMENT 'system 任务时为空',
  actor_role      VARCHAR(16)     NOT NULL DEFAULT 'SYSTEM',
  actor_name      VARCHAR(64)     NULL COMMENT '快照，避免用户改名后追溯不到',
  action_type     VARCHAR(64)     NOT NULL COMMENT '如 PROFILE_VIEW_PHONE / ROLE_GRANT / RULE_UPDATE',
  target_type     VARCHAR(32)     NOT NULL COMMENT 'USER / BOOKING / RESOURCE / RULE / EXPORT',
  target_id       VARCHAR(64)     NULL,
  before_json     JSON            NULL,
  after_json      JSON            NULL,
  ip              VARCHAR(45)     NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_logs_time (created_at),
  KEY idx_logs_actor (actor_id, created_at),
  KEY idx_logs_action (action_type, created_at),
  CONSTRAINT fk_logs_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作日志（只追加）';

-- -------------------------------------------------------------
-- 14. rule_configs 六项业务规则参数（学院管理员可改，写日志）
-- -------------------------------------------------------------
CREATE TABLE rule_configs (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rule_key        VARCHAR(32)     NOT NULL,
  rule_value      VARCHAR(64)     NOT NULL,
  updated_by      BIGINT UNSIGNED NULL,
  effective_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rules_key (rule_key),
  CONSTRAINT fk_rules_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='业务规则参数';

-- -------------------------------------------------------------
-- 15. notifications 站内通知 / 订阅消息
-- -------------------------------------------------------------
CREATE TABLE notifications (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  notify_type     ENUM('BOOKING_OK','CHECKIN_REMIND','NO_SHOW','SUSPENDED','APPEAL_RESULT','VENUE_CLOSED') NOT NULL,
  title           VARCHAR(64)     NOT NULL,
  content         VARCHAR(255)    NULL,
  payload         JSON            NULL,
  read_at         DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notify_user_time (user_id, created_at),
  CONSTRAINT fk_notify_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='通知';

-- -------------------------------------------------------------
-- 16. ai_find_sessions AI 找位会话（学生可查看与删除）
-- -------------------------------------------------------------
CREATE TABLE ai_find_sessions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  raw_query       VARCHAR(200)    NOT NULL,
  parsed          JSON            NULL COMMENT '解析出的四个槽位：日期/楼栋/时段/人数',
  source          VARCHAR(8)      NOT NULL DEFAULT 'rule' COMMENT 'llm=大模型解析，rule=规则兜底',
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at      DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_ai_user_time (user_id, created_at),
  CONSTRAINT fk_ai_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI 找位会话';

-- -------------------------------------------------------------
-- 17. export_jobs 报表导出（24 小时失效，下载写日志）
-- -------------------------------------------------------------
CREATE TABLE export_jobs (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         BIGINT UNSIGNED NOT NULL,
  export_type     ENUM('NO_SHOW','UTILIZATION','LOG') NOT NULL,
  file_key        VARCHAR(255)    NOT NULL COMMENT '对象存储 key，签名 URL 下发',
  row_count       INT UNSIGNED    NOT NULL DEFAULT 0,
  expires_at      DATETIME        NOT NULL,
  downloaded_at   DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_export_user (user_id, created_at),
  CONSTRAINT fk_export_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='报表导出任务';

-- -------------------------------------------------------------
-- 18. 规则参数种子（与需求说明书表 1-1 一致）
-- -------------------------------------------------------------
INSERT INTO rule_configs (rule_key, rule_value) VALUES
  ('MIN_SLOT_MINUTES',   '30'),
  ('MAX_DURATION_MINUTES','240'),
  ('GAP_MINUTES',        '20'),
  ('BOOKING_WINDOW_DAYS','14'),
  ('NO_SHOW_MINUTES',    '15'),
  ('SUSPEND_THRESHOLD',  '3'),
  ('SUSPEND_DAYS',       '7'),
  ('CREDIT_INIT',        '100'),
  ('CREDIT_NO_SHOW',     '-10'),
  ('LOG_RETENTION_DAYS', '180')
ON DUPLICATE KEY UPDATE rule_value = VALUES(rule_value);
