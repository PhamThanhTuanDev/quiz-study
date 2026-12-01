import { useSyncExternalStore } from 'react'

/**
 * Giao diện sáng / tối (D-064), lưu **trên trình duyệt này**. Mặc định theo cài đặt của máy (điện thoại tự chuyển
 * tối buổi tối); người học chọn hẳn "Sáng" hoặc "Tối" thì giữ lựa chọn đó.
 *
 * index.html có đoạn script cùng quy tắc, chạy trước khi trang hiện (tránh nháy nền trắng). Ở đây lo phần còn lại:
 * đổi giao diện khi người học chọn, khi máy đổi chế độ sáng / tối, hoặc khi tab khác của trang đổi lựa chọn.
 */
export type ThemePreference = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export interface ThemeState {
  preference: ThemePreference
  /** Giao diện đang hiện: lựa chọn của người học, hoặc của máy khi chọn "Theo máy". */
  theme: Theme
}

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']

const STORAGE_KEY = 'quiz-study.theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

const listeners = new Set<() => void>()
let snapshot: ThemeState | null = null
/** Trình duyệt chặn localStorage (chế độ riêng tư…): vẫn đổi được giao diện cho trang đang mở. */
let unsavedPreference: ThemePreference | null = null

export function resolveTheme(preference: ThemePreference, systemDark: boolean): Theme {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

export function getThemeState(): ThemeState {
  const preference = readPreference()
  const theme = resolveTheme(preference, systemPrefersDark())
  // Giữ nguyên đối tượng khi không đổi: useSyncExternalStore so sánh bằng ===.
  if (snapshot === null || snapshot.preference !== preference || snapshot.theme !== theme) {
    snapshot = { preference, theme }
  }
  return snapshot
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, preference)
    unsavedPreference = null
  } catch {
    unsavedPreference = preference
  }
  refresh()
}

export function useTheme(): ThemeState {
  return useSyncExternalStore(subscribe, getThemeState, getThemeState)
}

/**
 * Áp giao diện hiện tại lên trang và theo dõi thay đổi từ máy / tab khác. Gọi một lần khi khởi động (main.tsx);
 * trả về hàm dừng theo dõi.
 */
export function startThemeSync(): () => void {
  applyTheme(getThemeState().theme)
  const media = window.matchMedia?.(DARK_QUERY)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) refresh()
  }
  media?.addEventListener('change', refresh)
  window.addEventListener('storage', onStorage)
  return () => {
    media?.removeEventListener('change', refresh)
    window.removeEventListener('storage', onStorage)
  }
}

function refresh(): void {
  applyTheme(getThemeState().theme)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function readPreference(): ThemePreference {
  if (unsavedPreference !== null) return unsavedPreference
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return 'system'
  }
  return raw === 'light' || raw === 'dark' ? raw : 'system'
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.(DARK_QUERY).matches ?? false
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  updateBrowserBarColor(theme)
}

/**
 * Màu thanh trình duyệt / thanh trạng thái trên điện thoại: khi tối lấy màu thanh trên của trang (token nav), để
 * phía trên màn hình không còn một dải màu sáng; khi sáng trả lại màu gốc khai báo trong index.html.
 */
function updateBrowserBarColor(theme: Theme): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta === null) return
  meta.dataset.lightColor ??= meta.content
  const navColor = getComputedStyle(document.documentElement).getPropertyValue('--color-nav').trim()
  meta.content = theme === 'dark' && navColor !== '' ? navColor : meta.dataset.lightColor
}
