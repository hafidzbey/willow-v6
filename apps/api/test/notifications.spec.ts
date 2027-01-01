import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { AppError } from '../src/common/errors'
import {
  NOTIFICATION_CATEGORIES,
  NotificationsController,
  mapNotificationCategory,
  registerDeviceTokenSchema,
} from '../src/notifications/notifications.controller'
import {
  ConsolePushProvider,
  FcmV1PushProvider,
  PushNotificationService,
  buildPrivacySafePushPayload,
  createDefaultPushProvider,
  type FcmV1MessagePayload,
  type PrivacySafePushPayload,
  type PushProvider,
  type PushTargetDevice,
} from '../src/notifications/push.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, prisma, resetDatabase } from './fixtures'

describe('Notifications API & Push Foundation (F-NOT-01)', () => {
  const db = prisma as unknown as PrismaService
  const controller = new NotificationsController(db)
  let ownerId = ''
  let otherId = ''
  let ownerNotifId = ''
  let otherNotifId = ''
  let ownerAuth = { userId: '', sessionId: 's-1', installationId: 'install-s-1' }
  let otherAuth = { userId: '', sessionId: 's-2', installationId: 'install-s-2' }

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('NotifTenant')
    ownerId = tenant.ownerId
    otherId = tenant.outsiderId
    ownerAuth = { userId: ownerId, sessionId: 's-1', installationId: 'install-s-1' }
    otherAuth = { userId: otherId, sessionId: 's-2', installationId: 'install-s-2' }

    const ownerNotif = await db.notification.create({
      data: {
        userId: ownerId,
        type: 'MENTION',
        title: 'Sebutan Baru',
        body: 'Anda disebut di percakapan tim',
      },
    })
    ownerNotifId = ownerNotif.id

    const otherNotif = await db.notification.create({
      data: {
        userId: otherId,
        type: 'MENTION',
        title: 'Rahasia Pengguna Lain',
        body: 'Hanya untuk pengguna lain',
      },
    })
    otherNotifId = otherNotif.id
  })

  afterAll(async () => {
    await resetDatabase()
  })

  it('enforces AuthGuard on NotificationsController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, NotificationsController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  it('validates registerDeviceTokenSchema correctly and strips extra identity fields', () => {
    expect(() => registerDeviceTokenSchema.parse({})).toThrow()
    expect(() => registerDeviceTokenSchema.parse({ token: 'short', platform: 'ANDROID' })).toThrow()
    const parsed = registerDeviceTokenSchema.parse({
      token: 'fcm-valid-token-1234567890',
      platform: 'ANDROID',
      userId: ownerId,
      deviceId: randomUUID(),
    })
    expect('userId' in parsed).toBe(false)
    expect('deviceId' in parsed).toBe(false)
  })

  it('lists only notifications owned by the authenticated caller', async () => {
    const ownerList = await controller.list(ownerAuth)
    expect(ownerList).toHaveLength(1)
    expect(ownerList[0]?.id).toBe(ownerNotifId)
    expect(ownerList[0]?.title).toBe('Sebutan Baru')
    expect(ownerList[0]?.kind).toBe('mention')
    expect(ownerList[0]?.category).toBe('mention')
    expect(ownerList[0]?.read).toBe(false)

    const otherList = await controller.list(otherAuth)
    expect(otherList).toHaveLength(1)
    expect(otherList[0]?.title).toBe('Rahasia Pengguna Lain')
    expect(otherList.some((n) => n.id === ownerNotifId)).toBe(false)
  })

  it('refuses marking another user notification as read with 404 and leaves it unread', async () => {
    let thrown: unknown
    try {
      await controller.markRead(otherAuth, ownerNotifId)
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(AppError)
    expect((thrown as AppError).getStatus()).toBe(404)
    expect((thrown as AppError).code).toBe('NOT_FOUND')

    const row = await prisma.notification.findUnique({ where: { id: ownerNotifId } })
    expect(row?.readAt).toBeNull()
  })

  it('refuses marking a non-existent or malformed notification id with 404', async () => {
    await expect(controller.markRead(ownerAuth, randomUUID())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(controller.markRead(ownerAuth, 'not-a-uuid')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('marks caller own notification as read via NotificationsController.markRead', async () => {
    const res = await controller.markRead(ownerAuth, ownerNotifId)
    expect(res.success).toBe(true)

    const updated = await controller.list(ownerAuth)
    expect(updated.find((n) => n.id === ownerNotifId)?.read).toBe(true)
  })

  it('maps all NotificationKind values cleanly with Flutter-compatible category mapping', async () => {
    // Pure unit checks covering all 9 canonical categories
    expect(mapNotificationCategory('MENTION')).toBe('mention')
    expect(mapNotificationCategory('TASK_ASSIGNED')).toBe('task')
    expect(mapNotificationCategory('REMINDER')).toBe('reminder')
    expect(mapNotificationCategory('REMINDER', 'approval')).toBe('approval')
    expect(mapNotificationCategory('REMINDER', 'security')).toBe('security')
    expect(mapNotificationCategory('REMINDER', 'organization')).toBe('org')
    expect(mapNotificationCategory('MESSAGE')).toBe('message')
    expect(mapNotificationCategory('CALL')).toBe('call')
    expect(mapNotificationCategory('GROUP_INVITE')).toBe('group_invite')

    const convId = randomUUID()
    const taskId = randomUUID()
    const approvalId = randomUUID()
    const orgId = randomUUID()
    const groupId = randomUUID()

    await db.notification.createMany({
      data: [
        { userId: ownerId, type: 'TASK_ASSIGNED', title: 'Tugas', body: 'B', entityType: 'task', entityId: taskId },
        { userId: ownerId, type: 'REMINDER', title: 'Pengingat', body: 'B' },
        { userId: ownerId, type: 'REMINDER', title: 'Persetujuan', body: 'B', entityType: 'approval', entityId: approvalId },
        { userId: ownerId, type: 'REMINDER', title: 'Keamanan', body: 'B', entityType: 'security' },
        { userId: ownerId, type: 'REMINDER', title: 'Organisasi', body: 'B', entityType: 'organization', entityId: orgId },
        { userId: ownerId, type: 'MESSAGE', title: 'Pesan', body: 'B', entityType: 'conversation', entityId: convId },
        { userId: ownerId, type: 'CALL', title: 'Panggilan', body: 'B', entityType: 'conversation', entityId: convId },
        { userId: ownerId, type: 'GROUP_INVITE', title: 'Undangan', body: 'B', entityType: 'group', entityId: groupId },
      ],
    })

    const list = await controller.list(ownerAuth)
    const categoriesPresent = new Set(list.map((item) => item.category))

    for (const expectedCategory of NOTIFICATION_CATEGORIES) {
      expect(categoriesPresent.has(expectedCategory), `missing category ${expectedCategory}`).toBe(true)
    }

    for (const item of list) {
      expect(item.kind).toBe(item.category)
      expect(typeof item.id).toBe('string')
      expect(typeof item.title).toBe('string')
      expect(typeof item.body).toBe('string')
      expect(typeof item.at).toBe('string')
      expect(typeof item.read).toBe('boolean')
    }

    const messageItem = list.find((item) => item.category === 'message')
    expect(messageItem?.href).toBe(`/chats/${convId}`)
    const taskItem = list.find((item) => item.category === 'task')
    expect(taskItem?.href).toBe(`/tasks/${taskId}`)
    const approvalItem = list.find((item) => item.category === 'approval')
    expect(approvalItem?.href).toBe(`/approvals/${approvalId}`)
  })

  it('marks all unread notifications for caller as read without touching other users rows', async () => {
    const beforeOwnerUnread = await prisma.notification.count({
      where: { userId: ownerId, readAt: null },
    })
    expect(beforeOwnerUnread).toBeGreaterThan(0)

    const beforeOtherRow = await prisma.notification.findUnique({ where: { id: otherNotifId } })
    expect(beforeOtherRow?.readAt).toBeNull()

    const result = await controller.markAllRead(ownerAuth)
    expect(result).toEqual({ updatedCount: beforeOwnerUnread })

    // Owner has 0 unread remaining
    const afterOwnerUnread = await prisma.notification.count({
      where: { userId: ownerId, readAt: null },
    })
    expect(afterOwnerUnread).toBe(0)

    // Calling mark-all-read again is idempotent and returns 0
    const secondResult = await controller.markAllRead(ownerAuth)
    expect(secondResult).toEqual({ updatedCount: 0 })

    // Other user's unread row MUST remain untouched!
    const afterOtherRow = await prisma.notification.findUnique({ where: { id: otherNotifId } })
    expect(afterOtherRow?.readAt).toBeNull()
  })

  it('registers push token only for caller own active session device and never modifies another user device', async () => {
    const ownerDevice = await prisma.device.create({
      data: {
        userId: ownerId,
        installationId: randomUUID(),
        platform: 'android',
        pushToken: 'original-owner-token',
      },
    })
    const ownerSession = await prisma.session.create({
      data: {
        userId: ownerId,
        deviceId: ownerDevice.id,
        refreshTokenHash: 'f'.repeat(64),
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    })

    // Another user cannot overwrite owner's device pushToken even if sessionId matched
    await controller.registerDevice(
      { userId: otherId, sessionId: ownerSession.id, installationId: ownerDevice.installationId },
      { token: 'attacker-hijack-push-token-9999', platform: 'ANDROID' },
    )
    const afterAttack = await prisma.device.findUnique({ where: { id: ownerDevice.id } })
    expect(afterAttack?.pushToken).toBe('original-owner-token')

    // Owner updates their own active session device pushToken
    const res = await controller.registerDevice(
      { userId: ownerId, sessionId: ownerSession.id, installationId: ownerDevice.installationId },
      { token: 'fcm-token-sample-device-xyz1234567', platform: 'ANDROID' },
    )
    expect(res.registered).toBe(true)

    const afterOwner = await prisma.device.findUnique({ where: { id: ownerDevice.id } })
    expect(afterOwner?.pushToken).toBe('fcm-token-sample-device-xyz1234567')

    // Revoked session cannot update pushToken
    await prisma.session.update({
      where: { id: ownerSession.id },
      data: { revokedAt: new Date() },
    })
    await controller.registerDevice(
      { userId: ownerId, sessionId: ownerSession.id, installationId: ownerDevice.installationId },
      { token: 'revoked-session-token-9876543210', platform: 'ANDROID' },
    )
    const afterRevoked = await prisma.device.findUnique({ where: { id: ownerDevice.id } })
    expect(afterRevoked?.pushToken).toBe('fcm-token-sample-device-xyz1234567')
  })

  describe('PushNotificationService (ADR-0009)', () => {
    it('redacts raw message body, sender name, and phone number for PRIVATE_ROOM and sensitive notifications', () => {
      const convId = randomUUID()
      const secretBody = 'Transfer OTP 882910 ke rekening rahasia'
      const senderPhone = '+6281234567890'
      const senderName = 'Budi Rahasia'

      const privatePayload = buildPrivacySafePushPayload({
        targetUserId: ownerId,
        type: 'message',
        privacyMode: 'PRIVATE_ROOM',
        conversationId: convId,
        seq: 42,
        title: senderName,
        body: `${secretBody} (${senderPhone})`,
        senderDisplayName: senderName,
        senderPhone,
      })

      expect(privatePayload.contentRedacted).toBe(true)
      expect(privatePayload.notification.title).toBe('Willow')
      expect(privatePayload.notification.body).toBe('Pesan baru di Willow')
      expect(privatePayload.data).toEqual({
        type: 'message',
        conversationId: convId,
        seq: '42',
      })

      const serialized = JSON.stringify(privatePayload)
      expect(serialized).not.toContain(secretBody)
      expect(serialized).not.toContain(senderPhone)
      expect(serialized).not.toContain(senderName)

      // Omitted privacyMode fails closed to content-free
      const defaultPrivate = buildPrivacySafePushPayload({
        targetUserId: ownerId,
        type: 'mention',
        title: 'Secret Room',
        body: 'Top secret text',
        senderPhone,
      })
      expect(defaultPrivate.contentRedacted).toBe(true)
      expect(defaultPrivate.notification.body).toBe('Sebutan baru di Willow')
      expect(JSON.stringify(defaultPrivate)).not.toContain('Top secret text')

      // Sensitive or security notifications are always redacted even in AI_WORKSPACE
      const sensitiveWorkspace = buildPrivacySafePushPayload({
        targetUserId: ownerId,
        type: 'approval',
        privacyMode: 'AI_WORKSPACE',
        sensitive: true,
        title: 'Gaji Rahasia',
        body: 'Nominal Rp 999.000.000',
      })
      expect(sensitiveWorkspace.contentRedacted).toBe(true)
      expect(sensitiveWorkspace.notification.body).toBe('Permintaan persetujuan di Willow')
      expect(JSON.stringify(sensitiveWorkspace)).not.toContain('999.000.000')

      // Non-sensitive AI_WORKSPACE task still strips phone numbers
      const workspaceTask = buildPrivacySafePushPayload({
        targetUserId: ownerId,
        type: 'task',
        privacyMode: 'AI_WORKSPACE',
        title: 'Tugas Baru',
        body: 'Hubungi +62 812-3456-7890 untuk verifikasi',
        senderPhone: '+6281234567890',
      })
      expect(workspaceTask.contentRedacted).toBe(false)
      expect(workspaceTask.notification.title).toBe('Tugas Baru')
      expect(workspaceTask.notification.body).not.toContain('812-3456-7890')
      expect(workspaceTask.notification.body).toContain('[redacted]')
    })

    it('selects ConsolePushProvider by default and FcmV1PushProvider when FCM_PROJECT_ID is configured', async () => {
      expect(createDefaultPushProvider({})).toBeInstanceOf(ConsolePushProvider)
      const fcmProvider = createDefaultPushProvider({ FCM_PROJECT_ID: 'willow-staging-01' })
      expect(fcmProvider).toBeInstanceOf(FcmV1PushProvider)
      expect((fcmProvider as FcmV1PushProvider).getEndpointUrl()).toBe(
        'https://fcm.googleapis.com/v1/projects/willow-staging-01/messages:send',
      )

      const captured: Array<{ url: string; body: FcmV1MessagePayload }> = []
      const fcmWithTransport = new FcmV1PushProvider('willow-prod', async (url, body) => {
        captured.push({ url, body })
        return true
      })

      const payload = buildPrivacySafePushPayload({
        targetUserId: ownerId,
        type: 'message',
        privacyMode: 'PRIVATE_ROOM',
        conversationId: randomUUID(),
        seq: 7,
        body: 'Private message body that must never leak',
      })

      const delivery = await fcmWithTransport.send(
        { deviceId: randomUUID(), platform: 'android', pushToken: 'fcm-device-token-abc123' },
        payload,
      )
      expect(delivery.delivered).toBe(true)
      expect(captured).toHaveLength(1)
      const firstCaptured = captured[0]
      expect(firstCaptured?.url).toBe('https://fcm.googleapis.com/v1/projects/willow-prod/messages:send')
      expect(firstCaptured?.body.message.token).toBe('fcm-device-token-abc123')
      expect(firstCaptured?.body.message.notification.body).toBe('Pesan baru di Willow')
      expect(firstCaptured?.body.message.android.notification.visibility).toBe('PRIVATE')
      expect(firstCaptured?.body.message.apns.payload.aps['mutable-content']).toBe(1)
      expect(JSON.stringify(firstCaptured?.body)).not.toContain('Private message body')
    })

    it('pushes only to active, non-revoked devices belonging to targetUserId in SQL', async () => {
      const targetUserId = ownerId
      const future = new Date(Date.now() + 3600 * 1000)
      const past = new Date(Date.now() - 3600 * 1000)

      // 1. Active device with push token + live session -> MUST RECEIVE
      const activeDevice = await prisma.device.create({
        data: {
          userId: targetUserId,
          installationId: randomUUID(),
          platform: 'ios',
          pushToken: 'apns-active-token-1111111111',
        },
      })
      await prisma.session.create({
        data: {
          userId: targetUserId,
          deviceId: activeDevice.id,
          refreshTokenHash: createHashHex('active-1'),
          expiresAt: future,
          revokedAt: null,
        },
      })

      // 2. Revoked device (pushToken set, session revokedAt != null) -> MUST BE SKIPPED
      const revokedDevice = await prisma.device.create({
        data: {
          userId: targetUserId,
          installationId: randomUUID(),
          platform: 'android',
          pushToken: 'fcm-revoked-token-2222222222',
        },
      })
      await prisma.session.create({
        data: {
          userId: targetUserId,
          deviceId: revokedDevice.id,
          refreshTokenHash: createHashHex('revoked-2'),
          expiresAt: future,
          revokedAt: new Date(),
        },
      })

      // 3. Expired session device -> MUST BE SKIPPED
      const expiredDevice = await prisma.device.create({
        data: {
          userId: targetUserId,
          installationId: randomUUID(),
          platform: 'web',
          pushToken: 'web-expired-token-3333333333',
        },
      })
      await prisma.session.create({
        data: {
          userId: targetUserId,
          deviceId: expiredDevice.id,
          refreshTokenHash: createHashHex('expired-3'),
          expiresAt: past,
          revokedAt: null,
        },
      })

      // 4. Device with pushToken: null (notifications off per ADR-0009) -> MUST BE SKIPPED
      const noTokenDevice = await prisma.device.create({
        data: {
          userId: targetUserId,
          installationId: randomUUID(),
          platform: 'android',
          pushToken: null,
        },
      })
      await prisma.session.create({
        data: {
          userId: targetUserId,
          deviceId: noTokenDevice.id,
          refreshTokenHash: createHashHex('notoken-4'),
          expiresAt: future,
          revokedAt: null,
        },
      })

      // 5. Other user's active device -> MUST BE SKIPPED (cross-user SQL isolation)
      const otherActiveDevice = await prisma.device.create({
        data: {
          userId: otherId,
          installationId: randomUUID(),
          platform: 'android',
          pushToken: 'fcm-other-user-token-5555555',
        },
      })
      await prisma.session.create({
        data: {
          userId: otherId,
          deviceId: otherActiveDevice.id,
          refreshTokenHash: createHashHex('other-5'),
          expiresAt: future,
          revokedAt: null,
        },
      })

      const sent: Array<{ device: PushTargetDevice; payload: PrivacySafePushPayload }> = []
      const spyProvider: PushProvider = {
        name: 'spy',
        async send(device, payload) {
          sent.push({ device, payload })
          return {
            deviceId: device.deviceId,
            platform: device.platform,
            provider: 'spy',
            delivered: true,
            payload,
          }
        },
      }

      const pushService = new PushNotificationService(db, spyProvider)
      const summary = await pushService.sendToUser({
        targetUserId,
        type: 'message',
        privacyMode: 'PRIVATE_ROOM',
        conversationId: randomUUID(),
        seq: 19,
        body: 'Confidential personal chat text',
        senderPhone: '+6281111111111',
      })

      expect(summary.attemptedCount).toBe(1)
      expect(summary.deliveredCount).toBe(1)
      expect(sent).toHaveLength(1)
      expect(sent[0]?.device.deviceId).toBe(activeDevice.id)
      expect(sent[0]?.device.pushToken).toBe('apns-active-token-1111111111')
      expect(sent[0]?.payload.contentRedacted).toBe(true)
      expect(sent[0]?.payload.notification.body).toBe('Pesan baru di Willow')
      expect(JSON.stringify(sent[0]?.payload)).not.toContain('Confidential personal chat text')
      expect(JSON.stringify(sent[0]?.payload)).not.toContain('+6281111111111')
    })
  })
})

function createHashHex(seed: string): string {
  return Buffer.from(seed.padEnd(32, '0')).toString('hex').slice(0, 64)
}
