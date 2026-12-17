<script setup lang="ts">
/**
 * @description 词条详情页（PRD 3.1 P0 词条详情）：词形、释义、例句、助记、场景图、
 * 实验分组、SRS 卡片状态与生词本/复习计划操作。图片随全局开关与失败态处理。
 */
import { Headset } from '@element-plus/icons-vue'
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElEmpty,
  ElMessage,
  ElTag,
} from 'element-plus'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import type { Card, Grade, ReviewLog } from '@/models/learning'
import { getExperimentGroup } from '@/packs/environment-60'
import { findEntry } from '@/services/entryCatalog'
import { notebookService } from '@/services/notebookService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import { playWordPronunciation } from '@/utils/pronunciation'
import { speakEnglish } from '@/utils/speech'
import { warnSpeechFallback } from '@/utils/speechNotice'
import SceneImage from '@/components/common/SceneImage.vue'
import ExpandableText from '@/components/common/ExpandableText.vue'

const route = useRoute()

const GRADE_LABELS: Record<Grade, string> = { 1: '忘记', 2: '认识', 3: '秒懂' }

const entryId = computed(() => String(route.params.id))
// 词条详情支持词包与导入词书两类词条（findEntry = 词包 ∪ 词书目录）。
const entry = computed(() => findEntry(entryId.value))
const card = ref<Card | undefined>(undefined)
const imagesEnabled = ref(true)
const inNotebook = ref(false)
const inStudyPlan = ref(false)
const reviewHistory = ref<ReviewLog[]>([])

onMounted(async () => {
  imagesEnabled.value = await settingsService.getImagesEnabled()
  await loadStates()
})

watch(entryId, async () => {
  await loadStates()
})

async function loadStates(): Promise<void> {
  if (!entry.value) return
  card.value = await studyService.getCard(entry.value.id)
  const [hasEntry, planned, history] = await Promise.all([
    notebookService.hasEntry(entry.value.id),
    notebookService.isInStudyPlan(entry.value.id),
    studyService.getReviewLogsForEntry(entry.value.id),
  ])
  inNotebook.value = hasEntry
  inStudyPlan.value = planned
  reviewHistory.value = history.slice(0, 10)
}

async function onAddToNotebook(): Promise<void> {
  if (!entry.value || inNotebook.value) return
  await notebookService.addFromEntry(entry.value, 'manual')
  inNotebook.value = true
  ElMessage.success('已加入生词本')
}

async function onAddToPlan(): Promise<void> {
  if (!entry.value || inStudyPlan.value) return
  await notebookService.addToStudyPlan(entry.value.id)
  inStudyPlan.value = true
  card.value = await studyService.getCard(entry.value.id)
  ElMessage.success('已加入复习计划')
}

async function onReplay(): Promise<void> {
  if (!entry.value) return
  if (await playWordPronunciation(entry.value.lemma)) return
  warnSpeechFallback()
  speakEnglish(entry.value.lemma)
}

function cardStateLabel(): string {
  if (!card.value) return '未学习'
  const labels: Record<Card['state'], string> = {
    new: '新词',
    learning: '学习中',
    review: '复习中',
    suspended: '已挂起',
  }
  return labels[card.value.state]
}

function displayDueAt(): string {
  if (!card.value || card.value.dueAt <= 0) return '—'
  return `${formatMonthDay(card.value.dueAt)} ${formatClock(card.value.dueAt)}`
}
</script>

<template>
  <div v-if="!entry" class="flex flex-col gap-4 py-12 text-center">
    <el-empty description="该词条不在当前词包中" />
    <RouterLink to="/words" class="no-underline">
      <el-button link type="primary">返回词包浏览</el-button>
    </RouterLink>
  </div>

  <div v-else class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <RouterLink to="/words" class="no-underline">
        <el-button link type="primary">返回词包浏览</el-button>
      </RouterLink>
      <el-tag size="small" effect="plain">实验分组 {{ getExperimentGroup(entry.id) }}</el-tag>
    </div>

    <!-- 词条图版：图片、题名、释文与札记按博物图鉴顺序组织。 -->
    <section class="entry-folio anim-fade-up" aria-labelledby="entry-title">
      <header class="folio-head">
        <div>
          <p class="folio-kicker">词版 <i>·</i> ENTRY PLATE</p>
          <div class="folio-title-row">
            <h1 id="entry-title" class="type-word text-4xl">{{ entry.lemma }}</h1>
            <span v-if="entry.phonetic" class="font-mono text-sm text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</span>
            <span class="entry-pos">{{ entry.pos }}</span>
            <el-button :icon="Headset" size="small" @click="onReplay">播放发音</el-button>
          </div>
        </div>
        <el-tag v-if="entry.qualityStatus !== 'accepted'" type="warning" effect="light">内容待人工审核</el-tag>
      </header>

      <div class="folio-body" :class="{ 'has-art': entry.imageFile && imagesEnabled }">
        <figure v-if="entry.imageFile && imagesEnabled" class="folio-art">
          <div class="folio-art-frame">
            <SceneImage :src="`/assets/images/${entry.imageFile}`" :alt="`${entry.lemma} 的场景记忆图`" :lemma="entry.lemma">
              <template #fallback>
                <p class="flex h-12 items-center justify-center text-sm text-muted">图片加载失败，不影响学习</p>
              </template>
            </SceneImage>
          </div>
          <figcaption><span>图版 · {{ entry.lemma }}</span><span>一词一景</span></figcaption>
        </figure>
        <div class="folio-copy">
          <div class="folio-meaning">
            <span class="note-label">释义</span>
            <p>{{ entry.meaningZh }}</p>
          </div>
          <div v-if="entry.mnemonic" class="folio-note">
            <span class="note-label">记忆札记</span>
            <ExpandableText :text="entry.mnemonic" />
          </div>
          <div v-if="entry.example" class="folio-example">
            <span class="note-label">语境</span>
            <p class="example-en">{{ entry.example }}</p>
            <p v-if="entry.exampleZh" class="example-zh">{{ entry.exampleZh }}</p>
          </div>
          <div class="folio-actions">
            <el-button type="primary" plain :disabled="inNotebook" @click="onAddToNotebook">
              {{ inNotebook ? '已在生词本' : '加入生词本' }}
            </el-button>
            <el-button type="primary" plain :disabled="inStudyPlan" @click="onAddToPlan">
              {{ inStudyPlan ? '已在复习计划中' : '加入复习计划' }}
            </el-button>
          </div>
        </div>
      </div>
    </section>

    <section class="entry-ledger text-sm anim-fade-up" style="animation-delay: 60ms">
      <p class="ledger-kicker">附记 · LEARNING RECORD</p>
      <h2 class="mb-3 font-semibold">学习状态</h2>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="状态">{{ cardStateLabel() }}</el-descriptions-item>
        <el-descriptions-item label="下次复习">{{ displayDueAt() }}</el-descriptions-item>
        <el-descriptions-item v-if="card" label="间隔 / 难度">
          {{ card.intervalDays }} 天 · {{ card.easeFactor.toFixed(2) }}
        </el-descriptions-item>
        <el-descriptions-item v-if="card" label="评分 / 忘记">
          {{ card.reps }} 次 · {{ card.lapses }} 次
        </el-descriptions-item>
      </el-descriptions>
    </section>

    <section class="entry-ledger text-sm anim-fade-up" style="animation-delay: 120ms">
      <p class="ledger-kicker">年轮 · REVIEW HISTORY</p>
      <h2 class="mb-3 font-semibold">复习历史</h2>
      <p v-if="reviewHistory.length === 0" class="text-muted">还没有复习记录，去学习页完成第一轮评分吧。</p>
      <ul v-else class="divide-y divide-divider">
        <li v-for="log in reviewHistory" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <el-tag size="small" effect="plain">{{ GRADE_LABELS[log.grade] }}</el-tag>
          <span class="text-muted">
            {{ formatMonthDay(log.reviewedAt) }} {{ formatClock(log.reviewedAt) }}
          </span>
          <span class="ml-auto text-muted">下次复习：{{ formatMonthDay(log.nextDueAt) }} {{ formatClock(log.nextDueAt) }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
/* 博物图鉴册页：顶部题签，图版与释文并置，札记以题跋形式嵌入。 */
.entry-folio {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-top: 3px solid var(--c-primary);
  border-radius: var(--radius-panel);
  background: var(--c-surface);
  box-shadow: var(--shadow-md), var(--shadow-inset);
}
.folio-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: clamp(20px, 2.6vw, 30px);
  border-bottom: 1px solid var(--c-divider);
}
.folio-kicker,
.ledger-kicker {
  margin: 0 0 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--c-text-faint);
}
.folio-kicker i { color: var(--c-cinnabar); font-style: normal; }
.folio-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
}
.entry-pos {
  font-family: var(--font-display);
  font-size: 14px;
  font-style: italic;
  color: var(--c-cinnabar);
}
.folio-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  padding: clamp(20px, 2.6vw, 30px);
}
.folio-art { margin: 0; min-width: 0; }
.folio-art-frame {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-sm);
}
.folio-art figcaption {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 2px 0;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--c-text-faint);
}
.folio-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 20px;
  min-width: 0;
}
.note-label {
  display: block;
  margin-bottom: 6px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--c-text-faint);
}
.folio-meaning p {
  margin: 0;
  font-size: clamp(23px, 2.5vw, 30px);
  font-weight: 600;
  line-height: 1.35;
  color: var(--c-primary);
}
.folio-note {
  width: 100%;
  padding: 13px 16px;
  border-left: 2px solid var(--c-primary);
  border-radius: 0 var(--radius-control) var(--radius-control) 0;
  background: var(--c-primary-soft);
  font-size: 14px;
  line-height: 1.75;
}
.folio-example {
  width: 100%;
  padding: 16px 0;
  border-top: 1px solid var(--c-divider);
  border-bottom: 1px solid var(--c-divider);
}
.example-en {
  margin: 0;
  font-family: var(--font-display);
  font-size: 18px;
  font-style: italic;
  line-height: 1.65;
}
.example-zh {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--c-text-muted);
}
.folio-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }
.entry-ledger {
  padding: 20px 24px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}
.ledger-kicker { margin-bottom: 4px; }

@media (min-width: 760px) {
  .folio-body.has-art {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: clamp(24px, 3vw, 40px);
    align-items: start;
  }
  .folio-art { position: sticky; top: 76px; }
}
@media (max-width: 520px) {
  .folio-head { flex-direction: column; }
  .folio-body { gap: 20px; }
  .entry-ledger { padding: 18px; }
}
</style>
