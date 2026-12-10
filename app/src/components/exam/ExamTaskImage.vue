<script setup lang="ts">
// @description 写作 Task 1 配图：题目只存 assetId，这里按需从 examAssets 取 Blob 并转 object URL。
// 图被删除或换机器后 assetId 仍然留在套题里，此时显示明确的缺失提示，而不是空白。
import { onBeforeUnmount, ref, watch } from 'vue'
import { examService } from '@/services/examService'

const props = defineProps<{ assetId?: string }>()

const url = ref('')
const loading = ref(false)
const missing = ref(false)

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
  <div v-if="assetId" class="rounded-2xl border border-border bg-surface p-3 shadow-card">
    <p class="mb-2 text-xs text-muted">Task 1 配图</p>
    <img
      v-if="url"
      :src="url"
      alt="写作 Task 1 配图"
      class="mx-auto max-h-96 w-auto max-w-full rounded-xl border border-border"
    />
    <p v-else-if="missing" class="text-xs text-warn">配图已不在本机：可能被删除或来自另一台设备，重新绑定后可见。</p>
    <div v-else-if="loading" class="h-40 animate-pulse rounded-xl bg-surface-muted" />
  </div>
</template>
