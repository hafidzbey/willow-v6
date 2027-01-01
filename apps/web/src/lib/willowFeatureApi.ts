import { createUuid } from './helpers'
import { getSession, nestFetch } from './willowApiAdapter'

// ── Social (Moments) ───────────────────────────────────────────────────────
export interface MomentPostDto {
  id: string
  authorId: string
  author: {
    id: string
    displayName: string
    username?: string | null
    photoUrl?: string | null
  }
  type: 'TEXT' | 'PHOTO' | 'VIDEO'
  content: string | null
  mediaUrls: string[]
  location: string | null
  visibility: 'ALL_FRIENDS' | 'EXCEPT' | 'ONLY' | 'PRIVATE'
  likes: Array<{ userId: string; displayName?: string; createdAt?: string }>
  comments: Array<{ id: string; userId: string; displayName?: string; content: string; createdAt: string }>
  createdAt: string
}

export async function getMomentsFeed(limit = 20): Promise<MomentPostDto[]> {
  return nestFetch<MomentPostDto[]>(`/social/moments/feed?limit=${limit}`)
}

export async function createMoment(content: string): Promise<MomentPostDto> {
  return nestFetch<MomentPostDto>('/social/moments', {
    method: 'POST',
    body: { type: 'TEXT', content: content.trim(), visibility: 'ALL_FRIENDS' },
  })
}

export async function toggleMomentLike(momentId: string): Promise<unknown> {
  return nestFetch(`/social/moments/${encodeURIComponent(momentId)}/like`, {
    method: 'POST',
  })
}

export async function deleteMoment(momentId: string): Promise<void> {
  await nestFetch(`/social/moments/${encodeURIComponent(momentId)}`, {
    method: 'DELETE',
  })
}

// ── Payments (Sandbox API) ─────────────────────────────────────────────────
export interface PaymentBalanceDto {
  balance: number
  currency: string
  formattedBalance: string
  status: string
}

export interface PaymentHistoryDto {
  id: string
  type: 'P2P_TRANSFER' | 'QRIS' | 'SPLIT_BILL' | 'TOPUP'
  amount: number
  currency: string
  direction: 'DEBIT' | 'CREDIT'
  title: string
  createdAt: string
  status: string
}

export async function getPaymentBalance(): Promise<PaymentBalanceDto> {
  return nestFetch<PaymentBalanceDto>('/payments/balance')
}

export async function getPaymentHistory(): Promise<PaymentHistoryDto[]> {
  return nestFetch<PaymentHistoryDto[]>('/payments/history')
}

// ── Mini Apps (Server Catalog) ─────────────────────────────────────────────
export interface MiniAppDto {
  id: string
  name: string
  icon: string
  developer: string
  category: 'WORK' | 'COMMERCE' | 'UTILITIES' | 'LIFESTYLE'
  description: string
  version: string
  entryUrl: string
  permissions: string[]
}

export interface MiniAppLaunchDto {
  miniAppId: string
  launchSessionId: string
  authToken: string
  expiresAt: string
}

export async function getMiniApps(category?: string): Promise<MiniAppDto[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return nestFetch<MiniAppDto[]>(`/miniapps${qs}`)
}

export async function launchMiniApp(id: string): Promise<MiniAppLaunchDto> {
  return nestFetch<MiniAppLaunchDto>(`/miniapps/${encodeURIComponent(id)}/launch-token`, {
    method: 'POST',
  })
}

// ── AI Catch Up & Consent (PostgreSQL) ─────────────────────────────────────
export interface AiConsentStatusDto {
  granted: boolean
  policyVersion: string
  grantedAt: string | null
  members: Array<{
    userId: string
    displayName: string
    consented: boolean
  }>
}

export interface AiCatchUpItem {
  text?: string
  title?: string
  summary?: string
  [key: string]: unknown
}

export interface AiCatchUpResultDto {
  artifactId: string
  grounded: boolean
  summary: {
    decisions: Array<string | AiCatchUpItem>
    tasks: Array<string | AiCatchUpItem>
    approvals: Array<string | AiCatchUpItem>
    risks: Array<string | AiCatchUpItem>
    questions: Array<string | AiCatchUpItem>
    context: Array<string | AiCatchUpItem>
  }
  citations: unknown[]
  fromSeq: number
  toSeq: number
  generatedAt: string
  reason?: string
}

export async function getAiConsentStatus(conversationId: string): Promise<AiConsentStatusDto> {
  return nestFetch<AiConsentStatusDto>(`/conversations/${encodeURIComponent(conversationId)}/ai/consent`)
}

export async function grantAiConsent(conversationId: string): Promise<{ granted: boolean; policyVersion: string; grantedAt: string }> {
  return nestFetch(`/conversations/${encodeURIComponent(conversationId)}/ai/consent`, { method: 'POST' })
}

export async function revokeAiConsent(conversationId: string): Promise<{ granted: boolean; revoked: number }> {
  return nestFetch(`/conversations/${encodeURIComponent(conversationId)}/ai/consent/revoke`, { method: 'POST' })
}

export async function runAiCatchUp(conversationId: string, sinceSeq?: number): Promise<AiCatchUpResultDto> {
  return nestFetch<AiCatchUpResultDto>(`/conversations/${encodeURIComponent(conversationId)}/ai/catch-up`, {
    method: 'POST',
    body: sinceSeq !== undefined ? { sinceSeq } : {},
  })
}

// ── Reminders / Calendar (PostgreSQL) ──────────────────────────────────────
export interface ReminderDto {
  id: string
  body: string
  remindAt: string
  status: 'PENDING' | 'SENT' | 'CANCELLED' | 'FAILED'
  sentAt: string | null
  createdAt: string
}

export async function listReminders(status?: string): Promise<{ data: ReminderDto[]; total: number }> {
  const qs = status ? `?status=${encodeURIComponent(status)}&limit=50` : '?limit=50'
  return nestFetch<{ data: ReminderDto[]; total: number }>(`/reminders${qs}`)
}

export async function createReminder(body: string, remindAtIso: string): Promise<ReminderDto> {
  const session = getSession()
  if (!session?.userId) throw new Error('Sesi belum aktif.')
  return nestFetch<ReminderDto>('/reminders', {
    method: 'POST',
    body: {
      targetUserId: session.userId,
      body: body.trim(),
      remindAt: remindAtIso,
      idempotencyKey: createUuid(),
    },
  })
}

export async function cancelReminder(id: string): Promise<ReminderDto> {
  return nestFetch<ReminderDto>(`/reminders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status: 'CANCELLED' },
  })
}

// ── Organizations & Workspaces (PostgreSQL) ────────────────────────────────
export interface OrganizationDto {
  id: string
  name: string
  slug: string
  description?: string | null
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
}

export interface OrganizationMemberDto {
  id: string
  displayName: string
  username?: string | null
  photoUrl?: string | null
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  joinedAt: string
}

export interface WorkspaceDto {
  id: string
  name: string
  description?: string | null
  createdAt: string
  aiEnabled?: boolean
  policy?: { aiEnabled?: boolean } | null
}

export async function listOrganizations(): Promise<OrganizationDto[]> {
  return nestFetch<OrganizationDto[]>('/organizations')
}

export async function createOrganization(input: {
  name: string
  slug: string
  description?: string
}): Promise<OrganizationDto> {
  return nestFetch<OrganizationDto>('/organizations', {
    method: 'POST',
    body: {
      name: input.name.trim(),
      slug: input.slug.trim().toLowerCase(),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    },
  })
}

export async function listOrganizationMembers(orgId: string): Promise<OrganizationMemberDto[]> {
  return nestFetch<OrganizationMemberDto[]>(`/organizations/${encodeURIComponent(orgId)}/members`)
}

export async function listWorkspaces(orgId: string): Promise<WorkspaceDto[]> {
  return nestFetch<WorkspaceDto[]>(`/workspaces?organizationId=${encodeURIComponent(orgId)}`)
}

export async function createWorkspace(input: {
  organizationId: string
  name: string
  description?: string
  aiEnabled?: boolean
}): Promise<WorkspaceDto> {
  return nestFetch<WorkspaceDto>('/workspaces', {
    method: 'POST',
    body: {
      organizationId: input.organizationId,
      name: input.name.trim(),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      aiEnabled: Boolean(input.aiEnabled),
    },
  })
}

// ── WorkOS Pages & Approvals (API Staging) ─────────────────────────────────
export interface WorkosPageDto {
  id: string
  workspaceId: string
  title: string
  icon?: string | null
  isArchived: boolean
  updatedAt: string
  blocks: Array<{ id: string; type: string; content: string; order: number }>
}

export interface WorkosApprovalDto {
  id: string
  workspaceId: string
  type: 'LEAVE' | 'EXPENSE' | 'ATTENDANCE' | 'GENERAL'
  title: string
  reason: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  createdAt: string
}

export async function listWorkosPages(workspaceId: string): Promise<WorkosPageDto[]> {
  return nestFetch<WorkosPageDto[]>(`/workos/pages?workspaceId=${encodeURIComponent(workspaceId)}`)
}

export async function createWorkosPage(workspaceId: string, title: string, content: string): Promise<WorkosPageDto> {
  return nestFetch<WorkosPageDto>('/workos/pages', {
    method: 'POST',
    body: {
      workspaceId,
      title: title.trim(),
      blocks: content.trim()
        ? [{ id: createUuid(), type: 'paragraph', content: content.trim(), order: 0 }]
        : [],
    },
  })
}

export async function listWorkosApprovals(workspaceId: string): Promise<{ items: WorkosApprovalDto[]; total: number }> {
  return nestFetch<{ items: WorkosApprovalDto[]; total: number }>(
    `/workos/approvals?workspaceId=${encodeURIComponent(workspaceId)}`
  )
}

export async function decideWorkosApproval(
  id: string,
  decision: 'APPROVED' | 'REJECTED',
  note?: string
): Promise<WorkosApprovalDto> {
  return nestFetch<WorkosApprovalDto>(`/workos/approvals/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    body: { decision, ...(note?.trim() ? { note: note.trim() } : {}) },
  })
}

// ── Notifications (PostgreSQL) ─────────────────────────────────────────────
export interface NotificationItemDto {
  id: string
  kind?: string
  category?: string
  type: string
  title: string
  body: string
  at: string
  read: boolean
  href?: string
}

export async function listNotifications(): Promise<NotificationItemDto[]> {
  return nestFetch<NotificationItemDto[]>('/notifications')
}

export async function markNotificationRead(id: string): Promise<{ success: boolean }> {
  return nestFetch<{ success: boolean }>(`/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
  })
}

export async function markAllNotificationsRead(): Promise<{ updatedCount: number }> {
  return nestFetch<{ updatedCount: number }>('/notifications/mark-all-read', {
    method: 'POST',
  })
}

// ── Contact Discovery & Blocking (PostgreSQL) ──────────────────────────────
export interface ContactMatchDto {
  userId: string
  displayName: string
  username?: string | null
  photoUrl?: string | null
}

export async function listContacts(): Promise<ContactMatchDto[]> {
  return nestFetch<ContactMatchDto[]>('/contact-discovery')
}

export async function getContactConsent(): Promise<{ granted: boolean }> {
  return nestFetch<{ granted: boolean }>('/contact-discovery/consent')
}

export async function grantContactConsent(): Promise<unknown> {
  return nestFetch('/contact-discovery/consent', { method: 'POST' })
}

export async function revokeContactConsent(): Promise<unknown> {
  return nestFetch('/contact-discovery/consent', { method: 'DELETE' })
}

export async function blockContact(userId: string): Promise<void> {
  await nestFetch(`/contact-discovery/${encodeURIComponent(userId)}/block`, {
    method: 'POST',
  })
}

export async function unblockContact(userId: string): Promise<void> {
  await nestFetch(`/contact-discovery/${encodeURIComponent(userId)}/block`, {
    method: 'DELETE',
  })
}

// ── Reports & Data Export (PostgreSQL) ─────────────────────────────────────
export type ReportReason =
  | 'SPAM'
  | 'HARASSMENT'
  | 'IMPERSONATION'
  | 'SCAM'
  | 'VIOLENCE'
  | 'SEXUAL_CONTENT'
  | 'OTHER'

export interface ReportSummaryDto {
  id: string
  reason: ReportReason
  state: string
  itemCount: number
  conversationId?: string | null
  subjectUserId?: string | null
  receivedAt: string
  withdrawnAt?: string | null
}

export async function listMyReports(): Promise<ReportSummaryDto[]> {
  return nestFetch<ReportSummaryDto[]>('/reports')
}

export async function createReport(input: {
  reason: ReportReason
  note?: string
  subjectUserId?: string
  conversationId?: string
}): Promise<ReportSummaryDto> {
  return nestFetch<ReportSummaryDto>('/reports', {
    method: 'POST',
    body: input,
  })
}

export async function withdrawReport(id: string): Promise<unknown> {
  return nestFetch(`/reports/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function exportMyAccountData(): Promise<Record<string, unknown>> {
  return nestFetch<Record<string, unknown>>('/users/me/export')
}

// ── Payments QRIS (Sandbox API) ────────────────────────────────────────────
export interface QrisPayloadDto {
  qrisString: string
  amount: number
  merchantName: string
  nmid: string
  expiresAt: string
}

export async function generateQris(amount: number, merchantName: string): Promise<QrisPayloadDto> {
  return nestFetch<QrisPayloadDto>('/payments/qris', {
    method: 'POST',
    body: { amount, merchantName: merchantName.trim() || 'Willow Merchant' },
  })
}

// ── Social Channels (In-Memory Staging) ────────────────────────────────────
export interface ChannelVideoDto {
  id: string
  creatorId: string
  creator: { id: string; name: string; handle: string; verified?: boolean }
  title: string
  description: string | null
  videoUrl: string
  coverUrl: string
  durationSec: number
  likeCount: number
  commentCount: number
  isLiked: boolean
  isFollowed: boolean
  createdAt: string
}

export async function listChannelVideos(): Promise<ChannelVideoDto[]> {
  return nestFetch<ChannelVideoDto[]>('/social/channels/videos')
}

export async function toggleChannelVideoLike(id: string): Promise<unknown> {
  return nestFetch(`/social/channels/videos/${encodeURIComponent(id)}/like`, {
    method: 'POST',
  })
}

// ── Ecosystem (In-Memory Staging) ──────────────────────────────────────────
export interface FoodMerchantDto {
  id: string
  name: string
  category: string
  rating: number
  deliveryFee: number
  estimatedDeliveryMinutes: number
  address: string
  isOpen: boolean
}

export interface PartnerEventDto {
  id: string
  title: string
  category: string
  venue: string
  city: string
  eventDate: string
  organizer: string
}

export async function listFoodMerchants(): Promise<FoodMerchantDto[]> {
  return nestFetch<FoodMerchantDto[]>('/ecosystem/food/merchants')
}

export async function listEvents(): Promise<PartnerEventDto[]> {
  return nestFetch<PartnerEventDto[]>('/ecosystem/events')
}

// ── Commerce (In-Memory Staging) ───────────────────────────────────────────
export interface CommerceProductDto {
  id: string
  merchantId: string
  title: string
  category: string
  minPrice: number
  maxPrice: number
  totalStock: number
  rating: number
  soldCount: number
}

export async function listCommerceProducts(): Promise<CommerceProductDto[]> {
  return nestFetch<CommerceProductDto[]>('/commerce/products')
}

// ── Business (In-Memory Staging) ───────────────────────────────────────────
export interface BusinessAccountDto {
  id: string
  name: string
  category: string
  description: string | null
  verified: boolean
}

export interface BusinessArticleDto {
  id: string
  businessId: string
  title: string
  summary: string | null
  author: string | null
  publishedAt: string
}

export async function listBusinessAccounts(): Promise<BusinessAccountDto[]> {
  return nestFetch<BusinessAccountDto[]>('/business/accounts')
}

export async function listBusinessArticles(): Promise<BusinessArticleDto[]> {
  return nestFetch<BusinessArticleDto[]>('/business/articles')
}
