import { BadRequestException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common'

/**
 * The shape of a uuid Prisma will bind: eight, four, four, four, twelve hexadecimal digits.
 *
 * Deliberately looser than `z.string().uuid()`, which also insists on a version and a variant
 * nibble. Every id this API hands out is version 4, but a fixture or a seed may carry one that is
 * not, and refusing a row that exists would be worse than the crash this replaces.
 */
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Refuses a path parameter that is not a uuid, before anything queries the database with it (§W-03).
 *
 * Every path parameter the contract publishes is declared `type: string, format: uuid` — all of
 * them, without exception — so a value that is not one is a request that cannot name a resource.
 * Prisma answers such a value by throwing, and the throw surfaced as a 500: `DELETE
 * /v1/messages/not-a-uuid` was an unhandled `Inconsistent column data: Error creating UUID` rather
 * than a refusal a client can act on. Nineteen of the twenty-nine routes with a path parameter
 * answered 500 this way; the other ten were saved only because their body was validated first.
 *
 * A 400 rather than a 404: the contract states the format, the request violates it, and the reply
 * names the parameter that was wrong. Registered globally in `main.ts`, where it sees every
 * `@Param()` — the metadata tells it which arguments are path parameters, so bodies and query
 * strings pass through untouched and keep their zod validation.
 */
export class UuidPathPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type !== 'param') return value
    if (typeof value !== 'string' || !CANONICAL_UUID.test(value)) {
      throw new BadRequestException({
        error: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        fields: [{ path: metadata.data ?? 'id', message: 'Bukan id yang sah' }],
      })
    }

    return value
  }
}
