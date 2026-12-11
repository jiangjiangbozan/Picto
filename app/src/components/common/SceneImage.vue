/*
 * 场景图展示：按原图比例完整渲染（不裁切），点击打开官方 Image Viewer。
 * 背景：词包配图统一为 16:9（800×450 / 1280×720），此前用固定高度 + object-cover
 * 在桌面端会把上下裁掉一半以上；改为宽度决定高度，点击再看原始比例大图。
 * 使用 Element Plus 的 ElImage / ImageViewer，复用缩放、旋转、键盘关闭等官方能力。
 */
<script setup lang="ts">
import { ElImage, type ImageInstance } from 'element-plus'
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  src: string
  alt: string
  /** 放大时使用的高清地址，缺省与缩略一致（列表页给 thumbs 时可传原图）。 */
  zoomSrc?: string
  /** 主地址失效时的备用地址（如缩略图缺失回退原图），只重试一次。 */
  fallbackSrc?: string
}>()

const emit = defineEmits<{ error: [] }>()

const imageRef = ref<ImageInstance>()
const failed = ref(false)
const currentSrc = ref(props.src)
let triedFallback = false

const previewSources = computed(() => [props.zoomSrc || currentSrc.value])

watch(
  () => props.src,
  (value) => {
    currentSrc.value = value
    failed.value = false
    triedFallback = false
  },
)

function openPreview(): void {
  if (!failed.value) imageRef.value?.showPreview()
}

function onError(): void {
  if (props.fallbackSrc && !triedFallback) {
    triedFallback = true
    currentSrc.value = props.fallbackSrc
    return
  }
  failed.value = true
  emit('error')
}
</script>

<template>
  <ElImage
    v-if="!failed"
    ref="imageRef"
    :src="currentSrc"
    :alt="alt"
    fit="contain"
    :preview-src-list="previewSources"
    :initial-index="0"
    hide-on-click-modal
    preview-teleported
    :zoom-rate="1.2"
    :min-scale="0.5"
    :max-scale="7"
    loading="lazy"
    class="scene-image"
    tabindex="0"
    role="button"
    :aria-label="`${alt}，点击查看大图`"
    @keydown.enter.prevent="openPreview"
    @keydown.space.prevent="openPreview"
    @error="onError"
  />
  <slot v-else name="fallback" />
</template>

<style scoped>
.scene-image {
  display: block;
  width: 100%;
  cursor: zoom-in;
}

.scene-image :deep(.el-image__inner) {
  display: block;
  width: 100%;
  height: auto;
}

.scene-image :deep(.el-image__inner:focus-visible) {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}
</style>
