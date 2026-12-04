<#
.SYNOPSIS
  构建 Picto 的可分发版本：把 app/dist 内嵌进单个 exe。

.DESCRIPTION
  1) 调用前端构建产出 app/dist
  2) 复制到 launcher/web 供 go:embed 打包（不提交仓库）
  3) go vet + gofmt 检查 + 编译为无控制台窗口的 release/Picto.exe
  4) 生成使用说明、停止脚本与压缩包

.PARAMETER SkipAppBuild
  跳过前端构建，直接复用上一次的 app/dist。
#>
[CmdletBinding()]
param(
    [switch]$SkipAppBuild
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$appDir = Join-Path $root 'app'
$webDir = Join-Path $PSScriptRoot 'web'
$releaseDir = Join-Path $root 'release'
$exePath = Join-Path $releaseDir 'Picto.exe'

if (-not $SkipAppBuild) {
    Write-Host '[1/5] 构建前端…'
    Push-Location $appDir
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw '前端构建失败，见上方日志' }
    }
    finally { Pop-Location }
}
else {
    Write-Host '[1/5] 跳过前端构建'
}

Write-Host '[2/5] 复制产物到 launcher/web…'
if (Test-Path -LiteralPath $webDir) {
    [System.IO.Directory]::Delete($webDir, $true)
}
[System.IO.Directory]::CreateDirectory($webDir) | Out-Null
Copy-Item -Path (Join-Path $appDir 'dist\*') -Destination $webDir -Recurse -Force

Write-Host '[3/5] 静态检查…'
Push-Location $PSScriptRoot
try {
    $unformatted = gofmt -l .
    if ($unformatted) { throw "以下文件未按 gofmt 格式化：`n$unformatted" }
    go vet ./...
    if ($LASTEXITCODE -ne 0) { throw 'go vet 未通过' }

    Write-Host '[4/5] 编译 exe…'
    [System.IO.Directory]::CreateDirectory($releaseDir) | Out-Null
    $env:CGO_ENABLED = '0'
    go build -trimpath -buildvcs=false -ldflags '-s -w -H=windowsgui' -o $exePath .
    if ($LASTEXITCODE -ne 0) { throw 'go build 失败' }
}
finally { Pop-Location }

Write-Host '[5/5] 生成说明与压缩包…'
$readme = @'
Picto · 雅思词汇记忆工具（离线版）
==================================

怎么开始
  1. 把 Picto.exe 放到任意文件夹（建议不要放在只读目录或 Program Files）。
  2. 双击 Picto.exe，浏览器会自动打开 http://127.0.0.1:17866/
  3. 第一次打开是空数据，可直接开始学习。

常见问题
  · 必须用固定地址 http://127.0.0.1:17866/ 访问。
    学习记录存在浏览器里，跟着这个地址走；换成 localhost、其他端口或直接
    双击 html 文件都会看到一份"空数据"。
  · 想退出：双击"退出Picto.bat"，或在任务管理器里结束 Picto.exe。
    直接关掉浏览器标签页不会退出程序（它在后台待命，占用十几 MB 内存）。
  · 数据只在你自己电脑的浏览器里，不上传任何服务器。
    换电脑 / 重装系统前，请到「设置 → 数据备份」导出 JSON，或用「绑定文件夹」
    让程序定时把备份写到你指定的目录。
  · 推荐用 Chrome 或 Edge（文件夹自动备份依赖 Chromium 的文件访问能力）。
  · 双击第二次只会把已打开的页面调到前台，不会开出两个实例。
'@
$readmePath = Join-Path $releaseDir '使用说明.txt'
Set-Content -LiteralPath $readmePath -Value $readme -Encoding utf8NoBOM

$stopPath = Join-Path $releaseDir '退出Picto.bat'
Set-Content -LiteralPath $stopPath -Value "@echo off`r`n`"%~dp0Picto.exe`" -stop`r`n" -Encoding ascii

$zipPath = Join-Path $releaseDir 'Picto-离线版.zip'
if (Test-Path -LiteralPath $zipPath) { [System.IO.File]::Delete($zipPath) }
Compress-Archive -LiteralPath $exePath, $readmePath, $stopPath -DestinationPath $zipPath

$size = [Math]::Round((Get-Item -LiteralPath $exePath).Length / 1MB, 2)
Write-Host "完成：$exePath ($size MB)"
Write-Host "分发包：$zipPath"
