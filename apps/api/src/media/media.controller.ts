import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { AuthzService } from '../authz/authz.service'
import { AppError, Errors } from '../common/errors'
import { UuidPathPipe } from '../common/uuid-path.pipe'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { PrismaService } from '../prisma/prisma.service'
import {
  MediaStorageService,
  buildMediaObjectKey,
  extractConversationIdFromBucketKey,
} from './media-storage.service'

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024 // 25 MB

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STRICT_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

const ALLOWED_EXACT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
  'audio/wav',
])

const ALLOWED_OOXML_PATTERN =
  /^application\/vnd\.openxmlformats-officedocument\.[a-z0-9][a-z0-9.-]*$/

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const GIF87A_MAGIC = Buffer.from('GIF87a', 'ascii')
const GIF89A_MAGIC = Buffer.from('GIF89a', 'ascii')
const PDF_MAGIC = Buffer.from('%PDF-', 'ascii')

export function normalizeMimeType(mimeType: string): string {
  return mimeType.trim().toLowerCase()
}

export function isAllowedMimeType(mimeType: string): boolean {
  const normalized = normalizeMimeType(mimeType)
  if (!normalized || normalized.includes(';')) return false
  if (ALLOWED_EXACT_MIME_TYPES.has(normalized)) return true
  return ALLOWED_OOXML_PATTERN.test(normalized)
}

export function verifyMagicBytes(mimeType: string, bytes: Buffer): boolean {
  const normalized = normalizeMimeType(mimeType)
  switch (normalized) {
    case 'image/jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    case 'image/png':
      return bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_MAGIC)
    case 'image/gif':
      return (
        bytes.length >= 6 &&
        (bytes.subarray(0, 6).equals(GIF87A_MAGIC) || bytes.subarray(0, 6).equals(GIF89A_MAGIC))
      )
    case 'image/webp':
      return (
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
        bytes.subarray(8, 12).toString('ascii') === 'WEBP'
      )
    case 'application/pdf':
      return bytes.length >= 5 && bytes.subarray(0, 5).equals(PDF_MAGIC)
    default:
      return true
  }
}

export function sanitizeDownloadFilename(filename: string): string {
  const stripped = filename
    .replace(/[\r\n\0]/g, '')
    .replace(/[/\\";]/g, '_')
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 180)
  return stripped.length > 0 ? stripped : 'download'
}

function decodeBase64Payload(raw: string): Buffer {
  const compact = raw.replace(/\s+/g, '')
  if (compact.length === 0 || compact.length % 4 !== 0 || !STRICT_BASE64.test(compact)) {
    throw new AppError('INVALID_PAYLOAD', 'Invalid base64 media payload.', HttpStatus.BAD_REQUEST)
  }

  // Fast pre-check before allocating a huge buffer (> ~34 MB base64 for 25 MB raw bytes).
  const estimatedBytes = Math.floor((compact.length * 3) / 4) - (compact.endsWith('==') ? 2 : compact.endsWith('=') ? 1 : 0)
  if (estimatedBytes > MAX_MEDIA_BYTES) {
    throw new AppError(
      'FILE_TOO_LARGE',
      `Media payload exceeds the ${MAX_MEDIA_BYTES / (1024 * 1024)} MB limit.`,
      HttpStatus.BAD_REQUEST,
    )
  }

  const decoded = Buffer.from(compact, 'base64')
  if (decoded.byteLength === 0) {
    throw new AppError('INVALID_PAYLOAD', 'Media payload cannot be empty.', HttpStatus.BAD_REQUEST)
  }
  if (decoded.byteLength > MAX_MEDIA_BYTES) {
    throw new AppError(
      'FILE_TOO_LARGE',
      `Media payload exceeds the ${MAX_MEDIA_BYTES / (1024 * 1024)} MB limit.`,
      HttpStatus.BAD_REQUEST,
    )
  }

  return decoded
}

export const uploadMediaSchema = z
  .object({
    filename: z.string().min(1).max(255),
    mimeType: z
      .string()
      .min(1)
      .max(128)
      .refine(isAllowedMimeType, { message: 'Unsupported or disallowed MIME type.' }),
    sizeBytes: z.number().int().positive().max(MAX_MEDIA_BYTES).optional(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i, 'Invalid SHA-256 hex digest.').optional(),
    base64Data: z.string().min(1).optional(),
    conversationId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.base64Data) {
      if (data.sizeBytes === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sizeBytes'],
          message: 'sizeBytes is required when base64Data is not provided.',
        })
      }
      if (data.sha256 === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sha256'],
          message: 'sha256 is required when base64Data is not provided.',
        })
      }
    }
  })

export type UploadMediaInput = z.infer<typeof uploadMediaSchema>

export interface UploadMediaResult {
  id: string
  url: string
  filename: string
  mimeType: string
  sizeBytes: number
  sha256: string
}

@Controller('media')
@UseGuards(AuthGuard)
export class MediaController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService = new MediaStorageService(),
  ) {}

  @Post('upload')
  @HttpCode(201)
  async upload(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(uploadMediaSchema)) input: UploadMediaInput,
  ): Promise<UploadMediaResult> {
    if (!auth?.userId) throw Errors.unauthenticated()

    const normalizedMime = normalizeMimeType(input.mimeType)
    if (!isAllowedMimeType(normalizedMime)) {
      throw new AppError(
        'INVALID_PAYLOAD',
        `Unsupported or disallowed media type: ${input.mimeType}`,
        HttpStatus.BAD_REQUEST,
      )
    }

    if (input.conversationId) {
      await this.authz.require(auth, 'conversation.post', {
        kind: 'conversation',
        conversationId: input.conversationId,
      })
    }

    const bucketKey = buildMediaObjectKey(auth.userId, input.conversationId)

    let sizeBytes: number
    let checksum: string
    let status: 'PENDING' | 'READY' = 'PENDING'
    let bytesPersisted = false

    if (input.base64Data !== undefined) {
      const decoded = decodeBase64Payload(input.base64Data)
      if (!verifyMagicBytes(normalizedMime, decoded)) {
        throw new AppError(
          'INVALID_PAYLOAD',
          `Uploaded bytes do not match declared MIME type ${normalizedMime}.`,
          HttpStatus.BAD_REQUEST,
        )
      }

      const stored = await this.storage.putObject(bucketKey, decoded, normalizedMime)
      sizeBytes = stored.sizeBytes
      checksum = stored.sha256
      status = 'READY'
      bytesPersisted = true
    } else {
      if (input.sizeBytes === undefined || input.sha256 === undefined) {
        throw new AppError(
          'INVALID_PAYLOAD',
          'sizeBytes and sha256 are required when base64Data is omitted.',
          HttpStatus.BAD_REQUEST,
        )
      }
      if (input.sizeBytes <= 0 || input.sizeBytes > MAX_MEDIA_BYTES) {
        throw new AppError(
          'FILE_TOO_LARGE',
          `Media size exceeds the ${MAX_MEDIA_BYTES / (1024 * 1024)} MB limit.`,
          HttpStatus.BAD_REQUEST,
        )
      }
      sizeBytes = input.sizeBytes
      checksum = input.sha256.toLowerCase()
    }

    try {
      const file = await this.prisma.file.create({
        data: {
          uploaderId: auth.userId,
          bucketKey,
          fileName: input.filename,
          mimeType: normalizedMime,
          sizeBytes: BigInt(sizeBytes),
          checksum,
          status,
        },
      })

      return {
        id: file.id,
        url: `/v1/media/files/${file.id}`,
        filename: file.fileName,
        mimeType: file.mimeType,
        sizeBytes: Number(file.sizeBytes),
        sha256: file.checksum,
      }
    } catch (error) {
      if (bytesPersisted) {
        await this.storage.deleteObject(bucketKey).catch(() => undefined)
      }
      throw error
    }
  }

  @Get('files/:id')
  async download(
    @CurrentUser() auth: AuthContext,
    @Param('id', new UuidPathPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    if (!auth?.userId) throw Errors.unauthenticated()
    if (!id || !CANONICAL_UUID.test(id)) {
      throw Errors.notFound('File')
    }

    const file = await this.prisma.file.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        uploaderId: true,
        bucketKey: true,
        fileName: true,
        mimeType: true,
        attachments: {
          select: {
            message: {
              select: {
                conversationId: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    })

    if (!file) {
      throw Errors.notFound('File')
    }

    const scopedConversationId = extractConversationIdFromBucketKey(file.bucketKey)
    if (scopedConversationId) {
      await this.authz.require(auth, 'conversation.read', {
        kind: 'conversation',
        conversationId: scopedConversationId,
      })
    } else if (file.uploaderId !== auth.userId) {
      const attachmentConversationIds = [
        ...new Set(
          file.attachments
            .filter((a) => a.message.deletedAt === null)
            .map((a) => a.message.conversationId),
        ),
      ]

      let authorized = false
      for (const conversationId of attachmentConversationIds) {
        const decision = await this.authz.check(auth, 'conversation.read', {
          kind: 'conversation',
          conversationId,
        })
        if (decision.allowed) {
          authorized = true
          break
        }
      }

      if (!authorized) {
        throw Errors.notFound('File')
      }
    }

    const bytes = await this.storage.getObject(file.bucketKey)
    if (!bytes) {
      throw Errors.notFound('File')
    }

    const safeName = sanitizeDownloadFilename(file.fileName)
    const disposition = `attachment; filename="${safeName}"`
    res.setHeader('Content-Type', file.mimeType)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Disposition', disposition)
    res.setHeader('Content-Length', String(bytes.byteLength))
    res.setHeader('Cache-Control', 'private, no-store')

    return new StreamableFile(bytes, {
      type: file.mimeType,
      disposition,
      length: bytes.byteLength,
    })
  }
}
