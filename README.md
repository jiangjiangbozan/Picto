# Picto · 雅思词汇场景记忆与听读训练工具

一款帮助 IELTS Academic 备考者把难记词汇转化为可视化场景线索，并通过主动回忆和间隔复习巩固记忆的个人学习工具（Web 优先、Local-first、本地数据优先）。

> 非官方 IELTS 软件，不承诺 Band 成绩或提分效果；学习数据只存本机浏览器，不上传。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `PRD-雅思词汇学习工具-v0.5.md` | 产品需求基线（开发执行依据，第 10 章为里程碑计划） |
| `general-agents.md` | 跨项目公共工程规范（第 1–15 章按硬规则执行） |
| `app/` | Vue 3 前端（TS + Vite + Pinia + Dexie + UnoCSS + Vitest），见 `app/AGENTS.md` 与 `app/docs/architecture.md` |

## 当前进度（2026-12-02）

- [x] 第 1 周·第一阶段：项目初始化、60 词原创词包（环境与可持续发展主题）、首页、卡片正反面、Dexie 存储、SimpleSrsV1、会话中断恢复、SRS/队列/词包/事务测试
- [x] 第 2 周·第二阶段：16 张 AI 场景图（待人工审核）+ 60 条助记、A/B 图像对照实验分组、图片帮助度反馈、打卡统计（连续天数/日历热力图）、7 日负载预览、JSON 导出/导入与设置页、暂停新词与计划休息日
- [x] 第 3 周·第三阶段：词汇 TTS 听写（单词/语境/词-句-词三种模式、严格模式每段仅一次、答案归一化判分）、听写独立统计（不计入 SRS）、备份升级含听写记录

## 快速开始

```bash
cd app
npm install        # .npmrc 中的 legacy-peer-deps 是为规避 npm 10 arborist 缺陷，升级 npm ≥ 11 后可移除
npm run dev        # 本地开发（Vite 开发服务器）
npm run test:unit  # 单元测试
npm run lint && npm run type-check && npm run build   # 静态门禁 + 生产构建
```

## 内容与版权

词包为原创整理，AI 生成内容标记 `source: ai` 且未经人工审核前不标记 `accepted`；不使用商业词书、真题、官方字样宣传；公开分发前需核验全部数据许可（PRD 2.3 / 5.2）。
