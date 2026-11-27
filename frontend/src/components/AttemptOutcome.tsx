import type { AttemptStatus, ExamResult } from '../types/quiz'
import Button from './Button'
import ButtonLink from './ButtonLink'
import Card from './Card'

const SCORE_FORMAT = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

interface RestartProps {
  subjectSlug: string
  /** null: không có gì để làm tiếp (ôn câu sai mà không còn câu nào sai): ẩn nút. */
  onRestart: (() => void) | null
  /** Thay chữ mặc định của nút ("Làm lại" / "Luyện tiếp"), ví dụ lượt ôn câu sai. */
  restartLabel?: string
  /** Thay lời nhắn mặc định khi luyện tập xong, ví dụ câu hỏi của ngày. */
  doneMessage?: string
  restarting: boolean
}

interface ExamOutcomeProps extends RestartProps {
  result: ExamResult
  status: AttemptStatus
  /** Chuyển tới câu sai / bỏ trống tiếp theo để xem lại; null nếu bài không có câu nào sai. */
  onReviewNextMistake: (() => void) | null
}

/** Kết quả thi thử sau khi nộp / hết giờ (D-037: thang 10), kèm xem lại câu sai (D-038). */
export function ExamOutcome({ result, status, onReviewNextMistake, ...restart }: ExamOutcomeProps) {
  const wrongCount = result.totalQuestions - result.correctCount - result.unansweredCount
  return (
    <Card title="Kết quả">
      <p className="text-3xl font-bold text-primary sm:text-4xl">
        {SCORE_FORMAT.format(result.score)}
        <span className="text-lg font-semibold text-muted"> / 10 điểm</span>
      </p>
      <p className="mt-2">
        Đúng {result.correctCount}/{result.totalQuestions} câu · Sai {wrongCount} · Bỏ trống {result.unansweredCount}
      </p>
      {status === 'EXPIRED' && (
        <p className="mt-2 text-sm text-warning">Đã hết giờ: bài được chấm với các câu đã lưu trước khi hết giờ.</p>
      )}
      <p className="mt-2 text-sm text-muted">Xem lại từng câu bên dưới: đáp án đúng được tô xanh, lựa chọn sai tô đỏ.</p>
      {onReviewNextMistake && (
        <Button variant="secondary" className="mt-3" onClick={onReviewNextMistake}>
          Xem câu sai tiếp theo
        </Button>
      )}
      <RestartActions
        backLabel="Về trang môn"
        subjectSlug={restart.subjectSlug}
        onRestart={restart.onRestart}
        restarting={restart.restarting}
        restartLabel={restart.restartLabel ?? 'Làm lại'}
      />
    </Card>
  )
}

interface PracticeOutcomeProps extends RestartProps {
  questionCount: number
}

/** Luyện tập làm hết câu của lượt: không chấm điểm (D-037), chỉ gợi ý luyện tiếp. */
export function PracticeOutcome({ questionCount, subjectSlug, onRestart, restartLabel, doneMessage, restarting }: PracticeOutcomeProps) {
  return (
    <Card title="Đã làm hết lượt này">
      <p>
        Bạn đã trả lời cả {questionCount} câu.{' '}
        {doneMessage !== undefined
          ? doneMessage
          : restartLabel === undefined
          ? 'Luyện tiếp để làm một lượt câu hỏi mới của bài này.'
          : onRestart === null
            ? 'Không còn câu nào sai, làm tốt lắm!'
            : 'Câu làm đúng đã được bỏ khỏi danh sách câu sai.'}
      </p>
      <RestartActions
        restartLabel={restartLabel ?? 'Luyện tiếp'}
        backLabel="Chọn bài khác"
        subjectSlug={subjectSlug}
        onRestart={onRestart}
        restarting={restarting}
      />
    </Card>
  )
}

interface RestartActionsProps extends Omit<RestartProps, 'restartLabel' | 'doneMessage'> {
  restartLabel: string
  backLabel: string
}

function RestartActions({ restartLabel, backLabel, subjectSlug, onRestart, restarting }: RestartActionsProps) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      {onRestart && (
        <Button onClick={onRestart} disabled={restarting}>
          {restarting ? 'Đang tạo lượt mới…' : restartLabel}
        </Button>
      )}
      <ButtonLink to={`/subjects/${subjectSlug}`} variant="secondary">
        {backLabel}
      </ButtonLink>
    </div>
  )
}
