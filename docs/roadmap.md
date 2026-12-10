# 功能现状与演进清单

> 口径：只列有代码证据的缺口。P0 = 影响“能不能真正备考”；P1 = 数据安全、会误导用户的明显缺口，或拉开差距；P2 = 有明确收益可排期；P3 = 代码/体验打磨。  
> 本文件是路线图，不是实现说明；已落地项的机制写在 `app/docs/architecture.md` 的决策记录里。

## 现状（2026-12-10，P2/P3 收口后）

27 条路由，Dexie v12 共 21 张表；50 个测试文件 / 439 项测试全过；`type-check`、`lint:ci`、`build` 均通过。JSON 备份 17 张非媒体表（schemaVersion 12），4 张 Blob 表走媒体包。

功能面：**词汇闭环**（真经 3,592 词 / 22 章、导入词书、场景卡、SimpleSrsV1、听写、回忆检查、生词本、同义替换、打字）、**机考闭环**（四科分项与整场、题库表格导入、客观题批改、错题重练、成绩趋势、写作诊断、口语录音、句子精听）、**资料与统计**（PDF 阅读/取词、音频、周报、错题入口）、**数据安全**（JSON 合并恢复、文件夹自动备份、媒体包、迁移向导）。

本轮（P2/P3）完成：

| 项 | 落点 | 关键取舍 |
|---|---|---|
| 同义替换历史/编辑/分享 | schema v12、日志快照、`SynonymIndex`、`SynonymHistoryDialog`、自制组 JSON 导出 | 编辑必须有 `updatedAt`，否则备份合并会判旧；历史只读，已删除组不提供无效重练 |
| 旧备份选择恢复 | `folderSyncService.restoreFile(name)`、`FolderBackupSection` 逐条恢复 | 只接受 latest 或本应用历史文件名，恢复前自动下载当前 JSON |
| 媒体自动备份 | `autoMediaSaveMinutes`、`saveMediaNow()`、媒体包 latest | 独立间隔、默认关闭；几百 MB 不套 JSON 的 5 分钟定时器 |
| 媒体从文件夹恢复 | `restoreMediaLatest()`、`MediaBackupSection` 按钮 | 只允许 latest 或本应用时间戳媒体包；没有文件时给可读错误 |
| PDF 生词高亮 | pdfjs `TextLayer` + `notebook-hit` | 只对可选中文本生效；扫描件仍提示取词不可用 |
| 影子跟读 | `ShadowingRecorder`、精听逐句录音 | 60 秒上限、内存回放、不落库；切句/卸载释放资源 |
| Sparkline 末点数值 | `valueSuffix`、逐点 `<title>`、末点 label | null 仍断线，不把缺失值画成 0 |
| 句级 diff | `core/textDiff.diffSentences`、成绩单切换 | 只影响写作对比展示，不改评分 |
| 机考顶部拆分 | `ExamRunHeader` | 只搬渲染，作答状态仍由 `ExamRunView` 权威持有 |
| 重练卷单次趋势 | `recentAttempts`、最近 5 次正确率 | 只统计已交卷；未完成作答不混入 |
| 错题作答分页 | `listAttemptsPage`、`ExamWrongView` 首屏 60 条 | 筛选只覆盖已加载页，UI 明示加载更早记录 |
| 批量保留重复/索引查重 | `addCustomBatch(..., keepDuplicates)`、`SynonymIndex` | 默认跳过；显式保留同 prompt 不同 answer；增量索引避免 O(行×组) |
| 跨模块错题入口 | `/mistakes` 只读汇总 | 不新增统一错题表，不合并五套判分口径 |
| 文档/门禁 | README、架构 D64–D69、本文件、439 项测试 | 以源码与真实构建结果为准 |

## 仍未做

### P2 / 受阻

- **机考 E2E 冒烟**：当前 `node_modules` 无 `@playwright/test` 或 `playwright`，也未装浏览器。需要先确认是否允许安装依赖与浏览器二进制（会占磁盘，和“不静默占 C 盘”的约束相关），再写两条最小链路并进 CI。不能用单测冒充 E2E。
- **词条级 topic/frequency 精标与词频排序**：`Entry.topic`、`Entry.frequency` 字段已存在，但词包没有逐词频率数据。没有可信数据源就不编造；等导入/标注管线。
- **移动端真机验证**：窄屏生产 preview（无头 Edge 实测 `innerWidth=438`）已确认 `/settings`、`/mistakes` 无横向溢出；尚未在 iOS Safari / Android 真机验证 390px 触控、软键盘与安全区。

### P3 / 观察

- **统一错题练习卷**：`/mistakes` 只做入口与计数；把机考客观错题、听写拼错、回忆未答、同义替换错题、打字错字合并成一份练习，需要先定义“错误”的统一口径与推荐权重，暂不强行合并。
- **媒体历史包选择恢复**：服务层 `restoreMediaFile(name)` 已支持白名单内任意本应用媒体包，UI 目前只恢复 latest；做历史列表时要避免扫描大目录。
- **E2E 之外的视觉回归**：当前靠无头 Edge 截图人工核对，没有像素基线；新增组件多时再考虑。
- **构建耗时**：本次生产构建约 101 秒，`vite:prepare-out-dir` 占绝大部分，属构建期开销，不影响运行时；先观察 CI 是否稳定，不为耗时改构建链。
- **FSRS**：当前 SimpleSrsV1 有完整测试与行为契约，切换会触碰复习核心；没有足够用户证据前不做。
- **`WritingReviewPanel` 合并**：仓库没有该组件，`WritingCheckPanel` 已被作答页与成绩单共用，此项视为消解，不造无第二消费者的抽象。

## 明确不做

- **AI 批改/评分**；**后端账号与云同步**；**Electron 重写**；**Web Speech Recognition 转写**（云端依赖）；**编造词频数据**；**未授权模型调用**。
- 写作与口语**仍然没有自动分数**，只提供可核对指标、rubric 自评与多稿对比。

## 下一轮建议顺序

1. 先决定 E2E 依赖与浏览器安装是否允许；允许则补首页→词书→学习、机考列表→作答→交卷两条冒烟并进 CI。
2. 找可信词频数据源，再做 `frequency` 排序；没有数据就不做。
3. 真机跑一遍设置页、错题页、机考作答页与软键盘场景。
4. 若用户明确要“一份跨模块错题卷”，先定义权重与判分口径，再扩 `/mistakes`；不要直接合并五套历史表。

## 更正

- 上一版把「音频 Blob 入库会撑大导出包」列为工程债，与事实不符：`resourceFiles` 的 Blob 从未进入 JSON 备份（D42）。真实约束是反向的——媒体因此无法备份，已由媒体备份包（D55）解决。
- 上一版建议「媒体打包成 zip」，实现改为自定义 PICTOMED 容器：ZIP 每项需 CRC32，必须整包读入内存，几百 MB 录音/PDF 会爆内存；容器只记 offset/size，可惰性拼接与切片恢复。
