# Picto · 雅思词汇场景记忆与听读训练工具

一款帮助 IELTS Academic 备考者把难记词汇转化为可视化场景线索，并通过主动回忆和间隔复习巩固记忆的个人学习工具（Web 优先、Local-first、本地数据优先）。

> 非官方 IELTS 软件，不承诺 Band 成绩或提分效果；学习数据只存本机浏览器，不上传。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `PRD-雅思词汇学习工具-v0.5.md` | 产品需求基线（开发执行依据，第 10 章为里程碑计划） |
| `general-agents.md` | 跨项目公共工程规范（第 1–15 章按硬规则执行） |
| `app/` | Vue 3 前端（TS + Vite + Pinia + Dexie + UnoCSS + Vitest），见 `app/AGENTS.md` 与 `app/docs/architecture.md` |
| `launcher/` | Go 单文件启动器：把 `app/dist` 内嵌成 `Picto.exe`，供非开发机双击使用 |

## 当前进度（2026-12-02）

- [x] 第 1 周·第一阶段：项目初始化、60 词原创词包（环境与可持续发展主题）、首页、卡片正反面、Dexie 存储、SimpleSrsV1、会话中断恢复、SRS/队列/词包/事务测试
- [x] 第 2 周·第二阶段：16 张 AI 场景图（待人工审核）+ 60 条助记、A/B 图像对照实验分组、图片帮助度反馈、打卡统计（连续天数/日历热力图）、7 日负载预览、JSON 导出/导入与设置页、暂停新词与计划休息日
- [x] 第 3 周·第三阶段：词汇 TTS 听写（单词/语境/词-句-词三种模式、严格模式每段仅一次、答案归一化判分）、听写独立统计（不计入 SRS）、备份升级含听写记录
- [x] 第 4 周·第四阶段：生词本（手动添加、来源与上下文、词包精确匹配自动关联、手动关联/解除、加入复习计划）、学习卡片与听写错词一键入本

## 快速开始

```bash
cd app
npm install        # .npmrc 中的 legacy-peer-deps 是为规避 npm 10 arborist 缺陷，升级 npm ≥ 11 后可移除
npm run dev        # 本地开发（Vite 开发服务器）
npm run test:unit  # 单元测试
npm run lint && npm run type-check && npm run build   # 静态门禁 + 生产构建
```

## 分发给别人（离线单文件版）

`launcher/` 是 Go 写的本地启动器：把 `app/dist` 内嵌进 `Picto.exe`，在本机 `http://127.0.0.1:17866/` 提供静态服务并自动唤起默认浏览器。对方电脑不需要 Node、不需要联网、不需要装任何依赖，双击即用。

```powershell
cd launcher
pwsh -File build.ps1        # 前端构建 → 复制产物 → go vet/gofmt → 编译 → 打包
```

产物在 `release/`：`Picto.exe`（约 9 MB，单文件即可发给别人）、`使用说明.txt`、`退出Picto.bat`、`Picto-离线版.zip`。

为什么不直接双击 `index.html`：`file://` 源下浏览器会拒绝 IndexedDB 与文件系统访问，学习记录根本存不下来。启动器固定用 `127.0.0.1:17866` 这一个源，数据才会稳定落在同一份 IndexedDB 里；换端口或换 `localhost` 都会变成另一份空库，所以启动器把 `localhost` 302 回 `127.0.0.1`，并且不做端口自增（端口被占用时直接弹窗报错）。

## 内容与版权

词包为原创整理，AI 生成内容标记 `source: ai` 且未经人工审核前不标记 `accepted`；不使用商业词书、真题、官方字样宣传；公开分发前需核验全部数据许可（PRD 2.3 / 5.2）。
