import { useState } from 'react'
import { ArrowLeft, ChevronRight, Grid, Search } from 'lucide-react'
import { ALL_ROUTES, ROUTE_GROUPS, type RouteGroup } from '../data/routesRegistry'
import { RouteCatalogRenderer } from './RouteCatalogRenderer'

interface AllScreensExplorerProps {
  me: string
  onBack: () => void
}

export function AllScreensExplorer({ me, onBack }: AllScreensExplorerProps) {
  const [selectedGroup, setSelectedGroup] = useState<'All' | RouteGroup>('All')
  const [query, setQuery] = useState('')
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null)

  const activeRoute = activeRouteId
    ? ALL_ROUTES.find((r) => r.id === activeRouteId) || null
    : null

  if (activeRoute) {
    return (
      <RouteCatalogRenderer
        route={activeRoute}
        me={me}
        onBack={() => setActiveRouteId(null)}
        onSelectRoute={(id) => setActiveRouteId(id)}
      />
    )
  }

  const filtered = ALL_ROUTES.filter((r) => {
    if (selectedGroup !== 'All' && r.group !== selectedGroup) return false
    if (!query.trim()) return true
    const q = query.trim().toLowerCase()
    return (
      r.title.toLowerCase().includes(q) ||
      r.subtitle.toLowerCase().includes(q) ||
      r.group.toLowerCase().includes(q)
    )
  })

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between border-b border-willow-border px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-[17px] font-extrabold text-willow-ink">
              Semua Layar Willow
            </h2>
            <p className="text-[11px] text-willow-muted">
              {ALL_ROUTES.length} rute lengkap (95 inti + 12 Membership Beta)
            </p>
          </div>
        </div>
        <Grid className="h-5 w-5 text-willow-primary" />
      </header>

      {/* Search */}
      <div className="px-4 pt-3">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-willow-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari dari 107 rute (OTP, Gantt, Poll, Billing...)"
            className="w-full rounded-full bg-willow-surface py-2.5 pl-9 pr-4 text-[13.5px] text-willow-ink outline-none focus:ring-2 focus:ring-willow-primary/30"
          />
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5">
        {(['All', ...ROUTE_GROUPS] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setSelectedGroup(g)}
            className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition ${
              selectedGroup === g
                ? 'bg-willow-primary text-white'
                : 'bg-willow-surface text-willow-muted hover:text-willow-ink'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Routes List */}
      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
        {filtered.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setActiveRouteId(r.id)}
            className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-willow-border bg-white px-3.5 py-2.5 text-left transition hover:border-willow-primary/40 hover:bg-willow-surface"
          >
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-2">
                <span className="truncate text-[14px] font-semibold text-willow-ink">
                  {r.title}
                </span>
                <span className="rounded-full bg-willow-light px-2 py-0.5 text-[10px] font-bold text-willow-dark">
                  {r.group}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[12px] text-willow-muted">
                {r.subtitle}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-willow-muted" />
          </button>
        ))}
      </div>
    </div>
  )
}
