import { useEffect, useState } from 'react'
import {
  Captions,
  Mic,
  MicOff,
  MonitorUp,
  PhoneCall,
  PhoneOff,
  Radio,
  Sparkles,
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
  type Call,
} from '@stream-io/video-react-sdk'
import { STREAM_API_KEY, STREAM_APP_ID, STREAM_TOKEN_ENDPOINT } from '../lib/streamConfig'

interface StreamCallOverlayProps {
  me: string
  callName: string
  callId: string
  kind: 'voice' | 'video'
  onEnd: () => void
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
  const [dialInOpen, setDialInOpen] = useState(false)

  useEffect(() => {
    let active = true
    let createdClient: StreamVideoClient | null = null
    let createdCall: Call | null = null

    async function connect() {
      if (!STREAM_API_KEY) {
        setStatus(`Stream App ${STREAM_APP_ID} · Mode Pratinjau (butuh VITE_STREAM_API_KEY)`)
        return
      }
      try {
        const res = await fetch(STREAM_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: me }),
        })
        if (!res.ok) throw new Error('Token endpoint belum aktif')
        const { token } = (await res.json()) as { token: string }
        if (!active) return

        createdClient = StreamVideoClient.getOrCreateInstance({
          apiKey: STREAM_API_KEY,
          user: { id: me, name: me },
          token,
        })
        createdCall = createdClient.call('default', callId.replace(/[^a-zA-Z0-9_-]/g, '_'))
        await createdCall.join({ create: true })
        if (kind === 'voice') {
          await createdCall.camera.disable().catch(() => {})
        }
        if (!active) return
        setClient(createdClient)
        setCall(createdCall)
        setStatus('Terhubung via Stream Video')
      } catch (err: any) {
        if (active) setStatus(err?.message || `Stream App ${STREAM_APP_ID} siap`)
      }
    }

    void connect()
    return () => {
      active = false
      void createdCall?.leave().catch(() => {})
      void createdClient?.disconnectUser().catch(() => {})
    }
  }, [me, callId, kind])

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
      if (next) await call.startRecording().catch(() => {})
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

  const toggleScreenShare = async () => {
    setScreenSharing((v) => !v)
    if (call) await call.screenShare.toggle().catch(() => {})
  }

  const toggleBroadcast = async () => {
    const next = !broadcasting
    setBroadcasting(next)
    if (call) {
      if (next) await call.startHLS().catch(() => {})
      else await call.stopHLS().catch(() => {})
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
          onClick={() => setNoiseCancel((v) => !v)}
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
          onClick={() => void toggleBroadcast()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition ${
            broadcasting ? 'bg-amber-500 text-white' : 'bg-white/12 text-white/90 hover:bg-white/20'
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

      {dialInOpen && (
        <div className="rounded-2xl bg-black/35 px-3.5 py-2.5 text-center text-[12px] text-white/90">
          SIP Dial-In (Stream App {STREAM_APP_ID}) · Room ID:{' '}
          <span className="font-mono font-bold">{callId.slice(0, 14)}</span>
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

      <div className="my-4 flex flex-1 items-center justify-center">
        {client && call ? (
          <StreamVideo client={client}>
            <StreamCall call={call}>
              <div className="h-full w-full overflow-hidden rounded-2xl bg-black/30">
                <SpeakerLayout />
              </div>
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
