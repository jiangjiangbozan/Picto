import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_THEME_PALETTE,
  THEME_PALETTES,
  applyThemePalette,
  getThemePalette,
  initThemePalette,
  setThemePalette,
} from '../themePalette'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.palette
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('themePalette', () => {
  it('未设置时返回默认清新绿', () => {
    expect(getThemePalette()).toBe(DEFAULT_THEME_PALETTE)
  })

  it('非法值回退默认，不把坏数据写进 <html>', () => {
    localStorage.setItem('picto-palette', 'neon-pink')
    initThemePalette()
    expect(getThemePalette()).toBe(DEFAULT_THEME_PALETTE)
    expect(document.documentElement.dataset.palette).toBe(DEFAULT_THEME_PALETTE)
  })

  it('切换后同时落盘并应用 data-palette', () => {
    setThemePalette('serene-blue')
    expect(localStorage.getItem('picto-palette')).toBe('serene-blue')
    expect(document.documentElement.dataset.palette).toBe('serene-blue')
    expect(getThemePalette()).toBe('serene-blue')
  })

  it('applyThemePalette 只应用不落盘', () => {
    applyThemePalette('amber')
    expect(document.documentElement.dataset.palette).toBe('amber')
    expect(localStorage.getItem('picto-palette')).toBeNull()
  })

  it('存储被浏览器拦截时仍能读取默认值并完成换色', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(getThemePalette()).toBe(DEFAULT_THEME_PALETTE)
    setThemePalette('rose')
    expect(document.documentElement.dataset.palette).toBe('rose')
  })

  it('每套主题都有唯一标识与浅/深两套展示色', () => {
    const ids = THEME_PALETTES.map((palette) => palette.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const palette of THEME_PALETTES) {
      expect(palette.label.length).toBeGreaterThan(0)
      expect(palette.light.bg).toMatch(/^#[0-9a-f]{6}$/i)
      expect(palette.dark.bg).toMatch(/^#[0-9a-f]{6}$/i)
      expect(palette.light.primary).toMatch(/^#[0-9a-f]{6}$/i)
      expect(palette.dark.primary).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
})
