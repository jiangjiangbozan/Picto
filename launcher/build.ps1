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

# 每次构建都带时间戳：即使同一提交重建，新 exe 也能识别出旧实例并提示重启。
# git 只用于让版本可读；没有 git 时退化为 dev-时间戳，不影响构建。
$version = 'dev-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
if (Get-Command git -ErrorAction SilentlyContinue) {
    $described = & git -C $root describe --tags --always --dirty 2>$null
    if ($LASTEXITCODE -eq 0 -and $described) {
        $version = (($described | Select-Object -First 1).Trim()) + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    }
}
Write-Host "构建版本：$version"

if (-not $SkipAppBuild) {
    Write-Host '[1/5] 构建前端…'
    # 不用 Push-Location/Pop-Location：mise 会为每次目录切换启动 mise.exe，
    # PATH 超过 8191 时这个进程可能直接失败（「内存资源不足」）。改用 npm --prefix 指定工作目录。
    # 另外把 npm 脚本 shell 换成 pwsh，避免 cmd.exe 丢弃超长 PATH 后找不到 node_modules/.bin。
    try {
        $env:npm_config_script_shell = (Get-Process -Id $PID).Path
        if ($env:PATH.Length -gt 8191) {
            Write-Host "  提示：PATH 有 $($env:PATH.Length) 字符，超过 cmd.exe 的 8191 上限，已改用 pwsh 执行 npm 脚本。"
        }
        npm --prefix $appDir run type-check
        if ($LASTEXITCODE -ne 0) { throw '类型检查失败，见上方日志' }
        npm --prefix $appDir run build-only
        if ($LASTEXITCODE -ne 0) { throw '前端构建失败，见上方日志' }
    }
    finally {
        Remove-Item Env:\npm_config_script_shell -ErrorAction SilentlyContinue
    }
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
# 同样不切换目录：go -C 指定模块根目录，gofmt 直接接收绝对路径。
$goFiles = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.go' -File -Recurse | ForEach-Object FullName)
$unformatted = @()
if ($goFiles.Count -gt 0) {
    $unformatted = @(gofmt -l @goFiles)
}
if ($unformatted.Count -gt 0) { throw "以下文件未按 gofmt 格式化：`n$($unformatted -join "`n")" }
go -C $PSScriptRoot vet ./...
if ($LASTEXITCODE -ne 0) { throw 'go vet 未通过' }

Write-Host '[4/5] 编译 exe…'
[System.IO.Directory]::CreateDirectory($releaseDir) | Out-Null
$stageDir = Join-Path $releaseDir '.stage'
if (Test-Path -LiteralPath $stageDir) {
    [System.IO.Directory]::Delete($stageDir, $true)
}
[System.IO.Directory]::CreateDirectory($stageDir) | Out-Null
$stageExe = Join-Path $stageDir 'Picto.exe'
$env:CGO_ENABLED = '0'
$ldflags = "-s -w -H=windowsgui -X main.buildVersion=$version"
go -C $PSScriptRoot build -trimpath -buildvcs=false -ldflags $ldflags -o $stageExe .
if ($LASTEXITCODE -ne 0) { throw 'go build 失败' }

Write-Host '[5/5] 生成说明与压缩包…'
$readme = @'
Picto · 雅思词汇记忆工具（离线版）
==================================

怎么开始
  1. 把 Picto.exe 放到任意文件夹（建议不要放在只读目录或 Program Files）。
  2. 双击 Picto.exe，浏览器会自动打开 http://127.0.0.1:17866/
  3. 第一次打开是空数据，可直接开始学习。
  4. 以后发布新版：直接双击新版 Picto.exe 即可。检测到旧版还在运行会弹窗
     询问，确认后自动关闭旧版、启动新版并打开新页面，不需要先运行退出脚本。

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
Compress-Archive -LiteralPath $stageExe, $readmePath, $stopPath -DestinationPath $zipPath

# 旧版可能正占用 release\Picto.exe，Windows 不允许覆盖正在运行的可执行文件。
# 这时保留旧文件不动，另存为带版本号的 exe；它同样能识别并接管旧实例。
$publishPath = $exePath
try {
    Copy-Item -LiteralPath $stageExe -Destination $exePath -Force -ErrorAction Stop
}
catch {
    $publishPath = Join-Path $releaseDir ("Picto-{0}.exe" -f $version)
    Copy-Item -LiteralPath $stageExe -Destination $publishPath -Force
    Write-Warning 'release\Picto.exe 正在运行，已改为生成带版本号的新 exe；双击它即可接管旧实例。'
}

if (Test-Path -LiteralPath $stageDir) {
    [System.IO.Directory]::Delete($stageDir, $true)
}

$size = [Math]::Round((Get-Item -LiteralPath $publishPath).Length / 1MB, 2)
Write-Host "完成：$publishPath ($size MB)"
Write-Host "分发包：$zipPath"
