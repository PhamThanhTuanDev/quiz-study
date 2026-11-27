import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../services/apiClient'
import { dayKey, rememberDailyAttempt } from '../services/dailyStore'
import { forgetQuestions } from '../services/progressStore'
import { startAttempt, startDailyAttempt, startReviewAttempt } from '../services/quizService'
import { toUserMessage } from './useAsync'

/** Giá trị của `pendingQuizId` khi đang tạo lượt ôn câu sai (lượt này không thuộc đề nào hiện trên trang). */
export const REVIEW_PENDING = -1
/** Giá trị của `pendingQuizId` khi đang tạo lượt "Câu hỏi của ngày". */
export const DAILY_PENDING = -2

export interface StartAttemptControls {
  /** Tạo lượt làm mới cho đề rồi chuyển tới trang làm bài. */
  start: (quizId: number) => Promise<void>
  /** Tạo lượt ôn lại các câu đã làm sai (D-060) rồi chuyển tới trang làm bài. */
  startReview: (subjectSlug: string, questionIds: number[]) => Promise<void>
  /** Tạo lượt "Câu hỏi của ngày" (D-061) rồi chuyển tới trang làm bài. */
  startDaily: (subjectSlug: string) => Promise<void>
  /** Đề đang được tạo lượt làm (để hiện "Đang tạo…" và khoá các nút); null nếu không có. */
  pendingQuizId: number | null
  /** Thông điệp lỗi tiếng Việt khi không tạo được lượt làm. */
  error: string | null
}

export function useStartAttempt(): StartAttemptControls {
  const navigate = useNavigate()
  const [pendingQuizId, setPendingQuizId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const start = useCallback(
    async (quizId: number) => {
      setPendingQuizId(quizId)
      setError(null)
      try {
        const attempt = await startAttempt(quizId)
        navigate(`/attempts/${attempt.id}`)
      } catch (startError) {
        setError(toUserMessage(startError))
        setPendingQuizId(null)
      }
    },
    [navigate],
  )

  const startReview = useCallback(
    async (subjectSlug: string, questionIds: number[]) => {
      setPendingQuizId(REVIEW_PENDING)
      setError(null)
      try {
        const attempt = await startReviewAttempt(subjectSlug, questionIds)
        navigate(`/attempts/${attempt.id}`)
      } catch (startError) {
        // 409: các câu này không còn trong môn (nội dung đã được cập nhật): bỏ khỏi danh sách câu sai.
        if (startError instanceof ApiError && startError.status === 409) forgetQuestions(subjectSlug, questionIds)
        setError(toUserMessage(startError))
        setPendingQuizId(null)
      }
    },
    [navigate],
  )

  const startDaily = useCallback(
    async (subjectSlug: string) => {
      setPendingQuizId(DAILY_PENDING)
      setError(null)
      try {
        const attempt = await startDailyAttempt(subjectSlug, dayKey())
        rememberDailyAttempt(subjectSlug, attempt.id)
        navigate(`/attempts/${attempt.id}`)
      } catch (startError) {
        setError(toUserMessage(startError))
        setPendingQuizId(null)
      }
    },
    [navigate],
  )

  return { start, startReview, startDaily, pendingQuizId, error }
}
