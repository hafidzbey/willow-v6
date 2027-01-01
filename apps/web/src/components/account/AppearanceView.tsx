import { Palette } from 'lucide-react'

export function AppearanceView() {
  return (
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
  )
}
