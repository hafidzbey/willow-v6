import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  Clock,
  FileText,
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import {
  cancelReminder,
  createOrganization,
  createReminder,
  createWorkosPage,
  createWorkspace,
  decideWorkosApproval,
  listOrganizationMembers,
  listOrganizations,
  listReminders,
  listWorkosApprovals,
  listWorkosPages,
  listWorkspaces,
  type OrganizationDto,
  type OrganizationMemberDto,
  type ReminderDto,
  type WorkosApprovalDto,
  type WorkosPageDto,
  type WorkspaceDto,
} from '../lib/willowFeatureApi'

export type WorkspaceSubView =
  | null
  | 'record'
  | 'quota'
  | 'minutes'
  | 'calendar'
  | 'drive'
  | 'team'

interface WorkspaceSubScreensProps {
  view: Exclude<WorkspaceSubView, null>
  onBack: () => void
  onNavigate: (next: WorkspaceSubView) => void
  onOpenBilling: () => void
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export function WorkspaceSubScreens({
  view,
  onBack,
  onOpenBilling,
}: WorkspaceSubScreensProps) {
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Calendar / Reminders (PostgreSQL)
  const [reminders, setReminders] = useState<ReminderDto[]>([])
  const [remBody, setRemBody] = useState('')
  const [remWhen, setRemWhen] = useState(() => {
    const d = new Date(Date.now() + 3600 * 1000)
    d.setMinutes(0, 0, 0)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  })

  // Organizations & Workspaces (PostgreSQL)
  const [orgs, setOrgs] = useState<OrganizationDto[]>([])
  const [selectedOrgId, setSelectedOrgId] = useState('')
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([])
  const [selectedWsId, setSelectedWsId] = useState('')
  const [orgMembers, setOrgMembers] = useState<OrganizationMemberDto[]>([])
  const [newOrgName, setNewOrgName] = useState('')
  const [newWsName, setNewWsName] = useState('')

  // WorkOS Pages & Approvals (API Staging)
  const [pages, setPages] = useState<WorkosPageDto[]>([])
  const [approvals, setApprovals] = useState<WorkosApprovalDto[]>([])
  const [newPageTitle, setNewPageTitle] = useState('')
  const [newPageContent, setNewPageContent] = useState('')

  const loadReminders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await listReminders()
      setReminders(Array.isArray(res.data) ? res.data : [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengingat.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadOrgs = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await listOrganizations()
      const arr = Array.isArray(list) ? list : []
      setOrgs(arr)
      if (arr.length > 0) {
        setSelectedOrgId((prev) => (prev && arr.some((o) => o.id === prev) ? prev : arr[0].id))
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat organisasi.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setError('')
    setNotice('')
    if (view === 'calendar') void loadReminders()
    if (view === 'team' || view === 'drive') void loadOrgs()
  }, [view, loadReminders, loadOrgs])

  useEffect(() => {
    if ((view !== 'team' && view !== 'drive') || !selectedOrgId) return
    let active = true
    Promise.all([
      listWorkspaces(selectedOrgId),
      view === 'team' ? listOrganizationMembers(selectedOrgId) : Promise.resolve([]),
    ])
      .then(([wsList, memList]) => {
        if (!active) return
        const wArr = Array.isArray(wsList) ? wsList : []
        setWorkspaces(wArr)
        if (wArr.length > 0) {
          setSelectedWsId((prev) => (prev && wArr.some((w) => w.id === prev) ? prev : wArr[0].id))
        } else {
          setSelectedWsId('')
        }
        if (view === 'team') setOrgMembers(Array.isArray(memList) ? memList : [])
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat workspace.')
      })
    return () => {
      active = false
    }
  }, [view, selectedOrgId])

  useEffect(() => {
    if (view !== 'drive' || !selectedWsId) {
      setPages([])
      setApprovals([])
      return
    }
    let active = true
    setLoading(true)
    Promise.all([listWorkosPages(selectedWsId), listWorkosApprovals(selectedWsId)])
      .then(([pg, ap]) => {
        if (!active) return
        setPages(Array.isArray(pg) ? pg : [])
        setApprovals(Array.isArray(ap.items) ? ap.items : [])
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat WorkOS.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [view, selectedWsId])

  const handleCreateReminder = async (e: FormEvent) => {
    e.preventDefault()
    if (!remBody.trim() || !remWhen) return
    setError('')
    try {
      const created = await createReminder(remBody, new Date(remWhen).toISOString())
      setReminders((prev) => [created, ...prev])
      setRemBody('')
      setNotice('Pengingat tersimpan di PostgreSQL.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat pengingat.')
    }
  }

  const handleCancelReminder = async (id: string) => {
    try {
      const updated = await cancelReminder(id)
      setReminders((prev) => prev.map((r) => (r.id === id ? updated : r)))
      setNotice('Pengingat dibatalkan.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan pengingat.')
    }
  }

  const handleCreateOrg = async (e: FormEvent) => {
    e.preventDefault()
    const name = newOrgName.trim()
    if (name.length < 2) return
    const slug = `${slugify(name) || 'org'}-${Date.now().toString(36).slice(-4)}`
    setError('')
    try {
      const created = await createOrganization({ name, slug })
      setOrgs((prev) => [...prev, created])
      setSelectedOrgId(created.id)
      setNewOrgName('')
      setNotice(`Organisasi "${created.name}" dibuat di PostgreSQL.`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat organisasi.')
    }
  }

  const handleCreateWorkspace = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedOrgId || newWsName.trim().length < 2) return
    setError('')
    try {
      const created = await createWorkspace({
        organizationId: selectedOrgId,
        name: newWsName,
        aiEnabled: false,
      })
      setWorkspaces((prev) => [...prev, created])
      setSelectedWsId(created.id)
      setNewWsName('')
      setNotice(`Workspace "${created.name}" dibuat di PostgreSQL.`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat workspace.')
    }
  }

  const handleCreatePage = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedWsId || !newPageTitle.trim()) return
    setError('')
    try {
      const created = await createWorkosPage(selectedWsId, newPageTitle, newPageContent)
      setPages((prev) => [created, ...prev])
      setNewPageTitle('')
      setNewPageContent('')
      setNotice('Dokumen WorkOS dibuat.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat dokumen.')
    }
  }

  const handleDecideApproval = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      const updated = await decideWorkosApproval(id, decision)
      setApprovals((prev) => prev.map((a) => (a.id === id ? updated : a)))
      setNotice(`Approval ditandai ${decision}.`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memproses approval.')
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-willow-border px-3 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="truncate text-[17px] font-bold text-willow-ink">
            {view === 'record' && 'Rekam Percakapan'}
            {view === 'quota' && 'Kuota Notulen AI'}
            {view === 'minutes' && 'Meeting Minutes'}
            {view === 'calendar' && 'Kalender & Pengingat'}
            {view === 'drive' && 'WorkOS Dokumen & Approval'}
            {view === 'team' && 'Organisasi & Team Workspace'}
          </h2>
        </div>
        {(view === 'calendar' || view === 'team' || view === 'drive') && (
          <button
            type="button"
            onClick={() => {
              if (view === 'calendar') void loadReminders()
              else void loadOrgs()
            }}
            aria-label="Muat ulang"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-dark hover:bg-willow-surface"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        )}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {notice && (
          <p className="rounded-2xl bg-willow-light/70 px-3.5 py-2.5 text-[12px] font-medium text-willow-dark">
            {notice}
          </p>
        )}
        {error && (
          <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12px] font-medium text-willow-danger">
            {error}
          </p>
        )}

        {(view === 'record' || view === 'quota' || view === 'minutes') && (
          <div className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50/80 p-5 text-amber-950">
            <div className="flex items-center gap-2 font-bold">
              <Clock className="h-5 w-5 text-amber-600" />
              <span>Endpoint Belum Tersedia di Backend</span>
            </div>
            <p className="text-[13px] leading-relaxed">
              Perekaman audio persisten, layanan transkripsi STT, ledger kuota Notulen AI
              (<code>quota_bucket</code> / <code>quota_reservation</code>), dan hasil Meeting Minutes belum
              diimplementasikan di <code>apps/api</code>. Angka simulasi statis telah dihapus agar tidak
              menyesatkan.
            </p>
            <button
              type="button"
              onClick={onOpenBilling}
              className="cursor-pointer rounded-full bg-willow-dark px-4 py-2 text-[12.5px] font-semibold text-white"
            >
              Lihat Paket &amp; Kuota (Pratinjau)
            </button>
          </div>
        )}

        {view === 'calendar' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-willow-dark">
                <CalendarIcon className="h-4 w-4" />
                Pengingat Aktif (<code>/v1/reminders</code>)
              </span>
              <span className="rounded-full bg-willow-light px-2 py-0.5 text-[10.5px] font-bold text-willow-dark">
                PostgreSQL Live
              </span>
            </div>

            <form onSubmit={(e) => void handleCreateReminder(e)} className="space-y-2.5 rounded-2xl border border-willow-border bg-willow-surface/50 p-3.5">
              <input
                value={remBody}
                onChange={(e) => setRemBody(e.target.value)}
                placeholder="Judul pengingat (mis. Follow-up klien)…"
                className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[13px] outline-none focus:border-willow-primary"
              />
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={remWhen}
                  onChange={(e) => setRemWhen(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-willow-border bg-white px-3 py-2 text-[12.5px] outline-none focus:border-willow-primary"
                />
                <button
                  type="submit"
                  disabled={!remBody.trim()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-willow-primary px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Simpan
                </button>
              </div>
            </form>

            {loading && reminders.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-willow-muted">Memuat pengingat…</p>
            ) : reminders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
                Belum ada pengingat tersimpan untuk akun Anda.
              </p>
            ) : (
              <div className="space-y-2">
                {reminders.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-willow-border bg-white p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-willow-ink">{r.body}</p>
                      <p className="mt-0.5 text-[11.5px] text-willow-muted">
                        {formatDateTime(r.remindAt)} · <b>{r.status}</b>
                      </p>
                    </div>
                    {r.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => void handleCancelReminder(r.id)}
                        className="shrink-0 cursor-pointer rounded-full border border-willow-border px-2.5 py-1 text-[11px] font-semibold text-willow-danger hover:bg-red-50"
                      >
                        Batalkan
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'team' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-willow-dark">
                <Users className="h-4 w-4" />
                Organisasi &amp; Workspace
              </span>
              <span className="rounded-full bg-willow-light px-2 py-0.5 text-[10.5px] font-bold text-willow-dark">
                PostgreSQL Live
              </span>
            </div>

            <form onSubmit={(e) => void handleCreateOrg(e)} className="flex gap-2">
              <input
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="Buat organisasi baru…"
                className="min-w-0 flex-1 rounded-full border border-willow-border bg-willow-surface px-3.5 py-2 text-[13px] outline-none focus:border-willow-primary focus:bg-white"
              />
              <button
                type="submit"
                disabled={newOrgName.trim().length < 2}
                className="shrink-0 cursor-pointer rounded-full bg-willow-dark px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
              >
                Buat Org
              </button>
            </form>

            {orgs.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
                Anda belum tergabung di organisasi mana pun.
              </p>
            ) : (
              <>
                <select
                  value={selectedOrgId}
                  onChange={(e) => setSelectedOrgId(e.target.value)}
                  className="w-full rounded-2xl border border-willow-border bg-white px-3.5 py-2.5 text-[13.5px] font-semibold text-willow-ink"
                >
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.role})
                    </option>
                  ))}
                </select>

                <form onSubmit={(e) => void handleCreateWorkspace(e)} className="flex gap-2">
                  <input
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder="Tambah workspace di organisasi ini…"
                    className="min-w-0 flex-1 rounded-full border border-willow-border bg-willow-surface px-3.5 py-2 text-[13px] outline-none focus:border-willow-primary focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={newWsName.trim().length < 2}
                    className="shrink-0 cursor-pointer rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
                  >
                    Tambah
                  </button>
                </form>

                <div className="space-y-2">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
                    Workspace ({workspaces.length})
                  </p>
                  {workspaces.map((w) => (
                    <div key={w.id} className="rounded-2xl border border-willow-border p-3">
                      <p className="text-[13.5px] font-bold text-willow-ink">{w.name}</p>
                      <p className="text-[11.5px] text-willow-muted">
                        AI: {(w.aiEnabled ?? w.policy?.aiEnabled) ? 'Aktif' : 'Nonaktif'}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
                    Anggota Organisasi ({orgMembers.length})
                  </p>
                  {orgMembers.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-2xl border border-willow-border px-3 py-2.5 text-[13px]">
                      <span className="font-semibold text-willow-ink">{m.displayName}</span>
                      <span className="rounded-full bg-willow-surface px-2.5 py-0.5 text-[11px] font-semibold text-willow-dark">
                        {m.role}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {view === 'drive' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-willow-dark">
                <FileText className="h-4 w-4" />
                WorkOS Pages &amp; Approvals
              </span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                In-Memory Staging
              </span>
            </div>

            {orgs.length === 0 || workspaces.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
                Buat organisasi dan workspace terlebih dahulu di menu <b>Pengaturan Team</b> untuk mengakses halaman WorkOS.
              </p>
            ) : (
              <>
                <select
                  value={selectedWsId}
                  onChange={(e) => setSelectedWsId(e.target.value)}
                  className="w-full rounded-2xl border border-willow-border bg-white px-3.5 py-2.5 text-[13.5px] font-semibold text-willow-ink"
                >
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      Workspace: {w.name}
                    </option>
                  ))}
                </select>

                <form onSubmit={(e) => void handleCreatePage(e)} className="space-y-2 rounded-2xl border border-willow-border bg-willow-surface/50 p-3.5">
                  <input
                    value={newPageTitle}
                    onChange={(e) => setNewPageTitle(e.target.value)}
                    placeholder="Judul dokumen baru…"
                    className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[13px] outline-none focus:border-willow-primary"
                  />
                  <textarea
                    value={newPageContent}
                    onChange={(e) => setNewPageContent(e.target.value)}
                    placeholder="Isi paragraf pertama (opsional)…"
                    rows={2}
                    className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[12.5px] outline-none focus:border-willow-primary"
                  />
                  <button
                    type="submit"
                    disabled={!newPageTitle.trim()}
                    className="cursor-pointer rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
                  >
                    Simpan Dokumen
                  </button>
                </form>

                <div className="space-y-2">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
                    Dokumen ({pages.length})
                  </p>
                  {pages.length === 0 ? (
                    <p className="text-[12.5px] text-willow-muted">Belum ada dokumen.</p>
                  ) : (
                    pages.map((p) => (
                      <div key={p.id} className="rounded-2xl border border-willow-border p-3">
                        <p className="text-[13.5px] font-bold text-willow-ink">{p.title}</p>
                        {p.blocks?.[0]?.content && (
                          <p className="mt-0.5 line-clamp-2 text-[12px] text-willow-muted">
                            {p.blocks[0].content}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
                    Persetujuan Tim ({approvals.length})
                  </p>
                  {approvals.length === 0 ? (
                    <p className="text-[12.5px] text-willow-muted">Belum ada pengajuan approval.</p>
                  ) : (
                    approvals.map((a) => (
                      <div key={a.id} className="rounded-2xl border border-willow-border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[13.5px] font-bold text-willow-ink">{a.title}</p>
                            <p className="text-[11.5px] text-willow-muted">
                              {a.type} · <b>{a.status}</b>
                            </p>
                          </div>
                          {a.status === 'PENDING' && (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDecideApproval(a.id, 'APPROVED')}
                                aria-label="Setujui"
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDecideApproval(a.id, 'REJECTED')}
                                aria-label="Tolak"
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-red-50 text-willow-danger"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
