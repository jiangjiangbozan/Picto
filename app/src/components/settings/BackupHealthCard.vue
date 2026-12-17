<script setup lang="ts">
// 备份健康仪表（数据安全兜底 P0）：把「文件夹绑定/权限 + 最近成功备份 + 持久化授权」收敛成
// 一个健康等级与建议动作，放在数据管理区顶部。状态收集在本组件内完成，
// 判定逻辑收敛在 core/backupHealth.ts 纯函数（可单测）；数据导入/恢复后父组件调 reload() 刷新。
import { ElButton, ElMessage, ElTag } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { evaluateBackupHealth, type BackupHealth, type BackupHealthLevel } from '@/core/backupHealth'
import { backupService } from '@/services/backupService'
import { folderSyncService } from '@/services/folderSyncService'
import { mediaBackupService } from '@/services/mediaBackupService'
import { settingsService } from '@/services/settingsService'
import { storageService } from '@/services/storageService'

const health = ref<BackupHealth | null>(null)
const busy = ref(false)
const hasBoundFolder = ref(false)
const permissionGranted = ref(false)

const LEVEL_META: Record<BackupHealthLevel, { type: 'success' | 'warning' | 'danger'; label: string }> = {
  ok: { type: 'success', label: '正常' },
  warn: { type: 'warning', label: '需注意' },
  danger: { type: 'danger', label: '有风险' },
}

onMounted(() => {
  void reload()
})

async function reload(): Promise<void> {
  const [binding, lastAutoSave, lastManualExport, storage, hasData, mediaSummary] = await Promise.all([
    folderSyncService.getBinding(),
    settingsService.getLastAutoSave(),
    settingsService.getLastManualExport(),
    storageService.getStatus(),
    backupService.hasUserData(),
    mediaBackupService.summarize(),
  ])
  hasBoundFolder.value = binding !== undefined
  permissionGranted.value = binding?.permission === 'granted'
  // 最近一次成功备份 = 文件夹自动保存（仅 ok 状态可信）与手动导出中较新者。
  const okAutoSave = lastAutoSave?.status === 'ok' ? lastAutoSave.at : undefined
  const lastBackupAt = [okAutoSave, lastManualExport]
    .filter((at): at is number => typeof at === 'number')
    .sort((a, b) => b - a)[0]
  health.value = evaluateBackupHealth({
    now: Date.now(),
    hasAnyData: hasData,
    folderSupported: folderSyncService.isSupported(),
    folderBound: hasBoundFolder.value,
    folderPermissionGranted: permissionGranted.value,
    lastBackupAt,
    lastAutoSaveStatus: lastAutoSave?.status,
    lastAutoSaveDetail: lastAutoSave?.detail,
    lastMediaExportAt: await settingsService.getLastMediaExport(),
    irreplaceableMediaCount: mediaSummary.speakingRecordings + mediaSummary.examAssets,
    persisted: storage.supported ? storage.persisted : undefined,
  })
}

/** 主动作：按健康等级给出一个最优先的可执行操作；ok 时无动作。 */
const primaryAction = computed<'reauth' | 'saveNow' | 'export' | null>(() => {
  if (!health.value || health.value.level === 'ok') return null
  if (hasBoundFolder.value && !permissionGranted.value) return 'reauth'
  if (hasBoundFolder.value && permissionGranted.value) return 'saveNow'
  return 'export'
})

async function runAction(): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    if (primaryAction.value === 'reauth') {
      const granted = await folderSyncService.requestPermission()
      ElMessage[granted ? 'success' : 'warning'](granted ? '文件夹权限已恢复' : '授权未完成，可稍后在下方文件夹备份区重试')
    } else if (primaryAction.value === 'saveNow') {
      const result = await folderSyncService.saveNow()
      ElMessage.success(`已备份：${result.fileName}`)
    } else {
      backupService.downloadBackup(await backupService.exportAll())
      await settingsService.setLastManualExport(Date.now())
      ElMessage.success('已导出 JSON 备份文件')
    }
    await reload()
  } catch (error: unknown) {
    ElMessage.error(error instanceof Error ? error.message : '操作失败')
    await reload()
  } finally {
    busy.value = false
  }
}

defineExpose({ reload })
</script>

<template>
  <section
    class="rounded-card border p-5"
    :class="{
      'border-border bg-surface': health?.level !== 'danger' && health?.level !== 'warn',
      'border-warn bg-surface': health?.level === 'warn',
      'border-danger bg-surface': health?.level === 'danger',
    }"
  >
    <h2 class="mb-1 flex items-center gap-2 text-base font-semibold">
      数据安全
      <el-tag v-if="health" :type="LEVEL_META[health.level].type" size="small">{{ LEVEL_META[health.level].label }}</el-tag>
    </h2>
    <p v-if="health" class="text-sm text-text">
      <strong :class="{ 'text-danger': health.level === 'danger' }">{{ health.title }}</strong>
      <span class="text-muted"> — {{ health.detail }}</span>
    </p>
    <p v-else class="text-sm text-muted">正在读取备份状态…</p>
    <div v-if="primaryAction" class="mt-3">
      <el-button
        :type="health?.level === 'danger' ? 'danger' : 'primary'"
        size="small"
        :loading="busy"
        @click="runAction"
      >
        {{ primaryAction === 'reauth' ? '重新授权文件夹' : primaryAction === 'saveNow' ? '立即备份' : '立即导出 JSON 备份' }}
      </el-button>
    </div>
  </section>
</template>
