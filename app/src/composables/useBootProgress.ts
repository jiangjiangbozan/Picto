// 启动进度（单例）：从页面脚本执行到首个路由就绪的阶段状态。
// 需求背景：用户反馈启动后约 20 秒才看到内容，且此前只有一块空白/骨架。
// 这里只记录真实阶段，不跑定时器造假进度；进度条用于告诉用户「卡在哪一步」。
import { reactive, readonly } from 'vue'

export type BootStage = 'starting' | 'pack' | 'catalog' | 'route' | 'ready'

interface BootProgressState {
  active: boolean
  percent: number
  label: string
  detail: string
  stage: BootStage
  startedAt: number
  /** 开发模式首次启动要预构建依赖，提示语与生产环境不同。 */
  isDev: boolean
}

const state = reactive<BootProgressState>({
  active: true,
  percent: 6,
  label: '正在启动 Picto',
  detail: '读取本地资源',
  stage: 'starting',
  startedAt: Date.now(),
  isDev: import.meta.env.DEV,
})

/** 只读状态：组件消费，路由守卫负责推进。 */
export const bootProgress = readonly(state)

/** 进入词库加载阶段（路由守卫在 ensurePack 之前调用）。 */
export function markPackLoading(): void {
  if (!state.active) return
  state.stage = 'pack'
  state.percent = 18
  state.label = '正在加载词库'
  state.detail = '22 章 · 3,592 词'
}

/** 词库解析与索引完成。 */
export function markPackReady(): void {
  if (!state.active) return
  state.stage = 'catalog'
  state.percent = 72
  state.label = '正在整理词库索引'
  state.detail = '建立分组与顺序索引'
}

/** 路由已确认，页面组件即将挂载。 */
export function markRouteReady(): void {
  if (!state.active) return
  state.stage = 'route'
  state.percent = 92
  state.label = '正在准备页面'
  state.detail = '读取本机学习数据'
}

/** 首屏可以交还给页面（页面自身的骨架会接力）。 */
export function finishBoot(): void {
  if (!state.active) return
  state.stage = 'ready'
  state.percent = 100
  state.label = '已就绪'
  state.active = false
}

/** 启动失败：收起覆盖层，让 /boot-error 页面显示可读错误与重试入口。 */
export function abortBoot(): void {
  state.active = false
}
