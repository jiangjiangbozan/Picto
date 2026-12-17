# Picto vs 词光 Word Atlas：视觉差距全面深度分析

> 分析日期：2026-12-16
> 对比对象：`D:\personal-project\Picto`（Vue 3 + Element Plus + UnoCSS） vs `D:\personal-project\word-atlas`（React 19 + 全自绘 CSS 设计系统）
> 方法：通读双方设计 token、全局样式、核心组件源码与静态资源清单，所有结论均给出代码级证据；推断与事实分节标注。
> 结论遵循 `general-agents.md` 第 10 章（前端与交互）与第 12 章（先证据、后结论）约束。

---

## 0. 一句话结论（TL;DR）

**Picto 的图片资产并不输给词光（约 7200 张 vs 7298 张，量级相同），真正输掉的是三件事：**

1. **没有设计概念**——词光的每一个像素都在讲"纸墨图鉴 + 点亮星图"这一个故事，Picto 只有"Element Plus 默认外观 + 一个绿色主色"，是合规的工程样式，不是有主张的设计。
2. **图片曝光率极低**——7200 张图只在 3 个组件里出现（StudyCard / StatsView / WordDetailView），词光的 7298 张画是产品叙事本身（"一词一画"），出现在图鉴、学习、今日、星图等所有核心页面。
3. **视觉语言密度差一个数量级**——渐变 37 : 0、毛玻璃 17 : 0、keyframes 19 : 1、transition 54 : 10；词光有展示字体、纸张纹理、多层阴影、弹簧曲线，Picto 全部为零。

"干巴"不是资源问题，是**设计与曝光问题**，而这两个都可以低成本修。

---

## 1. 基本面对比

| 维度 | 词光 Word Atlas | Picto |
| --- | --- | --- |
| 技术栈 | React 19 + Vite + TS，**零组件库** | Vue 3 + Vite + Element Plus + UnoCSS |
| 全局样式 | `src/styles/app.css` **4284 行 / 82KB**，单文件设计系统 + 4 个分模块 CSS | `src/assets/main.css` 22.4KB，token 基建完整但表达层薄 |
| 图标 | lucide-react 全站统一细线图标 | @element-plus/icons-vue |
| 展示字体 | **Fraunces Variable 衬线可变字体**（做了 latin 子集化 + unicode-range，省 172KB） | 无（系统 sans 一把梭） |
| 图片资产 | 7298 原画（均 25.9KB）+ 7298 缩略图（均 9.8KB） | 3608 全图（均 18.8KB）+ 3592 缩略图（均 **1.8KB**） |
| 音频 | 英/美/例句×2 共 2.3 万个文件 + 24 个交互音效 + 7 种环境声 | 英/美发音（来自词光数据集，CC BY 4.0 已署名），无音效 |
| 页面数 | 5 个核心页（Today/Learn/Atlas/Practice/Me） | 27 个 view（功能远多于词光） |
| 产品叙事 | "一词一画，点亮雅思。学会一个，就点亮一颗星" | 无一句话叙事；首屏是统计面板 + 按钮网格 |

**第一个反直觉事实**：Picto 的图片数量与词光几乎完全同级（3608+3592≈7200 vs 7298×2）。差距不在"有没有图"，在图**出现在哪、以什么工艺呈现**。

**第二个反直觉事实**：Picto 的缩略图平均只有 **1.8KB**（词光 9.8KB），`optimize-images.mjs` 把缩略图压过了头，这个体积的 webp 必然出现色带与糊边——图在，但图已经不体面了。

---

## 2. 量化证据（样式密度对比）

对两边全局 CSS 做全量正则统计：

| 指标（全局 CSS 内出现次数） | word-atlas | Picto | 倍差 |
| --- | --- | --- | --- |
| `@keyframes` | 19 | 1 | 19× |
| `animation:` | 30 | ≈0 | — |
| `transition` | 54 | 10 | 5.4× |
| `gradient`（渐变） | 37 | 0 | **∞** |
| `backdrop-filter`（毛玻璃） | 17 | 0 | **∞** |
| CSS 自定义属性 `--*` | 621 | 379 | 1.6× |
| 全局 CSS 行数 | 4284 | ≈700 | 6× |

Picto 的 379 个变量里绝大多数被"多套主题色预设"（serene-blue / soft-violet / mint-teal…，每个浅深各一套）占用；词光的 621 个变量里有完整的多级文字色（`--ink` 到 `--ink-4`）、五个"博物志颜料"族（terra/ochre/sage/sky/plum 各带 `-soft` 变体）、多级阴影与两条动效曲线。**token 数量接近，但 token 的"表达谱系"完全不同。**

---

## 3. 逐维度深度对比

### 3.1 设计概念与叙事（差距的根源，权重最高）

**词光的做法**（`app.css` 第 1 行即声明）：

```css
/* Word Atlas — design system
   Paper, ink and four field-guide pigments, matched to the illustration palette. */
```

"纸、墨、四种博物志手册颜料，与插画调色板匹配"——这是一个**可以指导每一个视觉决策的概念**：

- 背景是纸：`--paper: #f6f1e7` 象牙纸色 + `body::before` 双层径向渐变点阵模拟纸张颗粒（静态图样，移动端 `pointer: coarse` 自动关闭避免性能损耗，注释写明"避免每帧 SVG feTurbulence 栅格化"）；
- 背景有光：`body` 顶部一束 `radial-gradient(1200px 560px …)` 的暖金辉光（`--glow`），呼应"词光=光"的品牌词；
- 强调色不是"选个好看的"，而是"颜料"：terra 赭红 / ochre 赭黄 / sage 灰绿 / sky 天青 / plum 梅紫，与 7298 张插画的调色板同源，所以**图放在任何 UI 上都像同一本书里的插图**；
- 学习进度的隐喻是"点亮"：星图里每颗星的亮度直接映射记忆状态（`isMastered → 2 : 1 : 0` 三档亮度），HUD、日历、热力图全部复用"点亮"语言。

**Picto 的现状**：`main.css` 的 token 体系（`--c-*`、`--shadow-*`、`--radius-*`、`--space-*`、WCAG AA 对比度校验）**工程质量其实高于多数同类项目**，但它只回答了"怎么不写错样式"，没回答"我们要给人看什么"。首屏是一张统计面板 + 7 个入口按钮的网格（`QUICK_LINKS`），每个入口只有文字——功能完整，但没有任何一个元素让人"记得住"。

**差距本质**：词光先有"这本书长什么样"的答案，再写 CSS；Picto 先有正确的 token，但没有答案可写进 CSS。

### 3.2 排版系统（"高级感"的第一来源）

词光的排版三件套：

```css
.display  { font-family: var(--serif); font-weight: 600;
            font-size: clamp(30px, 4.6vw, 52px); line-height: 1.12;
            letter-spacing: -0.02em; font-variation-settings: "opsz" 120;
            text-wrap: balance; }
.eyebrow  { font: 600 11.5px/1.2 var(--sans); letter-spacing: 0.14em;
            text-transform: uppercase; color: var(--ink-3); }
.lede     { color: var(--ink-2); font-size: 16px; max-width: 56ch; text-wrap: pretty; }
```

- **衬线展示字体** Fraunces 用于大标题与单词本词（可变字体连光学尺寸轴 `opsz` 都调了），正文用系统 sans，`--serif` 栈里给中文配了宋体兜底（Songti SC / Noto Serif SC）——"单词是大字印刷的标本，界面是小字注释"的图鉴感主要由此而来；
- **四级灰度文字**（`--ink` ~ `--ink-4`）让页面天然有信息层次；
- `text-wrap: balance` / `pretty`、`font-feature-settings: "kern","palt"`、`::selection` 定制、kbd 键帽双层边框——微工艺密度极高。

**Picto 现状**：标题与正文同字体同字重，只有 `text-5xl font-bold` 与 `text-muted` 两档；`StudyCard` 正面的单词 `text-5xl font-bold` 已经是全站最大的字，但没有衬线、没有负字距、没有 clamp 流式缩放，观感是"网页上的大字"而非"卡片上的印刷词"。

### 3.3 色彩与质感（渐变 / 纹理 / 阴影 / 毛玻璃）

词光的"物感"配方（全部是纯 CSS，零图片、零运行时成本）：

| 手法 | 词光实现 | Picto 现状 |
| --- | --- | --- |
| 纸张颗粒 | `body::before` 双层 0.65px 径向渐变点阵，12px/18px 双周期错位 | 无 |
| 顶部辉光 | body 背景 `radial-gradient` + `--glow: rgba(255,200,110,.26)` | 无（0 处渐变） |
| 卡片阴影 | 三级阴影；默认档含 `inset 0 1px 0 rgba(255,255,255,.7)` **内高光**模拟纸卡厚度 | 三级阴影为普通投影 |
| 颜料族 | 5 个强调色各带 `-soft` 背景/`-ink` 文字变体，主题切换整体换纸墨色 | 语义色固定、换 palette 只换主色 |
| 毛玻璃 | 17 处 `backdrop-filter`（topbar、弹层、 Sheet） | 0 处 |
| 半透明描边 | `--line: rgba(26,32,53,.1)` 随纸墨色变化 | `--c-border` 固定浅灰绿 |

值得强调：词光的暗色主题不是"换个深色值"，而是**整套"夜读纸墨"**（`--paper: #0d1120` 深蓝夜色 + `--ink: #f2ebdd` 米墨色 + 点阵纹理反向变亮），纸纹 opacity 从 0.45 降到 0.35——两套主题各自成立。Picto 的 `.dark` 变量结构相同但表达同源，暗色下同样"平"。

### 3.4 动效系统

词光：

- 两条曲线令牌：`--ease: cubic-bezier(0.2,0.8,0.2,1)` 与 **`--spring: cubic-bezier(0.34,1.4,0.5,1)`**（1.4 超调的弹簧感，用于点亮、翻卡、选中）；
- 19 组 keyframes 覆盖：星星闪烁、粒子飘散、进度环、Toast 升起、Sheet 弹出等；
- `prefers-reduced-motion` 全站守门（Galaxy 组件首行即检测），动效是"可关闭的增强"，不是装饰。

Picto：1 个 keyframes、10 处 transition、单一 `--ease-standard` 曲线；评分按钮有 `hover:-translate-y-0.5` 微动效（方向正确），但翻面是内容直切（`StudyCard` 注释明确"不做 rotateY 3D"防眩晕——动机合理，但**缺少替代的状态过渡**，视觉上等于"闪变"）。

注意：`general-agents.md` 10.10 要求"动效克制 150–250ms，只用于状态变化与层级切换"。词光的系统恰好符合这条纪律（它的动画基本都是状态切换驱动），Picto 补齐的是**缺失**而不是加装饰，二者不冲突。

### 3.5 图片策略：同样 7200 张图，两种命运

**词光：图片即产品。**
- "一词一画"写进 slogan、OG 卡、应用商店文案；
- `Illustration.tsx` 是全站标准件：`loading="lazy" decoding="async"`、加载中不塌陷（onLoad 后才加 `is-loaded` 淡入）、**失败时降级为"印刷铭牌"**——双层内框 + `color-mix(in oklab, var(--hue) 14%)` 顶光渐变 + 按词条首字母排版的 plate，连兜底都是设计品；
- `Atlas` 图鉴页、`Learn` 词卡、`Today`、星图、分享卡片全部消费同一图片资产。

**Picto：图片是词条的一个可选字段。**
- 7200 张图只在 3 处出现：`StudyCard.vue`（学习卡背面）、`StatsView.vue`（统计页）、`WordDetailView.vue`（详情页）；27 个 view 中的 24 个完全没有图片；
- 首页今日卡、词书中心、打字、听写、同义词、错题本——全是纯文字界面；
- 缩略图 1.8KB 过度压缩，视觉上"有图 ≈ 没图"；
- `SceneImage` 有 fallback（文案占位），但它是"诚实占位"而非"设计占位"。

**差距本质**：词光把图当"第一公民"（每页可见），Picto 把图当"附录"（三个页面可见）。图片资产近乎相同的前提下，用户感知的"图丰富度"却天差地别——**曝光密度决定感知**。

### 3.6 组件形态：自绘系统 vs 组件库默认值

- 词光零依赖自绘：`.btn` 家族（btn-primary/btn-terra/btn-sage/btn-ghost/**btn-glass**）、`.chip` 家族（chip-level/chip-status/chip-btn）、`.segmented` 分段控件、`.topbar`、`.icon-btn`、kbd……每个控件都是设计系统的一员；
- lucide 图标全站统一 1.7 线宽、19px 尺寸；
- Picto 大量直用 `el-button / el-tag / el-input / el-select / el-date-picker` 默认样式：圆角 `round`、默认灰底、默认 hover——与任何 Element Plus 后台管理系统同貌。规范 10.1 说"优先用框架组件"没错，但它的完整语义是**样式经语义 token 与主题配置统一定制**——这一步 Picto 只做了换主色，没做形态定制，所以"合规但平庸"。

### 3.7 标志性瞬间（用户"记得住"的来源）

| 词光 | 实现 | 成本 |
| --- | --- | --- |
| 开屏粒子汇聚 Logo | `Splash.tsx`：canvas 采样 logo 亮像素作粒子目标点，五色透明度分层 | 中 |
| 词汇星图 | `galaxy/`：WebGL2 渲染 7298 词按 19 话题成星，亮度=掌握度，拖转缩放，不支持则降级 | 高（iOS 版用 Metal 重写） |
| 打卡热力图 / 进度环 | `Heatmap.tsx` / `Ring.tsx` 小组件 | 低 |
| 环境声 | 雨/海/林/篝火/咖啡馆 7 种 + 读词自动压低音量（duck） | 低-中 |

Picto 对应物：功能更全（考试倒计时、周负荷、打卡日历都有），但全部以"数字 + 表格/日历"呈现，没有一个是**视觉化的记忆成就**。"学过 3000 词"对用户是数字，"点亮了 3000 颗星"是成就——同样的数据，不同的体验层级。

### 3.8 感官维度

词光有交互音效（24 个 sfx 文件：翻卡、答对、点亮）+ 7 种环境声 + 发音；Picto 只有词条发音。听觉反馈是"页面活性"的隐形来源，这也是用户说"干巴"的隐性成分。

---

## 4. 根因归纳

1. **叙事缺位（P0 根因）**：没有一句话设计概念，token 只能保证"不错"，不能保证"好看"。
2. **资产闲置（P0 根因）**：7200 张图曝光在 3/27 个页面；词光用同样量级的图撑起整个产品人格。
3. **表达层缺失（P1 根因）**：token 完备但没人消费它去造"物感"——零渐变、零纹理、零展示字体、组件库裸奔。
4. **微工艺密度低（P1 根因）**：词光的 CSS 行数是 Picto 的 6 倍，多出来的每一行都在处理"selection 颜色、kbd 边框、图片淡入、reduced-motion"这类看不见但摸得着的细节。

---

## 5. 改进路线图（P0 / P1 / P2）

> 原则：不违反 `general-agents.md`——样式走语义 token 与主题配置（10.1）、动效 150–250ms 且服务状态变化（10.10）、浅深两主题逐一验证（10.2）、无障碍不回退（10.16）。

### P0（低成本 · 决定性 · 1–2 天量级）

| # | 动作 | 落点 | 对标 |
| --- | --- | --- | --- |
| P0-1 | **确立设计概念**：给 Picto 一句话叙事（建议方向："单词标本册"——与既有 7200 张场景图呼应：图是场景、词是标本、学习是收集标本入册） | 写入 `main.css` 头注释 + PRD | 词光"纸墨图鉴" |
| P0-2 | **氛围三件套进 token**：body 顶光渐变（`--glow`）、静态点纹纸理（`::before`，`pointer: coarse` 与 `prefers-reduced-motion` 关闭）、阴影加 inset 内高光档 | `main.css`（纯 token 层，组件零改动） | 3.1 / 3.3 |
| P0-3 | **排版层**：`--font-display` 栈（含中文宋体兜底）+ `.display / .eyebrow / .lede` 三个全局类 + `--ink` 四级文字灰 | `main.css` + HomeView/StudyCard 标题替换 | 3.2 |
| P0-4 | **图片曝光铺开**：词书中心词条列表、听写确认页、同义词组页、错题本条目、首页今日卡接入 `SceneImage` 缩略图（lazy + aspect-ratio 占位） | 5 个 view | 3.5 |
| P0-5 | **缩略图重压制**：`optimize-images.mjs` 把 thumbs 从 1.8KB 提到 6–10KB 一档 | 脚本参数 | 3.5 |

### P1（系统化 · 3–5 天量级）

| # | 动作 | 落点 | 对标 |
| --- | --- | --- | --- |
| P1-1 | **动效令牌**：新增 `--spring` 曲线；翻卡淡入+轻微位移（≤200ms）、评分按钮按压回弹、页面路由过渡、列表 stagger ≤ 250ms；全站过 `prefers-reduced-motion` | `main.css` + StudyCard/router | 3.4 |
| P1-2 | **Element Plus 形态定制**：el-button/el-tag/el-input 全量映射 `--c-*` / `--radius-*` / `--duration-*`，消灭默认观感（一次性主题配置，符合规范 10.1） | 统一覆盖文件 | 3.6 |
| P1-3 | **图片工艺升级**：`SceneImage` 增加加载淡入、失败"铭牌"式设计兜底（按词首字母 + 颜料色，参照词光 plate）、详情页 thumb→全图切换 | SceneImage.vue | 3.5 |
| P1-4 | **成就可视化**：热力图（词光 Heatmap 同构）+ 环形进度 Ring 接入统计页与学习页 | 新组件 | 3.7 |
| P1-5 | 图标统一到 lucide 线宽/尺寸规范（或全站统一 element icons 密度），消灭混用 | 全局 | 3.6 |

### P2（加分项 · 按需）

| # | 动作 | 说明 |
| --- | --- | --- |
| P2-1 | 交互音效：翻卡/评分/点亮 3–6 个轻音效 + 静音开关（词光 sfx 模式，含读词时压低音量） | 感官维度 |
| P2-2 | 词汇星图/收集册：canvas（非 WebGL）按话题组织已学词，亮度=掌握度；Picto 功能面大，此物做"词汇收集成就"即可，不必对标 WebGL 全量星图 | 3.7 |
| P2-3 | 品牌 OG 分享卡 + PWA 图标按新概念重绘 | 传播 |
| P2-4 | 环境声（低优先，学习工具非必需） | 3.8 |

---

## 6. 可直接借鉴的工程细节清单（词光源码证据）

1. **字体子集化**：`fonts.css` 只装 latin 子集 + `unicode-range`，注释标明省 172KB；中文界面字体走系统栈不加载。
2. **静态纸纹替代 SVG filter**：`body::before` 双层径向渐变点阵，注释明确"避免每帧 feTurbulence 栅格化"，触屏设备直接 `display:none`。
3. **图片防塌陷**：`Illustration` 用 state 机（loading/ok/error），onLoad 后才加 `is-loaded` 淡入，避免布局跳动；`lazy` + `async decoding`。
4. **设计化兜底**：图片失败→按 topic 取色相的"铭牌"版式（`HUES` 六色轮换 + `--len` 控制字号），兜底本身是设计。
5. **reduced-motion 守门**：Galaxy 首行 `matchMedia("(prefers-reduced-motion: reduce)")`。
6. **布局缓存**：`layouts = new WeakMap<object, GalaxyLayout>()`，星图布局只算一次。
7. **首屏主题防闪**：`index.html` 内联脚本在首帧前读 localStorage 设 `data-theme`（Picto 的 theme.ts 建议核对是否同样在首帧前生效）。
8. **数据分片 + 预载**：`entries` 73 个分片 JSON，`index.json` preload；Picto 若日后扩词条可参考。
9. **CSS 分模块**：`app.css`（主系统）+ `lookup.css / placement.css / me-extras.css`（低频页面单独加载）——单文件 4284 行但按需拆分。

---

## 7. 结论

词光"好看、图多"的表象下是三件可复制的事：**一个贯穿一切的设计概念、图片资产的全站曝光与工艺化呈现、一个 token 驱动的表达层（字体/质感/动效/微工艺）**。Picto 在工程规范、功能完整度、图片资产存量上并不落后（部分更强：功能 27 个 view、token 有 WCAG 校验、图片量级持平），差距集中在**设计叙事与视觉表达**两件事上，且全部可以通过 `main.css` token 层 + 少量组件改造低成本补齐——按第 5 节 P0 执行即可获得第一轮肉眼可见的档位提升。

---

### 附：证据索引

- 词光设计系统：`word-atlas/src/styles/app.css`（L1-260 token/base、4284 行总量）、`fonts.css`
- 词光组件：`ui/Illustration.tsx`（铭牌兜底）、`ui/Ambience.tsx`、`ui/Splash.tsx`（粒子开屏）、`galaxy/Galaxy.tsx`（星图）、`index.html`（防闪脚本）
- 词光资源：`public/atlas/{img,thumb,audio,entries}`、`public/sfx`、`public/brand`
- Picto 现状：`app/src/assets/main.css`（token+palette）、`app/src/components/study/StudyCard.vue`、`app/src/views/HomeView.vue`（QUICK_LINKS）、图片引用仅 `StudyCard/StatsView/WordDetailView` 三处
- 资源统计：Picto `public/assets/images` 全图 3608 张·均 18.8KB / 缩略图 3592 张·均 1.8KB；词光 img 7298 张·均 25.9KB / thumb 7298 张·均 9.8KB；词光 public 总量 633.9MB
- 样式密度统计见第 2 节表格（Select-String 全量正则计数）
