import { useSyncExternalStore } from 'react'

/**
 * Động lực học mỗi ngày (D-061), lưu **trên trình duyệt này** như tiến độ học (D-060): mục tiêu số câu mỗi ngày,
 * số câu đã làm từng ngày (để tính chuỗi ngày học liên tiếp), môn đang học gần nhất và lượt "Câu hỏi của ngày".
 * Ngày tính theo giờ của máy người học.
 */
export interface DailyState {
  /** Số câu muốn làm mỗi ngày. */
  goal: number
  /** Ngày (YYYY-MM-DD) → các câu đã trả lời trong ngày, khoá "<mã lượt làm>:<id câu>". */
  days: Record<string, string[]>
  /** Môn mở gần nhất: thanh điều hướng "Lộ trình" / "Tra cứu" trỏ tới môn này. */
  lastSubject: string | null
  /** "<ngày>|<môn>" → mã lượt làm "Câu hỏi của ngày" của ngày đó. */
  dailyAttempts: Record<string, string>
}

export const GOAL_OPTIONS = [10, 20, 30, 50] as const
export const DEFAULT_GOAL = 20
/** Chỉ giữ số liệu của chừng này ngày gần nhất (đủ cho chuỗi ngày, không làm đầy localStorage). */
const KEEP_DAYS = 60
const STORAGE_KEY = 'quiz-study.daily'

const EMPTY: DailyState = Object.freeze({ goal: DEFAULT_GOAL, days: {}, lastSubject: null, dailyAttempts: {} })

let cache: { raw: string | null; data: DailyState } | null = null
const listeners = new Set<() => void>()

function read(): DailyState {
  const raw = readStorage()
  if (cache !== null && cache.raw === raw) return cache.data
  cache = { raw, data: parse(raw) }
  return cache.data
}

function write(change: (state: DailyState) => DailyState): void {
  const next = change(read())
  const raw = JSON.stringify(next)
  try {
    window.localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // Không lưu được (bị chặn, hết dung lượng): vẫn cập nhật trên trang đang mở.
  }
  cache = { raw: readStorage() === raw ? raw : null, data: next }
  listeners.forEach((listener) => listener())
}

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function parse(raw: string | null): DailyState {
  if (raw === null) return EMPTY
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return EMPTY
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return EMPTY
  const data = value as Record<string, unknown>
  const days: Record<string, string[]> = {}
  if (isRecord(data.days)) {
    for (const [day, keys] of Object.entries(data.days)) {
      if (DAY_PATTERN.test(day) && Array.isArray(keys)) days[day] = keys.filter((key) => typeof key === 'string')
    }
  }
  const dailyAttempts: Record<string, string> = {}
  if (isRecord(data.dailyAttempts)) {
    for (const [key, id] of Object.entries(data.dailyAttempts)) {
      if (typeof id === 'string') dailyAttempts[key] = id
    }
  }
  return {
    goal: typeof data.goal === 'number' && data.goal > 0 && data.goal <= 500 ? Math.round(data.goal) : DEFAULT_GOAL,
    days,
    lastSubject: typeof data.lastSubject === 'string' ? data.lastSubject : null,
    dailyAttempts,
  }
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Ngày theo giờ của máy, dạng YYYY-MM-DD. */
export function dayKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function previousDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return dayKey(new Date(year, month - 1, date - 1))
}

/** Ghi một câu vừa trả lời (luyện tập đã kiểm tra, hoặc thi thử đã lưu). Trả lời lại cùng câu không đếm thêm. */
export function recordAnswered(attemptId: string, questionId: number, now: Date = new Date()): void {
  const today = dayKey(now)
  const key = `${attemptId}:${questionId}`
  write((state) => {
    const list = state.days[today] ?? []
    if (list.includes(key)) return state
    const days = { ...state.days, [today]: [...list, key] }
    const oldest = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS))
    for (const day of Object.keys(days)) if (day < oldest) delete days[day]
    return { ...state, days }
  })
}

export function setGoal(goal: number): void {
  write((state) => ({ ...state, goal }))
}

export function setLastSubject(slug: string): void {
  if (read().lastSubject === slug) return
  write((state) => ({ ...state, lastSubject: slug }))
}

export function rememberDailyAttempt(slug: string, attemptId: string, now: Date = new Date()): void {
  write((state) => {
    // Chỉ giữ lượt của hôm nay: các ngày trước không cần nữa.
    const today = dayKey(now)
    const kept = Object.fromEntries(Object.entries(state.dailyAttempts).filter(([key]) => key.startsWith(`${today}|`)))
    return { ...state, dailyAttempts: { ...kept, [`${today}|${slug}`]: attemptId } }
  })
}

/** Số câu đã làm trong ngày. */
export function answeredOn(state: DailyState, day: string): number {
  return state.days[day]?.length ?? 0
}

/**
 * Chuỗi ngày học liên tiếp: đếm lùi từ hôm nay (hoặc từ hôm qua nếu hôm nay chưa làm câu nào, để chuỗi chưa mất
 * cho tới hết ngày), mỗi ngày có ít nhất một câu.
 */
export function streakOf(state: DailyState, today: string = dayKey()): number {
  let day = answeredOn(state, today) > 0 ? today : previousDay(today)
  let streak = 0
  while (answeredOn(state, day) > 0) {
    streak++
    day = previousDay(day)
  }
  return streak
}

export function dailyAttemptOf(state: DailyState, slug: string, today: string = dayKey()): string | null {
  return state.dailyAttempts[`${today}|${slug}`] ?? null
}

export function useDaily(): DailyState {
  return useSyncExternalStore(subscribe, read)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
