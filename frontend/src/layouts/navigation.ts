export interface NavItem {
  to: string
  label: string
  /** true: chỉ đánh dấu "đang xem" khi URL khớp chính xác. */
  end?: boolean
}

/**
 * Các mục trong thanh điều hướng chính (D-062). "Lộ trình" và "Tra cứu" trỏ tới môn mở gần nhất trên trình duyệt
 * này; chưa mở môn nào thì chỉ có "Môn học".
 */
export function navItems(lastSubject: string | null): NavItem[] {
  const items: NavItem[] = [{ to: '/', label: 'Môn học', end: true }]
  if (lastSubject !== null) {
    const base = `/subjects/${encodeURIComponent(lastSubject)}`
    items.push({ to: base, label: 'Lộ trình', end: true }, { to: `${base}/reference`, label: 'Tra cứu', end: true })
  }
  return items
}
