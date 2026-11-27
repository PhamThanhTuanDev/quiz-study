import { describe, expect, it } from 'vitest'
import { answeredOn, dayKey, recordAnswered, setGoal, streakOf, type DailyState } from './dailyStore'

const read = (): DailyState => JSON.parse(window.localStorage.getItem('quiz-study.daily') ?? '{}')

describe('dailyStore', () => {
  it('counts each answered question once per day', () => {
    const now = new Date(2026, 10, 28, 9)
    recordAnswered('a', 1, now)
    recordAnswered('a', 1, now)
    recordAnswered('a', 2, now)
    expect(answeredOn(read(), '2026-11-28')).toBe(2)
  })

  it('counts consecutive study days, keeping the streak alive until today ends', () => {
    recordAnswered('a', 1, new Date(2026, 10, 25, 9))
    recordAnswered('a', 2, new Date(2026, 10, 26, 9))
    recordAnswered('a', 3, new Date(2026, 10, 27, 9))
    // Hôm nay chưa làm: chuỗi vẫn là 3 (tính tới hôm qua).
    expect(streakOf(read(), '2026-11-28')).toBe(3)
    recordAnswered('b', 1, new Date(2026, 10, 28, 9))
    expect(streakOf(read(), '2026-11-28')).toBe(4)
    // Bỏ một ngày thì chuỗi về 0.
    expect(streakOf(read(), '2026-11-30')).toBe(0)
  })

  it('keeps the chosen goal and ignores corrupted data', () => {
    setGoal(30)
    expect(read().goal).toBe(30)
    window.localStorage.setItem('quiz-study.daily', '{"goal":"x","days":{"bad":[1]}}')
    recordAnswered('a', 1, new Date(2026, 10, 28))
    expect(read().goal).toBe(20)
    expect(Object.keys(read().days)).toEqual(['2026-11-28'])
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
