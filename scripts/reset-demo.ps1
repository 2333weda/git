$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot -Parent

# 确保 MySQL 已启动
& (Join-Path $PSScriptRoot 'start-mysql.ps1')

$mysql = Join-Path $root '.mysql\mysql-8.0.28-winx64\bin\mysql.exe'
$seed = Join-Path $root 'db\seed-demo.sql'

# 1) 只保留演示预约，并把规则参数恢复为默认值
$prepare = @"
DELETE FROM booking_slots WHERE booking_id NOT IN (SELECT id FROM bookings WHERE booking_no LIKE 'ZYDEMO%');
DELETE FROM checkins WHERE booking_id NOT IN (SELECT id FROM bookings WHERE booking_no LIKE 'ZYDEMO%');
DELETE FROM bookings WHERE booking_no NOT LIKE 'ZYDEMO%';
UPDATE rule_configs SET rule_value='30' WHERE rule_key='MIN_SLOT_MINUTES';
UPDATE rule_configs SET rule_value='240' WHERE rule_key='MAX_DURATION_MINUTES';
UPDATE rule_configs SET rule_value='20' WHERE rule_key='GAP_MINUTES';
UPDATE rule_configs SET rule_value='14' WHERE rule_key='BOOKING_WINDOW_DAYS';
UPDATE rule_configs SET rule_value='15' WHERE rule_key='NO_SHOW_MINUTES';
UPDATE rule_configs SET rule_value='3' WHERE rule_key='SUSPEND_THRESHOLD';
UPDATE rule_configs SET rule_value='7' WHERE rule_key='SUSPEND_DAYS';
UPDATE rule_configs SET rule_value='100' WHERE rule_key='CREDIT_INIT';
UPDATE rule_configs SET rule_value='-10' WHERE rule_key='CREDIT_NO_SHOW';
UPDATE rule_configs SET rule_value='180' WHERE rule_key='LOG_RETENTION_DAYS';
UPDATE users SET credit_score=100 WHERE student_no IN ('S0001','S0002');
"@
& $mysql -h 127.0.0.1 -P 3307 -u root zhiyue -e $prepare

# 2) 导入演示数据（3 场地 / 5 时段规则 / 10 条预约）
$seedWin = $seed
cmd /c "`"$mysql`" --default-character-set=utf8mb4 -h 127.0.0.1 -P 3307 -u root zhiyue < `"$seedWin`""

# 3) 核对
$counts = & $mysql -h 127.0.0.1 -P 3307 -u root zhiyue -N -e "SELECT '场地', COUNT(*) FROM resources UNION ALL SELECT '时段规则', COUNT(*) FROM resource_open_templates UNION ALL SELECT '演示预约', COUNT(*) FROM bookings WHERE booking_no LIKE 'ZYDEMO%';"
Write-Host "演示数据已重置：" -ForegroundColor Green
$counts | ForEach-Object { Write-Host "  $_" }
Write-Host "规则参数已恢复默认（30/240/20/14/15/3/7）。" -ForegroundColor Green
Start-Sleep -Seconds 2
