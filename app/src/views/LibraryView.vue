<script setup lang="ts">
/**
 * @description 资料库：用户本地导入的雅思真题/解析 PDF 与听力音频（Blob 存 IndexedDB，不上传）。
 * 支持「选择文件夹」整目录导入（webkitdirectory）：扫描归类 → 勾选预览 → 配额预检 →
 * 分批导入进度条。按剑 N 分组展示，音频内嵌播放，PDF 跳转阅读器页。
 */
import { Delete, Document, Folder, Headset, Reading, Upload } from '@element-plus/icons-vue'
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElEmpty,
  ElIcon,
  ElMessage,
  ElMessageBox,
  ElProgress,
  ElResult,
  ElTable,
  ElTableColumn,
  type TableInstance,
} from 'element-plus'
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { RESOURCE_KIND_LABELS, RESOURCE_MODULE_LABELS, duplicateKey, scanResources } from '@/core/libraryScan'
import type { ResourceFileMeta, ResourceKind, ScannedResource } from '@/models/library'
import { libraryService, type ImportProgress } from '@/services/libraryService'
import { librarySyncService, type LibrarySyncStatus } from '@/services/librarySyncService'
import { formatBytes } from '@/utils/format'

const resources = ref<ResourceFileMeta[]>([])
const loading = ref(true)
const usageText = ref('—')
const quotaText = ref('—')

// 导入流程状态
const importVisible = ref(false)
const scanned = ref<ScannedResource[]>([])
const checked = ref<Set<File>>(new Set())
const importTableRef = ref<TableInstance>()
const selectionReady = ref(false)
const quotaWarning = ref('')
const importing = ref(false)
const progress = ref<ImportProgress | null>(null)
const importDone = ref<{ importedCount: number; skippedCount: number; failedCount: number } | null>(null)

const GROUPS: Array<{ label: string; kind: ResourceKind }> = [
  { label: '真题试卷', kind: 'exam-paper' },
  { label: '解析讲义', kind: 'analysis' },
  { label: '听力音频', kind: 'audio' },
]

const groupedByBook = computed(() => {
  const map = new Map<number | null, ResourceFileMeta[]>()
  for (const item of resources.value) {
    const bucket = map.get(item.bookNo) ?? []
    bucket.push(item)
    map.set(item.bookNo, bucket)
  }
  return [...map.entries()].sort(([a], [b]) => (a ?? 99) - (b ?? 99))
})

const checkedCount = computed(() => checked.value.size)
const checkedBytes = computed(() =>
  scanned.value.filter((item) => checked.value.has(item.file)).reduce((sum, item) => sum + item.file.size, 0),
)

const scannedRecognized = computed(() => scanned.value.filter((item) => item.recognized))
const percent = computed(() => {
  if (!progress.value || progress.value.totalBytes === 0) return 0
  return Math.min(100, Math.round((progress.value.importedBytes / progress.value.totalBytes) * 100))
})

onMounted(refresh)

async function refresh(): Promise<void> {
  loading.value = true
  try {
    resources.value = await libraryService.listResources()
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate()
      usageText.value = formatBytes(estimate.usage ?? 0)
      quotaText.value = formatBytes(estimate.quota ?? 0)
    }
  } finally {
    loading.value = false
  }
}

// ---------- 导入 ----------

function onPickFolder(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? []).filter((file) => file.name !== '.DS_Store')
  input.value = ''
  openPreview(files)
}

function onPickFiles(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  openPreview(files)
}

async function openPreview(files: File[]): Promise<void> {
  if (files.length === 0) {
    ElMessage.warning('没有选择任何文件')
    return
  }
  scanned.value = scanResources(files)
  // 已导入过的同键文件默认取消勾选。
  const existing = await libraryService.existingDuplicateKeys()
  checked.value = new Set(scanned.value.filter((item) => !existing.has(duplicateKey(item))).map((item) => item.file))
  selectionReady.value = false
  quotaWarning.value = ''
  importDone.value = null
  progress.value = null
  importVisible.value = true
}

/** 对话框打开后把默认勾选同步到 el-table 的 selection 列。 */
async function restoreSelection(): Promise<void> {
  await nextTick()
  const table = importTableRef.value
  if (!table) return
  table.clearSelection()
  for (const item of scanned.value) {
    if (checked.value.has(item.file)) table.toggleRowSelection(item, true)
  }
  selectionReady.value = true
}

function onSelectionChange(rows: ScannedResource[]): void {
  if (!selectionReady.value) return
  checked.value = new Set(rows.map((row) => row.file))
}function kindLabel(kind: ResourceKind): string {
  return RESOURCE_KIND_LABELS[kind]
}

async function confirmImport(): Promise<void> {
  const items = scanned.value.filter((item) => checked.value.has(item.file))
  if (items.length === 0) {
    ElMessage.warning('请至少勾选一个文件')
    return
  }
  importing.value = true
  try {
    const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0)
    const quota = await libraryService.checkQuota(totalBytes)
    if (!quota.ok && quota.message) quotaWarning.value = quota.message

    const existing = await libraryService.existingDuplicateKeys()
    const outcome = await libraryService.importResources(items, existing, (p) => {
      progress.value = p
    })
    importDone.value = {
      importedCount: outcome.importedCount,
      skippedCount: outcome.skippedCount,
      failedCount: outcome.failed.length,
    }
    await refresh()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '导入失败')
  } finally {
    importing.value = false
  }
}

// ---------- 播放与删除 ----------

const playingUrl = ref('')
const playingId = ref('')

// ---------- 自动同步（绑定资料文件夹后启动即增量导入） ----------
const syncBinding = ref<FileSystemDirectoryHandle | undefined>(undefined)
const syncStatus = ref<LibrarySyncStatus>('idle')
const syncMessage = ref('')
const syncRunning = ref(false)

onMounted(async () => {
  syncBinding.value = await librarySyncService.getBinding()
})

async function bindFolderAndSync(): Promise<void> {
  syncRunning.value = true
  try {
    const result = await librarySyncService.bindAndSync((message) => {
      syncMessage.value = message
    })
    syncStatus.value = result.status
    syncMessage.value = result.message
    syncBinding.value = await librarySyncService.getBinding()
    await refresh()
    if (result.status === 'ok') ElMessage.success(result.message)
    else if (result.status !== 'permission') ElMessage.warning(result.message)
  } finally {
    syncRunning.value = false
  }
}

async function syncNow(): Promise<void> {
  const binding = syncBinding.value
  if (!binding || syncRunning.value) return
  // 权限可能过期为 prompt：需在手势内请求。
  if ((await binding.queryPermission({ mode: 'read' })) !== 'granted') {
    if ((await binding.requestPermission({ mode: 'read' })) !== 'granted') {
      syncStatus.value = 'permission'
      syncMessage.value = '文件夹访问权限未授权，无法同步'
      return
    }
  }
  syncRunning.value = true
  try {
    const result = await librarySyncService.syncFromHandle(binding, (message) => {
      syncMessage.value = message
    })
    syncStatus.value = result.status
    syncMessage.value = result.message
    await refresh()
    if (result.status === 'ok') ElMessage.success(result.message)
    else ElMessage.warning(result.message)
  } finally {
    syncRunning.value = false
  }
}

async function unbindFolder(): Promise<void> {
  await librarySyncService.unbind()
  syncBinding.value = undefined
  syncStatus.value = 'idle'
  syncMessage.value = ''
  ElMessage.success('已解除绑定资料文件夹')
}

async function playAudio(item: ResourceFileMeta): Promise<void> {
  if (playingId.value === item.id) return
  stopAudio()
  const full = await libraryService.getResource(item.id)
  if (!full) return
  playingUrl.value = URL.createObjectURL(full.blob)
  playingId.value = item.id
}

function stopAudio(): void {
  if (playingUrl.value) URL.revokeObjectURL(playingUrl.value)
  playingUrl.value = ''
  playingId.value = ''
}

async function removeResource(item: ResourceFileMeta): Promise<void> {
  try {
    await ElMessageBox.confirm(`删除「${item.title}」？文件将从资料库移除（可重新导入恢复）。`, '删除资料', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  if (playingId.value === item.id) stopAudio()
  await libraryService.removeResource(item.id)
  await refresh()
  ElMessage.success('已删除')
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="type-h1">资料库</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div class="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
        <div class="flex items-center gap-2 text-sm text-muted">
          <el-icon><Folder /></el-icon>
          存储用量 {{ usageText }} / 配额 {{ quotaText }}
        </div>
        <p class="text-xs text-muted">
          共 {{ resources.length }} 个文件 · 资料只存本机浏览器，不参与 JSON 备份，删除后可重新导入
        </p>
        <!-- 自动同步：绑定一次资料文件夹，之后每次打开应用自动增量导入新文件 -->
        <div class="rounded-control bg-surface-muted p-3">
          <p class="text-xs font-semibold text-text">自动同步</p>
          <p class="mt-1 text-xs text-muted">
            {{
              syncBinding
                ? `已绑定：${syncBinding.name} · 每次打开应用自动导入新增文件`
                : '绑定资料文件夹后，应用启动时自动扫描并导入新增的真题 / 解析 / 音频'
            }}
          </p>
          <div class="mt-2 flex flex-wrap gap-2">
            <el-button v-if="!syncBinding" size="small" type="primary" :loading="syncRunning" @click="bindFolderAndSync">
              绑定资料文件夹
            </el-button>
            <template v-else>
              <el-button size="small" type="primary" plain :loading="syncRunning" @click="syncNow">立即同步</el-button>
              <el-button size="small" @click="unbindFolder">解除绑定</el-button>
            </template>
          </div>
          <p v-if="syncMessage" class="mt-2 truncate text-xs" :class="syncStatus === 'error' ? 'text-danger' : 'text-muted'" :title="syncMessage">
            {{ syncMessage }}
          </p>
        </div>
      </div>
      <div class="flex flex-col justify-center gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
        <label class="flex cursor-pointer items-center justify-center gap-2 rounded-control bg-primary-fill px-4 py-2.5 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90">
          <input type="file" webkitdirectory multiple class="hidden" aria-label="选择资料文件夹" @change="onPickFolder" />
          <el-icon><Upload /></el-icon>
          选择文件夹导入（真题 / 解析 / 音频）
        </label>
        <label class="flex cursor-pointer items-center justify-center gap-2 rounded-control border border-border px-4 py-2 text-xs text-muted transition-colors hover:border-primary hover:text-primary">
          <input type="file" multiple accept=".pdf,.mp3,.m4a,.wav" class="hidden" aria-label="选择资料文件" @change="onPickFiles" />
          或选择多个文件
        </label>
      </div>
    </div>

    <div v-if="loading" class="text-sm text-muted">加载中…</div>

    <div v-else-if="resources.length === 0" class="py-10">
      <el-empty description="资料库还是空的：点上方「选择文件夹导入」，选中你的雅思资料目录即可自动归类">
        <template #image><el-icon :size="48" class="text-muted"><Folder /></el-icon></template>
      </el-empty>
    </div>

    <!-- 按册号分组 -->
    <section
      v-for="[bookNo, items] in groupedByBook"
      :key="`${bookNo}`"
      class="overflow-hidden rounded-card border border-border bg-surface"
    >
      <header class="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
        <h2 class="text-base font-semibold text-text">
          {{ bookNo === null ? '未归类' : `剑桥雅思 ${bookNo}` }}
        </h2>
        <span class="text-xs text-muted">{{ items.length }} 个文件 · {{ formatBytes(items.reduce((sum, i) => sum + i.sizeBytes, 0)) }}</span>
      </header>

      <template v-for="group in GROUPS" :key="group.kind">
        <div
          v-for="item in items.filter((entry) => entry.kind === group.kind).sort((a, b) => {
            if (a.testNo !== b.testNo) return (a.testNo ?? 9) - (b.testNo ?? 9)
            if (a.sectionNo !== b.sectionNo) return (a.sectionNo ?? 9) - (b.sectionNo ?? 9)
            return a.title.localeCompare(b.title, 'zh-Hans-CN')
          })"
          :key="item.id"
          class="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-b-0 transition-colors duration-200 hover:bg-surface-muted"
        >
          <div class="flex min-w-0 items-center gap-2">
            <el-icon class="shrink-0" :class="item.kind === 'audio' ? 'text-primary' : 'text-muted'">
              <Headset v-if="item.kind === 'audio'" />
              <Reading v-else-if="item.kind === 'analysis'" />
              <Document v-else />
            </el-icon>
            <div class="flex min-w-0 flex-col">
              <span class="truncate text-text" :title="item.fileName">{{ item.title }}</span>
              <span class="text-xs text-muted">
                {{ RESOURCE_KIND_LABELS[item.kind] }}
                <template v-if="item.module !== 'general'"> · {{ RESOURCE_MODULE_LABELS[item.module] }}</template>
                <template v-if="item.testNo"> · Test {{ item.testNo }}<template v-if="item.sectionNo"> Part {{ item.sectionNo }}</template></template>
                · {{ formatBytes(item.sizeBytes) }}
              </span>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <el-button v-if="item.kind === 'audio'" size="small" :type="playingId === item.id ? 'success' : 'default'" plain @click="playAudio(item)">
              {{ playingId === item.id ? '播放中' : '播放' }}
            </el-button>
            <RouterLink v-else :to="`/library/read/${item.id}`" class="no-underline">
              <el-button size="small" type="primary" plain>阅读</el-button>
            </RouterLink>
            <el-button size="small" type="danger" plain :icon="Delete" aria-label="删除" @click="removeResource(item)" />
          </div>
        </div>
      </template>
    </section>

    <!-- 内嵌音频播放条 -->
    <div v-if="playingUrl" class="sticky bottom-4 rounded-card border border-border bg-surface p-3 shadow-lg">
      <div class="flex items-center gap-3">
        <el-icon class="text-primary"><Headset /></el-icon>
        <audio :src="playingUrl" controls autoplay class="flex-1" @ended="stopAudio" />
        <el-button size="small" @click="stopAudio">关闭</el-button>
      </div>
    </div>

    <!-- 导入预览对话框 -->
    <el-dialog v-model="importVisible" title="导入资料" width="680px" :close-on-click-modal="!importing" @opened="restoreSelection">
      <div class="flex flex-col gap-3 text-sm">
        <p class="text-muted">
          扫描到 {{ scanned.length }} 个文件，已自动归类为真题 / 解析 / 音频并识别册号；
          已入库的相同文件已取消勾选。
        </p>

        <template v-if="!importDone">
          <el-table
            ref="importTableRef"
            :data="scanned"
            row-key="relativePath"
            max-height="320"
            size="small"
            border
            class="import-table w-full"
            :row-class-name="({ row }) => (row.recognized ? '' : 'import-row-muted')"
            @selection-change="onSelectionChange"
          >
            <el-table-column type="selection" width="46" />
            <el-table-column label="文件" min-width="220">
              <template #default="{ row }">
                <span class="block truncate text-text" :title="row.relativePath">{{ row.file.name }}</span>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="90">
              <template #default="{ row }">
                <span class="text-muted">{{ kindLabel(row.kind) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="册号" width="70">
              <template #default="{ row }">
                <span class="text-muted">{{ row.bookNo ?? '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="大小" width="90">
              <template #default="{ row }">
                <span class="text-muted">{{ formatBytes(row.file.size) }}</span>
              </template>
            </el-table-column>
          </el-table>

          <p v-if="scannedRecognized.length < scanned.length" class="text-xs text-warn">
            有 {{ scanned.length - scannedRecognized.length }} 个文件未能识别册号或类型（默认不勾选），可忽略或稍后重命名再导
          </p>
          <el-alert v-if="quotaWarning" :title="quotaWarning" type="warning" :closable="false" />
          <p class="text-muted">将导入 {{ checkedCount }} 个文件（{{ formatBytes(checkedBytes) }}）</p>

          <el-progress
            v-if="importing && progress"
            :percentage="percent"
            :stroke-width="10"
            :format="() => `${progress?.imported ?? 0}/${progress?.total ?? 0}`"
          />
          <p v-if="importing && progress?.currentTitle" class="truncate text-xs text-muted">正在写入：{{ progress.currentTitle }}</p>
        </template>

        <template v-else>
          <el-result
            icon="success"
            title="导入完成"
            :sub-title="`成功 ${importDone.importedCount} 个 · 跳过重复 ${importDone.skippedCount} 个 · 失败 ${importDone.failedCount} 个`"
          />
        </template>
      </div>

      <template #footer>
        <template v-if="!importDone">
          <el-button :disabled="importing" @click="importVisible = false">取消</el-button>
          <el-button type="primary" :disabled="checkedCount === 0" :loading="importing" @click="confirmImport">
            开始导入（{{ checkedCount }}）
          </el-button>
        </template>
        <el-button v-else type="primary" @click="importVisible = false">完成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.import-table :deep(.import-row-muted) {
  opacity: 0.6;
}
</style>
