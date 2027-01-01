import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { AuthzService } from '../src/authz/authz.service'
import { AppError } from '../src/common/errors'
import {
  MediaController,
  sanitizeDownloadFilename,
  uploadMediaSchema,
} from '../src/media/media.controller'
import { MediaStorageService } from '../src/media/media-storage.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, prisma, resetDatabase } from './fixtures'

// Valid minimal magic-byte payloads
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, // IHDR chunk header
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // 1x1
])
const VALID_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const VALID_PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8')
const VALID_WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x10, 0x00, 0x00, 0x00, // size
  0x57, 0x45, 0x42, 0x50, // WEBP
  0x56, 0x50, 0x38, 0x20, // VP8
])

describe('Media Upload & Authorized Download (F-MED-01)', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  let storageDir = ''
  let storage: MediaStorageService
  let controller: MediaController
  let app: INestApplication
  let baseUrl = ''

  let ownerId = ''
  let memberId = ''
  let outsiderId = ''
  let convId = ''
  let ownerAuth = { userId: '', sessionId: 's-1', installationId: 'install-s-1' }
  let memberAuth = { userId: '', sessionId: 's-2', installationId: 'install-s-2' }
  let outsiderAuth = { userId: '', sessionId: 's-3', installationId: 'install-s-3' }

  const authByToken = new Map<string, { userId: string; sessionId: string; installationId: string }>()

  beforeAll(async () => {
    await resetDatabase()
    storageDir = await mkdtemp(path.join(os.tmpdir(), 'willow-media-test-'))
    storage = new MediaStorageService(storageDir)
    controller = new MediaController(db, authz, storage)

    const tenant = await createTenant('MediaTenant')
    ownerId = tenant.ownerId
    memberId = tenant.memberId
    outsiderId = tenant.outsiderId
    convId = tenant.conversationId
    ownerAuth = { userId: ownerId, sessionId: 's-1', installationId: 'install-s-1' }
    memberAuth = { userId: memberId, sessionId: 's-2', installationId: 'install-s-2' }
    outsiderAuth = { userId: outsiderId, sessionId: 's-3', installationId: 'install-s-3' }

    authByToken.set('owner', ownerAuth)
    authByToken.set('member', memberAuth)
    authByToken.set('outsider', outsiderAuth)

    const moduleRef = await Test.createTestingModule({
      controllers: [MediaController],
      providers: [
        { provide: PrismaService, useValue: db },
        { provide: AuthzService, useValue: authz },
        { provide: MediaStorageService, useValue: storage },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => {
            getRequest: () => { headers: Record<string, string | undefined>; auth?: unknown }
          }
        }) => {
          const req = context.switchToHttp().getRequest()
          const header = req.headers.authorization ?? ''
          const token = header.replace(/^Bearer\s+/i, '')
          const actor = authByToken.get(token)
          if (!actor) return false
          req.auth = actor
          return true
        },
      })
      .compile()

    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('v1')
    await app.listen(0)
    baseUrl = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await resetDatabase()
    if (storageDir) {
      await rm(storageDir, { recursive: true, force: true })
    }
  })

  it('enforces AuthGuard on MediaController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, MediaController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  it('validates uploadMediaSchema rejecting invalid inputs and stripping caller-supplied uploaderId', () => {
    expect(() => uploadMediaSchema.parse({})).toThrow()
    expect(() =>
      uploadMediaSchema.parse({
        filename: '',
        mimeType: 'image/png',
        sizeBytes: 100,
        sha256: 'a'.repeat(64),
      }),
    ).toThrow()
    expect(() =>
      uploadMediaSchema.parse({
        filename: 'a.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        sha256: 'a'.repeat(64),
        conversationId: 'not-a-uuid',
      }),
    ).toThrow()

    const parsed = uploadMediaSchema.parse({
      filename: 'foto.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      uploaderId: outsiderId,
      userId: outsiderId,
    })
    expect('uploaderId' in parsed).toBe(false)
    expect('userId' in parsed).toBe(false)
  })

  it('validates uploadMediaSchema accepting valid metadata, OOXML, and base64Data payloads', () => {
    const valid = {
      filename: 'foto.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    }
    const parsed = uploadMediaSchema.parse(valid)
    expect(parsed.filename).toBe('foto.jpg')
    expect(parsed.sizeBytes).toBe(2048)

    const ooxml = uploadMediaSchema.parse({
      filename: 'rencana.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      base64Data: Buffer.from('PK\x03\x04dummy-docx').toString('base64'),
    })
    expect(ooxml.mimeType).toContain('openxmlformats-officedocument')
  })

  it('rejects dangerous MIME types with 400 in both schema and controller', async () => {
    const dangerousMimes = [
      'text/html',
      'application/javascript',
      'image/svg+xml',
      'application/x-msdownload',
      'application/x-sh',
    ]

    for (const mimeType of dangerousMimes) {
      expect(() =>
        uploadMediaSchema.parse({
          filename: 'payload.bin',
          mimeType,
          sizeBytes: 64,
          sha256: 'a'.repeat(64),
        }),
      ).toThrow()

      let thrown: unknown
      try {
        await controller.upload(ownerAuth, {
          filename: 'payload.bin',
          mimeType,
          sizeBytes: 64,
          sha256: 'a'.repeat(64),
        })
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(AppError)
      expect((thrown as AppError).getStatus()).toBe(400)
    }

    const res = await fetch(`${baseUrl}/v1/media/upload`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer owner',
      },
      body: JSON.stringify({
        filename: 'xss.html',
        mimeType: 'text/html',
        base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      }),
    })
    expect(res.status).toBe(400)
  })

  it('rejects magic-byte mismatches and corrupt base64 payloads with 400', async () => {
    const mismatchedCases = [
      {
        filename: 'fake.png',
        mimeType: 'image/png',
        base64Data: Buffer.from('<html>not a png</html>').toString('base64'),
      },
      {
        filename: 'fake.jpg',
        mimeType: 'image/jpeg',
        base64Data: VALID_PDF_BYTES.toString('base64'),
      },
      {
        filename: 'fake.pdf',
        mimeType: 'application/pdf',
        base64Data: VALID_PNG_BYTES.toString('base64'),
      },
      {
        filename: 'fake.webp',
        mimeType: 'image/webp',
        base64Data: Buffer.from('RIFF0000XXXXnotwebp').toString('base64'),
      },
      {
        filename: 'fake.gif',
        mimeType: 'image/gif',
        base64Data: VALID_JPEG_BYTES.toString('base64'),
      },
      {
        filename: 'corrupt.png',
        mimeType: 'image/png',
        base64Data: '!!!not-valid-base64!!!',
      },
    ]

    for (const payload of mismatchedCases) {
      let thrown: unknown
      try {
        await controller.upload(ownerAuth, payload)
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(AppError)
      expect((thrown as AppError).getStatus()).toBe(400)
    }
  })

  it('prevents path traversal in MediaStorageService', () => {
    const badKeys = [
      '../etc/passwd',
      'media/../../secret',
      '/etc/passwd',
      'media\\windows\\path',
      'media/file\0.png',
      'media/./file',
      '',
    ]
    for (const key of badKeys) {
      expect(() => storage.resolveSafePath(key)).toThrow(AppError)
    }
  })

  it('sanitizes download filenames against CRLF and quote header injection', () => {
    expect(sanitizeDownloadFilename('evil"\r\nX-Injected: 1.png')).toBe('evil_X-Injected_ 1.png')
    expect(sanitizeDownloadFilename('../../secret.pdf')).toBe('_.._secret.pdf')
    expect(sanitizeDownloadFilename('...')).toBe('download')
  })

  it('creates File record strictly bound to auth.userId with opaque UUID bucketKey', async () => {
    const input = {
      filename: 'laporan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 4096,
      sha256: 'a'.repeat(64),
    }

    const result = await controller.upload(ownerAuth, input)
    expect(result.id).toBeDefined()
    expect(result.filename).toBe('laporan.pdf')
    expect(result.mimeType).toBe('application/pdf')
    expect(result.sizeBytes).toBe(4096)
    expect(result.url).toBe(`/v1/media/files/${result.id}`)

    const stored = await prisma.file.findUnique({ where: { id: result.id } })
    expect(stored?.uploaderId).toBe(ownerId)
    expect(stored?.bucketKey).toContain(`media/${ownerId}/`)
    expect(stored?.bucketKey).not.toContain('laporan.pdf')
  })

  it('persists real bytes on upload and completes authorized byte-for-byte HTTP download round-trip', async () => {
    const expectedSha = createHash('sha256').update(VALID_PNG_BYTES).digest('hex')

    const uploadRes = await fetch(`${baseUrl}/v1/media/upload`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer owner',
      },
      body: JSON.stringify({
        filename: 'avatar "test"\r\n.png',
        mimeType: 'image/png',
        base64Data: VALID_PNG_BYTES.toString('base64'),
      }),
    })
    expect(uploadRes.status).toBe(201)
    const uploaded = (await uploadRes.json()) as {
      id: string
      url: string
      sizeBytes: number
      sha256: string
      mimeType: string
    }
    expect(uploaded.sizeBytes).toBe(VALID_PNG_BYTES.byteLength)
    expect(uploaded.sha256).toBe(expectedSha)
    expect(uploaded.mimeType).toBe('image/png')
    expect(uploaded.url).toBe(`/v1/media/files/${uploaded.id}`)

    // Owner downloads real bytes with security headers
    const downloadRes = await fetch(`${baseUrl}${uploaded.url}`, {
      headers: { authorization: 'Bearer owner' },
    })
    expect(downloadRes.status).toBe(200)
    expect(downloadRes.headers.get('content-type')).toContain('image/png')
    expect(downloadRes.headers.get('x-content-type-options')).toBe('nosniff')
    const disposition = downloadRes.headers.get('content-disposition') ?? ''
    expect(disposition).toMatch(/^attachment; filename="/)
    expect(disposition).not.toContain('\r')
    expect(disposition).not.toContain('\n')

    const downloadedBytes = Buffer.from(await downloadRes.arrayBuffer())
    expect(downloadedBytes.equals(VALID_PNG_BYTES)).toBe(true)

    // Stranger (outsider) gets 404 — no existence leak!
    const strangerRes = await fetch(`${baseUrl}${uploaded.url}`, {
      headers: { authorization: 'Bearer outsider' },
    })
    expect(strangerRes.status).toBe(404)

    // Another tenant member (not the uploader of this personal file) also gets 404
    const memberRes = await fetch(`${baseUrl}${uploaded.url}`, {
      headers: { authorization: 'Bearer member' },
    })
    expect(memberRes.status).toBe(404)
  })

  it('allows conversation members to download conversation-scoped media and denies non-members with 404', async () => {
    const expectedSha = createHash('sha256').update(VALID_WEBP_BYTES).digest('hex')

    const uploadRes = await fetch(`${baseUrl}/v1/media/upload`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer owner',
      },
      body: JSON.stringify({
        filename: 'sticker.webp',
        mimeType: 'image/webp',
        base64Data: VALID_WEBP_BYTES.toString('base64'),
        conversationId: convId,
      }),
    })
    expect(uploadRes.status).toBe(201)
    const uploaded = (await uploadRes.json()) as { id: string; url: string; sha256: string }
    expect(uploaded.sha256).toBe(expectedSha)

    // Conversation member can download -> 200
    const memberDownload = await fetch(`${baseUrl}${uploaded.url}`, {
      headers: { authorization: 'Bearer member' },
    })
    expect(memberDownload.status).toBe(200)
    expect(memberDownload.headers.get('content-type')).toContain('image/webp')
    expect(memberDownload.headers.get('x-content-type-options')).toBe('nosniff')
    const downloadedBytes = Buffer.from(await memberDownload.arrayBuffer())
    expect(downloadedBytes.equals(VALID_WEBP_BYTES)).toBe(true)

    // Non-member receives 404 -> no existence leak
    const outsiderDownload = await fetch(`${baseUrl}${uploaded.url}`, {
      headers: { authorization: 'Bearer outsider' },
    })
    expect(outsiderDownload.status).toBe(404)

    // Malformed UUID path parameter receives 400 from UuidPathPipe
    const badIdRes = await fetch(`${baseUrl}/v1/media/files/not-a-uuid`, {
      headers: { authorization: 'Bearer owner' },
    })
    expect(badIdRes.status).toBe(400)

    // Non-existent UUID receives 404
    const missingRes = await fetch(`${baseUrl}/v1/media/files/${randomUUID()}`, {
      headers: { authorization: 'Bearer owner' },
    })
    expect(missingRes.status).toBe(404)
  })

  it('returns 404 when File metadata exists in DB but bytes are missing from storage', async () => {
    const metaOnly = await controller.upload(ownerAuth, {
      filename: 'no-bytes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 128,
      sha256: 'f'.repeat(64),
    })

    const downloadRes = await fetch(`${baseUrl}/v1/media/files/${metaOnly.id}`, {
      headers: { authorization: 'Bearer owner' },
    })
    expect(downloadRes.status).toBe(404)
  })

  it('allows upload scoped to a conversation when caller is a member', async () => {
    const result = await controller.upload(memberAuth, {
      filename: 'attachment.png',
      mimeType: 'image/png',
      base64Data: VALID_PNG_BYTES.toString('base64'),
      conversationId: convId,
    })

    expect(result.id).toBeDefined()
    const stored = await prisma.file.findUnique({ where: { id: result.id } })
    expect(stored?.uploaderId).toBe(memberId)
    expect(stored?.status).toBe('READY')
  })

  it('refuses upload with 404 when caller is not a member of the target conversation', async () => {
    const beforeCount = await prisma.file.count({ where: { uploaderId: outsiderId } })

    let thrown: unknown
    try {
      await controller.upload(outsiderAuth, {
        filename: 'unauthorized.png',
        mimeType: 'image/png',
        sizeBytes: 512,
        sha256: 'c'.repeat(64),
        conversationId: convId,
      })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(AppError)
    expect((thrown as AppError).getStatus()).toBe(404)
    expect((thrown as AppError).code).toBe('NOT_FOUND')
    expect(await prisma.file.count({ where: { uploaderId: outsiderId } })).toBe(beforeCount)
  })

  it('refuses upload with 404 for a non-existent conversationId', async () => {
    await expect(
      controller.upload(ownerAuth, {
        filename: 'ghost.png',
        mimeType: 'image/png',
        sizeBytes: 512,
        sha256: 'd'.repeat(64),
        conversationId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('refuses both upload and download with 404 after a member leaves the conversation', async () => {
    const uploaded = await controller.upload(memberAuth, {
      filename: 'before-leave.pdf',
      mimeType: 'application/pdf',
      base64Data: VALID_PDF_BYTES.toString('base64'),
      conversationId: convId,
    })

    await prisma.conversationMember.updateMany({
      where: { conversationId: convId, userId: memberId },
      data: { leftAt: new Date() },
    })

    await expect(
      controller.upload(memberAuth, {
        filename: 'post-removal.png',
        mimeType: 'image/png',
        sizeBytes: 256,
        sha256: 'e'.repeat(64),
        conversationId: convId,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    // Previously uploaded conversation file is no longer downloadable by the removed member
    const removedDownload = await fetch(`${baseUrl}/v1/media/files/${uploaded.id}`, {
      headers: { authorization: 'Bearer member' },
    })
    expect(removedDownload.status).toBe(404)

    // Remaining active conversation member (owner) can still download it
    const ownerDownload = await fetch(`${baseUrl}/v1/media/files/${uploaded.id}`, {
      headers: { authorization: 'Bearer owner' },
    })
    expect(ownerDownload.status).toBe(200)
  })
})
