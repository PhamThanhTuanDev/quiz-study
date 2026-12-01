import { Link, NavLink, Outlet } from 'react-router'
import BackToTop from '../components/BackToTop'
import OfflineBanner from '../components/OfflineBanner'
import { useDaily } from '../services/dailyStore'
import { navItems } from './navigation'
import ThemeToggle from './ThemeToggle'
import TodayBar from './TodayBar'

const MAIN_CONTENT_ID = 'main-content'

/**
 * Khung chung (D-062): thanh trên tối (logo, điều hướng, chuỗi ngày học), dải "hôm nay" với mục tiêu số câu,
 * nội dung trên nền xám lạnh.
 */
export default function MainLayout() {
  const daily = useDaily()
  return (
    <div className="flex min-h-dvh flex-col">
      {/* Ẩn cho tới khi được focus bằng phím Tab: giúp người dùng bàn phím nhảy thẳng vào nội dung. */}
      <a
        href={`#${MAIN_CONTENT_ID}`}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:shadow-md"
      >
        Bỏ qua điều hướng
      </a>

      <header className="bg-nav text-nav-text">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 sm:flex-nowrap sm:px-6">
          <Link to="/" className="flex min-h-14 items-center gap-2.5 text-lg font-bold text-white">
            <Logo />
            Quiz Study
          </Link>

          <nav aria-label="Điều hướng chính" className="order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 sm:order-none sm:mx-0 sm:w-auto sm:px-0">
            <ul className="flex gap-1 pb-2 sm:pb-0">
              {navItems(daily.lastSubject).map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      'inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap sm:text-base ' +
                      (isActive ? 'bg-white/10 text-white' : 'hover:text-white')
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <ThemeToggle />
        </div>
      </header>
      <TodayBar daily={daily} />

      <OfflineBanner />

      {/* tabIndex={-1}: cho phép link "Bỏ qua điều hướng" chuyển focus vào đây. */}
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none sm:px-6 sm:py-10"
      >
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted sm:px-6">Quiz Study · tiến độ lưu trên trình duyệt này</p>
      </footer>

      <BackToTop />
    </div>
  )
}

/** Dấu nhận diện của Quiz Study: chữ Q trên ô vuông bo góc. Chỉ để trang trí. */
function Logo() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-progress-from to-progress-to text-base font-extrabold text-white"
    >
      Q
    </span>
  )
}
