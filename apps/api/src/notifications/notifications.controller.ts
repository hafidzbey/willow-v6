import {
  Controller,
  Get,
  Inject,
  Post,
  UseGuards,
  HttpCode,
  Param,
  Body,
} from '@nestjs/common'
import { z } from 'zod'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { Errors } from '../common/errors'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { PrismaService } from '../prisma/prisma.service'

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const NOTIFICATION_CATEGORIES = [
  'mention',
  'task',
  'reminder',
  'approval',
  'security',
  'org',
  'message',
  'call',
  'group_invite',
] as const

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]

/**
 * Maps stored Prisma `NotificationType` + optional `entityType` into canonical
 * Flutter-compatible notification categories without breaking existing API contracts.
 */
export function mapNotificationCategory(
  type: string,
  entityType?: string | null,
): NotificationCategory {
  const normalizedEntity = entityType?.trim().toLowerCase() ?? ''
  switch (normalizedEntity) {
    case 'approval':
    case 'workos_approval':
      return 'approval'
    case 'security':
    case 'session':
    case 'device':
    case 'auth_security':
      return 'security'
    case 'org':
    case 'organization':
    case 'workspace':
      return 'org'
    default:
      break
  }

  switch (type.trim().toUpperCase()) {
    case 'MENTION':
      return 'mention'
    case 'TASK_ASSIGNED':
    case 'TASK':
      return 'task'
    case 'REMINDER':
      return 'reminder'
    case 'APPROVAL':
      return 'approval'
    case 'SECURITY':
      return 'security'
    case 'ORG':
    case 'ORGANIZATION':
      return 'org'
    case 'MESSAGE':
      return 'message'
    case 'CALL':
      return 'call'
    case 'GROUP_INVITE':
      return 'group_invite'
    default:
      return 'reminder'
  }
}

function buildNotificationHref(entityType?: string | null, entityId?: string | null): string | undefined {
  if (!entityType || !entityId) return undefined
  switch (entityType.trim().toLowerCase()) {
    case 'conversation':
      return `/chats/${entityId}`
    case 'task':
      return `/tasks/${entityId}`
    case 'approval':
    case 'workos_approval':
      return `/approvals/${entityId}`
    case 'group':
      return `/groups/${entityId}`
    case 'org':
    case 'organization':
      return `/organizations/${entityId}`
    default:
      return undefined
  }
}

export const registerDeviceTokenSchema = z.object({
  token: z.string().min(10).max(512),
  platform: z.enum(['ANDROID', 'IOS', 'WEB']),
})

export type RegisterDeviceTokenInput = z.infer<typeof registerDeviceTokenSchema>

export interface NotificationItemResponse {
  id: string
  kind: NotificationCategory
  category: NotificationCategory
  type: string
  title: string
  body: string
  at: string
  read: boolean
  href?: string
  entityType?: string
  entityId?: string
}

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() auth: AuthContext): Promise<NotificationItemResponse[]> {
    if (!auth?.userId) throw Errors.unauthenticated()

    const notifs = await this.prisma.notification.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })

    return notifs.map((n) => {
      const category = mapNotificationCategory(n.type, n.entityType)
      const href = buildNotificationHref(n.entityType, n.entityId)
      return {
        id: n.id,
        kind: category,
        category,
        type: n.type,
        title: n.title,
        body: n.body,
        at: n.createdAt.toISOString(),
        read: n.readAt != null,
        ...(href ? { href } : {}),
        ...(n.entityType ? { entityType: n.entityType } : {}),
        ...(n.entityId ? { entityId: n.entityId } : {}),
      }
    })
  }

  @Post('mark-all-read')
  @HttpCode(200)
  async markAllRead(@CurrentUser() auth: AuthContext): Promise<{ updatedCount: number }> {
    if (!auth?.userId) throw Errors.unauthenticated()

    const updated = await this.prisma.notification.updateMany({
      where: { userId: auth.userId, readAt: null },
      data: { readAt: new Date() },
    })

    return { updatedCount: updated.count }
  }

  @Post(':id/read')
  @HttpCode(200)
  async markRead(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ): Promise<{ success: boolean }> {
    if (!auth?.userId) throw Errors.unauthenticated()
    if (!id || !CANONICAL_UUID.test(id)) {
      throw Errors.notFound('Notification')
    }

    const updated = await this.prisma.notification.updateMany({
      where: { id, userId: auth.userId },
      data: { readAt: new Date() },
    })

    if (updated.count === 0) {
      throw Errors.notFound('Notification')
    }

    return { success: true }
  }

  @Post('devices')
  @HttpCode(200)
  async registerDevice(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(registerDeviceTokenSchema)) input: RegisterDeviceTokenInput,
  ): Promise<{ registered: boolean }> {
    if (!auth?.userId) throw Errors.unauthenticated()

    if (auth.sessionId && CANONICAL_UUID.test(auth.sessionId)) {
      const session = await this.prisma.session.findFirst({
        where: { id: auth.sessionId, userId: auth.userId, revokedAt: null },
        select: { deviceId: true },
      })

      if (session) {
        await this.prisma.device.updateMany({
          where: { id: session.deviceId, userId: auth.userId },
          data: { pushToken: input.token },
        })
      }
    }

    return { registered: true }
  }
}
