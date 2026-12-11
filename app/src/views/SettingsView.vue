<script setup lang="ts">
// 设置页（PRD 9.x）：每日新词目标、暂停新词、计划休息日、数据导出/导入/清空、存储用量。
// 危险操作遵循 general-agents 10.9：导入覆盖前自动备份下载 + 二次确认；清空需二次确认。
// 交互控件统一用 Element Plus（general-agents 17 章），布局与语义色仍走 UnoCSS。
// 文件夹备份、媒体备份、孤立卡片已拆成独立组件：本页只保留「计划 / 数据 / 存储」三类设置。
import { Download, Upload } from '@element-plus/icons-vue'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElProgress,
  ElSwitch,
  ElTag,
  ElUpload,
  type UploadFile,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import FolderBackupSection from '@/components/settings/FolderBackupSection.vue'
import MediaBackupSection from '@/components/settings/MediaBackupSection.vue'
import SuspendedCardsSection from '@/components/settings/SuspendedCardsSection.vue'
import BackupHealthCard from '@/components/settings/BackupHealthCard.vue'
import LearningAlgorithmSection from '@/components/settings/LearningAlgorithmSection.vue'
import ThemePaletteSection from '@/components/settings/ThemePaletteSection.vue'
import { todayInBusinessZone } from '@/core/dayStats'
import { getPack } from '@/packs/environment-60'
import { backupService, type BackupTableName, type RestoreResult } from '@/services/backupService'
import { reminderService } from '@/services/reminderService'
import { settingsService } from '@/services/settingsService'
import { storageService } from '@/services/storageService'
import { runWhenIdle } from '@/utils/idle'

const pack = getPack()
const suspendedSection = ref<InstanceType<typeof SuspendedCardsSection> | null>(null)
const backupHealthCard = ref<InstanceType<typeof BackupHealthCard> | null>(null)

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
  examAttempts: '机考作答记录',
  examPapers: '导入的机考套题',
  vocabBooks: '词书元数据',
  vocabEntries: '词书词条',
  synonymLogs: '同义替换练习',
  weeklySnapshots: '历史周报',
  synonymCustomGroups: '自制同义替换组',
}

const dailyNewGoal = ref(10)
const newCardsPaused = ref(false)
const imagesEnabled = ref(true)
const autoPlayAudio = ref(true)
// 到期提醒：开关状态与权限反馈独立于 savePlan（开启需要用户手势请求通知权限）。
const reminderEnabled = ref(false)
const reminderGranted = ref(true)
const reminderPermissionText = ref('')
const restDays = ref<string[]>([])
const restDayInput = ref('')
const saving = ref(false)
const importError = ref('')
const importResult = ref<RestoreResult | null>(null)

// 存储用量（PRD 7.3/7.4）：navigator.storage.estimate 估算 IndexedDB 等站点存储；
// 达到约 500MB 产品阈值时提醒检查缓存。用量为估算值，不代表浏览器统一配额。
const STORAGE_WARN_BYTES = 500 * 1024 * 1024
const storageUsageBytes = ref(0)
const storageQuotaBytes = ref(0)
const storageSupported = ref(true)
// 持久化授权状态（null=浏览器不支持 persist/persisted 探测）。
const storagePersisted = ref<boolean | null>(null)

/** 存储用量占配额的百分比（el-progress 展示）。 */
const storagePercent = computed(() => {
  if (!storageQuotaBytes.value) return 0
  return Math.min(100, Math.round((storageUsageBytes.value / storageQuotaBytes.value) * 100))
})

onMounted(async () => {
  dailyNewGoal.value = await settingsService.getDailyNewGoal()
  newCardsPaused.value = await settingsService.getNewCardsPaused()
  imagesEnabled.value = await settingsService.getImagesEnabled()
  autoPlayAudio.value = await settingsService.getAutoPlayAudio()
    restDays.value = [...(await settingsService.getRestDays())]
    reminderEnabled.value = await settingsService.getReminderEnabled()
    updateReminderPermissionText()
    // 存储用量不影响页面可用性，放到浏览器空闲时再估算（D45）。
    runWhenIdle(() => void loadStorageUsage())
  })

async function loadStorageUsage(): Promise<void> {
  // 统一走 storageService：同时取持久化授权与用量，避免视图直接摸 navigator API。
  const status = await storageService.getStatus()
  storageSupported.value = status.supported
  storagePersisted.value = status.supported ? status.persisted : null
  storageUsageBytes.value = status.usage
  storageQuotaBytes.value = status.quota
}

function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`
}

/** 到期提醒开关切换：开启时请求通知权限（用户手势内），失败回弹开关并给可见原因。 */
async function onReminderToggle(enabled: boolean | string | number): Promise<void> {
  if (enabled !== true) {
    await reminderService.disable()
    reminderPermissionText.value = ''
    return
  }
  const granted = await reminderService.enable()
  reminderEnabled.value = granted
  reminderGranted.value = granted
  if (granted) {
    reminderPermissionText.value = '已开启：应用打开期间，有到期卡片时会收到系统通知。'
  } else {
    reminderPermissionText.value = reminderService.isSupported()
      ? '通知权限未获浏览器授予，请检查浏览器通知设置后重试。'
      : '当前环境不支持系统通知。'
  }
}

function updateReminderPermissionText(): void {
  if (!reminderEnabled.value) {
    reminderPermissionText.value = ''
    return
  }
  reminderGranted.value = reminderService.permission() === 'granted'
  reminderPermissionText.value = reminderGranted.value
    ? '已开启：应用打开期间，有到期卡片时会收到系统通知。'
    : '通知权限未获浏览器授予，请检查浏览器通知设置后重试。'
}

async function savePlan(): Promise<void> {
  saving.value = true
  try {
    const goal = Math.min(200, Math.max(1, Math.round(dailyNewGoal.value)))
    dailyNewGoal.value = goal
    await settingsService.setDailyNewGoal(goal)
    await settingsService.setNewCardsPaused(newCardsPaused.value)
    await settingsService.setImagesEnabled(imagesEnabled.value)
    await settingsService.setAutoPlayAudio(autoPlayAudio.value)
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
  // 记录手动导出时刻：备份健康仪表据此判定「最近一次成功备份」。
  await settingsService.setLastManualExport(Date.now())
  backupHealthCard.value?.reload()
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
    await suspendedSection.value?.reload()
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
  await suspendedSection.value?.reload()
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

    <ThemePaletteSection />

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">学习计划</h2>      <p class="mb-4 text-sm text-muted">每日目标影响新词量；到期复习不受影响。</p>
      <div class="mb-4 flex items-center gap-3">
        <span class="text-sm text-text">每日新词目标（1–200）</span>
        <el-input-number v-model="dailyNewGoal" :min="1" :max="200" />
      </div>
      <div class="mb-4 flex items-center gap-3 text-sm text-text">
        <el-switch v-model="newCardsPaused" />
        暂停新词（只复习到期卡片）
      </div>
      <div class="mb-4 flex items-center gap-3 text-sm text-text">
        <el-switch v-model="imagesEnabled" />
        显示场景图片（关闭可节省流量，不影响学习）
      </div>
      <div class="mb-4 flex items-center gap-3 text-sm text-text">
        <el-switch v-model="autoPlayAudio" />
        学习卡片自动播放发音（新卡出现时自动朗读）
      </div>
      <div class="mb-4 text-sm text-text">
        <div class="flex items-center gap-3">
          <el-switch v-model="reminderEnabled" @change="onReminderToggle" />
          到期提醒（应用打开期间经系统通知，每 4 小时至多一次）
        </div>
        <p v-if="reminderPermissionText" class="mt-1 text-xs" :class="reminderGranted ? 'text-muted' : 'text-danger'">
          {{ reminderPermissionText }}
        </p>
      </div>
      <el-button type="primary" :loading="saving" @click="savePlan">保存计划</el-button>
    </section>

    <LearningAlgorithmSection />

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

    <FolderBackupSection @restored="suspendedSection?.reload()" />

    <BackupHealthCard ref="backupHealthCard" />

    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">数据管理</h2>
      <p class="mb-4 text-sm text-muted">
        全部数据仅存储在本机浏览器中。建议每周导出一次 JSON 备份。
        资料库 PDF/音频与口语录音体积大，不进入 JSON 备份：资料可重新导入，录音换机或清空后需重新录制。
      </p>
      <div class="mb-4 flex flex-wrap gap-2">
        <el-button :icon="Download" @click="exportData">导出数据</el-button>
        <el-upload :auto-upload="false" :show-file-list="false" accept=".json,application/json" :on-change="onImportFileChange">
          <el-button :icon="Upload">导入数据</el-button>
        </el-upload>
        <RouterLink to="/migrate" class="no-underline">
          <el-button>换设备迁移</el-button>
        </RouterLink>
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

    <MediaBackupSection @exported="backupHealthCard?.reload()" />

    <SuspendedCardsSection ref="suspendedSection" />

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-1 text-base font-semibold">存储与缓存</h2>
      <p v-if="!storageSupported" class="mb-3 text-muted">
        当前浏览器不支持存储用量估算。全部学习数据仍保存在本机 IndexedDB 中。
      </p>
      <template v-else>
        <p class="mb-3 flex flex-wrap items-center gap-2 text-text">
          持久化存储：
          <el-tag v-if="storagePersisted === true" type="success" size="small">已授予</el-tag>
          <el-tag v-else-if="storagePersisted === false" type="warning" size="small">未授予</el-tag>
          <el-tag v-else type="info" size="small">不支持</el-tag>
          <span class="text-muted">未授予时磁盘紧张，浏览器可能自动回收本站数据；已安装到桌面或常用站点通常自动授予。</span>
        </p>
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
