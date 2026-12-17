<script setup lang="ts">
// @description 写作 Task 1 配图：题目只存 assetId，这里按需从 examAssets 取 Blob 并转 object URL。
// 图被删除或换机器后 assetId 仍然留在套题里，此时显示明确的缺失提示，而不是空白。
import { onBeforeUnmount, ref, watch } from 'vue'
import { ElImage, type ImageInstance } from 'element-plus'
import { examService } from '@/services/examService'

const props = defineProps<{ assetId?: string }>()

const imageRef = ref<ImageInstance>()
const url = ref('')
const loading = ref(false)
const missing = ref(false)

function openPreview(): void {
  imageRef.value?.showPreview()
}

function release(): void {
  if (url.value) {
    URL.revokeObjectURL(url.value)
    url.value = ''
  }
}

async function load(assetId: string | undefined): Promise<void> {
  release()
  missing.value = false
  if (!assetId) return
  loading.value = true
  try {
    const asset = await examService.getAsset(assetId)
    if (!asset) {
      missing.value = true
      return
    }
    url.value = URL.createObjectURL(asset.blob)
  } finally {
    loading.value = false
  }
}

watch(
  () => props.assetId,
  (assetId) => {
    void load(assetId)
  },
  { immediate: true },
)

onBeforeUnmount(release)
</script>

<template>
  <div v-if="assetId" class="rounded-card border border-border bg-surface p-3 shadow-card">
    <p class="mb-2 text-xs text-muted">Task 1 配图</p>
    <ElImage
      v-if="url"
      ref="imageRef"
      :src="url"
      alt="写作 Task 1 配图"
      fit="contain"
      :preview-src-list="[url]"
      loading="lazy"
      hide-on-click-modal
      preview-teleported
      tabindex="0"
      role="button"
      aria-label="写作 Task 1 配图，点击查看大图"
      class="task-image rounded-control border border-border"
      @keydown.enter.prevent="openPreview"
      @keydown.space.prevent="openPreview"
    />
    <p v-else-if="missing" class="text-xs text-warn">配图已不在本机：可能被删除或来自另一台设备，重新绑定后可见。</p>
    <div v-else-if="loading" class="h-40 animate-pulse rounded-control bg-surface-muted" />
  </div>
</template>

<style scoped>
.task-image {
  display: block;
  width: 100%;
}

.task-image :deep(.el-image__inner) {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: 24rem;
  height: auto;
  margin: 0 auto;
}

.task-image :deep(.el-image__inner:focus-visible) {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}
</style>
