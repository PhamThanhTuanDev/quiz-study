import type { AnswerPayload, Attempt, QuizSummary, SaveAnswerResult } from '../types/quiz'
import { apiGet, apiPost, apiPut } from './apiClient'

export function getQuizzes(subjectSlug: string, signal?: AbortSignal): Promise<QuizSummary[]> {
  return apiGet<QuizSummary[]>(`/subjects/${encodeURIComponent(subjectSlug)}/quizzes`, signal)
}

/** Bắt đầu một lượt làm mới: server rút câu và trả về câu hỏi (không kèm đáp án đúng). */
export function startAttempt(quizId: number): Promise<Attempt> {
  return apiPost<Attempt>(`/quizzes/${quizId}/attempts`)
}

export function getAttempt(attemptId: string, signal?: AbortSignal): Promise<Attempt> {
  // attemptId lấy từ URL người dùng gõ: mã hoá để ký tự lạ không làm sai đường dẫn API.
  return apiGet<Attempt>(`/attempts/${encodeURIComponent(attemptId)}`, signal)
}

/** Lưu câu trả lời theo loại câu: `{answerId}`, `{answerIds}` (chọn nhiều) hoặc `{text}` (gõ câu trả lời). */
export function saveAnswer(attemptId: string, questionId: number, payload: AnswerPayload): Promise<SaveAnswerResult> {
  return apiPut<SaveAnswerResult>(`/attempts/${encodeURIComponent(attemptId)}/answers/${questionId}`, payload)
}

/** Câu hỏi của ngày (D-061): `date` là ngày theo giờ máy người học (YYYY-MM-DD). */
export function startDailyAttempt(subjectSlug: string, date: string): Promise<Attempt> {
  return apiPost<Attempt>(`/subjects/${encodeURIComponent(subjectSlug)}/daily-attempts`, { date })
}

/** Ôn lại các câu đã làm sai (D-060): một lượt luyện tập gồm đúng các câu này, không giới hạn thời gian. */
export function startReviewAttempt(subjectSlug: string, questionIds: number[]): Promise<Attempt> {
  return apiPost<Attempt>(`/subjects/${encodeURIComponent(subjectSlug)}/review-attempts`, { questionIds })
}

/** Nộp bài thi thử; trả về lượt làm đã chấm. */
export function submitAttempt(attemptId: string): Promise<Attempt> {
  return apiPost<Attempt>(`/attempts/${encodeURIComponent(attemptId)}/submit`)
}
