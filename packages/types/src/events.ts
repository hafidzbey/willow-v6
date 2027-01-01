import type {
  ConversationId,
  MessageId,
  ReceiptStatus,
  TaskId,
  UserId,
} from './domain'

/**
 * Realtime event contracts (§12.3, ADR-0003).
 *
 * This file is the single definition shared by the gateway and every client.
 *
 * What is *not* guaranteed by types alone: that the server serves everything declared here. A
 * `switch` with a `default: return` will accept a declared message and answer nothing, and the
 * compiler has no view of a `switch` over a string parsed from the wire. `CLIENT_EVENT_NAMES`
 * exists so a test can hold this contract against the gateway's own list of served messages, and
 * `realtime/realtime.gateway.ts` must classify every name as served or deliberately unserved.
 *
 * Two rules govern payloads:
 *
 * 1. **Identifiers, not content.** Restricted data — message bodies, file contents, phone
 *    numbers — never travels in an event. A client that needs the body fetches it through an
 *    authorized API, where the tenant filter runs again (§13.3).
 * 2. **Every event carries `conversationSeq` where one exists**, so a client can tell whether
 *    it has a gap and ask for exactly that range.
 */

export interface ServerEvents {
  'message.created': { conversationId: ConversationId; messageId: MessageId; senderId: UserId | null }
  'message.updated': { conversationId: ConversationId; messageId: MessageId }
  'message.deleted': { conversationId: ConversationId; messageId: MessageId }

  'reaction.changed': {
    conversationId: ConversationId
    messageId: MessageId
    userId: UserId
    emoji: string
    action: 'added' | 'removed'
  }

  'conversation.member_joined': { conversationId: ConversationId; userId: UserId }
  'conversation.member_removed': { conversationId: ConversationId; userId: UserId }
  'conversation.policy_changed': { conversationId: ConversationId }
  /**
   * Sent when a socket asks to subscribe to a room it is not permitted to read.
   *
   * The session and socket stay alive so other rooms are unaffected; unlike
   * `security.session_revoked`, this never implies the caller has been signed out.
   */
  'conversation.subscription_refused': { conversationId: ConversationId; reason: string }

  /** Receipts advance up to a sequence, never one event per message (ADR-0003). */
  'receipt.advanced': {
    conversationId: ConversationId
    userId: UserId
    status: ReceiptStatus
    upToSeq: number
  }

  'typing.changed': { conversationId: ConversationId; userId: UserId; typing: boolean }

  'task.proposed': { conversationId: ConversationId; taskId: TaskId }
  'task.accepted': { conversationId: ConversationId; taskId: TaskId }
  'task.updated': { conversationId: ConversationId; taskId: TaskId }

  'reminder.triggered': { reminderId: string; targetUserId: UserId }
  'decision.confirmed': { conversationId: ConversationId; decisionId: string }
  'file.processing_updated': { fileId: string; status: string }
  'ai.artifact_ready': { conversationId: ConversationId; artifactId: string }

  /**
   * Sent when access is revoked on an active socket:
   *
   * - **Logout / session revocation (`sessionId` non-null):** the gateway emits this event and
   *   immediately closes the socket with code `4401`.
   * - **Removal from a room (`reason: 'membership ended' | 'removed from conversation' | 'removed from group'`):**
   *   the gateway unsubscribes that room and/or delivers the notice on the user's personal channel
   *   while leaving the socket open for remaining rooms.
   *
   * A refused `conversation.subscribe` does not use this event — it emits
   * `conversation.subscription_refused` instead.
   *
   * `userId` is present so the publisher can address this to the person's own channel — a
   * removal event published only to the room would never reach the person removed from it.
   */
  'security.session_revoked': { userId: UserId; sessionId: string | null; reason: string }
}

export type ServerEventName = keyof ServerEvents

/**
 * The wire envelope (§12.3).
 *
 * `eventId` lets a client discard a replay it already applied — delivery is at-least-once, so
 * duplicates are expected rather than exceptional.
 */
export interface EventEnvelope<K extends ServerEventName = ServerEventName> {
  eventId: string
  type: K
  schemaVersion: number
  serverTime: string
  conversationId?: ConversationId
  conversationSeq?: number
  payload: ServerEvents[K]
}

export interface ClientEvents {
  'conversation.subscribe': { conversationId: ConversationId }
  'conversation.unsubscribe': { conversationId: ConversationId }
  'typing.set': { conversationId: ConversationId; typing: boolean }
  'receipt.advance': { conversationId: ConversationId; upToSeq: number; status: ReceiptStatus }
  /** Sent on reconnect: the highest seq the client already holds (ADR-0003 gap-free replay). */
  'sync.request': { conversationId: ConversationId; sinceSeq: number }
}

/**
 * The same names as a value.
 *
 * The interface above is the type; this is the list a runtime check can iterate. Keeping only the
 * type meant nothing could compare "what the contract declares" against "what the gateway serves",
 * so three of these five were declared, sent by nobody, and silently discarded by the gateway's
 * `default` branch — indistinguishable, from a client, from a slow network.
 *
 * The assertion below makes the two representations fail `tsc` if they ever disagree.
 */
export const CLIENT_EVENT_NAMES = [
  'conversation.subscribe',
  'conversation.unsubscribe',
  'typing.set',
  'receipt.advance',
  'sync.request',
] as const

/** Compile-time guard: the runtime list and the interface must describe the same set. */
type SameKeys<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const _clientEventNamesMatchInterface: SameKeys<keyof ClientEvents, (typeof CLIENT_EVENT_NAMES)[number]> = true
void _clientEventNamesMatchInterface

export type ClientEventName = keyof ClientEvents

export type ClientEvent<K extends ClientEventName = ClientEventName> = {
  [E in K]: { type: E; payload: ClientEvents[E] }
}[K]

/** Receipt state may only move forward (ADR-0003). Used by both server and client reducers. */
export const RECEIPT_ORDER: readonly ReceiptStatus[] = ['SENT', 'DELIVERED', 'READ']

export function isReceiptAdvance(from: ReceiptStatus, to: ReceiptStatus): boolean {
  return RECEIPT_ORDER.indexOf(to) > RECEIPT_ORDER.indexOf(from)
}
