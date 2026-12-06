# Picto 前端架构说明（MVP 第 1–4 周）

> 与 `AGENTS.md` 配套的区域架构文档。改核心逻辑前先读本文；行为变化时本文同步更新（general-agents 2.2 / 14.1）。

## 1. 目标与边界

雅思词汇场景记忆与听读训练工具的 Web 前端（PRD v0.5）。第 1 周：官方脚手架初始化、60 词原创词包、首页、卡片正反面、Dexie 存储、SimpleSrsV1；第 2 周：AI 场景图与助记、A/B 图像对照实验、图片帮助度反馈、打卡统计与 7 日负载、JSON 导出/导入与设置页；第 3 周：词汇 TTS 听写 V1（三种模式、严格/普通策略、独立统计）；第 4 周：生词本（手动添加、来源与上下文、词条关联、加入复习计划）。交付标准「能浏览、学习、评分，刷新后进度保留」。完整 IELTS 听力模拟、阅读模考（V2）不在本阶段。

## 2. 技术栈与入口

- Vue 3 + TypeScript + Vite（官方 create-vue 脚手架，含 Router / Pinia / Vitest / ESLint+oxlint）。
- Dexie 存学习状态；UnoCSS 原子样式 + `main.css` 语义变量（浅色/深色两套主题都必须可用，`<html class="dark">` 由 `utils/theme.ts` 维护）。
- 入口：`src/main.ts`（主题初始化 → 挂载）。路由：`/` 首页、`/study` 学习页（lazy 分包，query 参数 `mode=new|review|mixed|light`）、`/settings` 设置页、`/dictation` 词汇听写、`/notebook` 生词本（均 lazy 分包）。

## 3. 词包（`src/packs/`）

- 静态 JSON 构建期打包、运行时直接 import（`resolveJsonModule` 已开），内存建索引，不写 IndexedDB（PRD 5.3）。
- 边界校验：`validatePack()` 校验结构、必填字段、id 唯一、packId 一致、词群引用完整，通过后构造只读领域数据。
- 数据红线：60 词全部 `source: ai`、`qualityStatus: unreviewed`；人工审核后才能翻 `accepted`，`rejected` 不入学习队列。
- 助记与图片映射：`mnemonic` 字段经 `scripts/patch-pack.mjs`（幂等）从 `scripts/content/` 写入；图片映射权威在 `scripts/content/image-map.json`，产物为 `public/assets/images/*.webp`（清单见 `docs/image-manifest.md`）。
- A/B 图像对照实验：`experiment.json` 定义 groupA（有图）/groupB（无图）各 30 词，`index.ts` 导出 `getExperimentGroup()`；7 日后向 B 组开放图片。分组固定，用户无法自行切换。
- 升级规则：`services/packService.bootstrapPack()` 在首页挂载时比对 `settings.packVersion`，失效卡片标记 `suspended`，不静默丢复习历史。

## 4. 核心纯函数（`src/core/`）

- `srs.ts`：SimpleSrsV1（PRD 6.2）唯一调度入口，纯函数 `schedule(card, grade, now)`。Again→learning+10min、Good/Easy 间隔规则、easeFactor 1.3–2.8、间隔上限 180 天、learning 重复 Again 一律 10 分钟。UI 与持久化层禁止直接改 SRS 字段。
- `queue.ts`：队列构建 `buildQueue()`。learning 到期优先 → review 到期按 dueAt → 新词 ≤ dailyNewGoal；light 只取 5 张到期卡；暂停新词时所有模式的新词池置空（PRD 6.3）。
- `dayStats.ts`：打卡统计纯函数（PRD 4.7 / 6.4）。`classifyDay`（完整日=完成计划 ≥80%；轻量日=轻量模式 5 卡或 5 分钟；休息日优先）、`computeStreak`（休息日桥接、不补签）、`buildCalendarGrid`（12 周×7 天，列=周、行=周一至周日）、`projectNextWeekLoad`（确定到期按 dueAt 分桶 + 新词复习按 Good 假设标注「预计」）。
- `dictation.ts`：听写纯函数（PRD 8.1）。`buildPlaybackTexts`（word/context/word-context-word 三种播放文案）、`normalizeAnswer`（首尾空格 + 多余空格折叠 + 按模式大小写）、`isAnswerCorrect`（只接受 lemma + variants 精确匹配，不做词形还原）、`sampleEntries`（Fisher-Yates 抽词）。
- `notebook.ts`：生词本纯函数（PRD 8.4）。`normalizeLemmaText`（与听写同口径的文本标准化）、`matchEntryByLemma`（精确匹配 lemma+variants，不做 s/es/ed/ing 词形还原，短语不匹配）。

## 5. 数据层（`src/db/`）

Dexie `picto` 库：`cards`（主键 entryId，索引 `[state+dueAt]`）、`reviewLogs`（只追加）、`notebook`、`sessions`、`settings`。schema v2 增 `imageFeedback`（主键 id，索引 entryId/createdAt），v3 增 `dictationLogs`（主键 id，索引 entryId/createdAt），旧表结构不变。结构变更走 `version(n).stores()` 迁移，禁止手工改库。

## 6. 服务层与状态（`src/services/`、`src/stores/`）

- 分层：视图/组件 → service → Dexie。组件不直连数据库。
- `studyService`：到期统计、新词池、会话创建/恢复/放弃/结束、评分事务（卡片更新 + ReviewLog + 会话游标在同一事务，游标校验即防重）。
- `settingsService`：默认值（`dailyNewGoal=10`）集中声明；`restDays`（string[]）、`newCardsPaused`（bool）。
- `feedbackService`：图片帮助度反馈（submit / latestForEntry / statsByImage）。
- `dailyStatsService`：会话按归属日（已结束按 endedAt、未结束按 startedAt）汇总 queued/graded/light 数据，产出日分类、连续天数、日历网格。
- `dictationService`：听写作答记录追加与统计（总体正确率、按词条正确率）；独立于 SRS，不写卡片。
- `notebookService`：生词本增删、自动/手动关联词条（精确匹配）、加入复习计划（建 new 卡片，复用 `core/srs.createNewCard`，幂等）。
- `backupService`：导出全库为单个 JSON（含 format/schemaVersion/exportedAt/packVersion）；导入先边界校验（格式、版本、结构、重复 ID）再全量覆盖，覆盖前自动下载当前备份；清空为独立危险操作，UI 二次确认。schemaVersion=3 起含 dictationLogs，≤2 的旧备份按空表导入。
- Pinia `stores/study.ts`：会话 UI 状态编排（阶段机 `loading → pending-resume → active → empty|finished`），业务规则全在 service。

## 7. 页面（`src/views/`、`src/components/`）

- `HomeView`：单主按钮「开始今日学习」（mixed，2 次点击内到第一张卡）+ 到期/新词/预计用时展示 + 三种模式入口；下方 `WeekLoad`（7 日负载，确定+预计）与 `StudyCalendar`（连续天数 + 12 周热力图）。
- `StudyView`：阶段渲染 + 快捷键（Space 翻面、1/2/3 评分、R 重播；输入框聚焦时禁用）。退出不结束会话。
- `StudyCard`：正面词形/音标/发音/翻面；背面释义/例句 + 未审核提示；图像、助记字段缺失时整块隐藏。图片反馈按钮仅在有图时出现（有帮助/不贴切/已记录）。
- `SettingsView`：每日新词目标、暂停新词、计划休息日管理、导出/导入/清空（导入覆盖前自动备份下载 + 二次确认；清空二次确认）。
- `DictationView`：听写配置（模式/严格开关/题量）→ 逐题 TTS 播放与拼写判分（严格模式每段仅一次，普通模式可重播）→ 结果页（本轮统计 + 累计统计 + 错词表，错词可一键入生词本）。答案判分大小写不敏感；Enter 提交/下一题。
- `NotebookView`：添加表单（原文/上下文/来源）、列表（来源徽标/时间/上下文）、手动关联词条（datalist 词形联想）、解除关联、删除（二次确认）、加入复习计划（有卡片则显示已在计划中）。
- `StudyCard`：背面含「加入生词本」按钮（已在生词本时禁用），会话内记录已入本词条防重复点击。

## 8. 关键决策记录（决策即契约，改前看这里）

| # | 决策 | 依据与边界 |
| --- | --- | --- |
| D1 | 所有“按天”边界显式用 `Asia/Shanghai`（`utils/datetime.ts`），调度时间戳本身为 UTC 毫秒 | general-agents 1.4；中国无 DST，单次偏移计算即收敛 |
| D2 | 天级间隔用纯毫秒加法（now + N×86400000），不吸附到本地午夜 | PRD 6.2 只要求“N 天”；吸附到午夜会引入跨时区歧义，属超出需求的设计 |
| D3 | 会话恢复：任何 `endedAt` 为空的会话都提示“继续/重新开始”；继续保留快照，重新开始把旧会话标 `interrupted` | PRD 5.3；正常退出（点退出/关页面）不写 endedAt，等待下次恢复 |
| D4 | 词包升级移除词条时，恢复会话会把失效词条从快照剔除并对齐游标；卡片本身已由 `bootstrapPack` 标 `suspended` | PRD 5.3 要求不静默丢历史；快照剔除只影响当轮队列 |
| D5 | 主题（light/dark/system）放 localStorage；其余设置放 IndexedDB `settings` | PRD 9.2：仅首屏同步偏好用 localStorage |
| D6 | 图片反馈独立建表 `imageFeedback`（schema v2），只新增表、v1 表不动 | PRD 7.4；反馈需按 entryId/imageFile 聚合，独立表避免在 cards 上加可变长数组 |
| D7 | A/B 图像实验：experiment.json 固定分 A/B 两组各 30 词，A 组有图 B 组无图，7 日后向 B 组开放；用户不能自行切换分组 | PRD 7.4 对照组要求；分组固定保证对照有效 |
| D8 | 日分类四态：complete（完成计划 ≥80%）/ light（轻量模式 5 卡或 5 分钟）/ rest（计划休息日，优先判定）/ idle；不提供补签。轻量会话与常规计划分开聚合，不参与 80% 判定 | PRD 4.7；休息日不增加也不中断连续学习 |
| D9 | 备份为单 JSON 全量导出（八表 + format/schemaVersion/exportedAt/packVersion）；导入策略曾为「全量覆盖」，第 6 阶段按用户要求改回 PRD 9.2「冲突按更新时间处理」，见 D25 | PRD 9.2；覆盖式导入会丢失本地较新记录 |
| D10 | 7 日负载：确定值只来自已有卡片 dueAt（learning/review 且 dueAt>now）；新词复习按“今日完成目标新词且均评 Good”投影到第 1/4 天，UI 标「预计」 | PRD 6.4；Good 假设写入文档，避免把估算当确定值 |
| D11 | 会话归属日：已结束按 endedAt，未结束按 startedAt（业务时区） | 未结束会话没有 endedAt，用开始日最保守；跨午夜长会话按结束日归属 |
| D12 | 暂停新词只清空队列构建时的新词池，到期复习不受影响；7 日负载的新词估算同步为 0 | PRD 6.3 只约束新词；到期卡被暂停会破坏 SRS |
| D13 | 听写结果写独立表 `dictationLogs`（schema v3），只追加、不触发 SRS 评分，也不计入听力模考成绩 | PRD 8.1“听写结果单独统计”；认读与拼写是不同能力（PRD 0.2 第 5 行） |
| D14 | 答案归一化只处理首尾空格、多余空格折叠、大小写；判分只接受 `lemma + variants` 精确匹配，单复数/时态/数字/连字符不做宽松转换 | PRD 8.1；词条未列变体的一律不宽放，避免把拼写错误判对 |
| D15 | 严格模式=每段音频仅一次；`word-context-word` 的三连播算一段（一次点击、连续播完） | PRD 8.1 只约束“每段一次”；三连播是单一指令的完整播放单元 |
| D16 | 备份 schemaVersion 升至 3 并含 dictationLogs；≤2 的旧备份缺少该表，校验通过并按空表导入 | PRD 9.2 导出须含学习状态；旧备份是可恢复的历史产物，不拒绝 |
| D17 | 生词本入本匹配=标准化原文精确匹配 lemma+variants，不做词形还原；短语保留原文、匹配失败 entryId 留空由用户手动关联 | PRD 8.4；不删除 s/es/ed/ing 冒充词形还原 |
| D18 | 生词本幂等防重：有关联按 entryId，无关联按标准化原文；重复添加返回既有条目不新建 | 同一词重复入本无信息增量；防止听写错词反复入本刷条目 |
| D19 | 「加入复习计划」=为关联词条建 new 卡片（复用 createNewCard）；已有卡片幂等返回，不覆盖学习状态、不碰 suspended | PRD 0.x 生词本 P1；卡片是 SRS 权威状态，生词本入口只负责“建档” |
| D20 | 学习卡片背面与听写错词均可入本（source=manual / dictation，原文取 lemma）；删除生词本条目需二次确认，解除关联不需 | general-agents 10.9 确认删除；解除关联可逆且低风险 |
| D21 | 回忆检查以词条「首次评分时间」为学习时刻，满 24h / 7d 各记一次（不设过期）；结果写独立表 `recallLogs`（schema v4），`&[entryId+stage]` 唯一索引保证每词每阶段只记一次，重复提交返回 false（幂等）；结果独立于 SRS，不改变卡片排期 | PRD 10.2 验收原文；「记得/不记得」与 SRS 评分是两种信号，混写会污染间隔算法 |
| D22 | 回忆检查到期项：仅活跃卡片（suspended 不进入）、24h 优先、同阶段按首次评分时间升序；suspended 表示人工挂起，不是「学到满 24h」 | PRD 10.2；挂起卡片学习轨迹被打断，留存结果没有可比性 |
| D23 | 「上一张」=只读回顾游标前一张（直接显示答案、不重复评分、可「回到当前题」）；「稍后」=当前卡移到会话队列末尾并同步持久化 session 快照（queueEntryIds），游标不动、翻回正面 | PRD 4.3 线框；回顾不产生 ReviewLog，避免一条卡多份评分破坏「游标防重」；持久化保证中断恢复后顺序仍有效 |
| D24 | 图片开关 `imagesEnabled`（settings 表，默认开）为全局学习体验设置，学习页挂载时读取一次；关图与图片加载失败（`img @error`）都显示「图片加载失败，不影响学习」文案，不阻断学习；回忆检查页始终不展示图片，保证「凭记忆回忆」的纯净性 | PRD 4.6 / 10.2；失败态不能展示破图占位，也不能打断卡片流 |
| D25 | 备份导入按 PRD 9.2 逐条合并：同主键冲突按「更新时间」取舍（较新胜、持平保留本地），本地存在而备份中没有的记录不删除；settings 无时间字段，冲突以导入值覆盖（恢复意图）；reviewLogs 等只追加日志同 ID 即同一事件，按时间比较持平跳过。导入前自动导出并下载当前数据备份，结果按表显示 新增/覆盖/跳过 | PRD 9.2「冲突按更新时间处理并显示结果」；合并语义下旧备份缺表=不触碰本地记录 |
| D26 | 孤立卡片处理（设置页列表）：词条失效的挂起卡可「删除」（复习日志保留，属历史事实）或「重新关联」（SRS 成熟度属于旧词不迁移——为新词建 new 卡、删旧卡）；词条仍存在的挂起卡提供「恢复学习」（state→review 立即到期，保留间隔与难度） | PRD 5.3 词包升级规则；删除与重新关联为破坏性操作需二次确认，恢复学习可逆不确认 |
| D27 | 学习小结显示下一次复习（PRD 4.2）：有到期未复习卡优先提示「还有 N 张待复习」；否则显示最早未来到期时间与数量；均无则明示可以休息。口语化的下一步提示，不催逼 | PRD 4.7「完成反馈：给出具体进展和下一步，不用焦虑文案」 |
| D28 | 独立统计页 `/stats`（PRD 10.1 P1）：概览（累计评分/已学词/生词本/今日到期/连续与累计天数）、听写统计、回忆检查留存、场景图帮助度（只展示有反馈的图片，按反馈量排序）、最近 10 条复习记录；全部数据经服务层读取 | 图像帮助度为 PRD 3.2 指标，原 statsByImage 已实现但无展示 |
| D29 | 存储与缓存（PRD 7.3/7.4）：设置页用 `navigator.storage.estimate()` 展示用量/配额，超过约 500MB 产品阈值提示检查缓存（清理优先级：可重新生成 AI 图 → TTS 音频 → 用户手动选择，学习记录绝不自动清理）；当前场景图随应用内置、无运行时生成缓存，因此清理区诚实声明「当前无运行时缓存需清理」，不做造假的清理按钮 | PRD 7.4；estimate 是估算值，仅作提示依据 |
| D30 | 词库扩展按「每词群一个 JSON 文件」分批落地（`groups/g07.json`…）：基础 60 词留在 pack.json，扩展组由 index.ts 合并进 WordPack；`packId` 保留历史名 `environment-60`（重命名将牵动目录与十余处 import，收益低），仅改 title/描述并升 version 2；新词条 `id=ie-####`、`source:ai`、`qualityStatus:unreviewed`、无 mnemonic/imageFile，variants 为 []；听写按 lemma 精确匹配，新增词全词包查重（基础 60 词与既有扩展组都要避开） | PRD 5.3「不复制竞品」；版权边界：不照搬《雅思词汇真经》词表与释义，改为自建「雅思高频核心词」AI 草稿 |
| D31 | 词包内容人工审核闭环（PRD 5.4）：审核决定存 Dexie `wordReviews`（主键 entryId，覆盖式幂等）；`/review` 页按待审核/已通过/已驳回分栏、通过/驳回、统计、导出决定 JSON；`scripts/apply-reviews.mjs` 把导出决定回写 pack.json / groups/*.json 的 qualityStatus（只改这一个字段）；审核闭环分两步：本地决定 → 导出回写词包文件，避免把页面操作直接写静态文件 | PRD 5.4 人工审核；决定与词包文件分离，回写走脚本可审计 |
| D32 | 打字练习（第七阶段）：core/typing.ts 纯函数 + typingLogs 表（schema v5）+ typingService；目标速度存 settings `typingGoalWpm`（默认 30）；`/typing` 入口、`/typing/word`（打词、打对自动进下一词、回车跳过）、`/typing/article`（打原创雅思风格短文）；练习记录独立于 SRS，只追加。交互为覆盖式（无可见输入框，隐藏输入框 fixed 在视口中央避免聚焦滚动）：字符级着色（对=绿、错=红、当前=下划线），文章模式大小写敏感含空格标点，单词模式大小写不敏感。速度口径：结算用 gross WPM（全部敲击字符÷5÷分钟），实时速度用 5 秒滚动窗口估算（开始不足窗口按实际时长且最少 1 秒，停顿超过窗口回落 0）；准确率=正确÷已敲。每轮记录错误字符分布 `errorCounts`，入口页聚合全历史 Top3 常错字符，按空格/标点/大写/字母给出分类型建议；显示数值统一 round1 保留 1 位小数，杜绝浮点尾数 | 版权边界：雅思真题文章受版权保护，文章模式使用原创练习短文（typing-articles.json，source:ai 待审核） |
| D33 | 图像价值实验分析（PRD 1.3 验证）：core/experiment.ts 纯函数汇总 A/B 两组 24h/7d 回忆正确率与 A 组图片帮助度（只统计当前图片反馈，与帮助度口径一致）；每组每阶段 ≥10 条记录才具备对照意义，不足时展示数据并标「样本不足」、不作结论；实验对象只有首批 60 词，扩展词不参与对照；展示在统计页 | 小样本对比易被噪声主导，先建口径与展示，数据积累后再下结论 |
| D34 | 完整复习历史 `/history`（PRD 6.1 P0 延伸）：50 条/页按评分时间倒序分页，`listReviewLogsPage(offset, limit)` 走 indexedDB 排序游标；统计页「最近复习」加「查看全部」入口；备份升级 schema v5，wordReviews/typingLogs 纳入导出/合并/清空，冲突同样按更新时间取舍（wordReviews 以 reviewedAt、typingLogs 以 createdAt），≤4 旧备份缺这两张表按空表导入 | PRD 9.2；全量历史分页避免一次拉取数千条记录阻塞渲染 |
| D35 | 本地文件夹自动备份（用户要求，超出 PRD MVP 范围）：File System Access API 绑定文件夹（仅 Chromium 系，非支持浏览器诚实提示），把 backupService.exportAll 完整负载写成时间戳 JSON（picto-backup-YYYYMMDD-HHmmss.json）+ latest 汇总文件；自动保存间隔存 settings（默认 5 分钟，0=关闭），App 挂载时启动调度、每分钟检查到点执行（未绑定/关闭/权限不足跳过并记录状态）；保留最近 10 份自动清理旧备份（只清理本应用前缀文件）；恢复=读 latest 经既有 validateBackup/restoreAll 逐条合并，二次确认 + 恢复前自动下载当前备份。能力边界已向用户明示：自动保存仅在应用打开期间执行，应用关闭后浏览器无法写入（无 PWA/后台任务，PRD 明确不做） | 数据安全；句柄存 IndexedDB（settings 表），重启后权限为 prompt 需用户手势重新授权 |
| D36 | 引入 Element Plus 统一交互组件（用户要求「换掉原生信息提示与控件」，general-agents 17 章指定 Vue 用 Element Plus）：按官方「手动导入」方式，`main.ts` 一次引入全量样式 + 深色 css-vars（`<html class="dark">` 既有切换机制直接驱动），每个 .vue 显式 import 用到的组件，**不全局注册**；主色覆盖为品牌绿（官方「运行时覆盖 CSS 变量」方式，light-\* 用 color-mix 从主色推导，浅色向 white 混、深色向 EP 深色 bg 混，与 EP 原生算法一致）；el-config-provider 挂中文 locale。迁移范围：全部 6 处 window.confirm → ElMessageBox.confirm（二次确认，general-agents 10.9），原生 input/select/checkbox/radio/details → el-input/el-select/el-switch/el-radio-group/el-collapse 等，操作反馈 → ElMessage；打字覆盖式交互的隐藏输入框保持原生 input（按键捕获专用，不用 el-input）。eslint 新增 `vue/no-undef-components` 防漏 import（首次迁移曾因漏 import 导致组件渲染成无样式文本） | 组件样式统一、原生弹窗替换；手动导入保证按路由分包，索引分包未显著膨胀 |
| D37 | 离线分发（用户要求「让别人电脑也能运行」，超出 PRD 交付形态）：新增 `launcher/` Go 模块，用 `go:embed all:web` 把 `app/dist` 打进单个 `Picto.exe`（`-H=windowsgui`，无控制台窗口），在本机 `127.0.0.1:17866` 起 HTTP 服务并唤起默认浏览器；`launcher/build.ps1` 串起「前端构建 → 复制 dist → gofmt/go vet → 编译 → 打包 zip」。**不用 Electron**：Electron 内置 Chromium 的 `showDirectoryPicker` 不可用，会直接废掉文件夹自动备份（D35），而本机回环地址是安全上下文，交给用户自己的 Chrome/Edge 则全部 Web API 正常。**origin 必须固定**：IndexedDB 按源隔离，`localhost` 与 `127.0.0.1`、任意端口变化都是另一份空库，因此端口不自增（占用即弹窗报错），并把 `localhost` 302 回 `127.0.0.1`；单实例靠 `/__ping` 探测，`-stop` 走 `/__shutdown`。静态资源不用 `http.FileServer`（它会把 `/index.html` 再 301 到 `./` 造成首页抖动），改为 `fs.ReadFile` + `http.ServeContent`；带扩展名的缺失文件必须 404，否则图片请求会被 SPA 回退喂成 HTML；`assets/`（带哈希）长缓存、`index.html` no-cache；显式登记 MIME 防止 Windows 注册表把 `.js` 判成 `text/plain` 致白屏 | 零安装分发；数据仍只在本机浏览器，未引入服务端与账号体系（PRD 9.4 不上传） |
| D38 | 词包浏览搜索（用户要求）：`core/wordSearch.ts` 纯函数在内存检索内嵌词包（3.6k 词，与 D30 的内存查询口径一致，不引入索引库），可搜字段为 lemma / variants / meaningZh / pos / 词群标题；匹配强度分层「完全相等 > 前缀 > 包含」且字段间有固定优先级（单词 > 变体 > 释义 > 词性 > 词群），同分保持词包原顺序，保证排序稳定可预期；查询串统一 trim + lowercase（中文不受影响），纯空白按未搜索处理，页面回落分组折叠浏览。高亮由 `highlightSegments` 切成 `{text, hit}` 片段逐段渲染，不用 `v-html`（避免把词包内容当 HTML 注入）；命中文本用 `bg-primary-soft` 令牌着色，两套主题同时可用 | 3.6k 条逐键过滤为微秒级开销，不引入防抖与索引；搜索结果平铺、无结果时 el-empty 给可操作提示 |

## 9. 验证门禁

`npm run lint`、`npm run type-check`、`npm run test:unit`、`npm run build` 全绿才算交付；未跑的部分必须说明原因（general-agents 12.8）。
