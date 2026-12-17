# Picto 设计系统 · 现代东方书院

> 版本：2.0 · 2026-12-16
> 设计主题：**Contemporary Oriental Illustrated Editorial · 现代东方博物志 · 山水词笺**
> 品牌表达：以词入境，一词一景。
> 完整执行规范见 [`docs/oriental-ui-design.md`](./oriental-ui-design.md)；本文保留基础 Token、约束与阶段验收记录。

## 1. 设计概念

**纸为底，墨为文，青为骨，砂为印。**

| 传统文化元素 | 数字界面转译 | 落点 |
| --- | --- | --- |
| 宋画留白 | 页面空间秩序、视觉重心 | 排版谱系 + 页面结构 |
| 宣纸 | 温润纸色基底 + 静态点阵肌理 | `body` 背景（双层径向渐变，零动画） |
| 水墨 | 三级文字灰阶（ink / ink-2 / ink-3） | `--c-text` / `--c-text-muted` / `--c-text-faint` |
| 书册 | 卡片与详情的书页编排层次 | `--radius-card/panel` + `--shadow-inset` 纸卡厚度 |
| 题签 | 章节眉标形态 | `.type-eyebrow`（小号、宽字距） |
| 印章 | 完成态/收藏态朱砂方章 | `.seal` + `anim-seal-in`（落印动效） |
| 传统色彩 | 黛青主色 + 朱砂/金棕/玉/湖辅助色 | palette 颜料体系 |
| 展卷 | 页面内容轻柔展开 | `anim-fade-up` / `anim-stagger` |

**明确禁止**：大面积高饱和中国红金、祥云龙纹灯笼贴皮、毛笔字体做正文、全胶囊按钮、毛玻璃滥用、超大衬线标题满屏。

## 2. 色彩系统

### 2.1 纸墨基底（全站共享，palette 不覆盖）

| Token | 浅色（纸） | 深色（夜读墨色） | 用途 |
| --- | --- | --- | --- |
| `--c-bg` | `#F4F1E8` | `#151E1B` | 页面底色（暖纸 / 深墨绿） |
| `--c-surface` | `#FBF9F3` | `#1E2925` | 内容表面 |
| `--c-surface-muted` | `#EEEAE0` | `#25322D` | 次级表面 |
| `--c-text` | `#26312C` | `#EDE8DB` | 主文字（墨） |
| `--c-text-muted` | `#657068` | `#B5B8AC` | 次级文字 |
| `--c-text-faint` | `#858C82` | `#8D988D` | 辅助文字 |
| `--c-border` | `rgba(38,49,44,.14)` | `rgba(237,232,219,.14)` | 边框 |
| `--c-divider` | `rgba(38,49,44,.08)` | `rgba(237,232,219,.08)` | 分隔线 |

深色主题为独立设计的「夜读墨色」：深墨绿底 + 米墨文字 + 月色环境光（`--c-glow` 转冷绿），纸纹点阵反向变亮，非浅色反转。

### 2.2 颜料（8 套 palette，只换主色族）

默认 **黛青** `#31594C`（深色 `#91B5A0`）；另 7 套：湖蓝 / 紫藤 / 青瓷 / 玄墨 / 赭石 / 胭脂 / 金棕。全部低饱和，正文与主色对比度按 WCAG 2.2 AA 校验（≥4.5:1，正文 ≥7:1）。palette id 是 localStorage 契约不可改名。

### 2.3 东方辅助色（语义）

| Token | 浅色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `--c-cinnabar` | `#B44D3B` | `#D17B67` | 朱砂：印章、重要强调、危险 |
| `--c-ochre` | `#AD8953` | `#C4A573` | 金棕：警告、辅助 |
| `--c-jade` | `#6F8A7A` | `#8BA396` | 玉：柔和成功 |
| `--c-lake` | `#52707A` | `#8FA8B0` | 湖：信息 |
| `--c-glow` | `rgba(214,190,140,.16)` | `rgba(120,150,132,.08)` | 纸面顶部环境光 |

语义色映射：success=主色族、danger=朱砂、warn=金棕、info=湖——「换主题只换颜料，不换纸墨」。

## 3. 字体系统

| 角色 | 字体栈 | 用途 |
| --- | --- | --- |
| Display | `Georgia → Noto Serif SC → Songti SC` 衬线 | 品牌标题、**英文单词本体**（`.type-word`） |
| Body | 系统 UI 无衬线（PingFang/YaHei/Noto Sans） | 正文、交互控件 |
| IELTS | `Arial`（官方试卷标准） | **仅机考正文**（`.exam-text`） |
| Numeric | 等宽 + `tabular-nums` | 统计数字 |

排版谱系（`main.css` §6，全局类）：

| 类 | 尺寸 | 用途 |
| --- | --- | --- |
| `.type-display` | `clamp(30px,4.2vw,46px)` 衬线 | 品牌级展示 |
| `.type-h1` | `clamp(24px,3vw,32px)` 衬线 | 页面主标题 |
| `.type-h2` | 17px/600 | 内容区域标题 |
| `.type-eyebrow` | 11px/600/0.14em 宽字距 | 题签式章节标签 |
| `.type-lede` | 15px muted `max-65ch` | 导语正文 |
| `.type-word` | 衬线 + 负字距 | 单词本体（视觉中心） |
| `.type-numeric` | mono + tabular | 统计数字 |

不加载任何网络字体（全部系统字体栈，零首屏成本）。标题使用 `text-wrap: balance`，正文 `text-wrap: pretty`。

## 4. 纸张质感与阴影

- **纸纹**：`body` 双层径向渐变点阵（14px/22px 双周期错位）+ 顶部环境光，`background-attachment: fixed` 静态绘制零重绘；`pointer: coarse`（触屏）自动关闭点阵只留环境光。
- **深色夜读质感**：点阵换米色低透明度、环境光转月色冷绿。
- **阴影五档**：`--shadow-xs/sm/md/lg`（墨色投影）+ `--shadow-inset`（纸面内高光，模拟纸卡厚度）。卡片优先用背景色差、边界、间距建立层级，不依赖阴影堆叠。

## 5. 圆角与间距

- 圆角五档：`xs 4px`（标签/装饰）· `control 8px`（输入/按钮）· `card 12px`（普通卡）· `panel 16px`（内容面板/弹窗）· `display 20px`（重点展示区）+ `pill`（仅进度条/状态点）。**不全局胶囊化按钮**。
- 间距：4/8/12/16/20/24/32/48（`--space-1~12`）。

## 6. 动效系统

| Token | 值 |
| --- | --- |
| `--duration-fast/normal/slow` | 120ms / 180ms / 240ms |
| `--ease-standard` | `cubic-bezier(0.2,0.8,0.2,1)` |
| `--ease-emphasized` | `cubic-bezier(0.2,1,0.3,1)` |
| `--ease-spring` | `cubic-bezier(0.34,1.3,0.5,1)` 轻弹簧 |

动效隐喻（全部 150–250ms 纪律内、服务状态变化）：

| 隐喻 | keyframes | 用途 |
| --- | --- | --- |
| 展卷 | `anim-fade-up` | 区块进场 |
| 落印 | `anim-seal-in` | 任务完成印章（轻缩放+微旋转，克制） |
| 点墨 | `anim-fade-in` | 图片加载完成淡入 |
| 翻页 | 路由 `page` 过渡 | 页面切换（0.22s 淡入上移） |
| 列表 stagger | `anim-stagger`（`--stagger-index` × 40ms） | 首屏列表逐项进场 |
| 墨线 | `el-progress` width 240ms standard | 进度平滑增长 |

`prefers-reduced-motion` 全站守门（`main.css` §10 通用 reset + 具名类清单）。StudyCard 翻面保持内容直切（防眩晕既有决策），用「点墨」过渡衔接。

## 7. Element Plus 品牌化

- 全量 `--el-*` 映射 `--c-*`（bg/fill/text/border/placeholder），圆角接 `--radius-control/xs`。
- 实心控件统一 `--c-primary-fill`（深色下保持深底浅字）；focus 态加 `--c-primary-soft` 光环。
- 弹窗：`--radius-panel` + `--shadow-lg` + 墨色遮罩 `rgba(21,26,23,.5)`；进入动效 240ms emphasized。
- 标签：`--radius-xs` 小圆角（题签形态）；表格表头用次级纸色；骨架屏纸色微光。

## 8. 消费方式

- **UnoCSS 原子类**：`text-cinnabar`、`bg-jade-soft`、`rounded-panel`、`font-display` 等（`uno.config.ts` 已映射全部 token）。
- **全局类**：`.type-*`、`.seal`、`.anim-*`、`.tilt-3d`（`main.css` 定义）。
- 组件内禁止写死色值（general-agents 10.1）；两套主题逐一验证（10.2）。

## 9. 验证清单

- [x] palette id 契约不变（`themePalette.test.ts` 通过——只断言 id 唯一与格式）
- [x] 机考正文字体保留（`--font-ielts` + `.exam-text`）
- [x] `prefers-reduced-motion` 守门覆盖新增全部 keyframes（4 处守门：通用 reset + 具名类）
- [x] 触屏设备自动关闭纸纹点阵（`pointer: coarse` 2 处）
- [x] `vue-tsc` 类型检查通过
- [x] oxlint + eslint 零告警
- [x] 487 单元测试全部通过（59 个文件）
- [x] 生产构建通过（2m25s，入口体积无异常增长；无新增运行时依赖）
- [x] 中文编码完整性抽查（批量替换脚本 utf8 无损坏）
- [x] 全站旧样式 token 清零：`rounded-2xl/3xl/xl/lg`、`divide-border`、`round` 按钮全部迁移
- [x] 3592 张缩略图重压至 q78（8.9MB 总量，画质色带问题修复）

## 10. Phase 2–4 页面实现与浏览器验收（2026-12-16）

### 10.1 核心页面（Phase 2）

- **全局布局 / 导航**（`App.vue`）：顶栏毛玻璃纸面改用主题感知的 `--shadow-inset`（原先写死白色内高光，深色下发灰）；sticky 悬浮、7 项导航 + 主题切换保持；路由 `page` 淡入上移过渡。
- **HomeView**：书册式主视觉 hero（题签眉标 + 衬线标题 + 唯一主操作 + 朱砂打卡印章），备考计划、功能入口、未来 7 天负载、打卡日历分层呈现；功能入口改为独立纸面卡（见 10.3 修复）。
- **StudyCard**：衬线单词本体为视觉中心；正反面内容直切 + 点墨淡入（不做 rotateY，防眩晕既有决策）；三档评分按钮（朱砂/纸面/黛青）+ 数字快捷键徽标，含义不只靠颜色区分。
- **SceneImage**：16:9 稳定占位零布局跳动、加载完成淡入、主题色「书页铭牌」失败兜底（朱砂/金棕/玉/湖按词条散列）、键盘可预览。
- **WordDetailView**：书页式主卡 + 场景图 + 学习状态描述 + 复习历史，统一 `type-word` / `anim-fade-up`。
- **StatsView**：进度环（新增 `UiProgressRing`）+ 数字墙 + 近 7 天跨域概览 + 历史周报迷你折线，全部基于真实业务数据。

### 10.2 全站推广与动效（Phase 3–4）

- 27 个 view 全部统一到 Design Tokens；阅读/考试页保持工具化高信息密度，学习页突出内容与场景图（未强制同一卡片模板）。
- 统一空状态/加载（骨架屏纸色微光）/错误状态；弹窗遮罩改墨色半透、进入改克制的 fade-up。
- 动效仅服务状态变化：展卷/落印/点墨/翻页/列表 stagger/墨线进度；`prefers-reduced-motion` 全站守门（浏览器实测 `animation-duration=0s`）。

### 10.3 浏览器实际检查发现并修复的问题

用真实 Chromium（Playwright，1440/390 视口 × 浅/深主题）跑全站截图与交互后，修复了三类代码审查看不出的问题：

1. **首页功能入口灰块**（`HomeView.vue`）：7 项入口在 `lg:grid-cols-6` 下末行剩 5 个空格，原 `gap-px` + 容器底色方案把空格渲染成灰块。改为每格独立 `border-border bg-surface` 卡片 + `gap-2`，空格落回纸面底色、hover 轻微抬升描边。
2. **UnoCSS 透明度修饰符失效**（`uno.config.ts`）：`bg-warn/10`、`border-warn/40`、`bg-danger/10` 等 15 处写在 `var(--c-*)` 颜色上的 `/alpha` 被 UnoCSS 静默丢弃、渲染成实色——机考「题库说明」变成深棕底灰字、打字错误高亮变成红底红字（不可读）。给全部语义色定义加入 `<alpha-value>` 占位符并用 `color-mix` 输出，`/10` 现正确得到 10% 透明度，无修饰符实色保持不变（浏览器实测 color 值一致）。
3. **深色对比度**（`BootOverlay.vue` / `App.vue`）：启动页 P 标写死白字 + 主色底（深色下主色变浅→白字糊），改用 `--c-primary-fill` + `--c-on-primary`；顶栏写死白色内高光改用主题感知的 `--shadow-inset`；PDF 生词高亮 `#facc15` 收敛为 `--c-highlight` token。

### 10.4 浏览器验收结果

- **路由覆盖**：22 个无参路由 × 浅/深两主题 = 44 次真实加载，`errors:[]`（控制台 + pageerror 全为零）；深色 `html.dark` 类正确激活，body 底色浅 `rgb(244,241,232)` / 深 `rgb(21,30,27)`。
- **核心页面截图审查**：首页品牌 hero、学习卡衬线词中心、统计页进度环/数字墙、深色统计页夜读对比度均通过；移动端 390px 无横向溢出、触摸目标尺寸合理。
- **交互回归**：学习卡「显示答案」正常揭示三档评分按钮；键盘按 `1` 评分后正确进入下一词；`prefers-reduced-motion: reduce` 下动画/过渡时长实测为 0s。
- **静态检查**：`vue-tsc` 类型检查通过；oxlint + eslint（src）零告警；487 单元测试通过；生产构建成功。

## 11. Token 保留 / 调整 / 废弃清单

- **保留**：`--c-bg/surface/text/primary` 等全部语义色名（组件契约）、`--font-ielts` 机考字体、palette id（localStorage 契约）、`.exam-text`、路由 `page` 过渡、reduced-motion 守门。
- **调整**：阴影从 3 档扩为 xs/sm/md/lg + inset 纸面高光；圆角从 10/14px 改为 4/8/12/16/20 五档；动效从 180ms 单档扩为 120/180/240ms 三档 + 弹簧曲线；正文从全局 Arial 改为现代无衬线；深色从浅色反转改为独立「夜读墨色」。
- **废弃**：`rounded-2xl/3xl/xl/lg`、`divide-border`、`el-button round` 胶囊按钮、机考字体用作全局正文、毛玻璃滥用与高饱和渐变。
- **新增**：东方辅助色（朱砂/金棕/玉/湖）、`.type-*` 排版谱系、`.seal` 印章、`anim-fade-up/seal-in/fade-in/stagger`、`--c-highlight`、UnoCSS `<alpha-value>` 支持层。
