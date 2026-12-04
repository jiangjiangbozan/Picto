<script setup lang="ts">
// 设置页（PRD 9.x）：每日新词目标、暂停新词、计划休息日、数据导出/导入/清空。
// 危险操作遵循 general-agents 10.9：导入覆盖前自动备份下载 + 二次确认；清空需二次确认。
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { todayInBusinessZone } from '@/core/dayStats'
import type { Card } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { getPack } from '@/packs/environment-60'
import { backupService, type BackupTableName, type RestoreResult } from '@/services/backupService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'

const pack = getPack()

const TABLE_LABELS: Record<BackupTableName, string> = {
  cards: '卡片',
  reviewLogs: '复习记录',
  notebook: '生词本',
  sessions: '学习会话',
  settings: '设置',
  imageFeedback: '图片反馈',
  dictationLogs: '听写记录',
  recallLogs: '回忆检查',
}

const dailyNewGoal = ref(10)
const newCardsPaused = ref(false)
const imagesEnabled = ref(true)
const restDays = ref<string[]>([])
const restDayInput = ref('')
const saving = ref(false)
const saveMessage = ref('')
const importError = ref('')
const importResult = ref<RestoreResult | null>(null)
const clearArmed = ref(false)
const clearDone = ref(false)

// 孤立卡片（PRD 5.3）：词包升级或导入后失效的挂起卡片，由用户选择删除或重新关联。
const suspendedCards = ref<Array<{ card: Card; entry: Entry | undefined }>>([])
const reassignTargets = ref<Record<string, string>>({})
const suspendedError = ref('')

/** 已有卡片（非挂起）占用的词条不可作为重新关联目标（主键冲突）。 */
const activeEntryIds = ref(new Set<string>())

onMounted(async () => {
  dailyNewGoal.value = await settingsService.getDailyNewGoal()
  newCardsPaused.value = await settingsService.getNewCardsPaused()
  imagesEnabled.value = await settingsService.getImagesEnabled()
  restDays.value = [...(await settingsService.getRestDays())]
  await loadSuspendedCards()
})

async function loadSuspendedCards(): Promise<void> {
  suspendedCards.value = await studyService.listSuspendedCards()
  const cardsByEntry = await studyService.getCardsByEntryIds(pack.entries.map((entry) => entry.id))
  activeEntryIds.value = new Set(cardsByEntry.keys())
  reassignTargets.value = {}
}

async function onResumeSuspended(entryId: string): Promise<void> {
  suspendedError.value = ''
  try {
    await studyService.resumeSuspendedCard(entryId)
    await loadSuspendedCards()
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onDeleteSuspended(card: Card): Promise<void> {
  suspendedError.value = ''
  const label = card.entryId
  if (!window.confirm(`删除该挂起卡片（${label}）？其复习日志会作为历史保留。`)) return
  try {
    await studyService.deleteSuspendedCard(card.entryId)
    await loadSuspendedCards()
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onReassignSuspended(oldEntryId: string): Promise<void> {
  suspendedError.value = ''
  const newEntryId = reassignTargets.value[oldEntryId]
  if (!newEntryId) return
  if (!window.confirm(`把挂起卡片 ${oldEntryId} 重新关联到 ${newEntryId}？旧卡片的 SRS 进度不迁移。`)) return
  try {
    await studyService.reassociateSuspendedCard(oldEntryId, newEntryId)
    await loadSuspendedCards()
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function savePlan(): Promise<void> {
  saving.value = true
  saveMessage.value = ''
  try {
    const goal = Math.min(30, Math.max(1, Math.round(dailyNewGoal.value)))
    dailyNewGoal.value = goal
    await settingsService.setDailyNewGoal(goal)
    await settingsService.setNewCardsPaused(newCardsPaused.value)
    await settingsService.setImagesEnabled(imagesEnabled.value)
    saveMessage.value = '已保存'
  } finally {
    saving.value = false
  }
}

async function addRestDay(): Promise<void> {
  const date = restDayInput.value.trim()
  if (!date) return
  restDays.value = [...new Set([...restDays.value, date])].sort()
  restDayInput.value = ''
  await settingsService.setRestDays(restDays.value)
}

async function removeRestDay(date: string): Promise<void> {
  restDays.value = restDays.value.filter((item) => item !== date)
  await settingsService.setRestDays(restDays.value)
}

function exportData(): void {
  backupService.exportAll().then((payload) => {
    backupService.downloadBackup(payload)
    saveMessage.value = '已导出 JSON 备份文件'
  })
}

async function importData(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  importError.value = ''
  importResult.value = null
  if (!file) return
  try {
    const payload = backupService.validateBackup(JSON.parse(await file.text()))
    const confirmed = window.confirm(
      '导入按“更新时间”逐条合并：冲突记录较新者保留，本地多出的记录不会删除。导入前会自动下载一份当前数据备份，是否继续？',
    )
    if (!confirmed) return
    // 合并前自动备份（PRD 9.2）：先导出并下载当前数据，再执行合并恢复。
    backupService.downloadBackup(await backupService.exportAll())
    importResult.value = await backupService.restoreAll(payload)
    await loadSuspendedCards()
  } catch (error) {
    importError.value = error instanceof Error ? error.message : '导入失败：文件无法解析'
  } finally {
    input.value = ''
  }
}

function mergeTotals(result: RestoreResult): { added: number; updated: number; skipped: number } {
  const totals = { added: 0, updated: 0, skipped: 0 }
  for (const table of Object.keys(result.tables) as BackupTableName[]) {
    totals.added += result.tables[table].added
    totals.updated += result.tables[table].updated
    totals.skipped += result.tables[table].skipped
  }
  return totals
}

function tableLabel(name: string): string {
  return TABLE_LABELS[name as BackupTableName] ?? name
}

async function clearData(): Promise<void> {
  if (!clearArmed.value) {
    clearArmed.value = true
    return
  }
  await backupService.clearAll()
  clearArmed.value = false
  clearDone.value = true
  await loadSuspendedCards()
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">设置</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">学习计划</h2>
      <p class="mb-4 text-sm text-muted">每日目标影响新词量；到期复习不受影响。</p>
      <label class="mb-1 block text-sm text-text">每日新词目标（1–30）</label>
      <input
        v-model.number="dailyNewGoal"
        type="number"
        min="1"
        max="30"
        class="mb-3 w-32 rounded-lg border border-border bg-surface-muted px-3 py-2 text-text"
      />
      <label class="mb-3 flex items-center gap-2 text-sm text-text">
        <input v-model="newCardsPaused" type="checkbox" class="h-4 w-4" />
        暂停新词（只复习到期卡片）
      </label>
      <label class="mb-3 flex items-center gap-2 text-sm text-text">
        <input v-model="imagesEnabled" type="checkbox" class="h-4 w-4" />
        显示场景图片（关闭可节省流量，不影响学习）
      </label>
      <button
        type="button"
        class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text disabled:opacity-50"
        :disabled="saving"
        @click="savePlan"
      >
        保存计划
      </button>
      <span v-if="saveMessage" class="ml-3 text-sm text-success">{{ saveMessage }}</span>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">计划休息日</h2>
      <p class="mb-4 text-sm text-muted">休息日不打断连续学习统计，也无需打卡。</p>
      <div class="mb-3 flex gap-2">
        <input
          v-model="restDayInput"
          type="date"
          class="rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm text-text"
        />
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text"
          @click="addRestDay"
        >
          添加
        </button>
      </div>
      <ul v-if="restDays.length" class="flex flex-wrap gap-2">
        <li
          v-for="date in restDays"
          :key="date"
          class="flex items-center gap-2 rounded-full border border-border bg-surface-muted px-3 py-1 text-sm text-text"
        >
          <span>{{ date }}</span>
          <button type="button" class="text-muted hover:text-text" :aria-label="`删除休息日 ${date}`" @click="removeRestDay(date)">
            ✕
          </button>
        </li>
      </ul>
      <p v-else class="text-sm text-muted">尚未设置休息日</p>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">数据管理</h2>
      <p class="mb-4 text-sm text-muted">
        全部数据仅存储在本机浏览器中。建议每周导出一次 JSON 备份。
      </p>
      <div class="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text"
          @click="exportData"
        >
          导出数据
        </button>
        <label class="cursor-pointer rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text">
          导入数据
          <input type="file" accept="application/json" class="hidden" @change="importData" />
        </label>
      </div>
      <p v-if="importError" class="mb-3 text-sm text-danger">{{ importError }}</p>
      <div v-if="importResult" class="mb-3 space-y-2 text-sm text-text">
        <p>
          合并完成：新增 {{ mergeTotals(importResult).added }} 条 ·
          覆盖 {{ mergeTotals(importResult).updated }} 条 ·
          保留本地 {{ mergeTotals(importResult).skipped }} 条（较新或持平）
        </p>
        <ul class="space-y-1 text-muted">
          <li v-for="(stats, table) in importResult.tables" :key="table">
            <template v-if="stats.added || stats.updated || stats.skipped">
              {{ tableLabel(table) }}：新增 {{ stats.added }} · 覆盖 {{ stats.updated }} · 跳过 {{ stats.skipped }}
            </template>
          </li>
        </ul>
        <p v-if="importResult.suspendedEntryIds.length" class="text-warn">
          有 {{ importResult.suspendedEntryIds.length }} 张卡片因词条已不在当前词包而被挂起，见下方「孤立卡片」。
        </p>
      </div>

      <div class="mt-4 border-t border-border pt-4">
        <button
          v-if="!clearArmed"
          type="button"
          class="rounded-lg border border-danger bg-surface-muted px-4 py-2 text-sm text-danger"
          @click="clearData"
        >
          清空本地数据
        </button>
        <div v-else class="flex items-center gap-3">
          <span class="text-sm text-danger">将删除全部学习记录且不可恢复，确认清空？</span>
          <button
            type="button"
            class="rounded-lg border border-danger bg-danger px-4 py-2 text-sm text-white"
            @click="clearData"
          >
            确认清空
          </button>
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text"
            @click="clearArmed = false"
          >
            取消
          </button>
        </div>
        <p v-if="clearDone" class="mt-3 text-sm text-success">本地数据已清空</p>
      </div>
    </section>

    <section v-if="suspendedCards.length" class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">孤立卡片</h2>
      <p class="mb-4 text-sm text-muted">
        这些卡片引用的词条已不在当前词包中。删除或重新关联由你决定，复习日志不会被静默丢弃。
      </p>
      <ul class="space-y-3">
        <li
          v-for="item in suspendedCards"
          :key="item.card.entryId"
          class="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-muted p-3 text-sm"
        >
          <span class="font-semibold text-text">
            {{ item.entry ? item.entry.lemma : item.card.entryId }}
            <span v-if="!item.entry" class="ml-1 font-normal text-warn">词条已失效</span>
          </span>
          <span v-if="item.entry" class="text-muted">{{ item.entry.meaningZh }}</span>

          <span class="ml-auto flex flex-wrap items-center gap-2">
            <button
              v-if="item.entry"
              type="button"
              class="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text transition-colors duration-200 hover:border-primary"
              @click="onResumeSuspended(item.card.entryId)"
            >
              恢复学习
            </button>

            <select
              v-model="reassignTargets[item.card.entryId]"
              class="max-w-56 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text"
              aria-label="选择要重新关联的词条"
            >
              <option value="">重新关联到…</option>
              <option
                v-for="entry in pack.entries.filter((candidate) => !activeEntryIds.has(candidate.id))"
                :key="entry.id"
                :value="entry.id"
              >
                {{ entry.lemma }}（{{ entry.meaningZh }}）
              </option>
            </select>
            <button
              type="button"
              class="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text disabled:opacity-50"
              :disabled="!reassignTargets[item.card.entryId]"
              @click="onReassignSuspended(item.card.entryId)"
            >
              确认关联
            </button>
            <button
              type="button"
              class="rounded-lg border border-danger bg-surface px-3 py-1.5 text-xs text-danger"
              @click="onDeleteSuspended(item.card)"
            >
              删除
            </button>
          </span>
        </li>
      </ul>
      <p v-if="suspendedError" class="mt-3 text-sm text-danger">{{ suspendedError }}</p>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
      <h2 class="mb-2 text-base font-semibold text-text">词包信息</h2>
      <p>当前词包：{{ pack.title }}（v{{ pack.version }}，共 {{ pack.entries.length }} 词）</p>
      <p class="mt-1">
        词包内容由 AI 生成（source:ai），处于待人工审核状态（qualityStatus:unreviewed），仅用于学习与效果验证。
      </p>
      <p class="mt-1">今日（业务时区）：{{ todayInBusinessZone(Date.now()) }}</p>
    </section>
  </div>
</template>
