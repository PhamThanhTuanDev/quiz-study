import { useId } from 'react'
import ProgressBar from '../components/ProgressBar'
import { answeredOn, dayKey, GOAL_OPTIONS, setGoal, streakOf, type DailyState } from '../services/dailyStore'

/**
 * Dải "hôm nay" dưới thanh trên (D-061): số câu đã làm so với mục tiêu, chuỗi ngày học liên tiếp, đổi mục tiêu.
 * Mọi số liệu lấy từ trình duyệt này.
 */
export default function TodayBar({ daily }: { daily: DailyState }) {
  const goalId = useId()
  const today = dayKey()
  const done = answeredOn(daily, today)
  const streak = streakOf(daily, today)
  const reached = done >= daily.goal
  return (
    <div className="bg-nav-raised text-sm text-nav-text">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 sm:px-6">
        <p className="flex items-center gap-2">
          <span aria-hidden="true">🎯</span>
          <span>
            Hôm nay <strong className="text-white tabular-nums">{done}/{daily.goal}</strong> câu
          </span>
        </p>
        <ProgressBar value={Math.min(done, daily.goal)} max={daily.goal} label="Mục tiêu hôm nay" tone="light" className="w-24 sm:w-36" />
        <p className="text-nav-text">{reached ? 'Đã đạt mục tiêu hôm nay!' : `Còn ${daily.goal - done} câu`}</p>
        <p className="flex items-center gap-1.5" title="Số ngày liên tiếp có làm bài">
          <span aria-hidden="true">🔥</span>
          <span>
            <strong className="text-white tabular-nums">{streak}</strong> ngày liên tiếp
          </span>
        </p>
        <p className="ml-auto flex items-center gap-2">
          <label htmlFor={goalId}>Mục tiêu</label>
          <select
            id={goalId}
            value={daily.goal}
            onChange={(event) => setGoal(Number(event.target.value))}
            className="min-h-9 rounded-md border border-white/20 bg-nav px-2 text-white"
          >
            {[...new Set([...GOAL_OPTIONS, daily.goal])]
              .sort((a, b) => a - b)
              .map((goal) => (
                <option key={goal} value={goal}>
                  {goal} câu/ngày
                </option>
              ))}
          </select>
        </p>
      </div>
    </div>
  )
}
