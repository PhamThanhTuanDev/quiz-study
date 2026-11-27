interface ProgressBarProps {
  value: number
  max: number
  /** Tên cho trình đọc màn hình. */
  label: string
  /** gradient: thanh tiến độ chính (lộ trình, lượt làm); success: phần đã làm đúng. */
  tone?: 'gradient' | 'success' | 'light'
  className?: string
}

/** Thanh tiến độ mảnh, có role="progressbar" để trình đọc màn hình đọc được phần trăm. */
export default function ProgressBar({ value, max, label, tone = 'gradient', className }: ProgressBarProps) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  const fill =
    tone === 'success'
      ? 'bg-success'
      : tone === 'light'
        ? 'bg-white'
        : 'bg-linear-to-r from-progress-from to-progress-to'
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${percent}%`}
      className={['h-1.5 overflow-hidden rounded-full', tone === 'light' ? 'bg-white/15' : 'bg-line', className]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Có tiến độ thì luôn thấy ít nhất một chấm, để biết đã bắt đầu. */}
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${percent === 0 && value > 0 ? 1 : percent}%` }} />
    </div>
  )
}
