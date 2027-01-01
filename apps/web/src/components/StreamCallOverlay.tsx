import { useEffect, useRef, useState } from 'react'
import {
  Captions,
  Check,
  Copy,
  Mic,
  MicOff,
  MonitorUp,
  PhoneCall,
  PhoneOff,
  Radio,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume2,
  Waves,
} from 'lucide-react'
import {
  StreamCall,
  StreamVideo,
  StreamVideoClient,
  SpeakerLayout,
  useCallStateHooks,
  type Call,
} from '@stream-io/video-react-sdk'
import '@stream-io/video-react-sdk/dist/css/styles.css'
import { STREAM_API_KEY, STREAM_APP_ID, STREAM_TOKEN_ENDPOINT } from '../lib/streamConfig'

interface StreamCallOverlayProps {
  me: string
  callName: string
  callId: string
  kind: 'voice' | 'video'
  onEnd: () => void
}

function ActiveStreamStage({ captionsEnabled }: { captionsEnabled: boolean }) {
  const { useParticipantCount, useCallClosedCaptions } = useCallStateHooks()
  const participantCount = useParticipantCount()
  const closedCaptions = useCallClosedCaptions()
  const latestCaptions = closedCaptions.slice(-2)

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-black/35">
      <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white">
        <Users className="h-3.5 w-3.5 text-[#2EE678]" />
        <span>{participantCount} peserta</span>
      </div>

      <div className="flex-1 overflow-hidden">
        <SpeakerLayout />
      </div>

      {captionsEnabled && (
        <div className="border-t border-white/10 bg-black/65 px-3.5 py-2 text-center text-[12px] text-white/95">
          {latestCaptions.length > 0 ? (
            latestCaptions.map((c, idx) => (
              <p key={`${c.start_time}-${idx}`} className="truncate">
                <b className="text-[#2EE678]">{c.user?.name || c.user?.id}:</b> {c.text}
              </p>
            ))
          ) : (
            <p className="text-white/75">[Live Captions & Transcription aktif — menunggu suara…]</p>
          )}
        </div>
      )}
    </div>
  )
}

export function StreamCallOverlay({
  me,
  callName,
  callId,
  kind,
  onEnd,
}: StreamCallOverlayProps) {
  const [client, setClient] = useState<StreamVideoClient | null>(null)
  const [call, setCall] = useState<Call | null>(null)
  const [status, setStatus] = useState<string>('Menghubungkan ke Stream…')
  const [muted, setMuted] = useState(false)
  const [camOff, setCamOff] = useState(kind === 'voice')
  const [recording, setRecording] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [noiseCancel, setNoiseCancel] = useState(true)
  const [screenSharing, setScreenSharing] = useState(false)
  const [broadcasting, setBroadcasting] = useState(false)
  const [broadcastOpen, setBroadcastOpen] = useState(false)
  const [rtmpUrl, setRtmpUrl] = useState('')
  const [dialInOpen, setDialInOpen] = useState(false)
  const [copiedRoom, setCopiedRoom] = useState(false)
  const ncCleanupRef = useRef<(() => void) | null>(null)

  const sanitizedCallId = callId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)

  useEffect(() => {
    let active = true
    let createdClient: StreamVideoClient | null = null
    let createdCall: Call | null = null

    async function connect() {
      try {
        const res = await fetch(STREAM_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: me, name: me }),
        })
        if (!res.ok) {
          throw new Error(`Stream App ${STREAM_APP_ID} · Token endpoint belum aktif`)
        }
        const data = (await res.json()) as {
          apiKey?: string
          token?: string
          userId?: string
        }
        const resolvedApiKey = data.apiKey || STREAM_API_KEY
        if (!resolvedApiKey || !data.token) {
          setStatus(`Stream App ${STREAM_APP_ID} · Mode Pratinjau (kredensial belum aktif)`)
          return
        }
        if (!active) return

        const resolvedUserId = data.userId || me
        createdClient = StreamVideoClient.getOrCreateInstance({
          apiKey: resolvedApiKey,
          user: { id: resolvedUserId, name: me },
          token: data.token,
        })
        createdCall = createdClient.call('default', sanitizedCallId)
        await createdCall.join({ create: true })
        if (kind === 'voice') {
          await createdCall.camera.disable().catch(() => {})
        }
        if (!active) return
        setClient(createdClient)
        setCall(createdCall)
        setStatus('Terhubung via Stream Video')
      } catch (err: any) {
        if (active) {
          setStatus(err?.message || `Stream App ${STREAM_APP_ID} siap`)
        }
      }
    }

    void connect()
    return () => {
      active = false
      ncCleanupRef.current?.()
      ncCleanupRef.current = null
      void createdCall?.leave().catch(() => {})
      void createdClient?.disconnectUser().catch(() => {})
    }
  }, [me, sanitizedCallId, kind])

  const toggleMic = async () => {
    setMuted((v) => !v)
    if (call) await call.microphone.toggle().catch(() => {})
  }

  const toggleCam = async () => {
    setCamOff((v) => !v)
    if (call) await call.camera.toggle().catch(() => {})
  }

  const toggleRecord = async () => {
    const next = !recording
    setRecording(next)
    if (call) {
      if (next) await call.startRecording().catch(() => setStatus('Recording belum diizinkan pada paket Stream'))
      else await call.stopRecording().catch(() => {})
    }
  }

  const toggleCaptions = async () => {
    const next = !captions
    setCaptions(next)
    if (call) {
      if (next) {
        await call.startTranscription().catch(() => {})
        await call.startClosedCaptions().catch(() => {})
      } else {
        await call.stopTranscription().catch(() => {})
        await call.stopClosedCaptions().catch(() => {})
      }
    }
  }

  const toggleNoiseCancel = async () => {
    const next = !noiseCancel
    setNoiseCancel(next)
    if (!next) {
      ncCleanupRef.current?.()
      ncCleanupRef.current = null
      return
    }
    if (call) {
      try {
        const mod = await import('@stream-io/audio-filters-web')
        const nc = new mod.NoiseCancellation()
        const supported = await nc.isSupported()
        if (supported) {
          await nc.enable()
          ncCleanupRef.current = () => {
            void nc.disable().catch(() => {})
            void nc.dispose().catch(() => {})
          }
        }
      } catch {
        // Browser lacks AudioWorklet/WASM support; continue without crashing
      }
    }
  }

  const toggleScreenShare = async () => {
    setScreenSharing((v) => !v)
    if (call) await call.screenShare.toggle().catch(() => {})
  }

  const startOrStopHls = async () => {
    const next = !broadcasting
    setBroadcasting(next)
    if (call) {
      if (next) {
        await call.startHLS().catch(() => setStatus('Broadcast HLS gagal dimulai'))
      } else {
        await call.stopHLS().catch(() => {})
        await call.stopRTMPBroadcast('willow-rtmp').catch(() => {})
      }
    }
  }

  const startRtmp = async () => {
    const url = rtmpUrl.trim()
    if (!url) return
    setBroadcasting(true)
    if (call) {
      await call
        .startRTMPBroadcasts({
          broadcasts: [{ name: 'willow-rtmp', stream_url: url }],
        })
        .catch(() => setStatus('Broadcast RTMP gagal dimulai'))
    }
  }

  const copyRoomId = async () => {
    try {
      await navigator.clipboard.writeText(sanitizedCallId)
      setCopiedRoom(true)
      window.setTimeout(() => setCopiedRoom(false), 1800)
    } catch {
      // Ignore clipboard failure
    }
  }

  const controls = (
    <div className="w-full space-y-3">
      {/* Stream Advanced Capabilities Bar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => void toggleRecord()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            recording ? 'bg-red-500 text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>{recording ? 'Recording…' : 'Record'}</span>
        </button>

        <button
          type="button"
          onClick={() => void toggleCaptions()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            captions ? 'bg-willow-primary text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <Captions className="h-4 w-4" />
          <span>{captions ? 'Captions On' : 'Transcribe'}</span>
        </button>

        <button
          type="button"
          onClick={() => void toggleNoiseCancel()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            noiseCancel ? 'bg-willow-primary text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <Waves className="h-4 w-4" />
          <span>{noiseCancel ? 'Noise NC: On' : 'Noise NC'}</span>
        </button>

        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            screenSharing ? 'bg-willow-primary text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <MonitorUp className="h-4 w-4" />
          <span>Share Screen</span>
        </button>

        <button
          type="button"
          onClick={() => setBroadcastOpen((v) => !v)}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            broadcasting || broadcastOpen ? 'bg-amber-500 text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <Radio className="h-4 w-4" />
          <span>{broadcasting ? 'Live HLS/RTMP' : 'HLS / RTMP'}</span>
        </button>

        <button
          type="button"
          onClick={() => setDialInOpen((v) => !v)}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            dialInOpen ? 'bg-willow-primary text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
          }`}
        >
          <PhoneCall className="h-4 w-4" />
          <span>Phone Dial-In</span>
        </button>
      </div>

      {broadcastOpen && (
        <div className="space-y-2 rounded-2xl bg-black/40 p-3 text-[12px] text-white/95">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Broadcast HLS / RTMP</span>
            <button
              type="button"
              onClick={() => void startOrStopHls()}
              className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                broadcasting ? 'bg-red-500 text-white' : 'bg-willow-primary text-white'
              }`}
            >
              {broadcasting ? 'Stop Live' : 'Mulai HLS'}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              value={rtmpUrl}
              onChange={(e) => setRtmpUrl(e.target.value)}
              placeholder="rtmps://a.rtmp.youtube.com/live2/..."
              className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-[11.5px] text-white placeholder:text-white/50 outline-none"
            />
            <button
              type="button"
              onClick={() => void startRtmp()}
              className="shrink-0 cursor-pointer rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white"
            >
              RTMP
            </button>
          </div>
        </div>
      )}

      {dialInOpen && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-black/35 px-3.5 py-2.5 text-[12px] text-white/90">
          <div className="min-w-0 truncate">
            SIP Dial-In (App {STREAM_APP_ID}) · Room:{' '}
            <span className="font-mono font-bold">{sanitizedCallId}</span>
          </div>
          <button
            type="button"
            onClick={() => void copyRoomId()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/25"
          >
            {copiedRoom ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            <span>{copiedRoom ? 'Disalin' : 'Salin'}</span>
          </button>
        </div>
      )}

      {/* Primary Call Controls */}
      <div className="flex items-center justify-center gap-5 pt-2">
        <button
          type="button"
          onClick={() => void toggleMic()}
          className={`flex h-13 w-13 cursor-pointer items-center justify-center rounded-full ${
            muted ? 'bg-white text-willow-dark' : 'bg-white/18 text-white'
          }`}
        >
          {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
        </button>

        <button
          type="button"
          onClick={() => void toggleCam()}
          className={`flex h-13 w-13 cursor-pointer items-center justify-center rounded-full ${
            camOff ? 'bg-white text-willow-dark' : 'bg-white/18 text-white'
          }`}
        >
          {camOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
        </button>

        <button
          type="button"
          className="flex h-13 w-13 cursor-pointer items-center justify-center rounded-full bg-white/18 text-white"
        >
          <Volume2 className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={onEnd}
          className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-willow-danger text-white shadow-lg"
        >
          <PhoneOff className="h-6 w-6" />
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-1 flex-col justify-between overflow-hidden bg-[linear-gradient(160deg,#084C28_0%,#0B7A3E_55%,#073D20_100%)] px-5 pb-7 pt-10 text-white">
      <div className="text-center">
        <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
          Stream Video · App {STREAM_APP_ID}
        </span>
        <h2 className="mt-3 text-[24px] font-bold">{callName}</h2>
        <p className="mt-1 text-[12.5px] text-white/80">{status}</p>
      </div>

      <div className="my-4 flex min-h-0 flex-1 items-center justify-center">
        {client && call ? (
          <StreamVideo client={client}>
            <StreamCall call={call}>
              <ActiveStreamStage captionsEnabled={captions} />
            </StreamCall>
          </StreamVideo>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/18 text-[30px] font-bold ring-4 ring-white/20">
              {callName.replace(/^@/, '').slice(0, 2).toUpperCase()}
            </div>
            {captions && (
              <div className="rounded-xl bg-black/40 px-3 py-1.5 text-[12px] text-white/90">
                [Live Captions & Transcription aktif]
              </div>
            )}
          </div>
        )}
      </div>

      {controls}
    </div>
  )
}
