import { Phone, Video } from 'lucide-react'
import type { ChatRoom } from '../types'
import { StreamCallOverlay } from './StreamCallOverlay'
import { STREAM_APP_ID } from '../lib/streamConfig'

interface CallsScreenProps {
  me: string
  rooms: ChatRoom[]
  activeCall: { id: string; name: string; kind: 'voice' | 'video' } | null
  onStartCall: (id: string, name: string, kind: 'voice' | 'video') => void
  onEndCall: () => void
}

export function CallsScreen({
  me,
  rooms,
  activeCall,
  onStartCall,
  onEndCall,
}: CallsScreenProps) {
  if (activeCall) {
    return (
      <StreamCallOverlay
        me={me}
        callId={activeCall.id}
        callName={activeCall.name}
        kind={activeCall.kind}
        onEnd={onEndCall}
      />
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between px-4 pb-2 pt-3">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Panggilan
        </h1>
        <span className="rounded-full bg-willow-light px-2.5 py-1 text-[11px] font-semibold text-willow-dark">
          Stream · {STREAM_APP_ID}
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {rooms.length === 0 ? (
          <div className="py-16 text-center text-[13.5px] text-willow-muted">
            Belum ada kontak atau riwayat panggilan.
          </div>
        ) : (
          rooms.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-2xl px-3 py-2.5 hover:bg-willow-surface"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-willow-light text-[13px] font-bold text-willow-dark">
                  {r.name.replace(/^@/, '').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[14.5px] font-semibold text-willow-ink">
                    {r.name}
                  </p>
                  <p className="text-[12px] text-willow-muted">
                    Rekam · Transkrip · Screen Share · HLS/RTMP · SIP
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onStartCall(r.id, r.name, 'voice')}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-primary hover:bg-willow-light"
                >
                  <Phone className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(r.id, r.name, 'video')}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-primary hover:bg-willow-light"
                >
                  <Video className="h-[19px] w-[19px]" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
