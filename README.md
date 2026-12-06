<h1 align="center">Picto</h1>

<p align="center">雅思词汇场景记忆与听读训练工具 · Local-first，数据只存在你自己的浏览器里</p>

<p align="center">
  <a href="https://vuejs.org/"><img src="https://img.shields.io/badge/Vue-3-42b883?logo=vue.js&logoColor=white" alt="Vue 3"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://vitejs.dev/"><img src="https://img.shields.io/badge/Vite-build-646cff?logo=vite&logoColor=white" alt="Vite"></a>
  <a href="https://element-plus.org/"><img src="https://img.shields.io/badge/UI-Element%20Plus-409eff?logo=elementplus&logoColor=white" alt="Element Plus"></a>
  <img src="https://img.shields.io/badge/数据-Local--first%20IndexedDB-0f9d6a" alt="Local-first">
  <img src="https://img.shields.io/badge/分发-9MB%20单文件%20exe-orange" alt="Offline distribution">
</p>

> 非官方 IELTS 软件，不承诺 Band 成绩或提分效果。学习数据只存本机浏览器，**不上传、不追踪、无账号**。

## 特性

- **场景记忆卡片**：正面释义 → 背面记忆场景图 + 助记，主动回忆后自评
- **间隔复习（SRS）**：SimpleSrsV1 调度、每日新词目标、计划休息日、暂停新词、会话中断恢复
- **三种主动回忆训练**：学习卡片、词汇听写（单词 / 语境 / 词-句-词，严格模式每段一次）、回忆检查
- **打字练习**：覆盖式交互（打对打错逐字符着色、支持空格与标点）、单词与文章双模式、实时 WPM 与目标设定、历史常错字符统计与提升建议
- **生词本**：词包精确匹配自动关联、手动关联 / 解除、一键从卡片与听写加入
- **词包检索**：按单词 / 拼写变体 / 中文释义 / 词性 / 词群检索全部词条，命中文本高亮、按相关度排序
- **完整学习档案**：独立统计页、复习历史分页浏览、图像价值 A/B 实验分析、词包人工审核闭环
- **数据完全在你手里**：JSON 导出 / 导入（冲突按更新时间合并）、绑定本地文件夹定时自动备份
- **双主题 + 离线分发**：浅色 / 深色模式；单个 exe 双击即用，对方电脑零安装

## 快速开始

### 直接使用（给非开发者）

从 `release/Picto-离线版.zip`（重新生成见下文）解压，双击 `Picto.exe`，浏览器自动打开 `http://127.0.0.1:17866/`。不需要 Node、不需要联网。

> 学习记录按 `127.0.0.1:17866` 这个地址存放在浏览器 IndexedDB 中，请固定通过启动器打开；换地址或换端口会看到一份空库。

### 开发模式

```bash
cd app
npm install          # .npmrc 已配置 legacy-peer-deps，规避 npm 10 arborist 缺陷（npm ≥ 11 后可移除）
npm run dev          # Vite 开发服务器
```

要求 Node ≥ 22；生成离线分发版额外需要 Go ≥ 1.23（仅用于 `launcher/`）。

### 构建与门禁

```bash
cd app
npm run lint         # oxlint + eslint
npm run type-check   # vue-tsc --build
npm run test:unit    # Vitest（149 项）
npm run build        # 生产构建
```

```powershell
# 产出离线分发版：前端构建 → 复制产物 → gofmt/go vet → 编译 → 打包
cd launcher
pwsh -File build.ps1 # 产物在 release/：Picto.exe、使用说明.txt、退出Picto.bat、Picto-离线版.zip
```

## 功能地图

| 路由 | 页面 |
| --- | --- |
| `/` | 首页：今日任务、连续打卡日历、7 日负载预览 |
| `/study` | 场景记忆卡片学习 |
| `/dictation` | 词汇听写 |
| `/recall` | 回忆检查（看词想义） |
| `/words`、`/word/:id` | 词条浏览与搜索、词条详情 |
| `/notebook` | 生词本 |
| `/typing`、`/typing/word`、`/typing/article` | 打字练习（入口 / 单词 / 文章） |
| `/stats` | 统计与图像实验分析 |
| `/review` | 词包内容人工审核 |
| `/history` | 完整复习历史 |
| `/settings` | 设置：目标、主题、备份、存储用量、文件夹绑定 |

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Vue 3 + TypeScript（strict）+ Vite |
| 状态与路由 | Pinia + Vue Router（history 模式） |
| 存储 | Dexie / IndexedDB（本地库 `picto`，schema v1→v5，无后端） |
| UI | Element Plus（按需 import + 品牌绿主题）+ UnoCSS |
| 测试与静态门禁 | Vitest + ESLint + oxlint + vue-tsc |
| 分发 | Go 单文件启动器（`go:embed` 内嵌前端产物） |

## 项目结构

```
Picto/
├── PRD-雅思词汇学习工具-v0.5.md   # 产品需求基线（冻结只读）
├── general-agents.md               # 跨项目工程规范（硬规则）
├── app/                            # Vue 3 前端
│   ├── src/core/                   # 纯函数领域逻辑（SRS、听写、打字…）+ 单测
│   ├── src/services/               # 服务层（存储、备份、统计…）+ 单测
│   ├── src/packs/                  # 词包 JSON（基础 60 词 + 扩展词群）
│   ├── src/views/、src/components/ # 页面与组件
│   ├── src/db/                     # Dexie 库与迁移
│   └── docs/architecture.md        # 架构决策记录（D1–D37）
├── launcher/                       # Go 离线启动器
└── release/                        # 构建产物（不入库）
```

## 数据与备份

- 所有学习记录存浏览器 IndexedDB，不经过任何服务器；清除浏览器数据会丢失记录
- **JSON 备份**：设置页导出 / 导入，冲突按「更新时间较新者胜、持平留本地、本地多余保留」合并
- **文件夹自动备份**：绑定本地文件夹后定时写入时间戳 JSON + `latest`（需 Chromium 系浏览器；仅应用打开期间执行）

## 文档

| 文档 | 内容 |
| --- | --- |
| [`PRD-雅思词汇学习工具-v0.5.md`](PRD-雅思词汇学习工具-v0.5.md) | 产品需求基线与里程碑 |
| [`general-agents.md`](general-agents.md) | 工程规范（分层、门禁、边界、交付自检） |
| [`app/docs/architecture.md`](app/docs/architecture.md) | 架构决策记录 D1–D37 |
| [`app/AGENTS.md`](app/AGENTS.md) | 前端开发约定 |

## 路线图

- [x] 第一至八阶段：SRS 核心、图像与助记、听写、生词本、回忆检查、统计、审核、历史、打字、文件夹备份
- [x] Element Plus 统一交互组件
- [x] 离线单文件分发
- [ ] 词库扩展至 2000 词（当前 360 词，余下词群待生成）
- [ ] 扩展词群与场景图的人工审核（`source: ai` 内容审核前不标 `accepted`）
- [ ] 打字文章库扩充

## 内容与版权

词包为原创整理，AI 生成内容标记 `source: ai` 且未经人工审核前不标记 `accepted`；不使用商业词书、真题、官方字样宣传；公开分发前需核验全部数据许可（PRD 2.3 / 5.2）。

## License

尚未选择开源许可证。如需使用或二次开发，请先提 Issue 说明用途。
