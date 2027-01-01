import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import jsQR from 'jsqr'
import { Laptop, LogOut, QrCode, RefreshCw, ScanLine, X } from 'lucide-react'
import { getActiveSessions, revokeSession } from '../../lib/willowApiAdapter'
import { validateQrInput } from '../../lib/qrValidation'
import type { ActiveSessionInfo } from '../../types'
import { QrApproveModal } from '../QrApproveModal'

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>
}

type BarcodeDetectorConstructor = new (options?: {
  formats?: string[]
}) => BarcodeDetectorLike

interface DevicesViewProps {
  me: string
}

export function DevicesView({ me }: DevicesViewProps) {
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([])
  const [loadingSessions, setLoadingSessions] = useState(false)
  const [sessionsError, setSessionsError] = useState('')
  const [revokingId, setRevokingId] = useState<string | null>(null)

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

  const loadSessions = useCallback(() => {
    setLoadingSessions(true)
    setSessionsError('')
    getActiveSessions()
      .then((list) => setSessions(list))
      .catch((err: unknown) =>
        setSessionsError(
          err instanceof Error && err.message
            ? err.message
            : 'Gagal memuat daftar sesi perangkat'
        )
      )
      .finally(() => setLoadingSessions(false))
  }, [])

  const handleRevoke = async (sessionId: string) => {
    setRevokingId(sessionId)
    setSessionsError('')
    try {
      await revokeSession(sessionId)
      loadSessions()
    } catch (err: unknown) {
      setSessionsError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memutuskan sesi perangkat.'
      )
    } finally {
      setRevokingId(null)
    }
  }

  useEffect(() => {
    loadSessions()
    return () => {
      stopCameraScan()
    }
  }, [loadSessions, stopCameraScan])

  // Attach MediaStream only after React mounts the <video> element for scanning=true
  useEffect(() => {
    const video = videoRef.current
    const stream = streamRef.current
    if (!scanning || !video || !stream) return
    video.srcObject = stream
    void video.play().catch(() => {})
  }, [scanning])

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

      const BarcodeDetectorCtor = (
        window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
      ).BarcodeDetector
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
            .then((codes) => {
              if (session !== scanSessionRef.current) return
              const raw = codes?.[0]?.rawValue
              if (raw) handleDecodedQr(raw)
            })
            .catch(() => {})
          return
        }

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

  return (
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
              Masuk di browser atau laptop lain tanpa meminta OTP ulang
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
          Perangkat & Sesi Aktif
        </p>
        <button
          type="button"
          onClick={loadSessions}
          className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-semibold text-willow-dark"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Muat ulang</span>
        </button>
      </div>

      {loadingSessions && (
        <p className="py-6 text-center text-[13px] text-willow-muted">
          Memuat sesi perangkat aktif…
        </p>
      )}
      {sessionsError && (
        <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] text-willow-danger">
          {sessionsError}
        </p>
      )}
      {!loadingSessions && !sessionsError && sessions.length === 0 && (
        <p className="py-6 text-center text-[13px] text-willow-muted">
          Tidak ada sesi perangkat aktif ditemukan.
        </p>
      )}
      {sessions.map((s) => (
        <div
          key={s.id}
          className="flex items-start justify-between gap-3 rounded-2xl border border-willow-border p-3.5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <Laptop className="mt-0.5 h-6 w-6 shrink-0 text-willow-primary" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-[14px] font-semibold text-willow-ink">
                  {s.model || s.platform}
                </p>
                {s.isCurrent && (
                  <span className="shrink-0 rounded-full bg-willow-light px-2 py-0.5 text-[10px] font-bold text-willow-dark">
                    Perangkat ini
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] text-willow-muted">
                {s.platform}
                {s.appVersion ? ` v${s.appVersion}` : ''} · {s.deviceId.slice(0, 8)}
              </p>
              <p className="mt-0.5 text-[11.5px] text-willow-muted">
                Aktif:{' '}
                {new Date(s.lastActiveAt).toLocaleString('id-ID', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </p>
            </div>
          </div>
          {!s.isCurrent && (
            <button
              type="button"
              disabled={revokingId === s.id}
              onClick={() => void handleRevoke(s.id)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-red-200 px-3 py-1.5 text-[11.5px] font-semibold text-willow-danger hover:bg-red-50 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{revokingId === s.id ? '…' : 'Putuskan'}</span>
            </button>
          )}
        </div>
      ))}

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
            loadSessions()
          }}
        />
      )}
    </div>
  )
}
