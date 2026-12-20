-- MySQL dump 10.13  Distrib 8.4.13, for Linux (x86_64)
--
-- Host: localhost    Database: zhiyue
-- ------------------------------------------------------
-- Server version	8.4.13-0ubuntu0.26.04.2

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `ai_find_sessions`
--

DROP TABLE IF EXISTS `ai_find_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_find_sessions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `raw_query` varchar(200) NOT NULL,
  `parsed` json DEFAULT NULL COMMENT '解析出的四个槽位：日期/楼栋/时段/人数',
  `source` varchar(8) NOT NULL DEFAULT 'rule' COMMENT 'llm=大模型解析，rule=规则兜底',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ai_user_time` (`user_id`,`created_at`),
  CONSTRAINT `fk_ai_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='AI 找位会话';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ai_find_sessions`
--

LOCK TABLES `ai_find_sessions` WRITE;
/*!40000 ALTER TABLE `ai_find_sessions` DISABLE KEYS */;
INSERT INTO `ai_find_sessions` VALUES (1,1,'明天下午三点两个人用两小时找个研讨室','{\"end\": \"17:00\", \"date\": \"2026-12-08\", \"start\": \"15:00\", \"building\": null, \"headcount\": 2, \"venue_type\": \"SEMINAR\"}','llm','2026-12-07 10:31:37',NULL),(2,1,'明天下午三点两人研讨室','{\"end\": null, \"date\": \"2026-12-08\", \"start\": \"15:00\", \"building\": null, \"headcount\": 2, \"venue_type\": \"SEMINAR\"}','llm','2026-12-07 10:51:52',NULL),(3,1,'明天下午三点两人研讨室','{\"end\": null, \"date\": \"2026-12-08\", \"start\": \"15:00\", \"building\": null, \"headcount\": 2, \"venue_type\": \"SEMINAR\"}','llm','2026-12-07 10:52:02',NULL);
/*!40000 ALTER TABLE `ai_find_sessions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `appeals`
--

DROP TABLE IF EXISTS `appeals`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `appeals` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `booking_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `content` varchar(200) NOT NULL,
  `images` json DEFAULT NULL COMMENT '最多 3 张，对象存储 key 列表',
  `status` enum('PENDING_REVIEW','ACCEPTED','REJECTED') NOT NULL DEFAULT 'PENDING_REVIEW',
  `reviewer_id` bigint unsigned DEFAULT NULL,
  `review_note` varchar(200) DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_appeals_booking` (`booking_id`),
  KEY `idx_appeals_status` (`status`,`created_at`),
  KEY `idx_appeals_user` (`user_id`),
  KEY `fk_appeals_reviewer` (`reviewer_id`),
  CONSTRAINT `fk_appeals_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_appeals_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_appeals_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='申诉';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `appeals`
--

LOCK TABLES `appeals` WRITE;
/*!40000 ALTER TABLE `appeals` DISABLE KEYS */;
/*!40000 ALTER TABLE `appeals` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `approval_requests`
--

DROP TABLE IF EXISTS `approval_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `approval_requests` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `applicant_id` bigint unsigned NOT NULL,
  `resource_id` bigint unsigned DEFAULT NULL COMMENT '跨场地借用时为空',
  `start_at` datetime NOT NULL,
  `end_at` datetime NOT NULL,
  `request_type` enum('OVER_LONG','CROSS_VENUE','COMPENSATION') NOT NULL,
  `reason` varchar(200) NOT NULL,
  `status` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  `reviewer_id` bigint unsigned DEFAULT NULL,
  `review_note` varchar(200) DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `booking_id` bigint unsigned DEFAULT NULL COMMENT '通过后生成的预约单',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_approval_status` (`status`,`created_at`),
  KEY `idx_approval_applicant` (`applicant_id`),
  KEY `fk_approval_reviewer` (`reviewer_id`),
  KEY `fk_approval_resource` (`resource_id`),
  KEY `fk_approval_booking` (`booking_id`),
  CONSTRAINT `fk_approval_applicant` FOREIGN KEY (`applicant_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_approval_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_approval_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_approval_reviewer` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_approval_range` CHECK ((`end_at` > `start_at`))
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='特殊预约审批';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `approval_requests`
--

LOCK TABLES `approval_requests` WRITE;
/*!40000 ALTER TABLE `approval_requests` DISABLE KEYS */;
INSERT INTO `approval_requests` VALUES (1,1,1,'2026-12-09 18:00:00','2026-12-09 22:00:00','OVER_LONG','课程设计小组集中评审','PENDING',NULL,NULL,NULL,NULL,'2026-12-07 10:51:56'),(2,1,1,'2026-12-09 18:00:00','2026-12-09 22:00:00','OVER_LONG','课程设计小组集中评审','PENDING',NULL,NULL,NULL,NULL,'2026-12-07 10:52:05');
/*!40000 ALTER TABLE `approval_requests` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `booking_slots`
--

DROP TABLE IF EXISTS `booking_slots`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `booking_slots` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `resource_id` bigint unsigned NOT NULL,
  `slot_start` datetime NOT NULL COMMENT '时隙起点，30 分钟对齐',
  `booking_id` bigint unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_slots_resource_start` (`resource_id`,`slot_start`),
  KEY `idx_slots_booking` (`booking_id`),
  CONSTRAINT `fk_slots_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_slots_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='时隙占位';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `booking_slots`
--

LOCK TABLES `booking_slots` WRITE;
/*!40000 ALTER TABLE `booking_slots` DISABLE KEYS */;
/*!40000 ALTER TABLE `booking_slots` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `bookings`
--

DROP TABLE IF EXISTS `bookings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bookings` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `booking_no` varchar(20) NOT NULL COMMENT '对外预约号，如 ZY2026120614300001',
  `user_id` bigint unsigned NOT NULL,
  `resource_id` bigint unsigned NOT NULL,
  `start_at` datetime NOT NULL,
  `end_at` datetime NOT NULL,
  `headcount` smallint unsigned NOT NULL DEFAULT '1',
  `remark` varchar(100) DEFAULT NULL,
  `status` enum('PENDING','CHECKED_IN','COMPLETED','CANCELLED','NO_SHOW') NOT NULL DEFAULT 'PENDING',
  `source` enum('SELF','ADMIN_APPROVAL','COMPENSATION') NOT NULL DEFAULT 'SELF',
  `approval_id` bigint unsigned DEFAULT NULL COMMENT '来自审批的特殊预约',
  `cancel_reason` enum('TEMPORARY','LOCATION_CHANGED','OTHER') DEFAULT NULL,
  `cancelled_at` datetime DEFAULT NULL,
  `checked_in_at` datetime DEFAULT NULL,
  `finished_at` datetime DEFAULT NULL,
  `no_show_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bookings_no` (`booking_no`),
  KEY `idx_bookings_user` (`user_id`,`created_at`),
  KEY `idx_bookings_resource_start` (`resource_id`,`start_at`,`status`),
  KEY `idx_bookings_status_start` (`status`,`start_at`),
  CONSTRAINT `fk_bookings_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_bookings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_bookings_range` CHECK ((`end_at` > `start_at`))
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='预约单';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `bookings`
--

LOCK TABLES `bookings` WRITE;
/*!40000 ALTER TABLE `bookings` DISABLE KEYS */;
INSERT INTO `bookings` VALUES (12,'ZYDEMO0001',1,1,'2026-12-04 09:00:00','2026-12-04 10:00:00',3,NULL,'COMPLETED','SELF',NULL,NULL,NULL,'2026-12-04 09:00:00','2026-12-04 10:00:00',NULL,'2026-12-04 14:43:28','2026-12-13 14:43:28'),(13,'ZYDEMO0002',2,1,'2026-12-05 14:00:00','2026-12-05 16:00:00',2,NULL,'COMPLETED','SELF',NULL,NULL,NULL,'2026-12-05 14:00:00','2026-12-05 16:00:00',NULL,'2026-12-05 14:43:28','2026-12-13 14:43:28'),(14,'ZYDEMO0003',1,2,'2026-12-06 18:00:00','2026-12-06 19:00:00',6,NULL,'NO_SHOW','SELF',NULL,NULL,NULL,NULL,NULL,'2026-12-06 18:15:00','2026-12-06 14:43:28','2026-12-13 14:43:28'),(15,'ZYDEMO0004',2,2,'2026-12-07 10:00:00','2026-12-07 12:00:00',8,NULL,'COMPLETED','SELF',NULL,NULL,NULL,'2026-12-07 10:00:00','2026-12-07 12:00:00',NULL,'2026-12-07 14:43:28','2026-12-13 14:43:28'),(16,'ZYDEMO0005',1,1,'2026-12-08 15:00:00','2026-12-08 17:00:00',4,NULL,'CANCELLED','SELF',NULL,NULL,'2026-12-08 12:00:00',NULL,NULL,NULL,'2026-12-08 14:43:28','2026-12-13 14:43:28'),(17,'ZYDEMO0006',2,1,'2026-12-09 09:00:00','2026-12-09 10:00:00',2,NULL,'COMPLETED','SELF',NULL,NULL,NULL,'2026-12-09 09:00:00','2026-12-09 10:00:00',NULL,'2026-12-09 14:43:28','2026-12-13 14:43:28'),(18,'ZYDEMO0007',1,2,'2026-12-10 16:00:00','2026-12-10 17:00:00',5,NULL,'NO_SHOW','SELF',NULL,NULL,NULL,NULL,NULL,'2026-12-10 16:15:00','2026-12-10 14:43:28','2026-12-13 14:43:28'),(19,'ZYDEMO0008',2,1,'2026-12-11 13:00:00','2026-12-11 15:00:00',3,NULL,'COMPLETED','SELF',NULL,NULL,NULL,'2026-12-11 13:00:00','2026-12-11 15:00:00',NULL,'2026-12-11 14:43:28','2026-12-13 14:43:28'),(20,'ZYDEMO0009',1,1,'2026-12-13 20:00:00','2026-12-13 21:00:00',2,NULL,'NO_SHOW','SELF',NULL,NULL,NULL,NULL,NULL,'2026-12-13 20:15:01','2026-12-13 14:43:28','2026-12-13 20:15:00'),(21,'ZYDEMO0010',2,2,'2026-12-14 10:00:00','2026-12-14 11:00:00',4,NULL,'NO_SHOW','SELF',NULL,NULL,NULL,NULL,NULL,'2026-12-14 10:15:01','2026-12-13 14:43:28','2026-12-14 10:15:00');
/*!40000 ALTER TABLE `bookings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `checkins`
--

DROP TABLE IF EXISTS `checkins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `checkins` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `booking_id` bigint unsigned NOT NULL,
  `method` enum('QR','ADMIN') NOT NULL,
  `operator_id` bigint unsigned DEFAULT NULL COMMENT '补录时记录管理员，扫码签到时为学生本人',
  `remark` varchar(100) DEFAULT NULL COMMENT '管理员补录必须填写原因',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_checkins_booking` (`booking_id`),
  KEY `idx_checkins_operator` (`operator_id`),
  CONSTRAINT `fk_checkins_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_checkins_operator` FOREIGN KEY (`operator_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='签到记录';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `checkins`
--

LOCK TABLES `checkins` WRITE;
/*!40000 ALTER TABLE `checkins` DISABLE KEYS */;
/*!40000 ALTER TABLE `checkins` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `credit_records`
--

DROP TABLE IF EXISTS `credit_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `credit_records` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `booking_id` bigint unsigned DEFAULT NULL,
  `delta` int NOT NULL COMMENT '正数为加分/回滚，负数为扣分',
  `balance_after` int NOT NULL,
  `reason` enum('NO_SHOW','APPEAL_ROLLBACK','ADMIN_ADJUST') NOT NULL,
  `remark` varchar(200) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_credit_user_time` (`user_id`,`created_at`),
  KEY `fk_credit_booking` (`booking_id`),
  CONSTRAINT `fk_credit_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_credit_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='信用分明细';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `credit_records`
--

LOCK TABLES `credit_records` WRITE;
/*!40000 ALTER TABLE `credit_records` DISABLE KEYS */;
INSERT INTO `credit_records` VALUES (1,1,NULL,-10,90,'NO_SHOW','超时未签到自动扣分','2026-12-07 20:15:00'),(2,2,NULL,-10,90,'NO_SHOW','超时未签到自动扣分','2026-12-08 10:15:00'),(3,1,NULL,-10,80,'NO_SHOW','超时未签到自动扣分','2026-12-08 15:15:00'),(4,1,20,-10,70,'NO_SHOW','超时未签到自动扣分','2026-12-13 20:15:00'),(5,2,21,-10,80,'NO_SHOW','超时未签到自动扣分','2026-12-14 10:15:00');
/*!40000 ALTER TABLE `credit_records` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `export_jobs`
--

DROP TABLE IF EXISTS `export_jobs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `export_jobs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `export_type` enum('NO_SHOW','UTILIZATION','LOG') NOT NULL,
  `file_key` varchar(255) NOT NULL COMMENT '对象存储 key，签名 URL 下发',
  `row_count` int unsigned NOT NULL DEFAULT '0',
  `expires_at` datetime NOT NULL,
  `downloaded_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_export_user` (`user_id`,`created_at`),
  CONSTRAINT `fk_export_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='报表导出任务';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `export_jobs`
--

LOCK TABLES `export_jobs` WRITE;
/*!40000 ALTER TABLE `export_jobs` DISABLE KEYS */;
INSERT INTO `export_jobs` VALUES (1,4,'NO_SHOW','no_show-1797145564941.csv',2,'2026-12-14 15:06:05',NULL,'2026-12-13 15:06:04');
/*!40000 ALTER TABLE `export_jobs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `maintenance_windows`
--

DROP TABLE IF EXISTS `maintenance_windows`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `maintenance_windows` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `resource_id` bigint unsigned NOT NULL,
  `start_at` datetime NOT NULL,
  `end_at` datetime NOT NULL,
  `reason` varchar(255) NOT NULL DEFAULT '场地维护',
  `created_by` bigint unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mw_resource_range` (`resource_id`,`start_at`,`end_at`),
  KEY `fk_mw_creator` (`created_by`),
  CONSTRAINT `fk_mw_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_mw_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_mw_range` CHECK ((`end_at` > `start_at`))
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='维护窗口';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `maintenance_windows`
--

LOCK TABLES `maintenance_windows` WRITE;
/*!40000 ALTER TABLE `maintenance_windows` DISABLE KEYS */;
INSERT INTO `maintenance_windows` VALUES (1,1,'2026-12-07 12:00:00','2026-12-07 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(2,1,'2026-12-08 12:00:00','2026-12-08 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(3,1,'2026-12-09 12:00:00','2026-12-09 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(4,1,'2026-12-10 12:00:00','2026-12-10 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(5,1,'2026-12-11 12:00:00','2026-12-11 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(6,1,'2026-12-12 12:00:00','2026-12-12 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(7,1,'2026-12-13 12:00:00','2026-12-13 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(8,1,'2026-12-14 12:00:00','2026-12-14 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(9,1,'2026-12-15 12:00:00','2026-12-15 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(10,1,'2026-12-16 12:00:00','2026-12-16 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(11,1,'2026-12-17 12:00:00','2026-12-17 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(12,1,'2026-12-18 12:00:00','2026-12-18 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(13,1,'2026-12-19 12:00:00','2026-12-19 13:00:00','午间消杀',4,'2026-12-07 10:28:23'),(14,1,'2026-12-20 12:00:00','2026-12-20 13:00:00','午间消杀',4,'2026-12-07 10:28:23');
/*!40000 ALTER TABLE `maintenance_windows` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `notify_type` enum('BOOKING_OK','CHECKIN_REMIND','NO_SHOW','SUSPENDED','APPEAL_RESULT','VENUE_CLOSED') NOT NULL,
  `title` varchar(64) NOT NULL,
  `content` varchar(255) DEFAULT NULL,
  `payload` json DEFAULT NULL,
  `read_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notify_user_time` (`user_id`,`created_at`),
  CONSTRAINT `fk_notify_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='通知';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notifications`
--

LOCK TABLES `notifications` WRITE;
/*!40000 ALTER TABLE `notifications` DISABLE KEYS */;
INSERT INTO `notifications` VALUES (1,1,'BOOKING_OK','预约成功','研讨室 A（12-08T15:00）','{\"booking_id\": 11}',NULL,'2026-12-07 10:51:52'),(2,1,'SUSPENDED','预约功能已暂停','90 天内爽约 3 次，暂停 7 天',NULL,NULL,'2026-12-07 20:15:00'),(3,1,'NO_SHOW','预约已因未签到释放','预约 ZYDEMO0009 超时未签到，信用分 -10',NULL,NULL,'2026-12-07 20:15:00'),(4,2,'NO_SHOW','预约已因未签到释放','预约 ZYDEMO0010 超时未签到，信用分 -10',NULL,NULL,'2026-12-08 10:15:00'),(5,1,'NO_SHOW','预约已因未签到释放','预约 ZY2026120710511336 超时未签到，信用分 -10',NULL,NULL,'2026-12-08 15:15:00'),(6,1,'NO_SHOW','预约已因未签到释放','预约 ZYDEMO0009 超时未签到，信用分 -10',NULL,NULL,'2026-12-13 20:15:00'),(7,2,'NO_SHOW','预约已因未签到释放','预约 ZYDEMO0010 超时未签到，信用分 -10',NULL,NULL,'2026-12-14 10:15:00');
/*!40000 ALTER TABLE `notifications` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `operation_logs`
--

DROP TABLE IF EXISTS `operation_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `operation_logs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `actor_id` bigint unsigned DEFAULT NULL COMMENT 'system 任务时为空',
  `actor_role` varchar(16) NOT NULL DEFAULT 'SYSTEM',
  `actor_name` varchar(64) DEFAULT NULL COMMENT '快照，避免用户改名后追溯不到',
  `action_type` varchar(64) NOT NULL COMMENT '如 PROFILE_VIEW_PHONE / ROLE_GRANT / RULE_UPDATE',
  `target_type` varchar(32) NOT NULL COMMENT 'USER / BOOKING / RESOURCE / RULE / EXPORT',
  `target_id` varchar(64) DEFAULT NULL,
  `before_json` json DEFAULT NULL,
  `after_json` json DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_logs_time` (`created_at`),
  KEY `idx_logs_actor` (`actor_id`,`created_at`),
  KEY `idx_logs_action` (`action_type`,`created_at`),
  CONSTRAINT `fk_logs_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='操作日志（只追加）';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `operation_logs`
--

LOCK TABLES `operation_logs` WRITE;
/*!40000 ALTER TABLE `operation_logs` DISABLE KEYS */;
INSERT INTO `operation_logs` VALUES (1,NULL,'SYSTEM',NULL,'BOOKING_NO_SHOW','BOOKING','9','{\"status\": \"PENDING\"}','{\"status\": \"NO_SHOW\", \"credit_score\": 90}',NULL,'2026-12-07 20:15:00'),(2,NULL,'SYSTEM',NULL,'BOOKING_NO_SHOW','BOOKING','10','{\"status\": \"PENDING\"}','{\"status\": \"NO_SHOW\", \"credit_score\": 90}',NULL,'2026-12-08 10:15:00'),(3,NULL,'SYSTEM',NULL,'BOOKING_NO_SHOW','BOOKING','11','{\"status\": \"PENDING\"}','{\"status\": \"NO_SHOW\", \"credit_score\": 80}',NULL,'2026-12-08 15:15:00'),(4,NULL,'SYSTEM',NULL,'BOOKING_NO_SHOW','BOOKING','20','{\"status\": \"PENDING\"}','{\"status\": \"NO_SHOW\", \"credit_score\": 70}',NULL,'2026-12-13 20:15:00'),(5,NULL,'SYSTEM',NULL,'BOOKING_NO_SHOW','BOOKING','21','{\"status\": \"PENDING\"}','{\"status\": \"NO_SHOW\", \"credit_score\": 80}',NULL,'2026-12-14 10:15:00');
/*!40000 ALTER TABLE `operation_logs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `resource_managers`
--

DROP TABLE IF EXISTS `resource_managers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `resource_managers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `resource_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_rm_resource_user` (`resource_id`,`user_id`),
  KEY `idx_rm_user` (`user_id`),
  CONSTRAINT `fk_rm_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场地管理员—场地绑定';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `resource_managers`
--

LOCK TABLES `resource_managers` WRITE;
/*!40000 ALTER TABLE `resource_managers` DISABLE KEYS */;
INSERT INTO `resource_managers` VALUES (1,1,3,'2026-12-07 10:28:23');
/*!40000 ALTER TABLE `resource_managers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `resource_open_templates`
--

DROP TABLE IF EXISTS `resource_open_templates`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `resource_open_templates` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `resource_id` bigint unsigned NOT NULL,
  `weekday` tinyint unsigned NOT NULL COMMENT '1=周一 … 7=周日',
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_rot_resource_weekday_start` (`resource_id`,`weekday`,`start_time`),
  CONSTRAINT `fk_rot_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_rot_times` CHECK ((`end_time` > `start_time`)),
  CONSTRAINT `chk_rot_weekday` CHECK ((`weekday` between 1 and 7))
) ENGINE=InnoDB AUTO_INCREMENT=25 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='周模板开放时段';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `resource_open_templates`
--

LOCK TABLES `resource_open_templates` WRITE;
/*!40000 ALTER TABLE `resource_open_templates` DISABLE KEYS */;
INSERT INTO `resource_open_templates` VALUES (20,1,1,'08:00:00','12:00:00','2026-12-13 14:43:28'),(21,1,1,'13:00:00','18:00:00','2026-12-13 14:43:28'),(22,1,1,'19:00:00','22:00:00','2026-12-13 14:43:28'),(23,1,6,'09:00:00','12:00:00','2026-12-13 14:43:28'),(24,1,7,'14:00:00','18:00:00','2026-12-13 14:43:28');
/*!40000 ALTER TABLE `resource_open_templates` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `resources`
--

DROP TABLE IF EXISTS `resources`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `resources` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(32) NOT NULL COMMENT '场地编号，如 A-201',
  `name` varchar(64) NOT NULL,
  `building` varchar(32) NOT NULL,
  `venue_type` enum('SEMINAR','STUDY','COURT','PIANO','OTHER') NOT NULL DEFAULT 'OTHER',
  `capacity` smallint unsigned NOT NULL DEFAULT '1',
  `equipment` json DEFAULT NULL COMMENT '设备列表，如 ["投影","白板","电源"]',
  `images` json DEFAULT NULL COMMENT '对象存储 key 列表，读取时换签名 URL',
  `description` varchar(255) DEFAULT NULL,
  `open_hour` time NOT NULL DEFAULT '07:00:00',
  `close_hour` time NOT NULL DEFAULT '22:00:00',
  `status` enum('ACTIVE','MAINTENANCE','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_resources_code` (`code`),
  KEY `idx_resources_building_type` (`building`,`venue_type`,`status`),
  CONSTRAINT `chk_resources_hours` CHECK ((`close_hour` > `open_hour`))
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='场地';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `resources`
--

LOCK TABLES `resources` WRITE;
/*!40000 ALTER TABLE `resources` DISABLE KEYS */;
INSERT INTO `resources` VALUES (1,'A-201','研讨室 A','教学楼 A','SEMINAR',6,'[\"投影\", \"白板\", \"电源\"]',NULL,NULL,'08:00:00','22:00:00','ACTIVE','2026-12-07 10:28:23','2026-12-07 10:28:23'),(2,'B-101','球场 B','体育馆','COURT',20,'[\"照明\"]',NULL,NULL,'08:00:00','22:00:00','ACTIVE','2026-12-07 10:28:23','2026-12-07 10:28:23'),(3,'C-301','琴房 C','艺术楼','PIANO',1,'[\"钢琴\", \"隔音\"]',NULL,NULL,'09:00:00','21:00:00','ACTIVE','2026-12-13 14:43:28','2026-12-13 14:43:28');
/*!40000 ALTER TABLE `resources` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `rule_configs`
--

DROP TABLE IF EXISTS `rule_configs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `rule_configs` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `rule_key` varchar(32) NOT NULL,
  `rule_value` varchar(64) NOT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `effective_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_rules_key` (`rule_key`),
  KEY `fk_rules_user` (`updated_by`),
  CONSTRAINT `fk_rules_user` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='业务规则参数';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `rule_configs`
--

LOCK TABLES `rule_configs` WRITE;
/*!40000 ALTER TABLE `rule_configs` DISABLE KEYS */;
INSERT INTO `rule_configs` VALUES (1,'MIN_SLOT_MINUTES','30',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(2,'MAX_DURATION_MINUTES','240',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(3,'GAP_MINUTES','20',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(4,'BOOKING_WINDOW_DAYS','14',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(5,'NO_SHOW_MINUTES','15',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(6,'SUSPEND_THRESHOLD','3',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(7,'SUSPEND_DAYS','7',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(8,'CREDIT_INIT','100',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(9,'CREDIT_NO_SHOW','-10',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23'),(10,'LOG_RETENTION_DAYS','180',NULL,'2026-12-07 10:28:23','2026-12-07 10:28:23');
/*!40000 ALTER TABLE `rule_configs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `suspensions`
--

DROP TABLE IF EXISTS `suspensions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `suspensions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `booking_id` bigint unsigned DEFAULT NULL COMMENT '触发停权的那次爽约',
  `start_at` datetime NOT NULL,
  `end_at` datetime NOT NULL,
  `status` enum('ACTIVE','LIFTED','EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  `lifted_at` datetime DEFAULT NULL,
  `remark` varchar(200) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_susp_user_end` (`user_id`,`end_at`,`status`),
  KEY `fk_susp_booking` (`booking_id`),
  CONSTRAINT `fk_susp_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_susp_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_susp_range` CHECK ((`end_at` > `start_at`))
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='停权记录';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `suspensions`
--

LOCK TABLES `suspensions` WRITE;
/*!40000 ALTER TABLE `suspensions` DISABLE KEYS */;
INSERT INTO `suspensions` VALUES (1,1,NULL,'2026-12-07 20:15:00','2026-12-14 20:15:00','ACTIVE',NULL,'90 天内第 3 次爽约','2026-12-07 20:15:00');
/*!40000 ALTER TABLE `suspensions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `openid` varchar(64) DEFAULT NULL COMMENT '微信 openid，仅服务端使用，接口一律不返回',
  `student_no` varchar(32) DEFAULT NULL COMMENT '学号，一人一号',
  `name` varchar(64) NOT NULL COMMENT '姓名',
  `nickname` varchar(64) DEFAULT NULL,
  `avatar_url` varchar(255) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL COMMENT '手机号，接口按角色脱敏',
  `password_hash` varchar(100) DEFAULT NULL COMMENT 'bcrypt 哈希；学生账号为空，走微信登录',
  `role` enum('STUDENT','MANAGER','COLLEGE_ADMIN') NOT NULL DEFAULT 'STUDENT',
  `status` enum('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  `credit_score` int NOT NULL DEFAULT '100' COMMENT '信用分，初始 100，爽约 -10',
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_openid` (`openid`),
  UNIQUE KEY `uk_users_student_no` (`student_no`),
  KEY `idx_users_role_status` (`role`,`status`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'openid-student-01','S0001','学生甲','甲同学',NULL,'13800001111','$2b$10$YBLeTjxSB0uO0ap0VG8Gx.bMaoKJrVfmnMZd7ORNI4TXP7NCFzSQ.','STUDENT','ACTIVE',70,'2026-12-13 15:06:04','2026-12-07 10:28:23','2026-12-13 20:15:00'),(2,'openid-student-02','S0002','学生乙','乙同学',NULL,'13800002222',NULL,'STUDENT','ACTIVE',80,NULL,'2026-12-07 10:28:23','2026-12-14 10:15:00'),(3,NULL,'M0001','场地管理员甲','管理员甲',NULL,'13900001111','$2b$10$YBLeTjxSB0uO0ap0VG8Gx.bMaoKJrVfmnMZd7ORNI4TXP7NCFzSQ.','MANAGER','ACTIVE',100,'2026-12-13 15:06:04','2026-12-07 10:28:23','2026-12-13 15:06:04'),(4,NULL,'C0001','学院管理员甲','学院管理员',NULL,'13900002222','$2b$10$YBLeTjxSB0uO0ap0VG8Gx.bMaoKJrVfmnMZd7ORNI4TXP7NCFzSQ.','COLLEGE_ADMIN','ACTIVE',100,'2026-12-13 15:06:03','2026-12-07 10:28:23','2026-12-13 15:06:03');
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping routines for database 'zhiyue'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-20 12:00:52
