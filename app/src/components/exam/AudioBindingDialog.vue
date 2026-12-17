<script setup lang="ts">
// @description 听力音频绑定对话框：把资料库里的本地音频挂到套题的听力题组上。
// 需求背景：导入的真题只有 transcript，听力只能靠 TTS 朗读，练不出考场听力；
// 用户自己的正版音频已经导入资料库（resourceFiles），这里负责建立引用关系。
import { computed, reactive, ref, watch } from 'vue'
import { ElButton, ElDialog, ElMessage, ElOption, ElSelect, ElTag } from 'element-plus'
import type { ExamPaper } from '@/models/exam'
import type { ResourceFileMeta } from '@/models/library'
import { examService } from '@/services/examService'
import { libraryService } from '@/services/libraryService'

const props = defineProps<{
  modelValue: boolean
  paperId: string
  paperTitle: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean]; bound: [] }>()

const loading = ref(false)
const savingPartId = ref('')
const paper = ref<ExamPaper | null>(null)
const resources = ref<ResourceFileMeta[]>([])
const selections = reactive<Record<string, string>>({})

const audioParts = computed(() =>
  (paper.value?.sections ?? [])
    .flatMap((section) => section.parts)
    .filter((part) => part.audio !== undefined),
)

const resourceTitle = (id: string | undefined): string | undefined =>
  resources.value.find((item) => item.id === id)?.title

async function load(): Promise<void> {
  if (!props.paperId) return
  loading.value = true
  try {
    const [loaded, list] = await Promise.all([
      examService.loadPaper(props.paperId),
      libraryService.listResources(),
    ])
    paper.value = loaded
    resources.value = list.filter((item) => item.kind === 'audio')
    for (const part of audioParts.value) {
      const current = part.audio?.resourceId
      selections[part.id] = current ?? ''
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '读取套题失败')
  } finally {
    loading.value = false
  }
}

async function save(partId: string): Promise<void> {
  savingPartId.value = partId
  try {
    const resourceId = selections[partId] ?? ''
    await examService.bindAudio(props.paperId, partId, resourceId === '' ? null : resourceId)
    ElMessage.success(resourceId === '' ? '已解绑，改回语音朗读' : '音频已绑定')
    emit('bound')
    await load()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '绑定失败')
  } finally {
    savingPartId.value = ''
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) void load()
  },
)
</script>

<template>
  <ElDialog
    :model-value="modelValue"
    :title="`绑定听力音频 · ${paperTitle}`"
    width="640px"
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
  >
    <p class="text-xs text-muted">
      音频来自资料库（仅存本机）。绑定后作答页使用真实音频播放，未绑定的题组仍用浏览器语音朗读原文。
    </p>
    <p v-if="loading" class="mt-3 text-sm text-muted">正在读取…</p>
    <p v-else-if="audioParts.length === 0" class="mt-3 text-sm text-muted">这套题没有听力题组。</p>
    <ul v-else class="mt-3 divide-y divide-divider">
      <li v-for="part in audioParts" :key="part.id" class="flex flex-wrap items-center gap-2 py-2">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm text-text">{{ part.title }}</p>
          <p class="truncate text-xs text-muted">
            当前：
            <template v-if="part.audio?.resourceId">
              <ElTag size="small" type="success">{{ resourceTitle(part.audio.resourceId) ?? '已绑定（音频可能已删除）' }}</ElTag>
            </template>
            <template v-else>语音朗读</template>
          </p>
        </div>
        <ElSelect v-model="selections[part.id]" size="small" class="w-56" placeholder="选择音频">
          <ElOption label="不绑定（用语音朗读）" value="" />
          <ElOption v-for="resource in resources" :key="resource.id" :label="resource.title" :value="resource.id" />
        </ElSelect>
        <ElButton size="small" :loading="savingPartId === part.id" @click="save(part.id)">保存</ElButton>
      </li>
    </ul>
    <p v-if="resources.length === 0 && !loading" class="mt-3 text-xs text-warn">
      资料库里还没有音频：先到「资料库」导入听力音频，再回来绑定。
    </p>
  </ElDialog>
</template>
