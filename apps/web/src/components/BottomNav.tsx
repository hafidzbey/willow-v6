import { Briefcase, Compass, MessageCircle, Phone, User } from 'lucide-react'
import type { Screen } from '../types'

export type MainTab = 'chats' | 'explore' | 'calls' | 'work' | 'me'

interface BottomNavProps {
  active: Screen
  unreadTotal?: number
  onNavigate: (screen: MainTab) => void
}

export function BottomNav({ active, unreadTotal = 0, onNavigate }: BottomNavProps) {
  const items: Array<{
    id: MainTab
    label: string
    icon: typeof MessageCircle
    badge?: number
  }> = [
    { id: 'chats', label: 'Obrolan', icon: MessageCircle, badge: unreadTotal },
    { id: 'explore', label: 'Jelajah', icon: Compass },
    { id: 'calls', label: 'Panggilan', icon: Phone },
    { id: 'work', label: 'Ruang', icon: Briefcase },
    { id: 'me', label: 'Saya', icon: User },
  ]

  return (
    <nav className="grid grid-cols-5 border-t border-willow-border bg-white/95 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur">
      {items.map((item) => {
        const Icon = item.icon
        const isActive =
          active === item.id ||
          (item.id === 'work' && (active === 'board' || active === 'todo' || active === 'ai' || active === 'assistant'))
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 py-1 transition ${
              isActive ? 'text-willow-primary' : 'text-willow-muted hover:text-willow-ink'
            }`}
          >
            <div className="relative">
              <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.3 : 1.8} />
              {item.badge && item.badge > 0 ? (
                <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-willow-primary px-1 text-[10px] font-bold text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </div>
            <span className={`text-[10.5px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
              {item.label}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
