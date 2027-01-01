import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'
import { TokenService } from './token.service'
import { PrismaService } from '../prisma/prisma.service'
import { Errors } from '../common/errors'

export interface AuthenticatedRequest extends Request {
  auth: { userId: string; sessionId: string; installationId: string }
}

/**
 * Bearer-token guard.
 *
 * The JWT signature is verified statelessly, but the session is then confirmed to still be
 * live. Without that second check a revoked device would keep working until its access token
 * expired — up to 15 minutes of access after a user pressed "log out this device", which
 * defeats the purpose of remote logout.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()

    const header = request.headers.authorization
    if (!header?.startsWith('Bearer ')) throw Errors.unauthenticated()

    const claims = await this.tokens.verifyAccessToken(header.slice('Bearer '.length))

    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid },
      select: {
        revokedAt: true,
        expiresAt: true,
        userId: true,
        device: { select: { installationId: true } },
      },
    })

    if (
      !session ||
      session.userId !== claims.sub ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw Errors.unauthenticated()
    }

    // The installation id, not the `Device` row id, and the difference matters: `Device` is unique
    // on `(userId, installationId)`, so its row id identifies an account *on* a device. A second
    // account signing in on the same phone gets a second row and would start with a fresh budget,
    // which is the exact bypass a device limit exists to stop. The client-supplied installation id
    // is the only value that spans accounts on one installation. It is rotatable — a re-install
    // picks a new one — which is why the account dimension stays in place beside it.
    request.auth = {
      userId: claims.sub,
      sessionId: claims.sid,
      installationId: session.device.installationId,
    }
    return true
  }
}
