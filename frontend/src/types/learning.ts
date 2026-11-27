/**
 * Lý thuyết của bài (D-059): danh sách khối nội dung, hiển thị theo thứ tự. Văn bản trong khối dùng `code` và
 * **đậm**; không có HTML.
 */
export type TheoryBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; code: string; caption?: string | null; language?: string | null }
  | { type: 'note'; text: string; tone?: 'info' | 'tip' | 'warning'; title?: string | null }

/** Lý thuyết của một bài (khớp GET /subjects/{slug}/chapters/{id}/theory). */
export interface ChapterTheory {
  subjectSlug: string
  subjectName: string
  chapterId: number
  chapterCode: string | null
  chapterTitle: string
  questionCount: number
  blocks: TheoryBlock[]
}

/** Một mục của bảng tra cứu, ví dụ một lệnh Kali Linux. */
export interface ReferenceEntry {
  term: string
  description: string
  example: string | null
}

export interface ReferenceGroup {
  title: string
  entries: ReferenceEntry[]
}

/** Bảng tra cứu của môn (khớp GET /subjects/{slug}/reference). */
export interface SubjectReference {
  subjectSlug: string
  subjectName: string
  groups: ReferenceGroup[]
}
