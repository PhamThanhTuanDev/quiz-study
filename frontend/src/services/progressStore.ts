import { useSyncExternalStore } from 'react'
import type { Attempt, AttemptQuestion } from '../types/quiz'

/**
 * Tiến độ học **trên trình duyệt này** (D-060), khi chưa có đăng nhập: mỗi câu đã trả lời gần nhất đúng hay sai,
 * bài nào đã đọc lý thuyết, mục tra cứu nào đã nhớ. Lưu trong localStorage, không gửi đi đâu. Có tài khoản
 * (Phase 7) thì chuyển lên server.
 *
 * Kết quả một câu lấy từ lượt làm **bắt đầu sau cùng**: mở lại một lượt làm cũ không ghi đè kết quả mới hơn.
 */
export interface QuestionRecord {
  /** Bài chứa câu. */
  chapterId: number
  correct: boolean
  /** Thời điểm bắt đầu lượt làm có kết quả này (ISO). */
  at: string
}

export interface SubjectProgress {
  questions: Record<string, QuestionRecord>
  /** Bài đã đánh dấu "Đã đọc xong lý thuyết". */
  theoryRead: number[]
  /** Mục tra cứu đã đánh dấu "Đã nhớ", theo khoá {@link referenceKey}. */
  remembered: string[]
}

type ProgressData = Record<string, SubjectProgress>

const STORAGE_KEY = 'quiz-study.progress'
/** Số câu tối đa mỗi lượt ôn câu sai (khớp giới hạn của server). */
export const MAX_REVIEW_QUESTIONS = 50

const EMPTY_SUBJECT: SubjectProgress = Object.freeze({ questions: {}, theoryRead: [], remembered: [] })

// ---------------------------------------------------------------------------------------------------------------
// Đọc / ghi (localStorage có thể bị chặn hoặc chứa dữ liệu hỏng: khi đó coi như chưa có gì, không làm hỏng trang)
// ---------------------------------------------------------------------------------------------------------------

let cache: { raw: string | null; data: ProgressData } | null = null
const listeners = new Set<() => void>()

function readAll(): ProgressData {
  const raw = readStorage()
  if (cache !== null && cache.raw === raw) return cache.data
  cache = { raw, data: parse(raw) }
  return cache.data
}

function writeAll(data: ProgressData): void {
  const raw = JSON.stringify(data)
  try {
    window.localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // Không lưu được (bị chặn, hết dung lượng): vẫn cập nhật trên trang đang mở.
  }
  cache = { raw: readStorage() === raw ? raw : null, data }
  listeners.forEach((listener) => listener())
}

function updateSubject(slug: string, change: (progress: SubjectProgress) => SubjectProgress): void {
  const all = readAll()
  writeAll({ ...all, [slug]: change(all[slug] ?? EMPTY_SUBJECT) })
}

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function parse(raw: string | null): ProgressData {
  if (raw === null) return {}
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return {}
  }
  if (!isObject(value)) return {}
  const data: ProgressData = {}
  for (const [slug, subject] of Object.entries(value)) {
    if (!isObject(subject)) continue
    const questions: Record<string, QuestionRecord> = {}
    if (isObject(subject.questions)) {
      for (const [id, record] of Object.entries(subject.questions)) {
        if (isQuestionRecord(record)) questions[id] = record
      }
    }
    data[slug] = {
      questions,
      theoryRead: numbers(subject.theoryRead),
      remembered: Array.isArray(subject.remembered) ? subject.remembered.filter((key) => typeof key === 'string') : [],
    }
  }
  return data
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isQuestionRecord(value: unknown): value is QuestionRecord {
  return (
    isObject(value) &&
    typeof value.chapterId === 'number' &&
    typeof value.correct === 'boolean' &&
    typeof value.at === 'string' &&
    !Number.isNaN(Date.parse(value.at))
  )
}

function numbers(value: unknown): number[] {
  return Array.isArray(value) ? value.filter((item): item is number => typeof item === 'number') : []
}

// ---------------------------------------------------------------------------------------------------------------
// Ghi kết quả
// ---------------------------------------------------------------------------------------------------------------

/**
 * Ghi kết quả các câu **đã có đáp án** của một lượt làm: câu luyện tập đã kiểm tra, mọi câu đã trả lời của bài thi
 * đã nộp. Câu bỏ trống không ghi (chưa biết người học có biết hay không). Gọi lại nhiều lần với cùng lượt làm
 * không làm sai dữ liệu.
 */
export function recordAttempt(attempt: Attempt): void {
  const results = attempt.questions.filter((question) => question.feedback !== null && isAnswered(question))
  if (results.length === 0) return
  const subject = readAll()[attempt.subjectSlug] ?? EMPTY_SUBJECT
  let changed = false
  const questions = { ...subject.questions }
  for (const question of results) {
    const previous = questions[question.questionId]
    if (previous !== undefined && previous.at > attempt.startedAt) continue
    const record: QuestionRecord = { chapterId: question.chapterId, correct: question.feedback!.correct, at: attempt.startedAt }
    if (previous?.chapterId === record.chapterId && previous.correct === record.correct && previous.at === record.at) continue
    questions[question.questionId] = record
    changed = true
  }
  if (changed) updateSubject(attempt.subjectSlug, (current) => ({ ...current, questions }))
}

/** Bỏ các câu không còn trên server (ví dụ ôn câu sai bị báo câu không còn trong môn). */
export function forgetQuestions(slug: string, questionIds: number[]): void {
  updateSubject(slug, (current) => {
    const questions = { ...current.questions }
    questionIds.forEach((id) => delete questions[id])
    return { ...current, questions }
  })
}

export function setTheoryRead(slug: string, chapterId: number, read: boolean): void {
  updateSubject(slug, (current) => ({
    ...current,
    theoryRead: read
      ? [...new Set([...current.theoryRead, chapterId])]
      : current.theoryRead.filter((id) => id !== chapterId),
  }))
}

export function setRemembered(slug: string, key: string, remembered: boolean): void {
  updateSubject(slug, (current) => ({
    ...current,
    remembered: remembered
      ? [...new Set([...current.remembered, key])]
      : current.remembered.filter((item) => item !== key),
  }))
}

export function resetSubjectProgress(slug: string): void {
  const all = { ...readAll() }
  delete all[slug]
  writeAll(all)
}

/** Khoá của một mục tra cứu: nhóm + mục (cùng tên mục có thể xuất hiện ở hai nhóm). */
export function referenceKey(groupTitle: string, term: string): string {
  return `${groupTitle}\u0000${term}`
}

// ---------------------------------------------------------------------------------------------------------------
// Đọc tiến độ
// ---------------------------------------------------------------------------------------------------------------

export interface ChapterProgress {
  /** Số câu khác nhau đã trả lời ít nhất một lần. */
  answered: number
  /** Số câu mà lần trả lời gần nhất là đúng. */
  correct: number
  /** Số câu mà lần trả lời gần nhất là sai. */
  wrong: number
}

export function chapterProgress(progress: SubjectProgress, chapterId: number): ChapterProgress {
  let answered = 0
  let correct = 0
  for (const record of Object.values(progress.questions)) {
    if (record.chapterId !== chapterId) continue
    answered++
    if (record.correct) correct++
  }
  return { answered, correct, wrong: answered - correct }
}

/** Câu làm sai gần nhất trước (để ôn), tối đa {@link MAX_REVIEW_QUESTIONS} câu; lọc theo bài nếu truyền chapterId. */
export function wrongQuestionIds(progress: SubjectProgress, chapterId?: number): number[] {
  return Object.entries(progress.questions)
    .filter(([, record]) => !record.correct && (chapterId === undefined || record.chapterId === chapterId))
    .sort(([, a], [, b]) => b.at.localeCompare(a.at))
    .slice(0, MAX_REVIEW_QUESTIONS)
    .map(([id]) => Number(id))
}

/** Tiến độ cả môn: số câu đã làm ít nhất một lần và số câu lần gần nhất làm đúng. */
export function subjectTotals(progress: SubjectProgress): { answered: number; correct: number } {
  const records = Object.values(progress.questions)
  return { answered: records.length, correct: records.filter((record) => record.correct).length }
}

export function countWrong(progress: SubjectProgress): number {
  return Object.values(progress.questions).filter((record) => !record.correct).length
}

/** Tiến độ của mọi môn (trang chủ), tự cập nhật khi có thay đổi. Môn chưa có gì: dùng {@link progressOf}. */
export function useAllProgress(): Readonly<Record<string, SubjectProgress>> {
  return useSyncExternalStore(subscribe, readAll)
}

export function progressOf(all: Readonly<Record<string, SubjectProgress>>, slug: string): SubjectProgress {
  return all[slug] ?? EMPTY_SUBJECT
}

/** Tiến độ của một môn, tự cập nhật khi có thay đổi (kể cả từ tab khác). */
export function useSubjectProgress(slug: string): SubjectProgress {
  return useSyncExternalStore(subscribe, () => readAll()[slug] ?? EMPTY_SUBJECT)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** Câu đã có câu trả lời (chọn một, chọn nhiều hoặc gõ). */
export function isAnswered(
  question: Partial<Pick<AttemptQuestion, 'selectedAnswerId' | 'selectedAnswerIds' | 'textAnswer'>>,
): boolean {
  return (
    question.selectedAnswerId != null ||
    (question.selectedAnswerIds != null && question.selectedAnswerIds.length > 0) ||
    (question.textAnswer != null && question.textAnswer !== '')
  )
}
