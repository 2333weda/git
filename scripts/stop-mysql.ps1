# 停止项目自带的便携版 MySQL
$root = Split-Path $PSScriptRoot -Parent
$mysqladmin = Join-Path $root '.mysql\mysql-8.0.28-winx64\bin\mysqladmin.exe'

if (-not (Test-Path $mysqladmin)) {
    Write-Host "找不到 mysqladmin：$mysqladmin" -ForegroundColor Red
    Read-Host "按回车退出"
    exit 1
}

try {
    & $mysqladmin -h 127.0.0.1 -P 3307 -u root shutdown
    Write-Host "MySQL 已停止。" -ForegroundColor Green
} catch {
    Write-Host "停止失败（可能本来就没在运行）：$($_.Exception.Message)" -ForegroundColor Yellow
}
Start-Sleep -Seconds 2
