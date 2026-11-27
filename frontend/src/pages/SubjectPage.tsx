import { useCallback, useId } from 'react'
import { Link, useParams } from 'react-router'
import AsyncContent from '../components/AsyncContent'
import Button from '../components/Button'
import ButtonLink from '../components/ButtonLink'
import Card from '../components/Card'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import { useAsync } from '../hooks/useAsync'
import { REVIEW_PENDING, useStartAttempt, type StartAttemptControls } from '../hooks/useStartAttempt'
import {
  chapterProgress,
  countWrong,
  useSubjectProgress,
  wrongQuestionIds,
  type ChapterProgress,
  type SubjectProgress,
} from '../services/progressStore'
import { getQuizzes } from '../services/quizService'
import { getSubject } from '../services/subjectService'
import type { QuizSummary } from '../types/quiz'
import type { ChapterSummary, SubjectDetail } from '../types/subject'
import NotFoundPage from './NotFoundPage'

interface SubjectWithQuizzes {
  subject: SubjectDetail
  quizzes: QuizSummary[]
}

export default function SubjectPage() {
  const { slug = '' } = useParams()
  // useCallback giữ hàm ổn định giữa các lần render; chỉ đổi khi sang môn khác (yêu cầu của useAsync).
  const load = useCallback(
    async (signal: AbortSignal): Promise<SubjectWithQuizzes> => {
      const [subject, quizzes] = await Promise.all([getSubject(slug, signal), getQuizzes(slug, signal)])
      return { subject, quizzes }
    },
    [slug],
  )
  const { state, reload } = useAsync(load)

  // Môn không tồn tại: thử lại cũng vô ích, nên hiện trang "không tìm thấy" thay vì nút "Thử lại".
  if (state.kind === 'error' && state.status === 404) {
    return <NotFoundPage title="Không tìm thấy môn học" message={state.message} />
  }

  return (
    <AsyncContent state={state} onRetry={reload} loadingMessage="Đang tải môn học…" errorTitle="Không tải được môn học">
      {(data) => <SubjectDetails {...data} />}
    </AsyncContent>
  )
}

function SubjectDetails({ subject, quizzes }: SubjectWithQuizzes) {
  const chaptersHeadingId = useId()
  const starter = useStartAttempt()
  const progress = useSubjectProgress(subject.slug)
  const exam = quizzes.find((quiz) => quiz.mode === 'EXAM' && quiz.chapterId === null)
  const practiceByChapter = new Map(
    quizzes.filter((quiz) => quiz.mode === 'PRACTICE' && quiz.chapterId !== null).map((quiz) => [quiz.chapterId, quiz]),
  )

  return (
    <div className="space-y-6">
      <title>{`${subject.name} · Quiz Study`}</title>
      <Link to="/" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
        ← Tất cả môn học
      </Link>

      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{subject.name}</h1>
        <p className="mt-2 text-muted">
          {subject.chapters.length} bài · {subject.questionCount} câu hỏi
        </p>
        {subject.description && <p className="mt-3">{subject.description}</p>}
      </div>

      {starter.error && <ErrorState title="Không bắt đầu được bài làm" message={starter.error} />}

      <ProgressCard subject={subject} progress={progress} starter={starter} />

      {subject.referenceCount > 0 && (
        <Card title="Tra cứu & thẻ ghi nhớ">
          <p className="text-muted">
            {subject.referenceCount} mục tra cứu (lệnh, thuật ngữ) · tìm nhanh, học thuộc bằng thẻ lật · đã nhớ{' '}
            {progress.remembered.length}/{subject.referenceCount}
          </p>
          <ButtonLink className="mt-4" variant="secondary" to={`/subjects/${subject.slug}/reference`}>
            Mở bảng tra cứu
          </ButtonLink>
        </Card>
      )}

      {exam && exam.questionCount > 0 && <ExamCard exam={exam} starter={starter} />}

      <section aria-labelledby={chaptersHeadingId}>
        <h2 id={chaptersHeadingId} className="text-lg font-semibold">
          Các bài
        </h2>
        <p className="mt-1 text-sm text-muted">
          Lý thuyết: đọc tóm tắt bài. Học: xem câu hỏi kèm đáp án đúng. Luyện tập: trả lời câu nào biết ngay câu đó
          đúng hay sai.
        </p>
        {subject.chapters.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="Môn này chưa có bài nào" />
          </div>
        ) : (
          <ol className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {subject.chapters.map((chapter) => {
              const practice = practiceByChapter.get(chapter.id)
              const practiceLabel = starter.pendingQuizId === practice?.id ? 'Đang tạo…' : 'Luyện tập'
              const done = chapterProgress(progress, chapter.id)
              const theoryRead = progress.theoryRead.includes(chapter.id)
              const wrongIds = done.wrong > 0 ? wrongQuestionIds(progress, chapter.id) : []
              return (
                <li key={chapter.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4">
                  <div className="min-w-0 flex-1 basis-64">
                    {chapter.code && <p className="text-sm font-semibold text-primary">{chapter.code}</p>}
                    <p>{chapter.title}</p>
                    <ChapterProgressLine chapter={chapter} done={done} theoryRead={theoryRead} />
                    {wrongIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void starter.startReview(subject.slug, wrongIds)}
                        disabled={starter.pendingQuizId !== null}
                        className="mt-1 inline-flex min-h-9 items-center text-sm font-medium text-danger hover:underline disabled:opacity-60"
                      >
                        Ôn {wrongIds.length} câu sai của bài này
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {chapter.hasTheory && (
                      <ButtonLink
                        variant="secondary"
                        to={`/subjects/${subject.slug}/chapters/${chapter.id}/theory`}
                        aria-label={`Lý thuyết ${chapter.title}`}
                      >
                        {theoryRead ? '✓ Lý thuyết' : 'Lý thuyết'}
                      </ButtonLink>
                    )}
                    {chapter.questionCount > 0 && (
                      <ButtonLink
                        variant="secondary"
                        to={`/subjects/${subject.slug}/chapters/${chapter.id}/study`}
                        aria-label={`Học ${chapter.title}`}
                      >
                        Học
                      </ButtonLink>
                    )}
                    {practice && practice.questionCount > 0 && (
                      <Button
                        variant="secondary"
                        // Nhiều nút cùng chữ "Luyện tập": thêm tên bài để trình đọc màn hình phân biệt.
                        // Tên bắt đầu bằng đúng chữ đang hiện, để người dùng giọng nói gọi được nút.
                        aria-label={`${practiceLabel} ${chapter.title}`}
                        onClick={() => void starter.start(practice.id)}
                        disabled={starter.pendingQuizId !== null}
                      >
                        {practiceLabel}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </div>
  )
}

/** Tiến độ cả môn trên trình duyệt này (D-060) và nút ôn lại các câu đã làm sai. */
function ProgressCard({ subject, progress, starter }: { subject: SubjectDetail; progress: SubjectProgress; starter: StartAttemptControls }) {
  const totals = subject.chapters.reduce(
    (sum, chapter) => {
      const done = chapterProgress(progress, chapter.id)
      return { answered: sum.answered + done.answered, correct: sum.correct + done.correct }
    },
    { answered: 0, correct: 0 },
  )
  const wrong = countWrong(progress)
  const wrongIds = wrongQuestionIds(progress)
  if (totals.answered === 0 && progress.theoryRead.length === 0) {
    return (
      <Card title="Tiến độ của bạn">
        <p className="text-muted">
          Chưa làm câu nào. Bắt đầu từ phần Lý thuyết hoặc Luyện tập của bài 1; tiến độ và câu làm sai được lưu trên trình
          duyệt này.
        </p>
      </Card>
    )
  }
  return (
    <Card title="Tiến độ của bạn">
      <ProgressBar value={totals.correct} max={subject.questionCount} label="Câu đã làm đúng của cả môn" />
      <p className="mt-2 text-sm text-muted">
        Đã làm {totals.answered}/{subject.questionCount} câu · đúng {totals.correct} · đang sai {wrong} · đã đọc lý thuyết{' '}
        {progress.theoryRead.length}/{subject.chapters.filter((chapter) => chapter.hasTheory).length} bài
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => void starter.startReview(subject.slug, wrongIds)} disabled={wrongIds.length === 0 || starter.pendingQuizId !== null}>
          {starter.pendingQuizId === REVIEW_PENDING
            ? 'Đang tạo…'
            : wrongIds.length === 0
              ? 'Không có câu sai để ôn'
              : `Ôn lại ${wrongIds.length} câu làm sai`}
        </Button>
        <span className="text-sm text-muted">Làm đúng lại thì câu đó ra khỏi danh sách câu sai.</span>
      </div>
    </Card>
  )
}

function ChapterProgressLine({ chapter, done, theoryRead }: { chapter: ChapterSummary; done: ChapterProgress; theoryRead: boolean }) {
  if (done.answered === 0) {
    return (
      <p className="text-sm text-muted">
        {chapter.questionCount} câu{chapter.hasTheory && (theoryRead ? ' · đã đọc lý thuyết' : '')}
      </p>
    )
  }
  return (
    <div className="mt-1 max-w-sm space-y-1">
      <ProgressBar value={done.correct} max={chapter.questionCount} label={`Tiến độ ${chapter.title}`} />
      <p className="text-sm text-muted">
        Đã làm {done.answered}/{chapter.questionCount} · đúng {done.correct}
        {done.wrong > 0 && ` · sai ${done.wrong}`}
      </p>
    </div>
  )
}

function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${percent}%`}
      className="h-2 overflow-hidden rounded-full bg-canvas ring-1 ring-line"
    >
      <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
    </div>
  )
}

function ExamCard({ exam, starter }: { exam: QuizSummary; starter: StartAttemptControls }) {
  return (
    <Card title="Thi thử cả môn">
      <p className="text-muted">
        {exam.questionCount} câu ngẫu nhiên
        {exam.timeLimitMinutes !== null && ` · ${exam.timeLimitMinutes} phút`} · chấm điểm thang 10 sau khi nộp bài
      </p>
      {exam.sections.length > 0 && (
        <ol aria-label="Cấu trúc đề" className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
          {exam.sections.map((section, index) => (
            <li key={index} className="flex items-baseline justify-between gap-3 px-3 py-2">
              <span>
                <span className="text-muted">{index + 1}.</span> {section.title}
              </span>
              <span className="shrink-0 text-muted tabular-nums">{section.questionCount} câu</span>
            </li>
          ))}
        </ol>
      )}
      <Button className="mt-4" onClick={() => void starter.start(exam.id)} disabled={starter.pendingQuizId !== null}>
        {starter.pendingQuizId === exam.id ? 'Đang tạo bài thi…' : 'Bắt đầu thi thử'}
      </Button>
    </Card>
  )
}
