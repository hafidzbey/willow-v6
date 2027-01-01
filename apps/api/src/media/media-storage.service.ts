import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common'
import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { AppError } from '../common/errors'

export const MEDIA_STORAGE_DIR = Symbol('MEDIA_STORAGE_DIR')

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SAFE_KEY_SEGMENT = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/
const CONV_BUCKET_KEY_PATTERN =
  /^media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/conv\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface StoredMediaObject {
  key: string
  sizeBytes: number
  sha256: string
  mimeType: string
}

/**
 * Storage boundary for media bytes (ADR-0008).
 *
 * Swapping local disk for S3/R2/MinIO requires only a new implementation of this interface;
 * controllers and authorization checks remain unchanged.
 */
export interface MediaObjectStore {
  putObject(key: string, data: Buffer, mimeType: string): Promise<StoredMediaObject>
  getObject(key: string): Promise<Buffer | null>
  deleteObject(key: string): Promise<void>
  exists(key: string): Promise<boolean>
}

/**
 * Builds an opaque, UUID-keyed object key (ADR-0008).
 *
 * Never derives storage keys from caller-supplied filenames or phone numbers.
 */
export function buildMediaObjectKey(uploaderId: string, conversationId?: string): string {
  if (!CANONICAL_UUID.test(uploaderId)) {
    throw new AppError('INVALID_MEDIA_KEY', 'Invalid uploader identifier for media storage.', HttpStatus.BAD_REQUEST)
  }
  const objectId = randomUUID()
  if (conversationId) {
    if (!CANONICAL_UUID.test(conversationId)) {
      throw new AppError(
        'INVALID_MEDIA_KEY',
        'Invalid conversation identifier for media storage.',
        HttpStatus.BAD_REQUEST,
      )
    }
    return `media/${uploaderId}/conv/${conversationId}/${objectId}`
  }
  return `media/${uploaderId}/${objectId}`
}

/**
 * Extracts the owning conversation UUID from a conversation-scoped opaque media key, if present.
 */
export function extractConversationIdFromBucketKey(bucketKey: string): string | null {
  const match = CONV_BUCKET_KEY_PATTERN.exec(bucketKey)
  return match?.[1] ?? null
}

/**
 * Local-filesystem implementation of `MediaObjectStore` for development, CI, and single-node
 * deployments, with strict path-traversal protection and atomic writes.
 */
@Injectable()
export class MediaStorageService implements MediaObjectStore {
  constructor(
    @Optional()
    @Inject(MEDIA_STORAGE_DIR)
    private readonly customRoot?: string,
  ) {}

  getStorageRoot(): string {
    const configured = this.customRoot ?? process.env.MEDIA_STORAGE_DIR?.trim()
    return path.resolve(
      configured && configured.length > 0 ? configured : path.join(os.tmpdir(), 'willow-media-store'),
    )
  }

  /**
   * Resolves a logical object key to an absolute path inside the storage root.
   * Refuses path traversal, null bytes, backslashes, absolute paths, and malformed segments.
   */
  resolveSafePath(key: string): string {
    if (
      !key ||
      key.length > 512 ||
      key.includes('\0') ||
      key.includes('\\') ||
      key.startsWith('/') ||
      key.endsWith('/')
    ) {
      throw new AppError('INVALID_MEDIA_KEY', 'Invalid media storage key.', HttpStatus.BAD_REQUEST)
    }

    const segments = key.split('/')
    if (segments.length === 0) {
      throw new AppError('INVALID_MEDIA_KEY', 'Invalid media storage key.', HttpStatus.BAD_REQUEST)
    }

    for (const segment of segments) {
      if (
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('..') ||
        !SAFE_KEY_SEGMENT.test(segment)
      ) {
        throw new AppError('INVALID_MEDIA_KEY', 'Invalid media storage key.', HttpStatus.BAD_REQUEST)
      }
    }

    const root = this.getStorageRoot()
    const resolved = path.resolve(root, ...segments)
    if (!resolved.startsWith(`${root}${path.sep}`)) {
      throw new AppError('INVALID_MEDIA_KEY', 'Media key escapes storage root.', HttpStatus.BAD_REQUEST)
    }

    return resolved
  }

  async putObject(key: string, data: Buffer, mimeType: string): Promise<StoredMediaObject> {
    const filePath = this.resolveSafePath(key)
    await mkdir(path.dirname(filePath), { recursive: true })

    const tmpPath = `${filePath}.${randomUUID()}.tmp`
    try {
      await writeFile(tmpPath, data, { mode: 0o600 })
      await rename(tmpPath, filePath)
    } catch (error) {
      await rm(tmpPath, { force: true }).catch(() => undefined)
      throw error
    }

    const sha256 = createHash('sha256').update(data).digest('hex')
    return {
      key,
      sizeBytes: data.byteLength,
      sha256,
      mimeType,
    }
  }

  async getObject(key: string): Promise<Buffer | null> {
    const filePath = this.resolveSafePath(key)
    try {
      return await readFile(filePath)
    } catch (error) {
      if (isEnoent(error)) {
        return null
      }
      throw error
    }
  }

  async deleteObject(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key)
    await rm(filePath, { force: true })
  }

  async exists(key: string): Promise<boolean> {
    const filePath = this.resolveSafePath(key)
    try {
      await access(filePath)
      return true
    } catch {
      return false
    }
  }
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  )
}
