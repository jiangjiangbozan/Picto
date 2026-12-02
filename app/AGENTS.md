# app/ 区域说明（Picto 前端）

本目录是 Picto 的 Vue 3 前端应用。动手前按顺序读：

1. 仓库根 `general-agents.md`（跨项目公共规范，第 1–15 章按硬规则执行）。
2. 本文 + `docs/architecture.md`（本区域架构与契约）。
3. 你即将修改的目录内的就近说明。

## 常用命令（全部通过 npm scripts，与 CI 同参同环境）

| 用途 | 命令 |
| --- | --- |
| 本地开发 | `npm run dev` |
| 单元测试 | `npm run test:unit` |
| 静态检查 | `npm run lint`（oxlint + eslint） |
| 类型检查 | `npm run type-check` |
| 生产构建 | `npm run build` |

## 区域规则与裁剪

- **技术栈**：Vue 3 + TypeScript + Vite + Pinia + Dexie + UnoCSS + Vitest（PRD 9.1）。样式只用 UnoCSS 原子类与 `main.css` 语义变量，不引组件库、不写自定义样式文件（general-agents 10.1）。
- **测试基线**：仓库已启用 Vitest，业务逻辑改动必须带测试，与业务代码同一提交（general-agents 11.1 的 B 档）。测试文件放 `src/**/__tests__/`，与源码镜像目录。
- **浏览器验证**：不手工开浏览器“看一眼”；本地验证 = lint + type-check + test + build（general-agents 12.7）。
- **i18n 裁剪**：MVP 为单语言中文产品（PRD 0.2），i18n 键与多语言文件在出现第二种语言需求时再引入（general-agents 10.17 的例外）。
- **npm 安装**：`.npmrc` 中 `legacy-peer-deps=true` 是为规避 npm 10 arborist 崩溃，升级 npm ≥ 11 后可移除，勿顺手删。
- **词包内容红线**：`src/packs/**` 为原创/AI 草稿数据，全部 `unreviewed`；人工审核通过后才能改 `accepted`（PRD 5.4）。不提交商业词书、真题、API Key（PRD 2.3 / 9.4）。图片与助记由本地脚本批量生成（`scripts/`），产物为 `public/assets/images/*.webp`，生成方式与审核状态记录在 `docs/image-manifest.md`（PRD 7.3）。
- **A/B 图像实验**：实验分组固定在 `src/packs/environment-60/experiment.json`，用户不能自行切换；7 日后再向 B 组开放图片（PRD 7.4）。

## 目录路由

| 区域 | 职责 | 先读 |
| --- | --- | --- |
| `src/packs/` | 静态词包 JSON + 实验分组 + 边界校验 + 内存索引 | `docs/architecture.md` §3 |
| `src/core/` | 纯函数：SRS 调度、队列构建、打卡统计、听写判分、生词本匹配 | `docs/architecture.md` §4 |
| `src/db/` | Dexie schema 与表定义 | `docs/architecture.md` §5 |
| `src/services/` | 业务规则与持久化（视图不直连 Dexie） | `docs/architecture.md` §6 |
| `src/stores/` | Pinia：学习会话 UI 状态编排 | `docs/architecture.md` §6 |
| `src/views/`、`src/components/` | 页面与组件，只消费 service/store | `docs/architecture.md` §7 |
| `scripts/` | 开发者工具：图片转 WebP、词包补丁；`scripts/.tmp/` 是原始素材，不提交 | `docs/image-manifest.md` |

## 反例（本区域踩过的坑）

- 不要在前端任何位置放 API Key、不要直连第三方 AI 接口（PRD 7.4）：图片/助记由开发者在本地脚本批量生成后放入 `public/assets/images/`。
- 不要手工改 `src/db/database.ts` 的表结构：迁移走 `version(n).stores()`（general-agents 8.7）。
- 不要给“学习记录”加兜底逻辑：中断恢复只有一条路径——未结束会话提示继续/重新开始（PRD 5.3）。
