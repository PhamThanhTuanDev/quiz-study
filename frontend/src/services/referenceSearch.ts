import type { ReferenceEntry } from '../types/learning'

/** Một mục kèm nhóm của nó (thẻ ghi nhớ trộn mục của nhiều nhóm). */
export interface FlatEntry extends ReferenceEntry {
  group: string
  key: string
}

/** Tìm không phân biệt hoa thường và dấu tiếng Việt ("mat khau" khớp "mật khẩu"). */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterEntries(entries: FlatEntry[], query: string, group: string | null): FlatEntry[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  return entries.filter((entry) => {
    if (group !== null && entry.group !== group) return false
    if (words.length === 0) return true
    const haystack = foldText(`${entry.term} ${entry.description} ${entry.example ?? ''} ${entry.group}`)
    return words.every((word) => haystack.includes(word))
  })
}

