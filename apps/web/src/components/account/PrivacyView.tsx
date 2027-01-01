import { useEffect, useState } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import { getPrivacyPrefs, savePrivacyPrefs } from '../../lib/matrixAdapter'

interface PrivacyViewProps {
  me: string
}

export function PrivacyView({ me }: PrivacyViewProps) {
  const [privateDefault, setPrivateDefault] = useState(true)
  const [privacyLoading, setPrivacyLoading] = useState(false)
  const [privacySaving, setPrivacySaving] = useState(false)
  const [privacyNotice, setPrivacyNotice] = useState('')

  useEffect(() => {
    let active = true
    setPrivacyLoading(true)
    setPrivacyNotice('')
    getPrivacyPrefs()
      .then((prefs) => {
        if (active) setPrivateDefault(prefs.privateRoomDefault)
      })
      .catch(() => {
        if (active) setPrivacyNotice('Gagal memuat preferensi privasi dari server.')
      })
      .finally(() => {
        if (active) setPrivacyLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleTogglePrivateDefault = async (next: boolean) => {
    const prev = privateDefault
    setPrivateDefault(next)
    setPrivacySaving(true)
    setPrivacyNotice('')
    try {
      await savePrivacyPrefs({ privateRoomDefault: next })
      setPrivacyNotice('Preferensi tersimpan di akun Matrix Anda.')
    } catch (err: unknown) {
      setPrivateDefault(prev)
      setPrivacyNotice(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan preferensi ke server.'
      )
    } finally {
      setPrivacySaving(false)
    }
  }

  const isHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:'

  return (
    <div className="space-y-3">
      <label
        htmlFor="privacy-private-default"
        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-willow-border p-3.5"
      >
        <div>
          <p className="text-[14px] font-semibold text-willow-ink">
            PRIVATE_ROOM Default
          </p>
          <p className="text-[12px] text-willow-muted">
            Tersimpan di akun Matrix Anda untuk mencegah AI membaca chat pribadi
          </p>
        </div>
        <input
          id="privacy-private-default"
          type="checkbox"
          checked={privateDefault}
          disabled={privacyLoading || privacySaving}
          onChange={(e) => void handleTogglePrivateDefault(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-willow-primary"
        />
      </label>

      {privacyNotice && (
        <p className="rounded-xl bg-willow-surface px-3 py-2 text-[12px] text-willow-dark">
          {privacyNotice}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-willow-border bg-willow-surface/50 p-3.5">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-willow-muted" />
          <div>
            <p className="text-[14px] font-semibold text-willow-ink">
              Verifikasi 2 Langkah (2FA)
            </p>
            <p className="text-[12px] text-willow-muted">
              Proteksi PIN/TOTP untuk @{me} belum aktif di server
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
          Segera hadir
        </span>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl bg-willow-light/60 p-3.5 text-[12.5px] text-willow-dark">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <span>
          {isHttps
            ? 'Koneksi HTTPS/TLS aktif & isolasi privasi PRIVATE_ROOM mencegah AI membaca chat pribadi.'
            : 'Koneksi lokal non-HTTPS terdeteksi. Gunakan HTTPS di produksi untuk melindungi trafik.'}{' '}
          Enkripsi E2EE penuh perangkat-ke-perangkat dijadwalkan pada tahap berikutnya.
        </span>
      </div>
    </div>
  )
}
