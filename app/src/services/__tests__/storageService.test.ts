// storageService 单测：persist 申请的各分支与状态读取。
// navigator.storage 在 jsdom 中不存在，用 configurable 属性注入 stub，用例结束后移除。
// vi.fn 一律显式标注函数类型（oxlint require-mock-type-parameters）。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { storageService } from '../storageService'

function setStorage(mock: Record<string, unknown> | undefined): void {
  if (mock === undefined) {
    Reflect.deleteProperty(navigator, 'storage')
    return
  }
  Object.defineProperty(navigator, 'storage', { configurable: true, value: mock })
}

const fnPersisted = (value: boolean) => vi.fn<() => Promise<boolean>>().mockResolvedValue(value)
const fnPersist = (value: boolean) => vi.fn<() => Promise<boolean>>().mockResolvedValue(value)
const fnEstimate = (usage: number, quota: number) =>
  vi.fn<() => Promise<{ usage?: number; quota?: number }>>().mockResolvedValue({ usage, quota })

afterEach(() => {
  setStorage(undefined)
  vi.restoreAllMocks()
})

describe('storageService.ensurePersistence', () => {
  it('无 storage API 时返回 false，不抛错', async () => {
    setStorage(undefined)
    await expect(storageService.ensurePersistence()).resolves.toBe(false)
  })

  it('已授权（persisted=true）直接返回 true，不再调用 persist', async () => {
    const persist = fnPersist(true)
    setStorage({ persisted: fnPersisted(true), persist })
    await expect(storageService.ensurePersistence()).resolves.toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('未授权且 persist() 授予时返回 true', async () => {
    setStorage({ persisted: fnPersisted(false), persist: fnPersist(true) })
    await expect(storageService.ensurePersistence()).resolves.toBe(true)
  })

  it('persist() 被浏览器拒绝时返回 false 并 warn（不静默吞）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setStorage({ persisted: fnPersisted(false), persist: fnPersist(false) })
    await expect(storageService.ensurePersistence()).resolves.toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('persist() 抛异常时返回 false 并 warn，不阻断调用方', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setStorage({ persisted: fnPersisted(false), persist: vi.fn<() => Promise<boolean>>().mockRejectedValue(new Error('denied')) })
    await expect(storageService.ensurePersistence()).resolves.toBe(false)
    expect(warn).toHaveBeenCalled()
  })

  it('幂等：授权后重复调用共享结果', async () => {
    const persisted = fnPersisted(true)
    setStorage({ persisted, persist: fnPersist(true) })
    await expect(storageService.ensurePersistence()).resolves.toBe(true)
    await expect(storageService.ensurePersistence()).resolves.toBe(true)
    expect(persisted).toHaveBeenCalledTimes(2)
  })
})

describe('storageService.getStatus', () => {
  it('无 storage API 时 supported=false', async () => {
    setStorage(undefined)
    await expect(storageService.getStatus()).resolves.toEqual({
      supported: false,
      persisted: false,
      usage: 0,
      quota: 0,
    })
  })

  it('返回 persisted 与 estimate 用量', async () => {
    setStorage({ persisted: fnPersisted(true), estimate: fnEstimate(1024, 2048) })
    await expect(storageService.getStatus()).resolves.toEqual({
      supported: true,
      persisted: true,
      usage: 1024,
      quota: 2048,
    })
  })

  it('estimate 缺失或抛错时零值兜底', async () => {
    setStorage({ persisted: fnPersisted(false) })
    const status = await storageService.getStatus()
    expect(status.supported).toBe(true)
    expect(status.usage).toBe(0)
    expect(status.quota).toBe(0)
  })
})
