import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import jsQR from 'jsqr'
import {
  ArrowLeft,
  Clock,
  CreditCard,
  Laptop,
  Lock,
  Palette,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  getMatrixDevices,
  getPrivacyPrefs,
  savePrivacyPrefs,
} from '../lib/matrixAdapter'
import { validateQrInput } from '../lib/qrValidation'
import type { MatrixDeviceInfo } from '../types'
import { QrApproveModal } from './QrApproveModal'

export type AccountSubView =
  | null
  | 'billing'
  | 'checkout'
  | 'payment-status'
  | 'privacy'
  | 'devices'
  | 'appearance'

interface AccountSubScreensProps {
  view: Exclude<AccountSubView, null>
  me: string
  onBack: () => void
  onNavigate: (next: AccountSubView) => void
}

type PlanId = 'free' | 'pro' | 'team'

interface PlanConfig {
  id: PlanId
  name: string
  priceLabel: string
  priceShort: string
  entitlement: string
  summary: string
}

const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Gratis',
    priceLabel: 'Rp0',
    priceShort: 'Rp0',
    entitlement: '30 menit Notulen AI sekali coba · Chat & tugas manual gratis',
    summary: 'Paket aktif bawaan pada versi beta.',
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: 'Rp49.000/bulan',
    priceShort: 'Rp49.000',
    entitlement: '360 menit (6 jam) Notulen AI pribadi/bulan',
    summary: '360 menit (6 jam) Notulen AI pribadi/bulan, Action Plan & Mind Map.',
  },
  team: {
    id: 'team',
    name: 'Team',
    priceLabel: 'Rp199.000/bulan',
    priceShort: 'Rp199.000',
    entitlement: '5 anggota inti & 1.800 menit (30 jam) Notulen AI bersama',
    summary:
      '5 anggota inti & 1.800 menit (30 jam) Notulen AI per workspace. Tamu tetap gratis.',
  },
}

export function AccountSubScreens({
  view,
  me,
  onBack,
  onNavigate,
}: AccountSubScreensProps) {
  // activePlan is server-authoritative (read-only until billing backend is live).
  // selectedPlan is strictly a UI preview selection and NEVER mutates activePlan.
  const activePlan: PlanId = 'free'
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'team'>('pro')
  const [billingNotice, setBillingNotice] = useState('')

  // Privacy preferences persisted in Matrix Account Data (id.willow.privacy_prefs)
  const [privateDefault, setPrivateDefault] = useState(true)
  const [privacyLoading, setPrivacyLoading] = useState(false)
  const [privacySaving, setPrivacySaving] = useState(false)
  const [privacyNotice, setPrivacyNotice] = useState('')

  // Real Synapse device list
  const [devices, setDevices] = useState<MatrixDeviceInfo[]>([])
  const [loadingDevices, setLoadingDevices] = useState(false)
  const [devicesError, setDevicesError] = useState('')

  // QR Willow device linking & camera lifecycle guards
  const [manualQrCode, setManualQrCode] = useState('')
  const [approveCode, setApproveCode] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [startingCamera, setStartingCamera] = useState(false)
  const [scanError, setScanError] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const scanSessionRef = useRef(0)
  const startingRef = useRef(false)

  const stopCameraScan = useCallback(() => {
    scanSessionRef.current += 1
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setScanning(false)
    setStartingCamera(false)
  }, [])

  const loadDevices = useCallback(() => {
    setLoadingDevices(true)
    setDevicesError('')
    getMatrixDevices()
      .then((list) => setDevices(list))
      .catch((err: any) =>
        setDevicesError(err?.message || 'Gagal memuat daftar perangkat')
      )
      .finally(() => setLoadingDevices(false))
  }, [])

  useEffect(() => {
    if (view !== 'privacy') return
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
  }, [view])

  useEffect(() => {
    if (view !== 'devices') {
      stopCameraScan()
      return
    }
    loadDevices()
    return () => {
      stopCameraScan()
    }
  }, [view, loadDevices, stopCameraScan])

  const handleTogglePrivateDefault = async (next: boolean) => {
    const prev = privateDefault
    setPrivateDefault(next)
    setPrivacySaving(true)
    setPrivacyNotice('')
    try {
      await savePrivacyPrefs({ privateRoomDefault: next })
      setPrivacyNotice('Preferensi tersimpan di akun Matrix Anda.')
    } catch (err: any) {
      setPrivateDefault(prev)
      setPrivacyNotice(err?.message || 'Gagal menyimpan preferensi ke server.')
    } finally {
      setPrivacySaving(false)
    }
  }

  const handleDecodedQr = useCallback(
    (raw: string) => {
      const checked = validateQrInput(raw)
      if (!checked.ok) {
        stopCameraScan()
        setScanError(checked.error)
        return
      }
      stopCameraScan()
      setScanError('')
      setApproveCode(checked.codeOrId)
    },
    [stopCameraScan]
  )

  const startCameraScan = async () => {
    setScanError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(
        'Kamera tidak tersedia di browser ini. Gunakan input kode tautan 6 karakter.'
      )
      return
    }
    if (startingRef.current || streamRef.current) return
    startingRef.current = true
    setStartingCamera(true)
    const session = ++scanSessionRef.current

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      if (session !== scanSessionRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      streamRef.current = stream
      setScanning(true)
      window.setTimeout(() => {
        if (session !== scanSessionRef.current || !videoRef.current) return
        videoRef.current.srcObject = stream
        void videoRef.current.play().catch(() => {})
      }, 50)

      const BarcodeDetectorCtor = (window as any).BarcodeDetector
      const detector = BarcodeDetectorCtor
        ? new BarcodeDetectorCtor({ formats: ['qr_code'] })
        : null

      scanTimerRef.current = window.setInterval(() => {
        if (session !== scanSessionRef.current) return
        const video = videoRef.current
        if (!video || video.readyState < 2 || video.videoWidth === 0) return

        if (detector) {
          void detector
            .detect(video)
            .then((codes: Array<{ rawValue?: string }>) => {
              if (session !== scanSessionRef.current) return
              const raw = codes?.[0]?.rawValue
              if (raw) handleDecodedQr(raw)
            })
            .catch(() => {})
          return
        }

        // Cross-browser jsQR canvas fallback (Safari, Firefox, older Chromium)
        const canvas = canvasRef.current
        if (!canvas) return
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const decoded = jsQR(imageData.data, imageData.width, imageData.height)
        if (decoded?.data && session === scanSessionRef.current) {
          handleDecodedQr(decoded.data)
        }
      }, 450)
    } catch {
      if (session !== scanSessionRef.current) return
      stopCameraScan()
      setScanError(
        'Izin kamera ditolak atau tidak tersedia. Masukkan kode tautan 6 karakter.'
      )
    } finally {
      startingRef.current = false
      if (session === scanSessionRef.current) {
        setStartingCamera(false)
      }
    }
  }

  const handleManualQrSubmit = (e: FormEvent) => {
    e.preventDefault()
    const checked = validateQrInput(manualQrCode)
    if (!checked.ok) {
      setScanError(checked.error)
      return
    }
    setScanError('')
    setApproveCode(checked.codeOrId)
  }

  const currentPlan = PLANS[activePlan]
  const previewPlan = PLANS[selectedPlan]
  const isHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:'

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center gap-2 border-b border-willow-border px-3 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="text-[18px] font-bold text-willow-ink">
          {view === 'billing' && 'Paket & Kuota'}
          {view === 'checkout' && 'Checkout Paket'}
          {view === 'payment-status' && 'Status Pembayaran'}
          {view === 'privacy' && 'Privasi & Keamanan'}
          {view === 'devices' && 'Perangkat & Sinkronisasi'}
          {view === 'appearance' && 'Tampilan & Tema'}
        </h2>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        {view === 'billing' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-willow-primary/30 bg-willow-light/60 p-4">
              <p className="text-[12px] font-semibold text-willow-dark">Paket Aktif</p>
              <p className="mt-0.5 text-[22px] font-extrabold text-willow-ink">
                {currentPlan.name} · {currentPlan.priceLabel}
              </p>
              <p className="mt-1 text-[12.5px] text-willow-muted">
                {currentPlan.entitlement}
              </p>
            </div>

            <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Pembayaran & aktivasi paket berbayar <b>segera hadir</b>. Pada versi
                beta ini seluruh akun tetap menggunakan paket <b>Gratis (Rp0)</b>.
              </span>
            </div>

            <div className="grid gap-2.5">
              {(['pro', 'team'] as const).map((planId) => {
                const plan = PLANS[planId]
                const isPrimary = planId === 'pro'
                return (
                  <div
                    key={plan.id}
                    className="rounded-2xl border border-willow-border bg-white p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <b className="text-[15px] text-willow-ink">{plan.name}</b>
                        <span className="rounded-full bg-willow-surface px-2 py-0.5 text-[10.5px] font-semibold text-willow-muted">
                          Segera hadir
                        </span>
                      </div>
                      <span className="font-bold text-willow-dark">{plan.priceLabel}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-willow-muted">{plan.summary}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPlan(planId)
                        setBillingNotice('')
                        onNavigate('checkout')
                      }}
                      className={`mt-3 w-full cursor-pointer rounded-full py-2.5 text-[13px] font-semibold ${
                        isPrimary
                          ? 'bg-willow-primary text-white'
                          : 'border border-willow-border bg-white text-willow-dark'
                      }`}
                    >
                      Lihat Pratinjau {plan.name}
                    </button>
                  </div>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setBillingNotice('')
                onNavigate('payment-status')
              }}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-surface py-3 text-[13px] font-semibold text-willow-ink"
            >
              <RefreshCw className="h-4 w-4 text-willow-primary" />
              <span>Status & Riwayat Pembayaran</span>
            </button>
          </div>
        )}

        {view === 'checkout' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-willow-border bg-willow-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-willow-dark">
                  <CreditCard className="h-5 w-5" />
                  <b className="text-[15px]">Ringkasan Paket ({previewPlan.name})</b>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-800">
                  Pratinjau Beta
                </span>
              </div>
              <p className="mt-2 text-[24px] font-extrabold text-willow-ink">
                {previewPlan.priceShort}
                <span className="text-[13px] font-normal text-willow-muted"> / bulan</span>
              </p>
              <p className="mt-1 text-[12.5px] text-willow-muted">
                {previewPlan.entitlement}
              </p>
              <p className="mt-2 text-[12px] text-willow-muted">
                Tidak ada auto-charge bila kuota habis. Paket hanya aktif setelah server
                memverifikasi pembayaran asli.
              </p>
            </div>

            <button
              type="button"
              disabled
              className="w-full cursor-not-allowed rounded-full bg-willow-dark/45 py-3.5 text-[14px] font-semibold text-white"
            >
              Pembayaran Online Segera Hadir
            </button>

            <p className="text-center text-[12px] text-willow-muted">
              Paket aktif Anda saat ini tetap <b>{currentPlan.name} ({currentPlan.priceLabel})</b>.
            </p>
          </div>
        )}

        {view === 'payment-status' && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-willow-light text-willow-dark">
              <Clock className="h-8 w-8" />
            </div>
            <h3 className="text-[20px] font-bold text-willow-ink">
              Tidak Ada Transaksi Terverifikasi
            </h3>
            <p className="text-[13px] text-willow-muted">
              Paket hanya aktif setelah server memverifikasi callback pembayaran.
              Saat ini paket aktif Anda tetap <b>{currentPlan.name} ({currentPlan.priceLabel})</b>.
            </p>
            {billingNotice && (
              <p className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12.5px] font-medium text-amber-900">
                {billingNotice}
              </p>
            )}
            <button
              type="button"
              onClick={() =>
                setBillingNotice(
                  'Server verifikasi pembayaran belum aktif pada versi beta. Paket aktif tetap Gratis (Rp0).'
                )
              }
              className="w-full cursor-pointer rounded-full bg-willow-primary py-3 text-[14px] font-semibold text-white"
            >
              Periksa Status Pembayaran
            </button>
          </div>
        )}

        {view === 'privacy' && (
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
                className="h-5 w-5 shrink-0 accent-[#00C853]"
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
        )}

        {view === 'devices' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-willow-primary/30 bg-willow-light/55 p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-willow-primary text-white">
                  <QrCode className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[14.5px] font-bold text-willow-wordmark">
                    Tautkan Perangkat dengan QR Willow
                  </p>
                  <p className="text-[11.5px] text-willow-dark">
                    Masuk di browser/laptop lain tanpa mengetik kata sandi
                  </p>
                </div>
              </div>

              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

              {scanning ? (
                <div className="mt-3 space-y-2">
                  <div className="relative overflow-hidden rounded-2xl bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="aspect-video w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={stopCameraScan}
                      aria-label="Hentikan kamera"
                      className="absolute right-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-center text-[11.5px] text-willow-dark">
                    Arahkan kamera ke kode QR Willow di layar perangkat baru.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={startingCamera}
                  onClick={() => void startCameraScan()}
                  className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark py-2.5 text-[13px] font-semibold text-white transition hover:brightness-105 disabled:opacity-60"
                >
                  <ScanLine className="h-4 w-4" />
                  <span>{startingCamera ? 'Membuka kamera…' : 'Pindai Kamera QR'}</span>
                </button>
              )}

              <form onSubmit={handleManualQrSubmit} className="mt-3 flex gap-2">
                <label htmlFor="manual-qr-input" className="sr-only">
                  Kode tautan 6 karakter atau tautan QR Willow
                </label>
                <input
                  id="manual-qr-input"
                  value={manualQrCode}
                  onChange={(e) => {
                    setManualQrCode(e.target.value)
                    if (scanError) setScanError('')
                  }}
                  placeholder="Kode 6 karakter (ABC-123) atau link QR"
                  className="min-w-0 flex-1 rounded-full border border-willow-border bg-white px-3.5 py-2 text-[13px] text-willow-ink outline-none focus:border-willow-primary"
                />
                <button
                  type="submit"
                  className="shrink-0 cursor-pointer rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white hover:brightness-95"
                >
                  Tautkan
                </button>
              </form>

              {scanError && (
                <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
                  {scanError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <p className="text-[12px] font-bold uppercase tracking-wider text-willow-muted">
                Perangkat Aktif (Synapse)
              </p>
              <button
                type="button"
                onClick={loadDevices}
                className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-semibold text-willow-dark"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Muat ulang</span>
              </button>
            </div>

            {loadingDevices && (
              <p className="py-6 text-center text-[13px] text-willow-muted">
                Memuat perangkat aktif dari Synapse…
              </p>
            )}
            {devicesError && (
              <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] text-willow-danger">
                {devicesError}
              </p>
            )}
            {!loadingDevices && !devicesError && devices.length === 0 && (
              <p className="py-6 text-center text-[13px] text-willow-muted">
                Tidak ada perangkat aktif ditemukan.
              </p>
            )}
            {devices.map((d) => (
              <div
                key={d.deviceId}
                className="flex items-start gap-3 rounded-2xl border border-willow-border p-3.5"
              >
                <Laptop className="mt-0.5 h-6 w-6 shrink-0 text-willow-primary" />
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-willow-ink">
                    {d.displayName}
                  </p>
                  <p className="font-mono text-[11.5px] text-willow-muted">
                    ID: {d.deviceId}
                  </p>
                  {(d.lastSeenIp || d.lastSeenTs) && (
                    <p className="mt-0.5 text-[11.5px] text-willow-muted">
                      {d.lastSeenIp ? `IP ${d.lastSeenIp}` : ''}
                      {d.lastSeenIp && d.lastSeenTs ? ' · ' : ''}
                      {d.lastSeenTs
                        ? new Date(d.lastSeenTs).toLocaleString('id-ID', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : ''}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {view === 'appearance' && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl border border-willow-border p-3.5">
              <Palette className="h-6 w-6 text-willow-primary" />
              <div>
                <p className="text-[14px] font-semibold text-willow-ink">Willow Hijau</p>
                <p className="text-[12px] text-willow-muted">
                  Primary #00C853 · Dark #0B7A3E · Forest #064E27 · Plus Jakarta Sans
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {approveCode && (
        <QrApproveModal
          codeOrId={approveCode}
          me={me}
          onClose={() => {
            setApproveCode(null)
            setManualQrCode('')
          }}
          onApproved={() => {
            setManualQrCode('')
            loadDevices()
          }}
        />
      )}
    </div>
  )
}
