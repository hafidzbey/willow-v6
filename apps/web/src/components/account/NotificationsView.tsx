import { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItemDto,
} from '../../lib/willowFeatureApi'

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function NotificationsView() {
  const [items, setItems] = useState<NotificationItemDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await listNotifications()
      setItems(Array.isArray(list) ? list : [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat notifikasi.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const unreadCount = items.filter((n) => !n.read).length

  const handleMarkAll = async () => {
    if (busy || unreadCount === 0) return
    setBusy(true)
    try {
      await markAllNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, read: true })))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menandai semua dibaca.')
    } finally {
      setBusy(false)
    }
  }

  const handleMarkOne = async (id: string) => {
    try {
      await markNotificationRead(id)
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui notifikasi.')
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
          PostgreSQL Live · {unreadCount} belum dibaca
        </span>
        <div className="flex items-center gap-1.5">
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleMarkAll()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-willow-dark px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Tandai semua
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Muat ulang notifikasi"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-willow-border text-willow-dark hover:bg-willow-surface"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12px] text-willow-danger">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-willow-muted">Memuat notifikasi…</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-willow-border py-10 text-center text-[13px] text-willow-muted">
          <Bell className="mx-auto mb-2 h-6 w-6 opacity-50" />
          Belum ada notifikasi di server.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                if (!n.read) void handleMarkOne(n.id)
              }}
              className={`w-full cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                n.read
                  ? 'border-willow-border bg-white'
                  : 'border-willow-primary/40 bg-willow-light/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13.5px] font-bold text-willow-ink">{n.title}</p>
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-willow-primary" />}
              </div>
              <p className="mt-0.5 text-[12.5px] text-willow-muted">{n.body}</p>
              <p className="mt-1.5 text-[11px] text-willow-muted">{formatTime(n.at)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
