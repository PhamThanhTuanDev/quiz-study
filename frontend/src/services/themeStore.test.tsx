import { act, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ThemeToggle from '../layouts/ThemeToggle'
import { getThemeState, resolveTheme, setThemePreference, startThemeSync } from './themeStore'

/** Giả lập cài đặt sáng / tối của máy (jsdom không có matchMedia). */
function mockSystemTheme(dark: boolean) {
  const listeners = new Set<() => void>()
  let matches = dark
  const media = {
    get matches() {
      return matches
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }
  vi.stubGlobal('matchMedia', () => media)
  return {
    switchTo(nextDark: boolean) {
      matches = nextDark
      act(() => listeners.forEach((listener) => listener()))
    },
  }
}

const theme = () => document.documentElement.dataset.theme

describe('themeStore (D-064)', () => {
  let stop: () => void = () => {}

  beforeEach(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#0f766e" />'
  })

  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
    delete document.documentElement.dataset.theme
    document.documentElement.style.removeProperty('--color-nav')
  })

  it('resolves "theo máy" from the device setting, and a chosen theme as itself', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('follows the device by default, also when the device switches while the page is open', () => {
    const system = mockSystemTheme(true)
    stop = startThemeSync()
    expect(getThemeState()).toEqual({ preference: 'system', theme: 'dark' })
    expect(theme()).toBe('dark')

    system.switchTo(false)
    expect(theme()).toBe('light')
  })

  it('keeps a chosen theme regardless of the device, and forgets it when going back to "theo máy"', () => {
    const system = mockSystemTheme(false)
    stop = startThemeSync()

    setThemePreference('dark')
    expect(theme()).toBe('dark')
    expect(window.localStorage.getItem('quiz-study.theme')).toBe('dark')
    system.switchTo(false)
    expect(theme()).toBe('dark')

    setThemePreference('system')
    expect(theme()).toBe('light')
    expect(window.localStorage.getItem('quiz-study.theme')).toBeNull()
  })

  it('treats an unknown saved value as "theo máy"', () => {
    mockSystemTheme(false)
    window.localStorage.setItem('quiz-study.theme', 'tím')
    expect(getThemeState()).toEqual({ preference: 'system', theme: 'light' })
  })

  it('applies a choice made in another tab', () => {
    mockSystemTheme(false)
    stop = startThemeSync()
    window.localStorage.setItem('quiz-study.theme', 'dark')
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'quiz-study.theme' })))
    expect(theme()).toBe('dark')
  })

  it('colours the browser bar like the dark top bar when dark, and restores the original colour when light', () => {
    mockSystemTheme(false)
    document.documentElement.style.setProperty('--color-nav', '#08091a')
    stop = startThemeSync()
    const meta = document.querySelector('meta[name="theme-color"]')

    setThemePreference('dark')
    expect(meta).toHaveAttribute('content', '#08091a')
    setThemePreference('light')
    expect(meta).toHaveAttribute('content', '#0f766e')
  })

  it('still switches for the open page when the browser blocks storage', () => {
    mockSystemTheme(false)
    stop = startThemeSync()
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    setThemePreference('dark')
    expect(theme()).toBe('dark')
    setItem.mockRestore()
    setThemePreference('system')
    expect(theme()).toBe('light')
  })
})

describe('ThemeToggle', () => {
  let stop: () => void = () => {}

  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
    delete document.documentElement.dataset.theme
  })

  it('offers "Theo máy", "Sáng", "Tối" and applies the choice right away', () => {
    mockSystemTheme(false)
    stop = startThemeSync()
    render(<ThemeToggle />)

    const select = screen.getByRole('combobox', { name: 'Giao diện' })
    expect(select).toHaveValue('system')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Theo máy', 'Sáng', 'Tối'])

    fireEvent.change(select, { target: { value: 'dark' } })
    expect(select).toHaveValue('dark')
    expect(theme()).toBe('dark')
    expect(window.localStorage.getItem('quiz-study.theme')).toBe('dark')
  })
})
