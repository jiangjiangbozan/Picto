# Picto 前端架构说明（MVP 第 1 周）

> 与 `AGENTS.md` 配套的区域架构文档。改核心逻辑前先读本文；行为变化时本文同步更新（general-agents 2.2 / 14.1）。

## 1. 目标与边界

雅思词汇场景记忆与听读训练工具的 Web 前端（PRD v0.5）。第 1 周范围：官方脚手架初始化、60 词原创词包、首页、卡片正反面、Dexie 存储、SimpleSrsV1，交付标准「能浏览、学习、评分，刷新后进度保留」。图片与助记（第 2 周）、听写（V1）、阅读模考（V2）不在本阶段。

## 2. 技术栈与入口

- Vue 3 + TypeScript + Vite（官方 create-vue 脚手架，含 Router / Pinia / Vitest / ESLint+oxlint）。
- Dexie 存学习状态；UnoCSS 原子样式 + `main.css` 语义变量（浅色/深色两套主题都必须可用，`<html class="dark">` 由 `utils/theme.ts` 维护）。
- 入口：`src/main.ts`（主题初始化 → 挂载）。路由：`/` 首页、`/study` 学习页（lazy 分包，query 参数 `mode=new|review|mixed|light`）。

## 3. 词包（`src/packs/`）

- 静态 JSON 构建期打包、运行时直接 import（`resolveJsonModule` 已开），内存建索引，不写 IndexedDB（PRD 5.3）。
- 边界校验：`validatePack()` 校验结构、必填字段、id 唯一、packId 一致、词群引用完整，通过后构造只读领域数据。
- 数据红线：60 词全部 `source: ai`、`qualityStatus: unreviewed`；人工审核后才能翻 `accepted`，`rejected` 不入学习队列。
- 升级规则：`services/packService.bootstrapPack()` 在首页挂载时比对 `settings.packVersion`，失效卡片标记 `suspended`，不静默丢复习历史。

## 4. 核心纯函数（`src/core/`）

- `srs.ts`：SimpleSrsV1（PRD 6.2）唯一调度入口，纯函数 `schedule(card, grade, now)`。Again→learning+10min、Good/Easy 间隔规则、easeFactor 1.3–2.8、间隔上限 180 天、learning 重复 Again 一律 10 分钟。UI 与持久化层禁止直接改 SRS 字段。
- `queue.ts`：队列构建 `buildQueue()`。learning 到期优先 → review 到期按 dueAt → 新词 ≤ dailyNewGoal；light 只取 5 张到期卡。

## 5. 数据层（`src/db/`）

Dexie `picto` 库，schema v1：`cards`（主键 entryId，索引 `[state+dueAt]`）、`reviewLogs`（只追加）、`notebook`、`sessions`、`settings`。结构变更走 `version(n).stores()` 迁移，禁止手工改库。

## 6. 服务层与状态（`src/services/`、`src/stores/`）

- 分层：视图/组件 → service → Dexie。组件不直连数据库。
- `studyService`：到期统计、新词池、会话创建/恢复/放弃/结束、评分事务（卡片更新 + ReviewLog + 会话游标在同一事务，游标校验即防重）。
- `settingsService`：默认值（`dailyNewGoal=10`）集中声明。
- Pinia `stores/study.ts`：会话 UI 状态编排（阶段机 `loading → pending-resume → active → empty|finished`），业务规则全在 service。

## 7. 页面（`src/views/`、`src/components/`）

- `HomeView`：单主按钮「开始今日学习」（mixed，2 次点击内到第一张卡）+ 到期/新词/预计用时展示 + 只复习/只学新词/5 分钟轻量入口。
- `StudyView`：阶段渲染 + 快捷键（Space 翻面、1/2/3 评分、R 重播；输入框聚焦时禁用）。退出不结束会话。
- `StudyCard`：正面词形/音标/发音/翻面；背面释义/例句 + 未审核提示；图像、助记字段缺失时整块隐藏。图片反馈按钮仅在有图时出现。

## 8. 关键决策记录（决策即契约，改前看这里）

| # | 决策 | 依据与边界 |
| --- | --- | --- |
| D1 | 所有“按天”边界显式用 `Asia/Shanghai`（`utils/datetime.ts`），调度时间戳本身为 UTC 毫秒 | general-agents 1.4；中国无 DST，单次偏移计算即收敛 |
| D2 | 天级间隔用纯毫秒加法（now + N×86400000），不吸附到本地午夜 | PRD 6.2 只要求“N 天”；吸附到午夜会引入跨时区歧义，属超出需求的设计 |
| D3 | 会话恢复：任何 `endedAt` 为空的会话都提示“继续/重新开始”；继续保留快照，重新开始把旧会话标 `interrupted` | PRD 5.3；正常退出（点退出/关页面）不写 endedAt，等待下次恢复 |
| D4 | 词包升级移除词条时，恢复会话会把失效词条从快照剔除并对齐游标；卡片本身已由 `bootstrapPack` 标 `suspended` | PRD 5.3 要求不静默丢历史；快照剔除只影响当轮队列 |
| D5 | 主题（light/dark/system）放 localStorage；其余设置放 IndexedDB `settings` | PRD 9.2：仅首屏同步偏好用 localStorage |

## 9. 验证门禁

`npm run lint`、`npm run type-check`、`npm run test:unit`、`npm run build` 全绿才算交付；未跑的部分必须说明原因（general-agents 12.8）。
