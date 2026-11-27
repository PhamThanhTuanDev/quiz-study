import { Fragment } from 'react'
import type { TileItem, VisualItem, VisualTone } from '../types/learning'
import RichText from './RichText'

/**
 * Hình minh hoạ trong phần lý thuyết (D-063), vẽ bằng HTML + CSS (không phải ảnh): chữ vẫn chọn, tìm, phóng to
 * và đọc bằng trình đọc màn hình được, nội dung nằm trong file import như các khối khác.
 */

// Viết đủ tên class (không ghép chuỗi) để Tailwind tìm thấy khi build.
const TONE_BOX: Record<VisualTone, string> = {
  neutral: 'border-line-strong bg-surface',
  info: 'border-primary/40 bg-primary-soft',
  success: 'border-success/40 bg-success-soft',
  warning: 'border-warning/40 bg-warning-soft',
  danger: 'border-danger/50 bg-danger-soft',
}

const TONE_ACCENT: Record<VisualTone, string> = {
  neutral: 'bg-line-strong',
  info: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

function Caption({ text }: { text?: string | null }) {
  if (!text) return null
  return (
    <figcaption className="mt-2 text-center text-sm text-muted">
      <RichText text={text} />
    </figcaption>
  )
}

/** Sơ đồ các bước: ngang trên màn hình rộng, dọc trên điện thoại. */
export function FlowDiagram({ steps, caption }: { steps: VisualItem[]; caption?: string | null }) {
  return (
    <figure className="my-2">
      <ol className="flex flex-col items-stretch gap-1 md:flex-row md:flex-wrap md:items-center md:gap-2">
        {steps.map((step, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <li aria-hidden="true" className="self-center text-xl leading-none text-muted">
                <span className="md:hidden">↓</span>
                <span className="hidden md:inline">→</span>
              </li>
            )}
            <li className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-center md:min-w-36 ${TONE_BOX[step.tone ?? 'info']}`}>
              <span className="sr-only">Bước {index + 1}: </span>
              {step.icon && (
                <span aria-hidden="true" className="mr-1">
                  {step.icon}
                </span>
              )}
              <span className="font-semibold">
                <RichText text={step.label} />
              </span>
              {step.note && (
                <span className="mt-0.5 block text-sm text-muted">
                  <RichText text={step.note} />
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
      <Caption text={caption} />
    </figure>
  )
}

/** Các lớp xếp chồng từ trên xuống, ví dụ bố cục bộ nhớ hoặc stack frame. */
export function LayersDiagram({
  items,
  caption,
  top,
  bottom,
}: {
  items: VisualItem[]
  caption?: string | null
  top?: string | null
  bottom?: string | null
}) {
  return (
    <figure className="mx-auto my-2 max-w-xl">
      {top && <p className="mb-1 text-center text-xs font-semibold tracking-wide text-muted uppercase">↑ {top}</p>}
      <ol className="overflow-hidden rounded-xl border-2 border-ink/70">
        {items.map((item, index) => (
          <li
            key={index}
            className={`flex flex-col gap-0.5 border-b border-dashed border-ink/30 px-4 py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 ${TONE_BOX[item.tone ?? 'neutral']} border-x-0 border-t-0`}
          >
            <span className="font-mono font-semibold">
              {item.icon && (
                <span aria-hidden="true" className="mr-1.5 font-sans">
                  {item.icon}
                </span>
              )}
              <RichText text={item.label} />
            </span>
            {item.note && (
              <span className="text-sm text-muted sm:text-right">
                <RichText text={item.note} />
              </span>
            )}
          </li>
        ))}
      </ol>
      {bottom && <p className="mt-1 text-center text-xs font-semibold tracking-wide text-muted uppercase">↓ {bottom}</p>}
      <Caption text={caption} />
    </figure>
  )
}

/** Các ô khái niệm đặt cạnh nhau, ví dụ bộ ba CIA hoặc ba yếu tố xác thực. */
export function TilesDiagram({ items, caption }: { items: TileItem[]; caption?: string | null }) {
  const columns = items.length === 2 || items.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
  return (
    <figure className="my-2">
      <ul className={`grid gap-3 ${columns}`}>
        {items.map((item, index) => (
          <li key={index} className={`relative overflow-hidden rounded-xl border p-4 pt-5 ${TONE_BOX[item.tone ?? 'info']}`}>
            <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${TONE_ACCENT[item.tone ?? 'info']}`} />
            <p className="flex items-center gap-2 font-bold">
              {item.icon && (
                <span aria-hidden="true" className="text-2xl leading-none">
                  {item.icon}
                </span>
              )}
              <RichText text={item.title} />
            </p>
            {item.text && (
              <p className="mt-1.5 text-sm whitespace-pre-line">
                <RichText text={item.text} />
              </p>
            )}
          </li>
        ))}
      </ul>
      <Caption text={caption} />
    </figure>
  )
}
