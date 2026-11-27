import { useCallback, useEffect, useId, type ReactNode } from 'react'
import { useParams } from 'react-router'
import AsyncContent from '../components/AsyncContent'
import Breadcrumbs from '../components/Breadcrumbs'
import Button from '../components/Button'
import ButtonLink from '../components/ButtonLink'
import CodeBlock from '../components/CodeBlock'
import ErrorState from '../components/ErrorState'
import ProgressBar from '../components/ProgressBar'
import RichText from '../components/RichText'
import { FlowDiagram, LayersDiagram, TilesDiagram } from '../components/TheoryVisuals'
import { useAsync } from '../hooks/useAsync'
import { useStartAttempt } from '../hooks/useStartAttempt'
import { setLastSubject } from '../services/dailyStore'
import { getChapterTheory } from '../services/learningService'
import { chapterProgress, setTheoryRead, useSubjectProgress } from '../services/progressStore'
import { getQuizzes } from '../services/quizService'
import { getSubject } from '../services/subjectService'
import type { ChapterTheory, TheoryBlock } from '../types/learning'
import type { QuizSummary } from '../types/quiz'
import type { SubjectDetail } from '../types/subject'
import NotFoundPage from './NotFoundPage'

interface TheoryData {
  theory: ChapterTheory
  subject: SubjectDetail
  quizzes: QuizSummary[]
}

/** Số chữ đọc được mỗi phút (tiếng Việt, đọc để học), để ước lượng thời gian đọc. */
const WORDS_PER_MINUTE = 180

/**
 * Lý thuyết của một bài (D-059), như trang bài học của W3Schools: đọc phần tóm tắt, rồi sang "Học" (xem câu hỏi
 * kèm đáp án) và "Luyện tập". Cuối trang đánh dấu đã đọc xong (lưu trên trình duyệt này, D-060).
 */
export default function TheoryPage() {
  const { slug = '', chapterId = '' } = useParams()
  const load = useCallback(
    async (signal: AbortSignal): Promise<TheoryData> => {
      const [theory, subject, quizzes] = await Promise.all([
        getChapterTheory(slug, chapterId, signal),
        getSubject(slug, signal),
        getQuizzes(slug, signal),
      ])
      return { theory, subject, quizzes }
    },
    [slug, chapterId],
  )
  const { state, reload } = useAsync(load)

  if (state.kind === 'error' && state.status === 404) {
    return <NotFoundPage title="Không tìm thấy lý thuyết của bài này" message={state.message} />
  }

  return (
    <AsyncContent state={state} onRetry={reload} loadingMessage="Đang tải bài học…" errorTitle="Không tải được bài học">
      {(data) => <TheoryContent key={data.theory.chapterId} {...data} />}
    </AsyncContent>
  )
}

function TheoryContent({ theory, subject, quizzes }: TheoryData) {
  const tocId = useId()
  const starter = useStartAttempt()
  const progress = useSubjectProgress(subject.slug)
  const read = progress.theoryRead.includes(theory.chapterId)
  const done = chapterProgress(progress, theory.chapterId)
  const practice = quizzes.find((quiz) => quiz.mode === 'PRACTICE' && quiz.chapterId === theory.chapterId)
  const headings = theory.blocks.flatMap((block, index) => (block.type === 'heading' ? [{ index, text: block.text }] : []))
  const minutes = Math.max(1, Math.round(countWords(theory.blocks) / WORDS_PER_MINUTE))

  const withTheory = subject.chapters.filter((chapter) => chapter.hasTheory)
  const position = withTheory.findIndex((chapter) => chapter.id === theory.chapterId)
  const previous = position > 0 ? withTheory[position - 1] : null
  const next = position !== -1 && position < withTheory.length - 1 ? withTheory[position + 1] : null

  useEffect(() => setLastSubject(subject.slug), [subject.slug])
  const subjectLink = `/subjects/${subject.slug}`

  return (
    <div className="space-y-6">
      <title>{`Lý thuyết: ${theory.chapterTitle} · Quiz Study`}</title>
      <Breadcrumbs
        items={[
          { label: subject.name, to: subjectLink },
          { label: theory.chapterCode ?? theory.chapterTitle, to: subjectLink },
          { label: 'Lý thuyết' },
        ]}
      />

      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{theory.chapterTitle}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
              <span>Khoảng {minutes} phút đọc</span>
              <span aria-hidden="true">·</span>
              <span>{theory.questionCount} câu hỏi để luyện</span>
              {read && (
                <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">
                  ✓ Đã đọc xong
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {theory.questionCount > 0 && (
              <ButtonLink variant="secondary" to={`${subjectLink}/chapters/${theory.chapterId}/study`}>
                Học câu hỏi
              </ButtonLink>
            )}
            {practice && practice.questionCount > 0 && (
              <Button variant="dark" onClick={() => void starter.start(practice.id)} disabled={starter.pendingQuizId !== null}>
                {starter.pendingQuizId === practice.id ? 'Đang tạo…' : 'Luyện tập'}
              </Button>
            )}
          </div>
        </div>
        <ProgressBar value={done.correct} max={theory.questionCount} label="Câu làm đúng của bài" />
      </header>

      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        {headings.length > 1 && (
          <nav aria-labelledby={tocId} className="mb-6 lg:sticky lg:top-6 lg:mb-0">
            <h2 id={tocId} className="flex items-center gap-2 font-semibold">
              Trong bài này
            </h2>
            <ol className="mt-2 border-l-2 border-line text-sm">
              {headings.map((heading) => (
                <li key={heading.index}>
                  <a
                    href={`#muc-${heading.index}`}
                    className="-ml-0.5 block border-l-2 border-transparent py-1.5 pl-3 text-muted hover:border-primary hover:text-primary"
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <article className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-5 leading-relaxed shadow-sm sm:p-8 lg:col-start-2">
          {theory.blocks.map((block, index) => (
            <TheoryBlockView key={index} block={block} anchor={`muc-${index}`} />
          ))}
        </article>
      </div>

      <section aria-label="Sau khi đọc" className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{read ? 'Bạn đã đọc xong phần lý thuyết này.' : 'Đọc xong rồi? Kiểm tra lại bằng câu hỏi.'}</p>
            <p className="text-sm text-muted">
              Đã làm {done.answered}/{theory.questionCount} câu của bài · đúng {done.correct}
            </p>
          </div>
          <Button
            variant={read ? 'secondary' : 'primary'}
            aria-pressed={read}
            onClick={() => setTheoryRead(subject.slug, theory.chapterId, !read)}
          >
            {read ? '✓ Đã đọc xong' : 'Đánh dấu đã đọc xong'}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {theory.questionCount > 0 && (
            <ButtonLink variant="secondary" to={`/subjects/${subject.slug}/chapters/${theory.chapterId}/study`}>
              Học câu hỏi kèm đáp án
            </ButtonLink>
          )}
          {practice && practice.questionCount > 0 && (
            <Button onClick={() => void starter.start(practice.id)} disabled={starter.pendingQuizId !== null}>
              {starter.pendingQuizId === practice.id ? 'Đang tạo…' : 'Luyện tập bài này'}
            </Button>
          )}
        </div>
        {starter.error && <ErrorState title="Không bắt đầu được bài làm" message={starter.error} />}
      </section>

      {(previous || next) && (
        <nav aria-label="Bài lý thuyết khác" className="flex flex-wrap justify-between gap-3">
          {previous ? (
            <ButtonLink variant="secondary" to={`/subjects/${subject.slug}/chapters/${previous.id}/theory`}>
              ← {previous.code ?? previous.title}
            </ButtonLink>
          ) : (
            <span />
          )}
          {next && (
            <ButtonLink variant="secondary" to={`/subjects/${subject.slug}/chapters/${next.id}/theory`}>
              {next.code ?? next.title} →
            </ButtonLink>
          )}
        </nav>
      )}
    </div>
  )
}

const NOTE_STYLE = {
  info: { box: 'border-primary bg-primary-soft', title: 'text-primary', label: 'Ghi nhớ' },
  tip: { box: 'border-success bg-success-soft', title: 'text-success', label: 'Mẹo' },
  warning: { box: 'border-warning bg-warning-soft', title: 'text-warning', label: 'Lưu ý' },
} as const

export function TheoryBlockView({ block, anchor }: { block: TheoryBlock; anchor: string }) {
  switch (block.type) {
    case 'heading':
      return (
        <h2 id={anchor} className="scroll-mt-6 pt-2 text-xl font-bold first:pt-0">
          {block.text}
        </h2>
      )
    case 'paragraph':
      return (
        <p className="whitespace-pre-line">
          <RichText text={block.text} />
        </p>
      )
    case 'list': {
      const items = block.items.map((item, index) => (
        <li key={index}>
          <RichText text={item} />
        </li>
      ))
      return block.ordered ? (
        <ol className="list-decimal space-y-1 pl-6">{items}</ol>
      ) : (
        <ul className="list-disc space-y-1 pl-6">{items}</ul>
      )
    }
    case 'table':
      return (
        <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Bảng">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-canvas">
              <tr>
                {block.headers.map((header, index) => (
                  <th key={index} scope="col" className="border-b border-line px-3 py-2 font-semibold">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-line last:border-b-0">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-2 align-top">
                      <RichText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'code':
      return (
        <figure className="space-y-1">
          <CodeBlock code={block.code} highlight={block.language === 'python'} label={block.caption ?? 'Ví dụ lệnh'} />
          {block.caption && <figcaption className="text-sm text-muted">{block.caption}</figcaption>}
        </figure>
      )
    case 'flow':
      return <FlowDiagram steps={block.steps} caption={block.caption} />
    case 'layers':
      return <LayersDiagram items={block.items} caption={block.caption} top={block.top} bottom={block.bottom} />
    case 'tiles':
      return <TilesDiagram items={block.items} caption={block.caption} />
    case 'note': {
      const style = NOTE_STYLE[block.tone ?? 'info']
      return (
        <Note className={style.box} titleClassName={style.title} title={block.title ?? style.label}>
          <RichText text={block.text} />
        </Note>
      )
    }
  }
}

function Note({ className, titleClassName, title, children }: { className: string; titleClassName: string; title: string; children: ReactNode }) {
  return (
    <aside aria-label={title} className={`rounded-lg border-l-4 p-3 ${className}`}>
      <p className={`text-sm font-semibold ${titleClassName}`}>{title}</p>
      <p className="mt-1 whitespace-pre-line">{children}</p>
    </aside>
  )
}

function countWords(blocks: TheoryBlock[]): number {
  const text = blocks
    .map((block) => {
      switch (block.type) {
        case 'list':
          return block.items.join(' ')
        case 'table':
          return [...block.headers, ...block.rows.flat()].join(' ')
        case 'code':
          return block.code
        case 'flow':
          return block.steps.map((step) => `${step.label} ${step.note ?? ''}`).join(' ')
        case 'layers':
          return block.items.map((item) => `${item.label} ${item.note ?? ''}`).join(' ')
        case 'tiles':
          return block.items.map((item) => `${item.title} ${item.text ?? ''}`).join(' ')
        default:
          return block.text
      }
    })
    .join(' ')
  return text.split(/\s+/).filter(Boolean).length
}
