import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Laptop,
  Palette,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react'
import { getMatrixDevices } from '../lib/matrixAdapter'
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

function extractQrCodeOrId(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    if (trimmed.includes('://')) {
      const url = new URL(trimmed)
      const param = url.searchParams.get('qr_login')
      if (param) return param.trim()
    }
  } catch {
    // Not a URL; treat as raw pair code or challenge ID
  }
  return trimmed
}

export function AccountSubScreens({
  view,
  me,
  onBack,
  onNavigate,
}: AccountSubScreensProps) {
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'team'>('pro')
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'verified'>('pending')
  const [privateDefault, setPrivateDefault] = useState(true)
  const [twoStep, setTwoStep] = useState(false)
  const [devices, setDevices] = useState<MatrixDeviceInfo[]>([])
  const [loadingDevices, setLoadingDevices] = useState(false)
  const [devicesError, setDevicesError] = useState('')

  // QR Willow device linking state
  const [manualQrCode, setManualQrCode] = useState('')
  const [approveCode, setApproveCode] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)

  const stopCameraScan = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    setScanning(false)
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
    if (view !== 'devices') {
      stopCameraScan()
      return
    }
    loadDevices()
    return () => {
      stopCameraScan()
    }
  }, [view, loadDevices, stopCameraScan])

  const startCameraScan = async () => {
    setScanError('')
    const BarcodeDetectorCtor = (window as any).BarcodeDetector
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Kamera tidak tersedia di browser ini. Gunakan input kode tautan 6 karakter.')
      return
    }
    if (!BarcodeDetectorCtor) {
      setScanError(
        'Browser ini belum mendukung pemindai QR otomatis. Pindai dengan kamera HP atau masukkan kode tautan 6 karakter di bawah.'
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      setScanning(true)
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play().catch(() => {})
        }
      }, 50)
      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] })
      scanTimerRef.current = window.setInterval(() => {
        const video = videoRef.current
        if (!video || video.readyState < 2) return
        void detector
          .detect(video)
          .then((codes: Array<{ rawValue?: string }>) => {
            const raw = codes?.[0]?.rawValue
            if (raw) {
              const extracted = extractQrCodeOrId(raw)
              if (extracted) {
                stopCameraScan()
                setApproveCode(extracted)
              }
            }
          })
          .catch(() => {})
      }, 450)
    } catch {
      stopCameraScan()
      setScanError('Izin kamera ditolak atau tidak tersedia. Masukkan kode tautan 6 karakter.')
    }
  }

  const handleManualQrSubmit = (e: FormEvent) => {
    e.preventDefault()
    const extracted = extractQrCodeOrId(manualQrCode)
    if (!extracted) return
    setScanError('')
    setApproveCode(extracted)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center gap-2 border-b border-willow-border px-3 py-3">
        <button
          type="button"
          onClick={onBack}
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
                {paymentStatus === 'verified'
                  ? selectedPlan === 'pro'
                    ? 'Pro · Rp49.000/bulan'
                    : 'Team · Rp199.000/bulan'
                  : 'Gratis · Rp0'}
              </p>
              <p className="mt-1 text-[12.5px] text-willow-muted">
                {paymentStatus === 'verified'
                  ? selectedPlan === 'pro'
                    ? '360 menit (6 jam) Notulen AI pribadi/bulan'
                    : '5 anggota inti & 1.800 menit (30 jam) Notulen AI bersama'
                  : '30 menit Notulen AI sekali coba · Chat & tugas manual gratis'}
              </p>
            </div>

            <div className="grid gap-2.5">
              <div className="rounded-2xl border border-willow-border bg-white p-3.5">
                <div className="flex items-center justify-between">
                  <b className="text-[15px]">Pro</b>
                  <span className="font-bold text-willow-dark">Rp49.000/bln</span>
                </div>
                <p className="mt-1 text-[12.5px] text-willow-muted">
                  360 menit (6 jam) Notulen AI pribadi/bulan, Action Plan & Mind Map.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan('pro')
                    onNavigate('checkout')
                  }}
                  className="mt-3 w-full cursor-pointer rounded-full bg-willow-primary py-2.5 text-[13px] font-semibold text-white"
                >
                  Pilih Pro
                </button>
              </div>

              <div className="rounded-2xl border border-willow-border bg-white p-3.5">
                <div className="flex items-center justify-between">
                  <b className="text-[15px]">Team</b>
                  <span className="font-bold text-willow-dark">Rp199.000/bln</span>
                </div>
                <p className="mt-1 text-[12.5px] text-willow-muted">
                  5 anggota inti & 1.800 menit (30 jam) Notulen AI per workspace. Tamu tetap gratis.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan('team')
                    onNavigate('checkout')
                  }}
                  className="mt-3 w-full cursor-pointer rounded-full border border-willow-border bg-white py-2.5 text-[13px] font-semibold text-willow-dark"
                >
                  Pilih Team
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('payment-status')}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-surface py-3 text-[13px] font-semibold text-willow-ink"
            >
              <RefreshCw className="h-4 w-4 text-willow-primary" />
              <span>Pulihkan Pembelian & Riwayat</span>
            </button>
          </div>
        )}

        {view === 'checkout' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-willow-border bg-willow-surface p-4">
              <div className="flex items-center gap-2 text-willow-dark">
                <CreditCard className="h-5 w-5" />
                <b className="text-[15px]">
                  Ringkasan Checkout ({selectedPlan === 'pro' ? 'Pro' : 'Team'})
                </b>
              </div>
              <p className="mt-2 text-[24px] font-extrabold text-willow-ink">
                {selectedPlan === 'pro' ? 'Rp49.000' : 'Rp199.000'}
                <span className="text-[13px] font-normal text-willow-muted"> / bulan</span>
              </p>
              <p className="mt-1 text-[12px] text-willow-muted">
                Tidak ada auto-charge bila kuota habis. Dapat dibatalkan kapan saja hingga akhir periode.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setPaymentStatus('pending')
                onNavigate('payment-status')
              }}
              className="w-full cursor-pointer rounded-full bg-willow-dark py-3.5 text-[14.5px] font-semibold text-white"
            >
              Konfirmasi Pembayaran
            </button>
          </div>
        )}

        {view === 'payment-status' && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-willow-light text-willow-dark">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="text-[20px] font-bold text-willow-ink">
              Status: {paymentStatus === 'verified' ? 'Terverifikasi' : 'Menunggu Verifikasi Server'}
            </h3>
            <p className="text-[13px] text-willow-muted">
              Paket hanya aktif setelah server memverifikasi callback pembayaran.
            </p>
            <button
              type="button"
              onClick={() => setPaymentStatus('verified')}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-3 text-[14px] font-semibold text-white"
            >
              Periksa Status Pembayaran
            </button>
          </div>
        )}

        {view === 'privacy' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-willow-border p-3.5">
              <div>
                <p className="text-[14px] font-semibold text-willow-ink">PRIVATE_ROOM Default</p>
                <p className="text-[12px] text-willow-muted">AI tidak membaca chat pribadi tanpa izin</p>
              </div>
              <input
                type="checkbox"
                checked={privateDefault}
                onChange={(e) => setPrivateDefault(e.target.checked)}
                className="h-5 w-5 accent-[#00C853]"
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-willow-border p-3.5">
              <div>
                <p className="text-[14px] font-semibold text-willow-ink">Verifikasi 2 Langkah (2FA)</p>
                <p className="text-[12px] text-willow-muted">Lindungi akun @{me} dengan PIN</p>
              </div>
              <input
                type="checkbox"
                checked={twoStep}
                onChange={(e) => setTwoStep(e.target.checked)}
                className="h-5 w-5 accent-[#00C853]"
              />
            </div>

            <div className="flex items-center gap-2.5 rounded-2xl bg-willow-light/60 p-3.5 text-[12.5px] text-willow-dark">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <span>Enkripsi Matrix v1.20 aktif untuk sesi perangkat Anda.</span>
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
                  onClick={() => void startCameraScan()}
                  className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark py-2.5 text-[13px] font-semibold text-white transition hover:brightness-105"
                >
                  <ScanLine className="h-4 w-4" />
                  <span>Pindai Kamera QR</span>
                </button>
              )}

              <form onSubmit={handleManualQrSubmit} className="mt-3 flex gap-2">
                <input
                  value={manualQrCode}
                  onChange={(e) => setManualQrCode(e.target.value)}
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
                <p className="text-[12px] text-willow-muted">Primary #00C853 · Dark #0B7A3E · Forest #064E27 · Plus Jakarta Sans</p>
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
