<script setup lang="ts">
// 口语独立练习页（P1）：话题卡池（自编原创 deck），随时录、随时回看，与模考解耦。
// 每题可直接录音回放；Part 2 提供与真实考试一致的「1 分钟准备 + 2 分钟作答」节奏。
// 录音存 speakingPracticeLogs（仅本机、不进 JSON 备份、走媒体备份包）；不自动评分，
// 录完按四项自评打分（流利/词汇/语法/发音），与模考口语同一口径。
import { ElButton, ElDialog, ElInput, ElMessage, ElMessageBox, ElRate } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import PracticeLogRow from '@/components/speaking/PracticeLogRow.vue'
import { ensureSpeakingPack, getSpeakingDecks } from '@/packs/speaking'
import { speakingPracticeService, type SpeakingRatingsTrend } from '@/services/speakingPracticeService'
import { SPEAKING_RATING_LABELS, type SpeakingRatings } from '@/models/exam'
import type { SpeakingDeck, SpeakingPracticeLog } from '@/models/speaking-practice'

type Stage = 'loading' | 'list' | 'practice'

const stage = ref<Stage>('loading')
const loadError = ref('')
const decks = ref<SpeakingDeck[]>([])
const activeDeck = ref<SpeakingDeck | null>(null)
const logs = ref<SpeakingPracticeLog[]>([])
const audioUrls = ref(new Map<string, string>())
const ratingFor = ref<string | null>(null)
const draftRatings = ref<SpeakingRatings>({ fluency: 3, vocabulary: 3, grammar: 3, pronunciation: 3 })

// 录音状态：recordingKey 标识当前在录的问题（part:index），elapsed 用 ticker 刷新。
const recordingKey = ref<string | null>(null)
const elapsedMs = ref(0)
const micError = ref('')
let recorder: MediaRecorder | null = null
let chunks: Blob[] = []
let startedAt = 0
let ticker: ReturnType<typeof setInterval> | undefined
let recordingMeta: { deckId: string; part: 1 | 2 | 3; questionId: string } | null = null

/** Part 2 节奏：与真实考试一致的 60 秒准备 + 120 秒作答；prepareLeft > 0 表示还在准备。 */
const PREPARE_MS = 60_000
const ANSWER_MS = 120_000
const prepareLeft = ref(0)
const part2Running = ref(false)
/** Part 2 要点草稿：准备期/作答期随时写，随本次录音落库。 */
const part2Draft = ref('')

const recentLogs = ref<SpeakingPracticeLog[]>([])
const deckCounts = ref<Record<string, number>>({})
/** 自评趋势：最近 10 条 vs 全部均值，四项对比（无自评记录时为 null）。 */
const ratingsTrend = ref<SpeakingRatingsTrend | null>(null)

onMounted(async () => {
  try {
    await ensureSpeakingPack()
    decks.value = getSpeakingDecks()
    await refreshDeckMeta()
    stage.value = 'list'
  } catch (error: unknown) {
    loadError.value = error instanceof Error ? error.message : '口语话题卡加载失败'
  }
})

onBeforeUnmount(() => {
  cancelRecording()
  audioUrls.value.forEach((url) => URL.revokeObjectURL(url))
})

async function refreshDeckMeta(): Promise<void> {
  recentLogs.value = await speakingPracticeService.listRecent(6)
  deckCounts.value = await speakingPracticeService.getDeckCounts()
  ratingsTrend.value = await speakingPracticeService.getRatingsTrend()
  // 进入练习时清掉上一卡的 Part 2 草稿，避免把 A 卡要点写进 B 卡录音。
  part2Draft.value = ''
}

async function openDeck(deck: SpeakingDeck): Promise<void> {
  activeDeck.value = deck
  logs.value = await speakingPracticeService.listByDeck(deck.id)
  stage.value = 'practice'
}

async function backToList(): Promise<void> {
  cancelRecording()
  await refreshDeckMeta()
  activeDeck.value = null
  stage.value = 'list'
}

/** 清空本卡全部录音：不可恢复，必须二次确认；对象 URL 一并回收。 */
async function clearDeckRecordings(): Promise<void> {
  const deck = activeDeck.value
  if (!deck || logs.value.length === 0) return
  try {
    await ElMessageBox.confirm(
      `将删除本卡的 ${logs.value.length} 条练习录音，删除后无法恢复。是否继续？`,
      '清空练习录音',
      { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  await speakingPracticeService.clearDeck(deck.id)
  for (const log of logs.value) {
    const url = audioUrls.value.get(log.id)
    if (url) {
      URL.revokeObjectURL(url)
      audioUrls.value.delete(log.id)
    }
  }
  logs.value = []
  ElMessage.success('本卡练习录音已清空')
}

function questionIdOf(part: 1 | 2 | 3, index: number): string {
  return part === 2 ? 'p2' : `p${part}-${index}`
}

function logOf(questionId: string): SpeakingPracticeLog | undefined {
  return logs.value.find((log) => log.questionId === questionId)
}

const deckLogCount = computed(() => logs.value.length)

async function startRecording(part: 1 | 2 | 3, index: number): Promise<void> {
  const deck = activeDeck.value
  if (!deck || recordingKey.value !== null) return
  if (typeof MediaRecorder === 'undefined') {
    micError.value = '当前浏览器不支持录音'
    return
  }
  micError.value = ''
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunks = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      stopTicker()
      const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
      const durationMs = Date.now() - startedAt
      // Part 2 草稿随录音一起落库：录音期间或停止后写下的要点都会带上。
      void saveRecording(blob, durationMs, part === 2 ? part2Draft.value.trim() || undefined : undefined)
      recordingKey.value = null
      recorder = null
    }
    recorder.start()
    startedAt = Date.now()
    elapsedMs.value = 0
    recordingKey.value = `${part}:${index}`
    recordingMeta = { deckId: deck.id, part, questionId: questionIdOf(part, index) }
    ticker = setInterval(() => {
      elapsedMs.value = Date.now() - startedAt
    }, 500)
  } catch (error: unknown) {
    micError.value = error instanceof Error ? `无法访问麦克风：${error.message}` : '无法访问麦克风'
  }
}

function stopRecording(): void {
  recorder?.stop()
  recordingKey.value = null
}

function cancelRecording(): void {
  stopTicker()
  if (recordingKey.value !== null) {
    recorder?.stream.getTracks().forEach((track) => track.stop())
    recorder = null
    recordingKey.value = null
  }
  prepareLeft.value = 0
  part2Running.value = false
}

function stopTicker(): void {
  if (ticker) clearInterval(ticker)
  ticker = undefined
}

async function saveRecording(blob: Blob, durationMs: number, notes?: string): Promise<void> {
  const meta = recordingMeta
  recordingMeta = null
  if (!meta) return
  const row = await speakingPracticeService.saveRecording(
    meta.deckId,
    meta.part,
    meta.questionId,
    blob,
    durationMs,
    Date.now(),
    notes,
  )
  logs.value = [row, ...logs.value].filter((log) => log.deckId === meta.deckId)
  audioUrls.value.set(row.id, URL.createObjectURL(row.blob))
}

/** Part 2 节奏：准备 60s → 自动开始录音 → 作答满 120s 自动停。 */
function startPart2(): void {
  if (recordingKey.value !== null || part2Running.value) return
  prepareLeft.value = PREPARE_MS / 1000
  part2Running.value = true
  const countdown = setInterval(() => {
    prepareLeft.value -= 1
    if (prepareLeft.value <= 0) {
      clearInterval(countdown)
      prepareLeft.value = 0
      void startRecording(2, 0).then(() => {
        // 作答计时到点自动停（不早停：允许说满 2 分钟）。
        setTimeout(() => {
          if (recordingKey.value === '2:0') stopRecording()
          part2Running.value = false
        }, ANSWER_MS)
      })
    }
  }, 1000)
}

function openRatings(logId: string): void {
  ratingFor.value = logId
  const existing = logs.value.find((log) => log.id === logId)?.ratings
  draftRatings.value = existing ? { ...existing } : { fluency: 3, vocabulary: 3, grammar: 3, pronunciation: 3 }
}

async function saveRatings(): Promise<void> {
  if (!ratingFor.value) return
  await speakingPracticeService.saveRatings(ratingFor.value, draftRatings.value)
  const target = logs.value.find((log) => log.id === ratingFor.value)
  if (target) target.ratings = { ...draftRatings.value }
  ratingFor.value = null
  ElMessage.success('自评已保存')
}

async function removeLog(log: SpeakingPracticeLog): Promise<void> {
  await speakingPracticeService.remove(log.id)
  const url = audioUrls.value.get(log.id)
  if (url) {
    URL.revokeObjectURL(url)
    audioUrls.value.delete(log.id)
  }
  logs.value = logs.value.filter((item) => item.id !== log.id)
}

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** 自评趋势的方向词：与全部均值比较，只陈述方向不预测未来。 */
function trendLabel(key: keyof SpeakingRatings): string {
  const trend = ratingsTrend.value
  const recent = trend?.recent?.[key]
  const overall = trend?.overall?.[key]
  if (recent === undefined || overall === undefined) return '—'
  if (recent > overall) return '近 10 条高于此前平均'
  if (recent < overall) return '近 10 条低于此前平均'
  return '与此前平均持平'
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="type-h1">口语独立练习</h1>
        <p class="mt-1 text-sm text-muted">话题卡随时练；录音只存本机，不会自动评分——练完按四项自评。</p>
      </div>
      <RouterLink v-if="stage === 'list'" to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <p v-if="stage === 'loading'" class="text-sm text-muted">正在加载话题卡…</p>
    <p v-else-if="loadError" class="rounded-card border border-border bg-surface p-4 text-sm text-danger">{{ loadError }}</p>

    <!-- 话题卡列表 -->
    <template v-else-if="stage === 'list'">
      <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="deck in decks"
          :key="deck.id"
          class="rounded-card border border-border bg-surface p-4 text-left shadow-card transition-shadow hover:shadow-pop"
          @click="openDeck(deck)"
        >
          <p class="text-sm font-semibold text-text">{{ deck.title }}</p>
          <p class="mt-1 text-xs text-muted">Part1 {{ deck.part1.length }} 问 · Part2 卡片 · Part3 {{ deck.part3.length }} 问</p>
          <p v-if="(deckCounts[deck.id] ?? 0) > 0" class="mt-1 text-xs text-primary">已练 {{ deckCounts[deck.id] }} 条录音</p>
        </button>
      </section>
      <section v-if="recentLogs.length" class="rounded-card border border-border bg-surface p-5 text-sm">
        <h2 class="mb-2 text-base font-semibold text-text">最近练习</h2>
        <p v-for="log in recentLogs" :key="log.id" class="text-xs text-muted">
          {{ decks.find((deck) => deck.id === log.deckId)?.title ?? log.deckId }} ·
          {{ log.part === 2 ? 'Part 2' : `Part ${log.part}` }} ·
          {{ formatDuration(log.durationMs) }} ·
          {{ new Date(log.createdAt).toLocaleString() }}
        </p>
      </section>

      <!-- 自评趋势：最近 10 条 vs 全部均值；只呈现考生自己的打分变化，不推导 band -->
      <section v-if="ratingsTrend?.overall" class="rounded-card border border-border bg-surface p-5 text-sm">
        <h2 class="mb-1 text-base font-semibold text-text">自评趋势</h2>
        <p class="mb-3 text-xs text-muted">
          最近 {{ ratingsTrend.recentSample }} 条 vs 全部 {{ ratingsTrend.totalSample }} 条有自评的练习；样本少时差距仅供参考。
        </p>
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div v-for="(label, key) in SPEAKING_RATING_LABELS" :key="key">
            <p class="text-xs text-muted">{{ label }}</p>
            <p class="mt-1 font-mono text-xl font-bold tabular-nums text-text">
              {{ ratingsTrend.recent?.[key] ?? '—' }}
              <span class="text-sm font-normal text-muted">/ {{ ratingsTrend.overall[key] }}</span>
            </p>
            <p
              class="mt-0.5 text-xs"
              :class="{
                'text-success': (ratingsTrend.recent?.[key] ?? 0) > ratingsTrend.overall[key],
                'text-danger': (ratingsTrend.recent?.[key] ?? 0) < ratingsTrend.overall[key],
                'text-muted': (ratingsTrend.recent?.[key] ?? 0) === ratingsTrend.overall[key],
              }"
            >
              {{ trendLabel(key) }}
            </p>
          </div>
        </div>
      </section>
    </template>

    <!-- 练习 -->
    <template v-else-if="stage === 'practice' && activeDeck">
      <div class="flex items-center justify-between">
        <el-button size="small" @click="backToList">返回话题列表</el-button>
        <div class="flex items-center gap-2">
          <span class="text-xs text-muted">本卡已录 {{ deckLogCount }} 条</span>
          <el-button v-if="deckLogCount > 0" size="small" type="danger" plain @click="clearDeckRecordings">
            清空本卡录音
          </el-button>
        </div>
      </div>
      <p v-if="micError" class="rounded-control bg-danger-soft p-3 text-sm text-danger">{{ micError }}</p>

      <!-- Part 1 -->
      <section class="rounded-card border border-border bg-surface p-5">
        <h2 class="mb-3 text-base font-semibold text-text">Part 1 · 简答</h2>
        <div v-for="(question, index) in activeDeck.part1" :key="`p1-${index}`" class="mb-4 border-b border-border pb-4 last:border-0 last:pb-0">
          <p class="text-sm text-text">{{ index + 1 }}. {{ question }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <el-button
              size="small"
              :type="recordingKey === `1:${index}` ? 'danger' : 'primary'"
              plain
              @click="recordingKey === `1:${index}` ? stopRecording() : startRecording(1, index)"
            >
              {{ recordingKey === `1:${index}` ? `停止（${formatDuration(elapsedMs)}）` : '开始录音' }}
            </el-button>
          </div>
          <PracticeLogRow
            v-if="logOf(questionIdOf(1, index))"
            :log="logOf(questionIdOf(1, index))!"
            :audio-url="audioUrls.get(logOf(questionIdOf(1, index))!.id) ?? ''"
            @rate="openRatings"
            @remove="removeLog"
          />
        </div>
      </section>

      <!-- Part 2 -->
      <section class="rounded-card border border-border bg-surface p-5">
        <h2 class="mb-3 text-base font-semibold text-text">Part 2 · 独白（1 分钟准备 + 2 分钟作答）</h2>
        <p class="text-sm font-medium text-text">{{ activeDeck.part2.topic }}</p>
        <p class="mt-1 text-xs text-muted">应涵盖：{{ activeDeck.part2.prompts.join('；') }}</p>
        <el-input
          v-model="part2Draft"
          type="textarea"
          :rows="3"
          class="mt-2"
          placeholder="准备期写下要点（词组即可），会随本次录音一起保存，回放时对照"
        />
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <el-button v-if="!part2Running && recordingKey === null" size="small" type="primary" plain @click="startPart2">
            模拟 Part 2 节奏
          </el-button>
          <span v-if="prepareLeft > 0" class="text-sm text-warn">准备中… {{ prepareLeft }}s</span>
          <el-button v-if="recordingKey === '2:0'" size="small" type="danger" @click="stopRecording">
            停止（{{ formatDuration(elapsedMs) }}）
          </el-button>
        </div>
        <PracticeLogRow
          v-if="logOf('p2')"
          :log="logOf('p2')!"
          :audio-url="audioUrls.get(logOf('p2')!.id) ?? ''"
          @rate="openRatings"
          @remove="removeLog"
        />
      </section>

      <!-- Part 3 -->
      <section class="rounded-card border border-border bg-surface p-5">
        <h2 class="mb-3 text-base font-semibold text-text">Part 3 · 讨论</h2>
        <div v-for="(question, index) in activeDeck.part3" :key="`p3-${index}`" class="mb-4 border-b border-border pb-4 last:border-0 last:pb-0">
          <p class="text-sm text-text">{{ index + 1 }}. {{ question }}</p>
          <div class="mt-2">
            <el-button
              size="small"
              :type="recordingKey === `3:${index}` ? 'danger' : 'primary'"
              plain
              @click="recordingKey === `3:${index}` ? stopRecording() : startRecording(3, index)"
            >
              {{ recordingKey === `3:${index}` ? `停止（${formatDuration(elapsedMs)}）` : '开始录音' }}
            </el-button>
          </div>
          <PracticeLogRow
            v-if="logOf(questionIdOf(3, index))"
            :log="logOf(questionIdOf(3, index))!"
            :audio-url="audioUrls.get(logOf(questionIdOf(3, index))!.id) ?? ''"
            @rate="openRatings"
            @remove="removeLog"
          />
        </div>
      </section>
    </template>

    <!-- 自评对话框 -->
    <el-dialog :model-value="ratingFor !== null" title="口语自评" width="min(420px, 92vw)" @update:model-value="ratingFor = null">
      <div v-for="(label, key) in SPEAKING_RATING_LABELS" :key="key" class="mb-3 flex items-center justify-between">
        <span class="text-sm text-text">{{ label }}</span>
        <el-rate v-model="draftRatings[key]" :max="5" />
      </div>
      <template #footer>
        <el-button @click="ratingFor = null">取消</el-button>
        <el-button type="primary" @click="saveRatings">保存自评</el-button>
      </template>
    </el-dialog>
  </div>
</template>
