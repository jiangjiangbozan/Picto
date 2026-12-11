// 测试环境垫片：Node 26 下的 jsdom 29 不保证提供 localStorage/Storage。
// 这里提供最小内存实现，使主题色等存储相关测试跨 Node 版本行为一致。
import { vi } from 'vitest'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()

  get length(): number {
    return this.values.size
  }

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value))
  }
}

if (typeof globalThis.localStorage === 'undefined' || typeof globalThis.Storage === 'undefined') {
  vi.stubGlobal('Storage', MemoryStorage)
  vi.stubGlobal('localStorage', new MemoryStorage())
}
