import { describe, expect, it } from 'vitest'
import { toPublicUser, type UserForPublicView } from '../src/users/user.mapper'

const base: UserForPublicView = {
  id: 'a3f1c2d4-0000-4000-8000-000000000001',
  displayName: 'Alya',
  username: 'alya',
  photoUrl: 'https://cdn.willow.app/u/alya.jpg',
  bio: 'Product, Jakarta',
  lastSeenAt: new Date('2026-08-26T09:30:00.000Z'),
  isOnline: true,
}

describe('toPublicUser', () => {
  it('exposes everything to a permitted viewer', () => {
    const result = toPublicUser(base, { canSeeLastSeen: true })
    expect(result.lastSeenAt).toBe('2026-08-26T09:30:00.000Z')
    expect(result.isOnline).toBe(true)
    expect(result.photoUrl).toBe(base.photoUrl)
  })

  it('hides last seen when the viewer is not permitted', () => {
    expect(toPublicUser(base, { canSeeLastSeen: false }).lastSeenAt).toBeNull()
  })

  it('also hides online status when last seen is hidden', () => {
    // Hiding "last active 2 hours ago" while broadcasting "active right now" would leak the
    // very thing the setting exists to hide.
    expect(toPublicUser(base, { canSeeLastSeen: false }).isOnline).toBe(false)
  })

  it('hides the photo independently of last seen', () => {
    const result = toPublicUser(base, { canSeeLastSeen: true, canSeePhoto: false })
    expect(result.photoUrl).toBeNull()
    expect(result.lastSeenAt).not.toBeNull()
  })

  it('never leaks the phone number', () => {
    const result = toPublicUser(base, { canSeeLastSeen: true })
    expect(Object.keys(result)).not.toContain('phoneE164')
    expect(Object.keys(result)).not.toContain('phoneHash')
  })

  it('handles a user who has never been seen', () => {
    const result = toPublicUser({ ...base, lastSeenAt: null }, { canSeeLastSeen: true })
    expect(result.lastSeenAt).toBeNull()
  })
})
