import { HttpStatus, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common'
import Redis from 'ioredis'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { env } from '@willow/config'
import type { AuthResult } from '@willow/types'
import { AppError, Errors } from '../common/errors'
import { AuthService } from './auth.service'
import { RateLimitService } from './rate-limit.service'

const QR_TTL_SECONDS = 120
const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAIR_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/

const RATE_LIMIT_WINDOW_SECONDS = 300
const CREATE_IP_LIMIT = 15
const INSPECT_USER_LIMIT = 10
const INSPECT_IP_LIMIT = 20
const APPROVE_USER_LIMIT = 10
const APPROVE_IP_LIMIT = 20
const REJECT_USER_LIMIT = 20
const STATUS_IP_LIMIT = 180

interface StoredQrChallenge {
  challengeId: string
  pairCode: string
  secret: string
  deviceLabel: string
  userAgent: string
  ip: string
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  expiresAt: number
  auth?: AuthResult
}

@Injectable()
export class QrAuthService implements OnModuleDestroy {
  private readonly logger = new Logger(QrAuthService.name)
  private readonly redis: Redis
  private readonly memoryFallback = new Map<string, StoredQrChallenge>()
  private readonly pairIndex = new Map<string, string>()

  constructor(
    private readonly auth: AuthService,
    private readonly rateLimit: RateLimitService,
  ) {
    this.redis = new Redis(env().REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    })
    this.redis.on('error', () => {
      // Fallback transparently to in-memory map during local tests if Redis is unreachable
    })
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined)
  }

  private generatePairCode(): string {
    const bytes = randomBytes(6)
    let out = ''
    for (let i = 0; i < 6; i += 1) {
      out += PAIR_ALPHABET[bytes[i]! % PAIR_ALPHABET.length]
    }
    return out
  }

  private sanitizeIp(ip?: string): string {
    const clean = (ip || 'unknown').trim()
    return clean ? clean.slice(0, 64) : 'unknown'
  }

  private summarizeUserAgent(ua?: string): string {
    const raw = (ua || '').trim()
    if (!raw) return 'Browser tidak dikenal'
    const browser = /Edg\//i.test(raw)
      ? 'Edge'
      : /OPR\//i.test(raw)
        ? 'Opera'
        : /Chrome\//i.test(raw)
          ? 'Chrome'
          : /Firefox\//i.test(raw)
            ? 'Firefox'
            : /Safari\//i.test(raw)
              ? 'Safari'
              : /Willow/i.test(raw)
                ? 'Willow App'
                : 'Browser'
    const os = /Android/i.test(raw)
      ? 'Android'
      : /iPhone|iPad|iPod/i.test(raw)
        ? 'iOS'
        : /Mac OS X/i.test(raw)
          ? 'macOS'
          : /Windows/i.test(raw)
            ? 'Windows'
            : /Linux/i.test(raw)
              ? 'Linux'
              : 'Web'
    return `${browser} · ${os}`.slice(0, 120)
  }

  private parseCodeOrId(raw: string): { kind: 'id' | 'pair'; value: string } {
    const trimmed = (raw || '').trim()
    if (UUID_RE.test(trimmed)) {
      return { kind: 'id', value: trimmed.toLowerCase() }
    }
    const pair = trimmed.toUpperCase().replace(/[\s-]/g, '')
    if (PAIR_CODE_RE.test(pair)) {
      return { kind: 'pair', value: pair }
    }
    throw new AppError(
      'QR_INVALID_FORMAT',
      'Format kode QR tidak valid.',
      HttpStatus.BAD_REQUEST,
    )
  }

  private async enforceRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<void> {
    const result = await this.rateLimit.consume(key, limit, windowSeconds)
    if (!result.allowed) {
      throw Errors.rateLimited(result.retryAfterSeconds)
    }
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a)
    const bufB = Buffer.from(b)
    if (bufA.length !== bufB.length) return false
    return timingSafeEqual(bufA, bufB)
  }

  private async save(challenge: StoredQrChallenge, includePairIndex = true): Promise<void> {
    const ttl = Math.max(1, Math.ceil((challenge.expiresAt - Date.now()) / 1000))
    const serialized = JSON.stringify(challenge)
    try {
      await this.redis.set(`qr:${challenge.challengeId}`, serialized, 'EX', ttl)
      if (includePairIndex) {
        await this.redis.set(`qr_pair:${challenge.pairCode}`, challenge.challengeId, 'EX', ttl)
      } else {
        await this.redis.del(`qr_pair:${challenge.pairCode}`)
      }
    } catch {
      this.memoryFallback.set(challenge.challengeId, challenge)
      if (includePairIndex) {
        this.pairIndex.set(challenge.pairCode, challenge.challengeId)
      } else {
        this.pairIndex.delete(challenge.pairCode)
      }
    }
    if (!includePairIndex) {
      this.pairIndex.delete(challenge.pairCode)
    }
  }

  private async load(parsed: { kind: 'id' | 'pair'; value: string }): Promise<StoredQrChallenge | null> {
    let challengeId: string | null = parsed.kind === 'id' ? parsed.value : null

    try {
      if (parsed.kind === 'pair') {
        challengeId = await this.redis.get(`qr_pair:${parsed.value}`)
      }
      if (challengeId) {
        const raw = await this.redis.get(`qr:${challengeId}`)
        if (raw) {
          const parsedChallenge = JSON.parse(raw) as StoredQrChallenge
          if (parsedChallenge.expiresAt > Date.now()) return parsedChallenge
          await this.remove(parsedChallenge)
          return null
        }
      }
    } catch {
      // Fall through to in-memory store
    }

    const memId =
      parsed.kind === 'pair' ? this.pairIndex.get(parsed.value) ?? null : parsed.value
    if (!memId) return null
    const mem = this.memoryFallback.get(memId)
    if (!mem) return null
    if (mem.expiresAt <= Date.now()) {
      await this.remove(mem)
      return null
    }
    return mem
  }

  private async remove(challenge: StoredQrChallenge): Promise<void> {
    try {
      await this.redis.del(`qr:${challenge.challengeId}`, `qr_pair:${challenge.pairCode}`)
    } catch {
      // ignore
    }
    this.memoryFallback.delete(challenge.challengeId)
    this.pairIndex.delete(challenge.pairCode)
  }

  async create(deviceLabel: string, ip: string, userAgent?: string) {
    const safeIp = this.sanitizeIp(ip)
    await this.enforceRateLimit(
      `qr:create:ip:${safeIp}`,
      CREATE_IP_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )

    const challengeId = randomUUID()
    const pairCode = this.generatePairCode()
    const secret = randomBytes(24).toString('base64url')
    const createdAt = Date.now()
    const expiresAt = createdAt + QR_TTL_SECONDS * 1000
    const safeLabel = (deviceLabel || 'Willow Web').trim().slice(0, 80)
    const safeUserAgent = this.summarizeUserAgent(userAgent)

    const challenge: StoredQrChallenge = {
      challengeId,
      pairCode,
      secret,
      deviceLabel: safeLabel,
      userAgent: safeUserAgent,
      ip: safeIp,
      status: 'pending',
      createdAt,
      expiresAt,
    }
    await this.save(challenge, true)

    const webBase = env().WEB_PUBLIC_URL.replace(/\/+$/, '')
    return {
      challengeId,
      pairCode,
      secret,
      qrPayload: `${webBase}/?qr_login=${challengeId}`,
      createdAt,
      expiresAt,
    }
  }

  async inspect(codeOrId: string, actorUserId: string, ip: string) {
    const safeIp = this.sanitizeIp(ip)
    await this.enforceRateLimit(
      `qr:inspect:user:${actorUserId}`,
      INSPECT_USER_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )
    await this.enforceRateLimit(
      `qr:inspect:ip:${safeIp}`,
      INSPECT_IP_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )

    const parsed = this.parseCodeOrId(codeOrId)
    const challenge = await this.load(parsed)
    if (!challenge || challenge.status !== 'pending' || challenge.expiresAt <= Date.now()) {
      throw new AppError(
        'QR_INVALID',
        'Kode QR tidak ditemukan atau sudah kedaluwarsa.',
        HttpStatus.NOT_FOUND,
      )
    }
    return {
      challengeId: challenge.challengeId,
      pairCode: challenge.pairCode,
      deviceLabel: challenge.deviceLabel,
      userAgent: challenge.userAgent,
      ip: challenge.ip,
      createdAt: challenge.createdAt,
      expiresAt: challenge.expiresAt,
    }
  }

  async approve(
    codeOrId: string,
    approverUserId: string,
    context: { ip?: string; userAgent?: string },
  ) {
    const safeIp = this.sanitizeIp(context.ip)
    await this.enforceRateLimit(
      `qr:approve:user:${approverUserId}`,
      APPROVE_USER_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )
    await this.enforceRateLimit(
      `qr:approve:ip:${safeIp}`,
      APPROVE_IP_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )

    const parsed = this.parseCodeOrId(codeOrId)
    const challenge = await this.load(parsed)
    if (!challenge || challenge.status !== 'pending' || challenge.expiresAt <= Date.now()) {
      throw new AppError(
        'QR_INVALID',
        'Kode QR tidak ditemukan atau sudah kedaluwarsa.',
        HttpStatus.NOT_FOUND,
      )
    }

    const authResult = await this.auth.openSessionForQr(approverUserId, challenge.deviceLabel, context)
    challenge.status = 'approved'
    challenge.auth = authResult
    await this.save(challenge, false)
    this.logger.log(`QR login challenge approved for user ${approverUserId}`)
    return { ok: true, challengeId: challenge.challengeId }
  }

  async reject(codeOrId: string, actorUserId: string, ip: string) {
    const safeIp = this.sanitizeIp(ip)
    await this.enforceRateLimit(
      `qr:reject:user:${actorUserId}`,
      REJECT_USER_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )
    await this.enforceRateLimit(
      `qr:reject:ip:${safeIp}`,
      APPROVE_IP_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )

    const parsed = this.parseCodeOrId(codeOrId)
    const challenge = await this.load(parsed)
    if (!challenge) return { ok: true }
    challenge.status = 'rejected'
    delete challenge.auth
    await this.save(challenge, false)
    return { ok: true }
  }

  async status(challengeId: string, secret: string, ip: string) {
    const safeIp = this.sanitizeIp(ip)
    await this.enforceRateLimit(
      `qr:status:ip:${safeIp}`,
      STATUS_IP_LIMIT,
      RATE_LIMIT_WINDOW_SECONDS,
    )

    const trimmedId = (challengeId || '').trim()
    if (!UUID_RE.test(trimmedId) || !secret) {
      throw new AppError('QR_INVALID', 'Parameter QR tidak valid.', HttpStatus.BAD_REQUEST)
    }
    const challenge = await this.load({ kind: 'id', value: trimmedId.toLowerCase() })
    if (!challenge) {
      throw new AppError('QR_EXPIRED', 'Kode QR sudah kedaluwarsa.', HttpStatus.NOT_FOUND)
    }
    if (!this.safeEqual(challenge.secret, secret)) {
      throw new AppError('QR_FORBIDDEN', 'Secret QR tidak valid.', HttpStatus.FORBIDDEN)
    }
    if (challenge.status === 'rejected') {
      await this.remove(challenge)
      return { status: 'rejected' as const }
    }
    if (challenge.status === 'approved' && challenge.auth) {
      const authResult = challenge.auth
      await this.remove(challenge)
      return { status: 'approved' as const, auth: authResult }
    }
    return { status: 'pending' as const, expiresAt: challenge.expiresAt }
  }
}
