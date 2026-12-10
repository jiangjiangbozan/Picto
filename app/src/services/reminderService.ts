// 本地学习提醒（纯 Web 能力）：应用打开期间，若有到期卡片，经系统 Notification 轻提醒。
// 能力边界（与文件夹备份同一口径）：浏览器关闭后无法提醒；不引入任何推送服务与后端。
// 冷却期：4 小时内最多提醒一次，避免连发打扰；通知只写数量，不写学习内容。
import { studyService } from '@/services/studyService'
import { settingsService } from '@/services/settingsService'

const CHECK_INTERVAL_MS = 15 * 60_000
const NOTIFY_COOLDOWN_MS = 4 * 3600_000

let timer: ReturnType<typeof setInterval> | undefined
let lastNotifiedAt = 0

export const reminderService = {
  /** 当前环境是否支持 Notification API。 */
  isSupported(): boolean {
    return typeof Notification !== 'undefined'
  },

  /** 当前权限状态；不支持的环境返回 unsupported。 */
  permission(): NotificationPermission | 'unsupported' {
    if (!this.isSupported()) return 'unsupported'
    return Notification.permission
  },

  /**
   * 开启提醒：必须在用户手势（开关点击）中调用以请求权限；
   * 权限被拒绝返回 false，由调用方给出可见提示。
   */
  async enable(): Promise<boolean> {
    if (!this.isSupported()) return false
    let permission = Notification.permission
    if (permission === 'default') permission = await Notification.requestPermission()
    if (permission !== 'granted') return false
    await settingsService.setReminderEnabled(true)
    this.startTicker()
    return true
  },

  async disable(): Promise<void> {
    await settingsService.setReminderEnabled(false)
    this.stopTicker()
  },

  /** 恢复启动：应用挂载时按开关状态决定是否续上检查循环。 */
  async resumeIfEnabled(): Promise<void> {
    if (await settingsService.getReminderEnabled()) {
      if (this.permission() === 'granted') this.startTicker()
      else await settingsService.setReminderEnabled(false)
    }
  },

  startTicker(): void {
    this.stopTicker()
    void this.check()
    timer = setInterval(() => void this.check(), CHECK_INTERVAL_MS)
  },

  stopTicker(): void {
    if (timer) clearInterval(timer)
    timer = undefined
  },

  /** 单次检查：开关开、权限在、冷却期外、有到期卡才发通知；任何失败只 warn 不抛出。 */
  async check(): Promise<void> {
    if (!this.isSupported() || Notification.permission !== 'granted') return
    if (!(await settingsService.getReminderEnabled())) return
    const now = Date.now()
    if (now - lastNotifiedAt < NOTIFY_COOLDOWN_MS) return
    const due = await studyService.getDueCounts(now)
    const count = due.learning + due.review
    if (count <= 0) return
    try {
      new Notification('Picto 到期提醒', {
        body: `有 ${count} 张卡片到期，打开应用继续复习。`,
        tag: 'picto-due',
      })
      lastNotifiedAt = now
    } catch (error: unknown) {
      console.warn('本地通知发送失败：', error)
    }
  },
}
