import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Ban, RefreshCw, Search, ShieldCheck, UserCheck } from 'lucide-react'
import { searchUsers, type DirectoryUser } from '../../lib/willowApiAdapter'
import {
  blockContact,
  getContactConsent,
  grantContactConsent,
  listContacts,
  revokeContactConsent,
  unblockContact,
  type ContactMatchDto,
} from '../../lib/willowFeatureApi'

export function ContactsView() {
  const [contacts, setContacts] = useState<ContactMatchDto[]>([])
  const [consentGranted, setConsentGranted] = useState(false)
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState<DirectoryUser[]>([])
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [consentRes, listRes] = await Promise.allSettled([
        getContactConsent(),
        listContacts(),
      ])
      if (consentRes.status === 'fulfilled') setConsentGranted(Boolean(consentRes.value.granted))
      if (listRes.status === 'fulfilled') setContacts(Array.isArray(listRes.value) ? listRes.value : [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat kontak.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleToggleConsent = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (consentGranted) {
        await revokeContactConsent()
        setConsentGranted(false)
        setContacts([])
        setNotice('Izin penemuan kontak dicabut & data cocok dihapus dari server.')
      } else {
        await grantContactConsent()
        setConsentGranted(true)
        setNotice('Izin penemuan kontak aktif.')
        await load()
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah izin kontak.')
    } finally {
      setBusy(false)
    }
  }

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault()
    const clean = query.trim()
    if (!clean) return
    setError('')
    try {
      const found = await searchUsers(clean)
      setSearchResults(found)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mencari pengguna.')
    }
  }

  const handleToggleBlock = async (userId: string) => {
    setError('')
    const isBlocked = blockedIds.has(userId)
    try {
      if (isBlocked) {
        await unblockContact(userId)
        setBlockedIds((prev) => {
          const next = new Set(prev)
          next.delete(userId)
          return next
        })
        setNotice('Blokir pengguna dibuka.')
      } else {
        await blockContact(userId)
        setBlockedIds((prev) => new Set(prev).add(userId))
        setNotice('Pengguna diblokir di server.')
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status blokir.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
          PostgreSQL Live
        </span>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Muat ulang kontak"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-willow-border text-willow-dark hover:bg-willow-surface"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex items-start justify-between gap-2 rounded-2xl border border-willow-border bg-willow-surface/60 p-3.5">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-willow-dark" />
          <div>
            <p className="text-[13px] font-bold text-willow-ink">Izin Penemuan Kontak</p>
            <p className="text-[11.5px] text-willow-muted">
              {consentGranted
                ? 'Aktif — kontak tercocok disimpan terenkripsi/hash.'
                : 'Nonaktif — mencabut izin menghapus data pencocokan.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleToggleConsent()}
          className={`shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-semibold ${
            consentGranted
              ? 'border border-willow-border bg-white text-willow-ink'
              : 'bg-willow-dark text-white'
          }`}
        >
          {consentGranted ? 'Cabut' : 'Aktifkan'}
        </button>
      </div>

      <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-willow-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari username atau nama…"
            className="w-full rounded-full border border-willow-border bg-willow-surface py-2 pl-9 pr-3 text-[13px] outline-none focus:border-willow-primary focus:bg-white"
          />
        </div>
        <button
          type="submit"
          className="cursor-pointer rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white"
        >
          Cari
        </button>
      </form>

      {notice && <p className="rounded-xl bg-willow-light/60 px-3 py-2 text-[12px] text-willow-dark">{notice}</p>}
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[12px] text-willow-danger">{error}</p>}

      {searchResults.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
            Hasil Pencarian ({searchResults.length})
          </p>
          {searchResults.map((u) => {
            const blocked = blockedIds.has(u.userId)
            return (
              <div key={u.userId} className="flex items-center justify-between gap-2 rounded-2xl border border-willow-border p-3">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-bold text-willow-ink">{u.displayName}</p>
                  {u.username && <p className="text-[11.5px] text-willow-muted">@{u.username}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleBlock(u.userId)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-semibold ${
                    blocked
                      ? 'border border-willow-border bg-white text-willow-ink'
                      : 'bg-red-50 text-willow-danger'
                  }`}
                >
                  {blocked ? <UserCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                  {blocked ? 'Buka Blokir' : 'Blokir'}
                </button>
              </div>
            )
          })}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
          Kontak Tercocok ({contacts.length})
        </p>
        {contacts.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
            Belum ada kontak yang dicocokkan.
          </p>
        ) : (
          contacts.map((c) => (
            <div key={c.userId} className="flex items-center justify-between rounded-2xl border border-willow-border p-3">
              <div>
                <p className="text-[13.5px] font-bold text-willow-ink">{c.displayName}</p>
                {c.username && <p className="text-[11.5px] text-willow-muted">@{c.username}</p>}
              </div>
              <button
                type="button"
                onClick={() => void handleToggleBlock(c.userId)}
                className="cursor-pointer rounded-full bg-red-50 px-3 py-1 text-[11.5px] font-semibold text-willow-danger"
              >
                {blockedIds.has(c.userId) ? 'Buka' : 'Blokir'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
