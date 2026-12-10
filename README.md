---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: ed76f61d5baffbcbc3d89a3c56a85f3c_ed692f8bf36f11f1b78a525400de85a5
    ReservedCode1: l2wzzrELzw89dm1kkM72B3/KOaLMvlLO7b+olFhXZvHXbwh1EGrH+HUIQAM4kK4BUyM/L9j4oa6GJquvQWb5fN9Xjm7avfdUTdQBFZ6H8gIM+mzpSlDB+w5vjLoTMQnwmUWfah+oi0Ranwn/PbcS1u7pK8fJ81J0cyS8gqJ8px/F0xY9SsJaO26ahD4=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: ed76f61d5baffbcbc3d89a3c56a85f3c_ed692f8bf36f11f1b78a525400de85a5
    ReservedCode2: l2wzzrELzw89dm1kkM72B3/KOaLMvlLO7b+olFhXZvHXbwh1EGrH+HUIQAM4kK4BUyM/L9j4oa6GJquvQWb5fN9Xjm7avfdUTdQBFZ6H8gIM+mzpSlDB+w5vjLoTMQnwmUWfah+oi0Ranwn/PbcS1u7pK8fJ81J0cyS8gqJ8px/F0xY9SsJaO26ahD4=
---

<h1 align="center">Picto</h1>

<p align="center">雅思词汇场景记忆与听说读写训练工具 · 数据只存在你自己的浏览器里</p>

<p align="center">
  <a href="https://vuejs.org/"><img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js&logoColor=white" alt="Vue 3"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white" alt="Vite"></a>
  <img src="https://img.shields.io/badge/Local--first-IndexedDB-0f9d6a" alt="Local-first">
  <img src="https://img.shields.io/badge/tests-439%20passing-0f9d6a" alt="tests">
</p>

Picto 把雅思备考拆成四件事：**背词、精听、机考、输出练习**。没有账号、没有自建后端、不上传学习记录——所有数据存在浏览器 IndexedDB，可导出 JSON、自动备份到本地文件夹，也可以打包成单个 Windows exe 离线运行。

> 非官方 IELTS 练习工具，不承诺 Band 成绩或提分效果。写作与口语不自动评分，只提供可核对的客观指标与自评入口。

## Features

**词汇与复习**

- 内置《雅思词汇真经》3,592 词 / 22 章，另支持导入 xls / xlsx / pdf 词书；可按六大雅思话题筛选（教育与语言、科技与创造等）
- 释义 → 场景配图 → 主动回忆的学习卡片，配图可关，加载失败不阻断学习
- SimpleSrsV1 间隔复习、每日新词目标、休息日、中断恢复、复习历史与统计
- 2,837 词内置英音 / 美音 MP3（[Word Atlas](https://github.com/designfuchen/word-atlas)，CC BY 4.0），其余词与听写仍回退浏览器语音合成；24h / 7d 回忆检查、生词本与错词回流；精听页支持逐句影子跟读录音回放
- 同义替换训练：内置 120 组原创替换对，可自制替换组（表单或 Excel 模板批量导入，重复项会提示/跳过，也可保留变体）混入出题；练习历史、薄弱组重练、自制组编辑与 JSON 分享导出，错题词一键进生词本
- 打字练习：单词 / 文章 / 竞速，逐字符着色、实时 WPM、常错字符分析与建议

**雅思机考**

- 听力 / 阅读 / 写作 / 口语四科计时，阅读分屏（正文自动高亮生词本词），答题卡与标记，客观题自动批改
- 整场模考按听力 → 阅读 → 写作 → 口语单向推进，离场按当前进度交卷
- 交卷后逐题回顾、错题重练卷、跨次成绩趋势；错题词可一键进生词本与复习计划
- 时间分配诊断：逐题作答耗时估算、超时题定位，一键生成慢题专项重练卷（重练卷队列保留最近 3 份，并显示考过次数与最近正确率）
- 听力可绑定资料库真实音频（未绑定才用 TTS）；口语录音 + 四项自评 + Part 2 要点草稿
- 写作离线体检（词数、段落、句长、连接词、Task 1 overview 等客观项）+ Task 1 配图；按官方四维 rubric 结构化自评；多稿存档与初稿 → 最新稿词级 diff 对比

**资料、统计与数据**

- 资料库支持整目录导入真题 PDF / 解析 / 音频，内置 PDF 阅读器与音频播放
- 有文本层的 PDF 可直接划线取词，选中即查释义并加入生词本；扫描件会明确提示不支持
- 题库支持 Excel / CSV 表格导入，也可用 OCR 整理后自行导入（内容只存本机）
- 统计页：打卡日历、近 7 天概览、叙事化周报复盘（可复制）、历史周报翻阅与跨周迷你趋势
- 错题与薄弱项统一入口：汇总机考错题、听写错词、回忆未答、同义替换错题与打字常错字符，各模块仍保留自己的判分口径
- 本地到期提醒（系统通知，默认关闭，仅在应用打开期间生效）；首次使用有三步引导
- JSON 全量备份按更新时间合并导入（17 张非媒体表）；可从文件夹任选历史备份恢复；备份健康仪表提示备份状态与风险；换设备迁移向导；本地文件夹定时自动备份（只含学习记录 JSON）；媒体自动备份独立开关（默认关闭）；录音 / 配图 / 资料 / 口语练习录音 4 张 Blob 表走媒体备份包，也可从绑定文件夹恢复最近媒体包
- PWA 离线外壳；可打包为单文件 Windows exe，双击即用

## Getting Started

**直接使用**：从 [Releases](https://github.com/jiangjiangbozan/Picto/releases) 下载 `Picto-offline.zip`，解压后双击 `Picto.exe`，浏览器会自动打开 `http://127.0.0.1:17866/`。

> 学习记录按 `127.0.0.1:17866` 这个地址存放在浏览器 IndexedDB 中，请固定通过启动器打开；换地址或换端口会看到一份空库。
>
> 升级时直接双击新版 `Picto.exe`：检测到旧版仍在运行会弹窗确认，确认后自动关闭旧版、启动新版并打开新页面，不需要先运行退出脚本。

**本地开发**：

```bash
git clone https://github.com/jiangjiangbozan/Picto.git
cd Picto/app
npm install      # .npmrc 已配 legacy-peer-deps=true，勿删
npm run dev      # http://localhost:5173/
```

需要 Node `^22.18.0 || >=24.12.0`，以及 Chromium 系浏览器（文件夹备份与 TTS 依赖其能力）。开发服务器与离线 exe 不同源，IndexedDB 互不共享。

**打包 Windows 单文件**：

```powershell
cd Picto/launcher
pwsh -File build.ps1
```

需要 Go ≥ 1.23、PowerShell 7。产物在 `release/`：`Picto.exe` 与 `Picto-offline.zip`。

## Known Limitations

- **写作与口语不自动评分**：只给可核对的客观指标、rubric 自评清单与多稿对比；没有可靠评分时编一个分数会误导备考。
- **扫描版 PDF 不支持划线取词**：没有文本层就没有可选中文字，阅读器会明确提示；取词需要带文本层的 PDF。
- **文件夹自动备份只在应用打开时执行**：浏览器关闭后无法后台写入；重启后文件夹权限可能需要重新授权。
- **文件夹自动备份不包含媒体**：只写 17 张非媒体表的 JSON；资料库 PDF、模考录音、写作配图、口语练习录音这 4 张 Blob 表必须用设置页「媒体备份」单独导出，或显式开启独立的媒体自动备份（默认关闭，包可能几百 MB）。
- **到期提醒同样只在应用打开期间生效**：浏览器关闭后无法发通知，也不引入任何推送服务。
- **PWA 只缓存应用外壳**：配图、词包、资料库大文件按需加载，首次离线打开不保证全部资源可用。
- **仅支持 Chromium 系浏览器**：文件夹绑定依赖 File System Access API；不做账号与云同步。
- **同义替换替换对为原创整理**：不是官方词表派生；自制替换组内容由用户自行负责，结构校验不保证语义正确；会做规范化后的重复提示，批量导入会跳过重复，但不做语义去重。

## Documentation

| 文档 | 内容 |
| --- | --- |
| [docs/development.md](docs/development.md) | 环境要求、常用命令、构建打包、启动器行为 |
| [docs/roadmap.md](docs/roadmap.md) | 功能现状、缺口与优先级、工程债 |
| [docs/product-audit-2026-12-10.md](docs/product-audit-2026-12-10.md) | 2026-12-10 对 `todo.md` 的逐条评估、额外缺口与验收口径 |
| [app/docs/architecture.md](app/docs/architecture.md) | 前端架构、分层、数据模型、D1–D69 关键决策 |
| [app/docs/image-manifest.md](app/docs/image-manifest.md) | 配图清单 |
| [general-agents.md](general-agents.md) | 本仓库通用的工程与协作规范 |
| [PRD-雅思词汇学习工具-v0.5.md](PRD-雅思词汇学习工具-v0.5.md) | 产品需求与验收口径 |

## License

个人学习项目，未授权分发。词包与配图为原创整理；仓库不包含任何受版权保护的真题或解析。内置单词发音来自 [Word Atlas](https://github.com/designfuchen/word-atlas)（CC BY 4.0，详见 `app/public/assets/audio/AUDIO_CREDITS.md`），为 AI 合成音频、非官方真题录音。用户自行导入的资料仅保存在本机。
