/*
 * 场景图展示：按原图比例完整渲染（不裁切），点击打开官方 Image Viewer。
 * 背景：词包配图统一为 16:9（800×450 / 1280×720），此前用固定高度 + object-cover
 * 在桌面端会把上下裁掉一半以上；改为宽度决定高度，点击再看原始比例大图。
 * 使用 Element Plus 的 ElImage / ImageViewer，复用缩放、旋转、键盘关闭等官方能力。
 * 设计系统升级（Phase 2）：
 *   - 16:9 稳定占位（aspect-ratio），图片加载完成前布局零跳动；
 *   - 加载完成后「点墨」淡入（anim-fade-in）；
 *   - 失败兜底为「书页铭牌」：按词条主题取东方辅助色（朱砂/金棕/玉/湖轮换），
 *     双层内框 + 衬线首字母排版，保留词汇识别信息，不伪装成真实图片。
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
  /** 铭牌兜底展示的词条名（缺省从 alt 提取）。 */
  lemma?: string
}>()

const emit = defineEmits<{ error: [] }>()

const imageRef = ref<ImageInstance>()
const failed = ref(false)
const loaded = ref(false)
const currentSrc = ref(props.src)
let triedFallback = false

const previewSources = computed(() => [props.zoomSrc || currentSrc.value])

/** 铭牌 Lemma：优先显式传入，否则取 alt 中空格前的英文词。 */
const plateLemma = computed(() => props.lemma || props.alt.split(' ')[0] || props.alt)
/** 铭牌首字母：衬线大字排版的视觉中心。 */
const plateInitial = computed(() => (plateLemma.value[0] ?? '?').toUpperCase())
/** 铭板主题色：按词条名散列轮换朱砂/金棕/玉/湖，同一词条颜色稳定。 */
const plateHue = computed(() => {
  let hash = 0
  for (const char of plateLemma.value) hash = (hash * 31 + char.charCodeAt(0)) % 997
  const hues = ['var(--c-cinnabar)', 'var(--c-ochre)', 'var(--c-jade)', 'var(--c-lake)']
  return hues[hash % hues.length]
})

watch(
  () => props.src,
  (value) => {
    currentSrc.value = value
    failed.value = false
    loaded.value = false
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
  <div class="scene-image-frame" :style="{ '--plate-hue': plateHue }">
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
      :class="loaded ? 'is-loaded' : ''"
      tabindex="0"
      role="button"
      :aria-label="`${alt}，点击查看大图`"
      @keydown.enter.prevent="openPreview"
      @keydown.space.prevent="openPreview"
      @error="onError"
      @load="loaded = true"
    />
    <!-- 铭牌兜底：双层内框 + 词条主题色 + 衬线排版，不伪装成真实图片 -->
    <div v-else class="scene-plate" role="img" :aria-label="`${plateLemma} 的场景图暂缺，展示铭牌占位`">
      <div class="scene-plate-inner">
        <span class="scene-plate-initial" aria-hidden="true">{{ plateInitial }}</span>
        <span class="scene-plate-lemma">{{ plateLemma }}</span>
        <span class="scene-plate-note">场景图暂缺</span>
      </div>
    </div>
    <slot v-if="failed" name="fallback" />
  </div>
</template>

<style scoped>
/* 16:9 稳定占位：加载前后布局零跳动。 */
.scene-image-frame {
  position: relative;
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  background: var(--c-surface-muted);
}

.scene-image {
  display: block;
  width: 100%;
  height: 100%;
  cursor: zoom-in;
  /* 点墨：加载完成前保持透明，onLoad 后淡入。 */
  opacity: 0;
  transition: opacity var(--duration-slow) var(--ease-standard);
}

.scene-image.is-loaded {
  opacity: 1;
}

.scene-image :deep(.el-image__inner) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.scene-image :deep(.el-image__inner:focus-visible) {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}

/* 铭牌兜底：书页铭牌结构——外框 + 内框 + 主题色顶光。 */
.scene-plate {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 12px;
  background:
    linear-gradient(160deg, color-mix(in srgb, var(--plate-hue) 10%, var(--c-surface)) 0%, var(--c-surface) 55%),
    var(--c-surface);
}

.scene-plate-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 100%;
  height: 100%;
  justify-content: center;
  border: 1px solid color-mix(in srgb, var(--plate-hue) 38%, transparent);
  outline: 1px solid color-mix(in srgb, var(--plate-hue) 18%, transparent);
  outline-offset: 3px;
  border-radius: var(--radius-xs);
  padding: 8px;
}

.scene-plate-initial {
  font-family: var(--font-display);
  font-size: clamp(28px, 5vw, 44px);
  font-weight: 600;
  line-height: 1;
  color: var(--plate-hue);
}

.scene-plate-lemma {
  font-family: var(--font-display);
  font-size: 14px;
  letter-spacing: 0.02em;
  color: var(--c-text-muted);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scene-plate-note {
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--c-text-faint);
}

@media (prefers-reduced-motion: reduce) {
  .scene-image {
    transition: none;
  }
}
</style>