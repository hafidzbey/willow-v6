import { useEffect, useState } from 'react'
import { CheckCircle2, Laptop, QrCode, ShieldAlert, X } from 'lucide-react'
import {
  approveQrChallenge,
  inspectQrChallenge,
  rejectQrChallenge,
  type QrInspectDto,
} from '../lib/willowApiAdapter'

interface QrApproveModalProps {
  codeOrId: string
  me: string
  onClose: () => void
  onApproved?: () => void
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
  const [challenge, setChallenge] = useState<QrInspectDto | null>(null)
  const [remainingSec, setRemainingSec] = useState(0)
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    inspectQrChallenge(codeOrId)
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
            : 'Kode QR tidak ditemukan atau sudah kedaluwarsa.'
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

  const formatRequestTime = (ts?: number) => {
    if (!ts) return ''
    try {
      return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  }

  const handleApprove = async () => {
    if (!challenge || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await approveQrChallenge(challenge.challengeId)
      setApproved(true)
      onApproved?.()
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyetujui login perangkat baru.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (challenge && !submitting) {
      setSubmitting(true)
      await rejectQrChallenge(challenge.challengeId).catch(() => {})
      setSubmitting(false)
    }
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[380px] rounded-[24px] bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-[16px] font-bold text-willow-ink">
                Konfirmasi Login QR Willow
              </h3>
              <p className="text-[12px] text-willow-muted">Akun @{me}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-willow-muted hover:bg-willow-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <p className="py-8 text-center text-[13px] text-willow-muted">
            Memeriksa permintaan login QR…
          </p>
        )}

        {!loading && error && !challenge && (
          <div className="mt-4 space-y-3 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-willow-danger">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <p className="text-[13.5px] text-willow-ink">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-2.5 text-[14px] font-semibold text-white"
            >
              Tutup
            </button>
          </div>
        )}

        {!loading && approved && (
          <div className="mt-4 space-y-3 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-willow-light text-willow-dark">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h4 className="text-[16px] font-bold text-willow-ink">
              Perangkat Berhasil Ditautkan
            </h4>
            <p className="text-[13px] text-willow-muted">
              Perangkat <b>{challenge?.deviceLabel}</b> sekarang masuk ke akun Anda.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-2.5 text-[14px] font-semibold text-white"
            >
              Selesai
            </button>
          </div>
        )}

        {!loading && challenge && !approved && (
          <div className="mt-4 space-y-3.5">
            <div className="flex items-start gap-3 rounded-2xl border border-willow-border bg-willow-surface/70 p-3.5">
              <Laptop className="mt-0.5 h-6 w-6 shrink-0 text-willow-primary" />
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-[14px] font-bold text-willow-ink">
                  {challenge.deviceLabel}
                </p>
                {challenge.userAgent && (
                  <p className="truncate text-[12px] text-willow-muted">
                    Browser/OS: {challenge.userAgent}
                  </p>
                )}
                <p className="text-[12px] text-willow-muted">
                  Kode: <b className="font-mono text-willow-ink">{formatPairCode(challenge.pairCode)}</b>
                  {' · '}IP {challenge.ip || 'tidak diketahui'}
                </p>
                {challenge.createdAt && formatRequestTime(challenge.createdAt) && (
                  <p className="text-[11.5px] text-willow-muted">
                    Diminta pukul {formatRequestTime(challenge.createdAt)}
                  </p>
                )}
                <p className="pt-0.5 text-[11.5px] font-medium text-willow-dark">
                  {remainingSec > 0 ? `Berlaku ${remainingSec} detik` : 'Kode kedaluwarsa'}
                </p>
              </div>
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
                Saya yakin perangkat di atas milik saya dan bukan QR/kode yang dikirim
                orang lain lewat chat.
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
                className="cursor-pointer rounded-full border border-willow-border bg-white py-2.5 text-[13.5px] font-semibold text-willow-ink hover:bg-willow-surface disabled:opacity-50"
              >
                Tolak
              </button>
              <button
                type="button"
                disabled={submitting || !confirmed || remainingSec <= 0}
                onClick={() => void handleApprove()}
                className="cursor-pointer rounded-full bg-willow-primary py-2.5 text-[13.5px] font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Menautkan…' : 'Setujui Login'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
