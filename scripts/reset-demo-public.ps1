$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot -Parent
$plink = Join-Path $root '.tools\putty\plink.exe'
$passFile = Join-Path $root '.tools\server-password'

if (-not (Test-Path $plink) -or -not (Test-Path $passFile)) {
    Write-Host "找不到公网重置工具或密码文件（.tools），跳过公网重置。" -ForegroundColor Yellow
    exit 1
}

$pw = (Get-Content -LiteralPath $passFile -Raw -Encoding UTF8).Trim()
$hostKey = 'SHA256:Q+SnJl9nGW8eCT4KZHEVOq0qYs9kQBAhIm1gjvVZC/g'

Write-Host "正在重置公网演示数据（约 10 秒）..." -ForegroundColor Cyan
& $plink -batch -ssh -hostkey $hostKey -pw $pw ubuntu@193.112.210.172 "sudo bash /home/ubuntu/reset-public-demo.sh"
if ($LASTEXITCODE -ne 0) {
    throw "公网演示数据重置失败，请检查电脑网络后重试"
}
Write-Host "公网演示数据已重置：3 场地 / 5 规则 / 10 预约，学生甲停权到 12-27，明天 8:00 待签到，0 条申诉。" -ForegroundColor Green
