<script setup lang="ts">
// 媒体备份（从 SettingsView 拆出）：JSON 备份不含 Blob，这里把资料库 PDF/音频、
// 口语录音、写作配图打成 .picto-media 容器，换机后可整体恢复；只存本机，不上传。
import { Download, Upload } from '@element-plus/icons-vue'
import { ElButton, ElMessageBox, ElUpload, type UploadFile } from 'element-plus'
import { onMounted, ref } from 'vue'
import { mediaBackupService, type MediaBackupSummary } from '@/services/mediaBackupService'
import { folderSyncService } from '@/services/folderSyncService'
import { settingsService } from '@/services/settingsService'
import { formatBytes } from '@/utils/format'

const emit = defineEmits<{
  /** 媒体包导出成功（count>0）后通知父组件，用于刷新备份健康仪表。 */
  exported: []
}>()

const mediaSummary = ref<MediaBackupSummary | null>(null)
const mediaBusy = ref(false)
const mediaError = ref('')
const mediaMessage = ref('')
const folderBound = ref(false)

onMounted(async () => {
  await loadMediaSummary()
  // 已绑定本地文件夹时，允许直接恢复 latest 媒体包，不必再手动找文件。
  try {
    folderBound.value = Boolean(await folderSyncService.getBinding())
  } catch (error) {
    folderBound.value = false
    console.warn('读取文件夹绑定失败，媒体恢复仅保留文件选择入口：', error)
  }
})

/** 读取媒体条数与体积；失败写进可见错误，不用 0 掩盖查询失败。 */
async function loadMediaSummary(): Promise<void> {
  try {
    mediaSummary.value = await mediaBackupService.summarize()
  } catch (error) {
    mediaError.value = error instanceof Error ? `媒体统计失败：${error.message}` : '媒体统计失败'
  }
}

async function exportMedia(): Promise<void> {
  mediaBusy.value = true
  mediaError.value = ''
  mediaMessage.value = ''
  try {
    const count = await mediaBackupService.exportAndDownload(Date.now())
    mediaMessage.value =
      count === 0 ? '没有可导出的媒体：资料库、口语录音、机考配图都为空。' : `已导出 ${count} 个媒体文件，保存为 .picto-media 备份包。`
    if (count > 0) {
      // 记录媒体导出时刻：备份健康仪表据此判断「录音换机后无法恢复」的风险。
      await settingsService.setLastMediaExport(Date.now())
      emit('exported')
    }
    await loadMediaSummary()
  } catch (error) {
    mediaError.value = error instanceof Error ? `媒体导出失败：${error.message}` : '媒体导出失败'
  } finally {
    mediaBusy.value = false
  }
}

async function onMediaFileChange(uploadFile: UploadFile): Promise<void> {
  const file = uploadFile.raw
  mediaError.value = ''
  mediaMessage.value = ''
  if (!file) return
  try {
    await ElMessageBox.confirm(
      '从媒体包恢复会按记录 ID 覆盖本机同 ID 的资料、录音与配图，其他数据不动。是否继续？',
      '恢复媒体',
      { type: 'warning', confirmButtonText: '恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  mediaBusy.value = true
  try {
    const result = await mediaBackupService.restore(file)
    mediaMessage.value = `已恢复：资料 ${result.resourceFiles} · 录音 ${result.speakingRecordings} · 配图 ${result.examAssets}`
    await loadMediaSummary()
  } catch (error) {
    mediaError.value = error instanceof Error ? `媒体恢复失败：${error.message}` : '媒体恢复失败'
  } finally {
    mediaBusy.value = false
  }
}

/** 从已绑定的本地文件夹恢复 latest 媒体包（与 JSON 备份共用绑定目录）。 */
async function restoreMediaFromFolder(): Promise<void> {
  mediaError.value = ''
  mediaMessage.value = ''
  try {
    await ElMessageBox.confirm(
      '从绑定文件夹的最近媒体包恢复？会按记录 ID 覆盖本机同 ID 的资料、录音与配图。',
      '从文件夹恢复媒体',
      { type: 'warning', confirmButtonText: '恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  mediaBusy.value = true
  try {
    const result = await folderSyncService.restoreMediaLatest()
    mediaMessage.value = `已从文件夹恢复：资料 ${result.resourceFiles} · 录音 ${result.speakingRecordings} · 配图 ${result.examAssets}`
    await loadMediaSummary()
  } catch (error) {
    mediaError.value = error instanceof Error ? `文件夹媒体恢复失败：${error.message}` : '文件夹媒体恢复失败'
  } finally {
    mediaBusy.value = false
  }
}
</script>

<template>
  <section class="rounded-card border border-border bg-surface p-5">
    <h2 class="mb-1 text-base font-semibold">媒体备份（资料 / 录音 / 配图）</h2>
    <p class="mb-3 text-sm text-muted">
      JSON 备份不含大文件。这里把资料库的 PDF 与音频、口语录音、写作 Task 1 配图打成一个 .picto-media 包，
      换机或重装后可整体恢复；包只存本机，不上传。
    </p>
    <p v-if="mediaSummary" class="mb-3 text-xs text-muted">
      资料 {{ mediaSummary.resourceFiles }} 个 · 录音 {{ mediaSummary.speakingRecordings }} 条 · 配图
      {{ mediaSummary.examAssets }} 张 · 合计 {{ formatBytes(mediaSummary.totalBytes) }}
    </p>
    <div class="flex flex-wrap gap-2">
      <el-button :icon="Download" :loading="mediaBusy" @click="exportMedia">导出媒体包</el-button>
      <el-upload
        :auto-upload="false"
        :show-file-list="false"
        accept=".picto-media,application/octet-stream"
        :on-change="onMediaFileChange"
      >
        <el-button :icon="Upload" :loading="mediaBusy">恢复媒体包</el-button>
      </el-upload>
      <el-button v-if="folderBound" :loading="mediaBusy" @click="restoreMediaFromFolder">
        从绑定文件夹恢复最近媒体
      </el-button>
    </div>
    <p v-if="mediaMessage" class="mt-2 text-xs text-muted">{{ mediaMessage }}</p>
    <p v-if="mediaError" class="mt-2 text-xs text-danger">{{ mediaError }}</p>
  </section>
</template>
