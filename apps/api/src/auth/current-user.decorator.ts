import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { AuthenticatedRequest } from './auth.guard'

export interface AuthContext {
  userId: string
  sessionId: string
  /** The client's installation id, which is what identifies one device across accounts. */
  installationId: string
}

/** Reads the identity the guard established. Never reads identity from the request body. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    return request.auth
  },
)
