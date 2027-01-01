import { z, type ZodTypeAny } from 'zod'
import type { Action } from '../authz/actions'
import {
  authResultSchema,
  authTokensSchema,
  currentUserSchema,
  otpRequestResultSchema,
  publicUserSchema,
  contactSyncSchema,
  otpRequestSchema,
  otpVerifySchema,
  privacySettingsSchema,
  refreshSchema,
  reportCreateSchema,
  updateProfileSchema,
} from '@willow/types'
import {
  advanceReceiptSchema,
  conversationCallerCursorSchema,
  conversationDetailSchema,
  conversationLastMessageSchema,
  conversationParticipantSchema,
  createConversationSchema,
  listMessagesQuerySchema,
  sendMessageSchema,
  editMessageSchema,
  syncQuerySchema,
} from '../conversations/dto'
import {
  addGroupMembersSchema,
  changeGroupRoleSchema,
  createGroupSchema,
  listGroupsQuerySchema,
  updateGroupSchema,
} from '../groups/dto'
import {
  createOrganizationSchema,
  inviteSchema,
  joinSchema,
} from '../organizations/dto'
import {
  addWorkspaceGuestSchema,
  addWorkspaceMemberSchema,
  createWorkspaceSchema,
  listWorkspaceGuestsResponseSchema,
  updatePolicySchema,
  workspaceGuestSchema,
} from '../workspaces/dto'
import {
  addAssigneeSchema,
  addCommentSchema,
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from '../tasks/dto'
import {
  createReminderSchema,
  listRemindersQuerySchema,
  updateReminderSchema,
} from '../reminders/dto'
import {
  createPageSchema,
  updatePageSchema,
  updatePageBlocksSchema,
  createPageVersionSchema,
  listPagesQuerySchema,
  createApprovalSchema,
  decideApprovalSchema,
  listApprovalsQuerySchema,
} from '../workos/dto'

/**
 * The OpenAPI route registry.
 *
 * Descriptions live here, next to the zod schema that already defines the shape, so there is
 * exactly one definition of every request body. The alternative — `@nestjs/swagger` decorators
 * — would mean writing each shape twice and letting the two drift, which is the specific
 * failure a checked-in contract is supposed to prevent.
 */

export type Method = 'get' | 'post' | 'patch' | 'delete'

/** The scope a matrix entry is evaluated in, mirroring the `Resource` kinds `authz.service.ts` reads. */
export type AuthzScope = 'organization' | 'workspace' | 'conversation' | 'group' | 'platform'

/**
 * One entry of the permission matrix (`authz/actions.ts`) that a route consults.
 *
 * The declaration is not decoration. `route-roles.e2e.mjs` reads it from the generated document
 * and calls every declaring route as each role of a real tenant: a role the matrix denies for
 * *every* declared entry must be refused, and a role it grants for every one must not be refused
 * for permission. A route that consults the matrix must declare it, or appear in
 * `ROUTES_WITHOUT_ROLE_DECISION` with the reason it does not.
 */
export interface RouteAuthz {
  action: Action
  scope: AuthzScope
  /** When the route consults this entry only for some requests. Absent means always. */
  when?: string
}

export interface RouteDefinition {
  method: Method
  path: string
  summary: string
  /** Anchors the endpoint to the requirement it satisfies. */
  requirement?: string
  tag: string
  /**
   * `true` for the user bearer token. Admin endpoints are guarded by a shared secret instead, so
   * they take `adminSecret` and must not claim `bearerAuth` — a client generated from a document
   * that says the wrong thing sends the wrong header and gets 401 with no idea why.
   */
  auth: boolean
  /** Guarded by `X-Admin-Secret` or `?secret=`, not by a session (`admin/admin-auth.ts`). */
  adminSecret?: boolean
  body?: ZodTypeAny
  query?: ZodTypeAny
  params?: string[]
  response?: ResponseSchemaName
  status: number
  /** Error codes this endpoint can return, beyond the standard envelope. */
  errors?: string[]
  /**
   * The matrix entries this route consults. Published as `x-willow-authz`, so the requirement is
   * part of the contract a client reads rather than a property of the implementation.
   */
  authz?: RouteAuthz[]
}

const chatMemberSchema = z.object({
  userId: z.string().uuid(),
  displayName: z.string(),
  photoUrl: z.string().nullable(),
})


const messagePreviewSchema = z.object({
  id: z.string().uuid(),
  senderId: z.string(),
  body: z.string(),
  seq: z.number().int(),
  createdAt: z.string().datetime(),
})

const conversationSummarySchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['DIRECT', 'GROUP']),
  scope: z.enum(['PERSONAL', 'ORGANIZATION']),
  privacyMode: z.enum(['PRIVATE_ROOM', 'AI_WORKSPACE']),
  organizationId: z.string().uuid().nullable(),
  workspaceId: z.string().uuid().nullable(),
  title: z.string().nullable(),
  lastSeq: z.number().int(),
  lastReadSeq: z.number().int(),
  unread: z.number().int(),
  lastMessageAt: z.string().datetime().nullable(),
  members: z.array(chatMemberSchema),
  lastMessage: messagePreviewSchema.nullable(),
})

const conversationListSchema = z.array(conversationSummarySchema)

const conversationMembersSchema = z.object({
  items: z.array(chatMemberSchema),
})

/**
 * Named response components keep generated SDK return types stable across route changes.
 *
 * Annotated rather than inferred: the conversation schemas nest four levels deep, and letting
 * TypeScript widen each literal shape here made `tsc` recurse until it gave up (TS2589). The
 * generator only ever reads these as `ZodTypeAny`, so the precise shapes bought nothing.
 */
const RESPONSE_SCHEMA_NAMES = [
  'PublicUser',
  'CurrentUser',
  'OtpRequestResult',
  'AuthTokens',
  'AuthResult',
  // Registered as components in their own right, not just inlined inside the two responses
  // below: an anonymous nested object makes the Dart generator emit a class named `Items` that
  // it never imports, and the generated package then does not compile.
  'ChatMember',
  'MessagePreview',
  'ConversationSummary',
  'ConversationList',
  'ConversationMembers',
  'ConversationParticipant',
  'ConversationLastMessage',
  'ConversationCallerCursor',
  'ConversationDetail',
  'WorkspaceGuest',
  'WorkspaceGuestList',
] as const

/** A route may only name a component that exists, which a bare `string` would not catch. */
export type ResponseSchemaName = (typeof RESPONSE_SCHEMA_NAMES)[number]

export const RESPONSE_SCHEMAS: Record<ResponseSchemaName, ZodTypeAny> = {
  PublicUser: publicUserSchema,
  CurrentUser: currentUserSchema,
  OtpRequestResult: otpRequestResultSchema,
  AuthTokens: authTokensSchema,
  AuthResult: authResultSchema,
  ChatMember: chatMemberSchema,
  MessagePreview: messagePreviewSchema,
  ConversationSummary: conversationSummarySchema,
  ConversationList: conversationListSchema,
  ConversationMembers: conversationMembersSchema,
  ConversationParticipant: conversationParticipantSchema,
  ConversationLastMessage: conversationLastMessageSchema,
  ConversationCallerCursor: conversationCallerCursorSchema,
  ConversationDetail: conversationDetailSchema,
  WorkspaceGuest: workspaceGuestSchema,
  WorkspaceGuestList: listWorkspaceGuestsResponseSchema,
}

const idempotency = z.object({}).describe('Accepts an Idempotency-Key header')
import { createPaymentIntentSchema, generateQrisSchema } from '../payments/payments.controller'
import { requestCallTokenSchema } from '../calls/calls.controller'
import { uploadMediaSchema } from '../media/media.controller'
import { registerDeviceTokenSchema } from '../notifications/notifications.controller'
import {
  createBusinessAccountSchema,
  updateBusinessAccountSchema,
  listBusinessAccountsQuerySchema,
  publishArticleSchema,
  listArticlesQuerySchema,
  createSupportTicketSchema,
  assignAgentSchema,
  sendSupportMessageSchema,
  updateTicketStatusSchema,
  listSupportTicketsQuerySchema,
} from '../business/dto'
import {
  createMomentSchema,
  listMomentsQuerySchema,
  addMomentCommentSchema,
  publishChannelVideoSchema,
  listChannelVideosQuerySchema,
  addChannelCommentSchema,
} from '../social/dto'
import {
  listFoodMerchantsQuerySchema,
  createFoodOrderSchema,
  transportEstimateSchema,
  createTransportBookingSchema,
  cancelBookingSchema,
  billInquirySchema,
  billPaymentSchema,
  listEventsQuerySchema,
  createEventOrderSchema,
} from '../ecosystem/dto'
import {
  onboardMerchantSchema,
  updateMerchantSchema,
  listMerchantsQuerySchema,
  createProductSchema,
  updateProductSchema,
  updateSkuStockSchema,
  listProductsQuerySchema,
  addToCartSchema,
  updateCartItemSchema,
  checkoutOrderSchema,
  updateOrderStatusSchema,
  cancelOrderSchema,
  listOrdersQuerySchema,
  calculateShippingRatesSchema,
  addShipmentMilestoneSchema,
} from '../commerce/dto'

export const ROUTES: RouteDefinition[] = [
  // ── Authentication ─────────────────────────────────────────────────
  { method: 'get', path: '/auth/public-config', tag: 'auth', auth: false, status: 200,
    summary: 'Public runtime configuration for web/mobile clients (OTP mode, analytics host, Stream App ID).' },

  { method: 'post', path: '/auth/otp/request', tag: 'auth', auth: false, status: 200,
    summary: 'Request a verification code. The number is normalised server-side, so the client may send what the user typed.',
    requirement: '§6.1 P0', body: otpRequestSchema, response: 'OtpRequestResult',
    errors: ['INVALID_PHONE', 'RATE_LIMITED'] },

  { method: 'post', path: '/auth/otp/verify', tag: 'auth', auth: false, status: 200,
    summary: 'Verify a code and open a session. Registration and sign-in are the same operation.',
    requirement: '§6.1 P0', body: otpVerifySchema, response: 'AuthResult',
    errors: ['OTP_NOT_FOUND', 'OTP_EXPIRED', 'OTP_INCORRECT', 'OTP_TOO_MANY_ATTEMPTS'] },

  { method: 'post', path: '/auth/qr/create', tag: 'auth', auth: false, status: 200,
    summary: 'Create a short-lived QR device-linking challenge.' },

  { method: 'get', path: '/auth/qr/status', tag: 'auth', auth: false, status: 200,
    summary: 'Poll status of a QR challenge using its secret; returns AuthResult once on approval.' },

  { method: 'get', path: '/auth/qr/inspect', tag: 'auth', auth: true, status: 200,
    summary: 'Inspect a pending QR challenge by challenge ID or 6-character pair code.' },

  { method: 'post', path: '/auth/qr/approve', tag: 'auth', auth: true, status: 200,
    summary: 'Approve a pending QR device-linking challenge from an authenticated device.' },

  { method: 'post', path: '/auth/qr/reject', tag: 'auth', auth: true, status: 200,
    summary: 'Reject a pending QR device-linking challenge.' },

  { method: 'post', path: '/auth/refresh', tag: 'auth', auth: false, status: 200,
    summary: 'Rotate the token pair. Replaying a rotated token revokes the whole device session.',
    body: refreshSchema, response: 'AuthTokens', errors: ['INVALID_REFRESH_TOKEN'] },

  { method: 'post', path: '/auth/logout', tag: 'auth', auth: true, status: 204,
    summary: 'End this device session.', body: refreshSchema },

  { method: 'get', path: '/auth/sessions', tag: 'auth', auth: true, status: 200,
    summary: 'List active devices.', requirement: '§6.1 P0' },

  { method: 'delete', path: '/auth/sessions/{id}', tag: 'auth', auth: true, status: 204,
    summary: 'Remote logout. A revoked session stops working immediately, not when its token expires.',
    requirement: '§6.1 P0', params: ['id'] },

  { method: 'delete', path: '/auth/devices/{id}', tag: 'auth', auth: true, status: 204,
    summary: 'Remote logout for the whole device: ends every live session on that installation.',
    requirement: '§6.1 P0', params: ['id'] },

  // ── Profile ────────────────────────────────────────────────────────
  { method: 'get', path: '/users/me', tag: 'users', auth: true, status: 200,
    response: 'CurrentUser',
    summary: 'The signed-in account. The phone number is decrypted only for its owner.' },

  { method: 'patch', path: '/users/me', tag: 'users', auth: true, status: 200,
    response: 'PublicUser',
    summary: 'Update the profile.', body: updateProfileSchema, errors: ['USERNAME_TAKEN'] },

  { method: 'get', path: '/users/me/privacy', tag: 'users', auth: true, status: 200,
    summary: 'Privacy settings.', requirement: '§6.1 P0' },

  { method: 'patch', path: '/users/me/privacy', tag: 'users', auth: true, status: 200,
    summary: 'Update privacy settings. Enforced server-side, never by the client.',
    requirement: '§6.1 P0', body: privacySettingsSchema },

  { method: 'get', path: '/users/search', tag: 'users', auth: true, status: 200,
    summary: 'Search active non-blocked users by displayName or username.' },

  { method: 'get', path: '/users/{id}', tag: 'users', auth: true, status: 200,
    summary: 'Another profile, filtered by that person’s privacy settings.', params: ['id'] },

  // ── Contact discovery ──────────────────────────────────────────────
  { method: 'post', path: '/contact-discovery/consent', tag: 'contacts', auth: true, status: 200,
    summary: 'Record consent for the policy text currently in force.', requirement: '§6.1 P0' },

  { method: 'delete', path: '/contact-discovery/consent', tag: 'contacts', auth: true, status: 200,
    summary: 'Revoke discovery and delete the uploaded match data. Returns how many rows were removed.',
    requirement: '§6.1 P0 acceptance' },

  { method: 'get', path: '/contact-discovery/consent', tag: 'contacts', auth: true, status: 200,
    summary: 'Whether discovery consent is currently held.' },

  { method: 'post', path: '/contact-discovery/match', tag: 'contacts', auth: true, status: 200,
    summary: 'Match peppered digests against registered accounts. Raw numbers are rejected by the contract.',
    requirement: '§6.1 P0', body: contactSyncSchema, errors: ['CONSENT_REQUIRED', 'RATE_LIMITED'] },

  { method: 'get', path: '/contact-discovery', tag: 'contacts', auth: true, status: 200,
    summary: 'Contacts already on Willow.' },

  // ── Organizations ──────────────────────────────────────────────────
  { method: 'get', path: '/organizations', tag: 'organizations', auth: true, status: 200,
    summary: 'Organizations you belong to.' },

  { method: 'post', path: '/organizations', tag: 'organizations', auth: true, status: 201,
    summary: 'Create an organization. The creator becomes its owner in the same transaction.',
    requirement: '§6.10 P0', body: createOrganizationSchema, errors: ['SLUG_TAKEN'] },

  { method: 'get', path: '/organizations/{id}/members', tag: 'organizations', auth: true, status: 200,
    summary: 'The member directory. Guests are excluded — a guest is in the data but not of the organization.',
    requirement: '§6.10 P0', params: ['id'],
    authz: [
      { action: 'organization.directory.read', scope: 'organization' }
    ] },

  { method: 'post', path: '/organizations/{id}/invitations', tag: 'organizations', auth: true, status: 201,
    summary: 'Create an invitation code.', requirement: '§6.10 P0', params: ['id'], body: inviteSchema,
    authz: [
      { action: 'organization.member.invite', scope: 'organization' }
    ] },

  { method: 'post', path: '/organizations/join', tag: 'organizations', auth: true, status: 200,
    summary: 'Redeem an invitation. Idempotent — joining twice is not an error.',
    body: joinSchema, errors: ['INVITATION_EXPIRED', 'INVITATION_EXHAUSTED'] },

  { method: 'delete', path: '/organizations/{id}/members/{userId}', tag: 'organizations', auth: true, status: 204,
    summary: 'Remove a member and revoke their sessions. The last owner cannot be removed.',
    requirement: '§6.10 P0', params: ['id', 'userId'], errors: ['LAST_OWNER'],
    authz: [
      { action: 'organization.member.remove', scope: 'organization' }
    ] },

  // ── Workspaces ─────────────────────────────────────────────────────
  { method: 'get', path: '/workspaces', tag: 'workspaces', auth: true, status: 200,
    summary: 'Workspaces in an organization that you can see.', query: z.object({ organizationId: z.string().uuid() }),
    authz: [
      { action: 'organization.read', scope: 'organization' },
      { action: 'workspace.policy.update', scope: 'organization',
        when: 'decides whether the caller sees every workspace or only the ones they are in' }
    ] },

  { method: 'post', path: '/workspaces', tag: 'workspaces', auth: true, status: 201,
    summary: 'Create a workspace. AI is off unless explicitly enabled.',
    requirement: '§6.10 P0', body: createWorkspaceSchema,
    authz: [
      { action: 'workspace.create', scope: 'organization' }
    ] },

  { method: 'patch', path: '/workspaces/{id}/policy', tag: 'workspaces', auth: true, status: 200,
    summary: 'Update workspace policy, including the administrator’s AI toggle.',
    requirement: '§6.3 P0 (D-04)', params: ['id'], body: updatePolicySchema,
    authz: [
      { action: 'workspace.policy.update', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workspaces/{id}/members', tag: 'workspaces', auth: true, status: 201,
    summary: 'Add a workspace member. They must already belong to the organization.',
    params: ['id'], body: addWorkspaceMemberSchema, errors: ['NOT_AN_ORGANIZATION_MEMBER'],
    authz: [
      { action: 'workspace.member.add', scope: 'workspace' }
    ] },

  { method: 'delete', path: '/workspaces/{id}/members/{userId}', tag: 'workspaces', auth: true, status: 204,
    summary: 'Remove a workspace member.', params: ['id', 'userId'],
    authz: [
      { action: 'workspace.member.remove', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workspaces/{id}/guests', tag: 'workspaces', auth: true, status: 201,
    summary: 'Invite or update an external guest in a workspace, honoring guestsSeeHistory policy.',
    requirement: '§6.3 P0 (D-07)', params: ['id'], body: addWorkspaceGuestSchema,
    response: 'WorkspaceGuest', errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'workspace.member.add', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workspaces/{id}/guests', tag: 'workspaces', auth: true, status: 200,
    summary: 'List active external guests in a workspace.',
    requirement: '§6.3 P0 (D-07)', params: ['id'],
    response: 'WorkspaceGuestList', errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'workspace.member.add', scope: 'workspace' }
    ] },

  { method: 'delete', path: '/workspaces/{id}/guests/{userId}', tag: 'workspaces', auth: true, status: 204,
    summary: 'Revoke an external guest from a workspace and its conversations.',
    requirement: '§6.3 P0 (D-07)', params: ['id', 'userId'],
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'workspace.member.remove', scope: 'workspace' }
    ] },

  // ── Conversations ──────────────────────────────────────────────────
  { method: 'get', path: '/conversations', tag: 'conversations', auth: true, status: 200,
    summary: 'Conversations you are a member of, with unread counts, members and the last message.',
    response: 'ConversationList' },

  { method: 'post', path: '/conversations', tag: 'conversations', auth: true, status: 201,
    summary: 'Create a conversation and choose its privacy mode. A personal room is locked to PRIVATE_ROOM.',
    requirement: '§6.3 P0 (D-01)', body: createConversationSchema,
    errors: ['BAD_PERSONAL_CONVERSATION', 'BAD_ORGANIZATION_CONVERSATION', 'NOT_A_WORKSPACE_MEMBER', 'AI_NOT_AVAILABLE'],
    authz: [
      { action: 'conversation.member.add', scope: 'workspace', when: 'an organization room; a personal room has no tenant' }
    ] },

  { method: 'get', path: '/conversations/{id}', tag: 'conversations', auth: true, status: 200,
    summary: 'Single conversation detail with active participants, latest visible message, and caller read cursor.',
    requirement: 'DEC-009 / #42', params: ['id'], response: 'ConversationDetail',
    errors: ['NOT_FOUND'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'get', path: '/conversations/{id}/events', tag: 'conversations', auth: true, status: 200,
    summary: 'Cursor sync. Replays only what the client is missing, messages and membership events interleaved.',
    requirement: '§6.2 P0 acceptance', params: ['id'], query: syncQuerySchema,
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'get', path: '/conversations/{id}/messages', tag: 'conversations', auth: true, status: 200,
    summary: 'Newest-first page. The cursor is a sequence, never an offset.',
    params: ['id'], query: listMessagesQuerySchema,
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'get', path: '/conversations/{id}/members', tag: 'conversations', auth: true, status: 200,
    summary: 'Members of a conversation, each projected through the same privacy rules as a public profile.',
    params: ['id'], response: 'ConversationMembers',
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'post', path: '/conversations/{id}/messages', tag: 'conversations', auth: true, status: 200,
    summary: 'Send a message. Idempotent on clientMessageId — a retry returns the original.',
    requirement: '§6.2 P0 acceptance', params: ['id'], body: sendMessageSchema,
    errors: ['RATE_LIMITED'],
    authz: [
      { action: 'conversation.post', scope: 'conversation' }
    ] },

  { method: 'post', path: '/conversations/{id}/messages/{messageId}/reactions', tag: 'conversations', auth: true, status: 200,
    summary: 'Add or toggle an emoji reaction on a message.',
    params: ['id', 'messageId'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'delete', path: '/conversations/{id}/messages/{messageId}/reactions/{emoji}', tag: 'conversations', auth: true, status: 204,
    summary: 'Remove an emoji reaction from a message.',
    params: ['id', 'messageId', 'emoji'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  // ── Media ──────────────────────────────────────────────────────────
  { method: 'post', path: '/media/upload', tag: 'media', auth: true, status: 201,
    summary: 'Upload a media file (image, audio, document) and generate secure file reference metadata.',
    body: uploadMediaSchema,
    errors: ['INVALID_PAYLOAD', 'FILE_TOO_LARGE', 'NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  { method: 'get', path: '/media/files/{id}', tag: 'media', auth: true, status: 200,
    summary: 'Download stored media file bytes after verifying uploader or conversation membership authorization.',
    params: ['id'],
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  // ── Calls ──────────────────────────────────────────────────────────
  { method: 'post', path: '/calls/token', tag: 'calls', auth: true, status: 200,
    summary: 'Request ephemeral WebRTC / LiveKit room token for 1:1 or group call.',
    body: requestCallTokenSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'post', path: '/calls/{id}/end', tag: 'calls', auth: true, status: 200,
    summary: 'End an active call session and record duration metrics.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  // ── Payments ───────────────────────────────────────────────────────
  { method: 'get', path: '/payments/balance', tag: 'payments', auth: true, status: 200,
    summary: 'Get digital wallet balance.' },

  { method: 'get', path: '/payments/history', tag: 'payments', auth: true, status: 200,
    summary: 'Get payment transaction history.' },

  { method: 'post', path: '/payments/create-intent', tag: 'payments', auth: true, status: 201,
    summary: 'Create a P2P transfer, QRIS or split-bill payment intent.',
    body: createPaymentIntentSchema,
    errors: ['BAD_REQUEST', 'NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  { method: 'post', path: '/payments/qris', tag: 'payments', auth: true, status: 200,
    summary: 'Generate dynamic merchant QRIS payload.',
    body: generateQrisSchema },

  // ── Mini Apps ──────────────────────────────────────────────────────
  { method: 'get', path: '/miniapps', tag: 'miniapps', auth: true, status: 200,
    summary: 'List verified Mini Apps from directory.' },

  { method: 'get', path: '/miniapps/{id}', tag: 'miniapps', auth: true, status: 200,
    summary: 'Get Mini App specifications and requested permissions.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/miniapps/{id}/launch-token', tag: 'miniapps', auth: true, status: 200,
    summary: 'Generate an isolated session launching token for Mini App sandbox.',
    params: ['id'], errors: ['NOT_FOUND'] },

  // ── Notifications ──────────────────────────────────────────────────
  { method: 'get', path: '/notifications', tag: 'notifications', auth: true, status: 200,
    summary: 'List recent notifications for the authenticated user.' },

  { method: 'post', path: '/notifications/mark-all-read', tag: 'notifications', auth: true, status: 200,
    summary: 'Mark all unread notifications for the authenticated user as read.' },

  { method: 'post', path: '/notifications/{id}/read', tag: 'notifications', auth: true, status: 200,
    summary: 'Mark a notification as read.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/notifications/devices', tag: 'notifications', auth: true, status: 200,
    summary: 'Register FCM/APNs push notification device token.',
    body: registerDeviceTokenSchema },

  { method: 'patch', path: '/messages/{id}', tag: 'conversations', auth: true, status: 200,
    summary: 'Edit a message you sent. The previous body is kept in message_edits.',
    params: ['id'], body: editMessageSchema,
    errors: ['EMPTY_MESSAGE', 'FORBIDDEN', 'NOT_FOUND'],
    authz: [
      { action: 'conversation.post', scope: 'conversation' }
    ] },

  { method: 'delete', path: '/messages/{id}', tag: 'conversations', auth: true, status: 204,
    summary: 'Delete a message for everyone. The author may always; a moderator needs the permission.',
    params: ['id'],
    errors: ['FORBIDDEN', 'NOT_FOUND'],
    authz: [
      { action: 'conversation.post', scope: 'conversation' },
      { action: 'conversation.member.remove', scope: 'conversation', when: 'a moderator deleting a message that is not their own' }
    ] },

  { method: 'post', path: '/conversations/{id}/receipts', tag: 'conversations', auth: true, status: 200,
    summary: 'Advance a read receipt to a sequence. Monotonic — it never moves backwards.',
    params: ['id'], body: advanceReceiptSchema,
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'delete', path: '/conversations/{id}/members/{userId}', tag: 'conversations', auth: true, status: 204,
    summary: 'Remove a member. Their socket is dropped and further fetches return nothing.',
    requirement: '§6.2 P0 acceptance', params: ['id', 'userId'],
    authz: [
      { action: 'conversation.member.remove', scope: 'conversation' }
    ] },

  // ── Groups ─────────────────────────────────────────────────────────
  { method: 'get', path: '/groups', tag: 'groups', auth: true, status: 200,
    summary: 'Groups the caller is an active member of, most recently active first, with unread counts.',
    requirement: '§5.1 G-01', query: listGroupsQuerySchema },

  { method: 'post', path: '/groups', tag: 'groups', auth: true, status: 201,
    summary: 'Create a personal group. No tenant: an organization administrator cannot reach it, which the database CHECK constraint enforces.',
    requirement: '§5.1 G-01', body: createGroupSchema,
    errors: ['NOT_FOUND', 'GROUP_IS_FULL'] },

  { method: 'get', path: '/groups/{id}', tag: 'groups', auth: true, status: 200,
    summary: 'One group and its members. Members see each other; photos and last-seen still obey each member\'s own privacy settings.',
    requirement: '§5.1 G-01', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'group.read', scope: 'group' }
    ] },

  { method: 'patch', path: '/groups/{id}', tag: 'groups', auth: true, status: 200,
    summary: 'Rename a group, change its description or its photo. Owner and admins.',
    requirement: '§5.1 G-08', params: ['id'], body: updateGroupSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'group.update', scope: 'group' },
      { action: 'group.read', scope: 'group' }
    ] },

  { method: 'delete', path: '/groups/{id}', tag: 'groups', auth: true, status: 204,
    summary: 'Delete a group for everyone. Owner only: this takes the group from every member, which is not a delegate\'s decision.',
    requirement: '§5.1 G-01', params: ['id'],
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'group.delete', scope: 'group' }
    ] },

  { method: 'post', path: '/groups/{id}/leave', tag: 'groups', auth: true, status: 204,
    summary: 'Leave a group. The owner must transfer ownership first, unless they are the last member, in which case the group is deleted.',
    requirement: '§5.1 G-01', params: ['id'],
    errors: ['NOT_FOUND', 'OWNER_MUST_TRANSFER'],
    authz: [
      { action: 'group.leave', scope: 'group' },
      { action: 'group.delete', scope: 'group', when: 'the sole owner leaving an otherwise empty group' }
    ] },

  { method: 'post', path: '/groups/{id}/members', tag: 'groups', auth: true, status: 201,
    summary: 'Add members. All or nothing: a batch naming someone already in the group is refused rather than half-applied. Owner and admins.',
    requirement: '§5.1 G-02', params: ['id'], body: addGroupMembersSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE', 'ALREADY_A_GROUP_MEMBER', 'GROUP_IS_FULL'],
    authz: [
      { action: 'group.member.add', scope: 'group' },
      { action: 'group.read', scope: 'group' }
    ] },

  { method: 'delete', path: '/groups/{id}/members/{userId}', tag: 'groups', auth: true, status: 204,
    summary: 'Remove a member, or leave by naming yourself. The owner cannot be removed. Owner and admins.',
    requirement: '§5.1 G-02', params: ['id', 'userId'],
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE', 'GROUP_MEMBER_IS_OWNER', 'OWNER_MUST_TRANSFER'],
    authz: [
      { action: 'group.member.remove', scope: 'group' },
      { action: 'group.leave', scope: 'group', when: 'the caller removing themselves' }
    ] },

  { method: 'patch', path: '/groups/{id}/members/{userId}', tag: 'groups', auth: true, status: 200,
    summary: 'Promote or demote a member. Role OWNER transfers ownership: the previous owner becomes an admin in the same transaction. Owner only.',
    requirement: '§5.1 G-02', params: ['id', 'userId'], body: changeGroupRoleSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE', 'OWNER_MUST_TRANSFER'],
    authz: [
      { action: 'group.member.changeRole', scope: 'group' },
      { action: 'group.read', scope: 'group' }
    ] },

  // ── AI ─────────────────────────────────────────────────────────────
  { method: 'post', path: '/conversations/{id}/ai/consent', tag: 'ai', auth: true, status: 200,
    summary: 'Grant AI processing consent, bound to the policy version in force.',
    requirement: '§6.3 P0', params: ['id'], errors: ['AI_NOT_AVAILABLE'],
    authz: [
      { action: 'ai.consent.grant', scope: 'conversation' }
    ] },

  { method: 'post', path: '/conversations/{id}/ai/consent/revoke', tag: 'ai', auth: true, status: 200,
    summary: 'Revoke consent. Stops future processing; does not delete existing artifacts.',
    requirement: '§6.3 P0', params: ['id'],
    authz: [
      { action: 'ai.consent.grant', scope: 'conversation' }
    ] },

  { method: 'get', path: '/conversations/{id}/ai/consent', tag: 'ai', auth: true, status: 200,
    summary: 'Consent status for the room, including which members have agreed.',
    requirement: '§6.3 P0', params: ['id'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'post', path: '/conversations/{id}/ai/catch-up', tag: 'ai', auth: true, status: 200,
    summary: 'Summarise unread activity with source citations. Returns "not enough evidence" rather than inventing.',
    requirement: '§6.4 P0 (D-09, D-14, D-15)', params: ['id'],
    body: z.object({ sinceSeq: z.coerce.number().int().min(0).optional() }),
    errors: ['AI_CONSENT_REQUIRED', 'AI_NOT_AVAILABLE', 'ACTION_NOT_AVAILABLE', 'RATE_LIMITED'],
    authz: [
      { action: 'ai.invoke', scope: 'conversation' }
    ] },

  { method: 'post', path: '/messages/{id}/ai-exclusion', tag: 'ai', auth: true, status: 200,
    summary: 'Exclude a message from AI memory. Retroactive — it invalidates memory that already used it.',
    requirement: '§6.3 P0 (D-06)', params: ['id'],
    body: z.object({ excluded: z.boolean() }), errors: ['EXCLUSION_LOCKED', 'FORBIDDEN'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' },
      { action: 'workspace.policy.update', scope: 'conversation', when: 'set by the author of the message or by an administrator' }
    ] },

  { method: 'post', path: '/ai/emergency-flags', tag: 'ai', auth: true, status: 200,
    summary: 'Engage or release an emergency AI flag. Never deletes anything; every change is audited.',
    requirement: 'H-07',
    body: z.object({
      scope: z.enum(['GLOBAL', 'ORGANIZATION', 'WORKSPACE']),
      scopeId: z.string().optional(),
      flag: z.string(),
      engaged: z.boolean(),
      reason: z.string().optional(),
    }),
    errors: ['PROVIDER_FLAG_PLATFORM_ONLY'],
    authz: [
      { action: 'ai.killSwitch.toggle', scope: 'platform', when: 'scope GLOBAL' },
      { action: 'ai.killSwitch.toggle', scope: 'organization', when: 'scope ORGANIZATION' },
      { action: 'ai.killSwitch.toggle', scope: 'workspace', when: 'scope WORKSPACE' }
    ] },

  { method: 'get', path: '/ai/emergency-flags', tag: 'ai', auth: true, status: 200,
    summary: 'Emergency flags visible to an organization.', requirement: 'H-07',
    query: z.object({ organizationId: z.string().uuid() }),
    authz: [
      { action: 'organization.read', scope: 'organization' }
    ] },

  // ── Tasks ──────────────────────────────────────────────────────────
  { method: 'post', path: '/tasks', tag: 'tasks', auth: true, status: 201,
    summary: 'Create a task in a conversation. Every assignee must be an active member of that conversation.',
    requirement: '§14 P0', body: createTaskSchema,
    errors: ['ACTION_NOT_AVAILABLE', 'NOT_FOUND'],
    authz: [
      { action: 'task.create', scope: 'conversation' }
    ] },

  { method: 'get', path: '/tasks', tag: 'tasks', auth: true, status: 200,
    summary: 'Tasks the caller may see. Scoped to conversations they are still an active member of, including when filtering by assignee.',
    requirement: '§14 P0', query: listTasksQuerySchema },

  { method: 'get', path: '/tasks/{id}', tag: 'tasks', auth: true, status: 200,
    summary: 'One task with its assignees and comment count. Conversation membership is required.',
    params: ['id'], errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'patch', path: '/tasks/{id}', tag: 'tasks', auth: true, status: 200,
    summary: 'Update a task. Transitions require the creator, an assignee, or an administrator.',
    requirement: '§14.3 P0', params: ['id'], body: updateTaskSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  { method: 'post', path: '/tasks/{id}/accept', tag: 'tasks', auth: true, status: 200,
    summary: 'Accept an AI-suggested task. Until someone accepts it, an AI task is a proposal and not work.',
    requirement: '§15', params: ['id'], errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  { method: 'post', path: '/tasks/{id}/assignees', tag: 'tasks', auth: true, status: 201,
    summary: 'Add an assignee. Refused when the person is not an active member of the conversation.',
    requirement: '§14.3 P0', params: ['id'], body: addAssigneeSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'task.assign', scope: 'workspace', when: 'a room inside a workspace' },
      { action: 'task.transition', scope: 'conversation', when: 'a personal room, where the creator assigns' }
    ] },

  { method: 'delete', path: '/tasks/{id}/assignees/{userId}', tag: 'tasks', auth: true, status: 204,
    summary: 'Remove an assignee.', params: ['id', 'userId'],
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'],
    authz: [
      { action: 'task.assign', scope: 'conversation' }
    ] },

  { method: 'post', path: '/tasks/{id}/comments', tag: 'tasks', auth: true, status: 201,
    summary: 'Comment on a task.', params: ['id'], body: addCommentSchema, errors: ['NOT_FOUND'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  { method: 'get', path: '/tasks/{id}/comments', tag: 'tasks', auth: true, status: 200,
    summary: 'Comments on a task.', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'conversation.read', scope: 'conversation' }
    ] },

  // ── Reminders ──────────────────────────────────────────────────────
  { method: 'post', path: '/reminders', tag: 'reminders', auth: true, status: 201,
    summary: 'Create a reminder. Idempotent per creator on idempotencyKey, so a retry returns the original rather than a duplicate.',
    requirement: '§17 P0', body: createReminderSchema,
    errors: ['ACTION_NOT_AVAILABLE', 'NOT_FOUND'] },

  { method: 'get', path: '/reminders', tag: 'reminders', auth: true, status: 200,
    summary: 'Reminders the caller created or is the target of.', query: listRemindersQuerySchema },

  { method: 'get', path: '/reminders/{id}', tag: 'reminders', auth: true, status: 200,
    summary: 'One reminder. The creator and the target may read it, and nobody else.',
    params: ['id'], errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  { method: 'patch', path: '/reminders/{id}', tag: 'reminders', auth: true, status: 200,
    summary: 'Change the body or the time, or cancel. Creator or target only.',
    params: ['id'], body: updateReminderSchema,
    errors: ['NOT_FOUND', 'ACTION_NOT_AVAILABLE'] },

  // ── Contact blocking ───────────────────────────────────────────────
  { method: 'post', path: '/contact-discovery/{id}/block', tag: 'contacts', auth: true, status: 204,
    summary: 'Block a discovered contact. They stop appearing in results, for both sides.',
    requirement: '§6.1 P0', params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/contact-discovery/{id}/block', tag: 'contacts', auth: true, status: 204,
    summary: 'Unblock a contact.', params: ['id'], errors: ['NOT_FOUND'] },

  // ── Reports ────────────────────────────────────────────────────────
  // The only path by which content reaches the service, and the reporter chooses it (ADR-0013).
  { method: 'post', path: '/reports', tag: 'reports', auth: true, status: 201,
    summary: 'File a report. The body carries what the reporter chose to disclose, and nothing more.',
    requirement: '§5.1', body: reportCreateSchema,
    errors: ['REPORT_TARGET_REQUIRED', 'NOT_FOUND'] },

  { method: 'get', path: '/reports', tag: 'reports', auth: true, status: 200,
    summary: 'Your own reports. The disclosed evidence is not returned here.' },

  { method: 'delete', path: '/reports/{id}', tag: 'reports', auth: true, status: 200,
    summary: 'Withdraw a report and destroy what was disclosed with it.',
    requirement: 'ADR-0013', params: ['id'], errors: ['NOT_FOUND'] },

  // ── Account deletion and data export ───────────────────────────────
  // §5.1's last privacy item, and a store requirement on both platforms: an app that cannot
  // delete an account is rejected. See ADR-0015 for what deletion destroys and what it cannot.
  { method: 'get', path: '/users/me/export', tag: 'privacy', auth: true, status: 200,
    summary: 'Your own account data as the service holds it. Message bodies are excluded, and the response names the exclusion and the reason.',
    requirement: '§5.1', errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/users/me', tag: 'privacy', auth: true, status: 200,
    summary: 'Delete the account. Personal data is destroyed and every session is revoked; messages other people hold are kept with a tombstoned sender.',
    requirement: '§5.1', errors: ['NOT_FOUND'] },

  // ── Admin and observability ────────────────────────────────────────
  // Guarded by a shared operator secret rather than a user session, so an operator can reach the
  // dashboard during an outage when no session can be issued.
  { method: 'get', path: '/admin', tag: 'admin', auth: false, adminSecret: true, status: 200,
    summary: 'Operator dashboard (HTML).', requirement: '§51', errors: ['UNAUTHENTICATED'] },

  { method: 'get', path: '/admin/outbox', tag: 'admin', auth: false, adminSecret: true, status: 200,
    summary: 'Outbox row counts by status, for the live dashboard widget.', requirement: '§51',
    errors: ['UNAUTHENTICATED'] },

  { method: 'get', path: '/admin/traces', tag: 'admin', auth: false, adminSecret: true, status: 200,
    summary: 'Recent trace spans held in memory.', requirement: '§51', errors: ['UNAUTHENTICATED'] },

  { method: 'get', path: '/admin/stats', tag: 'admin', auth: false, adminSecret: true, status: 200,
    summary: 'Connections, memory and uptime.', requirement: '§51', errors: ['UNAUTHENTICATED'] },

  // ── Business Accounts & Customer Operations ────────────────────────
  { method: 'post', path: '/business/accounts', tag: 'business', auth: true, status: 201,
    summary: 'Create and register a new Official / Business Account.',
    body: createBusinessAccountSchema },

  { method: 'get', path: '/business/accounts', tag: 'business', auth: true, status: 200,
    summary: 'List verified and registered Business Accounts with category and keyword search.',
    query: listBusinessAccountsQuerySchema },

  { method: 'get', path: '/business/accounts/{id}', tag: 'business', auth: true, status: 200,
    summary: 'Get details of a Business Account.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'patch', path: '/business/accounts/{id}', tag: 'business', auth: true, status: 200,
    summary: 'Update Business Account information or status.',
    params: ['id'], body: updateBusinessAccountSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/business/accounts/{id}/subscribe', tag: 'business', auth: true, status: 200,
    summary: 'Follow/subscribe to a Business Account feed and broadcast announcements.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/business/accounts/{id}/unsubscribe', tag: 'business', auth: true, status: 200,
    summary: 'Unsubscribe from a Business Account feed.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'get', path: '/business/accounts/{id}/followers', tag: 'business', auth: true, status: 200,
    summary: 'List follower user IDs for a Business Account.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/business/accounts/{id}/articles', tag: 'business', auth: true, status: 201,
    summary: 'Publish broadcast article to followers and public feed.',
    params: ['id'], body: publishArticleSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'get', path: '/business/articles', tag: 'business', auth: true, status: 200,
    summary: 'List published articles and broadcast feed items.',
    query: listArticlesQuerySchema },

  { method: 'get', path: '/business/articles/{id}', tag: 'business', auth: true, status: 200,
    summary: 'Get published article by ID and increment view count.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/business/accounts/{id}/agents', tag: 'business', auth: true, status: 201,
    summary: 'Register customer service agent to handle business support tickets.',
    params: ['id'], errors: ['BAD_REQUEST', 'FORBIDDEN', 'NOT_FOUND'] },

  { method: 'get', path: '/business/accounts/{id}/agents', tag: 'business', auth: true, status: 200,
    summary: 'List registered support agents for a Business Account.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/business/support/tickets', tag: 'business', auth: true, status: 201,
    summary: 'Create customer support ticket with automated routing and bot greeting.',
    body: createSupportTicketSchema, errors: ['NOT_FOUND'] },

  { method: 'get', path: '/business/support/tickets', tag: 'business', auth: true, status: 200,
    summary: 'List customer support tickets for authenticated customer or support agent.',
    query: listSupportTicketsQuerySchema },

  { method: 'get', path: '/business/support/tickets/{id}', tag: 'business', auth: true, status: 200,
    summary: 'Get support ticket thread with conversation messages.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'patch', path: '/business/support/tickets/{id}/assign', tag: 'business', auth: true, status: 200,
    summary: 'Assign support ticket to a specific customer service agent.',
    params: ['id'], body: assignAgentSchema, errors: ['BAD_REQUEST', 'FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/business/support/tickets/{id}/messages', tag: 'business', auth: true, status: 201,
    summary: 'Send reply message in a customer support ticket.',
    params: ['id'], body: sendSupportMessageSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'patch', path: '/business/support/tickets/{id}/status', tag: 'business', auth: true, status: 200,
    summary: 'Update support ticket status and resolution notes.',
    params: ['id'], body: updateTicketStatusSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  // ── Social (Moments & Channels) ────────────────────────────────────
  { method: 'post', path: '/social/moments', tag: 'social', auth: true, status: 201,
    summary: 'Create a new moment post with photo/video/text and privacy settings.',
    body: createMomentSchema, errors: ['BAD_REQUEST'] },

  { method: 'get', path: '/social/moments/feed', tag: 'social', auth: true, status: 200,
    summary: 'List Moments timeline feed with mutual-friend privacy filtering and time-limit restrictions.',
    query: listMomentsQuerySchema },

  { method: 'get', path: '/social/moments/{id}', tag: 'social', auth: true, status: 200,
    summary: 'Get a single moment with mutual-privacy filtered likes and comments.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/social/moments/{id}', tag: 'social', auth: true, status: 200,
    summary: 'Delete a moment owned by the caller.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/social/moments/{id}/like', tag: 'social', auth: true, status: 200,
    summary: 'Toggle like on a moment with mutual-friend visibility.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/social/moments/{id}/comments', tag: 'social', auth: true, status: 201,
    summary: 'Add a comment or reply to a moment.',
    params: ['id'], body: addMomentCommentSchema, errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/social/moments/{id}/comments/{commentId}', tag: 'social', auth: true, status: 200,
    summary: 'Delete a comment on a moment.',
    params: ['id', 'commentId'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/social/channels/videos', tag: 'social', auth: true, status: 201,
    summary: 'Publish a short video to the Channels feed.',
    body: publishChannelVideoSchema },

  { method: 'get', path: '/social/channels/videos', tag: 'social', auth: true, status: 200,
    summary: 'List short videos from Channels feed with category and creator filters.',
    query: listChannelVideosQuerySchema },

  { method: 'get', path: '/social/channels/videos/{id}', tag: 'social', auth: true, status: 200,
    summary: 'Get short video details and comments.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/social/channels/videos/{id}/like', tag: 'social', auth: true, status: 200,
    summary: 'Toggle like on a short video.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/social/channels/creators/{creatorId}/follow', tag: 'social', auth: true, status: 200,
    summary: 'Follow or unfollow a Channels creator.',
    params: ['creatorId'], errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'post', path: '/social/channels/videos/{id}/comments', tag: 'social', auth: true, status: 201,
    summary: 'Post a comment on a short video.',
    params: ['id'], body: addChannelCommentSchema, errors: ['NOT_FOUND'] },

  // ── Ecosystem Partner Services (Food, Transport, Bills, Events) ────
  { method: 'get', path: '/ecosystem/food/merchants', tag: 'ecosystem', auth: true, status: 200,
    summary: 'List verified partner food merchants and restaurants.',
    query: listFoodMerchantsQuerySchema },

  { method: 'get', path: '/ecosystem/food/merchants/{id}', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get partner food merchant menu and business information.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/ecosystem/food/orders', tag: 'ecosystem', auth: true, status: 201,
    summary: 'Place a food delivery order from partner merchant.',
    body: createFoodOrderSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'get', path: '/ecosystem/food/orders/{id}', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get details and real-time status of food delivery order.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/ecosystem/transport/estimate', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get transport fare estimates and pickup ETA for bike/car ride-hailing.',
    body: transportEstimateSchema },

  { method: 'post', path: '/ecosystem/transport/bookings', tag: 'ecosystem', auth: true, status: 201,
    summary: 'Create transport ride-hailing booking.',
    body: createTransportBookingSchema, errors: ['BAD_REQUEST'] },

  { method: 'get', path: '/ecosystem/transport/bookings/{id}', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get transport booking status and driver details.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/ecosystem/transport/bookings/{id}/cancel', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Cancel transport booking.',
    params: ['id'], body: cancelBookingSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'post', path: '/ecosystem/bills/inquiry', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Inquire bill information for PLN (prepaid/postpaid), PDAM, BPJS, Telco.',
    body: billInquirySchema },

  { method: 'post', path: '/ecosystem/bills/pay', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Pay utility or subscription bill and obtain payment receipt/token.',
    body: billPaymentSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'get', path: '/ecosystem/events', tag: 'ecosystem', auth: true, status: 200,
    summary: 'List partner events, concerts, and tech conferences.',
    query: listEventsQuerySchema },

  { method: 'get', path: '/ecosystem/events/{id}', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get event details, schedule, venue, and ticket tiers.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'post', path: '/ecosystem/events/orders', tag: 'ecosystem', auth: true, status: 201,
    summary: 'Order event tickets and generate e-ticket codes for attendees.',
    body: createEventOrderSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'get', path: '/ecosystem/events/orders/{id}', tag: 'ecosystem', auth: true, status: 200,
    summary: 'Get event ticket order and attendee pass details.',
    params: ['id'], errors: ['NOT_FOUND'] },

  // ── Work OS (Pages, Block Editor, Team Approvals) ──────────────────
  { method: 'post', path: '/workos/pages', tag: 'workos', auth: true, status: 201,
    summary: 'Create a new Work OS page or document in workspace.',
    requirement: '§37 P4', body: createPageSchema, errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/pages', tag: 'workos', auth: true, status: 200,
    summary: 'List Work OS pages in workspace with parent-child tree hierarchy.',
    requirement: '§37 P4', query: listPagesQuerySchema,
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/pages/{id}', tag: 'workos', auth: true, status: 200,
    summary: 'Get Work OS page by ID with block content tree.',
    requirement: '§37 P4', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'patch', path: '/workos/pages/{id}', tag: 'workos', auth: true, status: 200,
    summary: 'Update page title, icon, parent, or archive status.',
    requirement: '§37 P4', params: ['id'], body: updatePageSchema, errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'patch', path: '/workos/pages/{id}/blocks', tag: 'workos', auth: true, status: 200,
    summary: 'Update all blocks in a document page with automatic snapshot versioning.',
    requirement: '§37 P4', params: ['id'], body: updatePageBlocksSchema, errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workos/pages/{id}/versions', tag: 'workos', auth: true, status: 201,
    summary: 'Create a named snapshot version for a document page.',
    requirement: '§37 P4', params: ['id'], body: createPageVersionSchema, errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/pages/{id}/versions', tag: 'workos', auth: true, status: 200,
    summary: 'List document snapshot history versions.',
    requirement: '§37 P4', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workos/pages/{id}/versions/{versionId}/restore', tag: 'workos', auth: true, status: 200,
    summary: 'Restore a document page to a prior snapshot version.',
    requirement: '§37 P4', params: ['id', 'versionId'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'delete', path: '/workos/pages/{id}', tag: 'workos', auth: true, status: 200,
    summary: 'Archive/delete a Work OS page.',
    requirement: '§37 P4', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workos/approvals', tag: 'workos', auth: true, status: 201,
    summary: 'Submit formal team approval request (leave, expense, attendance, general).',
    requirement: '§37 P4', body: createApprovalSchema,
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/approvals', tag: 'workos', auth: true, status: 200,
    summary: 'List team approval requests with status and type filters.',
    requirement: '§37 P4', query: listApprovalsQuerySchema,
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/approvals/summary', tag: 'workos', auth: true, status: 200,
    summary: 'Get aggregated summary of approvals for workspace.',
    requirement: '§37 P4',
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'get', path: '/workos/approvals/{id}', tag: 'workos', auth: true, status: 200,
    summary: 'Get details of an approval request with approver step statuses.',
    requirement: '§37 P4', params: ['id'], errors: ['NOT_FOUND'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workos/approvals/{id}/decide', tag: 'workos', auth: true, status: 200,
    summary: 'Approve or reject a team approval request.',
    requirement: '§37 P4', params: ['id'], body: decideApprovalSchema, errors: ['NOT_FOUND', 'FORBIDDEN'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' },
      { action: 'approval.decide', scope: 'workspace' }
    ] },

  { method: 'post', path: '/workos/approvals/{id}/cancel', tag: 'workos', auth: true, status: 200,
    summary: 'Cancel an approval request by applicant.',
    requirement: '§37 P4', params: ['id'], errors: ['NOT_FOUND', 'FORBIDDEN'],
    authz: [
      { action: 'workspace.read', scope: 'workspace' }
    ] },

  // ── Commerce & Merchant Storefront ──────────────────────────────────
  { method: 'post', path: '/commerce/merchants', tag: 'commerce', auth: true, status: 201,
    summary: 'Onboard and register new merchant storefront.',
    body: onboardMerchantSchema },

  { method: 'get', path: '/commerce/merchants', tag: 'commerce', auth: true, status: 200,
    summary: 'List verified and registered merchant storefronts.',
    query: listMerchantsQuerySchema },

  { method: 'get', path: '/commerce/merchants/{idOrSlug}', tag: 'commerce', auth: true, status: 200,
    summary: 'Get merchant storefront details by ID or slug.',
    params: ['idOrSlug'], errors: ['NOT_FOUND'] },

  { method: 'patch', path: '/commerce/merchants/{id}', tag: 'commerce', auth: true, status: 200,
    summary: 'Update merchant storefront profile.',
    params: ['id'], body: updateMerchantSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/commerce/products', tag: 'commerce', auth: true, status: 201,
    summary: 'Create a new product with multi-SKU inventory.',
    body: createProductSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'get', path: '/commerce/products', tag: 'commerce', auth: true, status: 200,
    summary: 'List and search products in catalog.',
    query: listProductsQuerySchema },

  { method: 'get', path: '/commerce/products/{id}', tag: 'commerce', auth: true, status: 200,
    summary: 'Get product details by ID.',
    params: ['id'], errors: ['NOT_FOUND'] },

  { method: 'patch', path: '/commerce/products/{id}', tag: 'commerce', auth: true, status: 200,
    summary: 'Update product details.',
    params: ['id'], body: updateProductSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'patch', path: '/commerce/products/{id}/skus/{skuId}/stock', tag: 'commerce', auth: true, status: 200,
    summary: 'Update SKU inventory stock.',
    params: ['id', 'skuId'], body: updateSkuStockSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'get', path: '/commerce/cart', tag: 'commerce', auth: true, status: 200,
    summary: 'Get user shopping cart.' },

  { method: 'post', path: '/commerce/cart/items', tag: 'commerce', auth: true, status: 201,
    summary: 'Add product SKU item to shopping cart.',
    body: addToCartSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'patch', path: '/commerce/cart/items/{itemId}', tag: 'commerce', auth: true, status: 200,
    summary: 'Update shopping cart item quantity or notes.',
    params: ['itemId'], body: updateCartItemSchema, errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/commerce/cart/items/{itemId}', tag: 'commerce', auth: true, status: 200,
    summary: 'Remove item from shopping cart.',
    params: ['itemId'], errors: ['NOT_FOUND'] },

  { method: 'delete', path: '/commerce/cart', tag: 'commerce', auth: true, status: 200,
    summary: 'Clear all items in shopping cart.' },

  { method: 'post', path: '/commerce/orders/checkout', tag: 'commerce', auth: true, status: 201,
    summary: 'Checkout and create order with state machine.',
    body: checkoutOrderSchema, errors: ['BAD_REQUEST', 'NOT_FOUND'] },

  { method: 'get', path: '/commerce/orders', tag: 'commerce', auth: true, status: 200,
    summary: 'List orders for buyer or merchant.',
    query: listOrdersQuerySchema, errors: ['FORBIDDEN'] },

  { method: 'get', path: '/commerce/orders/{id}', tag: 'commerce', auth: true, status: 200,
    summary: 'Get order details by ID.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'patch', path: '/commerce/orders/{id}/status', tag: 'commerce', auth: true, status: 200,
    summary: 'Update order status via state machine.',
    params: ['id'], body: updateOrderStatusSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/commerce/orders/{id}/cancel', tag: 'commerce', auth: true, status: 200,
    summary: 'Cancel order and refund inventory.',
    params: ['id'], body: cancelOrderSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/commerce/shipping/rates', tag: 'commerce', auth: true, status: 200,
    summary: 'Calculate shipping courier rates and ETD.',
    body: calculateShippingRatesSchema, errors: ['NOT_FOUND'] },

  { method: 'get', path: '/commerce/orders/{id}/tracking', tag: 'commerce', auth: true, status: 200,
    summary: 'Get courier shipment tracking history and milestones.',
    params: ['id'], errors: ['FORBIDDEN', 'NOT_FOUND'] },

  { method: 'post', path: '/commerce/orders/{id}/tracking/milestones', tag: 'commerce', auth: true, status: 201,
    summary: 'Add courier shipment milestone checkpoint.',
    params: ['id'], body: addShipmentMilestoneSchema, errors: ['FORBIDDEN', 'NOT_FOUND'] },

  // ── Health ─────────────────────────────────────────────────────────
  { method: 'get', path: '/health', tag: 'health', auth: false, status: 200,
    summary: 'Liveness. Deliberately touches nothing else.' },

  { method: 'get', path: '/health/ready', tag: 'health', auth: false, status: 200,
    summary: 'Readiness, per dependency. Reports rate limiting as degraded when Redis is unreachable.' },
]

export { idempotency }

/**
 * Routes that consult no matrix entry, and why.
 *
 * Reviewed one by one: either the route is about the caller alone, the resource it acts on is
 * a capability in itself (an invitation code, an admin secret), or the gate depends on the
 * body of the request in a way a single declaration cannot state. `route-guards.spec.ts`
 * requires every route to appear exactly once, here or in a route's `authz`, so a new endpoint
 * cannot skip the decision by being written quickly.
 */
export const ROUTES_WITHOUT_ROLE_DECISION: { method: Method; path: string; why: string }[] = [
  { method: 'get', path: '/users/me/export', why: "the caller's own account data (ADR-0015)" },
  { method: 'delete', path: '/users/me', why: "the caller's own account (ADR-0015)" },
  { method: 'post', path: '/reports', why: "any member may report a room they are in; membership is checked, and no role changes it (ADR-0013)" },
  { method: 'get', path: '/reports', why: "the caller's own reports" },
  { method: 'delete', path: '/reports/{id}', why: "the caller's own report" },
  { method: 'get', path: '/groups', why: "the groups the caller is still a member of, and nothing else" },
  { method: 'post', path: '/groups', why: "creating a group makes the caller its owner; there is no group to hold a role in yet" },
  { method: 'get', path: '/auth/public-config', why: "unauthenticated public runtime config; no tenant data" },
  { method: 'post', path: '/auth/otp/request', why: "unauthenticated, and it decides nothing about a tenant" },
  { method: 'post', path: '/auth/otp/verify', why: "unauthenticated; registration and sign-in are the same operation" },
  { method: 'post', path: '/auth/qr/create', why: "unauthenticated device-linking challenge; no tenant data" },
  { method: 'get', path: '/auth/qr/status', why: "unauthenticated poll guarded by high-entropy challenge secret" },
  { method: 'get', path: '/auth/qr/inspect', why: "pending QR challenge preview for the signed-in approver" },
  { method: 'post', path: '/auth/qr/approve', why: "acts on the signed-in approver's own account" },
  { method: 'post', path: '/auth/qr/reject', why: "rejects a pending QR challenge" },
  { method: 'post', path: '/auth/refresh', why: "the refresh token names the session; no tenant is involved" },
  { method: 'post', path: '/auth/logout', why: "acts on the caller's own session" },
  { method: 'get', path: '/auth/sessions', why: "the caller's own devices" },
  { method: 'delete', path: '/auth/sessions/{id}', why: "the caller's own session" },
  { method: 'delete', path: '/auth/devices/{id}', why: "the caller's own device" },
  { method: 'get', path: '/users/me', why: "the caller's own account" },
  { method: 'patch', path: '/users/me', why: "the caller's own account" },
  { method: 'get', path: '/users/me/privacy', why: "the caller's own privacy settings" },
  { method: 'patch', path: '/users/me/privacy', why: "the caller's own privacy settings" },
  { method: 'get', path: '/users/search', why: "directory search excluding self and blocked users" },
  { method: 'get', path: '/users/{id}', why: "profile visibility is a privacy setting, not a role (`PrivacyService`)" },
  { method: 'post', path: '/contact-discovery/consent', why: "the caller's own address book" },
  { method: 'delete', path: '/contact-discovery/consent', why: "the caller's own address book" },
  { method: 'get', path: '/contact-discovery/consent', why: "the caller's own address book" },
  { method: 'post', path: '/contact-discovery/match', why: "matches against the caller's own contacts" },
  { method: 'get', path: '/contact-discovery', why: "matches against the caller's own contacts" },
  { method: 'post', path: '/contact-discovery/{id}/block', why: "the caller's own block list" },
  { method: 'delete', path: '/contact-discovery/{id}/block', why: "the caller's own block list" },
  { method: 'get', path: '/organizations', why: "lists the caller's own memberships" },
  { method: 'post', path: '/organizations', why: "creates a new tenant, and the creator is its owner" },
  { method: 'post', path: '/organizations/join', why: "the invitation is the authority" },
  { method: 'get', path: '/conversations', why: "lists the rooms the caller is already a member of" },
  { method: 'get', path: '/tasks', why: "filters on the caller's own membership (`listForActor`)" },
  { method: 'patch', path: '/tasks/{id}', why: "the gate depends on the body: changing status needs task.transition, any other edit conversation.read" },
  { method: 'post', path: '/tasks/{id}/accept', why: "refuses before the matrix unless the task was suggested by AI" },
  { method: 'post', path: '/reminders', why: "the gate depends on the body: naming a room or citing a message needs conversation.read on it" },
  { method: 'get', path: '/reminders', why: "the caller's own reminders, and the rooms they are in" },
  { method: 'get', path: '/reminders/{id}', why: "the caller's own reminder, or one they share a room with" },
  { method: 'patch', path: '/reminders/{id}', why: "the caller's own reminder, or one they are the target of" },
  { method: 'get', path: '/admin', why: "guarded by the admin secret, not by a session" },
  { method: 'get', path: '/admin/outbox', why: "guarded by the admin secret, not by a session" },
  { method: 'get', path: '/admin/traces', why: "guarded by the admin secret, not by a session" },
  { method: 'get', path: '/admin/stats', why: "guarded by the admin secret, not by a session" },
  { method: 'get', path: '/health', why: "unauthenticated liveness probe" },
  { method: 'get', path: '/health/ready', why: "unauthenticated readiness probe" },
  // ── Reviewed in #46: Media, Calls, Payments, Mini Apps, Notifications ─
  { method: 'post', path: '/media/upload', why: "self-scoped media upload bound to auth.userId; enforces conversation.post via AuthzService when optional conversationId is supplied" },
  { method: 'get', path: '/media/files/{id}', why: "serves stored media bytes only to active conversation members (via AuthzService conversation.read when conversation-scoped or attached) or the uploader (file.uploaderId === auth.userId), returning 404 on denial" },
  { method: 'post', path: '/calls/{id}/end', why: "ends only an active call session initiated by auth.userId while caller still holds conversation.read on its conversation; 404 if unknown or outsider, 403 if non-initiator" },
  { method: 'get', path: '/payments/balance', why: "returns the authenticated caller's own simulated wallet balance, strictly scoped to auth.userId" },
  { method: 'get', path: '/payments/history', why: "returns the authenticated caller's own simulated payment history, isolated per auth.userId" },
  { method: 'post', path: '/payments/create-intent', why: "self-scoped simulated payment intent with senderId bound to auth.userId; enforces conversation.read via AuthzService when optional conversationId is supplied" },
  { method: 'post', path: '/payments/qris', why: "generates a simulated dynamic QRIS payload for the authenticated caller with no cross-user resource access" },
  { method: 'get', path: '/miniapps', why: "authenticated public catalog of verified mini apps with no user-private or tenant data" },
  { method: 'get', path: '/miniapps/{id}', why: "authenticated public catalog lookup of a verified mini app by id; returns 404 for unknown ids" },
  { method: 'post', path: '/miniapps/{id}/launch-token', why: "mints a self-scoped sandbox launch token bound strictly to auth.userId for a verified catalog mini app; 404 if unknown" },
  { method: 'get', path: '/notifications', why: "lists the authenticated caller's own notifications filtered by userId in SQL" },
  { method: 'post', path: '/notifications/mark-all-read', why: "marks all unread notifications owned by the authenticated caller as read via SQL userId filter without touching other users' rows" },
  { method: 'post', path: '/notifications/{id}/read', why: "marks only the authenticated caller's own notification read via SQL userId filter; returns 404 if not owned or missing" },
  { method: 'post', path: '/notifications/devices', why: "registers push token only on the authenticated caller's own active session device via SQL userId filter" },
  // ── Reviewed in #46: Business Accounts & Support ───────────────────
  { method: 'post', path: '/business/accounts', why: "creates a business account owned by the authenticated caller with ownerId bound strictly to user.userId" },
  { method: 'get', path: '/business/accounts', why: "authenticated public business account directory exposing no private tenant or customer data" },
  { method: 'get', path: '/business/accounts/{id}', why: "authenticated public business account profile lookup; returns 404 if not found" },
  { method: 'patch', path: '/business/accounts/{id}', why: "business account owner (or platform admin) only in BusinessService; agents and strangers receive 403" },
  { method: 'post', path: '/business/accounts/{id}/subscribe', why: "self-scoped follow bound strictly to the authenticated caller's userId" },
  { method: 'post', path: '/business/accounts/{id}/unsubscribe', why: "self-scoped unfollow bound strictly to the authenticated caller's userId" },
  { method: 'get', path: '/business/accounts/{id}/followers', why: "business account owner or registered agent only in BusinessService; followers and strangers receive 403" },
  { method: 'post', path: '/business/accounts/{id}/articles', why: "business account owner or registered agent only in BusinessService; strangers receive 403" },
  { method: 'get', path: '/business/articles', why: "authenticated public broadcast article feed exposing no private tenant data" },
  { method: 'get', path: '/business/articles/{id}', why: "authenticated public broadcast article lookup; returns 404 if not found" },
  { method: 'post', path: '/business/accounts/{id}/agents', why: "business account owner (or platform admin) only in BusinessService; agents and strangers receive 403" },
  { method: 'get', path: '/business/accounts/{id}/agents', why: "business account owner or registered agent only in BusinessService; customers and strangers receive 403" },
  { method: 'post', path: '/business/support/tickets', why: "creates a support ticket with customerId and initial senderId bound strictly to the authenticated caller" },
  { method: 'get', path: '/business/support/tickets', why: "filtered in BusinessService to tickets created by the caller or businesses where the caller is owner or registered agent" },
  { method: 'get', path: '/business/support/tickets/{id}', why: "ticket creator or target business owner/registered agent only in BusinessService; strangers receive 403" },
  { method: 'patch', path: '/business/support/tickets/{id}/assign', why: "target business owner or registered agent only in BusinessService (validating target agent); customers and strangers receive 403" },
  { method: 'post', path: '/business/support/tickets/{id}/messages', why: "ticket participant only with senderType role check (AGENT/BOT requires staff, CUSTOMER requires creator) and senderId bound to caller" },
  { method: 'patch', path: '/business/support/tickets/{id}/status', why: "target business owner or registered agent only in BusinessService; customers and strangers receive 403" },
  // ── Reviewed in #46: Social (Moments & Channels) ───────────────────
  { method: 'post', path: '/social/moments', why: "creates a moment with authorId strictly bound to the authenticated caller's user.userId" },
  { method: 'get', path: '/social/moments/feed', why: "filtered in SocialService to caller-visible moments (author-only PRIVATE, mutual friends, bidirectional blocks/exclusions) with mutual-friend interaction privacy" },
  { method: 'get', path: '/social/moments/{id}', why: "enforces moment visibility (PRIVATE/ONLY/EXCEPT/ALL_FRIENDS), bidirectional blocks, and mutual-friend privacy projection in SocialService" },
  { method: 'delete', path: '/social/moments/{id}', why: "moment author only (authorId === user.userId); returns 404 if invisible and 403 if visible non-author" },
  { method: 'post', path: '/social/moments/{id}/like', why: "enforces moment visibility and bidirectional blocks before toggling a caller-scoped like bound to user.userId" },
  { method: 'post', path: '/social/moments/{id}/comments', why: "enforces moment visibility, bidirectional blocks, and mutual-friend reply checks with commenter bound to user.userId" },
  { method: 'delete', path: '/social/moments/{id}/comments/{commentId}', why: "comment author or moment author only; returns 404 for invisible moment/comment and 403 for visible non-owner" },
  { method: 'post', path: '/social/channels/videos', why: "publishes a channel video with creatorId strictly bound to the authenticated caller's user.userId" },
  { method: 'get', path: '/social/channels/videos', why: "authenticated public Channels discovery feed excluding bidirectionally blocked creators/comments and scoping caller state to user.userId" },
  { method: 'get', path: '/social/channels/videos/{id}', why: "authenticated public channel video lookup; returns 404 if blocked with creator and filters blocked commenters" },
  { method: 'post', path: '/social/channels/videos/{id}/like', why: "caller-scoped channel video like bound to user.userId; returns 404 if missing or creator blocked" },
  { method: 'post', path: '/social/channels/creators/{creatorId}/follow', why: "caller-scoped follow bound to user.userId; refuses self-follow (400) and blocked or unknown creators (404)" },
  { method: 'post', path: '/social/channels/videos/{id}/comments', why: "commenter bound strictly to user.userId; returns 404 if video or reply target is missing or creator/parent commenter is blocked" },
  // ── Reviewed in #46: Ecosystem Partner Services ────────────────────
  { method: 'get', path: '/ecosystem/food/merchants', why: "authenticated public partner food merchant catalog with no user-owned state" },
  { method: 'get', path: '/ecosystem/food/merchants/{id}', why: "authenticated public partner food merchant menu lookup; returns 404 if not found" },
  { method: 'post', path: '/ecosystem/food/orders', why: "creates a food order with userId bound strictly to the authenticated caller (user.userId)" },
  { method: 'get', path: '/ecosystem/food/orders/{id}', why: "caller's own food order only (order.userId === user.userId); returns 404 for other users" },
  { method: 'post', path: '/ecosystem/transport/estimate', why: "authenticated stateless ride fare estimate with no user-owned state" },
  { method: 'post', path: '/ecosystem/transport/bookings', why: "creates a transport booking with userId bound strictly to the authenticated caller (user.userId)" },
  { method: 'get', path: '/ecosystem/transport/bookings/{id}', why: "caller's own transport booking only (booking.userId === user.userId); returns 404 for other users" },
  { method: 'post', path: '/ecosystem/transport/bookings/{id}/cancel', why: "caller's own transport booking only (booking.userId === user.userId); returns 404 for other users" },
  { method: 'post', path: '/ecosystem/bills/inquiry', why: "creates a bill inquiry session with userId bound strictly to the authenticated caller (user.userId)" },
  { method: 'post', path: '/ecosystem/bills/pay', why: "pays only the caller's own unpaid, unexpired bill inquiry (inquiry.userId === user.userId); returns 404 for other users" },
  { method: 'get', path: '/ecosystem/events', why: "authenticated public partner event catalog with no user-owned state" },
  { method: 'get', path: '/ecosystem/events/{id}', why: "authenticated public partner event detail lookup; returns 404 if not found" },
  { method: 'post', path: '/ecosystem/events/orders', why: "creates an event ticket order with userId bound strictly to the authenticated caller (user.userId)" },
  { method: 'get', path: '/ecosystem/events/orders/{id}', why: "caller's own event ticket order only (order.userId === user.userId); returns 404 for other users" },
  // ── Reviewed in #46: Commerce & Merchant Storefront ────────────────
  { method: 'post', path: '/commerce/merchants', why: "creates a storefront with ownerId bound strictly to the authenticated caller's user.userId" },
  { method: 'get', path: '/commerce/merchants', why: "authenticated public merchant catalog; redacts bankAccount for non-owners" },
  { method: 'get', path: '/commerce/merchants/{idOrSlug}', why: "authenticated public merchant profile; redacts bankAccount for non-owners" },
  { method: 'patch', path: '/commerce/merchants/{id}', why: "merchant owner only (merchant.ownerId === user.userId); refuses strangers with 403" },
  { method: 'post', path: '/commerce/products', why: "merchant owner only (merchant.ownerId === user.userId); refuses strangers with 403" },
  { method: 'get', path: '/commerce/products', why: "authenticated product catalog hiding DRAFT and ARCHIVED products from non-owners" },
  { method: 'get', path: '/commerce/products/{id}', why: "authenticated product detail hiding DRAFT and ARCHIVED products from non-owners" },
  { method: 'patch', path: '/commerce/products/{id}', why: "merchant owner only (merchant.ownerId === user.userId); refuses strangers with 403" },
  { method: 'patch', path: '/commerce/products/{id}/skus/{skuId}/stock', why: "merchant owner only (merchant.ownerId === user.userId); refuses strangers with 403" },
  { method: 'get', path: '/commerce/cart', why: "strictly self-scoped to the authenticated caller's (user.userId) shopping cart" },
  { method: 'post', path: '/commerce/cart/items', why: "strictly self-scoped to the authenticated caller's cart and validates product-merchant binding" },
  { method: 'patch', path: '/commerce/cart/items/{itemId}', why: "strictly self-scoped to the authenticated caller's cart; returns 404 for other users' items" },
  { method: 'delete', path: '/commerce/cart/items/{itemId}', why: "strictly self-scoped to the authenticated caller's cart; returns 404 for other users' items" },
  { method: 'delete', path: '/commerce/cart', why: "strictly self-scoped to the authenticated caller's (user.userId) shopping cart" },
  { method: 'post', path: '/commerce/orders/checkout', why: "binds buyerId and idempotency key strictly to the authenticated caller's user.userId" },
  { method: 'get', path: '/commerce/orders', why: "caller-scoped order list returning buyer's own orders or owned merchants' orders; returns 403 for unowned merchantId" },
  { method: 'get', path: '/commerce/orders/{id}', why: "buyer or merchant owner only; refuses strangers with 403 and returns 404 if missing" },
  { method: 'patch', path: '/commerce/orders/{id}/status', why: "merchant owner only; refuses buyer and strangers with 403 before state-machine transitions" },
  { method: 'post', path: '/commerce/orders/{id}/cancel', why: "buyer or merchant owner only; refuses strangers with 403 and returns 404 if missing" },
  { method: 'post', path: '/commerce/shipping/rates', why: "authenticated shipping rate quote computed against public merchant origin data" },
  { method: 'get', path: '/commerce/orders/{id}/tracking', why: "buyer or merchant owner only; refuses strangers with 403 and returns 404 if missing" },
  { method: 'post', path: '/commerce/orders/{id}/tracking/milestones', why: "merchant owner only; refuses buyer and strangers with 403" },
]

/**
 * Routes that reached `main` without an authorization review (#46).
 *
 * Drained to 0 after auditing and hardening all 80 v0.3.0-alpha routes. Kept as an exported
 * empty list bounded to length 0 by `route-guards.spec.ts` so no new route can bypass review.
 */
export const ROUTES_AUTHZ_NOT_REVIEWED: { method: Method; path: string; why: string }[] = []
