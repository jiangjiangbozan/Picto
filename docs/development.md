# 开发与构建

前端架构、分层、数据模型、关键决策见 [`app/docs/architecture.md`](../app/docs/architecture.md)。

## 环境要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| Node.js | `^22.18.0` 或 `>=24.12.0` | `app/package.json` 的 `engines`，低于此版本不保证可构建 |
| Go | ≥ 1.23 | 仅 `launcher/` 需要 |
| PowerShell | 7.x（`pwsh`） | 执行 `launcher/build.ps1` |
| 浏览器 | Chromium 系 | 文件夹自动备份与资料库同步依赖 File System Access API，发音依赖 `speechSynthesis` |

## 常用命令（在 `app/` 下执行）

```bash
npm install              # .npmrc 已配 legacy-peer-deps=true，勿删
npm run dev              # 开发服务器 http://localhost:5173/
npm run lint             # oxlint --fix 后 eslint --fix
npm run type-check
npm run test:unit        # Vitest + jsdom + fake-indexeddb
npm run build-only       # vite build（打包入口见下）
npm run optimize:images  # 配图瘦身：长边 800px、WebP q=65
npm run apply-reviews    # 把 /review 页的审核决定回写词包
```

门禁口径：`lint`、`type-check`、`test:unit`、前端构建全部通过才算交付；任一项未执行须在提交说明写明原因。

开发服务器（`5173`）与离线 exe（`17866`）不同源，IndexedDB 互不共享，调试时不要混用同一批学习记录。

## 离线分发构建

`launcher/build.ps1` 一键生成，产物落在 `release/`（`release/` 与 `launcher/web/` 已忽略，不入库）。

```bash
cd launcher
pwsh -File build.ps1               # 完整构建
pwsh -File build.ps1 -SkipAppBuild # 复用现有 app/dist，仅重打启动器
```

| 阶段 | 动作 | 产物 |
| --- | --- | --- |
| 1 | `npm run type-check` → `npm run build-only`（串行） | `app/dist/` |
| 2 | 清空后复制 `app/dist/*`，供 `go:embed all:web` 内嵌 | `launcher/web/` |
| 3 | `gofmt -l .` + `go vet ./...` | — |
| 4 | `CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags '-s -w -H=windowsgui'` | 先写入 `release/.stage/Picto.exe`；若旧 `Picto.exe` 正在运行则另存为 `release/Picto-<版本>.exe`（约 86 MB） |
| 5 | 写入 `使用说明.txt`、`退出Picto.bat`，压缩 | `release/Picto-离线版.zip` |

体积主要来自内嵌的 3,592 张配图（约 73 MB）及其缩略图（约 6 MB）。只做开发调试用 `npm run dev`，无需构建 exe。

`release/Picto.exe` 正在运行时 Windows 不允许覆盖，构建脚本会保留旧文件并输出 `release/Picto-<版本>.exe`；这个带版本号的 exe 与常规包内容一致，双击它即可识别并接管旧实例。压缩包内的文件仍叫 `Picto.exe`，解压到新目录运行即可。

## 启动器行为（`launcher/main.go`）

- 仅监听 `127.0.0.1:17866`，不自动换端口；`localhost` 会重定向到该地址，以保证 IndexedDB origin 稳定。
- 启动器把构建版本注入 exe，`/__version` 返回当前版本；检测到旧版仍在运行时弹窗确认，确认后请求旧实例 `/__shutdown`、等端口释放并由新进程接管，再用带 `?v=` 的地址打开浏览器，避免旧标签页不刷新。
- 单实例：启动时以 `/__ping` 探测，已有实例且版本相同则只把页面调到前台。
- `Picto.exe -no-browser` 不打开浏览器；`Picto.exe -stop` 或 `退出Picto.bat` 退出服务；`Picto.exe -yes` 跳过旧版确认（脚本化升级用）。
- 缓存策略：`/assets/` 一年 `immutable`，`index.html` `no-cache`。
- 内嵌资源缺失时页面提示重装。

## 注意事项

- **不要把 `npm run build` 当作打包入口**。它用 `run-p` 并行跑 `type-check` 与 `build-only`；Windows 上 npm 经 `cmd.exe` 执行脚本会注入 `node_modules/.bin`，当系统 PATH 接近 8191 字符时会被截断，报 `'run-p' 不是内部或外部命令`。`build.ps1` 已规避：把 `npm_config_script_shell` 指向 pwsh 并串行执行。
- 确需并行时可直接调用：`node node_modules/npm-run-all2/bin/run-p/index.js type-check build-only`。
- 不要删除 `app/.npmrc`；`sharp` 需要对应平台预编译二进制，仅 `optimize:images` 使用。
- `launcher/web/` 必须由脚本重建（每次先清空再复制），避免旧 chunk 被打进 exe。
- 生成目录不入库：`app/dist/`、`launcher/web/`、`release/`、`app/node_modules/`、`app/scripts/.tmp/`、`app/public/assets/seeds/`。
