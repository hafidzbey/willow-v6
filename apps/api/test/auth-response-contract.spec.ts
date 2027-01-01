import { describe, expect, it } from 'vitest'
import {
  authResultSchema,
  authTokensSchema,
  currentUserSchema,
  otpRequestResultSchema,
  publicUserSchema,
  type AuthResult,
} from '@willow/types'
import { buildDocument } from '../src/openapi/generate'
import { toPublicUser } from '../src/users/user.mapper'

const user = toPublicUser({
  id: 'e1639287-63d7-4212-8da4-c6b4aabb9b40',
  displayName: 'Willow User',
  username: null,
  photoUrl: null,
  bio: null,
  lastSeenAt: new Date('2026-09-16T01:00:00.000Z'),
  isOnline: false,
}, { canSeeLastSeen: true })
const tokens = {
  accessToken: 'access',
  refreshToken: 'refresh',
  accessTokenExpiresAt: '2026-09-16T01:15:00.000Z',
  refreshTokenExpiresAt: '2026-10-16T01:00:00.000Z',
}

describe('mobile authentication response contracts', () => {
  it('accepts the user mapper wire shape, including nullable privacy fields', () => {
    expect(publicUserSchema.parse(user)).toEqual(user)
    expect(publicUserSchema.parse({ ...user, lastSeenAt: null }).lastSeenAt).toBeNull()
  })

  it('keeps the owner-only account fields on GET /users/me', () => {
    const account = { ...user, phoneE164: '+6281234567890', language: 'id', timezone: 'Asia/Jakarta' }
    expect(currentUserSchema.parse(account)).toEqual(account)
    expect(currentUserSchema.safeParse(user).success).toBe(false)
    expect(currentUserSchema.parse({ ...account, phoneE164: '' }).phoneE164).toBe('')
  })

  it('accepts production OTP requests without exposing a mandatory development code', () => {
    const result = { otpToken: 'challenge', expiresAt: '2026-09-16T01:05:00.000Z' }
    expect(otpRequestResultSchema.parse(result)).toEqual(result)
    expect(otpRequestResultSchema.parse({ ...result, devCode: '123456' }).devCode).toBe('123456')
  })

  it('requires the flattened verification tokens and complete rotation pair', () => {
    const result: AuthResult = { ...tokens, user, isNewUser: true }
    expect(authResultSchema.parse(result)).toEqual(result)
    expect(authTokensSchema.parse(tokens)).toEqual(tokens)
    expect(authResultSchema.safeParse({ tokens, user, isNewUser: true }).success).toBe(false)
    expect(authTokensSchema.safeParse({ ...tokens, refreshToken: undefined }).success).toBe(false)
  })

  it.each([
    ['post', '/v1/auth/otp/request', 'OtpRequestResult'],
    ['post', '/v1/auth/otp/verify', 'AuthResult'],
    ['post', '/v1/auth/refresh', 'AuthTokens'],
    ['get', '/v1/users/me', 'CurrentUser'],
    ['patch', '/v1/users/me', 'PublicUser'],
  ])('publishes a typed %s %s success response', (method, path, name) => {
    const document = buildDocument()
    const operation = document.paths[path!]![method!] as {
      responses: Record<string, { content: Record<string, { schema: unknown }> }>
    }
    expect(operation.responses['200']!.content['application/json']!.schema)
      .toEqual({ $ref: `#/components/schemas/${name}` })
    const schemas = document.components.schemas as Record<string, unknown>
    expect(schemas[name!]).toBeDefined()
  })

  it('references a named PublicUser model inside AuthResult and keeps logout bodyless', () => {
    const document = buildDocument()
    const schemas = document.components.schemas as Record<string, { properties: Record<string, unknown> }>
    expect(schemas.AuthResult!.properties.user).toEqual({ $ref: '#/components/schemas/PublicUser' })
    expect(document.paths['/v1/auth/logout']!.post).toMatchObject({
      responses: { '204': { description: 'Success' } },
    })
    const operation = document.paths['/v1/auth/logout']!.post as {
      responses: Record<string, Record<string, unknown>>
    }
    expect(operation.responses['204']).not.toHaveProperty('content')
  })
})
