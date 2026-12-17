<script setup lang="ts">
/**
 * 首页「择一门而入」目录。
 *
 * 版式随「长卷」适配：不再是高大的纵向堆叠（会顶破卷高），
 * 改为横向并置——甲级图版在左、乙级索引在右、丙级书目作底栏，
 * 使整块内容在视口高度内一次展全，契合手卷横向阅读的节奏。
 *
 * 视觉层级不变（甲图版 / 乙索引 / 丙书目），功能与跳转全部保留。
 * 图版可 3D 悬浮：指针悬停时整卡轻微侧倾，图随卡产生纵深。
 */
import { RouterLink } from 'vue-router'
import EntryPlates from './EntryPlates.vue'

interface CatalogueEntry {
  path: string
  title: string
  description: string
  index: string
  accent: string
  /** 图版种类：books 词书 / exam 机考 / writing 听写 / synonym 同义 */
  plate: 'books' | 'exam' | 'writing' | 'synonym'
}

/** 丙级书目行是纯文字入口，不需要颜料与插画。 */
interface FolioEntry {
  path: string
  title: string
  description: string
  index: string
}

defineProps<{
  /** 甲级：图版主入口 */
  feature: CatalogueEntry
  /** 乙级：索引行入口 */
  index: readonly CatalogueEntry[]
  /** 丙级：书目行入口 */
  folio: readonly FolioEntry[]
}>()
</script>

<template>
  <div class="catalogue">
    <div class="catalogue-main">
      <!-- 甲 · 图版 -->
      <RouterLink
        :to="feature.path"
        class="plate-entry"
        :style="{ '--entry-accent': `var(${feature.accent})` }"
      >
        <div class="plate-entry-art">
          <EntryPlates :kind="feature.plate" large />
        </div>
        <span class="plate-entry-shade" aria-hidden="true"></span>
        <span class="plate-entry-no" aria-hidden="true">图版 {{ feature.index }}</span>
        <span class="plate-entry-body">
          <span class="plate-entry-title">{{ feature.title }}</span>
          <span class="plate-entry-desc">{{ feature.description }}</span>
        </span>
        <span class="plate-entry-arrow" aria-hidden="true">→</span>
      </RouterLink>

      <!-- 乙 · 索引行 -->
      <div class="index-list">
        <RouterLink
          v-for="item in index"
          :key="item.path"
          :to="item.path"
          class="index-row"
          :style="{ '--entry-accent': `var(${item.accent})` }"
        >
          <span class="index-thumb">
            <EntryPlates :kind="item.plate" />
          </span>
          <span class="index-text">
            <span class="index-head">
              <span class="index-no type-folio">{{ item.index }}</span>
              <span class="index-title">{{ item.title }}</span>
            </span>
            <span class="index-desc">{{ item.description }}</span>
          </span>
          <span class="index-arrow" aria-hidden="true">›</span>
        </RouterLink>
      </div>
    </div>

    <!-- 丙 · 书目行 -->
    <nav class="folio-list" aria-label="其他功能入口">
      <RouterLink
        v-for="item in folio"
        :key="item.path"
        :to="item.path"
        class="folio-row"
      >
        <span class="folio-no type-folio">{{ item.index }}</span>
        <span class="folio-title">{{ item.title }}</span>
        <span class="folio-desc">{{ item.description }}</span>
        <span class="folio-arrow" aria-hidden="true">→</span>
      </RouterLink>
    </nav>
  </div>
</template>

<style scoped>
/* ══ 主区：图版在左、索引在右 ══ */
.catalogue-main {
  display: grid;
  grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr);
  gap: clamp(18px, 2.4vw, 32px);
  align-items: stretch;
  perspective: 1200px;
}

/* ══ 甲 · 图版主入口 ══ */
.plate-entry {
  position: relative;
  display: block;
  min-height: 280px;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  /* 绢地：图版裱在绢面上；全部由语义变量派生，深浅主题自适应 */
  background-color: var(--c-surface);
  background-image:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--c-paint-gold) 22%, transparent) 0 0.5px, transparent 0.9px),
    radial-gradient(120% 80% at 24% 0%, color-mix(in srgb, var(--c-surface) 65%, transparent), transparent 62%);
  background-size: 23px 19px, auto;
  text-decoration: none;
  isolation: isolate;
  transform-style: preserve-3d;
  transition:
    transform var(--duration-normal) var(--ease-standard),
    box-shadow var(--duration-normal) var(--ease-standard);
}
.plate-entry:hover {
  transform: translateY(-3px) rotateX(2.5deg) rotateY(-2.5deg);
  box-shadow: var(--shadow-md);
}
.plate-entry-art {
  position: absolute;
  inset: 0;
  transition: transform var(--duration-slow) var(--ease-standard);
}
.plate-entry:hover .plate-entry-art {
  transform: scale(1.04) translateZ(12px);
}
/* 底部压暗：题名始终可读（墨色压暗在两套主题下都成立，因为图版本身带纸/墨底） */
.plate-entry-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--c-paint-dai) 0%, transparent) 34%, color-mix(in srgb, var(--c-paint-dai) 52%, transparent) 78%, color-mix(in srgb, var(--c-paint-dai) 78%, transparent) 100%);
}
.plate-entry-no {
  position: absolute;
  top: 16px;
  left: 18px;
  padding: 5px 9px;
  border: 1px solid var(--c-border);
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-surface) 84%, transparent);
  color: var(--c-text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.14em;
}
.plate-entry-body {
  position: absolute;
  left: 22px;
  right: 22px;
  bottom: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.plate-entry-title {
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.02em;
  color: var(--c-paint-rice);
  text-shadow: 0 2px 18px color-mix(in srgb, var(--c-paint-dai) 70%, transparent);
}
.plate-entry-desc {
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-on-ink-muted);
}
.plate-entry-arrow {
  position: absolute;
  right: 20px;
  bottom: 22px;
  font-size: 22px;
  color: var(--c-paint-rice);
  transition: transform var(--duration-fast) var(--ease-standard);
}
.plate-entry:hover .plate-entry-arrow {
  transform: translateX(5px);
}

/* ══ 乙 · 索引行 ══ */
.index-list {
  display: flex;
  flex-direction: column;
  justify-content: center;
  border-top: 1px solid var(--c-divider);
}
.index-row {
  position: relative;
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  flex: 1;
  padding: 14px 4px 14px 16px;
  border-bottom: 1px solid var(--c-divider);
  text-decoration: none;
  transition: background-color var(--duration-fast) var(--ease-standard), transform var(--duration-fast) var(--ease-standard);
}
.index-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 2px;
  background: var(--entry-accent);
  opacity: 0.85;
}
.index-row:hover {
  background: var(--c-surface-muted);
  transform: translateX(3px);
}
.index-thumb {
  display: block;
  width: 92px;
  height: 62px;
  overflow: hidden;
  border-radius: var(--radius-xs);
  border: 1px solid var(--c-border);
  background: var(--c-surface);
}
.index-thumb :deep(svg) {
  width: 100%;
  height: 100%;
  transition: transform var(--duration-slow) var(--ease-standard);
}
.index-row:hover .index-thumb :deep(svg) {
  transform: scale(1.07);
}
.index-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.index-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.index-no {
  color: var(--entry-accent);
}
.index-title {
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--c-text);
}
.index-desc {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--c-text-muted);
}
.index-arrow {
  font-size: 20px;
  color: var(--c-text-faint);
  transition: transform var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard);
}
.index-row:hover .index-arrow {
  color: var(--entry-accent);
  transform: translateX(3px);
}

/* ══ 丙 · 书目行 ══ */
.folio-list {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: clamp(18px, 2.2vw, 26px);
  border-top: 2px solid var(--c-text);
}
.folio-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  grid-template-rows: auto auto;
  align-items: baseline;
  gap: 2px 10px;
  padding: 13px 16px 14px 2px;
  border-right: 1px solid var(--c-divider);
  text-decoration: none;
  transition: background-color var(--duration-fast) var(--ease-standard);
}
.folio-row:last-child {
  border-right: 0;
}
.folio-row:hover {
  background: var(--c-surface-muted);
}
.folio-no {
  grid-column: 1;
  grid-row: 1 / 3;
  align-self: center;
}
.folio-title {
  grid-column: 2;
  grid-row: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
}
.folio-desc {
  grid-column: 2;
  grid-row: 2;
  font-size: 12px;
  line-height: 1.5;
  color: var(--c-text-faint);
}
.folio-arrow {
  grid-column: 3;
  grid-row: 1 / 3;
  align-self: center;
  font-size: 15px;
  color: var(--c-text-faint);
  transition: transform var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard);
}
.folio-row:hover .folio-arrow {
  color: var(--c-primary);
  transform: translateX(4px);
}

@media (max-width: 1024px) {
  .catalogue-main {
    grid-template-columns: minmax(0, 1fr);
  }
  .plate-entry {
    min-height: 240px;
  }
  .plate-entry-title {
    font-size: 30px;
  }
  .index-list {
    border-top: 0;
  }
  .folio-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .folio-row:nth-child(2n) {
    border-right: 0;
  }
  .folio-row:nth-child(-n + 2) {
    border-bottom: 1px solid var(--c-divider);
  }
}

@media (max-width: 640px) {
  .plate-entry {
    min-height: 210px;
  }
  .plate-entry-body {
    left: 18px;
    right: 18px;
    bottom: 16px;
  }
  .plate-entry-title {
    font-size: 26px;
  }
  .plate-entry-desc {
    font-size: 12px;
  }
  .index-row {
    grid-template-columns: 64px minmax(0, 1fr) auto;
    gap: 12px;
    padding: 12px 2px 12px 12px;
  }
  .index-thumb {
    width: 64px;
    height: 48px;
  }
  .index-title {
    font-size: 17px;
  }
  .index-desc {
    font-size: 11.5px;
  }
  .folio-row {
    padding: 12px 10px 13px 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .plate-entry,
  .plate-entry-art,
  .index-thumb :deep(svg),
  .index-row,
  .index-arrow,
  .folio-arrow {
    transition: none;
  }
  .plate-entry:hover,
  .plate-entry:hover .plate-entry-art,
  .index-row:hover,
  .index-row:hover .index-thumb :deep(svg),
  .index-row:hover .index-arrow,
  .folio-row:hover .folio-arrow {
    transform: none;
  }
}
</style>
