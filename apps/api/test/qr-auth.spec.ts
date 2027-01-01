import { HttpStatus } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthResult } from '@willow/types'
import type { AppError } from '../src/common/errors'
import type { AuthService } from '../src/auth/auth.service'
import type { RateLimitService } from '../src/auth/rate-limit.service'
import { QrAuthService } from '../src/auth/qr-auth.service'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAIR_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/

const MOCK_AUTH_RESULT: AuthResult = {
  accessToken: 'mock-access',
  refreshToken: 'mock-refresh',
  accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  isNewUser: false,
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    displayName: 'Tester',
    username: 'tester',
    photoUrl: null,
    bio: null,
    lastSeenAt: null,
    isOnline: true,
  },
}

async function expectAppError(
  promise: Promise<unknown>,
  code: string,
  status: HttpStatus,
): Promise<void> {
  let caught: unknown
  try {
    await promise
  } catch (err) {
    caught = err
  }
  expect(caught).toBeDefined()
  const appErr = caught as AppError
  expect(appErr.code).toBe(code)
  expect(appErr.getStatus()).toBe(status)
}

describe('QrAuthService', () => {
  let authMock: { openSessionForQr: ReturnType<typeof vi.fn> }
  let rateLimitMock: { consume: ReturnType<typeof vi.fn> }
  let service: QrAuthService

  beforeEach(() => {
    authMock = {
      openSessionForQr: vi.fn().mockResolvedValue(MOCK_AUTH_RESULT),
    }
    rateLimitMock = {
      consume: vi.fn().mockResolvedValue({
        allowed: true,
        remaining: 9,
        retryAfterSeconds: 0,
      }),
    }
    service = new QrAuthService(
      authMock as unknown as AuthService,
      rateLimitMock as unknown as RateLimitService,
    )
  })

  afterEach(async () => {
    await service.onModuleDestroy()
  })

  it('creates a canonical UUID challenge with 120s TTL, valid pairCode, createdAt, and userAgent summary', async () => {
    const created = await service.create(
      'Willow Web (Chrome · macOS)',
      '203.0.113.10',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    )

    expect(created.challengeId).toMatch(UUID_RE)
    expect(created.pairCode).toMatch(PAIR_CODE_RE)
    expect(created.expiresAt - created.createdAt).toBe(120_000)
    expect(created.qrPayload).toContain(`?qr_login=${created.challengeId}`)
    expect(rateLimitMock.consume).toHaveBeenCalledWith('qr:create:ip:203.0.113.10', 15, 300)
  })

  it('rejects malformed codes, ABC-123, and URLs with 400 QR_INVALID_FORMAT', async () => {
    await expectAppError(
      service.inspect('ABC-123', 'user-1', '203.0.113.10'),
      'QR_INVALID_FORMAT',
      HttpStatus.BAD_REQUEST,
    )
    await expectAppError(
      service.inspect('https://evil.example/?qr_login=00000000-0000-4000-8000-000000000001', 'user-1', '203.0.113.10'),
      'QR_INVALID_FORMAT',
      HttpStatus.BAD_REQUEST,
    )
    await expectAppError(
      service.inspect('not-a-code', 'user-1', '203.0.113.10'),
      'QR_INVALID_FORMAT',
      HttpStatus.BAD_REQUEST,
    )
  })

  it('inspects by UUID or hyphenated pair code and returns requester metadata', async () => {
    const created = await service.create(
      'Laptop Kantor',
      '198.51.100.5',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/134.0',
    )
    const hyphenated = `${created.pairCode.slice(0, 3)}-${created.pairCode.slice(3)}`

    const byPair = await service.inspect(hyphenated, 'user-1', '198.51.100.20')
    expect(byPair).toMatchObject({
      challengeId: created.challengeId,
      pairCode: created.pairCode,
      deviceLabel: 'Laptop Kantor',
      userAgent: 'Firefox · Windows',
      ip: '198.51.100.5',
      createdAt: created.createdAt,
      expiresAt: created.expiresAt,
    })

    const byId = await service.inspect(created.challengeId.toUpperCase(), 'user-1', '198.51.100.20')
    expect(byId.challengeId).toBe(created.challengeId)
  })

  it('enforces single-use approve, immediately invalidates pairCode, and deletes challenge on status pickup', async () => {
    const created = await service.create('Willow Web', '203.0.113.10', 'Chrome/131 Linux')

    const approved = await service.approve(created.pairCode, 'user-1', {
      ip: '203.0.113.99',
      userAgent: 'Willow Android',
    })
    expect(approved).toEqual({ ok: true, challengeId: created.challengeId })
    expect(authMock.openSessionForQr).toHaveBeenCalledTimes(1)

    await expectAppError(
      service.inspect(created.pairCode, 'user-1', '203.0.113.99'),
      'QR_INVALID',
      HttpStatus.NOT_FOUND,
    )
    await expectAppError(
      service.approve(created.challengeId, 'user-1', { ip: '203.0.113.99' }),
      'QR_INVALID',
      HttpStatus.NOT_FOUND,
    )

    const status = await service.status(created.challengeId, created.secret, '203.0.113.10')
    expect(status).toEqual({ status: 'approved', auth: MOCK_AUTH_RESULT })

    await expectAppError(
      service.status(created.challengeId, created.secret, '203.0.113.10'),
      'QR_EXPIRED',
      HttpStatus.NOT_FOUND,
    )
  })

  it('invalidates pairCode immediately on reject and deletes challenge on status pickup', async () => {
    const created = await service.create('Willow Web', '203.0.113.10', 'Safari macOS')

    await expect(
      service.reject(created.pairCode, 'user-1', '203.0.113.99'),
    ).resolves.toEqual({ ok: true })

    await expectAppError(
      service.inspect(created.pairCode, 'user-1', '203.0.113.99'),
      'QR_INVALID',
      HttpStatus.NOT_FOUND,
    )

    const status = await service.status(created.challengeId, created.secret, '203.0.113.10')
    expect(status).toEqual({ status: 'rejected' })

    await expectAppError(
      service.status(created.challengeId, created.secret, '203.0.113.10'),
      'QR_EXPIRED',
      HttpStatus.NOT_FOUND,
    )
  })

  it('throws 429 RATE_LIMITED when rate limit is exceeded on create, inspect, and approve', async () => {
    rateLimitMock.consume.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    })

    await expectAppError(
      service.create('Willow Web', '203.0.113.10'),
      'RATE_LIMITED',
      HttpStatus.TOO_MANY_REQUESTS,
    )
    await expectAppError(
      service.inspect('ABC-234', 'user-1', '203.0.113.10'),
      'RATE_LIMITED',
      HttpStatus.TOO_MANY_REQUESTS,
    )
    await expectAppError(
      service.approve('ABC-234', 'user-1', { ip: '203.0.113.10' }),
      'RATE_LIMITED',
      HttpStatus.TOO_MANY_REQUESTS,
    )
  })
})
