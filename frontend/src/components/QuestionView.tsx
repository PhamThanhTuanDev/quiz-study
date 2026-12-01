import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type Ref } from 'react'
import { useFocusOnChange } from '../hooks/useFocusOnChange'
import { useHotkey } from '../hooks/useHotkey'
import { isAnswered } from '../services/progressStore'
import type { AnswerFeedback, AnswerOption, AnswerPayload, AttemptQuestion, QuizMode } from '../types/quiz'
import AnswerContent from './AnswerContent'
import AuthoredBadge from './AuthoredBadge'
import Button from './Button'
import CodeBlock from './CodeBlock'
import ImageZoom from './ImageZoom'
import HintBox from './HintBox'
import ShortcutHint from './ShortcutHint'

interface QuestionViewProps {
  question: AttemptQuestion
  total: number
  mode: QuizMode
  /** Lượt làm đã kết thúc (thi thử đã nộp / hết giờ): chỉ xem, không chọn được. */
  locked: boolean
  /** Luyện tập: đang chờ server kiểm tra câu này. */
  checking: boolean
  /** Gửi câu trả lời theo loại câu (một đáp án / chọn nhiều / gõ câu trả lời). */
  onAnswer: (payload: AnswerPayload) => void
  /** Để trang chuyển focus tới tiêu đề câu khi người dùng chuyển câu. */
  headingRef?: Ref<HTMLHeadingElement>
}

/** Thi thử: chữ đang gõ được lưu sau khi ngừng gõ chừng này (và ngay khi rời ô nhập / bấm Enter). */
export const TEXT_SAVE_DELAY_MS = 800

/**
 * Một câu hỏi, theo loại câu (D-059): một đáp án (radio), chọn nhiều đáp án (checkbox), gõ câu trả lời (ô nhập).
 * Thi thử: chọn / gõ là lưu, đổi được; nộp xong thì xem lại đúng/sai từng câu.
 * Luyện tập: chọn / gõ rồi bấm "Kiểm tra" (để lỡ tay, hoặc dùng phím mũi tên đi qua các phương án, không bị khoá
 * đáp án); sau đó hiện đúng/sai. Có gợi ý thì hiện nút "Xem gợi ý" trước khi kiểm tra.
 */
export default function QuestionView({ question, total, mode, locked, checking, onAnswer, headingRef }: QuestionViewProps) {
  const [picked, setPicked] = useState<number | null>(question.selectedAnswerId)
  const [pickedMany, setPickedMany] = useState<number[]>(question.selectedAnswerIds ?? [])
  const [draft, setDraft] = useState(question.textAnswer ?? '')
  const feedback = question.feedback
  const isPractice = mode === 'PRACTICE'
  const isMultiple = question.type === 'MULTIPLE_CHOICE'
  const isText = question.type === 'TEXT_INPUT'
  // Có feedback nghĩa là server cho xem đáp án: câu luyện tập đã kiểm tra, hoặc bài thi đã kết thúc.
  const revealed = feedback !== null
  const practiceChecked = isPractice && revealed
  const disabled = locked || revealed || checking
  // Luyện tập chưa kiểm tra: hiện lựa chọn trên máy; còn lại hiện đúng lựa chọn đã lưu trên server.
  const showLocal = isPractice && !revealed
  const checkedId = showLocal ? picked : question.selectedAnswerId
  const checkedIds = showLocal ? pickedMany : (question.selectedAnswerIds ?? [])
  // Nút "Kiểm tra" biến mất khi có kết quả: đưa focus tới kết quả để người dùng bàn phím / trình đọc màn hình
  // nghe được ngay đúng hay sai (không áp dụng khi mở lại câu đã kiểm tra từ trước). Thi thử vừa nộp thì trang
  // đưa focus tới thẻ kết quả, không phải tới từng câu.
  const feedbackRef = useFocusOnChange<HTMLDivElement>(practiceChecked)
  const canCheck = isPractice && !revealed && !locked
  const ready = isText ? draft.trim() !== '' : isMultiple ? pickedMany.length > 0 : picked !== null
  const check = () => {
    if (!ready) return
    if (isText) onAnswer({ text: draft })
    else if (isMultiple) onAnswer({ answerIds: pickedMany })
    else onAnswer({ answerId: picked! })
  }
  // Enter = bấm "Kiểm tra" (song song với bấm chuột). Ô gõ câu trả lời tự xử lý Enter (gửi form).
  useHotkey('Enter', check, canCheck && !checking && !isText)

  const select = (answerId: number) => {
    if (isPractice) setPicked(answerId)
    else onAnswer({ answerId })
  }
  const toggle = (answerId: number) => {
    const current = showLocal ? pickedMany : (question.selectedAnswerIds ?? [])
    const next = (current.includes(answerId) ? current.filter((id) => id !== answerId) : [...current, answerId]).sort(
      (a, b) => a - b,
    )
    if (isPractice) setPickedMany(next)
    else onAnswer({ answerIds: next })
  }

  return (
    <article className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-primary focus:outline-none">
          Câu {question.order}/{total}
        </h2>
        {question.authored && <AuthoredBadge />}
        {question.sectionTitle && (
          <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 text-xs text-muted">
            {question.sectionTitle}
          </span>
        )}
        {isMultiple && <TypeBadge>Chọn nhiều đáp án</TypeBadge>}
        {isText && <TypeBadge>Gõ câu trả lời</TypeBadge>}
      </div>
      <p className="text-base whitespace-pre-line sm:text-lg">{question.content}</p>
      {question.codeSnippet && <CodeBlock code={question.codeSnippet} />}
      {/* Gợi ý ngay dưới đề, trước phần trả lời (như "See hint" của các nền tảng học lập trình). */}
      {question.hint && !revealed && !locked && <HintBox key={question.questionId} hint={question.hint} />}

      {isText ? (
        <TextAnswer
          questionId={question.questionId}
          value={revealed ? (question.textAnswer ?? '') : draft}
          saved={question.textAnswer}
          disabled={disabled}
          tone={!revealed ? 'neutral' : feedback.correct ? 'correct' : isAnswered(question) ? 'wrong' : 'neutral'}
          autoSave={!isPractice && !locked}
          onChange={setDraft}
          onSave={(text) => onAnswer({ text })}
          onSubmit={canCheck ? check : undefined}
        />
      ) : (
        <fieldset>
          <legend className={isMultiple ? 'mb-2 text-sm font-medium text-muted' : 'sr-only'}>
            {isMultiple ? 'Chọn tất cả đáp án đúng (có thể nhiều hơn một).' : 'Chọn một đáp án'}
          </legend>
          {/* Phương án là hình: điện thoại một cột cho đủ to để đọc trục, màn hình rộng hơn xếp 2 cột để so nhanh. */}
          <div className={hasImageAnswers(question.answers) ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
            {question.answers.map((answer, index) => (
              <AnswerChoice
                key={answer.id}
                name={`question-${question.questionId}`}
                multiple={isMultiple}
                answer={answer}
                letter={letterOf(index)}
                checked={isMultiple ? checkedIds.includes(answer.id) : checkedId === answer.id}
                disabled={disabled}
                feedback={feedback}
                selected={isMultiple ? (question.selectedAnswerIds ?? []).includes(answer.id) : question.selectedAnswerId === answer.id}
                onSelect={isMultiple ? toggle : select}
              />
            ))}
          </div>
        </fieldset>
      )}

      {canCheck && (
        <ShortcutHint keys="Enter">
          <Button onClick={check} disabled={!ready || checking} aria-keyshortcuts="Enter">
            {checking ? 'Đang kiểm tra…' : 'Kiểm tra'}
          </Button>
        </ShortcutHint>
      )}
      {revealed && (
        <FeedbackMessage
          feedback={feedback}
          answers={question.answers}
          type={question.type}
          skipped={!isAnswered(question)}
          containerRef={feedbackRef}
        />
      )}
    </article>
  )
}

function TypeBadge({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-primary bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
      {children}
    </span>
  )
}

interface TextAnswerProps {
  questionId: number
  value: string
  /** Câu trả lời đã lưu trên server (thi thử), để không lưu lại khi chữ không đổi. */
  saved: string | null
  disabled: boolean
  tone: 'neutral' | 'correct' | 'wrong'
  /** Thi thử: tự lưu khi ngừng gõ, khi rời ô nhập và khi bấm Enter. */
  autoSave: boolean
  onChange: (text: string) => void
  onSave: (text: string) => void
  /** Luyện tập: Enter = "Kiểm tra". */
  onSubmit?: () => void
}

/** Ô gõ câu trả lời (ví dụ gõ lại lệnh): chữ đơn cách, tắt tự viết hoa / tự sửa chính tả của điện thoại. */
function TextAnswer({ questionId, value, saved, disabled, tone, autoSave, onChange, onSave, onSubmit }: TextAnswerProps) {
  const inputId = useId()
  const timer = useRef<number | undefined>(undefined)
  // Chữ đã gõ nhưng chưa lưu (thi thử). Rời câu (đổi câu / nộp bài) trong lúc chờ thì lưu luôn, không mất chữ.
  const pending = useRef<string | null>(null)
  const latest = useRef({ autoSave, saved, onSave })
  useLayoutEffect(() => {
    latest.current = { autoSave, saved, onSave }
  })
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const text = pending.current
    pending.current = null
    const { autoSave: enabled, saved: stored, onSave: save } = latest.current
    if (enabled && text !== null && normalize(text) !== (stored ?? '')) save(text)
  }, [])
  useEffect(() => flush, [flush])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (onSubmit) onSubmit()
    else flush()
  }
  const toneClass =
    tone === 'correct'
      ? 'border-success bg-success-soft'
      : tone === 'wrong'
        ? 'border-danger bg-danger-soft'
        : 'border-line-strong bg-surface'

  return (
    <form onSubmit={submit} className="space-y-1">
      <label htmlFor={inputId} className="text-sm font-medium text-muted">
        Câu trả lời của bạn
      </label>
      <input
        id={inputId}
        name={`question-${questionId}`}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const text = event.target.value
          onChange(text)
          if (!autoSave) return
          pending.current = text
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(flush, TEXT_SAVE_DELAY_MS)
        }}
        onBlur={flush}
        maxLength={500}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={onSubmit ? 'done' : 'enter'}
        placeholder="Gõ lệnh / câu trả lời…"
        className={`min-h-11 w-full rounded-lg border px-3 py-2 font-mono text-sm focus:border-primary focus:outline-none ${toneClass}`}
      />
    </form>
  )
}

function normalize(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

interface AnswerChoiceProps {
  name: string
  /** Câu chọn nhiều đáp án: checkbox thay cho radio. */
  multiple: boolean
  answer: AnswerOption
  letter: string
  checked: boolean
  disabled: boolean
  /** Có khi được xem đáp án (luyện tập đã kiểm tra, thi thử đã nộp): tô đáp án đúng và lựa chọn sai. */
  feedback: AnswerFeedback | null
  /** Phương án này nằm trong câu trả lời đã lưu. */
  selected: boolean
  onSelect: (answerId: number) => void
}

function AnswerChoice({ name, multiple, answer, letter, checked, disabled, feedback, selected, onSelect }: AnswerChoiceProps) {
  const isCorrectAnswer = feedback !== null && correctIdsOf(feedback).includes(answer.id)
  const isWrongChoice = feedback !== null && selected && !isCorrectAnswer
  // Câu chọn nhiều: đáp án đúng mà người học bỏ sót (tô xanh như đáp án đúng, thêm chữ cho trình đọc màn hình).
  const isMissed = multiple && isCorrectAnswer && !selected && feedback !== null && !feedback.correct

  let tone = 'border-line bg-surface'
  if (isCorrectAnswer) tone = 'border-success bg-success-soft'
  else if (isWrongChoice) tone = 'border-danger bg-danger-soft'
  else if (checked) tone = 'border-primary bg-primary-soft'

  const cursor = disabled ? 'cursor-default' : 'cursor-pointer hover:border-primary'
  // mt-1 chỉ dùng khi đứng cạnh chữ (canh với dòng chữ đầu); cạnh chữ cái của phương án hình thì canh giữa.
  const radio = (alignClass: string) => (
    <input
      type={multiple ? 'checkbox' : 'radio'}
      name={name}
      value={answer.id}
      checked={checked}
      disabled={disabled}
      onChange={() => onSelect(answer.id)}
      className={`size-4 shrink-0 accent-primary ${alignClass}`}
    />
  )
  // Trên màn hình chỉ tô màu (xanh: đáp án đúng, đỏ: lựa chọn sai), không thêm chữ theo ý chủ dự án;
  // chữ ẩn giữ lại cho trình đọc màn hình, vì người không nhìn thấy màu cần biết phương án nào đúng / sai.
  const verdict = (
    <>
      {isCorrectAnswer && <span className="sr-only">{isMissed ? ' (đáp án đúng, bạn chưa chọn)' : ' (đáp án đúng)'}</span>}
      {isWrongChoice && <span className="sr-only"> (bạn chọn, sai)</span>}
    </>
  )

  if (answer.imageUrl !== null) {
    // Nút phóng to đặt ngoài <label> (không lồng nút trong label), để bấm phóng to không chọn luôn phương án.
    return (
      <div className="relative">
        <label className={`flex h-full flex-col gap-2 rounded-lg border p-3 ${tone} ${cursor}`}>
          <span className="flex min-h-11 items-center gap-3">
            {radio('')}
            <span className="font-semibold">{letter}.</span>
          </span>
          <img src={answer.imageUrl} alt={answer.content} loading="lazy" className="h-auto w-full rounded-md border border-line dark:brightness-90" />
          {verdict}
        </label>
        <ImageZoom src={answer.imageUrl} alt={answer.content} label={`phương án ${letter}`} className="absolute top-3 right-3" />
      </div>
    )
  }

  return (
    <label className={`flex min-h-11 items-start gap-3 rounded-lg border px-4 py-3 ${tone} ${cursor}`}>
      {radio('mt-1')}
      <span className="shrink-0 font-semibold">{letter}.</span>
      <AnswerContent content={answer.content} blanks={answer.blanks} />
      {verdict}
    </label>
  )
}

function hasImageAnswers(answers: AnswerOption[]): boolean {
  return answers.some((answer) => answer.imageUrl !== null)
}

interface FeedbackMessageProps {
  feedback: AnswerFeedback
  answers: AnswerOption[]
  type: AttemptQuestion['type']
  /** Thi thử đã nộp mà câu này bỏ trống. */
  skipped: boolean
  containerRef: Ref<HTMLDivElement>
}

const FEEDBACK_TONE = {
  correct: { box: 'border-success bg-success-soft', text: 'text-success', title: '✓ Chính xác!' },
  wrong: { box: 'border-danger bg-danger-soft', text: 'text-danger', title: '✗ Chưa đúng.' },
  skipped: { box: 'border-warning bg-warning-soft', text: 'text-warning', title: '– Bạn bỏ trống câu này.' },
} as const

function FeedbackMessage({ feedback, answers, type, skipped, containerRef }: FeedbackMessageProps) {
  const headingId = useId()
  const correctIds = correctIdsOf(feedback)
  const letters = answers.flatMap((answer, index) => (correctIds.includes(answer.id) ? [letterOf(index)] : []))
  const tone = FEEDBACK_TONE[feedback.correct ? 'correct' : skipped ? 'skipped' : 'wrong']
  let answerText = ''
  if (!feedback.correct && type !== 'TEXT_INPUT' && letters.length > 0) {
    answerText = letters.length === 1 ? ` Đáp án đúng là ${letters[0]}.` : ` Đáp án đúng: ${letters.join(', ')}.`
  }
  const accepted = feedback.acceptedAnswers ?? []

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      role="status"
      aria-labelledby={headingId}
      className={`rounded-lg border p-4 focus:outline-none ${tone.box}`}
    >
      <p id={headingId} className={`font-semibold ${tone.text}`}>
        {tone.title}
        {answerText}
      </p>
      {type === 'TEXT_INPUT' && accepted.length > 0 && (
        <div className="mt-2 text-sm">
          <p>{accepted.length === 1 ? 'Đáp án:' : 'Đáp án (một trong các cách viết):'}</p>
          <ul className="mt-1 space-y-1">
            {accepted.map((text) => (
              <li key={text}>
                <code className="rounded bg-surface px-1.5 py-0.5 font-mono break-all">{text}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      {feedback.explanation && <p className="mt-2 text-sm whitespace-pre-line">{feedback.explanation}</p>}
    </div>
  )
}

/** Mọi phương án đúng; server cũ chỉ gửi correctAnswerId. */
function correctIdsOf(feedback: AnswerFeedback): number[] {
  if (feedback.correctAnswerIds && feedback.correctAnswerIds.length > 0) return feedback.correctAnswerIds
  return feedback.correctAnswerId === null ? [] : [feedback.correctAnswerId]
}

/** Nhãn A, B, C… theo vị trí hiển thị (phương án đã được xáo cho lượt làm này). */
function letterOf(index: number): string {
  return String.fromCharCode(65 + index)
}
