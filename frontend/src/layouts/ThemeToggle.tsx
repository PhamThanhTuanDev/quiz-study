import { useId } from 'react'
import { setThemePreference, THEME_PREFERENCES, useTheme, type ThemePreference } from '../services/themeStore'

const LABELS: Record<ThemePreference, string> = {
  system: 'Theo máy',
  light: 'Sáng',
  dark: 'Tối',
}

/**
 * Chọn giao diện sáng / tối / theo máy (D-064), đặt trên thanh trên. Dùng ô chọn của trình duyệt như ô "Mục tiêu"
 * ở dải hôm nay: bấm được bằng bàn phím, trên điện thoại mở bảng chọn quen thuộc của máy.
 */
export default function ThemeToggle() {
  const selectId = useId()
  const { preference, theme } = useTheme()
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5">
      <label htmlFor={selectId} className="flex items-center" title="Giao diện">
        {/* Biểu tượng cho biết giao diện đang hiện (kể cả khi chọn "Theo máy"); tên của ô chọn chỉ cho trình đọc màn hình. */}
        {theme === 'dark' ? <MoonIcon /> : <SunIcon />}
        <span className="sr-only">Giao diện</span>
      </label>
      <select
        id={selectId}
        value={preference}
        onChange={(event) => {
          const chosen = THEME_PREFERENCES.find((option) => option === event.target.value)
          if (chosen !== undefined) setThemePreference(chosen)
        }}
        className="min-h-9 rounded-md border border-white/20 bg-nav px-2 text-sm text-white"
      >
        {THEME_PREFERENCES.map((option) => (
          <option key={option} value={option}>
            {LABELS[option]}
          </option>
        ))}
      </select>
    </div>
  )
}

function SunIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2}>
      <circle cx="12" cy="12" r="4" />
      <path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" strokeLinejoin="round" />
    </svg>
  )
}
