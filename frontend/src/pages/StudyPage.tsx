import { type Ref, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useParams } from 'react-router'
import AnswerContent from '../components/AnswerContent'
import AsyncContent from '../components/AsyncContent'
import AuthoredBadge from '../components/AuthoredBadge'
import Breadcrumbs from '../components/Breadcrumbs'
import CodeBlock from '../components/CodeBlock'
import EmptyState from '../components/EmptyState'
import ImageZoom from '../components/ImageZoom'
import QuestionDrawer, { DRAWER_PUSH } from '../components/QuestionDrawer'
import QuestionNavigator from '../components/QuestionNavigator'
import { scrollBehavior } from '../components/scrollBehavior'
import { useActiveIndex } from '../hooks/useActiveIndex'
import { useAsync } from '../hooks/useAsync'
import { setLastSubject } from '../services/dailyStore'
import { getStudyChapter } from '../services/studyService'
import type { StudyAnswer, StudyChapter, StudyQuestion } from '../types/study'
import NotFoundPage from './NotFoundPage'

/**
 * Chế độ "Học" (D-044): đọc lần lượt mọi câu của một bài, đáp án đúng tô sẵn màu xanh; không chọn, không chấm.
 * Hiện cả bài trên một trang để cuộn đọc liền mạch (trên điện thoại cũng vậy).
 */
export default function StudyPage() {
  const { slug = '', chapterId = '' } = useParams()
  const load = useCallback((signal: AbortSignal) => getStudyChapter(slug, chapterId, signal), [slug, chapterId])
  const { state, reload } = useAsync(load)

  if (state.kind === 'error' && state.status === 404) {
    return <NotFoundPage title="Không tìm thấy bài học" message={state.message} />
  }

  return (
    <AsyncContent state={state} onRetry={reload} loadingMessage="Đang tải bài học…" errorTitle="Không tải được bài học">
      {(chapter) => <StudyContent chapter={chapter} />}
    </AsyncContent>
  )
}

function StudyContent({ chapter }: { chapter: StudyChapter }) {
  const total = chapter.questions.length
  const authoredCount = chapter.questions.filter((question) => question.authored).length
  const cardRefs = useRef<(HTMLElement | null)[]>([])
  const { activeIndex, setActiveIndex } = useActiveIndex(cardRefs, total)
  const [drawerOpen, setDrawerOpen] = useState(false)
  useEffect(() => setLastSubject(chapter.subjectSlug), [chapter.subjectSlug])

  // Chọn câu ở lưới (D-051) hoặc ngăn kéo (D-052): đóng ngăn kéo, cuộn tới câu đó và chuyển focus vào câu,
  // để người dùng bàn phím đọc tiếp từ đó.
  const goTo = (index: number) => {
    const card = cardRefs.current[index]
    if (!card) return
    setDrawerOpen(false)
    setActiveIndex(index)
    card.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
    card.focus({ preventScroll: true })
  }

  return (
    <div className="space-y-6">
      <title>{`Học: ${chapter.chapterTitle} · Quiz Study`}</title>
      <Breadcrumbs
        items={[
          { label: chapter.subjectName, to: `/subjects/${chapter.subjectSlug}` },
          { label: chapter.chapterCode ?? chapter.chapterTitle, to: `/subjects/${chapter.subjectSlug}` },
          { label: 'Học' },
        ]}
      />

      <header>
        <span className="rounded-md bg-primary-soft px-2.5 py-1 text-sm font-medium text-primary">
          Học{chapter.chapterCode && ` · ${chapter.chapterCode}`}
        </span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{chapter.chapterTitle}</h1>
        <p className="mt-1 text-muted">{total} câu · đáp án đúng được tô xanh</p>
        {/* Chú thích nhãn trên các câu (D-053): người học biết câu nào không có trong tài liệu gốc. */}
        {authoredCount > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <AuthoredBadge />
            <span>{authoredCount} câu soạn thêm để ôn tập, không có trong tài liệu gốc.</span>
          </p>
        )}
      </header>

      {total === 0 ? (
        <EmptyState title="Bài này chưa có câu hỏi nào" />
      ) : (
        // Màn hình lớn: lưới số câu ở cột phải, dính theo khi cuộn. Điện thoại: danh sách câu dạng ngăn kéo (D-052),
        // mở ra thì đẩy khối câu hỏi sang trái.
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start lg:gap-8">
          <aside
            aria-label="Các câu hỏi"
            className="hidden lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:block lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:p-1"
          >
            <QuestionNavigator questions={chapter.questions} currentIndex={activeIndex} onSelect={goTo} showState={false} />
          </aside>

          <ol
            className={`space-y-4 transition-transform duration-300 ease-out motion-reduce:transition-none lg:col-start-1 lg:row-start-1 lg:translate-x-0 ${
              drawerOpen ? DRAWER_PUSH : ''
            }`}
          >
            {chapter.questions.map((question, index) => (
              <li key={question.questionId}>
                <StudyQuestionCard
                  ref={(element) => {
                    cardRefs.current[index] = element
                  }}
                  question={question}
                  total={total}
                />
              </li>
            ))}
          </ol>

          <QuestionDrawer
            questions={chapter.questions}
            activeIndex={activeIndex}
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            onSelect={goTo}
          />
        </div>
      )}
    </div>
  )
}

interface StudyQuestionCardProps {
  question: StudyQuestion
  total: number
  ref: Ref<HTMLElement>
}

function StudyQuestionCard({ question, total, ref }: StudyQuestionCardProps) {
  const headingId = useId()
  return (
    // tabIndex={-1}: nhận focus khi được chọn từ lưới số câu. scroll-mt: chừa khoảng trống phía trên khi cuộn tới.
    <article
      ref={ref}
      aria-labelledby={headingId}
      tabIndex={-1}
      className="scroll-mt-4 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-8"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-primary">
          Câu {question.order}/{total}
        </h2>
        {question.authored && <AuthoredBadge />}
        {question.type === 'MULTIPLE_CHOICE' && <TypeLabel>Chọn nhiều đáp án</TypeLabel>}
        {question.type === 'TEXT_INPUT' && <TypeLabel>Gõ câu trả lời</TypeLabel>}
      </div>
      <p className="text-base whitespace-pre-line sm:text-lg">{question.content}</p>
      {question.codeSnippet && <CodeBlock code={question.codeSnippet} />}
      {question.type === 'TEXT_INPUT' ? (
        // Câu gõ câu trả lời: "phương án" là các cách viết được chấp nhận (D-059).
        <div className="rounded-lg border border-success bg-success-soft p-3">
          <p className="text-sm font-medium text-success">
            {question.answers.length === 1 ? 'Đáp án' : 'Đáp án (một trong các cách viết)'}
          </p>
          <ul className="mt-1 space-y-1">
            {question.answers.map((answer) => (
              <li key={answer.id}>
                <code className="font-mono text-sm break-all">{answer.content}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className={hasImageAnswers(question.answers) ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'} aria-label="Các phương án">
          {question.answers.map((answer, index) => (
            <StudyAnswerRow key={answer.id} answer={answer} letter={String.fromCharCode(65 + index)} />
          ))}
        </ul>
      )}
      {question.hint && (
        <p className="rounded-lg border border-warning bg-warning-soft p-3 text-sm whitespace-pre-line">
          <span className="font-semibold text-warning">
            <span aria-hidden="true">💡</span> Mẹo nhớ:
          </span>{' '}
          {question.hint}
        </p>
      )}
      {question.explanation && (
        <p className="rounded-lg border border-line bg-canvas p-3 text-sm whitespace-pre-line">{question.explanation}</p>
      )}
    </article>
  )
}

function TypeLabel({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-primary bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
      {children}
    </span>
  )
}

function StudyAnswerRow({ answer, letter }: { answer: StudyAnswer; letter: string }) {
  // Trên màn hình chỉ tô xanh đáp án đúng; chữ ẩn cho trình đọc màn hình (người không nhìn thấy màu).
  const tone = answer.correct ? 'border-success bg-success-soft' : 'border-line bg-surface'
  if (answer.imageUrl !== null) {
    return (
      <li className={`relative flex flex-col gap-2 rounded-lg border p-3 ${tone}`}>
        <span className="flex min-h-11 items-center font-semibold">{letter}.</span>
        <img src={answer.imageUrl} alt={answer.content} loading="lazy" className="h-auto w-full rounded-md border border-line dark:brightness-90" />
        {answer.correct && <span className="sr-only"> (đáp án đúng)</span>}
        <ImageZoom src={answer.imageUrl} alt={answer.content} label={`phương án ${letter}`} className="absolute top-3 right-3" />
      </li>
    )
  }
  return (
    <li className={`flex min-h-11 items-start gap-3 rounded-lg border px-4 py-3 ${tone}`}>
      <span className="shrink-0 font-semibold">{letter}.</span>
      <AnswerContent content={answer.content} blanks={answer.blanks} />
      {answer.correct && <span className="sr-only"> (đáp án đúng)</span>}
    </li>
  )
}

function hasImageAnswers(answers: StudyAnswer[]): boolean {
  return answers.some((answer) => answer.imageUrl !== null)
}
