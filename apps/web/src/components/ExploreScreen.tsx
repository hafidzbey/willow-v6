import { useCallback, useEffect, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  Calculator,
  Clock,
  Heart,
  Play,
  QrCode,
  RefreshCw,
  Send,
  ShoppingBag,
  Store,
  Ticket,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import {
  createMoment,
  deleteMoment,
  generateQris,
  getMiniApps,
  getMomentsFeed,
  getPaymentBalance,
  getPaymentHistory,
  launchMiniApp,
  listBusinessAccounts,
  listBusinessArticles,
  listChannelVideos,
  listCommerceProducts,
  listEvents,
  listFoodMerchants,
  toggleChannelVideoLike,
  toggleMomentLike,
  type BusinessAccountDto,
  type BusinessArticleDto,
  type ChannelVideoDto,
  type CommerceProductDto,
  type FoodMerchantDto,
  type MiniAppDto,
  type MomentPostDto,
  type PartnerEventDto,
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
  const [tab, setTab] = useState<'feed' | 'channels' | 'ecosystem'>('feed')

  // Feed (Moments, Payments, MiniApps)
  const [moments, setMoments] = useState<MomentPostDto[]>([])
  const [newStatus, setNewStatus] = useState('')
  const [posting, setPosting] = useState(false)
  const [balance, setBalance] = useState<PaymentBalanceDto | null>(null)
  const [history, setHistory] = useState<PaymentHistoryDto[]>([])
  const [miniApps, setMiniApps] = useState<MiniAppDto[]>([])
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  // QRIS Generator (Sandbox API)
  const [showQris, setShowQris] = useState(false)
  const [qrisAmount, setQrisAmount] = useState('25000')
  const [qrisMerchant, setQrisMerchant] = useState('Willow Merchant')
  const [qrisDataUrl, setQrisDataUrl] = useState('')
  const [qrisBusy, setQrisBusy] = useState(false)

  // Channels
  const [videos, setVideos] = useState<ChannelVideoDto[]>([])

  // Ecosystem (Food, Events, Commerce, Business)
  const [foods, setFoods] = useState<FoodMerchantDto[]>([])
  const [events, setEvents] = useState<PartnerEventDto[]>([])
  const [products, setProducts] = useState<CommerceProductDto[]>([])
  const [bizAccounts, setBizAccounts] = useState<BusinessAccountDto[]>([])
  const [bizArticles, setBizArticles] = useState<BusinessArticleDto[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadFeed = useCallback(async () => {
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

  const loadChannels = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await listChannelVideos()
      setVideos(Array.isArray(list) ? list : [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Channels.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadEcosystem = useCallback(async () => {
    setLoading(true)
    setError('')
    const results = await Promise.allSettled([
      listFoodMerchants(),
      listEvents(),
      listCommerceProducts(),
      listBusinessAccounts(),
      listBusinessArticles(),
    ])
    const [fRes, eRes, pRes, baRes, barRes] = results
    if (fRes.status === 'fulfilled') setFoods(Array.isArray(fRes.value) ? fRes.value : [])
    if (eRes.status === 'fulfilled') setEvents(Array.isArray(eRes.value) ? eRes.value : [])
    if (pRes.status === 'fulfilled') setProducts(Array.isArray(pRes.value) ? pRes.value : [])
    if (baRes.status === 'fulfilled') setBizAccounts(Array.isArray(baRes.value) ? baRes.value : [])
    if (barRes.status === 'fulfilled') setBizArticles(Array.isArray(barRes.value) ? barRes.value : [])
    const failed = results.filter((r) => r.status === 'rejected').length
    if (failed > 0) setError(`Sebagian modul ekosistem (${failed}/${results.length}) gagal dimuat.`)
    setLoading(false)
  }, [])

  useEffect(() => {
    if (tab === 'feed') void loadFeed()
    if (tab === 'channels') void loadChannels()
    if (tab === 'ecosystem') void loadEcosystem()
  }, [tab, loadFeed, loadChannels, loadEcosystem])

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

  const handleGenerateQris = async (e: FormEvent) => {
    e.preventDefault()
    const amount = Number(qrisAmount.replace(/[^0-9]/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) {
      onToast('Masukkan nominal QRIS yang valid.')
      return
    }
    setQrisBusy(true)
    try {
      const res = await generateQris(amount, qrisMerchant)
      const url = await QRCode.toDataURL(res.qrisString, { width: 220, margin: 1 })
      setQrisDataUrl(url)
      onToast(`QRIS sandbox ${formatIdr(res.amount)} dibuat.`)
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat QRIS.')
    } finally {
      setQrisBusy(false)
    }
  }

  const handleLikeVideo = async (id: string) => {
    try {
      await toggleChannelVideoLike(id)
      await loadChannels()
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menyukai video.')
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="border-b border-willow-border px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
              Jelajah
            </h1>
            <p className="text-[12px] text-willow-muted">
              Moments, Channels, WillowPay &amp; Ekosistem API
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (tab === 'feed') void loadFeed()
              else if (tab === 'channels') void loadChannels()
              else void loadEcosystem()
            }}
            aria-label="Muat ulang Jelajah"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-dark hover:bg-willow-surface"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-willow-surface p-1">
          {([
            { id: 'feed', label: 'Feed' },
            { id: 'channels', label: 'Channels' },
            { id: 'ecosystem', label: 'Ekosistem' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`cursor-pointer rounded-full py-1.5 text-[12px] font-semibold transition ${
                tab === t.id ? 'bg-white text-willow-dark shadow-sm' : 'text-willow-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {error && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
            {error}
          </p>
        )}

        {tab === 'feed' && (
          <>
            <section className="rounded-3xl bg-[linear-gradient(155deg,#084C28,#0B7A3E)] p-4 text-white shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-[#B9F6CA]" />
                  <span className="text-[13px] font-semibold">WillowPay</span>
                </div>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-semibold">
                  Sandbox API
                </span>
              </div>
              <p className="mt-2.5 text-[26px] font-extrabold tracking-tight">
                {balance ? balance.formattedBalance || formatIdr(balance.balance) : loading ? 'Memuat…' : '—'}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-[11px] text-white/75">
                  Data <code>/v1/payments</code> (in-memory, bukan bank).
                </p>
                <button
                  type="button"
                  onClick={() => setShowQris((v) => !v)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/30"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {showQris ? 'Tutup QRIS' : 'Buat QRIS'}
                </button>
              </div>

              {showQris && (
                <form onSubmit={(e) => void handleGenerateQris(e)} className="mt-3 space-y-2 rounded-2xl bg-white p-3 text-willow-ink">
                  <input
                    value={qrisMerchant}
                    onChange={(e) => setQrisMerchant(e.target.value)}
                    placeholder="Nama merchant"
                    className="w-full rounded-xl border border-willow-border px-3 py-1.5 text-[12.5px] outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      value={qrisAmount}
                      onChange={(e) => setQrisAmount(e.target.value)}
                      inputMode="numeric"
                      placeholder="Nominal (Rp)"
                      className="min-w-0 flex-1 rounded-xl border border-willow-border px-3 py-1.5 text-[12.5px] outline-none"
                    />
                    <button
                      type="submit"
                      disabled={qrisBusy}
                      className="cursor-pointer rounded-xl bg-willow-primary px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50"
                    >
                      {qrisBusy ? '…' : 'Generate'}
                    </button>
                  </div>
                  {qrisDataUrl && (
                    <div className="flex flex-col items-center pt-1">
                      <img src={qrisDataUrl} alt="QRIS Sandbox" className="h-44 w-44 rounded-xl border border-willow-border" />
                      <p className="mt-1 text-[10.5px] text-willow-muted">Payload QRIS sandbox dari /v1/payments/qris</p>
                    </div>
                  )}
                </form>
              )}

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

              {moments.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
                  Belum ada Moment di server. Tulis pembaruan pertama di atas.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {moments.map((m) => {
                    const liked = m.likes.some((l) => l.userId === myUserId)
                    const isMine = m.authorId === myUserId
                    return (
                      <article key={m.id} className="rounded-2xl border border-willow-border bg-white p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-bold text-willow-ink">
                              {m.author?.displayName || m.author?.username || 'Pengguna'}
                            </p>
                            <p className="text-[11px] text-willow-muted">{formatRelativeTime(m.createdAt)}</p>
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

            <section className="space-y-2.5 pb-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-willow-ink">Mini Apps</h2>
                <span className="rounded-full bg-willow-light px-2 py-0.5 text-[10.5px] font-semibold text-willow-dark">
                  Katalog Server
                </span>
              </div>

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
                          <p className="truncate text-[13.5px] font-bold text-willow-ink">{app.name}</p>
                          <span className="shrink-0 rounded-full bg-willow-surface px-2 py-0.5 text-[10px] font-semibold text-willow-muted">
                            v{app.version}
                          </span>
                        </div>
                        <p className="truncate text-[11.5px] text-willow-muted">{app.description}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'channels' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-willow-ink">Video Channels</h2>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                In-Memory Staging
              </span>
            </div>
            {videos.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-willow-border p-5 text-center text-[12.5px] text-willow-muted">
                Belum ada video di /v1/social/channels/videos.
              </p>
            ) : (
              videos.map((v) => (
                <div key={v.id} className="rounded-2xl border border-willow-border bg-white p-3.5">
                  <div className="flex items-center gap-2 text-[12px] text-willow-muted">
                    <Play className="h-4 w-4 text-willow-primary" />
                    <span className="font-bold text-willow-ink">{v.title}</span>
                  </div>
                  {v.description && <p className="mt-1 text-[12.5px] text-willow-muted">{v.description}</p>}
                  <div className="mt-2 flex items-center justify-between text-[12px] text-willow-muted">
                    <span>{v.creator?.name || 'Creator'}</span>
                    <button
                      type="button"
                      onClick={() => void handleLikeVideo(v.id)}
                      className={`inline-flex cursor-pointer items-center gap-1 font-semibold ${v.isLiked ? 'text-rose-600' : ''}`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${v.isLiked ? 'fill-current' : ''}`} />
                      {v.likeCount}
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {tab === 'ecosystem' && (
          <div className="space-y-4 pb-4">
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
              Seluruh katalog di tab ini dibaca langsung dari API server (<code>/v1/ecosystem</code>, <code>/v1/commerce</code>, <code>/v1/business</code>) — penyimpanan staging in-memory.
            </p>

            <section className="space-y-2">
              <h2 className="inline-flex items-center gap-1.5 text-[14px] font-bold text-willow-ink">
                <UtensilsCrossed className="h-4 w-4 text-willow-dark" /> Food Merchants ({foods.length})
              </h2>
              {foods.length === 0 ? (
                <p className="text-[12px] text-willow-muted">Tidak ada data merchant makanan.</p>
              ) : (
                foods.map((f) => (
                  <div key={f.id} className="rounded-2xl border border-willow-border p-3">
                    <p className="text-[13.5px] font-bold text-willow-ink">{f.name}</p>
                    <p className="text-[11.5px] text-willow-muted">
                      {f.category} · ★ {f.rating} · Ongkir {formatIdr(f.deliveryFee)} · {f.estimatedDeliveryMinutes} mnt
                    </p>
                  </div>
                ))
              )}
            </section>

            <section className="space-y-2">
              <h2 className="inline-flex items-center gap-1.5 text-[14px] font-bold text-willow-ink">
                <Ticket className="h-4 w-4 text-willow-dark" /> Events ({events.length})
              </h2>
              {events.length === 0 ? (
                <p className="text-[12px] text-willow-muted">Tidak ada data event.</p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="rounded-2xl border border-willow-border p-3">
                    <p className="text-[13.5px] font-bold text-willow-ink">{ev.title}</p>
                    <p className="text-[11.5px] text-willow-muted">{ev.venue}, {ev.city} · {ev.organizer}</p>
                  </div>
                ))
              )}
            </section>

            <section className="space-y-2">
              <h2 className="inline-flex items-center gap-1.5 text-[14px] font-bold text-willow-ink">
                <ShoppingBag className="h-4 w-4 text-willow-dark" /> Produk Commerce ({products.length})
              </h2>
              {products.length === 0 ? (
                <p className="text-[12px] text-willow-muted">Belum ada produk commerce.</p>
              ) : (
                products.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-willow-border p-3">
                    <p className="text-[13.5px] font-bold text-willow-ink">{p.title}</p>
                    <p className="text-[11.5px] text-willow-muted">
                      {formatIdr(p.minPrice)} · Stok {p.totalStock}
                    </p>
                  </div>
                ))
              )}
            </section>

            <section className="space-y-2">
              <h2 className="inline-flex items-center gap-1.5 text-[14px] font-bold text-willow-ink">
                <Building2 className="h-4 w-4 text-willow-dark" /> Akun Bisnis ({bizAccounts.length}) &amp; Artikel ({bizArticles.length})
              </h2>
              {bizAccounts.length === 0 && bizArticles.length === 0 ? (
                <p className="text-[12px] text-willow-muted">Belum ada akun atau artikel bisnis.</p>
              ) : (
                <>
                  {bizAccounts.map((b) => (
                    <div key={b.id} className="rounded-2xl border border-willow-border p-3">
                      <p className="text-[13.5px] font-bold text-willow-ink">{b.name}</p>
                      <p className="text-[11.5px] text-willow-muted">{b.category}</p>
                    </div>
                  ))}
                  {bizArticles.map((art) => (
                    <div key={art.id} className="rounded-2xl border border-willow-border p-3">
                      <p className="text-[13.5px] font-bold text-willow-ink">{art.title}</p>
                      {art.summary && <p className="text-[11.5px] text-willow-muted">{art.summary}</p>}
                    </div>
                  ))}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
