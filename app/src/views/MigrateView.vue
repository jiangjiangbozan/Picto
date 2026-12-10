<script setup lang="ts">
// 设备迁移向导（数据安全兜底 P0）：换浏览器/换电脑时按「旧设备导出 → 新设备导入 → 迁移后校验」
// 三步走，降低手动备份恢复的操作门槛。导出复用 backupService / mediaBackupService 现有能力，
// 页面只做编排、数据规模展示与文案；向导状态存内存，离开页面即弃。
import { ElButton, ElMessage, ElStep, ElSteps } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { backupService } from '@/services/backupService'
import { mediaBackupService, type MediaBackupSummary } from '@/services/mediaBackupService'
import { settingsService } from '@/services/settingsService'

type Inventory = Awaited<ReturnType<typeof backupService.getInventory>>

const step = ref(0)
const inventory = ref<Inventory | null>(null)
const media = ref<MediaBackupSummary | null>(null)
const exportingJson = ref(false)
const exportingMedia = ref(false)
const jsonExportedAt = ref<number | null>(null)
const mediaExportedAt = ref<number | null>(null)

const INVENTORY_LABELS: Record<keyof Inventory, string> = {
  cards: '学习卡片',
  reviewLogs: '复习记录',
  notebook: '生词本',
  sessions: '学习会话',
  dictationLogs: '听写记录',
  recallLogs: '回忆检查',
  typingLogs: '打字记录',
  examAttempts: '机考作答',
  examPapers: '导入套题',
  vocabBooks: '词书',
  vocabEntries: '词书词条',
  synonymLogs: '同义替换练习',
  weeklySnapshots: '历史周报',
  synonymCustomGroups: '自制同义替换组',
}

/** 媒体是否存在可迁移内容（录音/资料/配图任一非空）。 */
const hasMedia = computed(() => (media.value?.resourceFiles ?? 0) + (media.value?.speakingRecordings ?? 0) + (media.value?.examAssets ?? 0) > 0)

onMounted(async () => {
  const [inv, mediaSummary] = await Promise.all([backupService.getInventory(), mediaBackupService.summarize()])
  inventory.value = inv
  media.value = mediaSummary
})

async function exportJson(): Promise<void> {
  exportingJson.value = true
  try {
    backupService.downloadBackup(await backupService.exportAll())
    await settingsService.setLastManualExport(Date.now())
    jsonExportedAt.value = Date.now()
    ElMessage.success('JSON 备份已导出，请妥善保存')
  } finally {
    exportingJson.value = false
  }
}

async function exportMedia(): Promise<void> {
  exportingMedia.value = true
  try {
    const count = await mediaBackupService.exportAndDownload(Date.now())
    if (count === 0) {
      ElMessage.info('本机没有录音、资料或配图可打包，无需媒体包')
      return
    }
    mediaExportedAt.value = Date.now()
    ElMessage.success(`媒体包已导出（${count} 条）`)
  } finally {
    exportingMedia.value = false
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatAt(at: number | null): string {
  if (!at) return ''
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">换设备迁移</h1>
      <RouterLink to="/settings" class="no-underline">
        <el-button link type="primary">返回设置</el-button>
      </RouterLink>
    </div>

    <el-steps :active="step" align-center>
      <el-step title="① 旧设备导出" />
      <el-step title="② 新设备导入" />
      <el-step title="③ 迁移后校验" />
    </el-steps>

    <!-- 第 1 步：旧设备导出 -->
    <section v-if="step === 0" class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <p class="text-sm text-muted">
        全部数据只存在浏览器里，迁移 = 把两类文件带走：<strong>JSON 备份</strong>（学习记录与设置）和
        <strong>媒体包</strong>（录音、资料 PDF/音频、写作配图——这些不进 JSON）。先记下下方数字，迁移后校验用。
      </p>
      <div class="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
        <template v-if="inventory">
          <span v-for="(count, table) in inventory" :key="table" class="text-muted">
            {{ INVENTORY_LABELS[table] }}：<strong class="text-text">{{ count }}</strong>
          </span>
        </template>
        <span v-if="media" class="text-muted">
          媒体条目：<strong class="text-text">
            {{ media.resourceFiles + media.speakingRecordings + media.examAssets }}
          </strong>
          <span class="text-muted">（{{ formatBytes(media.totalBytes) }}）</span>
        </span>
      </div>
      <div class="flex flex-wrap gap-2">
        <el-button type="primary" :loading="exportingJson" @click="exportJson">导出 JSON 备份</el-button>
        <el-button :loading="exportingMedia" @click="exportMedia">导出媒体包</el-button>
        <span v-if="jsonExportedAt" class="self-center text-xs text-muted">JSON 已导出 {{ formatAt(jsonExportedAt) }}</span>
        <span v-if="mediaExportedAt" class="self-center text-xs text-muted">媒体包已导出 {{ formatAt(mediaExportedAt) }}</span>
      </div>
      <el-button type="primary" class="self-start" :disabled="!jsonExportedAt" @click="step = 1">
        已拿到文件，下一步
      </el-button>
      <p class="text-xs text-muted">两个文件都保存到 U 盘 / 网盘等新设备能访问的位置。没有录音与资料时，媒体包可跳过。</p>
    </section>

    <!-- 第 2 步：新设备导入 -->
    <section v-else-if="step === 1" class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <ol class="list-decimal space-y-3 pl-5 text-sm">
        <li>
          新设备安装 <strong>Chromium 系浏览器</strong>（Chrome / Edge）。若此前用 Picto.exe 离线版，
          请同样用启动器打开——数据按 <code>127.0.0.1:17866</code> 这个地址存放，换地址或换端口会看到一份空库。
        </li>
        <li>
          打开 <RouterLink to="/settings" class="text-primary underline-offset-4 hover:underline">设置 → 数据管理 → 导入数据</RouterLink>，
          选择 JSON 备份文件（按「更新时间」合并，旧设备记录较新时不会被覆盖）。
        </li>
        <li v-if="hasMedia">
          打开 <strong>设置 → 媒体备份 → 恢复</strong>，选择媒体包文件（{{ formatBytes(media?.totalBytes ?? 0) }}，
          包含录音、资料与配图）。这一步只恢复媒体，学习记录已在第 2 步导入。
        </li>
        <li v-else>本机没有录音与资料媒体，无需媒体包，跳过此步。</li>
        <li>导入完成后进入下一步校验。</li>
      </ol>
      <div class="flex gap-2">
        <el-button @click="step = 0">上一步</el-button>
        <el-button type="primary" @click="step = 2">导入完成，去校验</el-button>
      </div>
    </section>

    <!-- 第 3 步：迁移后校验 -->
    <section v-else class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <p class="text-sm text-muted">在新设备的「设置 → 数据管理」查看导入结果，并与下方旧设备数字逐项核对：</p>
      <ul class="space-y-2 text-sm">
        <li v-if="inventory" class="flex items-center gap-2">
          学习卡片：
          <strong class="text-text">{{ inventory.cards }}</strong>
          <span class="text-muted">（复习记录 {{ inventory.reviewLogs }}、生词本 {{ inventory.notebook }}）</span>
        </li>
        <li v-if="inventory" class="flex items-center gap-2">
          机考作答：<strong class="text-text">{{ inventory.examAttempts }}</strong>
          <span class="text-muted">（导入套题 {{ inventory.examPapers }}、词书词条 {{ inventory.vocabEntries }}）</span>
        </li>
        <li v-if="media" class="flex items-center gap-2">
          媒体条目：
          <strong class="text-text">{{ media.resourceFiles + media.speakingRecordings + media.examAssets }}</strong>
          <span class="text-muted">（{{ formatBytes(media.totalBytes) }}：资料 {{ media.resourceFiles }}、录音 {{ media.speakingRecordings }}、配图 {{ media.examAssets }}）</span>
        </li>
        <li>随机打开几张旧卡片确认释义与配图正常，播放一段口语录音确认声音文件已恢复。</li>
      </ul>
      <p class="text-xs text-warn">
        校验通过之前，不要清空旧设备的数据；同一浏览器的「清除浏览数据」也会删掉本站记录。
      </p>
      <div class="flex gap-2">
        <el-button @click="step = 1">上一步</el-button>
        <el-button type="primary" @click="step = 0">回到第一步（再导一次）</el-button>
      </div>
    </section>
  </div>
</template>
