/**
 * Matrix Specification v1.20 configuration & Willow v6 custom event namespaces.
 * Spec reference: https://spec.matrix.org/v1.20/
 */

export const MATRIX_HOMESERVER_URL =
  import.meta.env.VITE_MATRIX_HOMESERVER_URL ?? 'https://web.willowchat.biz.id'

export const MATRIX_SPEC_VERSION = 'v1.20'

/** Standard Matrix v1.20 Client-Server API event types */
export const MATRIX_EVENTS = {
  ROOM_MESSAGE: 'm.room.message',
  ROOM_NAME: 'm.room.name',
  ROOM_TOPIC: 'm.room.topic',
  ROOM_MEMBER: 'm.room.member',
  ROOM_PINNED: 'm.room.pinned_events',
  REACTION: 'm.reaction',
  RECEIPT: 'm.receipt',
} as const

/** Willow v6 custom namespaced Matrix events (Java package naming per Matrix Spec v1.20) */
export const WILLOW_MATRIX_EVENTS = {
  ROOM_KIND: 'id.willow.room.kind',
  PRIVACY_MODE: 'id.willow.privacy_mode',
  TASK: 'id.willow.task',
  TASK_APPROVAL: 'id.willow.task.approval',
  MEETING: 'id.willow.meeting',
  OFFICE_FILE: 'id.willow.office_file',
  DAILY_PREFS: 'id.willow.daily_prefs',
  PROFILE: 'id.willow.profile',
  PRIVACY_PREFS: 'id.willow.privacy_prefs',
} as const
