import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import AsyncContent from '../components/AsyncContent'
import Button from '../components/Button'
import ButtonLink from '../components/ButtonLink'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import ProgressBar from '../components/ProgressBar'
import { useAsync } from '../hooks/useAsync'
import { DAILY_PENDING, REVIEW_PENDING, useStartAttempt, type StartAttemptControls } from '../hooks/useStartAttempt'
import { dailyAttemptOf, setLastSubject, useDaily } from '../services/dailyStore'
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

/** Bài coi là xong khi lần làm gần nhất đúng từ chừng này phần câu của bài. */
const DONE_RATIO = 0.8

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
      {(data) => <StudyPlan {...data} />}
    </AsyncContent>
  )
}

/**
 * Lộ trình học của môn (D-062): tiến độ, các bài theo dòng thời gian (bài đang học mở sẵn), cột bên là các việc
 * nên làm hôm nay: câu hỏi của ngày, ôn câu sai, thi thử, tra cứu.
 */
function StudyPlan({ subject, quizzes }: SubjectWithQuizzes) {
  const starter = useStartAttempt()
  const progress = useSubjectProgress(subject.slug)
  useEffect(() => setLastSubject(subject.slug), [subject.slug])

  const exam = quizzes.find((quiz) => quiz.mode === 'EXAM' && quiz.chapterId === null)
  const practiceByChapter = new Map(
    quizzes.filter((quiz) => quiz.mode === 'PRACTICE' && quiz.chapterId !== null).map((quiz) => [quiz.chapterId, quiz]),
  )
  const withTheory = subject.chapters.filter((chapter) => chapter.hasTheory).length
  const correct = subject.chapters.reduce((sum, chapter) => sum + chapterProgress(progress, chapter.id).correct, 0)
  const answered = subject.chapters.reduce((sum, chapter) => sum + chapterProgress(progress, chapter.id).answered, 0)
  const current = subject.chapters.find((chapter) => !isDone(chapter, chapterProgress(progress, chapter.id)))

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8">
      <title>{`${subject.name} · Quiz Study`}</title>
      <div className="min-w-0 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-md bg-primary-soft px-2.5 py-1 text-sm font-medium text-primary">Môn học</span>
          <Link to="/" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
            Đổi môn →
          </Link>
        </div>

        <header>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{subject.name}</h1>
          <p className="mt-2 text-muted">
            {subject.chapters.length} bài · {subject.questionCount} câu hỏi
          </p>
          {subject.description && <p className="mt-3 max-w-3xl">{subject.description}</p>}
        </header>

        <dl className="grid gap-3 sm:max-w-xl">
          {withTheory > 0 && (
            <ProgressRow label="Lý thuyết đã đọc" value={progress.theoryRead.length} max={withTheory} />
          )}
          <ProgressRow label="Câu đã làm" value={answered} max={subject.questionCount} />
          <ProgressRow label="Câu làm đúng" value={correct} max={subject.questionCount} tone="success" />
        </dl>

        {starter.error && <ErrorState title="Không bắt đầu được bài làm" message={starter.error} />}

        <section aria-labelledby="lo-trinh" className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
          <h2 id="lo-trinh" className="text-lg font-bold">
            Lộ trình học
          </h2>
          <p className="mt-1 text-sm text-muted">
            Mỗi bài: đọc Lý thuyết → xem câu hỏi kèm đáp án (Học) → Luyện tập. Bài có ✓ khi làm đúng từ{' '}
            {Math.round(DONE_RATIO * 100)}% số câu.
          </p>
          {subject.chapters.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="Môn này chưa có bài nào" />
            </div>
          ) : (
            <ol className="mt-5">
              {subject.chapters.map((chapter, index) => (
                <ChapterStep
                  key={chapter.id}
                  subjectSlug={subject.slug}
                  chapter={chapter}
                  progress={progress}
                  practice={practiceByChapter.get(chapter.id)}
                  starter={starter}
                  isCurrent={chapter.id === current?.id}
                  isLast={index === subject.chapters.length - 1}
                />
              ))}
            </ol>
          )}
        </section>
      </div>

      <aside aria-label="Việc nên làm" className="mt-8 space-y-5 lg:sticky lg:top-6 lg:mt-0">
        <DailyCard subject={subject} starter={starter} />
        <ReviewCard subject={subject} progress={progress} starter={starter} />
        {exam && exam.questionCount > 0 && <ExamCard exam={exam} starter={starter} />}
        {subject.referenceCount > 0 && (
          <SideCard title="Tra cứu & thẻ ghi nhớ">
            <p>
              {subject.referenceCount} mục (lệnh, thuật ngữ) · đã nhớ {progress.remembered.length}/{subject.referenceCount}
            </p>
            <ButtonLink className="mt-4 w-full" variant="secondary" to={`/subjects/${subject.slug}/reference`}>
              Mở bảng tra cứu
            </ButtonLink>
          </SideCard>
        )}
      </aside>
    </div>
  )
}

function isDone(chapter: ChapterSummary, done: ChapterProgress): boolean {
  return chapter.questionCount > 0 && done.correct >= chapter.questionCount * DONE_RATIO
}

function ProgressRow({ label, value, max, tone }: { label: string; value: number; max: number; tone?: 'success' }) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="grid grid-cols-[9rem_auto_1fr] items-center gap-3 text-sm sm:grid-cols-[10rem_auto_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">
        <span className="rounded-md bg-primary-soft px-1.5 py-0.5 text-primary">
          {value} / {max}
        </span>{' '}
        {percent}%
      </dd>
      <dd>
        <ProgressBar value={value} max={max} label={label} tone={tone} />
      </dd>
    </div>
  )
}

interface ChapterStepProps {
  subjectSlug: string
  chapter: ChapterSummary
  progress: SubjectProgress
  practice: QuizSummary | undefined
  starter: StartAttemptControls
  isCurrent: boolean
  isLast: boolean
}

function ChapterStep({ subjectSlug, chapter, progress, practice, starter, isCurrent, isLast }: ChapterStepProps) {
  const panelId = useId()
  const [open, setOpen] = useState(isCurrent)
  const done = chapterProgress(progress, chapter.id)
  const finished = isDone(chapter, done)
  const theoryRead = progress.theoryRead.includes(chapter.id)
  const percent = chapter.questionCount > 0 ? Math.round((done.correct / chapter.questionCount) * 100) : 0
  const wrongIds = done.wrong > 0 ? wrongQuestionIds(progress, chapter.id) : []
  const practiceLabel = starter.pendingQuizId === practice?.id ? 'Đang tạo…' : 'Luyện tập'
  const theoryLink = `/subjects/${subjectSlug}/chapters/${chapter.id}/theory`
  const canPractice = practice !== undefined && practice.questionCount > 0
  const status = finished ? 'Đã hoàn thành' : isCurrent ? 'Đang học' : 'Chưa xong'

  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      {/* Đường nối các bước. */}
      {!isLast && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[0.95rem] w-0.5 bg-line" />}
      <span className="relative z-10 mt-2.5 flex size-8 items-center justify-center">
        <StepMarker finished={finished} current={isCurrent} />
      </span>
      <div className="min-w-0 pb-5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-2 text-left hover:bg-canvas"
        >
          <span className="min-w-0">
            {chapter.code && <span className="block text-sm font-semibold text-primary">{chapter.code}</span>}
            <span className={`block ${isCurrent ? 'font-bold' : 'font-medium'}`}>{chapter.title}</span>
            <span className="sr-only">, {status}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2 text-sm text-muted tabular-nums">
            {percent}%
            <Ring percent={percent} />
            <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
              ▾
            </span>
          </span>
        </button>

        <div id={panelId} hidden={!open} className="space-y-3 px-2 pt-2">
          <p className="text-sm text-muted">
            {done.answered === 0 ? (
              <>{chapter.questionCount} câu</>
            ) : (
              <>
                Đã làm {done.answered}/{chapter.questionCount} · đúng {done.correct}
                {done.wrong > 0 && ` · sai ${done.wrong}`}
              </>
            )}
            {chapter.hasTheory && (theoryRead ? ' · đã đọc lý thuyết' : ' · chưa đọc lý thuyết')}
          </p>
          <div className="flex flex-wrap gap-2">
            {chapter.hasTheory && (
              <ButtonLink
                variant={!theoryRead ? 'primary' : 'secondary'}
                to={theoryLink}
                aria-label={`Lý thuyết ${chapter.title}`}
              >
                {theoryRead ? '✓ Lý thuyết' : 'Lý thuyết →'}
              </ButtonLink>
            )}
            {chapter.questionCount > 0 && (
              <ButtonLink
                variant="secondary"
                to={`/subjects/${subjectSlug}/chapters/${chapter.id}/study`}
                aria-label={`Học ${chapter.title}`}
              >
                Học
              </ButtonLink>
            )}
            {canPractice && (
              <Button
                variant={chapter.hasTheory && !theoryRead ? 'secondary' : 'primary'}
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
          {done.answered > 0 && (
            <ProgressBar value={done.correct} max={chapter.questionCount} label={`Tiến độ ${chapter.title}`} tone="success" className="max-w-sm" />
          )}
          {wrongIds.length > 0 && (
            <button
              type="button"
              onClick={() => void starter.startReview(subjectSlug, wrongIds)}
              disabled={starter.pendingQuizId !== null}
              className="inline-flex min-h-9 items-center text-sm font-medium text-danger hover:underline disabled:opacity-60"
            >
              Ôn {wrongIds.length} câu sai của bài này
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

function StepMarker({ finished, current }: { finished: boolean; current: boolean }) {
  if (finished) {
    return (
      <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary">
        ✓
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      className={`size-7 rounded-full border-2 bg-surface ${current ? 'border-primary ring-4 ring-primary-soft' : 'border-line-strong'}`}
    />
  )
}

/** Vòng tròn phần trăm nhỏ cạnh tên bài. Trang trí (phần trăm đã có bằng chữ). */
function Ring({ percent }: { percent: number }) {
  const radius = 9
  const length = 2 * Math.PI * radius
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 -rotate-90">
      <circle cx="12" cy="12" r={radius} fill="none" strokeWidth="3" className="stroke-line" />
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - percent / 100)}
        className="stroke-primary"
      />
    </svg>
  )
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      <div className="mt-2 text-sm text-muted">{children}</div>
    </section>
  )
}

/** Câu hỏi của ngày (D-061): một câu cố định theo ngày; làm rồi thì mở lại lượt đã làm. */
function DailyCard({ subject, starter }: { subject: SubjectDetail; starter: StartAttemptControls }) {
  const daily = useDaily()
  const attemptId = dailyAttemptOf(daily, subject.slug)
  if (subject.questionCount === 0) return null
  return (
    <SideCard title="Câu hỏi của ngày">
      <p>Mỗi ngày một câu ngẫu nhiên của môn, để giữ chuỗi ngày học.</p>
      {attemptId === null ? (
        <Button className="mt-4 w-full" onClick={() => void starter.startDaily(subject.slug)} disabled={starter.pendingQuizId !== null}>
          {starter.pendingQuizId === DAILY_PENDING ? 'Đang tạo…' : 'Làm câu hôm nay'}
        </Button>
      ) : (
        <ButtonLink className="mt-4 w-full" variant="secondary" to={`/attempts/${encodeURIComponent(attemptId)}`}>
          ✓ Xem lại câu hôm nay
        </ButtonLink>
      )}
    </SideCard>
  )
}

/** Ôn lại các câu đang sai của cả môn (D-060). */
function ReviewCard({ subject, progress, starter }: { subject: SubjectDetail; progress: SubjectProgress; starter: StartAttemptControls }) {
  const wrong = countWrong(progress)
  const wrongIds = wrongQuestionIds(progress)
  return (
    <SideCard title="Ôn lại câu làm sai">
      <p>
        {wrong === 0
          ? 'Chưa có câu nào đang sai. Câu làm sai khi luyện tập hoặc thi thử sẽ nằm ở đây.'
          : `${wrong} câu đang sai. Làm đúng lại thì câu ra khỏi danh sách.`}
      </p>
      <Button
        className="mt-4 w-full"
        variant="secondary"
        onClick={() => void starter.startReview(subject.slug, wrongIds)}
        disabled={wrongIds.length === 0 || starter.pendingQuizId !== null}
      >
        {starter.pendingQuizId === REVIEW_PENDING
          ? 'Đang tạo…'
          : wrongIds.length === 0
            ? 'Không có câu sai để ôn'
            : `Ôn lại ${wrongIds.length} câu làm sai`}
      </Button>
    </SideCard>
  )
}

function ExamCard({ exam, starter }: { exam: QuizSummary; starter: StartAttemptControls }) {
  return (
    <SideCard title="Thi thử cả môn">
      <p>
        {exam.questionCount} câu ngẫu nhiên
        {exam.timeLimitMinutes !== null && ` · ${exam.timeLimitMinutes} phút`} · chấm điểm thang 10 sau khi nộp bài
      </p>
      {exam.sections.length > 0 && (
        <ol aria-label="Cấu trúc đề" className="mt-3 divide-y divide-line rounded-lg border border-line text-ink">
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
      <Button className="mt-4 w-full" onClick={() => void starter.start(exam.id)} disabled={starter.pendingQuizId !== null}>
        {starter.pendingQuizId === exam.id ? 'Đang tạo bài thi…' : 'Bắt đầu thi thử'}
      </Button>
    </SideCard>
  )
}
