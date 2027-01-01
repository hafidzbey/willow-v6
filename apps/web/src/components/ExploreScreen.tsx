import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck,
  Calculator,
  Clock,
  Heart,
  RefreshCw,
  Send,
  Store,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import {
  createMoment,
  deleteMoment,
  getMiniApps,
  getMomentsFeed,
  getPaymentBalance,
  getPaymentHistory,
  launchMiniApp,
  toggleMomentLike,
  type MiniAppDto,
  type MomentPostDto,
  type PaymentBalanceDto,
  type PaymentHistoryDto,
} from '../lib/willowFeatureApi'
import { getSession } from '../lib/willowApiAdapter'

interface ExploreScreenProps {
  me: string
  onToast: (msg: string) => void
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount)
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return 'Baru saja'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(iso))
}

function pickMiniAppIcon(icon: string) {
  if (icon === 'access_time') return Clock
  if (icon === 'restaurant') return UtensilsCrossed
  if (icon === 'meeting_room') return CalendarCheck
  if (icon === 'calculate') return Calculator
  return Store
}

export function ExploreScreen({ me, onToast }: ExploreScreenProps) {
  const myUserId = getSession()?.userId ?? ''
  const [moments, setMoments] = useState<MomentPostDto[]>([])
  const [newStatus, setNewStatus] = useState('')
  const [posting, setPosting] = useState(false)

  const [balance, setBalance] = useState<PaymentBalanceDto | null>(null)
  const [history, setHistory] = useState<PaymentHistoryDto[]>([])
  const [miniApps, setMiniApps] = useState<MiniAppDto[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    const results = await Promise.allSettled([
      getMomentsFeed(20),
      getPaymentBalance(),
      getPaymentHistory(),
      getMiniApps(),
    ])
    const [mRes, bRes, hRes, aRes] = results
    if (mRes.status === 'fulfilled') setMoments(Array.isArray(mRes.value) ? mRes.value : [])
    if (bRes.status === 'fulfilled') setBalance(bRes.value)
    if (hRes.status === 'fulfilled') setHistory(Array.isArray(hRes.value) ? hRes.value : [])
    if (aRes.status === 'fulfilled') setMiniApps(Array.isArray(aRes.value) ? aRes.value : [])
    const failed = results.filter((r) => r.status === 'rejected').length
    if (failed === results.length) {
      setError('Gagal memuat data Jelajah dari server NestJS.')
    } else if (failed > 0) {
      setError(`Sebagian layanan (${failed}/${results.length}) gagal dimuat.`)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleAddStatus = async (e: FormEvent) => {
    e.preventDefault()
    const clean = newStatus.trim()
    if (!clean || posting) return
    setPosting(true)
    try {
      const created = await createMoment(clean)
      setMoments((prev) => [created, ...prev])
      setNewStatus('')
      onToast('Moment berhasil dikirim ke server API.')
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat Moment.')
    } finally {
      setPosting(false)
    }
  }

  const handleLike = async (momentId: string) => {
    try {
      await toggleMomentLike(momentId)
      const fresh = await getMomentsFeed(20)
      setMoments(Array.isArray(fresh) ? fresh : [])
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menyukai Moment.')
    }
  }

  const handleDelete = async (momentId: string) => {
    try {
      await deleteMoment(momentId)
      setMoments((prev) => prev.filter((m) => m.id !== momentId))
      onToast('Moment dihapus.')
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menghapus Moment.')
    }
  }

  const handleLaunchMiniApp = async (app: MiniAppDto) => {
    setLaunchingId(app.id)
    try {
      const launch = await launchMiniApp(app.id)
      onToast(`Sesi ${app.name} dibuat (${launch.launchSessionId.slice(0, 8)}…).`)
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal membuka Mini App.')
    } finally {
      setLaunchingId(null)
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between border-b border-willow-border px-4 pb-3 pt-4">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
            Jelajah
          </h1>
          <p className="text-[12px] text-willow-muted">
            Moments (`/v1/social`) · WillowPay (`/v1/payments`) · Mini Apps (`/v1/miniapps`)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          aria-label="Muat ulang Jelajah"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-dark hover:bg-willow-surface"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {error && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
            {error}
          </p>
        )}

        {/* WillowPay Balance (Sandbox API) */}
        <section className="rounded-3xl bg-[linear-gradient(155deg,#084C28,#0B7A3E)] p-4 text-white shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#B9F6CA]" />
              <span className="text-[13px] font-semibold">WillowPay</span>
            </div>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-semibold">
              Sandbox API (In-Memory)
            </span>
          </div>
          <p className="mt-2.5 text-[26px] font-extrabold tracking-tight">
            {balance ? balance.formattedBalance || formatIdr(balance.balance) : loading ? 'Memuat…' : '—'}
          </p>
          <p className="mt-0.5 text-[11.5px] text-white/75">
            Data dibaca dari <code>/v1/payments/balance</code>. Belum terhubung ke payment gateway bank.
          </p>
          {history.length > 0 && (
            <div className="mt-3 space-y-1.5 border-t border-white/15 pt-2.5">
              {history.slice(0, 3).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between text-[12px]">
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-white/90">
                    {tx.direction === 'CREDIT' ? (
                      <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#B9F6CA]" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-amber-200" />
                    )}
                    <span className="truncate">{tx.title}</span>
                  </span>
                  <span className="shrink-0 font-semibold">
                    {tx.direction === 'CREDIT' ? '+' : '-'}
                    {formatIdr(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Moments Feed (Server API) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-willow-ink">Moments &amp; Status Tim</h2>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
              In-Memory Staging
            </span>
          </div>

          <form onSubmit={(e) => void handleAddStatus(e)} className="flex gap-2">
            <label htmlFor="moment-input" className="sr-only">
              Tulis status Moment baru sebagai {me}
            </label>
            <input
              id="moment-input"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              placeholder={`Bagikan pembaruan, @${me}…`}
              className="min-w-0 flex-1 rounded-full border border-willow-border bg-willow-surface px-4 py-2 text-[13px] text-willow-ink outline-none focus:border-willow-primary focus:bg-white"
            />
            <button
              type="submit"
              disabled={posting || !newStatus.trim()}
              aria-label="Kirim Moment"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white hover:brightness-95 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {loading && moments.length === 0 ? (
            <p className="py-4 text-center text-[12.5px] text-willow-muted">Memuat Moments…</p>
          ) : moments.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
              Belum ada Moment di server. Tulis pembaruan pertama di atas.
            </p>
          ) : (
            <div className="space-y-2.5">
              {moments.map((m) => {
                const liked = m.likes.some((l) => l.userId === myUserId)
                const isMine = m.authorId === myUserId
                return (
                  <article
                    key={m.id}
                    className="rounded-2xl border border-willow-border bg-white p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-bold text-willow-ink">
                          {m.author?.displayName || m.author?.username || 'Pengguna'}
                        </p>
                        <p className="text-[11px] text-willow-muted">
                          {formatRelativeTime(m.createdAt)}
                        </p>
                      </div>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(m.id)}
                          aria-label="Hapus Moment"
                          className="cursor-pointer rounded-full p-1 text-willow-muted hover:bg-red-50 hover:text-willow-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {m.content && (
                      <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed text-willow-ink">
                        {m.content}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center gap-3 text-[12px] text-willow-muted">
                      <button
                        type="button"
                        onClick={() => void handleLike(m.id)}
                        className={`inline-flex cursor-pointer items-center gap-1 font-semibold ${
                          liked ? 'text-rose-600' : 'text-willow-muted hover:text-willow-ink'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''}`} />
                        <span>{m.likes.length}</span>
                      </button>
                      <span>{m.comments.length} komentar</span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/* Mini Apps Catalog (Server API) */}
        <section className="space-y-2.5 pb-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-willow-ink">Mini Apps</h2>
            <span className="rounded-full bg-willow-light px-2 py-0.5 text-[10.5px] font-semibold text-willow-dark">
              Katalog Server
            </span>
          </div>

          {loading && miniApps.length === 0 ? (
            <p className="py-4 text-center text-[12.5px] text-willow-muted">Memuat katalog…</p>
          ) : miniApps.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
              Katalog Mini Apps belum tersedia.
            </p>
          ) : (
            <div className="space-y-2">
              {miniApps.map((app) => {
                const Icon = pickMiniAppIcon(app.icon)
                return (
                  <button
                    key={app.id}
                    type="button"
                    disabled={launchingId === app.id}
                    onClick={() => void handleLaunchMiniApp(app)}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-willow-border bg-white p-3 text-left transition hover:border-willow-primary/40 hover:bg-willow-surface/60 disabled:opacity-60"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[13.5px] font-bold text-willow-ink">
                          {app.name}
                        </p>
                        <span className="shrink-0 rounded-full bg-willow-surface px-2 py-0.5 text-[10px] font-semibold text-willow-muted">
                          v{app.version}
                        </span>
                      </div>
                      <p className="truncate text-[11.5px] text-willow-muted">
                        {app.description}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
