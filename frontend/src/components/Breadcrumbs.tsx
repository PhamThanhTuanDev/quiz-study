import { Link } from 'react-router'

export interface Crumb {
  label: string
  to?: string
}

/** Đường dẫn "Môn → Bài" phía trên tiêu đề trang. Mục cuối là trang hiện tại (không phải link). */
export default function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Vị trí trang">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted">
        {items.map((item, index) => (
          <li key={index} className="flex items-center gap-1.5">
            {index > 0 && <span aria-hidden="true">→</span>}
            {item.to ? (
              <Link to={item.to} className="inline-flex min-h-9 items-center hover:text-primary hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
