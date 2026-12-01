import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import AsyncContent from '../components/AsyncContent'
import Breadcrumbs from '../components/Breadcrumbs'
import Button from '../components/Button'
import EmptyState from '../components/EmptyState'
import RichText from '../components/RichText'
import ShortcutHint from '../components/ShortcutHint'
import { useAsync } from '../hooks/useAsync'
import { useHotkey } from '../hooks/useHotkey'
import { setLastSubject } from '../services/dailyStore'
import { getSubjectReference } from '../services/learningService'
import { referenceKey, setRemembered, useSubjectProgress } from '../services/progressStore'
import { filterEntries, type FlatEntry } from '../services/referenceSearch'
import type { SubjectReference } from '../types/learning'
import NotFoundPage from './NotFoundPage'

type View = 'table' | 'cards'

/**
 * Bảng tra cứu của môn (D-059), ví dụ lệnh Kali Linux: tìm nhanh theo tên lệnh / mô tả (không cần gõ dấu),
 * lọc theo nhóm, và học thuộc bằng thẻ ghi nhớ lật được, đánh dấu "Đã nhớ" (lưu trên trình duyệt này, D-060).
 */
export default function ReferencePage() {
  const { slug = '' } = useParams()
  const load = useCallback((signal: AbortSignal) => getSubjectReference(slug, signal), [slug])
  const { state, reload } = useAsync(load)

  if (state.kind === 'error' && state.status === 404) {
    return <NotFoundPage title="Không tìm thấy môn học" message={state.message} />
  }
  return (
    <AsyncContent state={state} onRetry={reload} loadingMessage="Đang tải bảng tra cứu…" errorTitle="Không tải được bảng tra cứu">
      {(reference) => <ReferenceContent reference={reference} />}
    </AsyncContent>
  )
}

function ReferenceContent({ reference }: { reference: SubjectReference }) {
  const searchId = useId()
  const [view, setView] = useState<View>('table')
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const progress = useSubjectProgress(reference.subjectSlug)
  useEffect(() => setLastSubject(reference.subjectSlug), [reference.subjectSlug])
  const remembered = useMemo(() => new Set(progress.remembered), [progress.remembered])

  const entries = useMemo(
    () =>
      reference.groups.flatMap((g) =>
        g.entries.map((entry): FlatEntry => ({ ...entry, group: g.title, key: referenceKey(g.title, entry.term) })),
      ),
    [reference.groups],
  )
  const filtered = useMemo(() => filterEntries(entries, query, group), [entries, query, group])
  const rememberedCount = entries.filter((entry) => remembered.has(entry.key)).length

  if (entries.length === 0) {
    return (
      <div className="space-y-6">
        <BackLink reference={reference} />
        <EmptyState title="Môn này chưa có bảng tra cứu" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <title>{`Tra cứu: ${reference.subjectName} · Quiz Study`}</title>
      <BackLink reference={reference} />
      <header>
        <span className="rounded-md bg-primary-soft px-2.5 py-1 text-sm font-medium text-primary">Tra cứu</span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Bảng tra cứu & thẻ ghi nhớ</h1>
        <p className="mt-1 text-muted">
          {entries.length} mục · đã nhớ {rememberedCount}/{entries.length}
        </p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-canvas"
          role="progressbar"
          aria-label="Mục đã nhớ"
          aria-valuemin={0}
          aria-valuemax={entries.length}
          aria-valuenow={rememberedCount}
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${(rememberedCount / entries.length) * 100}%` }} />
        </div>
      </header>

      <div role="group" aria-label="Cách xem" className="inline-flex rounded-lg border border-line bg-surface p-1">
        {(
          [
            ['table', 'Bảng tra cứu'],
            ['cards', 'Thẻ ghi nhớ'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className={`min-h-10 rounded-md px-4 text-sm font-medium ${
              view === value ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor={searchId} className="text-sm font-medium">
            Tìm lệnh / mô tả
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ví dụ: nmap, quét cổng, mat khau…"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 focus:border-primary focus:outline-none"
          />
        </div>
        {/* Điện thoại: một hàng cuộn ngang, để thẻ ghi nhớ không bị đẩy xuống dưới màn hình. */}
        <div role="group" aria-label="Lọc theo nhóm" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <GroupChip label="Tất cả" active={group === null} onClick={() => setGroup(null)} />
          {reference.groups.map((g) => (
            <GroupChip key={g.title} label={g.title} active={group === g.title} onClick={() => setGroup(g.title)} />
          ))}
        </div>
        <p className="text-sm text-muted" role="status">
          {filtered.length === entries.length ? `${entries.length} mục` : `Tìm thấy ${filtered.length}/${entries.length} mục`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Không có mục nào khớp" description="Thử từ khoá ngắn hơn, hoặc chọn nhóm “Tất cả”." />
      ) : view === 'table' ? (
        <ReferenceTable entries={filtered} remembered={remembered} slug={reference.subjectSlug} />
      ) : (
        // key: đổi bộ lọc thì bắt đầu lại từ thẻ đầu.
        <Flashcards key={`${query}\u0000${group}`} entries={filtered} remembered={remembered} slug={reference.subjectSlug} />
      )}
    </div>
  )
}

function BackLink({ reference }: { reference: SubjectReference }) {
  return <Breadcrumbs items={[{ label: reference.subjectName, to: `/subjects/${reference.subjectSlug}` }, { label: 'Tra cứu' }]} />
}

function GroupChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-9 shrink-0 rounded-full border px-3 text-sm whitespace-nowrap ${
        active ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line bg-surface text-muted hover:border-primary'
      }`}
    >
      {label}
    </button>
  )
}

interface EntryListProps {
  entries: FlatEntry[]
  remembered: ReadonlySet<string>
  slug: string
}

function ReferenceTable({ entries, remembered, slug }: EntryListProps) {
  const groups = groupBy(entries)
  return (
    <div className="space-y-6">
      {groups.map(([title, items]) => (
        <section key={title} aria-label={title}>
          <h2 className="text-lg font-semibold">{title}</h2>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {items.map((entry) => {
              const isRemembered = remembered.has(entry.key)
              return (
                <li key={entry.key} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-start sm:gap-4">
                  <code className="font-mono text-sm font-semibold break-words text-primary">{entry.term}</code>
                  <div className="min-w-0 space-y-2 text-sm">
                    <p>
                      <RichText text={entry.description} />
                    </p>
                    {entry.example && (
                      <pre className="overflow-x-auto rounded-md bg-code-bg px-3 py-2 text-xs text-code-text">
                        <code className="font-mono">{entry.example}</code>
                      </pre>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-pressed={isRemembered}
                    aria-label={`${isRemembered ? 'Đã nhớ' : 'Đánh dấu đã nhớ'}: ${entry.term}`}
                    onClick={() => setRemembered(slug, entry.key, !isRemembered)}
                    className={`min-h-9 justify-self-start rounded-full border px-3 text-xs font-medium whitespace-nowrap ${
                      isRemembered ? 'border-success bg-success-soft text-success' : 'border-line text-muted hover:border-success'
                    }`}
                  >
                    {isRemembered ? '✓ Đã nhớ' : 'Đã nhớ?'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/**
 * Thẻ ghi nhớ: mặt trước là mô tả (hoặc tên lệnh, tuỳ chọn), bấm để lật xem mặt sau. "Đã nhớ" đánh dấu rồi sang
 * thẻ sau; mặc định chỉ ôn thẻ chưa nhớ. ← → chuyển thẻ.
 */
function Flashcards({ entries, remembered, slug }: EntryListProps) {
  const [onlyNew, setOnlyNew] = useState(true)
  const [frontIsTerm, setFrontIsTerm] = useState(false)
  const [order, setOrder] = useState<string[]>(() => entries.map((entry) => entry.key))
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)

  const byKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries])
  // Danh sách chốt khi bắt đầu (hoặc xáo / đổi lựa chọn), để thẻ vừa "Đã nhớ" không làm nhảy vị trí thẻ đang xem.
  const [deck, setDeck] = useState<string[]>(() => order.filter((key) => !onlyNew || !remembered.has(key)))
  const rebuild = (nextOrder: string[], nextOnlyNew: boolean) => {
    setDeck(nextOrder.filter((key) => !nextOnlyNew || !remembered.has(key)))
    setIndex(0)
    setFlipped(false)
  }

  const total = deck.length
  const current = total > 0 ? byKey.get(deck[Math.min(index, total - 1)]) : undefined
  const go = (next: number) => {
    setIndex(Math.min(Math.max(next, 0), Math.max(total - 1, 0)))
    setFlipped(false)
  }
  useHotkey('ArrowLeft', () => go(index - 1), total > 0)
  useHotkey('ArrowRight', () => go(index + 1), total > 0)

  const mark = (value: boolean) => {
    if (!current) return
    setRemembered(slug, current.key, value)
    if (index < total - 1) go(index + 1)
    else setFlipped(false)
  }

  const finished = total > 0 && index === total - 1 && current !== undefined && remembered.has(current.key)

  return (
    <section aria-label="Thẻ ghi nhớ" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="inline-flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={onlyNew}
            onChange={(event) => {
              setOnlyNew(event.target.checked)
              rebuild(order, event.target.checked)
            }}
            className="size-4 accent-primary"
          />
          Chỉ ôn thẻ chưa nhớ
        </label>
        <label className="inline-flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={frontIsTerm}
            onChange={(event) => {
              setFrontIsTerm(event.target.checked)
              setFlipped(false)
            }}
            className="size-4 accent-primary"
          />
          Mặt trước là lệnh (đoán ý nghĩa)
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            const shuffled = shuffle(order)
            setOrder(shuffled)
            rebuild(shuffled, onlyNew)
          }}
        >
          Xáo thẻ
        </Button>
      </div>

      {current === undefined ? (
        <EmptyState
          title="Bạn đã nhớ hết các thẻ ở đây"
          description="Bỏ chọn “Chỉ ôn thẻ chưa nhớ” để ôn lại cả những thẻ đã nhớ."
        />
      ) : (
        <>
          <p className="text-sm text-muted" aria-live="polite">
            Thẻ {Math.min(index, total - 1) + 1}/{total} · {current.group}
          </p>
          <button
            type="button"
            onClick={() => setFlipped((value) => !value)}
            aria-label={flipped ? 'Mặt sau của thẻ, bấm để lật lại' : 'Mặt trước của thẻ, bấm để lật xem đáp án'}
            className="group block w-full text-left [perspective:1200px]"
          >
            <div
              className={`grid transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${
                flipped ? '[transform:rotateY(180deg)]' : ''
              }`}
            >
              <CardFace hidden={flipped} label={frontIsTerm ? 'Lệnh này dùng để làm gì?' : 'Lệnh nào?'}>
                {frontIsTerm ? (
                  <code className="font-mono text-xl font-semibold break-words text-primary sm:text-2xl">{current.term}</code>
                ) : (
                  <p className="text-lg sm:text-xl">
                    <RichText text={current.description} />
                  </p>
                )}
              </CardFace>
              <CardFace back hidden={!flipped} label="Đáp án">
                {frontIsTerm ? (
                  <p className="text-lg sm:text-xl">
                    <RichText text={current.description} />
                  </p>
                ) : (
                  <code className="font-mono text-xl font-semibold break-words text-primary sm:text-2xl">{current.term}</code>
                )}
                {current.example && (
                  <pre className="mt-3 overflow-x-auto rounded-md bg-code-bg px-3 py-2 text-sm text-code-text">
                    <code className="font-mono">{current.example}</code>
                  </pre>
                )}
              </CardFace>
            </div>
          </button>
          <p className="text-center text-xs text-muted">Bấm vào thẻ (hoặc Enter / Space) để lật</p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ShortcutHint keys="←">
              <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0} aria-keyshortcuts="ArrowLeft">
                ← Thẻ trước
              </Button>
            </ShortcutHint>
            <div className="flex flex-wrap gap-2">
              {remembered.has(current.key) ? (
                <Button variant="secondary" onClick={() => mark(false)}>
                  Bỏ “đã nhớ”
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => go(index + 1)} disabled={index === total - 1}>
                    Chưa nhớ
                  </Button>
                  <Button onClick={() => mark(true)}>✓ Đã nhớ</Button>
                </>
              )}
            </div>
            <ShortcutHint keys="→">
              <Button variant="secondary" onClick={() => go(index + 1)} disabled={index === total - 1} aria-keyshortcuts="ArrowRight">
                Thẻ sau →
              </Button>
            </ShortcutHint>
          </div>
          {finished && (
            <p role="status" className="rounded-lg border border-success bg-success-soft p-3 text-sm text-success">
              Hết bộ thẻ! Bấm “Xáo thẻ” để ôn lại các thẻ còn chưa nhớ.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function CardFace({ back = false, hidden, label, children }: { back?: boolean; hidden: boolean; label: string; children: ReactNode }) {
  return (
    <div
      aria-hidden={hidden}
      className={`flex min-h-56 flex-col justify-center rounded-2xl border p-6 shadow-sm [backface-visibility:hidden] [grid-area:1/1] ${
        back ? 'border-success bg-success-soft [transform:rotateY(180deg)]' : 'border-line-strong bg-surface group-hover:border-primary'
      }`}
    >
      <p className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
      {children}
    </div>
  )
}

function groupBy(entries: FlatEntry[]): [string, FlatEntry[]][] {
  const groups = new Map<string, FlatEntry[]>()
  for (const entry of entries) {
    const list = groups.get(entry.group)
    if (list) list.push(entry)
    else groups.set(entry.group, [entry])
  }
  return [...groups]
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
