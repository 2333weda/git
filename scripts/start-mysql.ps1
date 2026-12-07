$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$base = Join-Path $root '.mysql\mysql-8.0.28-winx64'
$data = Join-Path $root '.mysql\data'
$mysqld = Join-Path $base 'bin\mysqld.exe'
$logFile = Join-Path $root '.mysql\mysqld-console.log'
$tmpDir = Join-Path $root '.mysql\tmp'
if (-not (Test-Path $tmpDir)) { New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null }

if (-not (Test-Path $mysqld)) {
    Write-Host "找不到 MySQL：$mysqld" -ForegroundColor Red
    Write-Host "请确认 .mysql 目录没有被删除（它是本地测试实例，不入库）。" -ForegroundColor Yellow
    Read-Host "按回车退出"
    exit 1
}

$running = $false
$probe = New-Object System.Net.Sockets.TcpClient
try {
    $async = $probe.BeginConnect('127.0.0.1', 3307, $null, $null)
    $running = $async.AsyncWaitHandle.WaitOne(300)
    if ($running) { $probe.EndConnect($async) }
} catch {
    $running = $false
} finally {
    $probe.Dispose()
}

if ($running) {
    Write-Host "MySQL 已在运行（127.0.0.1:3307），无需重复启动。" -ForegroundColor Green
    Start-Sleep -Seconds 2
    exit 0
}

# 清理上次异常退出可能残留的进程（例如被强杀后数据目录仍被占用）
$stale = Get-Process mysqld -ErrorAction SilentlyContinue
if ($stale) {
    Write-Host "检测到残留的 mysqld 进程，正在结束..." -ForegroundColor Yellow
    $stale | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

Write-Host "正在启动 MySQL..." -ForegroundColor Cyan
Start-Process -FilePath $mysqld -ArgumentList @(
    "--basedir=$base",
    "--datadir=$data",
    "--port=3307",
    "--bind-address=127.0.0.1",
    "--mysqlx=0",
    "--tmpdir=$tmpDir",
    "--log-error=$logFile"
) -WindowStyle Hidden

for ($i = 1; $i -le 30; $i++) {
    Start-Sleep -Milliseconds 500
    $ok = $false
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $ar = $client.BeginConnect('127.0.0.1', 3307, $null, $null)
        $ok = $ar.AsyncWaitHandle.WaitOne(300)
        if ($ok) { $client.EndConnect($ar) }
    } catch {
        $ok = $false
    } finally {
        $client.Dispose()
    }
    if ($ok) {
        Write-Host "MySQL 已启动：127.0.0.1:3307（用户 root，空密码，库 zhiyue）" -ForegroundColor Green
        Start-Sleep -Seconds 2
        exit 0
    }
}

Write-Host "启动超时，最近日志：" -ForegroundColor Red
if (Test-Path $logFile) {
    Get-Content $logFile -Tail 20 | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkYellow }
} else {
    Write-Host "  （没有生成日志，可能是权限问题或端口被占用）" -ForegroundColor DarkYellow
}
Read-Host "按回车退出"
exit 1
