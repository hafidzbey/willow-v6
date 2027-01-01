import { Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { randomUUID } from 'node:crypto'
import { env } from '@willow/config'
import type { AuthTokens } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { addDuration } from '../common/duration'
import { generateOpaqueToken, sha256 } from '../common/crypto'
import { Errors } from '../common/errors'

export interface AccessTokenClaims {
  /** User id. */
  sub: string
  /** Session id — lets a single device be revoked without invalidating every token. */
  sid: string
}

/**
 * Access and refresh token lifecycle (ARCHITECTURE.md §4).
 *
 * Access tokens are stateless JWTs so the hot path costs no database read. Refresh tokens are
 * opaque, stored only as a hash, and rotate on every use.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** Issues a fresh pair and persists the refresh half against the session. */
  async issue(userId: string, sessionId: string): Promise<AuthTokens> {
    const config = env()
    const now = new Date()

    const accessTokenExpiresAt = addDuration(now, config.JWT_ACCESS_TTL)
    const refreshTokenExpiresAt = addDuration(now, config.JWT_REFRESH_TTL)

    const claims: AccessTokenClaims = { sub: userId, sid: sessionId }
    const accessToken = await this.jwt.signAsync(claims, {
      expiresIn: config.JWT_ACCESS_TTL,
    })

    const refreshToken = generateOpaqueToken()

    await this.prisma.session.update({
      where: { id: sessionId },
      data: {
        refreshTokenHash: sha256(refreshToken),
        expiresAt: refreshTokenExpiresAt,
        lastActiveAt: now,
      },
    })

    return {
      accessToken,
      refreshToken,
      accessTokenExpiresAt: accessTokenExpiresAt.toISOString(),
      refreshTokenExpiresAt: refreshTokenExpiresAt.toISOString(),
    }
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      return await this.jwt.verifyAsync<AccessTokenClaims>(token)
    } catch {
      throw Errors.unauthenticated()
    }
  }

  /**
   * Rotates a refresh token.
   *
   * Reuse detection: a token that has already been rotated (`rotatedToId` is set) means the
   * old token was replayed — either by a buggy client or a stolen copy. We cannot tell which,
   * so the entire session chain is revoked and the user signs in again. Losing a session is
   * recoverable; a silently shared session is not.
   *
   * Claiming the old token is a compare-and-set, so exactly one caller can rotate it. Reuse
   * detection is only worth having if the chain it revokes is the whole story, and a
   * read-then-write left successors outside it.
   */
  async rotate(refreshToken: string): Promise<{ tokens: AuthTokens; userId: string }> {
    const hash = sha256(refreshToken)

    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      select: {
        id: true,
        userId: true,
        deviceId: true,
        expiresAt: true,
        revokedAt: true,
        rotatedToId: true,
      },
    })

    if (!session) throw Errors.invalidRefreshToken()

    if (session.rotatedToId !== null) {
      await this.revokeChain(session.id)
      throw Errors.invalidRefreshToken()
    }

    if (session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
      throw Errors.invalidRefreshToken()
    }

    // Creating the successor and claiming the old token have to be one step.
    //
    // They used to be two — read, create, update — and two requests holding the same token could
    // both read `rotatedToId === null` before either wrote. Both successors were then valid, but
    // the parent can only point at one, so the other left the chain: `revokeChain` would never
    // reach it, and a stolen token rotated alongside the real client survived the revocation that
    // reuse detection is supposed to trigger.
    //
    // The compare-and-set is the `rotatedToId: null` in the filter, and it comes first. The winner
    // is the request whose update matched a row; it names the successor's id before that row
    // exists, which is what makes a single write enough to claim the token *and* extend the chain.
    //
    // A loser performs no insert at all. Creating the successor first and abandoning it on a lost
    // race would be worse than the bug: the row would commit, and `revokeChain` would never reach
    // it either — the orphan this method exists to prevent, produced by its own fix.
    const successorId = randomUUID()

    const claimedSessionId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.session.updateMany({
        where: { id: session.id, rotatedToId: null, revokedAt: null },
        data: { rotatedToId: successorId, revokedAt: new Date() },
      })

      if (count === 0) return null

      await tx.session.create({
        data: {
          id: successorId,
          userId: session.userId,
          deviceId: session.deviceId,
          refreshTokenHash: sha256(generateOpaqueToken()),
          expiresAt: addDuration(new Date(), env().JWT_REFRESH_TTL),
        },
      })

      return successorId
    })

    // Losing the race is not the same as a replay. A replay presents a token that had already been
    // rotated when it was read, and that is handled above by revoking the chain — the right answer
    // when a copy may be in someone else's hands. Here both requests were legitimate and
    // simultaneous, so the loser is turned away without tearing down the session it shares with
    // the winner.
    if (claimedSessionId === null) throw Errors.invalidRefreshToken()

    const tokens = await this.issue(session.userId, claimedSessionId)
    return { tokens, userId: session.userId }
  }

  /** Revokes a session and every successor it rotated into. */
  async revokeChain(sessionId: string): Promise<void> {
    const seen = new Set<string>()
    let current: string | null = sessionId

    while (current !== null && !seen.has(current)) {
      seen.add(current)

      const session: { rotatedToId: string | null } | null =
        await this.prisma.session.findUnique({
          where: { id: current },
          select: { rotatedToId: true },
        })

      await this.prisma.session.update({
        where: { id: current },
        data: { revokedAt: new Date() },
      })

      current = session?.rotatedToId ?? null
    }
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: sha256(refreshToken) },
      select: { id: true },
    })

    if (session) await this.revokeChain(session.id)
  }
}
