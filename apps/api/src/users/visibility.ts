import type { ViewerPermissions } from './user.mapper'

/**
 * Who may see a field the subject can restrict (§3).
 *
 * One implementation, called by every path that answers with another person's row. The profile
 * route and contact discovery were resolving the same two settings separately, and discovery
 * resolved them to `true` unconditionally: a subject who had set last-seen to NOBODY, or their
 * photo to CONTACTS, was still sent in full to anyone who uploaded their number.
 */
export type VisibilityValue = 'EVERYONE' | 'CONTACTS' | 'NOBODY' | undefined

export function resolveVisibility(setting: VisibilityValue, isContact: boolean): boolean {
  switch (setting) {
    case 'NOBODY':
      return false
    case 'CONTACTS':
      return isContact
    // Missing settings default to the permissive-but-sane option the schema also defaults to.
    case 'EVERYONE':
    case undefined:
      return true
  }
}

/** The two fields a subject can restrict, as stored. Both are absent before onboarding writes them. */
export interface SubjectPrivacy {
  lastSeenVisibility?: VisibilityValue
  photoVisibility?: VisibilityValue
}

/**
 * The permissions of `viewer` looking at a subject, from the subject's settings and their
 * relationship. `isContact` means the *subject* has the viewer saved: that is the relationship
 * "CONTACTS" names, and it is deliberately not symmetric.
 */
export function permissionsFor(
  privacy: SubjectPrivacy | null | undefined,
  isContact: boolean,
): ViewerPermissions {
  return {
    canSeeLastSeen: resolveVisibility(privacy?.lastSeenVisibility, isContact),
    canSeePhoto: resolveVisibility(privacy?.photoVisibility, isContact),
  }
}
