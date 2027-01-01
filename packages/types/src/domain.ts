/** Shared domain vocabulary. Mirrors the Prisma schema; imported by API and both clients. */

export type UserId = string
export type DeviceId = string
export type SessionId = string
export type ConversationId = string
export type MessageId = string
export type TaskId = string
export type FileId = string
export type CallId = string

export type ConversationType = 'DIRECT' | 'GROUP'
export type GroupRole = 'OWNER' | 'ADMIN' | 'MEMBER'
export type MessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'VOICE' | 'SYSTEM' | 'AI'
export type ReceiptStatus = 'SENT' | 'DELIVERED' | 'READ'
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type ReminderStatus = 'PENDING' | 'SENT' | 'CANCELLED' | 'FAILED'
export type CallType = 'VOICE' | 'VIDEO'
export type CallStatus = 'RINGING' | 'ONGOING' | 'ENDED' | 'MISSED' | 'DECLINED'

export interface PublicUser {
  id: UserId
  displayName: string
  username: string | null
  photoUrl: string | null
  bio: string | null
  /** Null when the viewer is not permitted to see it (§3 privacy options). */
  lastSeenAt: string | null
  isOnline: boolean
}

export interface Message {
  id: MessageId
  conversationId: ConversationId
  /** Server-assigned monotonic sort key. Never sort by timestamp (§39). */
  seq: number
  clientMessageId: string
  senderId: UserId | null
  type: MessageType
  body: string | null
  replyToId: MessageId | null
  editedAt: string | null
  deletedAt: string | null
  createdAt: string
}

/** A message rendered before the server has acknowledged it (§39 optimistic UI). */
export interface PendingMessage {
  clientMessageId: string
  conversationId: ConversationId
  type: MessageType
  body: string | null
  replyToId: MessageId | null
  createdAt: string
  state: 'pending' | 'failed'
}

export interface Cursor {
  /** Return messages with a lower `seq` than this. Absent means start from the newest. */
  beforeSeq?: number
  limit: number
}

export interface Page<T> {
  items: T[]
  nextCursor: number | null
}

/** An AI claim is only usable if it can be traced back to what produced it (§55). */
export interface Citation {
  messageId: MessageId
  conversationId: ConversationId
  excerpt: string
}

export interface AiAnswer {
  text: string
  citations: Citation[]
  /** False when retrieval found nothing above the similarity floor — Willow says so plainly. */
  grounded: boolean
}

// ── Sync (ADR-0003) ──────────────────────────────────────────────────

/**
 * One entry in a conversation's ordered stream.
 *
 * Messages and membership/policy events share the same `seq` space, so replaying a gap shows a
 * join or a removal in the position it actually happened rather than at the end.
 */
export type ConversationEntry =
  | { kind: 'message'; seq: number; message: Message }
  | {
      kind: 'event'
      seq: number
      event: {
        id: string
        type: string
        actorId: UserId | null
        subjectUserId: UserId | null
        createdAt: string
      }
    }

export interface SyncPage {
  entries: ConversationEntry[]
  /** Highest seq the server holds for this conversation right now. */
  latestSeq: number
  /** True when more entries exist above the ones returned. */
  hasMore: boolean
}
