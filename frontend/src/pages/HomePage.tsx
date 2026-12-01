import { useState } from 'react'
import { Link } from 'react-router'
import AsyncContent from '../components/AsyncContent'
import EmptyState from '../components/EmptyState'
import ProgressBar from '../components/ProgressBar'
import RecentAttemptList from '../components/RecentAttemptList'
import { useAsync } from '../hooks/useAsync'
import { useDaily } from '../services/dailyStore'
import { progressOf, subjectTotals, useAllProgress, type SubjectProgress } from '../services/progressStore'
import { clearRecentAttempts, getRecentAttempts } from '../services/recentAttempts'
import { getSubjects } from '../services/subjectService'
import type { SubjectSummary } from '../types/subject'

type Filter = 'all' | 'learning' | 'new'

const FILTER_LABEL: Record<Filter, string> = { all: 'Tất cả', learning: 'Đang học', new: 'Chưa bắt đầu' }

/** Trang chủ (D-062): danh mục môn kiểu nền tảng học trực tuyến, mỗi môn một thẻ có tiến độ. */
export default function HomePage() {
  const { state, reload } = useAsync(getSubjects)
  const [recentAttempts, setRecentAttempts] = useState(getRecentAttempts)

  const clearRecent = () => {
    clearRecentAttempts()
    setRecentAttempts([])
  }

  return (
    <div className="space-y-8">
      <title>Quiz Study</title>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Hôm nay bạn muốn học gì?</h1>
        <p className="mt-3 text-muted sm:text-lg">Chọn một môn để đọc lý thuyết, luyện tập và thi thử.</p>
      </div>

      <AsyncContent
        state={state}
        onRetry={reload}
        loadingMessage="Đang tải danh sách môn…"
        errorTitle="Không tải được danh sách môn"
      >
        {(subjects) =>
          subjects.length === 0 ? (
            <EmptyState title="Chưa có môn học nào" description="Môn học sẽ xuất hiện ở đây khi được thêm." />
          ) : (
            <Catalog subjects={subjects} />
          )
        }
      </AsyncContent>

      {recentAttempts.length > 0 && <RecentAttemptList attempts={recentAttempts} onClear={clearRecent} />}
    </div>
  )
}

function Catalog({ subjects }: { subjects: SubjectSummary[] }) {
  const [filter, setFilter] = useState<Filter>('all')
  const all = useAllProgress()
  const daily = useDaily()
  const isStarted = (slug: string) => {
    const progress = progressOf(all, slug)
    return subjectTotals(progress).answered > 0 || progress.theoryRead.length > 0
  }
  const counts: Record<Filter, number> = {
    all: subjects.length,
    learning: subjects.filter((subject) => isStarted(subject.slug)).length,
    new: subjects.filter((subject) => !isStarted(subject.slug)).length,
  }
  const shown = subjects.filter((subject) => filter === 'all' || (filter === 'learning') === isStarted(subject.slug))

  return (
    <div className="space-y-5">
      <div role="group" aria-label="Lọc môn học" className="flex flex-wrap gap-2">
        {(Object.keys(FILTER_LABEL) as Filter[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium ${
              filter === value
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-line-strong bg-surface text-ink hover:border-primary'
            }`}
          >
            {FILTER_LABEL[value]}
            <span className="rounded-md bg-canvas px-1.5 text-xs text-muted tabular-nums">{counts[value]}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState title={filter === 'learning' ? 'Bạn chưa bắt đầu môn nào' : 'Bạn đã bắt đầu mọi môn'} />
      ) : (
        <ul className="grid gap-5 md:grid-cols-2">
          {shown.map((subject) => (
            <li key={subject.slug}>
              <SubjectCard
                subject={subject}
                progress={progressOf(all, subject.slug)}
                started={isStarted(subject.slug)}
                current={daily.lastSubject === subject.slug}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface SubjectCardProps {
  subject: SubjectSummary
  progress: SubjectProgress
  started: boolean
  /** Môn mở gần nhất trên trình duyệt này. */
  current: boolean
}

function SubjectCard({ subject, progress, started, current }: SubjectCardProps) {
  const totals = subjectTotals(progress)
  return (
    <Link
      to={`/subjects/${encodeURIComponent(subject.slug)}`}
      className={`relative flex h-full flex-col rounded-2xl border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-6 ${
        current ? 'border-primary ring-1 ring-primary' : 'border-line hover:border-primary'
      }`}
    >
      {current && (
        <span className="absolute -top-3 right-5 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-on-primary">
          Đang học
        </span>
      )}
      <h2 className="text-xl font-bold">{subject.name}</h2>
      <p className="mt-1 text-sm text-muted">
        {[subject.code, `${subject.chapterCount} bài`, `${subject.questionCount} câu hỏi`].filter(Boolean).join(' · ')}
      </p>
      {subject.description && <p className="mt-3 line-clamp-3 text-muted">{subject.description}</p>}
      <div className="mt-auto pt-5">
        <p className="text-sm">
          <strong className="tabular-nums">
            {totals.answered} / {subject.questionCount}
          </strong>{' '}
          <span className="text-muted">câu đã làm · đúng {totals.correct}</span>
        </p>
        <ProgressBar value={totals.answered} max={subject.questionCount} label={`Tiến độ ${subject.name}`} className="mt-2" />
        <p className="mt-4 font-semibold text-primary">{started ? 'Tiếp tục học →' : 'Bắt đầu học →'}</p>
      </div>
    </Link>
  )
}
