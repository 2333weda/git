$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

function Test-Port {
    param([int]$Port)
    $client = New-Object System.Net.Sockets.TcpClient
    $ok = $false
    try {
        $ar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        $ok = $ar.AsyncWaitHandle.WaitOne(300)
        if ($ok) { $client.EndConnect($ar) }
    } catch {
        $ok = $false
    } finally {
        $client.Dispose()
    }
    return $ok
}

Write-Host "=== 1/3 启动 MySQL ===" -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'start-mysql.ps1')

Write-Host "=== 2/3 启动后端 ===" -ForegroundColor Cyan
if (Test-Port 3000) {
    Write-Host "后端已在运行（3000）" -ForegroundColor Green
} else {
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $node -or -not (Test-Path $node)) {
        $node = 'C:\Users\lenovo\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
    }
    if (-not (Test-Path $node)) {
        Write-Host "找不到 node.exe，请手动执行：cd backend && pnpm dev" -ForegroundColor Red
    } else {
        Start-Process -FilePath $node -ArgumentList 'src/server.js' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Minimized
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-Port 3000) { break }
        }
        if (Test-Port 3000) {
            Write-Host "后端已启动：http://127.0.0.1:3000" -ForegroundColor Green
        } else {
            Write-Host "后端启动超时，请查看 backend 目录下的错误" -ForegroundColor Red
        }
    }
}

Write-Host "=== 3/3 启动管理后台 ===" -ForegroundColor Cyan
if (Test-Port 5173) {
    Write-Host "管理后台已在运行（5173）" -ForegroundColor Green
} else {
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $node -or -not (Test-Path $node)) {
        $node = 'C:\Users\lenovo\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
    }
    $vite = Join-Path $root 'frontend\admin\node_modules\vite\bin\vite.js'
    if ((Test-Path $node) -and (Test-Path $vite)) {
        Start-Process -FilePath $node -ArgumentList 'node_modules\vite\bin\vite.js', '--host', '127.0.0.1', '--port', '5173' -WorkingDirectory (Join-Path $root 'frontend\admin') -WindowStyle Minimized
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-Port 5173) { break }
        }
        if (Test-Port 5173) {
            Write-Host "管理后台已启动：http://localhost:5173" -ForegroundColor Green
        } else {
            Write-Host "管理后台启动超时，请在 frontend/admin 下执行 pnpm dev 查看原因" -ForegroundColor Yellow
        }
    } else {
        Write-Host "找不到 vite，请先在 frontend/admin 执行 pnpm install" -ForegroundColor Yellow
    }
}

Start-Process 'http://localhost:5173'
Write-Host ""
Write-Host "全部就绪。账号：M0001 / zhiyue123（场地管理员），C0001 / zhiyue123（学院管理员）" -ForegroundColor Green
Start-Sleep -Seconds 3
