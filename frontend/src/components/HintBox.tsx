import { useState } from 'react'

/**
 * Nút "Xem gợi ý" (như "See hint" của Hyperskill, D-059): gợi ý ẩn sẵn để người học tự nghĩ trước, bấm mới hiện.
 * Chỉ có ở luyện tập và chế độ Học; thi thử không có gợi ý.
 */
export default function HintBox({ hint }: { hint: string }) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-warning px-3 text-sm font-medium text-warning hover:bg-warning-soft"
      >
        <span aria-hidden="true">💡</span> Xem gợi ý
      </button>
    )
  }
  return (
    <div role="note" aria-label="Gợi ý" className="rounded-lg border border-warning bg-warning-soft p-3 text-sm">
      <p className="font-semibold text-warning">
        <span aria-hidden="true">💡</span> Gợi ý
      </p>
      <p className="mt-1 whitespace-pre-line">{hint}</p>
    </div>
  )
}
