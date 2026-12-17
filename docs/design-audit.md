# Picto 视觉设计审计（Phase 0）

> 审计日期：2026-12-16
> 方法：通读 `general-agents.md`、`app/AGENTS.md`、`app/docs/architecture.md`、`docs/visual-gap-analysis-vs-word-atlas.md`、`main.css`、`uno.config.ts`、`theme.ts` / `themePalette.ts`、`index.html`、路由表与核心组件源码。
> 标注方式：**【事实】**＝代码级证据；**【建议】**＝设计判断；**【待验证】**＝需运行后确认。

---

## 1. 路由与页面清单（27 个 view，`app/src/router/index.ts`）

| 分组 | 路由 | 视图文件 | 视觉优先级 |
| --- | --- | --- | --- |
| 首页 | `/` | HomeView.vue | P0 品牌门面 |
| 学习 | `/study` | StudyView.vue + StudyCard.vue | P0 核心体验 |
| 学习 | `/recall` `/review` `/history` | RecallView / ReviewView / HistoryView | P1 |
| 词汇 | `/words` `/word/:id` `/notebook` | WordsView / WordDetailView / NotebookView | P0（图鉴体验） |
| 听力 | `/dictation` `/exam/listen/:paperId` | DictationView / ListeningDictationView | P1 功能型 |
| 机考 | `/exam` `/exam/run` `/exam/report` `/exam/wrong` `/exam/trend` `/mistakes` | ExamListView / ExamRunView / ExamReportView / ExamWrongView / ExamTrendView / MistakeHubView | P1（考试页保专注） |
| 输出 | `/speaking` `/synonym` `/typing*` | SpeakingView / SynonymView / TypingView 等 | P1 |
| 资料 | `/library` `/library/read/:id` | LibraryView / PdfReaderView | P2 工具型 |
| 统计 | `/stats` | StatsView.vue | P0（成就可视化） |
| 系统 | `/settings` `/migrate` `/boot-error` | SettingsView / MigrateView / BootErrorView | P2 |

## 2. 现状事实

### 2.1 设计 token【事实】

`app/src/assets/main.css`（约 690 行）已有工程级 token 基建：

- 语义色 `--c-*`：bg / surface / surface-muted / border / text / text-muted / primary（+hover、soft、fill、on-primary）/ danger / warn / success / info（各带 soft）。
- 阴影三级 `--shadow-sm/md/lg`（中性黑投影，无 inset 高光）；圆角 `--radius-control:10px / card:14px / pill`；间距 `--space-1~6`；动效 `--duration-fast:180ms` + `--ease-standard`。
- UnoCSS（`uno.config.ts`）把上述变量映射为原子类，另有 `ui-panel / ui-title / ui-subtle` 三个快捷类；公共原语 `UiPanel / UiSectionTitle / UiStatusPill`。
- Element Plus 通过官方 CSS 变量方式覆盖（`--el-*` 映射 + `color-mix` 推导 light-3~9 档），按钮/复选/开关/分页/日期已接 `--c-primary-fill`。

**结论：token 层「保证不错」，但无表达层**——0 渐变、0 纹理、0 展示字体、0 backdrop-filter（对照词光：渐变 37 / 毛玻璃 17 / keyframes 19，见 `docs/visual-gap-analysis-vs-word-atlas.md` §2）。

### 2.2 主题系统【事实】

- 8 套 palette（`themePalette.ts`：fresh-green 默认 + serene-blue / soft-violet / mint-teal / charcoal / orange / rose / amber），每套浅深两版，id 持久化在 localStorage（**id 不可改名**）。
- 四处联动：`main.css`（变量定义）↔ `themePalette.ts`（选择/持久化）↔ `index.html` BOOT_PALETTES（首屏防闪）↔ `ThemePaletteSection.vue`（设置页 UI）。
- 深色主题是浅色的「直接反转」（同结构换深值），无独立「夜读」气质。
- 正文对比度按 WCAG 2.2 AA 校验（themePalette.ts 头注释）。

### 2.3 字体【事实】

- `body` 字体栈以 `--font-ielts`（Arial）开头——**全局正文都在用机考字体**；`--font-ielts` 的本意是雅思试卷标准字体（官方中文站：Arial 11 号），应只用于机考正文（`.exam-text` 类已存在）。
- 无展示字体：全站标题与正文同族同字重，层级只靠 `text-5xl font-bold` 与 `text-muted` 两档。
- `font-mono` 用于音标与数字，`tabular-nums` 已在统计处使用。

### 2.4 Element Plus 使用【事实】

- 大量页面直用 `el-button round`（StudyCard、HomeView 等 20+ 处），观感为 EP 默认胶囊按钮。
- `el-dialog / el-card / el-input / el-tag` 已有基础圆角/边框对齐，但弹窗阴影、遮罩、进入动效仍是 EP 默认。
- 图标统一用 `@element-plus/icons-vue`（无混用，P1-5 已天然满足）。

### 2.5 动效【事实】

- 仅 1 组 keyframes（`anim-pop-in`）+ `card-3d / tilt-3d`（StudyCard 注释明确**不做 rotateY 翻面**，防眩晕——保留此决策）+ 路由 `page` 过渡（0.22s 淡入上移）。
- `prefers-reduced-motion` 已有守门（main.css L658-667、L687-691）。
- 缺：评分反馈、任务完成（落印）、进度、图片加载淡入、列表 stagger、弹窗弹簧曲线。

### 2.6 图片资源【事实】

- 3608 全图（均 18.8KB，800px q65）+ 3592 缩略图（均 **1.8KB**，160px q55）——缩略图过度压缩，必然色带/糊边（`scripts/optimize-images.mjs` L21 `THUMB_QUALITY=55`）。
- `SceneImage.vue`：ElImage 封装，已有 lazy / zoomSrc / fallbackSrc / 失败 slot / 键盘预览；**缺**：加载淡入、稳定宽高比占位、品牌化失败兜底（现为纯文案 slot）。
- 图片仅出现在 3 处：StudyCard（背面）、WordDetailView、StatsView（帮助度列表）。27 个 view 中 24 个零图片。

### 2.7 布局与响应式【事实】

- App.vue：sticky 顶栏（backdrop-blur 已有）+ 7 项导航 + 主题切换；主内容 `max-w-6xl`（机考路由 `max-w-7xl`）。
- 页面普遍 `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-N` 自适应；未发现 `h-screen` 误用。
- 首页信息架构：统计面板 → 备考计划 → 7 个 QUICK_LINKS 网格 → 周负荷/日历——功能完整但无主视觉、无品牌记忆点。

## 3. 问题清单（P0/P1/P2）

| # | 级别 | 问题 | 证据位置 |
| --- | --- | --- | --- |
| A1 | P0 | 无设计概念与品牌叙事，token 只保证「不错」不保证「好看」 | main.css 全文 |
| A2 | P0 | 全局正文使用机考 Arial，无展示字体、无排版层级谱系 | main.css L490-494 |
| A3 | P0 | 零质感表达：无纸纹、无环境光、无 inset 高光、无毛玻璃层次 | main.css |
| A4 | P0 | 图片曝光率 3/27 页面；缩略图 1.8KB 过压 | optimize-images.mjs L21 |
| A5 | P0 | 深色主题为浅色直接反转，无「夜读墨色」独立设计 | main.css L66-92 |
| A6 | P1 | EP 默认观感：round 胶囊按钮遍布、弹窗/标签/输入未品牌化 | 各 view 模板 |
| A7 | P1 | 动效谱系缺失：评分、完成、进度、图片加载、列表均无过渡 | StudyCard / StatsView |
| A8 | P1 | 首页无主视觉区，统计与入口平铺，无「今天该做什么」的视觉引导 | HomeView.vue |
| A9 | P1 | 统计页全部以数字+表格呈现，无热力图/环形进度等成就可视化 | StatsView.vue |
| A10 | P2 | 空状态多为一句「暂无数据」文案，无设计化空状态 | 各 view |
| A11 | P2 | SceneImage 无加载淡入与宽高比占位，图片加载可能引起布局跳动 | SceneImage.vue |

## 4. 业务红线（重构中不可触碰）

1. **机考正文字体**：`--font-ielts: Arial` 及 `.exam-text` 体系保留（官方试卷标准）。
2. **SRS / 考试评分 / Dexie 表结构 / 备份恢复 / 音频播放逻辑**：零改动。
3. **palette id 不可改名**（localStorage 契约）；主题切换能力保留（四处联动同步改）。
4. **StudyCard 不做 rotateY 3D 翻面**（防眩晕，既有决策）。
5. **图片/音频署名与授权**（AUDIO_CREDITS、image-manifest）不动。
6. **测试基线 B 档**：业务逻辑改动必须带测试；纯视觉改动以 lint + type-check + test + build 验证（AGENTS.md：不手工开浏览器）。
7. **A/B 图像实验分组**（experiment.json）不碰。

## 5. 设计方向（已确认）

**现代东方书院 · 山水词笺**（Contemporary Oriental Editorial Design）：温润纸色基底 + 墨色文字 + 黛青主色 + 朱砂/金棕/玉/湖低饱和辅助色；宋画留白 → 页面空间秩序；题签/印章 → 标签与完成态；书册 → 卡片与详情布局。传统文化提供设计思想，不做贴皮装饰。

## 6. 待运行验证项【待验证】

- V1：8 套新 palette 在浅/深两模式下正文与主色对比度实测（≥4.5:1）。
- V2：纸纹点阵在 1440/1280/1024/768/390/360 六档视口下的性能与观感；`pointer:coarse` 关闭是否生效。
- V3：EP 弹窗/日期面板在深色主题下的边框与阴影。
- V4：缩略图重压（q75-80）后的实际体积与画质抽样。
- V5：`prefers-reduced-motion` 下全站动效降级完整性。
- V6：构建产物体积不显著增长（不引入新运行时依赖）。
