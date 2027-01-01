import { HttpStatus, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common'
import Redis from 'ioredis'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { env } from '@willow/config'
import type { AuthResult } from '@willow/types'
import { AppError } from '../common/errors'
import { AuthService } from './auth.service'

const QR_TTL_SECONDS = 180
const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

interface StoredQrChallenge {
  challengeId: string
  pairCode: string
  secret: string
  deviceLabel: string
  ip: string
  status: 'pending' | 'approved' | 'rejected'
  expiresAt: number
  auth?: AuthResult
}

@Injectable()
export class QrAuthService implements OnModuleDestroy {
  private readonly logger = new Logger(QrAuthService.name)
  private readonly redis: Redis
  private readonly memoryFallback = new Map<string, StoredQrChallenge>()
  private readonly pairIndex = new Map<string, string>()

  constructor(private readonly auth: AuthService) {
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

  private normalizePairCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  }

  private extractCodeOrId(raw: string): string {
    const trimmed = raw.trim()
    try {
      if (/^https?:\/\//i.test(trimmed)) {
        const u = new URL(trimmed)
        const param = u.searchParams.get('qr_login')
        if (param) return param.trim()
      }
    } catch {
      // treat as raw code or challenge id
    }
    return trimmed
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a)
    const bufB = Buffer.from(b)
    if (bufA.length !== bufB.length) return false
    return timingSafeEqual(bufA, bufB)
  }

  private async save(challenge: StoredQrChallenge): Promise<void> {
    const ttl = Math.max(1, Math.ceil((challenge.expiresAt - Date.now()) / 1000))
    const serialized = JSON.stringify(challenge)
    try {
      await this.redis.set(`qr:${challenge.challengeId}`, serialized, 'EX', ttl)
      await this.redis.set(`qr_pair:${challenge.pairCode}`, challenge.challengeId, 'EX', ttl)
    } catch {
      this.memoryFallback.set(challenge.challengeId, challenge)
      this.pairIndex.set(challenge.pairCode, challenge.challengeId)
    }
  }

  private async load(codeOrId: string): Promise<StoredQrChallenge | null> {
    const cleaned = this.extractCodeOrId(codeOrId)
    if (!cleaned) return null

    let challengeId = cleaned
    const maybePair = this.normalizePairCode(cleaned)

    try {
      if (maybePair.length === 6) {
        const mapped = await this.redis.get(`qr_pair:${maybePair}`)
        if (mapped) challengeId = mapped
      }
      const raw = await this.redis.get(`qr:${challengeId}`)
      if (raw) {
        const parsed = JSON.parse(raw) as StoredQrChallenge
        if (parsed.expiresAt > Date.now()) return parsed
        await this.remove(parsed)
        return null
      }
    } catch {
      // Fall through to in-memory store
    }

    const memId = maybePair.length === 6 ? this.pairIndex.get(maybePair) ?? challengeId : challengeId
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

  async create(deviceLabel: string, ip: string) {
    const challengeId = randomUUID()
    const pairCode = this.generatePairCode()
    const secret = randomBytes(24).toString('base64url')
    const expiresAt = Date.now() + QR_TTL_SECONDS * 1000
    const safeLabel = (deviceLabel || 'Willow Web').trim().slice(0, 80)

    const challenge: StoredQrChallenge = {
      challengeId,
      pairCode,
      secret,
      deviceLabel: safeLabel,
      ip,
      status: 'pending',
      expiresAt,
    }
    await this.save(challenge)

    const webBase = env().WEB_PUBLIC_URL.replace(/\/+$/, '')
    return {
      challengeId,
      pairCode,
      secret,
      qrPayload: `${webBase}/?qr_login=${challengeId}`,
      expiresAt,
    }
  }

  async inspect(codeOrId: string) {
    const challenge = await this.load(codeOrId)
    if (!challenge || challenge.status !== 'pending') {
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
      ip: challenge.ip,
      expiresAt: challenge.expiresAt,
    }
  }

  async approve(
    codeOrId: string,
    approverUserId: string,
    context: { ip?: string; userAgent?: string },
  ) {
    const challenge = await this.load(codeOrId)
    if (!challenge || challenge.status !== 'pending') {
      throw new AppError(
        'QR_INVALID',
        'Kode QR tidak ditemukan atau sudah kedaluwarsa.',
        HttpStatus.NOT_FOUND,
      )
    }

    const authResult = await this.auth.openSessionForQr(approverUserId, challenge.deviceLabel, context)
    challenge.status = 'approved'
    challenge.auth = authResult
    await this.save(challenge)
    this.logger.log(`QR login challenge approved for user ${approverUserId}`)
    return { ok: true, challengeId: challenge.challengeId }
  }

  async reject(codeOrId: string) {
    const challenge = await this.load(codeOrId)
    if (!challenge) return { ok: true }
    challenge.status = 'rejected'
    delete challenge.auth
    await this.save(challenge)
    return { ok: true }
  }

  async status(challengeId: string, secret: string) {
    if (!challengeId || !secret) {
      throw new AppError('QR_INVALID', 'Parameter QR tidak lengkap.', HttpStatus.BAD_REQUEST)
    }
    const challenge = await this.load(challengeId)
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
