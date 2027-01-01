import { useState } from 'react'
import { Clock, CreditCard, RefreshCw } from 'lucide-react'

export type BillingViewKey = 'billing' | 'checkout' | 'payment-status'

type PlanId = 'free' | 'pro' | 'team'

interface PlanConfig {
  id: PlanId
  name: string
  priceLabel: string
  priceShort: string
  entitlement: string
  summary: string
}

const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Gratis',
    priceLabel: 'Rp0',
    priceShort: 'Rp0',
    entitlement: '30 menit Notulen AI sekali coba · Chat & tugas manual gratis',
    summary: 'Paket aktif bawaan pada versi beta.',
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: 'Rp49.000/bulan',
    priceShort: 'Rp49.000',
    entitlement: '360 menit (6 jam) Notulen AI pribadi/bulan',
    summary: '360 menit (6 jam) Notulen AI pribadi/bulan, Action Plan & Mind Map.',
  },
  team: {
    id: 'team',
    name: 'Team',
    priceLabel: 'Rp199.000/bulan',
    priceShort: 'Rp199.000',
    entitlement: '5 anggota inti & 1.800 menit (30 jam) Notulen AI bersama',
    summary:
      '5 anggota inti & 1.800 menit (30 jam) Notulen AI per workspace. Tamu tetap gratis.',
  },
}

interface BillingViewsProps {
  view: BillingViewKey
  onNavigate: (next: BillingViewKey) => void
}

export function BillingViews({ view, onNavigate }: BillingViewsProps) {
  // activePlan is server-authoritative (read-only until billing backend is live).
  // selectedPlan is strictly a UI preview selection and NEVER mutates activePlan.
  const activePlan: PlanId = 'free'
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'team'>('pro')
  const [billingNotice, setBillingNotice] = useState('')

  const currentPlan = PLANS[activePlan]
  const previewPlan = PLANS[selectedPlan]

  if (view === 'checkout') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-willow-border bg-willow-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-willow-dark">
              <CreditCard className="h-5 w-5" />
              <b className="text-[15px]">Ringkasan Paket ({previewPlan.name})</b>
            </div>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-800">
              Pratinjau Beta
            </span>
          </div>
          <p className="mt-2 text-[24px] font-extrabold text-willow-ink">
            {previewPlan.priceShort}
            <span className="text-[13px] font-normal text-willow-muted"> / bulan</span>
          </p>
          <p className="mt-1 text-[12.5px] text-willow-muted">
            {previewPlan.entitlement}
          </p>
          <p className="mt-2 text-[12px] text-willow-muted">
            Tidak ada auto-charge bila kuota habis. Paket hanya aktif setelah server
            memverifikasi pembayaran asli.
          </p>
        </div>

        <button
          type="button"
          disabled
          className="w-full cursor-not-allowed rounded-full bg-willow-dark/45 py-3.5 text-[14px] font-semibold text-white"
        >
          Pembayaran Online Segera Hadir
        </button>

        <p className="text-center text-[12px] text-willow-muted">
          Paket aktif Anda saat ini tetap <b>{currentPlan.name} ({currentPlan.priceLabel})</b>.
        </p>
      </div>
    )
  }

  if (view === 'payment-status') {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-willow-light text-willow-dark">
          <Clock className="h-8 w-8" />
        </div>
        <h3 className="text-[20px] font-bold text-willow-ink">
          Tidak Ada Transaksi Terverifikasi
        </h3>
        <p className="text-[13px] text-willow-muted">
          Paket hanya aktif setelah server memverifikasi callback pembayaran.
          Saat ini paket aktif Anda tetap <b>{currentPlan.name} ({currentPlan.priceLabel})</b>.
        </p>
        {billingNotice && (
          <p className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12.5px] font-medium text-amber-900">
            {billingNotice}
          </p>
        )}
        <button
          type="button"
          onClick={() =>
            setBillingNotice(
              'Server verifikasi pembayaran belum aktif pada versi beta. Paket aktif tetap Gratis (Rp0).'
            )
          }
          className="w-full cursor-pointer rounded-full bg-willow-primary py-3 text-[14px] font-semibold text-white"
        >
          Periksa Status Pembayaran
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3.5">
      <div className="rounded-2xl border border-willow-primary/30 bg-willow-light/60 p-4">
        <p className="text-[12px] font-semibold text-willow-dark">Paket Aktif</p>
        <p className="mt-0.5 text-[22px] font-extrabold text-willow-ink">
          {currentPlan.name} · {currentPlan.priceLabel}
        </p>
        <p className="mt-1 text-[12.5px] text-willow-muted">
          {currentPlan.entitlement}
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <span>
          Pembayaran & aktivasi paket berbayar <b>segera hadir</b>. Pada versi
          beta ini seluruh akun tetap menggunakan paket <b>Gratis (Rp0)</b>.
        </span>
      </div>

      <div className="grid gap-2.5">
        {(['pro', 'team'] as const).map((planId) => {
          const plan = PLANS[planId]
          const isPrimary = planId === 'pro'
          return (
            <div
              key={plan.id}
              className="rounded-2xl border border-willow-border bg-white p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <b className="text-[15px] text-willow-ink">{plan.name}</b>
                  <span className="rounded-full bg-willow-surface px-2 py-0.5 text-[10.5px] font-semibold text-willow-muted">
                    Segera hadir
                  </span>
                </div>
                <span className="font-bold text-willow-dark">{plan.priceLabel}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-willow-muted">{plan.summary}</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlan(planId)
                  setBillingNotice('')
                  onNavigate('checkout')
                }}
                className={`mt-3 w-full cursor-pointer rounded-full py-2.5 text-[13px] font-semibold ${
                  isPrimary
                    ? 'bg-willow-primary text-white'
                    : 'border border-willow-border bg-white text-willow-dark'
                }`}
              >
                Lihat Pratinjau {plan.name}
              </button>
            </div>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => {
          setBillingNotice('')
          onNavigate('payment-status')
        }}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-surface py-3 text-[13px] font-semibold text-willow-ink"
      >
        <RefreshCw className="h-4 w-4 text-willow-primary" />
        <span>Status & Riwayat Pembayaran</span>
      </button>
    </div>
  )
}
