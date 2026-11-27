import { describe, expect, it } from 'vitest'
import type { Attempt, AttemptQuestion } from '../types/quiz'
import { chapterProgress, countWrong, forgetQuestions, recordAttempt, wrongQuestionIds } from './progressStore'

function question(questionId: number, chapterId: number, correct: boolean | null): AttemptQuestion {
  return {
    questionId,
    order: questionId,
    chapterId,
    type: 'SINGLE_CHOICE',
    content: `Câu ${questionId}`,
    codeSnippet: null,
    answers: [],
    selectedAnswerId: correct === null ? null : 1,
    selectedAnswerIds: null,
    textAnswer: null,
    hint: null,
    feedback: correct === null ? null : { correct, correctAnswerId: 1, correctAnswerIds: [1], acceptedAnswers: [], explanation: null },
    authored: false,
    sectionTitle: null,
  }
}

function attempt(id: string, startedAt: string, questions: AttemptQuestion[]): Attempt {
  return {
    id,
    quizId: 1,
    quizTitle: 'Đề',
    mode: 'PRACTICE',
    review: false,
    daily: false,
    subjectSlug: 'attt',
    subjectName: 'An toàn thông tin',
    status: 'IN_PROGRESS',
    startedAt,
    expiresAt: null,
    remainingSeconds: null,
    questions,
    result: null,
  }
}

const read = () => JSON.parse(window.localStorage.getItem('quiz-study.progress') ?? '{}')

describe('progressStore', () => {
  it('records only questions that have a result, and counts progress per chapter', () => {
    recordAttempt(attempt('a', '2026-11-01T01:00:00Z', [question(1, 10, true), question(2, 10, false), question(3, 20, null)]))

    const progress = read().attt
    expect(Object.keys(progress.questions)).toEqual(['1', '2'])
    expect(chapterProgress(progress, 10)).toEqual({ answered: 2, correct: 1, wrong: 1 })
    expect(chapterProgress(progress, 20)).toEqual({ answered: 0, correct: 0, wrong: 0 })
    expect(wrongQuestionIds(progress)).toEqual([2])
    expect(countWrong(progress)).toBe(1)
  })

  it('keeps the result of the most recently started attempt, even when an older attempt is reopened', () => {
    recordAttempt(attempt('new', '2026-11-02T01:00:00Z', [question(5, 10, true)]))
    recordAttempt(attempt('old', '2026-11-01T01:00:00Z', [question(5, 10, false)]))
    expect(read().attt.questions['5'].correct).toBe(true)

    recordAttempt(attempt('newer', '2026-11-03T01:00:00Z', [question(5, 10, false)]))
    expect(wrongQuestionIds(read().attt, 10)).toEqual([5])
  })

  it('lists the latest mistakes first, and forgets questions that no longer exist', () => {
    recordAttempt(attempt('a', '2026-11-01T01:00:00Z', [question(1, 10, false)]))
    recordAttempt(attempt('b', '2026-11-02T01:00:00Z', [question(2, 20, false)]))
    expect(wrongQuestionIds(read().attt)).toEqual([2, 1])
    expect(wrongQuestionIds(read().attt, 10)).toEqual([1])

    forgetQuestions('attt', [2])
    expect(wrongQuestionIds(read().attt)).toEqual([1])
  })

  it('ignores corrupted data instead of breaking the page', () => {
    window.localStorage.setItem('quiz-study.progress', '{"attt":{"questions":{"1":{"chapterId":"x"}},"theoryRead":"no"}}')
    recordAttempt(attempt('a', '2026-11-01T01:00:00Z', [question(2, 10, true)]))
    expect(read().attt).toEqual({
      questions: { 2: { chapterId: 10, correct: true, at: '2026-11-01T01:00:00Z' } },
      theoryRead: [],
      remembered: [],
    })
  })
})
