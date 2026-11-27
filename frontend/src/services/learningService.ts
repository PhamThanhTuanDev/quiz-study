import type { ChapterTheory, SubjectReference } from '../types/learning'
import { apiGet } from './apiClient'

/** Lý thuyết của một bài (D-059). Bài chưa có lý thuyết: lỗi 404. */
export function getChapterTheory(subjectSlug: string, chapterId: string, signal?: AbortSignal): Promise<ChapterTheory> {
  // Cả hai lấy từ URL người dùng gõ: mã hoá để ký tự lạ không làm sai đường dẫn API.
  return apiGet<ChapterTheory>(
    `/subjects/${encodeURIComponent(subjectSlug)}/chapters/${encodeURIComponent(chapterId)}/theory`,
    signal,
  )
}

/** Bảng tra cứu của môn (ví dụ lệnh Kali Linux), gom theo nhóm (D-059). */
export function getSubjectReference(subjectSlug: string, signal?: AbortSignal): Promise<SubjectReference> {
  return apiGet<SubjectReference>(`/subjects/${encodeURIComponent(subjectSlug)}/reference`, signal)
}
