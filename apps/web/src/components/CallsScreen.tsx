import { Phone, PhoneOff, Video, Volume2, MicOff } from 'lucide-react'
import type { ChatRoom } from '../types'

interface CallsScreenProps {
  rooms: ChatRoom[]
  activeCall: { name: string; kind: 'voice' | 'video' } | null
  onStartCall: (name: string, kind: 'voice' | 'video') => void
  onEndCall: () => void
}

export function CallsScreen({
  rooms,
  activeCall,
  onStartCall,
  onEndCall,
}: CallsScreenProps) {
  if (activeCall) {
    return (
      <div className="flex flex-1 flex-col items-center justify-between bg-willow-dark px-6 py-12 text-white">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-white/15 text-[28px] font-bold">
            {activeCall.name.replace(/^@/, '').slice(0, 2).toUpperCase()}
          </div>
          <h2 className="text-[24px] font-bold">{activeCall.name}</h2>
          <p className="mt-1 text-[14px] text-white/80">
            {activeCall.kind === 'video' ? 'Video Call' : 'Voice Call'} · Connecting via MatrixRTC…
          </p>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            className="flex h-13 w-13 cursor-pointer items-center justify-center rounded-full bg-white/15"
          >
            <Volume2 className="h-6 w-6" />
          </button>
          <button
            type="button"
            className="flex h-13 w-13 cursor-pointer items-center justify-center rounded-full bg-white/15"
          >
            <MicOff className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={onEndCall}
            className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-willow-danger text-white shadow-lg"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="px-4 pb-2 pt-3">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Calls
        </h1>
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
                  <p className="text-[12px] text-willow-muted">MatrixRTC siap</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onStartCall(r.name, 'voice')}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-primary hover:bg-willow-light"
                >
                  <Phone className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(r.name, 'video')}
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
