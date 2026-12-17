<script setup lang="ts">
/**
 * @description 资料库 PDF 阅读器：pdfjs-dist 按页渲染到 canvas（扫描版 PDF 同样可用）。
 * 翻页（按钮/键盘方向键）、页码跳转、缩放（适应宽度 / 放大 / 缩小）；资源由路由参数指定。
 * pdfjs 与 worker 均动态加载，不进主包。
 */
import { ArrowLeft, ArrowRight, ZoomIn, ZoomOut } from '@element-plus/icons-vue'
import { ElButton, ElDivider, ElInputNumber, ElMessage } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import type { ResourceFile } from '@/models/library'
import { useTextSelectionLookup } from '@/composables/useTextSelectionLookup'
import SelectionLookupCard from '@/components/SelectionLookupCard.vue'
import { libraryService } from '@/services/libraryService'
import { notebookService } from '@/services/notebookService'
import { collectNotebookWords, splitWithHighlights } from '@/core/highlight'
import { runWhenIdle } from '@/utils/idle'

const route = useRoute()
const resourceId = computed(() => String(route.params.id))
const { lookup, busy: lookupBusy, lookupSelection, addLookupToNotebook, closeLookup } = useTextSelectionLookup()

const title = ref('')
const fileName = ref('')
const loading = ref(true)
const errorMessage = ref('')
const pageNum = ref(1)
const pageCount = ref(0)
const scale = ref(1.2)
const rendering = ref(false)
const pageWidth = ref(0)
const pageHeight = ref(0)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
/** pdfjs 文本层：透明文字覆盖在 canvas 上，只为让 PDF 文本可被选中取词。 */
const textLayerRef = ref<HTMLDivElement | null>(null)
/** 扫描件没有文本层：明确告诉用户取词不可用，而不是让划线毫无反应。 */
const textLayerState = ref<'unknown' | 'ready' | 'empty'>('unknown')
/** 生词本词集：只在空闲时加载，不阻塞 PDF 首屏；加载完成后重刷当前页高亮。 */
const notebookWords = ref<Set<string>>(new Set())

type RenderTaskLike = { cancel: () => void; promise: Promise<unknown> }
type TextLayerLike = { cancel: () => void; render: () => Promise<void> }
let pdfDoc: PDFDocumentProxy | null = null
let loadingTask: PDFDocumentLoadingTask | null = null
let renderTask: RenderTaskLike | null = null
let textLayerTask: TextLayerLike | null = null
let objectUrl: string | null = null
/** 翻页/缩放会并发触发渲染；pdfjs 不允许同一 canvas 并行 render，用代数串行化。 */
let renderGeneration = 0
/** 首屏 fitWidth 会改 scale，此时不触发 watch，避免与首次 renderPage 并发。 */
let scaleWatchEnabled = false

async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist')
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
  return pdfjs
}

onMounted(async () => {
  try {
    const resource: ResourceFile | undefined = await libraryService.getResource(resourceId.value)
    if (!resource) {
      errorMessage.value = '资料不存在或已被删除'
      loading.value = false
      return
    }
    title.value = resource.title
    fileName.value = resource.fileName

    const pdfjs = await loadPdfjs()
    // Blob → URL 交给 pdfjs（避免把整个 ArrayBuffer 再复制一次）。
    objectUrl = URL.createObjectURL(resource.blob)
    loadingTask = pdfjs.getDocument({ url: objectUrl })
    pdfDoc = await loadingTask.promise
    pageCount.value = pdfDoc.numPages
    // 容器在 v-if 加载态结束后才参与布局；先显示容器再量宽度，否则只能拿到 800px 兜底值。
    loading.value = false
    await nextTick()
    await fitWidth()
    scaleWatchEnabled = true
    await renderPage()
  } catch (error) {
    errorMessage.value = error instanceof Error ? `加载失败：${error.message}` : '加载失败'
  } finally {
    loading.value = false
  }
})

// 生词高亮：失败不影响阅读与取词；加载完成后当前页重新套一次 class。
onMounted(() => {
  runWhenIdle(() => {
    void notebookService
      .list()
      .then((entries) => {
        notebookWords.value = collectNotebookWords(entries.map((entry) => entry.originalText))
        applyNotebookHighlights()
      })
      .catch((error: unknown) => console.warn('PDF 生词高亮加载失败：', error))
  })
})

onBeforeUnmount(() => {
  renderGeneration += 1
  renderTask?.cancel()
  textLayerTask?.cancel()
  void loadingTask?.destroy()
  loadingTask = null
  pdfDoc = null
  if (objectUrl) URL.revokeObjectURL(objectUrl)
})

watch(pageNum, () => void renderPage())
watch(scale, () => {
  if (scaleWatchEnabled) void renderPage()
})

/** 适应宽度：按容器宽度与首页视口比例计算缩放。 */
async function fitWidth(): Promise<void> {
  if (!pdfDoc) return
  const page = await pdfDoc.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const containerWidth = containerRef.value?.clientWidth ?? 800
  scale.value = Math.max(0.4, Math.min(2.5, (containerWidth - 32) / viewport.width))
}

async function renderPage(): Promise<void> {
  if (!pdfDoc || !canvasRef.value) return
  const generation = ++renderGeneration
  rendering.value = true
  textLayerTask?.cancel()
  textLayerTask = null
  // 先取消并等上一次 render 真正结束；只 cancel 不等会让 pdfjs 报
  // 「Cannot use the same canvas during multiple render() operations」。
  const previous = renderTask
  renderTask = null
  if (previous) {
    previous.cancel()
    try {
      await previous.promise
    } catch {
      // 取消是预期路径，不当作渲染失败。
    }
  }
  if (generation !== renderGeneration) return
  textLayerState.value = 'unknown'
  textLayerRef.value?.replaceChildren()
  try {
    const page = await pdfDoc.getPage(pageNum.value)
    if (generation !== renderGeneration) return
    const viewport = page.getViewport({ scale: scale.value })
    const canvas = canvasRef.value
    if (!canvas) return
    pageWidth.value = viewport.width
    pageHeight.value = viewport.height
    const context = canvas.getContext('2d')
    if (!context) return
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const task = page.render({ canvasContext: context, viewport, canvas })
    renderTask = task
    await task.promise
    if (generation !== renderGeneration) return
    renderTask = null
    await renderTextLayer(page, viewport, generation)
  } catch (error) {
    const name = (error as { name?: string }).name
    if (name !== 'RenderingCancelledException' && name !== 'AbortException') {
      ElMessage.error(`页面渲染失败：${error instanceof Error ? error.message : String(error)}`)
    }
  } finally {
    if (generation === renderGeneration) rendering.value = false
  }
}

/** 透明文本层：与 canvas 同尺寸覆盖，仅让 PDF 文字可被鼠标选中取词。 */
async function renderTextLayer(
  page: Awaited<ReturnType<PDFDocumentProxy['getPage']>>,
  viewport: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['getViewport']>,
  generation: number,
): Promise<void> {
  const layer = textLayerRef.value
  if (!layer) return
  layer.style.width = `${viewport.width}px`
  layer.style.height = `${viewport.height}px`
  layer.style.setProperty('--scale-factor', String(viewport.scale))
  layer.style.setProperty('--total-scale-factor', String(viewport.scale))
  const { TextLayer } = await import('pdfjs-dist')
  if (generation !== renderGeneration) return
  const task = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport })
  textLayerTask = task
  await task.render()
  if (task !== textLayerTask || generation !== renderGeneration) return
  textLayerTask = null
  textLayerState.value = layer.querySelector('span') ? 'ready' : 'empty'
  applyNotebookHighlights()
}

/**
 * 给透明文本层命中的词加背景色：只加 class，不改 DOM 文本与位置，避免破坏 pdfjs 的坐标。
 * 一个 span 可能包含多个词，只要其中任一词命中就整段高亮；与机考正文共用同一匹配口径。
 */
function applyNotebookHighlights(): void {
  const layer = textLayerRef.value
  if (!layer || notebookWords.value.size === 0) return
  for (const span of layer.querySelectorAll<HTMLSpanElement>('span:not(.markedContent)')) {
    const text = span.textContent ?? ''
    const hit = text.length > 0 && splitWithHighlights(text, notebookWords.value).some((segment) => segment.hit)
    span.classList.toggle('notebook-hit', hit)
  }
}

function prevPage(): void {
  if (pageNum.value > 1) pageNum.value -= 1
}

function nextPage(): void {
  if (pageNum.value < pageCount.value) pageNum.value += 1
}

function onKeydown(event: KeyboardEvent): void {
  if ((event.target as HTMLElement).tagName === 'INPUT') return
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') prevPage()
  if (event.key === 'ArrowRight' || event.key === 'PageDown') nextPage()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <RouterLink to="/library" class="no-underline">
          <el-button :icon="ArrowLeft" circle aria-label="返回资料库" />
        </RouterLink>
        <h1 class="truncate text-lg font-bold" :title="fileName">{{ title }}</h1>
      </div>
      <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
        <el-button :icon="ZoomOut" circle :disabled="scale <= 0.4" aria-label="缩小" @click="scale = Math.max(0.4, scale - 0.2)" />
        <span class="w-12 text-center text-xs text-muted">{{ Math.round(scale * 100) }}%</span>
        <el-button :icon="ZoomIn" circle :disabled="scale >= 2.5" aria-label="放大" @click="scale = Math.min(2.5, scale + 0.2)" />
        <el-button size="small" @click="fitWidth">适应宽度</el-button>
        <el-divider direction="vertical" />
        <el-button :icon="ArrowLeft" circle :disabled="pageNum <= 1" aria-label="上一页" @click="prevPage" />
        <el-input-number
          v-model="pageNum"
          :min="1"
          :max="Math.max(pageCount, 1)"
          size="small"
          controls-position="right"
          class="w-24"
          aria-label="页码"
        />
        <span class="text-sm text-muted">/ {{ pageCount || '—' }}</span>
        <el-button :icon="ArrowRight" circle :disabled="pageNum >= pageCount" aria-label="下一页" @click="nextPage" />
      </div>
    </div>

    <div
      v-if="!loading && !errorMessage && textLayerState === 'empty'"
      class="rounded-control border border-warn/30 bg-warn-soft px-4 py-2 text-xs leading-5 text-warn"
    >
      这份 PDF 没有可提取的文字层（扫描件），可以正常阅读，但划线取词不可用。需要取词请导入带文本层的 PDF，或在词书里手动搜索。
    </div>

    <div v-if="loading" class="py-16 text-center text-sm text-muted">加载中…</div>
    <div v-else-if="errorMessage" class="py-16 text-center text-sm text-danger">{{ errorMessage }}</div>

    <div v-else ref="containerRef" class="flex justify-center overflow-auto rounded-card border border-border bg-surface-muted p-4">
      <div
        class="relative shrink-0"
        :style="{ width: `${pageWidth}px`, height: `${pageHeight}px` }"
        @mouseup="lookupSelection"
      >
        <canvas
          ref="canvasRef"
          class="block h-full w-full rounded bg-white shadow-md"
          :class="rendering ? 'opacity-70' : 'opacity-100'"
        />
        <!-- 透明文本层：只为可选中，文字本身由 canvas 显示 -->
        <div ref="textLayerRef" class="pdf-text-layer" />
      </div>
    </div>

    <SelectionLookupCard
      v-if="lookup"
      :lookup="lookup"
      :busy="lookupBusy"
      @add="addLookupToNotebook"
      @close="closeLookup"
    />
  </div>
</template>

<style scoped>
/* 复刻 pdfjs 官方 .textLayer 的核心规则（不含编辑/注释编辑器相关部分） */
.pdf-text-layer {
  position: absolute;
  inset: 0;
  overflow: clip;
  line-height: 1;
  text-align: initial;
  transform-origin: 0 0;
  z-index: 1;
  --min-font-size: 1;
  --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
  --min-font-size-inv: calc(1 / var(--min-font-size));
}

.pdf-text-layer :deep(span:not(.markedContent)),
.pdf-text-layer :deep(.markedContent span:not(.markedContent)) {
  position: absolute;
  color: transparent;
  white-space: pre;
  cursor: text;
  transform-origin: 0% 0%;
  user-select: text;
  --font-height: 0;
  font-size: calc(var(--text-scale-factor) * var(--font-height));
  --scale-x: 1;
  --rotate: 0deg;
  transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
}

.pdf-text-layer :deep(.markedContent) {
  display: contents;
}

.pdf-text-layer :deep(::selection) {
  background: color-mix(in oklab, var(--c-primary) 35%, transparent);
}

/* 生词命中：透明文字层只承担定位，背景色让 canvas 上的原文位置出现高亮。 */
.pdf-text-layer :deep(span.notebook-hit) {
  background: color-mix(in oklab, var(--c-highlight) 45%, transparent);
  border-radius: 2px;
}
</style>
