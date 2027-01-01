import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BadRequestException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { UuidPathPipe } from '../src/common/uuid-path.pipe'

/**
 * A path parameter that is not a uuid is refused, not crashed on (W-03).
 *
 * Prisma throws on a value it cannot bind to a `uuid` column, and that throw reached the client as
 * a 500: `DELETE /v1/messages/not-a-uuid` answered `Inconsistent column data: Error creating UUID,
 * invalid character` with a stack trace in the log. Nineteen of the twenty-nine published routes
 * with a path parameter did this; the ten that did not were only saved because their request body
 * happened to be validated before the parameter was used, which is not a property a route can rely
 * on. `route-authz.e2e.mjs` (R-09) holds all of them to the refusal against a running API.
 */
describe('a path parameter has to be an id before it is used', () => {
  const pipe = new UuidPathPipe()
  const asParam = (data: string) => ({ type: 'param' as const, data, metatype: String })

  it('passes a uuid through unchanged', () => {
    const id = '3f1c0b3e-9a2d-4a55-9d5f-1b2c3d4e5f60'
    expect(pipe.transform(id, asParam('id'))).toBe(id)
    // A uuid that is not version 4 is still a uuid Prisma can bind, and the pipe must not be the
    // thing that refuses a row that exists.
    expect(pipe.transform('00000000-0000-0000-0000-000000000000', asParam('id'))).toBe(
      '00000000-0000-0000-0000-000000000000',
    )
  })

  it('refuses anything else with the validation envelope, naming the parameter', () => {
    for (const value of ['not-a-uuid', 'undefined', '1234', '', '3f1c0b3e-9a2d-4a55-9d5f-1b2c3d4e5f6g']) {
      let thrown: unknown
      try {
        pipe.transform(value, asParam('userId'))
      } catch (error) {
        thrown = error
      }

      expect(thrown, `${JSON.stringify(value)} should be refused`).toBeInstanceOf(BadRequestException)
      expect((thrown as BadRequestException).getResponse()).toMatchObject({
        error: 'VALIDATION_FAILED',
        fields: [{ path: 'userId' }],
      })
    }

    expect(() => pipe.transform(undefined, asParam('id'))).toThrow(BadRequestException)
  })

  it('leaves bodies and query strings alone', () => {
    const body = { id: 'not-a-uuid' }
    expect(pipe.transform(body, { type: 'body', metatype: Object })).toBe(body)
    expect(pipe.transform('not-a-uuid', { type: 'query', data: 'cursor' })).toBe('not-a-uuid')
  })

  it('matches what the contract publishes: every path parameter is a uuid', () => {
    // The pipe is only correct while this holds. A route that publishes a path parameter of another
    // shape would need the pipe revisited rather than quietly refused at runtime.
    const document = JSON.parse(
      readFileSync(join(__dirname, '../../../docs/api/openapi.json'), 'utf8'),
    ) as {
      paths: Record<string, Record<string, { parameters?: { in: string; name: string; schema?: { format?: string } }[] }>>
    }

    const wrong: string[] = []
    let checked = 0
    for (const [path, item] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(item)) {
        for (const parameter of operation.parameters ?? []) {
          if (parameter.in !== 'path') continue
          checked += 1
          if (parameter.schema?.format !== 'uuid') {
            wrong.push(`${method} ${path} declares ${parameter.name} as ${String(parameter.schema?.format)}`)
          }
        }
      }
    }

    expect(checked).toBeGreaterThan(20)
    expect(wrong).toEqual([])
  })
})
