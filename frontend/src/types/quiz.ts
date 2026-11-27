/** Chế độ làm bài (D-037): luyện tập biết ngay đúng/sai từng câu; thi thử chỉ biết sau khi nộp. */
export type QuizMode = 'PRACTICE' | 'EXAM'

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED'

/**
 * Loại câu (D-059): một đáp án (radio), chọn nhiều đáp án (checkbox, phải chọn đủ và đúng hết mới tính đúng),
 * gõ câu trả lời (ô nhập, ví dụ gõ lại lệnh Linux).
 */
export type QuestionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TEXT_INPUT'

/** Một đề của môn (khớp QuizSummaryResponse ở backend). */
export interface QuizSummary {
  id: number
  title: string
  mode: QuizMode
  /** null: đề lấy câu từ cả môn. */
  chapterId: number | null
  chapterTitle: string | null
  chapterOrder: number | null
  /** Số câu thực tế mỗi lượt. */
  questionCount: number
  /** null: không giới hạn thời gian. */
  timeLimitMinutes: number | null
  /** Đề thi thử chia phần như đề thật (D-055), theo thứ tự câu trong đề; rỗng: đề không chia phần. */
  sections: QuizSection[]
}

/** Một phần của đề thi thử, ví dụ "Khái niệm cơ bản: 20 câu". */
export interface QuizSection {
  title: string
  /** Số câu thực tế của phần này mỗi lượt. */
  questionCount: number
}

export interface AnswerOption {
  id: number
  content: string
  /** Câu điền khuyết: giá trị từng chỗ trống theo thứ tự (D-048); null với phương án thường. */
  blanks: string[] | null
  /** Phương án là hình (câu "đoạn code vẽ ra hình nào", D-055); khi đó `content` là mô tả hình, dùng làm alt. */
  imageUrl: string | null
}

/**
 * Đúng/sai và đáp án đúng của một câu (khớp AnswerFeedbackResponse). Có ở luyện tập sau khi trả lời,
 * và ở mọi câu của thi thử đã nộp / hết giờ (D-038). Câu bỏ trống: `correct = false`.
 */
export interface AnswerFeedback {
  correct: boolean
  /** Phương án đúng đầu tiên; null với câu gõ câu trả lời. */
  correctAnswerId: number | null
  /** Mọi phương án đúng (câu chọn nhiều đáp án có thể nhiều hơn một); rỗng với câu gõ câu trả lời. */
  correctAnswerIds: number[]
  /** Các đáp án chấp nhận của câu gõ câu trả lời; rỗng với câu chọn phương án. */
  acceptedAnswers: string[]
  explanation: string | null
}

/** Một câu trong lượt làm. Phương án không có đúng/sai; `feedback` chỉ có khi được phép xem đáp án. */
export interface AttemptQuestion {
  questionId: number
  order: number
  /** Bài chứa câu: để ghi tiến độ theo bài và danh sách câu sai (D-060). */
  chapterId: number
  type: QuestionType
  content: string
  codeSnippet: string | null
  /** Rỗng với câu gõ câu trả lời. */
  answers: AnswerOption[]
  selectedAnswerId: number | null
  /** Câu chọn nhiều đáp án: các phương án đã chọn (tăng dần). */
  selectedAnswerIds: number[] | null
  /** Câu gõ câu trả lời: nội dung đã gõ (đã chuẩn hoá khoảng trắng). */
  textAnswer: string | null
  /** Gợi ý, chỉ có ở luyện tập. */
  hint: string | null
  feedback: AnswerFeedback | null
  /** Câu soạn thêm, không có trong tài liệu nguồn (D-053): hiện nhãn "Câu tự soạn". */
  authored: boolean
  /** Tên phần của câu trong đề thi thử chia phần (D-055); null với đề không chia phần. */
  sectionTitle: string | null
}

/** Kết quả thi thử, thang 10. Số câu sai = tổng − đúng − bỏ trống. */
export interface ExamResult {
  correctCount: number
  unansweredCount: number
  totalQuestions: number
  score: number
  submittedAt: string
}

/** Một lượt làm bài (khớp AttemptResponse ở backend). */
export interface Attempt {
  /** Mã lượt làm (UUID), dùng trên URL. */
  id: string
  quizId: number
  quizTitle: string
  mode: QuizMode
  /** Lượt "Ôn lại câu đã làm sai" (D-060): "Làm lại" là ôn tiếp các câu còn sai, không phải làm lại một đề. */
  review: boolean
  /** Lượt "Câu hỏi của ngày" (D-061): một câu, không có "Làm lại". */
  daily: boolean
  subjectSlug: string
  subjectName: string
  status: AttemptStatus
  startedAt: string
  expiresAt: string | null
  /** Số giây còn lại theo đồng hồ server; null nếu không giới hạn hoặc đã kết thúc. */
  remainingSeconds: number | null
  questions: AttemptQuestion[]
  /** Có khi thi thử đã nộp hoặc hết giờ. */
  result: ExamResult | null
}

/** Kết quả lưu lựa chọn (khớp SaveAnswerResponse). */
export interface SaveAnswerResult {
  questionId: number
  selectedAnswerId: number | null
  selectedAnswerIds: number[] | null
  textAnswer: string | null
  feedback: AnswerFeedback | null
}

/** Câu trả lời gửi lên, theo loại câu. */
export type AnswerPayload = { answerId: number } | { answerIds: number[] } | { text: string }
