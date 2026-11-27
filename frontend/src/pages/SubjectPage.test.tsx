import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi, problem } from '../test/mockApi'
import { renderRoute } from '../test/renderRoute'
import type { Attempt, QuizSummary } from '../types/quiz'
import type { SubjectDetail } from '../types/subject'

const GDQP: SubjectDetail = {
  slug: 'gdqp',
  name: 'Giáo dục quốc phòng và an ninh',
  code: null,
  description: null,
  questionCount: 36,
  referenceCount: 0,
  chapters: [
    { id: 1, code: 'Bài 1', title: 'Đối tượng, nhiệm vụ, phương pháp nghiên cứu môn học', displayOrder: 1, questionCount: 6, hasTheory: false },
    { id: 2, code: 'Bài 2', title: 'Quan điểm cơ bản', displayOrder: 2, questionCount: 30, hasTheory: false },
  ],
}

const QUIZZES: QuizSummary[] = [
  { id: 30, title: 'Thi thử: GDQP', mode: 'EXAM', chapterId: null, chapterTitle: null, chapterOrder: null, questionCount: 36, timeLimitMinutes: 45, sections: [] },
  { id: 31, title: 'Luyện tập: Bài 1', mode: 'PRACTICE', chapterId: 1, chapterTitle: 'Bài 1', chapterOrder: 1, questionCount: 6, timeLimitMinutes: null, sections: [] },
  { id: 32, title: 'Luyện tập: Bài 2', mode: 'PRACTICE', chapterId: 2, chapterTitle: 'Bài 2', chapterOrder: 2, questionCount: 20, timeLimitMinutes: null, sections: [] },
]

const NEW_ATTEMPT: Attempt = {
  id: 'lan-lam-1',
  quizId: 32,
  quizTitle: 'Luyện tập: Bài 2',
  mode: 'PRACTICE',
  review: false,
  daily: false,
  subjectSlug: 'gdqp',
  subjectName: GDQP.name,
  status: 'IN_PROGRESS',
  startedAt: '2026-10-01T03:00:00Z',
  expiresAt: null,
  remainingSeconds: null,
  questions: [
    { questionId: 9, order: 1, chapterId: 2, type: 'SINGLE_CHOICE', content: 'Câu hỏi đầu tiên', codeSnippet: null, answers: [{ id: 1, content: 'A', blanks: null, imageUrl: null }, { id: 2, content: 'B', blanks: null, imageUrl: null }], selectedAnswerId: null, selectedAnswerIds: null, textAnswer: null, hint: null, feedback: null, authored: false, sectionTitle: null },
  ],
  result: null,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SubjectPage', () => {
  it('shows the subject with its chapters in order', async () => {
    const fetchMock = mockApi({ 'GET /api/v1/subjects/gdqp': GDQP, 'GET /api/v1/subjects/gdqp/quizzes': QUIZZES })

    renderRoute('/subjects/gdqp')

    expect(await screen.findByRole('heading', { level: 1, name: 'Giáo dục quốc phòng và an ninh' })).toBeInTheDocument()
    expect(screen.getByText('2 bài · 36 câu hỏi')).toBeInTheDocument()
    const chapters = within(screen.getByRole('region', { name: 'Lộ trình học' })).getAllByRole('listitem')
    expect(chapters).toHaveLength(2)
    expect(chapters[0]).toHaveTextContent('Bài 1')
    expect(chapters[0]).toHaveTextContent('6 câu')
    expect(chapters[1]).toHaveTextContent('Quan điểm cơ bản')
    // Chưa làm bài nào: bài đầu là bài đang học, mở sẵn; bài sau thu gọn.
    expect(within(chapters[0]).getByRole('button', { name: /môn học, Đang học/ })).toHaveAttribute('aria-expanded', 'true')
    expect(within(chapters[1]).getByRole('button', { name: /Quan điểm cơ bản, Chưa xong/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('link', { name: 'Đổi môn →' })).toHaveAttribute('href', '/')
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/subjects/gdqp', expect.anything())
  })

  it('offers a whole-subject exam and a practice button for every chapter', async () => {
    mockApi({ 'GET /api/v1/subjects/gdqp': GDQP, 'GET /api/v1/subjects/gdqp/quizzes': QUIZZES })

    renderRoute('/subjects/gdqp')

    const exam = await screen.findByRole('region', { name: 'Thi thử cả môn' })
    expect(exam).toHaveTextContent('36 câu ngẫu nhiên · 45 phút')
    expect(within(exam).getByRole('button', { name: 'Bắt đầu thi thử' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Luyện tập Đối tượng, nhiệm vụ, phương pháp nghiên cứu môn học' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: /Quan điểm cơ bản, Chưa xong/ }))
    expect(screen.getByRole('button', { name: 'Luyện tập Quan điểm cơ bản' })).toBeEnabled()
  })

  it('lists the sections of an exam built like the real one (D-055)', async () => {
    const sections = [
      { title: 'Khái niệm cơ bản', questionCount: 20 },
      { title: 'Kết quả biểu đồ Matplotlib', questionCount: 2 },
    ]
    const quizzes = [{ ...QUIZZES[0], questionCount: 22, timeLimitMinutes: 60, sections }, ...QUIZZES.slice(1)]
    mockApi({ 'GET /api/v1/subjects/gdqp': GDQP, 'GET /api/v1/subjects/gdqp/quizzes': quizzes })

    renderRoute('/subjects/gdqp')

    const exam = await screen.findByRole('region', { name: 'Thi thử cả môn' })
    expect(exam).toHaveTextContent('22 câu ngẫu nhiên · 60 phút')
    const parts = within(within(exam).getByRole('list', { name: 'Cấu trúc đề' })).getAllByRole('listitem')
    expect(parts).toHaveLength(2)
    expect(parts[0]).toHaveTextContent('1. Khái niệm cơ bản20 câu')
    expect(parts[1]).toHaveTextContent('2. Kết quả biểu đồ Matplotlib2 câu')
  })

  it('shows no section list for an exam without sections', async () => {
    mockApi({ 'GET /api/v1/subjects/gdqp': GDQP, 'GET /api/v1/subjects/gdqp/quizzes': QUIZZES })

    renderRoute('/subjects/gdqp')

    await screen.findByRole('region', { name: 'Thi thử cả môn' })
    expect(screen.queryByRole('list', { name: 'Cấu trúc đề' })).not.toBeInTheDocument()
  })

  it('offers a "Học" link next to "Luyện tập" for every chapter that has questions', async () => {
    mockApi({ 'GET /api/v1/subjects/gdqp': GDQP, 'GET /api/v1/subjects/gdqp/quizzes': QUIZZES })

    renderRoute('/subjects/gdqp')

    fireEvent.click(await screen.findByRole('button', { name: /Quan điểm cơ bản, Chưa xong/ }))
    const study = screen.getByRole('link', { name: 'Học Quan điểm cơ bản' })
    expect(study).toHaveAttribute('href', '/subjects/gdqp/chapters/2/study')
    const chapterRow = study.closest('li')
    expect(chapterRow).not.toBeNull()
    expect(within(chapterRow as HTMLElement).getByRole('button', { name: 'Luyện tập Quan điểm cơ bản' })).toBeInTheDocument()
  })

  it('starts a practice attempt and opens it', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/subjects/gdqp': GDQP,
      'GET /api/v1/subjects/gdqp/quizzes': QUIZZES,
      'POST /api/v1/quizzes/32/attempts': NEW_ATTEMPT,
      'GET /api/v1/attempts/lan-lam-1': NEW_ATTEMPT,
    })
    renderRoute('/subjects/gdqp')

    fireEvent.click(await screen.findByRole('button', { name: /Quan điểm cơ bản, Chưa xong/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Luyện tập Quan điểm cơ bản' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Luyện tập: Bài 2' })).toBeInTheDocument()
    expect(screen.getByText('Câu hỏi đầu tiên')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/quizzes/32/attempts', expect.objectContaining({ method: 'POST' }))
  })

  it('tells the user when the attempt cannot be started', async () => {
    mockApi({
      'GET /api/v1/subjects/gdqp': GDQP,
      'GET /api/v1/subjects/gdqp/quizzes': QUIZZES,
      'POST /api/v1/quizzes/30/attempts': problem(409, 'Đề này chưa có câu hỏi nào để làm.'),
    })
    renderRoute('/subjects/gdqp')

    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu thi thử' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Đề này chưa có câu hỏi nào để làm.')
    expect(screen.getByRole('button', { name: 'Bắt đầu thi thử' })).toBeEnabled()
  })

  it('shows "not found" without a useless retry button when the subject does not exist', async () => {
    mockApi({
      'GET /api/v1/subjects/java': problem(404, 'Không tìm thấy môn học này.'),
      'GET /api/v1/subjects/java/quizzes': problem(404, 'Không tìm thấy môn học này.'),
    })

    renderRoute('/subjects/java')

    expect(await screen.findByRole('heading', { name: 'Không tìm thấy môn học' })).toBeInTheDocument()
    expect(screen.getByText('Không tìm thấy môn học này.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/')
  })

  it('offers a retry when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    renderRoute('/subjects/gdqp')

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được môn học')
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
  })
})
