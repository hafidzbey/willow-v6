import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { NotificationCategory } from './notifications.controller'

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER')

export type PushPrivacyMode = 'PRIVATE_ROOM' | 'AI_WORKSPACE'
export type PushDevicePlatform = 'ios' | 'android' | 'web'

export interface PushDispatchInput {
  targetUserId: string
  type: NotificationCategory
  /** Defaults to PRIVATE_ROOM (fail-closed) when omitted. */
  privacyMode?: PushPrivacyMode
  /** Forces strict content redaction even inside an AI_WORKSPACE room. */
  sensitive?: boolean
  conversationId?: string
  seq?: number
  entityType?: string
  entityId?: string
  /** Optional raw title — never emitted to third-party push relays in PRIVATE_ROOM or sensitive notifications. */
  title?: string
  /** Optional raw body — never emitted to third-party push relays in PRIVATE_ROOM or sensitive notifications. */
  body?: string
  /** Never emitted in push payloads for PRIVATE_ROOM or sensitive notifications. */
  senderDisplayName?: string
  /** Never emitted in ANY push payload. */
  senderPhone?: string
}

/**
 * Privacy-safe push notification payload conforming to ADR-0009.
 *
 * `data` carries only opaque routing metadata (the doorbell).
 * `notification` carries generic privacy-safe copy for private/sensitive events.
 */
export interface PrivacySafePushPayload {
  data: Record<string, string>
  notification: {
    title: string
    body: string
  }
  contentRedacted: boolean
}

export interface PushTargetDevice {
  deviceId: string
  platform: PushDevicePlatform
  pushToken: string
}

export interface FcmV1MessagePayload {
  message: {
    token: string
    notification: {
      title: string
      body: string
    }
    data: Record<string, string>
    android: {
      priority: 'HIGH' | 'NORMAL'
      notification: {
        visibility: 'PRIVATE'
      }
    }
    apns: {
      headers: {
        'apns-priority': string
      }
      payload: {
        aps: {
          'mutable-content': number
          'content-available': number
        }
      }
    }
  }
}

export interface PushDeliveryResult {
  deviceId: string
  platform: PushDevicePlatform
  provider: string
  delivered: boolean
  payload: PrivacySafePushPayload | FcmV1MessagePayload
}

export interface PushDispatchSummary {
  targetUserId: string
  provider: string
  payload: PrivacySafePushPayload
  attemptedCount: number
  deliveredCount: number
  results: PushDeliveryResult[]
}

export interface PushProvider {
  readonly name: string
  send(device: PushTargetDevice, payload: PrivacySafePushPayload): Promise<PushDeliveryResult>
}

export type FcmV1Transport = (endpointUrl: string, body: FcmV1MessagePayload) => Promise<boolean>

const GENERIC_PUSH_COPY: Record<NotificationCategory, string> = {
  message: 'Pesan baru di Willow',
  mention: 'Sebutan baru di Willow',
  task: 'Pembaruan tugas di Willow',
  reminder: 'Pengingat di Willow',
  approval: 'Permintaan persetujuan di Willow',
  security: 'Peringatan keamanan di Willow',
  org: 'Pembaruan organisasi di Willow',
  call: 'Panggilan masuk di Willow',
  group_invite: 'Undangan grup baru di Willow',
}

const PHONE_NUMBER_PATTERN = /(?:\+?\d[\d\s\-()]{6,}\d)/g

function redactPhoneNumbers(text: string, senderPhone?: string): string {
  let sanitized = text
  if (senderPhone && senderPhone.trim().length > 0) {
    const trimmed = senderPhone.trim()
    sanitized = sanitized.split(trimmed).join('[redacted]')
    const digitsOnly = trimmed.replace(/\D/g, '')
    if (digitsOnly.length >= 7) {
      sanitized = sanitized.split(digitsOnly).join('[redacted]')
    }
  }
  return sanitized.replace(PHONE_NUMBER_PATTERN, '[redacted]')
}

function maskToken(token: string): string {
  if (token.length <= 8) return '***'
  return `${token.slice(0, 4)}...${token.slice(-4)}`
}

/**
 * Formats an ADR-0009 privacy-safe push payload.
 *
 * Fail-closed rules:
 * 1. `PRIVATE_ROOM`, omitted `privacyMode`, `sensitive: true`, `security`, and `message` events
 *    NEVER include raw message text, sender display name, or sender phone number.
 * 2. `data` contains only opaque routing identifiers (`type`, `conversationId`, `seq`, `entityType`, `entityId`).
 * 3. Even non-sensitive `AI_WORKSPACE` notifications strip phone numbers before formatting.
 */
export function buildPrivacySafePushPayload(input: PushDispatchInput): PrivacySafePushPayload {
  const genericBody = GENERIC_PUSH_COPY[input.type] ?? 'Pesan baru di Willow'
  const isPrivateOrSensitive =
    input.privacyMode !== 'AI_WORKSPACE' ||
    input.sensitive === true ||
    input.type === 'security' ||
    input.type === 'message'

  const data: Record<string, string> = {
    type: input.type,
  }
  if (input.conversationId) data.conversationId = input.conversationId
  if (input.seq !== undefined) data.seq = String(input.seq)
  if (input.entityType) data.entityType = input.entityType
  if (input.entityId) data.entityId = input.entityId

  if (isPrivateOrSensitive) {
    return {
      data,
      notification: {
        title: 'Willow',
        body: genericBody,
      },
      contentRedacted: true,
    }
  }

  const rawTitle = input.title?.trim()
  const rawBody = input.body?.trim()
  const safeTitle = rawTitle ? redactPhoneNumbers(rawTitle, input.senderPhone).slice(0, 120) : 'Willow'
  const safeBody = rawBody ? redactPhoneNumbers(rawBody, input.senderPhone).slice(0, 200) : genericBody

  return {
    data,
    notification: {
      title: safeTitle,
      body: safeBody,
    },
    contentRedacted: false,
  }
}

/**
 * Development/test push provider that logs opaque push metadata without making external calls.
 */
export class ConsolePushProvider implements PushProvider {
  readonly name = 'console'
  private readonly logger = new Logger(ConsolePushProvider.name)

  async send(device: PushTargetDevice, payload: PrivacySafePushPayload): Promise<PushDeliveryResult> {
    this.logger.log(
      `[push:console] device=${device.deviceId} platform=${device.platform} token=${maskToken(device.pushToken)} type=${payload.data.type ?? 'unknown'} redacted=${String(payload.contentRedacted)}`,
    )
    return {
      deviceId: device.deviceId,
      platform: device.platform,
      provider: this.name,
      delivered: true,
      payload,
    }
  }
}

/**
 * FCM HTTP v1 push provider (ADR-0009).
 *
 * Builds spec-compliant HTTP v1 payloads with lock-screen privacy (`visibility: PRIVATE`) and
 * content-free doorbell metadata. Requires an injected transport (or future OAuth2 token wiring
 * after Founder Gate approval for Google/Apple developer accounts) to perform live network sends.
 */
export class FcmV1PushProvider implements PushProvider {
  readonly name = 'fcm-v1'
  private readonly logger = new Logger(FcmV1PushProvider.name)

  constructor(
    private readonly projectId: string,
    private readonly transport?: FcmV1Transport,
  ) {}

  getEndpointUrl(): string {
    return `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/messages:send`
  }

  buildFcmV1Message(device: PushTargetDevice, payload: PrivacySafePushPayload): FcmV1MessagePayload {
    return {
      message: {
        token: device.pushToken,
        notification: {
          title: payload.notification.title,
          body: payload.notification.body,
        },
        data: { ...payload.data },
        android: {
          priority: 'HIGH',
          notification: {
            visibility: 'PRIVATE',
          },
        },
        apns: {
          headers: {
            'apns-priority': '10',
          },
          payload: {
            aps: {
              'mutable-content': 1,
              'content-available': 1,
            },
          },
        },
      },
    }
  }

  async send(device: PushTargetDevice, payload: PrivacySafePushPayload): Promise<PushDeliveryResult> {
    const fcmMessage = this.buildFcmV1Message(device, payload)
    const endpoint = this.getEndpointUrl()

    if (this.transport) {
      const delivered = await this.transport(endpoint, fcmMessage)
      return {
        deviceId: device.deviceId,
        platform: device.platform,
        provider: this.name,
        delivered,
        payload: fcmMessage,
      }
    }

    this.logger.log(
      `[push:fcm-v1:dry-run] endpoint=${endpoint} device=${device.deviceId} platform=${device.platform} token=${maskToken(device.pushToken)} type=${payload.data.type ?? 'unknown'}`,
    )
    return {
      deviceId: device.deviceId,
      platform: device.platform,
      provider: this.name,
      delivered: false,
      payload: fcmMessage,
    }
  }
}

export function createDefaultPushProvider(
  envSource: Record<string, string | undefined> = process.env,
): PushProvider {
  const projectId = envSource.FCM_PROJECT_ID?.trim()
  if (projectId) {
    return new FcmV1PushProvider(projectId)
  }
  return new ConsolePushProvider()
}

@Injectable()
export class PushNotificationService {
  private readonly provider: PushProvider

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(PUSH_PROVIDER)
    provider?: PushProvider,
  ) {
    this.provider = provider ?? createDefaultPushProvider()
  }

  getProvider(): PushProvider {
    return this.provider
  }

  /**
   * Looks up only active, non-revoked devices belonging to `targetUserId` in SQL.
   *
   * A device is active when it holds a non-null push token AND at least one non-revoked,
   * non-expired session for the same user (remote logout revokes sessions on that device).
   */
  async findActiveDevices(targetUserId: string): Promise<PushTargetDevice[]> {
    const now = new Date()
    const rows = await this.prisma.device.findMany({
      where: {
        userId: targetUserId,
        pushToken: { not: null },
        sessions: {
          some: {
            userId: targetUserId,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        },
      },
      select: {
        id: true,
        platform: true,
        pushToken: true,
      },
    })

    const active: PushTargetDevice[] = []
    for (const row of rows) {
      const token = row.pushToken?.trim()
      if (!token) continue
      active.push({
        deviceId: row.id,
        platform: row.platform as PushDevicePlatform,
        pushToken: token,
      })
    }
    return active
  }

  async sendToUser(input: PushDispatchInput): Promise<PushDispatchSummary> {
    const payload = buildPrivacySafePushPayload(input)
    const devices = await this.findActiveDevices(input.targetUserId)

    const results: PushDeliveryResult[] = []
    for (const device of devices) {
      const result = await this.provider.send(device, payload)
      results.push(result)
    }

    return {
      targetUserId: input.targetUserId,
      provider: this.provider.name,
      payload,
      attemptedCount: devices.length,
      deliveredCount: results.filter((r) => r.delivered).length,
      results,
    }
  }
}
