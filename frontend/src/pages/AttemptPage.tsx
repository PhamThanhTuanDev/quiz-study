import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { ExamOutcome, PracticeOutcome } from '../components/AttemptOutcome'
import AsyncContent from '../components/AsyncContent'
import Breadcrumbs from '../components/Breadcrumbs'
import Button from '../components/Button'
import CountdownTimer from '../components/CountdownTimer'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import ProgressBar from '../components/ProgressBar'
import QuestionNavigator from '../components/QuestionNavigator'
import QuestionView from '../components/QuestionView'
import ShortcutHint from '../components/ShortcutHint'
import SubmitConfirm from '../components/SubmitConfirm'
import { useAsync } from '../hooks/useAsync'
import { useFocusOnChange } from '../hooks/useFocusOnChange'
import { useHotkey } from '../hooks/useHotkey'
import { useQuizAttempt } from '../hooks/useQuizAttempt'
import { useStartAttempt } from '../hooks/useStartAttempt'
import { isAnswered, useSubjectProgress, wrongQuestionIds } from '../services/progressStore'
import { getAttempt } from '../services/quizService'
import { forgetAttempt } from '../services/recentAttempts'
import type { Attempt } from '../types/quiz'
import NotFoundPage from './NotFoundPage'

const MODE_LABEL = { PRACTICE: 'Luyện tập', EXAM: 'Thi thử' } as const

export default function AttemptPage() {
  const { attemptId = '' } = useParams()
  const load = useCallback((signal: AbortSignal) => getAttempt(attemptId, signal), [attemptId])
  const { state, reload } = useAsync(load)
  const notFound = state.kind === 'error' && state.status === 404

  // Lượt làm không còn trên server: bỏ khỏi "Lượt làm gần đây" để danh sách không trỏ tới trang lỗi.
  useEffect(() => {
    if (notFound) forgetAttempt(attemptId)
  }, [notFound, attemptId])

  if (notFound) {
    return <NotFoundPage title="Không tìm thấy lượt làm bài" message={state.message} />
  }

  return (
    <AsyncContent state={state} onRetry={reload} loadingMessage="Đang tải bài làm…" errorTitle="Không tải được bài làm">
      {/* key: sang lượt làm khác ("Làm lại") thì bắt đầu lại trạng thái từ đầu. */}
      {(attempt) => <AttemptView key={attempt.id} initial={attempt} />}
    </AsyncContent>
  )
}

function AttemptView({ initial }: { initial: Attempt }) {
  if (initial.questions.length === 0) {
    // Server không tạo lượt làm rỗng; phòng trường hợp dữ liệu lạ thay vì để trang bị lỗi.
    return <EmptyState title="Lượt làm này không có câu hỏi nào" />
  }
  return <AttemptContent initial={initial} />
}

function AttemptContent({ initial }: { initial: Attempt }) {
  const { attempt, currentIndex, goTo, answer, checkingQuestionIds, submit, submitting, error } =
    useQuizAttempt(initial)
  const restart = useStartAttempt()
  const [confirming, setConfirming] = useState(false)

  const isExam = attempt.mode === 'EXAM'
  const finished = attempt.status !== 'IN_PROGRESS'
  const total = attempt.questions.length
  const answeredCount = attempt.questions.filter(isAnswered).length
  const practiceDone = !isExam && answeredCount === total
  const showTimerBar = isExam && !finished && attempt.remainingSeconds !== null
  const question = attempt.questions[currentIndex]
  const questionHeadingRef = useFocusOnChange<HTMLHeadingElement>(currentIndex)
  // Vừa nộp bài / vừa làm hết lượt luyện tập: nút đang focus biến mất, nên đưa focus tới kết quả.
  const outcomeRef = useFocusOnChange<HTMLDivElement>(finished || practiceDone)

  const progress = useSubjectProgress(attempt.subjectSlug)
  // Lượt ôn câu sai: "Làm lại" là ôn tiếp các câu vẫn còn sai (câu vừa làm đúng đã ra khỏi danh sách).
  const stillWrong = attempt.review ? wrongQuestionIds(progress) : []
  const restartProps = {
    subjectSlug: attempt.subjectSlug,
    onRestart: attempt.daily
      ? null
      : attempt.review
      ? stillWrong.length > 0
        ? () => void restart.startReview(attempt.subjectSlug, stillWrong)
        : null
      : () => void restart.start(attempt.quizId),
    restartLabel: attempt.review ? `Ôn tiếp ${stillWrong.length} câu còn sai` : undefined,
    doneMessage: attempt.daily ? 'Xong câu hỏi của ngày. Mai có câu mới, nhớ quay lại để giữ chuỗi ngày học!' : undefined,
    restarting: restart.pendingQuizId !== null,
  }
  const nextMistake = nextMistakeIndex(attempt, currentIndex)
  const goPrevious = () => goTo(currentIndex - 1)
  const goNext = () => goTo(currentIndex + 1)
  // ← → chuyển câu, song song với bấm nút "Câu trước" / "Câu sau". Không chuyển câu bằng vuốt (D-044).
  useHotkey('ArrowLeft', goPrevious)
  useHotkey('ArrowRight', goNext)

  return (
    <div className="space-y-6">
      <title>{`${attempt.quizTitle} · Quiz Study`}</title>
      <Breadcrumbs items={[{ label: attempt.subjectName, to: `/subjects/${attempt.subjectSlug}` }, { label: attempt.quizTitle }]} />

      <header className="space-y-4">
        <div>
          <span className="rounded-md bg-primary-soft px-2.5 py-1 text-sm font-medium text-primary">
            {attempt.daily ? 'Câu hỏi của ngày' : attempt.review ? 'Ôn câu sai' : MODE_LABEL[attempt.mode]}
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{attempt.quizTitle}</h1>
          {!showTimerBar && (
            <p className="mt-2 text-muted">
              Đã trả lời {answeredCount}/{total} câu
            </p>
          )}
        </div>
        <ProgressBar value={answeredCount} max={total} label="Số câu đã trả lời" />
      </header>

      {showTimerBar && attempt.remainingSeconds !== null && (
        // Dính ở đầu màn hình khi cuộn: câu hỏi dài (nhất là trên điện thoại), cuộn xuống vẫn thấy giờ còn lại.
        <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-3 border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
          <p className="text-sm text-muted">
            Đã trả lời {answeredCount}/{total} câu
          </p>
          <CountdownTimer remainingSeconds={attempt.remainingSeconds} onExpire={() => void submit()} />
        </div>
      )}

      <div ref={outcomeRef} tabIndex={-1} className="focus:outline-none">
        {isExam && finished && attempt.result && (
          <ExamOutcome
            result={attempt.result}
            status={attempt.status}
            onReviewNextMistake={nextMistake === null ? null : () => goTo(nextMistake)}
            {...restartProps}
          />
        )}
        {practiceDone && <PracticeOutcome questionCount={total} {...restartProps} />}
      </div>
      {error && <ErrorState title="Chưa thực hiện được" message={error} />}
      {restart.error && <ErrorState title="Không tạo được lượt làm mới" message={restart.error} />}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start lg:gap-8">
        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
            <QuestionView
              key={question.questionId}
              question={question}
              total={total}
              mode={attempt.mode}
              locked={finished}
              checking={checkingQuestionIds.has(question.questionId)}
              onAnswer={(payload) => void answer(question.questionId, payload)}
              headingRef={questionHeadingRef}
            />
          </div>

          <div className="flex justify-between gap-3">
            <ShortcutHint keys="←">
              <Button variant="secondary" onClick={goPrevious} disabled={currentIndex === 0} aria-keyshortcuts="ArrowLeft">
                ← Câu trước
              </Button>
            </ShortcutHint>
            <ShortcutHint keys="→">
              <Button variant="secondary" onClick={goNext} disabled={currentIndex === total - 1} aria-keyshortcuts="ArrowRight">
                Câu sau →
              </Button>
            </ShortcutHint>
          </div>

          {isExam && !finished && (
            confirming ? (
              <SubmitConfirm
                unansweredCount={total - answeredCount}
                submitting={submitting}
                onConfirm={() => void submit()}
                onCancel={() => setConfirming(false)}
              />
            ) : (
              <Button className="w-full sm:w-auto" onClick={() => setConfirming(true)}>
                Nộp bài
              </Button>
            )
          )}
        </div>

        <aside className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-sm lg:sticky lg:top-6 lg:mt-0" aria-label="Các câu hỏi">
          <h2 className="mb-3 text-sm font-semibold text-muted">Danh sách câu</h2>
          <QuestionNavigator questions={attempt.questions} currentIndex={currentIndex} onSelect={goTo} />
        </aside>
      </div>
    </div>
  )
}

/**
 * Câu sai hoặc bỏ trống tiếp theo sau câu đang xem (quay vòng về đầu), để xem lại lần lượt;
 * null nếu không còn câu sai nào khác câu đang xem (khi đó ẩn nút, vì bấm cũng không đi đâu).
 */
function nextMistakeIndex(attempt: Attempt, currentIndex: number): number | null {
  const total = attempt.questions.length
  for (let step = 1; step < total; step++) {
    const index = (currentIndex + step) % total
    const feedback = attempt.questions[index].feedback
    if (feedback !== null && !feedback.correct) return index
  }
  return null
}
