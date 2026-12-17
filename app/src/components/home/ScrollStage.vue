<script setup lang="ts">
/**
 * 首页手卷舞台（画卷式）。
 *
 * 交互隐喻：首页是一幅连续的手卷——四卷并非整屏卡片依次换页，
 * 而是相邻铺在同一片绢地上，卷与卷之间露出邻卷一角，页面纵向滚动时
 * 长卷自右向左连续展开（1:1 横移），如展卷观画，而非翻幻灯片。
 *
 * 3D 交互（对标 word-atlas 的星图/开屏手法，但零依赖、纯 CSS 3D）：
 *   - 指针在舞台移动：整幅画绕 X/Y 轴轻微转动（≤3°），远近山分层差速位移；
 *   - 卷面随离屏幕中心的距离侧转并后退（rotateY + translateZ），形成手卷弧度；
 *   - 这一切都在 prefers-reduced-motion 下自动关闭，只保留内容与可读性。
 *
 * 滚动由浏览器原生滚动条驱动，不劫持滚轮，不阻断键盘与触控；
 * 窄屏或过矮视口退化为纵向顺排，保证正文完整可读。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import RiversMountains from './RiversMountains.vue'

interface Panel {
  /** 插槽名 */
  key: string
  /** 卷次中文 */
  label: string
  /** 卷次西文 */
  en: string
}

const props = defineProps<{ panels: readonly Panel[] }>()

const rootEl = ref<HTMLElement | null>(null)
const trackEl = ref<HTMLElement | null>(null)
const paintEl = ref<HTMLElement | null>(null)
const sceneEl = ref<HTMLElement | null>(null)
const activeIndex = ref(0)
const horizontal = ref(true)
const progress = ref(0)

let raf = 0
let ro: ResizeObserver | null = null
let mq: MediaQueryList | null = null

/** 起幅与展开幅度：控制底景山水的取景，全程留在画幅之内。 */
const PAINT_BASE = 0.34
const PAINT_SPAN = 0.5
/** 底景山水固定后退的景深（px），保证它永远在卷面之后。 */
const PAINT_DEPTH = -160

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 仅「宽且不太矮」的视口用手卷横展，否则纵向顺排，避免正文被裁。 */
function isHorizontal(): boolean {
  if (typeof window === 'undefined') return false
  return window.innerWidth >= 1024 && window.innerHeight >= 640
}

function viewportEl(): HTMLElement | null {
  return (rootEl.value?.querySelector('.stage-viewport') as HTMLElement | null) ?? null
}

/** 让滚动行程恰好等于横移距离：滚多少，画卷就横移多少。 */
function syncHeight(): void {
  const root = rootEl.value
  const track = trackEl.value
  const stage = viewportEl()
  if (!root || !track || !stage) return
  if (!horizontal.value) {
    root.style.height = ''
    return
  }
  const panDistance = Math.max(0, track.scrollWidth - stage.clientWidth)
  root.style.height = `${window.innerHeight + panDistance}px`
}

function update(): void {
  raf = 0
  const root = rootEl.value
  const track = trackEl.value
  const stage = viewportEl()
  if (!root || !track || !stage || !horizontal.value) return

  const total = root.offsetHeight - window.innerHeight
  const scrolled = Math.min(Math.max(-root.getBoundingClientRect().top, 0), Math.max(total, 0))
  const p = total > 0 ? scrolled / total : 0
  progress.value = p

  const panDistance = Math.max(0, track.scrollWidth - stage.clientWidth)
  const shift = p * panDistance
  track.style.transform = `translate3d(${-shift.toFixed(2)}px, 0, 0)`

  // 卷面：离屏幕中心越远，侧转越多、后退越深——手卷由此显出弧度与纵深。
  const panelEls = track.querySelectorAll<HTMLElement>('.stage-panel')
  let best = 0
  let bestDist = Number.POSITIVE_INFINITY
  const centerX = stage.clientWidth / 2
  panelEls.forEach((el, index) => {
    const center = el.offsetLeft + el.offsetWidth / 2 - shift
    const rel = (center - centerX) / stage.clientWidth
    const clamped = Math.max(-1, Math.min(1, rel))
    el.style.setProperty('--panel-y', `${(clamped * 8).toFixed(2)}deg`)
    el.style.setProperty('--panel-z', `${(clamped * -34).toFixed(2)}px`)
    const dist = Math.abs(center - centerX)
    if (dist < bestDist) {
      bestDist = dist
      best = index
    }
  })
  if (best !== activeIndex.value) activeIndex.value = best

  // 底景：比视口更宽，随展开缓缓右移，始终覆盖整幅视口。
  const paint = paintEl.value
  if (paint) {
    const extra = Math.max(0, paint.clientWidth - stage.clientWidth)
    const ratio = PAINT_BASE + p * PAINT_SPAN
    paint.style.transform = `translate3d(${(-extra * ratio).toFixed(2)}px, 0, ${PAINT_DEPTH}px)`
  }
}

function onScroll(): void {
  if (!raf) raf = requestAnimationFrame(update)
}

function onResize(): void {
  horizontal.value = isHorizontal()
  syncHeight()
  update()
}

/**
 * 指针交互：整幅画绕轴微转 + 三层山水差速位移，让「纸上的山」有前后距离。
 * reduced-motion 用户不参与，保持静止。
 */
function onPointerMove(event: PointerEvent): void {
  if (!horizontal.value || prefersReducedMotion()) return
  const stage = viewportEl()
  const scene = sceneEl.value
  if (!stage || !scene) return
  const rect = stage.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width - 0.5
  const y = (event.clientY - rect.top) / rect.height - 0.5
  scene.style.setProperty('--tilt-x', `${(y * -3).toFixed(2)}deg`)
  scene.style.setProperty('--tilt-y', `${(x * 4).toFixed(2)}deg`)
  const paint = paintEl.value
  if (paint) {
    paint.style.setProperty('--px', x.toFixed(3))
    paint.style.setProperty('--py', y.toFixed(3))
  }
}

function onPointerLeave(): void {
  sceneEl.value?.style.setProperty('--tilt-x', '0deg')
  sceneEl.value?.style.setProperty('--tilt-y', '0deg')
  paintEl.value?.style.setProperty('--px', '0')
  paintEl.value?.style.setProperty('--py', '0')
}

/** 点击卷次刻度：滚到对应的一卷。 */
function goto(index: number): void {
  const root = rootEl.value
  if (!root) return
  if (!horizontal.value) {
    const target = root.querySelector(`[data-panel="${props.panels[index]?.key ?? ''}"]`)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }
  const total = root.offsetHeight - window.innerHeight
  const count = props.panels.length
  const p = count > 1 ? index / (count - 1) : 0
  const top = root.getBoundingClientRect().top + window.scrollY
  window.scrollTo({ top: top + total * p, behavior: 'smooth' })
}

const railStyle = computed(() => ({ '--rail-progress': String(progress.value) }))

onMounted(() => {
  mq = window.matchMedia('(min-width: 1024px)')
  horizontal.value = isHorizontal()
  mq.addEventListener('change', onResize)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  const stage = viewportEl()
  stage?.addEventListener('pointermove', onPointerMove)
  stage?.addEventListener('pointerleave', onPointerLeave)
  if (trackEl.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      syncHeight()
      update()
    })
    ro.observe(trackEl.value)
  }
  syncHeight()
  update()
  // 字体加载会改变卷宽，就绪后再校正一次行程。
  void document.fonts?.ready.then(() => {
    syncHeight()
    update()
  })
})

onBeforeUnmount(() => {
  if (raf) cancelAnimationFrame(raf)
  mq?.removeEventListener('change', onResize)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onResize)
  ro?.disconnect()
  ro = null
  const stage = viewportEl()
  stage?.removeEventListener('pointermove', onPointerMove)
  stage?.removeEventListener('pointerleave', onPointerLeave)
})
</script>

<template>
  <div
    ref="rootEl"
    class="scroll-root"
    :class="{ 'is-horizontal': horizontal }"
    :style="{ '--panel-count': panels.length }"
  >
    <div class="stage-viewport">
      <!-- 立体舞台：整幅画在此绕轴微转 -->
      <div ref="sceneEl" class="stage-scene">
        <!-- ══ 画意：千里江山长卷，随卷缓移，分层视差 ══ -->
        <div ref="paintEl" class="stage-painting">
          <RiversMountains />
        </div>

        <!-- ══ 各卷：相邻铺在同一片绢地上，随滚动横向展开 ══ -->
        <div ref="trackEl" class="stage-track">
          <section
            v-for="panel in panels"
            :key="panel.key"
            class="stage-panel"
            :data-panel="panel.key"
          >
            <div class="panel-inner">
              <slot :name="panel.key" />
            </div>
          </section>
        </div>
      </div>

      <!-- ══ 卷次刻度 ══ -->
      <nav class="stage-rail" :style="railStyle" aria-label="长卷卷次">
        <span class="rail-line" aria-hidden="true"><span class="rail-fill" aria-hidden="true"></span></span>
        <button
          v-for="(panel, index) in panels"
          :key="panel.key"
          type="button"
          class="rail-tick"
          :class="{ 'is-active': index === activeIndex }"
          :aria-current="index === activeIndex ? 'true' : undefined"
          @click="goto(index)"
        >
          <span class="rail-dot" aria-hidden="true"></span>
          <span class="rail-label">{{ panel.label }}</span>
          <span class="rail-en">{{ panel.en }}</span>
        </button>
      </nav>
    </div>
  </div>
</template>

<style scoped>
.scroll-root {
  position: relative;
  height: auto;
}
.scroll-root.is-horizontal {
  /* 具体行程由 JS 按画卷宽度设定，此处只兜住最小值 */
  min-height: 100vh;
}

.stage-viewport {
  position: sticky;
  top: 56px;
  height: calc(100vh - 78px);
  overflow: hidden;
  /* 立体舞台：卷面绕轴侧转、后退时才显出纵深 */
  perspective: 1600px;
  perspective-origin: 50% 48%;
  border-radius: var(--radius-xs);
  /* 绢地：极淡金尘点，纯变量派生，深浅主题各自成立 */
  background-color: var(--c-surface);
  background-image: radial-gradient(
    circle at 50% 50%,
    color-mix(in srgb, var(--c-paint-gold) 20%, transparent) 0 0.5px,
    transparent 0.9px
  );
  background-size: 23px 19px;
  box-shadow: inset 0 0 0 1px var(--c-border), inset 0 0 90px -40px color-mix(in srgb, var(--c-paint-dai) 45%, transparent);
}

/* 整幅画的 3D 容器：指针移动时轻微转动，营造「可推动」的实体感 */
.stage-scene {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transform: rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) scale(1.015);
  transition: transform 0.4s var(--ease-standard);
  will-change: transform;
}

/* 画意层：整幅长卷，比视口更宽，随卷缓移，并固定后退形成景深 */
.stage-painting {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  aspect-ratio: 2400 / 900;
  transform: translate3d(0, 0, -160px);
  will-change: transform;
  animation: painting-drift 1.4s var(--ease-emphasized) both;
}

/* 卷轨：宽度由各卷撑开（max-content），横向平移 */
.stage-track {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: clamp(26px, 3.4vw, 68px);
  width: max-content;
  height: 100%;
  padding: 0 clamp(22px, 3.4vw, 60px);
  transform-style: preserve-3d;
  will-change: transform;
}

/* 各卷：不再是整屏卡片，而是画卷上的一段；侧转 + 后退显弧度 */
.stage-panel {
  position: relative;
  flex: 0 0 auto;
  width: clamp(660px, 72vw, 1060px);
  height: 100%;
  transform: translate3d(0, 0, var(--panel-z, 0px)) rotateY(var(--panel-y, 0deg));
  transform-origin: 50% 50%;
  will-change: transform;
}

/* 可读性绢地：左实右虚，向右化入画意——「画上题字」，同时保证深浅主题都可读 */
.stage-panel::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-card);
  background: linear-gradient(
    101deg,
    color-mix(in srgb, var(--c-surface) 96%, transparent) 0%,
    color-mix(in srgb, var(--c-surface) 92%, transparent) 48%,
    color-mix(in srgb, var(--c-surface) 66%, transparent) 80%,
    color-mix(in srgb, var(--c-surface) 18%, transparent) 100%
  );
  pointer-events: none;
  z-index: 0;
}

.panel-inner {
  position: relative;
  z-index: 1;
  height: 100%;
  overflow: hidden;
  max-width: 100%;
  padding: clamp(22px, 2.6vw, 40px) clamp(22px, 2.6vw, 46px) clamp(30px, 3vw, 44px);
}

/* 卷次刻度 */
.stage-rail {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0;
  padding: 6px 14px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-surface) 82%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: var(--shadow-sm);
  z-index: 4;
}
.rail-line {
  position: absolute;
  left: 18px;
  right: 18px;
  top: 50%;
  height: 1px;
  background: var(--c-divider);
  overflow: hidden;
}
.rail-fill {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  transform: scaleX(var(--rail-progress, 0));
  background: var(--c-cinnabar);
  transition: transform 0.2s linear;
}
.rail-tick {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 15px;
  border: 0;
  background: none;
  cursor: pointer;
  color: var(--c-text-faint);
  white-space: nowrap;
  transition: color var(--duration-fast) var(--ease-standard);
}
.rail-tick:hover {
  color: var(--c-primary);
}
.rail-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
  transition: opacity var(--duration-fast) var(--ease-standard), transform var(--duration-fast) var(--ease-standard);
}
.rail-tick.is-active {
  color: var(--c-cinnabar);
}
.rail-tick.is-active .rail-dot {
  opacity: 1;
  transform: scale(1.5);
}
.rail-label {
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.06em;
}
.rail-en {
  font-family: var(--font-display-latin);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.7;
}

/* ══ 窄屏 / 过矮视口：退化为纵向顺排，正文完整 ══ */
@media (max-width: 1023px), (max-height: 639px) {
  .scroll-root.is-horizontal {
    min-height: 0;
    height: auto !important;
  }
  .stage-viewport {
    position: static;
    height: auto;
    overflow: visible;
    border-radius: 0;
    box-shadow: none;
    background: none;
  }
  .stage-scene {
    position: static;
    transform: none;
    inset: auto;
  }
  .stage-painting {
    position: relative;
    width: 100%;
    height: clamp(180px, 34vh, 300px);
    aspect-ratio: auto;
    transform: none;
    animation: none;
    border-radius: var(--radius-xs);
    overflow: hidden;
  }
  .stage-painting :deep(.rivers-mountains) {
    width: 170%;
    margin-left: -34%;
  }
  .stage-track {
    display: block;
    width: auto;
    height: auto;
    padding: 0;
    gap: 0;
    transform: none !important;
  }
  .stage-panel {
    width: auto;
    height: auto;
    transform: none !important;
  }
  /* 顺排时不需要侧向绢地，改用无边框纵向排布 */
  .stage-panel::before {
    display: none;
  }
  .panel-inner {
    height: auto;
    overflow: visible;
    padding: clamp(24px, 5vw, 34px) 0;
  }
  .stage-rail {
    position: static;
    transform: none;
    margin: 0 auto 8px;
    width: max-content;
    max-width: 100%;
    overflow-x: auto;
  }
}

/* 展卷：进场时自右向左揭开画幅 */
@keyframes painting-drift {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .stage-scene {
    transform: none;
    transition: none;
  }
  .stage-painting {
    animation: none;
  }
  .rail-fill {
    transition: none;
  }
}
</style>
