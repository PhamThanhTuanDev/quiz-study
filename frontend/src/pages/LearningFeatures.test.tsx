import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TEXT_SAVE_DELAY_MS } from '../components/QuestionView'
import { mockApi } from '../test/mockApi'
import { renderRoute } from '../test/renderRoute'
import type { ChapterTheory, SubjectReference } from '../types/learning'
import type { Attempt, AttemptQuestion, QuizSummary } from '../types/quiz'
import type { SubjectDetail } from '../types/subject'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const option = (id: number, content: string) => ({ id, content, blanks: null, imageUrl: null })

function question(extra: Partial<AttemptQuestion>): AttemptQuestion {
  return {
    questionId: 1,
    order: 1,
    chapterId: 3,
    type: 'SINGLE_CHOICE',
    content: 'Câu hỏi',
    codeSnippet: null,
    answers: [option(11, 'Một'), option(12, 'Hai'), option(13, 'Ba')],
    selectedAnswerId: null,
    selectedAnswerIds: null,
    textAnswer: null,
    hint: null,
    feedback: null,
    authored: true,
    sectionTitle: null,
    ...extra,
  }
}

function attempt(questions: AttemptQuestion[], extra: Partial<Attempt> = {}): Attempt {
  return {
    id: 'luot-1',
    quizId: 7,
    quizTitle: 'Luyện tập: Chương 3',
    mode: 'PRACTICE',
    review: false,
    daily: false,
    subjectSlug: 'attt',
    subjectName: 'An toàn thông tin',
    status: 'IN_PROGRESS',
    startedAt: '2026-11-27T03:00:00Z',
    expiresAt: null,
    remainingSeconds: null,
    questions,
    result: null,
    ...extra,
  }
}

describe('multiple-choice questions', () => {
  it('practice: ticks several options, checks them together and shows every correct letter', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/attempts/luot-1': attempt([question({ type: 'MULTIPLE_CHOICE' })]),
      'PUT /api/v1/attempts/luot-1/answers/1': {
        questionId: 1,
        selectedAnswerId: null,
        selectedAnswerIds: [11],
        textAnswer: null,
        feedback: { correct: false, correctAnswerId: 11, correctAnswerIds: [11, 13], acceptedAnswers: [], explanation: null },
      },
    })
    renderRoute('/attempts/luot-1')

    expect(await screen.findByText('Chọn nhiều đáp án')).toBeInTheDocument()
    expect(screen.getByText('Chọn tất cả đáp án đúng (có thể nhiều hơn một).')).toBeInTheDocument()
    const check = screen.getByRole('button', { name: 'Kiểm tra' })
    expect(check).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Ba/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Một/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Ba/ }))
    fireEvent.click(check)

    expect(await screen.findByRole('status')).toHaveTextContent('✗ Chưa đúng. Đáp án đúng: A, C.')
    expect(screen.getByRole('checkbox', { name: /Ba\s*\(đáp án đúng, bạn chưa chọn\)/ })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/attempts/luot-1/answers/1',
      expect.objectContaining({ method: 'PUT', body: '{"answerIds":[11]}' }),
    )
  })

  it('exam: every tick is saved at once with the whole selection', async () => {
    const bodies: unknown[] = []
    mockApi({
      'GET /api/v1/attempts/luot-1': attempt([question({ type: 'MULTIPLE_CHOICE' })], {
        mode: 'EXAM',
        expiresAt: '2026-11-27T04:00:00Z',
        remainingSeconds: 3600,
      }),
      'PUT /api/v1/attempts/luot-1/answers/1': (body) => {
        bodies.push(body)
        return { questionId: 1, selectedAnswerId: null, selectedAnswerIds: (body as { answerIds: number[] }).answerIds, textAnswer: null, feedback: null }
      },
    })
    renderRoute('/attempts/luot-1')

    fireEvent.click(await screen.findByRole('checkbox', { name: /Hai/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Một/ }))
    await waitFor(() => expect(bodies).toEqual([{ answerIds: [12] }, { answerIds: [11, 12] }]))
    expect(screen.getAllByText('Đã trả lời 1/1 câu').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Xem gợi ý/ })).not.toBeInTheDocument()
  })
})

describe('typed-answer questions', () => {
  it('practice: Enter checks the typed command and shows the accepted answers', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/attempts/luot-1': attempt([question({ type: 'TEXT_INPUT', answers: [], hint: 'Tuỳ chọn -s + chữ V' })]),
      'PUT /api/v1/attempts/luot-1/answers/1': {
        questionId: 1,
        selectedAnswerId: null,
        selectedAnswerIds: null,
        textAnswer: 'nmap -sv 10.0.0.5',
        feedback: { correct: false, correctAnswerId: null, correctAnswerIds: [], acceptedAnswers: ['nmap -sV 10.0.0.5'], explanation: 'V viết hoa.' },
      },
    })
    renderRoute('/attempts/luot-1')

    fireEvent.click(await screen.findByRole('button', { name: /Xem gợi ý/ }))
    expect(screen.getByRole('note', { name: 'Gợi ý' })).toHaveTextContent('Tuỳ chọn -s + chữ V')

    const input = screen.getByRole('textbox', { name: 'Câu trả lời của bạn' })
    expect(input).toHaveAttribute('autocapitalize', 'off')
    fireEvent.change(input, { target: { value: 'nmap -sv 10.0.0.5' } })
    fireEvent.submit(input)

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('✗ Chưa đúng.')
    expect(within(status).getByText('nmap -sV 10.0.0.5')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Câu trả lời của bạn' })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/attempts/luot-1/answers/1',
      expect.objectContaining({ body: '{"text":"nmap -sv 10.0.0.5"}' }),
    )
  })

  it('exam: saves the typed text after a pause', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const bodies: unknown[] = []
    mockApi({
      'GET /api/v1/attempts/luot-1': attempt([question({ type: 'TEXT_INPUT', answers: [] })], { mode: 'EXAM' }),
      'PUT /api/v1/attempts/luot-1/answers/1': (body) => {
        bodies.push(body)
        return { questionId: 1, selectedAnswerId: null, selectedAnswerIds: null, textAnswer: 'ls -la', feedback: null }
      },
    })
    renderRoute('/attempts/luot-1')

    fireEvent.change(await screen.findByRole('textbox', { name: 'Câu trả lời của bạn' }), { target: { value: 'ls -la' } })
    expect(bodies).toEqual([])
    await act(async () => {
      vi.advanceTimersByTime(TEXT_SAVE_DELAY_MS)
    })
    await waitFor(() => expect(bodies).toEqual([{ text: 'ls -la' }]))
  })
})

const SUBJECT: SubjectDetail = {
  slug: 'attt',
  name: 'An toàn thông tin',
  code: null,
  description: null,
  questionCount: 30,
  referenceCount: 2,
  chapters: [
    { id: 1, code: 'Chương 1', title: 'Tổng quan', displayOrder: 1, questionCount: 10, hasTheory: true },
    { id: 2, code: 'Chương 2', title: 'Mật mã', displayOrder: 2, questionCount: 20, hasTheory: true },
  ],
}
const QUIZZES: QuizSummary[] = [
  { id: 31, title: 'Luyện tập: Tổng quan', mode: 'PRACTICE', chapterId: 1, chapterTitle: 'Tổng quan', chapterOrder: 1, questionCount: 10, timeLimitMinutes: null, sections: [] },
]

describe('theory page', () => {
  it('renders the blocks with a table of contents and remembers that the chapter was read', async () => {
    const theory: ChapterTheory = {
      subjectSlug: 'attt',
      subjectName: 'An toàn thông tin',
      chapterId: 1,
      chapterCode: 'Chương 1',
      chapterTitle: 'Tổng quan',
      questionCount: 10,
      blocks: [
        { type: 'heading', text: 'Tam giác CIA' },
        { type: 'paragraph', text: 'Gồm **bảo mật**, toàn vẹn và `sẵn sàng`.' },
        { type: 'table', headers: ['Thuộc tính', 'Ý nghĩa'], rows: [['C', 'Bí mật']] },
        { type: 'heading', text: 'Mối đe doạ' },
        { type: 'code', code: 'nmap -sV 10.0.0.5' },
        { type: 'note', tone: 'warning', text: 'Chỉ quét máy được phép.' },
        { type: 'flow', steps: [{ label: 'Phòng ngừa' }, { label: 'Phát hiện', note: 'IDS' }], caption: 'Chiến lược' },
        { type: 'layers', top: 'Địa chỉ cao', items: [{ label: 'Return address', tone: 'danger' }] },
        { type: 'tiles', items: [{ title: 'Bí mật', text: 'Chỉ người **được phép**', icon: '🔒' }] },
      ],
    }
    mockApi({
      'GET /api/v1/subjects/attt/chapters/1/theory': theory,
      'GET /api/v1/subjects/attt': SUBJECT,
      'GET /api/v1/subjects/attt/quizzes': QUIZZES,
    })
    renderRoute('/subjects/attt/chapters/1/theory')

    expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
    const toc = screen.getByRole('navigation', { name: 'Trong bài này' })
    expect(within(toc).getByRole('link', { name: 'Mối đe doạ' })).toHaveAttribute('href', '#muc-3')
    expect(screen.getByText('bảo mật').tagName).toBe('STRONG')
    expect(screen.getByRole('cell', { name: 'Bí mật' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Lưu ý' })).toHaveTextContent('Chỉ quét máy được phép.')
    // Hình minh hoạ vẽ bằng CSS (D-063): chữ vẫn là chữ, đọc được bằng trình đọc màn hình.
    expect(screen.getByText('Chiến lược').closest('figure')).toHaveTextContent(/Bước 1: Phòng ngừa.*Bước 2: Phát hiệnIDS/)
    expect(screen.getByText('Return address')).toBeInTheDocument()
    expect(screen.getByText('được phép').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: 'Chương 2 →' })).toHaveAttribute('href', '/subjects/attt/chapters/2/theory')

    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc xong' }))
    expect(screen.getByRole('button', { name: '✓ Đã đọc xong' })).toHaveAttribute('aria-pressed', 'true')
    expect(JSON.parse(window.localStorage.getItem('quiz-study.progress')!).attt.theoryRead).toEqual([1])
  })
})

describe('reference page', () => {
  const REFERENCE: SubjectReference = {
    subjectSlug: 'attt',
    subjectName: 'An toàn thông tin',
    groups: [
      { title: 'Quét mạng', entries: [{ term: 'nmap -sV', description: 'Dò phiên bản dịch vụ', example: 'nmap -sV 10.0.0.5' }] },
      { title: 'Mật khẩu', entries: [{ term: 'john', description: 'Bẻ khoá mật khẩu', example: null }] },
    ],
  }

  it('searches without accents and learns with flip cards marked as remembered', async () => {
    mockApi({ 'GET /api/v1/subjects/attt/reference': REFERENCE })
    renderRoute('/subjects/attt/reference')

    fireEvent.change(await screen.findByRole('searchbox', { name: 'Tìm lệnh / mô tả' }), { target: { value: 'mat khau' } })
    expect(screen.getByText('Tìm thấy 1/2 mục')).toBeInTheDocument()
    expect(screen.getByText('john')).toBeInTheDocument()
    expect(screen.queryByText('nmap -sV')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm lệnh / mô tả' }), { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Thẻ ghi nhớ' }))
    expect(screen.getByText('Thẻ 1/2 · Quét mạng')).toBeInTheDocument()
    const card = screen.getByRole('button', { name: /Mặt trước của thẻ/ })
    fireEvent.click(card)
    expect(screen.getByRole('button', { name: /Mặt sau của thẻ/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '✓ Đã nhớ' }))
    expect(screen.getByText('Thẻ 2/2 · Mật khẩu')).toBeInTheDocument()
    expect(screen.getByText('2 mục · đã nhớ 1/2')).toBeInTheDocument()
  })
})

describe('subject page progress', () => {
  it('shows theory links, chapter progress and reviews the wrong answers', async () => {
    window.localStorage.setItem(
      'quiz-study.progress',
      JSON.stringify({
        attt: {
          questions: {
            5: { chapterId: 1, correct: false, at: '2026-11-27T01:00:00Z' },
            6: { chapterId: 1, correct: true, at: '2026-11-27T01:00:00Z' },
          },
          theoryRead: [1],
          remembered: [],
        },
      }),
    )
    const fetchMock = mockApi({
      'GET /api/v1/subjects/attt': SUBJECT,
      'GET /api/v1/subjects/attt/quizzes': QUIZZES,
      'POST /api/v1/subjects/attt/review-attempts': attempt([question({ questionId: 5 })], { review: true }),
      'GET /api/v1/attempts/luot-1': attempt([question({ questionId: 5 })], { review: true }),
    })
    renderRoute('/subjects/attt')

    expect(await screen.findByRole('link', { name: 'Lý thuyết Tổng quan' })).toHaveTextContent('✓ Lý thuyết')
    expect(screen.getByText(/Đã làm 2\/10 · đúng 1 · sai 1/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mở bảng tra cứu' })).toHaveAttribute('href', '/subjects/attt/reference')

    fireEvent.click(screen.getByRole('button', { name: 'Ôn lại 1 câu làm sai' }))
    expect(await screen.findByRole('heading', { name: 'Câu 1/1' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/subjects/attt/review-attempts',
      expect.objectContaining({ method: 'POST', body: '{"questionIds":[5]}' }),
    )
  })
})
