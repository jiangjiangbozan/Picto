<script setup lang="ts">
// 本地文件夹自动备份（从 SettingsView 拆出）：File System Access API 绑定目录，
// 定时写入时间戳 JSON + latest 汇总；仅应用打开时生效（D35）。恢复后通知父页刷新孤立卡片。
import { Link } from '@element-plus/icons-vue'
import {
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElTag,
} from 'element-plus'
import { onMounted, ref } from 'vue'
import { LATEST_FILE_NAME } from '@/core/folderBackup'
import {
  folderSyncService,
  type BackupFileInfo,
  type FolderBindingInfo,
  type SaveResult,
} from '@/services/folderSyncService'
import { settingsService } from '@/services/settingsService'
import type { BackupTableName, RestoreResult } from '@/services/backupService'
import { BACKUP_TABLE_COUNT, backupService } from '@/services/backupService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const emit = defineEmits<{ restored: [result: RestoreResult] }>()

const folderSupported = folderSyncService.isSupported()
const folderBinding = ref<FolderBindingInfo | null>(null)
const folderSaveResult = ref<SaveResult | null>(null)
const folderLastAutoSave = ref<{ at: number; status: 'ok' | 'error' | 'permission'; detail?: string } | undefined>(undefined)
const folderError = ref('')
const folderRestoreResult = ref<RestoreResult | null>(null)
const folderBusy = ref(false)
const autoSaveMinutes = ref(0)
const autoMediaSaveMinutes = ref(0)
const folderLastMediaSave = ref<{ at: number; status: 'ok' | 'error' | 'permission'; detail?: string } | undefined>(undefined)
const mediaSaveResult = ref<{ fileName: string; count: number; at: number } | null>(null)
const folderBackups = ref<BackupFileInfo[]>([])
const folderBackupsTruncated = ref(false)
const folderBackupsLoading = ref(false)
/** 备份文件列表为按需扫描（D45）：目录可能是大文件夹，进入设置页时不自动遍历。 */
const folderBackupsLoaded = ref(false)

onMounted(loadFolderBackup)

async function loadFolderBackup(): Promise<void> {
  if (!folderSupported) return
  const [binding, minutes, last, mediaMinutes, lastMedia] = await Promise.all([
    folderSyncService.getBinding(),
    settingsService.getAutoSaveMinutes(),
    settingsService.getLastAutoSave(),
    settingsService.getAutoMediaSaveMinutes(),
    settingsService.getLastAutoMediaSave(),
  ])
  folderBinding.value = binding ?? null
  autoSaveMinutes.value = minutes
  folderLastAutoSave.value = last
  autoMediaSaveMinutes.value = mediaMinutes
  folderLastMediaSave.value = lastMedia
}

/** 按需扫描绑定文件夹里的备份文件（用户点击触发；目录过大时只列出扫描到的部分）。 */
async function loadFolderBackups(): Promise<void> {
  folderBackupsLoading.value = true
  folderError.value = ''
  try {
    const { files, truncated } = await folderSyncService.listBackups()
    folderBackups.value = files
    folderBackupsTruncated.value = truncated
    folderBackupsLoaded.value = true
  } catch (error) {
    folderError.value = error instanceof Error ? error.message : '读取文件夹失败'
  } finally {
    folderBackupsLoading.value = false
  }
}

async function onBindFolder(): Promise<void> {
  folderError.value = ''
  try {
    folderBinding.value = await folderSyncService.bindFolder()
    folderBackups.value = []
    folderBackupsLoaded.value = false
    folderBackupsTruncated.value = false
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
    // 保存后文件列表已变化，标记为需重新扫描，避免自动遍历大目录。
    folderBackupsLoaded.value = false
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

async function onAutoMediaSaveMinutesChange(): Promise<void> {
  const parsed = Number.parseInt(String(autoMediaSaveMinutes.value), 10)
  const bounded = Number.isFinite(parsed) ? Math.min(1440, Math.max(0, parsed)) : 0
  autoMediaSaveMinutes.value = bounded
  await settingsService.setAutoMediaSaveMinutes(bounded)
  ElMessage.success(bounded > 0 ? `已开启媒体自动备份（每 ${bounded} 分钟）` : '已关闭媒体自动备份')
}

async function onSaveMediaNow(): Promise<void> {
  folderError.value = ''
  folderBusy.value = true
  try {
    mediaSaveResult.value = await folderSyncService.saveMediaNow()
    folderLastMediaSave.value = await settingsService.getLastAutoMediaSave()
    ElMessage.success(mediaSaveResult.value.count > 0 ? '媒体已写入绑定文件夹' : '没有媒体文件可备份')
  } catch (error) {
    folderError.value = error instanceof Error ? `媒体备份失败：${error.message}` : '媒体备份失败'
  } finally {
    folderBusy.value = false
  }
}

async function onRestoreFromFolder(): Promise<void> {
  await restoreBackup(LATEST_FILE_NAME)
}

/** 恢复指定备份：先下载当前数据兜底，再按记录 ID/更新时间合并；文件列表里每个条目都可选。 */
async function restoreBackup(name: string): Promise<void> {
  folderError.value = ''
  folderRestoreResult.value = null
  const isLatest = name === LATEST_FILE_NAME
  try {
    await ElMessageBox.confirm(
      isLatest
        ? '从绑定文件夹恢复最近一次自动备份？恢复按“更新时间”逐条合并，导入前会先下载一份当前数据备份。'
        : `从备份「${name}」恢复？恢复会把该文件里的记录按更新时间合并进当前数据，导入前会先下载一份当前数据备份。`,
      isLatest ? '从文件夹恢复' : '恢复历史备份',
      { type: 'warning', confirmButtonText: '恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  folderBusy.value = true
  try {
    backupService.downloadBackup(await backupService.exportAll())
    const result = await folderSyncService.restoreFile(name)
    folderRestoreResult.value = result
    emit('restored', result)
    ElMessage.success(isLatest ? '已从文件夹恢复最近备份' : `已从「${name}」恢复`)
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

function mergeTotals(result: RestoreResult): { added: number; updated: number; skipped: number } {
  const totals = { added: 0, updated: 0, skipped: 0 }
  for (const table of Object.keys(result.tables) as BackupTableName[]) {
    totals.added += result.tables[table].added
    totals.updated += result.tables[table].updated
    totals.skipped += result.tables[table].skipped
  }
  return totals
}
</script>

<template>
  <section class="rounded-card border border-border bg-surface p-5 text-sm">
    <h2 class="mb-1 text-base font-semibold">本地文件夹自动备份</h2>
    <p v-if="!folderSupported" class="mb-3 text-warn">
      当前浏览器不支持绑定本地文件夹（需要 Chromium 系浏览器）。你仍可用下方「数据管理」手动导出/导入 JSON。
    </p>
    <template v-else>
      <p class="mb-4 text-muted">
        绑定一个本地文件夹后，学习记录会定期自动写入其中（时间戳 JSON + 最近备份汇总文件），
        出现意外时可从最近备份恢复。自动保存只含 {{ BACKUP_TABLE_COUNT }} 张非媒体表，<strong class="text-text">不包含录音、PDF、配图</strong>；
        这些请用下方「媒体备份」单独导出。自动保存只在应用打开期间执行。
      </p>

      <div v-if="folderBinding" class="mb-4 space-y-3">
        <div class="flex items-center gap-2">
          <span class="text-text">已绑定文件夹：<strong>{{ folderBinding.name }}</strong></span>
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

        <div class="rounded-control bg-surface-muted p-3">
          <p class="text-text">媒体自动备份（录音 / PDF / 配图）</p>
          <p class="mt-1 text-xs leading-5 text-muted">
            默认关闭：媒体包可能有几百 MB，不能套用学习记录的 5 分钟间隔。开启后会按独立间隔写入同一文件夹，
            同时保留 latest 媒体包方便恢复；建议先确认磁盘空间。
          </p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <el-input-number v-model="autoMediaSaveMinutes" :min="0" :max="1440" @change="onAutoMediaSaveMinutesChange" />
            <span class="text-xs text-muted">分钟（0 = 关闭）</span>
            <el-button size="small" :loading="folderBusy" @click="onSaveMediaNow">立即备份媒体</el-button>
          </div>
          <p v-if="folderLastMediaSave" class="mt-1 text-xs text-muted">
            上次媒体备份：{{ formatMonthDay(folderLastMediaSave.at) }} {{ formatClock(folderLastMediaSave.at) }}
            <template v-if="folderLastMediaSave.status === 'ok'">（成功）</template>
            <template v-else-if="folderLastMediaSave.status === 'permission'">（权限未授权）</template>
            <template v-else>（失败：{{ folderLastMediaSave.detail ?? '未知原因' }}）</template>
          </p>
          <p v-if="mediaSaveResult?.count" class="mt-1 text-xs text-success">
            已写入 {{ mediaSaveResult.count }} 个媒体文件：{{ mediaSaveResult.fileName }}
          </p>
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

        <!-- 备份文件列表按需扫描（D45）：大目录不在进入页面时遍历 -->
        <div class="space-y-2">
          <el-button size="small" :loading="folderBackupsLoading" @click="loadFolderBackups">
            {{ folderBackupsLoaded ? '重新扫描备份文件' : '查看文件夹内备份文件' }}
          </el-button>
          <template v-if="folderBackupsLoaded">
            <p v-if="folderBackups.length === 0" class="text-xs text-muted">文件夹内还没有本应用生成的备份文件。</p>
            <el-collapse v-else class="border-0">
              <el-collapse-item :title="`文件夹内备份文件（${folderBackups.length} 个）`">
                <ul class="space-y-2 text-xs text-muted">
                  <li v-for="item in folderBackups.slice(0, 20)" :key="item.name" class="flex flex-wrap items-center justify-between gap-2">
                    <span class="min-w-0 break-all">
                      {{ item.name }}<span v-if="item.isLatest" class="ml-1 text-primary">（恢复用汇总）</span>
                    </span>
                    <el-button size="small" link type="primary" :disabled="folderBusy" @click="restoreBackup(item.name)">
                      恢复此备份
                    </el-button>
                  </li>
                </ul>
              </el-collapse-item>
            </el-collapse>
            <p v-if="folderBackupsTruncated" class="text-xs text-warn">
              该文件夹条目过多，只扫描了前 2000 项；为安全起见本次不做旧备份清理。
            </p>
          </template>
        </div>
      </div>

      <el-button v-else type="primary" :icon="Link" @click="onBindFolder">绑定本地文件夹</el-button>
      <p v-if="folderError" class="mt-3 text-sm text-danger">{{ folderError }}</p>
    </template>
  </section>
</template>
