// 持久化存储（storage persistence）：向浏览器申请「不自动回收本站数据」的持久化权限。
// 需求背景：IndexedDB 可被浏览器在磁盘紧张时自动清除，也可能随「清除浏览数据」被删；
// persist() 只能挡住前者（自动回收），后者需要靠备份兜底（见 core/backupHealth.ts 与文件夹备份）。
// 申请失败不阻断任何功能：学习数据照常读写，只是浏览器回收风险更高，因此失败显式 console.warn 而非静默吞掉。
/** Duck-typed StorageManager：避免依赖具体 DOM lib 版本，仅用到 persisted/persist/estimate 三个成员。 */
interface StorageManager {
  persisted?: () => Promise<boolean>
  persist?: () => Promise<boolean>
  estimate?: () => Promise<{ usage?: number; quota?: number }>
}

export interface StorageStatus {
  /** 浏览器是否提供 navigator.storage API。 */
  supported: boolean
  /** 是否已获得持久化授权（persisted）。 */
  persisted: boolean
  /** 已用量（字节，估算值；estimate 不可用时为 0）。 */
  usage: number
  /** 配额（字节，估算值；estimate 不可用时为 0）。 */
  quota: number
}

/** 从当前环境读取 navigator.storage；jsdom / 老浏览器返回 undefined。 */
function storageManager(): StorageManager | undefined {
  return (navigator as Navigator & { storage?: StorageManager }).storage
}

export const storageService = {
  /**
   * 申请持久化存储（幂等）：已授权直接返回 true；未授权且支持 persist() 时发起申请。
   * 只在应用打开期间调用一次即可；Firefox/Chromium 的授权策略不同（Chromium 在
   * 「已安装 PWA / 有书签 / 高站点参与度」时通常直接授予），失败不重试也不提示用户。
   */
  async ensurePersistence(): Promise<boolean> {
    const storage = storageManager()
    if (!storage?.persist) return false
    try {
      if (await storage.persisted?.()) return true
      const granted = (await storage.persist?.()) ?? false
      if (!granted) {
        // 未授权不是错误（浏览器按策略拒绝），warn 一句便于排查，不影响功能。
        console.warn('存储持久化未获浏览器授权：数据仍可正常读写，但磁盘紧张时可能被回收')
      }
      return granted
    } catch (error: unknown) {
      console.warn('申请存储持久化失败：', error)
      return false
    }
  },

  /** 读取当前持久化与用量状态；estimate/persisted 不可用时按「不支持」返回零值。 */
  async getStatus(): Promise<StorageStatus> {
    const storage = storageManager()
    if (!storage) {
      return { supported: false, persisted: false, usage: 0, quota: 0 }
    }
    let persisted = false
    try {
      persisted = storage.persisted ? await storage.persisted() : false
    } catch {
      persisted = false
    }
    let usage = 0
    let quota = 0
    try {
      const estimate = await storage.estimate?.()
      usage = estimate?.usage ?? 0
      quota = estimate?.quota ?? 0
    } catch {
      usage = 0
      quota = 0
    }
    return { supported: true, persisted, usage, quota }
  },
}
