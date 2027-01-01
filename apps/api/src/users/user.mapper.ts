import type { PublicUser } from '@willow/types'

export interface UserForPublicView {
  id: string
  displayName: string
  username: string | null
  photoUrl: string | null
  bio: string | null
  lastSeenAt: Date | null
  isOnline: boolean
}

export interface ViewerPermissions {
  /** False when the subject's privacy settings hide last-seen from this viewer (§3). */
  canSeeLastSeen: boolean
  /** False when the subject's privacy settings hide their photo from this viewer. */
  canSeePhoto?: boolean
}

/**
 * Projects a user row into the shape clients receive.
 *
 * Privacy is applied here, at the single boundary where rows become responses, rather than at
 * each call site — a field hidden in one endpoint and forgotten in another is how privacy
 * settings quietly stop meaning anything.
 */
export function toPublicUser(user: UserForPublicView, permissions: ViewerPermissions): PublicUser {
  const canSeePhoto = permissions.canSeePhoto ?? true

  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    photoUrl: canSeePhoto ? user.photoUrl : null,
    bio: user.bio,
    lastSeenAt: permissions.canSeeLastSeen ? (user.lastSeenAt?.toISOString() ?? null) : null,
    // Online status follows the same rule as last seen: a user who hides when they were last
    // active has not agreed to broadcast that they are active right now.
    isOnline: permissions.canSeeLastSeen ? user.isOnline : false,
  }
}
