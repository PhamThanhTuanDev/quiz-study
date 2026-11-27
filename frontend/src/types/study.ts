import type { QuestionType } from './quiz'

/** Một phương án trong chế độ "Học" (khớp StudyAnswerResponse): có luôn đúng / sai để tô đáp án đúng. */
export interface StudyAnswer {
  id: number
  content: string
  correct: boolean
  /** Câu điền khuyết: giá trị từng chỗ trống theo thứ tự (D-048); null với phương án thường. */
  blanks: string[] | null
  /** Phương án là hình (D-055); khi đó `content` là mô tả hình, dùng làm alt. */
  imageUrl: string | null
}

/** Một câu trong chế độ "Học" (khớp StudyQuestionResponse). Phương án theo đúng thứ tự tài liệu. */
export interface StudyQuestion {
  questionId: number
  order: number
  /** Câu gõ câu trả lời: các phương án là đáp án chấp nhận, đều đúng (D-059). */
  type: QuestionType
  content: string
  hint: string | null
  codeSnippet: string | null
  answers: StudyAnswer[]
  /** Giải thích / ghi chú "Đã sửa so với tài liệu"; có thể không có. */
  explanation: string | null
  /** Câu soạn thêm, không có trong tài liệu nguồn (D-053): hiện nhãn "Câu tự soạn". */
  authored: boolean
}

/** Chế độ "Học" của một bài (khớp StudyChapterResponse ở backend, D-044). */
export interface StudyChapter {
  subjectSlug: string
  subjectName: string
  chapterId: number
  chapterCode: string | null
  chapterTitle: string
  questions: StudyQuestion[]
}
