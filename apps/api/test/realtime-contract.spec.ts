import { describe, expect, it } from 'vitest'
import { CLIENT_EVENT_NAMES } from '@willow/types'
import { SERVED_CLIENT_MESSAGES, UNSERVED_CLIENT_MESSAGES } from '../src/realtime/realtime.gateway'

/**
 * Every client message the shared contract declares must be either served or explained.
 *
 * The contract declared five. The gateway handled two, and `onMessage` ended in `default: return`,
 * so `typing.set`, `receipt.advance` and `sync.request` were accepted and answered with silence.
 * A client cannot distinguish that from a dropped connection, and it does not surface as an error
 * anywhere — which is why it survived: the gateway's list and the contract's list were both
 * hand-written and compared by nobody.
 *
 * This test is that comparison. It does not check that a handler behaves — the E2E runs do that —
 * only that no name exists in one list and nowhere in the other.
 */
describe('the realtime contract matches what the gateway serves', () => {
  it('accounts for every declared client message exactly once', () => {
    const served = [...SERVED_CLIENT_MESSAGES]
    const unserved = Object.keys(UNSERVED_CLIENT_MESSAGES)
    const declared = [...CLIENT_EVENT_NAMES]

    const accountedFor = [...served, ...unserved].sort()

    expect(new Set(accountedFor).size, 'a name appears in both lists').toBe(accountedFor.length)
    expect(accountedFor).toEqual([...declared].sort())
  })

  it('gives every unserved message a reason, not an empty string', () => {
    for (const [name, reason] of Object.entries(UNSERVED_CLIENT_MESSAGES)) {
      expect(reason.length, `${name} has no explanation`).toBeGreaterThan(20)
    }
  })
})
