<script setup lang="ts">
// 设置页（PRD 9.x）：每日新词目标、暂停新词、计划休息日、数据导出/导入/清空。
// 危险操作遵循 general-agents 10.9：导入覆盖前自动备份下载 + 二次确认；清空需二次确认。
// 交互控件统一用 Element Plus（general-agents 17 章），布局与语义色仍走 UnoCSS。
import { Download, Link, Upload } from '@element-plus/icons-vue'
import {
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElDatePicker,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElProgress,
  ElSelect,
  ElSwitch,
  ElTag,
  ElUpload,
  type UploadFile,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { todayInBusinessZone } from '@/core/dayStats'
import type { Card } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { getPack } from '@/packs/environment-60'
import { backupService, type BackupTableName, type RestoreResult } from '@/services/backupService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'
import {
  folderSyncService,
  type BackupFileInfo,
  type FolderBindingInfo,
  type SaveResult,
} from '@/services/folderSyncService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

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
  wordReviews: '词包审核决定',
  typingLogs: '打字练习记录',
}

const dailyNewGoal = ref(10)
const newCardsPaused = ref(false)
const imagesEnabled = ref(true)
const restDays = ref<string[]>([])
const restDayInput = ref('')
const saving = ref(false)
const importError = ref('')
const importResult = ref<RestoreResult | null>(null)

// 本地文件夹自动备份（第八阶段）：File System Access API 绑定文件夹，
// 定时把全部数据写成时间戳 JSON + latest 汇总；仅应用打开时生效（D35）。
const folderSupported = folderSyncService.isSupported()
const folderBinding = ref<FolderBindingInfo | null>(null)
const folderSaveResult = ref<SaveResult | null>(null)
const folderLastAutoSave = ref<{ at: number; status: 'ok' | 'error' | 'permission'; detail?: string } | undefined>(undefined)
const folderError = ref('')
const folderRestoreResult = ref<RestoreResult | null>(null)
const folderBusy = ref(false)
const autoSaveMinutes = ref(0)
const folderBackups = ref<BackupFileInfo[]>([])

// 孤立卡片（PRD 5.3）：词包升级或导入后失效的挂起卡片，由用户选择删除或重新关联。
const suspendedCards = ref<Array<{ card: Card; entry: Entry | undefined }>>([])
const reassignTargets = ref<Record<string, string>>({})
const suspendedError = ref('')

/** 已有卡片（非挂起）占用的词条不可作为重新关联目标（主键冲突）。 */
const activeEntryIds = ref(new Set<string>())

// 存储用量（PRD 7.3/7.4）：navigator.storage.estimate 估算 IndexedDB 等站点存储；
// 达到约 500MB 产品阈值时提醒检查缓存。用量为估算值，不代表浏览器统一配额。
const STORAGE_WARN_BYTES = 500 * 1024 * 1024
const storageUsageBytes = ref(0)
const storageQuotaBytes = ref(0)
const storageSupported = ref(true)

/** 存储用量占配额的百分比（el-progress 展示）。 */
const storagePercent = computed(() => {
  if (!storageQuotaBytes.value) return 0
  return Math.min(100, Math.round((storageUsageBytes.value / storageQuotaBytes.value) * 100))
})

onMounted(async () => {
  dailyNewGoal.value = await settingsService.getDailyNewGoal()
  newCardsPaused.value = await settingsService.getNewCardsPaused()
  imagesEnabled.value = await settingsService.getImagesEnabled()
  restDays.value = [...(await settingsService.getRestDays())]
  await loadSuspendedCards()
  await loadStorageUsage()
  await loadFolderBackup()
})

async function loadFolderBackup(): Promise<void> {
  if (!folderSupported) return
  const [binding, minutes, last] = await Promise.all([
    folderSyncService.getBinding(),
    settingsService.getAutoSaveMinutes(),
    settingsService.getLastAutoSave(),
  ])
  folderBinding.value = binding ?? null
  autoSaveMinutes.value = minutes
  folderLastAutoSave.value = last
  folderBackups.value = binding ? await folderSyncService.listBackups() : []
}

async function onBindFolder(): Promise<void> {
  folderError.value = ''
  try {
    folderBinding.value = await folderSyncService.bindFolder()
    folderBackups.value = await folderSyncService.listBackups()
    ElMessage.success('已绑定本地文件夹')
  } catch (error) {
    folderError.value = error instanceof Error ? error.message : '绑定文件夹失败'
  }
}

async function onReauthorize(): Promise<void> {
  folderError.value = ''
  try {
    await folderSyncService.requestPermission()
    folderBinding.value = (await folderSyncService.getBinding()) ?? null
  } catch (error) {
    folderError.value = error instanceof Error ? error.message : '重新授权失败'
  }
}

async function onUnbindFolder(): Promise<void> {
  try {
    await ElMessageBox.confirm('解除文件夹绑定？已写入文件夹的备份文件不会被删除。', '解除绑定', {
      type: 'warning',
      confirmButtonText: '解除绑定',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await folderSyncService.unbind()
  folderBinding.value = null
  folderBackups.value = []
  folderSaveResult.value = null
  ElMessage.success('已解除绑定')
}

async function onSaveToFolder(): Promise<void> {
  folderError.value = ''
  folderBusy.value = true
  try {
    folderSaveResult.value = await folderSyncService.saveNow()
    folderLastAutoSave.value = await settingsService.getLastAutoSave()
    folderBackups.value = await folderSyncService.listBackups()
    ElMessage.success('已保存到绑定文件夹')
  } catch (error) {
    folderError.value = error instanceof Error ? error.message : '保存到文件夹失败'
  } finally {
    folderBusy.value = false
  }
}

async function onAutoSaveMinutesChange(): Promise<void> {
  const parsed = Number.parseInt(String(autoSaveMinutes.value), 10)
  const bounded = Number.isFinite(parsed) ? Math.min(1440, Math.max(0, parsed)) : 0
  autoSaveMinutes.value = bounded
  await settingsService.setAutoSaveMinutes(bounded)
  ElMessage.success(bounded > 0 ? `已开启自动保存（每 ${bounded} 分钟）` : '已关闭自动保存')
}

async function onRestoreFromFolder(): Promise<void> {
  folderError.value = ''
  folderRestoreResult.value = null
  try {
    await ElMessageBox.confirm(
      '从绑定文件夹恢复最近一次自动备份？恢复按“更新时间”逐条合并，导入前会先下载一份当前数据备份。',
      '从文件夹恢复',
      { type: 'warning', confirmButtonText: '恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  folderBusy.value = true
  try {
    backupService.downloadBackup(await backupService.exportAll())
    folderRestoreResult.value = await folderSyncService.restoreLatest()
    await loadSuspendedCards()
    ElMessage.success('已从文件夹恢复最近备份')
  } catch (error) {
    folderError.value = error instanceof Error ? error.message : '从文件夹恢复失败'
  } finally {
    folderBusy.value = false
  }
}

function lastAutoSaveText(): string {
  const last = folderLastAutoSave.value
  if (!last) return '尚未自动保存'
  const time = `${formatMonthDay(last.at)} ${formatClock(last.at)}`
  if (last.status === 'ok') return `上次保存：${time}`
  if (last.status === 'permission') return `上次尝试：${time}（权限未授权，未写入）`
  return `上次尝试：${time}（失败：${last.detail ?? '未知原因'}）`
}

async function loadStorageUsage(): Promise<void> {
  if (!navigator.storage?.estimate) {
    storageSupported.value = false
    return
  }
  const estimate = await navigator.storage.estimate()
  storageUsageBytes.value = estimate.usage ?? 0
  storageQuotaBytes.value = estimate.quota ?? 0
}

function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`
}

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
    ElMessage.success('已恢复学习')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onDeleteSuspended(card: Card): Promise<void> {
  suspendedError.value = ''
  try {
    await ElMessageBox.confirm(`删除该挂起卡片（${card.entryId}）？其复习日志会作为历史保留。`, '删除挂起卡片', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await studyService.deleteSuspendedCard(card.entryId)
    await loadSuspendedCards()
    ElMessage.success('已删除挂起卡片')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onReassignSuspended(oldEntryId: string): Promise<void> {
  suspendedError.value = ''
  const newEntryId = reassignTargets.value[oldEntryId]
  if (!newEntryId) return
  try {
    await ElMessageBox.confirm(
      `把挂起卡片 ${oldEntryId} 重新关联到 ${newEntryId}？旧卡片的 SRS 进度不迁移。`,
      '重新关联',
      { type: 'warning', confirmButtonText: '确认关联', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await studyService.reassociateSuspendedCard(oldEntryId, newEntryId)
    await loadSuspendedCards()
    ElMessage.success('已重新关联')
  } catch (error) {
    suspendedError.value = error instanceof Error ? error.message : String(error)
  }
}

async function savePlan(): Promise<void> {
  saving.value = true
  try {
    const goal = Math.min(30, Math.max(1, Math.round(dailyNewGoal.value)))
    dailyNewGoal.value = goal
    await settingsService.setDailyNewGoal(goal)
    await settingsService.setNewCardsPaused(newCardsPaused.value)
    await settingsService.setImagesEnabled(imagesEnabled.value)
    ElMessage.success('学习计划已保存')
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

async function exportData(): Promise<void> {
  const payload = await backupService.exportAll()
  backupService.downloadBackup(payload)
  ElMessage.success('已导出 JSON 备份文件')
}

async function onImportFileChange(uploadFile: UploadFile): Promise<void> {
  const file = uploadFile.raw
  importError.value = ''
  importResult.value = null
  if (!file) return
  try {
    const payload = backupService.validateBackup(JSON.parse(await file.text()))
    try {
      await ElMessageBox.confirm(
        '导入按“更新时间”逐条合并：冲突记录较新者保留，本地多出的记录不会删除。导入前会自动下载一份当前数据备份，是否继续？',
        '导入数据',
        { type: 'warning', confirmButtonText: '继续导入', cancelButtonText: '取消' },
      )
    } catch {
      return
    }
    // 合并前自动备份（PRD 9.2）：先导出并下载当前数据，再执行合并恢复。
    backupService.downloadBackup(await backupService.exportAll())
    importResult.value = await backupService.restoreAll(payload)
    await loadSuspendedCards()
    ElMessage.success('导入合并完成')
  } catch (error) {
    importError.value = error instanceof Error ? error.message : '导入失败：文件无法解析'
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
  try {
    await ElMessageBox.confirm('将删除全部学习记录且不可恢复，确认清空？', '清空本地数据', {
      type: 'error',
      confirmButtonText: '确认清空',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await backupService.clearAll()
  await loadSuspendedCards()
  ElMessage.success('本地数据已清空')
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">设置</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">学习计划</h2>
      <p class="mb-4 text-sm text-muted">每日目标影响新词量；到期复习不受影响。</p>
      <div class="mb-4 flex items-center gap-3">
        <span class="text-sm text-text">每日新词目标（1–30）</span>
        <el-input-number v-model="dailyNewGoal" :min="1" :max="30" />
      </div>
      <div class="mb-4 flex items-center gap-3 text-sm text-text">
        <el-switch v-model="newCardsPaused" />
        暂停新词（只复习到期卡片）
      </div>
      <div class="mb-4 flex items-center gap-3 text-sm text-text">
        <el-switch v-model="imagesEnabled" />
        显示场景图片（关闭可节省流量，不影响学习）
      </div>
      <el-button type="primary" :loading="saving" @click="savePlan">保存计划</el-button>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">计划休息日</h2>
      <p class="mb-4 text-sm text-muted">休息日不打断连续学习统计，也无需打卡。</p>
      <div class="mb-3 flex items-center gap-2">
        <el-date-picker
          v-model="restDayInput"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="选择日期"
          class="w-40"
        />
        <el-button @click="addRestDay">添加</el-button>
      </div>
      <div v-if="restDays.length" class="flex flex-wrap gap-2">
        <el-tag v-for="date in restDays" :key="date" closable @close="removeRestDay(date)">
          {{ date }}
        </el-tag>
      </div>
      <p v-else class="text-sm text-muted">尚未设置休息日</p>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-1 text-base font-semibold">本地文件夹自动备份</h2>
      <p v-if="!folderSupported" class="mb-3 text-warn">
        当前浏览器不支持绑定本地文件夹（需要 Chromium 系浏览器）。你仍可用下方「数据管理」手动导出/导入 JSON。
      </p>
      <template v-else>
        <p class="mb-4 text-muted">
          绑定一个本地文件夹后，全部用户数据会定期自动写入其中（时间戳 JSON + 最近备份汇总文件），
          出现意外时可直接从该文件夹恢复。注意：自动保存只在应用打开期间执行。
        </p>

        <div v-if="folderBinding" class="mb-4 space-y-3">
          <div class="flex items-center gap-2">
            <span class="text-text">
              已绑定文件夹：<strong>{{ folderBinding.name }}</strong>
            </span>
            <el-tag v-if="folderBinding.permission === 'granted'" type="success" size="small">已授权</el-tag>
            <el-tag v-else-if="folderBinding.permission === 'prompt'" type="warning" size="small">需要重新授权</el-tag>
            <el-tag v-else type="danger" size="small">已拒绝，需重新授权</el-tag>
          </div>
          <p class="text-muted">{{ lastAutoSaveText() }}</p>
          <div class="flex flex-wrap items-center gap-2">
            <el-button :disabled="folderBusy" @click="onSaveToFolder">立即保存</el-button>
            <el-button v-if="folderBinding.permission !== 'granted'" type="primary" @click="onReauthorize">
              重新授权
            </el-button>
            <el-button @click="onBindFolder">更换文件夹</el-button>
            <el-button type="danger" plain @click="onUnbindFolder">解除绑定</el-button>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-text">自动保存间隔</span>
            <el-input-number v-model="autoSaveMinutes" :min="0" :max="1440" @change="onAutoSaveMinutesChange" />
            <span class="text-muted">分钟（0 = 关闭）</span>
          </div>

          <el-button type="primary" :disabled="folderBusy" @click="onRestoreFromFolder">
            从文件夹恢复最近备份
          </el-button>

          <p v-if="folderSaveResult" class="text-success">
            已保存：{{ folderSaveResult.fileName }}
            <span v-if="folderSaveResult.deletedOld > 0">（清理 {{ folderSaveResult.deletedOld }} 份旧备份）</span>
          </p>
          <p v-if="folderRestoreResult" class="text-success">
            恢复完成：新增 {{ mergeTotals(folderRestoreResult).added }} 条 ·
            覆盖 {{ mergeTotals(folderRestoreResult).updated }} 条 ·
            保留本地 {{ mergeTotals(folderRestoreResult).skipped }} 条
          </p>

          <el-collapse v-if="folderBackups.length > 0" class="border-0">
            <el-collapse-item :title="`文件夹内备份文件（${folderBackups.length} 个）`">
              <ul class="space-y-1 text-xs text-muted">
                <li v-for="item in folderBackups.slice(0, 10)" :key="item.name">
                  {{ item.name }}<span v-if="item.isLatest" class="ml-1 text-primary">（恢复用汇总）</span>
                </li>
              </ul>
            </el-collapse-item>
          </el-collapse>
        </div>

        <el-button v-else type="primary" :icon="Link" @click="onBindFolder">绑定本地文件夹</el-button>
        <p v-if="folderError" class="mt-3 text-sm text-danger">{{ folderError }}</p>
      </template>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">数据管理</h2>
      <p class="mb-4 text-sm text-muted">
        全部数据仅存储在本机浏览器中。建议每周导出一次 JSON 备份。
      </p>
      <div class="mb-4 flex flex-wrap gap-2">
        <el-button :icon="Download" @click="exportData">导出数据</el-button>
        <el-upload :auto-upload="false" :show-file-list="false" accept=".json,application/json" :on-change="onImportFileChange">
          <el-button :icon="Upload">导入数据</el-button>
        </el-upload>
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
        <el-button type="danger" plain @click="clearData">清空本地数据</el-button>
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
            <el-button v-if="item.entry" size="small" @click="onResumeSuspended(item.card.entryId)">
              恢复学习
            </el-button>

            <el-select
              v-model="reassignTargets[item.card.entryId]"
              placeholder="重新关联到…"
              size="small"
              filterable
              class="max-w-56"
              aria-label="选择要重新关联的词条"
            >
              <el-option
                v-for="entry in pack.entries.filter((candidate) => !activeEntryIds.has(candidate.id))"
                :key="entry.id"
                :value="entry.id"
                :label="`${entry.lemma}（${entry.meaningZh}）`"
              />
            </el-select>
            <el-button size="small" :disabled="!reassignTargets[item.card.entryId]" @click="onReassignSuspended(item.card.entryId)">
              确认关联
            </el-button>
            <el-button size="small" type="danger" plain @click="onDeleteSuspended(item.card)">删除</el-button>
          </span>
        </li>
      </ul>
      <p v-if="suspendedError" class="mt-3 text-sm text-danger">{{ suspendedError }}</p>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-1 text-base font-semibold">存储与缓存</h2>
      <p v-if="!storageSupported" class="mb-3 text-muted">
        当前浏览器不支持存储用量估算。全部学习数据仍保存在本机 IndexedDB 中。
      </p>
      <template v-else>
        <p class="mb-3 text-text">
          本应用已使用 <strong>{{ formatMegabytes(storageUsageBytes) }}</strong>
          <span class="text-muted">（浏览器配额 {{ formatMegabytes(storageQuotaBytes) }}）</span>
        </p>
        <el-progress :percentage="storagePercent" :stroke-width="10" class="mb-3" />
        <el-alert
          v-if="storageUsageBytes >= STORAGE_WARN_BYTES"
          type="warning"
          :closable="false"
          show-icon
          title="存储用量已超过约 500 MB 提示阈值，建议检查并清理缓存"
          description="清理优先级：可重新生成的 AI 图片 → 可重新生成的 TTS 音频 → 手动选择的其他缓存；学习记录绝不自动清理。"
          class="mb-3"
        />
        <p class="text-muted">
          当前版本的学习资源（词包内容与场景图）随应用内置，尚未启用运行时生成缓存，
          因此没有可单独清理的缓存项；如存储紧张，可在上方导出备份后「清空本地数据」再恢复。
        </p>
      </template>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
      <h2 class="mb-2 text-base font-semibold text-text">词包信息</h2>
      <p>当前词包：{{ pack.title }}（v{{ pack.version }}，共 {{ pack.entries.length }} 词）</p>
      <p class="mt-1">
        词包内容由 AI 生成（source:ai），处于待人工审核状态（qualityStatus:unreviewed），仅用于学习与效果验证。
      </p>
      <p class="mt-1">
        <RouterLink to="/review" class="text-primary underline-offset-4 hover:underline">词包内容人工审核</RouterLink>
      </p>
      <p class="mt-1">今日（业务时区）：{{ todayInBusinessZone(Date.now()) }}</p>
    </section>
  </div>
</template>
