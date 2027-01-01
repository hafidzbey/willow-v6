import { useEffect, useState } from 'react'
import { CheckCircle2, Laptop, QrCode, ShieldAlert, X } from 'lucide-react'
import { requestMatrixLoginToken } from '../lib/matrixAdapter'

interface QrApproveModalProps {
  codeOrId: string
  me: string
  onClose: () => void
  onApproved?: () => void
}

interface InspectedChallenge {
  challengeId: string
  pairCode: string
  deviceLabel: string
  status: string
  expiresAt: number
}

export function QrApproveModal({
  codeOrId,
  me,
  onClose,
  onApproved,
}: QrApproveModalProps) {
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState('')
  const [challenge, setChallenge] = useState<InspectedChallenge | null>(null)
  const [remainingSec, setRemainingSec] = useState(0)
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetch(`/api/auth/qr/inspect/${encodeURIComponent(codeOrId)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(data?.error || 'Kode QR tidak ditemukan atau sudah kedaluwarsa.')
        }
        return data as InspectedChallenge
      })
      .then((data) => {
        if (!active) return
        setChallenge(data)
        setRemainingSec(Math.max(0, Math.ceil((data.expiresAt - Date.now()) / 1000)))
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Gagal memeriksa kode QR Willow.'
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [codeOrId])

  useEffect(() => {
    if (!challenge || approved) return
    const timer = window.setInterval(() => {
      const sec = Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000))
      setRemainingSec(sec)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [challenge, approved])

  const formatPairCode = (code: string) =>
    code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code

  const handleApprove = async () => {
    if (!challenge || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const { loginToken, homeserverUrl, userId } = await requestMatrixLoginToken()
      const res = await fetch('/api/auth/qr/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codeOrId: challenge.challengeId,
          loginToken,
          homeserverUrl,
          userId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal menyetujui login QR.')
      }
      setApproved(true)
      onApproved?.()
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal membuat token login perangkat baru.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (challenge && !submitting) {
      setSubmitting(true)
      await fetch('/api/auth/qr/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codeOrId: challenge.challengeId }),
      }).catch(() => {})
      setSubmitting(false)
    }
    onClose()
  }

  const expired = Boolean(challenge && remainingSec <= 0 && !approved)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111B15]/45 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-t-[24px] bg-white p-5 shadow-2xl md:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-willow-light text-willow-dark">
              <QrCode className="h-5 w-5" />
            </span>
            <h3 className="text-[17px] font-bold text-willow-ink">
              Tautkan Perangkat QR Willow
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-willow-surface text-willow-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <p className="py-8 text-center text-[13.5px] text-willow-muted">
            Memeriksa kode QR Willow…
          </p>
        )}

        {!loading && approved && (
          <div className="space-y-4 py-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-willow-light text-willow-primary">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <p className="text-[17px] font-bold text-willow-ink">
                Perangkat Berhasil Ditautkan!
              </p>
              <p className="mt-1 text-[13px] text-willow-muted">
                Perangkat <b>{challenge?.deviceLabel}</b> sekarang otomatis masuk sebagai{' '}
                <b>@{me}</b>.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full cursor-pointer rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white"
            >
              Selesai
            </button>
          </div>
        )}

        {!loading && !approved && error && !challenge && (
          <div className="space-y-4 py-3 text-center">
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-[13px] font-medium text-willow-danger">
              {error}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full cursor-pointer rounded-full border border-willow-border bg-white py-2.5 text-[14px] font-semibold text-willow-ink"
            >
              Tutup
            </button>
          </div>
        )}

        {!loading && !approved && challenge && (
          <div className="space-y-3.5">
            <div className="flex items-center gap-3 rounded-2xl border border-willow-border bg-willow-surface p-3.5">
              <Laptop className="h-7 w-7 shrink-0 text-willow-primary" />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-bold text-willow-ink">
                  {challenge.deviceLabel}
                </p>
                <p className="text-[12px] text-willow-muted">
                  Kode Tautan:{' '}
                  <span className="font-mono font-bold text-willow-dark">
                    {formatPairCode(challenge.pairCode)}
                  </span>{' '}
                  · {expired ? 'Kedaluwarsa' : `Sisa ${remainingSec} dtk`}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 p-3 text-[12px] text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Anda akan menautkan perangkat ini ke akun <b>@{me}</b>. Hanya setujui jika
                Anda sendiri yang memindai QR Willow ini.
              </span>
            </div>

            <label
              htmlFor="qr-approve-confirm"
              className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-[12px] text-amber-950"
            >
              <input
                id="qr-approve-confirm"
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-willow-dark"
              />
              <span>
                Saya yakin perangkat di atas adalah milik saya dan saya sendiri yang
                memindai QR Willow ini.
              </span>
            </label>

            {error && (
              <p className="rounded-2xl bg-red-50 px-3.5 py-2 text-[12.5px] font-medium text-willow-danger">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleReject()}
                className="cursor-pointer rounded-full border border-willow-border bg-white py-3 text-[14px] font-semibold text-willow-ink hover:bg-willow-surface disabled:opacity-50"
              >
                Tolak
              </button>
              <button
                type="button"
                disabled={submitting || expired || challenge.status !== 'pending' || !confirmed}
                onClick={() => void handleApprove()}
                className="cursor-pointer rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-50"
              >
                {submitting ? 'Memproses…' : 'Setujui Login'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
