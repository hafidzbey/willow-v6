import { ArrowLeft } from 'lucide-react'
import { AppearanceView } from './account/AppearanceView'
import { BillingViews } from './account/BillingViews'
import { ContactsView } from './account/ContactsView'
import { DevicesView } from './account/DevicesView'
import { NotificationsView } from './account/NotificationsView'
import { PrivacyView } from './account/PrivacyView'
import { ReportsView } from './account/ReportsView'

export type AccountSubView =
  | null
  | 'billing'
  | 'checkout'
  | 'payment-status'
  | 'privacy'
  | 'notifications'
  | 'contacts'
  | 'reports'
  | 'devices'
  | 'appearance'

interface AccountSubScreensProps {
  view: Exclude<AccountSubView, null>
  me: string
  onBack: () => void
  onNavigate: (next: AccountSubView) => void
}

const VIEW_TITLES: Record<Exclude<AccountSubView, null>, string> = {
  billing: 'Paket & Kuota',
  checkout: 'Checkout Paket',
  'payment-status': 'Status Pembayaran',
  privacy: 'Privasi & Keamanan',
  notifications: 'Notifikasi',
  contacts: 'Kontak & Blokir',
  reports: 'Laporan & Ekspor Data',
  devices: 'Perangkat & Sinkronisasi',
  appearance: 'Tampilan & Tema',
}

export function AccountSubScreens({
  view,
  me,
  onBack,
  onNavigate,
}: AccountSubScreensProps) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center gap-2 border-b border-willow-border px-3 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="text-[18px] font-bold text-willow-ink">
          {VIEW_TITLES[view]}
        </h2>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        {(view === 'billing' ||
          view === 'checkout' ||
          view === 'payment-status') && (
          <BillingViews view={view} onNavigate={onNavigate} />
        )}
        {view === 'privacy' && <PrivacyView me={me} />}
        {view === 'notifications' && <NotificationsView />}
        {view === 'contacts' && <ContactsView />}
        {view === 'reports' && <ReportsView />}
        {view === 'devices' && <DevicesView me={me} />}
        {view === 'appearance' && <AppearanceView />}
      </div>
    </div>
  )
}
