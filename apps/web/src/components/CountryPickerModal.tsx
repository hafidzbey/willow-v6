import { useMemo, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { COUNTRIES, POPULAR_COUNTRY_ISOS, type CountryOption } from '../data/countries'

interface CountryPickerModalProps {
  selectedIso: string
  onSelect: (country: CountryOption) => void
  onClose: () => void
}

export function CountryPickerModal({
  selectedIso,
  onSelect,
  onClose,
}: CountryPickerModalProps) {
  const [query, setQuery] = useState('')

  const { popular, filtered } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const qDigits = q.replace(/\+/g, '')
    const popularList = POPULAR_COUNTRY_ISOS.map((iso) =>
      COUNTRIES.find((c) => c.iso === iso)
    ).filter((c): c is CountryOption => Boolean(c))

    if (!q) {
      return {
        popular: popularList,
        filtered: [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name)),
      }
    }

    const matches = COUNTRIES.filter((c) => {
      const nameMatch = c.name.toLowerCase().includes(q)
      const isoMatch = c.iso.toLowerCase().includes(q)
      const dialMatch =
        c.dial.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.dial.replace(/\+/g, '').includes(qDigits))
      return nameMatch || isoMatch || dialMatch
    }).sort((a, b) => a.name.localeCompare(b.name))

    return { popular: [], filtered: matches }
  }, [query])

  const renderRow = (c: CountryOption, keyPrefix = '') => {
    const isSelected = c.iso === selectedIso
    return (
      <button
        key={`${keyPrefix}${c.iso}`}
        type="button"
        onClick={() => {
          onSelect(c)
          onClose()
        }}
        className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
          isSelected ? 'bg-willow-light/80' : 'hover:bg-willow-surface'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-[20px] leading-none">{c.flag}</span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-willow-ink">
              {c.name}
            </p>
            <p className="text-[11.5px] text-willow-muted">{c.iso}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-[13px] font-semibold text-willow-dark">
            {c.dial}
          </span>
          {isSelected && <Check className="h-4 w-4 text-willow-primary" />}
        </div>
      </button>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111B15]/45 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[24px] bg-white shadow-2xl md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-willow-border px-4 py-3">
          <div>
            <h3 className="text-[16px] font-bold text-willow-ink">
              Pilih Kode Negara
            </h3>
            <p className="text-[11.5px] text-willow-muted">
              {COUNTRIES.length} negara & wilayah di seluruh dunia
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-willow-surface text-willow-ink hover:bg-willow-light"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-willow-border px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-willow-muted" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari negara, kode ISO, atau +kode (mis: Japan, US, +65)"
              className="w-full rounded-full border border-willow-border bg-willow-surface py-2.5 pl-9 pr-4 text-[13.5px] text-willow-ink outline-none focus:border-willow-primary focus:bg-white"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2">
          {popular.length > 0 && (
            <div className="mb-3">
              <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-willow-muted">
                Populer
              </p>
              <div className="space-y-0.5">
                {popular.map((c) => renderRow(c, 'pop-'))}
              </div>
            </div>
          )}

          <div>
            <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-willow-muted">
              {query.trim()
                ? `Hasil (${filtered.length})`
                : 'Semua Negara (Seluruh Dunia)'}
            </p>
            {filtered.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-willow-muted">
                Negara tidak ditemukan untuk "{query}".
              </p>
            ) : (
              <div className="space-y-0.5">
                {filtered.map((c) => renderRow(c))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
